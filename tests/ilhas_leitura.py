# Testes da tela de leitura contínua (Ilhas e estantes) no navegador, em tamanho de celular.
# Rode com: python tests/ilhas_leitura.py [pasta dos prints]   (precisa do Playwright para Python com o Chromium)
# Planilha fictícia gerada na hora; a câmera é um substituto; nenhum acesso à internet (tudo simulado).
import base64, functools, http.server, json, os, sys, tempfile, threading, time
from playwright.sync_api import sync_playwright
http.server.ThreadingHTTPServer.request_queue_size = 128  # o padrão (5) recusa arquivos com vários testes ao mesmo tempo

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PRINTS = sys.argv[1] if len(sys.argv) > 1 else tempfile.mkdtemp(prefix='ilhas-leitura-')
os.makedirs(PRINTS, exist_ok=True)
ok = falhas = 0


def teste(nome, fn):
    global ok, falhas
    try:
        fn(); ok += 1; print('  ok   ' + nome)
    except Exception as e:  # noqa
        falhas += 1; print('  FALHA ' + nome + '\n        ' + ' '.join(str(e).splitlines()[:3])[:400])


def igual(a, b, msg=''):
    if a != b: raise AssertionError((msg + ': ' if msg else '') + 'esperado %r, veio %r' % (b, a))


def verdade(v, msg='esperado verdadeiro'):
    if not v: raise AssertionError(msg)


def isbn(n):
    c = '978650%06d' % n
    return c + str((10 - sum(int(x) * (3 if i % 2 else 1) for i, x in enumerate(c)) % 10) % 10)


class Silencioso(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Silencioso, directory=RAIZ))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = 'http://127.0.0.1:%d/' % srv.server_address[1]

# Livros fictícios: n -> (título, autor, assuntos)
LIVROS = {
    1: ('Diário de um filósofo de balcão', 'Clara Meireles Prado', ['Filosofia', 'Ética']),
    2: ('História das feiras livres do Nordeste, da colônia aos dias de hoje, em mapas e retratos', 'João Batista Alencar Neto', ['História']),
    3: ('Cem hábitos para acordar melhor', 'Rita Falcão', ['Autoajuda', 'Desenvolvimento pessoal']),
    4: ('O livro sem assunto', 'Autor Vago', ['Literatura']),
    5: ('<img src=x onerror="window.furou=1">Política', '<b>Fulano</b>', ['Política']),
    6: ('Receitas de domingo', 'Dona Benta Lima', ['Gastronomia', 'Culinária']),
    7: ('Voto e cidade', 'Paulo Serra', ['Política']),
}
POR_ISBN = {isbn(k): v for k, v in LIVROS.items()}
PX = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
CAPA = '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="176"><rect width="120" height="176" fill="hsl(%d 45%% 42%%)"/><rect x="14" y="26" width="92" height="8" fill="#fff"/><rect x="14" y="42" width="60" height="8" fill="#fff"/><circle cx="60" cy="110" r="28" fill="#ffffff66"/></svg>'

LEITOR = """window.IlhasLeitor = {podeCamera: %s, criar(o) { const l = window.falso = {o, ativo: false, inicios: 0, paradas: 0, esquecidos: [], temLanterna: true,
  async iniciar() { this.inicios++; o.aoEstado('abrindo', ''); if (window.negar) { o.aoEstado('erro', 'O navegador não tem permissão para usar a câmera.'); return false; }
    const c = document.createElement('canvas'); c.width = 640; c.height = 480; const x = c.getContext('2d'); x.fillStyle = '#7d6a55'; x.fillRect(0, 0, 640, 480); x.fillStyle = '#fff'; x.fillRect(170, 170, 300, 150); x.fillStyle = '#111'; for (let i = 0; i < 56; i++) if (i * 7 %% 5 < 3) x.fillRect(190 + i * 4.6, 185, 3, 110);
    o.video.srcObject = c.captureStream(5); o.video.play().catch(() => {}); this.ativo = true; o.aoEstado('lendo', ''); return true; },
  parar() { this.paradas++; this.ativo = false; o.video.srcObject = null; o.aoEstado('parado', ''); },
  async lanterna(v) { this.luz = v; return true; }, esquecer(i) { this.esquecidos.push(i); }}; return l; }};"""
