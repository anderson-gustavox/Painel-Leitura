# Conferência de pedidos: lista de envio da Amazon, filtro de prazo e leitura da etiqueta: python tests/pedidos_amazon.py [pasta do site]
# Só dados inventados; nada sai para a internet; o relógio do navegador é fixo.
import concurrent.futures, functools, http.server, os, sys, threading, time
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
http.server.ThreadingHTTPServer.request_queue_size = 128
RAIZ = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
class Srv(http.server.ThreadingHTTPServer):
    def handle_error(self, *a): pass  # página recarregada no meio de um download
srv = Srv(('127.0.0.1', 0), functools.partial(H, directory=RAIZ))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/' % srv.server_port
XSS = '<img src=x onerror="window.xss=1">'
AGORA = '2026-12-28T15:00:00Z'  # 28/12, 12h em Brasília
A, B, C = '9788535914849', '9788532530783', '9788573265835'
arq = lambda nome, b: {'name': nome, 'mimeType': 'application/octet-stream', 'buffer': b if isinstance(b, bytes) else b.encode()}

# ---------- lista da Amazon ----------
COLS = ['order-id', 'tracking-id', 'expected-ship-date', 'asin', 'sku', 'product-name', 'quantity-purchased', 'package-identifier', 'ship-service-level', 'pickup-slot', 'order-item-id', 'purchase-date', 'ship-postal-code', 'ship-country', 'ship-city', 'ship-state', 'carrier', 'verge-of-cancellation', 'verge-of-lateShipment']
ped = lambda n: '702-%07d-%07d' % (n, n + 5000000)
rast = lambda n: 'AMZ%09d' % (100000000 + n)
ATRAS, HOJE, AMANHA, PROX = ['2026-12-%sT02:59:59+00:00' % d for d in ('24', '29', '30')] + ['2027-01-05T02:59:59+00:00']
seq = iter(range(100000000000001, 100000000999999))
def lin(n, prazo=HOJE, **k):
    d = {'order-id': ped(n), 'tracking-id': rast(n), 'expected-ship-date': prazo, 'asin': '8500000001', 'sku': A, 'product-name': 'Livro %d [Paperback] [2025] Autor Inventado' % n, 'quantity-purchased': '1', 'package-identifier': k.get('order-id', ped(n)), 'ship-service-level': 'Standard',
         'pickup-slot': 'Mon, Dec 28 2026, 1:00 PM-6:00 PM GMT-03:00', 'order-item-id': str(next(seq)), 'purchase-date': '2026-12-26T10:00:00+00:00', 'ship-postal-code': '01000000', 'ship-country': 'BR', 'ship-city': 'Cidade Teste', 'ship-state': 'SP', 'carrier': 'Teste', 'verge-of-cancellation': 'false', 'verge-of-lateShipment': 'false'}
    d.update({c.replace('_', '-'): v for c, v in k.items()}); return d
def tabela(linhas, cols=COLS): return [cols] + [[l.get(c, '') for c in cols] for l in linhas]
def txt(linhas, cols=COLS, fim='\n'): return ''.join('\t'.join(l) + fim for l in tabela(linhas, cols))

# ---------- Mercado Livre e Shopee ----------
CAB_ML = ['# de venta', 'Estado', 'Unidades', 'SKU', 'Título de la publicación', 'Comprador', 'Forma de entrega', 'Identificador de envío', 'Número de seguimiento']
ml = lambda n, st='Etiqueta impresa', sku=B, un=1: ['20000000%08d' % n, st, un, sku, 'Livro ML %d' % n, 'Comprador ML %d' % n, 'Correo', '456%08d' % n, 'ML%09dBR' % n]
CAB_SP = ['ID do pedido', 'Status do pedido', 'Número de rastreamento', 'Opção de envio', 'Data prevista de envio', 'Nome do Produto', 'Número de referência SKU', 'Quantidade', 'Nome do destinatário', 'Cidade']
sp = lambda n, prazo='2026-12-28 23:59', st='A Enviar', sku=C, un=1: ['261225SHOP%04d' % n, st, 'BR%011dX' % n, 'Shopee Xpress', prazo, 'Livro Shopee %d' % n, sku, un, 'Comprador SP %d' % n, 'Cidade']

# ---------- etiquetas desenhadas (Code 128 e QR prontos) ----------
C128 = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split()
def barras(t):
    v = [104] + [ord(x) - 32 for x in t]; v += [(v[0] + sum(i * x for i, x in enumerate(v))) % 103, 106]
    return [int(x) for k in v for x in C128[k]]
QR_ENVIO = (21, '1fcb7f82820dd1976e90bb7475d82c20ff55fc020001e362a1fd5954be624ea035f8c00bc6ff532e0a7d375477ba7e5dd00e208c65fcc67')  # 45678901234
QR_ROTA = (25, '1fcb87f822920dd46976ea9cbb74b05d820420ff555fc01d00036730cadefc6c9ac8d6757bd4d69d66ac30d57fe455e9454a73c65f400cb8bff75d7209fa3d75dffbbacdb4dd1cb5e09da05fc9ca7')  # ROTA-XYZ/998877
DESENHA = """async ([bs, qr, girar]) => {
  const c = document.createElement('canvas'); c.width = 1000; c.height = 1000; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, 1000, 1000); x.fillStyle = '#000';
  if (girar) { x.translate(1000, 0); x.rotate(Math.PI / 2); }
  if (qr) { const [n, h] = qr, b = BigInt('0x' + h).toString(2).padStart(n * n, '0'); for (let i = 0; i < n * n; i++) if (b[i] === '1') x.fillRect(80 + (i % n) * 14, 60 + Math.floor(i / n) * 14, 14, 14); }
  bs.forEach((b, k) => { let p = 100; b.forEach((w, i) => { if (i % 2 === 0) x.fillRect(p, 520 + k * 220, w * 3, 160); p += w * 3; }); });
  const bl = await new Promise(r => c.toBlob(r)); return [...new Uint8Array(await bl.arrayBuffer())];
}"""

