'use strict';
// ===== Metas: leitura da planilha de faturamento do sistema base =====
// Cada bloco fica numa aba: Totalizadores, Vendas por data, Vendas por vendedor, Vendas por categoria, Produtos vendidos.
// As colunas são achadas pelo nome do cabeçalho (nunca pela posição). Valor ilegível ou coluna sumida = erro, nunca valor errado.
(function (raiz) {
  const C = typeof module !== 'undefined' && module.exports ? require('./metas-core.js') : raiz.MetasCore;
  const {nrm, centavos, brIso, separarCategoria, isoDe, ultimoDia} = C;

  // Abas e colunas esperadas (nomes sem acento e em minúsculas). A primeira lista são as obrigatórias.
  const MODELO = {
    data: {aba: ['vendas por data'], obrig: {data: ['diario', 'data', 'dia'], resultado: ['resultado']}, opc: {vendas: ['vendas'], devol: ['devolucoes']}},
    vend: {aba: ['vendas por vendedor'], obrig: {nome: ['vendedor'], liquido: ['liquido r$', 'liquido']}, opc: {bruta: ['venda bruta r$'], desc: ['descontos'], devol: ['devolucoes r$', 'devolucoes']}},
    cat: {aba: ['vendas por categoria'], obrig: {nome: ['categoria'], liquido: ['liquido r$', 'liquido']}, opc: {venda: ['venda r$'], devol: ['devolucoes']}},
    prod: {aba: ['produtos vendidos'], obrig: {codigo: ['codigo'], qtd: ['qtd. vendida', 'qtd vendida', 'quantidade'], valor: ['venda total']}, opc: {desc: ['descricao']}},
    tot: {aba: ['totalizadores'], obrig: {resultado: ['resultado']}, opc: {empresa: ['empresa'], bruto: ['faturamento bruto r$'], desconto: ['desconto r$'], liquido: ['faturamento liquido r$'], cupons: ['cupons'], itens: ['itens'], ticket: ['ticket medio'], devol: ['devolucoes']}}
  };
  const ROTULO = {data: 'Vendas por data', vend: 'Vendas por vendedor', cat: 'Vendas por categoria', prod: 'Produtos vendidos', tot: 'Totalizadores'};
  const COL = {data: 'Diário', resultado: 'Resultado', nome: 'nome', liquido: 'Líquido R$', codigo: 'Código', qtd: 'Qtd. Vendida', valor: 'Venda Total'};

  class ErroPlanilha extends Error {}

  // Converte a célula de data (texto DD/MM/AAAA, número de série do Excel ou Date) para ISO.
  function dataCelula(v, X) {
    if (typeof v === 'number' && X && X.SSF) { const p = X.SSF.parse_date_code(v); return p && p.y > 1990 ? isoDe(p.y, p.m, p.d) : ''; }
    if (v instanceof Date) return isoDe(v.getUTCFullYear(), v.getUTCMonth() + 1, v.getUTCDate());
    return brIso(v);
  }

  // Acha a linha de cabeçalho (nas 10 primeiras) e devolve {linhas: [{chave: valor, _n: nº da linha}], faltam: [...]}
  function lerTabela(rows, def) {
    const todas = Object.assign({}, def.obrig, def.opc);
    let hi = -1, idx = null, melhor = -1;
    for (let i = 0; i < Math.min(rows.length, 10); i++) {
      const h = (rows[i] || []).map(nrm), x = {};
      let achou = 0;
      for (const k in todas) { const j = h.findIndex(c => todas[k].includes(c)); if (j >= 0) { x[k] = j; if (k in def.obrig) achou++; } }
      if (achou > melhor) { melhor = achou; hi = i; idx = x; }
    }
    const faltam = Object.keys(def.obrig).filter(k => !idx || idx[k] == null);
    if (faltam.length) return {faltam, linhas: []};
    const linhas = [];
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i] || [];
      if (r.every(c => String(c).trim() === '')) continue;
      const o = {_n: i + 1};
      for (const k in idx) o[k] = r[idx[k]];
      linhas.push(o);
    }
    return {faltam: [], linhas};
  }

  const ehTotal = v => /^total\b|^totais\b|^total geral/.test(nrm(v));

  function valor(o, k, aba) {
    const c = centavos(o[k]);
    if (c === null) return 0;
    if (Number.isNaN(c)) throw new ErroPlanilha('Valor ilegível na aba "' + aba + '", linha ' + o._n + ': "' + o[k] + '".');
    return c;
  }

  // Lê um workbook do SheetJS. Devolve {dias, vendedores, categorias, produtos, totais, periodo, avisos}
  // ou lança ErroPlanilha com mensagem clara.
  function lerWorkbook(wb, X) {
    X = X || raiz.XLSX;
    if (!wb || !wb.SheetNames || !wb.SheetNames.length) throw new ErroPlanilha('O arquivo está vazio.');
    const abas = {};
    wb.SheetNames.forEach(n => { abas[nrm(n)] = wb.Sheets[n]; });
    const linhasAba = chave => {
      const ws = MODELO[chave].aba.map(a => abas[a]).find(Boolean);
      return ws ? X.utils.sheet_to_json(ws, {header: 1, raw: true, defval: ''}) : null;
    };
    const avisos = [];

    // --- Vendas por data (obrigatória) ---
    const rd = linhasAba('data');
    if (!rd) throw new ErroPlanilha('Não parece o relatório de faturamento: falta a aba "Vendas por data".');
    const td = lerTabela(rd, MODELO.data);
    if (td.faltam.length) throw new ErroPlanilha('A aba "Vendas por data" mudou: não achei a coluna ' + td.faltam.map(k => '"' + COL[k] + '"').join(' e ') + '. Nada foi importado deste arquivo.');
    const porDia = new Map();
    for (const o of td.linhas) {
      if (ehTotal(o.data)) continue;
      const d = dataCelula(o.data, X);
      if (!d) throw new ErroPlanilha('Data ilegível na aba "Vendas por data", linha ' + o._n + ': "' + o.data + '".');
      const res = valor(o, 'resultado', 'Vendas por data');
      const it = porDia.get(d) || {data: d, resultado: 0, vendas: 0, devol: 0};
      if (porDia.has(d)) avisos.push('A data ' + C.isoBR(d) + ' aparece mais de uma vez; os valores foram somados.');
      it.resultado += res;
      if (o.vendas != null) it.vendas += valor(o, 'vendas', 'Vendas por data');
      if (o.devol != null) it.devol += valor(o, 'devol', 'Vendas por data');
      porDia.set(d, it);
    }
    const dias = [...porDia.values()].sort((a, b) => a.data < b.data ? -1 : 1);

    // --- Vendedores (opcional) ---
    let vendedores = null;
    const rv = linhasAba('vend');
    if (rv) {
      const tv = lerTabela(rv, MODELO.vend);
      if (tv.faltam.length) avisos.push('A aba "Vendas por vendedor" mudou (falta ' + tv.faltam.map(k => '"' + COL[k] + '"').join(', ') + '); os vendedores deste arquivo ficaram de fora.');
      else {
        const m = new Map();
        for (const o of tv.linhas) {
          const nome = String(o.nome == null ? '' : o.nome).replace(/\s+/g, ' ').trim();
          if (!nome || ehTotal(nome)) continue;
          const k = nrm(nome), it = m.get(k) || {nome, valor: 0, linhas: 0};
          it.valor += valor(o, 'liquido', 'Vendas por vendedor'); it.linhas++;
          m.set(k, it);
        }
        vendedores = [...m.values()];
      }
    } else avisos.push('Sem a aba "Vendas por vendedor".');

    // --- Categorias (opcional) ---
    let categorias = null;
    const rc = linhasAba('cat');
    if (rc) {
      const tc = lerTabela(rc, MODELO.cat);
      if (tc.faltam.length) avisos.push('A aba "Vendas por categoria" mudou (falta ' + tc.faltam.map(k => '"' + COL[k] + '"').join(', ') + '); as categorias deste arquivo ficaram de fora.');
      else {
        const m = new Map();
        for (const o of tc.linhas) {
          if (!String(o.nome).trim() || ehTotal(o.nome)) continue;
          const c = separarCategoria(o.nome), it = m.get(c.id) || Object.assign(c, {valor: 0});
          it.valor += valor(o, 'liquido', 'Vendas por categoria');
          m.set(c.id, it);
        }
        categorias = [...m.values()];
      }
    } else avisos.push('Sem a aba "Vendas por categoria".');

    // --- Produtos (opcional). Devolução vem numa linha à parte: quantidade negativa e valor positivo. ---
    let produtos = null;
    const rp = linhasAba('prod');
    if (rp) {
      const tp = lerTabela(rp, MODELO.prod);
      if (tp.faltam.length) avisos.push('A aba "Produtos vendidos" mudou (falta ' + tp.faltam.map(k => '"' + COL[k] + '"').join(', ') + '); os produtos deste arquivo ficaram de fora.');
      else {
        const m = new Map();
        for (const o of tp.linhas) {
          const cod = String(o.codigo == null ? '' : o.codigo).trim();
          if (!cod || ehTotal(cod)) continue;
          const q = centavos(o.qtd);
          if (q == null || Number.isNaN(q)) throw new ErroPlanilha('Quantidade ilegível na aba "Produtos vendidos", linha ' + o._n + ': "' + o.qtd + '".');
          let v = valor(o, 'valor', 'Produtos vendidos');
          if (q < 0 && v > 0) v = -v;
          const it = m.get(cod) || {codigo: cod, descricao: String(o.desc || '').trim(), qtd: 0, valor: 0};
          it.qtd += q / 100; it.valor += v;
          if (!it.descricao && o.desc) it.descricao = String(o.desc).trim();
          m.set(cod, it);
        }
        produtos = [...m.values()].map(p => Object.assign(p, {qtd: Math.round(p.qtd * 1000) / 1000}));
      }
    }

    // --- Totalizadores (opcional) ---
    let totais = null;
    const rt = linhasAba('tot');
    if (rt) {
      const tt = lerTabela(rt, MODELO.tot);
      const o = tt.linhas[0];
      if (!tt.faltam.length && o) {
        totais = {empresa: String(o.empresa || '').trim(), resultado: valor(o, 'resultado', 'Totalizadores')};
        for (const k of ['bruto', 'desconto', 'liquido', 'devol', 'ticket']) if (o[k] != null) totais[k] = valor(o, k, 'Totalizadores');
        for (const k of ['cupons', 'itens']) if (o[k] != null) { const c = centavos(o[k]); totais[k] = c == null || Number.isNaN(c) ? null : c / 100; }
      }
    }

    // --- Conferência entre blocos ---
    const soma = a => a.reduce((s, x) => s + (x.resultado != null ? x.resultado : x.valor), 0);
    const sDias = soma(dias);
    if (totais && dias.length && totais.resultado !== sDias)
      throw new ErroPlanilha('Os totais não batem: a soma dos dias (' + C.reais(sDias) + ') é diferente do Resultado dos Totalizadores (' + C.reais(totais.resultado) + '). Confira se o modelo mudou. Nada foi importado deste arquivo.');
    if (categorias && dias.length && soma(categorias) !== sDias) avisos.push('A soma das categorias (' + C.reais(soma(categorias)) + ') é diferente da soma dos dias (' + C.reais(sDias) + ').');
    if (vendedores && dias.length && soma(vendedores) !== sDias) avisos.push('A soma dos vendedores (' + C.reais(soma(vendedores)) + ') é diferente da soma dos dias (' + C.reais(sDias) + ').');

    const periodo = dias.length ? {ini: dias[0].data, fim: dias[dias.length - 1].data, origem: 'datas'} : null;
    return {dias, vendedores, categorias, produtos, totais, periodo, total: sDias, avisos};
  }

  // Data no nome do arquivo (último recurso). O nome padrão faturamento_AAAAMMDDhhmmss é a hora da exportação, então é ignorado.
  function periodoDoNome(nome) {
    const s = String(nome || '');
    if (/faturamento_\d{14}/i.test(s)) return null;
    const achar = t => {
      let m = t.match(/(\d{4})[-_.](\d{2})[-_.](\d{2})/);
      if (m) return chk(+m[1], +m[2], +m[3]);
      m = t.match(/(\d{2})[-_.](\d{2})[-_.](\d{4})/);
      if (m) return chk(+m[3], +m[2], +m[1]);
      return '';
    };
    const chk = (a, m, d) => m >= 1 && m <= 12 && d >= 1 && d <= ultimoDia(a, m) ? isoDe(a, m, d) : '';
    const partes = s.split(/\s+a\s+|_a_|\s*até\s*/i);
    const ini = achar(partes[0]), fim = partes[1] ? achar(partes[1]) : ini;
    return ini && fim && ini <= fim ? {ini, fim, origem: 'nome'} : null;
  }

  // Lê um arquivo (ArrayBuffer/Uint8Array) do Excel.
  function lerArquivo(dados, nome, X) {
    X = X || raiz.XLSX;
    const u8 = dados instanceof Uint8Array ? dados : new Uint8Array(dados);
    if (!u8.length) throw new ErroPlanilha('O arquivo está vazio.');
    let wb;
    try { wb = X.read(u8, {type: 'array', cellDates: false, dense: false}); } catch (e) { throw new ErroPlanilha('Arquivo corrompido ou não é uma planilha do Excel.'); }
    const r = lerWorkbook(wb, X);
    if (!r.periodo) r.periodo = periodoDoNome(nome);
    return r;
  }

  const API = {lerWorkbook, lerArquivo, periodoDoNome, ErroPlanilha, ROTULO};
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.MetasPlanilha = API;
})(typeof self !== 'undefined' ? self : this);
