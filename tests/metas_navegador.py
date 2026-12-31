# Testes do módulo Metas no navegador (banco, telas e animações).
# Rode com: python tests/metas_navegador.py   (precisa do Playwright para Python com o Chromium)
# Serve a pasta do projeto num servidor local temporário e usa planilhas fictícias geradas na hora.
import base64, functools, http.server, json, os, sys, threading
from playwright.sync_api import sync_playwright
http.server.ThreadingHTTPServer.request_queue_size = 128  # o padrão (5) recusa arquivos com vários testes ao mesmo tempo

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ok = falhas = 0


def teste(nome, fn):
    global ok, falhas
    try:
        fn(); ok += 1; print('  ok   ' + nome)
    except Exception as e:  # noqa
        falhas += 1; print('  FALHA ' + nome + '\n        ' + str(e).splitlines()[0][:300])


def igual(a, b, msg=''):
    if a != b: raise AssertionError((msg + ': ' if msg else '') + 'esperado %r, veio %r' % (b, a))


def verdade(v, msg='esperado verdadeiro'):
    if not v: raise AssertionError(msg)


class Silencioso(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Silencioso, directory=RAIZ))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/index.html#metas' % srv.server_address[1]

# Gera planilhas fictícias dentro da página (mesmo formato do relatório de faturamento)
GERAR = r"""
(specs) => specs.map(o => {
  const br = c => { const s = (Math.abs(c) / 100).toFixed(2).split('.'); return (c < 0 ? '-' : '') + s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + s[1]; };
  const wb = XLSX.utils.book_new(), aba = (n, l) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(l), n);
  const tot = o.dias.reduce((s, d) => s + d[1], 0);
  aba('Totalizadores', [['Empresa', 'Resultado'], ['Loja Teste', br(tot)]]);
  aba('Vendas por data', [['Diário', 'Vendas', 'Devoluções', 'Resultado']].concat(o.dias.map(([d, v]) => [d.slice(8) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4), br(v), '0,00', br(v)])));
  aba('Vendas por vendedor', [['Vendedor', 'Venda Bruta R$', 'Descontos', 'Venda Líquida R$', 'Devoluções R$', 'Líquido R$']].concat((o.vend || []).map(([n, v]) => [n, br(v), '0,00', String(v / 100), '0,00', br(v)])));
  aba('Vendas por categoria', [['Categoria', 'Venda R$', 'Devoluções', 'Líquido R$']].concat((o.cats || []).map(([n, v]) => [n, br(v), '0,00', br(v)])));
  aba('Produtos vendidos', [['Código', 'Descrição', 'Qtd. Vendida', 'Venda Total'], ['9780000000001', 'LIVRO TESTE', '1,00', '10,00']]);
  return {name: o.nome, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', b64: XLSX.write(wb, {type: 'base64', bookType: 'xlsx'})};
})
"""


def dias(ini, fim, base, passo=0):
    out, d = [], ini
    from datetime import date, timedelta
    a = date.fromisoformat(ini); b = date.fromisoformat(fim); i = 0
    while a <= b:
        out.append([a.isoformat(), base + i * passo]); a += timedelta(days=1); i += 1
    return out


def cats_de(total):
    liv = total // 2; pap = total * 3 // 10
    return [['010000 - L.LITERATURA/INTERESSE GERAL', liv], ['060000 - PAPELARIA', pap], ['130000 - GAMES / MIDIAS', total - liv - pap]]


def enviar(page, specs):
    arqs = page.evaluate(GERAR, specs)
    page.set_input_files('#mtFile', [{'name': a['name'], 'mimeType': a['mimeType'], 'buffer': base64.b64decode(a['b64'])} for a in arqs])
    page.wait_for_function("() => !document.getElementById('mtPrevia').hidden && !document.getElementById('mtImpMsg').textContent")


def stat(page, id_):
    return page.inner_text('#%s .mt-num' % id_).strip()