trava = threading.Lock(); falhas = 0
class Grupo:
    def __init__(s, titulo, n): s.titulo, s.n, s.saida, s.erros, s.falhas = titulo, n, [], [], 0
    def ok(s, nome, v, extra=''):
        s.falhas += not v; s.saida.append(('  ok   ' if v else '  FALHA ') + nome + ('' if v else '  -> %s' % (extra,)))
    def novo(s, agora=AGORA, det=False, init='', andar=False, **k):
        c = s.n.new_context(permissions=['camera'], **k)
        c.route('**/*', lambda r: r.continue_() if r.request.url.startswith((URL, 'blob:', 'data:')) else r.abort())
        c.clock.install(time=agora) if andar else c.clock.set_fixed_time(agora)
        if not det: c.add_init_script('delete window.BarcodeDetector;')
        if init: c.add_init_script(init)
        return c, s.pagina(c)
    def pagina(s, c):
        g = c.new_page(); g.on('pageerror', lambda e: s.erros.append(str(e))); g.goto(URL + '#pedidos'); g.wait_for_function("typeof route === 'function' && document.getElementById('pdTabs')"); return g
def xlsx(g, linhas, tipo='xlsx'):
    return bytes(g.evaluate("([l, t]) => { const w = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(w, XLSX.utils.aoa_to_sheet(l), 'Dados'); return [...new Uint8Array(XLSX.write(w, {type: 'array', bookType: t}))]; }", [linhas, tipo]))
def carregar(g, *arquivos):
    g.evaluate("pdRes.innerHTML = ''"); g.set_input_files('#pdXls', list(arquivos)); g.wait_for_function("pdRes.textContent.trim() !== ''"); return g.text_content('#pdRes')
az = lambda *l: arq('amazon.txt', txt(l))
def bipar(g, cod): g.fill('#pdCod', cod); g.press('#pdCod', 'Enter'); return g.text_content('#pdRes')
aba = lambda g, t: g.click('#pdTabs [data-t=%s]' % t)
prazo = lambda g, k: g.click('#pdPrazo [data-prz="%s"]' % k)
total = lambda g: [int(g.text_content('#' + i)) for i in ('pdTot', 'pdOk', 'pdFalta', 'pdCan')]
chips = lambda g: g.evaluate("pdPrazo.hidden ? null : Object.fromEntries([...pdPrazo.children].map(b => [b.dataset.prz || 'todos', +b.querySelector('small').textContent]))")
abas = lambda g: g.evaluate("Object.fromEntries([...pdTabs.children].map(b => [b.dataset.t, +b.querySelector('small').textContent]))")
# {bloco de prazo: [nº de cada livro]}
blocos = lambda g: g.evaluate("""() => { const r = {}; let k = '-'; for (const e of pdLista.querySelectorAll('.pd-prz-cab, .pd-pk, .pd-grupo-cab')) {
  if (e.matches('.pd-grupo-cab')) k = '-'; else if (e.matches('.pd-prz-cab')) k = e.classList[1]; else (r[k] = r[k] || []).push(e.querySelector('li').textContent.match(/\\d+(?!.*\\d)/)[0]); } return r; }""")
guardado = lambda g: g.evaluate("JSON.parse(localStorage.getItem('ml-conferencia-v1'))")
pacotes = lambda g: g.locator('#pdLista .pd-pk').count()
T = lambda n, *a, **k: lin(n, *a, **{'product-name': 'Livro %d' % n, **k})

