# investimentos-app

O PWA do raio X da carteira. Servido pelo Worker `investimentos-app` da Cloudflare atrás do Access; publica a cada push no `main`.

## Repo público

Tudo aqui é indexável e permanente: apagar ou reescrever a história não desfaz.

- Fixture só sintética. Dado só cifrado. Nunca coloque aqui dado real, nome de pessoa, conta ou valor.
- Nome de arquivo novo precisa entrar na lista branca (`tests/pii/lista_branca.py`, espelhada por `src/output/lista_branca_publica.py` no repo privado, com teste de paridade) e, se não for parte do app, no `.assetsignore`.
- O pre-commit é ativado pelo `npm install`. Nunca `--no-verify`.

## Casa satélite

Mudança aqui nasce de spec do repo privado `investimentos` e fecha pela sub-fase de lá. Esta casa não fecha sozinha, não tem memória própria e não decide produto. Sessão aberta aqui sem essa spec: pare e pergunte.

O `main` também recebe commits automáticos de publicação. Antes de commitar: `git pull --rebase`.

## Comandos

- `npm install` (ativa o pre-commit)
- `npm test` (Playwright)
- `npm run test:worker`
- `python tests/pii/check_pii.py --mode audit`

## Tela

`DESIGN.md` e `PRODUCT.md` na raiz descrevem a interface. Mudança em arquivo do shell sobe a versão do service worker. Interface em pt-BR, com acento; estados vazio, de carregamento e de erro desenhados.
