'use strict';
// Testes do módulo Metas (cálculos e importação). Rode com: node tests/metas.test.js
// Usa planilhas fictícias no mesmo formato do relatório de faturamento (sem nomes ou valores reais).
const path = require('path');
const X = require(path.join(__dirname, '..', 'vendor', 'xlsx.full.min.js'));
const C = require(path.join(__dirname, '..', 'js', 'metas-core.js'));
const P = require(path.join(__dirname, '..', 'js', 'metas-planilha.js'));
const Mo = require(path.join(__dirname, '..', 'js', 'metas-modelo.js'));
const Eq = require(path.join(__dirname, '..', 'js', 'metas-equipe.js'));

let ok = 0, falhas = 0, grupo = '';
const secao = n => { grupo = n; console.log('\n# ' + n); };
function teste(nome, fn) {
  try { fn(); ok++; console.log('  ok   ' + nome); }
  catch (e) { falhas++; console.log('  FALHA ' + nome + '\n        ' + (e && e.message || e)); }
}
function igual(a, b, msg) {
  const ja = JSON.stringify(a), jb = JSON.stringify(b);
  if (ja !== jb) throw new Error((msg ? msg + ': ' : '') + 'esperado ' + jb + ', veio ' + ja);
}
function verdade(v, msg) { if (!v) throw new Error(msg || 'esperado verdadeiro'); }
function lanca(fn, re) {
  try { fn(); } catch (e) { if (re && !re.test(e.message)) throw new Error('mensagem inesperada: ' + e.message); return e; }
  throw new Error('esperado erro');
}

// ---------- Planilhas fictícias ----------
const br = c => { const s = (Math.abs(c) / 100).toFixed(2).split('.'); return (c < 0 ? '-' : '') + s[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + s[1]; };
// dias: [[iso, centavos]]; vendedores: [[nome, centavos]]; categorias: [[nome, centavos]]
function planilha(o) {
  const wb = X.utils.book_new();
  const aba = (nome, linhas) => X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(linhas), nome);
  const total = (o.dias || []).reduce((s, d) => s + d[1], 0);
  if (o.totalizadores !== false) aba('Totalizadores', [['Empresa', 'Resultado', 'Faturamento Bruto R$', 'Desconto R$', 'Faturamento Líquido R$', 'Cupons', 'Itens', 'Ticket Médio', 'Devoluções'], ['Loja Teste', br(o.totalErrado || total), br(total), '0,00', br(total), '100', '250', '10,00', '0,00']]);
  aba('Vendas por cliente', [['Cliente', 'Venda R$', 'Devoluções', 'Líquido R$']]);
  const cab = o.cabData || ['Diário', 'Vendas', 'Devoluções', 'Resultado'];
  const linhasData = (o.dias || []).map(([d, v]) => { const r = [C.isoBR(d), br(v), '0,00', br(v)]; return o.ordemData ? o.ordemData.map(i => r[i]) : r; });
  aba('Vendas por data', [o.ordemData ? o.ordemData.map(i => cab[i]) : cab].concat(linhasData, o.linhaTotal ? [['Total', br(total), '0,00', br(total)]] : []));
  aba('Vendas por vendedor', [['Vendedor', 'Venda Bruta R$', 'Descontos', 'Venda Líquida R$', 'Devoluções R$', 'Líquido R$']].concat((o.vendedores || []).map(([n, v]) => [n, br(Math.max(v, 0)), '0,00', String(Math.max(v, 0) / 100), br(Math.max(-v, 0)), br(v)])));
  aba('Vendas por categoria', [['Categoria', 'Venda R$', 'Devoluções', 'Líquido R$']].concat((o.categorias || []).map(([n, v]) => [n, br(v), '0,00', br(v)])));
  aba('NFs', [['NF', 'Série', 'CNPJ', 'Empresa', 'Emissão', 'Valor Total Bruto', 'Valor Total Líquido', 'Devolução?']]);
  aba('Produtos vendidos', [['Código', 'Descrição', 'Qtd. Vendida', 'Venda Total']].concat((o.produtos || []).map(p => [p[0], p[1], p[2], p[3]])));
  return new Uint8Array(X.write(wb, {type: 'array', bookType: 'xlsx'}));
}
const ler = (o, nome) => P.lerArquivo(planilha(o), nome || 'relatorio.xlsx', X);
const CATS = [['010000 - L.LITERATURA/INTERESSE GERAL', 0], ['090000 - LIVROS QUADRINHOS / REVISTAS', 0], ['060000 - PAPELARIA', 0], ['050000 - MATERIAL ESCOLAR', 0], ['130000 - GAMES / MIDIAS', 0], ['150000 - INFORMATICA/ELETRONICOS', 0]];
// Planilha de um dia com categorias que somam o total
function planilhaDia(d, v, extra) {
  const liv = Math.round(v * 0.5), pap = Math.round(v * 0.3), inf = v - liv - pap;
  return Object.assign({dias: [[d, v]], vendedores: [['PESSOA A', Math.round(v * 0.6)], ['PESSOA B', v - Math.round(v * 0.6)]],
    categorias: [['010000 - L.LITERATURA/INTERESSE GERAL', liv], ['060000 - PAPELARIA', pap], ['130000 - GAMES / MIDIAS', inf]],
    produtos: [['9780000000001', 'LIVRO TESTE', '2,00', br(liv)]]}, extra || {});
}

// ---------- Histórico em memória (simula o banco) ----------
function historico(hoje) {
  const dados = {};
  const H = {
    dados, hoje: hoje || '2027-02-01',
    M: () => Mo.criarModelo(dados, {hoje: H.hoje}),
    gravar(escritas) { escritas.forEach(e => { const a = dados[e.t] = dados[e.t] || []; const i = a.findIndex(r => r.k === e.rec.k); if (i >= 0) a[i] = e.rec; else a.push(e.rec); }); },
    put(t, rec) { H.gravar([{t, rec}]); },
    // importa vários arquivos como a tela faz (prévia com sobreposição e depois arquivo por arquivo)
    importar(itens, opts) {
      opts = opts || {};
      const res = [];
      for (const it of itens) {
        const M = H.M(), item = {dados: it.dados, periodo: it.dados.periodo || it.periodo};
        const rec = it.recorte || Mo.sugerirRecorte(it.dados, M);
        const pl = Mo.planejar(item, rec, M, null, {impId: 'imp' + Math.random(), decisoes: it.decisoes, decisaoTodos: opts.todos, dataImportacao: opts.dataImportacao || '2030-01-01'});
        if (pl.status === 'pronto') H.gravar(pl.escritas.filter(e => e.t !== 'produtos_vendidos' && e.t !== 'produtos'));
        res.push(pl);
      }
      return res;
    }
  };
  return H;
}
const dezembro = (ano, base) => C.diasDoMes(ano, 12).map((d, i) => [d, (base || 100000) + i * 1000]);