# ====================================================================================
def prazos(G):
    c, g = G.novo()
    limites = [T(1, '2026-12-28T02:59:59Z'), T(2, '2026-12-28T03:00:00Z'), T(3, '2026-12-29T02:59:59Z'), T(4, '2026-12-29T03:00:00Z'), T(5, PROX), T(6, ''), T(7, 'sem data')]
    r = carregar(g, az(*limites)); b = blocos(g)
    esp = {'atras': ['1'], 'hoje': ['2', '3'], 'prox': ['4', '5'], 'sem': ['6', '7']}
    G.ok('vira o dia às 03:00 UTC (meia-noite de Brasília)', b == esp, b)
    G.ok('resumo ao carregar', '1 atrasado, 2 vencem hoje, 2 para os próximos dias' in r, r)
    G.ok('contadores do prazo', chips(g) == {'todos': 7, 'atras': 1, 'hoje': 2, 'prox': 2, 'sem': 2}, chips(g))
    t = g.text_content('#pdLista')
    G.ok('mostra o prazo no horário de Brasília', 'Enviar até 28/12 23:59' in t and 'Atrasado 1 dia' in t and 'Vence amanhã' in t and 'Vence em 7 dias' in t, t[:300])
    G.ok('a coleta aparece, mas não muda o prazo', 'Coleta 28/12 13h–18h' in t, t[:300])
    c.close()
    for tz in ('Asia/Tokyo', 'America/Los_Angeles', 'Pacific/Kiritimati', 'America/Noronha'):
        c, g = G.novo(timezone_id=tz); carregar(g, az(*limites)); b = blocos(g)
        G.ok('mesmo resultado com o aparelho em ' + tz, b == esp, b); c.close()
    for quando, e in (('2026-12-29T02:59:00Z', 'hoje'), ('2026-12-29T03:00:00Z', 'atras'), ('2026-12-28T02:59:59Z', 'prox')):
        c, g = G.novo(agora=quando); carregar(g, az(T(1, HOJE))); G.ok('prazo 28/12 visto às %s: %s' % (quando, e), blocos(g) == {e: ['1']}, blocos(g)); c.close()
    c, g = G.novo(agora='2027-01-01T01:00:00Z'); carregar(g, az(T(1, '2026-12-31T02:59:59Z'), T(2, '2027-01-01T02:59:59Z'), T(3, '2027-01-02T02:59:59Z')))
    G.ok('virada do ano', blocos(g) == {'atras': ['1'], 'hoje': ['2'], 'prox': ['3']}, blocos(g)); c.close()
    c, g = G.novo(agora='2026-12-29T02:58:00Z', andar=True); carregar(g, az(T(1, HOJE), T(2, AMANHA))); prazo(g, 'hoje'); antes = blocos(g)
    g.clock.run_for(4 * 60000); d = blocos(g)
    G.ok('tela aberta na virada do dia se atualiza e mantém o filtro', antes == {'hoje': ['1']} and d == {'hoje': ['2']} and chips(g)['atras'] == 1, (antes, d, chips(g))); c.close()

def formatos(G):
    c, g = G.novo()
    base = [T(1, HOJE), T(2, ATRAS)]; ac = [T(1, HOJE, **{'product-name': 'Ação e coração 1', 'ship-city': 'São José'})]
    esp = {'atras': ['2'], 'hoje': ['1']}
    def le(nome, b, e=esp, a=None):
        carregar(g, az(T(9))); r = carregar(g, arq(nome, b)); v = blocos(g); return v == (e), (r[:120], v)
    G.ok('CRLF', *le('a.txt', txt(base, fim='\r\n')))
    G.ok('sem quebra no fim e com linhas em branco', *le('a.txt', '\n\n' + txt(base).replace('\n', '\n\n').rstrip()))
    G.ok('com BOM', *le('a.txt', '\ufeff' + txt(base)))
    G.ok('colunas em outra ordem', *le('a.txt', txt(base, COLS[::-1])))
    G.ok('só com as colunas essenciais', *le('a.txt', txt(base, ['order-id', 'sku', 'product-name', 'expected-ship-date'])))
    G.ok('extensão .tsv', *le('a.tsv', txt(base)))
    G.ok('linha sem as últimas colunas', *le('a.txt', '\n'.join('\t'.join(l[:11]) for l in tabela(base))))
    for nome, b in (('UTF-16', '\ufeff'.encode('utf-16le') + txt(ac).encode('utf-16le')), ('windows-1252', txt(ac).encode('cp1252')), ('UTF-8', txt(ac).encode())):
        carregar(g, arq('a.txt', b)); t = g.text_content('#pdLista'); G.ok('acentos em ' + nome, 'Ação e coração 1' in t and 'São José' in t, t[:200])
    carregar(g, az(T(1, **{'product-name': 'O "grande" livro d\'água', 'ship-city': 'S&atilde;o Paulo'}), T(2, **{'product-name': '"Aspas" no começo 2'}), T(3, **{'product-name': 'Tom &amp; Dado &#39;x&#39; AT&T; 3'})))
    t = g.text_content('#pdLista'); G.ok('aspas e entidades HTML', all(x in t for x in ('O "grande" livro d\'água', '"Aspas" no começo', 'São Paulo', "Tom & Dado 'x' AT&T; 3")) and total(g)[0] == 3, t)
    ruim = XSS.replace('<', '&lt;')
    carregar(g, arq(XSS + '.txt', txt([lin(1, **{x: v for x in COLS if x not in ('expected-ship-date',)}) for v in (XSS, ruim)] + [lin(2, **{'product-name': v + ' [Paperback] [2025] ' + v, 'ship-city': v, 'tracking-id': v}) for v in (XSS, ruim)] + [T(3, XSS)])))
    for q in ('falta', 'livros', 'ok', 'can'): aba(g, q)
    aba(g, 'falta'); bipar(g, XSS); bipar(g, ped(2)); g.wait_for_timeout(200)
    G.ok('texto da lista não vira código', g.evaluate('window.xss') is None and not g.locator('#pedidos img[src=x], #pdMain img').count())
    carregar(g, az(*base)); r = carregar(g, arq('so.txt', txt([])))
    G.ok('só o cabeçalho: avisa e não apaga a lista que estava lá', 'nenhum pedido' in r and total(g)[0] == 2, (r, total(g)))
    for nome, b in (('qualquer.txt', 'uma anotação\nqualquer\tcom tabulação\n'), ('vazio.txt', b''), ('lixo.txt', bytes(range(256)) * 4), ('order.txt', 'order-id\tqualquer\n1\t2\n')):
        r = carregar(g, arq(nome, b)); G.ok('%s: avisa e não apaga a lista' % nome, 'Não consegui ler' in r and total(g)[0] == 2, (r, total(g)))
    r = carregar(g, arq('ruim.txt', 'nada'), az(T(5), T(6), T(7))); G.ok('um arquivo ruim junto com um bom: o bom entra', 'Carregado' in r and 'ruim.txt' in r and total(g)[0] == 3, r)
    # salva pelo Excel
    dois = [T(1, HOJE, sku=A), T(1, HOJE, sku=B), T(2, ATRAS, sku=C)]
    num = lambda l: [[int(x) if i and x.isdigit() else x for x in r] for i, r in enumerate(l)]
    for tipo in ('xlsx', 'biff8', 'csv'):
        r = carregar(g, arq('amazon.' + tipo.replace('biff8', 'xls'), xlsx(g, (tabela if tipo == 'csv' else lambda l: num(tabela(l)))(dois), tipo))); its = g.locator('#pdLista .pd-pk li').count()
        G.ok('lista salva como %s: pacotes, itens e prazo' % tipo, total(g)[0] == 2 and its == 3 and blocos(g) == {'atras': ['2'], 'hoje': ['1']}, (r[:120], total(g), its, blocos(g)))
        G.ok('lista salva como %s: ISBN inteiro' % tipo, A in (g.evaluate("JSON.stringify(JSON.parse(localStorage.getItem('ml-conferencia-v1')).pk)")))
    # o Excel, ao salvar de novo como texto, encurta o número do item: 1,23457E+14 em todos
    carregar(g, az(*[{**l, 'order-item-id': '1,23457E+14'} for l in dois])); its = g.locator('#pdLista .pd-pk li').count()
    G.ok('lista salva de novo pelo Excel como texto: não perde o segundo livro do pedido', its == 3, its)
    c.close()

