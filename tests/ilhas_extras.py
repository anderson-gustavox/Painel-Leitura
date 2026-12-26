# Ajudas de Ilhas e estantes no navegador: python tests/ilhas_extras.py [pasta dos prints]
# Desenha cada bloco num lugar de teste da página, então não depende do desenho das telas. Internet simulada.
import functools, http.server, os, sys, threading
from playwright.sync_api import sync_playwright
http.server.ThreadingHTTPServer.request_queue_size = 128
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PASTA = sys.argv[1] if len(sys.argv) > 1 else ''
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=RAIZ))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/index.html#estoque' % srv.server_port
W, X, Y, Z, N, JOGO = '9786555605556', '9788535914849', '9788532530783', '9786556929415', '9788550801223', '7908249103144'
TEMA = {W: ('Diário estoico', 'Ryan Holiday', 'Filosofia'), X: ('Brasil', 'Ana Souza', 'História do Brasil'), Y: ('A arte da guerra diária', 'Bia Alves', 'Auto-ajuda'), Z: ('Congo', 'David Reybrouck', 'História da África'), N: ('Cem dias', 'Caio Lima', 'Autoajuda')}
MAU = '<img src=x onerror="window.furo=1">'
LOCS = [['1', 'ILHA 26'], ['2', 'ILHA 26 SAIA'], ['3', 'AUTOAJUDA 21A'], ['4', 'AUTOAJUDA 22A'], ['5', 'ILHA 28']]
ITENS = [[W, 'DIARIO ESTOICO', '1'], [X, 'BRASIL ' + MAU, '1'], [JOGO, 'JOGO DE CARTAS', '1'], [Z, 'CONGO', '5']]
BASE = {'versao': '20261204', 'nome': 'Teste', 'locs': [[i, n, 'A'] for i, n in LOCS], 'itens': [[i, d, l, '09/11/2026 15:54'] for i, d, l in ITENS]}
falhas = 0; real = False
def ok(nome, v, extra='', mostra=False):
    global falhas
    falhas += not v; print(('  ok   ' if v else '  FALHA ') + nome, '' if v and not mostra else extra)
def rota(r):
    u = r.request.url; cab = {'access-control-allow-origin': '*'}
    if u.endswith('localizacoes-base.json') and not real: return r.fulfill(json=BASE)
    if '/index.html' in u and u.startswith('http://127'):
        t = open(os.path.join(RAIZ, 'index.html'), encoding='utf-8').read()
        if 'ilhas-extras.js' not in t: t = t.replace('</head>', '<link rel="stylesheet" href="css/ilhas-extras.css"></head>').replace('<script src="js/ilhas-leitura.js', '<script src="js/ilhas-extras.js"></script>\n<script src="js/ilhas-leitura.js')
        return r.fulfill(body=t, content_type='text/html; charset=utf-8')
    if u.startswith('http://127.0.0.1') or u.startswith('blob:'): return r.continue_()
    if 'brasilapi' in u:
        t = TEMA.get(u.rsplit('/', 1)[1]); return r.fulfill(headers=cab, status=200 if t else 404, json={'title': t[0], 'authors': [t[1]], 'subjects': [t[2]]} if t else {})
    if 'openlibrary.org/search' in u: return r.fulfill(headers=cab, json={'docs': []})
    return r.abort()
MONTA = """async () => { await Ilhas.pronto; await Ilhas.carregarBase(); document.querySelectorAll('main > section').forEach(s => s.hidden = true); const m = document.createElement('section'); m.id = 'prova';
 m.innerHTML = '<div id="pB"></div><div id="pA"></div><div id="pF"></div>'; document.querySelector('main').append(m);
 IlhasExtras.botaoBusca(pB); IlhasExtras.andamento(pA); IlhasExtras.fechamento(pF, 'ILHA 26'); }"""
