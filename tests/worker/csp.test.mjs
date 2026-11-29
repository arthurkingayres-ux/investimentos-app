// 7a.CK.3 Task 3.2: camada (b) da CSP. O `_headers` da raiz NAO e aplicado as
// respostas que o Worker gera (doc da Cloudflare, confirmada por context7), e
// as quatro rotas do `assets.run_worker_first` -- /comite/*, /olho, /reserva,
// /conferencia -- sao exatamente essas. Elas levam os mesmos cabecalhos por
// `comCabecalhosDeSeguranca`.
//
// O valor esperado sai do PROPRIO `_headers`, parseado do disco, nunca de uma
// string repetida aqui: assim um `_headers` editado sem o Worker fica vermelho,
// que e a divergencia real a travar. A identidade e nos DOIS sentidos -- o
// conjunto de nomes do `_headers` e o conjunto que o Worker aplica tem de ser
// o mesmo, senao um cabecalho novo so no Worker (ou so no arquivo) passaria.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import worker, { CABECALHOS_DE_SEGURANCA } from "../../worker/index.js";
import { parsearHeaders } from "../_headers.mjs";
import { assinarJwt, cifraFicticia, claimsValidas, envBase, fetchFalso, kvMemoria, parDeChaves } from "./helpers.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

// O parser e o MESMO de `tests/e2e/csp.spec.ts` -- `tests/_headers.mjs`, um so
// modulo nas duas suites. A primeira versao desta sub-fase tinha uma copia em
// cada arquivo, e o board pegou o custo: nada ligava os dois espelhos, e eles
// podiam divergir sem um teste ficar vermelho.
const DO_ARQUIVO = parsearHeaders(fs.readFileSync(path.join(RAIZ, "_headers"), "utf8")).get("/*");

const par = await parDeChaves();
const jwt = await assinarJwt(par, claimsValidas());
let kv, env;

beforeEach(() => {
  kv = kvMemoria();
  env = envBase(kv);
  globalThis.fetch = fetchFalso(par);
});

function pedir(caminho, { comJwt = true, method = "GET", corpo } = {}) {
  const headers = comJwt ? { "Cf-Access-Jwt-Assertion": jwt } : {};
  const init = { method, headers };
  if (corpo !== undefined) init.body = JSON.stringify(corpo);
  return worker.fetch(new Request(`https://app.exemplo.invalid${caminho}`, init), env, {});
}

function conferir(resposta, rotulo) {
  for (const [nome, valor] of DO_ARQUIVO) {
    assert.equal(resposta.headers.get(nome), valor, `${rotulo}: ${nome}`);
  }
}

test("o `_headers` do disco traz os tres cabecalhos (controle positivo do insumo)", () => {
  // Sem isto, um `_headers` vazio tornaria TODO `conferir` vacuo: zero
  // iteracoes, zero asserts, verde (`finding_invariante_correta_sem_teste_...`).
  assert.ok(DO_ARQUIVO, "bloco /* no _headers");
  assert.deepEqual(
    [...DO_ARQUIVO.keys()].sort(),
    ["content-security-policy", "referrer-policy", "x-content-type-options"],
  );
});

test("o Worker aplica exatamente o conjunto de nomes do `_headers`", () => {
  assert.deepEqual(
    Object.keys(CABECALHOS_DE_SEGURANCA).map((n) => n.toLowerCase()).sort(),
    [...DO_ARQUIVO.keys()].sort(),
  );
  for (const [nome, valor] of Object.entries(CABECALHOS_DE_SEGURANCA)) {
    assert.equal(valor, DO_ARQUIVO.get(nome.toLowerCase()), nome);
  }
});

test("GET /olho leva os cabecalhos do `_headers`", async () => {
  await kv.put("olho", JSON.stringify({ cifra: cifraFicticia(), gravada_em: "2026-11-24T11:31:00Z" }));
  conferir(await pedir("/olho"), "/olho");
});

