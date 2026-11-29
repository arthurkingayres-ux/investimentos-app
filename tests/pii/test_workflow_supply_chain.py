"""Supply chain dos workflows deste repo: nada instalado por ponteiro movel.

Espelho da trava que vive em `investimentos/tests/test_workflow_supply_chain.py`
(Fase 7a.CK.5). Os dois repos sao fixados na mesma sub-fase porque a fraqueza e a
mesma: `uses: actions/checkout@v4` instala o que a TAG estiver apontando no
momento do run, e `v4` e um ponteiro movel que o mantenedor reescreve. Um
mantenedor comprometido reescreve `v4` para codigo seu, e os 14 workflows dos
dois repos passam a rodar esse codigo no run seguinte -- aqui, o `ci.yml` roda em
repo PUBLICO e o `alerta-falha.yml` carrega `MAIL_APP_PASSWORD`. O SHA de 40
caracteres nao se reescreve.

**Copia deliberada, nao fonte unica.** O outro arquivo e importavel daqui (o
`test_lista_branca.py` deste diretorio importa o corpus do `investimentos` por
caminho), e ainda assim esta trava e escrita duas vezes. O motivo: a trava mede
`.github/workflows/` do PROPRIO repo, e e o conjunto de arquivos que difere, nao
a regra. Importar traria o acoplamento sem tirar nenhuma das duas varreduras --
e, pior, faria esta ficar SKIP quando o `investimentos` nao estiver ao lado,
que e exatamente o modo como uma trava de supply chain deixa de valer em
silencio. A paridade das duas e de PROSA, nao de codigo; divergir a regra e um
achado para o board (a 7a.CK.2 ja pagou esse preco com a lista branca).

**YAML parseado, nunca substring.** `assert "@v4" not in texto` casaria tambem
com o comentario que cita a versao antiga -- e os comentarios desta casa citam o
valor ANTIGO de proposito, para o proximo leitor entender a mudanca
(finding_prova_do_plano_colide_com_texto_do_plano, 11 reincidencias). A tag vai
no comentario ao lado do SHA e e so documentacao: esta varredura e cega a ela,
entao um comentario que envelheca produz ruido para quem le, nunca verde falso.

**Preco aceito:** patch de seguranca da acao nao chega sozinho. Fixar e trocar
atualizacao automatica por atualizacao auditavel; o custo e uma revisao
periodica dos pares, o mesmo trade-off que a CK.1 aceitou para o CLI do Claude.

**O limite desta trava, escrito para nao virar afirmacao falsa** (achado do
board da CK.5): ela varre `.github/workflows/*.yml|*.yaml` e **so** eles. Um
`uses:` dentro de `runs.steps` de uma acao COMPOSTA
(`.github/actions/<x>/action.yml`) nao e visto aqui. Este repo nao tem esse
diretorio hoje; se um nascer, a promessa "todo `uses:` fixado" passa a ser maior
que a prova, e e esta linha que diz onde estender.
"""
from __future__ import annotations

import re
from pathlib import Path

_DIRETORIO_WORKFLOWS = Path(__file__).resolve().parents[2] / ".github" / "workflows"

# `\Z` e nao `$`: em Python `$` casa ANTES de um `\n` final, e `re.match` com
# `$` aceitava `owner/repo@<40 hex>\n` -- um `uses:` escrito como bloco literal
# YAML (`uses: |`) entrega exatamente essa string, e o GitHub a trataria como
# outro ref. Medido; achado do board da CK.5, por dois reviewers independentes.
_RE_SHA_FIXO = re.compile(r"^[^@\s]+@[0-9a-f]{40}\Z")


def _caminhos_de_workflows() -> list[Path]:
    """Todo `*.yml` e `*.yaml` de `.github/workflows/`, ordenado.

    **Derivado do diretorio, nunca enumerado**, e as DUAS extensoes: o GitHub
    aceita `.yaml`, e um workflow futuro nessa extensao escaparia da varredura
    inteira em silencio (furo achado no G2 da 7a.AP, no outro repo)."""
    return sorted(
        [*_DIRETORIO_WORKFLOWS.glob("*.yml"), *_DIRETORIO_WORKFLOWS.glob("*.yaml")]
    )


def _documento(caminho: Path) -> dict:
    from ruamel.yaml import YAML

    return YAML(typ="safe").load(caminho.read_text(encoding="utf-8"))


def _uses_de_documento(doc: dict) -> list[tuple[str, str, str]]:
    """(job, onde, valor) de todo `uses:` de UM documento parseado.

    Varre os DOIS lugares onde `uses` e valido: `jobs[].steps[]` (acao) e
    `jobs[]` (workflow reutilizavel). Hoje este repo nao tem nenhum do segundo
    tipo -- e justamente por isso ele entra: uma varredura so de `steps[]`
    deixaria o primeiro `uses:` de job que nascer amanha passar em silencio.

    Separada da varredura de disco para que esse ramo seja TESTAVEL com
    documento sintetico: enquanto so se lia o disco, apagar a linha do ramo
    `jobs[].uses` deixava tudo verde (achado do board da CK.5)."""
    achados: list[tuple[str, str, str]] = []
    for nome_job, job in (doc.get("jobs") or {}).items():
        usa_job = job.get("uses")
        if isinstance(usa_job, str):
            achados.append((nome_job, "jobs.uses", usa_job))
        for i, step in enumerate(job.get("steps") or []):
            usa = step.get("uses")
            if isinstance(usa, str):
                achados.append((nome_job, step.get("name", f"steps[{i}]"), usa))
    return achados


