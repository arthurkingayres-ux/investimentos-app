import { test, expect, Page } from "@playwright/test";
import { cifrar } from "./comite-comum";
import { abrirOlho, AbrirOlho, comPosicoes, evento, payload, semTransbordo } from "./olho-comum";

// 7a.CV.3 (spec 7a.CV §4.5): o evento societário que o Olho marcou, no Hoje e na
// aba Olho do ativo. Fixtures SINTÉTICAS (repo público): FUND11, EMPR3 e NOVO11
// são inventados.

test.use({ viewport: { width: 390, height: 844 }, timezoneId: "America/Sao_Paulo" });

const COPY_PROIBIDA = /recomenda|compr[ea]|vend[ae]|—|–/i;
const AGORA = "2026-12-22T12:00:00-03:00";

const linhas = (page: Page) => page.locator('[data-testid^="pede-atencao-evento:"]');
const comEventos = (...es: any[]) => payload((p) => { p.eventos = es; });
const dados = (page: Page, expr: string) =>
  page.evaluate((e) => new Function("d", "return " + e)((window as any).Alpine.$data(document.body)), expr);

// O payload do Olho e o índice de dossiês chegaram: sem isto "ausente" passaria vácuo.
async function chegou(page: Page) {
  await page.waitForFunction(() => {
    const d = (window as any).Alpine?.$data(document.body);
    return !!d && !!d.olho && d.dossieIndice.length > 0;
  });
  await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => ok(null))));
}
async function abrir(page: Page, es: any[], o: AbrirOlho = {}) {
  await abrirOlho(page, { payload: comEventos(...es), portfolio: comPosicoes("FUND11", "EMPR3"), agora: AGORA, ...o });
  await chegou(page);
}

test.describe("Evento no Hoje: o texto", () => {
  const base = { data_entrega: "2026-12-10" };
  for (const [nome, e, texto] of [
    ["aprovado com data e destino", { data_efetiva: "2026-12-17", ativo_destino: "NOVO11" }, "incorporação pelo NOVO11 em 17/12"],
    ["aprovado sem data", { tipo: "liquidacao" }, "liquidação aprovada, sem data definida"],
    ["proposto sem data, masculino", { tipo: "grupamento", estagio: "proposto" }, "grupamento proposto, sem data definida"],
    ["efetivado com data e destino", { estagio: "efetivado", data_efetiva: "2026-12-17", ativo_destino: "NOVO11" }, "incorporação pelo NOVO11 concluída em 17/12"],
    ["cancelado", { tipo: "liquidacao", estagio: "cancelado", data_entrega: "2026-12-20" }, "liquidação cancelada"],
    ["efetivado sem data", { tipo: "desdobramento", estagio: "efetivado" }, "desdobramento concluído"],
    ["proposto com data não se diz certo", { tipo: "cisao", estagio: "proposto", data_efetiva: "2026-12-30" }, "cisão proposta para 30/12"],
    ["data de outro ano leva o ano", { tipo: "conversao", ativo_destino: "NOVO11", data_efetiva: "2027-01-05" }, "troca de ticker para o NOVO11 em 05/01/2027"],
    ["fechamento de capital", { tipo: "fechamento_de_capital" }, "fechamento de capital aprovado, sem data definida"],
    ["destino em evento sem troca", { tipo: "grupamento", ativo_destino: "NOVO11", data_efetiva: "2026-12-30" }, "grupamento em 30/12"],
  ] as const) {
    test(nome, async ({ page }) => {
      await abrir(page, [evento({ ...base, ...e })]);
      await expect(linhas(page)).toHaveCount(1);
      await expect(linhas(page).locator(".pede-atencao__texto")).toHaveText("◆FUND11: " + texto);
      await expect(linhas(page).locator(".olho-glifo")).toHaveAttribute("aria-hidden", "true");
      expect(await linhas(page).innerText()).not.toMatch(COPY_PROIBIDA);
    });
  }

  test("tipo ou estágio que o app não conhece: sem linha, e o conhecido segue", async ({ page }) => {
    await abrir(page, [evento({ tipo: "outro" }), evento({ estagio: "outro", tipo: "cisao" }), evento({ ticker: "EMPR3" })]);
    await expect(linhas(page)).toHaveCount(1);
    await expect(linhas(page)).toContainText("EMPR3");
  });
});