test("GET /reserva leva os cabecalhos do `_headers`", async () => {
  conferir(await pedir("/reserva"), "/reserva");
});

test("GET /conferencia leva os cabecalhos do `_headers`", async () => {
  conferir(await pedir("/conferencia"), "/conferencia");
});

test("as tres rotas de /comite/* levam os cabecalhos do `_headers`", async () => {
  conferir(await pedir("/comite/estado"), "/comite/estado");
  conferir(await pedir("/comite/resposta"), "/comite/resposta");
  conferir(
    await pedir("/comite/pedido", { method: "POST", corpo: { cifra: cifraFicticia(), imediato: false } }),
    "/comite/pedido",
  );
});

test("as respostas de ERRO tambem levam: 401, 404, 405, 400 e 429", async () => {
  conferir(await pedir("/olho", { comJwt: false }), "401 sem JWT");
  conferir(await pedir("/comite/nao-existe"), "404");
  conferir(await pedir("/olho", { method: "POST" }), "405");
  conferir(await pedir("/comite/pedido", { method: "POST", corpo: { cifra: "!!", imediato: false } }), "400");
  // O limite e por dia BRT (UTC-3, sem horario de verao desde 2019): a chave
  // que o Worker consulta e a do dia corrente em Brasilia, e so ela produz 429.
  const iso = new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
  await kv.put(`limite:${iso}`, "3");
  const r = await pedir("/comite/pedido", { method: "POST", corpo: { cifra: cifraFicticia(), imediato: false } });
  assert.equal(r.status, 429);
  conferir(r, "429");
});

test("os SUBCAMINHOS das tres rotas (404 atras do Access) tambem levam", async () => {
  // `/olho/*`, `/reserva/*` e `/conferencia/*` estao no `run_worker_first` do
  // wrangler.jsonc: eles NAO vao para os assets, vao para o Worker, e o que o
  // Worker gera o `_headers` nao cobre.
  //
  // O contrato aqui e so `conferir`. A primeira versao deste teste tambem
  // afirmava `status === 404`, e o board (volta 2) mostrou que isso trava a
  // IMPLEMENTACAO: no dia em que `/olho/algo` virar rota de verdade, o teste
  // quebraria pelo status -- pelo motivo errado -- em vez de continuar
  // afirmando o que importa, que e a resposta levar os cabecalhos.
  for (const caminho of ["/olho/x", "/reserva/x", "/conferencia/x"]) {
    conferir(await pedir(caminho), caminho);
  }
});

test("os subcaminhos vao ao Worker, nao aos assets (premissa do teste acima)", async () => {
  // Redundante de proposito, e o board (volta 3) tem razao ao dizer que e
  // redundante: se o desvio para `env.ASSETS` engolisse `/olho/x`, o
  // `conferir` do teste acima JA ficaria vermelho, porque o fake de ASSETS
  // (`helpers.mjs`) nao poe cabecalho nenhum. O que este teste acrescenta e
  // dizer POR QUE ficou vermelho -- "caiu nos assets" em vez de "falta
  // cabecalho" -- e isso vale o custo de tres linhas num guard de seguranca.
  for (const caminho of ["/olho/x", "/reserva/x", "/conferencia/x"]) {
    const r = await pedir(caminho);
    assert.notEqual(await r.text(), "asset", `${caminho} caiu nos assets`);
  }
});

test("os cabecalhos de seguranca NAO sobrescrevem content-type nem cache-control", async () => {
  const r = await pedir("/olho");
  assert.equal(r.headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { cifra: null, gravada_em: null });
});

test("a resposta de ASSET passa intacta: quem a cobre e o `_headers`, nao o Worker", async () => {
  // Posta pelo Worker, ela DIVERGIRIA do `_headers` em silencio no dia em que
  // os dois deixassem de casar; o runtime de Static Assets ja a cobre.
  const r = await pedir("/index.html");
  assert.equal(await r.text(), "asset");
  for (const nome of DO_ARQUIVO.keys()) assert.equal(r.headers.get(nome), null, nome);
});