ESTANTE = "window.IlhasEstante = {montar() {}, abrir() {}, sair() {}};"
IMPORTAR = """async linhas => { await Ilhas.pronto; const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), 'Localizações');
  const r = await Ilhas.importar(new File([XLSX.write(wb, {type: 'array', bookType: 'xlsx'})], 'localizacoes_ficticia.xlsx')); if (r.erro) throw new Error(r.erro); return r; }"""
CAB = ['ID Localização', 'Nome Localização', 'Tipo Localização', 'ISBN', 'Descrição', 'Data da última localização']


def planilha():
    l, n = [CAB], 0
    def loc(nome, livros=()):
        nonlocal n
        n += 1
        for x in livros or [('', '')]: l.append([str(n), nome, 'A', x[0], x[1], '01/12/2026 10:00' if x[0] else ''])
    for i in range(1, 41):
        loc('ILHA %d' % i); loc('ILHA %d SAIA' % i)
    for t in ('AUTOAJUDA', 'LIT. ESTRANGEIRA', 'PSICOLOGIA', 'HISTORIA'):
        for i in range(20, 38): 
            for p in 'ABCDEFGH' if i == 26 else 'AB':
                loc('%s %d%s' % (t, i, p), [(isbn(6), 'RECEITAS DE DOMINGO')] if (t, i, p) == ('AUTOAJUDA', 26, 'A') else ())
    loc('ESTOQUE MEZANINO')
    return l


class Tela:
    def __init__(self, nav, w=360, h=740, tema='light', camera=True, toque=True, atraso=0, antes=''):
        self.ctx = nav.new_context(viewport={'width': w, 'height': h}, color_scheme=tema, has_touch=toque, is_mobile=toque, device_scale_factor=2 if toque else 1)
        self.p = self.ctx.new_page(); self.erros = []; self.atraso = atraso; self.segura = False; self.presas = []; self.cai = False
        self.p.on('pageerror', lambda e: self.erros.append(str(e)))
        self.p.add_init_script("window.vib = []; navigator.vibrate = v => { vib.push(v); return true; }; window.tons = 0; const _o = AudioContext.prototype.createOscillator; AudioContext.prototype.createOscillator = function () { tons++; return _o.call(this); };" + antes)
        self.p.route('**/*', self.rota)
        self.p.route('**/js/ilhas-leitor.js*', lambda r: r.fulfill(body=LEITOR % ('true' if camera else 'false'), content_type='text/javascript'))
        self.p.route('**/js/ilhas-estante.js*', lambda r: r.fulfill(body=ESTANTE, content_type='text/javascript'))
        self.p.route('**/dados/*', lambda r: r.fulfill(json={}))
        self.p.route('**/css/ilhas-estante.css*', lambda r: r.fulfill(body='', content_type='text/css'))
        self.p.goto(BASE + 'index.html#ilhas')
        self.p.evaluate(IMPORTAR, planilha()); self.p.wait_for_selector('.ill-local')

    def rota(self, r):
        u = r.request.url
        if u.startswith(BASE): return r.continue_()
        if 'brasilapi' in u:
            if self.cai: return r.abort()
            if self.segura: self.presas.append(r); return
            return self.responder(r)
        if 'openlibrary.org/search' in u: return r.abort() if self.cai else r.fulfill(json={'docs': []})
        if 'media-amazon' in u or 'ssl-images-amazon' in u:
            return r.fulfill(body=CAPA % (sum(map(ord, u)) * 47 % 360), content_type='image/svg+xml')
        return r.abort()

    def responder(self, r):
        i = r.request.url.rsplit('/', 1)[1]; l = POR_ISBN.get(i)
        if not l: return r.fulfill(status=404, json={})
        r.fulfill(json={'title': l[0], 'authors': [l[1]], 'subjects': l[2]})

    def soltar(self):
        self.segura = False
        for r in self.presas: self.responder(r)
        self.presas = []

    def local(self, id_loc_nome):
        self.p.evaluate("n => Ilhas.grupos.forEach(g => g.partes.forEach(p => { if (p.nome === n) Ilhas.escolher(p.id); }))", id_loc_nome)

    def ligar(self): self.p.click('.ill-ligar'); self.p.wait_for_selector('.ill.foco[data-camera=lendo]')
    def ler(self, n): self.p.evaluate("i => falso.o.aoLer(i)", isbn(n) if isinstance(n, int) else n)
    def sit(self, s): self.p.wait_for_selector('.ill[data-sit="%s"]' % s, timeout=4000)
    def txt(self, s): return self.p.inner_text(s)
    def foto(self, nome): self.p.wait_for_timeout(650); self.p.screenshot(path=os.path.join(PRINTS, nome + '.png'))
    def fim(self):
        e = self.erros; self.ctx.close(); igual(e, [], 'erros na página')


