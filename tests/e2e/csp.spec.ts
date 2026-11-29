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
 */
import { test, expect } from "@playwright/test";
import fs from "fs";
import path from "path";

const RAIZ = path.resolve(__dirname, "..", "..");

/**
 * Parseia o `_headers` na forma do Workers Static Assets: linha sem indentação
 * que começa em `/` abre um bloco; linhas indentadas `Nome: valor` são os
 * cabeçalhos dele. `#` é comentário. Nome de cabeçalho é case-insensitive
 * (HTTP), e normalizamos para minúsculas.
 */
export function parsearHeaders(texto: string): Map<string, Map<string, string>> {
  const blocos = new Map<string, Map<string, string>>();
  let atual: Map<string, string> | null = null;
  for (const bruta of texto.split(/\r?\n/)) {
    const semComentario = bruta.replace(/^\s*#.*$/, "");
    if (!semComentario.trim()) continue;
    const indentada = /^\s/.test(semComentario);
    const linha = semComentario.trim();
    if (!indentada) {
      if (!linha.startsWith("/")) throw new Error(`bloco nao comeca em "/": ${linha}`);
      atual = new Map<string, string>();
      blocos.set(linha, atual);
      continue;
    }
    if (atual === null) throw new Error(`cabecalho antes de qualquer bloco: ${linha}`);
    const sep = linha.indexOf(":");
    if (sep <= 0) throw new Error(`linha de cabecalho sem ":": ${linha}`);
    atual.set(linha.slice(0, sep).trim().toLowerCase(), linha.slice(sep + 1).trim());
  }
  return blocos;
}

/** `default-src 'self'; img-src 'self' data:` → `{"default-src": ["'self'"], ...}`. */
export function parsearCsp(valor: string): Map<string, string[]> {
  const diretivas = new Map<string, string[]>();
  for (const parte of valor.split(";")) {
    const fichas = parte.trim().split(/\s+/).filter(Boolean);
    if (fichas.length === 0) continue;
    const nome = fichas[0].toLowerCase();
    if (diretivas.has(nome)) throw new Error(`diretiva repetida: ${nome}`);
    diretivas.set(nome, fichas.slice(1));
  }
  return diretivas;
}

/** As fontes exigidas por diretiva, verbatim do §5.3(a) da spec 7a.CK. */
export const CSP_ESPERADA: Record<string, string[]> = {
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

export const OUTROS_CABECALHOS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

test.describe("CSP do app: o `_headers` da raiz", () => {
  const bruto = () => fs.readFileSync(path.join(RAIZ, "_headers"), "utf8");

  test("existe um bloco `/*`, e a CSP tem exatamente as diretivas da spec", () => {
    const blocos = parsearHeaders(bruto());
    expect([...blocos.keys()]).toContain("/*");
    const cabecalhos = blocos.get("/*")!;
    const csp = cabecalhos.get("content-security-policy");
    expect(csp, "Content-Security-Policy no bloco /*").toBeTruthy();
    const diretivas = parsearCsp(csp!);
    // Conjunto exato: uma diretiva a mais é desenho novo, não detalhe.
    expect([...diretivas.keys()].sort()).toEqual(Object.keys(CSP_ESPERADA).sort());
    for (const [nome, fontes] of Object.entries(CSP_ESPERADA)) {
      expect(diretivas.get(nome), nome).toEqual(fontes);
    }
  });

  test("o bloco `/*` traz nosniff e no-referrer", () => {
    const cabecalhos = parsearHeaders(bruto()).get("/*")!;
    for (const [nome, valor] of Object.entries(OUTROS_CABECALHOS)) {
      expect(cabecalhos.get(nome), nome).toBe(valor);
    }
  });

  test("o `_headers` não é excluído do deploy pelo `.assetsignore`", () => {
    // `_headers` só vale se o runtime de Static Assets o receber. Um padrão no
    // `.assetsignore` que o alcance desliga a CSP inteira em silêncio.
    const padroes = fs
      .readFileSync(path.join(RAIZ, ".assetsignore"), "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#"));
    for (const padrao of padroes) {
      const re = new RegExp(`^${padrao.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`);
      expect(re.test("_headers"), `${padrao} alcança _headers`).toBe(false);
    }
  });

  test("controle positivo: o parser rejeita cabeçalho fora de bloco e aceita comentário", () => {
    expect(() => parsearHeaders("  X: 1\n")).toThrow();
    const blocos = parsearHeaders("# comentario\n/*\n  X-A: 1\n");
    expect(blocos.get("/*")!.get("x-a")).toBe("1");
  });

  test("controle positivo: o parser de CSP separa fontes e não casa por substring", () => {
    const d = parsearCsp("connect-src 'self' https://fora.invalid; object-src 'none'");
    expect(d.get("connect-src")).toEqual(["'self'", "https://fora.invalid"]);
    expect(d.get("connect-src")).not.toEqual(["'self'"]);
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
