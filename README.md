# Painel Leitura

Ferramentas da livraria que rodam direto no navegador. Nada é enviado para servidor: os arquivos (XML e planilhas) são lidos no próprio computador.

- **Precificação por XML**: carrega o XML da NF-e de compra, calcula o desconto da nota, o custo real e o preço de venda sugerido. Exporta Excel e o CSV do modelo promoção.
- **Conferência de nota**: carrega o XML de uma nota emitida e confere o físico bipando os ISBNs. O progresso fica salvo no navegador.
- **Controle de estoque**: lê a planilha de estoque do sistema base, agrupa por ano da última entrada e por editora, e exporta a planilha de devolução.

## Como usar

- **Pela internet:** ative o GitHub Pages (abaixo) e abra `https://anderson-gustavox.github.io/Painel-Leitura/`.
- **No computador:** dê dois cliques em `index.html`.

### Ativar o GitHub Pages

No repositório, abra **Settings → Pages**. Em *Build and deployment*, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`, e clique em **Save**. Em um ou dois minutos o link fica no ar, e cada novo `git push` atualiza o site.

## Estrutura

```
index.html              telas (HTML)
css/style.css           visual
js/comum.js             funções compartilhadas (formatação, download, área de arquivo)
js/precificacao.js      tela de precificação
js/conferencia.js       tela de conferência
js/estoque.js           tela de estoque
js/estoque-parse.js     leitura da planilha de estoque
js/estoque-worker.js    roda a leitura da planilha em segundo plano
js/app.js               navegação entre as telas
vendor/xlsx.full.min.js biblioteca SheetJS 0.18.5 (Excel), guardada no projeto para não depender de CDN
```
