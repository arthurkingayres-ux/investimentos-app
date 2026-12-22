import { test, expect, Page } from "@playwright/test";
import { abrirOlho, payload, ddmm, isoDiasAtras, semTransbordo } from "./olho-comum";

// 7a.BX.4 Task 4.2: o Olho no app (spec 7a.BX §13.1, D1). Fixture SINTÉTICA
// (EMPR3, FUND11), cifrada na hora; GET /olho é falso (page.route).

test.use({ viewport: { width: 390, height: 844 } });

const COPY_PROIBIDA = /recomenda|compre|venda|—|–/i;

async function textoDaTela(page: Page, sel: string) {
  return (await page.locator(sel).innerText()).replace(/\s+/g, " ");
}

test.describe("Olho: Hoje", () => {
  // 7a.CT.2 (spec 7a.CT §5.4): uma linha por ativo com ameaça pendente no "Pede
  // atenção", com o glifo ▲; a linha inteira é o link e leva à tela do ativo
  // (a tela da Vigília saiu).
  test("tese sob ameaça não examinada: a linha do ativo no Pede atenção, glifo + texto, leva ao ativo", async ({ page }) => {
    const erros: string[] = [];
    await abrirOlho(page, { erros });
    const linha = page.getByTestId("pede-atencao-vigilia:EMPR3");
    await expect(linha).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('[data-testid^="pede-atencao-vigilia"]')).toHaveCount(1);
    await expect(linha).toHaveText(/^\s*▲\s*EMPR3: tese sob ameaça\s*›\s*$/);
    await expect(linha.locator(".olho-glifo")).toHaveAttribute("aria-hidden", "true");
    const caixa = await linha.boundingBox();
    expect(caixa!.height).toBeGreaterThanOrEqual(44);
    // Abaixo do hero (a linha de frescor vive nele).
    const hero = await page.locator("#hero").boundingBox();
    expect(caixa!.y).toBeGreaterThan(hero!.y + hero!.height);
    await linha.click();
    await expect(page).toHaveURL(/#ativo\/EMPR3$/);
    await expect(page.locator(".tela-ativo")).toBeVisible();
    // Do ativo, a aba Olho mostra o alerta.
    await page.locator(".tela-ativo nav.faixa-ativo a", { hasText: "Olho" }).click();
    await expect(page.getByTestId("dossie-vigilia")).toBeVisible({ timeout: 10_000 });
    expect(erros).toEqual([]);
  });

  test("ameaça já examinada, ou só observar: nenhuma linha de vigília no DOM", async ({ page }) => {
    await abrirOlho(page, {
      payload: payload((p) => {
        p.alertas[0].examinado = true;
        p.alertas[0].examinado_em = isoDiasAtras(1);
      }),
    });
    // Controle: o payload chegou (o índice do Diagnóstico o lê).
    await page.evaluate(() => (location.hash = "#/raiox/diagnostico"));
    await expect(page.getByTestId("diag-indice-olho")).toContainText("nenhuma tese sob ameaça", { timeout: 10_000 });
    await page.evaluate(() => (location.hash = ""));
    await expect(page.locator(".raiox")).toBeVisible();
    await expect(page.locator('[data-testid^="pede-atencao-vigilia"]')).toHaveCount(0);
  });

  test("vigília atrasada (mais de 10 dias): linha sem link no Hoje, aviso no ativo e no índice", async ({ page }) => {
    const velha = isoDiasAtras(12);
    await abrirOlho(page, { payload: payload((p) => (p.ultima_rodada.data = velha)) });
    const parada = page.getByTestId("pede-atencao-vigilia-parada");
    await expect(parada).toHaveText(`A vigília está parada: última leitura em ${ddmm(velha)}, há 12 dias.`, { timeout: 10_000 });
    expect(await parada.evaluate((el) => el.tagName)).toBe("P");
    await page.evaluate(() => (location.hash = "#/ativo/EMPR3/olho"));
    await expect(page.getByTestId("dossie-vigilia").locator(".olho-aviso--atraso")).toHaveText(
      `A vigília está parada: a última leitura foi em ${ddmm(velha)}, há 12 dias. Nada lido depois disso aparece aqui.`,
      { timeout: 10_000 },
    );
    await page.evaluate(() => (location.hash = "#/raiox/diagnostico"));
    await expect(page.getByTestId("diag-indice-olho")).toContainText("a vigília está parada");
  });

  test("controle do atraso: 10 dias ainda não é atraso", async ({ page }) => {
    await abrirOlho(page, { hash: "#/ativo/EMPR3/olho", payload: payload((p) => (p.ultima_rodada.data = isoDiasAtras(10))) });
    await expect(page.getByTestId("dossie-vigilia")).toBeVisible({ timeout: 10_000 });
    await expect(page.locator(".olho-aviso--atraso")).toHaveCount(0);
    await page.evaluate(() => (location.hash = ""));
    await expect(page.locator(".raiox")).toBeVisible();
    await expect(page.getByTestId("pede-atencao-vigilia-parada")).toHaveCount(0);
  });
});

