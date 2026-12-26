# Progresso — Módulo Metas

Atualizado em 23/12/2026 (fim do dia).

## Já feito

### Fase 1 — concluída, validada pelo usuário e publicada (commit `8be090c`)
- Leitura da planilha de faturamento (`js/metas-planilha.js`): acha as colunas pelo nome, confere os totais entre os blocos e recusa valor ilegível.
- Importação em lote (.xlsx e .zip) com prévia, recorte (loja toda, grupo, categoria ou pessoa), repetidos, conflitos e desfazer. Cada arquivo é gravado numa transação só (`js/metas-db.js`, IndexedDB).
- Calendário do mês ou de um período livre, dia da semana com dia da semana (364 dias), filtros Loja, Livraria, Papelaria e Informática e Games.
- Metas da loja e dos setores, meta do dia pelo peso do ano anterior, acumulado, projeção e situação.
- Dia parcial, loja fechada, anotações, grupos das categorias e backup em JSON.

### Fase 2 — vendedores (concluída e publicada, commits `9c96085`, `a46776c`, `a1b63a9`)
- `js/metas-equipe.js`: contas da equipe, sem tela.
  - Função da pessoa por data: a primeira função vale para todo o histórico.
  - Entrada e saída.
  - Venda da pessoa sem contar um dia duas vezes (`cobrirPessoa`).
  - Projeção do vendedor pelos dias restantes, que vêm da escala ou são informados.
  - Médias por dia de loja e de mezanino, tendência, folga com venda, participação.
  - Venda por setor, histórico, nomes parecidos e união de nomes.
- `js/metas-vendedores.js`: telas dos vendedores.
  - Painel da equipe, com ranking e animação, Precisa de atenção e Destaques.
  - Página da pessoa, com gráficos SVG de eixo único, comparação, escala marcada à mão, acompanhamento e resumo para imprimir.
  - Gerenciar equipe.
  - Metas dos vendedores.
  - Importação de vendedor × categoria: colar da tela ou CSV (datas em 01/12/2026 ou 2026-12-01).
- O detalhe do dia agora mostra os vendedores, os grupos e categorias, e os produtos mais vendidos (por valor ou quantidade), com animação de expandir do card.
- Testes:
  - `node tests/metas.test.js`: 45 passam (9 novos da Fase 2).
  - `python tests/metas_navegador.py`: 24 passam (7 novos da Fase 2). No Windows, rodar com `PYTHONIOENCODING=utf-8`.
- Conferido com as planilhas reais: 44 pessoas, e a soma das pessoas é igual à venda da loja (R$ 1.189.063,23).

- Gerenciar equipe: equipe da planilha mais recente (opção de todas), pesquisa, limpar funções, função Avulso, lista sem voltar para o topo.

### Fase 3 — escala e análise (concluída, aguardando validação do usuário)
- `js/metas-escala.js` (sem tela): lê a escala colada ou em planilha, data em vários formatos, situação e turno; acusa nome desconhecido (com sugestão), data ilegível ou fora do mês, conflito, CONFERIR e linha repetida; junta turnos diferentes do mesmo dia; reenviar substitui o mês. Gera o modelo .xlsx com listas de escolha e a instrução para IA.
- `js/metas-analise.js`: tela da escala (modelo, instrução, prévia em calendário, associar nomes, salvar), datas especiais (cadastro, repetir no ano seguinte), resumo dos setores (clique abre o setor) e conferência da soma dos dias com a planilha do mês inteiro.
- Mezanino no ranking (média por dia e dias), no detalhe do dia ("No mezanino") e na projeção.
- Datas especiais: estrela no card, aviso, comparação com a mesma data especial do ano anterior.
- Dias fora do padrão (⚡): comparados com a mediana de até 6 mesmos dias da semana anteriores; limite nas Configurações (padrão 40%).
- Navegação: endereço por tela (Voltar/Avançar e link direto), título da aba e faixa "onde estou", foco no título ao abrir uma pessoa, Voltar devolve o ranking na mesma posição, teclado (setas nas abas, no calendário e no detalhe do dia; Esc devolve o foco), "Comece por aqui" sem dados, menu numa linha no celular e sem rolagem lateral.
- Testes: `node tests/metas.test.js` 59 passam; `python tests/metas_navegador.py` 36 passam (inclui navegação: rotas, Voltar, link direto, teclado, tempo de troca de tela < 250 ms, celular 390 px).
- Conferido com as planilhas reais: os dois meses batem com a soma dos dias (R$ 1.189.063,23 e R$ 1.632.680,55).

