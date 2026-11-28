"""Camada 1 da lista branca: o pre-commit do sibling publico (Fase 7a.CK.2).

Tres grupos:

1. O corpus compartilhado (`PERMITIDOS`/`BARRADOS`), importado do
   `investimentos` por caminho. Fonte unica: duas copias divergiriam, e e a
   divergencia entre as camadas que o teste de paridade existe para impedir.
   Sem o checkout do `investimentos` ao lado, SKIP honesto -- nunca verde vacuo.
2. Forma: separador do Windows decide igual, e a arvore rastreada DE VERDADE
   passa inteira (a trava contra auto-bloqueio -- mais forte que a lista nomeada,
   porque mede o repo em vez de um corpus que pode envelhecer).
3. Integracao: um nome barrado staged num repo temporario faz
   `check_pii.py --staged` sair rc=1 com a categoria `fora_da_lista_branca`.
   Repo temporario, nunca o sibling de verdade.
"""
from __future__ import annotations

import importlib.util
import os
import subprocess
import sys
from pathlib import Path

import pytest

_HERE = Path(__file__).resolve().parent
_RAIZ_SIBLING = _HERE.parents[1]
sys.path.insert(0, str(_HERE))

from lista_branca import RE_DADO, permitido  # noqa: E402


def _corpus_path() -> Path | None:
    """Acha `investimentos/tests/corpus_lista_branca.py`.

    `INVESTIMENTOS_CORPUS_LISTA_BRANCA` vence, e NAO e generalidade gratuita: a
    fase que escreve o corpus o escreve num worktree sob
    `Investimentos/.claude/worktrees/<branch>/`, e a busca por ancestrais acha
    o checkout PRINCIPAL -- que ainda nao tem o arquivo. Sem o override, as
    duas provas do corpus seriam SKIP justamente na sessao que as escreve, e
    verdes so depois do merge. Medido em 28/11/2026.

    Sem o override, sobe pelos ancestrais em vez de olhar so o pai, pela mesma
    razao e com a mesma disciplina do `_crypto_js` de
    `test_canonicalizacao_paridade.py`.
    """
    override = os.environ.get("INVESTIMENTOS_CORPUS_LISTA_BRANCA")
    if override:
        candidato = Path(override).expanduser()
        if candidato.is_dir():
            candidato = candidato / "tests" / "corpus_lista_branca.py"
        return candidato.resolve() if candidato.is_file() else None
    for ancestral in [_RAIZ_SIBLING, *_RAIZ_SIBLING.parents]:
        candidato = ancestral / "Investimentos" / "tests" / "corpus_lista_branca.py"
        if candidato.is_file():
            return candidato.resolve()
        candidato = ancestral / "investimentos" / "tests" / "corpus_lista_branca.py"
        if candidato.is_file():
            return candidato.resolve()
    return None


def _carregar_corpus():
    caminho = _corpus_path()
    if caminho is None:
        return None
    spec = importlib.util.spec_from_file_location("corpus_lista_branca", caminho)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


_CORPUS = _carregar_corpus()
_SEM_CORPUS = pytest.mark.skipif(
    _CORPUS is None,
    reason="checkout do Investimentos nao encontrado ao lado: corpus compartilhado indisponivel",
)


# --- grupo 1: o corpus -----------------------------------------------------

@_SEM_CORPUS
def test_todo_permitido_do_corpus_passa(capsys):
    assert _CORPUS is not None
    assert _CORPUS.PERMITIDOS, "corpus vazio nao e corpus"
    barrados_por_engano = [c for c in _CORPUS.PERMITIDOS if not permitido(c)]
    with capsys.disabled():
        print(f"\n[lista_branca] corpus comparado: {_CORPUS.total()} casos "
              f"({len(_CORPUS.PERMITIDOS)} permitidos)")
    assert not barrados_por_engano, f"permitidos barrados: {barrados_por_engano}"


@_SEM_CORPUS
def test_todo_barrado_do_corpus_e_barrado():
    assert _CORPUS is not None
    assert _CORPUS.BARRADOS, "corpus vazio nao e corpus"
    passaram = [c for c in _CORPUS.BARRADOS if permitido(c)]
    assert not passaram, f"barrados que passaram: {passaram}"


# --- grupo 2: forma --------------------------------------------------------

def test_separador_do_windows_decide_igual():
    """Review Focus 3: o index do git usa `/`, mas um caminho pode chegar com
    `\\` por `Path` no Windows. A decisao nao pode depender do separador."""
    assert permitido("olho\\index.html") == permitido("olho/index.html")
    assert permitido("tests\\fixtures\\portfolio.test.json.enc") == permitido(
        "tests/fixtures/portfolio.test.json.enc"
    )
    assert permitido("js\\vendor\\alpine.min.js") is True


def test_regex_de_dado_e_ancorada_no_basename():
    assert RE_DADO.match("portfolio.json.enc")
    assert RE_DADO.match("d_04d9f71b69f0df1c.json.enc")
    assert RE_DADO.match("relatorio_2026-05.json.enc")
    assert RE_DADO.match("dossies_index.json.enc")
    assert not RE_DADO.match("portfolio.json")
    assert not RE_DADO.match("d_04D9F71B69F0DF1C.json.enc")  # hex maiusculo nao
    assert not RE_DADO.match("d_04d9f71b69f0df1.json.enc")   # 15 nibbles nao


