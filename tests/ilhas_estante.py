# Testes da tela "Ver ilhas" no navegador.
# Rode com: python tests/ilhas_estante.py [pasta dos prints]   (precisa do Playwright para Python com o Chromium)
# Usa uma planilha fictícia gerada na hora e simula toda a internet: nada sai do computador.
import base64, functools, http.server, json, os, re, sys, threading
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright
http.server.ThreadingHTTPServer.request_queue_size = 128  # o padrão (5) recusa arquivos com vários testes ao mesmo tempo

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PRINTS = sys.argv[1] if len(sys.argv) > 1 else ''
ok = falhas = 0


def teste(nome, fn):
    global ok, falhas
    try:
        fn(); ok += 1; print('  ok   ' + nome)
    except Exception as e:  # noqa
        falhas += 1; print('  FALHA ' + nome + '\n        ' + ' '.join(str(e).splitlines())[:400])


def igual(a, b, msg=''):
    if a != b: raise AssertionError((msg + ': ' if msg else '') + 'esperado %r, veio %r' % (b, a))


def verdade(v, msg='esperado verdadeiro'):
    if not v: raise AssertionError(msg)


class Silencioso(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Silencioso, directory=RAIZ))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = 'http://127.0.0.1:%d/index.html' % srv.server_address[1]


def isbn(n):
    c = '97865%07d' % n
    return c + str((10 - sum(int(d) * (3 if i % 2 else 1) for i, d in enumerate(c)) % 10) % 10)


# nome: (número, título, autor, assuntos da internet)
LIVROS = {
    'estoico': (1, 'DIÁRIO DE UM ESTOICO', 'Marco Prado', ['Filosofia', 'Estoicismo']),
    'republica': (2, 'A REPÚBLICA POR DENTRO', 'Lia Souza', ['Política', 'Democracia']),
    'imperio': (3, 'IMPÉRIO E GUERRA NO ATLÂNTICO', 'Caio Bastos Filho', ['História', 'Guerra']),
    'habitos': (4, 'CEM DIAS PARA MUDAR SEUS HÁBITOS E TER UMA VIDA COM MAIS CLAREZA, CALMA E PRODUTIVIDADE', 'Zuleica Abreu', ['Autoajuda', 'Desenvolvimento pessoal']),
    'xss': (5, '<img src=x onerror=window.furou=1> <b>TÍTULO</b>', '<script>window.furou=1</script> Nunes', ['História']),
    'misterio': (6, 'O CADERNO SEM NOME', '', []),
    'ideias': (7, 'HISTÓRIA DAS IDEIAS POLÍTICAS', 'Ana Dutra', ['História', 'Ciência política']),
    'cozinha': (8, 'RECEITAS DA FAZENDA', 'Bento Lima', ['Gastronomia', 'Culinária']),
    'novo': (9, 'O SÉCULO CURTO', 'Eva Zanini', ['História']),
}
COD = {k: isbn(v[0]) for k, v in LIVROS.items()}
WEB = {COD[k]: v for k, v in LIVROS.items()}
GRANDE = [isbn(1000 + i) for i in range(400)]
TEMAS3 = [['História'], ['Filosofia'], ['Política'], ['Autoajuda', 'Autoajuda']]
for i, c in enumerate(GRANDE):
    WEB[c] = (0, 'LIVRO GRANDE %03d' % i, 'Autor %s%s' % (chr(65 + i * 7 % 26), 'abcdefgh'[i % 8] * 3), TEMAS3[i % 4])

CAB = ['ID Localização', 'Nome Localização', 'Tipo Localização', 'ISBN', 'Descrição', 'Data da última localização']
linhas = [CAB]
for k in ['estoico', 'republica', 'imperio', 'habitos', 'xss', 'misterio']:
    linhas.append(['1', 'ILHA 26', 'A', COD[k], LIVROS[k][1], '31/10/2026 15:01'])
