"""Lista BRANCA de nomes que podem entrar no repo publico (Fase 7a.CK.2).

**A inversao, e por que ela soma com o detector.** `pii_redactor` e lista NEGRA:
pergunta "este conteudo casa algum padrao que eu conheco como proibido?" --
CPF, agencia, conta. Isto aqui e lista BRANCA: pergunta "este NOME esta na lista
do que pode entrar?". As duas **somam-se**, nenhum detector sai. A lista negra
nao fecha o buraco do arquivo cujo nome ninguem previu: um `livro.jsonl`
commitado por engano nao casa regex de CPF, passa o detector, e fica indexavel e
clonavel para sempre (`investimentos-app` e publico, e a premissa de exposicao
retroativa da 7a.W nao se desfaz). A lista branca fecha por construcao: o que
nao foi previsto e barrado, e previr custa uma linha num corpus.

**Espelho.** Este modulo e espelhado por
`investimentos/src/output/lista_branca_publica.py` (camada 2, nos tres
escritores Python que empurram para ca), e a identidade das duas decisoes e
travada por `investimentos/tests/test_lista_branca_paridade.py`, contra o corpus
unico de `investimentos/tests/corpus_lista_branca.py`. Mesmo padrao de
`src/output/segredo.py` <-> `js/crypto.js` desta casa: duas linguagens, uma
regra, um teste que prova que nao derivaram.

**Ponto de controle.** `check_pii.py --staged` chama `permitido` sobre o conjunto
efetivamente **staged** (`git diff --cached`), nunca sobre o argumento do
`git add`. Cobre glob e rename de uma vez.

Tres ramos, nesta ordem: (i) dado cifrado na raiz; (ii) codigo e ativo do app;
(iii) fixture sob `tests/fixtures/`.
"""
from __future__ import annotations

import posixpath
import re

# (i) As quatro formas de dado publicado, verbatim da spec 7a.CK §5.2.
#   d_<16 hex>      dossie sob nome HMAC (7a.W)
#   portfolio       o raio X da carteira
#   relatorio_AAAA-MM  o relatorio mensal
#   <snake>_index   os indices (dossies_index, relatorios_index)
RE_DADO = re.compile(
    r"^(d_[0-9a-f]{16}|portfolio|relatorio_\d{4}-\d{2}|[a-z_]+_index)\.json\.enc$"
)

# (i) Envelopes de rota SEM extensao, na raiz: `{"cifra":null,"gravada_em":null}`.
# O payload real vive no KV do Worker desde a 7a.BW; estes sao os stubs que o app
# busca como rota estatica. Rastreados, logo commitaveis -- e a lista precisa
# nomea-los ou o primeiro commit que os toque e barrado.
ENVELOPES_RAIZ = frozenset({"olho", "reserva", "conferencia"})

# (ii) Arquivos de raiz, nomeados um a um. Inclui os SEM extensao (`LICENSE`,
# `_headers` -- que a CK.3 cria) e os dotfiles.
ARQUIVOS_RAIZ = frozenset({
    "index.html",
    "service-worker.js",
    "manifest.webmanifest",
    "package.json",
    "package-lock.json",
    "playwright.config.ts",
    "wrangler.jsonc",
    "_headers",
    "LICENSE",
    "README.md",
    "DESIGN.md",
    "PRODUCT.md",
    "CLAUDE.md",
    ".gitignore",
    ".gitattributes",
    ".assetsignore",
})

# (ii) <primeiro componente> -> extensoes permitidas sob ele, em qualquer
# profundidade. Nome sem extensao vai em DIRETORIOS_SEM_EXTENSAO.
DIRETORIOS = {
    "css": {".css"},
    "js": {".js"},
    "worker": {".js", ".json"},
    "assets": {".png", ".ico", ".svg", ".webp", ".woff2"},
    "scripts": {".py", ".mjs", ".js"},
    "tests": {".py", ".ts", ".mjs", ".js", ".png"},
    "mockups": {".html", ".css", ".js", ".png"},
    "olho": {".html", ".js", ".css"},
}

# (ii) Diretorios cujos arquivos valem sem extensao nenhuma (hooks de git).
DIRETORIOS_SEM_EXTENSAO = frozenset({"scripts/git-hooks"})

# (ii) `.github/workflows/*.yml` -- a CK.5 recommita os dois workflows.
_RE_WORKFLOW = re.compile(r"^\.github/workflows/[A-Za-z0-9._-]+\.ya?ml$")

# Caminhos com diretorio, por NOME EXATO (nunca o diretorio): a ficha publica da
# casa e a lista da via curta. `.claude/harness.local.json` segue barrado.
ARQUIVOS_ANINHADOS = frozenset({".claude/harness.json", ".claude/via-curta.json"})

# (iii) Formas de fixture sob `tests/fixtures/`, medidas em 28/11/2026 (68
# entradas). Uma lista que ignorasse `.sintetico.json` rejeitaria fixture
# existente -- daí as quatro formas, nomeadas.
_RE_FIXTURE = re.compile(
    r"^tests/fixtures/[A-Za-z0-9._-]+"
    r"\.(test\.json\.enc|test\.json|sintetica\.json|sintetico\.json)$"
)


def _normalizar(caminho: str) -> str:
    """`\\` -> `/` e colapso de `//`. O index do git usa `/`, mas um caminho
    pode chegar por `Path` no Windows; a decisao nao pode depender disso."""
    return posixpath.normpath(caminho.replace("\\", "/"))


def permitido(caminho: str) -> bool:
    """`caminho` e relativo a raiz do repo publico, com `/` (ou `\\`, que esta
    funcao normaliza). Devolve True so se o nome casar um dos tres ramos."""
    p = _normalizar(caminho)
    if not p or p.startswith("..") or p.startswith("/"):
        return False
    partes = p.split("/")
    base = partes[-1]

    # (i) dado cifrado -- so na raiz.
    if len(partes) == 1:
        if RE_DADO.match(base) or base in ENVELOPES_RAIZ or base in ARQUIVOS_RAIZ:
            return True
        return False

    # (ii) workflows.
    if _RE_WORKFLOW.match(p):
        return True

    # (ii) ficha publica, por nome exato.
    if p in ARQUIVOS_ANINHADOS:
        return True

    # (ii) diretorios em que o arquivo vale sem extensao.
    if "/".join(partes[:-1]) in DIRETORIOS_SEM_EXTENSAO:
        return True

    # (iii) fixture -- antes de (ii), porque `tests/` em (ii) nao cobre `.json`.
    if _RE_FIXTURE.match(p):
        return True

    # (ii) diretorios de codigo e ativo.
    extensoes = DIRETORIOS.get(partes[0])
    if extensoes is not None:
        ponto = base.rfind(".")
        if ponto > 0 and base[ponto:].lower() in extensoes:
            return True

    return False
