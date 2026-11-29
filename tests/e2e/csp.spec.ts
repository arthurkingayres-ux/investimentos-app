/**
 * 7a.CK.3 — Content-Security-Policy do app (camada (a): o `_headers` da raiz).
 *
 * O `_headers` é arquivo de configuração do Workers Static Assets: não é
 * servido como asset, é parseado pelo runtime e aplicado às respostas de asset
 * (confirmado na doc da Cloudflare). **Ele não cobre resposta gerada pelo
 * Worker** — daí a camada (b), em `worker/index.js`, travada por
 * `tests/worker/csp.test.mjs`.
 *
 * O teste é **estrutural**: lê o arquivo do disco, parseia em bloco → mapa de
 * cabeçalhos e a CSP em diretiva → lista de fontes, e compara listas. Nunca
 * `expect(texto).toContain("connect-src 'self'")`: substring passa com
 * `connect-src 'self' https://qualquer-coisa` e com a diretiva escrita dentro
 * de um comentário (`finding_prova_do_plano_colide_com_texto_do_plano`).
 *
 * O parser vive em `tests/_headers.mjs`, UM só, compartilhado com o
 * `csp.test.mjs` (board da CK.3: cópia em cada arquivo podia divergir sem
 * nenhum teste ficar vermelho).
 */
import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";
import { excluidoPor, padraoAlcanca, parsearCsp, parsearHeaders } from "../_headers.mjs";

const RAIZ = path.resolve(__dirname, "..", "..");

/** As fontes exigidas por diretiva, verbatim do §5.3(a) da spec 7a.CK. */
const CSP_ESPERADA: Record<string, string[]> = {
  "default-src": ["'self'"],
  "script-src": ["'self'", "'unsafe-eval'"],
  "style-src": ["'self'", "'unsafe-inline'"],
  "img-src": ["'self'", "data:"],
  "connect-src": ["'self'"],
  "object-src": ["'none'"],
  "base-uri": ["'none'"],
  "frame-ancestors": ["'none'"],
  "form-action": ["'none'"],
};

const OUTROS_CABECALHOS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

