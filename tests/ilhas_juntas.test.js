'use strict';
// Estantes seguidas do mesmo assunto como um lugar só (BIOGRAFIA 145 a 150): node tests/ilhas_juntas.test.js
const test = require('node:test'), a = require('node:assert/strict'), C = require('../js/ilhas-core.js');
const G = nomes => C.agrupar(nomes.map((nome, i) => ({id: String(i), nome}))), tit = nomes => G(nomes).map(g => g.titulo);

test('junta a sequência, com a prateleira no rótulo e os nomes antigos', () => {
  const [g] = G(['BIOGRAFIA 146B', 'BIOGRAFIA 145A', 'BIOGRAFIA 146A', 'BIOGRAFIA 147A']);
  a.equal(g.id, 'BIOGRAFIA 145'); a.equal(g.titulo, 'BIOGRAFIA 145 a 147'); a.equal(g.nome, 'BIOGRAFIA'); a.deepEqual(g.nums, [145, 146, 147]);
  a.deepEqual(g.antigos, ['BIOGRAFIA 145', 'BIOGRAFIA 146', 'BIOGRAFIA 147']); a.deepEqual(g.partes.map(p => p.rotulo), ['145A', '146A', '146B', '147A']);
});
test('buraco na numeração separa; a ordem é numérica, não de texto', () => {
  a.deepEqual(tit(['BIO 145A', 'BIO 146A', 'BIO 148A']), ['BIO 145 e 146', 'BIO 148']);
  const [g] = G([10, 5, 17, 9, 16, 7, 6, 8, 11, 12, 13, 14, 15].map(n => 'LIT. ESTRANGEIRA ' + n + 'A'));
  a.equal(g.titulo, 'LIT. ESTRANGEIRA 5 a 17'); a.deepEqual(g.partes.map(p => p.num), [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17]);
});
test('assuntos parecidos não se misturam', () => {
  a.deepEqual(tit(['ARTE 103A', 'ARTE E CULTURA 104A', 'ARTE 104A', 'ARTE E CULTURA 105A']), ['ARTE 103 e 104', 'ARTE E CULTURA 104 e 105']);
});
test('estante sozinha, ilha e outros lugares continuam como antes', () => {
  const gs = G(['COL GLOBO 88A', 'COL GLOBO 88B', 'ILHA 26', 'ILHA 26 SAIA', 'ILHA 27', 'ESTOQUE MEZANINO']);
  a.deepEqual(gs.map(g => g.titulo), ['ILHA 26', 'ILHA 27', 'COL GLOBO 88', 'ESTOQUE MEZANINO']);
  a.deepEqual(gs[2].partes.map(p => p.rotulo), ['Prateleira A', 'Prateleira B']); a.deepEqual(gs[0].partes.map(p => p.rotulo), ['Parte de cima', 'Saia']);
});
test('a lista "Mova", seguida passo a passo, deixa tudo em ordem', () => {
  let s = 7; const sorte = n => (s = s * 16807 % 2147483647) % n;
  for (let v = 0; v < 60; v++) {
    const ls = Array.from({length: 1 + sorte(40)}, (x, i) => ({isbn: String(i), desc: 'L' + i, autor: 'Autor ' + 'ABCDEFGH'[sorte(8)] + 'aa'})), k = l => C.chaveAutor(l.autor);
    let f = ls.slice();
    C.movimentos(ls).forEach(m => { f = f.filter(l => l !== m.livro); f.splice(m.depoisDe ? f.indexOf(m.depoisDe) + 1 : 0, 0, m.livro); });
    a.equal(f.length, ls.length); a.ok(f.every((l, i) => !i || k(f[i - 1]) <= k(l)));
  }
});
test('planilha real: nenhuma localização se perde e nenhum conjunto tem buraco', () => {
  const d = require('../dados/localizacoes-base.json'), gs = C.agrupar(d.locs.map(([id, nome]) => ({id, nome})));
  a.equal(gs.reduce((n, g) => n + g.partes.length, 0), d.locs.length); a.equal(new Set(gs.map(g => g.id)).size, gs.length);
  gs.forEach(g => g.nums.forEach((n, i) => a.ok(!i || n === g.nums[i - 1] + 1, g.titulo)));
  a.ok(gs.some(g => g.titulo === 'BIOGRAFIA 145 a 150'));
});