test.describe("Evento no Hoje: a vigência, com o relógio travado", () => {
  // [nome, evento, último dia dentro, primeiro dia fora]
  for (const [nome, e, dentro, fora] of [
    ["com data: 7 dias depois dela", { data_efetiva: "2026-12-17", data_entrega: "2026-01-02" }, "2026-12-24", "2026-12-25"],
    ["efetivado com data: a mesma regra", { estagio: "efetivado", data_efetiva: "2026-12-17", data_entrega: "2026-12-20" }, "2026-12-24", "2026-12-25"],
    ["sem data: 90 dias da entrega", { data_entrega: "2026-12-10" }, "2027-03-10", "2027-03-11"],
    ["efetivado sem data: 90 dias da entrega", { estagio: "efetivado", data_entrega: "2026-12-10" }, "2027-03-10", "2027-03-11"],
    ["cancelado: 7 dias da entrega, mesmo com data", { estagio: "cancelado", data_entrega: "2026-12-10", data_efetiva: "2027-06-01" }, "2026-12-17", "2026-12-18"],
    ["entrega que não é data: vale a da rodada", { data_entrega: "n/d", data_rodada: "2026-12-10" }, "2027-03-10", "2027-03-11"],
  ] as const) {
    test(nome, async ({ page }) => {
      await abrir(page, [evento(e)], { agora: `${dentro}T23:30:00-03:00` });
      await expect(linhas(page)).toHaveCount(1);
      // App aberto na virada do dia: a linha sai sem recarregar nem trocar de tela.
      await page.clock.setFixedTime(new Date(`${fora}T00:00:05-03:00`));
      await expect(linhas(page)).toHaveCount(0);
    });
  }

  test("vencida no Hoje, continua na aba Olho do ativo", async ({ page }) => {
    await abrir(page, [evento({ data_entrega: "2026-01-10" })]);
    await expect(linhas(page)).toHaveCount(0);
    await page.evaluate(() => (location.hash = "#/ativo/FUND11/olho"));
    await expect(page.getByTestId("ativo-evento")).toBeVisible();
  });
});