def test_dado_cifrado_fora_da_raiz_e_barrado():
    """`d_*.json.enc` e payload de raiz. Num subdiretorio qualquer seria outra
    coisa com o mesmo nome -- e a lista branca nao chuta."""
    assert permitido("d_04d9f71b69f0df1c.json.enc") is True
    assert permitido("qualquer/d_04d9f71b69f0df1c.json.enc") is False


def test_arvore_rastreada_passa_inteira(capsys):
    """A trava contra auto-bloqueio, medindo o repo em vez de um corpus.

    O gate nasce ativo no `--staged`: se qualquer arquivo JA rastreado nao
    estiver na lista, o primeiro commit que o toque e barrado -- inclusive os
    commits desta propria fase. Este teste e a unica forma que nao envelhece.
    """
    saida = subprocess.run(
        ["git", "-C", str(_RAIZ_SIBLING), "ls-files", "-z"],
        capture_output=True, check=True,
    ).stdout
    nomes = [n.decode("utf-8") for n in saida.split(b"\0") if n]
    assert len(nomes) > 100, f"ls-files devolveu {len(nomes)} nomes: medicao suspeita"
    fora = [n for n in nomes if not permitido(n)]
    with capsys.disabled():
        print(f"\n[lista_branca] arvore rastreada medida: {len(nomes)} arquivos")
    assert not fora, f"arquivos rastreados que a lista branca barra: {fora}"


# --- grupo 3: integracao com check_pii --staged ----------------------------

def _git(repo: Path, *args: str) -> None:
    subprocess.run(["git", "-C", str(repo), *args], check=True,
                   capture_output=True)


def _repo_temporario(tmp_path: Path) -> Path:
    repo = tmp_path / "repo"
    repo.mkdir()
    _git(repo, "init", "-q")
    _git(repo, "config", "user.email", "t@t")
    _git(repo, "config", "user.name", "t")
    return repo


def _rodar_check_pii(repo: Path) -> subprocess.CompletedProcess[str]:
    """`check_pii.py --staged` com cwd no repo temporario: ele le o index por
    `git` sem `-C`, logo o cwd e que decide qual repo e inspecionado."""
    env = dict(os.environ)
    env.pop("PYTHONIOENCODING", None)  # corrompe o stderr capturado (finding)
    return subprocess.run(
        [sys.executable, str(_HERE / "check_pii.py"), "--mode", "audit", "--staged"],
        cwd=str(repo), capture_output=True, text=True, env=env,
    )


def test_staged_fora_da_lista_branca_barra_o_commit(tmp_path):
    repo = _repo_temporario(tmp_path)
    (repo / "livro.jsonl").write_text('{"linha": 1}\n', encoding="utf-8")
    _git(repo, "add", "livro.jsonl")

    res = _rodar_check_pii(repo)
    assert res.returncode == 1, res.stdout + res.stderr
    assert "fora_da_lista_branca" in res.stderr
    assert "livro.jsonl" in res.stderr


def test_staged_na_lista_branca_passa(tmp_path):
    repo = _repo_temporario(tmp_path)
    (repo / "index.html").write_text("<!doctype html>\n", encoding="utf-8")
    (repo / "portfolio.json.enc").write_text("ZmFrZQ==\n", encoding="ascii")
    _git(repo, "add", "index.html", "portfolio.json.enc")

    res = _rodar_check_pii(repo)
    assert res.returncode == 0, res.stdout + res.stderr


def test_rename_para_nome_proibido_e_barrado(tmp_path):
    """Review Focus 2: o rename entra pelo nome NOVO. Validar o argumento do
    `git add` deixaria passar -- o index e o ponto de controle."""
    repo = _repo_temporario(tmp_path)
    (repo / "portfolio.json.enc").write_text("ZmFrZQ==\n", encoding="ascii")
    _git(repo, "add", "portfolio.json.enc")
    _git(repo, "commit", "-qm", "base")
    _git(repo, "mv", "portfolio.json.enc", "livro.jsonl")

    res = _rodar_check_pii(repo)
    assert res.returncode == 1, res.stdout + res.stderr
    assert "livro.jsonl" in res.stderr


def test_delecao_de_nome_barrado_nao_bloqueia(tmp_path):
    """Apagar um arquivo que hoje esta fora da lista e a CORRECAO, nao a
    violacao. O `--diff-filter=ACMRT` ja exclui D; este teste trava isso."""
    repo = _repo_temporario(tmp_path)
    (repo / "index.html").write_text("<!doctype html>\n", encoding="utf-8")
    (repo / "livro.jsonl").write_text('{"linha": 1}\n', encoding="utf-8")
    _git(repo, "add", "index.html", "livro.jsonl")
    _git(repo, "commit", "-qm", "base")
    _git(repo, "rm", "-q", "livro.jsonl")

    res = _rodar_check_pii(repo)
    assert res.returncode == 0, res.stdout + res.stderr
