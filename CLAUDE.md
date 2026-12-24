# investimentos-app

O PWA do raio X da carteira. Servido pelo Worker `investimentos-app` da Cloudflare atrás do Access; publica a cada push no `main`.

## Repo público

Tudo aqui é indexável e permanente: apagar ou reescrever a história não desfaz.

- Fixture só sintética. Dado só cifrado. Nunca coloque aqui dado real, nome de pessoa, conta ou valor.
- Nome de arquivo novo precisa entrar na lista branca (`tests/pii/lista_branca.py`, espelhada por `src/output/lista_branca_publica.py` no repo privado, com teste de paridade) e, se não for parte do app, no `.assetsignore`.
- O pre-commit é ativado pelo `npm install`. Nunca `--no-verify`.

## Casa satélite

Mudança aqui nasce do repo privado `investimentos` e fecha a partir de lá. Esta casa não fecha sozinha, não tem memória própria e não decide produto.

- **Trabalho pequeno em caminho livre** segue pela via curta (skill `via-curta`, lista em `.claude/via-curta.json`), só na faixa A. Promoção e consulta se registram nos ledgers do repo privado, nunca aqui.
- **O resto** pede spec do repo privado. Sessão aberta aqui sem ela: pare e pergunte.
- **A mensagem do commit também é pública.** Tarefa cujo pedido, proposta ou título cite ativo da carteira, valor, conta ou pessoa não vai pela via curta daqui: o texto é verbatim e não se apaga.

O `main` também recebe commits automáticos de publicação. Antes de commitar: `git pull --rebase`.

## Comandos

- `npm install` (ativa o pre-commit)
- `npm test` (Playwright)
- `npm run test:worker`
- `python tests/pii/check_pii.py --mode audit`
- `npm run gate` (os três em sequência)

## Tela

`DESIGN.md` e `PRODUCT.md` na raiz descrevem a interface. Mudança em arquivo do shell sobe a versão do service worker. Interface em pt-BR, com acento; estados vazio, de carregamento e de erro desenhados.
