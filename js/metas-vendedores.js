'use strict';
// ===== Metas: telas dos vendedores (painel da equipe, página do vendedor, gerenciar equipe,
// metas dos vendedores e importação de vendedor × categoria) =====
(() => {
  const C = MetasCore, DB = MetasDB;
  const U = () => window.MetasUI;
  const M = () => U().getM();
  const el = (...a) => U().el(...a);
  const vst = {pessoa: null, ordem: 'total', funcao: 'Vendedor', comparar: '', indice: false, gerenciar: false, mudandoFuncao: null, gerFiltro: 'recente', gerBusca: ''};
  const FUNCOES_FILTRO = C.FUNCOES.concat(['Sem função', 'Online', 'Venda da loja']);
  const SIT_CLASSE = {batida: 'ok', caminho: 'ok', risco: 'w', abaixo: 'r', cedo: 'n', semmeta: 'n', semdias: 'n'};
  const nomeCurto = n => String(n || '').toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase()).replace(/\s(D[aeo]s?)\s/gi, m => m.toLowerCase());
  const tagSit = s => el('span', {class: 'pd-tag mt-sit-' + s + ' ' + (SIT_CLASSE[s] || ''), text: C.SITUACAO[s] || s});

  // ===================== Painel da equipe =====================
  // Cada tela tem endereço próprio (#metas/vendedores, #metas/vendedores/equipe, #metas/vendedores/<pessoa>):
  // o botão Voltar do navegador volta para a tela anterior.
  function render() {
    const naEquipe = !vst.pessoa && !vst.gerenciar;
    renderTela();
    // Voltando da página de uma pessoa (ou do Gerenciar): o ranking volta para onde estava
    if (U().marcarRota) U().marcarRota();
    // (de novo no quadro seguinte: o resto da tela ainda pode mudar de altura depois deste render)
    if (naEquipe && vst.yEquipe != null) { const y = vst.yEquipe; vst.yEquipe = null; window.scrollTo(0, y); requestAnimationFrame(() => window.scrollTo(0, y)); }
    if (vst.focar) { vst.focar = false; const h = $('mtVend').querySelector('h2'); if (h) { h.tabIndex = -1; h.focus({preventScroll: true}); } }
  }
  function irPara(o) { vst.pessoa = o.pessoa || null; vst.gerenciar = !!o.gerenciar; if (o.pessoa) vst.comparar = ''; }
  function renderTela() {
    const box = $('mtVend');
    if (vst.pessoa && !M().pessoas.has(vst.pessoa)) vst.pessoa = null;
    if (vst.gerenciar) return renderGerenciar(box);
    if (vst.pessoa) return renderPessoa(box);
    const {ano, mes} = U().st, Mx = M();
    const eq = Mx.equipeMes(ano, mes);
    const doFiltro = eq.pessoas.filter(p => vst.funcao === 'Todas' || p.funcao === vst.funcao);
    const ordem = {
      total: (a, b) => (b.realizado ?? -1e15) - (a.realizado ?? -1e15),
      pct: (a, b) => (b.pctMeta ?? -1) - (a.pctMeta ?? -1),
      proj: (a, b) => ((b.proj && b.proj.valor) ?? -1e15) - ((a.proj && a.proj.valor) ?? -1e15),
      loja: (a, b) => (b.mediaLoja ?? -1e15) - (a.mediaLoja ?? -1e15)
    }[vst.ordem];
    doFiltro.sort(ordem);
    const antes = posicoes(box);
    box.replaceChildren();

    // Cabeçalho
    const selF = el('select', {title: 'Ranking, média da equipe e destaques usam só a função escolhida'}, FUNCOES_FILTRO.concat('Todas').map(f => el('option', {value: f, text: f === 'Todas' ? 'Todas as funções' : f})));
    selF.value = vst.funcao; selF.onchange = () => { vst.funcao = selF.value; render(); };
    const selO = el('select', {title: 'Ordem do ranking'}, [['total', 'Total vendido'], ['pct', '% da meta'], ['proj', 'Projeção'], ['loja', 'Média em dias de loja']].map(([v, t]) => el('option', {value: v, text: t})));
    selO.value = vst.ordem; selO.onchange = () => { vst.ordem = selO.value; render(); };
    const restLoja = Mx.analisar({ini: C.isoDe(ano, mes, 1), fim: C.isoDe(ano, mes, C.ultimoDia(ano, mes)), f: {tipo: 'loja'}, modo: 'semana', mes: {ano, mes}}).meta.restantes;
    const kT = Mx.kRestantes(ano, mes, '*'), rT = el('input', {type: 'number', min: 0, max: 31, value: Mx.config[kT] ?? '', placeholder: '—', title: 'Sem escala, a projeção do vendedor precisa saber quantos dias a pessoa ainda trabalha no mês. Vale para todos; dá para mudar por pessoa na página dela'});
    rT.onchange = async () => { await U().gravar([{t: 'configuracoes', put: {k: kT, valor: rT.value === '' ? '' : +rT.value}}]); render(); };
    const usar = el('button', {type: 'button', class: 'sec pd-sm', text: 'Usar os ' + restLoja + ' dias de loja aberta', title: 'Preenche com os dias de loja aberta que ainda faltam no mês (sem descontar folgas)', onclick: () => { rT.value = restLoja; rT.onchange(); }});
    box.append(el('div', {class: 'mt-eq-cab'},
      el('h2', {class: 'mt-h2', text: 'Equipe — ' + U().mesNome(ano, mes)}),
      el('div', {class: 'mt-eq-ctrl'},
        el('div', null, el('label', {text: 'Função'}), selF), el('div', null, el('label', {text: 'Ordenar por'}), selO),
        el('div', null, el('label', {text: 'Dias de trabalho restantes (sem escala)'}), el('div', {class: 'mt-linha'}, rT, usar)),
        el('button', {type: 'button', class: 'sec', text: 'Gerenciar equipe', onclick: () => { vst.yEquipe = window.scrollY; vst.gerenciar = true; vst.focar = true; render(); }}))));

    const semF = Mx.semFuncao(equipeDoFiltro('recente').ids);
    if (semF.length) box.append(el('div', {class: 'mt-aviso w'}, semF.length + ' pessoa(s) sem função. Classifique uma vez e vale para as próximas importações: ', el('button', {type: 'button', class: 'nlink', text: 'Gerenciar equipe', onclick: () => { vst.yEquipe = window.scrollY; vst.gerenciar = true; vst.focar = true; render(); }})));
    if (!eq.pessoas.length) { box.append(el('p', {class: 'sub', text: 'Nenhuma venda por pessoa neste mês. Importe as planilhas de faturamento na aba Importar.'})); return; }
    if (U().st.livre) box.append(el('div', {class: 'mt-aviso', text: 'O painel da equipe é mensal: mostra ' + U().mesNome(ano, mes) + '.'}));
    if (doFiltro.some(p => p.avisoIrregular)) box.append(el('div', {class: 'mt-aviso', text: 'Mês com semanas muito diferentes (como dezembro): a projeção dos vendedores é menos precisa.'}));

    // Resumo por situação
    const cont = {};
    doFiltro.forEach(p => { cont[p.situacao] = (cont[p.situacao] || 0) + 1; });
    box.append(el('div', {class: 'mt-eq-resumo'}, ['batida', 'caminho', 'risco', 'abaixo', 'cedo', 'semdias', 'semmeta'].filter(s => cont[s] || ['batida', 'caminho', 'risco', 'abaixo'].includes(s))
      .map(s => el('div', {class: 'mt-eq-rs mt-sit-' + s}, el('b', {text: cont[s] || 0}), el('span', {text: C.SITUACAO[s]})))));

    // Atenção e destaques (só Vendedores)
    const ad = Mx.atencaoEDestaques(eq);
    const pessoaLink = p => el('button', {type: 'button', class: 'nlink', text: nomeCurto(p.nome), onclick: () => abrirPessoa(p.pid)});
    box.append(el('div', {class: 'mt-eq-quadros'},
      el('div', {class: 'mt-quadro at'}, el('h3', {text: 'Precisa de atenção'}),
        ad.atencao.length ? el('ul', null, ad.atencao.map(a => el('li', null, pessoaLink(a.p), el('ul', null, a.motivos.map(m => el('li', {text: m})))))) : el('p', {class: 'sub', text: 'Ninguém com projeção abaixo da meta ou queda forte.'})),
      el('div', {class: 'mt-quadro de'}, el('h3', {text: 'Destaques'}),
        ad.destaques.length ? el('ul', null, ad.destaques.map(d => el('li', null, el('b', {text: d.tipo + ': '}), pessoaLink(d.p), ' — ' + d.texto))) : el('p', {class: 'sub', text: 'Os destaques aparecem com venda diária por pessoa ou metas batidas.'}))));

    // Ranking
    const grade = el('div', {class: 'mt-rank'});
    doFiltro.forEach((p, i) => grade.append(cardPessoa(p, i + 1, eq)));
    box.append(el('h3', {class: 'mt-h3', text: 'Ranking' + (vst.funcao === 'Todas' ? '' : ' — ' + vst.funcao)}), grade);
    if (!doFiltro.length) grade.append(el('p', {class: 'sub', text: 'Ninguém com a função ' + vst.funcao + ' neste mês.'}));
    animarPosicoes(box, antes);

    // Venda somada por função
    const tb = el('tbody');
    Object.entries(eq.porFuncao).sort((a, b) => b[1].total - a[1].total).forEach(([f, o]) => tb.append(el('tr', null, el('td', {class: 'l', text: f}), el('td', {text: o.pessoas}), el('td', {text: o.completo ? C.reais(o.total) : 'incompleto'}))));
    const dif = eq.totalPessoas != null && eq.totalLoja != null ? eq.totalPessoas - eq.totalLoja : null;
    tb.append(el('tr', {class: 'mt-tot'}, el('td', {class: 'l', text: 'Soma das pessoas'}), el('td', {text: eq.pessoas.length}), el('td', {text: C.reais(eq.totalPessoas)})),
      el('tr', null, el('td', {class: 'l', text: 'Venda da loja nos mesmos dias'}), el('td'), el('td', {text: C.reais(eq.totalLoja)})));
    box.append(el('h3', {class: 'mt-h3', text: 'Venda por função'}),
      el('div', {class: 'wrap mt-wrap-p'}, el('table', {class: 'mt-tab mt-tab-p'}, el('thead', null, el('tr', null, el('th', {class: 'l', text: 'Função'}), el('th', {text: 'Pessoas'}), el('th', {text: 'Total'}))), tb)),
      dif ? el('div', {class: 'mt-aviso w', text: 'A soma das pessoas é diferente da venda da loja em ' + C.reaisSinal(dif) + '.'}) : '');

    // Tabela pessoa × dia
    box.append(el('h3', {class: 'mt-h3', text: 'Pessoa × dia'}), tabelaPessoaDia(eq, doFiltro));
  }

  function cardPessoa(p, pos, eq) {
    const pctBar = p.meta && p.realizado != null ? Math.min(1, p.realizado / p.meta) : 0;
    const proj = p.proj && p.proj.valor != null ? C.reais(p.proj.valor) + (p.meta ? ' (' + C.pct(p.proj.valor / p.meta) + ')' : '') : p.proj && p.proj.cedo ? 'cedo para projetar' : p.proj && p.proj.semDias ? 'informe os dias restantes' : '—';
    const nec = p.necessario != null ? C.reais(p.necessario) + ' por dia de trabalho (' + p.restantes + ' dias)' : p.meta != null && p.realizado != null && p.restantes == null ? 'informe os dias restantes' : '—';
    const b = el('button', {type: 'button', class: 'mt-pc sit-' + p.situacao, 'data-pid': p.pid, onclick: () => abrirPessoa(p.pid), title: 'Abrir a página de ' + nomeCurto(p.nome)},
      el('div', {class: 'mt-pc-cab'}, el('span', {class: 'mt-pos', text: pos + 'º'}), el('b', {text: nomeCurto(p.nome)}), tagSit(p.situacao)),
      el('div', {class: 'mt-pc-real'}, el('span', {text: p.realizado != null ? C.reais(p.realizado) : 'sem dados'}), el('small', {text: p.meta != null ? ' de ' + C.reais(p.meta) : ' · sem meta'})),
      el('div', {class: 'prog mt-pc-prog'}, el('i', {style: 'width:' + (pctBar * 100).toFixed(1) + '%'})),
      el('dl', null,
        el('dt', {text: 'Projeção'}), el('dd', {text: proj}),
        el('dt', {text: 'Precisa'}), el('dd', {text: nec}),
        el('dt', {text: 'Média/dia'}), el('dd', {text: (p.mediaLoja != null ? C.reais(Math.round(p.mediaLoja)) + ' em dias de loja' : p.mediaDia != null ? C.reais(Math.round(p.mediaDia)) : '—')}),
        p.diasMezanino || p.diasMezParcial ? [el('dt', {text: 'Mezanino'}), el('dd', {class: p.poucosParaComparar ? 'mt-pouco' : '', title: p.poucosParaComparar ? 'Poucos dias para comparar mezanino com loja (menos de 3 em um dos lados)' : 'Média por dia de mezanino (dia todo). Mezanino em parte do dia fica separado', text: (p.mediaMezanino != null ? C.reais(Math.round(p.mediaMezanino)) + '/dia em ' : '') + p.diasMezanino + ' dia(s)' + (p.diasMezParcial ? ' + ' + p.diasMezParcial + ' parcial(is)' : '') + (p.poucosParaComparar ? ' · poucos dias' : '')})] : ''));
    if (p.funcao !== vst.funcao) b.querySelector('.mt-pc-cab').append(el('span', {class: 'mt-func', text: p.funcao}));
    return b;
  }

  // FLIP: as posições do ranking deslizam quando a ordem muda.
  function posicoes(box) { const m = new Map(); box.querySelectorAll('.mt-pc').forEach(e => m.set(e.dataset.pid, e.getBoundingClientRect())); return m; }
  function animarPosicoes(box, antes) {
    if (!antes.size || U().semAnim()) return;
    box.querySelectorAll('.mt-pc').forEach(e => {
      const a = antes.get(e.dataset.pid); if (!a) return;
      const b = e.getBoundingClientRect(), dx = a.left - b.left, dy = a.top - b.top;
      if (dx || dy) e.animate([{transform: 'translate(' + dx + 'px,' + dy + 'px)'}, {transform: 'none'}], {duration: 300, easing: 'cubic-bezier(.2,.7,.2,1)'});
    });
  }

  function tabelaPessoaDia(eq, pessoas) {
    const dias = eq.diasDiarios;
    if (!dias.length) return el('p', {class: 'sub', text: 'A venda dia a dia por pessoa só existe com planilhas de um dia (ou filtradas por pessoa). A planilha do mês traz só o total de cada pessoa.'});
    const vals = [];
    pessoas.forEach(p => p.diario.forEach(x => { if (x.v > 0 && dias.includes(x.d)) vals.push(x.v); }));
    const max = Math.max(1, ...vals);
    const thead = el('tr', null, el('th', {class: 'l', text: 'Pessoa'}), dias.map(d => el('th', {title: C.SEMANA[C.diaSemana(d)] + ' ' + C.isoBR(d), text: d.slice(8)})), el('th', {text: 'Total'}));
    const tb = el('tbody');
    pessoas.forEach(p => {
      const porDia = new Map(p.diario.map(x => [x.d, x]));
      tb.append(el('tr', null, el('td', {class: 'l mt-nome'}, el('button', {type: 'button', class: 'nlink', text: nomeCurto(p.nome), onclick: () => abrirPessoa(p.pid)})),
        dias.map(d => {
          const x = porDia.get(d);
          if (!x) return el('td', {class: 'mt-hm vazio', title: 'fora do período da pessoa'});
          const k = x.v > 0 ? x.v / max : 0, marca = x.sit === 'Mezanino' ? 'M' : x.sit === 'Folga' && !x.implicito ? 'F' : x.sit === 'Férias' ? 'Fé' : x.sit === 'Falta' ? 'Fa' : '';
          return el('td', {class: 'mt-hm' + (marca ? ' mk-' + marca : ''), style: '--k:' + k.toFixed(3), title: nomeCurto(p.nome) + ' · ' + C.isoBR(d) + ': ' + (x.v == null ? 'sem dados' : C.reais(x.v)) + (x.sit ? ' · ' + x.sit : '')}, x.v == null ? '·' : x.v === 0 ? '0' : C.fmtN.format(Math.round(x.v / 100)), marca ? el('sup', {text: marca}) : '');
        }), el('td', {text: p.realizado != null ? C.reais(p.realizado) : '—'})));
    });
    return el('div', null, el('div', {class: 'wrap mt-wrap-hm'}, el('table', {class: 'mt-tab mt-hm-tab'}, el('thead', null, thead), tb)),
      el('p', {class: 'mt-hint', text: 'Valores em reais inteiros. Cor mais forte = dia de maior venda. M = mezanino, F = folga, Fé = férias, Fa = falta.'}));
  }

  // ===================== Página do vendedor =====================
  function abrirPessoa(pid) { if (!vst.pessoa && !vst.gerenciar) vst.yEquipe = window.scrollY; vst.pessoa = pid; vst.gerenciar = false; vst.comparar = ''; vst.focar = true; render(); $('mtVend').scrollIntoView({block: 'start', behavior: U().semAnim() ? 'auto' : 'smooth'}); }

  function renderPessoa(box) {
    const Mx = M(), {ano, mes} = U().st, p = Mx.vendedorMes(vst.pessoa, ano, mes), pes = Mx.pessoas.get(vst.pessoa);
    const eq = Mx.equipeMes(ano, mes);
    box.replaceChildren();
    box.append(el('div', {class: 'mt-eq-cab'},
      el('div', null, el('button', {type: 'button', class: 'sec pd-sm', text: '← Equipe', onclick: () => { vst.pessoa = null; render(); }}),
        el('h2', {class: 'mt-h2 mt-pnome', text: nomeCurto(p.nome)}),
        el('p', {class: 'sub', style: 'margin:0', text: p.funcao + ' · ' + U().mesNome(ano, mes) + (p.entrada > C.isoDe(ano, mes, 1) && p.entrada !== '0000-00-00' ? ' · na loja desde ' + C.isoBR(p.entrada) : '') + (p.saida ? ' · saiu em ' + C.isoBR(p.saida) : '') + ((pes.outros_nomes || []).length ? ' · também aparece como ' + pes.outros_nomes.join(', ') : '')})),
      el('div', {class: 'mt-eq-ctrl'}, el('button', {type: 'button', class: 'sec', text: 'Resumo do vendedor', title: 'Copiar ou imprimir só os números desta pessoa', onclick: () => resumo(p)}))));

    // Números
    const projT = p.proj && p.proj.valor != null ? C.reais(p.proj.valor) : p.proj && p.proj.semDias ? '—' : 'Cedo';
    const stats = el('div', {class: 'mt-resumo'},
      st('Meta do mês', p.meta != null ? C.reais(p.meta) : 'Sem meta', p.metaDia ? 'Meta do dia pela escala' : 'Sem escala: só a meta do mês'),
      st('Realizado', p.realizado != null ? C.reais(p.realizado) : 'Sem dados', p.pctMeta != null ? C.pct(p.pctMeta) + ' da meta' : p.faltamDados.length ? 'Faltam dados de ' + C.textoIntervalos(p.faltamDados) : ''),
      st('Projeção', projT, (p.proj && p.proj.valor != null && p.meta ? C.pct(p.proj.valor / p.meta) + ' da meta · ' : '') + C.SITUACAO[p.situacao], 'sit-' + p.situacao,
        'Projeção = realizado + média por dia de loja × dias de loja restantes + média por dia de mezanino × dias de mezanino restantes. É uma projeção, nunca uma garantia.'),
      st('Falta para a meta', p.falta == null ? '—' : p.falta <= 0 ? 'Passou ' + C.reais(-p.falta) : C.reais(p.falta), p.necessario != null ? C.reais(p.necessario) + ' por dia de trabalho restante' : ''));
    box.append(stats);

    // Dias restantes
    const kP = Mx.kRestantes(ano, mes, p.pid), inp = el('input', {type: 'number', min: 0, max: 31, value: Mx.config[kP] ?? '', placeholder: Mx.diasRestantesManual(ano, mes, '*') ?? '—'});
    inp.onchange = async () => { await U().gravar([{t: 'configuracoes', put: {k: kP, valor: inp.value === '' ? '' : +inp.value}}]); render(); };
    box.append(el('div', {class: 'mt-linha mt-rest'}, p.origemRestantes === 'escala' ? el('span', {text: 'Dias restantes pela escala: ' + p.restLoja + ' de loja, ' + p.restMezanino + ' de mezanino.'}) :
      el('label', {class: 'chk', title: 'Sem escala para os dias que faltam: informe quantos dias a pessoa ainda trabalha no mês'}, 'Dias que ainda trabalha no mês: ', inp)));

    // Avisos
    const av = [];
    if (p.avisoIrregular) av.push('Mês com semanas muito diferentes (como dezembro): esta projeção é menos precisa.');
    if (p.proj && p.proj.avisoMezanino) av.push('Sem média em dias de mezanino: a projeção usou a média geral da pessoa para os dias de mezanino.');
    if (p.poucosParaComparar) av.push('Poucos dias para comparar mezanino com loja (menos de 3 em um dos lados).');
    if (p.folgaComVenda.length) av.push('Venda em dia marcado como folga/férias/falta: ' + p.folgaComVenda.map(x => C.isoBR(x.d) + ' (' + x.sit + ', ' + C.reais(x.v) + ')').join('; ') + '. Nada foi mudado: confira a escala.');
    if (!p.diarioCompleto && p.realizado != null) av.push('Venda dia a dia não disponível para todos os dias: a planilha do mês só traz o total da pessoa. Importe as planilhas de cada dia para ver os gráficos completos.');
    av.forEach(t => box.append(el('div', {class: 'mt-aviso w', text: t})));

    // Comparação
    const selC = el('select', {title: 'Compara com outra pessoa no mesmo mês ou com outro mês desta pessoa'}, el('option', {value: '', text: 'Não comparar'}));
    const og1 = el('optgroup', {label: 'Outra pessoa (mesmo mês)'});
    eq.pessoas.filter(x => x.pid !== p.pid && x.funcao === p.funcao).sort((a, b) => a.nome.localeCompare(b.nome)).forEach(x => og1.append(el('option', {value: 'p:' + x.pid, text: nomeCurto(x.nome)})));
    const og2 = el('optgroup', {label: 'Outro mês desta pessoa'});
    for (let k = 1; k <= 12; k++) { const m = C.somaMes(ano, mes, -k); og2.append(el('option', {value: 'm:' + m.ano + '-' + m.mes, text: U().mesNome(m.ano, m.mes)})); }
    selC.append(og1, og2); selC.value = vst.comparar;
    selC.onchange = () => { vst.comparar = selC.value; render(); };
    const chkL = el('input', {type: 'checkbox', checked: vst.indice, onchange: () => { vst.indice = chkL.checked; render(); }});
    box.append(el('div', {class: 'mt-linha mt-graf-ctrl'}, el('label', {text: 'Comparar com'}), selC,
      el('label', {class: 'chk', title: 'Mostra a venda da loja na mesma escala: cada linha vira % da própria média no mês. Assim dá para ver se a queda foi da pessoa ou da loja inteira'}, chkL, 'Mostrar a venda da loja (índice)')));
    let comp = null;
    if (vst.comparar.startsWith('p:')) { const o = Mx.vendedorMes(vst.comparar.slice(2), ano, mes); comp = {nome: nomeCurto(o.nome), dados: o}; }
    else if (vst.comparar.startsWith('m:')) { const [a, m] = vst.comparar.slice(2).split('-').map(Number); comp = {nome: U().mesNome(a, m), dados: Mx.vendedorMes(p.pid, a, m), porDiaDoMes: true}; }

    // Gráficos
    box.append(frasePessoa(p, Mx));
    box.append(el('h3', {class: 'mt-h3', text: 'Venda por dia'}), graficoDias(p, comp, Mx));
    box.append(el('h3', {class: 'mt-h3', text: 'Ritmo da meta: vendido até agora contra o necessário'}), graficoAcumulado(p, comp));
    box.append(el('h3', {class: 'mt-h3', text: 'Mês a mês: média por dia trabalhado'}), graficoMeses(p, Mx));
    if (comp) box.append(tabelaComparacao(p, comp));

    // Médias e posição
    const sem = p.porSemana.map((x, i) => el('tr', null, el('td', {class: 'l', text: C.SEMANA[i]}), el('td', {text: x.dias}), el('td', {text: x.media != null ? C.reais(Math.round(x.media)) : '—'})));
    const posic = eq.mediaVendedores && p.realizado != null ? p.realizado / eq.mediaVendedores - 1 : null;
    box.append(el('div', {class: 'mt-duas'},
      el('div', {class: 'mt-quadro'}, el('h3', {text: 'Médias'}), el('dl', {class: 'mt-dl'},
        el('dt', {text: 'Por dia trabalhado'}), el('dd', {text: p.mediaDia != null ? C.reais(Math.round(p.mediaDia)) + ' (' + p.diasTrabalhados + ' dias)' : '—'}),
        el('dt', {text: 'Em dias de loja'}), el('dd', {text: p.mediaLoja != null ? C.reais(Math.round(p.mediaLoja)) + ' (' + p.diasLoja + ' dias)' : '—'}),
        el('dt', {text: 'Em dias de mezanino'}), el('dd', {text: p.mediaMezanino != null ? C.reais(Math.round(p.mediaMezanino)) + ' (' + p.diasMezanino + ' dias)' : p.diasMezanino ? 'sem venda diária' : 'nenhum dia de mezanino'}),
        p.diasMezParcial ? [el('dt', {text: 'Mezanino em parte do dia'}), el('dd', {text: (p.mediaMezParcial != null ? C.reais(Math.round(p.mediaMezParcial)) : '—') + ' (' + p.diasMezParcial + ' dias, fora das duas médias)'})] : '',
        el('dt', {text: 'Tendência'}), el('dd', {text: p.tendencia ? C.pctSinal(p.tendencia.variacao) + ' (últimos 5 dias trabalhados: ' + C.reais(Math.round(p.tendencia.ultimos)) + '/dia; 5 anteriores: ' + C.reais(Math.round(p.tendencia.anteriores)) + '/dia)' : 'precisa de 10 dias com venda diária'}),
        el('dt', {text: 'Participação na loja'}), el('dd', {text: p.participacao != null ? C.pct(p.participacao) + ' da venda da loja' : '—'}),
        el('dt', {text: 'Contra a média da equipe'}), el('dd', {text: posic != null ? C.pctSinal(posic) + ' (média dos vendedores: ' + C.reais(Math.round(eq.mediaVendedores)) + ')' : '—'}),
        p.melhorDia ? [el('dt', {text: 'Melhor e pior dia'}), el('dd', {text: C.isoBR(p.melhorDia.d) + ' ' + C.reais(p.melhorDia.v) + ' · ' + C.isoBR(p.piorDia.d) + ' ' + C.reais(p.piorDia.v)})] : '')),
      el('div', {class: 'mt-quadro'}, el('h3', {text: 'Média por dia da semana'}), !p.porSemana.some(x => x.dias) ? el('p', {class: 'sub', text: 'Aparece quando houver venda dia a dia desta pessoa.'}) : el('table', {class: 'mt-tab mt-tab-p'}, el('thead', null, el('tr', null, el('th', {class: 'l', text: 'Dia'}), el('th', {text: 'Dias'}), el('th', {text: 'Média'}))), el('tbody', null, sem)))));

    // Venda por setor
    const ps = p.porSetor;
    box.append(el('div', {class: 'mt-quadro'}, el('h3', {text: 'Venda por setor'}), ps ?
      el('div', null, el('p', {class: 'sub', text: 'De ' + C.isoBR(ps.ini) + ' a ' + C.isoBR(ps.fim) + ' (planilha filtrada ou colada).'}),
        el('table', {class: 'mt-tab mt-tab-p'}, el('tbody', null, Object.entries(ps.grupos).sort((a, b) => b[1] - a[1]).map(([g, v]) => el('tr', null, el('td', {class: 'l', text: g}), el('td', {text: C.reais(v)})))))) :
      el('p', {class: 'sub', text: 'Não disponível. A planilha comum não separa vendedor por categoria: use uma exportação filtrada (recorte "Só uma pessoa" ou "Só um grupo") ou Importar › Vendedor × categoria.'})));

    // Escala marcada à mão
    box.append(escalaManual(p, Mx));

    // Histórico
    const hist = Mx.historicoPessoa(p.pid, {ano, mes}, 13);
    box.append(el('h3', {class: 'mt-h3', text: 'Histórico mês a mês'}), el('div', {class: 'wrap mt-wrap-p'}, el('table', {class: 'mt-tab mt-tab-p'},
      el('thead', null, el('tr', null, ['Mês', 'Função', 'Meta', 'Realizado', '% da meta', 'Situação'].map((t, i) => el('th', {class: i < 2 || i === 5 ? 'l' : '', text: t})))),
      el('tbody', null, hist.map(h => el('tr', null, el('td', {class: 'l', text: U().mesNome(h.ano, h.mes)}), el('td', {class: 'l', text: h.funcao}), el('td', {text: h.meta != null ? C.reais(h.meta) : 'sem meta'}),
        el('td', {text: h.realizado != null ? C.reais(h.realizado) : '—'}), el('td', {text: h.pct != null ? C.pct(h.pct) : '—'}), el('td', {class: 'l'}, tagSit(h.situacao))))))));

    // Acompanhamento
    box.append(acompanhamento(p, Mx));
  }

  const st = (rot, val, sub, cls, dica) => el('div', {class: 'stat mt-stat ' + (cls || ''), title: dica || ''}, el('span', {text: rot}), el('b', {class: 'mt-num', text: val}), el('small', {class: 'mt-sub', text: sub || ''}));

  // ----- Gráficos (SVG, eixo único) -----
  const W = 760, H = 230, ML = 58, MR = 14, MT = 14, MB = 42;
  function eixoY(max, fmt) {
    const passo = (() => { const bruto = max / 4, e = Math.pow(10, Math.floor(Math.log10(bruto || 1))), n = bruto / e; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * e; })();
    const topo = Math.max(passo, Math.ceil(max / passo) * passo), y = v => MT + (H - MT - MB) * (1 - v / topo);
    const g = [];
    for (let v = 0; v <= topo + 1e-9; v += passo) g.push(`<line class="gr" x1="${ML}" x2="${W - MR}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${ML - 6}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`);
    return {y, topo, svg: g.join('')};
  }
  const kfmt = v => v >= 100000 ? C.fmtN.format(Math.round(v / 100000)) + ' mil' : C.fmtN.format(Math.round(v / 100));
  const svgEl = html => { const d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; };

  // Cartão ao passar o mouse, tocar (celular) ou focar (teclado); setas ← → mudam de dia
  function montarTooltip(wrap, svg, pontos) {
    const tip = el('div', {class: 'mt-tip', role: 'status', 'aria-live': 'polite'});
    wrap.append(tip);
    const hits = [...svg.querySelectorAll('.hit')];
    hits.forEach(h => {
      const i = +h.dataset.i, mostrar = () => {
        hits.forEach(o => o.classList.remove('on'));
        tip.textContent = '';
        pontos[i].forEach((l, j) => { const o = typeof l === 'string' ? {t: l} : l; tip.append(el(j === 0 || o.b ? 'b' : 'div', {class: o.cls || '', text: o.t})); if (j === 0 || o.b) tip.lastChild.style.display = 'block'; });
        const r = h.getBoundingClientRect(), w = wrap.getBoundingClientRect(), tw = Math.min(220, w.width);
        tip.style.width = tw + 'px';
        tip.style.left = Math.min(Math.max(0, r.left - w.left + r.width / 2 - tw / 2), w.width - tw) + 'px';
        tip.style.top = '0px'; tip.classList.add('on');
        h.classList.add('on');
      };
      h.addEventListener('mouseenter', mostrar); h.addEventListener('focus', mostrar); h.addEventListener('click', () => { h.focus({preventScroll: true}); mostrar(); });
      const sair = () => { tip.classList.remove('on'); h.classList.remove('on'); };
      h.addEventListener('mouseleave', () => { if (document.activeElement !== h) sair(); }); h.addEventListener('blur', sair);
      h.addEventListener('keydown', e => {
        const k = {ArrowLeft: -1, ArrowRight: 1, Home: -1e3, End: 1e3}[e.key];
        if (k == null) return;
        e.preventDefault();
        const n = hits[Math.max(0, Math.min(hits.length - 1, i + k))];
        h.tabIndex = -1; n.tabIndex = 0; n.focus({preventScroll: true});
      });
    });
  }
  function desenhar(svg) {
    if (U().semAnim() || !svg.isConnected || !svg.getClientRects().length) return;
    svg.querySelectorAll('.ln').forEach(l => { const n = l.getTotalLength(); l.style.strokeDasharray = n; l.style.strokeDashoffset = n; l.getBoundingClientRect(); l.style.transition = 'stroke-dashoffset .4s ease-out'; l.style.strokeDashoffset = 0; });
    svg.querySelectorAll('.bar').forEach((b, i) => b.animate([{transform: 'scaleY(0)'}, {transform: 'scaleY(1)'}], {duration: 260, delay: Math.min(i * 8, 160), easing: 'ease-out', fill: 'backwards'}));
  }

  // Cartão do dia (mouse, toque ou teclado): o que vendeu, contra a média certa e a meta, posição e escala
  const pctTxt = (dif, sufixo) => (Math.abs(dif) < 0.005 ? 'Igual à ' : C.pct(Math.abs(dif)) + (dif > 0 ? ' acima ' : ' abaixo ')) + sufixo;
  function linhasCartao(c, p) {
    const lin = [{t: C.SEMANA[C.diaSemana(c.d)].replace(/^./, x => x.toUpperCase()) + ', ' + C.isoBR(c.d).slice(0, 5), b: true}];
    lin.push(c.semDados ? 'Sem dados: planilha do dia não importada' : 'Vendeu ' + C.reais(c.v) + (c.parcial ? ' (dia parcial)' : ''));
    lin.push({t: c.mezanino ? 'Dia de mezanino' : c.escala.startsWith('Loja') ? 'Dia de loja' + (c.implicito ? ' (vendeu, sem marca)' : '') : c.escala === 'escala não informada' ? 'Escala não informada' : c.escala, b: c.mezanino || c.ausencia, cls: c.mezanino ? 'mez' : c.ausencia ? 'aus' : c.escala === 'escala não informada' ? 'si' : ''});
    if (c.difMedia != null) lin.push(pctTxt(c.difMedia, c.ref.texto).replace('Igual à da', 'Igual à'));
    if (c.metaDia) lin.push('Meta do dia ' + C.reais(c.metaDia) + (c.difMeta != null ? ' · ' + (c.difMeta >= 0 ? 'bateu' : 'faltou ' + C.reais(c.metaDia - c.v)) : ''));
    if (c.posicao) lin.push(c.posicao.pos + 'º de ' + c.posicao.de + ' ' + (c.posicao.funcao === 'Vendedor' ? 'vendedores' : 'pessoas da função ' + c.posicao.funcao) + ' no dia');
    return lin;
  }

  function graficoDias(p, comp, Mx) {
    const {ano, mes} = U().st, dias = C.diasDoMes(ano, mes), porDia = new Map(p.diario.map(x => [x.d, x]));
    if (!p.diario.some(x => x.v != null)) return el('p', {class: 'sub', text: 'Sem venda dia a dia desta pessoa no mês (só o total do período). Importe as planilhas de cada dia para ver o gráfico.'});
    const ind = vst.indice;
    const mediaP = p.mediaDia || 1;
    const lojaDia = d => Mx.valor(d, {tipo: 'loja'});
    const lojaVals = p.diario.map(x => lojaDia(x.d)).filter(v => v != null), mediaL = lojaVals.length ? lojaVals.reduce((s, v) => s + v, 0) / lojaVals.length : 1;
    const conv = (v, base) => ind ? v / base * 100 : v;
    const compPorDia = comp ? new Map(comp.dados.diario.map(x => [comp.porDiaDoMes ? +x.d.slice(8) : x.d, x])) : null;
    const compMedia = comp && comp.dados.mediaDia || 1;
    // Linha da média: em dias de loja (com escala) ou por dia (sem escala: não supõe que era dia de loja)
    const comEscala = p.diario.some(x => x.sit);
    const media = ind ? null : comEscala ? (p.mediaLoja != null ? {v: p.mediaLoja, t: 'Média em dias de loja'} : null) : (p.mediaDia != null ? {v: p.mediaDia, t: 'Média por dia'} : null);
    const valores = media ? [media.v] : [];
    dias.forEach(d => { const x = porDia.get(d); if (x && x.v != null) valores.push(conv(x.v, mediaP)); if (ind && lojaDia(d) != null) valores.push(conv(lojaDia(d), mediaL));
      if (compPorDia) { const c = compPorDia.get(comp.porDiaDoMes ? +d.slice(8) : d); if (c && c.v != null) valores.push(conv(c.v, compMedia)); }
      if (!ind && p.metaDia && p.metaDia.get(d)) valores.push(p.metaDia.get(d)); });
    const ax = eixoY(Math.max(1, ...valores), ind ? v => Math.round(v) + '%' : kfmt), y = ax.y;
    const bw = (W - ML - MR) / dias.length, bar = Math.min(24, bw * 0.62), cx = i => ML + bw * i + bw / 2, partes = [ax.svg], pontos = [];
    partes.push('<defs><pattern id="mtMezHach" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" class="mez-fundo"/><line x1="0" y1="0" x2="0" y2="6" class="mez-risco"/></pattern></defs>');
    const melhor = p.melhorDia && p.melhorDia.d;
    let temSemDados = false, temMez = false, temAus = false;
    dias.forEach((d, i) => {
      const x = porDia.get(d), v = x && x.v != null ? conv(x.v, mediaP) : null;
      if (v != null && v > 0) {
        const top = y(v), h = y(0) - top, r = Math.min(4, h), mez = x.sit === 'Mezanino';
        if (mez) temMez = true;
        partes.push(`<path class="bar${d === melhor ? ' melhor' : ''}${mez ? ' mez' : ''}" style="transform-origin:${cx(i)}px ${y(0)}px" d="M${cx(i) - bar / 2},${y(0)} V${top + r} Q${cx(i) - bar / 2},${top} ${cx(i) - bar / 2 + r},${top} H${cx(i) + bar / 2 - r} Q${cx(i) + bar / 2},${top} ${cx(i) + bar / 2},${top + r} V${y(0)} Z"/>`);
      } else if (x && x.v == null) { // planilha do dia não importada: marca "sem dados", nunca uma coluna zero
        temSemDados = true;
        partes.push(`<text class="sd" x="${cx(i)}" y="${y(0) - 4}" text-anchor="middle">s/d</text>`);
      }
      const mk = x && x.sit && !x.implicito ? ({Mezanino: 'M', Folga: 'F', 'Férias': 'Fé', Falta: 'Fa', Loja: ''})[x.sit] : '';
      if (x && !x.implicito && ['Folga', 'Férias', 'Falta'].includes(x.sit)) temAus = true;
      if (mk) partes.push(`<text class="mk-t${x.sit === 'Mezanino' ? ' mez' : ' aus'}" x="${cx(i)}" y="${H - MB + 28}" text-anchor="middle">${mk}</text>`);
      if (i % (dias.length > 20 ? 2 : 1) === 0 || i === dias.length - 1) partes.push(`<text class="ax" x="${cx(i)}" y="${H - MB + 15}" text-anchor="middle">${+d.slice(8)}</text>`);
      let lin;
      if (!x) lin = [{t: C.SEMANA[C.diaSemana(d)].replace(/^./, s => s.toUpperCase()) + ', ' + C.isoBR(d).slice(0, 5), b: true}, d > Mx.hoje ? 'Ainda não chegou' : Mx.estado(d) === 'fechada' ? 'Loja fechada' : 'Sem dados'];
      else {
        lin = linhasCartao(Mx.cartaoDiaPessoa(p, d), p);
        if (ind && x.v != null) lin.push(Math.round(conv(x.v, mediaP)) + '% da média do mês');
        if (ind && lojaDia(d) != null) lin.push('Loja: ' + Math.round(conv(lojaDia(d), mediaL)) + '% da média');
        if (d === melhor) lin.push({t: 'Melhor dia do mês', b: true});
      }
      if (compPorDia) { const c = compPorDia.get(comp.porDiaDoMes ? +d.slice(8) : d); lin.push(comp.nome + ': ' + (c && c.v != null ? C.reais(c.v) : '—')); }
      pontos.push(lin);
    });
    const linha = (fn, cls) => { const pts = []; dias.forEach((d, i) => { const v = fn(d); if (v != null) pts.push(cx(i) + ',' + y(v)); }); return pts.length > 1 ? `<polyline class="ln ${cls}" points="${pts.join(' ')}"/>` : ''; };
    if (media) partes.push(`<line class="media" x1="${ML}" x2="${W - MR}" y1="${y(media.v)}" y2="${y(media.v)}"/><text class="ax media-t" x="${ML + 4}" y="${y(media.v) - 4}">${media.t.toLowerCase()} ${kfmt(media.v)}</text>`);
    if (!ind && p.metaDia) partes.push(linha(d => p.metaDia.get(d) || null, 'meta'));
    if (ind) partes.push(linha(d => lojaDia(d) != null && porDia.has(d) ? conv(lojaDia(d), mediaL) : null, 's3'));
    if (compPorDia) partes.push(linha(d => { const c = compPorDia.get(comp.porDiaDoMes ? +d.slice(8) : d); return c && c.v != null ? conv(c.v, compMedia) : null; }, 's2'));
    if (ind) partes.push(`<line class="ref" x1="${ML}" x2="${W - MR}" y1="${y(100)}" y2="${y(100)}"/><text class="ax ref-t" x="${W - MR}" y="${y(100) - 4}" text-anchor="end">média do mês</text>`);
    if (melhor && porDia.get(melhor)) { const i = dias.indexOf(melhor), v = conv(porDia.get(melhor).v, mediaP); partes.push(`<text class="lbl" x="${cx(i)}" y="${y(v) - 5}" text-anchor="middle">${ind ? Math.round(v) + '%' : kfmt(porDia.get(melhor).v)}</text>`); }
    dias.forEach((d, i) => partes.push(`<rect class="hit" data-i="${i}" data-d="${d}" tabindex="${i ? -1 : 0}" x="${ML + bw * i}" y="${MT}" width="${bw}" height="${H - MT - MB}"><title>${pontos[i].map(l => typeof l === 'string' ? l : l.t).join(' · ')}</title></rect>`));
    const svg = svgEl(`<svg class="mt-graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Venda de cada dia de ${nomeCurto(p.nome)}. Use as setas para andar pelos dias.">${partes.join('')}</svg>`);
    const leg = el('div', {class: 'mt-leg'}, el('span', {class: 'lg-s1', text: nomeCurto(p.nome) + (ind ? ' (% da média)' : '')}),
      temMez ? el('span', {class: 'lg-mez', text: 'Dia de mezanino (M)'}) : '',
      media ? el('span', {class: 'lg-media', text: media.t}) : '',
      !ind && p.metaDia ? el('span', {class: 'lg-meta', text: 'Meta do dia'}) : '', ind ? el('span', {class: 'lg-s3', text: 'Loja (% da média)'}) : '', comp ? el('span', {class: 'lg-s2', text: comp.nome}) : '',
      temAus ? el('span', {class: 'lg-mk', text: 'F folga · Fé férias · Fa falta'}) : '',
      temSemDados ? el('span', {class: 'lg-mk', text: 's/d = sem dados (planilha do dia não importada)'}) : '',
      !comEscala ? el('span', {class: 'lg-mk lg-si', text: 'Escala não informada neste mês'}) : '');
    const wrap = el('div', {class: 'mt-graf-wrap'}, svg);
    montarTooltip(wrap, svg, pontos);
    requestAnimationFrame(() => desenhar(svg));
    const tabela = el('details', {class: 'mt-tabdet'}, el('summary', {text: 'Ver em tabela'}), el('table', {class: 'mt-tab mt-tab-p'},
      el('thead', null, el('tr', null, ['Dia', 'Vendeu', 'Escala', 'Contra a média', 'Posição'].map((t, i) => el('th', {class: i === 0 || i === 2 ? 'l' : '', text: t})))),
      el('tbody', null, p.diario.map(x => { const c = Mx.cartaoDiaPessoa(p, x.d); return el('tr', null, el('td', {class: 'l', text: C.SEM[C.diaSemana(x.d)] + ' ' + C.isoBR(x.d)}), el('td', {text: x.v != null ? C.reais(x.v) : 'sem dados'}), el('td', {class: 'l', text: c.escala}),
        el('td', {text: c.difMedia != null ? C.pctSinal(c.difMedia) : '—'}), el('td', {text: c.posicao ? c.posicao.pos + 'º de ' + c.posicao.de : '—'})); }))));
    return el('div', null, leg, wrap, tabela);
  }

  // Mês a mês: colunas da média por dia trabalhado (compara mês incompleto de forma justa); total no cartão e na tabela
  function graficoMeses(p, Mx) {
    const {ano, mes} = U().st, mm = Mx.mesAMes(p.pid, {ano, mes}, 12);
    if (mm.filter(x => x.mediaDia != null).length < 2) return el('p', {class: 'sub', text: 'Aparece com pelo menos dois meses de venda desta pessoa.'});
    const ax = eixoY(Math.max(1, ...mm.map(x => x.mediaDia || 0)), kfmt), y = ax.y;
    const bw = (W - ML - MR) / mm.length, bar = Math.min(34, bw * 0.6), cx = i => ML + bw * i + bw / 2, partes = [ax.svg], pontos = [];
    mm.forEach((x, i) => {
      const rot = C.MESES[x.mes - 1].slice(0, 3) + (x.mes === 1 || i === 0 ? '/' + String(x.ano).slice(2) : '');
      partes.push(`<text class="ax" x="${cx(i)}" y="${H - MB + 15}" text-anchor="middle">${rot}</text>`);
      if (x.mediaDia != null) {
        const top = y(x.mediaDia), h = y(0) - top, r = Math.min(4, h);
        const cls = 'bar' + (x.melhor ? ' melhor' : '') + (x.pior ? ' pior' : '') + (!x.completo ? ' inc' : '');
        partes.push(`<path class="${cls}" style="transform-origin:${cx(i)}px ${y(0)}px" d="M${cx(i) - bar / 2},${y(0)} V${top + r} Q${cx(i) - bar / 2},${top} ${cx(i) - bar / 2 + r},${top} H${cx(i) + bar / 2 - r} Q${cx(i) + bar / 2},${top} ${cx(i) + bar / 2},${top + r} V${y(0)} Z"/>`);
        const tag = x.melhor ? 'melhor' : x.pior ? 'pior' : x.queda != null ? 'queda ' + C.pctSinal(x.queda) : !x.completo ? 'em andamento' : '';
        if (tag) partes.push(`<text class="lbl${x.pior || x.queda != null ? ' neg' : ''}" x="${cx(i)}" y="${top - 6}" text-anchor="middle">${tag}</text>`);
      } else partes.push(`<text class="sd" x="${cx(i)}" y="${y(0) - 4}" text-anchor="middle">s/d</text>`);
      const lin = [{t: U().mesNome(x.ano, x.mes), b: true}];
      lin.push(x.mediaDia != null ? 'Média por dia trabalhado: ' + C.reais(Math.round(x.mediaDia)) : 'Média por dia: sem dados');
      lin.push('Total: ' + (x.total != null ? C.reais(x.total) : 'sem dados') + ' em ' + x.dias + ' dia(s)');
      if (x.meta != null) lin.push('Meta: ' + C.reais(x.meta));
      if (!x.completo) lin.push({t: 'Mês incompleto: fica fora de melhor, pior e queda', cls: 'si'});
      if (x.melhor) lin.push({t: 'Melhor mês (média por dia)', b: true});
      if (x.pior) lin.push({t: 'Pior mês (média por dia)', b: true});
      if (x.queda != null) lin.push({t: 'Maior queda: ' + C.pctSinal(x.queda) + ' contra o mês anterior', b: true});
      pontos.push(lin);
    });
    mm.forEach((x, i) => partes.push(`<rect class="hit" data-i="${i}" tabindex="${i ? -1 : 0}" x="${ML + bw * i}" y="${MT}" width="${bw}" height="${H - MT - MB}"><title>${pontos[i].map(l => typeof l === 'string' ? l : l.t).join(' · ')}</title></rect>`));
    const svg = svgEl(`<svg class="mt-graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Média por dia trabalhado mês a mês de ${nomeCurto(p.nome)}">${partes.join('')}</svg>`);
    const wrap = el('div', {class: 'mt-graf-wrap mt-graf-meses'}, svg);
    montarTooltip(wrap, svg, pontos);
    requestAnimationFrame(() => desenhar(svg));
    const leg = el('div', {class: 'mt-leg'}, el('span', {class: 'lg-s1', text: 'Média por dia trabalhado'}), el('span', {class: 'lg-inc', text: 'Mês incompleto'}), el('span', {class: 'lg-mk', text: 'Melhor, pior e maior queda só entre meses completos'}));
    const tabela = el('details', {class: 'mt-tabdet'}, el('summary', {text: 'Ver em tabela'}), el('table', {class: 'mt-tab mt-tab-p'},
      el('thead', null, el('tr', null, ['Mês', 'Total', 'Dias trabalhados', 'Média por dia', ''].map((t, i) => el('th', {class: i === 0 || i === 4 ? 'l' : '', text: t})))),
      el('tbody', null, mm.slice().reverse().map(x => el('tr', null, el('td', {class: 'l', text: U().mesNome(x.ano, x.mes)}), el('td', {text: x.total != null ? C.reais(x.total) : '—'}), el('td', {text: x.dias}),
        el('td', {text: x.mediaDia != null ? C.reais(Math.round(x.mediaDia)) : '—'}), el('td', {class: 'l mt-hint', text: [x.melhor ? 'melhor' : '', x.pior ? 'pior' : '', x.queda != null ? 'maior queda ' + C.pctSinal(x.queda) : '', !x.completo ? 'incompleto' : ''].filter(Boolean).join(' · ')}))))));
    return el('div', null, leg, wrap, tabela);
  }

  // Frase de cima: "Matheus está 8% abaixo do ritmo da meta. Melhor dia: sábado, 12/12."
  function frasePessoa(p, Mx) {
    const nome = nomeCurto(p.nome).split(' ')[0], partes = [];
    const rt = Mx.ritmoPessoa(p);
    if (p.meta == null) partes.push(nome + ' não tem meta neste mês.');
    else if (p.realizado != null && p.realizado >= p.meta) partes.push(nome + ' já bateu a meta do mês.');
    else if (rt && rt.dif != null) partes.push(Math.abs(rt.dif) < 0.01 ? nome + ' está no ritmo da meta.' : nome + ' está ' + C.pct(Math.abs(rt.dif)) + (rt.dif > 0 ? ' acima' : ' abaixo') + ' do ritmo da meta.');
    else if (p.realizado == null) partes.push('Ainda sem venda de ' + nome + ' neste mês.');
    if (p.melhorDia) partes.push('Melhor dia: ' + C.SEMANA[C.diaSemana(p.melhorDia.d)] + ', ' + C.isoBR(p.melhorDia.d).slice(0, 5) + '.');
    return el('p', {class: 'mt-frase', id: 'mtFrase', text: partes.join(' ')});
  }

  function graficoAcumulado(p, comp) {
    const {ano, mes} = U().st, dias = C.diasDoMes(ano, mes), porDia = new Map(p.diario.map(x => [x.d, x]));
    if (!p.diarioCompleto || !p.diario.length) return el('p', {class: 'sub', text: 'O acumulado dia a dia precisa da venda diária de todos os dias da pessoa.'});
    let s = 0;
    const acum = dias.map(d => { const x = porDia.get(d); if (x && x.v != null) { s += x.v; return s; } return d <= M().hoje && porDia.size && d < p.diario[p.diario.length - 1].d ? s : null; });
    // Ritmo necessário: da venda zero no início até a meta no fim do mês, distribuída pelos dias (meta do dia da escala ou por igual nos dias de loja aberta)
    let ritmo = null;
    if (p.meta != null) {
      let r = 0;
      const abertos = dias.filter(d => M().estado(d) !== 'fechada'), porIgual = C.distribuir(p.meta, abertos.map(() => 1)), mapa = p.metaDia || new Map(abertos.map((d, i) => [d, porIgual[i]]));
      ritmo = dias.map(d => (r += mapa.get(d) || 0));
    }
    let compA = null;
    if (comp && comp.dados.diarioCompleto) { let c = 0; const pd = new Map(comp.dados.diario.map(x => [comp.porDiaDoMes ? +x.d.slice(8) : x.d, x])); compA = dias.map(d => { const x = pd.get(comp.porDiaDoMes ? +d.slice(8) : d); if (x && x.v != null) { c += x.v; return c; } return null; }); }
    const max = Math.max(1, ...acum.filter(v => v != null), ...(ritmo || []), ...((compA || []).filter(v => v != null)));
    const ax = eixoY(max, kfmt), y = ax.y, bw = (W - ML - MR) / dias.length, cx = i => ML + bw * i + bw / 2;
    const linha = (arr, cls) => { const pts = arr.map((v, i) => v != null ? cx(i) + ',' + y(v) : null).filter(Boolean); return pts.length > 1 ? `<polyline class="ln ${cls}" points="${pts.join(' ')}"/>` : ''; };
    const partes = [ax.svg, ritmo ? linha(ritmo, 'meta') : '', compA ? linha(compA, 's2') : '', linha(acum, 's1 grossa')];
    dias.forEach((d, i) => { if (i % (dias.length > 20 ? 2 : 1) === 0) partes.push(`<text class="ax" x="${cx(i)}" y="${H - MB + 15}" text-anchor="middle">${+d.slice(8)}</text>`); });
    const ult = acum.reduce((u, v, i) => v != null ? i : u, -1);
    if (ult >= 0) partes.push(`<circle class="pt s1" cx="${cx(ult)}" cy="${y(acum[ult])}" r="4"/><text class="lbl" x="${cx(ult) + 7}" y="${y(acum[ult]) - 6}">${kfmt(acum[ult])}</text>`);
    if (ritmo) partes.push(`<text class="ax ref-t" x="${W - MR}" y="${y(ritmo[ritmo.length - 1]) - 5}" text-anchor="end">meta ${kfmt(p.meta)}</text>`);
    const pontos = dias.map((d, i) => [C.isoBR(d), 'Acumulado: ' + (acum[i] != null ? C.reais(acum[i]) : '—')].concat(ritmo ? ['Ritmo da meta: ' + C.reais(ritmo[i])] : [], compA ? [comp.nome + ': ' + (compA[i] != null ? C.reais(compA[i]) : '—')] : []));
    dias.forEach((d, i) => partes.push(`<rect class="hit" data-i="${i}" tabindex="0" x="${ML + bw * i}" y="${MT}" width="${bw}" height="${H - MT - MB}"><title>${pontos[i].join(' · ')}</title></rect>`));
    const svg = svgEl(`<svg class="mt-graf" viewBox="0 0 ${W} ${H}" role="img" aria-label="Acumulado do mês contra o ritmo necessário para a meta">${partes.join('')}</svg>`);
    const wrap = el('div', {class: 'mt-graf-wrap'}, svg);
    montarTooltip(wrap, svg, pontos);
    requestAnimationFrame(() => desenhar(svg));
    return el('div', null, el('div', {class: 'mt-leg'}, el('span', {class: 'lg-s1', text: 'Acumulado'}), ritmo ? el('span', {class: 'lg-meta', text: 'Ritmo necessário para a meta'}) : el('span', {text: 'Sem meta: sem ritmo'}), compA ? el('span', {class: 'lg-s2', text: comp.nome}) : ''), wrap);
  }

  function tabelaComparacao(p, comp) {
    const o = comp.dados, lin = (rot, a, b) => el('tr', null, el('td', {class: 'l', text: rot}), el('td', {text: a}), el('td', {text: b}));
    const r = v => v != null ? C.reais(Math.round(v)) : '—';
    return el('div', {class: 'wrap mt-wrap-p'}, el('table', {class: 'mt-tab mt-tab-p'},
      el('thead', null, el('tr', null, el('th', {class: 'l', text: 'Comparação'}), el('th', {text: vst.comparar.startsWith('m:') ? U().mesNome(U().st.ano, U().st.mes) : nomeCurto(p.nome)}), el('th', {text: comp.nome}))),
      el('tbody', null, lin('Realizado', r(p.realizado), r(o.realizado)), lin('Meta', r(p.meta), r(o.meta)), lin('Dias trabalhados', p.diasTrabalhados, o.diasTrabalhados),
        lin('Média por dia', r(p.mediaDia), r(o.mediaDia)), lin('Média em dias de loja', r(p.mediaLoja), r(o.mediaLoja)), lin('Média em dias de mezanino', r(p.mediaMezanino), r(o.mediaMezanino)))));
  }

  // Escala simples marcada à mão: um clique liga/desliga a marca escolhida (Mezanino por padrão).
  // Sem marca: vendeu no dia = Loja; não vendeu = folga. Não precisa marcar Loja.
  const MARCAS = ['Mezanino', 'Folga', 'Férias', 'Falta'];
  function escalaManual(p, Mx) {
    const {ano, mes} = U().st, box = el('div', {class: 'mt-quadro mt-esc-simples'});
    const marca = MARCAS.includes(vst.marcaEscala) ? vst.marcaEscala : 'Mezanino';
    box.append(el('h3', {text: 'Escala do mês'}),
      el('p', {class: 'sub', text: 'Só marque o que foge do normal. Sem marca: se vendeu no dia, conta como Loja; se não vendeu, é folga. Um clique marca o dia, outro clique desmarca. Marque Folga só para dias que ainda vão acontecer.'}));
    const barra = el('div', {class: 'mt-esc-barra', role: 'radiogroup', 'aria-label': 'O que o clique marca'}, el('span', {text: 'O clique marca:'}));
    MARCAS.forEach(m => barra.append(el('button', {type: 'button', role: 'radio', 'aria-checked': String(m === marca), class: 'mt-esc-op s-' + C.nrm(m) + (m === marca ? ' on' : ''), text: m + (m === 'Mezanino' ? ' (padrão)' : ''), onclick: () => { vst.marcaEscala = m; render(); }})));
    box.append(barra);
    const g = el('div', {class: 'mt-esc'});
    C.diasDoMes(ano, mes).forEach(d => {
      const e = Mx.escala.get(d + '|' + p.pid), sd = Mx.situacaoDia(p.pid, d), marcado = e && e.situacao && e.situacao !== 'Loja' ? e.situacao : '';
      const rot = marcado || (sd.implicito ? (sd.sit === 'Loja' ? 'Loja' : 'folga') : e && e.situacao === 'Loja' ? 'Loja' : '');
      const cls = marcado ? 's-' + C.nrm(marcado) : sd.implicito || (e && e.situacao === 'Loja') ? 's-impl s-impl-' + C.nrm(sd.sit || 'loja') : 's-nada';
      const dica = C.SEMANA[C.diaSemana(d)] + ' ' + C.isoBR(d) + ': ' + (marcado ? marcado + ' (clique para desmarcar)' : (sd.implicito ? (sd.sit === 'Loja' ? 'Loja (vendeu no dia)' : 'folga (não vendeu)') : 'sem venda registrada') + ' — clique para marcar ' + marca);
      g.append(el('button', {type: 'button', class: 'mt-esc-d ' + cls + (Mx.estado(d) === 'fechada' ? ' fech' : ''), title: dica, 'aria-label': dica, 'aria-pressed': String(!!marcado), onclick: async () => {
        const k = d + '|' + p.pid;
        await U().gravar([marcado ? {t: 'escala', del: k} : {t: 'escala', put: {k, data: d, pessoa_id: p.pid, situacao: marca, turno: 'Dia todo', observacao: '', manual: true}}]);
        render();
      }}, el('b', {text: +d.slice(8)}), el('span', {text: rot ? (marcado ? rot.slice(0, 3) : rot) : '·'})));
    });
    box.append(g, el('div', {class: 'mt-esc-leg'}, el('span', {class: 'lg s-mezanino', text: 'Mez = mezanino'}), el('span', {class: 'lg s-impl', text: 'Loja / folga = automático pela venda'})));
    return box;
  }

  // Anotações de acompanhamento
  function acompanhamento(p, Mx) {
    const box = el('div', {class: 'mt-quadro'}), lista = Mx.acompanhamentos.filter(a => a.pessoa_id === p.pid).sort((a, b) => a.data < b.data ? 1 : -1);
    const fd = el('input', {type: 'date', value: C.hojeLocal()}), ft = el('textarea', {rows: 2, class: 'mt-anot', placeholder: 'Conversa feita, combinado…'}), fr = el('input', {type: 'date', title: 'Próxima revisão'});
    box.append(el('h3', {text: 'Acompanhamento'}),
      el('div', {class: 'mt-acomp-form'}, el('div', null, el('label', {text: 'Data'}), fd), el('div', {class: 'mt-cresce'}, el('label', {text: 'Anotação'}), ft), el('div', null, el('label', {text: 'Próxima revisão'}), fr),
        el('button', {type: 'button', text: 'Salvar', onclick: async () => {
          if (!ft.value.trim() || !fd.value) return;
          await U().gravar([{t: 'acompanhamentos', put: {k: p.pid + '|' + fd.value + '|' + Date.now(), pessoa_id: p.pid, data: fd.value, texto: ft.value.trim(), proxima_revisao: fr.value || ''}}]);
          render();
        }})),
      lista.length ? el('ul', {class: 'mt-acomp'}, lista.map(a => el('li', null, el('b', {text: C.isoBR(a.data)}), ' ' + a.texto, a.proxima_revisao ? el('span', {class: 'mt-hint', text: ' · revisar em ' + C.isoBR(a.proxima_revisao)}) : '',
        el('button', {type: 'button', class: 'nlink mt-del', text: 'apagar', onclick: async () => { if (confirm('Apagar esta anotação?')) { await U().gravar([{t: 'acompanhamentos', del: a.k}]); render(); } }})))) : el('p', {class: 'sub', text: 'Nenhuma anotação ainda.'}));
    return box;
  }

  // Resumo do vendedor: só os números da pessoa; anotações ficam de fora por padrão.
  function resumo(p) {
    const Mx = M(), {ano, mes} = U().st, dlg = $('mtResumoDlg');
    const montar = comAnot => {
      const L = ['Resumo de ' + nomeCurto(p.nome) + ' — ' + U().mesNome(ano, mes), 'Função: ' + p.funcao,
        'Meta: ' + (p.meta != null ? C.reais(p.meta) : 'sem meta'), 'Realizado: ' + (p.realizado != null ? C.reais(p.realizado) : 'sem dados') + (p.pctMeta != null ? ' (' + C.pct(p.pctMeta) + ' da meta)' : ''),
        'Projeção: ' + (p.proj && p.proj.valor != null ? C.reais(p.proj.valor) : '—') + ' · ' + C.SITUACAO[p.situacao],
        'Falta: ' + (p.falta == null ? '—' : p.falta <= 0 ? 'meta batida' : C.reais(p.falta)) + (p.necessario ? ' · precisa de ' + C.reais(p.necessario) + ' por dia de trabalho' : ''),
        'Dias trabalhados: ' + p.diasTrabalhados + (p.diasMezanino ? ' (' + p.diasMezanino + ' de mezanino)' : ''),
        'Média por dia: ' + (p.mediaDia != null ? C.reais(Math.round(p.mediaDia)) : '—') + (p.mediaLoja != null ? ' · em dias de loja: ' + C.reais(Math.round(p.mediaLoja)) : '') + (p.mediaMezanino != null ? ' · em dias de mezanino: ' + C.reais(Math.round(p.mediaMezanino)) : '')];
      if (p.tendencia) L.push('Tendência (últimos 5 dias trabalhados contra os 5 anteriores): ' + C.pctSinal(p.tendencia.variacao));
      if (p.melhorDia) L.push('Melhor dia: ' + C.isoBR(p.melhorDia.d) + ' (' + C.reais(p.melhorDia.v) + ')');
      if (comAnot) Mx.acompanhamentos.filter(a => a.pessoa_id === p.pid).sort((a, b) => a.data < b.data ? -1 : 1).forEach(a => L.push('Anotação ' + C.isoBR(a.data) + ': ' + a.texto));
      return L.join('\n');
    };
    const pre = el('pre', {class: 'mt-resumo-txt'}), chk = el('input', {type: 'checkbox'});
    const atual = () => { pre.textContent = montar(chk.checked); };
    chk.onchange = atual; atual();
    dlg.replaceChildren(el('button', {type: 'button', class: 'fechar', 'aria-label': 'Fechar', text: '×', onclick: () => dlg.close()}), el('h3', {text: 'Resumo do vendedor'}), pre,
      el('label', {class: 'chk'}, chk, 'Incluir as anotações de acompanhamento'),
      el('div', {class: 'acts', style: 'justify-content:flex-end'},
        el('button', {type: 'button', class: 'sec', text: 'Copiar', onclick: async e => { try { await navigator.clipboard.writeText(pre.textContent); e.target.textContent = 'Copiado'; } catch (_) { e.target.textContent = 'Não consegui copiar'; } }}),
        el('button', {type: 'button', text: 'Imprimir', onclick: () => {
          const w = window.open('', '_blank'); if (!w) return;
          w.document.write('<!DOCTYPE html><meta charset="utf-8"><title>Resumo</title><pre style="font:15px/1.6 system-ui;white-space:pre-wrap">' + pre.textContent.replace(/[&<>]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'})[c]) + '</pre>');
          w.document.close(); w.focus(); w.print();
        }})));
    dlg.showModal();
  }

  // ===================== Gerenciar equipe =====================
  // Rótulo de um período: o mês inteiro pelo nome, senão as duas datas
  function rotuloPeriodo(ini, fim) {
    const a = +ini.slice(0, 4), m = +ini.slice(5, 7);
    if (ini.slice(8) === '01' && fim === C.isoDe(a, m, C.ultimoDia(a, m))) return U().mesNome(a, m);
    return C.isoBR(ini) + ' a ' + C.isoBR(fim);
  }
  // Equipe do filtro escolhido, nos períodos da comparação aberta no calendário
  function equipeDoFiltro(qual) { return M().equipeFiltro(qual, U().periodos()); }
  // Limpa a função e guarda o "Desfazer"
  async function limparFuncoes(pids) {
    const pl = M().planejarLimpeza(pids);
    if (!pl.pessoas.length) return;
    await U().gravar(pl.ops);
    pl.pessoas.forEach(pid => vst.gerSel.delete(pid));
    vst.desfazer = {n: pl.pessoas.length, ops: pl.desfazer};
    render();
  }
  function renderGerenciar(box) {
    const Mx = M(), y = window.scrollY, foco = document.activeElement && document.activeElement.id === 'mtGerBusca';
    const w0 = box.querySelector('.mt-ger-wrap'), rolagem = w0 ? [w0.scrollTop, w0.scrollLeft] : null; // a tabela tem rolagem própria
    if (!vst.gerSel) vst.gerSel = new Set();
    if (!['recente', 'anterior', 'todos'].includes(vst.gerFiltro)) vst.gerFiltro = 'recente';
    const eqR = equipeDoFiltro('recente'), eqA = equipeDoFiltro('anterior'), eqT = equipeDoFiltro('todos');
    const eq = vst.gerFiltro === 'anterior' ? eqA : vst.gerFiltro === 'todos' ? eqT : eqR;
    const todas = [...Mx.pessoas.values()];
    // Ordem fixa (alfabética, contas especiais no fim): trocar a função não muda a pessoa de lugar
    const pessoas = todas.filter(p => eq.ids.has(p.id)).sort((a, b) => (a.especial ? 1 : 0) - (b.especial ? 1 : 0) || a.nome.localeCompare(b.nome));
    const semF = pessoas.filter(p => !p.especial && !Mx.funcoesPorPessoa.has(p.id)).length;
    [...vst.gerSel].forEach(pid => { if (!eq.ids.has(pid)) vst.gerSel.delete(pid); });

    box.replaceChildren(el('div', {class: 'mt-eq-cab'}, el('div', null, el('button', {type: 'button', class: 'sec pd-sm', text: '← Equipe', onclick: () => { vst.gerenciar = false; render(); }}), el('h2', {class: 'mt-h2', text: 'Gerenciar equipe'})),
      el('p', {class: 'sub', style: 'margin:0;max-width:560px', text: 'A primeira função escolhida vale para todo o histórico. Uma mudança depois pede a data de início: os meses antigos continuam com a função antiga. Quem saiu continua no histórico. Avulso: venda de troca de outras lojas (fica fora do ranking e das metas).'})));

    // Barra: quem mostrar, pesquisa e limpar funções
    const opc = (v, txt, e) => el('option', {value: v, text: txt + (e.qual === 'todos' ? '' : ': ' + rotuloPeriodo(e.ini, e.fim)) + ' · ' + e.ids.size});
    const selG = el('select', {id: 'mtGerFiltro', title: 'Quem aparece na lista. Ocultar não apaga: vendas, metas e histórico continuam salvos.'},
      opc('recente', 'Período mais recente', eqR), opc('anterior', 'Período anterior', eqA), opc('todos', 'Todos', eqT));
    selG.value = vst.gerFiltro;
    selG.onchange = () => { vst.gerFiltro = selG.value; vst.gerAntigas = false; render(); };
    const busca = el('input', {type: 'search', id: 'mtGerBusca', class: 'tx', placeholder: 'Pesquisar nome…', value: vst.gerBusca || '', autocomplete: 'off', 'aria-label': 'Pesquisar pessoa pelo nome'});
    const antigas = el('input', {type: 'checkbox', id: 'mtGerAntigas'}); antigas.checked = !!vst.gerAntigas;
    antigas.onchange = () => { vst.gerAntigas = antigas.checked; };
    const limparSel = el('button', {type: 'button', class: 'sec', id: 'mtGerLimparSel', onclick: async () => {
      const alvo = Mx.planejarLimpeza([...vst.gerSel]).pessoas;
      if (!alvo.length || !confirm('Limpar a função de ' + alvo.length + (alvo.length === 1 ? ' pessoa' : ' pessoas') + '?\n\nVendas, metas, escala e anotações não mudam. Dá para desfazer logo depois.')) return;
      await limparFuncoes(alvo);
    }});
    const limparTodos = el('button', {type: 'button', class: 'sec', id: 'mtGerLimpar', text: 'Limpar de todos', title: 'Tira a função de todas as pessoas que aparecem na lista (Online e Venda da loja continuam)', onclick: async () => {
      const base = vst.gerAntigas ? todas : linhas.filter(l => !l.tr.hidden).map(l => l.p);
      const alvo = Mx.planejarLimpeza(base.map(p => p.id)).pessoas;
      if (!alvo.length) return;
      if (!confirm('Limpar a função de ' + alvo.length + (alvo.length === 1 ? ' pessoa' : ' pessoas') + '?' + (vst.gerAntigas ? '\n\nInclui as pessoas antigas que não aparecem na lista.' : '\n\nSó quem aparece na lista. As pessoas ocultas não mudam.') + '\nVendas, metas, escala e anotações não mudam. Dá para desfazer logo depois.')) return;
      await limparFuncoes(alvo);
    }});
    const contagem = el('span', {class: 'mt-hint', id: 'mtGerConta'});
    box.append(el('div', {class: 'mt-ger-barra'},
      el('div', null, el('label', {for: 'mtGerFiltro', text: 'Mostrar'}), selG),
      el('div', {class: 'mt-ger-busca'}, el('label', {for: 'mtGerBusca', text: 'Pesquisar'}), el('div', {class: 'mt-lupa'}, busca)),
      el('div', {class: 'mt-ger-limpar'}, el('label', {text: 'Limpar função'}), el('div', {class: 'acts'}, limparSel, limparTodos),
        eq.ocultos ? el('label', {class: 'chk mt-ger-ant', for: 'mtGerAntigas'}, antigas, 'incluir as ' + eq.ocultos + ' pessoas antigas') : ''),
      el('div', {class: 'mt-ger-info'}, contagem)));
    if (eq.aviso) box.append(el('div', {class: 'mt-aviso w', id: 'mtGerAviso'}, rotuloPeriodo(eq.aviso.pedido.ini, eq.aviso.pedido.fim) + ' ainda não tem vendas por pessoa. Mostrando a equipe de ' + rotuloPeriodo(eq.ini, eq.fim) + ' (e quem está na escala).'));
    if (vst.desfazer) {
      const d = vst.desfazer;
      box.append(el('div', {class: 'mt-aviso ok mt-desfazer', role: 'status'}, 'Função limpa de ' + d.n + (d.n === 1 ? ' pessoa' : ' pessoas') + '. ',
        el('button', {type: 'button', class: 'nlink', id: 'mtGerDesfazer', text: 'Desfazer', onclick: async () => { vst.desfazer = null; await U().gravar(d.ops); render(); }}),
        el('button', {type: 'button', class: 'fechar-p', 'aria-label': 'Fechar aviso', text: '×', onclick: () => { vst.desfazer = null; render(); }})));
    }

    const pares = Mx.nomesParecidos().filter(([a, b]) => pessoas.includes(a) || pessoas.includes(b));
    if (pares.length) box.append(el('div', {class: 'mt-quadro'}, el('h3', {text: 'Parecem a mesma pessoa'}), el('ul', null, pares.slice(0, 10).map(([a, b]) => el('li', null, nomeCurto(a.nome) + ' e ' + nomeCurto(b.nome) + ' ',
      el('button', {type: 'button', class: 'sec pd-sm', text: 'Unir', onclick: () => unir(b.id, a.id)})))), pares.length > 10 ? el('p', {class: 'mt-hint', text: 'e mais ' + (pares.length - 10) + ' par(es). Una estes primeiro.'}) : ''));

    const tb = el('tbody'), linhas = [];
    const atualizarSel = () => {
      const n = Mx.planejarLimpeza([...vst.gerSel]).pessoas.length;
      limparSel.textContent = 'Limpar das selecionadas' + (n ? ' (' + n + ')' : '');
      limparSel.disabled = !n;
      if (selTodas) { const vis = linhas.filter(l => !l.tr.hidden && l.chk); selTodas.checked = vis.length > 0 && vis.every(l => l.chk.checked); }
    };
    let selTodas = null;
    pessoas.forEach(p => {
      const fs = Mx.funcoesPorPessoa.get(p.id) || [], atual = Mx.funcaoEm(p.id, C.hojeLocal());
      const tdF = el('td', {class: 'l'});
      let chk = null;
      if (p.especial) tdF.append(el('span', {class: 'pd-tag', text: p.especial}));
      else {
        const s = el('select', {class: fs.length ? '' : 'mt-semf', 'aria-label': 'Função de ' + nomeCurto(p.nome), title: 'Função da pessoa. "Sem função" limpa a função desta pessoa (dá para desfazer)'}, [el('option', {value: '', text: 'Sem função'})].concat(C.FUNCOES.map(f => el('option', {value: f, text: f}))));
        s.value = fs.length ? atual : '';
        s.onchange = async () => {
          if (!s.value) { vst.mudandoFuncao = null; if (fs.length) await limparFuncoes([p.id]); else render(); return; }
          if (!fs.length) { await U().gravar([{t: 'funcoes_pessoa', put: {k: p.id + '|0000-00-00', pessoa_id: p.id, funcao: s.value, data_inicio: '0000-00-00'}}]); render(); }
          else { vst.mudandoFuncao = {pid: p.id, funcao: s.value}; render(); }
        };
        tdF.append(el('div', {class: 'mt-func-l'}, s, fs.length ? el('button', {type: 'button', class: 'sec pd-sm mt-limpar-1', text: 'Limpar', title: 'Volta para "Sem função". Vendas, metas, escala e anotações não mudam.', 'aria-label': 'Limpar a função de ' + nomeCurto(p.nome), onclick: () => limparFuncoes([p.id])}) : ''));
        if (vst.mudandoFuncao && vst.mudandoFuncao.pid === p.id) {
          const h = C.mesDe(C.hojeLocal()), di = el('input', {type: 'date', value: C.isoDe(h.ano, h.mes, 1)});
          s.value = vst.mudandoFuncao.funcao;
          tdF.append(el('div', {class: 'mt-muda'}, 'Vira ' + vst.mudandoFuncao.funcao + ' a partir de ', di,
            el('button', {type: 'button', class: 'pd-sm', text: 'Confirmar', onclick: async () => { if (!di.value) return; const f = vst.mudandoFuncao.funcao; vst.mudandoFuncao = null; await U().gravar([{t: 'funcoes_pessoa', put: {k: p.id + '|' + di.value, pessoa_id: p.id, funcao: f, data_inicio: di.value}}]); render(); }}),
            el('button', {type: 'button', class: 'sec pd-sm', text: 'Cancelar', onclick: () => { vst.mudandoFuncao = null; render(); }})));
        }
        chk = el('input', {type: 'checkbox', class: 'mt-sel', 'aria-label': 'Selecionar ' + nomeCurto(p.nome)});
        chk.checked = vst.gerSel.has(p.id);
        chk.onchange = () => { if (chk.checked) vst.gerSel.add(p.id); else vst.gerSel.delete(p.id); atualizarSel(); };
      }
      const hist = fs.length > 1 || (fs[0] && fs[0].data_inicio !== '0000-00-00') ? fs.map(f => f.funcao + (f.data_inicio === '0000-00-00' ? ' (desde o início)' : ' desde ' + C.isoBR(f.data_inicio))).join(' → ') : '';
      const ent = el('input', {type: 'date', value: p.data_entrada_manual || '', title: 'Entrada na loja. Vazio = primeiro dia com venda'}), sai = el('input', {type: 'date', value: p.data_saida || '', title: 'Saiu da loja (o histórico continua)'});
      ent.onchange = () => U().gravar([{t: 'pessoas', put: Object.assign({}, p, {data_entrada_manual: ent.value || null})}]).then(render);
      sai.onchange = () => U().gravar([{t: 'pessoas', put: Object.assign({}, p, {data_saida: sai.value || null})}]).then(render);
      const selU = el('select', {title: 'Une esta pessoa a outra (nomes diferentes da mesma pessoa)'}, el('option', {value: '', text: '—'}), todas.filter(x => x.id !== p.id && !x.especial).sort((a, b) => a.nome.localeCompare(b.nome)).map(x => el('option', {value: x.id, text: nomeCurto(x.nome)})));
      selU.onchange = () => { if (selU.value) unir(p.id, selU.value); selU.value = ''; };
      const tr = el('tr', {class: p.data_saida ? 'mt-saiu' : '', 'data-pid': p.id}, el('td', {class: 'mt-selc'}, chk || ''), el('td', {class: 'l mt-nome'}, nomeCurto(p.nome), (p.outros_nomes || []).length ? el('small', {class: 'mt-hint', text: ' também: ' + p.outros_nomes.join(', ')}) : ''),
        tdF, el('td', {class: 'l mt-hint', text: hist}), el('td', null, p.especial ? '' : ent), el('td', null, p.especial ? '' : sai), el('td', {class: 'l'}, p.especial ? '' : selU));
      linhas.push({tr, p, chk, txt: C.nrm([p.nome].concat(p.outros_nomes || []).join(' '))});
      tb.append(tr);
    });
    const vazio = el('tr', {hidden: true}, el('td', {class: 'l mt-hint', colspan: 7, text: vst.gerFiltro === 'todos' ? 'Ninguém com esse nome.' : 'Ninguém com esse nome nesta lista. Troque "Mostrar" para "Todos".'}));
    tb.append(vazio);
    // Pesquisa: filtra na hora, sem redesenhar (a página não sai do lugar)
    const filtrar = () => {
      vst.gerBusca = busca.value;
      const q = C.nrm(busca.value).split(' ').filter(Boolean);
      let n = 0;
      linhas.forEach(l => { const ok = q.every(t => l.txt.includes(t)); l.tr.hidden = !ok; if (ok) n++; });
      vazio.hidden = n > 0;
      const base = eq.qual === 'todos' ? pessoas.length + (pessoas.length === 1 ? ' pessoa no histórico' : ' pessoas no histórico')
        : pessoas.length + (pessoas.length === 1 ? ' pessoa em ' : ' pessoas em ') + rotuloPeriodo(eq.ini, eq.fim) + (eq.ocultos ? ', ' + eq.ocultos + (eq.ocultos === 1 ? ' antiga oculta' : ' antigas ocultas') : '');
      contagem.textContent = base + (q.length ? ' · ' + n + ' na pesquisa' : '') + (semF ? ' · ' + semF + ' sem função' : '');
      atualizarSel();
    };
    busca.oninput = filtrar;
    selTodas = el('input', {type: 'checkbox', id: 'mtGerSelTodas', 'aria-label': 'Selecionar todas as pessoas da lista'});
    selTodas.onchange = () => { linhas.forEach(l => { if (!l.tr.hidden && l.chk) { l.chk.checked = selTodas.checked; if (selTodas.checked) vst.gerSel.add(l.p.id); else vst.gerSel.delete(l.p.id); } }); atualizarSel(); };
    filtrar();
    const wrap = el('div', {class: 'wrap mt-ger-wrap'}, el('table', {class: 'mt-tab'}, el('thead', null, el('tr', null, el('th', {class: 'mt-selc'}, selTodas), ['Pessoa', 'Função', 'Histórico de funções', 'Entrada', 'Saída', 'Unir com'].map((t, i) => el('th', {class: i < 3 || i === 5 ? 'l' : '', text: t})))), tb));
    box.append(wrap);
    // Depois de gravar, a página e a tabela voltam exatamente onde estavam
    window.scrollTo(0, y);
    if (rolagem) { wrap.scrollTop = rolagem[0]; wrap.scrollLeft = rolagem[1]; }
    if (foco) { busca.focus(); busca.setSelectionRange(busca.value.length, busca.value.length); }
  }

  async function unir(deId, paraId) {
    const Mx = M(), de = Mx.pessoas.get(deId), para = Mx.pessoas.get(paraId);
    if (!confirm('Unir "' + de.nome + '" com "' + para.nome + '"?\n\nTodas as vendas, metas, escala e anotações de "' + de.nome + '" passam para "' + para.nome + '", e o nome antigo vira um nome alternativo. As próximas importações com esse nome já entram na pessoa certa.')) return;
    const dados = await DB.carregarTudo();
    await U().gravar(Mx.planejarUniao(deId, paraId, dados));
    render();
  }

  // ===================== Metas dos vendedores (no Cadastro de metas) =====================
  function renderMetasVend(box, ano, mes) {
    const Mx = M(), fimMes = C.isoDe(ano, mes, C.ultimoDia(ano, mes)), iniMes = C.isoDe(ano, mes, 1);
    const ref = C.mesDe(fimMes < C.hojeLocal() ? fimMes : C.hojeLocal()), dRef = fimMes < C.hojeLocal() ? fimMes : C.hojeLocal() > iniMes ? C.hojeLocal() : iniMes;
    // Só a equipe do mês (venda ou escala; sem dados ainda, a do último mês com venda) e quem já tem meta nele
    const eqM = Mx.equipeFiltro('recente', [{ini: iniMes, fim: fimMes}]);
    const todosV = [...Mx.pessoas.values()].filter(p => !p.especial && Mx.funcaoEm(p.id, dRef) === 'Vendedor' && (!p.data_saida || p.data_saida >= iniMes));
    const daEquipe = p => eqM.ids.has(p.id) || Mx.meta(ano, mes, 'pessoa', p.id) != null;
    const antigos = todosV.filter(p => !daEquipe(p)).length;
    const vends = todosV.filter(p => vst.metasAntigas || daEquipe(p)).sort((a, b) => a.nome.localeCompare(b.nome));
    const chkAnt = el('input', {type: 'checkbox', id: 'mtMetasAntigas'}); chkAnt.checked = !!vst.metasAntigas;
    chkAnt.onchange = () => { vst.metasAntigas = chkAnt.checked; renderMetasVend(box, ano, mes); };
    box.replaceChildren(el('h2', {class: 'mt-h2', text: 'Vendedores'}));
    if (eqM.aviso) box.append(el('p', {class: 'mt-hint', text: U().mesNome(ano, mes) + ' ainda não tem vendas por pessoa: a lista usa a equipe de ' + rotuloPeriodo(eqM.ini, eqM.fim) + ' e quem está na escala.'}));
    if (antigos) box.append(el('label', {class: 'chk', for: 'mtMetasAntigas'}, chkAnt, 'Mostrar também ' + antigos + (antigos === 1 ? ' vendedor antigo' : ' vendedores antigos') + ' (fora da equipe deste mês)'));
    if (!vends.length) { box.append(el('p', {class: 'sub', style: 'margin:0', text: 'Nenhuma pessoa com a função Vendedor. Classifique a equipe no painel Vendedores › Gerenciar equipe.'})); return; }
    const ant = C.somaMes(ano, mes, -1), padrao = Mx.metaPadraoVend(ano, mes), kPad = Mx.kMetaPadraoVend(ano, mes);
    const linhas = vends.map(p => {
      const anterior = Mx.vendedorMes(p.id, ant.ano, ant.mes).realizado, propria = Mx.meta(ano, mes, 'pessoa', p.id), v = propria != null ? propria : padrao;
      const inp = el('input', {type: 'text', inputmode: 'decimal', class: 'tx mt-reais' + (propria == null && padrao != null ? ' mt-padrao' : ''), 'data-pid': p.id, value: v == null ? '' : (v / 100).toLocaleString('pt-BR', {minimumFractionDigits: 2}), placeholder: 'sem meta'});
      const tag = el('span', {class: 'mt-tag-padrao', text: propria == null && padrao != null ? 'padrão' : '', title: 'Usa a meta padrão do vendedor. Digite outro valor para dar uma meta própria.'});
      inp.addEventListener('input', () => { inp.classList.remove('mt-padrao'); tag.textContent = ''; somar(); });
      return {p, inp, propria, linha: el('div', {class: 'mt-mf'}, el('label', {text: nomeCurto(p.nome)}), el('div', {class: 'mt-linha'}, inp, tag), el('span', {class: 'mt-ref', text: anterior != null ? 'mês anterior: ' + C.reais(anterior) : 'mês anterior: sem dados'}))};
    });
    const vTodos = el('input', {type: 'text', inputmode: 'decimal', class: 'tx mt-reais', id: 'mtMetaPadraoVend', placeholder: '120.000,00', value: padrao != null ? (padrao / 100).toLocaleString('pt-BR', {minimumFractionDigits: 2}) : ''}), vTotal = el('input', {type: 'text', inputmode: 'decimal', class: 'tx mt-reais', placeholder: '600.000,00'});
    const msg = el('div', {class: 'msg'}), aviso = el('div', {class: 'err'}), soma = el('b');
    const fmt = c => (c / 100).toLocaleString('pt-BR', {minimumFractionDigits: 2});
    function somar() {
      const vs = linhas.map(l => C.centavos(l.inp.value)), ruins = vs.filter(v => Number.isNaN(v)).length, s = vs.reduce((t, v) => t + (v > 0 ? v : 0), 0);
      linhas.forEach((l, i) => l.inp.classList.toggle('ruim', Number.isNaN(vs[i])));
      soma.textContent = C.reais(s);
      const loja = Mx.meta(ano, mes, 'loja', 'loja');
      aviso.textContent = ruins ? 'Valor ilegível em ' + ruins + ' campo(s).' : loja != null && s && s !== loja ? 'A soma dos vendedores (' + C.reais(s) + ') é diferente da meta da loja (' + C.reais(loja) + '). Dá para salvar assim mesmo.' : '';
    }
    const padraoInfo = el('div', {class: 'mt-padrao-info', id: 'mtPadraoInfo'}, padrao != null ? ['Meta padrão do vendedor: ', el('b', {text: C.reais(padrao)}), ' — vale para quem virar vendedor neste mês e não tiver meta própria.'] : 'Sem meta padrão neste mês. Use "Mesmo valor para todos" para definir: quem virar vendedor depois já fica com ela.');
    async function gravarPadrao(c) {
      await U().gravar([c == null ? {t: 'configuracoes', del: kPad} : {t: 'configuracoes', put: {k: kPad, valor: c}}]);
      Mx.config[kPad] = c;
    }
    box.append(el('p', {class: 'sub', text: 'Uma meta para cada pessoa com a função Vendedor. Ao lado, o que ela vendeu no mês anterior.'}), padraoInfo,
      el('div', {class: 'ctrl', style: 'margin-top:0'},
        el('div', null, el('label', {text: 'Mesmo valor para todos'}), el('div', {class: 'mt-linha'}, vTodos, el('button', {type: 'button', class: 'sec pd-sm', text: 'Aplicar', title: 'Põe o valor em todos e grava como meta padrão do vendedor no mês', onclick: async () => {
          const c = C.centavos(vTodos.value); if (!(c >= 0)) return;
          linhas.forEach(l => { l.inp.value = fmt(c); l.inp.classList.remove('mt-padrao'); });
          await gravarPadrao(c);
          padraoInfo.replaceChildren('Meta padrão do vendedor: ', el('b', {text: C.reais(c)}), ' — vale para quem virar vendedor neste mês e não tiver meta própria.');
          msg.textContent = 'Meta padrão gravada. Clique em Salvar para gravar a meta de cada um.';
          somar();
        }}))),
        el('div', null, el('label', {text: 'Dividir um total pelos dias de trabalho'}), el('div', {class: 'mt-linha'}, vTotal, el('button', {type: 'button', class: 'sec pd-sm', text: 'Dividir', onclick: () => {
          const c = C.centavos(vTotal.value); if (!(c > 0)) return;
          const dias = linhas.map(l => C.diasDoMes(ano, mes).filter(d => { const e = Mx.situacaoDia(l.p.id, d).sit; return e === 'Loja' || e === 'Mezanino'; }).length);
          const temEscala = dias.some(n => n > 0), partes = C.distribuir(c, temEscala ? dias : linhas.map(() => 1));
          linhas.forEach((l, i) => { l.inp.value = fmt(partes[i]); });
          msg.textContent = temEscala ? 'Dividido pelos dias de trabalho da escala.' + (dias.some(n => !n) ? ' Quem não tem escala ficou com zero: confira.' : '') : 'Sem escala neste mês: dividido por igual entre os vendedores.';
          somar();
        }})))),
      el('div', {class: 'mt-metas'}, linhas.map(l => l.linha), el('div', {class: 'mt-mf soma'}, el('span', {text: 'Soma dos vendedores'}), soma, el('span', {class: 'mt-ref', text: Mx.meta(ano, mes, 'loja', 'loja') != null ? 'meta da loja: ' + C.reais(Mx.meta(ano, mes, 'loja', 'loja')) : 'loja sem meta'}))),
      aviso,
      el('div', {class: 'acts'}, el('button', {type: 'button', class: 'sec', text: 'Copiar do mês anterior', onclick: () => { let n = 0; const pAnt = Mx.metaPadraoVend(ant.ano, ant.mes); if (pAnt != null && typeof vTodos !== 'undefined') vTodos.value = fmt(pAnt); linhas.forEach(l => { const v = Mx.meta(ant.ano, ant.mes, 'pessoa', l.p.id); if (v != null) { l.inp.value = fmt(v); n++; } else if (pAnt != null) { l.inp.value = fmt(pAnt); n++; } }); msg.textContent = n ? n + ' meta(s) copiadas. Confira e salve.' : 'O mês anterior não tem metas de vendedores.'; somar(); }}),
        el('button', {type: 'button', id: 'mtSalvarMetasVend', text: 'Salvar metas dos vendedores', onclick: async () => {
          if (linhas.some(l => Number.isNaN(C.centavos(l.inp.value)))) { somar(); return; }
          const agora = new Date().toISOString(), ops = [], cp = vTodos.value.trim() ? C.centavos(vTodos.value) : null;
          if (cp == null || cp >= 0) { if ((cp ?? null) !== (Mx.metaPadraoVend(ano, mes) ?? null)) ops.push(cp == null ? {t: 'configuracoes', del: kPad} : {t: 'configuracoes', put: {k: kPad, valor: cp}}); }
          const padNovo = cp >= 0 ? cp : null;
          linhas.forEach(l => {
            const k = MetasModelo.kMeta(ano, mes, 'pessoa', l.p.id), ant0 = Mx.metas.get(k), va = ant0 ? ant0.valor : null;
            let v = C.centavos(l.inp.value);
            if (!ant0 && padNovo != null && v === padNovo) v = null; // igual ao padrão: segue a meta padrão
            if (!ant0 && padNovo == null && v == null) return;
            if (va === v) return;
            ops.push(v == null ? {t: 'metas', del: k} : {t: 'metas', put: {k, id: k, ano, mes, tipo: 'pessoa', item_id: l.p.id, valor: v}});
            if (ant0) ops.push({t: 'metas_alteracoes', put: {k: k + '|' + agora, meta_id: k, valor_antigo: va, valor_novo: v, alterado_em: agora}});
          });
          if (!ops.length) { msg.textContent = 'Nada mudou.'; return; }
          await U().gravar(ops);
          U().renderMetas();
          $('mtMetasMsg').textContent = 'Metas dos vendedores salvas.';
        }})), msg);
    somar();
  }

  // ===================== Importar vendedor × categoria (colar da tela ou modelo CSV da IA) =====================
  let contorno = null;
  const INSTRUCAO_CSV = 'Transforme a tabela anexada (venda por vendedor e categoria) em CSV com as colunas:\ndata_inicio;data_fim;vendedor;categoria;valor\n- Datas no formato DD/MM/AAAA. Valor no formato 1.234,56.\n- Uma linha por vendedor e categoria. Use o nome da categoria exatamente como aparece no sistema.\n- Não invente valores. Se algo estiver ilegível, escreva CONFERIR no valor.\n- Não inclua a linha de total nem dados pessoais além do nome.';

  function renderContorno() {
    const box = $('mtImpContornoBox'), Mx = M();
    if (!box.dataset.pronto) {
      box.dataset.pronto = '1';
      const pessoas = [...Mx.pessoas.values()].filter(p => !p.especial).sort((a, b) => a.nome.localeCompare(b.nome));
      box.append(el('div', {class: 'card ajuda'}, el('h2', {text: 'Vendedor × categoria'}),
        el('p', {text: 'A planilha comum não diz quanto cada vendedor vendeu de cada categoria. Dois contornos:'}),
        el('ol', null, el('li', null, el('b', {text: 'Colar da tela: '}), 'copie a tabela de vendas do vendedor por categoria no sistema base, escolha a pessoa e o período e cole abaixo.'),
          el('li', null, el('b', {text: 'Modelo preenchido por IA: '}), 'mande um print da tela para uma IA com a instrução abaixo e cole aqui o CSV que ela devolver (data_inicio;data_fim;vendedor;categoria;valor).')),
        el('button', {type: 'button', class: 'sec', text: 'Copiar instrução para IA', onclick: async e => { try { await navigator.clipboard.writeText(INSTRUCAO_CSV); e.target.textContent = 'Instrução copiada'; } catch (_) { e.target.textContent = 'Não consegui copiar'; } }})),
        el('div', {class: 'card'},
          el('div', {class: 'ctrl', style: 'margin-top:0'},
            el('div', null, el('label', {for: 'mtCtPessoa', text: 'Pessoa (para colar da tela)'}), el('select', {id: 'mtCtPessoa'}, el('option', {value: '', text: '—'}), pessoas.map(p => el('option', {value: p.id, text: nomeCurto(p.nome)})))),
            el('div', null, el('label', {for: 'mtCtIni', text: 'De'}), el('input', {type: 'date', id: 'mtCtIni', class: 'mt-dt'})),
            el('div', null, el('label', {for: 'mtCtFim', text: 'Até'}), el('input', {type: 'date', id: 'mtCtFim', class: 'mt-dt'}))),
          el('label', {for: 'mtCtTexto', style: 'margin-top:12px', text: 'Cole aqui'}), el('textarea', {id: 'mtCtTexto', rows: 7, class: 'mt-anot', placeholder: 'PAPELARIA\t1.234,56\nL.JUVENIL\t2.000,00\n\nou\n\ndata_inicio;data_fim;vendedor;categoria;valor'}),
          el('div', {class: 'acts'}, el('button', {type: 'button', text: 'Conferir', onclick: lerContorno})), el('div', {id: 'mtCtPrev'})));
    }
  }

  // Acha a categoria (pelo código, pelo nome ou pelo grupo)
  function acharCategoria(t) {
    const Mx = M(), s = C.separarCategoria(t), n = C.nrm(s.nome);
    if (/^\d+$/.test(s.id) && Mx.categorias.has(s.id)) return {tipo: 'categoria', id: s.id, nome: Mx.categorias.get(s.id).nome};
    const g = C.GRUPOS.find(x => C.nrm(x) === n);
    if (g) return {tipo: 'grupo', id: g, nome: g};
    const c = [...Mx.categorias.values()].find(x => C.nrm(x.nome) === n) || [...Mx.categorias.values()].find(x => C.nrm(x.nome).includes(n) && n.length > 3);
    return c ? {tipo: 'categoria', id: c.id, nome: c.nome} : null;
  }

  // Datas do CSV: 01/12/2026 ou 2026-12-01
  const dataCsv = t => { t = (t || '').trim(); return /^\d{4}-\d{2}-\d{2}$/.test(t) ? (C.brIso(C.isoBR(t)) === t ? t : null) : C.brIso(t); };
  function lerContorno() {
    const Mx = M(), txt = $('mtCtTexto').value, prev = $('mtCtPrev'), linhas = txt.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const sep = l => l.includes('\t') ? l.split('\t') : l.includes(';') ? l.split(';') : l.split(/\s{2,}/);
    const itens = [];
    let modo = 'tela';
    if (linhas.length && /data_inicio/i.test(linhas[0])) {
      modo = 'csv';
      const cab = sep(linhas[0]).map(C.nrm), ix = k => cab.indexOf(k);
      linhas.slice(1).forEach((l, i) => {
        const c = sep(l), ini = dataCsv(c[ix('data_inicio')]), fim = dataCsv(c[ix('data_fim')]), nome = (c[ix('vendedor')] || '').trim(), cat = (c[ix('categoria')] || '').trim(), v = C.centavos(c[ix('valor')]);
        itens.push({linha: i + 2, ini, fim, nome, pid: Mx.nomeParaId.get(C.nrm(nome)) || '', cat, alvo: acharCategoria(cat), valor: v});
      });
    } else {
      const pid = $('mtCtPessoa').value, ini = $('mtCtIni').value, fim = $('mtCtFim').value || ini;
      linhas.forEach((l, i) => {
        const c = sep(l).map(x => x.trim()).filter(Boolean);
        if (c.length < 2 || /^total/i.test(C.nrm(c[0]))) return;
        const vi = [...c.keys()].reverse().find(j => j > 0 && Number.isFinite(C.centavos(c[j])) && /,\d{2}$|^\d+$/.test(c[j].replace(/^R\$\s*/, '')));
        if (vi == null) return;
        itens.push({linha: i + 1, ini, fim, nome: (Mx.pessoas.get(pid) || {}).nome || '', pid, cat: c[0], alvo: acharCategoria(c[0]), valor: C.centavos(c[vi])});
      });
    }
    itens.forEach(it => {
      it.erros = [];
      if (!it.ini || !it.fim || it.ini > it.fim) it.erros.push(modo === 'tela' ? 'escolha o período' : 'data ilegível');
      if (!it.pid) it.erros.push(modo === 'tela' ? 'escolha a pessoa' : 'nome desconhecido: associe a uma pessoa');
      if (!it.alvo) it.erros.push('categoria desconhecida');
      if (it.valor == null || Number.isNaN(it.valor)) it.erros.push('valor ilegível');
    });
    contorno = {itens, modo};
    desenharContorno(prev);
  }
  function desenharContorno(prev) {
    const Mx = M(), {itens} = contorno, pessoas = [...Mx.pessoas.values()].filter(p => !p.especial).sort((a, b) => a.nome.localeCompare(b.nome));
    const cats = C.GRUPOS.map(g => ({tipo: 'grupo', id: g, nome: g})).concat([...Mx.categorias.values()].map(c => ({tipo: 'categoria', id: c.id, nome: c.nome})));
    if (!itens.length) { prev.replaceChildren(el('p', {class: 'err', text: 'Não achei nenhuma linha com categoria e valor.'})); return; }
    const reval = it => { it.erros = it.erros.filter(e => !/pessoa|nome desconhecido/.test(e) || !it.pid).filter(e => !/categoria/.test(e) || !it.alvo); desenharContorno(prev); };
    const tb = el('tbody');
    itens.forEach(it => {
      const tdP = el('td', {class: 'l'}), tdC = el('td', {class: 'l'});
      if (!it.pid && it.nome !== undefined && contorno.modo === 'csv') {
        const s = el('select', null, el('option', {value: '', text: 'Associar "' + it.nome + '" a…'}), pessoas.map(p => el('option', {value: p.id, text: nomeCurto(p.nome)})));
        s.onchange = () => { itens.filter(x => x.nome === it.nome).forEach(x => { x.pid = s.value; reval(x); }); };
        tdP.append(s);
      } else tdP.textContent = nomeCurto((Mx.pessoas.get(it.pid) || {}).nome || it.nome || '—');
      if (!it.alvo) {
        const s = el('select', null, el('option', {value: '', text: 'Qual é "' + it.cat + '"?'}), cats.map((c, i) => el('option', {value: i, text: c.nome})));
        s.onchange = () => { if (s.value !== '') { it.alvo = cats[+s.value]; reval(it); } };
        tdC.append(s);
      } else tdC.textContent = it.alvo.nome + (it.alvo.tipo === 'grupo' ? ' (grupo)' : '');
      tb.append(el('tr', {class: it.erros.length ? 'mt-st-erro' : ''}, el('td', {class: 'l', text: it.ini ? C.isoBR(it.ini) + (it.fim !== it.ini ? ' a ' + C.isoBR(it.fim) : '') : '—'}), tdP, tdC,
        el('td', {text: it.valor != null && !Number.isNaN(it.valor) ? C.reais(it.valor) : '—'}), el('td', {class: 'l mt-det' + (it.erros.length ? ' w' : ''), text: it.erros.join('; ') || 'pronto'})));
    });
    const ok = itens.filter(it => !it.erros.length);
    prev.replaceChildren(el('div', {class: 'wrap', style: 'margin-top:12px'}, el('table', {class: 'mt-tab'}, el('thead', null, el('tr', null, ['Período', 'Pessoa', 'Categoria ou grupo', 'Valor', 'Situação'].map((t, i) => el('th', {class: i === 3 ? '' : 'l', text: t})))), tb)),
      el('div', {class: 'acts'}, el('button', {type: 'button', id: 'mtCtSalvar', disabled: !ok.length, text: 'Salvar ' + ok.length + ' linha(s)', onclick: async () => {
        const id = 'imp-ct-' + Date.now().toString(36), escritas = ok.map(it => ({t: 'vendas_pessoa_categoria', rec: {k: it.ini + '|' + it.fim + '|' + it.pid + '|' + it.alvo.tipo + '|' + it.alvo.id, data_inicio: it.ini, data_fim: it.fim, pessoa_id: it.pid, tipo: it.alvo.tipo, item_id: it.alvo.id, valor: it.valor, importacao_id: id}}));
        const ds = ok.map(it => it.ini).concat(ok.map(it => it.fim)).sort();
        await DB.aplicarImportacao({imp: {k: id, id, arquivo: contorno.modo === 'csv' ? 'CSV colado (vendedor × categoria)' : 'Colado da tela (vendedor × categoria)', recorte: 'pessoa_categoria', recorte_id: '', recorte_nome: '', data_inicio: ds[0], data_fim: ds[ds.length - 1], importado_em: new Date().toISOString(), total: ok.reduce((s, it) => s + it.valor, 0)}, escritas});
        await U().recarregar();
        prev.replaceChildren(el('p', {class: 'msg', text: ok.length + ' linha(s) salvas. A venda por setor aparece na página de cada vendedor.'}));
        $('mtCtTexto').value = '';
      }})));
  }

  window.MetasVend = {render, abrirPessoa, irPara, renderMetasVend, renderContorno, estado: vst, nomeCurto};
})();
