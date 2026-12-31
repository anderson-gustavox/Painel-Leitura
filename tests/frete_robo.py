# Cartão "Lançar no Nerus", com um robô de mentira que só fala pela ponte: python tests/frete_robo.py [chromium|firefox]
# Só dados inventados; nenhuma consulta sai para a internet.
import json, sys
sys.dont_write_bytecode = True
from frete_core import *
arq = lambda nome, b: {'name': nome, 'mimeType': 'text/xml', 'buffer': b.encode()}
# O robô guarda o que recebeu em window.rb e responde com a conta dele (window.conta), como o de verdade.
ROBO = """window.rb = []; window.conta = {}; window.extra = {}; window.mudo = false;
  window.responde = (mais) => document.dispatchEvent(new CustomEvent('frete-robo:estado', {detail: JSON.stringify({v: 1, versao: '1.0', lanc: conta, recusadas: [], msg: '', ...extra, ...mais})}));
  ['ola', 'fila', 'resolver'].forEach(t => document.addEventListener('frete-robo:' + t, e => { rb.push([t, typeof e.detail, JSON.parse(e.detail)]); if (!mudo) responde(); }));"""
ZERO = 'Antes de começar, você precisa estar logado no Nerus, na parte que corresponde ao lançamento de notas de frete.'

