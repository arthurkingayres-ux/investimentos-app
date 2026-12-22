import { test, expect, Page } from "@playwright/test";
import { abrirOlho, dossiePlantado, payload, semTransbordo } from "./olho-comum";

// 7a.CT.2 Task 7 (spec 7a.CT §5.4, §5.5; critérios 6, 7 e 8). A Alocação passa
// a ser o único caminho até cada ativo: a posição ausente da política entra no
// bloco "Fora da política", e o ativo com ameaça pendente do Olho ganha a marca
// "▲ tese sob ameaça" (forma e texto). Fixture sintética: HGLG11 é posição fora
// da política; a ameaça é movida para ITSA4 (na política) no payload do Olho.

test.use({ viewport: { width: 390, height: 844 } });

const aloc = (page: Page) => page.locator("section.tela-alocacao");
const bloco = (page: Page) => aloc(page).getByTestId("aloca-fora");

// Ameaça pendente em ITSA4, "observar" em BBAS3.
const comAmeaca = () => payload((p) => {
  p.alertas[0].ticker = "ITSA4";
  p.alertas[1].ticker = "BBAS3";
  p.vigiados.ITSA4 = "cvm";
  p.vigiados.BBAS3 = "cvm";
});

async function olhoPronto(page: Page) {
  await page.waitForFunction(() => (window as any).Alpine.$data(document.body).olhoEstado === "pronto");
}

test("posição ausente da política aparece em 'Fora da política' e abre a tela do ativo", async ({ page }) => {
  const erros: string[] = [];
  await abrirOlho(page, { hash: "#alocacao", erros, dossies: { HGLG11: dossiePlantado("HGLG11") } });
  await expect(bloco(page)).toBeVisible();
  await expect(bloco(page).locator("h2")).toHaveText("Fora da política");
  const linhas = bloco(page).locator("a.aloca-ativo");
  await expect(linhas).toHaveCount(1);
  await expect(linhas.first()).toHaveAttribute("href", "#ativo/HGLG11");
  await expect(linhas.first().locator(".aloca-ativo__ticker")).toHaveText("HGLG11");
  await expect(linhas.first().locator(".aloca-ativo__rs")).toHaveText(/R\$/);
  await semTransbordo(page, "section.tela-alocacao");
  await linhas.first().click();
  await expect(page).toHaveURL(/#ativo\/HGLG11$/);
  await expect(page.locator("section.tela-ativo")).toBeVisible();
  expect(erros).toEqual([]);
});

test("sem posição fora da política o bloco não existe", async ({ page }) => {
  await abrirOlho(page, { hash: "#alocacao", portfolio: (j) => { j.posicoes = j.posicoes.filter((p: any) => p.ticker !== "HGLG11"); } });
  await expect(aloc(page).locator(".aloca-cat").first()).toBeVisible();
  await expect(bloco(page)).toHaveCount(0);
});

test("sem posições: nem bloco, nem erro", async ({ page }) => {
  const erros: string[] = [];
  await abrirOlho(page, { hash: "#alocacao", erros, portfolio: (j) => { j.posicoes = []; } });
  await expect(aloc(page)).toBeVisible();
  await expect(bloco(page)).toHaveCount(0);
  expect(erros).toEqual([]);
});

// Sem política publicada nenhuma posição está nela: o bloco lista todas, e é
// por ele que cada ativo continua alcançável (critério 7).
test("política vazia com posições: todas no bloco, sem erro", async ({ page }) => {
  const erros: string[] = [];
  await abrirOlho(page, { hash: "#alocacao", erros, portfolio: (j) => { j.politica.categorias = []; } });
  await expect(bloco(page).locator("a.aloca-ativo")).toHaveCount(2);
  await expect(bloco(page).locator('a[href="#ativo/VOO"]')).toHaveCount(1);
  await expect(bloco(page).locator('a[href="#ativo/HGLG11"]')).toHaveCount(1);
  expect(erros).toEqual([]);
});

test("toda posição tem link #ativo/<ticker> na Alocação", async ({ page }) => {
  await abrirOlho(page, { hash: "#alocacao" });
  await expect(aloc(page).locator(".aloca-cat").first()).toBeVisible();
  const tickers: string[] = await page.evaluate(() => (window as any).Alpine.$data(document.body).json.posicoes.map((p: any) => p.ticker));
  expect(tickers.length).toBeGreaterThan(1);
  for (const t of tickers) {
    expect(await aloc(page).locator(`a[href="#ativo/${t}"]`).count(), t).toBeGreaterThan(0);
  }
});

test("ameaça pendente marca o ativo com texto visível; 'observar' não marca", async ({ page }) => {
  await abrirOlho(page, { hash: "#alocacao", payload: comAmeaca() });
  await olhoPronto(page);
  // Abre todas as categorias: a marca fica ao lado do ticker, dentro do corpo.
  for (const h of await aloc(page).locator("button.aloca-cat__head").all()) await h.click();
  const itsa = aloc(page).locator('a[href="#ativo/ITSA4"]');
  await expect(itsa).toHaveCount(1);
  await expect(itsa.locator(".aloca-ameaca")).toBeVisible();
  await expect(itsa.locator(".aloca-ameaca")).toHaveText(/^\s*▲\s*tese sob ameaça\s*$/);
  await expect(aloc(page).locator('a[href="#ativo/BBAS3"]')).toHaveCount(1);
  await expect(aloc(page).locator('a[href="#ativo/BBAS3"] .aloca-ameaca')).toHaveCount(0);
  await expect(aloc(page).locator(".aloca-ameaca")).toHaveCount(1);
  await semTransbordo(page, "section.tela-alocacao");
});

test("ameaça já examinada não marca", async ({ page }) => {
  const p = comAmeaca();
  p.alertas[0].examinado = true;
  p.alertas[0].examinado_em = p.ultima_rodada.data;
  await abrirOlho(page, { hash: "#alocacao", payload: p });
  await olhoPronto(page);
  await expect(aloc(page).locator('a[href="#ativo/ITSA4"]')).toHaveCount(1);
  await expect(aloc(page).locator(".aloca-ameaca")).toHaveCount(0);
});

test("ameaça em posição fora da política marca a linha do bloco", async ({ page }) => {
  await abrirOlho(page, { hash: "#alocacao", payload: payload((p) => { p.alertas[0].ticker = "HGLG11"; p.vigiados.HGLG11 = "fnet"; }) });
  await olhoPronto(page);
  await expect(bloco(page).locator('a[href="#ativo/HGLG11"] .aloca-ameaca')).toBeVisible();
});
