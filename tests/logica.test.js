'use strict';
// Testes de lógica (sem tela) dos erros achados na revisão de 26/12/2026: node --test tests/logica.test.js
// Só dados inventados.
const test = require('node:test'), assert = require('node:assert/strict'), path = require('path');
const js = n => require(path.join(__dirname, '..', 'js', n));
const Mo = js('metas-modelo.js'), Eq = js('metas-equipe.js');

const pessoa = (nome, outros) => ({k: 'p:' + nome.toLowerCase(), id: 'p:' + nome.toLowerCase(), nome, outros_nomes: outros || [], data_entrada: '2026-12-01', data_saida: null, especial: ''});
const planilha = (ini, fim, vendedores) => {
  const total = vendedores.reduce((s, v) => s + v[1], 0);
  return {periodo: {ini, fim}, dados: {total, dias: [{data: ini, resultado: total}], categorias: null, produtos: null, vendedores: vendedores.map(([nome, valor]) => ({nome, valor}))}};
};

test('Metas: pessoa unida com dois nomes na mesma planilha tem as duas vendas somadas', () => {
  const M = Mo.criarModelo({pessoas: [pessoa('ANA SILVA', ['ANA S'])]}, {hoje: '2026-12-20'});
  for (const [ini, fim, t] of [['2026-12-01', '2026-12-01', 'vendas_pessoa'], ['2026-12-01', '2026-12-31', 'totais_periodo']]) {
    const pl = Mo.planejar(planilha(ini, fim, [['ANA SILVA', 10000], ['OUTRA', 500], ['ANA S', 2000]]), {tipo: 'loja'}, M, null, {impId: 'i'});
    const gravado = new Map(pl.escritas.filter(e => e.t === t).map(e => [e.rec.k, e.rec.valor])); // o banco guarda a última de cada chave
    assert.equal([...gravado.values()].reduce((s, v) => s + v, 0), 12500);
  }
});

test('Metas: reimportar a planilha depois de unir as pessoas não acusa valor diferente', () => {
  const M = Mo.criarModelo({pessoas: [pessoa('ANA SILVA', ['ANA S'])], vendas_loja: [{k: '2026-12-01', data: '2026-12-01', valor: 12000}],
    vendas_pessoa: [{k: '2026-12-01|p:ana silva', data: '2026-12-01', pessoa_id: 'p:ana silva', valor: 12000, fonte: 'loja'}]}, {hoje: '2026-12-20'});
  const pl = Mo.planejar(planilha('2026-12-01', '2026-12-01', [['ANA SILVA', 10000], ['ANA S', 2000]]), {tipo: 'loja'}, M, null, {impId: 'i'});
  assert.equal(pl.conflitos.length, 0); assert.equal(pl.status, 'jaimportado');
});

test('Metas: unir pessoas não soma as metas (vale a de quem fica)', () => {
  const meta = (id, valor) => ({k: '2026-12|pessoa|' + id, ano: 2026, mes: 12, tipo: 'pessoa', item_id: id, valor});
  const dados = {pessoas: [pessoa('ANA SILVA'), pessoa('ANA S')], metas: [meta('p:ana silva', 3000000), meta('p:ana s', 3000000)]};
  const ops = Eq.estender(Mo.criarModelo(dados, {hoje: '2026-12-20'})).planejarUniao('p:ana s', 'p:ana silva', dados);
  const m = new Map(dados.metas.map(r => [r.k, r]));
  ops.filter(o => o.t === 'metas').forEach(o => o.del ? m.delete(o.del) : m.set(o.put.k, o.put));
  assert.deepEqual([...m.values()].map(r => [r.item_id, r.valor]), [['p:ana silva', 3000000]]);
});

test('Metas: página aberta depois da meia-noite usa o dia novo', t => {
  t.mock.timers.enable({apis: ['Date'], now: new Date(2026, 11, 20, 15)});
  const M = Mo.criarModelo({});
  assert.equal(M.hoje, '2026-12-20'); assert.equal(M.estado('2026-12-21'), 'futuro');
  t.mock.timers.setTime(new Date(2026, 11, 21, 9).getTime());
  assert.equal(M.hoje, '2026-12-21'); assert.equal(M.estado('2026-12-20'), 'normal');
});

test('CFOP: natureza das operações mais comuns de livraria', () => {
  const fs = require('fs'), vm = require('vm'), ler = n => fs.readFileSync(path.join(__dirname, '..', 'js', n), 'utf8');
  const nrm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const Cfop = vm.runInNewContext(ler('cfop-dados.js') + ler('cfop.js') + ';Cfop', {nrm});
  const casos = {5102: 'compra', '6.102': 'compra', 5113: 'acerto', 6114: 'acerto', 5917: 'consignacao', 6917: 'consignacao', 5918: 'devconsig', 5202: 'devolucao', 5910: 'bonificacao', 5152: 'transferencia'};
  for (const [c, tipo] of Object.entries(casos)) assert.equal(Cfop.buscar(c).tipo, tipo, c);
  assert.equal(Cfop.buscar('9999'), null);
  assert.equal(Cfop.daNota(['5917', '5102']).consignacao, false);
});
