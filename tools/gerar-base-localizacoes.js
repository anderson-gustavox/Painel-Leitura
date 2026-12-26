'use strict';
// Gera dados/localizacoes-base.json, a planilha de localizações que já vem no app.
// Uso: node tools/gerar-base-localizacoes.js caminho/localizacoes_AAAAMMDDHHMMSS.xlsx
// ATENÇÃO: o site é público, então o conteúdo deste arquivo também fica público.
const fs = require('fs'), path = require('path');
const XLSX = require('../vendor/xlsx.full.min.js'), C = require('../js/ilhas-core.js');
const arq = process.argv[2], m = path.basename(arq || '').match(/_(\d{4})(\d\d)(\d\d)/);
if (!m) { console.error('Informe a planilha localizacoes_AAAAMMDDHHMMSS.xlsx'); process.exit(1); }
const wb = XLSX.read(fs.readFileSync(arq), {type: 'buffer'});
const r = C.lerLocalizacoes(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {header: 1, raw: false, defval: ''}));
if (r.erro) { console.error(r.erro); process.exit(1); }
const base = {versao: m[1] + m[2] + m[3], nome: `Planilha base de ${m[3]}/${m[2]}/${m[1]}`, locs: r.locs.map(l => [l.id, l.nome, l.tipo]), itens: r.itens.map(i => [i.isbn, i.desc, i.loc, i.data])};
fs.mkdirSync(path.join(__dirname, '../dados'), {recursive: true});
fs.writeFileSync(path.join(__dirname, '../dados/localizacoes-base.json'), JSON.stringify(base));
console.log(base.nome, r.locs.length, 'localizações,', r.itens.length, 'livros');
