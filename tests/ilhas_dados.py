# Testes do salvamento de Ilhas e estantes: python tests/ilhas_dados.py
# Banco de verdade no Chromium, planilha fictícia e internet simulada.
import functools, http.server, os, sys, threading
from playwright.sync_api import sync_playwright
http.server.ThreadingHTTPServer.request_queue_size = 128  # o padrão (5) recusa arquivos com vários testes ao mesmo tempo
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=RAIZ))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/index.html#ilhas' % srv.server_port
X, Y, Z = '9786555605556', '9788535914849', '9788532530783'
MONTA = """async (locs) => { await Ilhas.pronto; const ws = XLSX.utils.aoa_to_sheet([['ID Localização','Nome Localização','Tipo Localização','ISBN','Descrição','Data da última localização'], ...locs]);
 const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Localizacoes');
 return await Ilhas.importar(new File([XLSX.write(wb, {type:'array'})], 'ficticia.xlsx')); }"""
LOCS = [['1', 'ILHA 26', 'A', int(X), 'DIARIO', ''], ['2', 'ILHA 26 SAIA', 'A', '', '', '']]
ISBNS = "Ilhas.leituras('1').map(l => l.isbn)"
modo = {'br': 200}
BASE = {}
def rota(r):
    u = r.request.url
    if '/dados/' in u: return r.fulfill(json=BASE)
    if u.startswith('http://127.0.0.1'): return r.continue_()
    cab = {'access-control-allow-origin': '*'}
    if 'brasilapi' in u: return r.fulfill(status=modo['br'], headers=cab, json={'title': 'T', 'authors': ['Ana Alves'], 'subjects': ['Filosofia']} if modo['br'] == 200 else {})
    if 'openlibrary.org/search' in u: return r.fulfill(headers=cab, json={'docs': [{'author_name': ['Ana Alves']}]})
    return r.abort()
falhas = 0
def igual(nome, a, b):
    global falhas
    falhas += a != b; print('  ok   ' + nome if a == b else '  FALHA %s: esperado %r, veio %r' % (nome, b, a))
with sync_playwright() as p:
    n = p.chromium.launch(); c = n.new_context(); c.route('**/*', rota)
    a = c.new_page(); a.goto(URL)
    igual('ISBN gravado como número não vira notação científica', (a.evaluate(MONTA, LOCS), a.evaluate("Ilhas.livros('1')[0].isbn")), ({'locs': 2, 'itens': 1, 'semLocal': 0}, X))
    b = c.new_page(); b.goto(URL); b.evaluate("Ilhas.pronto")
    a.evaluate("i => { Ilhas.escolher('1'); Ilhas.ler(i); }", X); b.evaluate("i => { Ilhas.escolher('1'); Ilhas.ler(i); }", Y)
    a.wait_for_function(ISBNS + '.length === 2'); b.wait_for_function(ISBNS + '.length === 2')
    a.wait_for_timeout(200); a.reload(); a.evaluate('Ilhas.pronto')
    igual('duas abas: nenhuma apaga a leitura da outra', a.evaluate(ISBNS), [Y, X])
    a.evaluate("i => { const volta = Ilhas.limparParte('1'); Ilhas.ler(i); volta(); }", Z); a.wait_for_timeout(200); a.reload(); a.evaluate('Ilhas.pronto')
    igual('desfazer a limpeza mantém o livro lido depois', a.evaluate(ISBNS), [Z, Y, X])
    a.evaluate("() => { const l = Ilhas.leituras('1')[1]; window.v = Ilhas.remover(l.t, l.isbn); }"); igual('remover', a.evaluate(ISBNS), [Z, X])
    a.evaluate('v()'); igual('desfazer volta para o mesmo lugar', a.evaluate(ISBNS), [Z, Y, X])
    igual('planilha nova sem a localização avisa', a.evaluate(MONTA, [['9', 'ILHA 9', 'A', '', '', '']])['semLocal'], 3)
    a.evaluate(MONTA, LOCS); igual('leituras voltam com a planilha certa', len(a.evaluate(ISBNS)), 3)
    b.close(); c.close()
    # fonte fora do ar por um momento
    modo['br'] = 429; c = n.new_context(); c.route('**/*', rota); a = c.new_page(); a.clock.install(); a.goto(URL); a.evaluate(MONTA, LOCS)
    def espera(js):
        for _ in range(40):
            a.clock.run_for(200); a.wait_for_timeout(20)
            if a.evaluate(js): return True
        return False
    a.evaluate("i => { Ilhas.escolher('1'); Ilhas.ler(i); }", X); espera("Ilhas.livros('1')[0].autor && !Ilhas.livros('1')[0].buscando")
    igual('fonte falhou: sem tema, sem acusar', a.evaluate("Ilhas.livros('1')[0].situacao"), 'indef')
    modo['br'] = 200; a.clock.fast_forward(11 * 60 * 1000); a.evaluate("Ilhas.consultarGrupo('ILHA 26')")
    igual('10 minutos depois consulta de novo', espera("Ilhas.livros('1')[0].situacao === 'ok'"), True)
    c.close()
    # planilha que já vem no app
    BASE.update({'versao': '20261204', 'nome': 'Planilha base de 04/12/2026', 'locs': [['1', 'ILHA 26', 'A']], 'itens': [[X, 'DIARIO', '1', '']]})
    c = n.new_context(); c.route('**/*', rota); a = c.new_page(); a.goto(URL); a.wait_for_function('Ilhas.grupos.length')
    igual('sem planilha: usa a base', (a.evaluate('Ilhas.arquivo'), a.evaluate("Ilhas.livros('1')[0].isbn"), a.is_visible('#ilDrop')), ('Planilha base de 04/12/2026', X, False))
    a.evaluate("i => { Ilhas.escolher('1'); Ilhas.ler(i); }", Y); a.wait_for_timeout(200)
    BASE.update({'versao': '20270105', 'nome': 'Planilha base de 05/01/2027'}); a.reload(); a.wait_for_function("Ilhas.arquivo.includes('2027')")
    igual('base mais nova entra e as leituras ficam', a.evaluate(ISBNS), [Y])
    a.evaluate(MONTA, LOCS); BASE.update({'versao': '20280101'}); a.reload(); a.evaluate('Ilhas.pronto'); a.wait_for_timeout(400)
    igual('nunca troca a planilha enviada pelo usuário', a.evaluate('Ilhas.arquivo'), 'ficticia.xlsx')
    n.close()
print('falhas:', falhas); sys.exit(falhas)