// =====================================================================
secao('Datas');
teste('terça 22/12/2026 compara com terça 23/12/2025', () => {
  igual(C.equivalente('2026-12-22', 'semana'), '2025-12-23');
  igual([C.diaSemana('2026-12-22'), C.diaSemana('2025-12-23')], [2, 2]);
});
teste('segunda 21/12/2026 compara com segunda 22/12/2025', () => igual(C.equivalente('2026-12-21', 'semana'), '2025-12-22'));
teste('sexta 01/01/2027 compara com sexta 02/01/2026', () => {
  igual(C.equivalente('2027-01-01', 'semana'), '2026-01-02');
  igual([C.diaSemana('2027-01-01'), C.diaSemana('2026-01-02')], [5, 5]);
});
teste('dados de 01 a 22/12/2026: acumulado usa 02 a 23/12/2025', () => {
  const H = historico('2026-12-23');
  H.importar([{dados: ler({dias: dezembro(2025)})}, {dados: ler({dias: dezembro(2026).slice(0, 22)})}]);
  const a = H.M().analisar({ini: '2026-12-01', fim: '2026-12-31', f: {tipo: 'loja'}, modo: 'semana', mes: {ano: 2026, mes: 12}});
  igual(a.acum.datasAtuais[0], '2026-12-01'); igual(a.acum.datasAtuais[a.acum.dias - 1], '2026-12-22');
  igual(a.acum.datasAnteriores[0], '2025-12-02'); igual(a.acum.datasAnteriores[a.acum.dias - 1], '2025-12-23');
  igual(a.acum.dias, 22);
});
teste('31/12/2026 e 31/01/2027: "sem equivalente no mês"', () => {
  const H = historico('2027-02-10');
  H.importar([{dados: ler({dias: dezembro(2025).concat([['2026-01-01', 0]]).filter(d => d[0] !== '2026-01-01')})}, {dados: ler({dias: dezembro(2026)})}]);
  const M = H.M();
  const dez = M.analisar({ini: '2026-12-01', fim: '2026-12-31', f: {tipo: 'loja'}, modo: 'semana', mes: {ano: 2026, mes: 12}});
  igual(dez.dias[30].cmp.tipo, 'semequiv');
  verdade(!dez.acum.datasAtuais.includes('2026-12-31'), '31/12 fora do acumulado');
  H.importar([{dados: ler({dias: C.diasDoMes(2027, 1).map(d => [d, 50000])})}]);
  const jan = H.M().analisar({ini: '2027-01-01', fim: '2027-01-31', f: {tipo: 'loja'}, modo: 'semana', mes: {ano: 2027, mes: 1}});
  igual(jan.dias[30].e, '2026-02-01'); igual(jan.dias[30].cmp.tipo, 'semequiv');
  verdade(jan.meta.realizado === 31 * 50000 - (H.M().estado('2027-01-01') === 'fechada' ? 0 : 0), 'a venda do dia continua na meta');
});
teste('29/02/2028 e período que cruza o ano funcionam', () => {
  igual(C.equivalente('2028-02-29', 'semana'), '2027-03-02');
  igual(C.equivalente('2028-02-29', 'data'), '2027-02-28');
  igual(C.diasDoMes(2028, 2).length, 29);
  const H = historico('2028-03-10');
  H.importar([{dados: ler({dias: C.diasEntre('2027-02-20', '2027-03-10').map(d => [d, 1000])})}, {dados: ler({dias: C.diasDoMes(2028, 2).map(d => [d, 1100])})}]);
  const a = H.M().analisar({ini: '2028-02-01', fim: '2028-02-29', f: {tipo: 'loja'}, modo: 'semana', mes: {ano: 2028, mes: 2}});
  igual(a.dias[28].d, '2028-02-29');
  const livre = historico('2027-02-01').M().analisar({ini: '2026-12-20', fim: '2027-01-10', f: {tipo: 'loja'}, modo: 'semana', mes: null});
  igual(livre.dias.length, 22);
});
teste('computador em outro fuso horário: nenhuma venda muda de dia', () => {
  const {execFileSync} = require('child_process');
  const script = "const X=require('./vendor/xlsx.full.min.js'),P=require('./js/metas-planilha.js'),C=require('./js/metas-core.js');" +
    "const ws=X.utils.aoa_to_sheet([['Diário','Resultado'],['22/12/2026','1.000,00'],[46379,'2,00']]);const wb=X.utils.book_new();X.utils.book_append_sheet(wb,ws,'Vendas por data');" +
    "const r=P.lerWorkbook(wb,X);console.log(JSON.stringify([r.dias.map(d=>d.data),C.equivalente('2026-12-22','semana'),C.addDias('2026-03-08',1),C.diaSemana('2026-11-01')]))";
  const saidas = ['America/Los_Angeles', 'Asia/Tokyo', 'Pacific/Kiritimati', 'America/Sao_Paulo'].map(tz =>
    execFileSync(process.execPath, ['-e', script], {cwd: path.join(__dirname, '..'), env: Object.assign({}, process.env, {TZ: tz})}).toString().trim());
  saidas.forEach(s => igual(s, saidas[0]));
  igual(JSON.parse(saidas[0])[0], ['2026-12-22', '2026-12-23']);
});

// =====================================================================
secao('Importação');
teste('22 planilhas fora de ordem, com nomes "relatorio (1)", entram nos dias certos', () => {
  const H = historico('2026-12-31');
  const dias = C.diasEntre('2026-12-01', '2026-12-22');
  const ordem = dias.map((d, i) => ({d, v: 10000 + i * 137})).sort(() => Math.random() - 0.5);
  const itens = ordem.map((o, i) => ({dados: ler(planilhaDia(o.d, o.v), 'relatorio (' + (i + 1) + ').xlsx')}));
  const pl = H.importar(itens);
  verdade(pl.every(p => p.status === 'pronto'), 'todos prontos');
  const M = H.M();
  dias.forEach((d, i) => igual(M.valor(d, {tipo: 'loja'}), 10000 + i * 137, d));
});
teste('mesmo dia importado duas vezes: total não muda', () => {
  const H = historico();
  H.importar([{dados: ler(planilhaDia('2026-12-05', 50000))}]);
  const [p] = H.importar([{dados: ler(planilhaDia('2026-12-05', 50000), 'relatorio (2).xlsx')}]);
  igual(p.status, 'jaimportado');
  igual(H.dados.vendas_loja.length, 1);
  igual(H.M().valor('2026-12-05', {tipo: 'loja'}), 50000);
});
teste('mesmo dia com valor diferente: pergunta qual manter', () => {
  const H = historico();
  H.importar([{dados: ler(planilhaDia('2026-12-05', 50000))}]);
  const [p] = H.importar([{dados: ler(planilhaDia('2026-12-05', 52000))}]);
  igual(p.status, 'conflito');
  const c = p.conflitos.find(x => x.m === 'loja');
  igual([c.antigo, c.novo], [50000, 52000]);
  igual(H.M().valor('2026-12-05', {tipo: 'loja'}), 50000, 'nada gravado antes de decidir');
  const [p2] = H.importar([{dados: ler(planilhaDia('2026-12-05', 52000))}], {todos: 'novo'});
  igual(p2.status, 'pronto');
  igual(H.M().valor('2026-12-05', {tipo: 'loja'}), 52000);
  const [p3] = H.importar([{dados: ler(planilhaDia('2026-12-05', 40000))}], {todos: 'antigo'});
  igual(p3.status, 'jaimportado');
  igual(H.M().valor('2026-12-05', {tipo: 'loja'}), 52000);
});
teste('planilha só de Papelaria não altera a venda total da loja', () => {
  const H = historico();
  H.importar([{dados: ler({dias: [['2026-12-01', 100000], ['2026-12-02', 120000]]})}]);
  const pap = ler({dias: [['2026-12-01', 30000], ['2026-12-02', 35000]], vendedores: [['PESSOA A', 40000], ['PESSOA B', 25000]], categorias: [['060000 - PAPELARIA', 50000], ['050000 - MATERIAL ESCOLAR', 15000], ['010000 - L.LITERATURA/INTERESSE GERAL', 0], ['130000 - GAMES / MIDIAS', 0]]});
  igual(Mo.sugerirRecorte(pap, H.M()), {tipo: 'grupo', id: 'Papelaria', sugerido: true});
  // Se alguém deixar como "loja toda", a tela avisa que parece filtrada e não grava sem decisão
  const [comoLoja] = H.importar([{dados: pap, recorte: {tipo: 'loja'}}]);
  igual(comoLoja.status, 'conflito');
  verdade(comoLoja.avisos.some(a => /filtrada/.test(a)), 'avisa que parece filtrada');
  H.importar([{dados: pap, recorte: {tipo: 'grupo', id: 'Papelaria'}}]);
  const M = H.M();
  igual(M.valor('2026-12-01', {tipo: 'loja'}), 100000);
  igual(M.valor('2026-12-01', {tipo: 'grupo', id: 'Papelaria'}), 30000);
  verdade(H.dados.vendas_pessoa_categoria.length === 2, 'vendedor × Papelaria guardado');
});
teste('arquivo vazio, corrompido ou de outro modelo: erro claro', () => {
  lanca(() => P.lerArquivo(new Uint8Array(0), 'a.xlsx', X), /vazio/);
  lanca(() => P.lerArquivo(new Uint8Array([80, 75, 3, 4, 1, 2, 3, 9, 9, 9]), 'b.xlsx', X), /corrompido|planilha/i);
  const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['ISBN', 'Estoque'], ['978', '3']]), 'Estoque');
  lanca(() => P.lerArquivo(new Uint8Array(X.write(wb, {type: 'array', bookType: 'xlsx'})), 'c.xlsx', X), /Vendas por data/);
});
teste('coluna mudou de lugar: lê certo; mudou de nome: avisa e não importa valor errado', () => {
  const r = ler({dias: [['2026-12-01', 12345]], ordemData: [3, 2, 0, 1]});
  igual(r.dias[0], {data: '2026-12-01', resultado: 12345, vendas: 12345, devol: 0});
  lanca(() => ler({dias: [['2026-12-01', 12345]], cabData: ['Diário', 'Vendas', 'Devoluções', 'Saldo']}), /Resultado/);
});
teste('"1.234,56", valor negativo e devolução são lidos corretamente', () => {
  igual(C.centavos('1.234,56'), 123456); igual(C.centavos('-5.745,16'), -574516); igual(C.centavos('1.632.680,55'), 163268055);
  igual(C.centavos('15695'), 1569500); igual(C.centavos('0,00'), 0); verdade(Number.isNaN(C.centavos('12,3,4')));
  const r = ler({dias: [['2026-12-01', 100000]], vendedores: [['PESSOA A', 105000], ['VENDA LJ47', -5000]],
    produtos: [['9780000000001', 'LIVRO', '3,00', '300,00'], ['9780000000001', 'LIVRO', '-1,00', '100,00'], ['9780000000002', 'OUTRO', '1,00', '1.234,56']]});
  igual(r.vendedores.find(v => v.nome === 'VENDA LJ47').valor, -5000);
  igual(r.produtos.find(p => p.codigo === '9780000000001'), {codigo: '9780000000001', descricao: 'LIVRO', qtd: 2, valor: 20000});
  igual(r.produtos.find(p => p.codigo === '9780000000002').valor, 123456);
});
teste('linha "Total" não vira dia, vendedor, categoria nem produto', () => {
  const o = planilhaDia('2026-12-01', 10000, {linhaTotal: true});
  o.vendedores.push(['Total', 10000]); o.categorias.push(['Total geral', 10000]); o.produtos.push(['TOTAL', '', '2,00', '50,00']);
  const r = ler(o);
  igual(r.dias.length, 1); igual(r.vendedores.length, 2); igual(r.categorias.length, 3); igual(r.produtos.length, 1);
});
teste('totais que não batem com os Totalizadores: erro, nada importado', () => {
  lanca(() => ler({dias: [['2026-12-01', 10000]], totalErrado: 99999}), /não batem/);
});
teste('vendas online e venda da loja sem vendedor viram contas neutras', () => {
  const H = historico();
  const r = ler(Object.assign(planilhaDia('2026-12-01', 10000), {vendedores: [['PESSOA A', 6000], ['VENDEDOR PONTOCOM', 3000], ['VENDEDOR PONTOCOM', 500], ['VENDA LJ109', 500]]}));
  igual(r.vendedores.find(v => v.nome === 'VENDEDOR PONTOCOM').valor, 3500, 'duas linhas somadas');
  H.importar([{dados: r}]);
  const fs = H.dados.funcoes_pessoa.map(f => f.funcao).sort();
  igual(fs, ['Online', 'Venda da loja']);
  verdade(!H.dados.funcoes_pessoa.some(f => f.pessoa_id === 'p:pessoa a'), 'pessoa comum fica sem função');
});
teste('categorias: L. e Quadrinhos em Livraria, Migração em Papelaria, nova sem regra pede conferência', () => {
  igual(C.grupoSugerido('L.JUVENIL'), {grupo: 'Livraria', confirmada: true});
  igual(C.grupoSugerido('LIVROS QUADRINHOS / REVISTAS').grupo, 'Livraria');
  igual(C.grupoSugerido('MIGRACAO'), {grupo: 'Papelaria', confirmada: true});
  igual(C.grupoSugerido('GAMES / MIDIAS').grupo, 'Informática e Games');
  igual(C.grupoSugerido('INFORMATICA/ELETRONICOS').grupo, 'Informática e Games');
  igual(C.grupoSugerido('CAFETERIA/TABACARIA'), {grupo: 'Papelaria', confirmada: false});
});
teste('dia que não aparece na planilha do mês; 25/12 e 01/01 fechados todo ano', () => {
  const H = historico('2026-01-05');
  H.importar([{dados: ler({dias: dezembro(2025).filter(d => d[0] !== '2025-12-25' && d[0] !== '2025-12-10')})}]);
  const M = H.M();
  igual(M.estado('2025-12-25'), 'fechada'); igual(M.estado('2026-01-01'), 'fechada'); igual(M.estado('2027-12-25'), 'fechada');
  igual(M.estado('2025-12-10'), 'normal'); igual(M.valor('2025-12-10', {tipo: 'loja'}), null);
});
teste('dia importado antes de a loja fechar fica parcial; reimportado depois, completo', () => {
  const H = historico('2026-12-23');
  H.importar([{dados: ler(planilhaDia('2026-12-23', 30000))}], {dataImportacao: '2026-12-23'});
  igual(H.M().estado('2026-12-23'), 'parcial');
  H.hoje = '2026-12-24';
  igual(H.M().estado('2026-12-23'), 'parcial', 'continua parcial no dia seguinte');
  const [p] = H.importar([{dados: ler(planilhaDia('2026-12-23', 30000))}], {dataImportacao: '2026-12-24'});
  igual(p.status, 'pronto');
  igual(H.M().estado('2026-12-23'), 'normal');
});

