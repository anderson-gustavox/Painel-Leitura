# Tela Entrada de frete, do envio ao Excel: python tests/frete_tela.py [chromium|firefox]
# Só dados inventados; nenhuma consulta sai para a internet.
import io, pathlib, sys, zipfile
from frete_core import *
arq = lambda nome, b: {'name': nome, 'mimeType': 'application/octet-stream', 'buffer': b if isinstance(b, bytes) else b.encode()}
with sync_playwright() as p:
    n = getattr(p, NAV).launch(); erros = []
    def abrir(url, **k):
        g = n.new_context(**k).new_page(); g.on('pageerror', lambda e: erros.append(str(e)))
        g.route('**/*', lambda r: r.continue_() if r.request.url.startswith((URL, 'file:', 'blob:', 'data:')) else r.abort())
        g.goto(url); return g
    z = io.BytesIO()
    with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED) as zz:
        for i in range(97): zz.writestr('%d.xml' % i, cte(100 + i, nome='<img src=x onerror="window.xss=1">'.replace('<', '&lt;')))
        zz.writestr('sem.xml', cte(500, prot=None)); zz.writestr('nfe.xml', NFE); zz.writestr('ruim.xml', 'nada')
    marcadas = "document.querySelectorAll('.frt-ck input:checked').length"
    g = abrir(URL + '#frete')
    g.set_input_files('#frFile', arq('lote.zip', z.getvalue())); g.wait_for_selector('#frOut:not([hidden])')
    ok('100 notas do .zip na lista', g.locator('.frt-n').count() == 100, g.locator('.frt-n').count())
    ok('a frase responde se leu tudo', g.text_content('#frFrase').replace('\xa0', ' ') == '97 de 100 notas lidas por completo. 1 precisa da sua atenção. 2 ficaram de fora.', g.text_content('#frFrase'))
    ok('só as prontas vêm marcadas', g.evaluate(marcadas) == 97, g.evaluate(marcadas))
    ok('nota de fora não pode ser marcada', g.locator('.frt-n.fora input:disabled').count() == 2)
    g.set_input_files('#frFile', arq('com.xml', cte(500))); g.wait_for_function("document.querySelectorAll('.frt-n.atencao').length === 0")
    ok('a versão completa troca a incompleta', g.locator('.frt-n').count() == 100 and g.evaluate(marcadas) == 98, g.evaluate(marcadas))
    g.evaluate("id => { FreteCore.marcarLanc(id, 'lancada'); document.dispatchEvent(new CustomEvent('frete:lanc')); }", chave(100))
    ok('lançada sai da seleção', g.evaluate(marcadas) == 97, g.evaluate(marcadas))
    g.reload(); g.wait_for_selector('.frt-n', state='attached')
    ok('a lista e as marcas voltam depois do F5', g.locator('.frt-n').count() == 100 and g.evaluate(marcadas) == 97, g.evaluate(marcadas))
    ok('texto do XML não vira HTML', g.evaluate('window.xss') is None)
    with g.expect_download() as d: g.click('#frExp')
    ok('exporta o Excel', d.value.suggested_filename == 'notas-de-frete.xlsx')
    for larg in (1366, 800, 390, 360):
        g.set_viewport_size({'width': larg, 'height': 800})
        ok('sem rolagem lateral em %d px' % larg, g.evaluate('document.documentElement.scrollWidth <= innerWidth'))
    g = abrir(pathlib.Path(RAIZ, 'index.html').as_uri() + '#frete')
    g.set_input_files('#frFile', arq('a.xml', cte(1))); g.wait_for_selector('.frt-n')
    ok('funciona abrindo o index.html direto do computador', g.locator('.frt-n.pronta').count() == 1)
    ok('nenhum erro na página', not erros, erros)
    n.close()
print('\n%d falha(s) em %s' % (falhas, NAV)); sys.exit(1 if falhas else 0)
