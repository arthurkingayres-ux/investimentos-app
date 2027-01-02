import { test, expect, type Page } from "@playwright/test";
import { REFERENCIA } from "./numeros-referencia";
import { TELAS, VARIACOES, abrirSessao, abrirTela, numerosDaTela } from "./numeros-comum";

// Fase 7a.DC.1, critério 3: com o olho fechado, nenhum valor em moeda e nenhuma
// quantidade de cotas entra na página: nem texto, nem atributo. Percentual fica.
const DINHEIRO = /(?:R\$|US\$|\$)\s?[-−+]?\d[\d.,]*/;
// Cópia estática do app, que não é dado dele: limite do Comitê, piso de herança (US$ 60 mil / R$ 0), campo vazio.
const ESTATICO = [/R\$\s?1\.000\.000/g, /US\$\s?60 mil/g, /R\$\s?0(?:,00)?(?![\d.,])/g];

async function vazamentos(page: Page): Promise<string[]> {
  const textos = await page.evaluate(() => {
    const out: string[] = [];
    const raiz = document.querySelector("main")!;
    const w = document.createTreeWalker(raiz, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let n: Node | null = raiz; n; n = w.nextNode()) {
      if (n.nodeType === 3) out.push(n.textContent || "");
      else for (const a of Array.from((n as Element).attributes)) {
        // Atributos do Alpine são código-fonte do template, não dado.
        if (!/^(x-|:|@)/.test(a.name)) out.push(a.value);
      }
    }
    return out;
  });
  // Os valores do próprio payload, crus ou formatados, com ou sem o símbolo de
  // moeda: o ECharts escrevia 123456.78 no aria-label. Ano (1900 a 2100) fica fora,
  // e também 5.000 e 10.000: botões do aporte e "10.000 trajetórias", cópia estática.
  const crus = await page.evaluate(() => {
    const nums = new Set<number>();
    const anda = (v: unknown): void => {
      if (typeof v === "number") { const n = Math.abs(v); if (n >= 1000 && n !== 5000 && n !== 10000 && !(Number.isInteger(n) && n >= 1900 && n <= 2100)) nums.add(n); }
      else if (v && typeof v === "object") Object.values(v).forEach(anda);
    };
    anda((window as any).Alpine.$data(document.querySelector("main")).json);
    return [...nums];
  });
  expect(crus.length, "a varredura tem de achar valores no payload").toBeGreaterThan(20);
  const formas = new Set(crus.flatMap((n) => [String(n), n.toFixed(2), n.toFixed(0),
    n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }), n.toLocaleString("pt-BR", { maximumFractionDigits: 0 })]).filter((s) => !/^(?:19|20)\d\d$/.test(s)));
  const soltos = textos.filter((t) => (t.match(/\d[\d.,]*\d/g) || []).some((x) => formas.has(x)));
  return [...textos
    .map((t) => ESTATICO.reduce((s, r) => s.replace(r, ""), t))
    .filter((t) => DINHEIRO.test(t) || /\d[\d.,]*\s+cotas?\b/.test(t)), ...soltos]
    .map((t) => t.trim().slice(0, 120));
}

for (const t of [...TELAS, ...VARIACOES]) {
  test(`discreto: ${t.nome} não deixa valor nem cota na página, e devolve tudo ao desligar`, async ({ page }) => {
    await abrirSessao(page, { discreto: true, portfolio: t.portfolio });
    await abrirTela(page, t);
    expect(await vazamentos(page)).toEqual([]);
    // Percentual e ponto não mudam: são os mesmos da referência.
    const pct = (ns: string[]) => ns.filter((n) => /(?:%|pp|pontos?)$/.test(n));
    expect(pct(await numerosDaTela(page, t))).toEqual(pct(REFERENCIA[t.nome]));
    // Aberta já com o modo ligado, ela tem de devolver tudo ao desligar: nenhum
    // texto guardado em cache ou estado pode ficar com a máscara dentro.
    await page.getByRole("button", { name: /^Modo discreto/ }).click();
    await expect.poll(() => numerosDaTela(page, t)).toEqual(REFERENCIA[t.nome]);
  });
}

test("quantidade sozinha, sem a palavra cota, também vira ponto (Posição e Movimentos)", async ({ page }) => {
  await abrirSessao(page, { discreto: true });
  await abrirTela(page, TELAS.find((x) => x.nome === "ativo")!);
  await expect(page.locator(".kpi-valor:visible").first()).toHaveText("•••");
  await expect(page.locator(".tabela-movimentos td.num:visible").first()).toHaveText("•••");
});

test("controle positivo: com o olho aberto, a mesma varredura acha os valores", async ({ page }) => {
  await abrirSessao(page);
  await abrirTela(page, TELAS[0]);
  expect((await vazamentos(page)).length).toBeGreaterThan(2);
});

test("alternar com a tela aberta: esconde na hora, devolve os mesmos números e sobrevive ao recarregar", async ({ page }) => {
  await abrirSessao(page);
  const olho = page.getByRole("button", { name: /^Modo discreto/ });
  for (const nome of ["hoje", "proventos", "aportar"]) {
    const t = TELAS.find((x) => x.nome === nome)!;
    await abrirTela(page, t);
    const antes = await numerosDaTela(page, t);
    await expect(olho).toHaveAttribute("aria-pressed", "false");
    await olho.click();
    await expect(olho).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => vazamentos(page), { message: nome }).toEqual([]);
    await olho.click();
    await expect.poll(() => numerosDaTela(page, t), { message: nome }).toEqual(antes);
  }
  await olho.click();
  await page.reload();
  await expect(page.locator("main section:visible").first()).toBeVisible({ timeout: 10_000 });
  await expect(olho).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => vazamentos(page)).toEqual([]);
});