// =====================================================================
secao('Cálculos e filtros');
teste('atual R$ 1.060 e anterior R$ 1.000: "Ganhou por 6,0%", em verde', () => {
  const c = C.compararDia({valor: 106000, estado: 'normal'}, {valor: 100000, estado: 'normal'});
  igual(c.tipo, 'ganhou'); igual(C.fraseDia(c), 'Ganhou por 6,0% (+R$\u00a060,00)');
  const p = C.compararDia({valor: 96800, estado: 'normal'}, {valor: 100000, estado: 'normal'});
  igual(C.fraseDia(p), 'Perdeu por 3,2% (-R$\u00a032,00)');
});
teste('ano anterior igual a zero: "sem base", sem divisão por zero', () => {
  igual(C.compararDia({valor: 5000, estado: 'normal'}, {valor: 0, estado: 'normal'}).tipo, 'sembase');
  igual(C.variacao(5000, 0), null);
});
teste('dia parcial, fechado ou sem dados não vira vitória nem derrota', () => {
  const b = {valor: 1000, estado: 'normal'};
  ['parcial', 'fechada'].forEach(e => verdade(!C.COMPARAVEL.has(C.compararDia({valor: 5000, estado: e}, b).tipo), e));
  verdade(!C.COMPARAVEL.has(C.compararDia({valor: null, estado: 'normal'}, b).tipo), 'sem dados');
  verdade(!C.COMPARAVEL.has(C.compararDia({valor: 5000, estado: 'normal'}, {valor: 1000, estado: 'fechada'}).tipo), 'anterior fechado');
});
// Histórico com dias completos de 2025 e 2026 (dezembro, 1 a 10)
function historicoGrupos() {
  const H = historico('2026-12-11');
  C.diasEntre('2025-11-25', '2025-12-31').forEach((d, i) => H.importar([{dados: ler(planilhaDia(d, 80000 + i * 100))}]));
  C.diasEntre('2026-12-01', '2026-12-10').forEach((d, i) => H.importar([{dados: ler(planilhaDia(d, 90000 + i * 100))}]));
  H.put('metas', {k: Mo.kMeta(2026, 12, 'loja', 'loja'), valor: 3000000});
  H.put('metas', {k: Mo.kMeta(2026, 12, 'setor', 'Papelaria'), valor: 1000000});
  return H;
}
teste('trocar para Papelaria: cards, meta e acumulado mudam juntos', () => {
  const M = historicoGrupos().M(), base = {ini: '2026-12-01', fim: '2026-12-31', modo: 'semana', mes: {ano: 2026, mes: 12}};
  const loja = M.analisar(Object.assign({f: {tipo: 'loja'}}, base)), pap = M.analisar(Object.assign({f: {tipo: 'grupo', id: 'Papelaria'}}, base));
  igual(pap.dias[0].v, Math.round(90000 * 0.3));
  verdade(pap.dias[0].v !== loja.dias[0].v, 'card muda');
  igual([loja.meta.valor, pap.meta.valor], [3000000, 1000000]);
  verdade(pap.acum.atual.valor < loja.acum.atual.valor && pap.acum.atual.completo, 'acumulado muda');
  verdade(pap.dias[0].metaDia !== loja.dias[0].metaDia, 'meta do dia muda');
});
teste('Livraria + Papelaria + Informática e Games = soma das categorias; diferença com a loja gera aviso', () => {
  const H = historico();
  H.importar([{dados: ler(planilhaDia('2026-12-01', 10000))}]);
  const M = H.M(), soma = C.GRUPOS.reduce((s, g) => s + M.valor('2026-12-01', {tipo: 'grupo', id: g}), 0);
  igual(soma, 10000);
  const H2 = historico();
  const o = planilhaDia('2026-12-01', 10000); o.categorias[0][1] -= 300;
  H2.importar([{dados: ler(o)}]);
  const a = H2.M().analisar({ini: '2026-12-01', fim: '2026-12-01', f: {tipo: 'loja'}, modo: 'semana', mes: null});
  igual(a.dias[0].divergeCategorias, {categorias: 9700, loja: 10000});
});
teste('grupo sem dados diários usa o total de uma planilha que cubra exatamente os dias', () => {
  const H = historico('2026-12-23');
  const mes = (ini, fim, v) => ({dias: C.diasEntre(ini, fim).map(d => [d, v]), categorias: [['060000 - PAPELARIA', v * C.diasEntre(ini, fim).length]]});
  H.importar([{dados: ler(mes('2026-12-01', '2026-12-21', 1000))}]);
  const M = H.M(), a = M.analisar({ini: '2026-12-01', fim: '2026-12-31', f: {tipo: 'grupo', id: 'Papelaria'}, modo: 'semana', mes: {ano: 2026, mes: 12}});
  igual(a.dias[0].v, null, 'nunca inventa a venda diária');
  igual(a.acum.atual, {valor: 21000, completo: true, origem: 'periodo', dias: 21});
  igual(C.textoIntervalos(a.faltaAnterior), '02/12/2025 a 22/12/2025');
});
teste('vendedor por categoria sem dados: não disponível, nunca estimativa', () => {
  const H = historico();
  H.importar([{dados: ler({dias: [['2026-12-01', 10000], ['2026-12-02', 10000]], vendedores: [['PESSOA A', 20000]], categorias: [['060000 - PAPELARIA', 20000]]}), recorte: {tipo: 'loja'}}]);
  igual((H.dados.vendas_pessoa_categoria || []).length, 0);
  igual((H.dados.vendas_pessoa || []).length, 0, 'planilha de vários dias não vira venda diária por pessoa');
  igual(H.dados.totais_periodo.filter(t => t.tipo === 'pessoa').length, 1);
});

