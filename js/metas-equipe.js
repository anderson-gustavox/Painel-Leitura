'use strict';
// ===== Metas: contas da equipe (vendedores, funções, projeção por pessoa) =====
// Acrescenta funções ao modelo criado por MetasModelo.criarModelo. Sem tela e sem banco.
// Regras: nunca divide um total de período pelos dias; nunca conta um dia duas vezes;
// escala simples: dia sem marca com venda = loja; sem marca e sem venda = folga; sem planilha = não informado.
(function (raiz) {
  const C = typeof module !== 'undefined' && module.exports ? require('./metas-core.js') : raiz.MetasCore;
  const {nrm, diasDoMes, diasEntre, ultimoDia, isoDe, pad, diaSemana} = C;
  const AUSENCIA = new Set(['Folga', 'Férias', 'Falta']);
  const ESPECIAIS = ['Online', 'Venda da loja'];
  const media = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;

  function estender(M) {
    // ----- Índices -----
    M.diasComPessoas = new Set();          // dias com planilha de um dia da loja toda (lista todo mundo que vendeu)
    M.pessoaDiaPorPessoa = new Map();      // pid -> [recs]
    M.pessoaDia.forEach(r => {
      if ((r.fonte || 'loja') === 'loja') M.diasComPessoas.add(r.data);
      const a = M.pessoaDiaPorPessoa.get(r.pessoa_id) || []; a.push(r); M.pessoaDiaPorPessoa.set(r.pessoa_id, a);
    });
    M.periodosPessoa = new Map();          // 'ini|fim' -> {ini, fim, valores: Map(pid -> valor)}
    M.totais.forEach(r => {
      if (r.tipo !== 'pessoa') return;
      const k = r.data_inicio + '|' + r.data_fim, p = M.periodosPessoa.get(k) || {ini: r.data_inicio, fim: r.data_fim, valores: new Map()};
      p.valores.set(r.item_id, (p.valores.get(r.item_id) || 0) + r.valor);
      M.periodosPessoa.set(k, p);
    });
    M.funcoesPorPessoa = new Map();
    M.funcoes.slice().sort((a, b) => a.data_inicio < b.data_inicio ? -1 : 1).forEach(f => {
      const a = M.funcoesPorPessoa.get(f.pessoa_id) || []; a.push(f); M.funcoesPorPessoa.set(f.pessoa_id, a);
    });

    // ----- Funções -----
    // A primeira função escolhida vale para todo o histórico; mudanças depois têm data de início.
    M.funcaoEm = (pid, d) => {
      const fs = M.funcoesPorPessoa.get(pid);
      if (!fs || !fs.length) return 'Sem função';
      let f = fs[0].funcao;
      for (const x of fs) if (x.data_inicio <= d) f = x.funcao;
      return f;
    };
    // ids (opcional): só quem está nesse conjunto (ex.: a equipe do período mais recente)
    M.semFuncao = ids => [...M.pessoas.values()].filter(p => !M.funcoesPorPessoa.has(p.id) && (!ids || ids.has(p.id)));

    // Equipe do período mais recente: o mês da venda por pessoa mais nova (dia ou total de período).
    // Ex.: com dezembro de 2025 e dezembro de 2026 importados, vale dezembro de 2026.
    M.equipeRecente = () => {
      let ult = '';
      M.pessoaDia.forEach(r => { if (r.data > ult) ult = r.data; });
      M.periodosPessoa.forEach(p => { if (p.fim > ult) ult = p.fim; });
      if (!ult) return null;
      const {ano, mes} = C.mesDe(ult), ini = isoDe(ano, mes, 1), fim = isoDe(ano, mes, ultimoDia(ano, mes)), ids = new Set();
      M.pessoaDia.forEach(r => { if (r.data >= ini && r.data <= fim) ids.add(r.pessoa_id); });
      M.periodosPessoa.forEach(p => { if (p.ini <= fim && p.fim >= ini) p.valores.forEach((_, pid) => ids.add(pid)); });
      [...ids].forEach(pid => { const s = M.saida(pid); if (s && s < ini) ids.delete(pid); });
      return {ano, mes, ini, fim, ids};
    };

    // ----- Equipe por período (Gerenciar equipe, cadastro de metas, avisos de "Sem função") -----
    // Quem vendeu (planilha de um dia ou de vários dias) ou está na escala entre ini e fim.
    // Quem saiu antes do período fica de fora. Ocultar não apaga nada.
    M.idsDoPeriodo = (ini, fim) => {
      const ids = new Set(); let comVenda = false;
      M.pessoaDia.forEach(r => { if (r.data >= ini && r.data <= fim) { ids.add(r.pessoa_id); comVenda = true; } });
      M.periodosPessoa.forEach(p => { if (p.ini <= fim && p.fim >= ini) { p.valores.forEach((_, pid) => ids.add(pid)); comVenda = true; } });
      M.escala.forEach(e => { if (e.data >= ini && e.data <= fim) ids.add(e.pessoa_id); });
      [...ids].forEach(pid => { const s = M.saida(pid); if (!M.pessoas.has(pid) || (s && s < ini)) ids.delete(pid); });
      return {ids, comVenda};
    };
    // Última data com venda por pessoa até 'ate' (ou em todo o histórico)
    M.ultimaVendaPessoa = ate => {
      let ult = '';
      M.pessoaDia.forEach(r => { if (r.data > ult && (!ate || r.data <= ate)) ult = r.data; });
      M.periodosPessoa.forEach(p => { const f = ate && p.fim > ate ? (p.ini <= ate ? ate : '') : p.fim; if (f > ult) ult = f; });
      return ult;
    };
    // periodos: os períodos da comparação aberta, em qualquer ordem ([{ini, fim}, ...]).
    // O mais recente é o de data final mais nova (a ordem de importação não importa).
    // qual: 'recente' | 'anterior' | 'todos'. Sem venda por pessoa no período pedido, usa o último mês
    // que tiver e avisa (quem está na escala do período pedido continua entrando).
    M.equipeFiltro = (qual, periodos) => {
      const todos = [...M.pessoas.values()].map(p => p.id);
      const ord = (periodos || []).filter(p => p && p.ini && p.fim).slice().sort((a, b) => a.fim < b.fim ? 1 : a.fim > b.fim ? -1 : 0);
      if (qual === 'todos' || !ord.length) return {qual: 'todos', ids: new Set(todos), ocultos: 0, total: todos.length};
      const pedido = qual === 'anterior' ? (ord[1] || ord[0]) : ord[0];
      let {ids, comVenda} = M.idsDoPeriodo(pedido.ini, pedido.fim), usado = pedido, aviso = null;
      if (!comVenda) {
        const ult = M.ultimaVendaPessoa(pedido.fim) || M.ultimaVendaPessoa();
        if (ult) {
          const {ano, mes} = C.mesDe(ult);
          usado = {ini: isoDe(ano, mes, 1), fim: isoDe(ano, mes, ultimoDia(ano, mes))};
          const r = M.idsDoPeriodo(usado.ini, usado.fim);
          ids.forEach(pid => r.ids.add(pid)); ids = r.ids;
          aviso = {pedido, usado};
        }
      }
      return {qual, ini: usado.ini, fim: usado.fim, pedido, ids, aviso, ocultos: todos.length - ids.size, total: todos.length};
    };

    // Limpar função: a pessoa volta para "Sem função". Vendas, metas, escala e anotações não mudam.
    // Devolve as operações e as do "Desfazer" (as funções exatamente como estavam, com as datas de início).
    M.planejarLimpeza = pids => {
      const alvo = [...new Set(pids)].filter(pid => M.pessoas.has(pid) && !M.pessoas.get(pid).especial && (M.funcoesPorPessoa.get(pid) || []).length);
      const recs = alvo.flatMap(pid => M.funcoesPorPessoa.get(pid));
      return {pessoas: alvo, ops: recs.map(r => ({t: 'funcoes_pessoa', del: r.k})), desfazer: recs.map(r => ({t: 'funcoes_pessoa', put: Object.assign({}, r)}))};
    };

    // Entrada: a marcada à mão, ou o primeiro dia com venda diária, ou o início da primeira planilha.
    M.entrada = pid => {
      const p = M.pessoas.get(pid) || {};
      if (p.data_entrada_manual) return p.data_entrada_manual;
      const ds = (M.pessoaDiaPorPessoa.get(pid) || []).filter(r => r.valor !== 0).map(r => r.data).sort();
      return ds[0] || p.data_entrada || '0000-00-00';
    };
    M.saida = pid => (M.pessoas.get(pid) || {}).data_saida || null;

    // ----- Venda da pessoa -----
    // Valor de um dia: o registrado; 0 se há planilha de um dia da loja toda e a pessoa não aparece; null = sem dados.
    M.vendaPessoaDia = (pid, d) => {
      const r = M.pessoaDia.get(d + '|' + pid);
      if (r) return r.valor;
      return M.diasComPessoas.has(d) ? 0 : null;
    };
    // Total de um conjunto de dias, cobrindo com totais de período (que caibam inteiros) e depois com os dias.
    M.cobrirPessoa = (pid, datas) => {
      const falta = new Set(datas);
      let valor = 0;
      const periodos = [...M.periodosPessoa.values()].sort((a, b) => C.difDias(b.ini, b.fim) - C.difDias(a.ini, a.fim));
      for (const p of periodos) {
        const ds = diasEntre(p.ini, p.fim).filter(d => M.estado(d) !== 'fechada');
        if (!ds.length || !ds.every(d => falta.has(d))) continue;
        valor += p.valores.get(pid) || 0;
        ds.forEach(d => falta.delete(d));
      }
      for (const d of [...falta]) { const v = M.vendaPessoaDia(pid, d); if (v != null) { valor += v; falta.delete(d); } }
      return {valor, completo: falta.size === 0, faltam: [...falta].sort()};
    };

    const escalaDe = (pid, d) => M.escala.get(d + '|' + pid) || null;
    const kRest = (ano, mes, pid) => 'restantes|' + ano + '-' + pad(mes) + '|' + pid;
    M.diasRestantesManual = (ano, mes, pid) => {
      const v = M.config[kRest(ano, mes, pid)];
      if (v != null && v !== '') return +v;
      const t = M.config[kRest(ano, mes, '*')];
      return t != null && t !== '' ? +t : null;
    };
    M.kRestantes = kRest;

    // Meta padrão do vendedor no mês: vale para quem é Vendedor no mês e não tem meta própria (inclusive quem virar vendedor depois).
    const kPadrao = (ano, mes) => 'metaPadraoVendedor|' + ano + '-' + pad(mes);
    M.kMetaPadraoVend = kPadrao;
    M.metaPadraoVend = (ano, mes) => { const v = M.config[kPadrao(ano, mes)]; return v != null && v !== '' && !Number.isNaN(+v) ? +v : null; };
    M.metaPessoa = (ano, mes, pid, funcao) => {
      const propria = M.meta(ano, mes, 'pessoa', pid);
      if (propria != null) return propria;
      const fimMes = isoDe(ano, mes, ultimoDia(ano, mes));
      const f = funcao || M.funcaoEm(pid, fimMes < M.hoje ? fimMes : M.hoje);
      return f === 'Vendedor' && !(M.pessoas.get(pid) || {}).especial ? M.metaPadraoVend(ano, mes) : null;
    };
    M.metaEhPadrao = (ano, mes, pid) => M.meta(ano, mes, 'pessoa', pid) == null && M.metaPessoa(ano, mes, pid) != null;
    // Escala simples: o que não está marcado vale como Loja se a pessoa vendeu no dia e como Folga se não vendeu
    // (dia sem planilha da pessoa continua "não informado"). Marcas gravadas (Mezanino, Férias, Falta, Loja, Folga) mandam.
    M.situacaoDia = (pid, d) => {
      const e = escalaDe(pid, d);
      if (e && e.situacao) return {sit: e.situacao, implicito: false};
      const v = d <= M.hoje ? M.vendaPessoaDia(pid, d) : null;
      return v == null ? {sit: '', implicito: false} : {sit: v > 0 ? 'Loja' : 'Folga', implicito: true};
    };

    // Mês muito irregular (como dezembro): semanas do mesmo mês no ano anterior muito diferentes.
    M.mesIrregular = (ano, mes) => {
      if (mes === 12) return true;
      const ds = diasDoMes(ano - 1, mes), sem = [];
      for (let i = 0; i + 7 <= ds.length; i += 7) {
        const vs = ds.slice(i, i + 7).map(d => M.valor(d, {tipo: 'loja'}));
        if (vs.some(v => v == null)) return false;
        sem.push(vs.reduce((s, x) => s + x, 0));
      }
      const m = media(sem);
      if (!m || sem.length < 3) return false;
      const dp = Math.sqrt(media(sem.map(x => (x - m) * (x - m))));
      return dp / m > 0.25;
    };

    // ----- Um vendedor num mês -----
    M.vendedorMes = (pid, ano, mes) => {
      const p = M.pessoas.get(pid) || {id: pid, nome: pid};
      const ent = M.entrada(pid), sai = M.saida(pid), dias = diasDoMes(ano, mes), fimMes = dias[dias.length - 1];
      const ativo = d => d >= ent && (!sai || d <= sai);
      const passados = dias.filter(d => d <= M.hoje && M.estado(d) !== 'fechada' && M.loja.has(d) && ativo(d));
      const cob = M.cobrirPessoa(pid, passados);
      const sit = d => { const e = escalaDe(pid, d); return e ? e.situacao : ''; };
      const turno = d => { const e = escalaDe(pid, d); return e ? e.turno || 'Dia todo' : ''; };
      const diario = passados.map(d => { const s = M.situacaoDia(pid, d); return {d, v: M.vendaPessoaDia(pid, d), sit: s.sit, implicito: s.implicito, turno: s.implicito ? 'Dia todo' : turno(d), parcial: M.estado(d) === 'parcial'}; });
      const sitEf = d => { const x = diario.find(z => z.d === d); return x ? x.sit : sit(d); };
      const trab = diario.filter(x => !AUSENCIA.has(x.sit));
      const mezInteiro = x => x.sit === 'Mezanino' && x.turno === 'Dia todo';
      const mezParcial = x => x.sit === 'Mezanino' && x.turno !== 'Dia todo';
      const lojaD = trab.filter(x => !mezInteiro(x) && !mezParcial(x)), mezD = trab.filter(mezInteiro), mezP = trab.filter(mezParcial);
      const diarioCompleto = diario.every(x => x.v != null);
      const realizado = cob.completo && passados.length ? cob.valor : null;
      const fechados = trab.filter(x => !x.parcial);

      // Médias: por dia de loja e por dia de mezanino (turno parcial de mezanino fica separado).
      let vendaLoja = null, vendaMez = null;
      if (diarioCompleto) { vendaLoja = lojaD.reduce((s, x) => s + x.v, 0); vendaMez = mezD.reduce((s, x) => s + x.v, 0); }
      else if (realizado != null && !mezD.length && !mezP.length) { vendaLoja = realizado; vendaMez = 0; }
      const r = {
        pid, nome: p.nome, especial: p.especial || '', funcao: M.funcaoEm(pid, fimMes < M.hoje ? fimMes : M.hoje), ano, mes, entrada: ent, saida: sai,
        realizado, completo: cob.completo, semDadosMes: !passados.length, faltamDados: cob.faltam, diario, diarioCompleto,
        diasTrabalhados: trab.length, diasLoja: lojaD.length, diasMezanino: mezD.length, diasMezParcial: mezP.length,
        mediaDia: realizado != null && trab.length ? realizado / trab.length : null,
        mediaLoja: vendaLoja != null && lojaD.length ? vendaLoja / lojaD.length : null,
        mediaMezanino: vendaMez != null && mezD.length ? vendaMez / mezD.length : null,
        mediaMezParcial: diarioCompleto && mezP.length ? mezP.reduce((s, x) => s + x.v, 0) / mezP.length : null,
        meta: null
      };
      r.meta = M.metaPessoa(ano, mes, pid, r.funcao);
      r.metaPadrao = r.meta != null && M.meta(ano, mes, 'pessoa', pid) == null;
      r.poucosParaComparar = (mezD.length > 0 || lojaD.length > 0) && (mezD.length < 3 || lojaD.length < 3) && mezD.length > 0;

      // Dias restantes: da escala (se cobrir todos os dias que faltam) ou informados à mão.
      const futuros = dias.filter(d => d >= M.hoje && ativo(d) && M.estado(d) !== 'fechada' && !(M.loja.has(d) && M.estado(d) === 'normal'));
      // Com alguma marca no mês, dia futuro sem marca conta como Loja (escala simples: só se marca o que foge do normal).
      const temMarca = dias.some(d => sit(d));
      const escFut = futuros.map(d => sit(d) || (temMarca ? 'Loja' : ''));
      if (futuros.length && escFut.every(Boolean)) { r.restLoja = escFut.filter(s => s === 'Loja').length; r.restMezanino = escFut.filter(s => s === 'Mezanino').length; r.origemRestantes = 'escala'; }
      else if (!futuros.length) { r.restLoja = 0; r.restMezanino = 0; r.origemRestantes = 'fim'; }
      else { const m = M.diasRestantesManual(ano, mes, pid); if (m != null) { r.restLoja = m; r.restMezanino = 0; r.origemRestantes = 'manual'; } }
      r.restantes = r.restLoja != null ? r.restLoja + r.restMezanino : null;

      // Projeção e situação
      if (realizado == null) r.proj = null;
      else if (fechados.length < M.config.minimoDias) r.proj = {cedo: true};
      else if (r.restantes == null) r.proj = {semDias: true};
      else {
        const vl = vendaLoja != null ? vendaLoja : realizado, dl = vendaLoja != null ? lojaD.length : trab.length;
        r.proj = C.projecaoVendedor({realizado, vendaLoja: vl, diasLoja: dl, vendaMezanino: vendaMez || 0, diasMezanino: vendaMez != null ? mezD.length : 0, restLoja: r.restLoja, restMezanino: r.restMezanino});
      }
      if (r.meta == null) r.situacao = 'semmeta';
      else if (realizado != null && realizado >= r.meta) r.situacao = 'batida';
      else if (!r.proj || r.proj.cedo) r.situacao = 'cedo';
      else if (r.proj.semDias) r.situacao = 'semdias';
      else r.situacao = C.situacao(r.meta, realizado, r.proj, M.config);
      r.pctMeta = r.meta && realizado != null ? realizado / r.meta : null;
      r.falta = r.meta != null && realizado != null ? r.meta - realizado : null;
      r.necessario = r.meta != null && realizado != null ? (realizado >= r.meta ? 0 : r.restantes > 0 ? Math.ceil((r.meta - realizado) / r.restantes) : null) : null;
      r.avisoIrregular = M.mesIrregular(ano, mes);

      // Meta do dia: a meta do mês dividida entre os dias de trabalho da escala. Sem escala, só a meta do mês.
      // Escala simples: dia aberto sem marca de ausência é dia de trabalho (no passado, sem venda e sem marca = folga).
      const diasEsc = temMarca ? dias.filter(d => ativo(d) && M.estado(d) !== 'fechada' && !AUSENCIA.has(sitEf(d))) : [];
      if (r.meta != null && diasEsc.length) { const v = C.distribuir(r.meta, diasEsc.map(() => 1)); r.metaDia = new Map(diasEsc.map((d, i) => [d, v[i]])); }

      // Tendência e sinais (só com venda diária)
      const conhecidos = fechados.filter(x => x.v != null);
      if (conhecidos.length >= 10) {
        const u5 = conhecidos.slice(-5), a5 = conhecidos.slice(-10, -5);
        r.tendencia = {ultimos: media(u5.map(x => x.v)), anteriores: media(a5.map(x => x.v)), dias: [u5[0].d, u5[4].d, a5[0].d, a5[4].d]};
        r.tendencia.variacao = C.variacao(r.tendencia.ultimos, r.tendencia.anteriores);
      }
      const lojaConh = conhecidos.filter(x => !mezInteiro(x) && !mezParcial(x));
      if (r.mediaLoja != null && lojaConh.length >= 4) {
        const u3 = lojaConh.slice(-3);
        if (u3.every(x => x.v < r.mediaLoja)) r.tresAbaixo = u3;
      }
      if (conhecidos.length) {
        const ord = conhecidos.slice().sort((a, b) => b.v - a.v);
        r.melhorDia = ord[0]; r.piorDia = ord[ord.length - 1];
      }
      r.porSemana = [0, 1, 2, 3, 4, 5, 6].map(w => { const vs = conhecidos.filter(x => diaSemana(x.d) === w).map(x => x.v); return {dias: vs.length, media: media(vs)}; });
      r.folgaComVenda = diario.filter(x => AUSENCIA.has(x.sit) && x.v > 0);
      const lojaTotal = M.soma(passados, {tipo: 'loja'});
      r.vendaLoja = lojaTotal.completo ? lojaTotal.valor : null;
      r.participacao = realizado != null && r.vendaLoja ? realizado / r.vendaLoja : null;
      r.porSetor = M.porSetorPessoa(pid, dias[0], fimMes);
      return r;
    };

    // Venda da pessoa por grupo/categoria (só de planilha filtrada ou dos contornos). Pega o período mais longo dentro do intervalo.
    M.porSetorPessoa = (pid, ini, fim) => {
      const recs = [...M.pessoaCat.values()].filter(r => r.pessoa_id === pid && r.data_inicio >= ini && r.data_fim <= fim);
      if (!recs.length) return null;
      const per = new Map();
      recs.forEach(r => { const k = r.data_inicio + '|' + r.data_fim; (per.get(k) || per.set(k, []).get(k)).push(r); });
      const [k, rs] = [...per].sort((a, b) => { const [ai, af] = a[0].split('|'), [bi, bf] = b[0].split('|'); return C.difDias(bi, bf) - C.difDias(ai, af); })[0];
      const grupos = {}, categorias = [];
      rs.forEach(r => {
        const g = r.tipo === 'grupo' ? r.item_id : M.grupoDe(r.item_id);
        grupos[g] = (grupos[g] || 0) + r.valor;
        if (r.tipo === 'categoria') categorias.push({id: r.item_id, nome: (M.categorias.get(r.item_id) || {}).nome || r.item_id, valor: r.valor});
      });
      const [i, f] = k.split('|');
      return {ini: i, fim: f, grupos, categorias};
    };

    // ----- A equipe num mês -----
    M.equipeMes = (ano, mes) => {
      const dias = diasDoMes(ano, mes), ini = dias[0], fim = dias[dias.length - 1];
      const ids = new Set();
      M.pessoaDia.forEach(r => { if (r.data >= ini && r.data <= fim) ids.add(r.pessoa_id); });
      M.periodosPessoa.forEach(p => { if (p.ini >= ini && p.fim <= fim) p.valores.forEach((_, pid) => ids.add(pid)); });
      M.metas.forEach(m => { if (m.tipo === 'pessoa' && m.ano === ano && m.mes === mes) ids.add(m.item_id); });
      M.escala.forEach(e => { if (e.data >= ini && e.data <= fim) ids.add(e.pessoa_id); });
      const pessoas = [...ids].filter(id => M.pessoas.has(id)).map(id => M.vendedorMes(id, ano, mes));
      const porFuncao = {};
      pessoas.forEach(p => { const o = porFuncao[p.funcao] || (porFuncao[p.funcao] = {total: 0, pessoas: 0, completo: true}); o.pessoas++; if (p.realizado == null) { if (!p.semDadosMes) o.completo = false; } else o.total += p.realizado; });
      const vend = pessoas.filter(p => p.funcao === 'Vendedor' && p.realizado != null);
      const comDados = pessoas.filter(p => !p.semDadosMes);
      const totalPessoas = comDados.length && comDados.every(p => p.realizado != null) ? comDados.reduce((s, p) => s + p.realizado, 0) : null;
      const passados = dias.filter(d => d <= M.hoje && M.estado(d) !== 'fechada' && M.loja.has(d));
      const loja = M.soma(passados, {tipo: 'loja'});
      // dias com venda diária por pessoa (para a tabela pessoa × dia)
      const diasDiarios = dias.filter(d => M.diasComPessoas.has(d) || pessoas.some(p => M.pessoaDia.has(d + '|' + p.pid)));
      return {ano, mes, pessoas, porFuncao, totalPessoas, totalLoja: loja.completo ? loja.valor : null, mediaVendedores: media(vend.map(p => p.realizado)), diasDiarios};
    };

    // Quadros "Precisa de atenção" e "Destaques" (só Vendedores), sempre com o motivo em números.
    M.atencaoEDestaques = eq => {
      const vs = eq.pessoas.filter(p => p.funcao === 'Vendedor');
      const atencao = [];
      vs.forEach(p => {
        const motivos = [];
        if (p.meta != null && p.proj && p.proj.valor != null && p.proj.valor < p.meta && p.situacao !== 'batida')
          motivos.push('Projeção de ' + C.reais(p.proj.valor) + ' (' + C.pct(p.proj.valor / p.meta) + ' da meta de ' + C.reais(p.meta) + ')');
        if (p.tendencia && p.tendencia.variacao != null && p.tendencia.variacao <= -0.2)
          motivos.push('Média dos últimos 5 dias trabalhados ' + C.reais(Math.round(p.tendencia.ultimos)) + ' contra ' + C.reais(Math.round(p.tendencia.anteriores)) + ' nos 5 anteriores (' + C.pctSinal(p.tendencia.variacao) + ')');
        if (p.tresAbaixo) motivos.push('3 dias de loja seguidos abaixo da própria média de ' + C.reais(Math.round(p.mediaLoja)) + ': ' + p.tresAbaixo.map(x => C.isoBRc(x.d) + ' ' + C.reais(x.v)).join(', '));
        if (motivos.length) atencao.push({p, motivos});
      });
      const destaques = [];
      const evol = vs.filter(p => p.tendencia && p.tendencia.variacao > 0).sort((a, b) => b.tendencia.variacao - a.tendencia.variacao)[0];
      if (evol) destaques.push({tipo: 'Maior evolução', p: evol, texto: C.pctSinal(evol.tendencia.variacao) + ' nos últimos 5 dias trabalhados (' + C.reais(Math.round(evol.tendencia.ultimos)) + ' por dia contra ' + C.reais(Math.round(evol.tendencia.anteriores)) + ')'});
      const melhor = vs.filter(p => p.melhorDia).sort((a, b) => b.melhorDia.v - a.melhorDia.v)[0];
      if (melhor) destaques.push({tipo: 'Melhor dia', p: melhor, texto: C.reais(melhor.melhorDia.v) + ' em ' + C.isoBR(melhor.melhorDia.d)});
      vs.filter(p => p.situacao === 'batida').forEach(p => destaques.push({tipo: 'Meta batida', p, texto: C.reais(p.realizado) + ' de ' + C.reais(p.meta) + ' (' + C.pct(p.pctMeta) + ')'}));
      return {atencao, destaques};
    };

    // Histórico mês a mês da pessoa
    // ----- Gráficos do vendedor -----
    // Posição da pessoa entre as de mesma função num dia (só com planilha de um dia da loja toda)
    let porData = null;
    M.posicaoDia = (pid, d) => {
      if (!M.diasComPessoas.has(d)) return null;
      if (!porData) { porData = new Map(); M.pessoaDia.forEach(r => { const a = porData.get(r.data) || []; a.push(r); porData.set(r.data, a); }); }
      const f = M.funcaoEm(pid, d);
      const vs = (porData.get(d) || []).filter(r => !(M.pessoas.get(r.pessoa_id) || {}).especial && M.funcaoEm(r.pessoa_id, d) === f);
      const meu = M.vendaPessoaDia(pid, d);
      if (meu == null) return null;
      return {pos: 1 + vs.filter(r => r.pessoa_id !== pid && r.valor > meu).length, de: vs.length + (vs.some(r => r.pessoa_id === pid) ? 0 : 1), funcao: f};
    };
    // Cartão de um dia: compara com a média certa (mezanino com mezanino, loja com loja; sem escala, com a média
    // geral da pessoa e "escala não informada"); dia sem planilha é "sem dados", nunca zero.
    M.cartaoDiaPessoa = (r, d) => {
      const x = r.diario.find(z => z.d === d);
      const c = {d, semana: C.SEMANA[diaSemana(d)], v: x ? x.v : null, semDados: !x || x.v == null, parcial: !!(x && x.parcial)};
      const sit = x ? x.sit : '', turno = x ? x.turno : '';
      c.escala = sit ? (sit === 'Mezanino' && turno && turno !== 'Dia todo' ? 'Mezanino (' + turno.toLowerCase() + ')' : sit) + (x && x.implicito ? ' (sem marca)' : '') : 'escala não informada';
      c.implicito = !!(x && x.implicito);
      c.mezanino = sit === 'Mezanino';
      c.ausencia = AUSENCIA.has(sit);
      if (sit === 'Mezanino' && turno === 'Dia todo') c.ref = {valor: r.mediaMezanino, texto: 'da média dele em dias de mezanino'};
      else if (sit === 'Mezanino') c.ref = {valor: r.mediaMezParcial, texto: 'da média dele em mezanino em parte do dia'};
      else if (sit === 'Loja') c.ref = {valor: r.mediaLoja, texto: 'da média dele em dias de loja'};
      else if (!sit) c.ref = {valor: r.mediaDia, texto: 'da média dele por dia'};
      else c.ref = null;
      c.difMedia = !c.semDados && c.ref && c.ref.valor ? c.v / c.ref.valor - 1 : null;
      c.metaDia = r.metaDia ? r.metaDia.get(d) || null : null;
      c.difMeta = !c.semDados && c.metaDia ? c.v / c.metaDia - 1 : null;
      c.posicao = c.semDados ? null : M.posicaoDia(r.pid, d);
      return c;
    };
    // Ritmo da meta até o último dia com venda: o que já devia ter vendido (meta do dia da escala ou por igual nos dias abertos)
    M.ritmoPessoa = r => {
      if (r.meta == null || r.realizado == null || !r.diario.length) return null;
      const dias = diasDoMes(r.ano, r.mes), ult = r.diario[r.diario.length - 1].d;
      const abertos = dias.filter(d => M.estado(d) !== 'fechada'), porIgual = C.distribuir(r.meta, abertos.map(() => 1));
      const mapa = r.metaDia || new Map(abertos.map((d, i) => [d, porIgual[i]]));
      let esperado = 0; dias.forEach(d => { if (d <= ult) esperado += mapa.get(d) || 0; });
      return {esperado, realizado: r.realizado, ate: ult, dif: esperado ? r.realizado / esperado - 1 : null};
    };
    // Mês a mês: total e média por dia trabalhado. Melhor, pior e maior queda só entre meses completos
    // (mês em andamento ou com dias faltando nunca é o pior).
    M.mesAMes = (pid, ate, n) => {
      const r = [];
      for (let k = n - 1; k >= 0; k--) {
        const {ano, mes} = C.somaMes(ate.ano, ate.mes, -k);
        const v = M.vendedorMes(pid, ano, mes);
        if (v.realizado == null && !v.diario.some(x => x.v)) continue;
        const acabou = isoDe(ano, mes, ultimoDia(ano, mes)) < M.hoje;
        r.push({ano, mes, total: v.realizado, dias: v.diasTrabalhados, mediaDia: v.mediaDia, completo: acabou && v.realizado != null && v.completo, meta: v.meta});
      }
      const comp = r.filter(x => x.completo && x.mediaDia != null);
      if (comp.length) {
        comp.slice().sort((a, b) => b.mediaDia - a.mediaDia)[0].melhor = true;
        if (comp.length > 1) comp.slice().sort((a, b) => a.mediaDia - b.mediaDia)[0].pior = true;
      }
      let queda = null;
      for (let i = 1; i < r.length; i++) {
        const a = r[i - 1], b = r[i];
        if (!a.completo || !b.completo || a.mediaDia == null || b.mediaDia == null || C.somaMes(a.ano, a.mes, 1).mes !== b.mes) continue;
        const q = b.mediaDia / a.mediaDia - 1;
        if (q < 0 && (!queda || q < queda.q)) queda = {q, x: b};
      }
      if (queda) { queda.x.queda = queda.q; }
      return r;
    };

    M.historicoPessoa = (pid, ate, n) => {
      const r = [];
      for (let k = 0; k < n; k++) {
        const {ano, mes} = C.somaMes(ate.ano, ate.mes, -k);
        const v = M.vendedorMes(pid, ano, mes);
        if (v.realizado == null && v.meta == null && !v.diario.some(x => x.v)) continue;
        const sitFinal = v.meta == null ? 'semmeta' : v.realizado == null ? 'cedo' : v.realizado >= v.meta ? 'batida' : C.situacao(v.meta, v.realizado, {valor: v.realizado}, M.config);
        r.push({ano, mes, meta: v.meta, realizado: v.realizado, pct: v.pctMeta, situacao: isoDe(ano, mes, ultimoDia(ano, mes)) < M.hoje ? sitFinal : v.situacao, funcao: v.funcao});
      }
      return r;
    };

    // Nomes que parecem da mesma pessoa (só sugere; unir sempre pede confirmação)
    M.nomesParecidos = () => {
      const tk = n => nrm(n).split(' ').filter(t => t.length > 2 && !['das', 'dos', 'de', 'da', 'do'].includes(t));
      const ps = [...M.pessoas.values()].filter(p => !p.especial), pares = [];
      for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
        const a = tk(ps[i].nome), b = tk(ps[j].nome);
        if (a.length < 2 || b.length < 2 || a[0] !== b[0]) continue; // só o primeiro nome não basta
        const com = a.filter(t => b.includes(t)).length, menor = Math.min(a.length, b.length);
        if (com === menor || (a[1] && a[1] === b[1])) pares.push([ps[i], ps[j]]);
      }
      return pares;
    };

    // Unir duas pessoas: tudo de "de" passa para "para" (somando dias repetidos). Devolve as operações de gravação.
    M.planejarUniao = (deId, paraId, dados) => {
      const de = M.pessoas.get(deId), para = M.pessoas.get(paraId);
      if (!de || !para || deId === paraId) throw new Error('Escolha duas pessoas diferentes.');
      const ops = [], troca = (t, recs, chave) => {
        const destino = new Map((dados[t] || []).map(r => [r.k, r]));
        recs.forEach(r => {
          const nk = chave(r), atual = destino.get(nk), novo = Object.assign({}, r, {k: nk});
          ['pessoa_id', 'item_id'].forEach(c => { if (novo[c] === deId) novo[c] = paraId; });
          if (atual && t === 'metas') return ops.push({t, del: r.k}); // meta não se soma: vale a de quem fica
          if (atual && 'valor' in atual && 'valor' in novo) novo.valor = atual.valor + r.valor;
          else if (atual) return ops.push({t, del: r.k});
          ops.push({t, del: r.k}, {t, put: novo});
          destino.set(nk, novo);
        });
      };
      const sub = s => s.split('|').map(x => x === deId ? paraId : x).join('|');
      troca('vendas_pessoa', (dados.vendas_pessoa || []).filter(r => r.pessoa_id === deId), r => sub(r.k));
      troca('totais_periodo', (dados.totais_periodo || []).filter(r => r.tipo === 'pessoa' && r.item_id === deId), r => sub(r.k));
      troca('vendas_pessoa_categoria', (dados.vendas_pessoa_categoria || []).filter(r => r.pessoa_id === deId), r => sub(r.k));
      troca('escala', (dados.escala || []).filter(r => r.pessoa_id === deId), r => sub(r.k));
      troca('metas', (dados.metas || []).filter(r => r.tipo === 'pessoa' && r.item_id === deId), r => sub(r.k));
      troca('acompanhamentos', (dados.acompanhamentos || []).filter(r => r.pessoa_id === deId), r => sub(r.k));
      // funções: fica a de quem recebe; as de "de" só entram se "para" não tiver nenhuma
      if (!M.funcoesPorPessoa.has(paraId)) troca('funcoes_pessoa', (dados.funcoes_pessoa || []).filter(r => r.pessoa_id === deId), r => sub(r.k));
      else (dados.funcoes_pessoa || []).filter(r => r.pessoa_id === deId).forEach(r => ops.push({t: 'funcoes_pessoa', del: r.k}));
      const outros = [...new Set((para.outros_nomes || []).concat(de.nome, de.outros_nomes || []))].filter(n => nrm(n) !== nrm(para.nome));
      const ent = [para.data_entrada, de.data_entrada].filter(Boolean).sort()[0] || para.data_entrada;
      ops.push({t: 'pessoas', put: Object.assign({}, para, {outros_nomes: outros, data_entrada: ent})}, {t: 'pessoas', del: deId});
      return ops;
    };

    M.ESPECIAIS = ESPECIAIS;
    return M;
  }

  const API = {estender, AUSENCIA, ESPECIAIS};
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.MetasEquipe = API;
})(typeof self !== 'undefined' ? self : this);
