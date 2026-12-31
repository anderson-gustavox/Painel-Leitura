# Notas de frete em PDF (DACTE), sozinhas e junto com XML: python tests/frete_pdf.py [chromium|firefox]
# Só dados inventados; nenhuma consulta sai para a internet.
import base64, sys
sys.dont_write_bytecode = True
from frete_core import *

def pdf(*pags):
    # PDF mínimo: cada página é uma lista de (x, y, texto)
    esc = lambda s: s.encode('cp1252').replace(b'\\', b'\\\\').replace(b'(', b'\\(').replace(b')', b'\\)')
    objs = [b'<</Type/Catalog/Pages 2 0 R>>', b'<</Type/Pages/Count %d/Kids[%s]>>' % (len(pags), b' '.join(b'%d 0 R' % (4 + 2 * i) for i in range(len(pags)))),
            b'<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>']
    for i, pg in enumerate(pags):
        c = b''.join(b'BT /F1 6 Tf %d %d Td (%s) Tj ET\n' % (x, y, esc(s)) for x, y, s in pg)
        objs += [b'<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents %d 0 R>>' % (5 + 2 * i), b'<</Length %d>>stream\n%s\nendstream' % (len(c), c)]
    b, pos = b'%PDF-1.4\n', []
    for i, o in enumerate(objs): pos.append(len(b)); b += b'%d 0 obj\n%s\nendobj\n' % (i + 1, o)
    x = len(b)
    return b + b'xref\n0 %d\n0000000000 65535 f \n' % (len(objs) + 1) + b''.join(b'%010d 00000 n \n' % k for k in pos) + b'trailer<</Size %d/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF' % (len(objs) + 1, x)

def dacte(num=1, serie=1, mod='57', prot='135260000000001', tipo='Normal', total='1.150,75', receber=None, nct=None, extra=()):
    ch = chave(num, serie, mod); quatro = ' '.join(ch[i:i + 4] for i in range(0, 44, 4))
    t = [(311, 758, 'DACTE'), (47, 731, 'Transportes Ação'), (65, 719, 'Rua Um,200'), (13, 690, 'CNPJ/CPF: 11.222.333/0001-81'), (25, 664, 'TIPO DO CTE'), (38, 656, tipo),
      (198, 729, 'MODELO'), (209, 719, mod), (231, 729, 'SÉRIE'), (241, 719, str(serie)), (260, 729, 'NÚMERO'), (266, 719, str(nct or num)), (316, 729, 'DATA E HORA DE EMISSÃO'), (325, 719, '10/12/2026 08:00:00'),
      (197, 666, 'CHAVE DE ACESSO'), (240, 656, quatro), (197, 616, 'PROTOCOLO DE AUTORIZAÇÃO DE USO'), (4, 614, 'CFOP - NATUREZA DA PRESTAÇÃO'), (4, 605, '6353 - TRANSPORTE'),
      (4, 569, 'REMETENTE'), (50, 568, 'Editora Exemplo'), (4, 535, 'CNPJ/CPF'), (50, 534, '22.333.444/0001-05'), (299, 569, 'DESTINATÁRIO'), (354, 568, 'Loja Exemplo'), (300, 535, 'CNPJ/CPF'), (354, 534, '123.456.789-09'),
      (4, 462, 'TOMADOR DO SERVIÇO'), (86, 461, 'Loja Pagadora'), (353, 462, 'MUNICÍPIO'), (4, 445, 'CNPJ/CPF'), (41, 444, '33.444.555/0001-09'),
      (474, 433, 'VALOR TOTAL DA CARGA'), (474, 424, '24,99'), (506, 373, 'VALOR TOTAL DO SERVIÇO'), (538, 358, total), (518, 342, 'VALOR A RECEBER'), (538, 327, receber or total),
      (4, 305, 'SITUAÇÃO TRIBUTÁRIA'), (4, 292, '00 - Tributação normal ICMS'), (157, 305, 'BASE DE CALCULO'), (157, 292, total), (245, 305, 'ALÍQ ICMS'), (245, 292, '12,00'), (333, 305, 'VALOR ICMS'), (333, 292, '138,09'),
      (4, 258, 'NF-e'), (45, 258, chave(9, 1, '55'))]
    if prot: t.append((267, 602, prot + ' - 10/12/2026 08:00:09'))
    return t + list(extra)

