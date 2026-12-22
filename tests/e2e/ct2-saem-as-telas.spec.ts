import { test, expect, Page } from "@playwright/test";
import fs from "fs";
import path from "path";
import { abrirOlho, payload } from "./olho-comum";

// 7a.CT.2 Tasks 8 e 9 (spec 7a.CT §5.1, §5.4; critérios 5, 8, 9 e 10). Saem a
// lista de ativos e a tela da Vigília: os hashes antigos redirecionam para a
// Alocação, o Hoje ganha uma linha por ativo sob ameaça, o índice do
// Diagnóstico deixa de ter link para o Olho, e a aba Olho do ativo mostra erro
// com "Tentar de novo" quando o payload do Olho não carrega (decisão do Dr.
// Arthur de 22/12/2026).

test.use({ viewport: { width: 390, height: 844 } });

const RAIZ = path.join(__dirname, "../..");

test.describe("redirecionamentos", () => {
  for (const hash of ["#/carteira/ativos", "#olho"]) {
    test(`${hash} termina em #alocacao, sem faixa do grupo Carteira`, async ({ page }) => {
      const erros: string[] = [];
      await abrirOlho(page, { hash, erros });
      await expect(page).toHaveURL(/#alocacao$/);
      await expect(page.locator("section.tela-alocacao")).toBeVisible();
      await expect(page.locator(".grupo-cab .eyebrow")).toHaveText("Carteira");
      await expect(page.locator(".grupo-cab nav.faixa")).toHaveCount(0);
      expect(erros).toEqual([]);
    });
  }

  test("grupo com mais de uma tela mantém a faixa", async ({ page }) => {
    await abrirOlho(page, { hash: "#rentabilidade" });
    await expect(page.locator(".grupo-cab nav.faixa a")).toHaveCount(4);
  });

  test("deep link no ativo: o ← leva à Alocação", async ({ page }) => {
    // Deep link de verdade: a sessão nasce no ativo (recarga), sem tela de origem.
    await abrirOlho(page, {});
    await page.evaluate(() => { location.hash = "#ativo/VOO"; location.reload(); });
    await expect(page.locator("section.tela-ativo")).toBeVisible({ timeout: 10_000 });
    await page.locator('section.tela-ativo button[aria-label="Voltar"]').click();
    await expect(page).toHaveURL(/#alocacao$/);
    await expect(page.locator("section.tela-alocacao")).toBeVisible();
  });

  test("as duas telas saíram do DOM", async ({ page }) => {
    await abrirOlho(page, {});
    await expect(page.locator("section.tela-ativos")).toHaveCount(0);
    await expect(page.locator("section.tela-olho")).toHaveCount(0);
  });
});

test.describe("Hoje › Pede atenção", () => {
  const duas = () => payload((p) => {
    p.alertas[1].grau = "tese_sob_ameaca"; // FUND11 passa a ser ameaça também
    p.alertas.push({ ...p.alertas[0], chave: "sintetico-extra", titulo: "Segundo documento sintético" }); // 2 alertas do mesmo ativo
  });

  test("uma linha por ativo sob ameaça, cada uma levando ao ativo", async ({ page }) => {
    await abrirOlho(page, { payload: duas() });
    const linhas = page.locator('.raiox a[data-testid^="pede-atencao-vigilia:"]');
    await expect(linhas).toHaveCount(2);
    await expect(page.getByTestId("pede-atencao-vigilia:EMPR3")).toHaveText(/^\s*▲\s*EMPR3: tese sob ameaça\s*›\s*$/);
    await expect(page.getByTestId("pede-atencao-vigilia:EMPR3")).toHaveAttribute("href", "#ativo/EMPR3");
    await expect(page.getByTestId("pede-atencao-vigilia:FUND11")).toHaveAttribute("href", "#ativo/FUND11");
  });

  test("'observar' e ameaça examinada não entram", async ({ page }) => {
    await abrirOlho(page, { payload: payload((p) => { p.alertas[0].examinado = true; p.alertas[0].examinado_em = p.ultima_rodada.data; }) });
    await page.waitForFunction(() => (window as any).Alpine.$data(document.body).olhoEstado === "pronto");
    await expect(page.locator('.raiox [data-testid^="pede-atencao-vigilia"]')).toHaveCount(0);
  });

  test("vigília parada: linha sem link", async ({ page }) => {
    await abrirOlho(page, { payload: payload((p) => { p.ultima_rodada.data = "2026-01-05"; for (const a of p.alertas) a.examinado = true; }) });
    const parada = page.locator(".raiox").getByTestId("pede-atencao-vigilia-parada");
    await expect(parada).toBeVisible();
    await expect(parada).toHaveText(/A vigília está parada/);
    expect(await parada.evaluate((el) => el.tagName)).not.toBe("A");
    await expect(parada).not.toHaveAttribute("href", /.*/);
  });
});

test("índice do Diagnóstico: a linha do Olho segue com o texto e deixa de ser link", async ({ page }) => {
  await abrirOlho(page, { hash: "#/raiox/diagnostico" });
  const linha = page.getByTestId("diag-indice-olho");
  await expect(linha).toBeVisible();
  await expect(linha).toContainText("O Olho: aconteceu algo com as empresas?");
  await expect(linha).toContainText(/Última vigília \d{2}\/\d{2}: 1 tese sob ameaça\./);
  expect(await linha.evaluate((el) => el.tagName)).not.toBe("A");
  await expect(linha.locator("a")).toHaveCount(0);
});

// Linhas (fora de comentário) que citam um dos dois hashes antigos.
function hashesAntigos(texto: string, nome: string): string[] {
  const achados: string[] = [];
  texto.split("\n").forEach((l, i) => {
    if (/^\s*(\/\/|\*|<!--)/.test(l)) return; // comentário
    if (/["'`]#olho["'`?]|#\/carteira\/ativos/.test(l)) achados.push(`${nome}:${i + 1}: ${l.trim()}`);
  });
  return achados;
}

test("com a sessão aberta, voltar ao app busca o Olho de novo", async ({ page }) => {
  await abrirOlho(page, {});
  await expect(page.getByTestId("pede-atencao-vigilia:EMPR3")).toBeVisible();
  // A rodada seguinte mudou a ameaça de ativo enquanto o app estava em segundo plano.
  const { cifrar } = await import("./comite-comum");
  await page.unroute("**/olho");
  await page.route("**/olho", (r) => r.fulfill({
    status: 200, contentType: "application/json",
    body: JSON.stringify({ cifra: cifrar(JSON.stringify(payload((p) => { p.alertas[0].ticker = "OUTR3"; }))), gravada_em: new Date().toISOString() }),
  }));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByTestId("pede-atencao-vigilia:OUTR3")).toBeVisible();
  await expect(page.getByTestId("pede-atencao-vigilia:EMPR3")).toHaveCount(0);
});

test("nenhum href para #olho nem #/carteira/ativos em index.html e js/", async () => {
  // Controle positivo: o mesmo varredor acha os dois hashes, e pula comentário.
  expect(hashesAntigos('<a href="#olho">x</a>\n  destino = "#/carteira/ativos";\n// "#olho" em comentário', "controle")).toHaveLength(2);
  const arquivos = ["index.html", ...fs.readdirSync(path.join(RAIZ, "js")).filter((f) => f.endsWith(".js")).map((f) => "js/" + f)];
  expect(arquivos.length).toBeGreaterThan(3);
  const achados: string[] = [];
  for (const a of arquivos) achados.push(...hashesAntigos(fs.readFileSync(path.join(RAIZ, a), "utf-8"), a));
  expect(achados).toEqual([]);
});

test.describe("aba Olho com o payload do Olho indisponível", () => {
  async function abrirSemOlho(page: Page, hash: string) {
    await abrirOlho(page, { status: 503, hash });
    await page.waitForFunction(() => (window as any).Alpine.$data(document.body).olhoEstado === "erro");
  }

  test("o ativo com dossiê mantém a aba Olho", async ({ page }) => {
    await abrirSemOlho(page, "#/dossie/EMPR3");
    const faixa = page.locator("section.tela-dossie nav.faixa-ativo a");
    await expect(faixa).toHaveText(["Posição", "Tese", "Olho"]);
  });

  test("a aba mostra o erro com 'Tentar de novo', e o diário segue de pé", async ({ page }) => {
    await abrirSemOlho(page, "#/ativo/EMPR3/olho");
    const tela = page.locator("section.tela-ativo-olho");
    const erro = tela.getByTestId("ativo-olho-erro");
    await expect(erro).toBeVisible();
    await expect(erro).toContainText("Não foi possível carregar o que o Olho acompanha.");
    await expect(tela.getByRole("heading", { name: "Diário do Olho" })).toBeVisible();
    await expect(tela.getByTestId("dossie-vigilia")).toHaveCount(0);
  });

  test("'Tentar de novo' busca outra vez e, com resposta, a seção aparece", async ({ page }) => {
    await abrirSemOlho(page, "#/ativo/EMPR3/olho");
    await page.unroute("**/olho");
    const { cifrar } = await import("./comite-comum");
    await page.route("**/olho", (r) => r.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ cifra: cifrar(JSON.stringify(payload())), gravada_em: new Date().toISOString() }),
    }));
    const tela = page.locator("section.tela-ativo-olho");
    await tela.getByTestId("ativo-olho-erro").getByRole("button", { name: "Tentar de novo" }).click();
    await expect(tela.getByTestId("dossie-vigilia")).toBeVisible();
    await expect(tela.getByTestId("ativo-olho-erro")).toHaveCount(0);
  });

  test("ativo sem dossiê segue só com a Posição", async ({ page }) => {
    await abrirSemOlho(page, "#ativo/VOO");
    await expect(page.locator("section.tela-ativo")).toBeVisible();
    await expect(page.locator("section.tela-ativo nav.faixa-ativo")).toHaveCount(0);
  });
});
