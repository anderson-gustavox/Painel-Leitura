'use strict';
// ===== Controle de estoque =====
(() => {
  let eR = [], eAnos = [], eY = null, eOpen = null;
  const MES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const emsg = (t, bad) => { const m = $('emsg'); m.textContent = t; m.style.color = bad ? 'var(--warn)' : 'var(--accent)'; };

  // Tenta ler no worker (segundo plano). Se não der, rejeita e a página lê sozinha.
  function lerNoWorker(buf) {
    return new Promise((ok, falha) => {
      let w;
      try { w = new Worker('js/estoque-worker.js'); } catch (e) { falha(e); return; }
      w.onmessage = e => { w.terminate(); ok(e.data); };
      w.onerror = e => { e.preventDefault(); w.terminate(); falha(e); };
      w.postMessage(buf, [buf]);
    });
  }

  async function eLoad(file) {
    emsg('Lendo planilha…');
    let res;
    try {
      res = await lerNoWorker(await file.arrayBuffer());
    } catch (_) {
      try { res = lerPlanilhaEstoque(await file.arrayBuffer()); }
      catch (e) { res = {erro: 'Não consegui ler a planilha (' + ((e && e.message) || 'erro') + ').'}; }
    }
    if (res.erro) { emsg(res.erro, true); $('eout').hidden = true; return; }
    eR = res.linhas; eAnos = res.anos;
    eY = eAnos[0] > 0 ? eAnos[0] : -1; eOpen = null;
    $('em1').innerHTML = $('em2').innerHTML = MES.map((m, i) => '<option value="' + (i + 1) + '">' + m + '</option>').join('');
    $('em1').value = 1; $('em2').value = 12;
    emsg('Planilha lida perfeitamente: ' + nf(eR.length) + ' produtos, ' + new Set(eR.map(r => r.ed)).size + ' editoras, anos ' + eAnos.filter(a => a > 0).join(', ') + '.' +
      (res.sem ? ' Atenção: ' + res.sem + ' produtos estão sem data de entrada (grupo "Sem data").' : ''));
    $('eout').hidden = false;
    eRender();
  }

  function eCalc() {
    const tp = $('etp').value, a = +$('em1').value, b = +$('em2').value, lo = Math.min(a, b), hi = Math.max(a, b), q = nrm($('eq').value), by = {};
    eR.forEach(r => {
      if (eY !== -1 && r.ano !== eY) return;
      if (eY > 0 && (r.mes < lo || r.mes > hi)) return;
      const un = tp === 'p' ? r.prop : tp === 'c' ? r.cons : r.et;
      if (!(un > 0)) return;
      const c = tp === 't' ? r.ctot : r.custo * un;
      const o = by[r.ed] || (by[r.ed] = {ed: r.ed, custo: 0, un: 0, tit: 0, it: []});
      o.custo += c; o.un += un; o.tit++; o.it.push({r, un, c});
    });
    return Object.values(by).filter(o => !q || nrm(o.ed).includes(q)).sort((x, y) => y.custo - x.custo);
  }

  function eRender() {
    const gs = eCalc();

    const cy = document.createDocumentFragment();
    eAnos.concat([-1]).forEach(a => {
      const b = document.createElement('button');
      b.className = 'chip' + (a === eY ? ' on' : '');
      b.textContent = a === -1 ? 'Todos os anos' : a === 0 ? 'Sem data' : a;
      b.title = a === -1 ? 'Soma o estoque de todos os anos' : a === 0 ? 'Produtos sem data de última entrada' : 'Mostra o estoque cuja última entrada foi em ' + a;
      b.addEventListener('click', () => { eY = a; eOpen = null; eRender(); });
      cy.appendChild(b);
    });
    $('eyears').replaceChildren(cy);
    $('em1').disabled = $('em2').disabled = !(eY > 0);

    let T = 0, U = 0, TT = 0;
    gs.forEach(o => { T += o.custo; U += o.un; TT += o.tit; });
    const sm = document.createDocumentFragment();
    [['Custo do estoque', brl(T), 'Soma do custo de todas as editoras no filtro atual'],
     ['Títulos', nf(TT), 'Quantidade de produtos diferentes (ISBNs)'],
     ['Unidades', nf(U), 'Quantidade total de exemplares'],
     ['Editoras', nf(gs.length), 'Editoras com estoque no filtro atual']].forEach(([l, v, t]) => {
      const d = document.createElement('div'); d.className = 'stat'; d.title = t;
      const s = document.createElement('span'); s.textContent = l;
      const b = document.createElement('b'); b.textContent = v;
      d.append(s, b); sm.appendChild(d);
    });
    $('esum').replaceChildren(sm);

    const det = eOpen !== null ? gs.find(o => o.ed === eOpen) : null;
    if (eOpen !== null && !det) eOpen = null;
    $('ecards').hidden = !!det; $('edet').hidden = !det;
    if (det) { eDetail(det); return; }

    const cd = $('ecards');
    if (!gs.length) { cd.textContent = 'Nenhum estoque encontrado para esse filtro.'; return; }
    const frag = document.createDocumentFragment();
    gs.forEach(o => {
      const c = document.createElement('div'); c.className = 'ec';
      const h = document.createElement('h3'); h.textContent = o.ed;
      const big = document.createElement('div'); big.className = 'big'; big.textContent = brl(o.custo); big.title = 'Custo total do estoque desta editora no filtro atual';
      const sb = document.createElement('div'); sb.className = 'sub'; sb.style.margin = '0'; sb.textContent = nf(o.tit) + ' títulos · ' + nf(o.un) + ' unidades';
      const bt = document.createElement('button'); bt.textContent = 'Abrir produtos'; bt.title = 'Mostra os produtos da editora e gera o relatório de localização';
      bt.addEventListener('click', () => { eOpen = o.ed; eRender(); $('edet').scrollIntoView({behavior: 'smooth', block: 'start'}); });
      c.append(h, big, sb, bt); frag.appendChild(c);
    });
    cd.replaceChildren(frag);
  }

  function eDetail(o) {
    $('etitle').textContent = o.ed; $('edmsg').textContent = '';
    $('edsub').textContent = brl(o.custo) + ' de custo · ' + nf(o.tit) + ' títulos · ' + nf(o.un) + ' unidades';
    const its = o.it.slice().sort((x, y) => {
      const a = x.r.loc, b = y.r.loc;
      if (!a !== !b) return a ? -1 : 1;
      return a.localeCompare(b, 'pt-BR', {numeric: true}) || x.r.desc.localeCompare(y.r.desc);
    });
    const frag = document.createDocumentFragment();
    its.forEach(({r, un, c}) => {
      const tr = document.createElement('tr');
      capaCel(tr, r.isbn, {r, un, c});
      td(tr, r.isbn, 'l'); td(tr, r.desc, 'l d'); td(tr, r.loc || '—', 'l'); td(tr, r.ent || '—');
      td(tr, un); td(tr, brl(un ? c / un : 0)); td(tr, brl(c));
      frag.appendChild(tr);
    });
    $('edrows').replaceChildren(frag);
    $('eexp').onclick = () => eExport(o, its);
    $('epro').onclick = () => ePromo(o, its);
    $('ecol').onclick = () => eColeta(o, its);
  }

  // ===== Capas pelo ISBN =====
  // Só busca quando a linha aparece na tela (depois de abrir a editora), uma vez por ISBN.
  // Tenta, em ordem: Amazon, Google Livros e Open Library.
  const capas = new Map();
  let capaFila = [], capaAtivas = 0;
  const capaObs = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    capaObs.unobserve(e.target);
    mostrarCapa(e.target);
  }), {rootMargin: '200px 0px'}) : null;

  function capaCel(tr, isbn, item) {
    const c = td(tr, '', 'l capa');
    c.item = item;
    const cod = String(isbn || '').replace(/[^\dX]/gi, '');
    if (!/^(\d{9}[\dX]|\d{13})$/i.test(cod)) return;
    c.dataset.isbn = cod;
    if (capaObs) capaObs.observe(c); else mostrarCapa(c);
  }

  function mostrarCapa(c) {
    c.classList.add('busca');
    buscarCapa(c.dataset.isbn).then(url => {
      c.classList.remove('busca');
      if (!url) { c.textContent = '—'; c.title = 'Capa não encontrada'; return; }
      const b = document.createElement('button');
      b.type = 'button'; b.title = 'Ver a capa maior e o resumo do livro';
      const img = document.createElement('img'); img.src = url; img.alt = 'Capa'; img.referrerPolicy = 'no-referrer';
      img.onerror = () => { c.textContent = '—'; };
      b.addEventListener('click', () => abrirCapa(url, c.item));
      b.appendChild(img); c.replaceChildren(b);
    });
  }

  // Janela no meio da tela com a capa grande e o resumo do livro embaixo.
  let capaDlg = null;
  function abrirCapa(url, {r, un, c}) {
    if (!capaDlg) {
      capaDlg = document.createElement('dialog'); capaDlg.className = 'capadlg';
      capaDlg.addEventListener('click', e => { if (e.target === capaDlg) capaDlg.close(); });
      document.body.appendChild(capaDlg);
    }
    const fechar = document.createElement('button'); fechar.type = 'button'; fechar.className = 'fechar';
    fechar.textContent = '×'; fechar.title = 'Fechar (Esc)'; fechar.setAttribute('aria-label', 'Fechar');
    fechar.addEventListener('click', () => capaDlg.close());
    const img = document.createElement('img'); img.alt = 'Capa de ' + r.desc; img.referrerPolicy = 'no-referrer';
    img.src = url;
    const grande = url.replace(/zoom=\d/, 'zoom=0').replace('-M.jpg', '-L.jpg');
    if (grande !== url) { const g = new Image(); g.referrerPolicy = 'no-referrer'; g.onload = () => { if (g.naturalWidth > img.naturalWidth) img.src = grande; }; g.src = grande; }
    const h = document.createElement('h3'); h.textContent = r.desc;
    const dl = document.createElement('dl');
    [['ISBN', r.isbn], ['Localização', r.loc || '—'], ['Última entrada', r.ent || '—'],
     ['Quantidade', nf(un)], ['Custo unitário', brl(un ? c / un : 0)]].forEach(([k, v]) => {
      const dt = document.createElement('dt'); dt.textContent = k;
      const dd = document.createElement('dd'); dd.textContent = v;
      dl.append(dt, dd);
    });
    capaDlg.replaceChildren(fechar, img, h, dl);
    capaDlg.showModal();
  }

  function buscarCapa(isbn) {
    if (!capas.has(isbn)) capas.set(isbn, new Promise(ok => { capaFila.push(() => capaAmazon(isbn).then(u => u || capaGoogle(isbn)).then(u => u || capaOpenLibrary(isbn)).catch(() => null).then(ok)); capaProx(); }));
    return capas.get(isbn);
  }

  function capaProx() {
    while (capaAtivas < 4 && capaFila.length) {
      capaAtivas++;
      capaFila.shift()().finally(() => { capaAtivas--; capaProx(); });
    }
  }

  async function capaGoogle(isbn) {
    try {
      const r = await fetch('https://www.googleapis.com/books/v1/volumes?q=isbn:' + isbn + '&fields=items(volumeInfo/imageLinks)');
      if (!r.ok) return null;
      const j = await r.json();
      for (const it of j.items || []) {
        const l = it.volumeInfo && it.volumeInfo.imageLinks;
        const u = l && (l.thumbnail || l.smallThumbnail);
        if (u) return u.replace(/^http:/, 'https:').replace('&edge=curl', '');
      }
    } catch (e) {}
    return null;
  }

  // Na Amazon o código do livro é o ISBN-10; quando não tem a capa ela devolve uma imagem de 1x1 pixel.
  function isbn10(isbn) {
    if (isbn.length === 10) return isbn.toUpperCase();
    if (!isbn.startsWith('978')) return null;
    const b = isbn.slice(3, 12);
    let s = 0;
    for (let k = 0; k < 9; k++) s += (10 - k) * +b[k];
    const d = (11 - s % 11) % 11;
    return b + (d === 10 ? 'X' : d);
  }

  function capaAmazon(isbn) {
    const i = isbn10(isbn);
    return i ? testarImagem('https://images-na.ssl-images-amazon.com/images/P/' + i + '.01.LZZZZZZZ.jpg') : Promise.resolve(null);
  }

  function capaOpenLibrary(isbn) {
    return testarImagem('https://covers.openlibrary.org/b/isbn/' + isbn + '-M.jpg?default=false');
  }

  // Carrega a imagem e só aceita se ela tiver tamanho de capa de verdade.
  function testarImagem(u) {
    return new Promise(ok => {
      const i = new Image();
      i.referrerPolicy = 'no-referrer';
      i.onload = () => ok(i.naturalWidth > 10 ? u : null);
      i.onerror = () => ok(null);
      i.src = u;
    });
  }

  function eExport(o, its) {
    try {
      const H = ['Código', 'Descrição', 'Quantidade (Mapa)', 'Valor unitário', 'Localização (Opcional)'];
      const rows = its.map(({r, un}) => ({'Código': r.isbn, 'Descrição': r.desc, 'Quantidade (Mapa)': un, 'Valor unitário': Math.round(r.custo * 100) / 100}));
      const wb = XLSX.utils.book_new(), ws = XLSX.utils.json_to_sheet(rows, {header: H});
      ws['!cols'] = [{wch: 16}, {wch: 50}, {wch: 18}, {wch: 15}, {wch: 22}];
      XLSX.utils.book_append_sheet(wb, ws, 'Modelo');
      const b = new Blob([XLSX.write(wb, {type: 'array', bookType: 'xls'})], {type: 'application/vnd.ms-excel'});
      const per = eY > 0 ? eY : eY === 0 ? 'sem-data' : 'todos';
      baixar(b, 'devolucao-' + nrm(o.ed).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + per + '.xls');
    } catch (e) { $('edmsg').textContent = 'Não consegui gerar a planilha (' + ((e && e.message) || 'erro') + ').'; }
  }

  // Planilha de coleta: ISBN, descrição, localização e quantidade total (próprio + consignado), na ordem da localização.
  function eColeta(o, its) {
    try {
      const H = ['ISBN', 'Descrição', 'Localização', 'Quantidade'];
      const rows = its.map(({r}) => ({'ISBN': r.isbn, 'Descrição': r.desc, 'Localização': r.loc || 'Sem localização', 'Quantidade': r.et || 0}));
      const wb = XLSX.utils.book_new(), ws = XLSX.utils.json_to_sheet(rows, {header: H});
      ws['!cols'] = [{wch: 16}, {wch: 50}, {wch: 22}, {wch: 12}];
      XLSX.utils.book_append_sheet(wb, ws, 'Coleta');
      const b = new Blob([XLSX.write(wb, {type: 'array', bookType: 'xlsx'})], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
      const per = eY > 0 ? eY : eY === 0 ? 'sem-data' : 'todos';
      baixar(b, 'coleta-' + nrm(o.ed).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + per + '.xlsx');
    } catch (e) { $('edmsg').textContent = 'Não consegui gerar a planilha (' + ((e && e.message) || 'erro') + ').'; }
  }

  // Custo arredondado para cima no ,99 (queima de estoque), em centavos: 35,32 -> 3599; 35,99 -> 3599; 36,00 -> 3699.
  function centavos99(custo) {
    const c = Math.round(custo * 100);
    const p = Math.floor(c / 100) * 100 + 99;
    return p >= c ? p : p + 100;
  }

  // CSV MS-DOS no modelo promoção: ISBN;;preço em centavos, linhas com CRLF.
  function ePromo(o, its) {
    let skip = 0;
    const vistos = new Set();
    const lines = [];
    its.forEach(({r}) => {
      const isbn = String(r.isbn || '').trim();
      if (!/^\d{8,14}$/.test(isbn) || !(r.custo > 0)) { skip++; return; }
      if (vistos.has(isbn)) return;
      vistos.add(isbn);
      lines.push(isbn + ';;' + centavos99(r.custo));
    });
    if (!lines.length) { $('edmsg').textContent = 'Nenhum produto com ISBN numérico e custo para exportar.'; return; }
    $('edmsg').textContent = skip ? skip + ' item(ns) ficaram de fora por não ter ISBN numérico ou custo.' : '';
    const per = eY > 0 ? eY : eY === 0 ? 'sem-data' : 'todos';
    baixar(new Blob([lines.join('\r\n') + '\r\n'], {type: 'text/csv'}),
      'promocao-custo-' + nrm(o.ed).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + per + '.csv');
  }

  ['em1', 'em2', 'etp'].forEach(id => $(id).addEventListener('input', eRender));
  $('eq').addEventListener('input', debounce(eRender, 150));
  $('eback').addEventListener('click', () => { eOpen = null; eRender(); $('eyears').scrollIntoView({behavior: 'smooth', block: 'start'}); });
  areaArquivo('edrop', 'efile', eLoad);
})();