// 7a.CT.2: os estados que a tela #olho mostrava, agora na aba Olho do ativo. O
// estado da rodada (fontes em conjunto, fila, lista de "sem efeito") deixou de
// ter tela (spec 7a.CT §5.6).
test.describe("Olho: os estados na aba do ativo", () => {
  test("alerta: link para a fonte oficial, citação e estado; sem verbo de ordem", async ({ page }) => {
    await abrirOlho(page, { hash: "#/ativo/EMPR3/olho" });
    const a = page.getByTestId("dossie-vigilia").locator(".olho-alerta");
    await expect(a).toHaveCount(1, { timeout: 10_000 });
    const titulo = a.locator(".olho-alerta__titulo");
    await expect(titulo).toHaveAttribute("href", "https://exemplo.invalid/doc/900001");
    await expect(titulo).toHaveAttribute("target", "_blank");
    await expect(titulo).toHaveAttribute("rel", /noopener/);
    await expect(a.locator(".olho-trecho")).toHaveText("“a Companhia revisa sua estimativa de margem para 18%”");
    expect(await textoDaTela(page, '[data-testid="dossie-vigilia"]')).not.toMatch(COPY_PROIBIDA);
  });

  test("nunca rodou (KV sem a chave): a aba diz quando roda a primeira vigília", async ({ page }) => {
    await abrirOlho(page, { payload: null, hash: "#/ativo/EMPR3/olho" });
    await expect(page.getByTestId("dossie-vigilia").locator(".dossie-vigilia__nota")).toHaveText(/^A primeira vigília roda na segunda \d{2}\/\d{2}\.$/, { timeout: 10_000 });
    await expect(page.getByTestId("dossie-vigilia-rodape")).toHaveCount(0);
  });

  test("rodou sem novidade: nenhum alerta em aberto", async ({ page }) => {
    await abrirOlho(page, {
      hash: "#/ativo/EMPR3/olho",
      payload: payload((p) => {
        p.ultima_rodada.novidades = 0;
        p.ultima_rodada.lidos = 0;
        p.alertas = [];
      }),
    });
    await expect(page.getByTestId("dossie-vigilia-sem-alerta")).toHaveText("Nenhum alerta em aberto.", { timeout: 10_000 });
    await expect(page.locator(".olho-alerta")).toHaveCount(0);
  });

  test("fonte que respondeu vazio: o ativo dela diz que não foi vigiado", async ({ page }) => {
    await abrirOlho(page, { hash: "#/ativo/EMPR3/olho", payload: payload((p) => (p.ultima_rodada.fontes.cvm.estado = "muda")) });
    await expect(page.getByTestId("dossie-vigilia")).toContainText("CVM respondeu vazio nesta semana: este ativo não foi vigiado.", { timeout: 10_000 });
  });

  test("falha de leitura nomeia o documento no ativo", async ({ page }) => {
    await abrirOlho(page, {
      hash: "#/ativo/EMPR3/olho",
      payload: payload((p) => {
        p.falhas_leitura = [{ chave: "cvm:9", ticker: "EMPR3", fonte: "cvm", categoria: "Fato Relevante",
          data_entrega: isoDiasAtras(5), data_rodada: isoDiasAtras(2), titulo: "Documento de exemplo", url: "https://exemplo.invalid/doc/9", motivo: "" }];
      }),
    });
    const nota = page.getByTestId("dossie-vigilia").locator(".dossie-vigilia__nota", { hasText: "Não foi possível ler" });
    await expect(nota).toHaveText("Não foi possível ler: Documento de exemplo", { timeout: 10_000 });
    await expect(nota.locator("a")).toHaveAttribute("href", "https://exemplo.invalid/doc/9");
  });

  test("alerta examinado mostra a data do Relatório", async ({ page }) => {
    const quando = isoDiasAtras(1);
    await abrirOlho(page, {
      hash: "#/ativo/EMPR3/olho",
      payload: payload((p) => {
        p.alertas[0].examinado = true;
        p.alertas[0].examinado_em = quando;
      }),
    });
    const est = page.locator('.olho-alerta[data-grau="tese_sob_ameaca"] .olho-alerta__estado');
    await expect(est).toHaveText(`examinado no Relatório de ${ddmm(quando)}`, { timeout: 10_000 });
    await expect(est).toHaveClass(/is-examinado/);
  });

  test("erro ao carregar o Olho: frase e Tentar de novo (44 px)", async ({ page }) => {
    await abrirOlho(page, { hash: "#/ativo/EMPR3/olho", status: 500 });
    const erro = page.getByTestId("ativo-olho-erro");
    await expect(erro).toContainText("Não foi possível carregar o que o Olho acompanha.", { timeout: 10_000 });
    const b = await erro.getByRole("button", { name: "Tentar de novo" }).boundingBox();
    expect(b!.height).toBeGreaterThanOrEqual(44);
  });

  test("Bloquear sessão apaga o claro do Olho", async ({ page }) => {
    await abrirOlho(page, { hash: "#/ativo/EMPR3/olho" });
    await expect(page.getByTestId("dossie-vigilia")).toBeVisible({ timeout: 10_000 });
    const depois = await page.evaluate(() => {
      const raiz = document.querySelector("[x-data]") as any;
      const d = (window as any).Alpine.$data(raiz);
      d._limparEstadoSensivel();
      return { olho: d.olho, estado: d.olhoEstado };
    });
    expect(depois).toEqual({ olho: null, estado: "ausente" });
  });
});

