# Erros de lógica achados na revisão de 26/12/2026, no navegador: python tests/logica_navegador.py [pasta do site]
# Só dados inventados; nenhuma consulta sai para a internet.
import functools, http.server, io, json, os, sys, threading, zipfile
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
http.server.ThreadingHTTPServer.request_queue_size = 128
RAIZ = sys.argv[1] if len(sys.argv) > 1 else os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=RAIZ))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/' % srv.server_port
falhas = 0; XSS = '<img src=x onerror="window.xss=1">'
def ok(nome, v, extra=''):
    global falhas
    falhas += not v; print(('  ok   ' if v else '  FALHA ') + nome, '' if v else extra, flush=True)

def nfe(itens, num='1', cnpj='11111111000111', vNF=None, enc='UTF-8', chave='', fant='Editora Teste', cfop='5102'):
    # itens: (isbn, nome, qtd, unit, desc)
    esc = lambda s: s.replace('&', '&amp;').replace('<', '&lt;')
    vp = sum(q * u for _, _, q, u, _ in itens); vd = sum(d for *_, d in itens)
    det = ''.join('<det nItem="%d"><prod><cProd>%s</cProd><cEAN>%s</cEAN><xProd>%s</xProd><CFOP>%s</CFOP><qCom>%s</qCom><vUnCom>%s</vUnCom><vProd>%.2f</vProd>%s</prod></det>' %
        (n + 1, i, i, esc(t), cfop, q, u, q * u, '<vDesc>%.2f</vDesc>' % d if d else '') for n, (i, t, q, u, d) in enumerate(itens))
    s = '<?xml version="1.0" encoding="%s"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe%s"><ide><natOp>VENDA</natOp><serie>1</serie><nNF>%s</nNF><dhEmi>2026-12-01T10:00:00-03:00</dhEmi></ide><emit><CNPJ>%s</CNPJ><xNome>%s</xNome></emit>%s<total><ICMSTot><vProd>%.2f</vProd><vNF>%.2f</vNF></ICMSTot></total></infNFe></NFe></nfeProc>' % (enc, chave, num, cnpj, esc(fant), det, vp, vp - vd if vNF is None else vNF)
    return s.encode('latin-1' if enc != 'UTF-8' else 'utf-8')
arq = lambda nome, b: {'name': nome, 'mimeType': 'application/octet-stream', 'buffer': b}
A, B, C = '9788535914849', '9788532530783', '9788573265835'