test("período livre da Rentabilidade e cor do gráfico sobrevivem a olho e tema", async ({ page }) => {
  await abrirSessao(page);
  await abrirTela(page, TELAS.find((x) => x.nome === "rentabilidade")!);
  const estado = () => page.evaluate(() => {
    const d = (window as any).Alpine.$data(document.querySelector("main"));
    return { ini: d.rent2.iIni, fim: d.rent2.iFim, num: d.rent2.vista.numero };
  });
  await page.evaluate(() => {
    const d = (window as any).Alpine.$data(document.querySelector("main"));
    const n = d._rentCtx.nTotal - d._rentCtx.off;
    d.echartsRent.dispatchAction({ type: "dataZoom", startValue: n - 7, endValue: n - 2 });
  });
  await page.waitForTimeout(500);
  const antes = await estado();
  const cor = () => page.evaluate(() => (window as any).Alpine.$data(document.querySelector("main")).echartsRent.getOption().series[0].lineStyle.color);
  expect(await cor()).toBe("#0a5a45");
  await page.locator("button.theme-toggle").click();
  await expect.poll(estado).toEqual(antes);
  expect(await cor()).toBe("#5fd3a6");
  await page.getByRole("button", { name: /^Modo discreto/ }).click();
  await expect.poll(estado).toEqual(antes);
});

test("mascarar: moeda e cotas somem; percentual, data e ticker ficam", async ({ page }) => {
  await page.goto("/index.html");
  const r = await page.evaluate(() => {
    const d = (window as any).discreto;
    const casos = ["R$ 1.234,56", "−R$ 5 mil", "R$ -12,30", "US$ 1.2M", "$1,234.50", "R$ 3,3 mi e R$ 6 milhões",
      "12,5 cotas de VOO", "19,6% em 20/08/2026", "HGLG11", "—"];
    const aberto = casos.map(d.mascarar);
    d.alternar();
    return { aberto: aberto.every((x, i) => x === casos[i]), fechado: casos.map(d.mascarar) };
  });
  expect(r.aberto).toBe(true);
  expect(r.fechado).toEqual(["R$ ••••", "−R$ ••••", "R$ ••••", "US$ ••••", "US$ ••••", "R$ •••• e R$ ••••",
    "••• cotas de VOO", "19,6% em 20/08/2026", "HGLG11", "—"]);
});

test("Histórico mantém a janela arrastada, e a ponte a linha tocada, ao tocar no olho e no tema", async ({ page }) => {
  await abrirSessao(page);
  const dado = (f: string) => page.evaluate((e) => new Function("d", "return " + e)((window as any).Alpine.$data(document.querySelector("main"))), f);
  await abrirTela(page, TELAS.find((x) => x.nome === "historico")!);
  const janela = () => dado("(() => { const z = d.echartsPatr.getOption().dataZoom[0]; return [Math.round(z.start), Math.round(z.end)]; })()");
  await dado('d.echartsPatr.dispatchAction({ type: "dataZoom", start: 30, end: 80 })');
  const antes = await janela();
  expect(antes).not.toEqual([0, 100]);
  for (const b of [/^Modo discreto/, /^Alternar tema/]) {
    await dado("void (d.echartsPatr.velho = true)");
    await page.getByRole("button", { name: b }).click();
    await expect.poll(() => dado("!!d.echartsPatr && !d.echartsPatr.velho")).toBe(true);
    await expect.poll(janela).toEqual(antes);
  }

  await abrirTela(page, TELAS.find((x) => x.nome === "rentabilidade")!);
  const sel = () => dado("d.rent2.vista.linhaSel");
  const padrao = await sel();
  const ids = await page.locator('[data-testid="ponte-linha"]').evaluateAll((e) => e.map((x) => x.getAttribute("data-linha")));
  const outra = ids.find((x) => x !== padrao)!;
  await page.locator(`[data-testid="ponte-linha"][data-linha="${outra}"]`).click();
  await expect.poll(sel).toBe(outra);
  for (const b of [/^Modo discreto/, /^Alternar tema/]) {
    await dado("void (d.echartsRent.velho = true)");
    await page.getByRole("button", { name: b }).click();
    await expect.poll(() => dado("!!d.echartsRent && !d.echartsRent.velho")).toBe(true);
    await expect.poll(sel).toBe(outra);
  }
});

test("Proventos mensal: gráfico e lista de meses não trazem valor", async ({ page }) => {
  await abrirSessao(page, { discreto: true });
  await abrirTela(page, TELAS.find((x) => x.nome === "proventos")!);
  await page.getByRole("tab", { name: "Mensal (12m)" }).click();
  await expect(page.locator("#proventosMesesA11y button")).toHaveCount(12);
  await expect(page.locator("#proventos-grafico")).toHaveAttribute("aria-label", "Evolução de proventos");
  expect(await vazamentos(page)).toEqual([]);
});

test("ligar em outra tela também limpa o que ficou escrito nas telas escondidas", async ({ page }) => {
  await abrirSessao(page);
  await abrirTela(page, TELAS.find((x) => x.nome === "proventos")!);
  await page.getByRole("tab", { name: "Mensal (12m)" }).click();
  await expect(page.locator("#proventosMesesA11y button")).toHaveCount(12);
  for (const nome of ["historico", "rentabilidade", "aportar", "reserva"]) await abrirTela(page, TELAS.find((x) => x.nome === nome)!);
  expect((await vazamentos(page)).length, "controle positivo").toBeGreaterThan(2);
  await page.getByRole("button", { name: /^Modo discreto/ }).click();
  await expect.poll(() => vazamentos(page)).toEqual([]);
  for (const q of await page.locator(".aporte-compra-qty").allTextContents()) expect(q).not.toMatch(/\d/);
});
