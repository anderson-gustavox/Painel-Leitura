# Metas, próxima fase: equipe, gráficos, interface e automação do SimpleSet

Este arquivo complementa o README principal do módulo Metas. As regras de lá continuam valendo. Se houver conflito, vale este.

## 1. Antes de programar

1. Leia o README principal, o PROGRESSO.md (se existir) e o código atual.
2. Diga o que já existe de cada parte abaixo: equipe, gráficos, escala do mezanino e importação em lote. Não refaça o que já funciona.
3. Mostre o plano da Parte A e espere a confirmação.
4. Faça uma parte por vez, rode os testes e espere a validação.
5. Não altere as outras páginas do site. Faça backup dos dados salvos antes de mudar o formato deles.

**Ordem:** A (equipe), B (gráficos), C (interface), D (automação).

## 2. Parte A: Gerenciar equipe

### Mostrar só quem importa
Hoje a tela lista todos que já apareceram em qualquer planilha, inclusive quem saiu da loja.

- Abrir no filtro **"Período mais recente"**: só quem aparece nas vendas do período mais novo da comparação.
- O período mais recente é o que tem a **data final mais nova**, não importa a ordem de importação:

| Comparação aberta | Equipe mostrada |
|---|---|
| Dezembro de 2025 x dezembro de 2026 | Dezembro de 2026 |
| Novembro de 2026 x dezembro de 2026 | Dezembro de 2026 |

- Incluir também quem está na escala desse período, mesmo sem venda. Assim um vendedor novo não some.
- Se o período mais recente ainda não tiver dados de pessoas, usar o último que tiver e avisar qual é.
- Outras opções do filtro: "Período anterior" e "Todos".
- Mostrar a contagem, por exemplo: "12 pessoas em dezembro de 2026, 9 antigas ocultas".
- Ocultar não é apagar: vendas, metas e histórico das pessoas antigas continuam salvos.
- Usar o mesmo filtro no ranking, no cadastro de metas e nos avisos de "Sem função".

### Limpar função
- **Limpar de uma pessoa:** botão na linha dela.
- **Limpar das selecionadas:** caixas de seleção.
- **Limpar de todos:** só das pessoas visíveis no filtro atual, por padrão. Para incluir as antigas, marcar uma opção separada.
- Limpar das selecionadas ou de todos pede confirmação com a quantidade: "Limpar a função de 12 pessoas?".
- Depois de limpar, mostrar "Desfazer".
- A pessoa volta para "Sem função". Vendas, metas, escala e anotações não mudam.

## 3. Parte B: gráficos do vendedor

Primeiro confira se já existem gráficos. Se existirem, melhore os atuais.

Clicar no nome do vendedor abre a página dele com:

1. **Venda por dia:** uma coluna para cada dia do mês, com linha da média em dias de loja e linha da meta diária.
2. **Ritmo da meta:** acumulado do mês contra o necessário para bater a meta.
3. **Mês a mês:** total e média por dia trabalhado, com o melhor mês, o pior mês e a maior queda destacados.

Acima dos gráficos, uma frase simples, como: "Matheus está 8% abaixo do ritmo da meta. Melhor dia: sábado, 12/12."

### Ao passar o mouse em um dia
Mostrar um cartão com:
- data e dia da semana;
- valor vendido;
- diferença para a média dele e para a meta do dia;
- posição dele entre os vendedores naquele dia;
- situação na escala.

Exemplo em dia de mezanino:

> **Terça, 15/12**
> Vendeu R$ 620,00
> **Dia de mezanino**
> 5% acima da média dele em dias de mezanino

Regras:
- No dia de mezanino, comparar com a média de mezanino dele, não com a média de loja.
- O mezanino também fica visível sem o mouse, com cor, ícone e legenda.
- Folga, férias e falta têm marca própria. Dia sem planilha aparece como "sem dados", nunca como zero.
- Sem escala importada, mostrar "escala não informada". Não supor que era dia de loja.
- Mês incompleto não pode ser chamado de pior mês. Comparar pela média por dia trabalhado.
- No celular, tocar no dia abre o mesmo cartão. No teclado, as setas mudam de dia.