SOLTO = """() => { const W = innerWidth, r = []; if (document.scrollingElement.scrollWidth > W) r.push('página com ' + document.scrollingElement.scrollWidth);
  document.querySelectorAll('#ilLeitura *, #ilTopo *').forEach(e => { if (e.closest('svg, .ill-partes, .ill-fala, .ill-mira')) return; const b = e.getBoundingClientRect(); if (b.width && (b.right > W + 1 || b.left < -1)) r.push(e.className + ' ' + Math.round(b.right)); }); return r; }"""
TOQUE = """() => [...document.querySelectorAll('#ilLeitura button, #ilLeitura input, #ilTopo a, #ilTopo button')].filter(e => !e.closest('.ill-capa')).map(e => [e.className || e.textContent, e.getBoundingClientRect()]).filter(([, b]) => b.width && (b.width < 43.5 || b.height < 43.5)).map(([c, b]) => c + ' ' + Math.round(b.width) + 'x' + Math.round(b.height))"""
CONTRASTE = """() => { const cv = document.createElement('canvas'); cv.width = cv.height = 1; const x = cv.getContext('2d', {willReadFrequently: true});
  const rgb = c => { x.clearRect(0, 0, 1, 1); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
  const lum = c => { const f = c.slice(0, 3).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; };
  const ruins = []; document.querySelectorAll('#ilLeitura *, #ilTopo *').forEach(e => { if (![...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return; const b = e.getBoundingClientRect(); if (!b.width || e.closest('[disabled], .ill-fala, .ill-cam-msg')) return;
    let f = e, bg; while (f) { bg = rgb(getComputedStyle(f).backgroundColor); if (bg[3] > 250) break; f = f.parentElement; }
    const s = getComputedStyle(e), a = lum(rgb(s.color)), c = lum(bg), k = (Math.max(a, c) + .05) / (Math.min(a, c) + .05); if (k < 4.5) ruins.push((e.className || e.tagName) + ' ' + k.toFixed(2)); }); return [...new Set(ruins)]; }"""