test.describe("CSP do app: o `_headers` da raiz", () => {
  const bruto = () => fs.readFileSync(path.join(RAIZ, "_headers"), "utf8");

  test("o arquivo tem UM bloco, e ele é o `/*`", () => {
    // Bloco extra não é detalhe: um `/js/*` com outra política seria invisível
    // a um teste que só olhasse o `/*`, e o runtime aplica os dois.
    const blocos = parsearHeaders(bruto());
    expect([...blocos.keys()]).toEqual(["/*"]);
  });

  test("a CSP do bloco `/*` tem exatamente as diretivas da spec", () => {
    const csp = parsearHeaders(bruto()).get("/*")!.get("content-security-policy");
    expect(csp, "Content-Security-Policy no bloco /*").toBeTruthy();
    const diretivas = parsearCsp(csp!);
    // Conjunto exato: uma diretiva a mais é desenho novo, não detalhe.
    expect([...diretivas.keys()].sort()).toEqual(Object.keys(CSP_ESPERADA).sort());
    for (const [nome, fontes] of Object.entries(CSP_ESPERADA)) {
      expect(diretivas.get(nome), nome).toEqual(fontes);
    }
  });

  test("o bloco `/*` traz nosniff e no-referrer, e nada além do previsto", () => {
    const cabecalhos = parsearHeaders(bruto()).get("/*")!;
    for (const [nome, valor] of Object.entries(OUTROS_CABECALHOS)) {
      expect(cabecalhos.get(nome), nome).toBe(valor);
    }
    expect([...cabecalhos.keys()].sort()).toEqual(
      ["content-security-policy", ...Object.keys(OUTROS_CABECALHOS)].sort(),
    );
  });

  test("o `_headers` não é excluído do deploy pelo `.assetsignore`", () => {
    // `_headers` só vale se o runtime de Static Assets o receber. Um padrão no
    // `.assetsignore` que o alcance desliga a CSP inteira em silêncio.
    const padroes = fs
      .readFileSync(path.join(RAIZ, ".assetsignore"), "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"));
    // `excluidoPor`, não um filtro item a item: o `.gitignore` avalia em ORDEM
    // e o último padrão que casa decide, então `!x` resgata `x` de uma exclusão
    // anterior (board da CK.3, volta 2).
    expect(excluidoPor(padroes, "_headers"), "padrão do .assetsignore que exclui o _headers").toBeNull();
  });

  test("controle positivo: o parser de `_headers` falha alto, nunca em silêncio", () => {
    expect(() => parsearHeaders("  X: 1\n"), "cabeçalho fora de bloco").toThrow();
    expect(() => parsearHeaders("naoComecaComBarra\n"), "bloco sem `/`").toThrow();
    expect(() => parsearHeaders("/*\n  X: 1\n/*\n  Y: 2\n"), "bloco repetido").toThrow();
    expect(() => parsearHeaders("/*\n  X: 1\n  x: 2\n"), "cabeçalho repetido").toThrow();
    expect(() => parsearHeaders("/*\n  sem dois pontos\n"), "linha sem `:`").toThrow();
    // E aceita o que o runtime aceita: comentário, CRLF, indentação variada.
    const blocos = parsearHeaders("# nota\r\n/*\r\n    X-A: 1\r\n");
    expect(blocos.get("/*")!.get("x-a")).toBe("1");
  });

  test("controle positivo: o parser de CSP separa fontes e não casa por substring", () => {
    const d = parsearCsp("connect-src 'self' https://fora.invalid; object-src 'none'");
    expect(d.get("connect-src")).toEqual(["'self'", "https://fora.invalid"]);
    expect(d.get("connect-src")).not.toEqual(["'self'"]);
    expect(() => parsearCsp("img-src 'self'; img-src *"), "diretiva repetida").toThrow();
  });

  test("controle positivo: `padraoAlcanca` tem a semântica do .gitignore", () => {
    const alcanca = (p: string, c: string) => padraoAlcanca(p, c).alcanca;
    expect(alcanca("_headers", "_headers")).toBe(true);
    expect(alcanca("/_headers", "_headers")).toBe(true);
    expect(alcanca("_*", "_headers")).toBe(true);
    expect(alcanca("tests", "tests/e2e/csp.spec.ts")).toBe(true);
    expect(alcanca("tests/", "tests/e2e/csp.spec.ts")).toBe(true);
    expect(alcanca("*.md", "README.md")).toBe(true);
    expect(alcanca("*.md", "docs/x.md")).toBe(true); // não ancorado: qualquer nível
    expect(alcanca("/worker", "tests/worker/csp.test.mjs")).toBe(false); // ancorado
    expect(alcanca("package*.json", "_headers")).toBe(false);
    expect(alcanca(".git*", "_headers")).toBe(false);
    expect(padraoAlcanca("!_headers", "_headers")).toEqual({ alcanca: true, negado: true });
  });

  test("controle positivo: `**` casa ZERO ou mais diretórios", () => {
    // Os três casos que o board da CK.3 (volta 2) mediu como falso negativo —
    // e falso negativo aqui é VERDE FALSO: o guard diria "o .assetsignore não
    // alcança o _headers" justamente quando ele alcança, e a CSP estaria
    // desligada no deploy sem nenhum teste vermelho.
    const alcanca = (p: string, c: string) => padraoAlcanca(p, c).alcanca;
    expect(alcanca("**/_headers", "_headers"), "**/ casa zero diretórios").toBe(true);
    expect(alcanca("**/_headers", "a/_headers"), "**/ casa um diretório").toBe(true);
    expect(alcanca("**/_headers", "a/b/_headers"), "**/ casa dois").toBe(true);
    expect(alcanca("a/**/b", "a/b"), "/**/  no meio casa zero").toBe(true);
    expect(alcanca("a/**/b", "a/x/y/b"), "/**/  no meio casa dois").toBe(true);
    expect(alcanca("**", "_headers"), "** solto alcança tudo").toBe(true);
    // E `*` continua NÃO atravessando `/`, que é o contraste que dá sentido ao `**`.
    expect(alcanca("*/_headers", "_headers")).toBe(false);
  });

  test("controle positivo: sintaxe não modelada LEVANTA, nunca devolve `não alcança`", () => {
    // Classe de caractere e escape com barra invertida viravam literal em
    // silêncio e devolviam `false` — a direção errada do erro, num guard cujo
    // `false` é o resultado que libera o deploy.
    expect(() => padraoAlcanca("[_]headers", "_headers"), "classe de caractere").toThrow();
    expect(() => padraoAlcanca("_h[a-z]aders", "_headers"), "classe com faixa").toThrow();
    expect(() => padraoAlcanca("\\_headers", "_headers"), "escape com barra").toThrow();
  });

  test("controle positivo: `excluidoPor` avalia em ordem, e `!x` resgata", () => {
    expect(excluidoPor(["_*"], "_headers")).toBe("_*");
    expect(excluidoPor(["_*", "!_headers"], "_headers"), "o resgate vem depois").toBeNull();
    expect(excluidoPor(["!_headers", "_*"], "_headers"), "a exclusão vem depois").toBe("_*");
    expect(excluidoPor(["tests", "*.md"], "_headers")).toBeNull();
    expect(excluidoPor([], "_headers")).toBeNull();
    // Comentário e linha vazia não decidem nada.
    expect(excluidoPor(["# _headers", "   "], "_headers")).toBeNull();
  });
});