test.describe("Olho: o dossiê", () => {
  test("seção Vigília abaixo da tese: alerta, citação (não grifo) e rodapé", async ({ page }) => {
    const p = payload();
    await abrirOlho(page, { payload: p, hash: "#/ativo/EMPR3/olho" });
    const v = page.getByTestId("dossie-vigilia");
    await expect(v).toBeVisible({ timeout: 10_000 });
    // 7a.CT.1, aba Olho: a vigília, depois o diário (a linha do tempo).
    const ordem = await page.locator(".tela-ativo-olho .dossie-corpo > section").evaluateAll((els) => els.map((e) => e.className));
    expect(ordem.slice(0, 2)).toEqual(["dossie-vigilia", "dossie-tl"]);
    const a = v.locator(".olho-alerta");
    await expect(a).toHaveCount(1);
    await expect(a.locator(".olho-alerta__grau")).toHaveText(/▲\s*Tese sob ameaça\s*12\/11 · Fato Relevante/);
    await expect(a.locator(".olho-alerta__estado")).toHaveText("aguarda o reexame");
    await expect(page.locator(".tela-ativo-olho .grifo")).toHaveCount(0); // citação, nunca grifo
    await expect(v.getByTestId("dossie-vigilia-rodape")).toHaveText(
      `Vigiado desde ${ddmm(p.primeira_rodada)} · última vigília ${ddmm(p.ultima_rodada.data)} · 1 documento lido sem efeito`,
    );
  });

  test("dossiê de ETF: fora da vigília", async ({ page }) => {
    await abrirOlho(page, { hash: "#/ativo/SMAL11/olho" });
    await expect(page.getByTestId("dossie-vigilia-fora")).toHaveText("Fora da vigília: ETF não tem fato de empresa.", { timeout: 10_000 });
  });

  test("payload anterior à BX.4 (sem vigiados): ETF sem seção, vigiado ainda mostra alerta", async ({ page }) => {
    const p = payload((x) => {
      delete x.vigiados;
      delete x.primeira_rodada;
    });
    await abrirOlho(page, { payload: p, hash: "#/ativo/SMAL11/olho" });
    await expect(page.locator(".tela-ativo-olho .dossie-corpo")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("dossie-vigilia")).toHaveCount(0);
    await page.evaluate(() => (location.hash = "#/ativo/EMPR3/olho"));
    await expect(page.getByTestId("dossie-vigilia-rodape")).toHaveText(
      `Última vigília ${ddmm(p.ultima_rodada.data)} · 1 documento lido sem efeito`,
      { timeout: 10_000 },
    );
  });

  test("fonte do ativo fora do ar: o dossiê diz que ele não foi vigiado", async ({ page }) => {
    await abrirOlho(page, { hash: "#/ativo/FUND11/olho", payload: payload((p) => (p.ultima_rodada.fontes.fnet.estado = "erro")) });
    await expect(page.getByTestId("dossie-vigilia")).toContainText("fnet sem resposta nesta semana: este ativo não foi vigiado.", { timeout: 10_000 });
  });
});