### Próxima fase (README-PROXIMA-FASE.md) — em andamento
O usuário aprovou fazer as partes A, B e C de uma vez e adiantar a D. Respostas dele:
- "Período mais recente" = mês aberto no calendário; "Período anterior" = o mesmo mês do ano anterior; o "Desfazer" vale enquanto a tela estiver aberta.
- Gráfico mês a mês = colunas da média por dia trabalhado; o total fica no cartão e na tabela.
- Parte C: aprovados os 5 problemas e as soluções (ver abaixo).
- Parte D: pode instalar o Playwright em `automacao-simpleset/` (venv, Edge) e adiantar o robô testado só com páginas fictícias.

**Parte A — equipe: concluída e publicada (commit `6d61a6a`)**
- Filtro Período mais recente / Período anterior / Todos; inclui quem está na escala; sem venda no período, usa o último mês e avisa.
- Contagem "N pessoas em <mês>, M antigas ocultas". Ocultar não apaga nada.
- Limpar: de uma pessoa (botão na linha), das selecionadas (caixas) e de todos (só os visíveis, ou com "incluir as pessoas antigas"); confirmação com a quantidade; Desfazer.
- Mesmo filtro no cadastro de metas dos vendedores e nos avisos de "Sem função".
- Escala: nome desconhecido pode ser cadastrado como pessoa nova (vendedor que ainda não vendeu).
- Testes: Node 66, navegador 37, todos passando.

**Parte B — gráficos do vendedor: em andamento, NÃO publicado (só na pasta, sem commit)**
- Feito e testado (Node 70 passando): `js/metas-equipe.js` ganhou `posicaoDia`, `cartaoDiaPessoa` (mezanino compara com a média de mezanino; sem escala, "escala não informada"; dia sem planilha, "sem dados"), `ritmoPessoa` e `mesAMes` (melhor, pior e maior queda só entre meses completos).
- Escrito, ainda sem conferir na tela: em `js/metas-vendedores.js`, a frase de cima ("Fulano está 8% abaixo do ritmo da meta. Melhor dia: …"), o gráfico Venda por dia (linha da média, mezanino listrado com M e legenda, "s/d" nos dias sem dados, cartão novo), o gráfico Mês a mês e o cartão com toque e setas do teclado. CSS no fim de `css/style.css`. `?v=202612240`.
- Próximo passo: abrir a página de um vendedor e conferir os gráficos (o script de print `shot_pes.py` foi interrompido), escrever os testes no navegador da Parte B (mouse em dia de mezanino, dia sem planilha, escala não importada, mês incompleto), rodar as duas suítes, fazer o commit e o push.

**Parte B publicada em 23/12 junto com a C** (conferida na tela; os gráficos diários pedem planilhas de um dia).