// =====================================================================
secao('Metas e projeção');
teste('loja: meta 100.000, realizado 60.000, ano anterior 90.000 no mês e 50.000 nos equivalentes → 108.000 (108%), "No caminho"', () => {
  const p = C.projecaoLoja({realizado: 6000000, realizadoComparavel: 6000000, anteriorEquivalente: 5000000, anteriorMes: 9000000, diasComDados: 15, mediaDia: 400000, diasRestantes: 10, minimoDias: 5});
  igual(p, {valor: 10800000, simples: false});
  igual(C.situacao(10000000, 6000000, p, {limiteEmRisco: 0.9}), 'caminho');
});
teste('vendedor: meta 30.000, 18.000 em 15 dias de loja, faltam 8 → 27.600 (92%), "Em risco", 1.500 por dia', () => {
  const p = C.projecaoVendedor({realizado: 1800000, vendaLoja: 1800000, diasLoja: 15, vendaMezanino: 0, diasMezanino: 0, restLoja: 8, restMezanino: 0});
  igual(p.valor, 2760000);
  igual(C.situacao(3000000, 1800000, p, {limiteEmRisco: 0.9}), 'risco');
  igual(C.necessarioDia(3000000, 1800000, 8), 150000);
});
teste('setor ganha do ano anterior mas está abaixo da meta: as duas informações aparecem separadas', () => {
  const H = historicoGrupos();
  H.put('metas', {k: Mo.kMeta(2026, 12, 'setor', 'Papelaria'), valor: 99000000});
  const a = H.M().analisar({ini: '2026-12-01', fim: '2026-12-31', f: {tipo: 'grupo', id: 'Papelaria'}, modo: 'semana', mes: {ano: 2026, mes: 12}});
  verdade(a.acum.pct > 0, 'ganha do ano anterior');
  igual(a.meta.situacao, 'abaixo');
});
teste('mês sem meta: "sem meta", sem divisão por zero', () => {
  const H = historicoGrupos();
  const a = H.M().analisar({ini: '2026-12-01', fim: '2026-12-31', f: {tipo: 'grupo', id: 'Livraria'}, modo: 'semana', mes: {ano: 2026, mes: 12}});
  igual([a.meta.valor, a.meta.situacao, a.meta.pctMeta, a.meta.necessario], [null, 'semmeta', null, null]);
  verdade(a.dias.every(x => x.metaDia === undefined));
});
teste('meta já alcançada: "Batida", necessário por dia zero', () => {
  igual(C.situacao(100, 150, {valor: 200}, {limiteEmRisco: 0.9}), 'batida');
  igual(C.necessarioDia(100, 150, 5), 0);
  igual(C.situacao(100, 150, {cedo: true}, {limiteEmRisco: 0.9}), 'batida');
});
teste('último dia do mês, sem dias restantes: sem divisão por zero', () => {
  igual(C.necessarioDia(1000, 500, 0), null);
  const H = historicoGrupos(); H.hoje = '2027-01-05';
  const a = H.M().analisar({ini: '2026-12-01', fim: '2026-12-31', f: {tipo: 'loja'}, modo: 'semana', mes: {ano: 2026, mes: 12}});
  igual(a.meta.restantes, 0); igual(a.meta.necessario, null);
});
teste('metas dos dias somadas = meta do mês, até o centavo (e loja fechada recebe zero)', () => {
  const M = historicoGrupos().M();
  [3000000, 9999999, 12345677, 1, 100].forEach(meta => {
    const md = M.metasDiarias(2026, 12, {tipo: 'loja'}, meta);
    igual([...md.values()].reduce((s, x) => s + x, 0), meta, 'meta ' + meta);
    igual(md.get('2026-12-25'), 0, '25/12 fechado');
  });
  const vazio = historico('2026-12-01').M().metasDiarias(2026, 12, {tipo: 'loja'}, 3100000);
  igual([...vazio.values()].reduce((s, x) => s + x, 0), 3100000, 'sem ano anterior: divide por igual');
});
teste('menos de 5 dias com dados: "Cedo para projetar"', () => {
  const p = C.projecaoLoja({realizado: 100, realizadoComparavel: 100, anteriorEquivalente: 100, anteriorMes: 1000, diasComDados: 4, mediaDia: 25, diasRestantes: 20, minimoDias: 5});
  igual(p, {cedo: true});
  igual(C.situacao(1000, 100, p, {limiteEmRisco: 0.9}), 'cedo');
});
teste('projeção da loja no histórico usa os dias equivalentes', () => {
  const M = historicoGrupos().M();
  const a = M.analisar({ini: '2026-12-01', fim: '2026-12-31', f: {tipo: 'loja'}, modo: 'semana', mes: {ano: 2026, mes: 12}});
  const esp = Math.round(a.acum.atual.valor * a.meta.anteriorMes / a.acum.anterior.valor);
  igual(a.meta.proj.valor, esp);
  igual(a.acum.dias, 10);
});

// =====================================================================
secao('Vendedores (Fase 2)');
// Planilhas de um dia da loja toda, com a venda de cada pessoa. vendas: {NOME: centavos}
function equipeDias(H, dias, opts) {
  H.importar(dias.map(([d, vendas]) => {
    const vs = Object.entries(vendas), total = vs.reduce((s, x) => s + x[1], 0);
    return {dados: ler({dias: [[d, total]], vendedores: vs}), recorte: {tipo: 'loja'}};
  }), opts);
}
const EM = H => Eq.estender(H.M());
const pid = nome => 'p:' + C.nrm(nome);
const funcao = (H, nome, f, desde) => H.put('funcoes_pessoa', {k: pid(nome) + '|' + (desde || '0000-00-00'), pessoa_id: pid(nome), funcao: f, data_inicio: desde || '0000-00-00'});
const diasDez = (de, ate) => C.diasEntre('2026-12-' + String(de).padStart(2, '0'), '2026-12-' + String(ate).padStart(2, '0'));

teste('ranking padrão: só quem tem a função Vendedor; caixa fica de fora da média dos vendedores', () => {
  const H = historico('2026-12-20');
  equipeDias(H, diasDez(1, 5).map(d => [d, {'VENDEDORA UM': 30000, 'VENDEDOR DOIS': 10000, 'CAIXA TRES': 90000}]));
  funcao(H, 'VENDEDORA UM', 'Vendedor'); funcao(H, 'VENDEDOR DOIS', 'Vendedor'); funcao(H, 'CAIXA TRES', 'Caixa');
  const eq = EM(H).equipeMes(2026, 12);
  igual(eq.pessoas.filter(p => p.funcao === 'Vendedor').map(p => p.nome).sort(), ['VENDEDOR DOIS', 'VENDEDORA UM']);
  igual(eq.mediaVendedores, (150000 + 50000) / 2);
  igual(eq.totalPessoas, eq.totalLoja, 'soma das pessoas = venda da loja');
});
teste('auxiliar que vira vendedor: os meses antigos continuam como Auxiliar', () => {
  const H = historico('2027-01-20');
  equipeDias(H, [['2026-12-02', {'FULANA AUX': 5000, 'OUTRA PESSOA': 5000}], ['2027-01-05', {'FULANA AUX': 8000, 'OUTRA PESSOA': 5000}]]);
  funcao(H, 'FULANA AUX', 'Auxiliar'); funcao(H, 'FULANA AUX', 'Vendedor', '2027-01-01');
  const M = EM(H);
  igual(M.vendedorMes(pid('FULANA AUX'), 2026, 12).funcao, 'Auxiliar');
  igual(M.vendedorMes(pid('FULANA AUX'), 2027, 1).funcao, 'Vendedor');
  igual(M.funcaoEm(pid('FULANA AUX'), '2020-01-01'), 'Auxiliar', 'a primeira função vale para todo o histórico');
});
teste('nomes parecidos: sugere só os prováveis; unir soma o dia repetido e guarda o outro nome', () => {
  const H = historico('2026-12-20');
  equipeDias(H, [['2026-12-01', {'PEDRO HENRIQUE SILVA': 10000, 'PEDRO HENRIQUE TAVARES': 2000, 'ANA KARLA SOUZA': 3000, 'ANA KAROLINE LIMA': 4000}]]);
  const M = EM(H);
  igual(M.nomesParecidos().map(([a, b]) => [a.nome, b.nome].sort().join(' + ')), ['PEDRO HENRIQUE SILVA + PEDRO HENRIQUE TAVARES']);
  const H2 = historico('2026-12-20');
  equipeDias(H2, [['2026-12-01', {'EXTRA 01': 100, 'EXTRA 02': 100, 'JOSE': 100, 'JOSE CARLOS': 100}]]);
  igual(EM(H2).nomesParecidos().length, 0, 'só o primeiro nome em comum não basta');
  const ops = M.planejarUniao(pid('PEDRO HENRIQUE TAVARES'), pid('PEDRO HENRIQUE SILVA'), H.dados);
  ops.forEach(o => { if (o.del) H.dados[o.t] = (H.dados[o.t] || []).filter(r => r.k !== o.del); else H.put(o.t, o.put); });
  const M2 = EM(H);
  igual(M2.pessoas.has(pid('PEDRO HENRIQUE TAVARES')), false);
  igual(M2.pessoas.get(pid('PEDRO HENRIQUE SILVA')).outros_nomes, ['PEDRO HENRIQUE TAVARES']);
  igual(M2.vendaPessoaDia(pid('PEDRO HENRIQUE SILVA'), '2026-12-01'), 12000);
  igual(M2.equipeMes(2026, 12).totalPessoas, 19000, 'nada some na união');
});
teste('folga com venda: avisa e mantém os dois dados (a venda e a folga)', () => {
  const H = historico('2026-12-20');
  equipeDias(H, diasDez(1, 6).map(d => [d, {'MARIA TESTE': 10000, 'JOAO TESTE': 10000}]));
  H.put('escala', {k: '2026-12-03|' + pid('MARIA TESTE'), data: '2026-12-03', pessoa_id: pid('MARIA TESTE'), situacao: 'Folga'});
  const v = EM(H).vendedorMes(pid('MARIA TESTE'), 2026, 12);
  igual(v.folgaComVenda.map(x => [x.d, x.v, x.sit]), [['2026-12-03', 10000, 'Folga']]);
  igual(v.realizado, 60000, 'a venda do dia de folga continua no realizado');
  igual(v.diasTrabalhados, 5, 'folga sai da média');
});
teste('vendedor que nunca foi para o mezanino abre sem erro', () => {
  const H = historico('2026-12-20');
  equipeDias(H, diasDez(1, 6).map(d => [d, {'SO LOJA': 10000, 'OUTRO': 1000}]));
  const v = EM(H).vendedorMes(pid('SO LOJA'), 2026, 12);
  igual([v.diasMezanino, v.mediaMezanino, v.mediaLoja], [0, null, 10000]);
});
teste('vendedor que entrou no meio do mês: só os dias desde a entrada', () => {
  const H = historico('2026-12-20');
  equipeDias(H, diasDez(1, 12).map(d => [d, d >= '2026-12-08' ? {'ANTIGA': 10000, 'NOVATA': 6000} : {'ANTIGA': 10000}]));
  const v = EM(H).vendedorMes(pid('NOVATA'), 2026, 12);
  igual(v.entrada, '2026-12-08');
  igual([v.diasTrabalhados, v.realizado, v.mediaDia], [5, 30000, 6000]);
});
teste('vendedor por categoria sem dados: "não disponível" (nada estimado)', () => {
  const H = historico('2026-12-20');
  equipeDias(H, [['2026-12-01', {'PESSOA X': 10000, 'PESSOA Y': 5000}]]);
  igual(EM(H).vendedorMes(pid('PESSOA X'), 2026, 12).porSetor, null);
});
teste('total de período e dias soltos: nenhum dia é contado duas vezes', () => {
  const H = historico('2026-12-20');
  H.importar([{dados: ler({dias: diasDez(1, 5).map(d => [d, 20000]), vendedores: [['ZE', 60000], ['LU', 40000]]}), recorte: {tipo: 'loja'}}]);
  equipeDias(H, [['2026-12-03', {'ZE': 15000, 'LU': 5000}], ['2026-12-06', {'ZE': 7000, 'LU': 3000}]], {todos: 'manter'});
  const M = EM(H);
  igual(M.cobrirPessoa(pid('ZE'), diasDez(1, 6)), {valor: 67000, completo: true, faltam: []});
  igual(M.cobrirPessoa(pid('ZE'), diasDez(3, 7)), {valor: 22000, completo: false, faltam: ['2026-12-04', '2026-12-05', '2026-12-07']}, 'o total de 01 a 05 não cabe e não é dividido');
});
teste('projeção do vendedor com os dias restantes informados', () => {
  const H = historico('2026-12-08');
  equipeDias(H, diasDez(1, 7).map(d => [d, {'RITA': 10000, 'BIA': 1000}]));
  H.put('metas', {k: Mo.kMeta(2026, 12, 'pessoa', pid('RITA')), ano: 2026, mes: 12, tipo: 'pessoa', item_id: pid('RITA'), valor: 200000});
  let v = EM(H).vendedorMes(pid('RITA'), 2026, 12);
  igual([v.proj, v.situacao], [{semDias: true}, 'semdias'], 'sem escala e sem dias informados: pede os dias');
  H.put('configuracoes', {k: 'restantes|2026-12|*', valor: '10'});
  v = EM(H).vendedorMes(pid('RITA'), 2026, 12);
  igual(v.proj.valor, 70000 + 10 * 10000);
  igual(v.situacao, 'abaixo', '85% da meta: abaixo do limite de 90%');
  igual(v.necessario, 13000);
  H.put('configuracoes', {k: 'restantes|2026-12|' + pid('RITA'), valor: '14'});
  igual(EM(H).vendedorMes(pid('RITA'), 2026, 12).proj.valor, 210000, 'o valor da pessoa vale mais que o da equipe');
});

