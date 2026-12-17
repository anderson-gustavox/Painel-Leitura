# Gera vendor/unrar.js: o node-unrar-js (MIT, https://github.com/YuJianrong/node-unrar.js)
# empacotado num script comum, com o WASM embutido em base64. Assim o RAR abre no navegador
# sem servidor e também com o index.html aberto por dois cliques (file://).
# Uso: baixe e extraia o pacote do npm (node-unrar-js-2.0.2.tgz) e rode
#   python tools/gerar-unrar.py caminho/para/package
import base64, pathlib, re, sys, json
pkg = pathlib.Path(sys.argv[1]); esm = pkg / 'esm' / 'js'
versao = json.loads((pkg / 'package.json').read_text(encoding='utf-8'))['version']
ler = lambda n: re.sub(r'^//# sourceMappingURL=.*$', '', (esm / n).read_text(encoding='utf-8'), flags=re.M)
sem_mod = lambda s: re.sub(r'^export (class|function|async function)', r'\1', re.sub(r'^import .*$', '', s, flags=re.M), flags=re.M)
unrar = ler('unrar.js').replace('export default Module;', 'var unrarFactory = Module;')
assert 'unrarFactory' in unrar
wasm = base64.b64encode((esm / 'unrar.wasm').read_bytes()).decode()
licenca = (pkg / 'LICENSE.md').read_text(encoding='utf-8').strip()
saida = f"""/*! node-unrar-js {versao} -- empacotado para o navegador por tools/gerar-unrar.py
{licenca}
*/
var Unrar = (function () {{
'use strict';
{unrar}
{sem_mod(ler('Extractor.js'))}
{sem_mod(ler('ExtractorData.helper.js'))}
{sem_mod(ler('ExtractorData.js'))}
var WASM = "{wasm}";
var modulo = null;
// Extrai todos os arquivos do RAR: [{{nome, dados: Uint8Array}}]
async function extrair(dados) {{
  if (!modulo) {{
    var bin = atob(WASM), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    modulo = await unrarFactory({{wasmBinary: u8}});
  }}
  var ex = new ExtractorData(modulo, dados, '');
  modulo.extractor = ex;
  var saida = [];
  for (var f of ex.extract().files) if (!f.fileHeader.flags.directory) saida.push({{nome: f.fileHeader.name, dados: f.extraction}});
  return saida;
}}
return {{extrair: extrair}};
}})();
"""
(pathlib.Path(__file__).resolve().parent.parent / 'vendor' / 'unrar.js').write_text(saida, encoding='utf-8', newline='\n')
print('ok', len(saida))