test.describe("CSP do app: `script-src 'self'` não quebra a tela", () => {
  const html = () => fs.readFileSync(path.join(RAIZ, "index.html"), "utf8");

  test("todo `<script>` do index.html tem `src` local — nenhum CDN", () => {
    const tags = html().match(/<script\b[^>]*>/g) ?? [];
    expect(tags.length).toBeGreaterThan(0);
    for (const tag of tags) {
      const src = /\bsrc\s*=\s*"([^"]*)"/.exec(tag);
      expect(src, `<script> sem src (inline é barrado por script-src 'self'): ${tag}`).toBeTruthy();
      expect(src![1], tag).not.toMatch(/^(https?:)?\/\//);
      expect(src![1], tag).not.toMatch(/^data:/);
    }
  });

  test("nenhum atributo de evento inline (`onclick=` e companhia) no index.html", () => {
    // Handler inline é bloqueado por `script-src` sem `'unsafe-inline'`.
    // Alpine usa `@click`/`x-on:click`, que é `'unsafe-eval'`, não inline.
    const achados = html().match(/\son[a-z]+\s*=\s*"/gi) ?? [];
    expect(achados).toEqual([]);
  });

  test("`style-src 'unsafe-inline'` é necessário: há `:style` que rende string", () => {
    // O inverso do teste acima: prova que a frouxura do `style-src` não é
    // cautela ociosa. **Medido em 29/11/2026:** o `index.html` não tem UM
    // atributo `style=` literal — são 33 `:style=` do Alpine. A razão escrita
    // na §5.3 da spec ("há atributo de estilo no HTML") erra o mecanismo e
    // acerta a conclusão: Alpine aplica `:style` de valor OBJETO por
    // `el.style.setProperty` (isento de CSP), mas valor STRING por
    // `setAttribute("style", ...)`, que `style-src` governa. Basta uma
    // expressão que renda string para `'unsafe-inline'` ser necessário.
    const ligacoes = html().match(/:style="([^"]*)"/g) ?? [];
    expect(ligacoes.length).toBeGreaterThan(0);
    const rendemString = ligacoes.filter((l) => {
      const expr = /:style="([^"]*)"/.exec(l)![1].trim();
      // Não é objeto literal E monta texto CSS (aspas ou template literal):
      // `'left:' + l.p10 + '%'` e `` `--na-ini: ${x}%` `` entram; uma chamada
      // de função, cujo retorno este teste não conhece, não entra.
      return !expr.startsWith("{") && /['`]/.test(expr);
    });
    expect(rendemString.length, "nenhuma `:style` rende string").toBeGreaterThan(0);
  });
});