teste('gerenciar equipe: só a equipe da planilha mais recente (2025 contra 2026 → 2026)', () => {
  const H = historico('2026-12-20');
  H.importar([{dados: ler({dias: C.diasDoMes(2025, 12).map(d => [d, 1000]), vendedores: [['ANTIGO SAIU', 21000], ['ATUAL FICA', 10000]]}), recorte: {tipo: 'loja'}}]);
  equipeDias(H, [['2026-12-02', {'ATUAL FICA': 5000, 'NOVO CHEGOU': 3000}]]);
  const r = EM(H).equipeRecente();
  igual([r.ano, r.mes, [...r.ids].sort()], [2026, 12, [pid('ATUAL FICA'), pid('NOVO CHEGOU')]]);
});
teste('gerenciar equipe: novembro e dezembro do mesmo ano → dezembro; quem saiu antes fica de fora', () => {
  const H = historico('2026-12-20');
  equipeDias(H, [['2026-11-10', {'SO NOVEMBRO': 4000, 'OS DOIS': 1000}], ['2026-12-03', {'OS DOIS': 2000, 'SAIU EM DEZEMBRO': 500}]]);
  H.put('pessoas', Object.assign({}, H.dados.pessoas.find(p => p.id === pid('SAIU EM DEZEMBRO')), {data_saida: '2026-11-30'}));
  const r = EM(H).equipeRecente();
  igual([r.mes, [...r.ids]], [12, [pid('OS DOIS')]]);
  igual(historico().M().pessoas.size, 0); igual(Eq.estender(historico().M()).equipeRecente(), null, 'sem dados de pessoas: sem filtro');
});
teste('função Avulso existe e fica fora do ranking dos vendedores', () => {
  verdade(C.FUNCOES.includes('Avulso'));
  const H = historico('2026-12-20');
  equipeDias(H, [['2026-12-02', {'VEND A': 5000, 'TROCA LOJA 2': 3000}]]);
  funcao(H, 'VEND A', 'Vendedor'); funcao(H, 'TROCA LOJA 2', 'Avulso');
  const eq = EM(H).equipeMes(2026, 12);
  igual(eq.mediaVendedores, 5000);
  igual(eq.porFuncao.Avulso.total, 3000);
  igual(eq.totalPessoas, 8000, 'a venda do avulso continua no total');
});

// =====================================================================
secao('Escala e análise (Fase 3)');
const Es = require(path.join(__dirname, '..', 'js', 'metas-escala.js'));
const escala = (H, txt, opts) => Es.planejar(Es.interpretar(Es.linhasDeTexto(txt)).itens, EM(H), opts);
const CAB = 'data;vendedor;situacao;turno;observacao\n';
function equipeBase(hoje) {
  const H = historico(hoje || '2026-12-20');
  equipeDias(H, [['2026-12-01', {'MARIA TESTE': 1000, 'JOAO TESTE': 1000}]]);
  return H;
}

