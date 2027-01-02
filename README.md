# Painel Leitura

Ferramentas da livraria que rodam direto no navegador. Nada é enviado para servidor: os arquivos (XML e planilhas) são lidos no próprio computador.

- **Análise por XML**: carrega o XML da NF-e de compra, classifica a natureza da operação pelo CFOP (compra, consignação etc.), calcula o desconto da nota, o custo real e o preço de venda sugerido. Em nota de consignação a precificação fica oculta (dá para abrir pelo botão). Exporta Excel e o CSV do modelo promoção.
  - **Análise de XML em lote**: abre o .rar baixado do Qive (ou .zip, ou vários .xml), lista todas as notas com CFOP e natureza, filtra por natureza e pesquisa ISBN/título/nota/fornecedor. Cada nota abre com a mesma análise da nota única; a pesquisa por ISBN abre a nota direto no livro. Também cruza o Excel da lista de falta dos mais vendidos (código de barras, descrição, ranking) com os livros das notas: procura o mesmo ISBN só nas notas de compra e de consignação (acerto de consignação fica de fora) e mostra em qual nota cada livro vai chegar; exporta o resultado em Excel.
- **Conferência de nota**: carrega o XML de uma nota emitida e confere o físico bipando os ISBNs. O progresso fica salvo no navegador.
- **Conferência de pedidos**: carrega o relatório de vendas do Mercado Livre, o de pedidos da Shopee (.xlsx) e/ou a lista de envio da Amazon (.txt) e confere os pacotes lendo a etiqueta (foto do QR Code ou do código de barras, câmera ao vivo ou leitor de código de barras). Mostra a barra de progresso total e uma por plataforma (clicar nela filtra as listas), e separa as listas de faltam, conferidos, cancelados e livros a separar por plataforma. O filtro de prazo separa os atrasados, os que vencem hoje e os dos próximos dias, no horário de Brasília (na Amazon vale o `expected-ship-date`). O calendário "Data de envio" mostra só os pedidos dos dias marcados: os dias com pedido ficam coloridos, com quantos faltam, e os sem pedido, cinza (o relatório do Mercado Livre não traz essa data). O progresso fica salvo no navegador.
- **Ilhas e estantes**: já vem com uma planilha de localizações (`dados/localizacoes-base.json`, pública como o resto do site; para atualizar: `node tools/gerar-base-localizacoes.js planilha.xlsx`) e aceita outra do SimpleSet (.xlsx), que passa a valer no aparelho. Ela mostra o que está em cada ilha (parte de cima e saia) e estante (prateleiras), com capa, autor e tema. A câmera do celular lê os ISBNs um atrás do outro, sem apertar botão, e avisa livro repetido, fora do tema da ilha ou que consta em outra localização. Tem filtro por local (parte de cima, saia ou prateleira), por um ou mais temas e por leitura, e sugestão de ordem pelas três primeiras letras do autor, só na saia (a estante na lateral da ilha) e nas estantes. O tema e o autor vêm da BrasilAPI e da Open Library (só o ISBN é enviado) e podem ser corrigidos à mão. As leituras ficam salvas só no aparelho. A câmera precisa do site em https.
- **Entrada de frete**: lê de uma vez as notas de frete (CT-e, modelo 57) em XML ou PDF, soltos ou em .zip/.rar, e confere número, série, modelo, chave de acesso e protocolo de cada uma. Separa em prontas, atenção e fora, sempre com o motivo, e exporta Excel. As notas marcadas podem ser enviadas ao robô de lançamento, que é instalado à parte no navegador e não faz parte deste repositório.
- **Controle de estoque**: lê a planilha de estoque do sistema base, agrupa por ano da última entrada e por editora, e exporta a planilha de devolução.
- **Metas** (Fase 1): importa em lote as planilhas de faturamento do sistema base (.xlsx ou .zip) para um histórico único por data e mostra o calendário do mês, ou de um período livre, contra o ano anterior, dia da semana com dia da semana (data menos 364 dias). Tem filtros de loja, Livraria, Papelaria e Informática e Games, cadastro de metas da loja e dos setores, acumulado, projeção e situação da meta, dia parcial, loja fechada (25/12 e 01/01 todo ano), anotações e backup em JSON. Os dados ficam no IndexedDB do navegador.
  - **Vendedores** (Fase 2): painel da equipe com ranking por função (padrão: Vendedor), quem precisa de atenção e destaques sempre com o motivo em números, venda por função e mapa pessoa × dia; página de cada pessoa com projeção pelos dias restantes (da escala ou informados), gráficos do dia e do acumulado contra o ritmo da meta, comparação com outra pessoa ou outro mês, escala marcada à mão, histórico, acompanhamento e resumo para imprimir; gerenciar equipe (funções com data de início, entrada, saída, unir nomes parecidos); metas dos vendedores; importação de vendedor × categoria colada da tela ou em CSV. A venda diária de uma pessoa só existe com planilhas de um dia: o total do mês nunca é dividido pelos dias.
  - **Escala e análise** (Fase 3): importação da escala do mezanino (modelo .xlsx com listas, instrução pronta para colar na IA, prévia em calendário com nomes desconhecidos, conflitos e CONFERIR; reenviar substitui o mês), mezanino no ranking, no detalhe do dia e na projeção; datas especiais com comparação com a mesma data especial do ano anterior; dias fora do padrão (⚡) contra a mediana dos mesmos dias da semana; conferência da soma dos dias com a planilha do mês inteiro; resumo dos setores com participação, meta, projeção e situação.
  - **Navegação**: cada tela tem endereço próprio (`#metas/vendedores`, `#metas/papelaria`, `#metas/importar/escala` etc.), então o Voltar do navegador e os links diretos funcionam; faixa "onde estou" (Vendedores › Nome); setas do teclado nas abas, no calendário e no detalhe do dia; "Comece por aqui" quando ainda não há dados; menu numa linha só no celular.

