# Testes do leitor de ISBN pela câmera (js/ilhas-leitor.js) no Chromium.
# Rode com: python tests/ilhas_leitor.py   (precisa do Playwright para Python com o Chromium)
# A câmera é falsa: a página desenha códigos EAN-13 num canvas e o entrega no lugar da câmera.
# O zxing é o de verdade; o leitor nativo (BarcodeDetector) é imitado, porque o Chromium do Windows não tem.
import functools, http.server, os, statistics, sys, threading, time
from playwright.sync_api import sync_playwright
http.server.ThreadingHTTPServer.request_queue_size = 128  # o padrão (5) recusa arquivos com vários testes ao mesmo tempo

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ok = falhas = 0
INICIO = time.time()
A, B, C, D = '9786555605556', '9788535914849', '9788532530783', '9780306406157'


def teste(nome, fn):
    global ok, falhas
    try:
        fn(); ok += 1; print('  ok   ' + nome, flush=True)
    except Exception as e:  # noqa
        falhas += 1; print('  FALHA ' + nome + '\n        ' + str(e).splitlines()[0][:300], flush=True)


def igual(a, b, msg=''):
    if a != b: raise AssertionError((msg + ': ' if msg else '') + 'esperado %r, veio %r' % (b, a))


def verdade(v, msg='esperado verdadeiro'):
    if not v: raise AssertionError(msg)


PAGINA = r"""<!doctype html><meta charset="utf-8"><title>leitor</title><video id="v" width="320" playsinline muted></video>
<script src="js/ilhas-core.js"></script>
<script>
// ----- desenho do EAN-13 -----
const L = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const PAR = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
const R = d => L[d].replace(/./g, c => 1 - c), G = d => [...R(d)].reverse().join('');
const barras = c => '101' + [...c.slice(1, 7)].map((d, i) => PAR[c[0]][i] === 'L' ? L[d] : G(d)).join('') + '01010' + [...c.slice(7)].map(R).join('') + '101';
const P5 = ['GGLLL','GLGLL','GLLGL','GLLLG','LGGLL','LLGGL','LLLGG','LGLGL','LGLLG','LLGLG'];
const barras5 = c => { const s = (3 * (+c[0] + +c[2] + +c[4]) + 9 * (+c[1] + +c[3])) % 10; return '1011' + [...c].map((d, i) => P5[s][i] === 'L' ? L[d] : G(d)).join('01'); };
const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 720;
const cx = cv.getContext('2d');
// cena: [{c, x, y, m (largura de um traço em px), g (graus), extra (EAN-5), borrao}]
let cena = [];
const fundo = document.createElement('canvas'); fundo.width = 1280; fundo.height = 720;
{ const f = fundo.getContext('2d'); f.fillStyle = '#777'; f.fillRect(0, 0, 1280, 720);
  for (let i = 0; i < 900; i++) { const t = (i * 97) % 200 + 30; f.fillStyle = `rgb(${t},${(t * 7) % 220},${(t * 3) % 220})`; f.fillRect((i * 211) % 1280, (i * 137) % 720, 10 + i % 70, 4 + i % 30); } }
function desenhar() {
  cx.filter = 'none'; cx.drawImage(fundo, 0, 0);
  for (const o of cena) {
    const m = o.m || 3, b = barras(o.c), b5 = o.extra ? barras5(o.extra) : '', w = (b.length + (b5 ? 12 + b5.length : 0)) * m, h = 60 * m;
    cx.save(); cx.translate(o.x || 640, o.y || 360); cx.rotate((o.g || 0) * Math.PI / 180);
    cx.fillStyle = '#fff'; cx.fillRect(-w / 2 - 12 * m, -h / 2 - 8 * m, w + 24 * m, h + 24 * m); cx.fillStyle = '#111';
    [...b].forEach((k, i) => { if (k === '1') cx.fillRect(-w / 2 + i * m, -h / 2, m, h); });
    [...b5].forEach((k, i) => { if (k === '1') cx.fillRect(-w / 2 + (b.length + 12 + i) * m, -h / 2 + 8 * m, m, h - 8 * m); });
    cx.restore();
  }
  const bl = Math.max(0, ...cena.map(o => o.borrao || 0)); // borra o quadro pronto, uma vez só
  if (bl) { cx.filter = `blur(${bl}px)`; cx.drawImage(cv, 0, 0); cx.filter = 'none'; }
}
setInterval(desenhar, 33); desenhar();

// ----- câmera falsa -----
const cam = {pedidos: 0, atraso: 0, erro: null, trilhas: [], opcoes: null, ajustes: []};
cam.vivas = () => cam.trilhas.filter(t => t.readyState === 'live').length;
navigator.mediaDevices.getUserMedia = async o => {
  cam.pedidos++; cam.opcoes = o;
  if (cam.atraso) await new Promise(r => setTimeout(r, cam.atraso));
  if (cam.erro) throw new DOMException('teste', cam.erro);
  const s = cv.captureStream(30), t = s.getVideoTracks()[0];
  t.getCapabilities = () => ({torch: true, focusMode: ['continuous']}); t.applyConstraints = async c => { cam.ajustes.push(c.advanced[0]); };
  cam.trilhas.push(t); return s;
};
let oculta = false;
Object.defineProperty(document, 'hidden', {get: () => oculta});
const esconder = x => { oculta = x; document.dispatchEvent(new Event('visibilitychange')); };

// ----- leitor nativo de mentira (só quando o teste pede) -----
const q = new URLSearchParams(location.search), nativo = {chamadas: 0, quebrado: q.get('nativo') === 'quebrado'};
if (q.has('nativo')) window.BarcodeDetector = class {
  static async getSupportedFormats() { return q.get('nativo') === 'semean' ? ['qr_code'] : ['ean_13', 'qr_code']; }
  async detect() { nativo.chamadas++; if (nativo.quebrado) throw new Error('serviço fora do ar');
    return cena.map(o => ({rawValue: o.c, boundingBox: {x: (o.x || 640) - 140, y: (o.y || 360) - 90, width: 280, height: 180}, cornerPoints: []})); }
};
else delete window.BarcodeDetector;
if (q.has('semworker')) window.Worker = class { constructor() { throw new Error('barrado'); } };

const lidos = [], estados = []; let quebrar = false, leitor;
const dorme = ms => new Promise(r => setTimeout(r, ms));
async function ate(f, ms = 5000) { const t = performance.now(); while (!f()) { if (performance.now() - t > ms) throw new Error('não aconteceu a tempo: ' + f + ' lidos=' + JSON.stringify(lidos.map(l => l.i)) + ' estados=' + JSON.stringify(estados)); await dorme(5); } }
const so = () => lidos.map(l => l.i);
function mostrar(...o) { cena = o.map(x => typeof x === 'string' ? {c: x} : x); desenhar(); return performance.now(); }
</script>
<script src="js/ilhas-leitor.js?v=1"></script>
<script>leitor = IlhasLeitor.criar({video: v, aoLer: i => { lidos.push({i, t: performance.now()}); if (quebrar) throw new Error('erro da tela'); }, aoEstado: (e, m) => estados.push([e, m])});</script>
"""


