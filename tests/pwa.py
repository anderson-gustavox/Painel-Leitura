# Instalar como aplicativo e abrir sem internet: python tests/pwa.py [pasta dos prints]
import functools, http.server, os, shutil, sys, tempfile, threading
from playwright.sync_api import sync_playwright
http.server.ThreadingHTTPServer.request_queue_size = 128  # o padrão (5) recusa arquivos com vários testes ao mesmo tempo
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); PASTA = sys.argv[1] if len(sys.argv) > 1 else ''
# cópia numa subpasta, como no GitHub Pages, para poder simular uma versão nova
TMP = tempfile.mkdtemp(); SITE = os.path.join(TMP, 'Painel-Leitura'); os.mkdir(SITE)
for x in ['css', 'js', 'vendor', 'icons', 'fontes', 'dados']: shutil.copytree(os.path.join(RAIZ, x), os.path.join(SITE, x))
for x in ['index.html', 'sw.js', 'manifest.webmanifest']: shutil.copy(os.path.join(RAIZ, x), SITE)
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=TMP))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/Painel-Leitura/' % srv.server_port
falhas = 0
def ok(nome, v, extra=''):
    global falhas
    falhas += not v; print(('  ok   ' if v else '  FALHA ') + nome, extra)
with sync_playwright() as p:
    n = p.chromium.launch(); c = n.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    g = c.new_page(); erros = []; g.on('pageerror', lambda e: erros.append(str(e))); g.goto(URL)
    cdp = c.new_cdp_session(g); m = cdp.send('Page.getAppManifest'); ok('manifesto sem erro', not m['errors'] and bool(m.get('data')), m['errors'])
    ins = [x['errorId'] for x in cdp.send('Page.getInstallabilityErrors')['installabilityErrors']]
    ok('navegador aceita instalar', set(ins) <= {'in-incognito'}, ins)
    ok('todos os ícones abrem', g.evaluate("async () => { const m = await (await fetch('manifest.webmanifest')).json(); return (await Promise.all([...m.icons.map(i => i.src), 'icons/icone-180.png'].map(async s => (await fetch(s)).ok))).every(Boolean); }"))
    g.evaluate('navigator.serviceWorker.ready'); g.wait_for_function("navigator.serviceWorker.ready.then(r => r.active && r.active.state === 'activated')")
    ok('botão escondido quando não dá para instalar', not g.is_visible('#btInstalar'))
    g.evaluate("() => { const e = new Event('beforeinstallprompt', {cancelable: true}); e.prompt = async () => { window.pediu = 1; }; e.userChoice = Promise.resolve({outcome: 'accepted'}); dispatchEvent(e); }")
    ok('Android: botão aparece', g.is_visible('#btInstalar'))
    if PASTA: g.screenshot(path=os.path.join(PASTA, 'pwa-android.png'))
    ok('sem rolagem lateral', g.evaluate('document.documentElement.scrollWidth <= innerWidth')); g.click('#btInstalar'); ok('e chama a instalação', g.evaluate('window.pediu') == 1)
    g.reload(); c.set_offline(True); g.goto(URL + '#ilhas'); g.reload()
    g.wait_for_function("Ilhas.grupos.length > 100")
    ok('abre sem internet, com as localizações que vêm no app', g.is_visible('#ilLeitura') and not g.is_visible('#ilDrop') and g.evaluate("typeof XLSX === 'object' && getComputedStyle(document.querySelector('.brand')).display === 'flex'"))
    ok('leitor de código de barras disponível sem internet', g.evaluate("fetch(document.querySelector('script[src*=ilhas-leitor]').src.replace('js/ilhas-leitor', 'vendor/zxing-reader')).then(r => r.ok)"))
    c.set_offline(False)
    f = os.path.join(SITE, 'index.html'); s = open(f, encoding='utf-8').read(); v = s.split('js/app.js?v=')[1].split('"')[0]
    open(f, 'w', encoding='utf-8').write(s.replace(v, '999'))
    g.goto('about:blank'); g.goto(URL); ok('versão nova aparece na primeira abertura', g.evaluate("document.querySelector('script[src*=\"js/app.js\"]').src").endswith('v=999'))
    g.wait_for_timeout(1500); vs = g.evaluate("async () => (await (await caches.open('painel-v1')).keys()).map(k => k.url).filter(u => u.includes('?v='))")
    ok('cópias antigas são apagadas', len(vs) > 20 and len(vs) == len({u.split('?')[0] for u in vs}) and not [u for u in vs if u.endswith('?v=' + v)], len(vs)); ok('nenhum erro de script', not erros, erros); c.close()
    c = n.new_context(viewport={'width': 390, 'height': 844}, user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Version/19.0 Mobile/15E148 Safari/604.1')
    g = c.new_page(); g.goto(URL); g.click('#btInstalar'); ok('iPhone: mostra o passo a passo', g.is_visible('#dlgInstalar'))
    if PASTA: g.screenshot(path=os.path.join(PASTA, 'pwa-iphone.png'))
    g.click('#dlgInstalar button'); ok('e fecha', not g.is_visible('#dlgInstalar')); n.close()
srv.shutdown(); shutil.rmtree(TMP, ignore_errors=True); print('falhas:', falhas); sys.exit(falhas)