for k in ['ideias', 'cozinha', 'estoico']:
    linhas.append(['2', 'ILHA 26 SAIA', 'A', COD[k], LIVROS[k][1], '31/10/2026 15:01'])
linhas += [['3', 'AUTOAJUDA 26A', 'A', COD['habitos'], LIVROS['habitos'][1], ''], ['4', 'AUTOAJUDA 26B', 'A', '', '', ''], ['5', 'ESTOQUE MEZANINO', 'A', '', '', '']]
linhas += [['6', 'ILHA 7', 'A', '', '', ''], ['7', 'ILHA 7 SAIA', 'A', '', '', '']]
linhas += [['8', 'ILHA 30 SAIA', 'A', c, WEB[c][1], ''] for c in GRANDE] + [['9', 'ILHA 30', 'A', '', '', '']]
linhas += [[str(100 + i), 'FILOSOFIA %d%s' % (i // 3 + 1, 'ABC'[i % 3]), 'A', COD['estoico'] if i % 9 == 0 else '', 'DIÁRIO DE UM ESTOICO' if i % 9 == 0 else '', ''] for i in range(330)]

FALSO = "window.%s = {montar(el) { el.innerHTML = '<p id=\"falso\">Tela de leitura</p>'; }, abrir() {}, sair() {}};"
CORS = {'Access-Control-Allow-Origin': '*'}
CORES = ['#7b2d26', '#254b62', '#3f5e3a', '#8a6a1f', '#4b3a63', '#23423f']
fora_da_rede = []


def rede(route):
    u = urlparse(route.request.url)
    if u.hostname == '127.0.0.1':
        if '/dados/' in u.path: return route.fulfill(json={})
        if u.path.endswith('/js/ilhas-leitura.js'): return route.fulfill(content_type='text/javascript', body=FALSO % 'IlhasLeitura')
        if u.path.endswith('/js/ilhas-leitor.js'): return route.fulfill(content_type='text/javascript', body='')
        if u.path.endswith('/css/ilhas-leitura.css'): return route.fulfill(content_type='text/css', body='')
        return route.continue_()
    if u.hostname == 'brasilapi.com.br':
        d = WEB.get(u.path.split('/')[-1])
        if not d or not (d[2] or d[3]): return route.fulfill(status=404, headers=CORS, json={})
        return route.fulfill(headers=CORS, json={'title': d[1], 'authors': [d[2]] if d[2] else [], 'subjects': d[3]})
    if u.hostname == 'openlibrary.org': return route.fulfill(headers=CORS, json={'docs': []})
    m = re.search(r'/images/P/(\d{9})', u.path)
    if m and int(m[1][2:]) % 7 != 6:
        n = int(m[1][2:9])
        svg = '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="290"><rect width="200" height="290" fill="%s"/><rect x="20" y="36" width="160" height="8" fill="#fff" opacity=".85"/><rect x="20" y="56" width="110" height="8" fill="#fff" opacity=".85"/><circle cx="100" cy="170" r="48" fill="#fff" opacity=".22"/></svg>' % CORES[n % 6]
        return route.fulfill(content_type='image/svg+xml', body=svg)
    if u.hostname and ('amazon' in u.hostname or 'openlibrary' in u.hostname): return route.fulfill(status=404, body='')
    if u.hostname == 'www.googleapis.com': return route.fulfill(headers=CORS, json={'items': []})
    fora_da_rede.append(route.request.url); route.abort()


with sync_playwright() as pw:
    nav = pw.chromium.launch()
    ctx = nav.new_context(viewport={'width': 1366, 'height': 768}, color_scheme='light')
    ctx.route('**/*', rede)
    page = ctx.new_page(); page.set_default_timeout(6000)
    erros = []
    page.on('pageerror', lambda e: erros.append(str(e)))
    page.on('console', lambda m: erros.append(m.text) if m.type == 'error' and '404' not in m.text else None)

    def ir(gid=''):
        page.evaluate("h => { location.hash = h; }", '#ilhas/estante' + ('/' + gid.replace(' ', '%20') if gid else ''))
        page.wait_for_selector('.ile-ilha' if gid else '.ile-lista')

    def assentar(): page.wait_for_function("() => document.querySelector('.ile-ilha') && !document.querySelector('.ile-buscando').textContent")
    def visiveis(parte=None): return page.locator(('.ile-parte[aria-label="%s"] ' % parte if parte else '.ile-parte ') + '.ile-livro').count()
    def livro(k, parte='Parte de cima'): return page.locator('.ile-parte[aria-label="%s"] .ile-livro[data-isbn="%s"]' % (parte, COD[k]))
    def chip(t): return page.locator('.ile-filtros [data-tema=%s]' % t)
    def sem_rolagem(onde=''):
        r = page.evaluate("() => [document.documentElement.scrollWidth, innerWidth]")
        verdade(r[0] <= r[1], 'rolagem lateral %s: %r' % (onde, r))

    page.goto(BASE + '#ilhas/estante')
    b64 = page.evaluate("l => { const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(l), 'Planilha'); return XLSX.write(wb, {type: 'base64', bookType: 'xlsx'}); }", linhas)
    page.set_input_files('#ilXls', {'name': 'ficticia.xlsx', 'mimeType': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'buffer': base64.b64decode(b64)})
    page.wait_for_selector('.ile-grupo')

    print('\n# Lista')

    def lista_():
        verdade(page.locator('.ile-sec >> nth=0 >> .ile-grupos >> nth=0 >> .ile-grupo').count() == 2, 'só as ilhas com livro à vista')
        verdade(page.locator('.ile-vazias').first.get_attribute('open') is None, 'vazias recolhidas')
        page.click('[data-tipo=estante]'); igual(page.locator('.ile-sec h2').all_inner_texts(), ['Estantes']); page.click('[data-tipo=""]')
        page.fill('#ileBuscaIlha', '26')
        igual(page.locator('.ile-grupo').first.get_attribute('href'), '#ilhas/estante/ILHA%2026')
        verdade('AUTOAJUDA 26' in page.inner_text('.ile-lista'))
        page.fill('#ileBuscaIlha', 'zzz'); verdade(page.is_visible('.ile-vazio button'))
        page.fill('#ileBuscaIlha', '26'); page.press('#ileBuscaIlha', 'Enter')
        page.wait_for_selector('.ile-ilha'); igual(page.inner_text('.ile-h'), 'Ilha 26')
    teste('busca "26" traz a ilha 26 primeiro, Enter abre, vazias recolhidas', lista_)

    print('\n# Ilha aberta')

    def partes():
        assentar()
        igual([visiveis('Parte de cima'), visiveis('Saia')], [6, 3])
        verdade('DIÁRIO DE UM ESTOICO' in livro('estoico').inner_text()); verdade('Marco Prado' in livro('estoico').inner_text())
        verdade('Ainda não lido' in livro('estoico').inner_text()); verdade('Também em: Saia' in livro('estoico').inner_text())
        page.wait_for_selector('.ile-livro .ile-capa img')
        verdade(page.locator('.ile-semcapa').count() >= 0)
    teste('livros separados em parte de cima e saia, com capa, autor e situação', partes)

    def escapa():
        verdade('<img src=x' in livro('xss').inner_text()); igual(page.evaluate('window.furou'), None)
        igual(page.locator('.ile-ilha h4 img, .ile-ilha script').count(), 0)
    teste('texto da planilha e da internet não vira HTML', escapa)

    def fora():
        igual(livro('habitos').get_attribute('data-sit'), 'fora'); verdade('Fora do tema: é de Autoajuda' in livro('habitos').inner_text())
        igual(livro('misterio').get_attribute('data-sit'), 'indef'); verdade('Tema não identificado' in livro('misterio').inner_text())
        verdade('fora' not in livro('misterio').get_attribute('class').split())
        verdade('2 livros fora do tema' in page.inner_text('.ile-alerta'))
        page.click('.ile-alerta button'); igual([visiveis('Parte de cima'), visiveis('Saia')], [1, 1])
        page.click('.ile-alerta button'); igual(visiveis(), 9)
    teste('fora do tema: cartão, resumo e atalho; não identificado fica neutro', fora)

    def filtro():
        igual(page.locator('.ile-filtros .chip').evaluate_all('x => x.slice(0, 3).map(b => b.dataset.tema)'), ['filosofia', 'politica', 'historia'])
        igual(chip('historia').locator('b').inner_text(), '3')
        chip('historia').click(); igual([visiveis('Parte de cima'), visiveis('Saia')], [2, 1])
        chip('politica').click(); igual([visiveis('Parte de cima'), visiveis('Saia')], [3, 1])
        igual(page.evaluate('document.activeElement.dataset.tema'), 'politica', 'foco continua no botão')
        verdade('4 de 9 livros de Política e História' in page.inner_text('.ile-mostra') or '4 de 9 livros de História e Política' in page.inner_text('.ile-mostra'), page.inner_text('.ile-mostra'))
        page.click('.ile-mostra button'); igual(visiveis(), 9); igual(page.locator('.ile-filtros .chip.on').count(), 0)
        chip('gastronomia').click(); igual([visiveis('Parte de cima'), visiveis('Saia')], [0, 1])
        page.click('.ile-vazio-f button'); igual(visiveis(), 9)
    teste('filtro com 1 e com 2 temas nas duas partes, contagem e limpar', filtro)

    def local():
        b = lambda i: page.locator('.ile-local [data-parte="%s"]' % i)
        igual(page.locator('.ile-local .chip').all_inner_texts(), ['Tudo9', 'Parte de cima6', 'Saia3'])
        b(2).click(); igual([page.is_visible('.ile-parte[aria-label="Parte de cima"]'), visiveis('Saia')], [False, 3])
        verdade('1 livro fora do tema' in page.inner_text('.ile-alerta')); igual(chip('historia').locator('b').inner_text(), '1')
        chip('historia').click(); igual(page.locator('.ile-livro:visible').count(), 1); igual(b(1).locator('b').inner_text(), '2', 'a conta do outro local segue o tema')
        page.click('.ile-mostra button'); igual(page.locator('.ile-livro:visible').count(), 9)
        verdade('estante na lateral da ilha' in page.inner_text('.ile-parte[aria-label=Saia] h3'))
    teste('filtro por local: só a saia, junto com o tema, e limpar', local)

    def busca():
        for q, n in [('bastos', 1), (COD['cozinha'], 1), ('imperio', 1), ('nada disso', 0)]:
            page.fill('#ileBusca', q); page.wait_for_timeout(200); igual(visiveis(), n, q)
        page.fill('#ileBusca', ''); page.wait_for_timeout(200); igual(visiveis(), 9)
    teste('busca por autor, ISBN e título sem acento', busca)

    def capa():
        livro('estoico').locator('.ile-capa button').click()
        t = page.inner_text('dialog[open]'); verdade('Marco Prado' in t and COD['estoico'] in t, t)
        page.keyboard.press('Escape')
    teste('clicar na capa abre a janela grande', capa)

    def corrigir():
        livro('habitos').locator('.ile-corrigir').click()
        page.click('.ile-dlg [data-tema=autoajuda]'); page.click('.ile-dlg [data-tema=filosofia]'); page.click('.ile-dlg [type=submit]')
        page.wait_for_function("i => document.querySelector(`.ile-livro[data-isbn='${i}']`).dataset.sit === 'ok'", arg=COD['habitos'])
        verdade('1 livro fora do tema' in page.inner_text('.ile-alerta'))
        page.wait_for_function("() => (document.activeElement.getAttribute('aria-label') || '').startsWith('Corrigir tema')")
        livro('habitos').locator('.ile-corrigir').click(); page.click('.ile-dlg-acts .ile-link')
        igual(livro('habitos').get_attribute('data-sit'), 'fora', 'voltar ao automático')
        livro('misterio').get_by_text('Informar autor').click(); page.fill('#ileAutor', 'Rui Queiroz'); page.keyboard.press('Enter')
        verdade('Rui Queiroz' in livro('misterio').inner_text())
        livro('misterio').locator('.ile-corrigir').click(); page.click('.ile-dlg-acts .ile-link')
        verdade('Informar autor' in livro('misterio').inner_text())
    teste('corrigir tema tira o alerta; informar autor; dá para voltar', corrigir)

    def temas():
        page.click('.ile-tema-ilha button'); page.click('.ile-dlg [data-tema=autoajuda]'); page.click('.ile-dlg [type=submit]')
        verdade('Autoajuda' in page.inner_text('.ile-tema-ilha')); igual(livro('habitos').get_attribute('data-sit'), 'ok')
        page.click('.ile-tema-ilha button')
        for t in ['autoajuda', 'filosofia', 'politica', 'historia']: page.click('.ile-dlg [data-tema=%s]' % t)
        page.click('.ile-dlg [type=submit]')
        verdade('Sem tema definido' in page.inner_text('.ile-tema-ilha')); igual(page.locator('.ile-alerta').count(), 0)
        page.evaluate("Ilhas.definirTemas('ILHA 26', ['filosofia', 'politica', 'historia'])"); page.wait_for_selector('.ile-alerta')
    teste('editar temas da ilha muda os alertas', temas)

    print('\n# Organizar por autor')

    def organizar():
        page.click('[data-modo=ordem]')
        igual(page.locator('.ile-parte:visible').evaluate_all('x => x.map(e => e.getAttribute("aria-label"))'), ['Saia'], 'parte de cima não tem ordem alfabética')
        verdade('Leia os livros desta estante na ordem' in page.inner_text('.ile-parte[aria-label=Saia]'))
        # na prateleira: PRA, SOU, BAS, ZAN; só o BAS está fora de lugar
        page.evaluate("""cs => { Ilhas.escolher('2'); cs.forEach(c => Ilhas.ler(c)); }""", [COD[k] for k in ['estoico', 'republica', 'imperio', 'novo', 'novo', 'misterio']])
        page.wait_for_selector('.ile-mov ol li'); page.wait_for_function("() => document.querySelector('.ile-mov ol').textContent.includes('BAS') && [...document.querySelectorAll('.ile-etq')].some(e => e.textContent === 'ZAN')")
        igual(page.locator('.ile-mov ol li').count(), 1)
        t = page.inner_text('.ile-mov ol li'); verdade('IMPÉRIO E GUERRA' in t and 'em primeiro lugar' in t, t)
        igual(page.locator('.ile-parte[aria-label=Saia] >> .ile-livros >> nth=0 >> .ile-etq').all_inner_texts(), ['BAS', 'DUT', 'LIM', 'PRA', 'SOU', 'ZAN'])
        verdade('Sem autor (1)' in page.inner_text('.ile-parte[aria-label=Saia]'))
        verdade('Lido 2 vezes' in livro('novo', 'Saia').inner_text() and 'não estava na planilha' in livro('novo', 'Saia').inner_text())
        verdade('Lido agora' in livro('estoico', 'Saia').inner_text())
        page.click('.ile-autor .chip:has-text("Primeiro nome")')
        igual(page.locator('.ile-parte[aria-label=Saia] >> .ile-livros >> nth=0 >> .ile-etq').first.inner_text(), 'ANA')
        verdade('Pegue' in page.inner_text('.ile-parte[aria-label=Saia] .ile-mov'))
        page.click('.ile-autor .chip:has-text("Sobrenome")')
        page.click('[data-modo=livros]'); igual(page.locator('.ile-parte[aria-label="Parte de cima"] .ile-etq').count(), 0, 'sem etiqueta na parte de cima')
        page.click('[data-foco="situ:lidos"]'); igual([visiveis('Parte de cima'), visiveis('Saia')], [0, 5]); page.click('.ile-mostra button')
        page.click('.ile-local [data-parte="1"]'); page.click('[data-modo=ordem]'); verdade(page.is_visible('.ile-parte[aria-label=Saia]'), 'ordem com a parte de cima filtrada abre a saia')
    teste('etiqueta, ordem sugerida, "mova estes livros", sem autor à parte e modo do nome', organizar)
    if PRINTS: page.evaluate('scrollTo(0,0)'); page.wait_for_timeout(400); page.screenshot(path=PRINTS + '/ile_organizar_1366_claro.png', full_page=True)

    def ler_aqui():
        page.click('[data-modo=livros]'); page.locator('.ile-parte[aria-label=Saia] .ile-ler').click()
        page.wait_for_selector('#falso'); igual(page.evaluate('[location.hash, Ilhas.atual.parte.id]'), ['#ilhas', '2'])
        page.go_back(); page.wait_for_selector('.ile-ilha'); igual(page.inner_text('.ile-h'), 'Ilha 26')
    teste('"Ler livros aqui" escolhe a parte e abre a leitura; voltar funciona', ler_aqui)

    def vazia():
        ir('ILHA 7'); igual(page.locator('.ile-vazio button').count(), 2); verdade('Nenhum livro localizado aqui ainda' in page.inner_text('.ile-parte >> nth=1'))
        ir('ESTOQUE MEZANINO'); verdade(not page.is_visible('.ile-modo'), 'sem saia nem estante não há ordem alfabética')
        ir('AUTOAJUDA 26'); verdade(page.is_visible('.ile-modo')); igual(page.locator('.ile-parte-cab h3').all_inner_texts(), ['Prateleira A', 'Prateleira B'])
        page.evaluate("location.hash = '#ilhas/estante/NAO%20EXISTE'"); page.wait_for_function("() => document.querySelector('.ile').textContent.includes('Não achei')")
    teste('parte vazia mostra o próximo passo; estante por prateleira; ilha que não existe', vazia)

    print('\n# 400 livros')

    def grande():
        ir()
        page.evaluate("() => { window.lentas = []; new PerformanceObserver(l => l.getEntries().forEach(e => lentas.push(Math.round(e.duration)))).observe({entryTypes: ['longtask']}); }")
        ir('ILHA 30'); igual(visiveis(), 400)
        pedidas = page.locator('.ile-capa.busca').count(); verdade(pedidas > 300, 'capas só quando visíveis: %d ainda esperando' % pedidas)
        page.evaluate("scrollTo(0, 6000)"); page.wait_for_timeout(250)
        alvo = page.evaluate("() => { const c = [...document.querySelectorAll('.ile-livro')].find(x => x.getBoundingClientRect().top > 200); c.querySelector('.ile-corrigir').focus({preventScroll: true}); return [c.dataset.isbn, c.getBoundingClientRect().top]; }")
        page.wait_for_function("() => !document.querySelector('.ile-buscando').textContent", timeout=25000)
        d = page.evaluate("i => [document.querySelector(`.ile-livro[data-isbn='${i}']`).getBoundingClientRect().top, document.activeElement.closest('.ile-livro') && document.activeElement.closest('.ile-livro').dataset.isbn]", alvo[0])
        verdade(abs(d[0] - alvo[1]) < 3, 'a página pulou de %r para %r' % (alvo[1], d[0])); igual(d[1], alvo[0], 'foco')
        ms = page.evaluate("() => { const b = document.querySelector('.ile-filtros [data-tema=historia]'), t = performance.now(); b.click(); document.body.offsetHeight; return performance.now() - t; }")
        igual(visiveis(), 100); print('        filtro: %d ms; tarefas longas: %r' % (ms, page.evaluate('lentas')))
        verdade(ms < 300, 'filtro lento'); verdade(max(page.evaluate('lentas') or [0]) < 900, 'travou')
        page.click('.ile-mostra button'); page.click('[data-modo=ordem]'); igual(visiveis(), 400)
        page.click('[data-modo=livros]')
    teste('abre, busca temas sem pular nem perder o foco e filtra rápido', grande)

    print('\n# Celular e prints')

    def celular():
        for w in [320, 360, 390, 430]:
            page.set_viewport_size({'width': w, 'height': 844})
            for gid in ['', 'ILHA 26', 'ILHA 7']:
                ir(gid)
                if gid: assentar()
                page.wait_for_timeout(80); sem_rolagem('%d %s' % (w, gid))
                peq = page.evaluate("""() => [...document.querySelectorAll('.ile button, .ile a, .ile summary, .ile input')].filter(e => e.offsetParent).map(e => [e.textContent.slice(0, 30) || e.id, Math.round(e.getBoundingClientRect().height)]).filter(x => x[1] < 44)""")
                igual(peq, [], 'toque menor que 44 px')
            ir('ILHA 26'); page.click('[data-modo=ordem]'); sem_rolagem('ordem %d' % w); page.click('[data-modo=livros]')
        page.click('.ile-tema-ilha button'); r = page.evaluate("() => { const d = document.querySelector('.ile-dlg').getBoundingClientRect(); return [d.left >= 0, d.right <= innerWidth, d.bottom <= innerHeight]; }"); igual(r, [True] * 3)
        page.keyboard.press('Escape')
    teste('320 a 430 px sem rolagem lateral e com toque de 44 px', celular)

    CONTRASTE = """() => { const cv = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
      const cor = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
      const lum = c => { const f = c.slice(0, 3).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
      const fundo = e => { for (; e; e = e.parentElement) { const c = cor(getComputedStyle(e).backgroundColor); if (c[3] > 250) return c; } return [255, 255, 255]; };
      return [...new Set([...document.querySelectorAll('.ile *')].filter(e => e.offsetParent && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())).map(e => { const a = lum(cor(getComputedStyle(e).color)), b = lum(fundo(e)); return [(Math.max(a, b) + .05) / (Math.min(a, b) + .05), e.className + '|' + e.tagName]; }).filter(x => x[0] < 4.5).map(x => x[1] + ' ' + x[0].toFixed(2)))]; }"""

    def temas_cor():
        ir(); page.fill('#ileBuscaIlha', '')
        for tema in ['light', 'dark']:
            page.emulate_media(color_scheme=tema)
            for w, alt in [(1366, 768), (390, 844)]:
                page.set_viewport_size({'width': w, 'height': alt})
                for gid, nome in [('', 'lista'), ('ILHA 26', 'ilha26')]:
                    ir(gid)
                    if gid: assentar()
                    page.evaluate('scrollTo(0,0)'); page.wait_for_timeout(400)
                    igual(page.evaluate(CONTRASTE), [], 'contraste %s %s' % (tema, nome))
                    if PRINTS:
                        t = {'light': 'claro', 'dark': 'escuro'}[tema]
                        page.screenshot(path='%s/ile_%s_%d_%s.png' % (PRINTS, nome, w, t))
                        if gid: page.screenshot(path='%s/ile_%s_%d_%s_inteira.png' % (PRINTS, nome, w, t), full_page=True)
                if PRINTS and tema == 'light':
                    livro('habitos').locator('.ile-corrigir').click(); page.wait_for_timeout(150); page.screenshot(path='%s/ile_corrigir_%d.png' % (PRINTS, w)); page.keyboard.press('Escape')
                    if w == 390:
                        page.click('[data-modo=ordem]'); page.wait_for_timeout(200); page.screenshot(path=PRINTS + '/ile_organizar_390_claro.png', full_page=True); page.click('[data-modo=livros]')
    teste('contraste AA no claro e no escuro', temas_cor)

    teste('nenhum erro no console e nada fora da simulação', lambda: (igual(erros, []), igual(fora_da_rede, [])))
    nav.close()

srv.shutdown()
print('\n%d testes passaram, %d falharam.' % (ok, falhas))
sys.exit(1 if falhas else 0)