with sync_playwright() as pw:
    nav = pw.chromium.launch()
    t0 = time.time()

    print('\n# Escolher o local')
    t = Tela(nav); p = t.p

    def escolher():
        igual(p.evaluate("document.activeElement.id"), '', 'teclado não abre sozinho no celular')
        verdade('Escolha a ilha' in t.txt('.ill-local'))
        t.foto('01-inicio-360-claro')
        p.click('.ill-ligar'); p.wait_for_selector('dialog[open]')
        verdade(p.evaluate("document.activeElement.tagName") != 'INPUT', 'a busca não abre o teclado')
        t.foto('02-locais-360-claro')
        p.fill('.ill-folha .ill-busca', '26')
        igual(p.locator('.ill-folha .ill-op').first.inner_text().replace('\n', ' '), 'Ilha 26')
        igual(p.locator('.ill-folha .ill-op').count(), 5)
        t.foto('03-busca-26-360-claro')
        p.locator('.ill-folha .ill-op').first.click()
        t.foto('04-partes-360-claro')
        p.click('.ill-folha .ill-op:has-text("Saia")')
        p.wait_for_selector('.ill.foco[data-camera=lendo]')
        igual(p.evaluate("Ilhas.atual.parte.nome"), 'ILHA 26 SAIA')
        verdade('26' in t.txt('.ill-nome')); igual(t.txt('.ill-parte.on'), 'Saia')
        verdade('Filosofia, Política, História' in t.txt('.ill-temas'))
    teste('ligar a câmera sem local: pergunta onde está, busca "26" e já abre a câmera', escolher)

    def trocar():
        n = p.evaluate("falso.inicios"); p.click('.ill-parte:has-text("Parte de cima")')
        igual(p.evaluate("Ilhas.atual.parte.nome"), 'ILHA 26'); igual(t.txt('.ill-parte.on'), 'Parte de cima')
        p.evaluate("IlhasLeitura.abrir(); IlhasLeitura.abrir()")
        igual(p.evaluate("[falso.inicios, falso.paradas, falso.ativo]"), [n, 0, True], 'câmera não reinicia')
    teste('troca de parte com um toque, câmera continua ligada', trocar)

    print('\n# Leitura e retorno')

    def leitura_ok():
        p.evaluate("vib.length = 0; tons = 0"); t.ler(1); t.sit('ok')
        p.wait_for_function("document.querySelector('.ill-faixa').textContent.includes('dentro do tema')")
        x = t.txt('.ill-result'); verdade('Diário de um filósofo' in x and 'Clara Meireles' in x and 'Filosofia' in x, x)
        p.wait_for_selector('.ill-livro .ill-capa img')
        igual(p.evaluate("[vib.length, tons]"), [1, 1], 'um retorno só'); igual(p.locator('.ill-li').count(), 1)
        t.foto('05-ok-360-claro')
    teste('livro certo: capa, título, autor, tema, um som e uma vibração', leitura_ok)

    def visivel():
        for w, h in ((320, 568), (360, 640), (360, 740), (390, 844), (430, 932), (740, 360), (667, 320), (1280, 800)):
            p.set_viewport_size({'width': w, 'height': h}); p.wait_for_timeout(120)
            b = p.evaluate("['.ill-cam', '.ill-result', '.ill-placa', '.ill-barra'].map(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.top, r.bottom, r.height, r.left, r.right]; })")
            for nome, r in zip(('vídeo', 'resultado', 'placa', 'barra'), b): verdade(r[0] >= 0 and r[1] <= h + 1 and r[2] > 40, '%dx%d: %s fora da tela %r' % (w, h, nome, r))
            verdade(b[0][2] >= 110, '%dx%d vídeo baixo: %r' % (w, h, b[0]))
            igual(p.evaluate(SOLTO), [], '%dx%d corte lateral' % (w, h)); igual(p.evaluate(TOQUE), [], '%dx%d alvo pequeno' % (w, h))
            if (w, h) in ((320, 568), (740, 360), (1280, 800)): t.foto('06-leitura-%dx%d-claro' % (w, h))
        p.set_viewport_size({'width': 360, 'height': 740})
    teste('de 320 px a computador, em pé e deitado: vídeo, resultado e botões à vista, sem corte e com alvos de 44 px', visivel)

    def fora():
        p.evaluate("vib.length = 0"); t.ler(3); t.sit('fora')
        x = t.txt('.ill-result'); verdade('Fora do tema' in x and 'Autoajuda' in x, x)
        igual(p.evaluate("vib"), [[40], [220, 90, 220]], 'avisa quando o tema chega')
        verdade(p.locator('.ill-aviso').is_hidden(), 'o cartão já mostra, sem faixa extra')
        verdade('Fora do tema' in p.locator('.ill-li').first.text_content()); t.foto('07-fora-360-claro')
    teste('fora do tema: vermelho, texto e vibração longa', fora)

    def repetido():
        t.ler(2); p.wait_for_timeout(300); p.evaluate("vib.length = 0"); t.ler(1); t.sit('repetido')
        x = t.txt('.ill-result'); verdade('Repetido nesta ilha' in x and 'Este livro já está separado nesta ilha: Parte de cima, 2 livros atrás.' in x, x)
        igual(p.evaluate("vib"), [[70, 70, 70]]); verdade('Repetido' in p.locator('.ill-li').first.text_content()); t.foto('08-repetido-360-claro')
        p.click('.ill-parte:has-text("Saia")'); t.ler(1); t.sit('repetido')
        verdade('Parte de cima' in t.txt('.ill-livro') or 'último' in t.txt('.ill-livro'), t.txt('.ill-livro'))
        verdade('Consta também' not in t.txt('.ill-livro'), 'não repete o mesmo aviso duas vezes')
        p.click('.ill-parte:has-text("Parte de cima")')
        igual(p.locator('.ill-li').count(), 4)
    teste('repetido: diz a parte e quantos livros atrás, também entre parte de cima e saia', repetido)

    def outra_e_indef():
        p.evaluate("vib.length = 0"); t.ler(6); t.sit('fora'); verdade('Consta também em AUTOAJUDA 26A' in t.txt('.ill-livro'), t.txt('.ill-livro'))
        t.ler(4); t.sit('indef'); verdade('tema não identificado' in t.txt('.ill-faixa'))
        igual(p.evaluate("vib.slice(-1)[0]"), [40], 'neutro: mesma vibração do livro certo')
        verdade('fora' not in (p.locator('.ill-li').first.get_attribute('class'))); t.foto('09-sem-tema-360-claro')
    teste('consta em outra localização e tema não identificado (neutro)', outra_e_indef)

    def tarde():
        t.segura = True; t.p.evaluate("Object.keys(localStorage)")
        p.evaluate("Ilhas.escolher(Ilhas.grupos.find(g => g.id === 'ILHA 30').partes[0].id); Ilhas.definirTemas('ILHA 30', ['politica'])")
        novo = Tela(nav); novo.local('ILHA 26'); novo.ligar(); novo.segura = True
        novo.ler(3); novo.ler(7); novo.p.wait_for_timeout(200)
        igual(novo.p.get_attribute('.ill', 'data-sit'), 'ok'); verdade('Procurando o tema' in novo.txt('.ill-livro'))
        novo.p.evaluate("vib.length = 0"); novo.soltar(); novo.p.wait_for_selector('.ill-aviso:not([hidden])')
        x = novo.txt('.ill-aviso'); verdade('Cem hábitos' in x and '1 livro atrás' in x, x)
        igual(novo.p.evaluate("vib"), [[220, 90, 220]]); verdade('Voto e cidade' in novo.txt('.ill-livro')); igual(novo.p.get_attribute('.ill', 'data-sit'), 'ok')
        novo.foto('10-aviso-atrasado-360-claro')
        novo.p.click('.ill-aviso-b'); igual(novo.p.locator('.ill-li').count(), 1); verdade(novo.p.locator('.ill-aviso').is_hidden())
        novo.p.click('.ill-toast button'); igual(novo.p.locator('.ill-li').count(), 2, 'desfazer a remoção')
        novo.fim(); t.soltar(); t.local('ILHA 26')
    teste('tema que chega depois: avisa mesmo com outro livro já lido', tarde)

    print('\n# Lista e correções')

    def desfazer():
        n = p.locator('.ill-li').count(); p.click('.ill-desfazer'); igual(p.locator('.ill-li').count(), n - 1)
        verdade(p.locator('.ill-toast').is_visible()); t.foto('11-desfazer-360-claro')
        p.click('.ill-toast button'); igual(p.locator('.ill-li').count(), n)
        p.locator('.ill-li .ill-x').nth(1).click(); igual(p.locator('.ill-li').count(), n - 1); p.click('.ill-toast button'); igual(p.locator('.ill-li').count(), n)
        igual(p.locator('.ill-n').all_text_contents(), [str(i) for i in range(n, 0, -1)])
        p.wait_for_timeout(200); igual(p.evaluate("Ilhas.leituras(Ilhas.atual.parte.id).length"), n)
    def digitar():
        n = p.locator('.ill-li').count(); verdade(p.locator('#illCod').is_hidden()); p.click('.ill-digitar'); igual(p.evaluate("document.activeElement.id"), 'illCod')
        p.fill('#illCod', isbn(7)); igual(p.locator('.ill-li').count(), n + 1); igual(p.evaluate("falso.ativo"), True); p.click('.ill-digitar'); verdade(p.locator('#illCod').is_hidden()); p.click('.ill-desfazer')
    teste('com a câmera ligada, o campo abre só quando pedido', digitar)
    teste('desfazer a última, remover do meio e voltar atrás', desfazer)

    def primeira_repetida():
        p.locator('.ill-li:has-text("Diário")').last.locator('.ill-x').click()
        igual(p.locator('.ill-li:has-text("Diário") .ill-tag.rep').count(), 0, 'a que sobrou não é mais repetida'); p.click('.ill-toast button')
        igual(p.locator('.ill-li:has-text("Diário") .ill-tag.rep').count(), 1)
    teste('removida a primeira leitura, a segunda deixa de ser repetida', primeira_repetida)

    def corrigir():
        p.locator('.ill-li:has-text("O livro sem assunto") .ill-li-t').click(); p.wait_for_selector('dialog[open]')
        n = p.locator('.ill-li').count(); t.ler(7); igual(p.locator('.ill-li').count(), n, 'com a janela aberta não lê'); igual(p.evaluate("falso.esquecidos.length"), 1)
        t.foto('12-corrigir-360-claro')
        p.click('.ill-folha .ill-chip:has-text("Poesia")'); p.fill('#illAutor', 'Ana Verso'); p.click('.ill-folha-pe button:has-text("Salvar")')
        x = p.locator('.ill-li:has-text("O livro sem assunto")').text_content(); verdade('Fora do tema' in x and 'Ana Verso' in x and 'Poesia' in x, x)
        p.locator('.ill-li:has-text("O livro sem assunto") .ill-li-t').click(); p.click('.ill-folha-pe button:has-text("automático")')
        verdade('Tema não identificado' in p.locator('.ill-li:has-text("O livro sem assunto")').text_content())
    teste('corrigir tema e autor na hora, e voltar ao automático', corrigir)

    def temas():
        verdade('fora do tema' in t.txt('.ill-conta')); p.click('.ill-temas'); t.foto('13-temas-360-claro')
        for x in ('Autoajuda', 'Gastronomia'): p.click('.ill-folha .ill-chip:has-text("%s")' % x)
        p.click('.ill-folha-pe button'); p.wait_for_function("!document.querySelector('.ill-conta').textContent.includes('fora do tema')")
        verdade('Autoajuda' in t.txt('.ill-temas')); igual(p.locator('.ill-li.fora').count(), 0)
        p.evaluate("Ilhas.definirTemas('ILHA 26', ['filosofia', 'politica', 'historia'])"); verdade(p.locator('.ill-li.fora').count() > 0)
    teste('editar os temas da ilha reavalia a lista', temas)

    def seguranca():
        t.ler(5); p.wait_for_function("document.querySelector('.ill-livro h3').textContent.includes('<img')"); p.wait_for_timeout(200)
        igual(p.evaluate("[window.furou, document.querySelectorAll('.ill-txt img, .ill-li-t img').length]"), [None, 0])
    teste('texto da internet nunca vira HTML', seguranca)

    def som():
        p.click('.ill-som'); p.evaluate("tons = 0; vib.length = 0"); t.ler(7); igual(p.evaluate("[tons, vib.length]"), [0, 1])
        verdade('Sem som' in t.txt('.ill-som')); p.click('.ill-som'); p.click('.ill-luz'); p.wait_for_selector('.ill-luz.on'); p.click('.ill-luz'); p.wait_for_selector('.ill-luz:not(.on)'); igual(p.evaluate("falso.luz"), False)
    teste('silenciar mantém a vibração; lanterna liga e desliga', som)

    def parar():
        p.click('.ill-parar'); verdade(not p.evaluate("falso.ativo")); verdade(p.locator('.ill-ligar').is_visible())
        verdade(not p.evaluate("document.querySelector('header.top').inert"), 'menu volta a funcionar')
        igual(p.evaluate(SOLTO), []); igual(p.evaluate(TOQUE), []); t.foto('14-parada-360-claro')
        t.ligar(); p.evaluate("location.hash = '#ilhas/estante'"); p.wait_for_function("!falso.ativo")
        verdade(not p.evaluate("document.documentElement.classList.contains('ill-trava')"))
        p.evaluate("location.hash = '#ilhas'"); p.wait_for_selector('.ill-ligar'); t.ligar(); p.evaluate("location.hash = '#estoque'"); p.wait_for_function("!falso.ativo")
    teste('parar, ir para outra aba ou outra tela desliga a câmera', parar)

    def guardado():
        n = p.evaluate("Ilhas.total"); p.goto(BASE + 'index.html#ilhas'); p.reload(); p.wait_for_selector('.ill-li')
        igual(p.evaluate("Ilhas.total"), n); verdade('26' in t.txt('.ill-nome')); verdade(p.locator('.ill-li .ill-tag.rep').count() > 0, 'repetido continua marcado')
    teste('ao reabrir, lembra o local, a lista e os repetidos', guardado)
    teste('nenhum erro na página', t.fim)

    print('\n# Campo, leitor comum e problemas')
    d = Tela(nav, 1280, 800, toque=False); d.local('ILHA 26')

    def campo():
        q = d.p; q.fill('#illCod', ''); q.focus('#illCod'); q.keyboard.type(isbn(1)); q.keyboard.press('Enter'); igual(q.locator('.ill-li').count(), 1, 'uma leitura só, mesmo com Enter')
        igual(q.input_value('#illCod'), ''); q.keyboard.type('12345'); q.keyboard.press('Enter'); d.sit('invalido'); verdade('978 ou 979' in d.txt('.ill-livro'))
        igual(q.locator('.ill-li').count(), 1)
        q.focus('.ill-som'); q.keyboard.type(isbn(2)); q.keyboard.press('Enter'); igual(q.locator('.ill-li').count(), 2, 'leitor comum sem o campo selecionado')
        verdade('Sem som' not in d.txt('.ill-som'), 'o Enter do leitor não aperta o botão focado')
        q.click('.ill-desfazer'); q.keyboard.press('Escape'); d.foto('15-computador-claro')
    teste('campo manual, código errado e leitor de código de barras comum', campo)
    teste('nenhum erro na página (campo)', d.fim)

    def negada():
        n = Tela(nav, antes='window.negar = true;'); n.local('ILHA 26'); n.p.click('.ill-ligar'); n.p.wait_for_selector('.ill-erro-cam:not([hidden])')
        verdade('permissão' in n.txt('.ill-erro-cam')); verdade(not n.p.locator('.ill.foco').count()); n.foto('16-permissao-negada-360-claro')
        n.p.fill('#illCod', isbn(1)); igual(n.p.locator('.ill-li').count(), 1); n.fim()
        s = Tela(nav, camera=False); s.local('ILHA 26'); verdade(s.p.locator('.ill-ligar').is_hidden()); verdade(s.p.locator('.ill-sem-cam').is_visible()); s.fim()
    teste('câmera negada ou inexistente: explica e o campo continua valendo', negada)

    def sem_rede():
        n = Tela(nav); n.local('ILHA 26'); n.ligar(); n.cai = True; n.ctx.set_offline(True); n.ler(3); n.p.wait_for_timeout(500)
        verdade(n.p.locator('.ill-rede').is_visible()); igual(n.p.get_attribute('.ill', 'data-sit'), 'indef'); verdade('Sem internet' in n.txt('.ill-livro')); n.foto('17-sem-internet-360-claro')
        n.ler(7); n.cai = False; n.p.evaluate("vib.length = 0"); n.ctx.set_offline(False); n.p.wait_for_selector('.ill-aviso:not([hidden])')
        verdade('Cem hábitos' in n.txt('.ill-aviso')); verdade(n.p.locator('.ill-rede').is_hidden()); n.fim()
    teste('sem internet: salva, avisa, e busca o tema quando ela volta', sem_rede)

    def erro_salvar():
        n = Tela(nav); n.local('ILHA 26'); n.ligar(); n.p.evaluate("IDBObjectStore.prototype.put = () => { throw new Error('disco cheio'); }; 0"); n.ler(1)
        n.p.wait_for_selector('.ill-erro:not([hidden])'); verdade('Não consegui salvar' in n.txt('.ill-erro')); igual(n.p.locator('.ill-li').count(), 1); n.fim()
    teste('erro ao salvar aparece por cima da câmera e a leitura continua', erro_salvar)

    def muitas():
        n = Tela(nav, 390, 844); n.local('ILHA 26'); n.ligar()
        n.p.evaluate("l => { l.forEach(i => falso.o.aoLer(i)); }", [isbn(1000 + i) for i in range(400)]); igual(n.p.evaluate("Ilhas.leituras(Ilhas.atual.parte.id).length"), 400)
        n.p.wait_for_function("!Ilhas.leituras(Ilhas.atual.parte.id).some(l => l.buscando)", timeout=30000)
        ms = n.p.evaluate("i => { const t = performance.now(); falso.o.aoLer(i); document.body.offsetHeight; return performance.now() - t; }", isbn(1))
        tr = n.p.evaluate("() => { const g = Ilhas.atual.grupo.partes, t = performance.now(); Ilhas.escolher(g[1].id); Ilhas.escolher(g[0].id); document.body.offsetHeight; return performance.now() - t; }")
        print('        com 400 leituras: ler %.1f ms, trocar de parte ida e volta %.1f ms' % (ms, tr))
        verdade(ms < 60, 'leitura demorou %d ms' % ms); verdade(tr < 800, 'troca demorou %d ms' % tr); verdade(n.p.locator('.ill-li').count() <= 80, 'só desenha uma parte da lista')
        for _ in range(12): n.p.evaluate("document.querySelector('.ill-rola').scrollTop = 1e6"); n.p.wait_for_timeout(60)
        igual(n.p.locator('.ill-li').count(), 401, 'rolando, a lista inteira aparece'); n.fim()
    teste('400 leituras sem travar', muitas)

    print('\n# Aparência')

    def aparencia():
        for w, h, tema in ((360, 740, 'dark'), (390, 844, 'light'), (390, 844, 'dark')):
            n = Tela(nav, w, h, tema); nome = '-%d-%s' % (w, 'escuro' if tema == 'dark' else 'claro')
            igual(n.p.evaluate(CONTRASTE), [], 'contraste no início' + nome); n.local('ILHA 26'); n.ligar(); n.foto('20-pronto' + nome)
            for i, s in ((1, 'ok'), (2, 'ok'), (3, 'fora'), (4, 'indef'), (1, 'repetido')):
                n.ler(i); n.sit(s); n.p.wait_for_timeout(250); igual(n.p.evaluate(CONTRASTE), [], 'contraste em ' + s + nome)
                n.foto('21-' + s + str(i) + nome)
            n.p.click('.ill-local'); n.foto('22-locais' + nome); igual(n.p.evaluate(CONTRASTE), [], 'contraste na escolha' + nome); n.p.keyboard.press('Escape')
            n.local('LIT. ESTRANGEIRA 26C'); n.ler(6); n.sit('fora'); n.foto('23-estante' + nome); n.p.click('.ill-parar'); n.foto('24-parada' + nome); igual(n.p.evaluate(CONTRASTE), [], 'contraste parada' + nome); n.fim()
    teste('contraste AA em cada situação, claro e escuro', aparencia)
    nav.close()

srv.shutdown()
print('\n%d testes passaram, %d falharam em %d s. Prints em %s' % (ok, falhas, time.time() - t0, PRINTS))
sys.exit(1 if falhas else 0)
