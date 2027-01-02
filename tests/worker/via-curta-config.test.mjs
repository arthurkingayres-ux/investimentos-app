// Trava do `.claude/via-curta.json`: o verificador central confere que as chaves existem, não
// que fazem sentido. Um `testes: ["**"]` passaria por ele e anularia o teto da faixa. O
// reservado é piso: nada sai de `proibidos` sem spec.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ler = (rel) => JSON.parse(fs.readFileSync(path.join(RAIZ, rel), "utf8"));
const config = ler(".claude/via-curta.json");

// O mesmo motor do verificador: pathspec `:(glob)` do git, nunca regex caseiro.
const casam = (...globs) =>
  globs.length === 0
    ? []
    : execFileSync(
        "git",
        ["-c", "core.quotepath=false", "ls-files", "--", ...globs.map((g) => `:(glob)${g}`)],
        { cwd: RAIZ, encoding: "utf8" },
      )
        .split("\n")
        .filter(Boolean);

const em = (prefixo, nomes, sufixo) => nomes.map((n) => `${prefixo}${n}${sufixo}`);

const TESTES = ["tests/e2e/**/*.spec.ts"];
const PISO = [
  // guards do repo público, gate e o que decide o que se publica
  "tests/pii/**", "scripts/git-hooks/**", ".gitignore", ".assetsignore", "playwright.config.ts",
  // cabeçalhos, autenticação e o Worker
  "_headers", "worker/**", "wrangler.jsonc", "service-worker.js",
  // cifra, dado publicado e as rotas dos envelopes
  "js/crypto.js", "*.json.enc", "olho", "reserva", "conferencia",
  // número de que uma decisão financeira depende, e o que sai do aparelho
  "js/aportar.js", "js/app.js", "js/comite.js",
  // decifram payload e limpam o estado no bloqueio da sessão
  "js/olho.js", "js/reserva.js", "js/conferencia.js",
  // roda no CI com segredo no ambiente
  "scripts/ci/**",
  // código de terceiro
  "js/vendor/**",
  // infraestrutura de teste
  "tests/_headers.mjs", "tests/worker/**", "tests/fixtures/**", "tests/screenshots/**",
  "tests/e2e/*-comum.ts", "tests/e2e/esperar-resume.ts", "tests/e2e/paridade-numeros.spec.ts",
  // testes de guarda e baterias do que está reservado acima
  ...em("tests/e2e/", [
    "csp", "fixtures-rastreados", "worker-config", "lock-higiene", "cache-bust", "job-timeout",
    "alerta-falha", "sw-*", "offline", "crypto-envelope", "envelope", "enrollment", "pin-flow",
    "session", "aportar*", "alocacao-faixa-regra", "comite-*", "proposta", "olho", "reserva",
    "conferencia",
  ], ".spec.ts"),
];
const LIVRES = ["index.html", "css/app.css", "js/format.js", "js/navegacao.js", "DESIGN.md", "PRODUCT.md",
  "README.md", "tests/e2e/raiox.spec.ts", "tests/e2e/patrimonio.spec.ts"];

const proibidos = new Set(casam(...config.proibidos));

test("faixa A: a larga desligada, o teto central valendo", () => {
  assert.equal(config.faixaLarga, false);
  for (const chave of ["maxArquivos", "maxLinhas", "maxLinhasTotal"]) assert.ok(!(chave in config), chave);
});

test("nao abre sem a palavra de Arthur: semTeste, permitidos, prefixoSpec", () => {
  for (const chave of ["semTeste", "permitidos", "prefixoSpec"]) assert.ok(!(chave in config), chave);
});

test("o config so tem as chaves previstas: o repo e publico", () => {
  assert.deepEqual(Object.keys(config).sort(), ["comandosDeEntrega", "faixaLarga", "gate", "proibidos", "testes"]);
  assert.deepEqual(config.comandosDeEntrega, ["git push"]);
});

test("o gate encadeia os tres comandos da ficha, e a barreira de suite o conhece", () => {
  assert.equal(config.gate, "npm run gate");
  const { gate } = ler(".claude/harness.json").fechamento;
  assert.deepEqual(ler("package.json").scripts.gate.split(" && "), gate.comandos.map((c) => c.cmd));
  assert.ok(gate.suiteCompleta.some((x) => new RegExp(x).test(config.gate)));
});

test("`testes` e exatamente a lista e so casa arquivo de teste", () => {
  assert.deepEqual(config.testes, TESTES);
  const cobertos = casam(...TESTES);
  assert.ok(cobertos.length > 0);
  assert.deepEqual(cobertos.filter((a) => !a.endsWith(".spec.ts")), []);
  assert.deepEqual(casam("**/*.spec.*").filter((a) => !cobertos.includes(a)), []);
});

test("`proibidos` contem o piso inteiro: cresce, nunca encolhe", () => {
  assert.deepEqual(PISO.filter((g) => !config.proibidos.includes(g)), []);
});

test("todo glob de `proibidos` casa ao menos um arquivo versionado", () => {
  assert.deepEqual(config.proibidos.filter((g) => casam(g).length === 0), []);
});

test("todo apoio de teste e reservado", () => {
  const cobertos = new Set(casam(...TESTES));
  assert.deepEqual(casam("tests/**").filter((a) => !cobertos.has(a) && !proibidos.has(a)), []);
});

test("o liberado existe e nao e reservado", () => {
  assert.deepEqual(LIVRES.filter((a) => !casam(a).includes(a)), []);
  assert.deepEqual(LIVRES.filter((a) => proibidos.has(a)), []);
});
