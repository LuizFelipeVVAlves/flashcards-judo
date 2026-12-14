# Flashcards de Judô

Flashcards para estudar os golpes para o exame de faixa: aparece a foto do golpe e você escreve o nome.

## Como usar

Abra `index.html` no navegador (duplo clique; não precisa de servidor).

- Filtre por **faixa** e por **grupo** (Nage waza, Katame waza, Ukemi, Rei e Shisei, Nage no Kata).
- Dois tipos de cartão, sorteados a cada aparição na mesma sessão (dá para desligar um deles):
  - **ver a foto e escrever o nome**;
  - **ver o nome e escolher a foto** entre 3 opções (teclas 1–3 também funcionam). As fotos erradas vêm de golpes parecidos (mesmo subgrupo; senão, mesmo grupo) e nunca de outro golpe com o mesmo nome.
- **📖 Ver apostila** (tela inicial): os golpes na ordem da apostila, paginados como no PDF (39 páginas, cada uma com os golpes daquela página), com nome, classificação, página e fotos. Navegação por ‹ Anterior / Próxima ›, setas do teclado ou deslizando o dedo; atalhos que pulam para cada faixa; lembra a página onde você parou. A busca por nome (aceita grafias alternativas) mostra todos os resultados numa lista só. Toque na foto para ampliar.
- A resposta ignora maiúsculas, acentos, espaços e hífens (`o-soto-gari` = `O soto gari`), aceita grafias alternativas (`shiro`/`shiho`, `barai`/`harai`…) e tolera pequenos erros de digitação (marcado como “Quase”).
- Errou? O cartão volta ~3 cartões depois. A cada acerto seguido o intervalo cresce (~8, depois ~20 cartões); acertando a terceira vez seguida ele é considerado fixado e sai da sessão. Errar de novo recomeça do intervalo curto. Os intervalos ficam em `REVISAO` no `app.js`. No fim, dá para revisar só os que errou.
- O histórico de acertos/erros fica salvo no navegador (opção “Começar pelos golpes que eu mais erro”).

## Estrutura

| Caminho | O que é |
|---|---|
| `apostilajudo.pdf` | Apostila original (fonte das imagens e nomes) |
| `imagens/golpes/<n>-<faixa>/` | Uma imagem por golpe (sequência de fotos recortada da apostila), separadas por faixa: `1-cinza` … `7-marrom` |
| `data/golpes.json` / `data/golpes.js` | Catálogo: nome, grafias aceitas, grupo, subgrupo, faixa, página |
| `scripts/extrair_golpes.py` | Gera as imagens e o catálogo a partir do PDF |

## Instalar como app

O site é um PWA (`manifest.webmanifest` + `sw.js`). No Chrome do computador, clique no ícone de instalar na barra de endereço (ou no botão “Instalar app” da página); no Android, menu ⋮ → “Instalar app”.

O service worker busca HTML/JS/CSS na rede primeiro (atualizações chegam sozinhas) e guarda as fotos no aparelho depois da primeira vez. Se regerar fotos mantendo o mesmo nome de arquivo, aumente `VERSAO` em `sw.js`. Ícones: `python scripts/gerar_icones.py`.

## Publicação (Railway)

Online em https://flashcards-judo-production.up.railway.app (projeto `flashcards-judo`, conta pessoal).
O `Dockerfile` serve os arquivos estáticos com nginx; o PDF e os scripts ficam de fora (`.dockerignore`).

Para publicar uma nova versão:

```bash
railway up --service flashcards-judo
```

## Regerar as imagens

```bash
pip install pymupdf pillow
python scripts/extrair_golpes.py apostilajudo.pdf
```

Para corrigir um nome ou adicionar uma grafia aceita, edite a lista `G` no script e rode de novo.