with sync_playwright() as pw:
    nav = pw.chromium.launch()
    ctx = nav.new_context(viewport={'width': 1280, 'height': 900}, accept_downloads=True, timezone_id='America/Recife')
    page = ctx.new_page()
    erros = []
    page.on('pageerror', lambda e: erros.append(str(e)))
    page.on('console', lambda m: erros.append(m.text) if m.type == 'error' else None)
    page.clock.set_fixed_time('2026-12-23T15:00:00-03:00')
    page.goto(URL)
    page.wait_for_selector('#mtGrade .mt-dia:not(.vazio)')
    page.evaluate("() => MetasDB.apagarTudo()")
    page.reload(); page.wait_for_selector('#mtGrade .mt-dia:not(.vazio)')

    print('\n# Tela e importação')
    teste('abre a página Metas sem erro e as outras páginas continuam lá', lambda: (
        igual(erros, []), verdade(page.is_visible('#v-metas')), igual(page.locator('nav a').count(), 7)))

    def importar_lote():
        page.click('.mt-abas button[data-aba=imp]')
        ant = [{'nome': 'relatorio (2).xlsx', 'dias': [d for d in dias('2025-12-01', '2025-12-31', 80000, 500) if d[0] != '2025-12-25'],
                'vend': [['PESSOA A', 1], ['PESSOA B', 1]], 'cats': []}]
        tot_ant = sum(v for _, v in ant[0]['dias']); ant[0]['vend'] = [['PESSOA A', tot_ant // 2], ['PESSOA B', tot_ant - tot_ant // 2]]
        ant[0]['cats'] = cats_de(tot_ant)
        atual = []
        for i, (d, v) in enumerate(dias('2026-12-01', '2026-12-22', 90000, 700)):
            atual.append({'nome': 'relatorio (%d).xlsx' % (30 - i), 'dias': [[d, v]], 'vend': [['PESSOA A', v // 2], ['VENDEDOR PONTOCOM', v - v // 2]], 'cats': cats_de(v)})
        enviar(page, ant + atual[::-1])
        igual(page.locator('#mtLote tr').count(), 23)
        igual(page.locator('#mtLote .mt-st-pronto').count(), 23)
        page.click('#mtImportar')
        page.wait_for_function("() => !document.getElementById('mtResultado').hidden")
        verdade('23 arquivo(s) entraram' in page.inner_text('#mtResultado'), page.inner_text('#mtResultado'))
    teste('importação em lote: 23 planilhas fora de ordem entram', importar_lote)

    def repetido():
        enviar(page, [{'nome': 'relatorio (99).xlsx', 'dias': [['2026-12-05', 90000 + 4 * 700]], 'vend': [['PESSOA A', 1], ['VENDEDOR PONTOCOM', 1]], 'cats': cats_de(90000 + 4 * 700)},
                      {'nome': 'relatorio (100).xlsx', 'dias': [['2026-12-05', 1234500]], 'vend': [['PESSOA A', 1], ['PESSOA B', 1]], 'cats': cats_de(1234500)}])
        txt = page.inner_text('#mtLote')
        verdade('Já importado' in txt or 'Valor diferente' in txt, txt)
        verdade('Valor diferente do já registrado' in txt, 'pede para escolher')
        page.click('#mtLimpar')
    teste('mesmo dia de novo: já importado; valor diferente: pergunta qual manter', repetido)

    def falha_atomica():
        r = page.evaluate("""async () => {
          try { await MetasDB.aplicarImportacao({imp: {k: 'imp-falha', id: 'imp-falha'}, escritas: [{t: 'vendas_loja', rec: {k: '2099-01-01', data: '2099-01-01', valor: 1}}, {t: 'vendas_loja', rec: {data: 'sem chave'}}]}); return 'gravou'; }
          catch (e) { return [await MetasDB.um('vendas_loja', '2099-01-01'), await MetasDB.um('importacoes', 'imp-falha')]; } }""")
        igual(r, [None, None], 'nada gravado pela metade')
    teste('falha no meio da gravação: nenhum arquivo fica gravado pela metade', falha_atomica)

    print('\n# Calendário e filtros')

    def calendario():
        page.click('.mt-abas button[data-aba=cal]')
        page.wait_for_selector('#mtGrade .mt-dia.ganhou')
        c = page.locator('#mtGrade .mt-dia:not(.vazio)')
        igual(c.count(), 31)
        d22 = c.nth(21).inner_text()
        verdade('ter 23/12/2025' in d22, d22)
        verdade('parcial' in c.nth(22).inner_text().lower(), 'hoje sem dados fica parcial')
        verdade('fechada' in c.nth(24).get_attribute('class'), '25/12 fechado')
        verdade('Ganhou' in c.nth(21).get_attribute('aria-label') or 'Perdeu' in c.nth(21).get_attribute('aria-label'))
    teste('calendário verde e vermelho com o dia equivalente', calendario)

    def filtros():
        page.evaluate("() => { const s = Metas._estado(); }")
        page.click('#mtFiltros button[data-f=loja]'); page.wait_for_timeout(500)
        loja = stat(page, 'mtsReal')
        page.click('#mtFiltros button[data-f=Papelaria]'); page.wait_for_timeout(500)
        pap = stat(page, 'mtsReal')
        verdade(loja != pap, 'realizado muda (%s / %s)' % (loja, pap))
        igual(page.inner_text('#mtFaixaNome'), 'Papelaria')
        verdade(page.locator('#mtGrade .mt-dia:not(.vazio)').nth(0).inner_text() != '', '')
        # troca rápida: no fim, só o número do último filtro
        for f in ['loja', 'Livraria', 'Papelaria', 'Informática e Games', 'loja', 'Papelaria'] * 3:
            page.click('#mtFiltros button[data-f="%s"]' % f)
        page.wait_for_timeout(600)
        igual(stat(page, 'mtsReal'), pap, 'número final é o do último filtro')
        page.click('#mtFiltros button[data-f=loja]'); page.wait_for_timeout(500)
    teste('trocar o filtro muda tudo junto; troca rápida não deixa número antigo', filtros)

    def detalhe():
        page.click('#mtFiltros button[data-f=Livraria]')
        page.locator('#mtGrade .mt-dia:not(.vazio)').nth(9).click()
        verdade('Livraria' in page.inner_text('#mtDiaCorpo'), 'abre no mesmo filtro')
        page.click('#mtDiaX')
        page.click('#mtFiltros button[data-f=loja]')
    teste('abrir o dia com filtro ativo: detalhe abre no mesmo filtro', detalhe)

    def marcar_fechada():
        page.locator('#mtGrade .mt-dia:not(.vazio)').nth(22).click()
        page.click('#mtDiaFechada'); page.wait_for_timeout(200)
        verdade('fechada' in page.locator('#mtGrade .mt-dia:not(.vazio)').nth(22).get_attribute('class'))
        page.click('#mtDiaFechada'); page.wait_for_timeout(200)
        page.click('#mtDiaX')
    teste('marcar e desmarcar loja fechada', marcar_fechada)

    print('\n# Metas')

    def metas():
        page.click('.mt-abas button[data-aba=met]')
        verdade('sem dados' not in page.inner_text('#mtMetasForm .mt-mf.loja'), 'mostra o ano anterior')
        page.fill('#mtMeta-loja', '2.000.000,00'); page.fill('#mtMeta-livraria', '1.000.000,00'); page.fill('#mtMeta-papelaria', '500.000,00'); page.fill('#mtMeta-informaticaegames', '400.000,00')
        verdade('diferente da meta da loja' in page.inner_text('#mtMetasAviso'), 'avisa a soma')
        page.click('#mtSalvarMetas'); page.wait_for_timeout(300)
        verdade('salvas' in page.inner_text('#mtMetasMsg'), 'salva mesmo com soma diferente')
        page.fill('#mtMeta-loja', '2.100.000,00'); page.click('#mtSalvarMetas'); page.wait_for_timeout(300)
        verdade('R$ 2.000.000,00 → R$ 2.100.000,00' in page.inner_text('#mtAlt').replace('\xa0', ' '), page.inner_text('#mtAlt'))
        page.click('.mt-abas button[data-aba=cal]'); page.wait_for_timeout(500)
        igual(stat(page, 'mtsMeta').replace('\xa0', ' '), 'R$ 2.100.000,00')
        verdade(page.locator('.mt-meta').count() > 20, 'meta do dia nos cards')
        verdade(page.is_hidden('#mtSemMeta'), 'aviso de mês sem meta some')
    teste('cadastro de metas: soma diferente avisa e salva; alteração guarda o valor antigo', metas)

    def sem_meta():
        page.click('#mtFiltros button[data-f=Livraria]')
        page.click('#mtAnt'); page.wait_for_timeout(400)
        igual(stat(page, 'mtsMeta'), 'Sem meta')
        page.click('#mtProx'); page.click('#mtFiltros button[data-f=loja]'); page.wait_for_timeout(400)
    teste('mês sem meta mostra "Sem meta"', sem_meta)

    print('\n# Dados')
    numeros = {}

    def backup():
        numeros['antes'] = [stat(page, x) for x in ('mtsMeta', 'mtsReal', 'mtsAcum', 'mtsProj')]
        page.click('.mt-abas button[data-aba=cfg]')
        with page.expect_download() as dl:
            page.click('#mtBackup')
        caminho = dl.value.path()
        numeros['backup'] = caminho
        b = json.load(open(caminho, encoding='utf-8'))
        igual(b['formato'], 'painel-metas')
        # apaga um dia e restaura por cima (tem que avisar antes)
        page.evaluate("() => MetasDB.gravar([{t: 'vendas_loja', del: '2026-12-10'}])")
        avisou = []
        page.once('dialog', lambda d: (avisou.append(d.message), d.accept()))
        page.set_input_files('#mtRestFile', caminho)
        page.wait_for_function("() => /restaurado/.test(document.getElementById('mtBackupMsg').textContent)")
        verdade(avisou and 'SUBSTITUI' in avisou[0], 'avisa antes de substituir')
        page.click('.mt-abas button[data-aba=cal]'); page.wait_for_timeout(600)
        igual([stat(page, x) for x in ('mtsMeta', 'mtsReal', 'mtsAcum', 'mtsProj')], numeros['antes'])
    teste('backup restaurado recupera exatamente os mesmos números (e avisa antes)', backup)

    def recarregar():
        page.reload(); page.wait_for_selector('#mtGrade .mt-dia.ganhou'); page.wait_for_timeout(500)
        igual([stat(page, x) for x in ('mtsMeta', 'mtsReal', 'mtsAcum', 'mtsProj')], numeros['antes'])
    teste('atualização da página mantém o histórico', recarregar)

    def desfazer():
        page.click('.mt-abas button[data-aba=imp]')
        n = page.locator('#mtHist tr').count()
        page.once('dialog', lambda d: d.accept())
        page.locator('#mtHist tr').first.locator('button').click()
        page.wait_for_function("(n) => document.querySelectorAll('#mtHist tr').length === n - 1", arg=n)
        r = page.evaluate("async () => (await MetasDB.todos('vendas_loja')).length")
        igual(r, 30 + 22 - 1)
    teste('desfazer uma importação', desfazer)

    def reduzido():
        ctx2 = nav.new_context(reduced_motion='reduce', viewport={'width': 1280, 'height': 900}, timezone_id='America/Recife')
        p2 = ctx2.new_page(); p2.clock.set_fixed_time('2026-12-23T15:00:00-03:00')
        p2.goto(URL); p2.wait_for_selector('#mtGrade .mt-dia:not(.vazio)')
        verdade(not p2.evaluate("() => document.getElementById('mtGrade').classList.contains('anim')"), 'sem animação de entrada')
        p2.click('#mtFiltros button[data-f=Papelaria]')
        a = stat(p2, 'mtsReal'); p2.wait_for_timeout(500); igual(stat(p2, 'mtsReal'), a, 'número aparece direto')
        ctx2.close()
    teste('movimento reduzido: tudo funciona sem animação', reduzido)

    def celular():
        for w, h in [(390, 844), (1366, 768)]:
            page.set_viewport_size({'width': w, 'height': h})
            page.click('.mt-abas button[data-aba=cal]'); page.wait_for_timeout(400)
            larg = page.evaluate("() => [document.documentElement.scrollWidth, innerWidth]")
            verdade(larg[0] <= larg[1], 'sem rolagem lateral em %dpx: %r' % (w, larg))
            cortado = page.evaluate("() => [...document.querySelectorAll('#mtGrade .mt-dia:not(.vazio) .mt-v')].filter(e => e.scrollWidth > e.clientWidth + 1).length")
            igual(cortado, 0, 'valores cortados em %dpx' % w)
        page.set_viewport_size({'width': 1280, 'height': 900})
    teste('celular e notebook: cards legíveis, sem conteúdo cortado', celular)

    def um_ano():
        page.evaluate("""async () => {
          const ops = [];
          for (let n = 0; n < 366; n++) { const d = MetasCore.addDias('2025-01-01', n);
            ops.push({t: 'vendas_loja', put: {k: d, data: d, valor: 100000 + n}});
            ['010000','060000','130000','050000','120000','150000','030000','020000'].forEach((c, i) => ops.push({t: 'vendas_categoria', put: {k: d + '|' + c, data: d, categoria_id: c, valor: 1000 * (i + 1)}})); }
          await MetasDB.gravar(ops); }""")
        page.reload(); page.wait_for_selector('#mtGrade .mt-dia:not(.vazio)')
        t = page.evaluate("""async () => { const bs = [...document.querySelectorAll('#mtFiltros button')].filter(b => b.dataset.f !== 'vend'); const t0 = performance.now();
          for (let i = 0; i < 12; i++) bs[i % bs.length].click(); return (performance.now() - t0) / 12; }""")
        verdade(t < 150, 'troca de filtro levou %.0f ms' % t)
    teste('um ano de dados: troca de filtro continua rápida', um_ano)

    print('\n# Vendedores (Fase 2)')

    def prep_equipe():
        page.evaluate("() => MetasDB.apagarTudo()")
        page.reload(); page.wait_for_selector('#mtGrade .mt-dia:not(.vazio)')
        page.click('.mt-abas button[data-aba=imp]')
        specs = []
        for i, (d, v) in enumerate(dias('2026-12-01', '2026-12-12', 0)):
            vend = [['PEDRO HENRIQUE SILVA', 30000 + i * 1000], ['PEDRO HENRIQUE TAVARES', 2000], ['RITA TESTE', 20000], ['CAIXA TESTE', 5000]]
            specs.append({'nome': 'dia%d.xlsx' % i, 'dias': [[d, sum(x[1] for x in vend)]], 'vend': vend, 'cats': cats_de(sum(x[1] for x in vend))})
        enviar(page, specs)
        page.click('#mtImportar'); page.wait_for_function("() => !document.getElementById('mtResultado').hidden")
        verdade('4 pessoa(s) sem função' in page.inner_text('#mtResultado'), page.inner_text('#mtResultado'))
        page.evaluate("""async () => { const f = (n, x) => ({t: 'funcoes_pessoa', put: {k: 'p:' + n + '|0000-00-00', pessoa_id: 'p:' + n, funcao: x, data_inicio: '0000-00-00'}});
          await MetasUI.gravar([f('pedro henrique silva', 'Vendedor'), f('pedro henrique tavares', 'Vendedor'), f('rita teste', 'Vendedor'), f('caixa teste', 'Caixa')]); }""")
    teste('equipe importada de planilhas de um dia; pessoas sem função são avisadas', prep_equipe)

    def painel():
        page.click('.mt-abas button[data-aba=cal]'); page.click('#mtFiltros button[data-f=vend]')
        page.wait_for_selector('#mtVend .mt-pc')
        verdade(page.is_visible('#mtVend') and not page.is_visible('#mtGrade'), 'painel no lugar do calendário')
        igual(page.locator('#mtVend .mt-pc').count(), 3, 'ranking padrão: só Vendedor')
        verdade('Pedro Henrique' in page.inner_text('#mtVend .mt-pc >> nth=0'), 'maior venda em primeiro')
        page.select_option('#mtVend .mt-eq-ctrl select >> nth=0', 'Caixa'); page.wait_for_timeout(300)
        igual(page.locator('#mtVend .mt-pc').count(), 1, 'filtro de função')
        page.select_option('#mtVend .mt-eq-ctrl select >> nth=0', 'Vendedor'); page.wait_for_timeout(300)
        verdade('Soma das pessoas' in page.inner_text('#mtVend'), 'tabela por função')
        verdade(page.locator('#mtVend .mt-heat td, #mtVend table.mt-heat td').count() > 0 or 'Pessoa × dia' in page.inner_text('#mtVend'), 'tabela pessoa × dia')
    teste('painel da equipe: ranking só com vendedores, filtro de função e tabelas', painel)

    def pessoa():
        page.locator('#mtVend .mt-pc', has_text='Rita').click()
        page.wait_for_selector('#mtVend .mt-pnome')
        igual(page.inner_text('#mtVend .mt-pnome'), 'Rita Teste')
        verdade(page.locator('#mtVend svg').count() >= 2, 'gráficos do dia e do acumulado')
        verdade('não disponível' in page.inner_text('#mtVend').lower(), 'venda por setor sem dados: não disponível')
        um = "() => MetasDB.um('escala', '2026-12-03|p:rita teste')"
        verdade('Loja' in page.locator('#mtVend .mt-esc-d').nth(0).inner_text(), 'dia com venda sem marca aparece como Loja')
        page.locator('#mtVend .mt-esc-d').nth(2).click(); page.wait_for_timeout(300)
        r = page.evaluate(um)
        igual(r and r['situacao'], 'Mezanino', 'um clique marca Mezanino')
        page.locator('#mtVend .mt-esc-d').nth(2).click(); page.wait_for_timeout(300)
        igual(page.evaluate(um), None, 'outro clique desmarca')
        page.locator('#mtVend .mt-esc-op', has_text='Folga').click(); page.wait_for_timeout(200)
        page.locator('#mtVend .mt-esc-d').nth(2).click(); page.wait_for_timeout(300)
        r = page.evaluate(um)
        igual(r and r['situacao'], 'Folga', 'escolhendo Folga na barra, o clique marca Folga')
        verdade('folga' in page.inner_text('#mtVend').lower(), 'folga com venda aparece')
        page.locator('#mtVend .mt-esc-d').nth(2).click(); page.wait_for_timeout(300)
        igual(page.evaluate(um), None, 'desmarca a folga')
        page.locator('#mtVend input[type=number]').first.fill('8'); page.locator('#mtVend input[type=number]').first.dispatch_event('change')
        page.wait_for_timeout(400)
        verdade(page.evaluate("() => Metas._estado().M.config['restantes|2026-12|p:rita teste']") == 8, 'dias restantes da pessoa gravados')
        page.locator('#mtVend .mt-esc-op', has_text='Mezanino').click(); page.wait_for_timeout(200)
        page.locator('#mtVend .mt-esc-d').nth(2).click(); page.wait_for_timeout(300)
        igual((page.evaluate(um) or {}).get('situacao'), 'Mezanino', 'marca de volta (escala à mão no mês)')
        page.click('#mtVend button:has-text("Resumo do vendedor")')
        verdade(page.is_visible('#mtResumoDlg'), 'resumo abre')
        verdade('Acompanhamento' not in page.inner_text('#mtResumoDlg'), 'resumo sem anotações por padrão')
        page.keyboard.press('Escape')
        page.click('#mtVend button:has-text("← Equipe")'); page.wait_for_selector('#mtVend .mt-pc')
    teste('página da pessoa: gráficos, escala à mão, dias restantes e resumo', pessoa)

    def gerenciar():
        page.once('dialog', lambda d: d.accept())
        page.click('#mtVend button:has-text("Gerenciar equipe")')
        verdade('Parecem a mesma pessoa' in page.inner_text('#mtVend'))
        page.click('#mtVend .mt-quadro button:has-text("Unir")'); page.wait_for_timeout(600)
        ps = page.evaluate("() => [...Metas._estado().M.pessoas.values()].map(p => p.nome).sort()")
        igual(len(ps), 3, 'uma pessoa a menos depois de unir: %r' % ps)
        tot = page.evaluate("() => Metas._estado().M.equipeMes(2026, 12).totalPessoas")
        igual(tot, page.evaluate("() => Metas._estado().M.equipeMes(2026, 12).totalLoja"), 'nenhuma venda some ao unir')
        page.click('#mtVend button:has-text("← Equipe")'); page.wait_for_selector('#mtVend .mt-pc')
        igual(page.locator('#mtVend .mt-pc').count(), 2)
    teste('gerenciar equipe: unir nomes parecidos com confirmação, sem perder venda', gerenciar)

    def metas_vend():
        page.click('.mt-abas button[data-aba=met]')
        page.wait_for_selector('#mtMetasVend input[data-pid]')
        igual(page.locator('#mtMetasVend input[data-pid]').count(), 2, 'só vendedores')
        page.fill('#mtMetaPadraoVend', '10.000,00')
        page.click('#mtMetasVend button:has-text("Aplicar")'); page.wait_for_timeout(300)
        page.click('#mtSalvarMetasVend'); page.wait_for_timeout(500)
        v = page.evaluate("() => [Metas._estado().M.metaPadraoVend(2026, 12), Metas._estado().M.vendedorMes('p:rita teste', 2026, 12).meta]")
        igual(v, [1000000, 1000000], 'meta padrão gravada e usada pela pessoa')
        verdade('10.000,00' in page.inner_text('#mtPadraoInfo'), 'mostra a meta padrão')
        igual(page.input_value('#mtMetaPadraoVend'), '10.000,00', 'o campo mostra o padrão salvo')
        page.click('.mt-abas button[data-aba=cal]'); page.click('#mtFiltros button[data-f=vend]'); page.wait_for_selector('#mtVend .mt-pc')
        verdade('de R$ 10.000,00' in page.inner_text('#mtVend').replace('\xa0', ' '), 'meta aparece no painel')
    teste('metas dos vendedores: mesmo valor para todos e salvar', metas_vend)

    def contorno():
        page.click('.mt-abas button[data-aba=imp]'); page.click('#mtImpContorno')
        page.wait_for_selector('#mtCtTexto')
        page.fill('#mtCtTexto', 'data_inicio;data_fim;vendedor;categoria;valor\n2026-12-01;2026-12-12;RITA TESTE;060000 - PAPELARIA;1.500,00\n2026-12-01;2026-12-12;RITA TESTE;010000 - L.LITERATURA/INTERESSE GERAL;2.500,00')
        page.click('#mtImpContornoBox button:has-text("Conferir")')
        page.wait_for_selector('#mtCtSalvar:not([disabled])')
        page.click('#mtCtSalvar'); page.wait_for_timeout(600)
        s = page.evaluate("() => Metas._estado().M.vendedorMes('p:rita teste', 2026, 12).porSetor")
        verdade(s is not None, 'venda por setor gravada')
        igual(s['grupos'], {'Papelaria': 150000, 'Livraria': 250000})
    teste('vendedor × categoria colado em CSV aparece na venda por setor', contorno)

    def dia_vend():
        page.click('.mt-abas button[data-aba=cal]'); page.click('#mtFiltros button[data-f=loja]')
        page.click('#mtGrade .mt-dia[data-d="2026-12-05"]')
        page.wait_for_selector('#mtDia[open], dialog[open]')
        txt = page.inner_text('dialog[open]')
        verdade('Rita' in txt and 'Vendedores' in txt, 'vendedores do dia no detalhe')
        page.keyboard.press('Escape'); page.wait_for_timeout(500)
        igual(page.locator('dialog[open]').count(), 0)
    teste('detalhe do dia mostra os vendedores do dia', dia_vend)

    def gerenciar_lista():
        page.evaluate("""async () => { await MetasUI.gravar([
          {t: 'pessoas', put: {k: 'p:velho antigo', id: 'p:velho antigo', nome: 'VELHO ANTIGO', outros_nomes: [], data_entrada: '2025-12-05', especial: ''}},
          {t: 'vendas_pessoa', put: {k: '2025-12-05|p:velho antigo', data: '2025-12-05', pessoa_id: 'p:velho antigo', valor: 1000, fonte: 'loja'}},
          {t: 'funcoes_pessoa', put: {k: 'p:velho antigo|0000-00-00', pessoa_id: 'p:velho antigo', funcao: 'Caixa', data_inicio: '0000-00-00'}}]); }""")
        page.click('.mt-abas button[data-aba=cal]'); page.click('#mtFiltros button[data-f=vend]'); page.wait_for_selector('#mtVend .mt-pc')
        page.click('#mtVend button:has-text("Gerenciar equipe")'); page.wait_for_selector('#mtGerBusca')
        nomes = lambda: page.eval_on_selector_all('#mtVend tbody tr[data-pid]:not([hidden]) .mt-nome', 'es => es.map(e => e.textContent)')
        verdade('Velho Antigo' not in nomes(), 'padrão: só a equipe da planilha mais recente')
        verdade('dezembro de 2026' in page.inner_text('#mtGerFiltro'), page.inner_text('#mtGerFiltro'))
        page.select_option('#mtGerFiltro', 'todos'); page.wait_for_selector('#mtGerBusca')
        verdade('Velho Antigo' in nomes(), 'todas as pessoas do histórico')
        page.select_option('#mtGerFiltro', 'recente')
        page.fill('#mtGerBusca', 'rit')
        igual(nomes(), ['Rita Teste'], 'pesquisa filtra na hora')
        page.fill('#mtGerBusca', 'ninguem assim'); verdade(page.is_visible('#mtVend tbody tr:not([data-pid])'), 'aviso de nenhum nome')
        page.fill('#mtGerBusca', '')
        # trocar a função não leva a lista (que tem rolagem própria) de volta para o topo nem muda a pessoa de lugar
        page.evaluate("""async () => { const ops = [];
          for (let i = 0; i < 40; i++) { const id = 'p:extra ' + String(i).padStart(2, '0'), d = '2026-12-0' + (1 + i % 9);
            ops.push({t: 'pessoas', put: {k: id, id, nome: 'EXTRA ' + String(i).padStart(2, '0'), outros_nomes: [], data_entrada: d, especial: ''}},
                     {t: 'vendas_pessoa', put: {k: d + '|' + id, data: d, pessoa_id: id, valor: 100, fonte: 'pessoa'}}); }
          await MetasUI.gravar(ops); MetasVend.render(); }""")
        page.set_viewport_size({'width': 1280, 'height': 600})
        wrap = '#mtVend .mt-ger-wrap'
        verdade(page.eval_on_selector(wrap, 'w => w.scrollHeight > w.clientHeight + 200'), 'a tabela tem rolagem própria')
        linha = page.locator('#mtVend tr[data-pid="p:extra 30"]')
        page.eval_on_selector(wrap, "w => { const tr = w.querySelector('tr[data-pid=\\'p:extra 30\\']'); w.scrollTop = tr.offsetTop - 120; }")
        linha.scroll_into_view_if_needed()
        y0 = page.evaluate('scrollY'); r0 = page.eval_on_selector(wrap, 'w => w.scrollTop'); t0 = linha.bounding_box()['y']
        verdade(r0 > 300, 'tabela rolada para baixo: %r' % r0)
        linha.locator('select').first.select_option('Caixa')
        page.wait_for_function("() => Metas._estado().M.funcaoEm('p:extra 30', '2026-12-01') === 'Caixa'")
        page.wait_for_timeout(200)
        igual(page.eval_on_selector(wrap, 'w => w.scrollTop'), r0, 'a tabela não volta para o topo')
        igual(page.evaluate('scrollY'), y0, 'a página não sai do lugar')
        igual(round(page.locator('#mtVend tr[data-pid="p:extra 30"]').bounding_box()['y']), round(t0), 'a pessoa continua no mesmo lugar')
        page.locator('#mtVend tr[data-pid="p:extra 30"] select').first.select_option('')
        page.wait_for_function("() => !Metas._estado().M.funcoesPorPessoa.has('p:extra 30')")
        page.wait_for_timeout(200)
        igual(page.eval_on_selector(wrap, 'w => w.scrollTop'), r0, 'limpar a função também não sobe a lista')
        page.locator('#mtVend tr[data-pid="p:caixa teste"] select').first.select_option('Avulso')
        page.click('#mtVend tr[data-pid="p:caixa teste"] .mt-muda button:has-text("Confirmar")')
        page.wait_for_function("() => Metas._estado().M.funcaoEm('p:caixa teste', '2026-12-01') === 'Avulso'")
        page.set_viewport_size({'width': 1280, 'height': 900})
        page.once('dialog', lambda d: d.accept())
        page.click('#mtGerLimpar')
        page.wait_for_function("() => [...Metas._estado().M.pessoas.values()].filter(p => !p.especial && p.id !== 'p:velho antigo').every(p => !Metas._estado().M.funcoesPorPessoa.has(p.id))")
        verdade(page.evaluate("() => Metas._estado().M.funcaoEm('p:velho antigo', '2026-01-01')") == 'Caixa', 'quem não está na lista mantém a função')
    teste('gerenciar equipe: equipe mais recente, pesquisa, limpar função e lista que não pula', gerenciar_lista)

    def gerenciar_limpar():
        conta = page.inner_text('#mtGerConta')
        verdade('pessoas em dezembro de 2026, 1 antiga oculta' in conta, conta)
        verdade('Período anterior: dezembro de 2025' in page.inner_text('#mtGerFiltro'), page.inner_text('#mtGerFiltro'))
        # Desfazer o "Limpar de todos": todas as funções voltam
        verdade('Função limpa de' in page.inner_text('#mtVend .mt-desfazer'), 'mostra o Desfazer')
        page.click('#mtGerDesfazer')
        page.wait_for_function("() => Metas._estado().M.funcaoEm('p:rita teste', '2026-12-01') === 'Vendedor' && Metas._estado().M.funcaoEm('p:caixa teste', '2026-12-01') === 'Avulso'")
        # Limpar de uma pessoa: botão na linha, sem pergunta, com Desfazer
        page.click('#mtVend tr[data-pid="p:rita teste"] .mt-limpar-1')
        page.wait_for_function("() => !Metas._estado().M.funcoesPorPessoa.has('p:rita teste')")
        verdade('Função limpa de 1 pessoa' in page.inner_text('#mtVend .mt-desfazer'))
        page.click('#mtGerDesfazer'); page.wait_for_function("() => Metas._estado().M.funcaoEm('p:rita teste', '2026-12-01') === 'Vendedor'")
        # Limpar das selecionadas: confirmação com a quantidade
        verdade(page.is_disabled('#mtGerLimparSel'), 'sem seleção, botão desligado')
        page.check('#mtVend tr[data-pid="p:rita teste"] .mt-sel'); page.check('#mtVend tr[data-pid="p:caixa teste"] .mt-sel')
        igual(page.inner_text('#mtGerLimparSel'), 'Limpar das selecionadas (2)')
        msgs = []
        page.once('dialog', lambda d: (msgs.append(d.message), d.accept()))
        page.click('#mtGerLimparSel')
        page.wait_for_function("() => !Metas._estado().M.funcoesPorPessoa.has('p:rita teste') && !Metas._estado().M.funcoesPorPessoa.has('p:caixa teste')")
        verdade(msgs and msgs[0].startswith('Limpar a função de 2 pessoas?'), msgs)
        # Com "incluir as pessoas antigas", o Limpar de todos alcança quem está oculto
        page.click('#mtGerDesfazer'); page.wait_for_function("() => Metas._estado().M.funcoesPorPessoa.has('p:rita teste')")
        page.check('#mtGerAntigas')
        page.once('dialog', lambda d: d.accept())
        page.click('#mtGerLimpar')
        page.wait_for_function("() => !Metas._estado().M.funcoesPorPessoa.has('p:velho antigo') && !Metas._estado().M.funcoesPorPessoa.has('p:rita teste')")
        igual(page.evaluate("() => Metas._estado().M.vendaPessoaDia('p:velho antigo', '2025-12-05')"), 1000, 'a venda da pessoa antiga continua')
        page.click('#mtVend .mt-desfazer .fechar-p')
        igual(page.locator('#mtVend .mt-desfazer').count(), 0)
    teste('gerenciar equipe: contagem, limpar de uma, das selecionadas, de todos com antigas, e desfazer', gerenciar_limpar)

    print('\n# Escala e análise (Fase 3)')

    def esc_prep():
        page.evaluate("""async () => { const f = (n, x) => ({t: 'funcoes_pessoa', put: {k: 'p:' + n + '|0000-00-00', pessoa_id: 'p:' + n, funcao: x, data_inicio: '0000-00-00'}});
          await MetasUI.gravar([f('pedro henrique silva', 'Vendedor'), f('rita teste', 'Vendedor')]); }""")
        page.click('.mt-abas button[data-aba=imp]'); page.click('#mtImpEscala'); page.wait_for_selector('#mtEscModelo')
        igual(page.evaluate('location.hash'), '#metas/importar/escala', 'endereço da aba')
        with page.expect_download() as dl: page.click('#mtEscModelo')
        caminho = dl.value.path(); igual(dl.value.suggested_filename, 'escala-mezanino-2026-12.xlsx')
        b64 = base64.b64encode(open(caminho, 'rb').read()).decode()
        info = page.evaluate("""b64 => { const wb = XLSX.read(b64, {type: 'base64'}); const l = XLSX.utils.sheet_to_json(wb.Sheets.Escala, {header: 1}); return [wb.SheetNames, l.length, l[0], [...new Set(l.slice(1).map(x => x[1]))]]; }""", b64)
        igual(info[0], ['Escala', 'Instruções', 'Listas'])
        igual(info[2], ['data', 'vendedor', 'situacao', 'turno', 'observacao'])
        igual(sorted(info[3]), ['PEDRO HENRIQUE SILVA', 'RITA TESTE'], 'modelo com os vendedores da equipe')
        igual(info[1], 1 + 31 * 2)
        ctx.grant_permissions(['clipboard-read', 'clipboard-write'])
        page.click('#mtEscCopiar'); page.wait_for_function("() => document.getElementById('mtEscCopiar').textContent.includes('Copiado')")
        txt = page.evaluate('navigator.clipboard.readText()')
        verdade('PEDRO HENRIQUE SILVA, RITA TESTE' in txt and 'CONFERIR' in txt and '[NOMES' not in txt, txt[:200])
    teste('escala: modelo .xlsx baixado com os vendedores e instrução para IA copiada', esc_prep)

    def esc_importar():
        linhas = ['data;vendedor;situacao;turno;observacao']
        for d in range(1, 13):
            linhas.append('%02d/12/2026;RITA TESTE;%s;Dia todo;' % (d, 'Mezanino' if d in (3, 6, 9) else 'Loja'))
        linhas += ['05/12/2026;RITA T;Loja;Dia todo;', '04/12/2026;PEDRO HENRIQUE SILVA;Loja;Dia todo;', '04/12/2026;PEDRO HENRIQUE SILVA;Mezanino;Dia todo;', '07/12/2026;PEDRO HENRIQUE SILVA;;;CONFERIR']
        page.fill('#mtEscTexto', '\n'.join(linhas)); page.click('#mtEscConferir'); page.wait_for_selector('#mtEscSalvar')
        res = page.inner_text('#mtEscPrev .mt-eq-resumo')
        verdade('1\nnomes desconhecidos' in res and '2\nconflitos' in res and '1\nCONFERIR' in res, res)
        verdade(page.locator('#mtEscPrev .mt-esc-tab td.mt-ec.erro').count() >= 1, 'conflito marcado no calendário da prévia')
        page.select_option('#mtEscPrev select[data-nome="RITA T"]', 'p:rita teste'); page.wait_for_timeout(200)
        verdade('repetida' in page.inner_text('#mtEscPrev'), 'RITA T no dia 05 vira linha repetida depois de associar')
        verdade('(12 dias)' in page.inner_text('#mtEscSalvar'), page.inner_text('#mtEscSalvar'))
        verdade('já tem 1 dia(s) de escala' in page.inner_text('#mtEscPrev'), 'avisa que já existe escala marcada à mão no mês')
        page.once('dialog', lambda d: d.accept())
        page.click('#mtEscSalvar'); page.wait_for_selector('#mtEscPrev .ok-msg')
        igual(page.evaluate("() => MetasEscala.temEscalaNoMes(Metas._estado().M, 2026, 12)"), 12)
        v = page.evaluate("() => { const v = Metas._estado().M.vendedorMes('p:rita teste', 2026, 12); return [v.diasLoja, v.diasMezanino, v.origemRestantes]; }")
        igual(v[:2], [9, 3])
        # reenviar pede confirmação e substitui
        page.fill('#mtEscTexto', 'data;vendedor;situacao\n01/12/2026;RITA TESTE;Folga'); page.click('#mtEscConferir'); page.wait_for_selector('#mtEscSalvar')
        msgs = []
        page.once('dialog', lambda d: (msgs.append(d.message), d.accept()))
        page.click('#mtEscSalvar'); page.wait_for_selector('#mtEscPrev .ok-msg')
        verdade(msgs and 'Substituir a escala de dezembro de 2026' in msgs[0], msgs)
        igual(page.evaluate("() => MetasEscala.temEscalaNoMes(Metas._estado().M, 2026, 12)"), 1)
    teste('escala: prévia com nome desconhecido, conflito e CONFERIR; associar, salvar e reenviar substitui', esc_importar)

    def esc_mezanino_tela():
        page.evaluate("""async () => { const ops = []; ['03','06','09'].forEach(d => ops.push({t: 'escala', put: {k: '2026-12-' + d + '|p:rita teste', data: '2026-12-' + d, pessoa_id: 'p:rita teste', situacao: 'Mezanino', turno: 'Dia todo'}})); await MetasUI.gravar(ops); }""")
        page.click('.mt-abas button[data-aba=cal]'); page.click('#mtFiltros button[data-f=vend]'); page.wait_for_selector('#mtVend .mt-pc')
        card = page.inner_text('#mtVend .mt-pc[data-pid="p:rita teste"]')
        verdade('Mezanino' in card and '3 dia(s)' in card, card)
        page.click('#mtFiltros button[data-f=loja]'); page.click('#mtGrade .mt-dia[data-d="2026-12-06"]'); page.wait_for_selector('dialog[open]')
        verdade('No mezanino: Rita Teste' in page.inner_text('dialog[open]'), 'detalhe do dia mostra quem estava no mezanino')
        page.keyboard.press('Escape'); page.wait_for_timeout(400)
    teste('mezanino no ranking e no detalhe do dia', esc_mezanino_tela)

    def especiais():
        page.click('.mt-abas button[data-aba=cfg]'); page.wait_for_selector('#mtEspNome')
        page.fill('#mtEspNome', 'Evento da loja'); page.fill('#mtEspData', '2026-12-05'); page.click('#mtEspAdd')
        page.wait_for_selector('#mtEspeciais td:has-text("Evento da loja")')
        page.click('#mtEspeciais button:has-text("+ 2027")'); page.wait_for_timeout(300)
        igual(page.evaluate("() => Metas._estado().M.datasEspeciais.map(x => x.data).sort()"), ['2026-12-05', '2027-12-05'])
        page.fill('#mtEspNome', 'Evento da loja'); page.fill('#mtEspData', '2026-12-05'); page.click('#mtEspAdd')
        verdade('já está na lista' in page.inner_text('#mtEspMsg'), 'não duplica')
        page.click('.mt-abas button[data-aba=cal]'); page.click('#mtFiltros button[data-f=loja]'); page.wait_for_timeout(300)
        verdade('★' in page.inner_text('#mtGrade .mt-dia[data-d="2026-12-05"] .mt-marcas'), 'estrela no card')
        verdade('05/12/2026 é Evento da loja' in page.inner_text('#mtAvisos'), page.inner_text('#mtAvisos')[:300])
        page.click('#mtGrade .mt-dia[data-d="2026-12-05"]'); page.wait_for_selector('dialog[open]')
        verdade('Data especial' in page.inner_text('dialog[open]'))
        page.keyboard.press('Escape'); page.wait_for_timeout(400)
    teste('datas especiais: cadastro, repetir no ano seguinte, estrela, aviso e detalhe do dia', especiais)

    def setores_conf():
        page.evaluate("""async () => { await MetasUI.gravar([{t: 'metas', put: {k: '2026-12|setor|Papelaria', ano: 2026, mes: 12, tipo: 'setor', item_id: 'Papelaria', valor: 10000000}}]); }""")
        page.click('#mtFiltros button[data-f=loja]'); page.wait_for_selector('#mtSetores:not([hidden])')
        txt = page.inner_text('#mtSetores')
        verdade('Livraria' in txt and 'Papelaria' in txt and 'Informática e Games' in txt and '50,0%' in txt, txt)
        page.click('#mtSetores tr[data-g="Papelaria"]'); page.wait_for_timeout(300)
        igual([page.evaluate('location.hash'), page.inner_text('#mtFaixaNome')], ['#metas/papelaria', 'Papelaria'])
        verdade(page.is_hidden('#mtSetores'), 'o resumo dos setores fica só na Venda loja')
        page.click('.mt-abas button[data-aba=imp]'); page.click('#mtImpVendas')
        igual(page.is_visible('#mtConferencias'), False, 'sem planilha de vários dias, sem conferência')
    teste('resumo dos setores com participação; clique abre o setor', setores_conf)

    print('\n# Navegação')

    def nav_rotas():
        page.click('.mt-abas button[data-aba=cal]'); page.click('#mtFiltros button[data-f=loja]')
        passos = [('.mt-abas button[data-aba=imp]', '#metas/importar'), ('.mt-abas button[data-aba=met]', '#metas/metas'), ('.mt-abas button[data-aba=cfg]', '#metas/config'), ('.mt-abas button[data-aba=cal]', '#metas')]
        for sel, h in passos:
            page.click(sel); igual(page.evaluate('location.hash'), h)
        page.click('#mtFiltros button[data-f=vend]'); page.wait_for_selector('#mtVend .mt-pc')
        igual(page.evaluate('location.hash'), '#metas/vendedores')
        page.evaluate('window.scrollTo(0, 900)'); page.wait_for_timeout(100)
        y0 = page.evaluate('scrollY')
        page.locator('#mtVend .mt-pc', has_text='Rita').click(); page.wait_for_selector('#mtVend .mt-pnome')
        igual(page.evaluate('location.hash'), '#metas/vendedores/p%3Arita%20teste')
        verdade(page.title().startswith('Metas · Rita Teste'), page.title())
        verdade('Vendedores › Rita Teste' in page.inner_text('#mtFaixaNome'), 'faixa mostra onde a pessoa está')
        igual(page.evaluate("document.activeElement.tagName"), 'H2', 'foco vai para o título da pessoa')
        page.go_back(); page.wait_for_selector('#mtVend .mt-pc')
        igual(page.evaluate('location.hash'), '#metas/vendedores')
        igual(abs(page.evaluate('scrollY') - y0) <= 16, True, 'Voltar devolve o ranking na mesma posição (folga de 16 px por causa da barra fixa)')
        page.go_back(); page.wait_for_selector('#mtGrade .mt-dia:not(.vazio)')
        igual(page.evaluate('location.hash'), '#metas')
        page.go_back(); igual(page.evaluate('location.hash'), '#metas/config')
        verdade(page.is_visible('#mt-cfg'), 'o Voltar reabre a aba anterior')
        page.go_forward(); page.wait_for_timeout(200); igual(page.evaluate('location.hash'), '#metas')
    teste('cada tela tem endereço; Voltar e Avançar do navegador andam entre as telas do módulo', nav_rotas)

    def nav_link_direto():
        p2 = ctx.new_page(); p2.clock.set_fixed_time('2026-12-23T15:00:00-03:00')
        p2.goto(URL + '/vendedores/p%3Arita%20teste'); p2.wait_for_selector('#mtVend .mt-pnome')
        igual(p2.inner_text('#mtVend .mt-pnome'), 'Rita Teste')
        p2.goto(URL.replace('#metas', '#metas/importar/escala')); p2.wait_for_selector('#mtEscModelo')
        verdade(p2.is_visible('#mtImpEscalaBox'), 'link direto para a aba da escala')
        p2.goto(URL.replace('#metas', '#estoque')); p2.wait_for_timeout(300)
        igual([p2.is_visible('#v-est'), p2.is_visible('#v-metas'), p2.title()], [True, False, 'Painel Leitura'])
        p2.close()
    teste('link direto abre a tela certa (e as outras páginas continuam iguais)', nav_link_direto)

    def nav_teclado():
        page.click('.mt-abas button[data-aba=cal]'); page.click('#mtFiltros button[data-f=loja]')
        page.focus('.mt-abas button[data-aba=cal]'); page.keyboard.press('ArrowRight')
        igual([page.evaluate('location.hash'), page.evaluate('document.activeElement.dataset.aba')], ['#metas/importar', 'imp'])
        page.keyboard.press('End'); igual(page.evaluate('location.hash'), '#metas/config')
        page.keyboard.press('Home'); igual(page.evaluate('location.hash'), '#metas')
        page.focus('#mtGrade .mt-dia[data-d="2026-12-10"]')
        page.keyboard.press('ArrowRight'); igual(page.evaluate('document.activeElement.dataset.d'), '2026-12-11')
        page.keyboard.press('ArrowDown'); igual(page.evaluate('document.activeElement.dataset.d'), '2026-12-18')
        page.keyboard.press('ArrowUp'); page.keyboard.press('ArrowLeft'); igual(page.evaluate('document.activeElement.dataset.d'), '2026-12-10')
        page.keyboard.press('Enter'); page.wait_for_selector('dialog[open]')
        verdade('10/12/2026' in page.inner_text('#mtDiaTit'))
        page.keyboard.press('ArrowRight'); verdade('11/12/2026' in page.inner_text('#mtDiaTit'), 'seta troca o dia no detalhe')
        page.keyboard.press('Escape'); page.wait_for_function("() => !document.querySelector('dialog[open]')")
        page.wait_for_timeout(300)
        igual(page.evaluate('document.activeElement.dataset.d'), '2026-12-11', 'ao fechar, o foco volta para o dia')
        ok_foco = page.evaluate("() => { const e = document.activeElement; return getComputedStyle(e).outlineStyle !== 'none' || getComputedStyle(e).boxShadow !== 'none'; }")
        verdade(ok_foco, 'foco visível')
    teste('teclado: setas nas abas, no calendário e no detalhe do dia; Esc devolve o foco', nav_teclado)

    def nav_rapida():
        tempos = page.evaluate("""async () => {
          const t = async fn => { const t0 = performance.now(); fn(); await new Promise(r => requestAnimationFrame(() => setTimeout(r))); return performance.now() - t0; };
          const q = s => document.querySelector(s), r = {};
          r.abaImportar = await t(() => q('.mt-abas button[data-aba=imp]').click());
          r.abaMetas = await t(() => q('.mt-abas button[data-aba=met]').click());
          r.abaCalendario = await t(() => q('.mt-abas button[data-aba=cal]').click());
          r.filtroPapelaria = await t(() => q('#mtFiltros button[data-f=Papelaria]').click());
          r.filtroVendedores = await t(() => q('#mtFiltros button[data-f=vend]').click());
          r.paginaPessoa = await t(() => q('#mtVend .mt-pc').click());
          r.voltarEquipe = await t(() => history.back());
          r.mesAnterior = await t(() => { q('#mtFiltros button[data-f=loja]').click(); q('#mtAnt').click(); });
          q('#mtProx').click();
          return r; }""")
        lentos = {k: round(v) for k, v in tempos.items() if v > 250}
        igual(lentos, {}, 'telas que demoraram mais de 250 ms: %r' % {k: round(v) for k, v in tempos.items()})
    teste('navegação rápida: cada troca de tela abaixo de 250 ms', nav_rapida)

    def nav_celular():
        page.set_viewport_size({'width': 390, 'height': 844})
        for aba in ['cal', 'imp', 'met', 'cfg']:
            page.click('.mt-abas button[data-aba=%s]' % aba); page.wait_for_timeout(250)
            larg = page.evaluate("() => [document.documentElement.scrollWidth, innerWidth]")
            verdade(larg[0] <= larg[1], 'rolagem lateral na aba %s: %r' % (aba, larg))
        alt = page.evaluate("() => document.querySelector('header.top').getBoundingClientRect().height")
        verdade(alt < 130, 'cabeçalho fixo ocupa %d px no celular' % alt)
        vis = page.evaluate("() => { const a = document.querySelector('nav a.on').getBoundingClientRect(), n = document.querySelector('nav').getBoundingClientRect(); return a.left >= n.left - 1 && a.right <= n.right + 1; }")
        verdade(vis, 'a página aberta fica à vista no menu')
        igual(page.get_attribute('#nMet', 'aria-current'), 'page')
        page.set_viewport_size({'width': 1280, 'height': 900})
    teste('celular: menu numa linha só, página aberta à vista e nada cortado nas abas', nav_celular)

    def comece():
        page.evaluate("() => MetasDB.apagarTudo()")
        page.reload(); page.wait_for_selector('.mt-abas button[data-aba=cal]')
        igual(page.evaluate('location.hash'), '#metas/config', 'recarregar mantém a tela aberta')
        page.click('.mt-abas button[data-aba=cal]'); page.wait_for_selector('#mtComece', state='attached')
        verdade(page.is_visible('#mtComece'), 'sem dados: mostra por onde começar')
        page.click('#mtComeceImp'); igual(page.evaluate('location.hash'), '#metas/importar')
    teste('sem nenhum dado: "Comece por aqui" leva para a importação', comece)

    teste('nenhum erro no console', lambda: igual(erros, []))
    page.evaluate("() => MetasDB.apagarTudo()")
    nav.close()

srv.shutdown()
print('\n%d testes passaram, %d falharam.' % (ok, falhas))
sys.exit(1 if falhas else 0)
