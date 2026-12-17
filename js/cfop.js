'use strict';
// Consulta de CFOP (dados em cfop-dados.js) e classificação da natureza da operação.
const Cfop = (() => {
  const mapa = new Map(CFOP_DADOS.map(([c, descricao, ambito]) => [c.replace(/\D/g, ''), {cfop: c, descricao, ambito}]));

  // Tipo da operação pelo começo da descrição oficial.
  // Na nota do fornecedor o CFOP é de saída (5, 6, 7): a "venda" dele é a compra da loja.
  function tipo(d) {
    const n = nrm(d.descricao), saida = /^[567]/.test(d.cfop);
    if (n.includes('consignacao')) {
      if (/^devolucao/.test(n)) return {tipo: 'devconsig', nome: 'Devolução de consignação', consignacao: true};
      if (/^(venda|compra)/.test(n)) return {tipo: 'acerto', nome: 'Acerto de consignação', consignacao: true};
      return {tipo: 'consignacao', nome: 'Consignação', consignacao: true};
    }
    if (/^(devolucao|retorno)/.test(n)) return {tipo: 'devolucao', nome: 'Devolução / retorno'};
    if (/bonificacao|doacao|brinde/.test(n)) return {tipo: 'bonificacao', nome: 'Bonificação / brinde'};
    if (/^transferencia/.test(n)) return {tipo: 'transferencia', nome: 'Transferência'};
    if (/^venda/.test(n)) return {tipo: 'compra', nome: saida ? 'Compra' : 'Venda', obs: saida ? 'venda feita pelo fornecedor' : ''};
    if (/^compra/.test(n)) return {tipo: 'compra', nome: 'Compra'};
    if (/^(remessa|entrada)/.test(n)) return {tipo: 'remessa', nome: 'Remessa'};
    return {tipo: 'outra', nome: 'Outra operação'};
  }

  // Aceita "5102", "5.102" etc. Devolve null se o CFOP não existir na tabela.
  function buscar(codigo) {
    const d = mapa.get(String(codigo || '').replace(/\D/g, ''));
    return d ? {...d, consignacao: false, obs: '', ...tipo(d)} : null;
  }

  // Agrupa os CFOPs dos itens de uma nota: [{codigo, info, n}], do mais usado para o menos usado.
  // consignacao: true só quando todos os itens são de consignação.
  function daNota(cfops) {
    const grupos = new Map();
    cfops.forEach(c => {
      const k = String(c || '').replace(/\D/g, '');
      if (!grupos.has(k)) grupos.set(k, {codigo: c, info: buscar(k), n: 0});
      grupos.get(k).n++;
    });
    const lista = [...grupos.values()].sort((a, b) => b.n - a.n);
    return {lista, consignacao: lista.length > 0 && lista.every(x => x.info && x.info.consignacao)};
  }

  return {buscar, daNota};
})();
