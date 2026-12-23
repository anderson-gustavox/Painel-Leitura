# Progresso — Módulo Metas

Atualizado em 23/12/2026.

## Já feito

### Fase 1 — concluída, validada pelo usuário e publicada (commit `8be090c`)
- Leitura da planilha de faturamento (`js/metas-planilha.js`): acha as colunas pelo nome, confere os totais entre os blocos e recusa valor ilegível.
- Importação em lote (.xlsx e .zip) com prévia, recorte (loja toda, grupo, categoria ou pessoa), repetidos, conflitos e desfazer. Cada arquivo é gravado numa transação só (`js/metas-db.js`, IndexedDB).
- Calendário do mês ou de um período livre, dia da semana com dia da semana (364 dias), filtros Loja, Livraria, Papelaria e Informática e Games.
- Metas da loja e dos setores, meta do dia pelo peso do ano anterior, acumulado, projeção e situação.
- Dia parcial, loja fechada, anotações, grupos das categorias e backup em JSON.

### Fase 2 — vendedores (concluída, aguardando validação do usuário)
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

## Falta
- Validação da Fase 2 pelo usuário.
- Fase 3: importação da escala do mezanino, datas especiais e o que mais a especificação prevê.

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
- A escala pode ser marcada à mão. A importação da escala fica para a Fase 3.
- Gráficos sem dois eixos: a venda da loja entra como índice (% da própria média).
- **Em espera:** filtro de produtos por setor, porque a planilha não traz a categoria do produto, e o teste da exportação filtrada. **Não desenvolver:** script Python para baixar as planilhas.
- As planilhas reais `faturamento_*.xlsx` ficam no `.gitignore`, porque têm nomes de funcionários.

## Erros conhecidos
- Unir pessoas troca a chave dos registros. Por isso, "Desfazer" numa importação anterior à união não remove esses registros.
- No celular, a 5ª aba do menu (Metas) fica sozinha numa segunda linha.
- `Conferência de pedidos ML.html` na raiz não é deste trabalho e fica fora do Git, de propósito.

## Próximo passo
Esperar a validação da Fase 2. Depois, começar a Fase 3.
