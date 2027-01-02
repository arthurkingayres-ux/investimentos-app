import { test, expect } from "@playwright/test";
import { TELAS, abrirSessao, abrirTela } from "./numeros-comum";

// Fase 7a.DC.1, critério 2: título, olho, tema e cadeado no topo de toda tela.
for (const largura of [320, 390]) {
  test(`topo em todas as telas a ${largura}px: três alvos de 44px, sem cobrir o título nem estourar`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: largura, height: 760 });
    await abrirSessao(page);
    for (const t of TELAS) {
      await abrirTela(page, t);
      await page.evaluate(() => window.scrollTo(0, 400));
      await page.waitForTimeout(350);
      const r = await page.evaluate(() => {
        const vis = (e: Element) => (e as HTMLElement).offsetParent !== null;
        const bs = Array.from(document.querySelectorAll(".topo-acoes button")).map((b) => b.getBoundingClientRect());
        const tit = Array.from(document.querySelectorAll(".grupo-cab .eyebrow, .breadcrumb:not(.rel-breadcrumb) > :not(button):not(template)"))
          .filter(vis).map((e) => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); })
          .filter((b) => b.width > 0);
        return {
          alvos: bs.map((b) => [b.width, b.height, b.top >= 0 && b.bottom <= 60]),
          titulo: tit.length > 0 && tit[0].top >= 0 && tit[0].bottom <= 60 && tit[0].right <= bs[0].left,
          estouro: document.documentElement.scrollWidth > window.innerWidth,
        };
      });
      expect(r, t.nome).toEqual({ alvos: [[44, 44, true], [44, 44, true], [44, 44, true]], titulo: true, estouro: false });
    }
  });
}

test("o rodapé saiu: nem fonte do banco, nem botão de bloquear no fim", async ({ page }) => {
  await abrirSessao(page);
  await expect(page.locator("footer.rodape, .btn-bloquear")).toHaveCount(0);
  await expect(page.getByText("Fonte: investimentos.db")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Bloquear sessão" })).toHaveCount(1);
});

test("cadeado: fecha, bloqueia uma vez e volta aberto na sessão seguinte", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await abrirSessao(page);
  const cadeado = page.getByRole("button", { name: "Bloquear sessão" });
  await cadeado.dblclick();
  await expect(page.locator(".pin-screen, .tela-pin, [inputmode=numeric]").first()).toBeVisible();
  const d = await page.evaluate(() => {
    const x = (window as any).Alpine.$data(document.querySelector("main"));
    return [x.fase, x.json, x.cadeadoFechando];
  });
  expect(d).toEqual(["pin", null, false]);
});

test("cadeado com movimento reduzido: bloqueia direto", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await abrirSessao(page);
  await page.getByRole("button", { name: "Bloquear sessão" }).click();
  expect(await page.evaluate(() => (window as any).Alpine.$data(document.querySelector("main")).fase)).toBe("pin");
});

test("nenhuma animação infinita no CSS", async ({ page }) => {
  const css = await (await page.request.get("/css/app.css")).text();
  expect(css.replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/\binfinite\b/);
});
