# Estantes seguidas do mesmo assunto como um lugar só (BIOGRAFIA 145 a 150): python tests/ilhas_juntas.py
# Planilha fictícia e internet simulada: nada sai do computador. Precisa do Playwright para Python com o Chromium.
import functools, http.server, os, sys, threading
from playwright.sync_api import sync_playwright
http.server.ThreadingHTTPServer.request_queue_size = 128
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=RAIZ))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/index.html' % srv.server_port


def isbn(n):
    c = '97865%07d' % n
    return c + str((10 - sum(int(d) * (3 if i % 2 else 1) for i, d in enumerate(c)) % 10) % 10)


NOMES = ['BIOGRAFIA %d%s' % (n, l) for n in range(145, 151) for l in 'ABC'] + ['COL GLOBO 88A', 'ILHA 26', 'ILHA 26 SAIA']
LOC = {n: str(i + 1) for i, n in enumerate(NOMES)}
B = lambda r: LOC['BIOGRAFIA ' + r]
ITENS, AUTOR = [], {}
for i in range(45):
    c = isbn(i + 1); letra = chr(65 + (i * 7 + 7) % 26); AUTOR[c] = 'Autor %saaa' % letra
    ITENS.append([c, 'LIVRO %03d' % (i + 1), B('%d%s' % ([145, 146, 149][i // 15], 'ABC'[i // 5 % 3])), ''])
BASE = {'versao': '20261204', 'nome': 'Teste', 'locs': [[i, n, 'A'] for n, i in LOC.items()], 'itens': ITENS}
ok = falhas = 0


def rota(r):
    u = r.request.url; cab = {'access-control-allow-origin': '*'}
    if u.endswith('localizacoes-base.json'): return r.fulfill(json=BASE)
    if u.startswith('http://127.0.0.1') or u.startswith('blob:'): return r.continue_()
    if 'brasilapi' in u: return r.fulfill(headers=cab, json={'title': '', 'authors': [AUTOR.get(u.rsplit('/', 1)[1], 'Ana Lima')], 'subjects': ['Biografia']})
    return r.abort()


def igual(a, b, msg=''):
    if a != b: raise AssertionError('%s esperado %r, veio %r' % (msg, b, a))


ABERTAS = "() => [...document.querySelectorAll('.ile-est[open]')].filter(e => e.offsetParent).map(e => e.dataset.est)"
IMPORTAR = """async nomes => { const wb = XLSX.utils.book_new(), l = [['ID Localização', 'Nome Localização', 'Tipo Localização', 'ISBN', 'Descrição', 'Data da última localização'], ...nomes.map(([id, n]) => [id, n, 'A', '', '', ''])];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(l), 'P'); await Ilhas.importar(new File([XLSX.write(wb, {type: 'array', bookType: 'xlsx'})], 'n.xlsx')); }"""
CONTRASTE = """() => { const cv = document.createElement('canvas').getContext('2d', {willReadFrequently: true});
  const cor = c => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = c; cv.fillRect(0, 0, 1, 1); return [...cv.getImageData(0, 0, 1, 1).data]; };
  const lum = c => { const f = c.slice(0, 3).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const fundo = e => { for (; e; e = e.parentElement) { const c = cor(getComputedStyle(e).backgroundColor); if (c[3] > 250) return c; } return [255, 255, 255]; };
  return [...document.querySelectorAll('.ile *')].filter(e => e.offsetParent && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim())).filter(e => { const a = lum(cor(getComputedStyle(e).color)), b = lum(fundo(e)); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05) < 4.5; }).map(e => e.className + '|' + e.tagName); }"""

with sync_playwright() as pw:
    nav = pw.chromium.launch()

    # cada teste começa com o aparelho zerado
    def teste(nome, fn, h='#ilhas/estante/BIOGRAFIA%20145', **op):
        global ok, falhas
        c = nav.new_context(**{'viewport': {'width': 1366, 'height': 768}, 'service_workers': 'block', **op}); c.route('**/*', rota)
        g = c.new_page(); g.set_default_timeout(5000); erros = []; g.on('pageerror', lambda e: erros.append(str(e)))
        try:
            g.goto(URL + h); g.wait_for_function('Ilhas.grupos.length > 0')
            if 'estante/' in h: g.wait_for_selector('.ile-est')
            fn(g); igual(erros, [], 'erros de script:'); ok += 1; print('  ok   ' + nome)
        except Exception as e:  # noqa
            falhas += 1; print('  FALHA ' + nome + '\n        ' + ' '.join(str(e).splitlines())[:300])
        c.close()

    def ir(g, resto): g.evaluate("r => { location.hash = '#ilhas/estante/BIOGRAFIA%20145' + r; }", resto); g.wait_for_timeout(200)
    def ler(g, *pares): g.evaluate("ps => ps.forEach(([l, i]) => { Ilhas.escolher(l); Ilhas.ler(i); })", [list(p) for p in pares])
    def buscar(g, q): g.fill('#ileBusca', q); g.wait_for_timeout(220)

    def antigo(g):
        igual(g.inner_text('.ile-h'), 'BIOGRAFIA 145 a 150'); igual(g.evaluate(ABERTAS), ['147'])
        ir(g, '@149'); igual('149' in g.evaluate(ABERTAS), True, 'outra estante do mesmo conjunto')
    teste('endereço antigo abre o conjunto na estante certa; @número muda de estante', antigo, '#ilhas/estante/BIOGRAFIA%20147')

    def repetido(g):
        g.click('.ile-est[data-est="149"] summary'); igual(g.evaluate(ABERTAS), [])
        g.evaluate("location.hash = '#ilhas'"); g.wait_for_timeout(150); ir(g, '@149'); igual(g.evaluate(ABERTAS), ['149'])
    teste('o mesmo endereço @149, pedido de novo depois da leitura, abre a estante', repetido, '#ilhas/estante/BIOGRAFIA%20145@149')

    def teclado(g):
        g.focus('.ile-est[data-est="146"] summary'); g.keyboard.press('Enter'); igual(g.evaluate(ABERTAS), ['146'])
        igual(g.evaluate('document.activeElement.dataset.foco'), 'est:146'); g.keyboard.press('Space'); igual(g.evaluate(ABERTAS), [])
        g.click('[data-foco=abrir-todas]'); igual(len(g.evaluate(ABERTAS)), 6); igual(g.locator('.ile-livro').count(), 45)
        g.click('[data-foco=abrir-todas]'); igual(g.evaluate(ABERTAS), [])
    teste('abrir e recolher por toque e teclado, sem perder o foco', teclado)

    def filtro(g):
        buscar(g, 'livro 001'); igual(g.evaluate(ABERTAS), ['145']); g.click('.ile-est[data-est="145"] summary'); igual(g.evaluate(ABERTAS), [])
        buscar(g, 'livro 002'); igual(g.evaluate(ABERTAS), ['145'], 'busca nova mostra o resultado mesmo se a anterior foi recolhida:')
    teste('busca abre a estante do resultado', filtro)

    def local(g):
        g.click('[data-foco="local:e:146"]'); igual(g.evaluate(ABERTAS), ['146']); g.click('[data-modo=ordem]')
        igual(g.locator('.ile-geral .ile-livro').count(), 15, 'a estante escolhida continua escolhida na ordem alfabética:')
    teste('filtro por estante continua ao trocar para ordem alfabética', local)

    def mova(g):
        g.wait_for_function("!Ilhas.livros('1').some(l => l.buscando)")
        # na prateleira: V, X, O, H -> H vai para o começo e O vai depois de H
        ler(g, (B('145A'), ITENS[2][0]), (B('145A'), ITENS[6][0]), (B('146A'), ITENS[1][0]), (B('149C'), ITENS[0][0]))
        g.click('[data-modo=ordem]'); g.wait_for_selector('.ile-geral .ile-mov ol li')
        li = [' '.join(t.split()) for t in g.locator('.ile-geral .ile-mov ol li').all_inner_texts()]; igual(len(li), 2)
        igual('(149C)' in li[0] and 'primeiro lugar' in li[0], True, li[0]); igual('(146A)' in li[1], True, li[1])
        igual(li[1].endswith('(149C)'), False, 'LIVRO 001 já saiu da 149C no passo 1: ' + li[1] + ':')
    teste('"Mova" não manda procurar na prateleira antiga um livro já mudado', mova)

    def temas(g):
        t = lambda: g.evaluate("Ilhas.temasDe('BIOGRAFIA 145')")
        g.evaluate("Ilhas.definirTemas('BIOGRAFIA 147', ['historia'])"); igual(sorted(t()), ['biografia', 'historia'], 'só a 147 tinha tema marcado:')
    teste('tema marcado antes em uma estante não apaga o tema das outras', temas)

    def temas_num(g):
        g.evaluate("Ilhas.definirTemas('BIOGRAFIA 145', ['historia'])"); g.evaluate(IMPORTAR, [['1', 'BIOGRAFIA 146A'], ['2', 'BIOGRAFIA 147A']])
        igual(g.evaluate("Ilhas.temasDe('BIOGRAFIA 146')"), ['historia'])
    teste('planilha nova sem a primeira estante mantém os temas do conjunto', temas_num)

    def cresce(g):
        g.evaluate(IMPORTAR, [[i, n] for n, i in LOC.items()] + [['900', 'BIOGRAFIA 151A']]); g.wait_for_timeout(400)
        igual(g.inner_text('.ile-h'), 'BIOGRAFIA 145 a 151'); igual(g.locator('.ile-est').count(), 7)
    teste('planilha nova com mais uma estante, com o conjunto aberto', cresce)

    def leitura(g):
        g.evaluate("l => Ilhas.escolher(l)", B('149B')); g.wait_for_timeout(200); igual(g.locator('.ill-viz').all_inner_texts(), ['‹ 148', '150 ›'])
        ler(g, (B('145A'), ITENS[0][0])); g.evaluate("l => Ilhas.escolher(l)", B('149B')); g.fill('#illCod', ITENS[0][0]); g.wait_for_timeout(200)
        t = g.inner_text('.ill-result'); igual('Repetido em BIOGRAFIA' in t and '145A' in t, True, t)
        g.click('.ill-desfazer'); igual(g.evaluate('Ilhas.total'), 1); g.click('.ill-toast button'); igual(g.evaluate('Ilhas.total'), 2)
        g.click('.ill-viz >> nth=0'); igual(g.evaluate('Ilhas.atual.parte.rotulo'), '148A')
    teste('leitura: repetido entre estantes, desfazer e estante vizinha', leitura, '#ilhas')

    def temas_tela(g):
        g.click('text=Temas das ilhas'); g.click('.ilt .chip:text-is("Estantes")'); g.click('.ilt [data-grupo="BIOGRAFIA 145"]')
        g.locator('dialog[open]').get_by_text('Biografia', exact=True).click(); g.locator('dialog[open]').get_by_text('História', exact=True).click(); g.click('dialog[open] button:has-text("Salvar")'); g.wait_for_timeout(150)
        t = g.inner_text('.ilt [data-grupo="BIOGRAFIA 145"]'); igual('História' in t and 'Biografia' not in t, True, t); igual(g.evaluate("Ilhas.temasDe('BIOGRAFIA 145')"), ['historia'])
        g.click('.ilt .chip:text-is("Por tema")'); igual('BIOGRAFIA 145 a 150' in g.inner_text('.ilt [data-tema=historia]'), True)
    teste('tela de temas: troca o tema do conjunto e mostra por tema', temas_tela, '#ilhas/estante')

    def telas(g):
        g.click('[data-foco=abrir-todas]'); g.wait_for_function("!document.querySelector('.ile-buscando').textContent"); g.wait_for_timeout(300)
        for w in (320, 390):
            g.set_viewport_size({'width': w, 'height': 800})
            for m in ('ordem', 'livros'):
                g.click('[data-modo=%s]' % m); igual(g.evaluate('document.documentElement.scrollWidth <= innerWidth'), True, 'rolagem lateral %d %s:' % (w, m))
                igual(g.evaluate("[...document.querySelectorAll('.ile button, .ile summary')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 43.5).length"), 0, 'toque menor que 44 px:')
                igual(g.evaluate(CONTRASTE), [], 'contraste:')
    for cor in ('light', 'dark'): teste('320 e 390 px, tema ' + cor, telas, color_scheme=cor, viewport={'width': 390, 'height': 800})
    nav.close()
srv.shutdown()
print('\n%d testes passaram, %d falharam.' % (ok, falhas)); sys.exit(1 if falhas else 0)
