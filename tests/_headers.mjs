// 7a.CK.3 — o parser do `_headers`, UM só, importado pelas duas suítes:
// `tests/e2e/csp.spec.ts` (Playwright) e `tests/worker/csp.test.mjs`
// (`node --test`). A primeira versão tinha uma cópia em cada arquivo, e o board
// da CK.3 pegou o que isso custa: nada ligava os dois espelhos, o do `.mjs`
// era o mais fraco, e os dois podiam divergir sem um teste ficar vermelho.
//
// `.mjs` porque é o único formato que os dois runners carregam: o transform do
// Playwright importa ESM de `.mjs`, e o `node --test` é ESM nativo.
//
// **Falha alto, nunca em silêncio.** Toda forma que o runtime da Cloudflare
// trataria de modo diferente do que este parser representa levanta erro, em vez
// de ser absorvida por um `Map.set` de last-wins:
//
// - bloco repetido (`/*` duas vezes): o runtime aplica as regras dos dois de
//   forma CUMULATIVA; um `Map` guardaria só o último, e uma segunda CSP mais
//   frouxa ficaria invisível ao teste;
// - nome de cabeçalho repetido no mesmo bloco: o runtime junta os valores com
//   `", "`; last-wins esconderia o primeiro;
// - diretiva de CSP repetida: o browser honra a PRIMEIRA e ignora as demais,
//   então uma segunda `connect-src` não afrouxa nada -- mas quem a escreveu
//   acha que afrouxou, e isso é erro de quem edita o arquivo, não do browser.

/**
 * `_headers` → `Map<padrão de bloco, Map<nome em minúsculas, valor>>`.
 *
 * Forma do Workers Static Assets: linha sem indentação começando em `/` abre um
 * bloco; linha indentada `Nome: valor` é cabeçalho do bloco corrente; `#` é
 * comentário. CRLF e LF valem igual (o `.gitattributes` desta casa deixa o
 * working copy em CRLF no Windows e o blob em LF).
 *
 * @param {string} texto
 * @returns {Map<string, Map<string, string>>}
 */
export function parsearHeaders(texto) {
  const blocos = new Map();
  let atual = null;
  for (const bruta of texto.split(/\r?\n/)) {
    const semComentario = bruta.replace(/^\s*#.*$/, "");
    if (!semComentario.trim()) continue;
    const indentada = /^\s/.test(semComentario);
    const linha = semComentario.trim();
    if (!indentada) {
      if (!linha.startsWith("/")) throw new Error(`bloco nao comeca em "/": ${linha}`);
      if (blocos.has(linha)) throw new Error(`bloco repetido: ${linha}`);
      atual = new Map();
      blocos.set(linha, atual);
      continue;
    }
    if (atual === null) throw new Error(`cabecalho antes de qualquer bloco: ${linha}`);
    const sep = linha.indexOf(":");
    if (sep <= 0) throw new Error(`linha de cabecalho sem ":": ${linha}`);
    const nome = linha.slice(0, sep).trim().toLowerCase();
    if (atual.has(nome)) throw new Error(`cabecalho repetido no bloco: ${nome}`);
    atual.set(nome, linha.slice(sep + 1).trim());
  }
  return blocos;
}

/**
 * `default-src 'self'; img-src 'self' data:` → `Map{"default-src" => ["'self'"], …}`.
 *
 * @param {string} valor
 * @returns {Map<string, string[]>}
 */
export function parsearCsp(valor) {
  const diretivas = new Map();
  for (const parte of valor.split(";")) {
    const fichas = parte.trim().split(/\s+/).filter(Boolean);
    if (fichas.length === 0) continue;
    const nome = fichas[0].toLowerCase();
    if (diretivas.has(nome)) throw new Error(`diretiva repetida: ${nome}`);
    diretivas.set(nome, fichas.slice(1));
  }
  return diretivas;
}

/**
 * Um padrão do `.assetsignore` alcança `caminho`?
 *
 * O `.assetsignore` segue a semântica do `.gitignore`, e a primeira versão
 * deste teste aproximava isso por `*` → `.*` e mais nada: um `/_headers` (com
 * âncora) ou um `!_headers` (negação) teria passado por acidente de sintaxe. O
 * risco não é teórico -- um padrão que alcance o `_headers` desliga a CSP
 * INTEIRA em silêncio, porque o arquivo nunca chega ao runtime.
 *
 * Cobre o que o `.assetsignore` desta casa pode conter: âncora inicial (`/x`),
 * diretório (`x/`), `*` (não atravessa `/`), `**` (atravessa), `?`, e negação
 * (`!x`, devolvida como `{negado: true}` para quem chama decidir).
 *
 * @param {string} padrao
 * @param {string} caminho relativo à raiz, com `/`
 * @returns {{alcanca: boolean, negado: boolean}}
 */
export function padraoAlcanca(padrao, caminho) {
  let p = padrao.trim();
  if (!p || p.startsWith("#")) return { alcanca: false, negado: false };
  const negado = p.startsWith("!");
  if (negado) p = p.slice(1);
  const soDiretorio = p.endsWith("/");
  if (soDiretorio) p = p.slice(0, -1);
  const ancorado = p.startsWith("/") || p.slice(0, -1).includes("/");
  if (p.startsWith("/")) p = p.slice(1);

  // glob → regex, token a token: `**` atravessa `/`, `*` não, `?` é um char
  // que não seja `/`. O resto é literal.
  let re = "";
  for (let i = 0; i < p.length; i++) {
    if (p[i] === "*" && p[i + 1] === "*") {
      re += ".*";
      i++;
    } else if (p[i] === "*") {
      re += "[^/]*";
    } else if (p[i] === "?") {
      re += "[^/]";
    } else {
      re += p[i].replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
  }
  // Não ancorado alcança em qualquer profundidade; ancorado, só da raiz.
  // Em ambos, alcançar um diretório alcança tudo abaixo dele.
  const prefixo = ancorado ? "^" : "^(?:.*/)?";
  const sufixo = soDiretorio ? "/.*$" : "(?:/.*)?$";
  return { alcanca: new RegExp(prefixo + re + sufixo).test(caminho), negado };
}
