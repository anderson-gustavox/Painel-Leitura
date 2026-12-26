'use strict';
// ===== Metas: histórico na memória, contas do calendário e planejamento da importação =====
// Não usa tela nem banco: recebe os registros (como o MetasDB.carregarTudo devolve) e faz as contas.
(function (raiz) {
  const C = typeof module !== 'undefined' && module.exports ? require('./metas-core.js') : raiz.MetasCore;
  const {nrm, addDias, diasDoMes, diasEntre, equivalente, mesDe, isoDe, pad, compararDia, COMPARAVEL, distribuir, diaSemana} = C;

  const CONFIG_PADRAO = {limiteEmRisco: 0.9, minimoDias: 5, fechadosFixos: ['12-25', '01-01'], animacoes: true, limiteForaPadrao: 0.4};
  const kMeta = (ano, mes, tipo, item) => ano + '-' + pad(mes) + '|' + tipo + '|' + item;

  function criarModelo(dados, opts) {
    dados = dados || {};
    opts = opts || {};
    const L = t => dados[t] || [];
    const mapa = (t, chave) => new Map(L(t).map(r => [chave ? chave(r) : r.k, r]));
    const M = {
      get hoje() { return opts.hoje || C.hojeLocal(); }, // sempre o dia de agora: a página pode ficar aberta depois da meia-noite
      loja: mapa('vendas_loja'), grupoDia: mapa('vendas_grupo'), catDia: mapa('vendas_categoria'), pessoaDia: mapa('vendas_pessoa'),
      totais: mapa('totais_periodo'), pessoaCat: mapa('vendas_pessoa_categoria'), dias: mapa('dias_loja'),
      pessoas: mapa('pessoas'), categorias: mapa('categorias'), metas: mapa('metas'), anotacoes: mapa('anotacoes'),
      importacoes: L('importacoes').slice().sort((a, b) => a.importado_em < b.importado_em ? 1 : -1),
      funcoes: L('funcoes_pessoa'), metasAlt: L('metas_alteracoes'), datasEspeciais: L('datas_especiais'),
      escala: mapa('escala'), acompanhamentos: L('acompanhamentos'),
      config: Object.assign({}, CONFIG_PADRAO)
    };
    L('configuracoes').forEach(r => { M.config[r.k] = r.valor; });

    // Índices auxiliares
    M.catPorData = new Map();
    M.catDia.forEach(r => { const a = M.catPorData.get(r.data) || []; a.push(r); M.catPorData.set(r.data, a); });
    M.totaisPorPeriodo = new Map(); // 'categoria|ini|fim' -> [recs]
    M.totais.forEach(r => { const k = r.tipo + '|' + r.data_inicio + '|' + r.data_fim, a = M.totaisPorPeriodo.get(k) || []; a.push(r); M.totaisPorPeriodo.set(k, a); });
    M.nomeParaId = new Map();
    M.pessoas.forEach(p => { M.nomeParaId.set(nrm(p.nome), p.id); (p.outros_nomes || []).forEach(n => M.nomeParaId.set(nrm(n), p.id)); });

    M.grupoDe = cid => { const c = M.categorias.get(cid); return c ? c.grupo : C.grupoSugerido(cid).grupo; };
    M.fechadoFixo = d => (M.config.fechadosFixos || []).includes(d.slice(5));

    // Estado do dia: normal | parcial | fechada | futuro
    M.estado = d => {
      const r = M.dias.get(d), s = r && r.situacao;
      if (s === 'fechada') return 'fechada';
      if (s !== 'aberta' && M.fechadoFixo(d) && !M.loja.has(d)) return 'fechada';
      if (d > M.hoje) return 'futuro';
      if (s === 'aberta') return 'normal';
      if (s === 'parcial' || d === M.hoje) return 'parcial';
      return 'normal';
    };

    // Venda do dia conforme o filtro, em centavos; null = sem dados.
    // f: {tipo: 'loja'} | {tipo: 'grupo', id: 'Papelaria'} | {tipo: 'categoria', id: '060000'}
    M.valor = (d, f) => {
      if (!f || f.tipo === 'loja') { const r = M.loja.get(d); return r ? r.valor : null; }
      if (f.tipo === 'grupo') {
        const g = M.grupoDia.get(d + '|' + f.id);
        if (g) return g.valor;
        const cs = M.catPorData.get(d);
        return cs ? cs.reduce((s, r) => s + (M.grupoDe(r.categoria_id) === f.id ? r.valor : 0), 0) : null;
      }
      if (f.tipo === 'categoria') {
        const r = M.catDia.get(d + '|' + f.id);
        if (r) return r.valor;
        return M.catPorData.has(d) ? 0 : null;
      }
      return null;
    };

    // Total de um período exato vindo de uma planilha de vários dias (categorias do período).
    M.totalExato = (f, ini, fim) => {
      if (!f || f.tipo === 'loja') return null;
      const recs = M.totaisPorPeriodo.get('categoria|' + ini + '|' + fim);
      if (!recs) return null;
      if (f.tipo === 'grupo') return recs.reduce((s, r) => s + (M.grupoDe(r.item_id) === f.id ? r.valor : 0), 0);
      const r = recs.find(x => x.item_id === f.id);
      return r ? r.valor : 0;
    };

    // Soma de um conjunto de dias. Usa os dias um a um; se faltar algum, tenta o total de uma planilha
    // que cubra exatamente esse período. Nunca estima.
    M.soma = (datas, f) => {
      let v = 0, n = 0;
      const faltam = [];
      for (const d of datas) {
        const x = M.valor(d, f);
        if (x != null) { v += x; n++; } else if (M.estado(d) !== 'fechada') faltam.push(d);
      }
      if (!faltam.length) return {valor: v, completo: true, origem: 'dias', dias: n};
      if (datas.length && f && f.tipo !== 'loja') {
        const ord = datas.slice().sort(), ini = ord[0], fim = ord[ord.length - 1], set = new Set(datas);
        const buracos = diasEntre(ini, fim).filter(d => !set.has(d) && M.estado(d) !== 'fechada');
        const t = buracos.length ? null : M.totalExato(f, ini, fim);
        if (t != null) return {valor: t, completo: true, origem: 'periodo', dias: datas.length};
      }
      return {valor: v, completo: false, faltam, dias: n};
    };

    M.meta = (ano, mes, tipo, item) => { const r = M.metas.get(kMeta(ano, mes, tipo, item)); return r ? r.valor : null; };
    M.metaDoFiltro = (ano, mes, f) => !f || f.tipo === 'loja' ? M.meta(ano, mes, 'loja', 'loja') : f.tipo === 'grupo' ? M.meta(ano, mes, 'setor', f.id) : null;

    // Metas dos dias: a meta do mês dividida pelo peso de cada dia equivalente no ano anterior.
    // Loja fechada = 0. Sem dia equivalente: média daquele dia da semana no mês do ano anterior.
    M.metasDiarias = (ano, mes, f, meta) => {
      const dias = diasDoMes(ano, mes), ant = diasDoMes(ano - 1, mes), antSet = new Set(ant);
      const fonte = M.soma(ant, f).completo && ant.some(d => M.valor(d, f) != null) ? f : {tipo: 'loja'};
      const porSemana = [0, 1, 2, 3, 4, 5, 6].map(w => {
        const vs = ant.filter(d => diaSemana(d) === w && M.estado(d) !== 'fechada').map(d => M.valor(d, fonte)).filter(v => v != null);
        return vs.length ? vs.reduce((s, x) => s + x, 0) / vs.length : null;
      });
      const pesos = dias.map(d => {
        if (M.estado(d) === 'fechada') return 0;
        const e = equivalente(d, 'semana'), ve = antSet.has(e) && M.estado(e) !== 'fechada' ? M.valor(e, fonte) : null;
        if (ve != null && ve > 0) return ve;
        return porSemana[diaSemana(d)];
      });
      let usados = pesos;
      if (pesos.some(p => p == null) || !pesos.some(p => p > 0)) {
        const conhecidos = pesos.filter(p => p > 0), media = conhecidos.length ? conhecidos.reduce((s, x) => s + x, 0) / conhecidos.length : 1;
        usados = pesos.map((p, i) => p == null ? (M.estado(dias[i]) === 'fechada' ? 0 : media) : p);
      }
      const v = distribuir(meta, usados);
      return new Map(dias.map((d, i) => [d, v[i]]));
    };

    // ----- Datas especiais (só informação: o acumulado continua dia da semana com dia da semana) -----
    M.especiaisPorData = new Map();
    M.datasEspeciais.forEach(r => { (M.especiaisPorData.get(r.data) || M.especiaisPorData.set(r.data, []).get(r.data)).push(r); });
    // Feriados nacionais e vésperas entram sozinhos (sem gravar), a menos que a data já tenha um cadastro com o mesmo nome
    M.feriadosAuto = [];
    if (!(M.config && M.config.feriadosAuto === false)) for (let a = 2018; a <= 2035; a++) C.feriados(a).forEach(r => {
      const ja = M.especiaisPorData.get(r.data) || [];
      if (ja.some(x => nrm(x.nome) === nrm(r.nome))) return;
      M.feriadosAuto.push(r);
      (M.especiaisPorData.get(r.data) || M.especiaisPorData.set(r.data, []).get(r.data)).push(r);
    });
    M.especial = d => M.especiaisPorData.get(d) || null;
    // A mesma data especial (pelo nome) no ano anterior, se estiver cadastrada
    M.especialAnterior = r => [...M.datasEspeciais, ...M.feriadosAuto].find(x => nrm(x.nome) === nrm(r.nome) && +x.data.slice(0, 4) === +r.data.slice(0, 4) - 1) || null;
    M.comparacaoEspecial = (d, f) => {
      const es = M.especial(d);
      if (!es) return null;
      const r = [];
      es.forEach(x => {
        const ant = M.especialAnterior(x);
        if (!ant) { r.push({nome: x.nome, semAnterior: true}); return; }
        const v = M.valor(d, f), vA = M.valor(ant.data, f);
        r.push({nome: x.nome, data: ant.data, v, vA, cmp: compararDia({valor: v, estado: M.estado(d)}, {valor: vA, estado: M.estado(ant.data)}, false)});
      });
      return r;
    };

    // ----- Dia fora do padrão: longe da mediana do mesmo dia da semana nas semanas anteriores -----
    M.foraDoPadrao = (d, f) => {
      const v = M.valor(d, f);
      if (v == null || M.estado(d) !== 'normal') return null;
      const ref = [];
      for (let k = 1; k <= 8 && ref.length < 6; k++) {
        const x = addDias(d, -7 * k);
        if (M.estado(x) !== 'normal') continue;
        const vx = M.valor(x, f);
        if (vx != null && vx > 0) ref.push(vx);
      }
      if (ref.length < 3) return null;
      const o = ref.slice().sort((a, b) => a - b), med = o.length % 2 ? o[(o.length - 1) / 2] : (o[o.length / 2 - 1] + o[o.length / 2]) / 2;
      const variacao = (v - med) / med;
      if (Math.abs(variacao) < (M.config.limiteForaPadrao || 0.4)) return null;
      return {ref: Math.round(med), n: ref.length, variacao, acima: variacao > 0};
    };

    // ----- Conferência: soma dos dias contra o total da planilha do período inteiro -----
    // Para cada planilha de vários dias da loja toda: a loja (sempre), e vendedores e categorias quando há a venda de todos os dias.
    M.conferencias = (ini, fim) => {
      const diasPessoa = new Set();
      M.pessoaDia.forEach(r => { if ((r.fonte || 'loja') === 'loja') diasPessoa.add(r.data); });
      const out = [];
      M.importacoes.filter(i => i.recorte === 'loja' && i.data_inicio < i.data_fim && (!ini || (i.data_inicio <= fim && i.data_fim >= ini))).forEach(imp => {
        const ds = diasEntre(imp.data_inicio, imp.data_fim).filter(d => M.estado(d) !== 'fechada');
        const c = {imp, ini: imp.data_inicio, fim: imp.data_fim, itens: []};
        const somaLoja = ds.reduce((s, d) => s + (M.valor(d, {tipo: 'loja'}) || 0), 0), faltam = ds.filter(d => !M.loja.has(d));
        if (imp.total != null) c.itens.push({tipo: 'loja', nome: 'Venda da loja', planilha: imp.total, dias: somaLoja, completo: !faltam.length, faltam});
        const tot = tipo => [...M.totais.values()].filter(r => r.tipo === tipo && r.data_inicio === imp.data_inicio && r.data_fim === imp.data_fim);
        if (ds.every(d => diasPessoa.has(d))) {
          const difs = tot('pessoa').map(r => { let s = 0; ds.forEach(d => { const x = M.pessoaDia.get(d + '|' + r.item_id); if (x) s += x.valor; }); return {nome: (M.pessoas.get(r.item_id) || {nome: r.item_id}).nome, planilha: r.valor, dias: s}; });
          c.itens.push({tipo: 'pessoas', nome: 'Vendedores', conferidos: difs.length, diferencas: difs.filter(x => x.planilha !== x.dias)});
        } else c.itens.push({tipo: 'pessoas', nome: 'Vendedores', semDiario: ds.filter(d => !diasPessoa.has(d)).length});
        if (ds.every(d => M.catPorData.has(d))) {
          const difs = tot('categoria').map(r => { let s = 0; ds.forEach(d => { const x = M.catDia.get(d + '|' + r.item_id); if (x) s += x.valor; }); return {nome: (M.categorias.get(r.item_id) || {nome: r.item_id}).nome, planilha: r.valor, dias: s}; });
          c.itens.push({tipo: 'categorias', nome: 'Categorias', conferidos: difs.length, diferencas: difs.filter(x => x.planilha !== x.dias)});
        } else c.itens.push({tipo: 'categorias', nome: 'Categorias', semDiario: ds.filter(d => !M.catPorData.has(d)).length});
        c.ok = c.itens.every(x => x.tipo === 'loja' ? x.completo && x.planilha === x.dias : x.semDiario != null || !x.diferencas.length);
        c.conferivel = c.itens.some(x => x.tipo !== 'loja' && x.semDiario == null) || c.itens.some(x => x.tipo === 'loja' && x.planilha !== x.dias);
        out.push(c);
      });
      return out;
    };

    // ----- Análise de um período -----
    // p: {ini, fim, f, modo: 'semana'|'data'|número de dias, mes: {ano, mes} (modo mês) ou null}
    M.analisar = p => {
      const f = p.f || {tipo: 'loja'}, datas = diasEntre(p.ini, p.fim);
      const equiv = d => equivalente(d, p.modo || 'semana');
      const dentro = p.mes ? (e => { const x = mesDe(e); return x.ano === p.mes.ano - 1 && x.mes === p.mes.mes; }) : () => true;
      const temDadoLoja = d => M.loja.has(d);
      const dias = datas.map(d => {
        const e = equiv(d), est = M.estado(d), estE = M.estado(e), v = M.valor(d, f), vE = M.valor(e, f);
        const cmp = compararDia({valor: v, estado: est}, {valor: vE, estado: estE}, !dentro(e));
        const loja = M.valor(d, {tipo: 'loja'}), cs = M.catPorData.get(d);
        const somaCat = cs ? cs.reduce((s, r) => s + r.valor, 0) : null;
        return {d, e, est, estE, v, vE, cmp, foraDoMes: !dentro(e), anot: M.anotacoes.get(d) || null,
          divergeCategorias: somaCat != null && loja != null && somaCat !== loja ? {categorias: somaCat, loja} : null,
          esp: M.especial(d), espE: M.especial(e), espComp: M.comparacaoEspecial(d, f), fora: M.foraDoPadrao(d, f)};
      });

      // Acumulado: só dias já importados (e fechados) contra os dias equivalentes.
      const cand = dias.filter(x => x.est === 'normal' && !x.foraDoMes && x.estE !== 'fechada' && x.estE !== 'parcial' && (x.v != null || temDadoLoja(x.d)));
      const atual = M.soma(cand.map(x => x.d), f), anterior = M.soma(cand.map(x => x.e), f);
      const acum = {dias: cand.length, atual, anterior, datasAtuais: cand.map(x => x.d), datasAnteriores: cand.map(x => x.e)};
      if (atual.completo && anterior.completo && cand.length) {
        acum.dif = atual.valor - anterior.valor;
        acum.pct = C.variacao(atual.valor, anterior.valor);
      }
      // O que falta importar para comparar
      const faltaAnt = dias.filter(x => x.est === 'normal' && x.v != null && !x.foraDoMes && x.vE == null && x.estE !== 'fechada').map(x => x.e);
      const res = {p, f, dias, acum, faltaAnterior: anterior.completo ? [] : (f.tipo === 'loja' ? faltaAnt : acum.datasAnteriores), faltaAtual: atual.completo ? [] : acum.datasAtuais};
      res.faltaAnterior = [...new Set(res.faltaAnterior)].sort();

      // Meta e projeção (só no modo mês)
      if (p.mes) {
        const {ano, mes} = p.mes, meta = M.metaDoFiltro(ano, mes, f);
        const comDados = dias.filter(x => x.est !== 'fechada' && x.est !== 'futuro' && (x.v != null || temDadoLoja(x.d)));
        const real = M.soma(comDados.map(x => x.d), f);
        const completos = comDados.filter(x => x.est === 'normal');
        const realCompl = M.soma(completos.map(x => x.d), f);
        const antMes = M.soma(diasDoMes(ano - 1, mes), f);
        const restantes = dias.filter(x => x.d >= M.hoje && x.est !== 'fechada' && !(x.est === 'normal' && x.v != null)).length;
        const proj = real.completo ? C.projecaoLoja({
          realizado: real.valor,
          realizadoComparavel: atual.completo ? atual.valor : 0,
          anteriorEquivalente: anterior.completo ? anterior.valor : 0,
          anteriorMes: antMes.completo ? antMes.valor : 0,
          diasComDados: completos.length,
          mediaDia: realCompl.completo && completos.length ? realCompl.valor / completos.length : null,
          diasRestantes: restantes,
          minimoDias: M.config.minimoDias
        }) : null;
        const realizado = real.completo ? real.valor : null;
        res.meta = {
          valor: meta, realizado, completo: real.completo, faltamDados: real.faltam || [],
          anteriorMes: antMes.completo ? antMes.valor : null, restantes, proj,
          situacao: realizado == null ? (meta == null ? 'semmeta' : 'cedo') : C.situacao(meta, realizado, proj, M.config),
          pctMeta: meta && realizado != null ? realizado / meta : null,
          falta: meta != null && realizado != null ? meta - realizado : null,
          necessario: realizado != null ? C.necessarioDia(meta, realizado, restantes) : null
        };
        if (meta != null && f.tipo !== 'categoria') {
          const md = M.metasDiarias(ano, mes, f, meta);
          dias.forEach(x => { x.metaDia = md.get(x.d); if (x.v != null && x.est === 'normal') x.metaOk = x.v >= x.metaDia; });
        }
      }
      return res;
    };

    return M;
  }

  // ===================== Planejamento da importação =====================
  // Monta o que um arquivo vai gravar, conferindo com o histórico (M) e com o que os arquivos anteriores do mesmo lote vão gravar (sobre).
  // recorte: {tipo: 'loja'} | {tipo: 'grupo', id} | {tipo: 'categoria', id} | {tipo: 'pessoa', id, nome}
  // Devolve {escritas, conflitos, novos, iguais, avisos, status}
  const TABELA_DE = {loja: 'vendas_loja', grupoDia: 'vendas_grupo', catDia: 'vendas_categoria', pessoaDia: 'vendas_pessoa', totais: 'totais_periodo', pessoaCat: 'vendas_pessoa_categoria', dias: 'dias_loja'};

  function planejar(item, recorte, M, sobre, opts) {
    opts = opts || {};
    const P = item.dados, impId = opts.impId, agora = opts.agora || new Date().toISOString(), hoje = opts.hoje || M.hoje;
    const ini = item.periodo.ini, fim = item.periodo.fim, diario = ini === fim;
    const escritas = [], conflitos = [], avisos = [];
    let novos = 0, iguais = 0;
    const atual = (m, k) => sobre && sobre[m] && sobre[m].has(k) ? sobre[m].get(k) : M[m].get(k);
    const decisoes = opts.decisoes || {};

    // Grava um valor de venda, conferindo com o que já existe.
    const valorDe = (m, rec, rotulo) => {
      const ant = atual(m, rec.k);
      if (ant && ant.valor === rec.valor) { iguais++; return; }
      rec.importacao_id = impId;
      if (ant) {
        const dec = decisoes[m + ':' + rec.k] || opts.decisaoTodos;
        conflitos.push({m, k: rec.k, rotulo, antigo: ant.valor, novo: rec.valor, decisao: dec || null});
        if (dec !== 'novo') return;
      } else novos++;
      escritas.push({t: TABELA_DE[m], m, rec});
    };

    // Pessoas e categorias novas
    const pessoasNovas = [], catsNovas = [], funcoesNovas = [];
    const idPessoa = nome => {
      const n = nrm(nome);
      let id = M.nomeParaId.get(n) || (sobre && sobre.nomes && sobre.nomes.get(n));
      if (id) return id;
      id = 'p:' + n;
      const esp = C.contaEspecial(nome);
      pessoasNovas.push({k: id, id, nome, outros_nomes: [], data_entrada: ini, data_saida: null, especial: esp || ''});
      if (esp) funcoesNovas.push({k: id + '|0000-00-00', pessoa_id: id, funcao: esp, data_inicio: '0000-00-00', automatica: true});
      if (sobre && sobre.nomes) sobre.nomes.set(n, id);
      return id;
    };
    const idCategoria = c => {
      if (!M.categorias.has(c.id) && !(sobre && sobre.cats && sobre.cats.has(c.id))) {
        const g = C.grupoSugerido(c.nome);
        catsNovas.push({k: c.id, id: c.id, nome: c.nome, nome_original: c.original, grupo: g.grupo, confirmada: g.confirmada});
        if (sobre && sobre.cats) sobre.cats.add(c.id);
      }
      return c.id;
    };

    const t = recorte.tipo;
    // --- Dias ---
    for (const d of P.dias) {
      if (t === 'loja') valorDe('loja', {k: d.data, data: d.data, valor: d.resultado}, 'Loja em ' + C.isoBR(d.data));
      else if (t === 'grupo') valorDe('grupoDia', {k: d.data + '|' + recorte.id, data: d.data, grupo: recorte.id, valor: d.resultado}, recorte.id + ' em ' + C.isoBR(d.data));
      else if (t === 'categoria') valorDe('catDia', {k: d.data + '|' + recorte.id, data: d.data, categoria_id: recorte.id, valor: d.resultado}, 'Categoria em ' + C.isoBR(d.data));
      else if (t === 'pessoa') { const id = recorte.id || idPessoa(recorte.nome); valorDe('pessoaDia', {k: d.data + '|' + id, data: d.data, pessoa_id: id, valor: d.resultado, fonte: 'pessoa'}, (recorte.nome || id) + ' em ' + C.isoBR(d.data)); }
    }

    // --- Vendedores ---
    if (P.vendedores && t !== 'pessoa') {
      // Pessoas unidas podem vir com os dois nomes na mesma planilha: soma antes de gravar.
      const porId = new Map();
      for (const v of P.vendedores) { const id = idPessoa(v.nome), x = porId.get(id); if (x) x.valor += v.valor; else porId.set(id, {nome: v.nome, valor: v.valor}); }
      for (const [id, v] of porId) {
        if (t === 'loja') {
          if (diario) valorDe('pessoaDia', {k: ini + '|' + id, data: ini, pessoa_id: id, valor: v.valor, fonte: 'loja'}, v.nome + ' em ' + C.isoBR(ini));
          else valorDe('totais', {k: 'pessoa|' + ini + '|' + fim + '|' + id, tipo: 'pessoa', data_inicio: ini, data_fim: fim, item_id: id, valor: v.valor}, v.nome + ' no período');
        } else {
          const tp = t === 'grupo' ? 'grupo' : 'categoria';
          valorDe('pessoaCat', {k: ini + '|' + fim + '|' + id + '|' + tp + '|' + recorte.id, data_inicio: ini, data_fim: fim, pessoa_id: id, tipo: tp, item_id: recorte.id, valor: v.valor}, v.nome + ' (' + recorte.id + ') no período');
        }
      }
    }

    // --- Categorias ---
    if (P.categorias) {
      for (const c of P.categorias) {
        const cid = idCategoria(c);
        if (t === 'pessoa') {
          const id = recorte.id || idPessoa(recorte.nome);
          valorDe('pessoaCat', {k: ini + '|' + fim + '|' + id + '|categoria|' + cid, data_inicio: ini, data_fim: fim, pessoa_id: id, tipo: 'categoria', item_id: cid, valor: c.valor}, (recorte.nome || id) + ' em ' + c.nome);
        } else if (t === 'categoria' && cid !== recorte.id) continue;
        else if (diario) valorDe('catDia', {k: ini + '|' + cid, data: ini, categoria_id: cid, valor: c.valor}, c.nome + ' em ' + C.isoBR(ini));
        else valorDe('totais', {k: 'categoria|' + ini + '|' + fim + '|' + cid, tipo: 'categoria', data_inicio: ini, data_fim: fim, item_id: cid, valor: c.valor}, c.nome + ' no período');
      }
    }

    // --- Avisos de recorte ---
    const vendReais = (P.vendedores || []).filter(v => v.valor !== 0);
    const catsComVenda = (P.categorias || []).filter(c => c.valor !== 0);
    const gruposComVenda = new Set(catsComVenda.map(c => M.categorias.has(c.id) ? M.categorias.get(c.id).grupo : C.grupoSugerido(c.nome).grupo));
    if (t === 'loja') {
      if (P.vendedores && P.vendedores.length > 1 && vendReais.length === 1) avisos.push('Só uma pessoa tem venda: esta planilha pode estar filtrada por pessoa.');
      if (catsComVenda.length && gruposComVenda.size === 1 && (P.categorias || []).length > 3) avisos.push('Só há venda de ' + [...gruposComVenda][0] + ': esta planilha pode estar filtrada por grupo.');
      const comAntigo = conflitos.filter(c => c.m === 'loja');
      const sA = comAntigo.reduce((s, c) => s + c.antigo, 0), sN = comAntigo.reduce((s, c) => s + c.novo, 0);
      if (comAntigo.length && sA > 0 && sN < sA * 0.9) avisos.push('O total é bem menor que o já registrado para esses dias (' + C.reais(sN) + ' contra ' + C.reais(sA) + '). Esta planilha está filtrada?');
    }
    if (t === 'grupo' && [...gruposComVenda].some(g => g !== recorte.id)) avisos.push('Há venda de categorias fora de ' + recorte.id + ': confira o recorte.');
    if (t === 'pessoa' && vendReais.length > 1) avisos.push('A aba de vendedores tem ' + vendReais.length + ' pessoas com venda: confira se a planilha está filtrada só por esta pessoa.');

    // --- Dias da loja: parcial quando a planilha foi tirada antes de o dia acabar ---
    if (t === 'loja') {
      const dataImp = opts.dataImportacao || hoje;
      for (const d of P.dias) {
        const ant = atual('dias', d.data);
        if (ant && !ant.auto) continue; // marcado à mão: não mexe
        const situ = d.data >= dataImp ? 'parcial' : 'aberta';
        if (ant && ant.situacao === situ) continue;
        if (!ant && situ === 'aberta') continue;
        escritas.push({t: 'dias_loja', m: 'dias', rec: {k: d.data, data: d.data, situacao: situ, auto: true, importacao_id: impId}});
      }
    }

    // --- Produtos (gravados junto; só a lista, sem conferir valor a valor) ---
    const produtos = [];
    if (P.produtos && (novos || conflitos.some(c => c.decisao === 'novo'))) {
      const rid = recorte.id || '';
      for (const p of P.produtos) {
        produtos.push({t: 'produtos_vendidos', rec: {k: ini + '|' + fim + '|' + t + '|' + rid + '|' + p.codigo, data_inicio: ini, data_fim: fim, recorte: t, recorte_id: rid, produto_id: p.codigo, descricao: p.descricao, quantidade: p.qtd, valor: p.valor, importacao_id: impId}});
        produtos.push({t: 'produtos', rec: {k: p.codigo, id: p.codigo, isbn_ou_codigo: p.codigo, descricao: p.descricao, grupo: null, importacao_id: impId}});
      }
    }

    const pendentes = conflitos.filter(c => !c.decisao).length;
    let status = 'pronto';
    if (pendentes) status = 'conflito';
    else if (!novos && !conflitos.some(c => c.decisao === 'novo') && !escritas.some(e => e.t === 'dias_loja')) status = 'jaimportado';
    return {
      escritas: escritas.concat(
        pessoasNovas.map(rec => ({t: 'pessoas', rec})), funcoesNovas.map(rec => ({t: 'funcoes_pessoa', rec})),
        catsNovas.map(rec => ({t: 'categorias', rec})), produtos),
      conflitos, novos, iguais, avisos, status, pendentes, pessoasNovas, catsNovas
    };
  }

  // Aplica as escritas de um plano na sobreposição do lote (para o próximo arquivo do lote enxergar).
  function sobrepor(sobre, plano) {
    for (const e of plano.escritas) if (e.m) { (sobre[e.m] = sobre[e.m] || new Map()).set(e.rec.k, e.rec); }
  }
  const novaSobreposicao = () => ({nomes: new Map(), cats: new Set()});

  // Impressão digital de um arquivo: dois arquivos iguais no mesmo lote = repetido.
  const digital = (item, recorte) => [recorte.tipo, recorte.id || '', item.periodo.ini, item.periodo.fim, item.dados.total, item.dados.dias.length].join('|');

  // Sugere o recorte olhando o conteúdo (a planilha não diz o filtro usado).
  function sugerirRecorte(P, M) {
    const vend = (P.vendedores || []).filter(v => v.valor !== 0 && !C.contaEspecial(v.nome));
    if ((P.vendedores || []).length > 0 && vend.length === 1 && (P.vendedores || []).filter(v => v.valor !== 0).length === 1) {
      const id = M.nomeParaId.get(nrm(vend[0].nome));
      return {tipo: 'pessoa', id: id || '', nome: vend[0].nome, sugerido: true};
    }
    const cats = (P.categorias || []).filter(c => c.valor !== 0);
    if (cats.length === 1 && (P.categorias || []).length > 1) return {tipo: 'categoria', id: cats[0].id, nome: cats[0].nome, sugerido: true};
    const gs = new Set(cats.map(c => M.categorias.has(c.id) ? M.categorias.get(c.id).grupo : C.grupoSugerido(c.nome).grupo));
    if (cats.length > 1 && gs.size === 1 && (P.categorias || []).length > cats.length) return {tipo: 'grupo', id: [...gs][0], sugerido: true};
    return {tipo: 'loja'};
  }

  const API = {criarModelo, planejar, sobrepor, novaSobreposicao, digital, sugerirRecorte, kMeta, CONFIG_PADRAO, TABELA_DE};
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.MetasModelo = API;
})(typeof self !== 'undefined' ? self : this);