teste('escala: datas em DD/MM/AAAA, AAAA-MM-DD e número do Excel; situações com ou sem acento', () => {
  igual([Es.lerData('22/12/2026'), Es.lerData('2026-12-22'), Es.lerData((Date.UTC(2026, 11, 22) - Date.UTC(1899, 11, 30)) / 864e5), Es.lerData('31/02/2026')], ['2026-12-22', '2026-12-22', '2026-12-22', null]);
  igual([Es.lerSituacao('mezanino'), Es.lerSituacao('Ferias'), Es.lerSituacao('LOJA'), Es.lerSituacao(''), Es.lerSituacao('praia')], ['Mezanino', 'Férias', 'Loja', '', null]);
  igual([Es.lerTurno(''), Es.lerTurno('manha'), Es.lerTurno('madrugada')], ['Dia todo', 'Manhã', null]);
});
teste('escala: nome que não existe no sistema pede para associar a uma pessoa', () => {
  const H = equipeBase();
  const pl = escala(H, CAB + '02/12/2026;MARIA TESTE;Loja;Dia todo;\n03/12/2026;MARIA T.;Mezanino;Dia todo;');
  igual(pl.resumo.desconhecidos, ['MARIA T.']);
  verdade(pl.itens[1].problemas[0].startsWith('nome desconhecido'), pl.itens[1].problemas.join());
  verdade(pl.itens[1].sugestoes.includes(pid('MARIA TESTE')), 'sugere a pessoa parecida');
  igual(pl.registros.length, 1, 'sem associar, a linha fica de fora');
  const pl2 = escala(H, CAB + '02/12/2026;MARIA TESTE;Loja;Dia todo;\n03/12/2026;MARIA T.;Mezanino;Dia todo;', {assoc: new Map([['maria t.', pid('MARIA TESTE')]])});
  igual(pl2.registros.map(r => [r.data, r.situacao]), [['2026-12-02', 'Loja'], ['2026-12-03', 'Mezanino']]);
});
teste('escala: mesma pessoa em Loja e Mezanino no mesmo turno avisa o conflito', () => {
  const H = equipeBase();
  const pl = escala(H, CAB + '02/12/2026;MARIA TESTE;Loja;Dia todo;\n02/12/2026;MARIA TESTE;Mezanino;Dia todo;\n04/12/2026;MARIA TESTE;Loja;Tarde;\n04/12/2026;MARIA TESTE;Mezanino;Tarde;');
  igual(pl.resumo.conflitos, 4);
  verdade(pl.itens[0].problemas.some(p => p.startsWith('conflito')));
  igual(pl.registros.length, 0, 'conflito não é gravado');
});
teste('escala: turnos diferentes no mesmo dia viram um dia com mezanino parcial; linha repetida só avisa', () => {
  const H = equipeBase();
  const pl = escala(H, CAB + '02/12/2026;MARIA TESTE;Mezanino;Manhã;\n02/12/2026;MARIA TESTE;Loja;Tarde;\n03/12/2026;JOAO TESTE;Folga;;\n03/12/2026;JOAO TESTE;Folga;Dia todo;');
  igual(pl.registros.map(r => [r.data, r.pessoa_id, r.situacao, r.turno]), [['2026-12-02', pid('MARIA TESTE'), 'Mezanino', 'Manhã'], ['2026-12-03', pid('JOAO TESTE'), 'Folga', 'Dia todo']]);
  verdade(pl.registros[0].observacao.includes('Loja (Tarde)'), pl.registros[0].observacao);
  igual(pl.resumo.repetidas, 1);
});
teste('escala: CONFERIR, data fora do mês e linha em branco do modelo', () => {
  const H = equipeBase();
  const r = Es.interpretar(Es.linhasDeTexto(CAB + '02/12/2026;MARIA TESTE;;;CONFERIR\n03/12/2026;MARIA TESTE;Loja;;\n04/12/2026;MARIA TESTE;Loja;;\n30/11/2026;MARIA TESTE;Loja;;\n05/12/2026;JOAO TESTE;;Dia todo;'));
  igual(r.emBranco, 1, 'linha do modelo sem situação e sem observação é ignorada');
  const pl = Es.planejar(r.itens, EM(H));
  igual([pl.ano, pl.mes, pl.resumo.conferir, pl.resumo.foraDoMes, pl.registros.length], [2026, 12, 1, 1, 2]);
});
teste('escala: reenviar o mês substitui a anterior (inclusive o marcado à mão), sem mexer em outros meses', () => {
  const H = equipeBase();
  H.put('escala', {k: '2026-12-10|' + pid('MARIA TESTE'), data: '2026-12-10', pessoa_id: pid('MARIA TESTE'), situacao: 'Folga', manual: true});
  H.put('escala', {k: '2026-11-10|' + pid('MARIA TESTE'), data: '2026-11-10', pessoa_id: pid('MARIA TESTE'), situacao: 'Loja'});
  const M0 = EM(H), pl = escala(H, CAB + '02/12/2026;MARIA TESTE;Mezanino;;');
  igual(Es.temEscalaNoMes(M0, 2026, 12), 1);
  const ops = Es.operacoes(pl, M0);
  igual(ops.filter(o => o.del).map(o => o.del), ['2026-12-10|' + pid('MARIA TESTE')]);
  igual(ops.filter(o => o.put).map(o => o.put.k), ['2026-12-02|' + pid('MARIA TESTE')]);
});
teste('escala no vendedor: médias de loja e de mezanino separadas, parcial fora das duas, projeção pelos dias da escala', () => {
  const H = historico('2026-12-11');
  equipeDias(H, diasDez(1, 10).map(d => [d, {'MARIA TESTE': ['2026-12-03', '2026-12-06', '2026-12-09'].includes(d) ? 4000 : d === '2026-12-05' ? 7000 : 10000, 'JOAO TESTE': 1000}]));
  const linhas = diasDez(1, 31).map(d => C.isoBR(d) + ';MARIA TESTE;' + (['2026-12-03', '2026-12-06', '2026-12-09', '2026-12-20', '2026-12-21'].includes(d) ? 'Mezanino;Dia todo' : d === '2026-12-05' ? 'Mezanino;Manhã' : d === '2026-12-25' ? 'Folga;Dia todo' : 'Loja;Dia todo') + ';').join('\n');
  const pl = escala(H, CAB + linhas);
  Es.operacoes(pl, EM(H)).forEach(o => o.put && H.put('escala', o.put));
  const v = EM(H).vendedorMes(pid('MARIA TESTE'), 2026, 12);
  igual([v.diasLoja, v.diasMezanino, v.diasMezParcial], [6, 3, 1]);
  igual([v.mediaLoja, v.mediaMezanino, v.mediaMezParcial], [10000, 4000, 7000]);
  igual([v.origemRestantes, v.restLoja, v.restMezanino], ['escala', 18, 2], '11 a 31 sem o 25 (folga): 18 de loja e 2 de mezanino');
  igual(v.proj.valor, v.realizado + 18 * 10000 + 2 * 4000);
  igual(v.poucosParaComparar, false);
});
teste('modelo da escala: uma linha por pessoa e dia, listas de escolha e aba de instruções', () => {
  const u8 = Es.modeloXlsx(X, {ano: 2027, mes: 2, nomes: ['ANA', 'BIA']});
  const wb = X.read(u8, {type: 'array'});
  igual(wb.SheetNames, ['Escala', 'Instruções', 'Listas']);
  const l = X.utils.sheet_to_json(wb.Sheets.Escala, {header: 1});
  igual([l.length, l[0], l[1][0], l[l.length - 1][0]], [1 + 28 * 2, ['data', 'vendedor', 'situacao', 'turno', 'observacao'], '01/02/2027', '28/02/2027']);
  const z = X.CFB.read(u8, {type: 'array'}), i = z.FullPaths.findIndex(p => /sheet1\.xml$/.test(p)), xml = new TextDecoder().decode(z.FileIndex[i].content);
  verdade(/<dataValidations count="3">/.test(xml) && xml.indexOf('<dataValidations') < (xml.indexOf('<ignoredErrors') < 0 ? Infinity : xml.indexOf('<ignoredErrors')), 'validação de dados no lugar certo do XML');
  const t = Es.instrucaoIA(['ANA', 'BIA']);
  verdade(t.includes('ANA, BIA') && !t.includes('[NOMES DO SISTEMA]') && t.includes('CONFERIR'));
});
teste('datas especiais: aviso no dia e no equivalente, comparação com a mesma data do ano anterior; o acumulado não muda', () => {
  const H = historico('2027-01-10');
  H.importar([{dados: ler({dias: dezembro(2025).filter(d => d[0] !== '2025-12-25')})}, {dados: ler({dias: dezembro(2026).filter(d => d[0] !== '2026-12-25')})}]);
  const antes = H.M().analisar({ini: '2026-12-01', fim: '2026-12-31', f: {tipo: 'loja'}, modo: 'semana', mes: {ano: 2026, mes: 12}});
  H.put('datas_especiais', {k: '2025-12-13|evento', data: '2025-12-13', nome: 'Evento da loja'});
  H.put('datas_especiais', {k: '2026-12-12|evento', data: '2026-12-12', nome: 'Evento da loja'});
  H.put('datas_especiais', {k: '2026-12-24|vespera', data: '2026-12-24', nome: 'Véspera de Natal'});
  const a = H.M().analisar({ini: '2026-12-01', fim: '2026-12-31', f: {tipo: 'loja'}, modo: 'semana', mes: {ano: 2026, mes: 12}});
  const d12 = a.dias.find(x => x.d === '2026-12-12'), d24 = a.dias.find(x => x.d === '2026-12-24');
  igual([d12.esp[0].nome, d12.espE[0].nome], ['Evento da loja', 'Evento da loja']);
  const c = d12.espComp[0];
  igual([c.data, c.v, c.vA, c.cmp.tipo], ['2025-12-13', 111000, 112000, 'perdeu']);
  igual([d24.espComp.length, d24.espComp[0].data], [1, '2025-12-24'], 'feriado automático do ano anterior entra na comparação, sem repetir o cadastrado');
  H.put('datas_especiais', {k: '2026-12-12|inaug', data: '2026-12-12', nome: 'Inauguração'});
  igual(H.M().analisar({ini: '2026-12-12', fim: '2026-12-12', f: {tipo: 'loja'}, modo: 'semana'}).dias[0].espComp.find(x => x.nome === 'Inauguração').semAnterior, true);
  igual(a.acum, antes.acum, 'o acumulado continua dia da semana com dia da semana');
});
teste('feriados automáticos: fixos, vésperas e móveis pela Páscoa', () => {
  igual([C.pascoa(2025), C.pascoa(2026)], ['2025-04-20', '2026-04-05']);
  const f = C.feriados(2026), por = n => f.find(x => x.nome === n).data;
  igual([por('Véspera de Natal'), por('Carnaval (terça)'), por('Sexta-feira Santa'), por('Corpus Christi')], ['2026-12-24', '2026-02-17', '2026-04-03', '2026-06-04']);
  const H = historico('2027-01-10');
  igual(H.M().especial('2026-12-24').map(x => x.nome), ['Véspera de Natal']);
});
teste('dia fora do padrão: longe da mediana do mesmo dia da semana; precisa de 3 semanas', () => {
  const H = historico('2027-02-01');
  const dias = C.diasEntre('2026-11-01', '2026-12-31').map(d => [d, d === '2026-12-26' ? 210000 : d === '2026-12-19' ? 120000 : 100000]);
  H.importar([{dados: ler({dias})}]);
  const M = H.M();
  const f = M.foraDoPadrao('2026-12-26', {tipo: 'loja'});
  igual([f.ref, f.n, f.acima, Math.round(f.variacao * 100)], [100000, 6, true, 110]);
  igual(M.foraDoPadrao('2026-12-19', {tipo: 'loja'}), null, '+20% fica dentro do padrão (limite de 40%)');
  igual(M.foraDoPadrao('2026-11-08', {tipo: 'loja'}), null, 'menos de 3 semanas antes: sem conta');
  H.put('configuracoes', {k: 'limiteForaPadrao', valor: 0.15});
  verdade(H.M().foraDoPadrao('2026-12-19', {tipo: 'loja'}), 'o limite muda nas configurações');
});
teste('conferência: soma dos dias contra a planilha do mês inteiro (loja, vendedores e categorias)', () => {
  const H = historico('2026-12-20');
  const ds = diasDez(1, 3), dia = d => ({'ZE': 6000, 'LU': 4000});
  equipeDias(H, ds.map(d => [d, dia(d)]));
  ds.forEach(d => H.put('vendas_categoria', {k: d + '|060000', data: d, categoria_id: '060000', valor: 10000}));
  H.importar([{dados: ler({dias: ds.map(d => [d, 10000]), vendedores: [['ZE', 18000], ['LU', 12000]], categorias: [['060000 - PAPELARIA', 30000]]}), recorte: {tipo: 'loja'}}], {todos: 'manter'});
  H.dados.importacoes = [{k: 'i1', id: 'i1', recorte: 'loja', data_inicio: '2026-12-01', data_fim: '2026-12-03', total: 30000, importado_em: '2030-01-01'}];
  let c = H.M().conferencias()[0];
  igual([c.ok, c.itens.map(x => x.tipo === 'loja' ? x.dias : x.diferencas.length)], [true, [30000, 0, 0]]);
  H.put('vendas_pessoa', Object.assign({}, H.dados.vendas_pessoa.find(r => r.k === '2026-12-02|' + pid('ZE')), {valor: 6500}));
  c = H.M().conferencias()[0];
  igual(c.ok, false);
  igual(c.itens.find(x => x.tipo === 'pessoas').diferencas, [{nome: 'ZE', planilha: 18000, dias: 18500}]);
});

