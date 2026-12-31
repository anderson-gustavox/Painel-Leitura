# Leitura e conferência das notas de frete (CT-e), no navegador: python tests/frete_core.py [chromium|firefox]
# Só dados inventados; nenhuma consulta sai para a internet.
import functools, http.server, io, os, sys, threading, zipfile
from playwright.sync_api import sync_playwright
sys.stdout.reconfigure(encoding='utf-8')
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAV = sys.argv[1] if len(sys.argv) > 1 else 'chromium'

def dv(c):
    r = sum((ord(x) - 48) * (2 + i % 8) for i, x in enumerate(reversed(c))) % 11
    return 0 if r < 2 else 11 - r

def chave(num=1, serie=1, mod='57', cnpj='11222333000181'):
    c = '352612' + cnpj + mod + '%03d%09d' % (serie, num) + '1' + '12345678'
    return c + str(dv(c))

def cte(num=1, serie=1, mod='57', cnpj='11222333000181', ch=None, prot='135260000000001', cstat='100', tp='0', amb='1', valor='150.75', toma='<toma3><toma>3</toma></toma3>', icms='<ICMS00><CST>00</CST><vBC>150.75</vBC><pICMS>12.00</pICMS><vICMS>18.09</vICMS></ICMS00>', nct=None, chprot=None, nome='Transportes Ação', receber=None):
    ch = ch or chave(num, serie, mod, cnpj)
    p = '' if prot is None else '<protCTe versao="4.00"><infProt><tpAmb>%s</tpAmb><chCTe>%s</chCTe><nProt>%s</nProt><cStat>%s</cStat><xMotivo>Motivo da Sefaz</xMotivo></infProt></protCTe>' % (amb, chprot or ch, prot, cstat)
    return ('<?xml version="1.0" encoding="UTF-8"?><cteProc xmlns="http://www.portalfiscal.inf.br/cte" versao="4.00"><CTe><infCte Id="CTe%s" versao="4.00"><ide><cUF>35</cUF><CFOP>6353</CFOP><natOp>TRANSPORTE</natOp><mod>%s</mod><serie>%s</serie><nCT>%s</nCT><dhEmi>2026-12-10T08:00:00-03:00</dhEmi><tpAmb>%s</tpAmb><tpCTe>%s</tpCTe>%s</ide>'
      '<emit><CNPJ>%s</CNPJ><xNome>%s</xNome></emit><rem><CNPJ>22333444000105</CNPJ><xNome>Editora Exemplo</xNome></rem><dest><CNPJ>33444555000109</CNPJ><xNome>Loja Exemplo</xNome></dest>'
      '<vPrest><vTPrest>%s</vTPrest><vRec>%s</vRec></vPrest><imp><ICMS>%s</ICMS></imp><infCTeNorm><infDoc><infNFe><chave>%s</chave></infNFe></infDoc></infCTeNorm></infCte></CTe>%s</cteProc>') % (
      ch, mod, serie, num if nct is None else nct, amb, tp, toma, cnpj, nome, valor, receber or valor, icms, chave(9, 1, '55'), p)

def cancel(ch, st='135'):
    return '<procEventoCTe xmlns="http://www.portalfiscal.inf.br/cte"><eventoCTe><infEvento><chCTe>%s</chCTe><tpEvento>110111</tpEvento></infEvento></eventoCTe><retEventoCTe><infEvento><cStat>%s</cStat></infEvento></retEventoCTe></procEventoCTe>' % (ch, st)
NFE = '<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe%s"><ide><mod>55</mod><serie>1</serie><nNF>9</nNF></ide></infNFe></NFe></nfeProc>' % chave(9, 1, '55')

class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
http.server.ThreadingHTTPServer.request_queue_size = 128  # o padrão (5) recusa conexões quando a página pede todos os scripts de uma vez
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=RAIZ))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/' % srv.server_port
falhas = 0
def ok(nome, v, extra=''):
    global falhas
    falhas += not v; print(('  ok    ' if v else '  FALHA ') + nome, '' if v else extra, flush=True)
# O total fica aqui: quem importa este arquivo receberia só uma cópia do contador, sempre em zero.
def fim():
    print('\n%d falha(s) em %s' % (falhas, NAV)); sys.exit(1 if falhas else 0)

LER = """async arqs => {
  const fs = arqs.map(([n, b]) => new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], n));
  const passos = []; const r = await FreteCore.lerArquivos(fs, (a, t) => passos.push([a, t])); r.passos = passos; return r; }"""