test.describe("Olho: índice do Diagnóstico", () => {
  // 7a.CT.2: a linha segue com o mesmo texto e deixa de ser link.
  test("linha de estado, fora da lista numerada, sem link", async ({ page }) => {
    const p = payload();
    await abrirOlho(page, { payload: p, hash: "#/raiox/diagnostico" });
    const l = page.getByTestId("diag-indice-olho");
    await expect(l).toHaveText(new RegExp(`O Olho: aconteceu algo com as empresas\\?\\s*Última vigília ${ddmm(p.ultima_rodada.data)}: 1 tese sob ameaça\\.`), { timeout: 10_000 });
    await expect(page.locator(".diag-indice__lista .diag-indice__olho")).toHaveCount(0);
    expect(await l.evaluate((el) => el.tagName)).toBe("P");
    await expect(page.locator("a.diag-indice__olho, .diag-indice__olho a")).toHaveCount(0);
  });
});

test.describe("Olho: prova visual a 320 px, claro e Plantão", () => {
  for (const tema of [null, "dark"] as const) {
    test(`320 px ${tema ?? "claro"}: Hoje e aba Olho sem transbordo`, async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 720 });
      await abrirOlho(page, {
        tema,
        payload: payload((p) => {
          p.ultima_rodada.fontes.fnet.estado = "erro";
          p.fila = 2;
        }),
      });
      await expect(page.getByTestId("pede-atencao-vigilia:EMPR3")).toBeVisible({ timeout: 10_000 });
      await semTransbordo(page, ".raiox");
      await page.getByTestId("pede-atencao-vigilia:EMPR3").screenshot({ path: `test-results/olho-raiox-320-${tema ?? "claro"}.png` });
      await page.evaluate(() => (location.hash = "#/ativo/EMPR3/olho"));
      await expect(page.getByTestId("dossie-vigilia")).toBeVisible({ timeout: 10_000 });
      // 7a.CC.3: a faixa do ativo rola por dentro a 320 px (spec 7a.CC §5.3,
      // "Retorno esperado" não cabe); o que ela esconde está recortado, não
      // transbordado. A prova de transbordo vale para o conteúdo do dossiê, e a
      // caixa da faixa em si fica dentro da viewport.
      await semTransbordo(page, ".tela-ativo-olho .dossie-corpo");
      const faixa = await page.locator(".tela-ativo-olho nav.faixa-ativo").boundingBox();
      expect(faixa!.x + faixa!.width).toBeLessThanOrEqual(320);
      await page.getByTestId("dossie-vigilia").screenshot({ path: `test-results/olho-dossie-320-${tema ?? "claro"}.png` });
    });
  }
});