def _uses_dos_workflows():
    """(arquivo, job, onde, valor) de todo `uses:` dos workflows em disco."""
    for caminho in _caminhos_de_workflows():
        for nome_job, onde, valor in _uses_de_documento(_documento(caminho)):
            yield caminho.name, nome_job, onde, valor


def test_ha_workflow_para_auditar():
    """Controle positivo do DIRETORIO. Se o caminho estiver errado (este arquivo
    mudar de lugar e `parents[2]` deixar de ser a raiz), a varredura devolve
    lista vazia e o teste de baixo passa sem medir nada."""
    assert _caminhos_de_workflows(), (
        f"nenhum workflow achado em {_DIRETORIO_WORKFLOWS}: o caminho esta "
        "errado, e varredura vazia nao e prova de nada"
    )


def test_ha_uses_para_auditar():
    """Controle positivo dos `uses:`: zero deles deixaria o teste de baixo verde
    por VACUIDADE -- um `for` sobre lista vazia passa sem asserir nada."""
    assert list(_uses_dos_workflows()), (
        "nenhum `uses:` achado nos workflows deste repo: varredura vazia nao e "
        "prova de nada"
    )


def test_todo_uses_fixado_em_sha():
    """Acumula TODAS as violacoes antes de falhar, de proposito: um `assert`
    dentro do laco falharia no primeiro `uses:` e esconderia os outros,
    obrigando a uma rodada por ocorrencia."""
    faltando = [
        f"{arquivo}:{job}:{onde}: {valor}"
        for arquivo, job, onde, valor in _uses_dos_workflows()
        # acao local do proprio repo (`./.github/actions/x`): nao ha o que fixar
        if not valor.startswith("./") and not _RE_SHA_FIXO.match(valor)
    ]
    assert not faltando, (
        f"{len(faltando)} `uses:` sem SHA de 40 caracteres -- tag e ponteiro "
        "movel, reescrevivel pelo mantenedor (7a.CK.5). Medir o SHA pela API do "
        "GitHub (ref/tags da acao), nunca de memoria:\n  " + "\n  ".join(faltando)
    )


def test_regex_de_sha_recusa_o_que_tem_de_recusar():
    """Controle positivo da propria regra. Sem ele, um regex frouxo
    (`@[0-9a-f]+`, ou sem ancora de fim) ficaria verde pelo motivo errado."""
    aceitos = [
        "actions/checkout@11d5960a326750d5838078e36cf38b85af677262",
        "owner/repo/subdir@" + "a" * 40,
    ]
    recusados = [
        "actions/checkout@v4",                      # ponteiro movel
        "actions/checkout@v4.4.0",                  # tag exata ainda e tag
        "actions/checkout@main",                    # branch: pior que tag
        "actions/checkout@" + "a" * 39,             # curto
        "actions/checkout@" + "a" * 41,             # longo
        "actions/checkout@" + "A" * 40,             # maiusculo nao e sha valido
        "actions/checkout@" + "g" * 40,             # fora do hexadecimal
        "actions/checkout@" + "a" * 40 + "-extra",  # sufixo depois do sha
        "actions/checkout",                         # sem `@` nenhum
        "docker://alpine:3.19",                     # imagem por tag movel
        # Newline FINAL: e o que um `uses: |` (bloco literal YAML) entrega, e o
        # `$` do Python o aceitava em silencio. Travado por `\Z`; esta linha e o
        # vermelho que prova a troca (achado do board da CK.5).
        "actions/checkout@" + "a" * 40 + "\n",
    ]
    for valor in aceitos:
        assert _RE_SHA_FIXO.match(valor), valor
    for valor in recusados:
        assert not _RE_SHA_FIXO.match(valor), valor


def test_a_varredura_pega_uses_de_JOB_tambem():
    """O ramo `jobs[].uses` com documento SINTETICO.

    Nenhum workflow deste repo e um `uses:` de job (workflow reutilizavel),
    entao a varredura real nunca passa por aquela linha: apagar o ramo deixava
    a suite inteira verde. Documento sintetico e o modo de provar o que o disco
    nao tem (achado do board da CK.5)."""
    doc = {
        "jobs": {
            "reutiliza": {"uses": "owner/repo/.github/workflows/x.yml@v1"},
            "normal": {"steps": [{"name": "s", "uses": "actions/checkout@v4"}]},
            "sem_steps": {"runs-on": "ubuntu-latest"},
        }
    }
    achados = _uses_de_documento(doc)
    assert ("reutiliza", "jobs.uses", "owner/repo/.github/workflows/x.yml@v1") in achados
    assert ("normal", "s", "actions/checkout@v4") in achados
    assert len(achados) == 2, achados  # `sem_steps` nao inventa entrada

    # E os dois sao RECUSADOS pela regra. Sem esta parte o teste provaria so a
    # COLETA, e uma coleta que nao alimenta a regra e trava que nao trava nada.
    assert not any(_RE_SHA_FIXO.match(valor) for _, _, valor in achados)
