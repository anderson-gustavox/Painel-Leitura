'use strict';
// Ilhas e estantes: ajudas do dia a dia. Cada função desenha dentro do elemento recebido e se atualiza sozinha:
//   IlhasExtras.botaoBusca(el)          botão "Onde está este livro?" (abre a busca, com câmera)
//   IlhasExtras.andamento(el, {recolhido}) lugares já começados, para continuar de onde parou; recolhido = uma linha que abre
//   IlhasExtras.fechamento(el, id)      o que falta e o que sobrou; id = grupo ('ILHA 26') ou localização
//   IlhasExtras.textoSugestao(isbn, loc) 'Leve para FILOSOFIA 142 a 144 ou Ilha 26.' ou ''
// Todo texto da planilha e da internet entra por textContent. Testes: python tests/ilhas_extras.py
window.IlhasExtras = (() => {
  const C = IlhasCore;

  /* ---------- montagem ---------- */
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
    lupa: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.500L20 20', camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 9.500a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
    x: 'M6 6l12 12M18 6L6 18', seta: 'M9 5l7 7-7 7', certo: 'M5 12.500l4.5 4.500L19 7.5',
  };
  function ico(nome) {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ilx-ico'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', FORMA[nome]);
    s.append(p); return s;
  }
  const pl = (n, um, varios) => nf(n) + ' ' + (n === 1 ? um : varios);
  const ou = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' ou ' + a[a.length - 1];
  const nomeGrupo = g => g.tipo === 'ilha' ? g.id.replace(/^ILHA/i, 'Ilha') : g.titulo;
  const nomeLugar = x => x.grupo.nums.length > 1 ? x.parte.nome.trim() : x.parte.rotulo === x.grupo.id ? x.grupo.id : nomeGrupo(x.grupo) + ' · ' + x.parte.rotulo;
  const nomeLoc = id => { const p = Ilhas.local(id); return p ? nomeLugar(p) : ''; };
  const endereco = x => '#ilhas/estante/' + encodeURIComponent(x.grupo.id) + (x.parte ? '@p' + x.parte.id : x.num && x.grupo.nums.length > 1 ? '@' + x.num : '');
  function quando(t) {
    const d = new Date(t), hj = new Date(), dia = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const n = Math.round((dia(hj) - dia(d)) / 864e5), hora = d.toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'});
    return (n === 0 ? 'hoje' : n === 1 ? 'ontem' : d.toLocaleDateString('pt-BR', {day: '2-digit', month: '2-digit', year: d.getFullYear() === hj.getFullYear() ? undefined : 'numeric'})) + ', ' + hora;
  }
  function irLer(loc) { Ilhas.escolher(loc); location.hash = '#ilhas'; }

  /* ---------- atualização: só redesenha se algo mudou, sem perder o foco ---------- */
  const vivos = new Map(); // el -> {pintar, suja, esteve}
  const visivel = el => el.getClientRects().length > 0;
  const obs = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { const v = vivos.get(e.target); if (e.isIntersecting && v && v.suja) redesenhar(e.target, v); })) : null;
  function redesenhar(el, v) {
    v.suja = false;
    const foco = el.contains(document.activeElement) && document.activeElement.dataset.foco;
    v.pintar();
    if (foco && !el.contains(document.activeElement)) { const n = [...el.querySelectorAll('[data-foco]')].find(x => x.dataset.foco === foco); if (n) n.focus({preventScroll: true}); }
  }
  function ligar(el, pintar) {
    const v = {pintar, suja: false, esteve: el.isConnected}; vivos.set(el, v);
    if (obs) obs.observe(el);
    pintar();
  }
  function soltar(el) { vivos.delete(el); if (obs) obs.unobserve(el); }
  let espera = 0;
  Ilhas.aoMudar(m => {
    if (m === 'erro' || espera) return;
    espera = setTimeout(() => {
      espera = 0;
      vivos.forEach((v, el) => {
        if (!el.isConnected) { if (v.esteve) soltar(el); return; }
        v.esteve = true;
        if (obs && !visivel(el)) v.suja = true; else redesenhar(el, v); // escondido: espera aparecer, para não pesar durante a leitura
      });
    }, 120);
  });

  /* ---------- livro ---------- */
  const titulo = l => l.desc || (l.buscando ? 'Procurando o título…' : 'Título não encontrado');
  const codigo = l => (C.isbnValido(l.isbn) ? 'ISBN ' : 'Código ') + l.isbn;
  function capa(l) {
    const c = h('div', {class: 'ilx-capa'});
    if (C.isbnValido(l.isbn)) quandoVisivel(c, e => miniCapa(e, l.isbn, titulo(l), () => [['ISBN', l.isbn], ['Autor', l.autor || 'não encontrado']])); else c.textContent = '—';
    return c;
  }
  function textoSugestao(isbn, locId) {
    const s = Ilhas.sugerirLugar(isbn, locId), ns = s.lugares.slice(0, 2).map(x => x.nome);
    return ns.length ? (s.certo ? 'Leve para ' : 'Talvez combine com ') + ou(ns) + '.' + (s.juvenil ? ' Se for juvenil, o lugar é Juvenil.' : '') : '';
  }

  /* ---------- onde está este livro? ---------- */
  const MAX = 20;
  let B = null; // {dlg, inp, res, conta, cam, leitor}
  function resultado(l) {
    const lug = l.lugares.map(x => h('li', null, h('a', {href: endereco(x), class: 'ilx-lugar', 'data-foco': l.isbn + x.loc, clique: () => B.dlg.close()},
      h('span', null, h('b', null, nomeLugar(x)), h('small', null, [x.lido ? 'Lido aqui ' + quando(x.lido) : '', x.naPlanilha ? 'Consta na planilha' + (x.data ? ', ' + x.data.slice(0, 10) : '') : 'Não consta na planilha'].filter(Boolean).join('. '))), ico('seta'))));
    const sug = !lug.length && textoSugestao(l.isbn, '');
    return h('li', {class: 'ilx-achado', 'data-isbn': l.isbn}, capa(l), h('div', {class: 'ilx-txt'}, h('h3', null, titulo(l)), h('p', {class: 'ilx-nota'}, [l.autor, codigo(l)].filter(Boolean).join(' · ')),
      lug.length ? h('ul', {class: 'ilx-lugares'}, lug) : h('div', {class: 'ilx-semlugar'}, h('b', null, 'Não consta em nenhuma ilha ou estante'), h('p', null, sug || (l.buscando ? 'Procurando o tema para sugerir um lugar…' : 'Não consegui sugerir um lugar pelo tema.')))));
  }
  function pesquisar() {
    const q = B.inp.value.trim(), isbn = C.isbnValido(q);
    let r = {total: 0, livros: []};
    if (isbn) { Ilhas.buscar(isbn, true); r = {total: 1, livros: [Ilhas.ondeEsta(isbn)]}; } else if (q.length > 1) r = Ilhas.procurar(q, MAX);
    const sig = JSON.stringify([q, r.total, r.livros.map(l => [l.isbn, l.desc, l.autor, l.buscando, l.temas, l.lugares.map(x => [x.loc, x.lido, x.naPlanilha, x.data])])]);
    if (sig === B.sig) return;
    B.sig = sig;
    B.conta.textContent = q.length < 2 ? '' : !r.total ? 'Nenhum livro com "' + q + '".' : isbn ? (r.livros[0].lugares.length ? pl(r.livros[0].lugares.length, 'lugar', 'lugares') : 'Fora da planilha') : r.total > MAX ? 'Mostrando ' + MAX + ' de ' + nf(r.total) + '. Digite mais uma palavra.' : pl(r.total, 'livro encontrado', 'livros encontrados');
    B.res.replaceChildren(...(r.livros.length ? [h('ul', {class: 'ilx-achados'}, r.livros.map(resultado))]
      : [h('p', {class: 'ilx-nota'}, q.length < 2 ? 'Digite parte do título, o autor ou o ISBN, ou passe o livro na câmera.' : 'Confira a escrita ou tente só uma palavra do título. A planilha não traz o autor: por ele, só aparecem livros que o app já consultou.')]));
  }
  function camera(on) {
    B.area.hidden = !on; B.btCam.setAttribute('aria-pressed', String(on)); B.btCam.lastChild.textContent = on ? 'Parar câmera' : 'Ler com a câmera';
    if (!on) { if (B.leitor) B.leitor.parar(); return; }
    if (!B.leitor) B.leitor = IlhasLeitor.criar({video: B.video,
      aoLer(isbn) { if (!B.dlg.open) return; if (navigator.vibrate) try { navigator.vibrate(40); } catch (e) {} B.inp.value = isbn; pesquisar(); B.corpo.scrollTop = 0; },
      aoEstado(e, msg) { B.estado.textContent = e === 'lendo' ? 'Passe o código de barras do livro.' : msg; if (e === 'erro') { B.video.hidden = true; } else B.video.hidden = false; }});
    B.leitor.iniciar();
  }
  function montarBusca() {
    const inp = h('input', {type: 'search', id: 'ilxBusca', class: 'ilx-campo', autocomplete: 'off', enterkeyhint: 'search', placeholder: 'Título, autor ou ISBN'});
    B = {inp, conta: h('p', {class: 'ilx-conta', role: 'status'}), res: h('div'), estado: h('p', {class: 'ilx-nota', role: 'status'}), video: h('video', {'aria-label': 'Imagem da câmera'}), sig: ''};
    B.area = h('div', {class: 'ilx-cam', hidden: true}, B.video, B.estado);
    B.btCam = h('button', {type: 'button', class: 'ilx-bt sec', 'aria-pressed': 'false', clique: () => camera(B.area.hidden)}, ico('camera'), h('span', null, 'Ler com a câmera'));
    B.corpo = h('div', {class: 'ilx-corpo'}, h('label', {class: 'ilx-rot', for: 'ilxBusca'}, 'Título, autor ou ISBN'), inp, B.btCam, B.area, B.conta, B.res);
    const fechar = h('button', {type: 'button', class: 'ilx-x', 'aria-label': 'Fechar', clique: () => B.dlg.close()}, ico('x'));
    B.dlg = h('dialog', {class: 'ilx-dlg', 'aria-labelledby': 'ilxT'}, h('div', {class: 'ilx-cab'}, h('h2', {id: 'ilxT', tabindex: '-1', autofocus: true}, 'Onde está este livro?'), fechar), B.corpo);
    B.dlg.addEventListener('click', e => { if (e.target === B.dlg) B.dlg.close(); });
    B.dlg.addEventListener('close', () => { camera(false); soltar(B.res); });
    addEventListener('hashchange', () => { if (B.dlg.open) B.dlg.close(); });
    inp.addEventListener('input', debounce(() => { if (B.dlg.open) pesquisar(); }, 120));
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); pesquisar(); inp.select(); } });
    document.body.append(B.dlg);
  }
  function abrirBusca(texto) {
    if (!B) montarBusca();
    if (B.dlg.open) return;
    B.inp.value = typeof texto === 'string' ? texto : ''; B.sig = '';
    // a tela de leitura já está com a câmera: não disputa com ela
    B.btCam.hidden = !(window.IlhasLeitor && IlhasLeitor.podeCamera) || document.documentElement.classList.contains('ill-trava');
    B.dlg.showModal(); ligar(B.res, pesquisar);
    if (matchMedia('(hover:hover) and (pointer:fine)').matches) B.inp.focus(); // no celular o teclado só sobe quando a pessoa toca
  }
  function botaoBusca(el) {
    ligar(el, () => {
      if (!Ilhas.grupos.length) return el.replaceChildren();
      if (!el.querySelector('.ilx-abrir')) el.replaceChildren(h('button', {type: 'button', class: 'ilx-bt sec ilx-abrir', clique: () => abrirBusca()}, ico('lupa'), h('span', null, 'Onde está este livro?')));
    });
  }

  /* ---------- etiqueta da ilha ou estante ---------- */
  const podeEtiqueta = () => !!(window.IlhasLeitor && IlhasLeitor.podeCamera) && !document.documentElement.classList.contains('ill-trava'); // a leitura de livros já usa a câmera
  // Abre a câmera, lê a etiqueta do lugar e chama aoAchar({grupo, parte, num}).
  function lerEtiqueta(aoAchar) {
    const video = h('video', {'aria-label': 'Imagem da câmera'}), estado = h('p', {class: 'ilx-conta', role: 'status'});
    const dlg = h('dialog', {class: 'ilx-dlg', 'aria-labelledby': 'ilxE'}, h('div', {class: 'ilx-cab'}, h('h2', {id: 'ilxE', tabindex: '-1', autofocus: true}, 'Ler a etiqueta do lugar'), h('button', {type: 'button', class: 'ilx-x', 'aria-label': 'Fechar', clique: () => dlg.close()}, ico('x'))),
      h('div', {class: 'ilx-corpo ilx-etiqueta'}, h('div', {class: 'ilx-cam'}, video), estado, h('p', {class: 'ilx-nota'}, 'É a etiqueta com código de barras colada na ilha ou na prateleira, como ILHA 29.')));
    const leitor = IlhasLeitor.criar({video, etiqueta: true,
      aoLer(texto) {
        if (!dlg.open) return;
        const r = C.acharEtiqueta(texto, Ilhas.grupos);
        if (!r) { estado.textContent = 'A etiqueta diz "' + texto + '", que não está na planilha de localizações.'; return; }
        if (navigator.vibrate) try { navigator.vibrate(60); } catch (e) {}
        dlg.close(); aoAchar(r);
      },
      aoEstado(e, msg) { video.hidden = e === 'erro'; estado.textContent = e === 'lendo' ? 'Chegue perto: a etiqueta deve ocupar boa parte da imagem.' : msg; }});
    const sair = () => dlg.close();
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener('close', () => { leitor.parar(); removeEventListener('hashchange', sair); dlg.remove(); });
    addEventListener('hashchange', sair);
    document.body.append(dlg); dlg.showModal(); leitor.iniciar();
  }
  // Botão que lê a etiqueta; fica escondido onde não há câmera.
  const botaoEtiqueta = (rotulo, aoAchar) => h('button', {type: 'button', class: 'ilx-bt sec ilx-bt-etq', hidden: !podeEtiqueta(), clique: () => lerEtiqueta(aoAchar)}, ico('camera'), h('span', null, rotulo));

  /* ---------- barra de progresso ---------- */
  function barra(n, total, rot) {
    const b = h('div', {class: 'ilx-barra', role: 'progressbar', 'aria-label': rot, 'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(n)}, h('i'));
    b.firstChild.style.width = (total ? n / total * 100 : 0) + '%'; return b;
  }

  /* ---------- continuar de onde parou ---------- */
  function andamento(el, {recolhido = false} = {}) {
    let todos = false, sig = '', aberto = false;
    ligar(el, () => {
      const xs = Ilhas.andamento(), atual = Ilhas.atual && Ilhas.atual.parte.id, ver = todos ? xs : xs.slice(0, 3);
      const s = JSON.stringify([todos, atual, new Date().toDateString(), xs.map(x => [x.loc, x.total, x.lidos, x.novos, x.t, nomeLugar(x)])]);
      if (s === sig && (el.firstChild || !xs.length)) return;
      sig = s;
      if (!xs.length) return el.replaceChildren();
      const corpo = [h('ul', {class: 'ilx-anda'}, ver.map(x => h('li', null, h('button', {type: 'button', class: 'ilx-lugar', 'data-loc': x.loc, 'data-foco': x.loc, clique: () => irLer(x.loc)},
        h('span', null, h('b', null, nomeLugar(x)), x.loc === atual && h('em', null, 'escolhida agora'),
          h('small', null, (x.total ? nf(x.lidos) + ' de ' + nf(x.total) + ' da planilha' + (x.novos ? ' e ' + pl(x.novos, 'a mais', 'a mais') : '') : pl(x.novos + x.lidos, 'livro lido', 'livros lidos')) + ' · ' + quando(x.t)),
          x.total > 0 && barra(Math.min(x.lidos, x.total), x.total, 'Lidos em ' + nomeLugar(x))), ico('seta'))))),
        xs.length > 3 && h('button', {type: 'button', class: 'ilx-link', 'data-foco': 'todos', 'aria-expanded': String(todos), clique() { todos = !todos; redesenhar(el, vivos.get(el)); }}, todos ? 'Mostrar só os 3 últimos' : 'Ver todos os ' + xs.length)];
      if (!recolhido) return el.replaceChildren(h('section', {class: 'ilx-bloco', 'aria-label': 'Continuar de onde parei'}, h('h2', null, 'Continuar de onde parei'), corpo));
      const d = h('details', {class: 'ilx-lista ilx-recolhe', open: aberto}, h('summary', {'data-foco': 'abrir'}, h('span', null, 'Continuar de onde parei'), h('b', null, nf(xs.length))), h('div', null, corpo));
      d.addEventListener('toggle', () => { aberto = d.open; });
      el.replaceChildren(d);
    });
  }

  /* ---------- fechamento: o que falta e o que sobrou ---------- */
  const PAG = 15;
  function fechamento(el, id) {
    const abertos = new Set(), inteiros = new Set(); let sig = '';
    ligar(el, () => {
      const g = Ilhas.grupos.find(x => x.id === id), p1 = Ilhas.local(id), partes = g ? g.partes : p1 ? [p1.parte] : [];
      const todas = partes.map(p => ({p, r: Ilhas.fechar(p.id)})).filter(d => d.r.total || d.r.sobraram.length || d.r.semLeitura.length);
      // estantes juntas: só as prateleiras já começadas, para a lista não ficar enorme
      const ds = g && g.nums.length > 1 ? todas.filter(d => d.r.lidos || d.r.sobraram.length) : todas, resto = todas.length - ds.length;
      const s = JSON.stringify([resto, [...inteiros], partes.map(p => p.rotulo), ds, ds.map(d => d.r.sobraram.map(l => l.situacao === 'fora' && !l.constaEm.length ? textoSugestao(l.isbn, d.p.id) : ''))]);
      if (s === sig && el.firstChild) return;
      sig = s;
      const comecou = ds.some(d => d.r.lidos || d.r.sobraram.length);
      if (!comecou) return el.replaceChildren(); // sem leitura não há o que fechar
      el.replaceChildren(h('section', {class: 'ilx-bloco', 'aria-label': 'O que falta e o que sobrou'}, h('h2', null, 'O que falta e o que sobrou'), ds.map(parte), resto ? h('p', {class: 'ilx-nota'}, 'Mais ' + pl(resto, 'prateleira com livros ainda não começada.', 'prateleiras com livros ainda não começadas.')) : ''));
    });

    function parte({p, r}) {
      const leu = r.lidos || r.sobraram.length, falta = r.faltam.length + r.mudaram.length;
      const ler = h('button', {type: 'button', class: 'ilx-bt sec', 'data-foco': 'ler' + p.id, 'aria-label': (leu ? 'Continuar lendo: ' : 'Começar a ler: ') + p.nome.trim(), clique: () => irLer(p.id)}, leu ? 'Continuar lendo' : 'Começar a ler');
      const porOrdem = ls => C.temOrdem(p.nome) ? C.ordenar(ls, Ilhas.modoAutor) : [...ls].sort((a, b) => C.sem(titulo(a)).localeCompare(C.sem(titulo(b))));
      const frase = !leu ? 'Nada lido aqui ainda. ' + pl(r.total, 'livro na planilha.', 'livros na planilha.')
        : !r.total ? 'A planilha não tem livro para conferir aqui.' : !falta ? (r.total === 1 ? 'O livro da planilha foi achado.' : 'Todos os ' + nf(r.total) + ' livros da planilha foram achados.') : nf(r.lidos) + ' de ' + pl(r.total, 'livro da planilha lido', 'livros da planilha lidos');
      return h('div', {class: 'ilx-parte', 'data-parte': p.id}, h('div', {class: 'ilx-parte-cab'}, h('h3', null, p.rotulo), ler),
        r.total > 0 && barra(r.lidos, r.total, 'Lidos em ' + p.nome.trim()), h('p', {class: 'ilx-frase' + (leu && r.total && !falta ? ' ok' : '')}, leu && r.total && !falta ? ico('certo') : '', frase),
        leu ? [
          lista(p, 'faltam', 'Faltam achar', 'Estão na planilha e ainda não foram lidos aqui.', porOrdem(r.faltam), l => l.lidoEm.length ? 'Também lido em ' + l.lidoEm.map(nomeLoc).filter(Boolean).join(', ') : l.constaEm.length ? 'Consta também em ' + l.constaEm.map(nomeLoc).filter(Boolean).slice(0, 3).join(', ') : ''),
          lista(p, 'mudaram', 'Achados em outro lugar', 'A planilha diz que ficam aqui, mas foram lidos em outro local.', porOrdem(r.mudaram), l => 'Lido em ' + l.lidoEm.map(nomeLoc).filter(Boolean).join(', ')),
          lista(p, 'sobraram', 'Sobraram', 'Foram lidos aqui, mas a planilha não diz que ficam aqui.', porOrdem(r.sobraram), l => (l.situacao === 'fora' ? 'Fora do tema. ' : '') + (l.constaEm.length ? 'Na planilha fica em ' + l.constaEm.map(nomeLoc).filter(Boolean).slice(0, 3).join(', ') : l.situacao === 'fora' ? textoSugestao(l.isbn, p.id) || 'Não consta em nenhum lugar.' : 'Não consta em nenhum lugar.')),
          lista(p, 'semLeitura', 'Conferir a olho', 'O código não é de livro (não começa com 978 ou 979), então a câmera não lê.', porOrdem(r.semLeitura), () => ''),
        ] : '');
    }
    function lista(p, tipo, nome, explica, ls, nota) {
      if (!ls.length) return '';
      const k = p.id + ':' + tipo, tudo = inteiros.has(k), ver = tudo ? ls : ls.slice(0, PAG);
      const d = h('details', {class: 'ilx-lista ' + tipo, open: abertos.has(k)}, h('summary', {'data-foco': 's' + k}, h('span', null, nome), h('b', null, nf(ls.length))), h('p', {class: 'ilx-nota'}, explica),
        h('ul', null, ver.map(l => { const n = nota(l); return h('li', {'data-isbn': l.isbn}, capa(l), h('div', {class: 'ilx-txt'}, h('b', null, titulo(l)), h('span', {class: 'ilx-nota'}, l.autor || codigo(l)), n && h('span', {class: 'ilx-onde'}, n))); })),
        ls.length > PAG && h('button', {type: 'button', class: 'ilx-link', 'data-foco': 't' + k, clique() { if (tudo) inteiros.delete(k); else inteiros.add(k); redesenhar(el, vivos.get(el)); }}, tudo ? 'Mostrar só os primeiros' : 'Mostrar todos os ' + nf(ls.length)));
      d.addEventListener('toggle', () => { if (d.open) abertos.add(k); else abertos.delete(k); });
      return d;
    }
  }

  return {botaoEtiqueta, endereco, botaoBusca, abrirBusca, andamento, fechamento, textoSugestao};
})();
