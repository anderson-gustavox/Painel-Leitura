'use strict';
// Regras de busca, sugestão de lugar, fechamento e andamento: node tests/ilhas_extras.test.js
const test = require('node:test'), a = require('node:assert/strict'), C = require('../js/ilhas-core.js');
const W = '9786555605556', X = '9788535914849', Y = '9788532530783', Z = '9786556929415', JOGO = '7908249103144';

test('busca: sem acento, qualquer ordem, autor, ISBN e título cortado', () => {
  const L = [{isbn: W, desc: 'DIARIO ESTOICO', titulo: 'Diário estoico', autor: 'Ryan Holiday'}, {isbn: X, desc: 'ORGANIZACOES COMO SISTEMAS VIVOS NA', titulo: '', autor: ''},
    {isbn: Y, desc: 'O ESTOICO', titulo: '', autor: 'Bia Álves'}, {isbn: Z, desc: '1984', titulo: '', autor: 'George Orwell'}];
  const p = q => C.procurar(q, L).map(l => l.isbn);
  a.deepEqual(p('estóico diário'), [W]); a.deepEqual(p('holiday'), [W]); a.deepEqual(p('ALVES'), [Y]);
  a.deepEqual(p('Organizações como sistemas vivos na era digital'), [X]);
  a.deepEqual(p('978-65-5560-555-6'), [W]); a.deepEqual(p('9786555'), [W]); a.equal(p('1984')[0], Z); // título com número vem antes de pedaço de ISBN
  a.deepEqual(p('estoico'), [W, Y].sort((m, n) => L.find(l => l.isbn === m).desc < L.find(l => l.isbn === n).desc ? -1 : 1));
  a.deepEqual(p('x'), []); a.deepEqual(p(''), []); a.deepEqual(p('nada disso'), []); a.deepEqual(p('(.*'), []);
});
test('onde está: a leitura mais recente vem antes da planilha', () => {
  const r = C.lugaresDe(X, [{isbn: X, loc: '2', t: 5}, {isbn: X, loc: '3', t: 9}, {isbn: Y, loc: '4', t: 10}], [{isbn: X, loc: '1', data: 'd'}, {isbn: X, loc: '2', data: 'e'}]);
  a.deepEqual(r, [{loc: '3', naPlanilha: false, data: '', lido: 9}, {loc: '2', naPlanilha: true, data: 'e', lido: 5}, {loc: '1', naPlanilha: true, data: 'd', lido: 0}]);
});
test('sugestão pelo tema: junta estantes seguidas, a dedicada vem antes da ilha, e tira a ilha atual', () => {
  const gs = C.agrupar(['ILHA 26', 'ILHA 30', 'FILOSOFIA 142A', 'FILOSOFIA 143A', 'FILOSOFIA 144A', 'FILOSOFIA 150A', 'SAÚDE 78A'].map((nome, i) => ({id: String(i), nome}))), t = id => gs.find(g => g.id === id).temasPadrao;
  a.deepEqual(C.lugaresPorTema(['filosofia'], gs, t, 'ILHA 30').map(x => x.nome), ['FILOSOFIA 142 a 144, 150', 'Ilha 26']);
  a.deepEqual(C.lugaresPorTema(['saude', 'filosofia'], gs, t, '').map(x => x.nome), ['SAÚDE 78', 'FILOSOFIA 142 a 144, 150', 'Ilha 26']);
  a.deepEqual(C.lugaresPorTema(['filosofia'], gs, t, 'ILHA 26').length, 1); a.deepEqual(C.lugaresPorTema([], gs, t, ''), []); a.deepEqual(C.lugaresPorTema(['manga'], gs, t, ''), []);
});
test('fechamento: falta, mudou de lugar, sobrou e código que a câmera não lê', () => {
  const it = [[W, '1'], [X, '1'], [Y, '1'], [JOGO, '1'], [Z, '2'], [Y, '2']].map(([isbn, loc]) => ({isbn, loc, desc: isbn, data: ''}));
  const le = [[W, '1', 1], [W, '1', 2], [Z, '1', 3], [X, '3', 4], [Y, '2', 5]].map(([isbn, loc, t]) => ({isbn, loc, t}));
  const r = C.fechar('1', le, it), i = k => r[k].map(l => l.isbn);
  a.equal(r.total, 3); a.equal(r.lidos, 1); a.deepEqual(i('mudaram'), [X]); a.deepEqual(r.mudaram[0].lidoEm, ['3']);
  a.deepEqual(i('faltam'), [Y]); // consta em dois lugares e foi lido no outro: aqui continua faltando
  a.deepEqual(i('sobraram'), [Z]); a.deepEqual(r.sobraram[0].constaEm, ['2']); a.deepEqual(i('semLeitura'), [JOGO]);
  a.deepEqual(C.fechar('9', le, it), {total: 0, lidos: 0, faltam: [], mudaram: [], sobraram: [], semLeitura: []});
});
test('andamento: conta livros diferentes, o mais recente primeiro, igual ao fechamento', () => {
  const it = [[W, '1'], [X, '1'], [JOGO, '1'], [Z, '2']].map(([isbn, loc]) => ({isbn, loc, desc: '', data: ''}));
  const le = [[W, '1', 1], [W, '1', 2], [Y, '1', 3], [Z, '3', 4]].map(([isbn, loc, t]) => ({isbn, loc, t}));
  a.deepEqual(C.andamento(le, it), [{loc: '3', total: 0, lidos: 0, novos: 1, t: 4}, {loc: '1', total: 2, lidos: 1, novos: 1, t: 3}]);
  const f = C.fechar('1', le, it); a.equal(f.total, 2); a.equal(f.lidos, 1); a.deepEqual(C.andamento([], it), []);
});
test('planilha real: todo título é achado e as contas fecham', () => {
  const d = require('../dados/localizacoes-base.json'), itens = d.itens.map(([isbn, desc, loc, data]) => ({isbn, desc, loc, data})), livros = [...new Map(itens.map(i => [i.isbn, {...i, titulo: '', autor: ''}])).values()];
  for (let i = 0; i < livros.length; i += 60) a.ok(C.procurar(livros[i].desc, livros).some(l => l.isbn === livros[i].isbn), livros[i].desc);
  const soma = d.locs.reduce((s, [id]) => { const r = C.fechar(id, [], itens); return s + r.faltam.length + r.semLeitura.length; }, 0); a.equal(soma, itens.length);
});
