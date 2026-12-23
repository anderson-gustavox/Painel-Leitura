'use strict';
// ===== Metas: telas da Fase 3 (importação da escala do mezanino, datas especiais, resumo dos setores e conferência) =====
(() => {
  const C = MetasCore, E = MetasEscala;
  const U = () => window.MetasUI;
  const M = () => U().getM();
  const el = (...a) => U().el(...a);
  const nomeCurto = n => window.MetasVend ? MetasVend.nomeCurto(n) : n;
  const ABREV = {Loja: 'L', Mezanino: 'M', Folga: 'F', 'Férias': 'Fé', Falta: 'Fa'};

  // ===================== Escala do mezanino (Importar › Escala do mezanino) =====================
  const est = {ano: null, mes: null, itens: null, origem: '', assoc: new Map(), plano: null, msg: ''};

  // Nomes que entram no modelo e na instrução: vendedores da equipe mais recente (sem as contas especiais)
  function nomesDaEquipe() {
    const Mx = M(), rec = Mx.equipeRecente();
    const ps = [...Mx.pessoas.values()].filter(p => !p.especial && (!rec || rec.ids.has(p.id)));
    const vend = ps.filter(p => Mx.funcaoEm(p.id, C.hojeLocal()) === 'Vendedor');
    return (vend.length ? vend : ps).map(p => p.nome).sort((a, b) => a.localeCompare(b));
  }

  async function copiar(texto, botao) {
    try { await navigator.clipboard.writeText(texto); }
    catch (_) { const t = el('textarea', {style: 'position:fixed;opacity:0'}); t.value = texto; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); }
    const orig = botao.textContent; botao.textContent = 'Copiado ✓'; setTimeout(() => { botao.textContent = orig; }, 1600);
  }

  function renderEscala() {
    const box = $('mtImpEscalaBox'), st = U().st;
    if (!est.ano) { est.ano = st.ano; est.mes = st.mes; }
    const nomes = nomesDaEquipe();
    const mesI = el('input', {type: 'month', id: 'mtEscMes', class: 'mt-mesin', value: est.ano + '-' + C.pad(est.mes), title: 'Mês do modelo'});
    mesI.onchange = () => { if (/^\d{4}-\d{2}$/.test(mesI.value)) { est.ano = +mesI.value.slice(0, 4); est.mes = +mesI.value.slice(5); renderEscala(); } };
    const instr = E.instrucaoIA(nomes);
    const bCopiar = el('button', {type: 'button', class: 'sec', id: 'mtEscCopiar', text: 'Copiar instrução para IA', title: 'Copia o texto para colar na IA junto com a foto ou o PDF da escala do RH. A lista de nomes já vai preenchida'});
    bCopiar.onclick = () => copiar(instr, bCopiar);
    const bModelo = el('button', {type: 'button', id: 'mtEscModelo', text: 'Baixar modelo (.xlsx)', title: 'Planilha com uma linha por pessoa e por dia do mês, listas de escolha e uma aba de instruções', onclick: () => {
      const u8 = E.modeloXlsx(XLSX, {ano: est.ano, mes: est.mes, nomes});
      baixar(new Blob([u8], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), 'escala-mezanino-' + est.ano + '-' + C.pad(est.mes) + '.xlsx');
    }});
    const file = el('input', {type: 'file', id: 'mtEscFile', accept: '.xlsx,.xls,.csv,.txt,text/csv', multiple: true, hidden: true});
    file.onchange = () => { const fs = [...file.files]; file.value = ''; if (fs.length) lerArquivosEscala(fs); };
    const drop = el('div', {class: 'card drop mt-esc-drop', id: 'mtEscDrop', tabindex: '0', role: 'button', title: 'Carrega a escala preenchida (.xlsx ou .csv)'},
      el('strong', {text: 'Clique aqui ou arraste a escala preenchida (pode ser várias de uma vez)'}), el('span', {class: 'hint', text: 'Modelo .xlsx preenchido, .csv ou a tabela que a IA devolveu. Vários arquivos do mesmo mês são juntados'}), file);
    drop.onclick = () => file.click();
    drop.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); file.click(); } };
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); const fs = [...e.dataTransfer.files]; if (fs.length) lerArquivosEscala(fs); };
    const txt = el('textarea', {id: 'mtEscTexto', rows: 5, class: 'mt-anot', placeholder: 'data;vendedor;situacao;turno;observacao\n22/12/2026;NOME DA PESSOA;Mezanino;Dia todo;'});
    box.replaceChildren(
      el('div', {class: 'card ajuda'}, el('h2', {text: 'Escala do mezanino'}),
        el('ol', null,
          el('li', null, 'Baixe o modelo do mês (já vem com as datas e os nomes) e preencha, ', el('b', {text: 'ou'}), ' copie a instrução e cole na IA junto com a escala do RH.'),
          el('li', {text: 'Envie a planilha preenchida ou cole a tabela abaixo.'}),
          el('li', {text: 'Confira a prévia em calendário e salve. Reenviar a escala do mês substitui a anterior.'})),
        el('p', {class: 'hint', text: 'No mezanino é comum vender menos: com a escala, o painel compara loja com loja e mezanino com mezanino, e a projeção usa os dias que faltam de cada um. Nada é enviado para fora do computador.'}),
        el('div', {class: 'ctrl', style: 'margin-top:8px'}, el('div', null, el('label', {for: 'mtEscMes', text: 'Mês do modelo'}), mesI), bModelo, bCopiar),
        el('details', {class: 'mt-tabdet'}, el('summary', {text: 'Ver a instrução (' + nomes.length + ' nomes)'}), el('pre', {class: 'mt-instr', text: instr}))),
      drop,
      el('div', {class: 'card'}, el('label', {for: 'mtEscTexto', text: 'Ou cole aqui a tabela (da planilha ou da resposta da IA)'}), txt,
        el('div', {class: 'acts'}, el('button', {type: 'button', id: 'mtEscConferir', text: 'Conferir', onclick: () => { if (txt.value.trim()) carregar(E.linhasDeTexto(txt.value), 'texto colado'); }}))),
      el('div', {id: 'mtEscPrev'}));
    if (est.itens) desenharPrevia();
  }

  // Várias escalas de uma vez: cada arquivo é lido sozinho e as linhas são juntadas
  async function lerArquivosEscala(fs) {
    if (fs.length === 1) return lerArquivoEscala(fs[0]);
    const itens = [], erros = [];
    let emBranco = 0;
    for (const f of fs) {
      try {
        const linhas = /\.(csv|txt)$/i.test(f.name) ? E.linhasDeTexto(await f.text()) : E.linhasDePlanilha(XLSX.read(new Uint8Array(await f.arrayBuffer()), {type: 'array'}), XLSX);
        const r = E.interpretar(linhas);
        if (r.erro) erros.push(f.name + ': ' + r.erro); else { itens.push(...r.itens); emBranco += r.emBranco || 0; }
      } catch (e) { erros.push(f.name + ': ' + (e.message || e)); }
    }
    if (!itens.length) { est.itens = null; $('mtEscPrev').replaceChildren(el('p', {class: 'err', text: 'Nenhuma escala lida. ' + erros.join(' · ')})); return; }
    est.itens = itens; est.emBranco = emBranco; est.origem = fs.length + ' arquivos' + (erros.length ? ' (' + erros.length + ' com erro: ' + erros.join(' · ') + ')' : ''); est.assoc = new Map(); est.msg = '';
    desenharPrevia();
  }

  async function lerArquivoEscala(f) {
    try {
      if (/\.(csv|txt)$/i.test(f.name)) return carregar(E.linhasDeTexto(await f.text()), f.name);
      const wb = XLSX.read(new Uint8Array(await f.arrayBuffer()), {type: 'array'});
      carregar(E.linhasDePlanilha(wb, XLSX), f.name);
    } catch (e) { $('mtEscPrev').replaceChildren(el('p', {class: 'err', text: 'Não consegui ler "' + f.name + '": ' + (e.message || e)})); }
  }

  function carregar(linhas, origem) {
    const r = E.interpretar(linhas);
    if (r.erro) { est.itens = null; $('mtEscPrev').replaceChildren(el('p', {class: 'err', text: r.erro})); return; }
    est.itens = r.itens; est.emBranco = r.emBranco; est.origem = origem; est.assoc = new Map(); est.msg = '';
    desenharPrevia();
  }

  function desenharPrevia() {
    const Mx = M(), box = $('mtEscPrev');
    if (!box) return;
    const pl = est.plano = E.planejar(est.itens, Mx, {assoc: est.assoc});
    if (!pl.ano) { box.replaceChildren(el('p', {class: 'err', text: 'Nenhuma data legível na escala.'})); return; }
    const rs = pl.resumo, mesN = U().mesNome(pl.ano, pl.mes);
    const chip = (n, t, c) => el('div', {class: 'mt-eq-rs ' + (c || '')}, el('b', {text: n}), el('span', {text: t}));
    const partes = [el('div', {class: 'secao-l', style: 'margin-top:0'}, el('h2', {class: 'secao', style: 'margin:0', text: 'Prévia da escala de ' + mesN}), el('span', {class: 'mt-hint', text: est.origem + (est.emBranco ? ' · ' + est.emBranco + ' linha(s) sem situação ignoradas' : '')})),
      el('div', {class: 'mt-eq-resumo'}, chip(rs.linhas, 'linhas'), chip(pl.registros.length, 'dias prontos', 'mt-sit-caminho'), chip(rs.conferir, 'CONFERIR', rs.conferir ? 'mt-sit-risco' : ''),
        chip(rs.desconhecidos.length, 'nomes desconhecidos', rs.desconhecidos.length ? 'mt-sit-abaixo' : ''), chip(rs.foraDoMes, 'fora do mês', rs.foraDoMes ? 'mt-sit-risco' : ''),
        chip(rs.conflitos, 'conflitos', rs.conflitos ? 'mt-sit-abaixo' : ''), chip(rs.repetidas, 'repetidas', ''))];
    // Nomes desconhecidos: associar
    if (rs.desconhecidos.length) {
      const pessoas = [...Mx.pessoas.values()].filter(p => !p.especial).sort((a, b) => a.nome.localeCompare(b.nome));
      partes.push(el('div', {class: 'mt-quadro'}, el('h3', {text: 'Nomes que não existem no sistema'}), el('p', {class: 'sub', text: 'Associe cada um a uma pessoa, ou cadastre como pessoa nova (vendedor que ainda não vendeu). Sem associar, as linhas desse nome ficam de fora.'}),
        el('div', {class: 'mt-assoc'}, rs.desconhecidos.map(n => {
          const it = est.itens.find(i => i.nome === n), sug = (it && it.sugestoes) || [];
          const s = el('select', {'data-nome': n, 'aria-label': 'Pessoa para ' + n}, el('option', {value: '', text: 'Associar "' + n + '" a…'}),
            sug.length ? el('optgroup', {label: 'Parecidos'}, sug.map(id => el('option', {value: id, text: nomeCurto(Mx.pessoas.get(id).nome)}))) : '',
            el('optgroup', {label: 'Todas as pessoas'}, pessoas.map(p => el('option', {value: p.id, text: nomeCurto(p.nome)}))),
            el('optgroup', {label: 'Ainda não vendeu'}, el('option', {value: E.NOVA, text: 'Pessoa nova: cadastrar "' + n + '"'})));
          s.onchange = () => { if (s.value) { est.assoc.set(C.nrm(n), s.value); desenharPrevia(); } };
          return el('label', {class: 'mt-assoc-l'}, el('span', {text: n}), s);
        }))));
    }
    // Calendário da prévia: pessoa × dia
    partes.push(calendarioPrevia(pl, Mx));
    // Linhas com problema
    const ruins = pl.itens.filter(i => i.status !== 'ok');
    if (ruins.length) partes.push(el('details', {class: 'mt-tabdet', open: ruins.length <= 30}, el('summary', {text: ruins.length + ' linha(s) com problema ou aviso'}),
      el('div', {class: 'wrap', style: 'max-height:320px'}, el('table', {class: 'mt-tab mt-tab-p'}, el('thead', null, el('tr', null, ['Linha', 'Data', 'Vendedor', 'Situação', 'Turno', 'O que fazer'].map((t, i) => el('th', {class: i ? 'l' : '', text: t})))),
        el('tbody', null, ruins.map(i => el('tr', {class: i.status === 'erro' ? 'mt-st-erro' : ''}, el('td', {text: i.linha}), el('td', {class: 'l', text: i.data ? C.isoBR(i.data) : i.dataBruta}), el('td', {class: 'l', text: i.nome}),
          el('td', {class: 'l', text: i.situacao || i.sitBruta || '—'}), el('td', {class: 'l', text: i.turno || i.turBruto}), el('td', {class: 'l mt-det w', text: i.problemas.concat(i.aviso).join('; ')}))))))));
    // Salvar
    const existe = E.temEscalaNoMes(Mx, pl.ano, pl.mes);
    partes.push(el('div', {class: 'acts'},
      el('button', {type: 'button', class: 'sec', text: 'Descartar', onclick: () => { est.itens = null; est.plano = null; renderEscala(); }}),
      el('button', {type: 'button', id: 'mtEscSalvar', disabled: !pl.registros.length, text: 'Salvar escala de ' + mesN + ' (' + pl.registros.length + ' dias)', onclick: salvarEscala})),
      existe ? el('p', {class: 'mt-hint', text: mesN + ' já tem ' + existe + ' dia(s) de escala gravados. Salvar substitui todos (inclusive os marcados à mão), depois de confirmar.'}) : '',
      est.msg ? el('p', {class: 'ok-msg', role: 'status', text: est.msg}) : '');
    box.replaceChildren(el('div', {class: 'card'}, partes));
  }

  function calendarioPrevia(pl, Mx) {
    const dias = C.diasDoMes(pl.ano, pl.mes), porPD = new Map(pl.registros.map(r => [r.k, r]));
    const erros = new Map();
    pl.itens.filter(i => i.status === 'erro' && i.pid && i.data).forEach(i => erros.set(i.data + '|' + i.pid, i));
    const pids = [...new Set(pl.registros.map(r => r.pessoa_id).concat([...erros.values()].map(i => i.pid)))].sort((a, b) => (Mx.pessoas.get(a) || {nome: a}).nome.localeCompare((Mx.pessoas.get(b) || {nome: b}).nome));
    if (!pids.length) return el('p', {class: 'sub', text: 'Nenhuma linha pronta para mostrar no calendário.'});
    const thead = el('tr', null, el('th', {class: 'l', text: 'Pessoa'}), dias.map(d => el('th', {class: Mx.estado(d) === 'fechada' ? 'fech' : '', title: C.SEMANA[C.diaSemana(d)] + ' ' + C.isoBR(d), text: d.slice(8)})), el('th', {text: 'Mezanino'}));
    const tb = el('tbody', null, pids.map(pid => el('tr', null, el('td', {class: 'l mt-nome', text: nomeCurto((Mx.pessoas.get(pid) || {nome: pid}).nome)}),
      dias.map(d => {
        const r = porPD.get(d + '|' + pid), e = erros.get(d + '|' + pid);
        if (e) return el('td', {class: 'mt-ec erro', title: C.isoBR(d) + ': ' + e.problemas.join('; '), text: '!'});
        if (!r) return el('td', {class: 'mt-ec vazio', title: C.isoBR(d) + ': sem escala'});
        return el('td', {class: 'mt-ec s-' + C.nrm(r.situacao) + (r.turno !== 'Dia todo' ? ' parc' : ''), title: C.isoBR(d) + ': ' + r.situacao + (r.turno !== 'Dia todo' ? ' (' + r.turno + ')' : '') + (r.observacao ? ' · ' + r.observacao : ''), text: ABREV[r.situacao] + (r.turno !== 'Dia todo' ? '½' : '')});
      }), el('td', {text: pl.mezanino.get(pid) || 0}))));
    return el('div', null, el('div', {class: 'wrap mt-wrap-hm'}, el('table', {class: 'mt-tab mt-esc-tab'}, el('thead', null, thead), tb)),
      el('p', {class: 'mt-hint', text: 'L = loja, M = mezanino, F = folga, Fé = férias, Fa = falta, ½ = parte do dia, ! = linha com problema (passe o mouse para ver).'}));
  }

  async function salvarEscala() {
    const Mx = M(), pl = est.plano, mesN = U().mesNome(pl.ano, pl.mes), existe = E.temEscalaNoMes(Mx, pl.ano, pl.mes);
    if (existe && !confirm('Substituir a escala de ' + mesN + '?\n\nOs ' + existe + ' dia(s) já gravados nesse mês (inclusive os marcados à mão) saem, e entram os ' + pl.registros.length + ' da prévia.')) return;
    await U().gravar(E.operacoes(pl, Mx));
    const fora = pl.resumo.erros;
    est.itens = null; est.plano = null;
    est.msg = '';
    renderEscala();
    $('mtEscPrev').replaceChildren(el('div', {class: 'card'}, el('p', {class: 'ok-msg', role: 'status', text: 'Escala de ' + mesN + ' salva: ' + pl.registros.length + ' dia(s).' + (fora ? ' ' + fora + ' linha(s) com problema ficaram de fora: corrija na página de cada vendedor ou reenvie.' : '')}),
      el('button', {type: 'button', class: 'nlink', text: 'Ver no painel dos vendedores', onclick: () => U().irPara('vendedores')})));
  }

  // ===================== Datas especiais (Configurações) =====================
  const SUGESTOES = ['Natal', 'Ano-Novo', 'Carnaval', 'Páscoa', 'Dia das Mães', 'Dia dos Pais', 'Dia das Crianças', 'Volta às aulas', 'Black Friday', 'Dia do Livro', 'Inauguração', 'Evento da loja'];
  function renderEspeciais() {
    const box = $('mtEspeciais'), Mx = M();
    const nome = el('input', {class: 'tx', id: 'mtEspNome', list: 'mtEspSug', placeholder: 'Ex.: Dia das Mães', maxlength: 60});
    const data = el('input', {type: 'date', id: 'mtEspData'});
    const msg = el('div', {class: 'msg', id: 'mtEspMsg'});
    const add = async (n, d) => {
      n = (n || '').trim();
      if (!n || !d) { msg.textContent = 'Preencha o nome e a data.'; return false; }
      const k = d + '|' + C.nrm(n);
      if (Mx.datasEspeciais.some(x => x.k === k)) { msg.textContent = n + ' em ' + C.isoBR(d) + ' já está na lista.'; return false; }
      await U().gravar([{t: 'datas_especiais', put: {k, data: d, nome: n}}]);
      renderEspeciais(); return true;
    };
    const lista = Mx.datasEspeciais.slice().sort((a, b) => a.data < b.data ? 1 : -1);
    const tb = el('tbody', null, lista.length ? lista.map(r => {
      const ant = Mx.especialAnterior(r), prox = C.isoDe(+r.data.slice(0, 4) + 1, +r.data.slice(5, 7), Math.min(+r.data.slice(8), C.ultimoDia(+r.data.slice(0, 4) + 1, +r.data.slice(5, 7))));
      const temProx = Mx.datasEspeciais.some(x => C.nrm(x.nome) === C.nrm(r.nome) && +x.data.slice(0, 4) === +r.data.slice(0, 4) + 1);
      return el('tr', null, el('td', {class: 'l', text: C.SEM[C.diaSemana(r.data)] + ' ' + C.isoBR(r.data)}), el('td', {class: 'l', text: r.nome}),
        el('td', {class: 'l mt-hint', text: ant ? 'ano anterior: ' + C.isoBR(ant.data) : 'sem o ano anterior'}),
        el('td', {class: 'l'}, temProx ? '' : el('button', {type: 'button', class: 'sec pd-sm', text: '+ ' + prox.slice(0, 4), title: 'Cadastra ' + r.nome + ' no ano seguinte, em ' + C.isoBR(prox) + '. Para datas que mudam (Carnaval, Dia das Mães), troque a data depois', onclick: () => add(r.nome, prox)}), ' ',
          el('button', {type: 'button', class: 'nlink mt-del', text: 'apagar', onclick: async () => { await U().gravar([{t: 'datas_especiais', del: r.k}]); renderEspeciais(); }})));
    }) : [el('tr', null, el('td', {colspan: 4, class: 'l mt-vazio', text: 'Nenhuma data especial ainda.'}))]);
    box.replaceChildren(el('h2', {class: 'mt-h2', text: 'Datas especiais'}),
      el('p', {class: 'sub', text: 'Feriados e eventos que mexem na venda. No calendário, o dia (ou o equivalente do ano anterior) ganha uma estrela e um aviso, e aparece a comparação com a mesma data do ano anterior, se ela estiver cadastrada. É só informação: o acumulado continua dia da semana com dia da semana.'}),
      el('datalist', {id: 'mtEspSug'}, SUGESTOES.map(s => el('option', {value: s}))),
      el('div', {class: 'ctrl', style: 'margin-top:0'}, el('div', null, el('label', {for: 'mtEspNome', text: 'Nome'}), nome), el('div', null, el('label', {for: 'mtEspData', text: 'Data'}), data),
        el('button', {type: 'button', id: 'mtEspAdd', text: 'Adicionar', onclick: async () => { if (await add(nome.value, data.value)) { $('mtEspNome').focus(); } }})),
      msg, el('div', {class: 'wrap', style: 'max-height:50vh;margin-top:10px'}, el('table', {class: 'mt-tab'}, el('thead', null, el('tr', null, ['Data', 'Nome', 'Ano anterior', ''].map(t => el('th', {class: 'l', text: t})))), tb)));
    nome.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('mtEspAdd').click(); } };
  }

  // ===================== Resumo dos setores (Calendário, filtro Venda loja) =====================
  function renderSetores(box, aLoja) {
    const Mx = M(), p = aLoja.p;
    if (!p.mes) { box.hidden = true; return; }
    const linhas = C.GRUPOS.map(g => ({g, a: Mx.analisar({ini: p.ini, fim: p.fim, f: {tipo: 'grupo', id: g}, modo: p.modo, mes: p.mes})}));
    const totLoja = aLoja.meta && aLoja.meta.realizado;
    if (!linhas.some(l => l.a.meta.realizado != null || l.a.meta.valor != null)) { box.hidden = true; return; }
    box.hidden = false;
    const tb = el('tbody', null, linhas.map(({g, a}) => {
      const m = a.meta, ac = a.acum, proj = m.proj && m.proj.valor != null ? m.proj.valor : null;
      return el('tr', {class: 'mt-set-l', tabindex: '0', role: 'link', 'data-g': g, title: 'Abrir ' + g + ' no calendário', onclick: () => U().abrirFiltro(g), onkeydown: e => { if (e.key === 'Enter') U().abrirFiltro(g); }},
        el('td', {class: 'l'}, el('span', {class: 'mt-set-cor g-' + C.nrm(g).split(' ')[0]}), el('b', {text: g})),
        el('td', {text: m.realizado != null ? C.reais(m.realizado) : 'só no total'}),
        el('td', {text: m.realizado != null && totLoja ? C.pct(m.realizado / totLoja) : '—'}),
        el('td', {class: ac.pct != null ? (ac.dif > 0 ? 'ganhou-t' : ac.dif < 0 ? 'perdeu-t' : '') : '', text: ac.pct != null ? C.pctSinal(ac.pct) : 'sem base'}),
        el('td', {text: m.valor != null ? C.reais(m.valor) : 'sem meta'}),
        el('td', {text: proj != null ? C.reais(proj) + (m.valor ? ' (' + C.pct(proj / m.valor) + ')' : '') : m.proj && m.proj.cedo ? 'cedo' : '—'}),
        el('td', {class: 'l'}, el('span', {class: 'pd-tag mt-sit-' + m.situacao, text: C.SITUACAO[m.situacao] || m.situacao})));
    }));
    box.replaceChildren(el('div', {class: 'secao-l', style: 'margin-top:0'}, el('h2', {class: 'mt-h2', style: 'margin:0', text: 'Setores'}), el('span', {class: 'mt-hint', text: 'Clique num setor para abrir as categorias dele'})),
      el('div', {class: 'wrap mt-wrap-p'}, el('table', {class: 'mt-tab mt-tab-p mt-set-tab'}, el('thead', null, el('tr', null, ['Setor', 'Realizado', 'Participação', 'Contra o ano anterior', 'Meta', 'Projeção', 'Situação'].map((t, i) => el('th', {class: i === 0 || i === 6 ? 'l' : '', text: t})))), tb)));
  }

  // ===================== Conferência da soma dos dias com a planilha do período =====================
  function textoConferencia(c) {
    const per = C.isoBR(c.ini) + ' a ' + C.isoBR(c.fim), partes = [];
    c.itens.forEach(x => {
      if (x.tipo === 'loja') partes.push(x.completo ? (x.planilha === x.dias ? 'loja bate (' + C.reais(x.planilha) + ')' : 'loja: soma dos dias ' + C.reais(x.dias) + ' contra ' + C.reais(x.planilha) + ' na planilha (' + C.reaisSinal(x.dias - x.planilha) + ')') : 'loja: faltam ' + x.faltam.length + ' dia(s)');
      else if (x.semDiario == null) partes.push(x.nome.toLowerCase() + ': ' + (x.diferencas.length ? x.diferencas.length + ' de ' + x.conferidos + ' diferentes (' + x.diferencas.slice(0, 3).map(d => nomeCurto(d.nome) + ' ' + C.reaisSinal(d.dias - d.planilha)).join(', ') + (x.diferencas.length > 3 ? '…' : '') + ')' : 'os ' + x.conferidos + ' batem'));
    });
    return 'Conferência da planilha de ' + per + ': ' + partes.join('; ') + '.';
  }
  // Avisos do calendário: só quando há o que conferir
  function avisosConferencia(ini, fim) {
    return M().conferencias(ini, fim).filter(c => c.conferivel).map(c => [textoConferencia(c), c.ok ? 'ok' : 'w']);
  }
  function renderConferencias(box) {
    const cs = M().conferencias();
    if (!cs.length) { box.hidden = true; return; }
    box.hidden = false;
    const tb = el('tbody', null, cs.map(c => {
      const loja = c.itens.find(x => x.tipo === 'loja'), cel = x => !x ? '—' : x.semDiario != null ? 'sem venda diária em ' + x.semDiario + ' dia(s)' : x.diferencas.length ? x.diferencas.length + ' de ' + x.conferidos + ' diferentes' : 'os ' + x.conferidos + ' batem';
      return el('tr', {class: c.ok ? '' : 'mt-st-erro'}, el('td', {class: 'l', text: C.isoBR(c.ini) + ' a ' + C.isoBR(c.fim)}),
        el('td', {text: loja ? C.reais(loja.planilha) : '—'}), el('td', {text: loja ? C.reais(loja.dias) : '—'}),
        el('td', {class: 'l', text: !loja ? '—' : !loja.completo ? 'faltam ' + loja.faltam.length + ' dia(s)' : loja.planilha === loja.dias ? 'bate' : C.reaisSinal(loja.dias - loja.planilha)}),
        el('td', {class: 'l', text: cel(c.itens.find(x => x.tipo === 'pessoas'))}), el('td', {class: 'l', text: cel(c.itens.find(x => x.tipo === 'categorias'))}));
    }));
    box.replaceChildren(el('h2', {class: 'mt-h2', text: 'Conferência: soma dos dias × planilha do período'}),
      el('p', {class: 'sub', text: 'Para cada planilha de vários dias (como a do mês inteiro), compara o total dela com a soma dos dias gravados. Vendedores e categorias só podem ser conferidos quando há a planilha de cada dia do período.'}),
      el('div', {class: 'wrap mt-wrap-p'}, el('table', {class: 'mt-tab mt-tab-p'}, el('thead', null, el('tr', null, ['Período', 'Total da planilha', 'Soma dos dias', 'Loja', 'Vendedores', 'Categorias'].map((t, i) => el('th', {class: i === 0 || i > 2 ? 'l' : '', text: t})))), tb)));
  }

  window.MetasAnalise = {renderEscala, renderEspeciais, renderSetores, avisosConferencia, renderConferencias, nomesDaEquipe};
})();