test.describe("Evento no Hoje: lugar e destino do toque", () => {
  test("depois das teses sob ameaça, antes da vigília parada", async ({ page }) => {
    const p = comEventos(evento({ data_entrega: "2026-12-10" }));
    p.ultima_rodada.data = "2026-12-01";
    await abrir(page, [], { payload: p });
    await expect(linhas(page)).toHaveCount(1);
    const ids = await page.locator('.pede-atencao__lista [data-testid^="pede-atencao-"]').evaluateAll((els) => els.map((e) => e.getAttribute("data-testid")));
    expect(ids.slice(0, 3)).toEqual(["pede-atencao-vigilia:EMPR3", "pede-atencao-evento:FUND11:incorporacao", "pede-atencao-vigilia-parada"]);
  });

  test("ativo na carteira: leva à aba Olho dele, alvo de 44 px", async ({ page }) => {
    const erros: string[] = [];
    await abrir(page, [evento({ ativo_destino: "EMPR3" })], { erros });
    const l = linhas(page);
    await expect(l).toHaveAttribute("href", "#/ativo/FUND11/olho");
    expect((await l.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await l.click();
    await expect(page.locator(".tela-ativo-olho").getByTestId("ativo-evento")).toBeVisible();
    expect(erros).toEqual([]);
  });

  test("ativo que saiu da carteira: leva ao de destino, que mostra o bloco com a origem", async ({ page }) => {
    await abrir(page, [evento({ ativo_destino: "EMPR3" })], { portfolio: comPosicoes("EMPR3") });
    await expect(linhas(page)).toHaveAttribute("href", "#/ativo/EMPR3/olho");
    await linhas(page).click();
    await expect(page.getByTestId("ativo-evento")).toContainText("FUND11");
  });

  test("nenhum dos dois tem tela: texto sem link", async ({ page }) => {
    await abrir(page, [evento({ ativo_destino: "NOVO11" })], { portfolio: comPosicoes("NOVO11") }); // posição sem dossiê
    await expect(linhas(page)).toHaveCount(1);
    expect(await linhas(page).evaluate((el) => el.tagName)).toBe("P");
    await expect(linhas(page).locator(".pede-atencao__texto")).toHaveText("◆FUND11: incorporação pelo NOVO11 aprovada, sem data definida");
  });
});

test.describe("Evento na aba Olho", () => {
  const e = evento({ data_efetiva: "2026-12-17", ativo_destino: "EMPR3", data_entrega: "2026-12-10" });

  test("na origem: tipo, estágio, data, destino, trecho e link, no topo da aba", async ({ page }) => {
    await abrir(page, [e], { hash: "#/ativo/FUND11/olho" });
    const b = page.getByTestId("ativo-evento");
    await expect(b.getByRole("heading", { name: "Evento societário" })).toBeVisible();
    await expect(b.locator(".olho-alerta__grau")).toHaveText(/^\s*◆\s*Incorporação aprovada\s*$/);
    await expect(b.locator("dl > div")).toHaveText([/^\s*Data efetiva\s*17\/12\/2026\s*$/, /^\s*Ativo de destino\s*EMPR3\s*$/]);
    await expect(b.locator(".olho-trecho")).toHaveText("“a assembleia aprovou a incorporação do Fundo”");
    const a = b.locator("a");
    await expect(a).toHaveText("Fato relevante de exemplo");
    await expect(a).toHaveAttribute("href", "https://exemplo.invalid/doc/900010");
    await expect(a).toHaveAttribute("rel", /noopener/);
    expect((await a.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(b).toContainText("10/12 · Fato Relevante");
    expect(await b.innerText()).not.toMatch(COPY_PROIBIDA);
    const secoes = await page.locator(".tela-ativo-olho .dossie-corpo > section").evaluateAll((els) => els.map((x) => x.getAttribute("data-testid") || x.className));
    expect(secoes.slice(0, 3)).toEqual(["ativo-evento", "dossie-vigilia", "dossie-tl"]);
  });

  test("no destino: o mesmo bloco, com a origem nomeada", async ({ page }) => {
    await abrir(page, [e], { hash: "#/ativo/EMPR3/olho" });
    await expect(page.getByTestId("ativo-evento").locator("dl > div")).toHaveText(
      [/Ativo de origem\s*FUND11/, /Data efetiva\s*17\/12\/2026/, /Ativo de destino\s*EMPR3/]);
  });

  test("sem data e sem destino: diz que o documento não traz; ativo alheio não tem bloco", async ({ page }) => {
    await abrir(page, [evento()], { hash: "#/ativo/FUND11/olho" });
    await expect(page.getByTestId("ativo-evento").locator("dl > div")).toHaveText(
      [/Data efetiva\s*sem data definida/, /Ativo de destino\s*não informado no documento/]);
    await page.evaluate(() => (location.hash = "#/ativo/EMPR3/olho"));
    await expect(page.getByTestId("dossie-vigilia")).toBeVisible();
    await expect(page.getByTestId("ativo-evento")).toHaveCount(0);
  });

  test("evento que não tem destino (grupamento): o bloco não fala em destino", async ({ page }) => {
    await abrir(page, [evento({ tipo: "grupamento" })], { hash: "#/ativo/FUND11/olho" });
    await expect(page.getByTestId("ativo-evento").locator("dl > div")).toHaveText([/^\s*Data efetiva\s*sem data definida\s*$/]);
  });

  test("ativo de que a vigília nada diz: a aba existe pelo evento, sem seção vazia", async ({ page }) => {
    const p = comEventos(evento({ ticker: "FUNX11", ativo_destino: "SMAL11" }));
    delete p.vigiados; // payload sem a lista: SMAL11 fica "desconhecido"
    await abrir(page, [], { payload: p, hash: "#/ativo/SMAL11/olho" });
    await expect(page.locator(".tela-ativo-olho nav.faixa-ativo a")).toHaveText(["Posição", "Tese", "Olho"]);
    await expect(page.getByTestId("ativo-evento")).toBeVisible();
    await expect(page.getByTestId("dossie-vigilia")).toHaveCount(0);
  });
});

test("payload sem a lista `eventos` (app novo, payload velho): Hoje e aba abrem, sem erro e sem evento", async ({ page }) => {
  const erros: string[] = [];
  const p = payload();
  delete p.eventos;
  await abrir(page, [], { payload: p, erros });
  await expect(page.getByTestId("pede-atencao-vigilia:EMPR3")).toBeVisible();
  await expect(linhas(page)).toHaveCount(0);
  await page.evaluate(() => (location.hash = "#/ativo/FUND11/olho"));
  await expect(page.getByTestId("dossie-vigilia")).toBeVisible();
  await expect(page.getByTestId("ativo-evento")).toHaveCount(0);
  expect(erros).toEqual([]);
});

test.describe("Decisão (e): o Olho que não carregou e a cópia guardada", () => {
  test("Olho em erro: linha de texto no Hoje; carregado: sem a linha", async ({ page }) => {
    await abrirOlho(page, { status: 503 });
    const l = page.getByTestId("pede-atencao-vigilia-erro");
    await expect(l).toHaveText("A vigília não carregou");
    expect(await l.evaluate((el) => el.tagName)).toBe("P");
    await page.unroute("**/olho");
    await page.route("**/olho", (r) => r.fulfill({ status: 200, contentType: "application/json",
      body: JSON.stringify({ cifra: cifrar(JSON.stringify(payload())), gravada_em: new Date().toISOString() }) }));
    await dados(page, "d.olhoCarregar()");
    await expect(page.getByTestId("pede-atencao-vigilia:EMPR3")).toBeVisible();
    await expect(l).toHaveCount(0);
  });

  test("cópia do aparelho: a aba diz de quando é, no dia do aparelho", async ({ page }) => {
    // 01:00 UTC de 16/12 é 22:00 de 15/12 em São Paulo.
    await abrirOlho(page, { doCache: true, gravadaEm: "2026-12-16T01:00:00Z", hash: "#/ativo/EMPR3/olho" });
    await expect(page.getByTestId("olho-cache")).toHaveText("Sem conexão: mostrando a vigília guardada em 15/12.");
  });

  test("resposta da rede: sem o aviso, e ele sai quando a rede volta", async ({ page }) => {
    const resposta = page.waitForResponse("**/olho");
    await abrirOlho(page, { doCache: true, hash: "#/ativo/EMPR3/olho" });
    await expect(page.getByTestId("olho-cache")).toBeVisible();
    // A rede devolve a MESMA cifra da cópia guardada: é o caso real entre duas rodadas.
    const body = await (await resposta).text();
    await page.route("**/olho", (r) => r.fulfill({ status: 200, contentType: "application/json", body }));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(page.getByTestId("olho-cache")).toHaveCount(0);
    await expect(page.getByTestId("dossie-vigilia")).toBeVisible();
  });

  test("Tentar de novo: desabilitado com Buscando… enquanto carrega, e volta se falhar", async ({ page }) => {
    await abrirOlho(page, { status: 503, hash: "#/ativo/EMPR3/olho" });
    const b = page.getByTestId("ativo-olho-erro").getByRole("button");
    await expect(b).toHaveText("Tentar de novo");
    await expect(b).toBeEnabled();
    let soltar!: () => void;
    const trava = new Promise<void>((ok) => (soltar = ok));
    await page.route("**/olho", async (r) => { await trava; await r.fulfill({ status: 503, body: "" }); });
    await b.click();
    await expect(b).toHaveText("Buscando…");
    await expect(b).toBeDisabled();
    soltar();
    await expect(b).toHaveText("Tentar de novo");
    await expect(b).toBeEnabled();
  });
});

test("Bloquear sessão apaga o evento, a marca de cópia e a busca em voo", async ({ page }) => {
  await abrirOlho(page, { payload: comEventos(evento()), doCache: true, gravadaEm: "2026-12-16T01:00:00Z" });
  await chegou(page);
  expect(await dados(page, "[d.olhoEventosDoHoje().length, d.olhoDoCache, d.olhoGravadaEm]")).toEqual([1, true, "2026-12-16T01:00:00Z"]);
  await page.route("**/olho", () => {}); // busca que não termina
  await dados(page, "void d.olhoCarregar()");
  expect(await dados(page, "d.olhoBuscando")).toBe(true);
  await dados(page, "d._limparEstadoSensivel()");
  expect(await dados(page, "[d.olho, d.olhoEventosDoHoje().length, d.olhoDoCache, d.olhoGravadaEm, d.olhoBuscando]")).toEqual([null, 0, false, null, false]);
});

test.describe("Evento: 375 e 320 px, claro e Plantão", () => {
  for (const tema of [null, "dark"] as const) for (const width of [375, 320]) {
    test(`${width} px ${tema ?? "claro"}: sem transbordo`, async ({ page }) => {
      await page.setViewportSize({ width, height: 667 });
      const n = `${width}-${tema ?? "claro"}`;
      await abrirOlho(page, {
        tema, doCache: true, portfolio: comPosicoes("FUND11", "EMPR3"),
        payload: comEventos(evento({ ativo_destino: "EMPR3" }), evento({ ticker: "OUTR3", tipo: "fechamento_de_capital", estagio: "proposto" })),
      });
      await expect(linhas(page)).toHaveCount(2);
      await semTransbordo(page, ".raiox");
      await page.screenshot({ path: `test-results/evento-hoje-${n}.png` });
      await page.evaluate(() => (location.hash = "#/ativo/FUND11/olho"));
      await expect(page.getByTestId("ativo-evento")).toBeVisible();
      await semTransbordo(page, ".tela-ativo-olho .dossie-corpo");
      await page.waitForTimeout(500); // fim da transição de entrada
      await page.screenshot({ path: `test-results/evento-aba-${n}.png`, fullPage: true });
    });
  }
});
