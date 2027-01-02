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
          mono: Array.from(document.querySelectorAll("main *")).filter((e) => vis(e) && /mono/i.test(getComputedStyle(e).fontFamily)).map((e) => e.tagName + "." + e.className),
        };
      });
      expect(r, t.nome).toEqual({ alvos: [[44, 44, true], [44, 44, true], [44, 44, true]], titulo: true, estouro: false, mono: [] });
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

test("todo par de texto e fundo da linguagem fecha 4,5:1 nos dois temas", async ({ page }) => {
  await abrirSessao(page);
  const medir = () => page.evaluate(() => {
    const cs = getComputedStyle(document.documentElement);
    const lum = (v: string) => {
      const h = cs.getPropertyValue(v).trim();
      if (!/^#[0-9a-f]{6}$/i.test(h)) throw new Error(`${v} = "${h}"`);
      return [[0.2126, 1], [0.7152, 3], [0.0722, 5]].reduce((s, [k, i]) => {
        const c = parseInt(h.slice(i, i + 2), 16) / 255;
        return s + k * (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      }, 0);
    };
    const pares: [string, string][] = [];
    for (const t of ["--tinta", "--suave", "--sobe", "--desce", "--ambar"]) for (const f of ["--papel", "--papel-2"]) pares.push([t, f]);
    for (const f of ["--eua", "--br", "--fii", "--rf"]) pares.push(["--sobre", f]);
    for (const t of ["--sobe", "--desce", "--ambar"]) pares.push([t, t + "-f"]);
    return pares.map(([a, b]) => {
      const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
      return { par: `${a} sobre ${b}`, razao: (x + 0.05) / (y + 0.05) };
    }).filter((p) => p.razao < 4.5);
  });
  expect(await medir()).toEqual([]);
  await page.locator("button.theme-toggle").click();
  expect(await medir()).toEqual([]);
});

test("os quatro períodos da Rentabilidade cabem numa linha a 375px", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await abrirSessao(page);
  await abrirTela(page, TELAS.find((x) => x.nome === "rentabilidade")!);
  const topos = await page.locator(".rent2-janela").evaluateAll((bs) => bs.map((b) => Math.round(b.getBoundingClientRect().top)));
  expect(topos).toHaveLength(4);
  expect(new Set(topos).size).toBe(1);
});

for (const nome of ["ativo", "diagnostico", "aportar"]) {
  test(`cadeado também bloqueia a partir de: ${nome}`, async ({ page }) => {
    await abrirSessao(page);
    await abrirTela(page, TELAS.find((x) => x.nome === nome)!);
    await page.getByRole("button", { name: "Bloquear sessão" }).click();
    await expect(page.locator(".pin-screen")).toBeVisible();
  });
}