// Achados do board (7a.BX.4, iteração 1).
test.describe("Olho: bordas da busca e das datas", () => {
  test("bloqueio com a busca em voo: nada é gravado depois do bloqueio", async ({ page }) => {
    await abrirOlho(page);
    await page.waitForFunction(() => {
      const d = (window as any).Alpine.$data(document.querySelector("[x-data]"));
      return d.olhoEstado !== "carregando" && d.olhoEstado !== "ausente";
    });
    // Nova busca lenta (KV sem a chave), bloqueio no meio dela.
    await page.unroute("**/olho");
    await page.route("**/olho", async (r) => {
      await new Promise((ok) => setTimeout(ok, 800));
      await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ cifra: null, gravada_em: null }) });
    });
    const depois = await page.evaluate(async () => {
      const d = (window as any).Alpine.$data(document.querySelector("[x-data]"));
      d._limparEstadoOlho();
      const busca = d.olhoCarregar();
      d._limparEstadoSensivel();
      await busca;
      return { olho: d.olho, estado: d.olhoEstado };
    });
    expect(depois).toEqual({ olho: null, estado: "ausente" });
  });

  test("busca antiga que termina depois do bloqueio não derruba a busca nova em voo", async ({ page }) => {
    await abrirOlho(page);
    await page.waitForFunction(() => {
      const d = (window as any).Alpine.$data(document.querySelector("[x-data]"));
      return d.olhoEstado !== "carregando" && d.olhoEstado !== "ausente";
    });
    let atraso = 300;
    await page.unroute("**/olho");
    await page.route("**/olho", async (r) => {
      const ms = atraso;
      atraso += 900; // a segunda busca termina bem depois da primeira
      await new Promise((ok) => setTimeout(ok, ms));
      await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ cifra: null, gravada_em: null }) });
    });
    const mesma = await page.evaluate(async () => {
      const d = (window as any).Alpine.$data(document.querySelector("[x-data]"));
      const antiga = d.olhoCarregar();
      d._limparEstadoOlho(); // bloqueio só do Olho: o segredo segue em memória
      const nova = d.olhoCarregar();
      await antiga; // a antiga termina com a nova ainda em voo
      return d.olhoCarregar() === nova;
    });
    expect(mesma).toBe(true);
  });

  for (const [agora, esperado] of [
    ["2026-11-15T12:00:00-03:00", "16/11"], // domingo: a segunda seguinte
    ["2026-11-16T07:00:00-03:00", "16/11"], // segunda: hoje
    ["2026-11-24T12:00:00-03:00", "30/11"], // terça: virada para a segunda do fim do mês
  ] as const) {
    test(`nunca rodou em ${agora.slice(0, 10)}: a primeira vigília é segunda ${esperado}`, async ({ page }) => {
      await page.clock.setFixedTime(new Date(agora));
      await abrirOlho(page, { payload: null, hash: "#/ativo/EMPR3/olho" });
      await expect(page.getByTestId("dossie-vigilia").locator(".dossie-vigilia__nota")).toHaveText(`A primeira vigília roda na segunda ${esperado}.`, { timeout: 10_000 });
    });
  }
});