def pacote(G):
    c, g = G.novo()
    l = [T(1, sku=A, **{'quantity-purchased': '2'}), T(1, sku=B), T(2, sku=A)]
    carregar(g, az(*l)); r = bipar(g, ped(1))
    G.ok('pedido com dois livros é um pacote só, com 3 itens', total(g) == [2, 1, 1, 0] and '3 itens no pacote' in r and A in r and B in r, (total(g), r))
    carregar(g, az(*l, *l)); aba(g, 'livros'); t = g.text_content('#pdLista')
    G.ok('linhas repetidas não dobram os livros', total(g)[0] == 2 and g.text_content('#pdLista .pd-qty') == '1', (total(g), t))
    aba(g, 'falta')
    u = T(3, **{'tracking-id': ''}); carregar(g, az(u, {**u, 'tracking-id': rast(3)})); r = bipar(g, rast(3))
    G.ok('linha repetida que só na segunda vez traz o rastreio: o rastreio é encontrado', 'Na lista' in r, r)
    carregar(g, az(T(4, **{'tracking-id': rast(41)}), T(4, **{'tracking-id': rast(42), 'sku': B}))); antes = total(g)
    r1 = bipar(g, rast(42)); G.ok('um pedido em dois pacotes: cada rastreio marca o seu', antes[0] == 2 and total(g) == [2, 1, 1, 0] and B in r1 and A not in r1, (antes, total(g), r1))
    r = bipar(g, rast(42)); G.ok('bipar o mesmo rastreio de novo avisa', 'Já conferido' in r and total(g)[1] == 1, r)
    # lista nova só com o pacote que faltava (o conferido já saiu)
    carregar(g, az(T(5, **{'tracking-id': rast(51)}), T(5, **{'tracking-id': rast(52)}))); bipar(g, rast(51)); carregar(g, az(T(5, **{'tracking-id': rast(52)})))
    G.ok('pedido em dois pacotes: reenviar a lista só com o segundo não o dá como conferido', total(g) == [1, 0, 1, 0], total(g))
    p1, p2 = T(6, **{'tracking-id': rast(61)}), T(6, **{'tracking-id': rast(62)})
    carregar(g, az(p1, p2)); bipar(g, rast(61)); carregar(g, az(p2, p1)); r = bipar(g, rast(61))
    G.ok('pedido em dois pacotes: linhas em outra ordem na lista nova mantêm o pacote certo conferido', 'Já conferido' in r, r)
    r = carregar(g, arq('1.txt', txt([p1])), arq('2.txt', txt([p2])))
    G.ok('pedido em dois pacotes, um em cada arquivo: entram os dois', total(g)[0] == 2, (r, total(g)))
    r = carregar(g, az(T(7)), az(T(7), T(8)))
    G.ok('mesmo pacote em dois arquivos: o resumo do prazo não conta duas vezes', total(g)[0] == 2 and '2 vencem hoje' in r, (total(g), r))
    carregar(g, az(T(8), T(8, **{'verge-of-cancellation': 'true', 'sku': B}))); t = g.text_content('#pdLista')
    G.ok('risco de cancelamento em qualquer item aparece no pacote', 'Risco de cancelamento' in t, t)
    carregar(g, az(T(8, PROX), T(8, ATRAS, sku=B)))
    G.ok('itens com prazos diferentes no mesmo pacote: vale o que vence antes', list(blocos(g)) == ['atras'], blocos(g))
    carregar(g, az(T(9, **{'verge-of-cancellation': 'TRUE'})))
    G.ok('"Risco de cancelamento" não é cancelado', total(g) == [1, 0, 1, 0] and 'Risco de cancelamento' in g.text_content('#pdLista'), total(g))
    r = bipar(g, ped(9)); G.ok('e pode ser conferido', 'Na lista' in r and total(g)[1] == 1, r)
    c.close()

