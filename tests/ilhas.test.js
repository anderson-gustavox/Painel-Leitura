'use strict';
const test = require('node:test'), a = require('node:assert/strict'), C = require('../js/ilhas-core.js');
const H = ['ID Localização', 'Nome Localização', 'Tipo Localização', 'ISBN', 'Descrição', 'Data da última localização'];
const X = '9786555605556', Y = '9788535914849';

test('temas: quem usa cada um, sem os temas sem lugar', () => {
  const gs = [{id: 'A'}, {id: 'B'}, {id: 'C'}], t = {A: ['historia'], B: ['historia', 'politica'], C: []};
  a.deepEqual(C.porTema(gs, id => t[id]).map(x => [x.tema, x.grupos.map(g => g.id).join('')]).sort(), [['historia', 'AB'], ['politica', 'B']]);
});
test('ISBN: só 13 dígitos com verificador certo', () => {
  a.equal(C.isbnValido('978-65-5560-555-6'), X); a.equal(C.isbnValido('9786555605557'), null);
  a.equal(C.isbnValido('7891000100103'), null); a.equal(C.isbnValido(null), null);
});
test('nomes: ilha, saia, extra e prateleira', () => {
  for (const n of ['ILHA 26 SAIA', 'ILHA 6 -SAIA', 'ILHA 1 - SAIA', 'ILHA 8 PROMO -SAIA']) a.equal(C.lerNome(n).parte, 'saia', n);
  a.equal(C.lerNome('ILHA 1 ').grupo, 'ILHA 1'); a.equal(C.lerNome('ILHA 8 PROMO -SAIA').grupo, 'ILHA 8');
  a.equal(C.lerNome('ILHA 3 -PRESENTES').extra, 'PRESENTES'); a.equal(C.lerNome('AUTOAJUDA 26A').grupo, 'AUTOAJUDA 26');
  a.equal(C.lerNome('ESTOQUE MEZANINO').tipo, 'outro');
});
test('planilha: agrupa a ilha 26 e recusa outra planilha', () => {
  const r = C.lerLocalizacoes([H, ['1', 'ILHA 26 SAIA', 'A', '', '', ''], ['2', 'ILHA 26', 'A', X, 'DIARIO', '31/10/2026 15:01'], ['3', 'AUTOAJUDA 26A', 'A', '', '', '']]);
  const g = C.agrupar(r.locs); a.equal(g[0].id, 'ILHA 26'); a.deepEqual(g[0].partes.map(p => p.parte), ['cima', 'saia']);
  a.deepEqual(g[0].temasPadrao, ['filosofia', 'politica', 'historia']); a.deepEqual(g[1].temasPadrao, ['autoajuda']);
  a.equal(r.itens.length, 1); a.ok(C.lerLocalizacoes([['Nome', 'Venda']]).erro); a.ok(C.lerLocalizacoes([]).erro);
});
test('tema: reconhece, e só acusa com certeza', () => {
  const T = ['filosofia', 'politica', 'historia'], s = (as, t) => C.situacao(C.classificar(as, t), T);
  a.equal(s(['Filosofia e disciplinas relacionadas', 'estoicismo'], 'DIARIO ESTOICO'), 'ok');
  a.equal(s(['Literatura', 'Literatura'], 'COMO SALVAR A DEMOCRACIA'), 'ok');
  a.equal(s(['Auto-ajuda', 'Desenvolvimento'], '100 DIAS'), 'fora');
  a.equal(s(['Hábito de leitura', 'assuntos gerais'], 'VIVER E PERIGOSO'), 'indef');
  a.equal(s([], ''), 'indef'); a.equal(C.situacao({temas: ['saude'], certeza: 'alta'}, []), 'livre');
});
test('tema: país e gênero não tiram o livro do Juvenil; a planilha da loja vale mais que a ficha', () => {
  const fora = {aqui: false, temas: []}, aqui = {aqui: true, temas: []}, s = (as, ti, pl) => C.situacao(C.classificar(as, ''), ti, pl);
  a.equal(s(['Literatura brasileira', 'romance'], ['juvenil'], fora), 'cabe');
  a.equal(s(['Literatura brasileira', 'romance'], ['juvenil'], aqui), 'ok');
  a.equal(s(['Literatura americana'], ['juvenil'], {aqui: false, temas: ['juvenil']}), 'ok');
  a.equal(s(['Literatura americana', 'jovem-adulto'], ['juvenil'], fora), 'ok');
  a.equal(s(['Economia'], ['juvenil'], fora), 'fora'); a.equal(s(['Biografias'], ['juvenil'], aqui), 'ok');
  a.equal(s(['Literatura americana'], ['litbr'], fora), 'fora'); a.equal(s(['Literatura brasileira'], ['litbr'], fora), 'ok');
  a.equal(s(['Literatura infanto-juvenil'], ['litbr'], fora), 'fora'); a.equal(s(['Literatura brasileira'], ['filosofia', 'politica', 'historia'], fora), 'fora');
  a.equal(s(['Auto-ajuda'], ['filosofia', 'politica', 'historia'], aqui), 'fora');
  a.equal(C.situacao({temas: ['litbr'], certeza: 'manual'}, ['juvenil'], aqui), 'fora');
});
test('estantes seguidas do mesmo assunto viram um lugar só; a ordem corre por todas', () => {
  const L = ['BIOGRAFIA 146A', 'BIOGRAFIA 145B', 'BIOGRAFIA 145A', 'BIOGRAFIA 148A', 'BÍBLIAS 59A', 'BÍBLIAS 60A', 'ILHA 29', 'ILHA 29 SAIA', 'ILHA 18 INFANTOJUVENIL'].map((nome, i) => ({id: '3600' + i, nome}));
  const gs = C.agrupar(L), b = gs.find(g => g.id === 'BIOGRAFIA 145');
  a.equal(b.titulo, 'BIOGRAFIA 145 e 146'); a.deepEqual(b.partes.map(p => p.rotulo), ['145A', '145B', '146A']); a.deepEqual(b.antigos, ['BIOGRAFIA 145', 'BIOGRAFIA 146']);
  a.equal(gs.find(g => g.id === 'BIOGRAFIA 148').titulo, 'BIOGRAFIA 148'); // com buraco na numeração, fica separada
  a.deepEqual(gs.find(g => g.id === 'ILHA 29').temasPadrao, ['psicologia', 'saude']);
  const e = t => { const r = C.acharEtiqueta(t, gs); return r && [r.grupo.id, r.parte && r.parte.nome, r.num]; };
  a.deepEqual(e('ILHA 29'), ['ILHA 29', 'ILHA 29', 29]); a.deepEqual(e('ilha 29-saia'), ['ILHA 29', 'ILHA 29 SAIA', 29]);
  a.deepEqual(e('BIOGRAFIA 146A'), ['BIOGRAFIA 145', 'BIOGRAFIA 146A', 146]); a.deepEqual(e('BIOGRAFIA 146'), ['BIOGRAFIA 145', null, 146]);
  a.deepEqual(e('B?BLIAS 60A'), ['BÍBLIAS 59', 'BÍBLIAS 60A', 60]); a.deepEqual(e('36007'), ['ILHA 29', 'ILHA 29 SAIA', 29]);
  a.equal(e('ILHA 18')[0], 'ILHA 18'); a.equal(e('ILHA 99'), null); a.equal(e(''), null);
});
test('filtro: um ou mais temas', () => {
  const l = [{temas: ['historia']}, {temas: ['politica', 'filosofia']}, {temas: []}];
  a.equal(C.filtrarTemas(l, ['historia']).length, 1); a.equal(C.filtrarTemas(l, ['historia', 'politica']).length, 2); a.equal(C.filtrarTemas(l, []).length, 3);
});
test('repetido: mesma parte, saia da mesma ilha e outra localização', () => {
  const L = [{isbn: X, loc: 'c'}, {isbn: Y, loc: 'c'}, {isbn: Y, loc: 'c'}];
  let r = C.avaliarLeitura(X, 'c', ['c', 's'], L, []); a.deepEqual(r.repetido, {vezes: 2, mesmaParte: true, loc: 'c', atras: 2});
  r = C.avaliarLeitura(X, 's', ['c', 's'], L, []); a.equal(r.repetido.mesmaParte, false); a.deepEqual(r.outras, ['c']);
  r = C.avaliarLeitura(X, 'z', ['z'], L, [{isbn: X, loc: 'z'}]); a.equal(r.repetido, null); a.equal(r.naPlanilha, true); a.deepEqual(r.outras, ['c']);
});
test('livros da parte: lido, novo e ainda não lido', () => {
  const o = Object.fromEntries(C.livrosDaParte('c', [{isbn: X, loc: 'c'}, {isbn: X, loc: 'c'}, {isbn: '1', loc: 'c'}], [{isbn: X, loc: 'c', desc: 'D'}, {isbn: Y, loc: 'c'}]).map(l => [l.isbn, l]));
  a.equal(o[X].origem, 'lido'); a.equal(o[X].vezes, 2); a.equal(o['1'].origem, 'novo'); a.equal(o[Y].origem, 'planilha');
});
test('autor: três letras', () => {
  a.equal(C.chaveAutor('Clóvis de Barros Filho'), 'BAR'); a.equal(C.chaveAutor('Herbert de Souza (Betinho)'), 'SOU');
  a.equal(C.chaveAutor('Souza, Jessé'), 'SOU'); a.equal(C.chaveAutor('Clarissa Pinkola Estés.'), 'EST');
  a.equal(C.chaveAutor('Jessé Souza', 'nome'), 'JES'); a.equal(C.chaveAutor('Platão'), 'PLA'); a.equal(C.chaveAutor(''), '');
});
test('ordem alfabética só na saia e nas estantes', () => {
  for (const n of ['ILHA 26 SAIA', 'ILHA 8 PROMO -SAIA', 'AUTOAJUDA 26A']) a.ok(C.temOrdem(n), n);
  for (const n of ['ILHA 26', 'ILHA 26 POCKET', 'ESTOQUE MEZANINO']) a.ok(!C.temOrdem(n), n);
});
test('ordem: sem autor no fim e move o mínimo', () => {
  const b = n => ({autor: n, desc: n});
  a.deepEqual(C.ordenar([b(''), b('Zeca Zulu'), b('Ana Alves')]).map(l => l.autor), ['Ana Alves', 'Zeca Zulu', '']);
  const m = C.movimentos(['A Alves', 'Z Zulu', 'B Bento', 'C Costa'].map(b)); a.equal(m.length, 1); a.equal(m[0].chave, 'ZUL'); a.equal(m[0].depoisDe.autor, 'C Costa');
  a.equal(C.movimentos(['A Alves', 'J Souza', 'B Souto'].map(b)).length, 0); a.equal(C.movimentos([]).length, 0);
});
test('revisão: sem alerta falso, plurais e autores juntos', () => {
  a.equal(C.classificar(['Ficção', 'Crime'], '').certeza, 'baixa'); a.equal(C.classificar(['Self-help'], '', false).certeza, 'baixa');
  a.deepEqual(C.classificar(['Artes marciais'], '').temas, []); a.deepEqual(C.classificar(['Direitos humanos'], '').temas, ['sociologia']);
  a.deepEqual(C.classificar(['Biografias'], '').temas, ['biografia']); a.deepEqual(C.classificar(['Direito civil'], '').temas, ['direito']);
  a.equal(C.chaveAutor('Martin Luther King, Jr.'), 'KIN'); a.equal(C.chaveAutor('Martin Luther King, Jr.', 'nome'), 'MAR');
  a.equal(C.chaveAutor('Rick Riordan & Outro'), 'RIO'); a.equal(C.chaveAutor('Ana Lygia; Bia Reis'), 'LYG'); a.equal(C.chaveAutor('Jo Nesbø e outros'), 'NES');
  const g = n => C.agrupar([{id: '1', nome: n}])[0].temasPadrao;
  a.deepEqual(g('HISTORIA EM QUADRINHOS 2A'), ['manga']); a.deepEqual(g('LADO DIREITO 2A'), []); a.deepEqual(g('DIREITO 82A'), ['direito']); a.deepEqual(g('HISTÓRIA GERAL 101A'), ['historia']);
});
test('revisão: palavra solta no título não salva livro fora do tema', () => {
  const s = (as, t) => C.situacao(C.classificar(as, t), ['filosofia', 'politica', 'historia']);
  a.equal(s(['Auto-ajuda'], 'A ARTE DA GUERRA'), 'fora'); a.equal(s(['Literatura infantil'], 'A HISTORIA DO PORQUINHO'), 'fora');
  a.equal(s(['Psicologia'], 'CAFE COM SENECA'), 'ok'); a.equal(s(['História em quadrinhos'], ''), 'fora'); a.equal(s(['História do Brasil'], ''), 'ok'); a.equal(s([], 'HISTORIA DO JUDAISMO'), 'ok');
  for (const n of ['ILHA 26SAIA', 'ILHA 26 (SAIA)']) { const p = C.lerNome(n); a.equal(p.parte, 'saia', n); a.equal(p.grupo, 'ILHA 26'); a.equal(p.extra, ''); }
});