// =====================================================================
secao('Equipe por período e limpar função (próxima fase, Parte A)');
const aplicar = (H, ops) => ops.forEach(o => { if (o.del) H.dados[o.t] = (H.dados[o.t] || []).filter(r => r.k !== o.del); else H.put(o.t, o.put); });
const DEZ26 = {ini: '2026-12-01', fim: '2026-12-31'}, DEZ25 = {ini: '2025-12-01', fim: '2025-12-31'}, NOV26 = {ini: '2026-11-01', fim: '2026-11-30'};
const nomesEq = (M, e) => [...e.ids].map(id => M.pessoas.get(id).nome).sort();

teste('importar 2026 antes de 2025: o período mais recente continua sendo 2026', () => {
  const H = historico('2026-12-20');
  equipeDias(H, [['2026-12-02', {'NOVA DE 2026': 5000, 'FICOU NA LOJA': 5000}]]);
  equipeDias(H, [['2025-12-03', {'SAIU EM 2025': 4000, 'FICOU NA LOJA': 4000}]]);
  const M = EM(H);
  const r = M.equipeFiltro('recente', [DEZ25, DEZ26]), a = M.equipeFiltro('anterior', [DEZ26, DEZ25]);
  igual(nomesEq(M, r), ['FICOU NA LOJA', 'NOVA DE 2026']);
  igual(r.ocultos, 1, 'uma antiga oculta');
  igual(nomesEq(M, a), ['FICOU NA LOJA', 'SAIU EM 2025'], 'período anterior = o comparado');
  igual(M.equipeFiltro('todos', [DEZ26, DEZ25]).ids.size, 3);
});
teste('novembro x dezembro de 2026: mostra a equipe de dezembro', () => {
  const H = historico('2026-12-20');
  equipeDias(H, [['2026-12-05', {'SO DEZEMBRO': 5000}], ['2026-11-05', {'SO NOVEMBRO': 5000}]]);
  const M = EM(H);
  igual(nomesEq(M, M.equipeFiltro('recente', [NOV26, DEZ26])), ['SO DEZEMBRO']);
  igual(nomesEq(M, M.equipeFiltro('recente', [DEZ26, NOV26])), ['SO DEZEMBRO'], 'a ordem não importa');
});
teste('pessoa antiga oculta: vendas e histórico continuam iguais', () => {
  const H = historico('2026-12-20');
  equipeDias(H, [['2025-12-03', {'ANTIGA PESSOA': 4000, 'ATUAL PESSOA': 1000}], ['2026-12-03', {'ATUAL PESSOA': 3000}]]);
  funcao(H, 'ANTIGA PESSOA', 'Vendedor');
  const M = EM(H), antes = M.vendedorMes(pid('ANTIGA PESSOA'), 2025, 12).realizado;
  verdade(!M.equipeFiltro('recente', [DEZ26, DEZ25]).ids.has(pid('ANTIGA PESSOA')), 'oculta no período recente');
  igual(M.vendedorMes(pid('ANTIGA PESSOA'), 2025, 12).realizado, antes);
  igual(antes, 4000);
  igual(M.funcaoEm(pid('ANTIGA PESSOA'), '2025-12-03'), 'Vendedor');
  igual(M.semFuncao(M.equipeFiltro('recente', [DEZ26]).ids).map(p => p.nome), ['ATUAL PESSOA'], 'aviso de sem função conta só a equipe atual');
});
teste('vendedor novo, na escala e sem venda: aparece na lista', () => {
  const H = historico('2026-12-20');
  equipeDias(H, [['2026-12-02', {'VETERANA LOJA': 5000}]]);
  const txt = CAB + '04/12/2026;NOVATO DA SILVA;Loja;Dia todo;\n05/12/2026;NOVATO DA SILVA;Mezanino;Dia todo;';
  const sem = escala(H, txt);
  igual(sem.registros.length, 0, 'sem associar, nome desconhecido fica de fora');
  const pl = escala(H, txt, {assoc: new Map([[C.nrm('NOVATO DA SILVA'), Es.NOVA]])});
  igual(pl.registros.length, 2);
  igual(pl.pessoasNovas.map(p => p.nome), ['NOVATO DA SILVA']);
  aplicar(H, Es.operacoes(pl, EM(H)));
  const M = EM(H), e = M.equipeFiltro('recente', [DEZ26, DEZ25]);
  igual(nomesEq(M, e), ['NOVATO DA SILVA', 'VETERANA LOJA']);
  verdade(!e.aviso, 'dezembro tem venda: sem aviso');
});
teste('período sem venda por pessoa: usa o último que tiver e avisa', () => {
  const H = historico('2027-01-03');
  equipeDias(H, [['2026-12-02', {'EQUIPE DEZEMBRO': 5000}], ['2026-11-02', {'EQUIPE NOVEMBRO': 5000}]]);
  const M = EM(H), jan = {ini: '2027-01-01', fim: '2027-01-31'};
  const e = M.equipeFiltro('recente', [jan, {ini: '2026-01-02', fim: '2026-02-01'}]);
  igual(nomesEq(M, e), ['EQUIPE DEZEMBRO']);
  igual([e.aviso.pedido.ini, e.ini, e.fim], ['2027-01-01', '2026-12-01', '2026-12-31']);
});
teste('limpar todos e desfazer: todas as funções voltam (com as datas de início)', () => {
  const H = historico('2026-12-20');
  equipeDias(H, [['2026-12-02', {'PESSOA UM': 5000, 'PESSOA DOIS': 5000, 'VENDEDOR PONTOCOM': 100}]]);
  funcao(H, 'PESSOA UM', 'Auxiliar'); funcao(H, 'PESSOA UM', 'Vendedor', '2026-06-01'); funcao(H, 'PESSOA DOIS', 'Caixa');
  const antes = JSON.stringify(H.dados.funcoes_pessoa.slice().sort((a, b) => a.k < b.k ? -1 : 1));
  const vendasAntes = JSON.stringify(H.dados.vendas_pessoa_dia || H.dados.pessoa_dia || null);
  const M = EM(H), pl = M.planejarLimpeza([...M.pessoas.keys()]);
  igual(pl.pessoas.length, 2, 'conta Online (automática) não é limpa');
  aplicar(H, pl.ops);
  const M2 = EM(H);
  igual([M2.funcaoEm(pid('PESSOA UM'), '2026-12-02'), M2.funcaoEm(pid('PESSOA DOIS'), '2026-12-02'), M2.funcaoEm(pid('VENDEDOR PONTOCOM'), '2026-12-02')], ['Sem função', 'Sem função', 'Online']);
  igual(M2.vendedorMes(pid('PESSOA UM'), 2026, 12).realizado, 5000, 'vendas não mudam');
  aplicar(H, pl.desfazer);
  igual(JSON.stringify(H.dados.funcoes_pessoa.slice().sort((a, b) => a.k < b.k ? -1 : 1)), antes);
  igual(JSON.stringify(H.dados.vendas_pessoa_dia || H.dados.pessoa_dia || null), vendasAntes);
});
teste('limpar todos com filtro ativo: pessoas ocultas não mudam', () => {
  const H = historico('2026-12-20');
  equipeDias(H, [['2025-12-03', {'OCULTA ANTIGA': 4000}], ['2026-12-03', {'VISIVEL ATUAL': 3000}]]);
  funcao(H, 'OCULTA ANTIGA', 'Vendedor'); funcao(H, 'VISIVEL ATUAL', 'Vendedor');
  const M = EM(H), vis = M.equipeFiltro('recente', [DEZ26, DEZ25]);
  aplicar(H, M.planejarLimpeza([...vis.ids]).ops);
  const M2 = EM(H);
  igual([M2.funcaoEm(pid('VISIVEL ATUAL'), '2026-12-03'), M2.funcaoEm(pid('OCULTA ANTIGA'), '2026-12-03')], ['Sem função', 'Vendedor']);
});

