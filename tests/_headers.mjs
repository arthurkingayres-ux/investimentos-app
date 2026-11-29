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
 * comentário. CRLF e LF valem igual, e o `split` é `/\r?\n/` porque a resposta
 * NÃO é estável — medido em 29/11/2026, não inferido: o `.gitattributes` deste
 * repo tem UMA regra (`scripts/git-hooks/* text eol=lf`), que não alcança este
 * arquivo, então quem decide é o `core.autocrlf` do clone (`true` no clone
 * desta casa, logo CRLF depois do próximo checkout que reescreva o arquivo) —
 * e **neste momento o arquivo está em LF no disco**, porque foi criado assim e
 * o git ainda não o reescreveu. No runner do CI é sempre LF. Um parser que
 * dependesse de uma das duas formas quebraria de um lado só.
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
 * Cobre: âncora inicial (`/x`), diretório (`x/`), `*` (não atravessa `/`),
 * dois asteriscos seguidos de barra, no início ou no meio (**zero ou mais**
 * diretórios — e é por isso que esta linha não escreve o padrão literalmente:
 * a sequência fecharia este próprio comentário), `**` solto, `?`, e negação
 * (`!x`, devolvida como `{negado: true}`; quem decide a lista inteira é
 * `excluidoPor`).
 *
 * **Falha alto em sintaxe não modelada**, e a razão é o sentido do erro: este
 * guard existe para provar que o `.assetsignore` NÃO alcança o `_headers`, e
 * todo erro de parsing vira "não alcança" — isto é, **verde falso** justamente
 * no caso em que a CSP foi desligada. Classe de caractere (`[a-z]`) e escape
 * com barra invertida viravam literal em silêncio e devolviam "não alcança";
 * agora levantam. Dois reviewers do board da CK.3 acharam isso por caminhos
 * independentes, e a medição confirmou três falsos negativos
 * (os dois padrões de duplo-asterisco e a classe `[_]headers`, todos contra
 * `_headers` / `a/b`; os casos exatos estão no controle positivo do
 * `csp.spec.ts`).
 *
 * **Limite conhecido e medido, na direção segura** (board da CK.3, volta 3):
 * duplo-asterisco colado a texto dos dois lados (`a**b`) atravessa `/` aqui, e
 * no gitignore não atravessaria. Isso é **falso positivo** — o guard acusaria
 * exclusão que não existe, que é barulho e falha fechada, nunca o verde falso
 * que libera o deploy. Nenhum padrão assim existe no `.assetsignore` desta
 * casa; o limite fica escrito para não ser descoberto por surpresa, já que
 * modelá-lo custaria mais ramos num parser que o board já corrigiu duas vezes.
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
  if (/[[\]\\]/.test(p)) {
    throw new Error(
      `padrao do .assetsignore com sintaxe que este guard nao modela ` +
        `(classe de caractere ou escape): ${padrao}`,
    );
  }
  const soDiretorio = p.endsWith("/");
  if (soDiretorio) p = p.slice(0, -1);
  const ancorado = p.startsWith("/") || p.slice(0, -1).includes("/");
  if (p.startsWith("/")) p = p.slice(1);

  // glob → regex. `**/` é o caso que importa: no gitignore ele casa ZERO ou
  // mais diretórios, então a `/` seguinte NÃO pode ser obrigatória.
  let re = "";
  let i = 0;
  while (i < p.length) {
    if (p.startsWith("**/", i)) {
      re += "(?:.*/)?";
      i += 3;
    } else if (p.startsWith("**", i)) {
      re += ".*";
      i += 2;
    } else if (p[i] === "*") {
      re += "[^/]*";
      i += 1;
    } else if (p[i] === "?") {
      re += "[^/]";
      i += 1;
    } else {
      re += p[i].replace(/[.+^${}()|]/g, "\\$&");
      i += 1;
    }
  }
  // Não ancorado alcança em qualquer profundidade; ancorado, só da raiz.
  // Em ambos, alcançar um diretório alcança tudo abaixo dele.
  const prefixo = ancorado ? "^" : "^(?:.*/)?";
  const sufixo = soDiretorio ? "/.*$" : "(?:/.*)?$";
  return { alcanca: new RegExp(prefixo + re + sufixo).test(caminho), negado };
}

/**
 * O `.assetsignore` exclui `caminho`? Devolve o padrão que decide, ou `null`.
 *
 * Avalia a lista **em ordem**, e o **último** padrão que casa decide — que é a
 * regra do `.gitignore`, e a razão de `padraoAlcanca` devolver `negado` em vez
 * de resolvê-lo sozinho. Filtrar `alcanca && !negado` item a item, como a
 * primeira versão fazia, ignora o resgate: com `_*` seguido de `!_headers`, o
 * gitignore NÃO exclui o `_headers`, e o filtro diria que exclui.
 *
 * @param {string[]} padroes linhas do `.assetsignore`, na ordem do arquivo
 * @param {string} caminho
 * @returns {string | null} o padrão que exclui, ou `null`
 */
export function excluidoPor(padroes, caminho) {
  let decisao = null;
  for (const padrao of padroes) {
    const { alcanca, negado } = padraoAlcanca(padrao, caminho);
    if (alcanca) decisao = negado ? null : padrao;
  }
  return decisao;
}