## 4. Parte C: interface mais fácil

- A primeira tela responde, nesta ordem: estamos ganhando? Vamos bater a meta? Quem precisa de atenção?
- Um botão principal por tela. Ações pouco usadas vão para um menu.
- Usar palavras do dia a dia: "Quanto falta", "Vai bater a meta?", "Melhor dia". Evitar termos técnicos.
- Manter filtro e período sempre visíveis no topo.
- Usar as mesmas cores com o mesmo significado em todas as telas, sempre com ícone ou texto.
- Tela vazia explica o próximo passo, com botão. Exemplo: "Faltam 3 dias de vendas. Importar planilhas".
- Mensagem de erro diz o que aconteceu e como resolver.
- Mostrar no topo "Dados atualizados até 20/12" e os dias que faltam.
- Manter tooltips, animações curtas e boa leitura no celular e no notebook.

Antes de mudar, liste os 5 maiores problemas da interface atual e a solução de cada um. Espere a aprovação.

## 5. Parte D: automação do SimpleSet

### Objetivo
Hoje é dia 23 e os dados param no dia 20. O robô baixa **uma planilha para cada dia que falta** (21, 22 e 23), porque a planilha de vários dias só traz o total de cada vendedor.

### Ferramenta
- **Python com Playwright**, controlando o navegador.
- Encontrar botões e campos pelo nome ou rótulo. Posição do mouse na tela só em último caso.
- Se uma parte da tela só aceitar teclado, usar as teclas pelo próprio Playwright.

### Limites de segurança
- Login sempre manual. Nunca pedir, gravar ou salvar a senha.
- O robô só abre o relatório de vendas e exporta. Não pode lançar, editar, excluir nem confirmar nada em outras telas.
- Se aparecer uma tela inesperada, parar e avisar. Não tentar adivinhar o botão.
- Fazer uma pausa de cerca de 2 segundos entre relatórios e parar depois de 2 falhas seguidas.
- Endereço do sistema, planilhas baixadas e gravações ficam só no computador e entram no `.gitignore`.
- Antes de usar na rotina, o usuário confirma com a TI ou a gerência se a automação é permitida.

### Como o robô funciona
1. Recebe o período ou a lista de dias que faltam.
2. Abre o navegador e espera o usuário entrar no SimpleSet.
3. Abre o relatório de vendas.
4. Coloca o mesmo dia como início e fim.
5. Exporta e espera o download terminar.
6. **Abre a planilha e confere se a data é a pedida.** Se não for, separa o arquivo e para.
7. Salva como `vendas_AAAA-MM-DD`, mantendo a extensão original.
8. No primeiro dia, pausa e pede para o usuário conferir. Depois faz os outros sozinho.
9. No fim, mostra os dias baixados, os que falharam e o motivo.

Regras:
- Dia que já existe é pulado, a não ser que o usuário peça para baixar de novo.
- O dia de hoje entra como **parcial** e é baixado de novo na próxima vez.
- Se cair no meio, continua de onde parou.
- Se a sessão expirar, pausa e pede o login.
- Ter um modo de teste com um dia só.

### Botão no site
Uma página no navegador não consegue abrir um programa Python sozinha. Verifique como o projeto roda e escolha:

- **Se já existe um servidor Python local:** o botão "Buscar vendas que faltam" chama o robô e, no fim, abre a prévia da importação. O servidor aceita pedidos só do próprio computador e do próprio site.
- **Se não existe:** criar um atalho `Buscar vendas.bat`. O site mostra os dias que faltam e um botão para copiar o período. No fim, abre a pasta com os arquivos para arrastar ao site.

Comece pelo atalho, mesmo no primeiro caso. O botão entra só depois que o robô funcionar sozinho.

### Cartões de passo a passo
Ao iniciar a busca, mostrar um cartão por passo, com imagem, frase curta e progresso:

1. "Você está logado no SimpleSet?"
2. "Esta é a tela do relatório?"
3. "Vou buscar os dias 21, 22 e 23. Está certo?"
4. "Baixei o dia 21. A data e o total conferem?"
5. "Buscando dia 22: 2 de 3"
6. "Pronto. 3 dias baixados. Importar agora?"

