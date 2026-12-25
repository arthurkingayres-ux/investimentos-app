import { test, expect, Page } from "@playwright/test";
import { abrirOlho, dossiePlantado } from "./olho-comum";

// 7a.CT.1 — a tela do ativo com três abas: Posição · Tese · Olho.
// Fixture 100% sintética (repo público). HGLG11 é posição da fixture da suíte;
// o dossiê dele é substituído por um sintético com tese plantada.

test.use({ viewport: { width: 390, height: 844 } });

const abas = (page: Page) => page.locator(".tela-detalhes:visible .faixa-ativo a");
const plantado = () => ({ HGLG11: dossiePlantado("HGLG11") });

test.describe("7a.CT.1 — faixa do ativo", () => {
  test("Posição · Tese · Olho, nessa ordem, abrindo na Posição", async ({ page }) => {
    await abrirOlho(page, { dossies: plantado(), hash: "#ativo/HGLG11" });
    await expect(page.locator(".tela-ativo")).toBeVisible();
    await expect(abas(page)).toHaveText(["Posição", "Tese", "Olho"]);
    await expect(page.locator(".tela-ativo .faixa-ativo a[aria-current='page']")).toHaveText("Posição");
  });

  test("#/dossie/<t> abre a aba Tese", async ({ page }) => {
    await abrirOlho(page, { dossies: plantado(), hash: "#/dossie/HGLG11" });
    await expect(page.locator(".tela-dossie .faixa-ativo a[aria-current='page']")).toHaveText("Tese");
  });

  test("#/dossie/<t>/retorno termina na Posição", async ({ page }) => {
    await abrirOlho(page, { dossies: plantado(), hash: "#/dossie/HGLG11/retorno" });
    await expect(page).toHaveURL(/#ativo\/HGLG11$/);
    await expect(page.locator(".tela-ativo")).toBeVisible();
  });

  test("a aba Olho tem rota própria", async ({ page }) => {
    await abrirOlho(page, { dossies: plantado(), hash: "#/ativo/HGLG11/olho" });
    await expect(page.locator(".tela-ativo-olho .faixa-ativo a[aria-current='page']")).toHaveText("Olho");
  });

  test("sem dossiê, só a Posição e sem faixa", async ({ page }) => {
    await abrirOlho(page, { hash: "#ativo/XXXX99" });
    await expect(page.locator(".faixa-ativo")).toHaveCount(0);
  });
});

test.describe("7a.CT.1 — aba Tese", () => {
  test("visão na ordem de n, plantio, quebra_se, leitura técnica e recolhidos", async ({ page }) => {
    await abrirOlho(page, { dossies: plantado(), hash: "#/dossie/HGLG11" });
    const t = page.locator(".tela-dossie");
    await expect(t.locator(".dossie-visao__lista li")).toHaveText([
      "Primeira premissa sintética.", "Segunda premissa sintética.", "Terceira premissa sintética."]);
    await expect(t.getByTestId("dossie-plantio")).toHaveText(/Plantada em 21\/12\/2026 · confronto em 21\/06\/2027/);
    await expect(t.locator(".dossie-grifo")).toContainText("Vacância acima de 15%");
    await expect(t.getByText("Leitura técnica", { exact: true })).toBeVisible();
    await expect(t.locator("details.dossie-recolhido")).toHaveCount(2);
    await expect(t.locator("details.dossie-recolhido[open]")).toHaveCount(0);
  });

  test("sem visão: 'Visão ainda não plantada.' e nenhuma linha de plantio", async ({ page }) => {
    const d = dossiePlantado("HGLG11", (x) => { delete x.tese.visao; delete x.tese.plantada_em; delete x.tese.confronto_em; });
    await abrirOlho(page, { dossies: { HGLG11: d }, hash: "#/dossie/HGLG11" });
    await expect(page.getByTestId("dossie-visao-vazia")).toHaveText("Visão ainda não plantada.");
    await expect(page.getByTestId("dossie-plantio")).toHaveCount(0);
  });

  test("7a.CW.1: técnica plantada sem visão mostra o vazio, o plantio e o critério inteiro", async ({ page }) => {
    const criterio = [
      "(1) A vacância subir. Dispara quando: a vacância média de doze meses passa de 15% (partida: 4% em 2025). Documento: relatório gerencial.",
      "(2) O gestor perder a confiança do mercado. Não aparece em documento do emissor: é assunto da conversa anual, e o silêncio do Olho não o confirma.",
    ].join("\n");
    const d = dossiePlantado("HGLG11", (x) => { delete x.tese.visao; x.tese.quebra_se = criterio; });
    await abrirOlho(page, { dossies: { HGLG11: d }, hash: "#/dossie/HGLG11" });
    await expect(page.getByTestId("dossie-visao-vazia")).toHaveText("Visão ainda não plantada.");
    await expect(page.getByTestId("dossie-visao")).toHaveCount(0);
    await expect(page.getByTestId("dossie-plantio")).toHaveText("Plantada em 21/12/2026 · confronto em 21/06/2027");
    await expect(page.getByTestId("dossie-plantio")).toBeVisible();
    await expect(page.locator(".tela-dossie .dossie-grifo p")).toHaveText(criterio);
    // 7a.CZ.1: um item por linha. O (2) começa abaixo da última linha do (1).
    const p = page.locator(".tela-dossie .dossie-grifo p");
    await expect(p).toHaveCSS("white-space", "pre-line");
    const { fimDo1, topoDo2 } = await p.evaluate((el) => {
      const no = el.firstChild!;
      const corte = no.textContent!.indexOf("(2)");
      const faixa = (de: number, ate: number) => {
        const r = document.createRange();
        r.setStart(no, de);
        r.setEnd(no, ate);
        return r.getBoundingClientRect();
      };
      return { fimDo1: faixa(0, corte - 1).bottom, topoDo2: faixa(corte, corte + 3).top };
    });
    expect(topoDo2).toBeGreaterThanOrEqual(fimDo1);
    if (process.env.CAPTURA) await page.screenshot({ path: process.env.CAPTURA, fullPage: true });
  });

  test("confronto_em ausente não imprime 'undefined'", async ({ page }) => {
    const d = dossiePlantado("HGLG11", (x) => { delete x.tese.confronto_em; });
    await abrirOlho(page, { dossies: { HGLG11: d }, hash: "#/dossie/HGLG11" });
    await expect(page.getByTestId("dossie-plantio")).toHaveText("Plantada em 21/12/2026");
  });

  test("selo 'pede revisão': ausente com plantada_em, presente sem ele", async ({ page }) => {
    const disparo = (x: any) => { x.timeline = [{ data: "2026-12-30", veredito: "tese_sob_ameaca", leitura: "x", fontes: [], confronto_tese: { estado: "disparado" } }]; };
    await abrirOlho(page, { dossies: { HGLG11: dossiePlantado("HGLG11", disparo) }, hash: "#/dossie/HGLG11" });
    await expect(page.locator(".tela-dossie .dossie-visao__lista li")).toHaveCount(3);
    await expect(page.locator(".dossie-pede-revisao")).toHaveCount(0);
  });

  test("selo presente em tese sem plantio", async ({ page }) => {
    const d = dossiePlantado("HGLG11", (x) => {
      delete x.tese.plantada_em; delete x.tese.confronto_em;
      x.timeline = [{ data: "2026-12-30", veredito: "tese_sob_ameaca", leitura: "x", fontes: [], confronto_tese: { estado: "disparado" } }];
    });
    await abrirOlho(page, { dossies: { HGLG11: d }, hash: "#/dossie/HGLG11" });
    await expect(page.locator(".dossie-pede-revisao")).toBeVisible();
  });

  test("exatamente um .grifo na aba Tese e nenhum nas outras", async ({ page }) => {
    await abrirOlho(page, { dossies: plantado(), hash: "#/dossie/HGLG11" });
    await expect(page.locator(".tela-dossie .grifo")).toHaveCount(1);
    await page.evaluate(() => (location.hash = "#ativo/HGLG11"));
    await expect(page.locator(".tela-ativo")).toBeVisible();
    await expect(page.locator(".tela-ativo .grifo")).toHaveCount(0);
    await page.evaluate(() => (location.hash = "#/ativo/HGLG11/olho"));
    await expect(page.locator(".tela-ativo-olho")).toBeVisible();
    await expect(page.locator(".tela-ativo-olho .grifo")).toHaveCount(0);
  });
});

test.describe("7a.CT.1 — Posição e Olho", () => {
  test("a Posição traz o bloco de Retorno esperado", async ({ page }) => {
    await abrirOlho(page, { dossies: plantado(), hash: "#ativo/HGLG11" });
    await expect(page.locator(".tela-ativo").getByTestId("dossie-retorno")).toBeVisible();
  });

  test("a aba Olho mostra a seção do Olho e o diário", async ({ page }) => {
    await abrirOlho(page, { dossies: plantado(), hash: "#/ativo/HGLG11/olho" });
    const o = page.locator(".tela-ativo-olho");
    await expect(o.getByText("O que o Olho acompanha")).toBeVisible();
    await expect(o.getByText("Diário do Olho")).toBeVisible();
  });

  test("dossiê que falha: Posição de pé, Tese e Olho com erro e 'Tentar de novo'", async ({ page }) => {
    await abrirOlho(page, { hash: "#ativo/HGLG11" });
    await page.route("**/d_*.json.enc", (r) => r.fulfill({ status: 500, body: "", contentType: "text/plain" }));
    await page.evaluate(() => (location.hash = "#/dossie/HGLG11"));
    await expect(page.locator(".tela-dossie .dossie-erro button")).toBeVisible();
    await page.evaluate(() => (location.hash = "#ativo/HGLG11"));
    await expect(page.locator(".tela-ativo .ticker-hero")).toContainText("HGLG11");
  });
});

test.describe("7a.CT.1 — cabeçalho da Posição", () => {
  const linha = (page: Page) => page.locator(".tela-ativo").getByTestId("ativo-linha");
  const mexer = (page: Page, f: (d: any) => void) =>
    page.evaluate((src) => {
      const d = (window as any).Alpine.$data(document.querySelector("[x-data]"));
      new Function("d", `(${src})(d)`)(d);
    }, f.toString());

  test("ganho %, XIRR e peso vindo da política", async ({ page }) => {
    await abrirOlho(page, { hash: "#ativo/HGLG11" });
    await expect(linha(page)).toBeVisible();
    await mexer(page, (d) => {
      d.json.politica = { categorias: [{ buckets: [{ ativos: [{ ticker: "HGLG11", peso_atual: 0.1234 }] }] }] };
    });
    await expect(linha(page)).toHaveText(/Ganho \+15,4%\s*XIRR 9,2% a\.a\.\s*12,3% da carteira/);
  });

  test("fora da política, o peso é o valor sobre a soma das posições", async ({ page }) => {
    await abrirOlho(page, { hash: "#ativo/HGLG11" });
    await expect(linha(page)).toBeVisible();
    await mexer(page, (d) => {
      const p = d.json.posicoes.find((x: any) => x.ticker === "HGLG11");
      d.json.politica = { categorias: [] };
      d.json.posicoes = [{ ...p, valor_mercado_brl: 300 }, { ...p, ticker: "OUTR3", valor_mercado_brl: 700 }];
    });
    await expect(linha(page)).toContainText("30,0% da carteira");
  });

  test("sem XIRR e com total zero, travessão e nenhum NaN", async ({ page }) => {
    await abrirOlho(page, { hash: "#ativo/HGLG11" });
    await expect(linha(page)).toBeVisible();
    await mexer(page, (d) => {
      const p = d.json.posicoes.find((x: any) => x.ticker === "HGLG11");
      d.json.politica = { categorias: [] };
      d.json.posicoes = [{ ...p, valor_mercado_brl: 0, xirr_aa: null }];
    });
    await expect(linha(page)).toHaveText(/XIRR —\s*— da carteira/);
    await expect(linha(page)).not.toContainText("NaN");
  });
});

test.describe("7a.CT.1 — correções da banca", () => {
  test("resposta atrasada de outro ativo não sobrescreve o atual", async ({ page }) => {
    await abrirOlho(page, { dossies: plantado(), hash: "#/dossie/HGLG11" });
    await expect(page.locator(".tela-dossie .dossie-visao__lista li")).toHaveCount(3);
    let soltar!: () => void;
    const trava = new Promise<void>((ok) => (soltar = ok));
    await page.route("**/d_olho_empr3.json.enc", async (r) => { await trava; await r.fallback(); });
    const pedido = page.waitForRequest("**/d_olho_empr3.json.enc");
    await page.evaluate(() => (location.hash = "#/dossie/EMPR3"));
    await pedido;
    await page.evaluate(() => (location.hash = "#/dossie/HGLG11"));
    const resposta = page.waitForResponse("**/d_olho_empr3.json.enc");
    soltar();
    await (await resposta).finished();
    await page.waitForTimeout(300); // tempo da decifra da resposta atrasada
    await expect(page.locator(".tela-dossie .dossie-visao__lista li")).toHaveCount(3);
    await expect(page.locator(".tela-dossie")).not.toContainText("Margem abaixo de 20%");
  });

  test("resumo do ano mostra o ano, nunca o objeto do período", async ({ page }) => {
    await abrirOlho(page, { dossies: plantado(), hash: "#/dossie/HGLG11" });
    await expect(page.getByTestId("dossie-resumos").locator(".dossie-adendos__meta"))
      .toHaveText(["2026", "2025"]);
  });

  test("vigiado sem alerta: 'Nenhum alerta em aberto.'", async ({ page }) => {
    await abrirOlho(page, { hash: "#/ativo/EMPR3/olho" });
    await expect(page.getByTestId("dossie-vigilia-rodape")).toBeVisible();
    await page.evaluate(() => {
      (window as any).Alpine.$data(document.querySelector("[x-data]")).olho.alertas = [];
    });
    await expect(page.getByTestId("dossie-vigilia-sem-alerta")).toHaveText("Nenhum alerta em aberto.");
  });
});