class Servidor(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

    def do_GET(self):
        if self.path.startswith('/leitor.html'):
            d = PAGINA.encode(); self.send_response(200); self.send_header('Content-Type', 'text/html; charset=utf-8'); self.send_header('Content-Length', str(len(d))); self.end_headers(); self.wfile.write(d)
        else: super().do_GET()


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Servidor, directory=RAIZ))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/leitor.html' % srv.server_address[1]

with sync_playwright() as pw:
    nav = pw.chromium.launch()
    ctx = nav.new_context()
    fora = []  # pedidos para fora do servidor local (não pode haver nenhum)
    ctx.on('request', lambda r: fora.append(r.url) if not r.url.startswith(('http://127.0.0.1', 'data:', 'blob:')) else None)

    def nova(q=''):
        p = ctx.new_page(); p.goto(URL + q); return p

    def js(p, codigo, arg=None):
        return p.evaluate('async (arg) => { ' + codigo + ' }', arg)

    print('\n# Quando avisar (sem câmera, relógio de mentira)')
    p = nova()
    FILTRO = "const f = IlhasLeitor.criarFiltro(), g = (i, tam = 300, dist = 0) => ({isbn: i, tam, dist, quadros: 1}), saida = []; const q = (t, ...c) => { const r = f.quadro(c, t); if (r) saida.push([t, r]); }; %s; return saida;"
    filtro = lambda c: js(p, FILTRO % c)
    teste('parado na frente avisa uma vez só, mesmo com falhas curtas', lambda: igual(filtro("for (let t = 0; t < 20000; t += 50) t % 1400 < 200 ? q(t, g('A')) : q(t)"), [[0, 'A']]))
    teste('passado de novo depois de 1,5 s fora avisa de novo; antes disso não', lambda: igual(filtro("q(0, g('A')); q(1400, g('A')); q(2900, g('A')); q(4500, g('A'))"), [[0, 'A'], [4500, 'A']]))
    teste('livro diferente avisa no quadro seguinte', lambda: igual(filtro("q(0, g('A')); q(33, g('B')); q(66, g('C'))"), [[0, 'A'], [33, 'B'], [66, 'C']]))
    teste('dois códigos: vale o maior; o de trás não entra por falha de um quadro', lambda: igual(filtro("for (let t = 0; t < 3000; t += 50) t % 300 === 150 ? q(t, g('F', 120, 10)) : q(t, g('F', 120, 10), g('A', 300, 90))"), [[0, 'A']]))
    teste('livro de trás visto só na falha do da frente também não entra', lambda: igual(filtro("q(0, g('A')); q(50, g('F', 120)); q(100, g('A')); q(150, g('F', 120))"), [[0, 'A']]))
    teste('tamanhos parecidos: vale o mais central', lambda: igual(filtro("q(0, g('A', 300, 200), g('B', 280, 20))"), [[0, 'B']]))
    teste('o de trás entra quando fica sozinho (pilha de livros)', lambda: igual(filtro("q(0, g('A'), g('F', 120)); for (let t = 50; t < 600; t += 50) q(t, g('F', 120))"), [[0, 'A'], [300, 'F']]))
    teste('esquecer deixa o mesmo ISBN avisar já no próximo quadro', lambda: igual(filtro("q(0, g('A')); f.esquecer('A'); q(50, g('A'))"), [[0, 'A'], [50, 'A']]))
    teste('leitura sem firmeza só vale quando se repete', lambda: igual(filtro("const d = i => ({...g(i), quadros: 3}); q(0, d('X')); q(50, g('A')); q(900, d('X')); q(1000, d('B')); q(1050, d('B')); q(1100, d('B')); q(1150, d('B'))"), [[50, 'A'], [1100, 'B']]))
    p.close()

    print('\n# zxing (sem BarcodeDetector), num Worker')
    p = nova()
    tempos = []

    def ligar():
        t = js(p, "const t = performance.now(); const r = await leitor.iniciar(); return [r, performance.now() - t, leitor.motor, estados.map(e => e[0])]")
        igual([t[0], t[2], t[3]], [True, 'zxing', ['abrindo', 'lendo']]); print('         da ordem de abrir até ler: %d ms' % t[1])
        verdade(js(p, "return !window.LeitorZXing"), 'deveria rodar no Worker, não na página')
        o = js(p, "return cam.opcoes.video"); igual(o['facingMode'], {'ideal': 'environment'}); verdade(o['width']['ideal'] >= 1280)
        igual(js(p, "await dorme(50); return cam.ajustes[0]"), {'focusMode': 'continuous', 'torch': False})
    teste('abre a câmera traseira com foco contínuo', ligar)

    def sequencia():
        # 24 trocas seguidas entre 8 livros, sem intervalo; cada um só reaparece depois de 1,5 s fora
        r = js(p, """
          const dv = c => { let s = 0; for (let i = 0; i < 12; i++) s += +c[i] * (i % 2 ? 3 : 1); return c + (10 - s % 10) % 10; };
          const livros = Array.from({length: 24}, (_, i) => dv('9788' + String(10000000 + i * 3571429).slice(0, 8))), ts = [];
          for (const c of livros) { const n = lidos.length, t = mostrar(c); await ate(() => lidos.length > n); ts.push(lidos[n].t - t); await dorme(60); }
          return {pedidos: livros, vistos: so(), ts, vivas: cam.vivas(), abertas: cam.pedidos};""")
        igual(r['vistos'], r['pedidos']); igual([r['vivas'], r['abertas']], [1, 1], 'câmera sempre a mesma')
        tempos.extend(r['ts']); m = sorted(r['ts'])
        print('         do código aparecer ao aviso: mediana %d ms, pior %d ms (24 livros)' % (statistics.median(m), m[-1]))
        verdade(m[-1] < 300, 'pior tempo %d ms' % m[-1])
    teste('24 livros diferentes, um atrás do outro, em menos de 300 ms cada', sequencia)

    teste('livro parado 4 s conta uma vez; passado de novo depois de sair, avisa de novo', lambda: igual(js(p, """
      mostrar(); await dorme(1700); lidos.length = 0;
      mostrar(arg); await dorme(4000); const parado = so().length;
      mostrar(); await dorme(500); mostrar(arg); await dorme(500); const piscou = so().length;
      mostrar(); await dorme(1800); mostrar(arg); await ate(() => lidos.length > 1); return [parado, piscou, so()];""", A), [1, 1, [A, A]]))

    def girado():
        for g in (90, 180, 270, 12, -12, 78):
            t = js(p, "mostrar(); lidos.length = 0; leitor.esquecer(arg.c); const t = mostrar(arg); await ate(() => lidos.length); return [lidos[0].i, lidos[0].t - t]", {'c': B, 'g': g})
            igual(t[0], B); verdade(t[1] < 300, 'giro de %d graus levou %d ms' % (g, t[1]))
    teste('código girado (90, 180, 270) e torto (12 graus)', girado)
    teste('código no canto, fora do recorte central', lambda: igual(js(p, "lidos.length = 0; mostrar({c: arg, x: 200, y: 130, m: 2}); await ate(() => lidos.length); return so()", C), [C]))
    teste('código pequeno (2 px por traço)', lambda: igual(js(p, "lidos.length = 0; mostrar({c: arg, m: 2}); await ate(() => lidos.length); return so()", D), [D]))
    teste('código fora de foco é lido com o realce', lambda: igual(js(p, "mostrar(); await dorme(1700); lidos.length = 0; mostrar({c: arg, m: 4, borrao: 2, g: 1.3}); await ate(() => lidos.length); return so()", B), [B]))
    teste('preço ao lado (EAN-5) não atrapalha', lambda: igual(js(p, "mostrar(); await dorme(1700); lidos.length = 0; mostrar({c: arg, extra: '54990'}); await dorme(700); return so()", A), [A]))
    teste('verificador errado e código de produto (789) são ignorados', lambda: igual(js(p, "lidos.length = 0; mostrar('9786555605557'); await dorme(600); mostrar('7891000100103'); await dorme(600); return so()"), []))
    teste('dois livros no quadro: só o da frente', lambda: igual(js(p, "mostrar(); await dorme(1700); lidos.length = 0; mostrar({c: arg[0], x: 480, m: 4}, {c: arg[1], x: 1080, y: 150, m: 2}); await dorme(1200); return so()", [B, C]), [B]))
    teste('erro na tela (aoLer) não derruba a leitura', lambda: igual(js(p, "mostrar(); await dorme(1700); lidos.length = 0; quebrar = true; mostrar(arg[0]); await ate(() => lidos.length); quebrar = false; mostrar(arg[1]); await ate(() => lidos.length > 1); return so()", [A, D]), [A, D]))
    teste('lanterna liga e desliga mantendo o foco contínuo', lambda: igual(js(p, "cam.ajustes = []; return [leitor.temLanterna, await leitor.lanterna(true), await leitor.lanterna(false), cam.ajustes]"),
          [True, True, True, [{'focusMode': 'continuous', 'torch': True}, {'focusMode': 'continuous', 'torch': False}]]))

    def aba():
        r = js(p, """mostrar(); estados.length = 0; esconder(true); await dorme(100); const fora = [cam.vivas(), leitor.ativo];
          esconder(false); await ate(() => estados.some(e => e[0] === 'lendo')); lidos.length = 0; mostrar(arg); await ate(() => lidos.length); return [fora, cam.vivas(), so()]""", C)
        igual(r, [[0, True], 1, [C]])
    teste('aba escondida solta a câmera e, na volta, retoma sozinha', aba)

    def caiu():
        r = js(p, """mostrar(); estados.length = 0; lidos.length = 0; const t = cam.trilhas[cam.trilhas.length - 1]; t.stop(); t.onended && t.onended();
          await ate(() => estados.some(e => e[0] === 'lendo')); mostrar(arg); await ate(() => lidos.length); return [estados.map(e => e[0]), cam.vivas(), so()]""", B)
        igual(r, [['abrindo', 'abrindo', 'lendo'], 1, [B]])
    teste('câmera encerrada pelo sistema é reaberta', caiu)
    teste('parar solta a câmera e para de ler', lambda: igual(js(p, "estados.length = 0; leitor.parar(); leitor.parar(); lidos.length = 0; mostrar(arg); await dorme(500); return [cam.vivas(), leitor.ativo, estados.map(e => e[0]), so(), v.srcObject]", D), [0, False, ['parado'], [], None]))
    p.close()

    print('\n# Abertura e erros')
    p = nova()
    teste('iniciar duas vezes abre uma câmera só', lambda: igual(js(p, "cam.atraso = 200; const r = await Promise.all([leitor.iniciar(), leitor.iniciar()]); const x = [r, cam.pedidos, cam.vivas()]; leitor.parar(); return x"), [[True, True], 1, 1]))
    teste('parar durante a abertura não deixa a câmera ligada', lambda: igual(js(p, "cam.atraso = 300; estados.length = 0; const i = leitor.iniciar(); await dorme(50); leitor.parar(); const r = await i; await dorme(500); return [r, cam.vivas(), estados.map(e => e[0])]"), [False, 0, ['abrindo', 'parado']]))
    teste('parar e iniciar no meio da abertura fica com uma câmera só', lambda: igual(js(p, "cam.atraso = 200; leitor.iniciar(); await dorme(50); leitor.parar(); const r = await leitor.iniciar(); await dorme(400); const x = [r, cam.vivas()]; leitor.parar(); return x"), [True, 1]))
    teste('esconder a aba durante a abertura: retoma na volta', lambda: igual(js(p, "cam.atraso = 200; const i = leitor.iniciar(); await dorme(50); esconder(true); await dorme(400); const fora = cam.vivas(); esconder(false); const r = await i; const x = [fora, r, cam.vivas()]; leitor.parar(); cam.atraso = 0; return x"), [0, True, 1]))

    def erro(nome, trecho):
        r = js(p, "cam.erro = arg; estados.length = 0; const r = await leitor.iniciar(); cam.erro = null; return [r, leitor.ativo, cam.vivas(), estados[estados.length - 1]]", nome)
        igual(r[:3], [False, False, 0]); igual(r[3][0], 'erro'); verdade(trecho in r[3][1], r[3][1])
    teste('permissão negada explica o que fazer', lambda: erro('NotAllowedError', 'permita a câmera'))
    teste('sem câmera explica o que fazer', lambda: erro('NotFoundError', 'Não encontrei câmera'))
    teste('câmera em uso explica o que fazer', lambda: erro('NotReadableError', 'em uso por outro aplicativo'))
    teste('depois do erro dá para tentar de novo', lambda: igual(js(p, "const r = await leitor.iniciar(); lidos.length = 0; mostrar(arg); await ate(() => lidos.length); const x = [r, so()]; leitor.parar(); return x", A), [True, [A]]))
    p.close()

    def sem_https():
        q = ctx.new_page(); q.add_init_script("Object.defineProperty(window, 'isSecureContext', {get: () => false})"); q.goto(URL)
        r = js(q, "cam.erro = 'TypeError'; await leitor.iniciar(); return estados[estados.length - 1]"); q.close()
        igual(r[0], 'erro'); verdade('https' in r[1], r[1])
    teste('página sem https explica o que fazer', sem_https)

    print('\n# Escolha do leitor')

    def com(q, motor, codigo="lidos.length = 0; await leitor.iniciar(); const t = mostrar(arg); await ate(() => lidos.length, 15000); return [so(), leitor.motor, Math.round(lidos[0].t - t), !!window.LeitorZXing, cam.pedidos]"):
        x = nova(q); r = js(x, codigo, B); x.close(); igual(r[:2], [[B], motor]); igual(r[4], 1); return r
    teste('nativo com EAN-13 é usado e o zxing nem é carregado', lambda: igual(com('?nativo=1', 'nativo')[3], False))
    teste('nativo sem EAN-13 usa o zxing', lambda: com('?nativo=semean', 'zxing'))
    teste('nativo que falha sempre troca para o zxing sem fechar a câmera', lambda: com('?nativo=quebrado', 'zxing'))
    teste('sem Worker, o zxing roda na própria página', lambda: igual(com('?semworker', 'zxing')[3], True))

    def sem_arquivo():
        x = ctx.new_page(); x.route('**/zxing-reader.js*', lambda r: r.abort()); x.goto(URL)
        r = js(x, "const r = await leitor.iniciar(); return [r, estados[estados.length - 1], cam.vivas()]")
        igual([r[0], r[1][0], r[2]], [False, 'erro', 0]); verdade('internet' in r[1][1], r[1][1])
        x.unroute('**/zxing-reader.js*'); igual(js(x, "return await leitor.iniciar()"), True, 'segunda tentativa'); x.close()
    teste('sem internet para carregar o leitor: explica, e tentar de novo funciona', sem_arquivo)
    teste('nada foi pedido a outros sites', lambda: igual(fora, []))
    nav.close()

print('\n%d ok, %d falha(s), %d s' % (ok, falhas, time.time() - INICIO))
sys.exit(1 if falhas else 0)