Usar imagens sem nomes, valores ou outros dados reais. Em erro, o cartão mostra o que fazer e os botões "Tentar de novo" e "Parar".

### Passo a passo para construir com o Claude Code

**Passo 1. Instalar.** O Claude Code prepara o ambiente em uma pasta `automacao-simpleset` e explica cada comando antes de rodar:

```
py -m venv .venv
.venv\Scripts\python -m pip install playwright
```

Usar o Edge já instalado no Windows (`channel="msedge"`).

**Passo 2. Gravar o caminho.** O Claude Code cria um `gravar.py` como este:

```python
from playwright.sync_api import sync_playwright

url = input("Endereço do SimpleSet: ")
with sync_playwright() as p:
    navegador = p.chromium.launch(channel="msedge", headless=False)
    pagina = navegador.new_context(accept_downloads=True).new_page()
    pagina.goto(url)
    pagina.pause()
```

O usuário deve:
1. rodar o programa e **fazer o login antes de gravar**, para a senha não ir para o código;
2. clicar em "Record" na janela do Playwright;
3. gerar o relatório de um dia, do começo ao fim;
4. parar a gravação, copiar o código e conferir se não há senha nem dados pessoais;
5. entregar o código ao Claude Code.

**Passo 3. Um dia.** Transformar a gravação em uma função que baixa um dia já fechado. O usuário compara com a planilha gerada à mão.

**Passo 4. Três dias.** Repetir para três dias, com conferência da data em cada arquivo.

**Passo 5. Só o que falta.** Ler a lista de dias que faltam, pular os prontos e retomar após falha.

**Passo 6. Facilitar.** Criar o atalho, os cartões e, se der, o botão no site.

Não avançar de passo sem o anterior funcionar no SimpleSet real.

## 6. Testes obrigatórios

Usar dados e páginas fictícias nos testes automáticos. Nunca usar o SimpleSet real neles.

| Parte | Situação | Resultado esperado |
|---|---|---|
| Equipe | Importar 2026 antes de 2025 | O mais recente continua sendo 2026 |
| Equipe | Novembro x dezembro de 2026 | Mostra a equipe de dezembro |
| Equipe | Pessoa antiga oculta | Vendas e histórico continuam iguais |
| Equipe | Vendedor novo, na escala e sem venda | Aparece na lista |
| Equipe | Limpar todos e desfazer | Todas as funções voltam |
| Equipe | Limpar todos com filtro ativo | Pessoas ocultas não mudam |
| Gráfico | Mouse em dia de mezanino | Mostra o aviso e a média de mezanino |
| Gráfico | Dia sem planilha | "Sem dados", sem coluna zero |
| Gráfico | Escala não importada | "Escala não informada" |
| Gráfico | Mês atual incompleto | Não é marcado como pior mês |
| Robô | Faltam 21, 22 e 23 | Gera três arquivos separados |
| Robô | Planilha veio com a data errada | Separa o arquivo e para |
| Robô | Queda no segundo dia | Retoma sem repetir o primeiro |
| Robô | Sessão expirou | Pausa e pede o login |
| Robô | Botão mudou de nome | Para e informa o passo |
| Robô | Dia de hoje | Entra como parcial |
| Robô | Busca em código, registros e gravação | Nenhuma senha salva |

## 7. Mensagens para usar no Claude Code

**Para começar:**

```
Leia o README.md, o PROGRESSO.md (se existir) e o
README-PROXIMA-FASE.md. Me diga o que já existe e o que falta em cada
parte. Depois mostre o plano da Parte A e espere minha confirmação.
```

**Ao terminar cada parte:**

```
Rode os testes desta parte, corrija as falhas e me mostre o resultado.
Diga como eu confiro na tela e atualize o PROGRESSO.md.
```

**Para começar a automação:**

```
Vamos fazer a Parte D, um passo por vez. Comece pelo Passo 1, explique
o que eu preciso fazer e espere minha confirmação antes do próximo.
```