with sync_playwright() as p:
    n = p.chromium.launch(args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'])
    erros = []
    def novo(hash='', **k):
        c = n.new_context(permissions=['camera'], **k)
        c.route('**/*', lambda r: r.continue_() if r.request.url.startswith((URL, 'blob:', 'data:')) else r.abort())
        return c, pagina(c, hash)
    def pagina(c, hash=''):
        g = c.new_page(); g.on('pageerror', lambda e: erros.append(str(e))); g.goto(URL + hash); g.wait_for_function("typeof route === 'function'"); return g
    def xlsx(g, linhas, abas=None):
        return bytes(g.evaluate("abas => { const w = XLSX.utils.book_new(); abas.forEach(([n, l]) => XLSX.utils.book_append_sheet(w, XLSX.utils.aoa_to_sheet(l), n)); return [...new Uint8Array(XLSX.write(w, {type: 'array', bookType: 'xlsx'}))]; }", abas or [['Dados', linhas]]))
    def bipar(g, cod): g.fill('#cscan', cod); g.press('#cscan', 'Enter')
    fisico = lambda g: g.eval_on_selector_all('#crows input.fi', 'e => e.map(x => x.value)')
    def grupo(t): print('# ' + t, flush=True)

    grupo('Análise por XML')
    c, g = novo()
    g.set_input_files('#file', arq('a.xml', nfe([(A, 'Ficção e ação', 1, 50, 0)], enc='ISO-8859-1'))); g.wait_for_selector('#anal h3', state='attached')
    ok('nota em ISO-8859-1 mantém os acentos', g.text_content('#anal h3') == 'Ficção e ação', g.text_content('#anal h3'))
    itens = [(A, 'Livro %d' % i, 1, round(1.0 + i * .1, 2), 0) for i in range(1, 900)]
    g.set_input_files('#file', arq('a.xml', nfe(itens))); g.wait_for_function("document.querySelectorAll('#rows tr').length > 800")
    g.evaluate("() => { r90.checked = true; mult.value = 1; pct.value = 0; r90.dispatchEvent(new Event('input')); }")
    r = g.evaluate("[...document.querySelectorAll('#rows input.pv')].map(x => +x.value)")
    esp = [(lambda k: (k // 100) * 100 + 90 if k % 100 <= 90 else (k // 100) * 100 + 190)(round(i[3] * 100)) / 100 for i in itens]
    g.evaluate("() => { mult.value = 1.1; mult.dispatchEvent(new Event('input')); }")
    r2 = g.evaluate("[...document.querySelectorAll('#rows input.pv')].map(x => +x.value)")
    def e90(cent): return ((cent // 100) * 100 + (90 if cent % 100 <= 90 else 190)) / 100
    esp2 = [e90(-(-round(i[3] * 100) * 11 // 10)) for i in itens]
    ruins = [(i[3], a, b) for i, a, b in zip(itens, r2, esp2) if abs(a - b) > .001]
    ok('arredondar para ,90 não pula R$ 1,00 quando já termina em ,90', r == esp and not ruins, (len(ruins), ruins[:4]))
    g.set_input_files('#file', arq('a.xml', nfe([(A, 'Com desconto', 1, 100, 50), (B, 'Sem desconto', 1, 100, 0)]))); g.wait_for_function("document.querySelectorAll('#rows tr').length === 2")
    ok('item sem desconto não herda o desconto dado a outro item', g.evaluate("[...document.querySelectorAll('#rows tr')].map(t => t.children[7].textContent.replace(/\\s/g, ' '))") == ['R$ 50,00', 'R$ 100,00'], g.evaluate("[...document.querySelectorAll('#rows tr')].map(t => t.children[7].textContent)"))
    g.set_input_files('#file', arq('a.xml', nfe([(A, XSS, 1, 10, 0)], fant=XSS))); g.wait_for_timeout(200)

    grupo('Lote')
    g.click('#mLote')
    ev = b'<procEventoNFe xmlns="http://www.portalfiscal.inf.br/nfe"><evento><infEvento><chNFe>' + b'1' * 44 + b'</chNFe><tpEvento>110111</tpEvento></infEvento></evento></procEventoNFe>'
    z = io.BytesIO()
    with zipfile.ZipFile(z, 'w') as f:
        f.writestr('n1.xml', nfe([(A, 'Livro A', 2, 10, 0)], num='1', chave='1' * 44)); f.writestr('n2.xml', nfe([(B, 'Livro B', 3, 10, 0)], num='2', chave='2' * 44)); f.writestr('ev.xml', ev)
    g.set_input_files('#lfile', arq('n.zip', z.getvalue())); g.wait_for_selector('.lrow', state='attached')
    ok('nota com evento de cancelamento no mesmo arquivo aparece como Cancelada', g.locator('.lrow .nb.cancelada').count() == 1, g.locator('.lrow .nb.cancelada').count())
    g.set_input_files('#ffile', arq('f.xlsx', xlsx(g, [['Código', 'Descrição', 'Código de Barras', 'Ranking'], [111111, 'Livro B', int(B), 1]]))); g.wait_for_selector('#fres:not([hidden])')
    ok('lista de faltas usa a coluna do código de barras, não a do código interno', '1 de 1' in g.text_content('#fres-sub'), g.text_content('#fres-sub')[:60])
    c.close()

    grupo('Conferência de nota')
    c, g = novo('#conferencia')
    g.set_input_files('#cfile', arq('a.xml', nfe([(A, 'Ação', 2, 10, 0), (B, 'Outro', 1, 10, 0)], num='77', enc='ISO-8859-1'))); g.wait_for_selector('#crows tr')
    ok('acentos na conferência', 'Ação' in g.text_content('#crows'), g.text_content('#crows')[:40])
    bipar(g, A); ok('leitura conta', fisico(g) == ['1', '0'], fisico(g))
    g.set_input_files('#cfile', arq('b.xml', nfe([(A, 'Ação', 2, 10, 0)], num='77', cnpj='22222222000122'))); g.wait_for_function("document.querySelectorAll('#crows tr').length === 1")
    ok('nota de mesmo número de outro fornecedor começa zerada', fisico(g) == ['0'], fisico(g))
    g.set_input_files('#cfile', arq('a.xml', nfe([(A, 'Ação', 2, 10, 0), (B, 'Outro', 1, 10, 0)], num='77'))); g.wait_for_function("document.querySelectorAll('#crows tr').length === 2")
    ok('e a primeira nota continua de onde parou', fisico(g) == ['1', '0'], fisico(g))
    g.evaluate("([a]) => localStorage.setItem('conf:88', JSON.stringify({f: {[a]: 2}, x: {}, h: []}))", [A])
    g.set_input_files('#cfile', arq('v.xml', nfe([(A, 'Ação', 3, 10, 0)], num='88'))); g.wait_for_function("document.getElementById('cNum').textContent === '88'")
    ok('conferência salva antes da mudança ainda é encontrada', fisico(g) == ['2'], fisico(g))
    g.evaluate("([a]) => localStorage.setItem('conf:89', JSON.stringify({f: {[a]: 2}, x: {}, h: []}))", [C])
    g.set_input_files('#cfile', arq('v.xml', nfe([(A, 'Ação', 3, 10, 0)], num='89'))); g.wait_for_function("document.getElementById('cNum').textContent === '89'")
    ok('conferência antiga de outra nota não é misturada', fisico(g) == ['0'], fisico(g))
    nota91 = arq('d.xml', nfe([(A, 'Ação', 3, 10, 0)], num='91'))
    g2 = pagina(c, '#conferencia')
    for q in (g, g2): q.set_input_files('#cfile', nota91); q.wait_for_function("document.getElementById('cNum').textContent === '91'")
    bipar(g, A); g2.wait_for_timeout(300); bipar(g2, C); g.wait_for_timeout(300); bipar(g, A); g2.wait_for_timeout(300)
    g2.reload(); g2.set_input_files('#cfile', nota91); g2.wait_for_selector('#crows tr')
    ok('duas abas na mesma nota: nenhuma leitura se perde', fisico(g2) == ['2'] and C in g2.text_content('#cextra'), (fisico(g2), g2.text_content('#cextra')))
    g2.close()
    ENCHER = "() => { const v = 'x'.repeat(2000); let i = 0; try { for (;; i++) localStorage.setItem('livro:info4:' + i, JSON.stringify({t: i, ok: true, v})); } catch (e) {} try { for (;; i++) localStorage.setItem('livro:capa:' + i, '{}'); } catch (e) {} return i; }"
    nota90 = arq('q.xml', nfe([(A, 'Ação', 3, 10, 0)], num='90'))
    g.set_input_files('#cfile', nota90); g.wait_for_function("document.getElementById('cNum').textContent === '90'"); g.evaluate(ENCHER)
    bipar(g, A); bipar(g, A); g.reload(); g.set_input_files('#cfile', nota90); g.wait_for_selector('#crows tr')
    ok('navegador cheio de capas guardadas: a conferência continua sendo salva', fisico(g) == ['2'], fisico(g))
    c.close()

    grupo('Pedidos')
    c, g = novo('#pedidos')
    CAB = ['# de venta', 'Estado', 'Unidades', 'SKU', 'Título de la publicación', 'Comprador', 'Forma de entrega', 'Identificador de envío', 'Número de seguimiento']
    lin = lambda venda, env, sku=A, st='Etiqueta impresa', comp='Fulano': [venda, st, 1, sku, 'Livro', comp, 'Correo', env, '']
    g.set_input_files('#pdXls', arq('ml.xlsx', xlsx(g, [CAB, lin(2000009876543210, 45678901234567, int(A))]))); g.wait_for_selector('#pdMain:not([hidden])')
    ok('números gravados como número não viram 9,78E+12', A in g.text_content('#pdLista') + g.evaluate("localStorage.getItem('ml-conferencia-v1')"), g.evaluate("JSON.stringify(JSON.parse(localStorage.getItem('ml-conferencia-v1')).pk[0]).slice(0, 160)"))
    g.fill('#pdCod', '45678901234567'); g.press('#pdCod', 'Enter')
    ok('e a etiqueta é encontrada', g.text_content('#pdOk') == '1', g.text_content('#pdRes')[:60])
    a1, a2 = [arq('ml%d.xlsx' % i, xlsx(g, [CAB] + [lin('20000%d%07d' % (i, k), '4%d%08d' % (i, k)) for k in range(3)])) for i in (1, 2)]
    g.set_input_files('#pdXls', [a1, a2]); g.wait_for_function("pdRes.textContent.includes('Carregado')")
    ok('dois relatórios da mesma plataforma juntos: entram os pacotes dos dois', g.text_content('#pdTot') == '6', g.text_content('#pdTot'))
    g.set_input_files('#pdXls', a1); g.wait_for_function("pdRes.textContent.includes('3 pacotes')"); g.wait_for_timeout(100)
    ok('relatório novo sozinho continua substituindo o anterior', g.text_content('#pdTot') == '3', g.text_content('#pdTot'))
    g2 = pagina(c, '#pedidos')
    for q, k in ((g, 0), (g2, 1)): q.fill('#pdCod', '41%08d' % k); q.press('#pdCod', 'Enter'); q.wait_for_timeout(300)
    g.reload(); ok('duas abas: os pacotes conferidos nas duas ficam salvos', g.text_content('#pdOk') == '2', g.text_content('#pdOk'))
    g2.close(); g.evaluate(ENCHER); g.fill('#pdCod', '4100000002'); g.press('#pdCod', 'Enter')
    g.evaluate("() => { const v = 'y'.repeat(20000); try { for (let i = 0; i < 400; i++) localStorage.setItem('livro:x:' + i, v); } catch (e) {} }")
    g.set_input_files('#pdXls', [arq('g.xlsx', xlsx(g, [CAB] + [lin('30000%08d' % k, '5%09d' % k, comp='Cliente ' + 'a' * 60) for k in range(600)]))]); g.wait_for_function("pdRes.textContent.includes('600 pacotes')"); g.reload()
    ok('navegador cheio: os pedidos continuam sendo salvos', g.text_content('#pdTot') == '600', g.text_content('#pdTot'))
    g.evaluate("location.hash = '#pedidos'"); g.click('#pdLiveBtn'); g.wait_for_selector('#pdLive:not([hidden])'); g.evaluate("window.tr = pdVid.srcObject.getTracks()[0]; location.hash = '#estoque'"); g.wait_for_timeout(300)
    ok('sair da tela desliga a câmera', g.evaluate("tr.readyState") == 'ended', g.evaluate("tr.readyState"))
    g.evaluate("location.hash = '#pedidos'"); g.wait_for_timeout(100)
    g.set_input_files('#pdXls', arq('x.xlsx', xlsx(g, [CAB, [XSS, XSS, 1, XSS, XSS, XSS, XSS, XSS, XSS]]))); g.wait_for_timeout(300); xs = g.evaluate('window.xss')
    ok('texto da planilha de pedidos não vira código', not xs)
    c.close()

    grupo('Capas')
    c, g = novo()
    g.evaluate("i => Promise.all([Livros.capa(i), Livros.info(i)])", A)
    ok('falha de conexão não fica guardada como "não achei" por 7 dias', g.evaluate("i => localStorage.getItem('livro:capa:' + i) === null && localStorage.getItem('livro:info4:' + i) === null", A), g.evaluate("Object.keys(localStorage)"))
    c.close()

    grupo('Metas: backup')
    c, g = novo('#metas'); g.wait_for_timeout(300)
    g.evaluate("MetasDB.gravar([{t: 'metas', put: {k: 'm', valor: 1}}, {t: 'vendas_loja', put: {k: '2026-12-01', data: '2026-12-01', valor: 100}}])")
    for nome, dados in (('tabela que não é lista', {'metas': [{'k': 'z'}], 'vendas_loja': {'a': 1}}), ('chave inválida', {'metas': [{'k': True}]})):
        r = g.evaluate("async d => { let e = ''; try { await MetasDB.restaurarBackup({formato: 'painel-metas', versao: 1, dados: d}); } catch (x) { e = 'erro'; } return [e, (await MetasDB.todos('metas')).length, (await MetasDB.todos('vendas_loja')).length]; }", dados)
        ok('backup estragado (%s): dá erro e não apaga nada' % nome, r == ['erro', 1, 1], r)
    c.close()

    grupo('Arquivos vazios ou trocados em todas as telas')
    c, g = novo()
    for h, inp in (('', '#file'), ('', '#lfile'), ('#conferencia', '#cfile'), ('#pedidos', '#pdXls'), ('#estoque', '#efile'), ('#metas', '#mtFile'), ('#ilhas', '#ilFile')):
        if not g.locator(inp).count(): print('  --   sem', inp); continue
        g.evaluate("h => { location.hash = h; }", h)
        for nome, b in (('vazio.xlsx', b''), ('lixo.xlsx', b'PK\x03\x04' + b'\x00' * 50), ('texto.xml', 'olá'.encode())): g.set_input_files(inp, arq(nome, b)); g.wait_for_timeout(120)
    ok('nenhum erro solto no navegador', not erros, erros[:4])
    ok('nenhum texto de arquivo virou código', not xs)
    c.close(); n.close()
print('%d falha(s)' % falhas); sys.exit(1 if falhas else 0)