if __name__ == '__main__':
    import base64
    with sync_playwright() as p:
        n = getattr(p, NAV).launch(); pg = n.new_page()
        pg.route('**/*', lambda r: r.continue_() if r.request.url.startswith(URL) else r.abort())
        pg.goto(URL + 'LICENCA-inexistente')  # página vazia da mesma origem: testa o miolo sem depender da tela
        for s in ('vendor/xlsx.full.min.js', 'js/comum.js', 'js/cfop-dados.js', 'js/cfop.js', 'js/nfe.js', 'js/xmls.js', 'js/frete-pdf.js', 'js/frete-core.js'): pg.add_script_tag(url=URL + s)
        def ler(*arqs): return pg.evaluate(LER, [[a, base64.b64encode(b if isinstance(b, bytes) else b.encode()).decode()] for a, b in arqs])
        um = lambda x: ler(('a.xml', x))['notas'][0]
        falhou = lambda x: [c['campo'] for c in x['checks'] if not c['ok']]

        x = um(cte(1234, 5))
        ok('nota certa fica pronta', x['situacao'] == 'pronta' and not x['motivos'], x)
        ok('lê número, série, modelo, chave e protocolo', [c['valor'] for c in x['checks']] == ['1234', '5', '57', chave(1234, 5), '135260000000001'], x['checks'])
        ok('lê valor, imposto, data e CFOP', (x['valor'], x['bc'], x['aliq'], x['icms'], x['cst'], x['data'], x['cfop']) == (150.75, 150.75, 12, 18.09, '00', '2026-12-10', '6353'), x)
        ok('tomador por código aponta para o destinatário', x['tomador']['nome'] == 'Loja Exemplo', x['tomador'])
        ok('acentos e NF-e carregada', x['emit']['nome'] == 'Transportes Ação' and x['nfes'] == [chave(9, 1, '55')], x)
        x = um(cte(toma='<toma4><toma>4</toma><CNPJ>44555666000103</CNPJ><xNome>Outro Pagador</xNome></toma4>'))
        ok('tomador "outros" vem do próprio grupo', x['tomador'] == {'nome': 'Outro Pagador', 'cnpj': '44555666000103'}, x['tomador'])
        x = um(cte(icms='<ICMSOutraUF><CST>90</CST><vBCOutraUF>100.00</vBCOutraUF><pICMSOutraUF>7.00</pICMSOutraUF><vICMSOutraUF>7.00</vICMSOutraUF></ICMSOutraUF>'))
        ok('ICMS devido a outro estado', (x['bc'], x['aliq'], x['icms']) == (100, 7, 7), x)
        x = um(cte(cnpj='12ABC34501DE35'))
        ok('CNPJ com letras na chave é aceito', x['situacao'] == 'pronta', x['motivos'])

        x = um(cte(prot=None)); ok('sem protocolo: atenção', x['situacao'] == 'atencao' and falhou(x) == ['protocolo'], x)
        x = um(cte(cstat='110')); ok('não autorizada fica fora, com o motivo da Sefaz', x['situacao'] == 'fora' and falhou(x) == ['protocolo'] and 'Motivo da Sefaz' in x['motivos'][0], x)
        c = chave(1); x = um(cte(ch=c[:-1] + str((int(c[-1]) + 1) % 10))); ok('dígito da chave errado', falhou(x) == ['chave'], x['checks'])
        x = um(cte(1, nct='2')); ok('número diferente do da chave', falhou(x) == ['num'], x['checks'])
        x = um(cte(chprot=chave(77))); ok('protocolo de outra nota', falhou(x) == ['chave'], x['checks'])
        x = um(cte(mod='67')); ok('CT-e OS (67) fica fora', x['situacao'] == 'fora' and falhou(x) == ['modelo'], x)
        x = um(NFE); ok('NF-e (55) fica fora e diz por quê', x['situacao'] == 'fora' and 'Modelo 55' in x['motivos'][0], x)
        x = um('isto não é xml'); ok('arquivo danificado fica fora', x['situacao'] == 'fora' and len(x['checks']) == 5, x)
        x = um(cte(amb='2')); ok('nota de teste fica fora', x['situacao'] == 'fora', x)
        x = um(cte(tp='1')); ok('complementar pede atenção', x['situacao'] == 'atencao' and not falhou(x), x)
        x = um(cte(tp='6')); ok('substituta do simplificado pede atenção', x['situacao'] == 'atencao' and 'substituta' in x['motivos'][0], x)
        x = um(cte(tp='5')); ok('simplificada é nota comum', x['situacao'] == 'pronta', x)
        for t in ('', '9'): x = um(cte(tp=t)); ok('tipo "%s" pede atenção' % t, x['situacao'] == 'atencao' and 'tipo da nota' in x['motivos'][0], x)
        x = um(cte(receber='100.00')); ok('valor a receber diferente do total pede atenção', x['situacao'] == 'atencao' and 'a receber' in x['motivos'][0], x)
        x = um(cte(valor='0.00')); ok('valor zerado pede atenção', x['situacao'] == 'atencao', x)

        r = ler(('sem.xml', cte(8, prot=None)), ('com.xml', cte(8)))
        ok('mesma nota com e sem protocolo: fica a completa', len(r['notas']) == 1 and r['notas'][0]['arquivo'] == 'com.xml' and r['repetidas'] == ['sem.xml'], r)
        r = ler(('c.xml', cancel(chave(20))), ('n.xml', cte(20)))
        ok('cancelamento no mesmo envio', r['notas'][0]['situacao'] == 'fora' and r['eventos'] == 1, r)
        ok('cancelamento num envio depois', pg.evaluate("""async ([a, b]) => {
            const f = t => [new File([t], 'x.xml')]; const {notas} = await FreteCore.lerArquivos(f(a)); if (notas[0].situacao !== 'pronta') return false;
            await FreteCore.lerArquivos(f(b)); FreteCore.guardar(notas); return notas[0].situacao === 'fora' && FreteCore.recuperar()[0].cancelada; }""", [cte(21), cancel(chave(21))]))
        r = ler(('c.xml', cancel(chave(22), '218')), ('n.xml', cte(22)))
        ok('cancelamento recusado pela Sefaz não conta', r['notas'][0]['situacao'] == 'pronta', r)

        sem = lambda x: x.split('?>', 1)[1]
        r = ler(('duas.xml', '<lote>' + sem(cte(30)) + sem(cte(31, prot=None)) + '</lote>'))
        ok('duas notas num XML: aparecem as duas, cada uma com o seu protocolo', [(x['num'], x['situacao']) for x in r['notas']] == [('30', 'pronta'), ('31', 'atencao')], r['notas'])
        r = ler(('ev.xml', '<lote>' + cancel(chave(32)) + cancel(chave(33)) + sem(cte(32)) + '</lote>'), ('n.xml', cte(33)))
        ok('dois cancelamentos e uma nota no mesmo XML', len(r['notas']) == 2 and r['eventos'] == 2 and all(x['cancelada'] for x in r['notas']), r)

        z = io.BytesIO()
        with zipfile.ZipFile(z, 'w', zipfile.ZIP_DEFLATED) as zz:
            for i in range(100): zz.writestr('cte/%d.xml' % i, cte(100 + i))
            zz.writestr('leia.txt', 'x')
        r = ler(('lote.zip', z.getvalue()))
        ok('100 notas num .zip', len(r['notas']) == 100 and all(x['situacao'] == 'pronta' for x in r['notas']) and r['ignorados'] and r['passos'][-1] == [100, 100], (len(r['notas']), r['ignorados'], r['passos'][-1]))
        s = pg.evaluate('n => FreteCore.resumo(n)', r['notas']); ok('soma sem erro de centavos', s['valor'] == 15075 and s['prontas'] == 100, s)
        ok('lançada continua marcada depois de limpar a lista', pg.evaluate("() => { FreteCore.marcarLanc('k', 'lancada'); FreteCore.limpar(); return FreteCore.situacaoLanc('k') === 'lancada' && FreteCore.recuperar() === null; }"))
        # guardado estragado nunca vira vazio
        r = pg.evaluate("""() => { localStorage.setItem('frete:lanc', '{"k":{"s":"lanc'); const m = FreteCore.marcarLanc('z', 'lancada');
            return [m, FreteCore.livre('k'), FreteCore.livre('z'), FreteCore.problema(), localStorage.getItem('frete:lanc')]; }""")
        ok('histórico estragado: nada fica livre nem é gravado por cima', r == [False, False, False, 'ilegivel', '{"k":{"s":"lanc'], r)
        r = pg.evaluate("""async x => { localStorage.removeItem('frete:lanc'); localStorage.setItem('frete:canceladas', '["35');
            await FreteCore.lerArquivos([new File([x], 'c.xml')]); return [FreteCore.problema(), localStorage.getItem('frete:canceladas')]; }""", cancel(chave(40)))
        ok('lista de canceladas estragada também trava', r == ['ilegivel', '["35'], r)
        n.close()
    fim()
