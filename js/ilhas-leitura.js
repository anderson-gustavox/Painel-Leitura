'use strict';
// Ilhas e estantes: tela de leitura contínua (feita para o celular na mão).
// A câmera é ligada uma vez; cada livro lido mostra na hora se está certo, repetido ou fora do tema.
window.IlhasLeitura = (() => {
  const C = IlhasCore, PAGINA = 40;
  const svg = p => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>';
  const ICO = {
    ok: svg('<path d="M4 12.5l5.5 5.5L20 7"/>'),
    repetido: svg('<rect x="3" y="3" width="12" height="15" rx="2"/><path d="M19 7v12a2 2 0 0 1-2 2H8"/>'),
    fora: svg('<circle cx="12" cy="12" r="9"/><path d="M5.8 5.8l12.4 12.4"/>'),
    outra: svg('<path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.800 12 21 12 21z"/><circle cx="12" cy="9.500" r="2"/>'),
    indef: svg('<path d="M9 9a3 3 0 1 1 4.200 2.800c-.8.4-1.200 1-1.200 2.200"/><path d="M12 18h.01"/>'),
    invalido: svg('<path d="M12 4v10"/><path d="M12 19h.01"/>'),
    pronto: svg('<path d="M4 7v10M8 7v10M11 7v10M15 7v10M17.500 7v10M20 7v10"/>'),
    camera: svg('<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.500"/>'),
    luz: svg('<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>'),
    som: svg('<path d="M4 9.500v5h3.500L12 19V5L7.500 9.500z"/><path d="M16 9a4.500 4.500 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11"/>'),
    mudo: svg('<path d="M4 9.500v5h3.500L12 19V5L7.500 9.500z"/><path d="M16 9.500l5 5M21 9.500l-5 5"/>'),
    desfazer: svg('<path d="M8 5L4 9l4 4"/><path d="M4 9h10a5 5 0 0 1 0 10H9"/>'),
    parar: svg('<rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor"/>'),
    lapis: svg('<path d="M4 20l1-4L16 5l3 3L8 19z"/>'),
    x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  };
  // tons: [frequência, início, duração, onda]; vibra: padrão do navigator.vibrate
  const RETORNO = {
    ok: {tons: [[1050, 0, .09]], vibra: [40]},
    indef: {tons: [[1050, 0, .09]], vibra: [40]},
    repetido: {tons: [[620, 0, .1], [620, .16, .1]], vibra: [70, 70, 70]},
    outra: {tons: [[700, 0, .08], [940, .1, .12]], vibra: [40, 50, 120]},
    fora: {tons: [[300, 0, .16, 'square'], [190, .18, .3, 'square']], vibra: [220, 90, 220]},
    invalido: {tons: [[240, 0, .12, 'square']], vibra: [120]},
  };

  let raiz, q, aberta = false, sujo = true, meu = false;
  let itens = [], vistos = 0, locDesenhado = '';
  let ultimo = null;            // {isbn, loc, t, r} do cartão grande
  const espera = new Map();     // leituras que ainda não têm tema: 'loc|isbn' -> {isbn, loc, t}
  let avisos = [];              // livros que ficaram fora do tema depois que outro já tinha sido lido
  let leitor = null, estado = 'parado', querLer = false, luz = false, ligarDepois = false;
  let somLigado = true, ac = null, desfazerFn = null, relogio = 0;
  try { somLigado = localStorage.getItem('ilhas:som') !== '0'; } catch (e) {}

  /* ---------- utilidades ---------- */
  function no(tag, classe, texto) { const e = document.createElement(tag); if (classe) e.className = classe; if (texto != null) e.textContent = texto; return e; }
  function icone(nome, classe) { const s = no('span', 'ill-ico' + (classe ? ' ' + classe : '')); s.innerHTML = ICO[nome]; return s; }
  function botao(classe, texto, ico, fn) { const b = no('button', classe); b.type = 'button'; if (ico) b.append(icone(ico)); if (texto) b.append(no('span', '', texto)); if (fn) b.addEventListener('click', fn); return b; }
  const temasTxt = ids => ids.map(C.nomeTema).join(', ');
  const plural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
  const mesa = () => matchMedia('(hover:hover) and (pointer:fine)').matches;
  const lugar = g => g.tipo === 'ilha' ? 'nesta ilha' : g.nums.length > 1 ? 'em ' + g.nome : g.tipo === 'estante' ? 'nesta estante' : 'neste local';
  const pausado = () => !!document.querySelector('dialog[open]');
  // 'ILHA 26' -> ['Ilha', '26']; 'AUTOAJUDA 26' -> ['AUTOAJUDA', '26']; sem número, só o nome
  // estantes juntas: ['BIOGRAFIA', '145 a 150']
  function nomeGrupo(g) { if (g.nums.length > 1) return [g.nome, g.titulo.slice(g.nome.length + 1)]; const m = g.id.match(/^(.*?)\s*(\d+)$/); return m ? [g.tipo === 'ilha' ? 'Ilha' : m[1], m[2]] : [g.id, '']; }
  const nomeParte = p => p.rotulo;
  const SAIA = 'Saia é a estante que fica na lateral da ilha.';

  /* ---------- som e vibração ---------- */
  function acordarSom() {
    if (!somLigado) return;
    try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume().catch(() => {}); } catch (e) {}
  }
  function retorno(tipo) {
    const r = RETORNO[tipo]; if (!r) return;
    if (navigator.vibrate) try { navigator.vibrate(r.vibra); } catch (e) {}
    if (!somLigado) return;
    acordarSom(); if (!ac) return;
    r.tons.forEach(([f, ini, dur, onda]) => {
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + ini;
      o.type = onda || 'sine'; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(onda ? .16 : .3, t + .01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + .02);
    });
  }

  /* ---------- placa: onde estou trabalhando ---------- */
  function desenharPlaca() {
    const a = Ilhas.atual;
    q.placa.classList.toggle('vazia', !a); if (estado !== 'erro') q.ligT.textContent = a ? 'Ligar câmera' : 'Escolher o local e ligar';
    q.local.replaceChildren(); q.partes.replaceChildren(); q.temas.replaceChildren();
    q.partes.hidden = !a || a.grupo.partes.length < 2; q.temas.hidden = !a;
    if (!a) {
      q.local.append(no('span', 'ill-nome', 'Escolha a ilha ou estante'), no('span', 'ill-trocar', 'Escolher'));
      q.local.removeAttribute('aria-label'); return;
    }
    const junta = a.grupo.nums.length > 1, [nome, num] = junta ? [a.grupo.nome, String(a.parte.num)] : nomeGrupo(a.grupo), n = no('span', 'ill-nome' + (nome.length > 14 ? ' longo' : ''));
    n.append(no('span', '', nome)); if (num) n.append(' ', no('b', '', num));
    q.local.append(n, no('span', 'ill-trocar', 'Trocar'));
    q.local.setAttribute('aria-label', 'Trabalhando em ' + nome + ' ' + num + ', ' + nomeParte(a.parte) + '. Trocar de ilha ou estante');
    // estantes juntas: as letras da estante atual e um botão para a anterior e a próxima
    const vizinha = (k, seta) => { const n = a.grupo.nums[a.grupo.nums.indexOf(a.parte.num) + k], p = junta && a.grupo.partes.find(x => x.num === n); if (!p) return; const b = botao('ill-parte ill-viz', seta(n), null, () => Ilhas.escolher(p.id)); b.setAttribute('aria-label', 'Ir para a estante ' + n); q.partes.append(b); };
    vizinha(-1, n => '‹ ' + n);
    a.grupo.partes.filter(p => !junta || p.num === a.parte.num).forEach(p => {
      const letra = a.grupo.tipo === 'estante' && p.parte, on = p.id === a.parte.id;
      const b = botao('ill-parte' + (letra ? ' letra' : '') + (on ? ' on' : ''), letra || nomeParte(p), null, () => { if (p.id !== Ilhas.atual.parte.id) Ilhas.escolher(p.id); });
      b.setAttribute('aria-pressed', on); if (letra) b.setAttribute('aria-label', nomeParte(p));
      q.partes.append(b);
    });
    vizinha(1, n => n + ' ›');
    const on = q.partes.querySelector('.on'); if (on) q.partes.scrollLeft = on.offsetLeft - q.partes.clientWidth / 2 + on.offsetWidth / 2;
    const ts = Ilhas.temasDe(a.grupo.id);
    q.temas.append(no('span', 'ill-temas-t' + (ts.length ? '' : ' nada'), ts.length ? temasTxt(ts) : 'Sem tema. Toque para definir'), icone('lapis'));
    q.temas.setAttribute('aria-label', (ts.length ? 'Temas: ' + temasTxt(ts) : 'Sem tema definido') + '. Editar temas');
  }

  /* ---------- cartão do último livro ---------- */
  // Devolve {sit, titulo, linhas}: sit escolhe a cor, o ícone, o som e a vibração.
  function veredito(u) {
    const l = u.l, r = u.r, loc = Ilhas.local(u.loc), g = loc && loc.grupo, linhas = [];
    const rep = r.repetido, outras = r.outras.filter(o => !rep || o.id !== rep.loc);
    if (rep) {
      const onde = Ilhas.local(rep.loc), atras = rep.atras ? plural(rep.atras, 'livro atrás', 'livros atrás') : 'o último lido ali';
      linhas.push('Este livro já está separado ' + (g ? lugar(g) : 'aqui') + ': ' + (onde ? nomeParte(onde.parte) + ', ' : '') + atras + (rep.vezes > 2 ? ' (' + rep.vezes + 'ª leitura)' : '') + '.');
    }
    if (l.situacao === 'fora') linhas.push((rep ? 'Fora do tema: é ' : 'Este livro é de ') + temasTxt(l.temas) + '.');
    if (l.situacao === 'fora' && !outras.length) { const s = IlhasExtras.textoSugestao(l.isbn, u.loc); if (s) linhas.push(s); }
    if (outras.length) linhas.push('Consta também em ' + outras.slice(0, 3).map(o => o.nome).join(', ') + (outras.length > 3 ? ' e mais ' + (outras.length - 3) : '') + '.');
    if (!rep && l.cabe) linhas.push('A ficha diz ' + temasTxt(l.temas.slice(0, 2)) + ', sem dizer se é ' + temasTxt(Ilhas.temasDe(Ilhas.local(u.loc).grupo.id)) + '. Se for, está certo.');
    else if (!rep && l.situacao === 'indef' && !l.buscando && l.temas.length) linhas.push('Talvez seja de ' + temasTxt(l.temas.slice(0, 2)) + '. Confira.');
    const sit = rep ? 'repetido' : l.situacao === 'fora' ? 'fora' : outras.length ? 'outra' : l.situacao === 'indef' && !l.buscando ? 'indef' : 'ok';
    const titulo = {repetido: 'Repetido ' + (g ? lugar(g) : ''), fora: 'Fora do tema', outra: 'Consta em outro lugar', indef: l.cabe ? 'Lido, pode ser daqui' : 'Lido, tema não identificado', ok: l.situacao === 'ok' ? 'Lido, dentro do tema' : 'Livro lido'}[sit];
    return {sit, titulo, linhas};
  }
  function linhaTema(l) {
    if (l.temas.length && (l.cabe || l.situacao !== 'indef')) return temasTxt(l.temas.slice(0, 3));
    if (l.buscando) return 'Procurando o tema…';
    if (l.temas.length) return 'Talvez ' + temasTxt(l.temas.slice(0, 2));
    return navigator.onLine === false ? 'Sem internet para ver o tema' : 'Tema não identificado';
  }
  function faixa(sit, titulo) {
    raiz.dataset.sit = sit;
    q.faixa.replaceChildren(icone(sit), no('strong', '', titulo));
  }
  function pulsar() { raiz.dataset.pulso = raiz.dataset.pulso === '1' ? '2' : '1'; }
  function falar(txt) { q.fala.textContent = ''; requestAnimationFrame(() => { q.fala.textContent = txt; }); }
  function cartaoPronto(titulo) {
    ultimo = null; faixa('pronto', titulo || 'Pronto para ler');
    q.livro.replaceChildren(no('p', 'ill-dica', 'Passe o código de barras do livro na frente da câmera. Não precisa apertar nada.'));
    q.result.classList.add('espera');
  }
  function desenharCartao(novo) {
    const u = ultimo, v = veredito(u), l = u.l;
    faixa(v.sit, v.titulo); q.result.classList.remove('espera');
    if (novo) {
      const capa = no('div', 'ill-capa'); miniCapa(capa, l.isbn, l.desc || l.isbn, () => pares(u.l));
      q.livro.replaceChildren(capa, no('div', 'ill-txt'));
    }
    const t = q.livro.querySelector('.ill-txt');
    t.replaceChildren(no('h3', '', l.desc || (l.buscando ? 'Procurando o título…' : 'Título não encontrado')), no('p', 'ill-autor', l.autor || l.isbn));
    if (l.situacao !== 'fora') t.append(no('p', 'ill-tema', linhaTema(l)));
    v.linhas.forEach(x => t.append(no('p', 'ill-aviso-l', x)));
    return v;
  }
  function pares(l) { const p = Ilhas.local(l.loc); return [['ISBN', l.isbn], ['Autor', l.autor || 'não encontrado'], ['Tema', l.temas.length ? temasTxt(l.temas) : 'não identificado'], ['Local', p ? p.parte.nome.trim() : '']]; }
  function erroCodigo(msg, dica) {
    ultimo = null; faixa('invalido', msg); q.livro.replaceChildren(no('p', 'ill-dica', dica)); q.result.classList.remove('espera');
    pulsar(); retorno('invalido'); falar(msg + '. ' + dica);
  }

  /* ---------- ler um livro ---------- */
  function processar(codigo) {
    if (!Ilhas.atual) { abrirLocais(); return false; }
    meu = true; let r; try { r = Ilhas.ler(codigo); } finally { meu = false; }
    if (r.erro) { erroCodigo('Código não reconhecido', 'Confira os 13 números do ISBN: começa com 978 ou 979.'); return false; }
    const {isbn, loc, t} = r.leitura;
    ultimo = {isbn, loc, t, r, l: r.livro};
    const v = desenharCartao(true);
    pulsar(); retorno(v.sit);
    falar([v.titulo, r.livro.desc, ...v.linhas].filter(Boolean).join('. '));
    if (!r.livro.temas.length) espera.set(loc + '|' + isbn, {isbn, loc, t});
    const it = {...r.livro, t, rep: !!r.repetido};
    itens.unshift(it); vistos++; q.lista.prepend(linha(it)); contar(); renumerar(); desenharAviso();
    setTimeout(mostrarErro, 900);
    return true;
  }
  // O tema chega depois, pela internet: atualiza o cartão, a lista e avisa se ficou fora do tema.
  function chegaramLivros() {
    let mudou = false;
    itens.forEach(it => { if (!it.temas.length || !it.autor || !it.desc || it.buscando) mudou = atualizarItem(it) || mudou; });
    if (mudou) contar();
    if (ultimo && (ultimo.l.buscando || !ultimo.l.temas.length)) {
      const antes = veredito(ultimo).sit;
      ultimo.l = Ilhas.completar({isbn: ultimo.isbn, desc: '', loc: ultimo.loc});
      const v = desenharCartao(false);
      if (ultimo.l.situacao === 'fora' && espera.has(ultimo.loc + '|' + ultimo.isbn)) { if (v.sit !== antes) pulsar(); retorno('fora'); falar('Fora do tema. ' + ultimo.l.desc + '. ' + v.linhas.join(' ')); espera.delete(ultimo.loc + '|' + ultimo.isbn); }
    }
    let novos = 0;
    espera.forEach((e, k) => {
      const l = Ilhas.completar({isbn: e.isbn, desc: '', loc: e.loc});
      if (!l.temas.length) return;
      espera.delete(k);
      if (l.situacao === 'fora') { avisos.unshift({...e, l}); novos++; }
    });
    if (novos) { desenharAviso(); retorno('fora'); }
  }
  function desenharAviso() {
    q.aviso.hidden = !avisos.length; if (!avisos.length) { q.aviso.replaceChildren(); return; }
    const a = avisos[0], p = Ilhas.local(a.loc), i = itens.findIndex(x => x.t === a.t && x.isbn === a.isbn);
    const txt = no('div', 'ill-aviso-t');
    txt.append(no('strong', '', a.l.desc || a.isbn),
      no('span', '', 'Fora do tema: ' + temasTxt(a.l.temas.slice(0, 2)) + '. ' + (i > 0 ? 'Lido ' + plural(i, 'livro atrás', 'livros atrás') : i === 0 ? 'Último da lista' : 'Lido em ' + (p ? p.parte.nome.trim() : 'outro local')) + (avisos.length > 1 ? '. Mais ' + (avisos.length - 1) : '') + '.'));
    const x = botao('ill-x', '', 'x', () => { avisos.shift(); desenharAviso(); }); x.setAttribute('aria-label', 'Dispensar aviso');
    q.aviso.replaceChildren(icone('fora'), txt, botao('ill-aviso-b', 'Remover', null, () => remover(a)), x);
  }

  /* ---------- lista ---------- */
  function linha(it) {
    const li = no('li', 'ill-li'); it.el = li;
    const capa = no('div', 'ill-capa'), txt = botao('ill-li-t', '', null, () => abrirLivro(it)), rm = botao('ill-x', '', 'x', () => remover(it));
    quandoVisivel(capa, e => miniCapa(e, it.isbn, it.desc || it.isbn, () => pares(it)));
    li.append(no('span', 'ill-n'), capa, txt, rm); preencher(it);
    return li;
  }
  function preencher(it) {
    const li = it.el; if (!li) return;
    const t = li.querySelector('.ill-li-t'), tags = no('span', 'ill-tags');
    li.classList.toggle('fora', it.situacao === 'fora'); li.classList.toggle('rep', !!it.rep);
    if (it.situacao === 'fora') { const s = no('span', 'ill-tag fora'); s.append(icone('fora'), 'Fora do tema'); tags.append(s); }
    if (it.rep) { const s = no('span', 'ill-tag rep'); s.append(icone('repetido'), 'Repetido'); tags.append(s); }
    tags.append(no('span', 'ill-tema-m', linhaTema(it)));
    t.replaceChildren(no('span', 'ill-li-n', it.desc || (it.buscando ? 'Procurando o título…' : it.isbn)), no('span', 'ill-autor', it.autor || (it.desc ? it.isbn : 'Autor não encontrado')), tags);
    t.title = 'Corrigir tema ou autor';
    li.lastElementChild.setAttribute('aria-label', 'Remover ' + (it.desc || it.isbn));
  }
  function atualizarItem(it) {
    const l = Ilhas.completar({isbn: it.isbn, desc: '', loc: it.loc});
    const ass = x => [x.desc, x.autor, x.situacao, x.buscando, x.temas].join('|');
    if (ass(l) === ass(it)) return false;
    Object.assign(it, l); preencher(it); return true;
  }
  function renumerar() { for (let i = 0; i < vistos && i < itens.length; i++) { const s = itens[i].el.firstElementChild, v = String(itens.length - i); if (s.textContent !== v) s.textContent = v; } }
  function contar() {
    const f = itens.filter(i => i.situacao === 'fora').length, r = itens.filter(i => i.rep).length;
    q.conta.replaceChildren(no('b', '', itens.length ? plural(itens.length, 'lido', 'lidos') : 'Nenhum livro lido ainda'));
    if (f) q.conta.append(no('span', 'ill-tag fora', f + ' fora do tema'));
    if (r) q.conta.append(no('span', 'ill-tag rep', plural(r, 'repetido', 'repetidos')));
    const a = Ilhas.atual; q.ver.hidden = !a;
    if (a) { q.ver.href = '#ilhas/estante/' + encodeURIComponent(a.grupo.id + (a.grupo.nums.length > 1 ? '@' + a.parte.num : '')); q.ver.textContent = 'Ver os livros ' + ({ilha: 'da ilha ' + a.grupo.num, estante: 'desta estante'}[a.grupo.tipo] || 'deste local'); if (a.grupo.tipo === 'ilha' && !isFinite(a.grupo.num)) q.ver.textContent = 'Ver os livros desta ilha'; }
    raiz.classList.toggle('nada-lido', !itens.length); q.vazio.hidden = itens.length > 0; q.desfazer.disabled = !itens.length; q.mais.hidden = vistos >= itens.length;
    if (!q.mais.hidden) q.mais.textContent = 'Mostrar mais ' + Math.min(PAGINA, itens.length - vistos);
  }
  function mostrarMais() {
    const frag = document.createDocumentFragment(), fim = Math.min(vistos + PAGINA, itens.length);
    for (let i = vistos; i < fim; i++) frag.append(linha(itens[i]));
    vistos = fim; q.lista.append(frag); renumerar(); contar();
  }
  function carregarLista() {
    const a = Ilhas.atual, alvo = Math.max(PAGINA, a && a.parte.id === locDesenhado ? vistos : 0);
    locDesenhado = a ? a.parte.id : ''; itens = a ? Ilhas.leituras(a.parte.id) : [];
    // repetido = já havia uma leitura anterior do mesmo livro em qualquer parte do mesmo grupo
    const antes = new Map();
    if (a) a.grupo.partes.forEach(p => (p.id === a.parte.id ? itens : Ilhas.leituras(p.id)).forEach(l => { if (!antes.has(l.isbn) || antes.get(l.isbn) > l.t) antes.set(l.isbn, l.t); }));
    itens.forEach(it => { it.rep = antes.get(it.isbn) < it.t; });
    vistos = 0; q.lista.replaceChildren();
    do mostrarMais(); while (vistos < alvo && vistos < itens.length);
  }
  function redesenhar() {
    sujo = false; const mudou = (Ilhas.atual ? Ilhas.atual.parte.id : '') !== locDesenhado;
    desenharPlaca(); carregarLista();
    avisos = avisos.filter(a => Ilhas.local(a.loc) && (a.l = Ilhas.completar({isbn: a.isbn, desc: '', loc: a.loc})).situacao === 'fora'); desenharAviso();
    if (ultimo && (mudou || !itens.some(i => i.t === ultimo.t))) cartaoPronto();
    else if (ultimo) { ultimo.l = Ilhas.completar({isbn: ultimo.isbn, desc: '', loc: ultimo.loc}); desenharCartao(false); }
    q.lig.hidden = !Ilhas.grupos.length;
    mostrarErro(); procurarFaltantes();
  }
  // Livros lidos sem internet: tenta o tema de novo quando ela voltar ou ao abrir a tela.
  function procurarFaltantes() {
    if (navigator.onLine !== false && Ilhas.atual && itens.some(i => !i.temas.length && !i.autor && !i.buscando)) Ilhas.consultarGrupo(Ilhas.atual.grupo.id);
  }

  /* ---------- remover e desfazer ---------- */
  function remover(x) {
    meu = true; let volta; try { volta = Ilhas.remover(x.t, x.isbn); } finally { meu = false; }
    if (!volta) return;
    const nome = x.desc || (x.l && x.l.desc) || x.isbn, i = itens.findIndex(k => k.t === x.t && k.isbn === x.isbn);
    espera.delete(x.loc + '|' + x.isbn); avisos = avisos.filter(a => a.t !== x.t);
    // sem a primeira leitura, a seguinte do mesmo livro pode deixar de ser repetida: recalcula tudo só nesse caso
    if (i < 0 || itens.some((k, j) => j !== i && k.isbn === x.isbn)) carregarLista();
    else { const [it] = itens.splice(i, 1); if (it.el) { it.el.remove(); vistos--; } renumerar(); contar(); }
    desenharAviso();
    if (ultimo && ultimo.t === x.t) cartaoPronto('Leitura removida');
    avisar('Removido: ' + nome, () => volta());
  }
  function avisar(txt, desfaz) {
    clearTimeout(relogio); desfazerFn = desfaz;
    q.toastT.textContent = txt; q.toastB.hidden = !desfaz; q.toast.hidden = false;
    relogio = setTimeout(fecharToast, 8000);
  }
  function fecharToast() { clearTimeout(relogio); q.toast.hidden = true; desfazerFn = null; }

  /* ---------- janelas (só abrem quando a pessoa toca) ---------- */
  function folha(titulo) {
    const d = no('dialog', 'ill-folha'), cab = no('div', 'ill-folha-cab'), h = no('h2', '', titulo), corpo = no('div', 'ill-folha-corpo');
    h.tabIndex = -1; h.setAttribute('autofocus', ''); h.id = 'illFolhaT'; d.setAttribute('aria-labelledby', 'illFolhaT');
    const x = botao('ill-x', '', 'x', () => d.close()); x.setAttribute('aria-label', 'Fechar');
    cab.append(h, x); d.append(cab, corpo);
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    d.addEventListener('close', () => { d.remove(); ligarDepois = false; });
    raiz.append(d); d.showModal(); h.focus();
    return {d, h, corpo};
  }
  function abrirLocais() {
    const quer = ligarDepois, f = folha('Onde você está?'); ligarDepois = quer;
    const busca = no('input', 'ill-busca'); busca.type = 'search'; busca.placeholder = 'Número ou nome, por exemplo 26'; busca.setAttribute('aria-label', 'Buscar ilha ou estante'); busca.autocomplete = 'off'; busca.enterKeyHint = 'search';
    const res = no('div', 'ill-locais');
    const escolher = p => { const liga = ligarDepois; f.d.close(); Ilhas.escolher(p.id); if (liga) ligar(); };
    const verPartes = (g, alvo) => {
      const [nome, num] = nomeGrupo(g); f.h.textContent = (nome + ' ' + num).trim(); f.h.focus();
      const lp = no('div', 'ill-partes-g' + (g.tipo === 'estante' ? ' letras' : '')), junta = g.nums.length > 1;
      if (junta) { lp.className = 'ill-juntas'; [...g.nums].sort((x, y) => (y === alvo) - (x === alvo) || x - y).forEach(n => {
        const l = no('div', 'ill-partes-g letras'); l.setAttribute('role', 'group'); l.setAttribute('aria-label', 'Estante ' + n);
        g.partes.filter(p => p.num === n).forEach(p => { const b = botao('ill-op', p.parte, null, () => escolher(p)); b.setAttribute('aria-label', p.rotulo); l.append(b); });
        const fila = no('div', 'ill-junta'); fila.append(no('b', '', String(n)), l); lp.append(fila);
      }); } else g.partes.forEach(p => { const b = botao('ill-op', g.tipo === 'estante' && p.parte ? p.parte : nomeParte(p), null, () => escolher(p)); if (g.tipo === 'estante' && p.parte) b.setAttribute('aria-label', nomeParte(p)); lp.append(b); });
      f.corpo.replaceChildren(no('p', 'ill-dica', g.tipo === 'estante' ? 'Em qual prateleira?' : 'Em qual parte?' + (g.partes.some(p => p.parte === 'saia') ? ' ' + SAIA : '')), lp, botao('sec ill-voltar', 'Ver outros locais', null, () => { f.h.textContent = 'Onde você está?'; f.corpo.replaceChildren(busca, etq, res); }));
    };
    const listar = () => {
      const ts = C.sem(busca.value).split(/\s+/).filter(Boolean), num = ts.find(t => /^\d+$/.test(t));
      let gs = Ilhas.grupos.filter(g => { const n = C.sem(g.titulo + ' ' + g.antigos.join(' ')); return ts.every(t => n.includes(t)); });
      if (num) gs = gs.map((g, i) => ({g, i, d: g.nums.includes(+num) ? 0 : 1})).sort((a, b) => a.d - b.d || a.i - b.i).map(x => x.g);
      res.replaceChildren(); let tipo = '', grade;
      if (!gs.length) { res.append(no('p', 'ill-dica', 'Nenhum local com “' + busca.value.trim() + '”. Confira o número ou limpe a busca.')); return; }
      if (num) { grade = no('div', 'ill-grade'); res.append(grade); }
      gs.forEach(g => {
        if (!num && g.tipo !== tipo) { tipo = g.tipo; grade = no('div', 'ill-grade' + (tipo === 'ilha' ? ' nums' : '')); res.append(no('h3', '', {ilha: 'Ilhas', estante: 'Estantes', outro: 'Outros locais'}[tipo]), grade); }
        const [nome, n] = nomeGrupo(g), b = botao('ill-op' + (Ilhas.atual && Ilhas.atual.grupo.id === g.id ? ' on' : ''), '', null, () => g.partes.length > 1 ? verPartes(g, +num) : escolher(g.partes[0]));
        if (g.tipo === 'ilha' && !num && n) { b.append(no('b', '', n)); b.setAttribute('aria-label', 'Ilha ' + n); } else { b.append(no('span', '', nome)); if (n) b.append(' ', no('b', '', n)); }
        grade.append(b);
      });
    };
    busca.addEventListener('input', listar);
    busca.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const b = res.querySelector('.ill-op'); if (b && busca.value.trim()) b.click(); } });
    const etq = IlhasExtras.botaoEtiqueta('Ler a etiqueta do lugar', x => { if (!f.d.open) return; if (x.parte) escolher(x.parte); else if (x.grupo.partes.length > 1) verPartes(x.grupo, x.num); else escolher(x.grupo.partes[0]); }); etq.classList.add('ill-etq');
    f.corpo.append(busca, etq, res); listar();
    if (mesa()) busca.focus();
  }
  function escolhaTemas(sel, mudou) {
    const g = no('div', 'ill-chips'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Temas');
    C.TEMAS.forEach(t => {
      const b = botao('ill-chip', t.nome, null, () => { if (sel.has(t.id)) sel.delete(t.id); else sel.add(t.id); pinta(); if (mudou) mudou(); });
      const pinta = () => { b.classList.toggle('on', sel.has(t.id)); b.setAttribute('aria-pressed', sel.has(t.id)); };
      pinta(); g.append(b);
    });
    return g;
  }
  function abrirTemas() {
    const a = Ilhas.atual; if (!a) return;
    const f = folha('Temas ' + (a.grupo.tipo === 'ilha' ? 'da ilha ' + a.grupo.num : 'de ' + a.grupo.titulo)), sel = new Set(Ilhas.temasDe(a.grupo.id));
    const salvar = no('div', 'ill-folha-pe');
    salvar.append(botao('', 'Salvar temas', null, () => { f.d.close(); Ilhas.definirTemas(a.grupo.id, C.TEMAS.filter(t => sel.has(t.id)).map(t => t.id)); }));
    f.corpo.append(no('p', 'ill-dica', 'Marque um ou mais. O livro que não for de nenhum deles é acusado como fora do tema.'), escolhaTemas(sel)); f.d.append(salvar);
  }
  function abrirLivro(it) {
    const f = folha('Corrigir livro'), sel = new Set(it.temas), eraTemas = [...sel].sort().join(), autor = no('input', 'ill-busca');
    autor.type = 'text'; autor.value = it.autor; autor.id = 'illAutor'; autor.autocomplete = 'off'; autor.placeholder = 'Nome e sobrenome';
    const lb = no('label', '', 'Autor'); lb.htmlFor = 'illAutor';
    f.corpo.append(no('p', 'ill-livro-t', it.desc || 'Título não encontrado'), no('p', 'ill-dica', 'ISBN ' + it.isbn), lb, autor, no('p', 'ill-rot', 'Tema do livro'), escolhaTemas(sel));
    const pe = no('div', 'ill-folha-pe'), aplicar = campos => { f.d.close(); meu = true; try { Ilhas.corrigir(it.isbn, campos); } finally { meu = false; } redesenhar(); };
    if (it.certeza === 'manual') pe.append(botao('sec', 'Voltar ao tema automático', null, () => aplicar({temas: null})));
    pe.append(botao('', 'Salvar correção', null, () => {
      const campos = {}; if ([...sel].sort().join() !== eraTemas) campos.temas = sel.size ? [...sel] : null;
      if (autor.value.trim() !== it.autor) campos.autor = autor.value.trim() || null;
      aplicar(campos);
    }));
    f.d.append(pe);
  }

  /* ---------- câmera ---------- */
  function foco(on) {
    if (raiz.classList.contains('foco') === on) return;
    raiz.classList.toggle('foco', on); raiz.classList.remove('digita'); q.digitar.setAttribute('aria-expanded', false); document.documentElement.classList.toggle('ill-trava', on);
    document.querySelectorAll('header.top, #ilTopo, #ilPe').forEach(e => { e.inert = on; });
    if (on) { if (!ultimo) cartaoPronto(); q.rola.scrollTop = 0; }
  }
  function aoEstado(e, msg) {
    estado = e; raiz.dataset.camera = e;
    if (e === 'erro') {
      querLer = false; foco(false);
      q.erroCam.replaceChildren(no('strong', '', 'A câmera não abriu'), no('p', '', msg || 'Libere o uso da câmera nas permissões do navegador para este site e tente de novo.'), no('p', '', 'Enquanto isso, digite o ISBN ou use um leitor de código de barras.'));
      q.erroCam.hidden = false; q.ligT.textContent = 'Tentar de novo';
    } else if (e === 'lendo') { q.erroCam.hidden = true; q.ligT.textContent = 'Ligar câmera'; }
    if (e === 'parado' && !querLer) foco(false);
    q.camMsg.hidden = e === 'lendo'; q.camT.textContent = e === 'abrindo' ? 'Abrindo a câmera…' : (msg || 'A câmera parou'); q.camB.hidden = e !== 'parado';
    if (e === 'parado') luz = false;
    q.luz.hidden = !(e === 'lendo' && leitor && leitor.temLanterna); pintarLuz();
  }
  function ligar() {
    acordarSom();
    if (!Ilhas.atual) { ligarDepois = true; abrirLocais(); return; }
    if (!leitor) leitor = IlhasLeitor.criar({video: q.video, aoLer, aoEstado});
    if (estado === 'lendo' || estado === 'abrindo') return;
    querLer = true; q.erroCam.hidden = true; estado = 'abrindo'; aoEstado('abrindo'); foco(true);
    Promise.resolve().then(() => leitor.iniciar()).catch(() => aoEstado('erro', ''));
  }
  function desligar() {
    querLer = false;
    if (leitor && estado !== 'parado') leitor.parar();
    if (estado !== 'erro') aoEstado('parado');
    foco(false);
  }
  function aoLer(isbn) {
    if (!aberta || !querLer) return;
    if (pausado()) { leitor.esquecer(isbn); return; } // com uma janela aberta, o livro é lido quando ela fechar
    processar(isbn);
  }
  function pintarLuz() { q.luz.setAttribute('aria-pressed', luz); q.luz.classList.toggle('on', luz); }
  function pintarSom() { q.som.replaceChildren(icone(somLigado ? 'som' : 'mudo'), no('span', '', somLigado ? 'Som' : 'Sem som')); q.som.setAttribute('aria-pressed', somLigado); q.som.setAttribute('aria-label', somLigado ? 'Som ligado. Silenciar' : 'Som desligado. Ligar'); }

  /* ---------- campo e leitor de código de barras comum ---------- */
  function lerCampo(auto) {
    const v = q.cod.value.trim(); if (!v) return;
    if (auto && !C.isbnValido(v)) return;
    if (!Ilhas.atual) { abrirLocais(); return; }
    if (processar(v)) q.cod.value = ''; else q.cod.select();
  }
  // O leitor de mesa digita os números e manda Enter; funciona mesmo sem o campo estar selecionado.
  let buf = '', bufT = 0, engolir = 0;
  function tecla(e) {
    if (!aberta || pausado() || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === 'Enter' && Date.now() < engolir) { e.preventDefault(); e.stopPropagation(); engolir = 0; return; }
    if (e.target && e.target.closest && e.target.closest('input, textarea, select')) return;
    const agora = Date.now(); if (agora - bufT > 400) buf = '';
    if (/^\d$/.test(e.key)) {
      buf += e.key; bufT = agora;
      const c = C.isbnValido(buf.slice(-13)); if (c) { buf = ''; engolir = agora + 300; processar(c); }
    } else if (e.key === 'Enter' && buf.length >= 8) { e.preventDefault(); e.stopPropagation(); const v = buf; buf = ''; processar(v); }
  }

  function mostrarErro() { q.erro.textContent = Ilhas.erro || ''; q.erro.hidden = !Ilhas.erro; }
  function rede() { q.rede.hidden = navigator.onLine !== false; }

  function mudou(m) {
    if (meu) return;
    if (!aberta) { sujo = true; return; }
    if (m === 'erro') mostrarErro(); else if (m === 'livros') chegaramLivros(); else redesenhar();
  }

  return {
    montar(el) {
      raiz = el; el.classList.add('ill'); el.dataset.camera = 'parado';
      el.innerHTML = `<p class="ill-passo"><b>1</b>Diga onde você está</p><div class="ill-placa"><button type="button" class="ill-local"></button><div class="ill-partes" role="group" aria-label="Parte em trabalho"></div><button type="button" class="ill-temas"></button></div>
<div class="ill-lig"><p class="ill-passo"><b>2</b>Ligue a câmera e passe os livros</p><div class="ill-erro-cam" role="alert" hidden></div><button type="button" class="ill-ligar">${ICO.camera}<span>Ligar câmera</span></button><p class="ill-dica ill-sem-cam" hidden>Este navegador não abre a câmera. Digite o ISBN abaixo ou use um leitor de código de barras.</p><a class="ill-ver" hidden></a></div>
<div class="ill-cam"><video playsinline muted autoplay aria-label="Imagem da câmera"></video><i class="ill-mira"></i><div class="ill-cam-msg" hidden><p></p><button type="button">Continuar lendo</button></div></div>
<div class="ill-result espera"><div class="ill-faixa"></div><div class="ill-livro"></div></div>
<div class="ill-aviso" role="alert" hidden></div>
<div class="ill-rola"><p class="ill-erro" role="alert" hidden></p><p class="ill-rede" hidden>Sem internet. As leituras continuam sendo salvas; o tema aparece quando a internet voltar.</p>
<form class="ill-form" id="illForm"><label for="illCod">Sem câmera? Digite o ISBN ou use um leitor de código de barras</label><div><input id="illCod" type="text" inputmode="numeric" autocomplete="off" enterkeyhint="done" placeholder="978…"><button type="submit">Ler</button></div></form>
<div class="ill-conta-l"><div class="ill-conta"></div><button type="button" class="ill-digitar" aria-expanded="false" aria-controls="illForm">Digitar ISBN</button></div><div class="ill-vazio" hidden><p class="ill-passo"><b>3</b>O app avisa na hora, com cor, som e vibração</p><ul class="ill-legenda">
<li data-c="ok">${ICO.ok}<span><b>Verde:</b> certo, pode seguir</span></li><li data-c="repetido">${ICO.repetido}<span><b>Amarelo:</b> repetido, você já leu este livro aqui</span></li><li data-c="fora">${ICO.fora}<span><b>Vermelho:</b> fora do tema, não é desta ilha</span></li><li data-c="outra">${ICO.outra}<span><b>Azul:</b> consta também em outro lugar</span></li></ul>
<p class="ill-dica">Não precisa apertar nada entre um livro e outro. O que você ler fica salvo sozinho.</p></div>
<ul class="ill-lista"></ul><button type="button" class="sec ill-mais" hidden></button></div>
<div class="ill-toast" role="status" hidden><span></span><button type="button">Desfazer</button></div>
<div class="ill-barra"><button type="button" class="ill-b ill-desfazer">${ICO.desfazer}<span>Desfazer última</span></button><button type="button" class="ill-b ill-luz" hidden>${ICO.luz}<span>Lanterna</span></button><button type="button" class="ill-b ill-som"></button><button type="button" class="ill-b ill-parar">${ICO.parar}<span>Parar</span></button></div>
<div class="ill-fala" aria-live="polite" role="status"></div>`;
      const s = c => el.querySelector(c);
      q = {placa: s('.ill-placa'), local: s('.ill-local'), partes: s('.ill-partes'), temas: s('.ill-temas'), lig: s('.ill-lig'), ver: s('.ill-ver'), ligB: s('.ill-ligar'), ligT: s('.ill-ligar span'), erroCam: s('.ill-erro-cam'), video: s('video'), camMsg: s('.ill-cam-msg'), camT: s('.ill-cam-msg p'), camB: s('.ill-cam-msg button'), result: s('.ill-result'), faixa: s('.ill-faixa'), livro: s('.ill-livro'), aviso: s('.ill-aviso'), rola: s('.ill-rola'), erro: s('.ill-erro'), rede: s('.ill-rede'), form: s('.ill-form'), digitar: s('.ill-digitar'), cod: s('#illCod'), conta: s('.ill-conta'), vazio: s('.ill-vazio'), lista: s('.ill-lista'), mais: s('.ill-mais'), toast: s('.ill-toast'), toastT: s('.ill-toast span'), toastB: s('.ill-toast button'), desfazer: s('.ill-desfazer'), luz: s('.ill-luz'), som: s('.ill-som'), parar: s('.ill-parar'), fala: s('.ill-fala')};
      q.local.addEventListener('click', abrirLocais); q.temas.addEventListener('click', abrirTemas);
      q.ligB.addEventListener('click', ligar); q.camB.addEventListener('click', ligar); q.parar.addEventListener('click', desligar);
      q.mais.addEventListener('click', mostrarMais);
      if ('IntersectionObserver' in window) new IntersectionObserver(es => { if (es[0].isIntersecting && aberta && !q.mais.hidden) mostrarMais(); }).observe(q.mais);
      q.desfazer.addEventListener('click', () => { if (itens[0]) remover(itens[0]); });
      q.toastB.addEventListener('click', () => { const f = desfazerFn; fecharToast(); if (f) f(); });
      q.som.addEventListener('click', () => { somLigado = !somLigado; try { localStorage.setItem('ilhas:som', somLigado ? '1' : '0'); } catch (e) {} pintarSom(); if (somLigado) retorno('ok'); });
      q.luz.addEventListener('click', () => { const alvo = !luz; leitor.lanterna(alvo).then(deu => { if (deu) luz = alvo; pintarLuz(); }, () => {}); });
      q.form.addEventListener('submit', e => { e.preventDefault(); acordarSom(); lerCampo(false); });
      q.digitar.addEventListener('click', () => { const on = raiz.classList.toggle('digita'); q.digitar.setAttribute('aria-expanded', on); if (on) { q.rola.scrollTop = 0; q.cod.focus(); } });
      q.cod.addEventListener('input', () => lerCampo(true));
      document.addEventListener('keydown', tecla, true);
      addEventListener('online', () => { rede(); if (aberta) procurarFaltantes(); }); addEventListener('offline', rede);
      const pode = !!(window.IlhasLeitor && IlhasLeitor.podeCamera); q.ligB.hidden = !pode; s('.ill-sem-cam').hidden = pode;
      q.camB.hidden = true; pintarSom(); cartaoPronto(); rede();
      Ilhas.aoMudar(mudou);
    },
    abrir() {
      const jaAberta = aberta; aberta = true;
      if (sujo || (Ilhas.atual ? Ilhas.atual.parte.id : '') !== locDesenhado) redesenhar(); else mostrarErro();
      if (!jaAberta && mesa() && !pausado()) q.cod.focus({preventScroll: true});
    },
    sair() {
      if (!raiz) return;
      aberta = false; desligar(); fecharToast();
      raiz.querySelectorAll('dialog[open]').forEach(d => d.close());
    },
  };
})();
