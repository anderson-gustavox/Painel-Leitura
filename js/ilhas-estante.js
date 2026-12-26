'use strict';
// Tela "Ver ilhas": lista de ilhas e estantes, livros de cada parte, filtro por tema, alerta de livro fora do tema e ordem por autor.
// Todo texto da planilha e da internet entra por textContent (função h), nunca como HTML.
window.IlhasEstante = (() => {
  const C = IlhasCore, LISTA = '#ilhas/estante';
  let raiz = null, aberta = false, gid = null, rolagemLista = 0;

  /* ---------- montagem de elementos ---------- */
  function h(tag, at, ...filhos) {
    const e = document.createElement(tag);
    for (const k in at || {}) {
      const v = at[k];
      if (v == null || v === false) continue;
      if (k === 'clique') e.addEventListener('click', v); else if (k === 'class') e.className = v; else e.setAttribute(k, v === true ? '' : v);
    }
    e.append(...filhos.flat(9).filter(f => f != null && f !== false && f !== ''));
    return e;
  }
  const FORMA = {
    aviso: 'M12 3 2.5 20h19L12 3zm0 6v5m0 3v.01', certo: 'M5 12.5l4.5 4.5L19 7.5', novo: 'M12 5v14M5 12h14',
    ordem: 'M4 6h9M4 12h9M4 18h9M18 5v14M15 16l3 3 3-3',
    falta: 'M12 7v5l3 2M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z', volta: 'M15 5l-7 7 7 7', lapis: 'M4 20l1-4L16.5 4.5l3 3L8 19l-4 1z',
  };
  function ico(nome) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ile-ico'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', FORMA[nome]);
    s.append(p); return s;
  }
  const pl = (n, um, varios) => nf(n) + ' ' + (n === 1 ? um : varios);
  const livrosTxt = n => pl(n, 'livro', 'livros');
  const juntar = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1];
  const nomeGrupo = g => g.tipo === 'ilha' ? g.id.replace(/^ILHA/i, 'Ilha') : g.id;
  const daCoisa = g => g.tipo === 'ilha' ? 'da ilha' : g.tipo === 'estante' ? 'da estante' : 'do local';
  const endereco = id => LISTA + (id ? '/' + encodeURIComponent(id) : '');
  const tituloDe = l => l.desc || 'Título ainda não encontrado';

  // Refaz um pedaço da tela sem perder o foco: cada controle que pode ser refeito tem data-foco.
  function comFoco(fn) {
    const a = document.activeElement, k = a && raiz.contains(a) && a.dataset.foco;
    fn();
    if (k && document.activeElement !== a) focar(k);
  }
  function focar(k) {
    const n = [...raiz.querySelectorAll('[data-foco]')].find(x => x.dataset.foco === k);
    if (n) n.focus({preventScroll: true});
    return !!n;
  }

  /* ---------- janela (temas da ilha, corrigir livro) ---------- */
  let dlg = null;
  function janela(titulo, sub, corpo, acoes, voltarPara) {
    if (!dlg) {
      dlg = h('dialog', {class: 'capadlg ile-dlg', 'aria-labelledby': 'ileDlgT'});
      dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
      document.body.append(dlg);
    }
    const form = h('form', {method: 'dialog'}, h('h3', {id: 'ileDlgT', tabindex: '-1', autofocus: true}, titulo), sub && h('p', {class: 'ile-dlg-sub'}, sub), corpo, h('div', {class: 'ile-dlg-acts'}, acoes));
    dlg.replaceChildren(form);
    dlg.onclose = () => { if (voltarPara && aberta) focar(voltarPara); };
    dlg.showModal();
    return form;
  }
  // Botões de liga/desliga com todos os temas; devolve {el, lidos(), mexeu}
  function seletorTemas(marcados, primeiros) {
    const on = new Set(marcados), r = {mexeu: false, lidos: () => C.TEMAS.map(t => t.id).filter(id => on.has(id))};
    const ordem = [...C.TEMAS].sort((a, b) => primeiros.includes(b.id) - primeiros.includes(a.id));
    r.el = h('div', {class: 'ile-temas-op', role: 'group', 'aria-label': 'Temas'}, ordem.map(t => {
      const b = h('button', {type: 'button', class: 'chip' + (on.has(t.id) ? ' on' : ''), 'aria-pressed': String(on.has(t.id)), 'data-tema': t.id, clique() {
        r.mexeu = true;
        if (on.has(t.id)) on.delete(t.id); else on.add(t.id);
        b.classList.toggle('on', on.has(t.id)); b.setAttribute('aria-pressed', String(on.has(t.id)));
      }}, t.nome);
      return b;
    }));
    return r;
  }
  const cancelar = () => h('button', {type: 'button', class: 'sec', clique: () => dlg.close()}, 'Cancelar');

  function editarTemas(g) {
    const s = seletorTemas(Ilhas.temasDe(g.id), Ilhas.temasDe(g.id));
    const f = janela('Temas ' + daCoisa(g) + (g.tipo === 'ilha' ? ' ' + g.id.replace(/^ILHA\s*/i, '') : ' ' + g.id), 'Escolha um ou mais. Livro que não for de nenhum deles recebe o alerta "Fora do tema". Sem tema escolhido, nenhum livro é acusado.', s.el,
      [h('button', {type: 'submit'}, 'Salvar temas'), cancelar()], 'temas');
    f.addEventListener('submit', () => { Ilhas.definirTemas(g.id, s.lidos()); recarregar(); });
  }

  function corrigirLivro(l, foco) {
    const palpite = l.certeza === 'baixa';
    const s = seletorTemas(palpite ? [] : l.temas, [...l.temas, ...Ilhas.temasDe(gid)]);
    const autor = h('input', {type: 'text', class: 'tx', id: 'ileAutor', value: l.autor, autocomplete: 'off', placeholder: 'Ex.: Jessé Souza'});
    const f = janela('Corrigir livro', tituloDe(l), [
      h('div', {class: 'ile-campo'}, h('label', {for: 'ileAutor'}, 'Autor'), autor),
      h('p', {class: 'ile-rot'}, 'Tema do livro'),
      palpite && h('p', {class: 'ile-dlg-sub'}, 'Palpite, sem certeza: ' + juntar(l.temas.map(C.nomeTema)) + '. Marque o tema certo para confirmar.'),
      s.el,
    ], [h('button', {type: 'submit'}, 'Salvar correção'), cancelar(),
      h('button', {type: 'button', class: 'ile-link', clique() { Ilhas.corrigir(l.isbn, {temas: null, autor: null}); recarregar(); dlg.close(); }}, 'Voltar ao automático')], chaveDe(l) + ':corrigir');
    f.addEventListener('submit', () => {
      const m = {};
      if (s.mexeu) m.temas = s.lidos();
      if (autor.value.trim() !== l.autor) m.autor = autor.value.trim() || null;
      if (Object.keys(m).length) { Ilhas.corrigir(l.isbn, m); recarregar(); }
    });
    if (foco === 'autor') { autor.focus(); autor.select(); }
  }

  /* ---------- lista de ilhas e estantes ---------- */
  const lista = {busca: '', tipo: '', resumo: new Map(), rodada: 0, vaziasAbertas: new Set()};
  let L = null;

  function montarLista() {
    const inp = h('input', {type: 'search', class: 'tx', id: 'ileBuscaIlha', autocomplete: 'off', inputmode: 'search', placeholder: 'Ex.: 26 ou filosofia'});
    L = {el: h('div', {class: 'ile-lista'},
      h('div', {class: 'ile-busca'}, h('label', {for: 'ileBuscaIlha'}, 'Buscar ilha, estante ou tema'), inp),
      h('div', {class: 'chips ile-tipos', role: 'group', 'aria-label': 'Mostrar'}, [['', 'Tudo'], ['ilha', 'Ilhas'], ['estante', 'Estantes']].map(([t, n]) => h('button', {type: 'button', class: 'chip', 'data-tipo': t, clique() { lista.tipo = t; pintarLista(); }}, n))),
      h('p', {class: 'ile-conta', role: 'status'})), corpo: h('div'), inp};
    L.conta = L.el.querySelector('.ile-conta'); L.el.append(L.corpo);
    inp.addEventListener('input', () => { lista.busca = inp.value; pintarLista(); });
    inp.addEventListener('keydown', e => {
      if (e.key !== 'Enter') return;
      const a = L.corpo.querySelector('a.ile-grupo'); if (a && lista.busca.trim()) location.hash = a.getAttribute('href');
    });
  }

  // Soma os livros de cada grupo aos poucos, sem prender a tela.
  function somarGrupos() {
    const rodada = ++lista.rodada, gs = Ilhas.grupos.slice(), novo = new Map();
    const passo = () => {
      if (rodada !== lista.rodada || !aberta || gid) return;
      const ate = performance.now() + 14;
      while (gs.length && performance.now() < ate) {
        const g = gs.shift(), r = {total: 0, fora: 0};
        g.partes.forEach(p => Ilhas.livros(p.id).forEach(l => { r.total++; if (l.situacao === 'fora') r.fora++; }));
        novo.set(g.id, r);
      }
      if (gs.length) return setTimeout(passo, 0);
      lista.resumo = novo; comFoco(pintarLista);
    };
    passo();
  }

  function achaGrupos() {
    const q = C.sem(lista.busca), gs = lista.tipo ? Ilhas.grupos.filter(g => g.tipo === lista.tipo) : Ilhas.grupos;
    if (!q) return gs;
    const ps = q.split(/\s+/), so = /^\d+$/.test(q);
    const nota = g => {
      const t = C.sem(g.id + ' ' + g.partes.map(p => p.nome).join(' ') + ' ' + Ilhas.temasDe(g.id).map(C.nomeTema).join(' '));
      if (so && g.num === +q) return g.tipo === 'ilha' ? 0 : 1;
      return ps.every(p => t.includes(p)) ? 2 : 9;
    };
    return gs.map((g, i) => ({g, i, n: nota(g)})).filter(x => x.n < 9).sort((a, b) => a.n - b.n || a.i - b.i).map(x => x.g);
  }

  function cartaoGrupo(g) {
    const r = lista.resumo.get(g.id) || {total: 0, fora: 0}, ts = Ilhas.temasDe(g.id);
    const placa = g.tipo === 'ilha' && isFinite(g.num);
    return h('li', null, h('a', {class: 'ile-grupo' + (r.fora ? ' fora' : '') + (r.total ? '' : ' vazio'), href: endereco(g.id), 'data-foco': 'g:' + g.id},
      placa ? h('span', {class: 'ile-placa'}, h('small', null, 'Ilha '), String(g.num)) : h('span', {class: 'ile-nome'}, nomeGrupo(g)),
      h('span', {class: 'ile-grupo-t'},
        h('span', {class: 'ile-qtd'}, r.total ? livrosTxt(r.total) : 'Sem livros'),
        h('span', {class: 'ile-ts'}, ts.length ? juntar(ts.map(C.nomeTema)) : 'Sem tema definido'),
        r.fora > 0 && h('span', {class: 'ile-selo'}, ico('aviso'), r.fora + ' fora do tema'))));
  }

  function pintarLista() {
    const achados = achaGrupos(), q = lista.busca.trim(), tem = g => (lista.resumo.get(g.id) || {}).total > 0;
    L.el.querySelectorAll('[data-tipo]').forEach(b => { const on = b.dataset.tipo === lista.tipo; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    if (!lista.resumo.size) { L.conta.textContent = 'Contando os livros…'; L.corpo.replaceChildren(); return; }
    if (q) {
      L.conta.textContent = achados.length ? pl(achados.length, 'lugar encontrado', 'lugares encontrados') : '';
      L.corpo.replaceChildren(achados.length ? h('ul', {class: 'ile-grupos'}, achados.map(cartaoGrupo))
        : h('div', {class: 'ile-vazio'}, h('p', null, 'Nenhuma ilha, estante ou tema com "' + q + '".'), h('button', {type: 'button', class: 'sec', clique() { L.inp.value = lista.busca = lista.tipo = ''; pintarLista(); L.inp.focus(); }}, 'Mostrar todas')));
      return;
    }
    const cheias = achados.filter(tem), fora = cheias.filter(g => lista.resumo.get(g.id).fora);
    L.conta.textContent = cheias.length + ' de ' + pl(achados.length, 'lugar com livros', 'lugares com livros') + (fora.length ? '. ' + pl(fora.length, 'tem', 'têm') + ' livro fora do tema.' : '.');
    L.corpo.replaceChildren(...[['ilha', 'Ilhas'], ['estante', 'Estantes'], ['outro', 'Outros lugares']].map(([tipo, nome]) => {
      const gs = achados.filter(g => g.tipo === tipo), com = gs.filter(tem), sem = gs.filter(g => !tem(g));
      if (!gs.length) return '';
      const det = sem.length && h('details', {class: 'ile-vazias', open: lista.vaziasAbertas.has(tipo)}, h('summary', {'data-foco': 'v:' + tipo}, pl(sem.length, 'sem livros', 'sem livros')), h('ul', {class: 'ile-grupos'}, sem.map(cartaoGrupo)));
      if (det) det.addEventListener('toggle', () => { if (det.open) lista.vaziasAbertas.add(tipo); else lista.vaziasAbertas.delete(tipo); });
      return h('section', {class: 'ile-sec'}, h('h2', null, nome), com.length ? h('ul', {class: 'ile-grupos'}, com.map(cartaoGrupo)) : h('p', {class: 'ile-nota'}, 'Nenhuma tem livro ainda.'), det);
    }).filter(Boolean));
  }

  /* ---------- uma ilha aberta ---------- */
  const f = {local: '', temas: [], busca: '', so: '', outros: false, movTodos: new Set()};
  let modo = 'livros'; // ou 'ordem'
  let V = null, dados = null, cartoes = new Map();
  const chaveDe = l => l.loc + '|' + l.isbn;
  const grupoAberto = () => Ilhas.grupos.find(g => g.id === gid);

  function montarGrupo(g) {
    cartoes = new Map();
    const comOrdem = g.partes.filter(p => C.temOrdem(p.nome));
    if (!comOrdem.length) modo = 'livros';
    Object.assign(f, {local: '', temas: [], busca: '', so: '', outros: false, movTodos: new Set()});
    const inp = h('input', {type: 'search', class: 'tx', id: 'ileBusca', autocomplete: 'off', placeholder: 'Título, autor ou ISBN'});
    inp.addEventListener('input', debounce(() => { f.busca = inp.value; pintar(); }, 120));
    const bt = (m, nome) => h('button', {type: 'button', 'data-modo': m, clique() { modo = m; if (m === 'ordem' && f.local && !comOrdem.some(p => p.id === f.local)) f.local = ''; recarregar(); }}, nome);
    V = {
      inp, titulo: h('h2', {class: 'ile-h', tabindex: '-1'}, nomeGrupo(g)), temas: h('div', {class: 'ile-tema-ilha'}), resumo: h('p', {class: 'ile-resumo'}),
      busca: h('span', {class: 'ile-buscando', role: 'status'}), alerta: h('div', {class: 'ile-alertas'}), fecho: h('div'), neutro: h('div'), modos: h('div', {class: 'modo ile-modo', role: 'group', 'aria-label': 'O que mostrar'}, bt('livros', 'Ver livros'), bt('ordem', 'Ordem alfabética')),
      autor: h('div', {class: 'ile-autor'}), filtros: h('div', {class: 'ile-filtros', role: 'group', 'aria-label': 'Filtrar por tema'}), situ: h('div', {class: 'ile-situ', role: 'group', 'aria-label': 'Filtrar por leitura'}), mostra: h('p', {class: 'ile-mostra', role: 'status'}),
      local: h('div', {class: 'ile-local', role: 'group', 'aria-label': 'Filtrar por local'}), partes: h('div'),
    };
    V.porParte = new Map(g.partes.map(p => {
      const x = {conta: h('span', {class: 'ile-parte-n'}), mov: h('div'), vazio: h('div'), ol: h('ol', {class: 'ile-livros'}), semT: h('h4', {class: 'ile-sem-t'}), sem: h('ol', {class: 'ile-livros'})};
      x.el = h('section', {class: 'ile-parte', 'aria-label': p.rotulo},
        h('div', {class: 'ile-parte-cab'}, h('h3', null, p.rotulo, p.parte === 'saia' && h('small', null, 'estante na lateral da ilha')), x.conta, h('button', {type: 'button', class: 'sec ile-ler', 'aria-label': 'Ler livros aqui: ' + p.nome.trim(), clique: () => lerAqui(p.id)}, 'Ler livros aqui')),
        x.mov, x.vazio, x.ol, x.semT, x.sem);
      return [p.id, x];
    }));
    V.partes.append(...[...V.porParte.values()].map(x => x.el));
    V.modos.hidden = !comOrdem.length;
    raiz.replaceChildren(h('div', {class: 'ile-ilha'},
      h('a', {class: 'ile-volta', href: LISTA}, ico('volta'), 'Todas as ilhas e estantes'),
      h('div', {class: 'ile-cab'}, V.titulo, V.temas), V.resumo, V.alerta, V.fecho,
      h('div', {class: 'card ile-ctrl'},
        h('div', {class: 'ile-ctrl-l'}, h('div', {class: 'ile-busca'}, h('label', {for: 'ileBusca'}, 'Buscar livro ' + daCoisa(g).replace(/^d/, 'n')), inp), V.modos), V.autor, V.local, V.filtros, V.situ, V.mostra),
      V.neutro,
      V.partes));
    IlhasExtras.fechamento(V.fecho, g.id);
  }
  function lerAqui(locId) { Ilhas.escolher(locId); location.hash = '#ilhas'; }

  // Lê os dados de novo e redesenha só os cartões que mudaram, sem deixar a página pular.
  function recarregar() {
    clearTimeout(espera); espera = 0;
    if (!aberta) return;
    if (!gid) return somarGrupos();
    const g = grupoAberto();
    if (!g || !V) return;
    dados = g.partes.map(p => {
      if (modo !== 'ordem' || !C.temOrdem(p.nome)) return {p, livros: Ilhas.livros(p.id)};
      const o = Ilhas.organizar(p.id);
      return {p, livros: o.ordem, mover: o.mover, leu: o.ordem.some(l => l.vezes)};
    });
    pintar();
  }
  let espera = 0;
  const depois = ms => { if (!espera) espera = setTimeout(recarregar, ms); };

  function pintar() {
    if (!dados || !V) return;
    // referência para a página não pular: o cartão com foco, se estiver à vista, ou o primeiro cartão visível
    const y = li => li.getBoundingClientRect(), comF = document.activeElement.closest('.ile-livro');
    const topo = V.partes.getBoundingClientRect().top < 0 && (comF && y(comF).bottom > 80 && y(comF).top < innerHeight ? comF : [...V.partes.querySelectorAll('.ile-livro')].find(li => y(li).bottom > 80));
    const antes = topo && y(topo).top;
    comFoco(desenharGrupo);
    if (topo && topo.isConnected) { const d = y(topo).top - antes; if (Math.abs(d) > 1) scrollBy({top: d, behavior: 'instant'}); }
  }

  function desenharGrupo() {
    const g = grupoAberto(), ti = Ilhas.temasDe(g.id), todos = dados.flatMap(d => d.livros);
    // partes à vista: a escolhida no filtro Local; em ordem alfabética, só saia e estantes
    const ordemOn = modo === 'ordem', cabe = p => !ordemOn || C.temOrdem(p.nome), aVista = p => cabe(p) && (!f.local || f.local === p.id);
    const perto = new Set(dados.filter(d => aVista(d.p)).map(d => d.p.id));
    const n = fn => todos.filter(l => perto.has(l.loc) && fn(l)).length, fora = n(l => l.situacao === 'fora'), indef = n(l => l.situacao === 'indef' && !l.buscando), busc = n(l => l.buscando);
    const nLidos = n(l => l.vezes > 0), nFalta = n(l => !l.vezes);
    if (f.so && !{fora, indef, lidos: nLidos, falta: nFalta}[f.so]) f.so = '';
    const q = C.sem(f.busca), bate = l => !q || C.sem(l.desc + ' ' + l.autor + ' ' + l.isbn).includes(q) || (/^[\d\s-]+$/.test(q) && l.isbn.includes(q.replace(/\D/g, '') || '?'));
    const semLocal = l => bate(l) && (!f.so || (f.so === 'lidos' ? l.vezes > 0 : f.so === 'falta' ? !l.vezes : l.situacao === f.so && !(f.so === 'indef' && l.buscando))), base = l => perto.has(l.loc) && semLocal(l);

    // temas da ilha
    V.temas.replaceChildren(h('p', null, ti.length ? [h('span', {class: 'ile-rot2'}, ti.length > 1 ? 'Temas ' : 'Tema '), h('b', null, juntar(ti.map(C.nomeTema)))] : 'Sem tema definido: nenhum livro é acusado de estar fora do lugar.'),
      h('button', {type: 'button', class: 'sec', 'data-foco': 'temas', clique: () => editarTemas(g)}, ico('lapis'), ti.length ? 'Editar temas' : 'Definir temas'));

    // resumo
    const nt = o => todos.filter(l => l.origem === o).length, lidos = nt('lido'), novos = nt('novo'), falta = nt('planilha');
    V.resumo.replaceChildren(h('b', null, livrosTxt(todos.length)), todos.length ? ': ' + juntar([lidos && pl(lidos, 'lido agora', 'lidos agora'), novos && pl(novos, 'novo', 'novos'), falta && pl(falta, 'ainda não lido', 'ainda não lidos')].filter(Boolean)) + '. ' : '', V.busca);
    const tb = busc ? 'Buscando o tema de ' + livrosTxt(busc) + '…' : ''; if (V.busca.textContent !== tb) V.busca.textContent = tb;

    // alertas
    const so = (id, txt) => h('button', {type: 'button', class: 'sec', 'data-foco': 'so:' + id, 'aria-pressed': String(f.so === id), clique() { f.so = f.so === id ? '' : id; pintar(); }}, f.so === id ? 'Mostrar todos' : txt);
    V.alerta.replaceChildren(...[
      fora && h('div', {class: 'ile-alerta'}, ico('aviso'), h('strong', null, livrosTxt(fora) + ' fora do tema'), so('fora', fora > 1 ? 'Ver só eles' : 'Ver só ele')),
    ].filter(Boolean));
    V.neutro.replaceChildren(...[
      indef && ti.length && h('div', {class: 'ile-neutro'}, h('span', null, livrosTxt(indef) + ' com tema para conferir'), so('indef', 'Ver'), h('button', {type: 'button', class: 'ile-link', 'data-foco': 'denovo', clique: () => { Ilhas.consultarGrupo(gid); recarregar(); }}, 'Buscar de novo')),
    ].filter(Boolean));

    // modo e autor
    V.modos.querySelectorAll('button').forEach(b => { const on = b.dataset.modo === modo; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
    V.autor.hidden = modo !== 'ordem';
    if (modo === 'ordem') {
      const op = (v, txt) => h('button', {type: 'button', class: 'chip' + (Ilhas.modoAutor === v ? ' on' : ''), 'aria-pressed': String(Ilhas.modoAutor === v), 'data-foco': 'autor:' + v, clique() { Ilhas.definirModoAutor(v); recarregar(); }}, txt);
      V.autor.replaceChildren(h('span', {class: 'ile-rot'}, 'Três primeiras letras do'), h('div', {class: 'chips', role: 'group', 'aria-label': 'Ordenar pelo'}, op('sobrenome', 'Sobrenome'), op('nome', 'Primeiro nome')), h('span', {class: 'ile-nota'}, Ilhas.modoAutor === 'nome' ? 'Jessé Souza fica em JES.' : 'Jessé Souza fica em SOU.'));
    }

    // filtro por local: mostra só a parte escolhida
    const fila = (nome, itens) => [h('span', {class: 'ile-rot'}, nome), h('div', {class: 'chips'}, itens)];
    const opcao = (foco, on, txt, conta, clique, rot) => h('button', {type: 'button', class: 'chip' + (on ? ' on' : ''), 'aria-pressed': String(on), 'data-foco': foco, 'aria-label': rot, clique}, txt, h('b', null, String(conta)));
    const nLocal = d => C.filtrarTemas(d.livros.filter(semLocal), f.temas).length, partes = dados.filter(d => cabe(d.p));
    V.local.hidden = partes.length < 2;
    V.local.replaceChildren(...fila(g.tipo === 'estante' ? 'Prateleira' : 'Local', [
      opcao('local:', !f.local, g.tipo === 'estante' ? 'Todas' : 'Tudo', partes.reduce((s, d) => s + nLocal(d), 0), () => { f.local = ''; pintar(); }),
      ...partes.map(d => { const letra = g.tipo === 'estante' && d.p.parte, c = nLocal(d), x = opcao('local:' + d.p.id, f.local === d.p.id, letra || d.p.rotulo, c, () => { f.local = f.local === d.p.id ? '' : d.p.id; pintar(); }, letra ? d.p.rotulo + ', ' + livrosTxt(c) : null); x.dataset.parte = d.p.id; return x; })]));

    // filtro por leitura
    V.situ.hidden = !(nLidos && nFalta) && f.so !== 'lidos' && f.so !== 'falta';
    V.situ.replaceChildren(...fila('Leitura', [['lidos', 'Já lidos', nLidos], ['falta', 'Ainda não lidos', nFalta]].map(([id, t, c]) => opcao('situ:' + id, f.so === id, t, c, () => { f.so = f.so === id ? '' : id; pintar(); }))));

    // filtro por tema: os da ilha primeiro, depois os outros que apareceram
    const total = {}, agora = {};
    todos.forEach(l => { const b = base(l); (l.temas || []).forEach(t => { total[t] = (total[t] || 0) + 1; if (b) agora[t] = (agora[t] || 0) + 1; }); });
    f.temas = f.temas.filter(t => total[t] || ti.includes(t));
    const outros = Object.keys(total).filter(t => !ti.includes(t)).sort((a, b) => total[b] - total[a] || C.nomeTema(a).localeCompare(C.nomeTema(b), 'pt-BR'));
    const chip = t => h('button', {type: 'button', class: 'chip' + (f.temas.includes(t) ? ' on' : ''), 'aria-pressed': String(f.temas.includes(t)), 'data-tema': t, 'data-foco': 'tema:' + t, clique() { f.temas = f.temas.includes(t) ? f.temas.filter(x => x !== t) : [...f.temas, t]; pintar(); }}, C.nomeTema(t), h('b', null, String(agora[t] || 0)));
    const MAX = ti.length ? 2 : 5, corta = outros.length > MAX + 1 && !f.outros, vis = corta ? outros.filter((t, i) => i < MAX || f.temas.includes(t)) : outros;
    V.filtros.hidden = !todos.length;
    V.filtros.replaceChildren(h('span', {class: 'ile-rot'}, 'Tema'), h('div', {class: 'chips'}, ti.map(chip), ti.length && outros.length ? h('span', {class: 'ile-div', 'aria-hidden': 'true'}) : '', vis.map(chip),
      outros.length > MAX + 1 && h('button', {type: 'button', class: 'ile-link', 'data-foco': 'outros', 'aria-expanded': String(!corta), clique() { f.outros = !f.outros; pintar(); }}, corta ? 'Outros ' + (outros.length - vis.length) + ' temas' : 'Menos temas')));

    // livros das partes
    const filtrando = !!(f.local || f.temas.length || q || f.so), limpar = (foco) => h('button', {type: 'button', class: 'ile-link', 'data-foco': foco, clique: limparFiltros}, 'Limpar filtros');
    const onde = new Map(); todos.forEach(l => onde.set(l.isbn, [...(onde.get(l.isbn) || []), l.loc]));
    const rotulo = Object.fromEntries(dados.map(d => [d.p.id, d.p.rotulo])), vivos = new Set();
    let mostrados = 0;
    dados.forEach(d => {
      const x = V.porParte.get(d.p.id), ordem = ordemOn;
      x.el.hidden = !perto.has(d.p.id);
      if (x.el.hidden) return;
      d.livros.forEach((l, i) => { l.pos = ordem && l.chave ? i + 1 : 0; });
      const ver = C.filtrarTemas(d.livros.filter(base), f.temas), nf2 = d.livros.filter(l => l.situacao === 'fora').length;
      mostrados += ver.length;
      const cs = ver.map(l => { const k = chaveDe(l); vivos.add(k); return [l, cartao(l, ti, C.temOrdem(d.p.nome), onde.get(l.isbn).filter(o => o !== l.loc).map(o => rotulo[o]))]; });
      const com = ordem ? cs.filter(c => c[0].chave) : cs, sem = ordem ? cs.filter(c => !c[0].chave) : [];
      alinhar(x.ol, com.map(c => c[1])); alinhar(x.sem, sem.map(c => c[1]));
      x.ol.hidden = !com.length; x.sem.hidden = x.semT.hidden = !sem.length;
      x.semT.textContent = 'Sem autor (' + sem.length + '): informe o autor para entrar na ordem';
      x.conta.replaceChildren(filtrando && ver.length !== d.livros.length ? ver.length + ' de ' + livrosTxt(d.livros.length) : livrosTxt(d.livros.length), nf2 ? h('span', {class: 'ile-selo'}, ico('aviso'), nf2 + ' fora do tema') : '');
      x.vazio.replaceChildren(...(!d.livros.length ? [h('div', {class: 'ile-vazio'}, h('p', null, 'Nenhum livro localizado aqui ainda. Leia os livros desta parte para montar a relação.'), h('button', {type: 'button', clique: () => lerAqui(d.p.id)}, 'Ler livros aqui'))]
        : !ver.length ? [h('p', {class: 'ile-vazio ile-vazio-f'}, 'Nenhum livro desta parte com esse filtro. ', limpar('limpar:' + d.p.id))] : []));
      x.el.querySelector('.ile-ler').hidden = !d.livros.length;
      x.mov.replaceChildren(...(ordem && d.livros.length ? [mudancas(d)] : []));
    });
    const txt = filtrando ? 'Mostrando ' + mostrados + ' de ' + livrosTxt(todos.length) + (f.temas.length ? ' de ' + juntar(f.temas.map(C.nomeTema)) : '') + '. ' : '';
    V.mostra.replaceChildren(txt, filtrando ? limpar('limpar') : '');
    V.mostra.hidden = !filtrando;
  }
  function limparFiltros() { Object.assign(f, {local: '', temas: [], busca: '', so: ''}); V.inp.value = ''; pintar(); if (document.activeElement === document.body) V.inp.focus({preventScroll: true}); }

  // Deixa em ol exatamente estes nós, nesta ordem, mexendo o mínimo.
  function alinhar(ol, nos) {
    const quer = new Set(nos);
    [...ol.children].forEach(c => { if (!quer.has(c)) c.remove(); });
    let ref = ol.firstChild;
    nos.forEach(x => { if (x === ref) ref = ref.nextSibling; else ol.insertBefore(x, ref); });
  }

  const etiqueta = l => h('span', {class: 'ile-etq' + (l.chave ? '' : ' sem'), title: l.chave ? 'Etiqueta do autor' : 'Sem autor'}, l.chave || '?');

  /* mudanças sugeridas: usa a ordem em que os livros foram lidos */
  function mudancas(d) {
    if (!d.leu) return h('div', {class: 'ile-mov'}, h('p', null, 'Leia os livros desta estante na ordem em que estão, da esquerda para a direita. Depois, a lista do que mudar de lugar aparece aqui.'));
    if (!d.mover.length) return h('div', {class: 'ile-mov ok'}, h('p', null, ico('certo'), 'Os livros lidos com autor já estão em ordem.'));
    const MAX = 8, tudo = f.movTodos.has(d.p.id), m = tudo ? d.mover : d.mover.slice(0, MAX), alvo = l => [etiqueta(l), ' ', h('b', null, tituloDe(l))];
    return h('div', {class: 'ile-mov'}, h('h4', null, 'Mova ' + (d.mover.length === 1 ? 'este livro' : 'estes ' + livrosTxt(d.mover.length))),
      h('p', {class: 'ile-nota'}, 'Siga a lista de cima para baixo. A conta usa a ordem em que os livros foram lidos.'),
      h('ol', null, m.map(x => h('li', null, h('span', null, 'Pegue ', alvo(x.livro)), h('span', {class: 'ile-para'}, x.depoisDe ? ['e coloque depois de ', alvo(x.depoisDe)] : 'e coloque em primeiro lugar')))),
      d.mover.length > MAX && h('button', {type: 'button', class: 'ile-link', 'data-foco': 'mov:' + d.p.id, clique() { if (tudo) f.movTodos.delete(d.p.id); else f.movTodos.add(d.p.id); pintar(); }}, tudo ? 'Mostrar só os primeiros' : 'Ver todos os ' + d.mover.length));
  }

  /* cartão do livro */
  const SIT = {lido: ['certo', 'Lido agora'], novo: ['novo', 'Novo: não estava na planilha'], planilha: ['falta', 'Ainda não lido']};
  function cartao(l, ti, comEtq, tambem) {
    const k = chaveDe(l);
    let c = cartoes.get(k);
    if (!c) {
      c = {li: h('li', {class: 'ile-livro'}), capa: h('div', {class: 'ile-capa busca'}), l};
      cartoes.set(k, c); quandoVisivel(c.li, () => porCapa(c));
    }
    c.l = l;
    const sig = JSON.stringify([l.desc, l.autor, l.temas, l.certeza, l.situacao, l.cabe, l.origem, l.vezes, l.buscando, l.chave, l.pos, tambem, ti]);
    if (sig === c.sig) return c.li;
    c.sig = sig;
    const fora = l.situacao === 'fora', palpite = l.certeza === 'baixa', nomes = l.temas.map(C.nomeTema), tit = tituloDe(l), [ic, st] = SIT[l.origem];
    c.li.className = 'ile-livro' + (fora ? ' fora' : '');
    c.li.dataset.sit = l.situacao; c.li.dataset.isbn = l.isbn;
    c.li.replaceChildren(...[
      fora && h('p', {class: 'ile-fora'}, ico('aviso'), h('span', null, h('strong', null, 'Fora do tema'), ': é de ' + juntar(nomes) + '. ' + IlhasExtras.textoSugestao(l.isbn, l.loc))),
      h('div', {class: 'ile-lombada'}, c.capa, comEtq && etiqueta(l)),
      h('div', {class: 'ile-corpo'},
        h('h4', null, l.pos ? h('span', {class: 'ile-pos'}, l.pos + 'º ') : '', tit),
        l.autor ? h('p', {class: 'ile-quem'}, l.autor) : l.buscando ? h('p', {class: 'ile-quem'}, 'Buscando autor…') : h('button', {type: 'button', class: 'ile-link', 'data-foco': k + ':autor', 'aria-label': 'Informar autor de ' + tit, clique: () => corrigirLivro(c.l, 'autor')}, 'Informar autor'),
        l.temas.length ? h('ul', {class: 'ile-tags', 'aria-label': palpite ? 'Tema provável' : 'Temas'}, l.temas.map(t => h('li', {class: ti.includes(t) ? 'da' : ''}, C.nomeTema(t) + (palpite ? '?' : ''))))
          : null,
        l.buscando ? !l.temas.length && h('p', {class: 'ile-nota ile-pulsa'}, 'Buscando tema…') : (l.situacao === 'indef' || !l.temas.length) && h('p', {class: 'ile-nota'}, l.cabe ? 'Confira se é ' + juntar(ti.map(C.nomeTema)) : 'Tema não identificado'),
        h('p', {class: 'ile-isbn'}, 'ISBN ' + l.isbn),
        h('p', {class: 'ile-sit ' + l.origem}, ico(ic), st, l.vezes > 1 && h('b', null, 'Lido ' + l.vezes + ' vezes')),
        tambem.length > 0 && h('p', {class: 'ile-nota'}, 'Também em: ' + juntar(tambem))),
      h('button', {type: 'button', class: 'sec ile-corrigir', 'data-foco': k + ':corrigir', 'aria-label': 'Corrigir tema ou autor de ' + tit, clique: () => corrigirLivro(c.l)}, 'Corrigir'),
    ].filter(Boolean));
    const b = c.capa.querySelector('button'); if (b) b.setAttribute('aria-label', 'Ver a capa de ' + tit);
    return c.li;
  }
  function porCapa(c) {
    const cod = isbnLimpo(c.l.isbn), semCapa = () => { c.capa.classList.remove('busca'); c.capa.replaceChildren(h('span', {class: 'ile-semcapa'}, 'Sem capa')); };
    if (!cod) return semCapa();
    Livros.capa(cod).then(url => {
      if (!url) return semCapa();
      const img = h('img', {alt: '', referrerpolicy: 'no-referrer', src: url}); img.onerror = semCapa;
      c.capa.classList.remove('busca');
      c.capa.replaceChildren(h('button', {type: 'button', 'data-foco': chaveDe(c.l) + ':capa', 'aria-label': 'Ver a capa de ' + tituloDe(c.l), clique() {
        const l = c.l, p = Ilhas.local(l.loc);
        abrirCapa(url, tituloDe(l), [['Autor', l.autor || 'Não informado'], ['Tema', l.temas.length ? juntar(l.temas.map(C.nomeTema)) + (l.certeza === 'baixa' ? ' (palpite)' : '') : 'Não identificado'],
          ...(l.situacao === 'fora' ? [['Alerta', 'Fora do tema']] : []), ['ISBN', l.isbn], ['Lugar', p ? nomeGrupo(p.grupo) + ', ' + p.parte.rotulo : ''], ['Situação', SIT[l.origem][1]]]);
      }}, img));
    });
  }

  /* ---------- entrada e saída ---------- */
  const medirTopo = () => { const t = document.querySelector('header.top'); if (t && raiz) raiz.style.setProperty('--ile-topo', t.offsetHeight + 'px'); };
  addEventListener('resize', () => { if (aberta) medirTopo(); });

  return {
    montar(el) {
      raiz = h('div', {class: 'ile'}); el.replaceChildren(raiz); montarLista();
      Ilhas.aoMudar(m => { if (!aberta || m === 'erro' || m === 'atual') return; if (m === 'livros') depois(gid ? 450 : 1500); else depois(0); });
    },
    abrir(id) {
      id = id || '';
      const reabriu = !aberta, mudou = id !== gid;
      if (!mudou && !reabriu) { medirTopo(); if (!id || V) return depois(0); }
      if (mudou && gid === '' && aberta) rolagemLista = scrollY;
      aberta = true; medirTopo();
      const veioDe = gid; gid = id;
      if (!id) {
        V = dados = null; cartoes = new Map();
        raiz.replaceChildren(L.el); pintarLista(); somarGrupos();
        if (mudou && veioDe !== null) { scrollTo({top: rolagemLista, behavior: 'instant'}); focar('g:' + veioDe); }
        return;
      }
      const g = grupoAberto();
      if (!g) {
        V = dados = null;
        raiz.replaceChildren(h('div', {class: 'ile-vazio'}, h('p', null, 'Não achei "' + id + '" na planilha de localizações.'), h('a', {href: LISTA, class: 'ile-volta'}, 'Ver todas as ilhas e estantes')));
        return;
      }
      if (mudou || !V) { montarGrupo(g); scrollTo({top: 0, behavior: 'instant'}); if (veioDe !== null) V.titulo.focus({preventScroll: true}); }
      Ilhas.consultarGrupo(id); recarregar();
    },
    sair() {
      if (!aberta) return;
      aberta = false; clearTimeout(espera); espera = 0; lista.rodada++;
      if (dlg && dlg.open) dlg.close();
    },
  };
})();