def busca(G):
    c, g = G.novo()
    am = [T(1), T(2, **{'tracking-id': rast(2) + 'tx'}), T(3, sku=C), T(4, **{'tracking-id': ''})]
    x = arq('ml.xlsx', xlsx(g, [CAB_ML, ml(1), ml(2, 'Cancelada por el comprador'), ml(3, 'Demorado 3 días'), ml(4)]))
    s = arq('sp.xlsx', xlsx(g, [CAB_SP, sp(1), sp(2, '2026-12-20 23:59', 'Enviado'), sp(3, '2026-12-27 23:59'), sp(4, '2026-12-30 23:59'), sp(5, '2026-12-20 23:59', 'Cancelado')]))
    r = carregar(g, x, s, az(*am)); G.ok('três plataformas juntas', total(g) == [11, 0, 11, 2] and 'Amazon' in r and 'Shopee' in r, (r, total(g)))
    G.ok('prazo das três: ML só o atrasado, Shopee enviada não atrasa', blocos(g) == {'atras': ['3', '3'], 'sem': ['1', '4', '2'], 'hoje': ['1', '1', '2', '3', '4'], 'prox': ['4']}, blocos(g))
    def acha(nome, cod, *tem):
        r = bipar(g, cod); G.ok('bipar ' + nome, all(t in r for t in tem), (cod, r[:200])); g.evaluate("document.querySelector('#pdRes [data-un]')?.click()")
    NL = 'Na lista'
    acha('rastreio da Amazon', rast(1), NL, 'Livro 1'); acha('rastreio em minúsculas', rast(1).lower(), NL, 'Livro 1')
    acha('rastreio sem o tx', rast(2), NL, 'Livro 2'); acha('rastreio com tx que a lista não tem', rast(1) + 'TX', NL, 'Livro 1')
    acha('pedido da Amazon', ped(4), NL, 'Livro 4'); acha('pedido sem traços', ped(4).replace('-', ''), NL, 'Livro 4')
    acha('pedido no meio de um texto', 'PEDIDO:%s;CEP 01000000' % ped(3), NL, 'Livro 3')
    acha('rastreio de outra lista', rast(77), 'Não está na lista'); acha('começo do rastreio', rast(1)[:-1], 'Não está na lista')
    acha('17 números dentro de um número maior', '9' + ped(1).replace('-', '') + '9', 'Não está na lista')
    acha('ISBN de livro da Amazon', A, 'é de um livro', '3 pacote(s)'); acha('ISBN que está na Shopee e na Amazon', C, 'é de um livro', '6 pacote(s)')
    acha('QR do Mercado Livre', '{"id":"45600000001","sender_id":123456789,"hash_code":"abc"}', NL, 'Livro ML 1')
    acha('venda do Mercado Livre', '2000000000000004', NL, 'Livro ML 4'); acha('rastreio do Mercado Livre', 'ML000000001BR', NL, 'Livro ML 1')
    acha('cancelado do Mercado Livre', '45600000002', 'Cancelado — não despachar')
    acha('pedido da Shopee', '261225SHOP0001', NL, 'Livro Shopee 1'); acha('rastreio da Shopee', 'BR%011dX' % 3, NL, 'Livro Shopee 3'); acha('cancelado da Shopee', '261225SHOP0005', 'não despachar')
    G.ok('desfazer volta tudo para faltam', total(g)[1] == 0, total(g))
    # filtros
    prazo(g, 'atras'); G.ok('só atrasados', blocos(g) == {'atras': ['3', '3']} and abas(g)['falta'] == 2, (blocos(g), abas(g)))
    prazo(g, 'hoje'); G.ok('atrasados + hoje juntos', abas(g)['falta'] == 7 and pacotes(g) == 7, abas(g))
    aba(g, 'livros'); q = g.evaluate("[...pdLista.querySelectorAll('.pd-agg')].map(x => [x.textContent.match(/97\\d{11}/)[0], +x.querySelector('.pd-qty').textContent])")
    G.ok('livros a separar respeita o prazo', sorted(map(tuple, q)) == sorted([(A, 3), (B, 1), (C, 3)]) and abas(g)['livros'] == 3, (q, abas(g)))
    g.select_option('#pdPlat', 'Amazon'); G.ok('livros + plataforma', g.locator('#pdLista .pd-agg').count() == 2 and chips(g) == {'todos': 4, 'atras': 0, 'hoje': 4, 'prox': 0}, chips(g))
    aba(g, 'falta'); g.fill('#pdBusca', 'livro 3'); g.wait_for_timeout(250); G.ok('+ busca', blocos(g) == {'hoje': ['3']} and chips(g)['hoje'] == 1, (blocos(g), chips(g)))
    g.fill('#pdBusca', ''); g.wait_for_timeout(250); g.select_option('#pdPlat', ''); prazo(g, ''); bipar(g, rast(1)); aba(g, 'ok')
    G.ok('contadores seguem a aba de conferidos', chips(g)['todos'] == 1 and chips(g)['hoje'] == 1 and pacotes(g) == 1, chips(g))
    aba(g, 'can'); k = chips(g); G.ok('cancelado não conta como atrasado', k is None or k['atras'] == 0, k); aba(g, 'falta')
    # filtro ligado e a plataforma escolhida não tem prazo nenhum
    carregar(g, arq('ml.xlsx', xlsx(g, [CAB_ML, ml(1), ml(4)]))); prazo(g, 'hoje'); g.select_option('#pdPlat', 'Mercado Livre')
    G.ok('plataforma sem prazo não fica com filtro escondido', pacotes(g) == 2 and chips(g) is None, (pacotes(g), chips(g)))
    carregar(g, az(T(1), T(2))); g.select_option('#pdPlat', ''); prazo(g, 'hoje'); g.reload(); G.ok('filtro continua depois de recarregar', 'on' in g.get_attribute('#pdPrazo [data-prz=hoje]', 'class'))
    r = carregar(g, az(T(1), T(2), T(12, PROX))); G.ok('lista nova limpa o filtro de prazo', abas(g)['falta'] == total(g)[2], (abas(g), total(g)))
    # datas da Shopee em outros formatos
    carregar(g, arq('sp.xlsx', xlsx(g, [CAB_SP, sp(1, '2026-12-28 23:59:00'), sp(2, ''), sp(3, '-')]))); g.select_option('#pdPlat', 'Shopee')
    G.ok('Shopee com segundos na data e sem data', blocos(g) == {'hoje': ['1'], 'sem': ['2', '3']}, blocos(g))
    c.close()

