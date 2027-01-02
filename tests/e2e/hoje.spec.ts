import { test, expect, type Page } from "@playwright/test";
import { abrirSessao, abrirTela, TELAS } from "./numeros-comum";

// Fase 7a.DC.2 — o Hoje sem facetas: tudo à vista, e um só retorno desde o
// início no app. Substitui as facetas de monument-hero e hero-split-320.
const dados = (page: Page, f: string) => page.evaluate(`(() => { const d = Alpine.$data(document.body); ${f} })()`);

test("sem toque nenhum: patrimônio, selo, curva, divisão e valores à vista; nenhuma faceta", async ({ page }) => {
  await abrirSessao(page);
  await expect(page.locator("#hero-patrimonio")).toHaveText(/^R\$\s258\.000,00$/);
  await expect(page.locator(".hero-delta")).toHaveText(/^▲ R\$\s3\.100,00 em 7 dias · \+1,20%$/);
  await expect(page.getByTestId("hoje-curva")).toBeVisible();
  await expect(page.locator(".fatia b")).toHaveText(["63,0%", "37,0%"]);
  await expect(page.locator(".hero-facets, .fd, .hero-hint, .hero-face")).toHaveCount(0);
});

test("7 dias: queda com ▼ e cor de queda; sem base de comparação, diz", async ({ page }) => {
  await abrirSessao(page);
  await dados(page, "d.json.patrimonio.variacao_semanal_brl = -1200; d.json.patrimonio.variacao_semanal_pct = -0.005;");
  await expect(page.locator(".hero-delta")).toHaveText(/^▼ [-−]R\$\s1\.200,00 em 7 dias · [-−]0,50%$/);
  await expect(page.locator(".hero-delta")).toHaveClass(/is-negative/);
  await dados(page, "d.json.patrimonio.variacao_semanal_brl = null;");
  await expect(page.locator(".hero-delta")).toHaveCount(0);
  await expect(page.locator("#hero")).toContainText("Ainda sem histórico de 7 dias.");
});

test("curva: descrição com as pontas da série, do zero ao topo, e some sem dois pontos", async ({ page }) => {
  await abrirSessao(page);
  const curva = page.getByTestId("hoje-curva");
  await expect(curva).toHaveAttribute("aria-label", /de R\$\s150\.000 em abr\/24 a R\$\s258\.000 em abr\/26/);
  // Metade do valor é metade da altura: o eixo parte do zero.
  await dados(page, 'd.json.patrimonio.evolucao = [{ data: "2026-01-01", total_brl: 50 }, { data: "2026-01-02", total_brl: 50 }, { data: "2026-01-11", total_brl: 100 }];');
  await expect(curva.locator(".hoje-curva__linha")).toHaveAttribute("d", "M0.00 53.00L10.00 53.00L100.00 6.00");
  await dados(page, 'd.json.patrimonio.evolucao = [{ data: "2026-01-01", total_brl: 50 }];');
  await expect(curva).toHaveCount(0);
});

test("retorno desde o início: é o número da Rentabilidade, e o toque abre a tela nessa janela, no Total", async ({ page }) => {
  await abrirSessao(page, { portfolio: "portfolio_selecao_aportes" });
  await dados(page, 'd.escopoAtivo = "EUA";');
  const frase = page.getByTestId("hoje-desde");
  await expect(frase).toHaveText(/^\s*Desde \S+, seu dinheiro rendeu \d+,\d% ao ano, até [a-z]{3}\/\d\d\.\s*$/);
  const pct = (await frase.innerText()).match(/\d+,\d%/)![0];
  const fim = (await frase.innerText()).match(/até (\S+)\./)![1];
  await frase.click();
  await expect(page.locator(".tela-rentabilidade")).toBeVisible();
  await expect.poll(() => dados(page, "return d.rent2.vista && d.rent2.vista.detalhes && d.rent2.vista.detalhes.xirr;")).toBe(pct);
  expect(await dados(page, "return [d.rent2.chave, d.escopoAtivo];")).toEqual(["desde", "Total"]);
  await expect(page.locator('.rent2-janelas button[aria-pressed="true"]')).toHaveText(/^Desde /);
  await expect(page.locator(".tela-rentabilidade")).toContainText(fim);
});

