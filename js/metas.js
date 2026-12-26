'use strict';
// ===== Metas: telas (calendário, importação, cadastro de metas, configurações) =====
(() => {
  const C = MetasCore, Mo = MetasModelo, DB = MetasDB, PL = MetasPlanilha;
  let M = null, aberto = false;
  const hoje0 = C.mesDe(C.hojeLocal());
  const st = {aba: 'cal', ano: hoje0.ano, mes: hoje0.mes, livre: false, ini: '', fim: '', compIni: '', modo: 'semana', base: 'loja', cat: '', diaAberto: null, metaAno: hoje0.ano, metaMes: hoje0.mes, impTab: 'mtImpVendas'};
  const ROT_SIT = C.SITUACAO;

  // ----- Pequenos utilitários de tela -----
  function el(tag, attrs, ...filhos) {
    const e = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v;
      else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'style') e.style.cssText = v;
      else e.setAttribute(k, v === true ? '' : v);
    }
    filhos.flat().forEach(f => { if (f != null && f !== false) e.append(f.nodeType ? f : document.createTextNode(String(f))); });
    return e;
  }
  const semAnim = () => !M || M.config.animacoes === false || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const erro = t => { $('mtErro').textContent = t || ''; };
  const filtro = () => st.cat ? {tipo: 'categoria', id: st.cat} : st.base === 'loja' ? {tipo: 'loja'} : {tipo: 'grupo', id: st.base};
  const nomeFiltro = f => f.tipo === 'loja' ? 'Venda loja (geral)' : f.tipo === 'grupo' ? f.id : (M.categorias.get(f.id) ? M.categorias.get(f.id).nome + ' (' + M.grupoDe(f.id) + ')' : f.id);
  const mesNome = (a, m) => C.MESES[m - 1] + ' de ' + a;
  const mesInput = (a, m) => a + '-' + C.pad(m);

  // Números que contam até o valor novo. Um "token" por elemento: trocar de filtro rápido nunca deixa número antigo.
  function contar(e, alvo, fmt) {
    const tk = (e._tk || 0) + 1; e._tk = tk;
    const de = e._v;
    e._v = alvo;
    if (alvo == null || de == null || semAnim() || de === alvo) { e.textContent = alvo == null ? '—' : fmt(alvo); return; }
    const t0 = performance.now(), dur = 320;
    const passo = t => {
      if (e._tk !== tk) return;
      const k = Math.min(1, (t - t0) / dur), ease = 1 - Math.pow(1 - k, 3);
      e.textContent = fmt(Math.round(de + (alvo - de) * ease));
      if (k < 1) requestAnimationFrame(passo); else e.textContent = fmt(alvo);
    };
    requestAnimationFrame(passo);
  }

  // Texto fixo num número animado: cancela a animação que estiver rodando.
  function fixo(e, t) { e._tk = (e._tk || 0) + 1; e._v = null; e.textContent = t; }

  async function recarregar() { M = MetasEquipe.estender(Mo.criarModelo(await DB.carregarTudo())); }
  async function gravar(ops) { await DB.gravar(ops); await recarregar(); }

  // ===================== Abertura e abas =====================
  async function abrir(hash) {
    if (!aberto) {
      aberto = true;
      try { await recarregar(); } catch (e) { erro('Não consegui abrir o banco do navegador: ' + (e.message || e)); return; }
      ligar();
    }
    if (hash) aplicarRota(hash);
    trocarAba(st.aba);
  }

  // ===================== Endereços (o Voltar do navegador volta para a tela anterior) =====================
  // #metas | #metas/livraria | #metas/papelaria | #metas/informatica | #metas/vendedores[/equipe|/<pessoa>]
  // #metas/importar[/contorno|/escala] | #metas/metas | #metas/config
  const SLUG = {Livraria: 'livraria', Papelaria: 'papelaria', 'Informática e Games': 'informatica'};
  const ABA_SLUG = {imp: 'importar', met: 'metas', cfg: 'config'};
  function rotaAtual() {
    if (st.aba !== 'cal') return '#metas/' + ABA_SLUG[st.aba] + (st.aba === 'imp' && st.impTab !== 'mtImpVendas' ? (st.impTab === 'mtImpEscala' ? '/escala' : '/contorno') : '');
    if (st.base === 'vend') { const v = MetasVend.estado; return '#metas/vendedores' + (v.gerenciar ? '/equipe' : v.pessoa ? '/' + encodeURIComponent(v.pessoa) : ''); }
    return st.base === 'loja' ? '#metas' : '#metas/' + SLUG[st.base];
  }
  function tituloRota() {
    const aba = {cal: '', imp: 'Importar', met: 'Cadastro de metas', cfg: 'Configurações'}[st.aba];
    let t = aba;
    if (st.aba === 'cal') {
      if (st.base !== 'vend') t = st.base === 'loja' ? 'Calendário' : st.base;
      else { const v = MetasVend.estado, p = v.pessoa && M.pessoas.get(v.pessoa); t = v.gerenciar ? 'Gerenciar equipe' : p ? MetasVend.nomeCurto(p.nome) : 'Vendedores'; }
    }
    return 'Metas · ' + t + ' — Painel Leitura';
  }
  function marcarRota() {
    if (location.hash !== '#metas' && !location.hash.startsWith('#metas/')) return;
    const h = rotaAtual();
    if (location.hash !== h) history.pushState(null, '', h);
    document.title = tituloRota();
    // Faixa "Mostrando": onde a pessoa está dentro de Vendedores
    if (st.aba === 'cal' && st.base === 'vend') {
      const v = MetasVend.estado, p = v.pessoa && M.pessoas.get(v.pessoa);
      $('mtFaixaNome').textContent = 'Vendedores' + (v.gerenciar ? ' › Gerenciar equipe' : p ? ' › ' + MetasVend.nomeCurto(p.nome) : '');
    }
  }
  function aplicarRota(h) {
    const partes = h.replace(/^#metas\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
    const [a, b] = partes;
    const abaDe = {importar: 'imp', metas: 'met', config: 'cfg'};
    if (abaDe[a]) { st.aba = abaDe[a]; if (a === 'importar') st.impTab = b === 'escala' ? 'mtImpEscala' : b === 'contorno' ? 'mtImpContorno' : 'mtImpVendas'; return; }
    st.aba = 'cal';
    if (a === 'vendedores') { st.base = 'vend'; MetasVend.irPara({gerenciar: b === 'equipe', pessoa: b && b !== 'equipe' ? b : null}); return; }
    const g = Object.keys(SLUG).find(k => SLUG[k] === a);
    st.base = g || 'loja'; st.cat = '';
  }
  // Atalhos usados pelas outras telas do módulo
  function irPara(rota) { aplicarRota('#metas/' + rota); trocarAba(st.aba); window.scrollTo({top: 0}); }
  function abrirFiltro(g) { st.base = g; st.cat = ''; renderCal(); $('mtFiltros').scrollIntoView({block: 'nearest', behavior: semAnim() ? 'auto' : 'smooth'}); }

  function trocarAba(a) {
    st.aba = a;
    document.querySelectorAll('.mt-abas button').forEach(b => { const on = b.dataset.aba === a; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    ['cal', 'imp', 'met', 'cfg'].forEach(x => { $('mt-' + x).hidden = x !== a; });
    avisoSemMeta();
    if (a === 'cal') renderCal(); else if (a === 'imp') renderImp(); else if (a === 'met') renderMetas(); else renderCfg();
    marcarRota();
  }
  function renderImp() {
    impTab(st.impTab || 'mtImpVendas');
    renderHist();
    MetasAnalise.renderConferencias($('mtConferencias'));
  }
  function impTab(q) {
    st.impTab = q;
    [['mtImpVendas', 'mtImpVendasBox'], ['mtImpContorno', 'mtImpContornoBox'], ['mtImpEscala', 'mtImpEscalaBox']].forEach(([b, x]) => { $(b).classList.toggle('on', b === q); $(b).setAttribute('aria-pressed', b === q); $(x).hidden = b !== q; });
    if (q === 'mtImpContorno') MetasVend.renderContorno();
    if (q === 'mtImpEscala') MetasAnalise.renderEscala();
    marcarRota();
  }

  function avisoSemMeta() {
    const b = $('mtSemMeta'), h = C.mesDe(C.hojeLocal());
    const tem = M.meta(h.ano, h.mes, 'loja', 'loja') != null;
    b.hidden = tem || st.aba === 'met';
    b.textContent = '';
    if (!tem) b.append('O mês atual (' + mesNome(h.ano, h.mes) + ') ainda não tem metas. ', el('button', {type: 'button', class: 'nlink', text: 'Cadastrar agora', onclick: () => { st.metaAno = h.ano; st.metaMes = h.mes; trocarAba('met'); }}));
  }

  // ===================== Calendário =====================
  function periodoAtual() {
    if (st.livre && st.ini && st.fim && st.ini <= st.fim) {
      const modo = st.compIni ? C.difDias(st.compIni, st.ini) : st.modo;
      return {ini: st.ini, fim: st.fim, modo, mes: null};
    }
    return {ini: C.isoDe(st.ano, st.mes, 1), fim: C.isoDe(st.ano, st.mes, C.ultimoDia(st.ano, st.mes)), modo: st.modo, mes: {ano: st.ano, mes: st.mes}};
  }

  // Períodos da comparação aberta: o do calendário e o comparado (ano anterior)
  function periodos() {
    const p = periodoAtual();
    // mês inteiro: a equipe comparada é a do mesmo mês do ano anterior (o mês todo, não os 364 dias)
    if (p.mes) { const a = p.mes.ano - 1, m = p.mes.mes; return [{ini: p.ini, fim: p.fim}, {ini: C.isoDe(a, m, 1), fim: C.isoDe(a, m, C.ultimoDia(a, m))}]; }
    return [{ini: p.ini, fim: p.fim}, {ini: C.equivalente(p.ini, p.modo), fim: C.equivalente(p.fim, p.modo)}];
  }
  const equipeRecente = () => M.equipeFiltro('recente', periodos());
  const semFuncaoRecente = () => M.semFuncao(equipeRecente().ids).filter(p => !p.especial).length;
  const rotuloEquipe = () => { const e = equipeRecente(); return e.ini ? (e.ini.slice(8) === '01' && e.fim === C.isoDe(+e.ini.slice(0, 4), +e.ini.slice(5, 7), C.ultimoDia(+e.ini.slice(0, 4), +e.ini.slice(5, 7))) ? mesNome(+e.ini.slice(0, 4), +e.ini.slice(5, 7)) : C.isoBR(e.ini) + ' a ' + C.isoBR(e.fim)) : 'todo o histórico'; };

  function renderCal() {
    erro('');
    $('mtMes').value = mesInput(st.ano, st.mes);
    $('mtMesNav').classList.toggle('apagado', st.livre);
    $('mtLivreCampos').hidden = !st.livre;
    $('mtLivre').classList.toggle('on', st.livre);
    $('mtLivre').textContent = st.livre ? 'Voltar ao mês' : 'Período livre';
    document.querySelectorAll('.mt-modo button').forEach(b => b.classList.toggle('on', b.dataset.modo === st.modo));
    document.querySelectorAll('#mtFiltros button').forEach(b => { const on = b.dataset.f === st.base; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    const sec = $('v-metas');
    sec.dataset.filtro = st.base === 'loja' ? 'loja' : st.base === 'vend' ? 'vend' : st.base === 'Livraria' ? 'liv' : st.base === 'Papelaria' ? 'pap' : 'inf';
    const vend = st.base === 'vend';
    $('mtVend').hidden = !vend; $('mtCorpo').hidden = vend;
    // Seletor de categoria dentro do grupo
    const sel = $('mtCat');
    sel.hidden = vend || st.base === 'loja';
    if (!sel.hidden) {
      const cats = [...M.categorias.values()].filter(c => c.grupo === st.base).sort((a, b) => a.nome.localeCompare(b.nome));
      sel.replaceChildren(el('option', {value: '', text: 'Todas as categorias do grupo'}), ...cats.map(c => el('option', {value: c.id, text: c.nome})));
      if (st.cat && !cats.some(c => c.id === st.cat)) st.cat = '';
      sel.value = st.cat;
    }
    $('mtFaixaNome').textContent = vend ? 'Vendedores' : nomeFiltro(filtro());
    if (vend) { $('mtSetores').hidden = true; MetasVend.render(); return; }

    const p = periodoAtual(), f = filtro();
    if (st.livre && p.mes) erro('Escolha as duas datas do período livre (a inicial antes da final).');
    if (st.livre && !st.compIni && st.ini) $('mtCompIni').value = C.equivalente(st.ini, st.modo);
    const a = M.analisar(Object.assign({f}, p));
    comecePorAqui();
    renderResumo(a);
    if (f.tipo === 'loja') MetasAnalise.renderSetores($('mtSetores'), a); else $('mtSetores').hidden = true;
    renderGrade(a);
    marcarRota();
  }

  // Sem nenhum dado ainda: diz por onde começar
  function comecePorAqui() {
    let box = $('mtComece');
    const vazio = !M.loja.size && !M.importacoes.length;
    if (!vazio) { if (box) box.remove(); return; }
    if (box) return;
    box = el('div', {class: 'card mt-comece', id: 'mtComece'}, el('h2', {class: 'mt-h2', text: 'Comece por aqui'}),
      el('ol', null, el('li', null, el('b', {text: 'Importe as planilhas de faturamento'}), ' do sistema base: do mês atual e do mesmo mês do ano anterior (para comparar).'),
        el('li', null, el('b', {text: 'Cadastre as metas'}), ' do mês: loja, setores e vendedores.'),
        el('li', null, 'Volte aqui: cada dia fica verde ou vermelho contra o mesmo dia da semana do ano anterior.')),
      el('div', {class: 'acts', style: 'margin-top:8px'}, el('button', {type: 'button', id: 'mtComeceImp', text: 'Importar planilhas', onclick: () => trocarAba('imp')}),
        el('button', {type: 'button', class: 'sec', text: 'Cadastrar metas', onclick: () => trocarAba('met')})));
    $('mtCorpo').prepend(box);
  }

  function stat(id, rotulo, dica) {
    return el('div', {class: 'stat mt-stat', id, title: dica}, el('span', {text: rotulo}), el('b', {class: 'mt-num'}), el('small', {class: 'mt-sub'}));
  }
  // Parte C: cartões grandes do topo, só com números que o resumo já calcula
  function heroi(id, pergunta) {
    return el('div', {class: 'mt-heroi', id}, el('span', {class: 'mt-heroi-q', text: pergunta}), el('b', {class: 'mt-heroi-r'}), el('small', {class: 'mt-heroi-s'}));
  }
  function pintarHeroi(id, cor, resp, txt) {
    const h = $(id);
    h.className = 'mt-heroi' + (cor ? ' h-' + cor : '');
    h.querySelector('.mt-heroi-r').textContent = resp;
    h.querySelector('.mt-heroi-s').textContent = txt || '';
  }
  function renderHerois(a) {
    const ac = a.acum, mt = a.meta;
    // Estamos ganhando?
    if (ac.pct != null) pintarHeroi('mthGanha', ac.dif > 0 ? 'ok' : ac.dif < 0 ? 'no' : '', ac.dif > 0 ? 'Sim, ' + C.pctSinal(ac.pct) : ac.dif < 0 ? 'Não, ' + C.pctSinal(ac.pct) : 'Empate',
      C.reaisSinal(ac.dif) + ' contra o ano anterior em ' + ac.dias + ' dia' + (ac.dias > 1 ? 's' : '') + ' fechado' + (ac.dias > 1 ? 's' : ''));
    else pintarHeroi('mthGanha', '', 'Sem base ainda', ac.dias ? 'Faltam dados do ano anterior para comparar' : 'Nenhum dia fechado para comparar ainda');
    $('mthMeta').hidden = $('mthFalta').hidden = !mt;
    if (!mt) return;
    // Vai bater a meta?
    const pj = mt.proj;
    if (mt.valor == null) pintarHeroi('mthMeta', '', 'Sem meta', a.f.tipo === 'categoria' ? 'As metas são da loja e dos setores' : 'Cadastre em "Cadastro de metas"');
    else if (mt.situacao === 'batida') pintarHeroi('mthMeta', 'ok', 'Já bateu!', 'Meta do mês: ' + C.reais(mt.valor));
    else if (!pj || pj.cedo) pintarHeroi('mthMeta', '', 'Cedo para saber', 'Menos de ' + M.config.minimoDias + ' dias com dados');
    else pintarHeroi('mthMeta', mt.situacao === 'caminho' ? 'ok' : mt.situacao === 'risco' ? 'warn' : 'no',
      mt.situacao === 'caminho' ? 'Sim, no ritmo' : mt.situacao === 'risco' ? 'Por pouco' : 'Não, no ritmo atual',
      'Vai fechar o mês em ' + C.reais(pj.valor) + ' (' + C.pct(pj.valor / mt.valor) + ' da meta)');
    // Quanto falta
    if (mt.valor == null || mt.realizado == null) pintarHeroi('mthFalta', '', '—', mt.valor == null ? 'Sem meta' : 'Nenhum dia importado neste mês');
    else if (mt.falta <= 0) pintarHeroi('mthFalta', 'ok', 'Nada!', 'Passou ' + C.reais(-mt.falta) + ' da meta');
    else pintarHeroi('mthFalta', '', C.reais(mt.falta), mt.necessario != null ? C.reais(mt.necessario) + ' por dia nos ' + mt.restantes + ' dia' + (mt.restantes > 1 ? 's' : '') + ' de loja aberta restantes' : 'Sem dias restantes no mês');
  }
  function renderAtual(a) {
    const com = a.dias.filter(x => x.v != null), p = $('mtAtual');
    if (!com.length) { p.textContent = 'Nenhuma planilha importada neste período ainda.'; return; }
    const ult = com[com.length - 1].d, falta = a.dias.filter(x => x.d > ult).length;
    const melhor = com.reduce((m, x) => x.v > m.v ? x : m, com[0]);
    p.replaceChildren('Dados atualizados até ', el('b', {text: C.isoBRc(ult)}),
      falta ? ' · faltam ' + falta + ' dia' + (falta > 1 ? 's' : '') + ' com planilha' : ' · período completo',
      ' · Melhor dia: ', el('b', {text: C.isoBRc(melhor.d)}), ' (' + C.reais(melhor.v) + ')');
  }
  function renderResumo(a) {
    const box = $('mtResumo');
    if (!box.children.length) box.append(
      el('div', {class: 'mt-herois', id: 'mtHerois'}, heroi('mthGanha', 'Estamos ganhando?'), heroi('mthMeta', 'Vai bater a meta?'), heroi('mthFalta', 'Quanto falta')),
      el('p', {class: 'mt-atual', id: 'mtAtual'}),
      stat('mtsMeta', 'Meta do mês', 'Valor cadastrado para o mês. A meta é diferente do ano anterior: dá para ganhar do ano anterior sem bater a meta, e o contrário'),
      stat('mtsReal', 'Vendido até agora', 'Venda já importada no período (inclui o dia parcial)'),
      stat('mtsAcum', 'Contra o ano anterior', 'Acumulado: só os dias já importados e fechados contra os dias equivalentes do ano anterior. Nunca compara período incompleto com completo'),
      stat('mtsProj', 'Vai fechar o mês em', ''),
      stat('mtsFalta', 'Quanto falta', 'Meta menos realizado, e quanto precisa vender por dia de loja aberta que ainda falta'));
    const sM = $('mtsMeta'), sR = $('mtsReal'), sA = $('mtsAcum'), sP = $('mtsProj'), sF = $('mtsFalta');
    const n = s => s.querySelector('.mt-num'), sub = (s, t) => { s.querySelector('.mt-sub').textContent = t || ''; };
    const mt = a.meta;
    [sM, sP, sF].forEach(s => { s.hidden = !mt; });
    renderHerois(a); renderAtual(a);
    // Barra de mês + filtros fixas: mede a altura do topo do site
    const topo = document.querySelector('.top'), per = document.querySelector('#mt-cal .mt-per');
    if (topo) document.documentElement.style.setProperty('--mt-topo', topo.offsetHeight + 'px');
    if (per) document.documentElement.style.setProperty('--mt-per-h', per.offsetHeight + 'px');

    // Acumulado
    const ac = a.acum;
    sA.className = 'stat mt-stat';
    if (ac.pct != null || (ac.dif != null && ac.anterior.valor === 0)) {
      fixo(n(sA), ac.pct != null ? C.pctSinal(ac.pct) : 'Sem base');
      sA.classList.add(ac.dif > 0 ? 'ganhou' : ac.dif < 0 ? 'perdeu' : 'empate');
      const da = ac.datasAtuais, de = ac.datasAnteriores;
      sub(sA, C.reaisSinal(ac.dif) + ' · ' + C.reais(ac.atual.valor) + ' contra ' + C.reais(ac.anterior.valor) + ' · ' + ac.dias + ' dia' + (ac.dias > 1 ? 's' : '') + ' (' + C.isoBRc(da[0]) + '–' + C.isoBRc(da[da.length - 1]) + ' contra ' + C.isoBRc(de[0]) + '–' + C.isoBR(de[de.length - 1]) + ')');
    } else { fixo(n(sA), 'Sem base'); sub(sA, ac.dias ? 'Faltam dados do ' + (ac.atual.completo ? 'ano anterior' : 'período atual') + ' (veja abaixo)' : 'Nenhum dia fechado para comparar ainda'); }

    if (!mt) { // período livre
      const tot = M.soma(a.dias.filter(x => x.v != null).map(x => x.d), a.f);
      contar(n(sR), a.dias.some(x => x.v != null) ? tot.valor : null, C.reais);
      sub(sR, 'Período livre: só a comparação com o ano anterior (a meta é mensal)');
      $('mtProgBox').hidden = true;
      return;
    }
    // Meta
    if (mt.valor == null) { fixo(n(sM), 'Sem meta'); sub(sM, a.f.tipo === 'categoria' ? 'As metas são da loja e dos setores' : 'Cadastre em "Cadastro de metas"'); }
    else { contar(n(sM), mt.valor, C.reais); sub(sM, mt.anteriorMes != null ? 'Ano anterior no mês: ' + C.reais(mt.anteriorMes) : 'Sem o mês completo do ano anterior'); }
    // Realizado
    if (mt.realizado == null) { fixo(n(sR), 'Sem dados'); sub(sR, a.f.tipo === 'loja' ? 'Nenhum dia importado neste mês' : 'Venda deste grupo não disponível (veja abaixo)'); }
    else { contar(n(sR), mt.realizado, C.reais); sub(sR, mt.pctMeta != null ? C.pct(mt.pctMeta) + ' da meta' : ''); }
    // Projeção
    sP.className = 'stat mt-stat sit-' + mt.situacao;
    const pj = mt.proj;
    sP.title = 'Projeção = realizado × (total do mês no ano anterior ÷ total do ano anterior nos dias equivalentes). Respeita as semanas mais fortes do mês. Sem ano anterior, usa a média por dia aberto (projeção simples). É uma projeção, nunca uma garantia.'; $('mthMeta').title = sP.title;
    if (!pj || pj.cedo) { fixo(n(sP), 'Cedo para projetar'); sub(sP, 'Menos de ' + M.config.minimoDias + ' dias com dados'); }
    else {
      contar(n(sP), pj.valor, C.reais);
      sub(sP, (mt.valor ? C.pct(pj.valor / mt.valor) + ' da meta · ' : '') + ROT_SIT[mt.situacao] + (pj.simples ? ' · projeção simples (sem ano anterior)' : ''));
    }
    if (mt.situacao === 'batida' && (!pj || pj.cedo)) sub(sP, ROT_SIT.batida);
    // Falta
    if (mt.valor == null || mt.realizado == null) { fixo(n(sF), '—'); sub(sF, mt.valor == null ? 'Sem meta' : ''); }
    else if (mt.falta <= 0) { contar(n(sF), -mt.falta, c => 'Passou ' + C.reais(c)); sub(sF, 'Meta batida: necessário por dia R$ 0,00'); }
    else {
      contar(n(sF), mt.falta, C.reais);
      sub(sF, mt.necessario != null ? C.reais(mt.necessario) + ' por dia nos ' + mt.restantes + ' dia' + (mt.restantes > 1 ? 's' : '') + ' de loja aberta restantes' : 'Sem dias restantes no mês');
    }
    // Barra de progresso
    const pb = $('mtProgBox');
    pb.hidden = mt.valor == null || mt.realizado == null;
    if (!pb.hidden) {
      const k = Math.min(1, mt.realizado / mt.valor);
      $('mtProg').style.width = (k * 100).toFixed(1) + '%';
      pb.querySelector('.prog').classList.toggle('cheia', k >= 1);
      $('mtProgTxt').textContent = C.pct(mt.realizado / mt.valor) + ' da meta';
      if (k >= 1) comemorar(a);
    }
  }

  async function comemorar(a) {
    const chave = 'comemorado|' + a.p.mes.ano + '-' + C.pad(a.p.mes.mes) + '|' + (a.f.tipo === 'loja' ? 'loja' : a.f.id);
    if (M.config[chave] || semAnim()) return;
    M.config[chave] = true;
    DB.gravar([{t: 'configuracoes', put: {k: chave, valor: true}}]).catch(() => {});
    const box = $('mtFesta');
    box.replaceChildren(...Array.from({length: 36}, (_, i) => el('i', {style: '--x:' + (Math.random() * 100).toFixed(1) + 'vw;--d:' + (Math.random() * 0.5).toFixed(2) + 's;--r:' + Math.round(Math.random() * 360) + 'deg;--c:' + i % 4})));
    box.classList.add('on');
    setTimeout(() => { box.classList.remove('on'); box.replaceChildren(); }, 2200);
  }

  function renderAvisos(a) {
    const box = $('mtAvisos'), it = [];
    const exp = ds => C.textoIntervalos(ds);
    if (a.faltaAnterior.length) {
      if (a.f.tipo === 'loja') it.push(['Para comparar, importe do ano anterior: ' + exp(a.faltaAnterior) + '.', 'w']);
      else {
        const iv = C.intervalos(a.faltaAnterior);
        it.push(['Sem base de ' + nomeFiltro(a.f) + ' no ano anterior. Exporte da loja toda um arquivo por dia de ' + exp(a.faltaAnterior) + (iv.length === 1 ? ', ou um único arquivo com exatamente ' + C.isoBR(iv[0][0]) + ' a ' + C.isoBR(iv[0][1]) : '') + '.', 'w']);
      }
    }
    if (a.faltaAtual.length && a.f.tipo !== 'loja') {
      const iv = C.intervalos(a.faltaAtual);
      it.push([nomeFiltro(a.f) + ' não está disponível dia a dia neste período (a planilha de vários dias só traz o total). Para ver os dias, exporte um arquivo por dia' + (iv.length === 1 ? '; para o acumulado basta um arquivo com exatamente ' + C.isoBR(iv[0][0]) + ' a ' + C.isoBR(iv[0][1]) : '') + '.', 'i']);
    }
    const ausentes = a.dias.filter(x => x.ausente);
    if (ausentes.length) it.push(['Não aparecem na planilha importada: ' + exp(ausentes.map(x => x.d)) + '. Se a loja estava fechada, clique no dia e marque "Loja fechada".', 'i']);
    const div = a.dias.filter(x => x.divergeCategorias);
    if (div.length) it.push(['Em ' + div.length + ' dia(s) a soma de Livraria + Papelaria + Informática e Games é diferente da venda da loja: ' + div.map(x => C.isoBRc(x.d) + ' (' + C.reaisSinal(x.divergeCategorias.categorias - x.divergeCategorias.loja) + ')').join(', ') + '.', 'w']);
    if (a.meta && a.meta.proj && a.meta.proj.simples) it.push(['Projeção simples: sem o ano anterior completo deste ' + (a.f.tipo === 'loja' ? 'período' : 'grupo') + ', a conta usa a média por dia aberto.', 'i']);
    // Datas especiais: a comparação pode estar distorcida
    // dia fechado: sem aviso; dia que ainda não chegou: só se ele mesmo for especial
    a.dias.filter(x => x.est !== 'fechada' && (x.esp || (x.espE && !x.foraDoMes && x.est !== 'futuro'))).forEach(x => {
      const nomes = (x.esp || []).map(r => r.nome), nomesE = (x.espE || []).map(r => r.nome);
      let t = C.isoBR(x.d) + (nomes.length ? ' é ' + nomes.join(' e ') : '') + (nomesE.length ? (nomes.length ? ', e o' : ': o') + ' dia equivalente (' + C.isoBR(x.e) + ') foi ' + nomesE.join(' e ') : '') + ': a comparação com o ano anterior pode estar distorcida.';
      (x.espComp || []).forEach(c => { t += c.semAnterior ? ' ' + c.nome + ' do ano anterior não está cadastrado.' : ' ' + c.nome + ' no ano anterior (' + C.isoBR(c.data) + '): ' + (c.vA != null ? C.reais(c.vA) : 'sem dados') + (C.fraseDia(c.cmp) ? ' — ' + C.fraseDia(c.cmp).toLowerCase() : '') + '.'; });
      it.push([t, 'esp']);
    });
    const fora = a.dias.filter(x => x.fora);
    if (fora.length) it.push(['Fora do padrão: ' + fora.map(x => C.isoBRc(x.d) + ' (' + C.pctSinal(x.fora.variacao) + ' contra a mediana de ' + C.reais(x.fora.ref) + ' nas ' + x.fora.n + ' ' + C.SEMANA[C.diaSemana(x.d)] + 's anteriores)').join(', ') + '. Vale uma anotação no dia explicando o motivo.', 'i']);
    if (a.p.mes || a.f.tipo === 'loja') MetasAnalise.avisosConferencia(a.p.ini, a.p.fim).forEach(x => it.push(x));
    const semEq = a.dias.filter(x => x.cmp.tipo === 'semequiv');
    if (semEq.length) it.push([exp(semEq.map(x => x.d)) + ': o dia equivalente cai em outro mês, então fica fora do acumulado comparado (a venda continua contando para a meta).', 'i']);
    box.replaceChildren(...it.map(([t, c]) => el('div', {class: 'mt-aviso ' + c, text: t})));
  }

  function marcarAusentes(a) {
    const imps = M.importacoes.filter(i => i.recorte === 'loja');
    a.dias.forEach(x => { x.ausente = x.v == null && x.est === 'normal' && a.f.tipo === 'loja' && imps.some(i => x.d >= i.data_inicio && x.d <= i.data_fim); });
  }

  const ICO = {ganhou: '▲', perdeu: '▼', empate: '='};
  function renderGrade(a) {
    marcarAusentes(a);
    const g = $('mtGrade'), frag = document.createDocumentFragment(), anim = !semAnim();
    g.classList.toggle('anim', anim);
    const vazio = C.diaSemana(a.dias[0].d);
    for (let i = 0; i < vazio; i++) frag.append(el('div', {class: 'mt-dia vazio', 'aria-hidden': 'true'}));
    a.dias.forEach((x, i) => frag.append(cardDia(x, i, a)));
    g.replaceChildren(frag);
    renderExplica(a);
    renderAvisos(a);
  }

  // Linha que explica com qual data do ano anterior cada dia é comparado
  function renderExplica(a) {
    let box = $('mtExplica');
    if (!box) { box = el('div', {id: 'mtExplica', class: 'mt-explica'}); $('mtGrade').closest('.mt-cal').before(box); }
    const hoje = C.hojeLocal(), ref = a.dias.find(x => x.d === hoje) || a.dias.find(x => x.est !== 'fechada' && !x.esp) || a.dias[0];
    if (!ref) { box.replaceChildren(); return; }
    const desloc = C.difDias(C.equivalente(ref.d, 'data'), ref.e), dS = d => C.SEM[C.diaSemana(d)] + ' ' + C.isoBR(d);
    const modo = typeof a.p.modo === 'number' ? 'livre' : a.p.modo;
    const txt = modo === 'semana'
      ? ['Dia da semana com dia da semana: ', el('b', {text: dS(ref.d)}), ' ↔ ', el('b', {text: dS(ref.e)}),
         desloc ? ' (no ano passado a data era ' + Math.abs(desloc) + ' dia' + (Math.abs(desloc) > 1 ? 's' : '') + (desloc > 0 ? ' depois' : ' antes') + ').' : '.',
         ' Feriados e vésperas (★) também mostram a comparação com a mesma data do ano passado.']
      : modo === 'data'
        ? ['Mesma data: ', el('b', {text: dS(ref.d)}), ' ↔ ', el('b', {text: dS(ref.e)}), ' (o dia da semana muda: compare sábado com sábado no modo Dia da semana).']
        : ['Período livre: ', el('b', {text: dS(ref.d)}), ' ↔ ', el('b', {text: dS(ref.e)}), '.'];
    box.replaceChildren(el('span', {class: 'mt-explica-ico', 'aria-hidden': 'true', text: '⇄'}), el('span', null, ...txt));
  }

  function cardDia(x, i, a) {
    const c = x.cmp, t = c.tipo;
    let cls = 'mt-dia ' + t;
    if (x.d === M.hoje) cls += ' hoje';
    const marcas = el('span', {class: 'mt-marcas'});
    const marca = (txt, tt, k) => marcas.append(el('span', {class: 'mk ' + (k || ''), title: tt, text: txt}));
    if (x.est === 'parcial') marca('parcial', 'Dia parcial: importado antes de a loja fechar. Fica fora do acumulado até ser marcado como completo', 'p');
    if (x.est === 'fechada') marca('fechada', 'Loja fechada neste dia', 'f');
    if (x.estE === 'fechada' && x.est !== 'fechada' && !x.foraDoMes) marca('ant. fechado', 'A loja estava fechada no dia equivalente do ano anterior: sem vitória nem derrota', 'f');
    if (x.anot) marca('✎', 'Anotação: ' + x.anot.texto, 'a');
    if (x.esp) marca('★', x.esp.map(r => r.nome).join(', ') + ': data especial. A comparação pode estar distorcida', 'e');
    else if (x.espE && !x.foraDoMes && x.est !== 'futuro') marca('★ ant.', 'O dia equivalente do ano anterior foi ' + x.espE.map(r => r.nome).join(', ') + ': a comparação pode estar distorcida', 'e');
    if (x.fora) marca(x.fora.acima ? '⚡▲' : '⚡▼', 'Fora do padrão: ' + C.pctSinal(x.fora.variacao) + ' contra a mediana de ' + C.reais(x.fora.ref) + ' nas ' + x.fora.n + ' semanas anteriores (mesmo dia da semana)', 'o');
    if (x.ausente) marca('?', 'Uma planilha importada diz cobrir este dia, mas não traz venda nele (a exportação foi feita antes de o dia fechar, ou a loja estava fechada). Importe a planilha deste dia de novo, ou marque Loja fechada', 'w');
    const corpo = [
      el('div', {class: 'mt-dia-cab'}, el('b', {text: x.d.slice(8)}), el('span', {class: 'mt-ds', text: C.SEM[C.diaSemana(x.d)]}), marcas),
      x.v == null && a.f.tipo !== 'loja' && M.loja.has(x.d) && x.est !== 'fechada'
        ? el('div', {class: 'mt-v mt-tot', title: 'A planilha de vários dias só traz o total do período deste grupo. O valor do dia nunca é estimado: para vê-lo, importe a planilha daquele dia', text: 'Só no total do período'})
        : el('div', {class: 'mt-v', text: x.v != null ? C.reais(x.v) : t === 'futuro' ? '' : x.est === 'fechada' ? 'Fechada' : 'Sem dados'})
    ];
    if (t !== 'futuro' && x.est !== 'fechada') {
      corpo.push(el('div', {class: 'mt-eq', title: 'Dia equivalente no ano anterior'}, C.SEM[C.diaSemana(x.e)] + ' ' + C.isoBR(x.e) + (x.foraDoMes ? '' : ' · ' + (x.estE === 'fechada' ? 'fechada' : x.vE != null ? C.reais(x.vE) : 'sem dados'))));
      let res = '';
      if (ICO[t]) res = ICO[t] + ' ' + C.pctSinal(c.pct);
      else if (t === 'sembase') res = 'Sem base';
      else if (t === 'semequiv') res = 'Sem equivalente no mês';
      else if (t === 'semanterior') res = 'Sem dados do ano anterior';
      else if (t === 'parcial') res = c.quem === 'anterior' ? 'Ano anterior parcial' : 'Parcial';
      if (res) corpo.push(el('div', {class: 'mt-res', title: C.fraseDia(c) || res}, res, ICO[t] ? el('small', {text: ' ' + C.reaisSinal(c.dif)}) : null));
    }
    (x.espComp || []).filter(e => !e.semAnterior && e.data !== x.e && x.est !== 'futuro' && x.est !== 'fechada').slice(0, 1).forEach(e => {
      const tp = e.cmp && e.cmp.tipo;
      corpo.push(el('div', {class: 'mt-fer' + (tp === 'ganhou' ? ' ok' : tp === 'perdeu' ? ' nao' : ''), title: e.nome + ': comparado com a mesma data do ano anterior (' + C.isoBR(e.data) + ')'},
        '★ ' + C.isoBR(e.data).slice(0, 5) + '/' + e.data.slice(2, 4) + ' ' + (e.vA != null ? C.reais(e.vA) : 'sem dados') + (ICO[tp] ? ' ' + ICO[tp] + ' ' + C.pctSinal(e.cmp.pct) : '')));
    });
    if (x.metaDia != null && x.est !== 'fechada') {
      corpo.push(el('div', {class: 'mt-meta' + (x.metaOk === true ? ' ok' : x.metaOk === false ? ' nao' : ''), title: 'Meta do dia: ' + C.reais(x.metaDia) + ' (a meta do mês dividida pelo peso do dia equivalente no ano anterior)'},
        (x.metaOk === true ? '✓ ' : x.metaOk === false ? '✗ ' : '◦ ') + 'meta ' + C.reais(x.metaDia)));
    }
    const frase = C.fraseDia(c);
    return el('button', {type: 'button', class: cls, style: '--i:' + Math.min(i, 30), 'data-d': x.d, 'aria-label': C.SEMANA[C.diaSemana(x.d)] + ' ' + C.isoBR(x.d) + (x.v != null ? ', ' + C.reais(x.v) : '') + (frase ? ', ' + frase : ''), onclick: e => abrirDia(x.d, e.currentTarget)}, corpo);
  }

  // ----- Detalhe do dia: resultado, vendedores, produtos, categorias e anotação -----
  // O card se expande até virar o detalhe e volta ao lugar ao fechar.
  let origemDia = null, tokenDia = 0;
  function abrirDia(d, origem) {
    st.diaAberto = d;
    st.diaFiltro = null; // abre com o mesmo filtro do calendário
    st.diaOrdemProd = st.diaOrdemProd || 'valor';
    const dlg = $('mtDia');
    renderDia();
    if (dlg.open) return;
    dlg.showModal();
    origemDia = origem || null;
    if (origem && !semAnim()) {
      const a = origem.getBoundingClientRect(), b = dlg.getBoundingClientRect();
      dlg.animate([{transform: 'translate(' + (a.left + a.width / 2 - b.left - b.width / 2) + 'px,' + (a.top + a.height / 2 - b.top - b.height / 2) + 'px) scale(' + Math.max(0.1, a.width / b.width) + ',' + Math.max(0.1, a.height / b.height) + ')', opacity: 0.4}, {transform: 'none', opacity: 1}], {duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)'});
    }
  }
  function fecharDia() {
    const dlg = $('mtDia');
    const card = [...document.querySelectorAll('#mtGrade .mt-dia')].find(c => c.dataset.d === st.diaAberto) || origemDia;
    const devolver = () => { const c = [...document.querySelectorAll('#mtGrade .mt-dia')].find(x => x.dataset.d === st.diaAberto); if (c) c.focus({preventScroll: true}); };
    if (!card || !card.isConnected || semAnim()) { dlg.close(); devolver(); return; }
    const a = card.getBoundingClientRect(), b = dlg.getBoundingClientRect();
    const an = dlg.animate([{transform: 'none', opacity: 1}, {transform: 'translate(' + (a.left + a.width / 2 - b.left - b.width / 2) + 'px,' + (a.top + a.height / 2 - b.top - b.height / 2) + 'px) scale(' + Math.max(0.1, a.width / b.width) + ',' + Math.max(0.1, a.height / b.height) + ')', opacity: 0.2}], {duration: 200, easing: 'ease-in'});
    an.onfinish = () => { dlg.close(); devolver(); };
  }
  const filtroDia = () => st.diaFiltro || filtro();
  function renderDia() {
    const d = st.diaAberto, f = filtroDia(), p = periodoAtual();
    const a = M.analisar({ini: d, fim: d, f, modo: p.modo, mes: p.mes && C.mesDe(d).mes === p.mes.mes ? p.mes : null});
    const x = a.dias[0];
    if (p.mes) { const am = M.analisar(Object.assign({f}, p)); const y = am.dias.find(z => z.d === d); if (y) { x.metaDia = y.metaDia; x.metaOk = y.metaOk; x.cmp = y.cmp; x.foraDoMes = y.foraDoMes; } }
    $('mtDiaTit').textContent = C.SEMANA[C.diaSemana(d)] + ', ' + C.isoBR(d);
    // Filtro próprio do detalhe
    const fc = filtro(), opcoes = [{tipo: 'loja'}].concat(C.GRUPOS.map(g => ({tipo: 'grupo', id: g})));
    if (fc.tipo === 'categoria') opcoes.push(fc);
    const igualF = (u, v) => u.tipo === v.tipo && (u.id || '') === (v.id || '');
    const chips = el('div', {class: 'chips mt-dia-f', role: 'group', 'aria-label': 'Filtro do detalhe'}, opcoes.map(o => el('button', {type: 'button', class: 'chip' + (igualF(o, f) ? ' on' : ''), text: o.tipo === 'loja' ? 'Geral' : nomeFiltro(o), onclick: () => { st.diaFiltro = o; renderDia(); }})));
    const linhas = [
      ['Venda', x.v != null ? C.reais(x.v) : x.est === 'fechada' ? 'Loja fechada' : f.tipo !== 'loja' && M.loja.has(d) ? 'Só no total do período' : 'Sem dados'],
      ['Dia equivalente', C.SEMANA[C.diaSemana(x.e)] + ', ' + C.isoBR(x.e)],
      ['Venda no equivalente', x.estE === 'fechada' ? 'Loja fechada' : x.vE != null ? C.reais(x.vE) : 'Sem dados']
    ];
    const fr = C.fraseDia(x.cmp);
    if (fr) linhas.push(['Resultado', fr]);
    else if (x.cmp.tipo === 'semequiv') linhas.push(['Resultado', 'Sem equivalente no mês']);
    else if (x.cmp.tipo === 'parcial') linhas.push(['Resultado', 'Dia parcial: sem verde nem vermelho']);
    if (x.metaDia != null) linhas.push(['Meta do dia', C.reais(x.metaDia) + (x.metaOk === true ? ' · batida' : x.metaOk === false ? ' · não batida' : '')]);
    (x.espComp || []).forEach(c => linhas.push(['Data especial', c.nome + (c.semAnterior ? ' (sem o do ano anterior cadastrado)' : ' · ano anterior em ' + C.isoBR(c.data) + ': ' + (c.vA != null ? C.reais(c.vA) : 'sem dados') + (C.fraseDia(c.cmp) ? ' · ' + C.fraseDia(c.cmp) : ''))]));
    if (x.espE && !x.esp) linhas.push(['Equivalente especial', 'O dia equivalente foi ' + x.espE.map(r => r.nome).join(', ') + ': a comparação pode estar distorcida']);
    if (x.fora) linhas.push(['Fora do padrão', C.pctSinal(x.fora.variacao) + ' contra a mediana de ' + C.reais(x.fora.ref) + ' nas ' + x.fora.n + ' ' + C.SEMANA[C.diaSemana(d)] + 's anteriores']);
    const r = M.dias.get(d);
    linhas.push(['Situação do dia', x.est === 'fechada' ? 'Loja fechada' + (M.fechadoFixo(d) && !(r && r.situacao === 'fechada') ? ' (todo ano)' : '') : x.est === 'parcial' ? 'Parcial' : x.est === 'futuro' ? 'Ainda não chegou' : 'Completo']);
    const resCls = x.cmp.tipo === 'ganhou' ? 'ganhou' : x.cmp.tipo === 'perdeu' ? 'perdeu' : '';
    $('mtDiaCorpo').replaceChildren(chips, el('dl', {class: resCls}, ...linhas.flatMap(([k, v]) => [el('dt', {text: k}), el('dd', {text: v})])),
      x.divergeCategorias ? el('p', {class: 'err', text: 'A soma das categorias (' + C.reais(x.divergeCategorias.categorias) + ') é diferente da venda da loja (' + C.reais(x.divergeCategorias.loja) + ').'}) : '',
      blocoVendedoresDia(d, f), blocoCategoriasDia(d, f), el('div', {id: 'mtDiaProd', class: 'mt-dsec'}, el('h4', {text: 'Produtos mais vendidos'}), el('p', {class: 'mt-hint', text: 'Carregando…'})));
    carregarProdutosDia(d, f);
    const bp = $('mtDiaParcial'), bf = $('mtDiaFechada');
    bp.hidden = x.est === 'fechada' || x.est === 'futuro';
    bp.textContent = x.est === 'parcial' ? 'Marcar dia como completo' : 'Marcar dia como parcial';
    bf.textContent = x.est === 'fechada' ? 'A loja abriu neste dia' : 'Loja fechada neste dia';
    $('mtDiaAnot').value = x.anot ? x.anot.texto : '';
  }

  // Vendedores do dia (só existe com planilha de um dia). Com filtro de grupo: usa a planilha filtrada; sem ela, o total com o rótulo "todas as categorias".
  function blocoVendedoresDia(d, f) {
    const box = el('div', {class: 'mt-dsec'}, el('h4', {text: 'Vendedores'}));
    const recs = [...M.pessoaDia.values()].filter(r => r.data === d);
    const mez = [...M.escala.values()].filter(e => e.data === d && e.situacao === 'Mezanino');
    if (mez.length) box.append(el('p', {class: 'mt-mez-dia'}, el('b', {text: 'No mezanino: '}), mez.map(e => MetasVend.nomeCurto((M.pessoas.get(e.pessoa_id) || {nome: e.pessoa_id}).nome) + (e.turno && e.turno !== 'Dia todo' ? ' (' + e.turno.toLowerCase() + ')' : '')).join(', ')));
    if (!recs.length) { box.append(el('p', {class: 'mt-hint', text: 'Sem venda por pessoa neste dia: só a planilha de um dia separa os vendedores por dia.'})); return box; }
    let porGrupo = null;
    if (f.tipo !== 'loja') {
      const tipo = f.tipo === 'grupo' ? 'grupo' : 'categoria';
      const rs = [...M.pessoaCat.values()].filter(r => r.data_inicio === d && r.data_fim === d && r.tipo === tipo && r.item_id === f.id);
      if (rs.length) porGrupo = new Map(rs.map(r => [r.pessoa_id, r.valor]));
    }
    const linhas = recs.map(r => ({pid: r.pessoa_id, v: porGrupo ? (porGrupo.get(r.pessoa_id) || 0) : r.valor})).sort((a, b) => b.v - a.v);
    if (f.tipo !== 'loja') box.append(el('p', {class: 'mt-hint', text: porGrupo ? 'Venda de ' + nomeFiltro(f) + ' (planilha filtrada).' : 'Sem planilha filtrada de ' + nomeFiltro(f) + ' neste dia: valores de todas as categorias.'}));
    const tb = el('tbody');
    linhas.forEach(l => {
      const p = M.pessoas.get(l.pid) || {nome: l.pid}, e = M.escala.get(d + '|' + l.pid), fn = M.funcaoEm(l.pid, d);
      tb.append(el('tr', null, el('td', {class: 'l'}, el('button', {type: 'button', class: 'nlink', text: window.MetasVend ? MetasVend.nomeCurto(p.nome) : p.nome, onclick: () => { $('mtDia').close(); st.base = 'vend'; renderCal(); MetasVend.abrirPessoa(l.pid); }}),
        e && e.situacao === 'Mezanino' ? el('span', {class: 'pd-tag', text: 'mezanino' + (e.turno && e.turno !== 'Dia todo' ? ' (' + e.turno.toLowerCase() + ')' : '')}) : e && /Folga|Férias|Falta/.test(e.situacao) ? el('span', {class: 'pd-tag w', title: 'Venda em dia marcado na escala como ' + e.situacao + '. Nada foi mudado: confira a escala', text: e.situacao.toLowerCase()}) : ''), el('td', {class: 'l mt-hint', text: fn}), el('td', {text: C.reais(l.v) + (porGrupo || f.tipo === 'loja' ? '' : ' (todas as categorias)')})));
    });
    box.append(el('div', {class: 'mt-dscroll'}, el('table', {class: 'mt-tab mt-tab-p'}, tb)));
    return box;
  }
  function blocoCategoriasDia(d, f) {
    const box = el('div', {class: 'mt-dsec'}, el('h4', {text: 'Grupos e categorias'}));
    const cs = M.catPorData.get(d);
    if (!cs) { box.append(el('p', {class: 'mt-hint', text: 'Sem categorias deste dia: só a planilha de um dia separa as categorias por dia.'})); return box; }
    const tb = el('tbody');
    C.GRUPOS.filter(g => f.tipo === 'loja' || (f.tipo === 'grupo' ? g === f.id : g === M.grupoDe(f.id))).forEach(g => {
      const doG = cs.filter(r => M.grupoDe(r.categoria_id) === g).sort((a, b) => b.valor - a.valor);
      tb.append(el('tr', {class: 'mt-tot'}, el('td', {class: 'l', text: g}), el('td', {text: C.reais(doG.reduce((s, r) => s + r.valor, 0))})));
      doG.filter(r => r.valor !== 0 && (f.tipo !== 'categoria' || r.categoria_id === f.id)).forEach(r => tb.append(el('tr', null, el('td', {class: 'l mt-sub-l', text: (M.categorias.get(r.categoria_id) || {}).nome || r.categoria_id}), el('td', {text: C.reais(r.valor)}))));
    });
    box.append(el('div', {class: 'mt-dscroll'}, el('table', {class: 'mt-tab mt-tab-p'}, tb)));
    return box;
  }
  async function carregarProdutosDia(d, f) {
    const tk = ++tokenDia;
    let recs = [];
    try { recs = await DB.porPrefixo('produtos_vendidos', d + '|' + d + '|loja||'); } catch (_) {}
    if (tk !== tokenDia) return;
    const box = $('mtDiaProd');
    if (!box) return;
    const ordem = st.diaOrdemProd, sel = recs.filter(r => r.quantidade > 0 || r.valor > 0).sort((a, b) => ordem === 'qtd' ? b.quantidade - a.quantidade || b.valor - a.valor : b.valor - a.valor).slice(0, 15);
    if (!sel.length) { box.replaceChildren(el('h4', {text: 'Produtos mais vendidos'}), el('p', {class: 'mt-hint', text: 'Sem lista de produtos deste dia: ela vem da planilha de um dia.'})); return; }
    for (const r of sel) if (!r.descricao) { const pr = await DB.um('produtos', r.produto_id).catch(() => null); r.descricao = pr ? pr.descricao : ''; }
    if (tk !== tokenDia) return;
    const btn = (v, t) => el('button', {type: 'button', class: 'chip' + (ordem === v ? ' on' : ''), text: t, onclick: () => { st.diaOrdemProd = v; carregarProdutosDia(d, f); }});
    const top = sel[0];
    box.replaceChildren(el('div', {class: 'mt-dsec-cab'}, el('h4', {text: 'Produtos mais vendidos'}), el('div', {class: 'chips'}, btn('valor', 'Por valor'), btn('qtd', 'Por quantidade'))),
      f.tipo !== 'loja' ? el('p', {class: 'mt-hint', text: 'O filtro de produtos por setor está em espera (a planilha não traz a categoria do produto): a lista mostra todos.'}) : '',
      el('div', {class: 'mt-top'}, el('span', {text: 'Mais vendido'}), el('b', {text: top.descricao || top.produto_id}), el('small', {text: top.produto_id + ' · ' + C.fmtN.format(top.quantidade) + ' un. · ' + C.reais(top.valor)})),
      el('div', {class: 'mt-dscroll'}, el('table', {class: 'mt-tab mt-tab-p'}, el('tbody', null, sel.slice(1).map((r, i) => el('tr', null, el('td', {text: (i + 2) + 'º'}), el('td', {class: 'l mt-prod', text: r.descricao || r.produto_id, title: r.produto_id}), el('td', {text: C.fmtN.format(r.quantidade) + ' un.'}), el('td', {text: C.reais(r.valor)})))))));
  }
  async function situacaoDia(s) {
    const d = st.diaAberto;
    await gravar([{t: 'dias_loja', put: {k: d, data: d, situacao: s, auto: false}}]);
    renderDia(); renderCal();
  }

  // ===================== Importação =====================
  let lote = [], seq = 0;
  const ehZip = u8 => u8[0] === 0x50 && u8[1] === 0x4B && u8[2] === 0x03 && u8[3] === 0x04;
  const msgImp = t => { $('mtImpMsg').textContent = t || ''; };

  async function expandir(arquivos) {
    const r = [];
    for (const f of arquivos) {
      const u8 = new Uint8Array(await f.arrayBuffer());
      if (/\.zip$/i.test(f.name) && ehZip(u8)) {
        let z;
        try { z = XLSX.CFB.read(u8, {type: 'array'}); } catch (e) { r.push({nome: f.name, erro: 'Não consegui abrir o .zip.'}); continue; }
        let n = 0;
        z.FileIndex.forEach((e, i) => {
          const nome = z.FullPaths[i];
          if (e.type !== 2 || !e.content || !/\.xlsx?$/i.test(nome) || /(^|\/)(__MACOSX|~\$)/.test(nome)) return;
          n++;
          r.push({nome: f.name + ' › ' + nome.split('/').pop(), u8: e.content instanceof Uint8Array ? e.content : Uint8Array.from(e.content)});
        });
        if (!n) r.push({nome: f.name, erro: 'O .zip não tem nenhuma planilha .xlsx.'});
      } else r.push({nome: f.name, u8});
    }
    return r;
  }

  async function lerArquivos(arquivos) {
    $('mtResultado').hidden = true;
    msgImp('Abrindo os arquivos…');
    const lista = await expandir(arquivos);
    let i = 0;
    for (const a of lista) {
      i++;
      msgImp('Lendo ' + i + ' de ' + lista.length + '…');
      await new Promise(r => setTimeout(r, 0));
      const item = {id: ++seq, arquivo: a.nome, decisoes: {}};
      if (a.erro) item.erro = a.erro;
      else try {
        item.dados = PL.lerArquivo(a.u8, a.nome);
        item.periodo = item.dados.periodo;
        item.recorte = Mo.sugerirRecorte(item.dados, M);
      } catch (e) { item.erro = e instanceof PL.ErroPlanilha ? e.message : 'Não consegui ler (' + (e.message || 'erro') + ').'; }
      lote.push(item);
    }
    msgImp('');
    replanejar();
  }

  function replanejar() {
    const sobre = Mo.novaSobreposicao(), vistos = new Map(), todos = $('mtAplicarTodos').checked ? decisaoGeral : null;
    for (const it of lote) {
      it.plano = null;
      if (it.erro) { it.status = 'erro'; continue; }
      if (!it.periodo) { it.status = 'semdata'; continue; }
      if (it.recorte.tipo === 'pessoa' && !it.recorte.id && !it.recorte.nome) { it.status = 'semrecorte'; continue; }
      const dg = Mo.digital(it, it.recorte);
      if (vistos.has(dg)) { it.status = 'repetido'; it.repeteDe = vistos.get(dg); continue; }
      vistos.set(dg, it.arquivo);
      it.impId = it.impId || 'imp-' + Date.now().toString(36) + '-' + it.id;
      it.plano = Mo.planejar(it, it.recorte, M, sobre, {impId: it.impId, decisoes: it.decisoes, decisaoTodos: todos, dataImportacao: C.hojeLocal()});
      it.status = it.plano.status;
      if (it.status === 'pronto') Mo.sobrepor(sobre, it.plano);
    }
    renderLote();
  }
  let decisaoGeral = null;

  const ROT_ST = {pronto: ['Pronto', 'ok'], jaimportado: ['Já importado', 'n'], repetido: ['Repetido', 'n'], semdata: ['Sem data', 'w'], erro: ['Com erro', 'r'], conflito: ['Valor diferente do já registrado', 'w'], semrecorte: ['Escolha a pessoa', 'w']};

  function opcoesRecorte(it) {
    const o = [el('option', {value: 'loja', text: 'Loja toda'})];
    const og = el('optgroup', {label: 'Só um grupo'}); C.GRUPOS.forEach(g => og.append(el('option', {value: 'grupo:' + g, text: g}))); o.push(og);
    const cats = new Map([...M.categorias.values()].map(c => [c.id, c.nome]));
    (it.dados.categorias || []).forEach(c => { if (!cats.has(c.id)) cats.set(c.id, c.nome); });
    const oc = el('optgroup', {label: 'Só uma categoria'}); [...cats].sort((a, b) => a[1].localeCompare(b[1])).forEach(([id, n]) => oc.append(el('option', {value: 'categoria:' + id, text: n}))); o.push(oc);
    const ps = new Map();
    M.pessoas.forEach(p => ps.set('pessoa:' + p.id, p.nome));
    (it.dados.vendedores || []).forEach(v => { const id = M.nomeParaId.get(C.nrm(v.nome)); const k = id ? 'pessoa:' + id : 'nome:' + v.nome; if (!ps.has(k)) ps.set(k, v.nome); });
    const op = el('optgroup', {label: 'Só uma pessoa'}); [...ps].sort((a, b) => a[1].localeCompare(b[1])).forEach(([k, n]) => op.append(el('option', {value: k, text: n}))); o.push(op);
    return o;
  }
  const valorRecorte = r => r.tipo === 'loja' ? 'loja' : r.tipo === 'pessoa' ? (r.id ? 'pessoa:' + r.id : 'nome:' + r.nome) : r.tipo + ':' + r.id;
  function lerRecorte(v) {
    if (v === 'loja') return {tipo: 'loja'};
    if (v.startsWith('nome:')) return {tipo: 'pessoa', id: '', nome: v.slice(5)};
    const i = v.indexOf(':'), tipo = v.slice(0, i), id = v.slice(i + 1);
    if (tipo === 'pessoa') return {tipo, id, nome: (M.pessoas.get(id) || {}).nome || id};
    return {tipo, id};
  }
  const textoRecorte = (r, nome) => r === 'loja' || r.tipo === 'loja' ? 'Loja toda' : r.tipo === 'grupo' ? 'Só ' + r.id : r.tipo === 'categoria' ? 'Só ' + ((M.categorias.get(r.id) || {}).nome || nome || r.id) : 'Só ' + (r.nome || nome || r.id);

  function renderLote() {
    $('mtPrevia').hidden = !lote.length;
    const tb = $('mtLote');
    tb.replaceChildren();
    const cont = {};
    lote.forEach(it => {
      cont[it.status] = (cont[it.status] || 0) + 1;
      const [rot, cl] = ROT_ST[it.status] || [it.status, ''];
      const tr = el('tr', {class: 'mt-st-' + it.status});
      td(tr, it.arquivo, 'l mt-arq').title = it.arquivo;
      // Período
      const cp = el('td', {class: 'l'});
      if (it.periodo) cp.append(it.periodo.ini === it.periodo.fim ? C.isoBR(it.periodo.ini) : C.isoBR(it.periodo.ini) + ' a ' + C.isoBR(it.periodo.fim), it.periodo.origem === 'nome' ? el('small', {class: 'mt-hint', text: ' (pelo nome do arquivo)'}) : '');
      else if (it.dados) {
        const i1 = el('input', {type: 'date', title: 'Data inicial deste arquivo'}), i2 = el('input', {type: 'date', title: 'Data final deste arquivo'});
        const ok = () => { if (i1.value && (i2.value || i1.value) && i1.value <= (i2.value || i1.value)) { it.periodo = {ini: i1.value, fim: i2.value || i1.value, origem: 'manual'}; replanejar(); } };
        i1.onchange = ok; i2.onchange = ok;
        cp.append(el('div', {class: 'mt-datas'}, i1, ' a ', i2));
      } else cp.textContent = '—';
      tr.append(cp);
      // Recorte
      const cr = el('td', {class: 'l'});
      if (it.dados) {
        const s = el('select', {class: 'mt-rec', title: 'O que esta planilha representa. A planilha não diz o filtro usado na exportação'}, opcoesRecorte(it));
        s.value = valorRecorte(it.recorte);
        s.onchange = () => { it.recorte = lerRecorte(s.value); it.decisoes = {}; replanejar(); };
        cr.append(s);
        if (it.recorte.sugerido) cr.append(el('small', {class: 'mt-hint', text: ' sugerido pelo conteúdo'}));
      } else cr.textContent = '—';
      tr.append(cr);
      td(tr, it.dados ? C.reais(it.dados.total) : '—');
      // Situação
      const cs = el('td', {class: 'l mt-sit'});
      cs.append(el('span', {class: 'pd-tag ' + (cl === 'ok' ? '' : cl), text: rot}));
      if (it.erro) cs.append(el('div', {class: 'mt-det err', text: it.erro}));
      if (it.status === 'semdata') cs.append(el('div', {class: 'mt-det', text: 'Não achei a data dentro da planilha nem no nome do arquivo. Informe o período ao lado.'}));
      if (it.status === 'repetido') cs.append(el('div', {class: 'mt-det', text: 'Igual a "' + it.repeteDe + '" neste lote.'}));
      if (it.plano) {
        const pl = it.plano;
        const res = [];
        if (pl.novos) res.push(pl.novos + ' novo' + (pl.novos > 1 ? 's' : ''));
        if (pl.iguais) res.push(pl.iguais + ' já registrado' + (pl.iguais > 1 ? 's' : ''));
        if (pl.catsNovas.length) res.push(pl.catsNovas.length + ' categoria(s) nova(s)');
        if (pl.pessoasNovas.length) res.push(pl.pessoasNovas.length + ' pessoa(s) nova(s)');
        if (res.length) cs.append(el('div', {class: 'mt-det', text: res.join(' · ')}));
        pl.avisos.concat(it.dados.avisos).forEach(t => cs.append(el('div', {class: 'mt-det w', text: t})));
        if (pl.conflitos.length) cs.append(blocoConflitos(it));
      }
      tr.append(cs);
      tb.append(tr);
    });
    const prontos = cont.pronto || 0;
    $('mtImportar').disabled = !prontos;
    $('mtImportar').textContent = prontos ? 'Importar todos (' + prontos + ')' : 'Importar todos';
    $('mtPreviaSub').textContent = lote.length + ' arquivo(s): ' + Object.entries(cont).map(([k, n]) => n + ' ' + (ROT_ST[k] || [k])[0].toLowerCase()).join(', ') + '.';
  }

  function blocoConflitos(it) {
    const box = el('details', {class: 'mt-conf', open: it.status === 'conflito'});
    const pend = it.plano.pendentes;
    box.append(el('summary', {text: it.plano.conflitos.length + ' valor(es) diferente(s) do já registrado' + (pend ? ' — escolha qual manter' : '')}));
    const decidir = (c, v) => {
      if ($('mtAplicarTodos').checked) { decisaoGeral = v; lote.forEach(x => { x.decisoes = {}; }); }
      else it.decisoes[c.m + ':' + c.k] = v;
      replanejar();
    };
    const todos = v => { it.plano.conflitos.forEach(c => { it.decisoes[c.m + ':' + c.k] = v; }); if ($('mtAplicarTodos').checked) decisaoGeral = v; replanejar(); };
    box.append(el('div', {class: 'acts'}, el('button', {type: 'button', class: 'sec pd-sm', text: 'Manter todos os já registrados', onclick: () => todos('antigo')}), el('button', {type: 'button', class: 'sec pd-sm', text: 'Usar todos desta planilha', onclick: () => todos('novo')})));
    const t = el('table', {class: 'mt-conf-tab'}, el('tr', null, el('th', {class: 'l', text: 'O quê'}), el('th', {text: 'Já registrado'}), el('th', {text: 'Nesta planilha'}), el('th', {text: 'Manter'})));
    it.plano.conflitos.slice(0, 200).forEach(c => {
      const nm = 'c' + it.id + '-' + c.m + '-' + c.k;
      const r1 = el('input', {type: 'radio', name: nm, checked: c.decisao === 'antigo', onchange: () => decidir(c, 'antigo')});
      const r2 = el('input', {type: 'radio', name: nm, checked: c.decisao === 'novo', onchange: () => decidir(c, 'novo')});
      t.append(el('tr', {class: c.decisao ? '' : 'pend'}, el('td', {class: 'l', text: c.rotulo}), el('td', {text: C.reais(c.antigo)}), el('td', {text: C.reais(c.novo)}),
        el('td', {class: 'l'}, el('label', {class: 'chk mt-radio'}, r1, 'já registrado'), el('label', {class: 'chk mt-radio'}, r2, 'desta planilha'))));
    });
    if (it.plano.conflitos.length > 200) t.append(el('tr', null, el('td', {colspan: 4, class: 'l', text: '… e mais ' + (it.plano.conflitos.length - 200) + '. Use os botões acima.'})));
    box.append(el('div', {class: 'mt-conf-wrap'}, t));
    return box;
  }

  async function importarTodos() {
    const btn = $('mtImportar');
    btn.disabled = true;
    const lote_id = 'lote-' + Date.now().toString(36), ok = [], falhas = [], meses = new Set();
    const fila = lote.filter(it => it.status === 'pronto');
    let n = 0;
    for (const it of fila) {
      n++; msgImp('Importando ' + n + ' de ' + fila.length + '…');
      try {
        // Confere de novo contra o histórico já atualizado pelos arquivos anteriores.
        const pl = Mo.planejar(it, it.recorte, M, null, {impId: it.impId, decisoes: it.decisoes, decisaoTodos: $('mtAplicarTodos').checked ? decisaoGeral : null, dataImportacao: C.hojeLocal()});
        if (pl.status !== 'pronto') { if (pl.status !== 'jaimportado') falhas.push([it.arquivo, 'mudou durante a importação: confira de novo']); it.feito = pl.status === 'jaimportado'; continue; }
        const dSet = new Set(it.dados.dias.map(x => x.data));
        const imp = {
          k: it.impId, id: it.impId, lote_id, arquivo: it.arquivo, recorte: it.recorte.tipo, recorte_id: it.recorte.id || '', recorte_nome: it.recorte.nome || '',
          data_inicio: it.periodo.ini, data_fim: it.periodo.fim, importado_em: new Date().toISOString(), total: it.dados.total, totalizadores: it.dados.totais,
          dias_ausentes: C.diasEntre(it.periodo.ini, it.periodo.fim).filter(d => !dSet.has(d))
        };
        await DB.aplicarImportacao({imp, escritas: pl.escritas});
        ok.push(it); it.feito = true;
        C.diasEntre(it.periodo.ini, it.periodo.fim).forEach(d => meses.add(d.slice(0, 7)));
        await recarregar();
      } catch (e) { falhas.push([it.arquivo, e.message || String(e)]); }
    }
    lote.filter(it => it.status !== 'pronto' && it.status !== 'jaimportado' && it.status !== 'repetido').forEach(it => falhas.push([it.arquivo, (ROT_ST[it.status] || [it.status])[0] + (it.erro ? ': ' + it.erro : '')]));
    msgImp('');
    lote = lote.filter(it => !it.feito && (it.status === 'conflito' || it.status === 'semdata' || it.status === 'semrecorte'));
    // Dias que ainda faltam nos meses mexidos
    const faltam = [];
    [...meses].sort().forEach(ym => {
      const [a, m] = ym.split('-').map(Number);
      C.diasDoMes(a, m).forEach(d => { if (d < M.hoje && !M.loja.has(d) && M.estado(d) !== 'fechada') faltam.push(d); });
    });
    const r = $('mtResultado');
    r.hidden = false;
    r.replaceChildren(el('h2', {class: 'mt-h2', text: 'Resultado da importação'}),
      el('p', {text: ok.length + ' arquivo(s) entraram.' + (falhas.length ? ' ' + falhas.length + ' ficaram de fora.' : '')}),
      falhas.length ? el('ul', {class: 'mt-lista'}, falhas.map(([a, m]) => el('li', null, el('b', {text: a}), ': ' + m))) : '',
      semFuncaoRecente() ? el('p', {class: 'err', text: semFuncaoRecente() + ' pessoa(s) sem função na equipe de ' + rotuloEquipe() + '. Classifique em Calendário › Vendedores › Gerenciar equipe (vale para as próximas importações).'}) : '',
      meses.size ? el('p', {class: faltam.length ? 'err' : 'hint', text: faltam.length ? 'Dias que ainda faltam nesses meses: ' + C.textoIntervalos(faltam) + '.' : 'Nenhum dia faltando nesses meses até ontem.'}) : '');
    replanejar();
    renderHist();
    avisoSemMeta();
  }

  function renderHist() {
    const tb = $('mtHist');
    tb.replaceChildren();
    if (!M.importacoes.length) { tb.append(el('tr', null, el('td', {colspan: 6, class: 'l mt-vazio', text: 'Nenhuma importação ainda.'}))); return; }
    M.importacoes.forEach(i => {
      const tr = el('tr');
      const q = new Date(i.importado_em);
      td(tr, q.toLocaleDateString('pt-BR') + ' ' + q.toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'}), 'l');
      td(tr, i.arquivo, 'l mt-arq').title = i.arquivo;
      td(tr, i.data_inicio === i.data_fim ? C.isoBR(i.data_inicio) : C.isoBR(i.data_inicio) + ' a ' + C.isoBR(i.data_fim), 'l');
      td(tr, textoRecorte({tipo: i.recorte, id: i.recorte_id, nome: i.recorte_nome}), 'l');
      td(tr, C.reais(i.total));
      const c = el('td');
      c.append(el('button', {type: 'button', class: 'sec pd-sm', text: 'Desfazer', title: 'Tira do histórico o que esta importação gravou', onclick: async () => {
        if (!confirm('Desfazer a importação de "' + i.arquivo + '"? O que ela gravou sai do histórico.')) return;
        try { await DB.desfazerImportacao(i.id); await recarregar(); renderHist(); replanejar(); } catch (e) { alert(e.message || e); }
      }}));
      tr.append(c);
      tb.append(tr);
    });
  }

  // ===================== Cadastro de metas =====================
  const campoReais = v => el('input', {type: 'text', inputmode: 'decimal', class: 'tx mt-reais', value: v == null ? '' : (v / 100).toLocaleString('pt-BR', {minimumFractionDigits: 2, maximumFractionDigits: 2}), placeholder: 'sem meta'});
  const lerReais = inp => { const s = inp.value.trim(); if (!s) return null; const c = C.centavos(s); return c == null || Number.isNaN(c) || c < 0 ? NaN : c; };
  const LINHAS = [['loja', 'loja', 'Loja']].concat(C.GRUPOS.map(g => ['setor', g, g]));

  function referencia(ano, mes, tipo, item) {
    const f = tipo === 'loja' ? {tipo: 'loja'} : {tipo: 'grupo', id: item};
    const s = M.soma(C.diasDoMes(ano - 1, mes), f);
    return s.completo && s.dias ? s.valor : null;
  }

  function renderMetas() {
    $('mtMetaMes').value = mesInput(st.metaAno, st.metaMes);
    const a = st.metaAno, m = st.metaMes, box = $('mtMetasForm');
    box.replaceChildren(el('div', {class: 'mt-mf-cab'}, el('span', {text: ''}), el('span', {text: 'Meta de ' + mesNome(a, m)}), el('span', {text: 'Ano anterior (' + C.MESES[m - 1].slice(0, 3) + '/' + (a - 1) + ')'})));
    LINHAS.forEach(([tipo, item, rot]) => {
      const ref = referencia(a, m, tipo, item), inp = campoReais(M.meta(a, m, tipo, item));
      inp.dataset.tipo = tipo; inp.dataset.item = item; inp.dataset.ref = ref == null ? '' : ref;
      inp.id = 'mtMeta-' + C.nrm(item).replace(/\W+/g, '');
      inp.addEventListener('input', somasMetas);
      box.append(el('div', {class: 'mt-mf' + (tipo === 'loja' ? ' loja' : '')}, el('label', {for: inp.id, text: rot}), inp,
        el('span', {class: 'mt-ref', title: 'Total vendido no mesmo mês do ano anterior', text: ref == null ? 'sem dados do ano anterior' : C.reais(ref)})));
    });
    box.append(el('div', {class: 'mt-mf soma'}, el('span', {text: 'Soma dos setores'}), el('b', {id: 'mtSomaSet'}), el('span', {id: 'mtSomaDif', class: 'mt-ref'})));
    somasMetas();
    $('mtMetasMsg').textContent = '';
    MetasVend.renderMetasVend($('mtMetasVend'), a, m);
    // Alterações
    const alts = M.metasAlt.filter(x => x.meta_id.startsWith(a + '-' + C.pad(m) + '|')).sort((x, y) => x.alterado_em < y.alterado_em ? 1 : -1);
    $('mtAltBox').hidden = !alts.length;
    $('mtAlt').replaceChildren(...alts.map(x => {
      const [, tipo, item] = x.meta_id.split('|');
      return el('li', {text: new Date(x.alterado_em).toLocaleString('pt-BR') + ' — ' + (tipo === 'loja' ? 'Loja' : item) + ': ' + (x.valor_antigo == null ? 'sem meta' : C.reais(x.valor_antigo)) + ' → ' + (x.valor_novo == null ? 'sem meta' : C.reais(x.valor_novo))});
    }));
  }
  function camposMetas() { return [...document.querySelectorAll('#mtMetasForm input.mt-reais')]; }
  function somasMetas() {
    const cs = camposMetas(), loja = lerReais(cs[0]), set = cs.slice(1).map(lerReais);
    const s = set.reduce((t, v) => t + (v > 0 ? v : 0), 0), algum = set.some(v => v != null && !Number.isNaN(v));
    $('mtSomaSet').textContent = algum ? C.reais(s) : '—';
    const ruins = cs.filter(i => Number.isNaN(lerReais(i)));
    cs.forEach(i => i.classList.toggle('ruim', Number.isNaN(lerReais(i))));
    let av = '';
    if (ruins.length) av = 'Valor ilegível em ' + ruins.length + ' campo(s). Use o formato 100.000,00.';
    else if (algum && loja != null && s !== loja) av = 'A soma dos setores (' + C.reais(s) + ') é diferente da meta da loja (' + C.reais(loja) + '): diferença de ' + C.reaisSinal(s - loja) + '. Dá para salvar assim mesmo.';
    $('mtSomaDif').textContent = algum && loja != null ? (s === loja ? 'igual à loja' : C.reaisSinal(s - loja) + ' em relação à loja') : '';
    $('mtMetasAviso').textContent = av;
  }
  async function salvarMetas() {
    const a = st.metaAno, m = st.metaMes, agora = new Date().toISOString(), ops = [];
    const cs = camposMetas();
    if (cs.some(i => Number.isNaN(lerReais(i)))) { somasMetas(); return; }
    cs.forEach(i => {
      const k = Mo.kMeta(a, m, i.dataset.tipo, i.dataset.item), ant = M.metas.get(k), v = lerReais(i);
      const va = ant ? ant.valor : null;
      if (va === v) return;
      if (v == null) ops.push({t: 'metas', del: k}); else ops.push({t: 'metas', put: {k, id: k, ano: a, mes: m, tipo: i.dataset.tipo, item_id: i.dataset.item, valor: v}});
      if (ant) ops.push({t: 'metas_alteracoes', put: {k: k + '|' + agora, meta_id: k, valor_antigo: va, valor_novo: v, alterado_em: agora}});
    });
    if (!ops.length) { $('mtMetasMsg').textContent = 'Nada mudou.'; return; }
    await gravar(ops);
    renderMetas();
    $('mtMetasMsg').textContent = 'Metas de ' + mesNome(a, m) + ' salvas.';
    avisoSemMeta();
  }
  function sugerirMetas() {
    const g = parseFloat(String($('mtCresc').value).replace(',', '.')) || 0;
    let falt = 0;
    camposMetas().forEach(i => {
      const ref = i.dataset.ref;
      if (ref === '') { falt++; return; }
      i.value = (Math.round(+ref * (1 + g / 100) / 100)).toLocaleString('pt-BR', {minimumFractionDigits: 2});
    });
    somasMetas();
    $('mtMetasMsg').textContent = (falt ? falt + ' campo(s) sem ano anterior ficaram como estavam. ' : '') + 'Confira e clique em Salvar.';
  }
  function copiarMetas() {
    const p = C.somaMes(st.metaAno, st.metaMes, -1);
    let n = 0;
    camposMetas().forEach(i => {
      const v = M.meta(p.ano, p.mes, i.dataset.tipo, i.dataset.item);
      if (v != null) { i.value = (v / 100).toLocaleString('pt-BR', {minimumFractionDigits: 2}); n++; }
    });
    somasMetas();
    $('mtMetasMsg').textContent = n ? 'Metas de ' + mesNome(p.ano, p.mes) + ' copiadas. Confira e clique em Salvar.' : mesNome(p.ano, p.mes) + ' não tem metas para copiar.';
  }

  // ===================== Configurações =====================
  function renderCfg() {
    $('mtCfgRisco').value = Math.round(M.config.limiteEmRisco * 100);
    $('mtCfgDias').value = M.config.minimoDias;
    $('mtCfgFech').value = (M.config.fechadosFixos || []).map(x => x.slice(3) + '/' + x.slice(0, 2)).join(', ');
    $('mtCfgAnim').checked = M.config.animacoes !== false;
    $('mtCfgFora').value = Math.round((M.config.limiteForaPadrao || 0.4) * 100);
    MetasAnalise.renderEspeciais();
    $('mtCfgMsg').textContent = '';
    const tb = $('mtCats');
    const cats = [...M.categorias.values()].sort((a, b) => a.id.localeCompare(b.id));
    tb.replaceChildren(...(cats.length ? cats.map(c => {
      const s = el('select', {title: 'Grupo desta categoria'}, C.GRUPOS.map(g => el('option', {value: g, text: g})));
      s.value = c.grupo;
      s.onchange = async () => { await gravar([{t: 'categorias', put: Object.assign({}, c, {grupo: s.value, confirmada: true})}]); renderCfg(); };
      const conf = c.confirmada ? '' : el('button', {type: 'button', class: 'sec pd-sm', text: 'Está certo', title: 'Confirma o grupo e tira o aviso', onclick: async () => { await gravar([{t: 'categorias', put: Object.assign({}, c, {confirmada: true})}]); renderCfg(); }});
      return el('tr', null, el('td', {class: 'l', text: /^\d+$/.test(c.id) ? c.id : ''}), el('td', {class: 'l', text: c.nome}), el('td', {class: 'l'}, s),
        el('td', {class: 'l'}, c.confirmada ? '' : el('span', {class: 'pd-tag w', text: 'confira este grupo'}), ' ', conf));
    }) : [el('tr', null, el('td', {colspan: 4, class: 'l mt-vazio', text: 'As categorias aparecem depois da primeira importação.'}))]));
  }
  async function salvarCfg() {
    const r = +$('mtCfgRisco').value, d = +$('mtCfgDias').value, fp = +$('mtCfgFora').value;
    if (!(r >= 1 && r <= 99) || !(d >= 1 && d <= 31) || !(fp >= 5 && fp <= 300)) { $('mtCfgMsg').textContent = 'Limite entre 1 e 99%, mínimo de dias entre 1 e 31 e "fora do padrão" entre 5 e 300%.'; return; }
    const fech = [], ruins = [];
    $('mtCfgFech').value.split(/[,;\s]+/).filter(Boolean).forEach(t => {
      const m = t.match(/^(\d{1,2})\/(\d{1,2})$/);
      if (m && +m[2] >= 1 && +m[2] <= 12 && +m[1] >= 1 && +m[1] <= 31) fech.push(C.pad(+m[2]) + '-' + C.pad(+m[1])); else ruins.push(t);
    });
    if (ruins.length) { $('mtCfgMsg').textContent = 'Data ilegível: ' + ruins.join(', ') + '. Use DD/MM.'; return; }
    await gravar([
      {t: 'configuracoes', put: {k: 'limiteEmRisco', valor: r / 100}}, {t: 'configuracoes', put: {k: 'minimoDias', valor: d}},
      {t: 'configuracoes', put: {k: 'fechadosFixos', valor: fech}}, {t: 'configuracoes', put: {k: 'animacoes', valor: $('mtCfgAnim').checked}}, {t: 'configuracoes', put: {k: 'limiteForaPadrao', valor: fp / 100}}]);
    renderCfg();
    $('mtCfgMsg').textContent = 'Configurações salvas.';
  }
  async function baixarBackup() {
    const b = await DB.exportarBackup();
    baixar(new Blob([JSON.stringify(b)], {type: 'application/json'}), 'backup-metas-' + C.hojeLocal() + '.json');
    $('mtBackupMsg').textContent = 'Backup baixado.';
  }
  async function restaurar(file) {
    let b;
    try { b = DB.migrarBackup(JSON.parse(await file.text())); } catch (e) { $('mtBackupMsg').textContent = e instanceof SyntaxError ? 'Este arquivo não é um backup válido.' : e.message; return; }
    if (await DB.temDados() && !confirm('Restaurar este backup SUBSTITUI todos os dados atuais do módulo Metas (histórico, metas e configurações). Continuar?')) return;
    await DB.restaurarBackup(b);
    await recarregar();
    $('mtBackupMsg').textContent = 'Backup de ' + new Date(b.exportado_em).toLocaleString('pt-BR') + ' restaurado.';
    renderCfg(); avisoSemMeta();
  }

  function setasGrupo(g, ativar) {
    if (!g) return;
    g.addEventListener('keydown', e => {
      const bs = [...g.querySelectorAll('button')], i = bs.indexOf(document.activeElement);
      if (i < 0) return;
      const j = e.key === 'ArrowRight' ? (i + 1) % bs.length : e.key === 'ArrowLeft' ? (i - 1 + bs.length) % bs.length : e.key === 'Home' ? 0 : e.key === 'End' ? bs.length - 1 : -1;
      if (j < 0) return;
      e.preventDefault(); bs[j].focus(); ativar(bs[j]);
    });
  }

  // ===================== Eventos =====================
  function ligar() {
    document.querySelectorAll('.mt-abas button').forEach(b => b.addEventListener('click', () => trocarAba(b.dataset.aba)));
    // Setas trocam de aba (padrão de abas), Home/End vão para a primeira/última
    setasGrupo(document.querySelector('.mt-abas'), b => trocarAba(b.dataset.aba));
    setasGrupo(document.querySelector('#mt-imp > .modo'), b => impTab(b.id));
    // Calendário: setas andam entre os dias (← → um dia, ↑ ↓ uma semana)
    $('mtGrade').addEventListener('keydown', e => {
      const passo = {ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7}[e.key];
      const atual = e.target.closest && e.target.closest('.mt-dia[data-d]');
      if (!passo || !atual) return;
      const alvo = $('mtGrade').querySelector('.mt-dia[data-d="' + C.addDias(atual.dataset.d, passo) + '"]');
      if (alvo) { e.preventDefault(); alvo.focus(); }
    });
    // Detalhe do dia: ← → trocam o dia (fora dos campos de texto)
    $('mtDia').addEventListener('keydown', e => {
      if (/^(TEXTAREA|INPUT|SELECT)$/.test(e.target.tagName)) return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); $('mtDiaAnt').click(); }
      if (e.key === 'ArrowRight') { e.preventDefault(); $('mtDiaProx').click(); }
    });
    // Calendário
    const mudaMes = k => { const x = C.somaMes(st.ano, st.mes, k); st.ano = x.ano; st.mes = x.mes; renderCal(); };
    $('mtAnt').onclick = () => mudaMes(-1); $('mtProx').onclick = () => mudaMes(1);
    $('mtMes').onchange = () => { const v = $('mtMes').value; if (/^\d{4}-\d{2}$/.test(v)) { st.ano = +v.slice(0, 4); st.mes = +v.slice(5); renderCal(); } };
    $('mtLivre').onclick = () => {
      st.livre = !st.livre;
      if (st.livre && !st.ini) { st.ini = C.isoDe(st.ano, st.mes, 1); st.fim = C.isoDe(st.ano, st.mes, C.ultimoDia(st.ano, st.mes)); $('mtIni').value = st.ini; $('mtFim').value = st.fim; }
      renderCal();
    };
    $('mtIni').onchange = () => { st.ini = $('mtIni').value; st.compIni = ''; renderCal(); };
    $('mtFim').onchange = () => { st.fim = $('mtFim').value; renderCal(); };
    $('mtCompIni').onchange = () => { st.compIni = $('mtCompIni').value; renderCal(); };
    document.querySelectorAll('.mt-modo button').forEach(b => b.addEventListener('click', () => { st.modo = b.dataset.modo; st.compIni = ''; renderCal(); }));
    document.querySelectorAll('#mtFiltros button').forEach(b => b.addEventListener('click', () => { st.base = b.dataset.f; st.cat = ''; if (st.base === 'vend') MetasVend.irPara({}); renderCal(); }));
    $('mtCat').onchange = () => { st.cat = $('mtCat').value; renderCal(); };
    // Detalhe do dia
    $('mtDiaX').onclick = fecharDia;
    $('mtDia').addEventListener('click', e => { if (e.target === $('mtDia')) fecharDia(); });
    $('mtDia').addEventListener('cancel', e => { e.preventDefault(); fecharDia(); });
    $('mtDiaAnt').onclick = () => { st.diaAberto = C.addDias(st.diaAberto, -1); renderDia(); };
    $('mtDiaProx').onclick = () => { st.diaAberto = C.addDias(st.diaAberto, 1); renderDia(); };
    $('mtDiaParcial').onclick = () => situacaoDia(M.estado(st.diaAberto) === 'parcial' ? 'aberta' : 'parcial');
    $('mtDiaFechada').onclick = () => situacaoDia(M.estado(st.diaAberto) === 'fechada' ? 'aberta' : 'fechada');
    $('mtDiaSalvar').onclick = async () => {
      const d = st.diaAberto, t = $('mtDiaAnot').value.trim();
      await gravar([t ? {t: 'anotacoes', put: {k: d, data: d, texto: t}} : {t: 'anotacoes', del: d}]);
      renderDia(); renderCal();
    };
    // Importação
    areaArquivo('mtDrop', 'mtFile', fs => lerArquivos(fs).catch(e => msgImp('Erro: ' + (e.message || e))), true);
    // Envio rápido na tela principal: vai para Importar > Vendas e já monta a prévia
    areaArquivo('mtDropRapido', 'mtFileRapido', fs => { irPara('importar'); lerArquivos(fs).catch(e => msgImp('Erro: ' + (e.message || e))); }, true);
    $('mtDropRapido').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('mtFileRapido').click(); } });
    $('mtImportar').onclick = () => importarTodos().catch(e => { msgImp('Erro: ' + (e.message || e)); $('mtImportar').disabled = false; });
    $('mtLimpar').onclick = () => { lote = []; decisaoGeral = null; renderLote(); };
    $('mtAplicarTodos').onchange = () => { if (!$('mtAplicarTodos').checked) decisaoGeral = null; replanejar(); };
    ['mtImpVendas', 'mtImpContorno', 'mtImpEscala'].forEach(b => { $(b).onclick = () => impTab(b); });
    // Metas
    $('mtMetaMes').onchange = () => { const v = $('mtMetaMes').value; if (/^\d{4}-\d{2}$/.test(v)) { st.metaAno = +v.slice(0, 4); st.metaMes = +v.slice(5); renderMetas(); } };
    $('mtSalvarMetas').onclick = () => salvarMetas().catch(e => { $('mtMetasMsg').textContent = 'Erro: ' + (e.message || e); });
    $('mtSugerir').onclick = sugerirMetas;
    $('mtCopiar').onclick = copiarMetas;
    // Configurações
    $('mtCfgSalvar').onclick = () => salvarCfg().catch(e => { $('mtCfgMsg').textContent = 'Erro: ' + (e.message || e); });
    $('mtBackup').onclick = () => baixarBackup().catch(e => { $('mtBackupMsg').textContent = 'Erro: ' + (e.message || e); });
    $('mtRestaurar').onclick = () => $('mtRestFile').click();
    $('mtRestFile').onchange = () => { const f = $('mtRestFile').files[0]; $('mtRestFile').value = ''; if (f) restaurar(f).catch(e => { $('mtBackupMsg').textContent = 'Erro: ' + (e.message || e); }); };
  }

  window.Metas = {abrir, _estado: () => ({st, M})};
  window.MetasUI = {el, getM: () => M, periodos, gravar, recarregar, semAnim, st, mesNome, renderMetas: () => renderMetas(), renderCal: () => renderCal(), marcarRota, irPara, abrirFiltro};
})();
