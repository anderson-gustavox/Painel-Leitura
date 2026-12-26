# Caminho completo de Ilhas e estantes, com os arquivos de verdade: python tests/ilhas_completo.py [pasta dos prints]
# Câmera falsa mostrando códigos EAN-13 -> leitura -> repetido -> fora do tema -> ver a ilha -> filtrar -> recarregar.
import functools, http.server, os, sys, threading, time
from playwright.sync_api import sync_playwright
http.server.ThreadingHTTPServer.request_queue_size = 128  # o padrão (5) recusa arquivos com vários testes ao mesmo tempo
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PASTA = sys.argv[1] if len(sys.argv) > 1 else ''
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=RAIZ))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = 'http://127.0.0.1:%d/index.html' % srv.server_port
FILO, HIST, AJUDA, SO_PLAN = '9786555605556', '9788535914849', '9788532530783', '9786556929415'
LIVROS = {FILO: ('Diário estoico', 'Ryan Holiday', 'Filosofia'), HIST: ('Um livro de história', 'Ana Souza', 'História do Brasil'),
          AJUDA: ('A arte da guerra diária', 'Bia Alves', 'Auto-ajuda'), SO_PLAN: ('Congo', 'David Reybrouck', 'História da África')}
CAM = """(() => { const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const x = c.getContext('2d'); window.livro = '';
 const L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'], P = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
 const inv = s => [...s].map(b => b === '1' ? '0' : '1').join(''), rev = s => [...s].reverse().join('');
 const ean = d => '101' + [...d.slice(1, 7)].map((n, i) => P[d[0]][i] === 'L' ? L[n] : rev(inv(L[n]))).join('') + '01010' + [...d.slice(7)].map(n => inv(L[n])).join('') + '101';
 setInterval(() => { x.fillStyle = '#7a6a55'; x.fillRect(0, 0, 1280, 720); if (!livro) return; x.fillStyle = '#fff'; x.fillRect(400, 230, 480, 260); x.fillStyle = '#000';
  [...ean(livro)].forEach((b, i) => { if (b === '1') x.fillRect(450 + i * 4, 260, 4, 190); }); }, 33);
 window.aberturas = 0; navigator.mediaDevices.getUserMedia = async () => { aberturas++; return c.captureStream(30); }; })()"""
falhas = 0
def ok(nome, v, extra=''):
    global falhas
    falhas += not v; print(('  ok   ' if v else '  FALHA ') + nome, extra)
def rota(r):
    u = r.request.url; cab = {'access-control-allow-origin': '*'}
    if '/dados/' in u: return r.fulfill(json={})
    if u.startswith('http://127.0.0.1') or u.startswith('blob:'): return r.continue_()
    if 'brasilapi' in u:
        t, a, s = LIVROS.get(u.rsplit('/', 1)[1], ('', '', '')); return r.fulfill(headers=cab, json={'title': t, 'authors': [a], 'subjects': [s]})
    return r.abort()
with sync_playwright() as p:
    n = p.chromium.launch(); c = n.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, device_scale_factor=2)
    c.route('**/*', rota); c.add_init_script(CAM); g = c.new_page(); erros = []; g.on('pageerror', lambda e: erros.append(str(e)))
    foto = lambda nome: PASTA and (g.wait_for_timeout(400), g.screenshot(path=os.path.join(PASTA, nome + '.png')))
    g.goto(BASE + '#ilhas'); g.wait_for_selector('#ilDrop'); foto('c0-inicio')
    g.evaluate("""async i => { await Ilhas.pronto; const ws = XLSX.utils.aoa_to_sheet([['ID Localização','Nome Localização','Tipo Localização','ISBN','Descrição','Data da última localização'],['1','ILHA 26','A',i,'CONGO','31/10/2026 15:01'],['2','ILHA 26 SAIA','A','','','']]);
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Localizacoes'); await Ilhas.importar(new File([XLSX.write(wb, {type:'array'})], 'f.xlsx')); Ilhas.escolher('1'); }""", SO_PLAN)
    t = g.inner_text('#ilLeitura'); ok('passo a passo e significado das cores à vista', all(x in t for x in ['Diga onde você está', 'Ligue a câmera e passe os livros', 'Amarelo:', 'Vermelho:'])); foto('c1-pronto')
    g.get_by_role('button', name='câmera').first.click(); g.wait_for_function('aberturas === 1'); g.wait_for_timeout(1500)
    lidos = lambda loc='1': g.evaluate("l => Ilhas.leituras(l).map(x => x.isbn).reverse()", loc)
    def passa(isbn, loc='1'):
        q = len(lidos(loc)); g.evaluate("i => { livro = i; }", isbn); t = time.time()
        while time.time() - t < 6 and len(lidos(loc)) == q: g.wait_for_timeout(15)
        return round((time.time() - t) * 1000)
    ts = [passa(FILO), passa(HIST), passa(AJUDA)]
    ok('três livros seguidos, nenhum botão', lidos() == [FILO, HIST, AJUDA], 'ms: %s' % ts)
    g.wait_for_function("document.querySelector('#ilLeitura').innerText.toLowerCase().includes('fora do tema')", timeout=5000); ok('acusa fora do tema', True); foto('c2-fora')
    g.wait_for_timeout(2500); ok('livro parado conta uma vez só', len(lidos()) == 3)
    passa(FILO); g.wait_for_timeout(300); ok('passar de novo avisa repetido', 'repetido' in g.inner_text('#ilLeitura').lower() and len(lidos()) == 4); foto('c3-repetido')
    g.evaluate("livro = ''"); g.get_by_role('button', name='Saia', exact=True).first.click(); g.wait_for_timeout(1800); passa(HIST, '2')
    ok('troca para a saia sem reabrir a câmera', lidos('2') == [HIST] and g.evaluate('aberturas') == 1)
    g.evaluate("livro = ''"); g.click('.ill-parar'); foto('c3b-depois'); g.click('.ill-ver'); g.wait_for_timeout(1500)
    t = g.inner_text('#ilEstante'); ok('ilha 26 mostra tudo e o alerta', all(x in t.lower() for x in ['congo', 'diário estoico', 'saia', 'fora do tema'])); foto('c4-ilha')
    g.get_by_role('button', name='História').first.click(); g.wait_for_timeout(300); t = g.inner_text('#ilEstante').lower()
    ok('filtro só História', 'congo' in t and 'diário estoico' not in t); foto('c5-filtro')
    g.reload(); g.evaluate('Ilhas.pronto'); ok('recarregar não perde nada', len(lidos()) == 4 and len(lidos('2')) == 1)
    ok('nenhum erro de script', not erros, erros); n.close()
print('falhas:', falhas); sys.exit(falhas)