test("retorno desde o início: sem a conta, a frase diz o motivo e nenhum número", async ({ page }) => {
  await abrirSessao(page);
  const frase = page.getByTestId("hoje-desde");
  await expect(frase).toContainText("Retorno desde o início indisponível hoje. Falta a cotação de um ativo em");
  await expect(frase).not.toContainText("%");
  await dados(page, "d.json = { ...d.json, ponte: null };");
  await expect(frase).toHaveText(/^\s*Retorno desde o início indisponível hoje\.\s*$/);
});

test("último aporte: a data é a do documento, e o valor por item só aparece com vários", async ({ page }) => {
  await abrirSessao(page);
  await expect(page.getByTestId("aporte-frase")).toHaveText(/^Há 4 dias, em 20 de abril de 2026: R\$\s5\.000,00\.$/);
  await expect(page.locator(".aporte-meta")).toHaveText([/^500 cotas a R\$\s10,00$/]);
  await dados(page, 'const u = d.json.ultimo_aporte; d.json.ultimo_aporte = { ...u, dias_atras: 1, itens: [...u.itens, { ticker: "VOO", bandeira: "🇺🇸", quantidade: 1, preco_unitario: 20, valor_brl: 20 }] };');
  await expect(page.getByTestId("aporte-frase")).toHaveText(/^Há 1 dia, /);
  await expect(page.locator(".aporte-meta")).toHaveText([/· R\$\s5\.000,00$/, /^1 cota a R\$\s20,00 · R\$\s20,00$/]);
  await expect(page.locator(".aporte-item").nth(1)).toContainText("EUA");
});

for (const width of [320, 375]) {
  test(`${width} px com sete dígitos: patrimônio numa linha, rótulos da divisão inteiros, sem rolagem lateral`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await abrirSessao(page, { portfolio: "portfolio_hero_7digitos" });
    await page.waitForTimeout(900);
    const m = await page.evaluate(() => {
      const caixa = (el: Element) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };
      const v = document.querySelector("#hero-patrimonio")!;
      return {
        texto: v.textContent, direita: caixa(v).right, sobra: document.documentElement.scrollWidth - innerWidth,
        fatias: [...document.querySelectorAll(".fatia")].every((f) => caixa(f).right <= f.getBoundingClientRect().right),
      };
    });
    expect(m.texto).toMatch(/^R\$\s8\.909\.528,98$/);
    expect(m.direita).toBeLessThanOrEqual(width - 20);
    expect(m.fatias).toBe(true);
    expect(m.sobra).toBeLessThanOrEqual(0);
  });
}

for (const tema of [undefined, "dark"] as const) {
  test(`Hoje e Reserva, ${tema ?? "claro"}: alvos de 44 px e contraste de 4,5:1`, async ({ page }) => {
    await abrirSessao(page, { tema });
    for (const nome of ["hoje", "reserva"]) {
      const t = TELAS.find((x) => x.nome === nome)!;
      await abrirTela(page, t);
      const ruins = await page.evaluate((sel) => {
        const raiz = document.querySelector(sel)!;
        const rgba = (s: string) => { const n = (s.match(/[\d.]+/g) || []).map(Number); return [n[0], n[1], n[2], n[3] ?? 1]; };
        const lum = (c: number[]) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const fundo = (el: Element | null): number[] => { for (; el; el = el.parentElement) { const c = rgba(getComputedStyle(el).backgroundColor); if (c[3] === 1) return c; } return [255, 255, 255, 1]; };
        const out: string[] = [];
        for (const el of raiz.querySelectorAll("*")) {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) continue;
          if (el.matches("a, button") && (r.height < 44 || r.width < 44)) out.push(`alvo ${el.className} ${r.height}`);
          if (![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue;
          const a = lum(rgba(getComputedStyle(el).color).slice(0, 3)) + 0.05, b = lum(fundo(el).slice(0, 3)) + 0.05;
          const razao = Math.max(a, b) / Math.min(a, b);
          if (razao < 4.5) out.push(`contraste ${el.className} ${razao.toFixed(2)}`);
        }
        return out;
      }, t.tela);
      expect(ruins, nome).toEqual([]);
    }
  });
}