**Envio rápido (23/12):** cartão "Enviar planilhas dos dias" na tela principal (#mtDropRapido): várias planilhas ou .zip de uma vez, vai para Importar › Vendas com a prévia. A escala também aceita vários arquivos (as linhas são juntadas).

**Parte C — interface: feita em 23/12** (cartões Estamos ganhando? / Vai bater a meta? / Quanto falta, "Dados atualizados até", rótulos do dia a dia, barra de mês e filtros fixa). Itens 3 (menu Mais) e mensagens de erro: a fazer.

Antes: Os 5 problemas aprovados: (1) cartões no topo "Estamos ganhando? / Vai bater a meta? / Quem precisa de atenção"; (2) "Dados atualizados até DD/MM · faltam …" com o botão Importar; (3) um botão principal por tela e o resto num menu "Mais"; (4) palavras do dia a dia (Vai fechar o mês em, Vendido até agora, Quanto falta, Melhor dia); (5) barra de mês e filtro sempre visível no topo, e mensagens de erro que dizem o que fazer.

**Parte D — robô do SimpleSet: EM ESPERA a pedido do usuário (23/12); importação continua manual.** Passo 1 (instalar) autorizado. Depois: o `gravar.py`, a gravação feita pelo usuário (login manual, nunca a senha) e o robô adiantado com páginas fictícias. Não existe servidor Python: o caminho é o atalho `Buscar vendas.bat`.

**Ajustes de 23/12 (tarde):**
- Escala marcada à mão: sem marca = Loja se vendeu, folga se não vendeu; um clique marca (Mezanino por padrão; Folga, Férias, Falta na barra) e outro desmarca.
- Meta padrão do vendedor por mês (configuracoes, chave metaPadraoVendedor|AAAA-MM): quem vira Vendedor sem meta própria pega o padrão.
- Feriados nacionais, vésperas e móveis (Páscoa) entram sozinhos como datas especiais (★) e cada um é comparado com a mesma data do ano anterior; o acumulado continua dia da semana com dia da semana.
- Linha "⇄" acima do calendário explica com qual data do ano anterior cada dia é comparado.
- O "?" no dia: uma planilha diz cobrir o dia mas não traz venda nele (exportada antes de o dia fechar). Reimportar a planilha do dia.

## Falta
- Terminar a Parte B, depois as Partes C e D (ver acima).
- Em espera: filtro de produtos por setor (a planilha não traz a categoria do produto).

## Decisões tomadas
- A venda é a coluna "Resultado", já com as devoluções descontadas.
- Quadrinhos e revistas vão para Livraria. Migração vai para Papelaria. Uma categoria nova sem regra cai em Papelaria, com o aviso "confira este grupo".
- "VENDEDOR PONTOCOM" são as vendas online: função automática "Online", visível.
- "VENDA LJxx" é a venda da loja sem vendedor: função "Venda da loja", neutra, só entra no total.
- A loja fecha só em 25/12 e 01/01, todo ano. Dá para editar nas Configurações.
- Nunca dividir o total de um período pelos dias:
  - a planilha do mês dá só o total de cada pessoa;
  - a venda diária vem só das planilhas de um dia.
- Sem escala, a projeção do vendedor pede os dias restantes. O campo existe para a equipe toda e por pessoa. O valor da pessoa vale mais que o da equipe.
- A escala pode ser marcada à mão ou importada. Reenviar a escala de um mês substitui a anterior. Turnos diferentes no mesmo dia: vale Mezanino > Loja > Falta > Folga > Férias, o resto vai para a observação.
- A conferência com o mês inteiro só compara vendedores e categorias quando todos os dias abertos têm planilha de um dia.
- Gráficos sem dois eixos: a venda da loja entra como índice (% da própria média).
- **Em espera:** filtro de produtos por setor, porque a planilha não traz a categoria do produto, e o teste da exportação filtrada. **Não desenvolver:** script Python para baixar as planilhas.
- As planilhas reais `faturamento_*.xlsx` ficam no `.gitignore`, porque têm nomes de funcionários.

## Erros conhecidos
- Unir pessoas troca a chave dos registros. Por isso, "Desfazer" numa importação anterior à união não remove esses registros.
- `Conferência de pedidos ML.html` na raiz não é deste trabalho e fica fora do Git, de propósito.

## Próximo passo
Conferir na tela e testar a Parte B (código pronto, sem commit), publicar e seguir para as Partes C e D.

# Progresso: Ilhas e estantes (26/12/2026)

- **Pronto:** leitura contínua de ISBN pela câmera, avisos (repetido, fora do tema, outra localização), ver ilhas com capas e filtro por temas, ordem por autor (três letras) e instalação como aplicativo (PWA, funciona sem internet).
- **Regra da loja:** ordem alfabética só na saia (estante na lateral da ilha) e nas estantes; a parte de cima da ilha não segue ordem (`IlhasCore.temOrdem`).
- **Falta conferir em aparelho real:** câmera no Android e no iPhone, som, vibração, lanterna e instalação.
- **Próximo:** exportação para o SimpleSet. Antes, o usuário precisa confirmar qual planilha é o modelo oficial de importação e como o sistema trata o mesmo ISBN em duas localizações.
- **Em aberto:** a ilha 26 aceita Sociologia? A ordem é pelo sobrenome (padrão atual) ou pelo primeiro nome?
- **Ao publicar:** trocar o `?v=` no index.html.