def calendario(G):
    c, g = G.novo(viewport={'width': 1280, 'height': 900})
    dia = lambda d: g.get_attribute('#pdCal [data-dia="%s"]' % d, 'class') or ''
    num = lambda d: g.text_content('#pdCal [data-dia="%s"] small' % d)
    clica = lambda d: g.click('#pdCal [data-dia="%s"]' % d)
    G.ok('calendário começa fechado', g.is_hidden('#pdCal'))
    carregar(g, az(lin(1, ATRAS), lin(2), lin(3), lin(4, PROX)), arq('sp.xlsx', xlsx(g, [CAB_SP, sp(1, '2027-01-04 23:59'), sp(2, '2027-01-06 23:59'), sp(3, '2027-01-08 23:59', 'Cancelado')])), arq('ml.xlsx', xlsx(g, [CAB_ML, ml(1)])))
    todos = pacotes(g); g.click('#pdDataBtn')
    G.ok('abre no mês do próximo prazo', 'dezembro de 2026' in g.text_content('#pdCal') and 'hoje' in dia('2026-12-28'))
    G.ok('dia com pedido tem cor e quantidade', 'tem' in dia('2026-12-28') and num('2026-12-28') == '2' and 'tem' in dia('2026-12-23'), dia('2026-12-28'))
    G.ok('dia sem pedido fica cinza e não clica', 'tem' not in dia('2026-12-27') and g.is_disabled('#pdCal [data-dia="2026-12-27"]'))
    cor = lambda d: g.evaluate("d => getComputedStyle(pdCal.querySelector(`[data-dia=\"${d}\"]`)).backgroundColor", d)
    G.ok('as cores são mesmo diferentes', cor('2026-12-28') != cor('2026-12-27'))
    G.ok('avisa dos pacotes sem data', '1 pacote (Mercado Livre) sem data' in g.text_content('#pdCal'), g.text_content('#pdCal'))
    g.click('#pdCal [data-mes="1"]')
    G.ok('janeiro: soma plataformas, começa na sexta, cancelado não conta', num('2027-01-04') == '2' and num('2027-01-06') == '1' and 'tem' not in dia('2027-01-08') and g.evaluate("[...pdCal.querySelector('.pd-cal-dias').children].findIndex(x => x.dataset.dia === '2027-01-01')") == 5)
    G.ok('não passa do último mês com pedido', g.is_disabled('#pdCal [data-mes="1"]'))
    clica('2027-01-04'); G.ok('filtra pelo dia', pacotes(g) == 2 and g.text_content('#pdDataTxt') == '04/01', pacotes(g))
    clica('2027-01-06'); G.ok('marca mais de um dia', pacotes(g) == 3)
    clica('2027-01-06'); G.ok('desmarca o dia', pacotes(g) == 2)
    g.select_option('#pdPlat', 'Shopee'); G.ok('junto com a plataforma', pacotes(g) == 1 and num('2027-01-04') == '1'); g.select_option('#pdPlat', '')
    for _ in range(2): g.click('#pdLista [data-ok]')
    G.ok('dia todo conferido muda de cor e a lista avisa', 'pronto' in dia('2027-01-04') and 'Nada faltando para essa data' in g.text_content('#pdLista'))
    aba(g, 'ok'); G.ok('vale na aba Conferidos', pacotes(g) == 2); aba(g, 'can'); G.ok('aba Cancelados marca o dia do cancelado', 'tem' in dia('2027-01-08')); aba(g, 'falta')
    g.reload(); G.ok('o dia continua depois de recarregar', g.text_content('#pdDataTxt') == '04/01')
    prazo(g, 'hoje'); G.ok('botão de prazo troca o filtro do dia', g.text_content('#pdDataTxt') == 'todas' and pacotes(g) == 2)
    g.click('#pdDataBtn'); clica('2026-12-23'); G.ok('dia troca o botão de prazo', pacotes(g) == 1 and 'on' in g.get_attribute('#pdPrazo [data-prz=""]', 'class'), pacotes(g))
    g.keyboard.press('Escape'); G.ok('Esc fecha', g.is_hidden('#pdCal'))
    g.click('#pdDataX'); G.ok('ver todas as datas', pacotes(g) == todos - 2 and g.is_hidden('#pdDataX'), pacotes(g))
    g.click('#pdDataBtn')
    for w in (1280, 360, 320):
        g.set_viewport_size({'width': w, 'height': 800}); G.ok('cabe em %d px' % w, g.evaluate("document.documentElement.scrollWidth <= innerWidth && pdCal.scrollWidth <= pdCal.clientWidth"))
        if os.environ.get('FOTOS'): g.locator('#pdCal').scroll_into_view_if_needed(); g.screenshot(path=os.path.join(os.environ['FOTOS'], 'cal%d.png' % w))
    carregar(g, az(lin(9))); G.ok('lista nova mostra tudo', g.text_content('#pdDataTxt') == 'todas')
    c.close()