## Como usar

- **Pela internet:** ative o GitHub Pages (abaixo) e abra `https://anderson-gustavox.github.io/Painel-Leitura/`.
- **Como aplicativo no celular (PWA):** abra o link e toque em **Instalar app** (Android) ou em Compartilhar › Adicionar à Tela de Início (iPhone). Depois da primeira visita ele abre também sem internet; capas, temas e autores continuam precisando dela.
- **No computador:** dê dois cliques em `index.html`.

### Ativar o GitHub Pages

No repositório, abra **Settings → Pages**. Em *Build and deployment*, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`, e clique em **Save**. Em um ou dois minutos o link fica no ar, e cada novo `git push` atualiza o site.

## Estrutura

```
index.html              telas (HTML)
css/style.css           visual: cores (variáveis), letra e peças comuns
css/moldura.css         menu (lateral no computador, embaixo no celular) e tela de envio de arquivo
css/pc-*.css            visual só do computador (loja e gestão)
css/cel-*.css           visual só do celular (loja e gestão)
fontes/                 letra Figtree (licença aberta OFL)
js/comum.js             funções compartilhadas (formatação, download, área de arquivo)
js/precificacao.js      tela de análise por XML (análise do conteúdo e precificação)
js/lote.js              análise de XML em lote (.rar/.zip do Qive)
js/nfe.js               leitura do XML da NF-e
js/cfop.js              consulta e classificação do CFOP
js/cfop-dados.js        tabela de CFOP (gerada do cfop.json)
cfop.json               tabela oficial de CFOP (fonte)
tools/gerar-cfop.py     gera js/cfop-dados.js; rode após alterar o cfop.json
js/conferencia.js       tela de conferência
js/pedidos.js           tela de conferência de pedidos (Mercado Livre, Shopee e Amazon)
js/estoque.js           tela de estoque
js/estoque-parse.js     leitura da planilha de estoque
js/estoque-worker.js    roda a leitura da planilha em segundo plano
js/metas-core.js        Metas: datas (sempre em UTC), valores em centavos, comparação, projeção e situação
js/metas-planilha.js    Metas: leitura da planilha de faturamento (acha as colunas pelo nome)
js/metas-modelo.js      Metas: histórico na memória, contas do calendário e planejamento da importação
js/metas-db.js          Metas: banco no navegador (IndexedDB), desfazer importação e backup
js/metas-equipe.js      Metas: contas da equipe (funções, venda por pessoa, projeção do vendedor, unir nomes)
js/metas-vendedores.js  Metas: telas dos vendedores (painel, página da pessoa, gerenciar equipe, metas, vendedor × categoria)
js/metas-escala.js      Metas: leitura e conferência da escala do mezanino, modelo .xlsx e instrução para IA
js/metas-analise.js     Metas: telas da escala, datas especiais, resumo dos setores e conferência com o mês inteiro
js/metas.js             Metas: telas
tests/metas.test.js     testes de cálculo e importação: node tests/metas.test.js
tests/metas_navegador.py testes no navegador (Playwright): python tests/metas_navegador.py
tests/logica*.py/.js    testes das contas e dos dados salvos nas outras telas
js/xmls.js              abre .xml, .zip e .rar (lote e frete)
js/frete-core.js        Frete: leitura e conferência do CT-e, histórico do que já foi lançado
js/frete-pdf.js         Frete: leitura do PDF (DACTE) no layout do Qive
js/frete.js             Frete: tela
js/frete-robo.js        Frete: monta a fila para o robô de lançamento e mostra o andamento
tests/frete_*.py        testes do frete: python tests/frete_tela.py [chromium|firefox]
tests/pedidos_amazon.py lista da Amazon e filtro de prazo: python tests/pedidos_amazon.py
js/ilhas-core.js        Ilhas: regras (localizações, temas, repetidos, ordem por autor)
js/ilhas-dados.js       Ilhas: banco no navegador (IndexedDB) e consulta de tema e autor
js/ilhas-leitor.js      Ilhas: leitura contínua de ISBN pela câmera
js/ilhas-leitura.js     Ilhas: tela de leitura
js/ilhas-estante.js     Ilhas: tela para ver e organizar as ilhas
js/ilhas-extras.js      Ilhas: onde está o livro, o que falta e o que sobrou, continuar de onde parei
js/ilhas.js             Ilhas: junta as telas
tests/ilhas*.{js,py}    testes de Ilhas e estantes (ilhas_completo.py faz o caminho inteiro)
js/pwa.js               botão Instalar app
sw.js                   guarda os arquivos para abrir sem internet
manifest.webmanifest    nome, ícones e atalhos do aplicativo
js/app.js               navegação entre as telas
tools/gerar-unrar.py    gera vendor/unrar.js a partir do pacote node-unrar-js
vendor/unrar.js         node-unrar-js 2.0.2 (MIT) com o WASM embutido, para abrir .rar no navegador
vendor/zxing-reader.js  zxing-wasm 3.1.9 (MIT; zxing-cpp Apache-2.0), lê o código de barras quando o navegador não tem leitor próprio; gerado por tools/gerar-zxing.py
vendor/pdf-leitor.js    pdf.js 6.5.438 (Apache-2.0), lê o PDF da nota de frete; gerado por tools/gerar-pdfjs.js
vendor/jsQR.js          jsQR 1.4.0 (Apache-2.0), lê QR Code da foto quando o navegador não tem leitor próprio
vendor/xlsx.full.min.js biblioteca SheetJS 0.20.3 (Excel), guardada no projeto para não depender de CDN
```
