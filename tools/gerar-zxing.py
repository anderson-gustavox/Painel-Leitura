# Gera vendor/zxing-reader.js: o zxing-wasm (MIT, https://github.com/Sec-ant/zxing-wasm), leitor de
# código de barras, com o WASM embutido em base64. Nada é baixado de CDN.
# O mesmo arquivo serve de dois jeitos: como Worker (não trava o vídeo) ou como script comum (reserva).
# Uso: baixe e extraia o pacote do npm (zxing-wasm-3.1.9.tgz) e rode
#   python tools/gerar-zxing.py caminho/para/package
import base64, hashlib, json, pathlib, re, sys
pkg = pathlib.Path(sys.argv[1])
versao = json.loads((pkg / 'package.json').read_text(encoding='utf-8'))['version']
js = re.sub(r'^//# sourceMappingURL=.*$', '', (pkg / 'dist/iife/reader/index.js').read_text(encoding='utf-8'), flags=re.M).strip()
wasm = (pkg / 'dist/reader/zxing_reader.wasm').read_bytes()
# o pacote traz o resumo do WASM que combina com o JS: confere antes de juntar os dois
assert hashlib.sha256(wasm).hexdigest() in js, 'o WASM não é o que este JS espera'
assert js.startswith('var ZXingWASM=')
licenca = (pkg / 'LICENSE').read_text(encoding='utf-8').strip()
saida = f"""/*! zxing-wasm {versao} -- empacotado para o navegador por tools/gerar-zxing.py
{licenca}

Inclui o zxing-cpp (https://github.com/zxing-cpp/zxing-cpp), sob a Apache License 2.0:
https://www.apache.org/licenses/LICENSE-2.0
*/
var LeitorZXing = (function () {{
'use strict';
{js}
var WASM = "{base64.b64encode(wasm).decode()}";
// Só EAN-13; o EAN-5 do preço ao lado é ignorado.
var OPCOES = {{formats: ['EAN13'], tryHarder: true, tryRotate: true, tryInvert: false, tryDownscale: true, eanAddOnSymbol: 'Ignore', maxNumberOfSymbols: 4}};
var ETIQUETA = Object.assign({{}}, OPCOES, {{formats: ['Code128']}}); // etiqueta colada na ilha ou estante
var modulo = null;
function preparar() {{
  if (!modulo) {{
    var bin = atob(WASM), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    modulo = Promise.resolve(ZXingWASM.prepareZXingModule({{overrides: {{wasmBinary: u8.buffer}}, fireImmediately: true}}));
    modulo.then(function () {{ WASM = ''; }}, function () {{ modulo = null; }});
  }}
  return modulo;
}}
// Realça as barras de um código fora de foco (cinza + 3 x a diferença para a média 7x7). Muda a própria imagem.
function realcar(img) {{
  var w = img.width, h = img.height, d = img.data, n = w * h, g = new Float32Array(n), t = new Float32Array(n), R = 3, L = 7, x, y, i, j, s;
  for (i = 0, j = 0; i < n; i++, j += 4) g[i] = (d[j] + 2 * d[j + 1] + d[j + 2]) / 4;
  for (y = 0; y < h; y++) {{
    for (s = 0, i = y * w, x = 0; x < L; x++) s += g[i + x];
    for (x = R; x < w - R; x++) {{ t[i + x] = s / L; if (x < w - R - 1) s += g[i + x + R + 1] - g[i + x - R]; }}
  }}
  var col = new Float32Array(w);
  for (y = 0; y < L; y++) for (x = 0; x < w; x++) col[x] += t[y * w + x];
  for (y = R; y < h - R; y++) for (x = 0, i = y * w, j = i * 4; x < w; x++, i++, j += 4) {{
    if (x >= R && x < w - R) d[j] = d[j + 1] = d[j + 2] = 4 * g[i] - 3 * col[x] / L;
    if (y < h - R - 1) col[x] += t[i + (R + 1) * w] - t[i - R * w];
  }}
}}
// ImageData -> [{{texto, linhas (quantas linhas da imagem confirmaram o código), pontos: [{{x, y}} x4]}}]
async function ler(img, realce, etiqueta) {{
  await preparar();
  if (realce) realcar(img);
  return (await ZXingWASM.readBarcodes(img, etiqueta ? ETIQUETA : OPCOES)).filter(function (r) {{ return r.isValid; }}).map(function (r) {{
    var p = r.position;
    return {{texto: r.text, linhas: r.lineCount, pontos: [p.topLeft, p.topRight, p.bottomRight, p.bottomLeft]}};
  }});
}}
return {{preparar: preparar, ler: ler}};
}})();
// Dentro de um Worker: recebe {{id, dados, w, h, realce, etiqueta}} e responde {{id, r}} ou {{id, erro}}. Avisa {{pronto}} ao abrir.
if (typeof document === 'undefined' && typeof self !== 'undefined' && typeof importScripts === 'function') {{
  self.onmessage = function (e) {{
    var m = e.data;
    LeitorZXing.ler(new ImageData(new Uint8ClampedArray(m.dados), m.w, m.h), m.realce, m.etiqueta).then(
      function (r) {{ self.postMessage({{id: m.id, r: r}}); }},
      function (x) {{ self.postMessage({{id: m.id, erro: String(x)}}); }});
  }};
  LeitorZXing.preparar().then(function () {{ self.postMessage({{pronto: true}}); }}, function (x) {{ self.postMessage({{pronto: false, erro: String(x)}}); }});
}}
"""
(pathlib.Path(__file__).resolve().parent.parent / 'vendor' / 'zxing-reader.js').write_text(saida, encoding='utf-8', newline='\n')
print('ok', len(saida))