// =====================================================================
secao('Gráficos do vendedor (Parte B)');
const escDia = (H, nome, d, sit, turno) => H.put('escala', {k: d + '|' + pid(nome), data: d, pessoa_id: pid(nome), situacao: sit, turno: turno || 'Dia todo'});
teste('dia de mezanino: o cartão compara com a média de mezanino dele, não com a de loja', () => {
  const H = historico('2026-12-20');
  equipeDias(H, [['2026-12-01', {'MATHEUS TESTE': 10000, 'OUTRO VEND': 5000}], ['2026-12-02', {'MATHEUS TESTE': 10000, 'OUTRO VEND': 5000}],
    ['2026-12-03', {'MATHEUS TESTE': 4000, 'OUTRO VEND': 5000}], ['2026-12-04', {'MATHEUS TESTE': 2000, 'OUTRO VEND': 5000}]]);
  funcao(H, 'MATHEUS TESTE', 'Vendedor'); funcao(H, 'OUTRO VEND', 'Vendedor');
  escDia(H, 'MATHEUS TESTE', '2026-12-01', 'Loja'); escDia(H, 'MATHEUS TESTE', '2026-12-02', 'Loja');
  escDia(H, 'MATHEUS TESTE', '2026-12-03', 'Mezanino'); escDia(H, 'MATHEUS TESTE', '2026-12-04', 'Mezanino');
  const M = EM(H), r = M.vendedorMes(pid('MATHEUS TESTE'), 2026, 12), c = M.cartaoDiaPessoa(r, '2026-12-03');
  igual([c.escala, c.mezanino, c.ref.texto, c.ref.valor], ['Mezanino', true, 'da média dele em dias de mezanino', 3000]);
  igual(Math.round(c.difMedia * 1000), 333, '4.000 contra a média de 3.000 = 33% acima');
  igual(c.posicao, {pos: 2, de: 2, funcao: 'Vendedor'});
  const l = M.cartaoDiaPessoa(r, '2026-12-01');
  igual([l.ref.texto, l.ref.valor, l.difMedia, l.posicao.pos], ['da média dele em dias de loja', 10000, 0, 1]);
});
teste('dia sem planilha: "sem dados", nunca zero; sem escala: "escala não informada"', () => {
  const H = historico('2026-12-20');
  equipeDias(H, [['2026-12-01', {'ANA TESTE': 6000}], ['2026-12-03', {'ANA TESTE': 4000}]]);
  const M = EM(H), r = M.vendedorMes(pid('ANA TESTE'), 2026, 12);
  const c2 = M.cartaoDiaPessoa(r, '2026-12-02');
  igual([c2.semDados, c2.v, c2.posicao, c2.difMedia], [true, null, null, null], 'dia não importado');
  const c1 = M.cartaoDiaPessoa(r, '2026-12-01');
  igual([c1.escala, c1.ref.texto], ['Loja (sem marca)', 'da média dele em dias de loja'], 'vendeu e não tem marca: conta como loja');
  igual(M.cartaoDiaPessoa(r, '2026-12-15').semDados, true, 'dia sem importação nenhuma');
});
teste('mês a mês: o mês atual incompleto não é o pior; melhor, pior e maior queda pela média por dia', () => {
  const H = historico('2026-12-03');
  equipeDias(H, [['2026-09-10', {'BIA TESTE': 9000}], ['2026-10-10', {'BIA TESTE': 12000}], ['2026-10-11', {'BIA TESTE': 12000}],
    ['2026-11-10', {'BIA TESTE': 6000}], ['2026-12-01', {'BIA TESTE': 1000}]]);
  const M = EM(H), mm = M.mesAMes(pid('BIA TESTE'), {ano: 2026, mes: 12}, 6);
  igual(mm.map(x => x.mes), [9, 10, 11, 12]);
  const de = m => mm.find(x => x.mes === m);
  igual([de(12).completo, !!de(12).pior], [false, false], 'dezembro (em andamento) nunca é o pior');
  igual([!!de(10).melhor, !!de(11).pior], [true, true]);
  igual([de(10).total, de(10).dias, de(10).mediaDia], [24000, 2, 12000]);
  igual(Math.round(de(11).queda * 100), -50, 'maior queda: de 12.000 para 6.000 por dia');
});
teste('ritmo da meta: o que já devia ter vendido até o último dia com venda', () => {
  const H = historico('2026-12-20');
  equipeDias(H, diasDez(1, 10).map(d => [d, {'RITMO TESTE': 9000}]));
  H.put('metas', {k: Mo.kMeta(2026, 12, 'pessoa', pid('RITMO TESTE')), valor: 3000000});
  const M = EM(H), r = M.vendedorMes(pid('RITMO TESTE'), 2026, 12), rt = M.ritmoPessoa(r);
  const abertos = C.diasDoMes(2026, 12).filter(d => M.estado(d) !== 'fechada').length;
  const esperado = C.distribuir(3000000, Array(abertos).fill(1)).slice(0, 10).reduce((a, b) => a + b, 0);
  igual([rt.ate, rt.esperado, rt.realizado], ['2026-12-10', esperado, 90000]);
  verdade(rt.dif < 0, 'abaixo do ritmo');
});

secao('Escala simples e meta padrão do vendedor');
teste('escala simples: vendeu sem marca = loja; não vendeu sem marca = folga (fora dos dias trabalhados); mezanino marcado vale', () => {
  const H = historico('2026-12-20');
  equipeDias(H, diasDez(1, 6).map(d => [d, d === '2026-12-04' ? {'OUTRA': 5000} : {'ANA ESC': 10000, 'OUTRA': 5000}]));
  H.put('escala', {k: '2026-12-02|' + pid('ANA ESC'), data: '2026-12-02', pessoa_id: pid('ANA ESC'), situacao: 'Mezanino', turno: 'Dia todo'});
  const M = EM(H), v = M.vendedorMes(pid('ANA ESC'), 2026, 12);
  igual(M.situacaoDia(pid('ANA ESC'), '2026-12-01'), {sit: 'Loja', implicito: true});
  igual(M.situacaoDia(pid('ANA ESC'), '2026-12-04'), {sit: 'Folga', implicito: true});
  igual(M.situacaoDia(pid('ANA ESC'), '2026-12-02'), {sit: 'Mezanino', implicito: false});
  igual([v.diasTrabalhados, v.diasLoja, v.diasMezanino, v.realizado, v.mediaLoja, v.mediaMezanino], [5, 4, 1, 50000, 10000, 10000]);
  igual(v.folgaComVenda.length, 0, 'folga automática nunca tem venda');
  igual(v.origemRestantes, 'escala', 'com marca no mês, dia futuro sem marca conta como loja');
  igual(v.restMezanino, 0);
});
teste('escala simples: registro antigo de Loja ou Folga gravado continua valendo', () => {
  const H = historico('2026-12-20');
  equipeDias(H, diasDez(1, 3).map(d => [d, {'BIA ESC': 10000, 'OUTRA': 5000}]));
  H.put('escala', {k: '2026-12-03|' + pid('BIA ESC'), data: '2026-12-03', pessoa_id: pid('BIA ESC'), situacao: 'Folga'});
  const v = EM(H).vendedorMes(pid('BIA ESC'), 2026, 12);
  igual([v.diasTrabalhados, v.folgaComVenda.length], [2, 1]);
});
teste('meta padrão do vendedor: quem vira vendedor depois já pega a meta; meta própria manda; outras funções não', () => {
  const H = historico('2026-12-20');
  equipeDias(H, diasDez(1, 3).map(d => [d, {'VEND A': 10000, 'NOVO VEND': 8000, 'AUX B': 3000}]));
  funcao(H, 'VEND A', 'Vendedor'); funcao(H, 'AUX B', 'Auxiliar');
  H.put('configuracoes', {k: 'metaPadraoVendedor|2026-12', valor: 12000000});
  H.put('metas', {k: Mo.kMeta(2026, 12, 'pessoa', pid('VEND A')), valor: 9000000});
  let M = EM(H);
  igual(M.metaPadraoVend(2026, 12), 12000000);
  igual(M.vendedorMes(pid('VEND A'), 2026, 12).meta, 9000000, 'meta própria');
  igual(M.vendedorMes(pid('AUX B'), 2026, 12).meta, null, 'auxiliar não pega a meta padrão');
  igual(M.vendedorMes(pid('NOVO VEND'), 2026, 12).meta, null, 'sem função ainda');
  funcao(H, 'NOVO VEND', 'Vendedor');
  M = EM(H);
  const v = M.vendedorMes(pid('NOVO VEND'), 2026, 12);
  igual([v.meta, v.metaPadrao], [12000000, true], 'virou vendedor: meta padrão');
  igual(M.metaEhPadrao(2026, 12, pid('NOVO VEND')), true);
  igual(M.vendedorMes(pid('NOVO VEND'), 2027, 1).meta, null, 'a meta padrão é só do mês');
});

console.log('\n' + ok + ' testes passaram, ' + falhas + ' falharam.');
process.exit(falhas ? 1 : 0);
