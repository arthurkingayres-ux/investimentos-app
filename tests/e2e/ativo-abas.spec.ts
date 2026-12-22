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

  test("confronto_em ausente não imprime 'undefined'", async ({ page }) => {
    const d = dossiePlantado("HGLG11", (x) => { delete x.tese.confronto_em; });
    await abrirOlho(page, { dossies: { HGLG11: d }, hash: "#/dossie/HGLG11" });
    await expect(page.getByTestId("dossie-plantio")).toHaveText("Plantada em 21/12/2026");
  });

  test("selo 'pede revisão': ausente com plantada_em, presente sem ele", async ({ page }) => {
    const disparo = (x: any) => { x.timeline = [{ data: "2026-12-30", veredito: "tese_sob_ameaca", leitura: "x", fontes: [], confronto_tese: { estado: "disparado" } }]; };
    await abrirOlho(page, { dossies: { HGLG11: dossiePlantado("HGLG11", disparo) }, hash: "#/dossie/HGLG11" });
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