with sync_playwright() as p:
    n = getattr(p, NAV).launch(); erros = []
    def abrir(robo=True, qtd=6, antes=''):
        g = n.new_context(viewport={'width': 1366, 'height': 800}).new_page(); g.on('pageerror', lambda e: erros.append(str(e)))
        g.route('**/*', lambda r: r.continue_() if r.request.url.startswith((URL, 'blob:', 'data:')) else r.abort())
        if robo: g.add_init_script(ROBO + antes)
        g.goto(URL + '#frete')
        g.set_input_files('#frFile', [arq('%d.xml' % i, cte(i, valor='10.10')) for i in range(1, qtd + 1)]); g.wait_for_selector('.frt-n')
        return g
    def diz(g, conta=None, **mais): g.evaluate("([c, m]) => { Object.assign(conta, c); responde(m); }", [{chave(k): v for k, v in (conta or {}).items()}, mais])
    def cru(g, detail): g.evaluate("d => document.dispatchEvent(new CustomEvent('frete-robo:estado', {detail: d}))", detail)
    est = lambda g, k: g.evaluate('id => FreteCore.situacaoLanc(id)', chave(k))
    marcada = lambda g, k: g.evaluate("k => [...document.querySelectorAll('.frt-n')].find(x => x.querySelector('.c-num .frt-v').textContent === k).querySelector('.frt-ck input').checked", str(k))
    presa = lambda g, k: g.evaluate("k => [...document.querySelectorAll('.frt-n')].find(x => x.querySelector('.c-num .frt-v').textContent === k).querySelector('.frt-ck input').disabled", str(k))
    foi = lambda g, t: [x for x in g.evaluate('rb') if x[0] == t]
    texto = lambda g: g.text_content('.frt-robo').replace('\xa0', ' ')

    # sem robô
    g = abrir(robo=False)
    ok('passo 0 exatamente como pedido', g.text_content('.frt-rzero') == ZERO, g.text_content('.frt-rzero'))
    g.wait_for_selector('.frt-rtem.sem', timeout=4000)
    ok('sem robô: avisa e trava o botão', g.text_content('.frt-rtem') == 'O robô não está instalado neste navegador. Peça a instalação ao responsável.' and g.is_disabled('#frEnviar'))
    g.evaluate(ROBO); g.click('text=Verificar de novo'); g.wait_for_selector('.frt-rtem.ok')
    ok('robô instalado depois é achado', g.is_enabled('#frEnviar'))

    # envio
    g = abrir()
    ok('com robô: conta as notas marcadas', '6 notas vão para o robô, R$ 60,60' in texto(g) and g.text_content('#frEnviar') == 'Enviar 6 notas para o robô', texto(g))
    g.click('#frEnviar'); ok('pede confirmação antes', g.is_visible('.frt-robo dialog') and not foi(g, 'fila'))
    g.click('.frt-robo dialog .sec'); ok('cancelar não envia', not foi(g, 'fila'))
    g.evaluate("id => { extra = {recusadas: [{id, motivo: '<img src=x onerror=\"window.xss=1\">Sem código'}, {id: 'outra', motivo: 'x'}, null], msg: '<b>Fila recebida</b>'}; }", chave(6))
    g.click('#frEnviar'); g.click('.frt-robo dialog button:not(.sec)')
    f = foi(g, 'fila')
    ok('envia a fila uma vez, em texto JSON', len(f) == 1 and f[0][1] == 'string' and f[0][2]['v'] == 1 and len(f[0][2]['notas']) == 6, f)
    ok('a nota leva os campos do contrato', f[0][2]['notas'][0] == {'id': chave(1), 'num': '1', 'serie': '1', 'modelo': '57', 'chave': chave(1), 'protocolo': '135260000000001', 'data': '2026-12-10', 'cfop': '6353',
      'emit': {'nome': 'Transportes Ação', 'cnpj': '11222333000181'}, 'tomador': {'nome': 'Loja Exemplo', 'cnpj': '33444555000109'}, 'valor': 10.1, 'bc': 150.75, 'aliq': 12, 'icms': 18.09, 'cst': '00', 'avisos': []}, f[0][2]['notas'][0])
    ok('recusada aparece com o motivo, como texto', '1 nota recusada pelo robô' in texto(g) and 'Sem código' in texto(g) and '<b>Fila recebida</b>' in texto(g) and g.locator('.frt-robo img').count() == 0 and g.evaluate('window.xss') is None, texto(g))
    g.evaluate('extra = {}')

    # verificar antes de lançar
    ok('robô antigo não mostra a opção', g.is_hidden('#frVerificar') and f[0][2]['verificar'] is True)
    h = abrir(antes='extra = {verifica: true};'); h.wait_for_selector('#frVerificar'); ok('verificar vem marcado', h.is_checked('#frVerificar'))
    h.uncheck('#frVerificar'); h.click('#frEnviar'); ok('desmarcado: avisa do risco', 'gravada em dobro' in h.text_content('.frt-robo dialog'))
    h.click('.frt-robo dialog button:not(.sec)'); ok('leva a escolha e volta a marcar', foi(h, 'fila')[0][2]['verificar'] is False and h.is_checked('#frVerificar'))

    # andamento
    agora = g.evaluate('new Date().toISOString()'); velho = '2026-01-01T10:00:00.000Z'
    diz(g, {1: {'s': 'lancada', 'obs': '', 'em': agora}, 2: {'s': 'preenchendo', 'obs': '', 'em': agora}, 3: {'s': 'erro', 'obs': 'Fornecedor não achado', 'em': agora}})
    ok('copia a situação do robô', [est(g, k) for k in (1, 2, 3, 4)] == ['lancada', 'preenchendo', 'erro', 'pendente'])
    ok('lançada, em andamento e erro saem da seleção', [marcada(g, k) for k in (1, 2, 3, 4)] == [False, False, False, True])
    ok('só pendente e erro podem ser marcadas', [presa(g, k) for k in (1, 2, 3, 4)] == [True, True, False, False])
    ok('mostra o andamento', '1 de 5 notas lançadas' in texto(g) and 'Agora: nota 2' in texto(g) and '1 com erro' in texto(g), texto(g))
    g.check('#frTodas'); ok('"Marcar todas" não pega a lançada nem a que está em andamento', [marcada(g, k) for k in (1, 2, 3, 4)] == [False, False, True, True])
    for s in sorted(g.evaluate('FreteCore.ESTADOS'), key=lambda s: (s == 'lancada') - (s == 'erro')):  # erro primeiro e lançada por último: de gravada e de lançada não se volta
        diz(g, {4: {'s': s, 'obs': 'x', 'em': agora}})
        with g.expect_download() as d: g.click('#frExp')
        ok('lista e Excel conhecem "%s"' % s, est(g, 4) == s and g.locator('.frt-la.' + s).count() >= 1 and d.value.suggested_filename.endswith('.xlsx'), est(g, 4))
    diz(g, {1: {'s': 'pendente', 'obs': ''}, 4: {'s': 'pendente', 'obs': ''}}); ok('lançada nunca volta a pendente', est(g, 1) == 'lancada')
    diz(g, {1: {'s': 'erro', 'obs': ''}}); ok('nem vira erro', est(g, 1) == 'lancada')
    diz(g, {1: {'s': 'conferir', 'obs': ''}}); ok('nem vira conferir', est(g, 1) == 'lancada')
    diz(g, {5: {'s': 'gravada', 'obs': '', 'em': agora}}); diz(g, {5: {'s': 'erro', 'obs': ''}}); r = est(g, 5); diz(g, {5: {'s': 'pendente', 'obs': ''}})
    ok('gravada não volta a erro nem a pendente', [r, est(g, 5)] == ['gravada'] * 2 and presa(g, 5))
    diz(g, {5: {'s': 'gravada', 'obs': 'A chave não entrou', 'em': agora}}); l5 = g.locator('.frt-rcx.conf li', has_text='Nota 5,')
    ok('gravada com motivo entra na hora na caixa e mostra o motivo', l5.count() == 1 and 'A chave não entrou' in l5.text_content())
    g.evaluate("sessionStorage.setItem('frete:sel', JSON.stringify(FreteCore.recuperar().map(n => n.id)))")
    g.reload(); g.wait_for_selector('.frt-n')
    ok('F5 não remarca lançada, em andamento nem erro', [marcada(g, k) for k in (1, 2, 3, 4, 5, 6)] == [False] * 5 + [True])

    # conferência
    g = abrir()
    diz(g, {1: {'s': 'gravando', 'obs': '', 'em': velho}, 2: {'s': 'gravada', 'obs': '', 'em': velho}, 3: {'s': 'completando', 'obs': '', 'em': velho}, 4: {'s': 'conferir', 'obs': 'A tela mudou', 'em': agora}, 5: {'s': 'preenchendo', 'obs': '', 'em': velho}, 6: {'s': 'gravando', 'obs': '', 'em': agora}})
    cx = g.eval_on_selector_all('.frt-rcx.conf li', "l => l.map(x => [x.querySelector('b').textContent.split(',')[0], x.querySelector('span').textContent, x.querySelectorAll('button').length])")
    ok('caixa só com as interrompidas e as duvidosas', [x[0] for x in cx] == ['Nota 1', 'Nota 2', 'Nota 3', 'Nota 4'], cx)
    ok('gravada e completando só têm "Está lançada, com protocolo e chave"', [x[2] for x in cx] == [3, 1, 1, 3] and cx[1][1] == cx[2][1] == 'Esta nota já foi gravada no Nerus. Falta o protocolo e a chave.', cx)
    bt = lambda k, t: g.locator('.frt-rcx.conf li', has_text='Nota %d,' % k).locator('button', has_text=t)
    g.evaluate('mudo = true'); bt(1, 'com protocolo').click()
    ok('não muda antes da resposta do robô', est(g, 1) == 'gravando' and foi(g, 'resolver')[-1][2] == {'v': 1, 'id': chave(1), 's': 'lancada'} and bt(1, 'com protocolo').is_disabled())
    diz(g, {1: {'s': 'lancada', 'obs': '', 'em': agora}}); ok('muda quando o robô confirma', est(g, 1) == 'lancada' and g.locator('.frt-rcx.conf li').count() == 3)
    q = len(foi(g, 'resolver')); bt(4, 'Não está').click()
    ok('"Não está no Nerus" pede confirmação', g.is_visible('.frt-robo dialog') and len(foi(g, 'resolver')) == q)
    g.click('.frt-robo dialog button:not(.sec)'); ok('e manda pendente ao robô', foi(g, 'resolver')[-1][2] == {'v': 1, 'id': chave(4), 's': 'pendente'} and est(g, 4) == 'conferir')
    diz(g, {4: {'s': 'gravada', 'obs': '', 'em': velho}}, msg='Esta nota já está no Nerus.')
    ok('robô recusou: vale o estado dele, com a mensagem', est(g, 4) == 'gravada' and 'Esta nota já está no Nerus.' in texto(g) and bt(4, 'Não está').count() == 0, texto(g))
    bt(2, 'com protocolo').click(); g.wait_for_function("document.querySelector('.frt-rav').textContent.includes('não respondeu')", timeout=5000)
    ok('sem resposta: avisa e a nota continua esperando', est(g, 2) == 'gravada' and bt(2, 'com protocolo').is_enabled())
    diz(g, {4: {'s': 'conferir', 'obs': '', 'em': agora}}); bt(4, 'Não está').click(); g.click('.frt-robo dialog button:not(.sec)')
    diz(g, {4: {'s': 'pendente', 'obs': ''}}); ok('liberada pelo robô: pode marcar de novo, mas não vem marcada', est(g, 4) == 'pendente' and not marcada(g, 4) and not presa(g, 4))
    ok('nada é reenviado sozinho', not foi(g, 'fila'))

    # gravada sem protocolo e chave: o robô completa
    comp = g.locator('.frt-rcomp button')
    diz(g, {6: {'s': 'conferir', 'obs': '', 'em': agora}}); bt(6, 'mas sem protocolo').click()
    ok('"mas sem protocolo e chave" manda gravada e espera o robô', foi(g, 'resolver')[-1][2] == {'v': 1, 'id': chave(6), 's': 'gravada'} and est(g, 6) == 'conferir')
    diz(g, {6: {'s': 'gravada', 'obs': '', 'em': g.evaluate('new Date().toISOString()')}})
    ok('confirmada: já aparece para completar', bt(6, 'com protocolo').count() == 1 and bt(6, 'Não está').count() == 0 and '2 notas já gravadas só precisam' in texto(g) and presa(g, 6), texto(g))
    comp.click(); f = foi(g, 'fila')
    ok('"Mandar o robô completar" envia só as gravadas', len(f) == 1 and [x['num'] for x in f[0][2]['notas']] == ['2', '6'] and [est(g, 2), est(g, 6)] == ['gravada'] * 2, f)
    ok('e não deixa mandar de novo em seguida', not comp.is_visible())
    diz(g, {}, recusadas=[{'id': chave(2), 'motivo': 'Não achei a nota'}]); ok('recusada: motivo na tela e pode tentar de novo', 'Não achei a nota' in texto(g) and comp.is_visible() and '1 nota já gravada' in texto(g), texto(g))
    diz(g, {6: {'s': 'lancada', 'obs': '', 'em': agora}}); ok('completada sai da caixa e o motivo da outra continua', bt(6, 'protocolo').count() == 0 and est(g, 6) == 'lancada' and 'Não achei a nota' in texto(g))
    diz(g, {5: {'s': 'gravada', 'obs': '', 'em': velho}}); g.evaluate("() => { frLimpar.click(); frSim.click(); }")
    g.set_input_files('#frFile', arq('9.xml', cte(9))); g.wait_for_selector('.frt-n')
    ok('nota fora da lista: pede o arquivo e não oferece completar', bt(5, 'com protocolo').count() == 1 and 'envie de novo o arquivo' in texto(g) and not comp.is_visible(), texto(g))
    g = abrir()

    # resposta que não merece confiança
    antes = g.evaluate("localStorage.getItem('frete:lanc')")
    for d in ('{quebrado', '[]', 'null', '7', '"x"'): cru(g, d)
    g.evaluate("document.dispatchEvent(new CustomEvent('frete-robo:estado', {detail: {v: 1, lanc: {}}})); document.dispatchEvent(new CustomEvent('frete-robo:estado'))")
    ok('JSON inválido é ignorado, com aviso', 'não entendeu' in texto(g) and g.evaluate("localStorage.getItem('frete:lanc')") == antes, texto(g))
    cru(g, json.dumps({'v': 1, 'lanc': {'desconhecida': {'s': 'lancada'}, '__proto__': {'s': 'lancada'}, chave(4): {'s': 'inventado'}, chave(6): 'texto'}, 'recusadas': 'x', 'msg': {'a': 1}}))
    ok('nota e situação desconhecidas não entram', g.evaluate("localStorage.getItem('frete:lanc')") == antes and 'não conhece' in texto(g), texto(g))
    cru(g, json.dumps({'v': 2, 'lanc': {chave(4): {'s': 'lancada'}}}))
    ok('versão diferente: não copia e trava o envio', est(g, 4) == 'pendente' and g.locator('.frt-rtem.versao').count() == 1 and g.is_disabled('#frEnviar'))

    # sem espaço para guardar
    g = abrir()
    g.evaluate("() => { Storage.prototype.setItem = () => { throw new Error('cheio'); }; }")
    g.click('#frEnviar'); g.click('.frt-robo dialog button:not(.sec)')
    ok('não conseguiu guardar: avisa e não envia', not foi(g, 'fila') and 'não conseguiu guardar' in texto(g) and g.is_disabled('#frEnviar'), texto(g))
    # lançada à mão pela pessoa
    g = abrir(qtd=3)
    for k in (2, 3): g.evaluate("k => [...document.querySelectorAll('.frt-n')].find(x => x.querySelector('.c-num .frt-v').textContent === k).querySelector('.frt-ck input').click()", str(k))
    g.click('#frMao'); ok('à mão: pergunta antes, com o número', 'A nota 1 já está no Nerus?' == g.text_content('#frMaoH') and est(g, 1) == 'pendente'); g.click('#frMaoNao'); ok('cancelar não marca', est(g, 1) == 'pendente')
    g.click('#frMao'); g.click('#frMaoSim')
    ok('marcada à mão fica lançada e presa', est(g, 1) == 'lancada' and presa(g, 1) and not marcada(g, 1) and g.is_hidden('#frMao'))
    g.check('#frTodas'); g.click('#frEnviar'); g.click('.frt-robo dialog button:not(.sec)')
    ok('e nunca vai para o robô', [x['num'] for x in foi(g, 'fila')[0][2]['notas']] == ['2', '3'])
    ok('a que já foi para o robô não pode ser marcada à mão', g.is_hidden('#frMao'))
    diz(g, {1: {'s': 'pendente', 'obs': ''}}); ok('nem o robô a libera', est(g, 1) == 'lancada')
    g.reload(); g.wait_for_selector('.frt-n'); abre = "k => [...document.querySelectorAll('.frt-n')].find(x => x.querySelector('.c-num .frt-v').textContent === k).querySelector('.frt-ab').click()"
    g.evaluate(abre, '1'); g.click('.frt-d button:has-text("Desfazer")'); ok('dá para desfazer um engano', est(g, 1) == 'pendente' and not presa(g, 1) and g.locator('.frt-d button:has-text("Desfazer")').count() == 0, (est(g, 1), presa(g, 1), g.locator('.frt-d button:has-text("Desfazer")').count()))

    CHEIO = "() => { window.vale = Storage.prototype.setItem; Storage.prototype.setItem = () => { throw new Error('cheio'); }; }"
    g = abrir(); agora = g.evaluate('new Date().toISOString()'); g.evaluate(CHEIO)
    diz(g, {1: {'s': 'lancada', 'obs': '', 'em': agora}}); g.evaluate('conta = {}'); diz(g)
    ok('situação que não foi guardada segura o envio, mesmo com outra resposta depois', g.is_disabled('#frEnviar') and 'não conseguiu guardar' in texto(g))
    g.evaluate('() => { Storage.prototype.setItem = vale; }'); diz(g)
    ok('e só libera depois de guardar', est(g, 1) == 'lancada' and g.is_enabled('#frEnviar') and 'não conseguiu guardar' not in texto(g) and not marcada(g, 1), texto(g))

    # cancelamento: em outra aba e sem espaço
    g = abrir(); h = g.context.new_page(); h.route('**/*', lambda r: r.continue_() if r.request.url.startswith((URL, 'blob:', 'data:')) else r.abort()); h.goto(URL + '#frete')
    g.click('#frEnviar')
    h.set_input_files('#frFile', arq('c.xml', cancel(chave(2)))); g.wait_for_selector('.frt-n.fora'); g.click('.frt-robo dialog button:not(.sec)')
    ok('cancelada em outra aba não vai', [x['num'] for x in foi(g, 'fila')[0][2]['notas']] == ['1', '3', '4', '5', '6'])
    g = abrir(); g.evaluate(CHEIO); g.set_input_files('#frFile', arq('c.xml', cancel(chave(2)))); g.wait_for_selector('.frt-n.fora')
    ok('cancelamento sem espaço para guardar vale na tela e segura o envio', g.is_disabled('#frEnviar') and 'não conseguiu guardar' in texto(g), texto(g))
    g.evaluate('() => { Storage.prototype.setItem = vale; }'); diz(g); ok('e fica guardado assim que dá', chave(2) in g.evaluate("localStorage.getItem('frete:canceladas')") and g.is_enabled('#frEnviar'))

    # histórico estragado
    g = abrir(); g.evaluate("localStorage.setItem('frete:lanc', '{\"x')"); g.reload(); g.wait_for_selector('.frt-rtem.ok')
    diz(g, {1: {'s': 'lancada', 'obs': '', 'em': agora}})
    ok('histórico estragado: trava, avisa e não grava por cima', g.is_disabled('#frEnviar') and 'está estragado' in texto(g) and all(presa(g, k) for k in (1, 2)) and g.evaluate("localStorage.getItem('frete:lanc')") == '{"x', texto(g))
    g = abrir(antes='mudo = false;')
    g.evaluate('mudo = true'); g.click('#frEnviar'); g.evaluate("id => { FreteCore.marcarLanc(id, 'lancada'); }", chave(1)); g.click('.frt-robo dialog button:not(.sec)')
    ok('nota lançada em outra aba durante a pergunta não vai', [x['num'] for x in foi(g, 'fila')[0][2]['notas']] == ['2', '3', '4', '5', '6'])
    g.wait_for_function("document.querySelector('.frt-rav').textContent.includes('não confirmou')", timeout=5000); ok('fila sem resposta é avisada', True)
    ok('nenhum erro na página', not erros, erros)
    n.close()
fim()
