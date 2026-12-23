'use strict';
// ===== Metas: núcleo de cálculo (sem tela, sem banco) =====
// Datas são sempre texto 'AAAA-MM-DD' e as contas usam UTC, então o fuso do computador
// nunca muda uma venda de dia. Valores são centavos inteiros.
(function (raiz) {
  const MS = 86400000;
  const pad = n => String(n).padStart(2, '0');

  // ----- Datas -----
  const isoN = s => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / MS; // nº do dia
  const nIso = n => new Date(n * MS).toISOString().slice(0, 10);
  const addDias = (s, k) => nIso(isoN(s) + k);
  const difDias = (a, b) => isoN(b) - isoN(a); // b - a
  const diaSemana = s => new Date(isoN(s) * MS).getUTCDay(); // 0 = domingo
  const hojeLocal = (d = new Date()) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const ultimoDia = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate(); // m de 1 a 12
  const isoDe = (a, m, d) => a + '-' + pad(m) + '-' + pad(d);
  const diasEntre = (ini, fim) => { const r = []; for (let n = isoN(ini), f = isoN(fim); n <= f; n++) r.push(nIso(n)); return r; };
  const diasDoMes = (a, m) => diasEntre(isoDe(a, m, 1), isoDe(a, m, ultimoDia(a, m)));
  const mesDe = s => ({ano: +s.slice(0, 4), mes: +s.slice(5, 7)});
  const somaMes = (a, m, k) => { const t = a * 12 + (m - 1) + k; return {ano: Math.floor(t / 12), mes: t % 12 + 1}; };
  const isoBR = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '';
  const isoBRc = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '';
  const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

  // 'DD/MM/AAAA' (ou D/M/AAAA) para ISO; devolve '' se não for uma data de verdade.
  function brIso(t) {
    const m = String(t == null ? '' : t).trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) return '';
    const d = +m[1], me = +m[2], a = +m[3];
    if (me < 1 || me > 12 || d < 1 || d > ultimoDia(a, me)) return '';
    return isoDe(a, me, d);
  }

  // Dia equivalente no ano anterior.
  // 'semana': 364 dias antes (52 semanas exatas: terça com terça).
  // 'data': mesmo dia e mês do ano anterior (29/02 vira 28/02).
  // número: deslocamento manual em dias.
  function equivalente(s, modo) {
    if (typeof modo === 'number') return addDias(s, -modo);
    if (modo === 'data') {
      const a = +s.slice(0, 4) - 1, m = +s.slice(5, 7), d = Math.min(+s.slice(8, 10), ultimoDia(a, m));
      return isoDe(a, m, d);
    }
    return addDias(s, -364);
  }

  // Feriados nacionais, vésperas e datas do comércio de um ano. Os móveis saem da Páscoa.
  function pascoa(a) {
    const b = a % 19, c = Math.floor(a / 100), d = a % 100, e = Math.floor(c / 4), f = c % 4, g = Math.floor((c + 8) / 25), h = Math.floor((c - g + 1) / 3);
    const i = (19 * b + c - e - h + 15) % 30, k = Math.floor(d / 4), l = d % 4, m = (32 + 2 * f + 2 * Math.floor(k) - i - l) % 7;
    const n = Math.floor((b + 11 * i + 22 * m) / 451), mes = Math.floor((i + m - 7 * n + 114) / 31), dia = ((i + m - 7 * n + 114) % 31) + 1;
    return isoDe(a, mes, dia);
  }
  const FIXOS = [['01-01', 'Ano Novo'], ['04-21', 'Tiradentes'], ['05-01', 'Dia do Trabalho'], ['09-07', 'Independência'], ['10-12', 'Nossa Senhora Aparecida / Dia das Crianças'], ['11-02', 'Finados'], ['11-15', 'Proclamação da República'], ['11-20', 'Consciência Negra'], ['12-24', 'Véspera de Natal'], ['12-25', 'Natal'], ['12-31', 'Véspera de Ano Novo']];
  function feriados(a) {
    const r = FIXOS.map(([md, nome]) => ({data: a + '-' + md, nome, auto: true}));
    const p = pascoa(a);
    r.push({data: addDias(p, -48), nome: 'Carnaval (segunda)', auto: true}, {data: addDias(p, -47), nome: 'Carnaval (terça)', auto: true},
      {data: addDias(p, -2), nome: 'Sexta-feira Santa', auto: true}, {data: addDias(p, 60), nome: 'Corpus Christi', auto: true});
    return r;
  }

  // Junta datas soltas em intervalos contínuos: [['2025-12-02','2025-12-05'], ...]
  function intervalos(datas) {
    const ds = [...new Set(datas)].sort(), r = [];
    for (const d of ds) {
      const u = r[r.length - 1];
      if (u && difDias(u[1], d) === 1) u[1] = d; else r.push([d, d]);
    }
    return r;
  }
  const textoIntervalos = datas => intervalos(datas).map(([a, b]) => a === b ? isoBR(a) : isoBR(a) + ' a ' + isoBR(b)).join('; ');

  // ----- Valores -----
  // Lê um valor escrito como '1.234,56', '-5.745,16', '15695' ou número. Devolve centavos ou null (vazio) ou NaN (ilegível).
  function centavos(v) {
    if (typeof v === 'number') return isFinite(v) ? Math.round(v * 100) : NaN;
    let s = String(v == null ? '' : v).replace(/\u00a0/g, ' ').trim().replace(/^R\$\s*/, '').replace(/\s/g, '');
    if (!s) return null;
    let neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    if (s[0] === '-') { neg = !neg; s = s.slice(1); } else if (s[s.length - 1] === '-') { neg = !neg; s = s.slice(0, -1); }
    if (s.includes(',')) {
      if (!/^\d{1,3}(\.\d{3})*,\d+$|^\d+,\d+$/.test(s)) return NaN;
      s = s.replace(/\./g, '').replace(',', '.');
    } else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    else if (!/^\d+(\.\d+)?$/.test(s)) return NaN;
    const c = Math.round(parseFloat(s) * 100);
    return neg ? -c : c;
  }
  const fmtR = new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'});
  const fmtP = new Intl.NumberFormat('pt-BR', {minimumFractionDigits: 1, maximumFractionDigits: 1});
  const fmtN = new Intl.NumberFormat('pt-BR');
  const reais = c => c == null ? '—' : fmtR.format(c / 100);
  const reaisSinal = c => (c > 0 ? '+' : c < 0 ? '-' : '') + fmtR.format(Math.abs(c) / 100);
  const pct = x => x == null || !isFinite(x) ? '—' : fmtP.format(x * 100) + '%';
  const pctSinal = x => (x > 0 ? '+' : x < 0 ? '-' : '') + fmtP.format(Math.abs(x) * 100) + '%';

  // Divide um total em partes proporcionais aos pesos, em centavos, somando exatamente o total.
  function distribuir(total, pesos) {
    const W = pesos.reduce((s, w) => s + (w > 0 ? w : 0), 0);
    if (!W) return pesos.map(() => 0);
    const exato = pesos.map(w => (w > 0 ? w : 0) * total / W);
    const base = exato.map(Math.floor);
    let resto = total - base.reduce((s, x) => s + x, 0);
    const ordem = exato.map((x, i) => [x - base[i], i]).filter(([, i]) => pesos[i] > 0).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    for (let k = 0; resto > 0 && ordem.length; k = (k + 1) % ordem.length, resto--) base[ordem[k][1]]++;
    return base;
  }

  // ----- Categorias, grupos e contas especiais -----
  const GRUPOS = ['Livraria', 'Papelaria', 'Informática e Games'];
  // '070000 - BRINQUEDOS/BEBES' -> {id: '070000', nome: 'BRINQUEDOS/BEBES'}
  function separarCategoria(t) {
    const s = String(t == null ? '' : t).trim(), m = s.match(/^(\d+)\s*-\s*(.+)$/);
    return m ? {id: m[1], nome: m[2].trim(), original: s} : {id: nrm(s), nome: s, original: s};
  }
  // Grupo sugerido para uma categoria nova. confirmada = false quando caiu em Papelaria só por eliminação.
  function grupoSugerido(nome) {
    const n = nrm(nome);
    if (/^l\s*\./.test(n) || /\blivros?\b|quadrinho|revista/.test(n)) return {grupo: 'Livraria', confirmada: true};
    if (/informatica|games?\b|midias?\b|eletronico/.test(n)) return {grupo: 'Informática e Games', confirmada: true};
    if (/migracao/.test(n)) return {grupo: 'Papelaria', confirmada: true};
    return {grupo: 'Papelaria', confirmada: false};
  }
  // Contas do sistema que não são pessoas.
  function contaEspecial(nome) {
    const n = nrm(nome);
    if (/^vendedor\s*ponto\s*com$|^vendedor\s*\.?\s*com$/.test(n)) return 'Online';
    if (/^venda\s*lj\s*\d*$/.test(n)) return 'Venda da loja';
    return '';
  }
  const FUNCOES = ['Vendedor', 'Auxiliar', 'Caixa', 'Coordenador', 'Avulso']; // Avulso: venda de troca de outras lojas, sem meta nem ranking

  function nrm(s) { return String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim(); }

  // ----- Comparação de um dia -----
  // a = {valor (centavos ou null), estado}, b = idem do dia equivalente.
  // estado: 'normal' | 'parcial' | 'fechada' | 'futuro'
  // foraDoMes: o equivalente caiu em outro mês (só no modo mês).
  // Devolve {tipo, dif, pct}. tipo: ganhou | perdeu | empate | sembase | fechada | parcial | semdados | futuro | semequiv | semanterior
  function compararDia(a, b, foraDoMes) {
    if (a.estado === 'futuro') return {tipo: 'futuro'};
    if (a.estado === 'fechada') return {tipo: 'fechada', quem: 'atual'};
    if (a.estado === 'parcial') return {tipo: 'parcial'};
    if (a.valor == null) return {tipo: 'semdados'};
    if (foraDoMes) return {tipo: 'semequiv'};
    if (b.estado === 'fechada') return {tipo: 'fechada', quem: 'anterior'};
    if (b.estado === 'parcial') return {tipo: 'parcial', quem: 'anterior'};
    if (b.valor == null) return {tipo: 'semanterior'};
    const dif = a.valor - b.valor;
    if (b.valor === 0) return {tipo: 'sembase', dif};
    return {tipo: dif > 0 ? 'ganhou' : dif < 0 ? 'perdeu' : 'empate', dif, pct: dif / b.valor};
  }
  const COMPARAVEL = new Set(['ganhou', 'perdeu', 'empate', 'sembase']);
  function fraseDia(c) {
    if (c.tipo === 'ganhou') return 'Ganhou por ' + fmtP.format(c.pct * 100) + '% (' + reaisSinal(c.dif) + ')';
    if (c.tipo === 'perdeu') return 'Perdeu por ' + fmtP.format(-c.pct * 100) + '% (' + reaisSinal(c.dif) + ')';
    if (c.tipo === 'empate') return 'Empatou (mesmo valor)';
    if (c.tipo === 'sembase') return 'Sem base (ano anterior zerado)';
    return '';
  }

  // Diferença em % com "sem base" quando o anterior é zero.
  const variacao = (atual, anterior) => anterior ? (atual - anterior) / anterior : null;

  // ----- Projeção e situação -----
  // Loja e setores: projeção = realizado × (total do mês no ano anterior / total do ano anterior nos dias equivalentes).
  // Sem ano anterior: média por dia aberto × dias abertos restantes (projeção simples).
  function projecaoLoja(o) {
    // o: {realizado, realizadoComparavel, anteriorEquivalente, anteriorMes, diasComDados, mediaDia, diasRestantes, minimoDias}
    if (o.diasComDados < o.minimoDias) return {cedo: true};
    if (o.anteriorMes > 0 && o.anteriorEquivalente > 0 && o.realizadoComparavel > 0) {
      const p = Math.round(o.realizadoComparavel * o.anteriorMes / o.anteriorEquivalente);
      return {valor: Math.max(p, o.realizado), simples: false};
    }
    if (o.mediaDia != null) return {valor: Math.round(o.realizado + o.mediaDia * o.diasRestantes), simples: true};
    return {cedo: true};
  }
  // Vendedor: realizado + média por dia de loja × dias de loja restantes + média por dia de mezanino × dias de mezanino restantes.
  function projecaoVendedor(o) {
    const mLoja = o.diasLoja ? o.vendaLoja / o.diasLoja : null;
    const mMez = o.diasMezanino ? o.vendaMezanino / o.diasMezanino : null;
    const mGeral = (o.diasLoja + o.diasMezanino) ? (o.vendaLoja + o.vendaMezanino) / (o.diasLoja + o.diasMezanino) : 0;
    const avisoMez = o.restMezanino > 0 && mMez == null;
    const valor = Math.round(o.realizado + (mLoja ?? mGeral) * o.restLoja + (mMez ?? mGeral) * o.restMezanino);
    return {valor, avisoMezanino: avisoMez};
  }
  // situacao: batida | caminho | risco | abaixo | cedo | semmeta
  function situacao(meta, realizado, proj, cfg) {
    if (meta == null) return 'semmeta';
    if (realizado >= meta) return 'batida';
    if (!proj || proj.cedo) return 'cedo';
    const r = proj.valor / meta;
    if (r >= 1) return 'caminho';
    if (r >= cfg.limiteEmRisco) return 'risco';
    return 'abaixo';
  }
  const SITUACAO = {batida: 'Batida', caminho: 'No caminho', risco: 'Em risco', abaixo: 'Abaixo', cedo: 'Cedo para projetar', semmeta: 'Sem meta', semdias: 'Falta informar os dias'};
  // Necessário por dia; null quando não há dias restantes.
  const necessarioDia = (meta, realizado, dias) => meta == null ? null : realizado >= meta ? 0 : dias > 0 ? Math.ceil((meta - realizado) / dias) : null;

  const API = {
    MS, pad, isoN, nIso, addDias, difDias, diaSemana, hojeLocal, ultimoDia, isoDe, diasEntre, diasDoMes, mesDe, somaMes,
    isoBR, isoBRc, brIso, SEM, SEMANA, MESES, equivalente, feriados, pascoa, intervalos, textoIntervalos,
    centavos, reais, reaisSinal, pct, pctSinal, fmtN, distribuir,
    GRUPOS, separarCategoria, grupoSugerido, contaEspecial, FUNCOES, nrm,
    compararDia, COMPARAVEL, fraseDia, variacao, projecaoLoja, projecaoVendedor, situacao, SITUACAO, necessarioDia
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.MetasCore = API;
})(typeof self !== 'undefined' ? self : this);
