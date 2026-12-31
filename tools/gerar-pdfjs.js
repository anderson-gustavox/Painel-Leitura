// Gera vendor/pdf-leitor.js: o pdf.js da Mozilla (Apache-2.0, https://github.com/mozilla/pdf.js) num script comum,
// para funcionar também com a página aberta direto do computador (file:// não carrega módulos nem Workers).
// Uso, numa pasta fora do projeto: npm i pdfjs-dist@6.5.438 esbuild@0.28.2 e depois
//   node tools/gerar-pdfjs.js caminho/da/pasta
'use strict';
const path = require('path'), fs = require('fs');
const pasta = path.resolve(process.argv[2]), mod = path.join(pasta, 'node_modules');
const {version} = JSON.parse(fs.readFileSync(path.join(mod, 'pdfjs-dist/package.json'), 'utf8'));
const saida = path.join(__dirname, '..', 'vendor', 'pdf-leitor.js');
require(path.join(mod, 'esbuild')).buildSync({
  // globalThis.pdfjsWorker faz o pdf.js ler na própria página, sem procurar o arquivo do Worker
  stdin: {resolveDir: pasta, contents: `import * as w from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs'; globalThis.pdfjsWorker = w; export {getDocument} from 'pdfjs-dist/legacy/build/pdf.min.mjs';`},
  bundle: true, minify: true, format: 'iife', globalName: 'LeitorPdf', platform: 'browser', target: ['chrome110', 'firefox115', 'safari16'], charset: 'ascii',
  define: {'import.meta.url': '""'}, external: ['node:*', 'fs', 'module', 'url'], legalComments: 'none', outfile: saida,
  banner: {js: `/*! pdf.js ${version} (Mozilla Foundation, Apache License 2.0: https://www.apache.org/licenses/LICENSE-2.0), empacotado por tools/gerar-pdfjs.js */`}
});
console.log('ok', version, fs.statSync(saida).size);