def guardar(G):
    c, g = G.novo()
    antigo = {'pk': [{'id': '45600000001', 'vendas': ['2000000000000001'], 'env': '45600000001', 'rast': '', 'st': 'x', 'stPt': 'Atrasado 2 dias', 'desc': '', 'comp': 'Fulano', 'cid': '', 'forma': 'Flex', 'data': '', 'itens': [{'tit': 'Livro 1', 'var': '', 'sku': A, 'pub': '', 'un': 1}], 'can': False},
        {'id': 'SP:261225SHOP0002', 'src': 'Shopee', 'vendas': ['261225SHOP0002'], 'env': '', 'rast': 'BR1X', 'st': 'A Enviar', 'stPt': 'A enviar', 'desc': '', 'comp': 'Beltrano', 'cid': '', 'forma': 'Shopee', 'prazo': '2026-12-28 23:59', 'data': '', 'itens': [{'tit': 'Livro 2', 'var': '', 'sku': B, 'pub': '', 'un': 1}], 'can': False}],
        'done': {'45600000001': '10:00'}, 'file': 'velho.xlsx', 'tab': 'falta', 'plat': ''}
    g.evaluate("d => localStorage.setItem('ml-conferencia-v1', JSON.stringify(d))", antigo); g.reload()
    G.ok('dados salvos antes da mudança abrem, com o filtro de prazo', total(g) == [2, 1, 1, 0] and blocos(g) == {'hoje': ['2']} and chips(g)['hoje'] == 1, (total(g), blocos(g), chips(g)))
    for ruim in ('null', '{"pk":[],"prz":"x"}', '{', '{"pk":[],"done":{},"files":null,"prz":null}'):
        g.evaluate("d => localStorage.setItem('ml-conferencia-v1', d)", ruim); g.reload(); G.ok('dados salvos %s: a tela abre vazia' % ruim, g.is_visible('#pdDrop'))
    l = [T(1), T(2), T(3, ATRAS)]; carregar(g, az(*l)); bipar(g, rast(1)); carregar(g, az(*l, T(4)))
    G.ok('reenviar a lista mantém os conferidos', total(g) == [4, 1, 3, 0], total(g))
    carregar(g, arq('ml.xlsx', xlsx(g, [CAB_ML, ml(1)]))); G.ok('trocar o Mercado Livre não mexe na Amazon', total(g) == [5, 1, 4, 0], total(g))
    carregar(g, az(T(1, ATRAS), T(2))); G.ok('prazo novo do pacote é atualizado', guardado(g)['pk'][-2]['prazo'].startswith('2026-12-23') and total(g) == [3, 1, 2, 0], total(g))
    g2 = G.pagina(c); prazo(g, 'hoje'); bipar(g2, rast(2)); g.wait_for_timeout(200)
    G.ok('duas abas: a conferência chega e o filtro daqui não muda', total(g)[1] == 2 and 'on' in g.get_attribute('#pdPrazo [data-prz=hoje]', 'class') and pacotes(g) == 0, (total(g), pacotes(g)))
    carregar(g2, az(T(1), T(2), T(8), T(9, PROX))); g.wait_for_timeout(200)
    G.ok('duas abas: lista nova aparece na outra', total(g) == [5, 2, 3, 0], total(g))
    g2.close(); g.reload(); G.ok('e continua depois de recarregar', total(g) == [5, 2, 3, 0], total(g))
    g.click('#pdZerar'); g.click('#pdSim'); G.ok('zerar', total(g)[1] == 0, total(g)); c.close()