if __name__ == '__main__':
    with sync_playwright() as p:
        n = getattr(p, NAV).launch(); erros = []
        def abrir(url):
            g = n.new_context().new_page(); g.on('pageerror', lambda e: erros.append(str(e)))
            g.route('**/*', lambda r: r.continue_() if r.request.url.startswith((URL, 'file:', 'blob:', 'data:')) else r.abort())
            g.goto(url); return g
        g = abrir(URL + '#frete')
        def ler(*arqs): return g.evaluate(LER, [[a, base64.b64encode(b if isinstance(b, bytes) else b.encode()).decode()] for a, b in arqs])
        um = lambda b: ler(('a.pdf', b))['notas'][0]
        falhou = lambda x: [c['campo'] for c in x['checks'] if not c['ok']]
        ok('o leitor de PDF não é carregado à toa', g.evaluate("typeof LeitorPdf") == 'undefined')

        x = um(pdf(dacte(1234, 5)))
        ok('PDF certo fica pronto', x['situacao'] == 'pronta', x)
        ok('lê os cinco pontos principais', [c['valor'] for c in x['checks']] == ['1234', '5', '57', chave(1234, 5), '135260000000001'], x['checks'])
        ok('lê valores, data e CFOP', (x['valor'], x['bc'], x['aliq'], x['icms'], x['cst'], x['data'], x['cfop'], x['natOp']) == (1150.75, 1150.75, 12, 138.09, '00', '2026-12-10', '6353', 'TRANSPORTE'), x)
        ok('lê as partes', [x[k] for k in ('emit', 'tomador', 'remet', 'dest')] == [{'nome': 'Transportes Ação', 'cnpj': '11222333000181'}, {'nome': 'Loja Pagadora', 'cnpj': '33444555000109'}, {'nome': 'Editora Exemplo', 'cnpj': '22333444000105'}, {'nome': 'Loja Exemplo', 'cnpj': '12345678909'}], x)
        ok('lê a NF-e transportada', x['nfes'] == [chave(9, 1, '55')], x['nfes'])
        x = um(pdf(dacte(prot=None))); ok('sem protocolo: atenção', x['situacao'] == 'atencao' and falhou(x) == ['protocolo'], x)
        x = um(pdf(dacte(1, nct=2))); ok('número diferente do da chave: atenção', falhou(x) == ['num'], x['checks'])
        x = um(pdf(dacte(tipo='Complemento de Valores', extra=[(4, 402, 'CHAVE DO CT-E COMPLEMENTADO'), (4, 394, chave(77))])))
        ok('complementar: chave dela, não a da original, e pede atenção', x['chave'] == chave(1) and x['situacao'] == 'atencao' and not falhou(x), x)
        x = um(pdf(dacte(receber='1.000,00'))); ok('total diferente do valor a receber: atenção', x['situacao'] == 'atencao', x)
        x = um(pdf(dacte(extra=[(200, 400, 'CANCELADO')]))); ok('PDF de nota cancelada fica fora', x['situacao'] == 'fora', x)
        x = um(pdf([])); ok('PDF que é só imagem é avisado', x['situacao'] == 'fora' and 'imagem' in x['motivos'][0], x)
        x = um(pdf([(50, 700, 'Boleto bancário')])); ok('outro PDF fica fora', x['situacao'] == 'fora' and 'não é uma nota de frete' in x['motivos'][0], x)
        x = um(b'%PDF-1.4 quebrado'); ok('PDF danificado fica fora', x['situacao'] == 'fora' and 'danificado' in x['motivos'][0], x)
        r = ler(('varias.pdf', pdf(dacte(1), [(4, 700, 'continuação'), (45, 258, chave(8, 1, '55'))], dacte(2))))
        ok('várias notas num PDF só, uma delas com duas páginas', [(x['num'], len(x['nfes'])) for x in r['notas']] == [('1', 2), ('2', 1)], r['notas'])

        r = ler(('a.pdf', pdf(dacte(5))), ('a.xml', cte(5)))
        ok('PDF e XML da mesma nota: vale o XML', len(r['notas']) == 1 and r['notas'][0]['arquivo'] == 'a.xml' and r['repetidas'] == ['a.pdf'], r)
        r = ler(('a.xml', cte(5, prot=None)), ('a.pdf', pdf(dacte(5))))
        ok('XML sem protocolo e PDF completo: vale o PDF', r['notas'][0]['arquivo'] == 'a.pdf', r)

        for nome, x in (('negada', cte(6, cstat='110')), ('de teste, sem protocolo', cte(6, amb='2', prot=None))):
            for ordem in (1, -1):
                r = ler(*[('a.xml', x), ('a.pdf', pdf(dacte(6)))][::ordem])
                ok('XML de nota %s vale mais que o PDF' % nome, len(r['notas']) == 1 and r['notas'][0]['situacao'] == 'fora', r)
        semchave = [t for t in dacte(8) if not t[2].startswith(chave(8)[:4] + ' ')]
        r = ler(('v.pdf', pdf(dacte(7), semchave, dacte(9))))
        ok('nota sem chave legível no meio do PDF aparece como atenção', [(x['num'], x['situacao']) for x in r['notas']] == [('7', 'pronta'), ('8', 'atencao'), ('9', 'pronta')], r['notas'])
        r = ler(('v.pdf', pdf(dacte(7), [t for t in dacte(7) if not t[2].startswith(chave(7)[:4] + ' ')])))
        ok('segunda página com o cabeçalho repetido não vira outra nota', len(r['notas']) == 1, r['notas'])

        # na tela
        arq = lambda nome, b: {'name': nome, 'mimeType': 'application/octet-stream', 'buffer': b if isinstance(b, bytes) else b.encode()}
        marcada = "document.querySelector('.frt-ck input').checked"
        g.set_input_files('#frFile', [arq('5.pdf', pdf(dacte(5)))]); g.wait_for_selector('.frt-n.pronta')
        g.click('.frt-ck input'); g.set_input_files('#frFile', arq('5.xml', cte(5))); g.wait_for_function("FreteCore.recuperar()[0].arquivo === '5.xml'")
        ok('o XML entra no lugar do PDF sem mexer na marca', not g.evaluate(marcada) and g.locator('.frt-n').count() == 1)
        import pathlib
        g = abrir(pathlib.Path(RAIZ, 'index.html').as_uri() + '#frete')
        g.set_input_files('#frFile', arq('1.pdf', pdf(dacte(1)))); g.wait_for_selector('.frt-n')
        ok('lê PDF com o index.html aberto direto do computador', g.locator('.frt-n.pronta').count() == 1)
        ok('nenhum erro na página', not erros, erros)
        n.close()
    fim()