CAM = "window.paradas = 0; navigator.mediaDevices.getUserMedia = async () => { const c = document.createElement('canvas'); c.getContext('2d'); const s = c.captureStream(30), t = s.getVideoTracks()[0], p = t.stop.bind(t); t.stop = () => { paradas++; p(); }; return s; };"
MEDE = """sel => { const r = [...document.querySelectorAll(sel)].filter(e => e.getClientRects().length); return {baixos: r.flatMap(e => [...e.querySelectorAll('button,a,summary,input')]).filter(e => e.getClientRects().length && !e.closest('.ilx-capa') && e.getBoundingClientRect().height < 43.5).map(e => e.outerHTML.slice(0, 80)), larga: document.documentElement.scrollWidth > innerWidth || r.some(e => e.scrollWidth > e.clientWidth + 1)}; }"""
with sync_playwright() as p:
    n = p.chromium.launch(); c = n.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2, service_workers='block')
    c.route('**/*', rota); c.add_init_script(CAM); g = c.new_page(); erros = []; g.on('pageerror', lambda e: erros.append(str(e)))
    foto = lambda nome: PASTA and (g.wait_for_timeout(250), g.screenshot(path=os.path.join(PASTA, nome + '.png')))
    ler = lambda loc, *isbns: g.evaluate("([l, is]) => { Ilhas.escolher(l); is.forEach(i => Ilhas.ler(i)); }", [loc, list(isbns)])
    txt = lambda sel: g.inner_text(sel)
    g.goto(URL); g.evaluate(MONTA)
    ok('sem leitura: andamento e fechamento não ocupam espaço', txt('#pA') == '' and txt('#pF') == '' and g.is_visible('#pB .ilx-abrir'))
    ler('4', X); ler('1', W, Y, Z); g.wait_for_function("document.querySelector('#pF').innerText.includes('Sobraram')")
    g.wait_for_function("!Ilhas.livros('1').some(l => l.buscando)"); g.wait_for_timeout(400)
    ok('andamento: mais recente primeiro, com a conta', g.locator('#pA [data-loc]').evaluate_all("x => x.map(e => e.dataset.loc)") == ['1', '4'] and '1 de 2 da planilha e 2 a mais' in txt('#pA'), txt('#pA'))
    abre = lambda k: g.evaluate("k => { const d = document.querySelector('#pF .' + k); if (d && !d.open) d.querySelector('summary').click(); }", k)
    [abre(k) for k in ['mudaram', 'sobraram', 'semLeitura']]; g.wait_for_timeout(100)
    t = txt('#pF'); ok('fechamento: conta, mudou de lugar e o que não dá para ler', '1 de 2 livros da planilha lidos' in t and 'Lido em AUTOAJUDA 22' in t and 'Código ' + JOGO in t and g.locator('#pF .faltam').count() == 0, t)
    ok('sobrou: diz onde consta e, fora do tema, para onde levar', 'Na planilha fica em Ilha 28' in t and 'Leve para AUTOAJUDA 21 e 22' in t, t)
    ok('texto da planilha nunca vira HTML', g.evaluate("window.furo === undefined && document.querySelector('#pF').innerText.includes('<img')"))
    foto('x1-blocos'); m = g.evaluate(MEDE, '#prova'); ok('toque de 44 px e sem rolagem lateral', not m['baixos'] and not m['larga'], m)
    g.focus('#pF .sobraram summary'); ler('1', X); g.wait_for_function("document.querySelector('#pF').innerText.includes('Todos os 2 livros')")
    ok('atualiza sozinho, sem fechar a lista nem perder o foco', g.evaluate("document.querySelector('#pF .sobraram').open && !!document.activeElement.closest('.sobraram')"))
    g.click('#pA [data-loc="4"]'); ok('continuar: volta ao lugar', g.evaluate("Ilhas.atual.parte.id + location.hash") == '4#ilhas')
    g.evaluate("location.hash = '#estoque'"); g.wait_for_timeout(100); g.evaluate("document.querySelectorAll('main > section').forEach(s => s.hidden = s.id !== 'prova')")
    g.evaluate("pF.hidden = true"); g.evaluate("() => { const l = Ilhas.leituras('1').find(x => x.isbn === '%s'); Ilhas.remover(l.t, l.isbn); }" % X); g.wait_for_timeout(300); velho = g.evaluate("pF.textContent.includes('Todos os 2')")
    g.evaluate("pF.hidden = false"); g.wait_for_timeout(300); ok('escondido não gasta; ao aparecer está em dia', velho and '1 de 2' in txt('#pF'))
    g.evaluate("() => { pA.replaceChildren(); IlhasExtras.andamento(pA, {recolhido: true}); }"); fechado = g.is_visible('#pA [data-loc]'); g.click('#pA summary'); ler('4', X); g.wait_for_timeout(300)
    ok('andamento recolhido: abre no toque e continua aberto ao atualizar', not fechado and g.is_visible('#pA [data-loc="4"]') and not g.evaluate(MEDE, '#prova')['baixos']); g.evaluate("Ilhas.desfazerUltima()")
    # busca
    g.click('#pB .ilx-abrir'); g.fill('#ilxBusca', 'estóico diario'); g.wait_for_selector('.ilx-achado')
    t = txt('.ilx-dlg'); ok('busca por título, sem acento e fora de ordem', 'Ilha 26 · Parte de cima' in t and 'Lido aqui hoje' in t and '09/11/2026' in t and '1 livro encontrado' in t, t); foto('x2-busca')
    m = g.evaluate(MEDE, '.ilx-dlg'); ok('busca: toque de 44 px e sem rolagem lateral', not m['baixos'] and not m['larga'], m)
    g.fill('#ilxBusca', 'reybrouck'); g.wait_for_function("document.querySelector('.ilx-dlg').innerText.includes('CONGO')"); ok('busca por autor já consultado', True)
    g.fill('#ilxBusca', N); g.wait_for_function("document.querySelector('.ilx-dlg').innerText.includes('Leve para AUTOAJUDA 21 e 22')"); ok('ISBN fora da planilha: consulta o tema e sugere o lugar', 'Não consta em nenhuma' in txt('.ilx-dlg')); foto('x3-sugestao')
    g.fill('#ilxBusca', 'zzzz'); g.wait_for_function("document.querySelector('.ilx-conta').textContent.startsWith('Nenhum')"); ok('nada encontrado explica o que fazer', 'uma palavra do título' in txt('.ilx-dlg'))
    g.evaluate("() => { const o = IlhasLeitor.criar; IlhasLeitor.criar = a => { window.lerFalso = a.aoLer; return o(a); }; }")
    g.click('.ilx-dlg [aria-pressed]'); g.wait_for_selector('.ilx-cam video'); g.wait_for_function("document.querySelector('.ilx-cam video').srcObject"); g.evaluate("i => lerFalso(i)", Z)
    ok('livro passado na câmera mostra o lugar', 'CONGO' in txt('.ilx-dlg') and 'Ilha 28' in txt('.ilx-dlg')); ok('busca não registra leitura', g.evaluate("Ilhas.total") == 4)
    g.click('.ilx-dlg .ilx-lugar'); g.wait_for_timeout(200); ok('tocar no lugar fecha a busca, desliga a câmera e abre a ilha', not g.is_visible('.ilx-dlg') and g.evaluate("paradas > 0 && location.hash.startsWith('#ilhas/estante/')"))
    ok('nenhum erro de script', not erros, erros); c.close()
    # planilha de verdade: velocidade e larguras
    real = True
    for larg, tema in [(320, 'dark'), (430, 'light'), (1280, 'light')]:
        c = n.new_context(viewport={'width': larg, 'height': 800}, color_scheme=tema, service_workers='block'); c.route('**/*', rota); g = c.new_page(); er = []; g.on('pageerror', lambda e: er.append(str(e))); g.goto(URL); g.evaluate(MONTA)
        r = g.evaluate("""() => { const gr = Ilhas.grupos.find(x => x.antigos.includes('IFT 76') || x.id === 'IFT 76'); for (const p of gr.partes.slice(0, 2)) { Ilhas.escolher(p.id); Ilhas.livros(p.id).filter((l, i) => i % 3).forEach(l => Ilhas.ler(l.isbn)); }
          const t = f => { const a = performance.now(); f(); return Math.round(performance.now() - a); }; pF.replaceChildren(); return {busca: t(() => Ilhas.procurar('de', 20)), fechar: t(() => IlhasExtras.fechamento(pF, gr.id)), andamento: t(() => Ilhas.andamento())}; }""")
        g.wait_for_timeout(400); g.evaluate("document.querySelectorAll('#pF details').forEach(d => d.open = true)"); g.wait_for_timeout(200); foto('x4-%d' % larg); m = g.evaluate(MEDE, '#prova')
        ok('planilha real em %d px (%s)' % (larg, tema), not m['baixos'] and not m['larga'] and not er and max(r.values()) < 400, '%s ms %s %s' % (r, m, er), True)
        g.evaluate("IlhasExtras.abrirBusca('de')"); g.wait_for_timeout(200); m = g.evaluate(MEDE, '.ilx-dlg'); foto('x5-%d' % larg)
        ok('busca em %d px' % larg, 'Mostrando 20 de' in g.inner_text('.ilx-conta') and not m['larga'] and not m['baixos'], m); c.close()
    n.close()
print('falhas:', falhas); sys.exit(falhas)