def etiqueta(G):
    pedidos_js = lambda g: carregar(g, az(T(1), T(2, **{'tracking-id': rast(2) + 'tx'}), T(3)), arq('ml.xlsx', xlsx(g, [CAB_ML, [*ml(9)[:7], '45678901234', '']])))
    def foto(g, *bs, qr=None, girar=False):
        img = bytes(g.evaluate(DESENHA, [[barras(b) for b in bs], qr, girar])); g.evaluate("pdRes.innerHTML = ''")
        g.set_input_files('#pdFoto', {'name': 'f.png', 'mimeType': 'image/png', 'buffer': img}); g.wait_for_function("pdRes.textContent.trim() && !pdRes.textContent.includes('Lendo')", timeout=20000); return g.text_content('#pdRes')
    c, g = G.novo(); pedidos_js(g)
    r = foto(g, rast(1)); G.ok('foto com o rastreio em Code 128, sem BarcodeDetector', 'Na lista' in r and 'Livro 1' in r, r)
    r = foto(g, rast(2) + 'tx', girar=True); G.ok('foto de lado, com tx', 'Na lista' in r and 'Livro 2' in r, r)
    r = foto(g, qr=QR_ENVIO); G.ok('foto com o QR do Mercado Livre', 'Na lista' in r and 'Livro ML 9' in r, r)
    r = foto(g, rast(3), qr=QR_ROTA); G.ok('etiqueta com um QR qualquer e o rastreio em barras: vale o rastreio', 'Na lista' in r and 'Livro 3' in r, r)
    r = foto(g); G.ok('foto sem código avisa', 'Não achei o código' in r, r)
    g.set_input_files('#pdFoto', arq('x.png', b'nada')); g.wait_for_function("pdRes.textContent.includes('Erro')"); G.ok('arquivo que não é imagem avisa', True)
    c.close()
    c, g = G.novo(init="window.BarcodeDetector = class { async detect() { return [{rawValue: 'ROTA/1'}, {rawValue: '%s'}]; } };" % rast(3), det=True); pedidos_js(g)
    r = foto(g); G.ok('com BarcodeDetector: usa todos os códigos da foto', 'Na lista' in r and 'Livro 3' in r, r); c.close()
    # leitor demora e a câmera é fechada no meio
    c, g = G.novo(init="window.pend = []; window.BarcodeDetector = class { detect() { return new Promise(r => pend.push(r)); } };", det=True); pedidos_js(g)
    g.click('#pdLiveBtn'); g.wait_for_function('pend.length === 1'); g.evaluate("window.tr = pdVid.srcObject.getTracks()[0]"); g.click('#pdLiveX')
    g.evaluate("c => pend[0]([{rawValue: c}])", rast(1)); g.wait_for_timeout(200)
    G.ok('câmera fechada durante a leitura: não confere nada', total(g)[1] == 0 and g.evaluate('tr.readyState') == 'ended', total(g))
    g.click('#pdLiveBtn'); g.wait_for_function('pend.length === 2'); g.evaluate("c => pend[1]([{rawValue: c}])", rast(1)); g.wait_for_timeout(200)
    G.ok('e ao abrir de novo lê e fecha sozinha', total(g)[1] == 1 and not g.is_visible('#pdLive'), total(g))
    g.click('#pdLiveBtn'); g.wait_for_function('pend.length === 3'); g.click('#pdLiveX'); g.click('#pdLiveBtn'); g.wait_for_function('pend.length === 4')
    g.evaluate("c => pend[2]([{rawValue: c}])", rast(2)); g.wait_for_timeout(200)
    G.ok('leitura da câmera já fechada não vale para a câmera aberta depois', total(g)[1] == 1 and g.is_visible('#pdLive'), (total(g), g.is_visible('#pdLive')))
    c.close()
    # sair da tela enquanto o vídeo ainda está começando
    c, g = G.novo(init="HTMLMediaElement.prototype.play = function () { return new Promise(r => { window.toca = r; }); };"); pedidos_js(g)
    g.click('#pdLiveBtn'); g.wait_for_function('!!window.toca'); g.evaluate("location.hash = '#estoque'"); g.wait_for_timeout(100); g.evaluate('toca()'); g.wait_for_timeout(300); g.evaluate("location.hash = '#pedidos'"); g.wait_for_timeout(150)
    G.ok('sair da tela com o vídeo começando não deixa a câmera preta aberta', not g.is_visible('#pdLive')); c.close()
    # câmera ao vivo lendo de verdade pelo zxing (vídeo trocado por um desenho)
    c, g = G.novo(); pedidos_js(g)
    for nome, bs, qr, livro in (('Code 128', [rast(1)], None, 'Livro 1'), ('QR qualquer + Code 128', [rast(3)], QR_ROTA, 'Livro 3')):
        g.evaluate(DESENHA.replace('const bl = await', 'window.cena = c; return; const bl = await'), [[barras(b) for b in bs], qr, False])
        g.evaluate("() => { navigator.mediaDevices.getUserMedia = async () => { const s = cena.captureStream(10); window.pinta = window.pinta || setInterval(() => { const x = cena.getContext('2d'); x.fillRect(0, 0, 1, 1); }, 50); return s; }; pdRes.innerHTML = ''; }")
        g.click('#pdLiveBtn')
        try: g.wait_for_function("pdRes.textContent.trim() !== ''", timeout=8000)
        except Exception: pass
        r = g.text_content('#pdRes'); G.ok('câmera ao vivo sem BarcodeDetector: ' + nome, 'Na lista' in r and livro in r, r or 'não leu'); g.evaluate("pdLiveX.click()")
    c.close()

def executar(item):
    titulo, f = item
    with sync_playwright() as p:
        n = p.chromium.launch(args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']); G = Grupo(titulo, n); t = time.time()
        try: f(G)
        except Exception as e: G.ok('o grupo rodou até o fim', False, repr(e)[:600])
        G.ok('nenhum erro solto no navegador', not G.erros, G.erros[:4]); n.close()
    global falhas
    with trava: falhas += G.falhas; print('# %s (%.0f s)' % (titulo, time.time() - t)); print('\n'.join(G.saida), flush=True)

GRUPOS = [('Prazo e fusos', prazos), ('Formatos de arquivo', formatos), ('Itens e pacotes', pacote), ('Busca e filtros', busca), ('Calendário', calendario), ('Dados guardados', guardar), ('Etiqueta e câmera', etiqueta)]
with concurrent.futures.ThreadPoolExecutor(3) as ex: list(ex.map(executar, GRUPOS))
print('%d falha(s)' % falhas); sys.exit(1 if falhas else 0)
