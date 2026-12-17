'use strict';
// ===== Capas e informações do livro pelo ISBN (usado no controle de estoque e na análise por XML) =====
// Capa: Amazon, Google Livros e Open Library, nessa ordem.
// Sinopse: Google Livros, BrasilAPI e Open Library, nessa ordem.
// Cada ISBN é buscado uma vez só enquanto a página estiver aberta.

// Deixa só dígitos (e X); devolve null se não tiver cara de ISBN (10 ou 13).
function isbnLimpo(v) {
  const cod = String(v || '').replace(/[^\dX]/gi, '').toUpperCase();
  return /^(\d{9}[\dX]|\d{13})$/.test(cod) ? cod : null;
}

// Chama fn(el) só quando el aparece na tela (ou logo, se o navegador não souber observar).
const quandoVisivel = (() => {
  const fns = new WeakMap();
  const obs = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    obs.unobserve(e.target);
    const fn = fns.get(e.target); fns.delete(e.target);
    if (fn) fn(e.target);
  }), {rootMargin: '200px 0px'}) : null;
  return (el, fn) => { if (obs) { fns.set(el, fn); obs.observe(el); } else fn(el); };
})();

const Livros = (() => {
  // Fila: no máximo 4 buscas ao mesmo tempo.
  const fila = [];
  let ativas = 0;
  function enfileirar(tarefa) {
    return new Promise(ok => {
      fila.push(() => tarefa().catch(() => null).then(ok));
      prox();
    });
  }
  function prox() {
    while (ativas < 4 && fila.length) {
      ativas++;
      fila.shift()().finally(() => { ativas--; prox(); });
    }
  }

  const memo = (cache, fn) => isbn => {
    if (!cache.has(isbn)) cache.set(isbn, enfileirar(() => fn(isbn)));
    return cache.get(isbn);
  };

  async function json(u) {
    try { const r = await fetch(u); return r.ok ? await r.json() : null; } catch (e) { return null; }
  }

  // Uma chamada só ao Google Livros por ISBN, usada pela capa e pela sinopse.
  const gCache = new Map();
  function google(isbn) {
    if (!gCache.has(isbn)) gCache.set(isbn, json('https://www.googleapis.com/books/v1/volumes?q=isbn:' + isbn + '&fields=items(volumeInfo(description,authors,publisher,imageLinks))')
      .then(j => ((j && j.items) || []).map(i => i.volumeInfo).filter(Boolean)));
    return gCache.get(isbn);
  }

  // Na Amazon o código do livro é o ISBN-10; quando não tem a capa ela devolve uma imagem de 1x1 pixel.
  function isbn10(isbn) {
    if (isbn.length === 10) return isbn;
    if (!isbn.startsWith('978')) return null;
    const b = isbn.slice(3, 12);
    let s = 0;
    for (let k = 0; k < 9; k++) s += (10 - k) * +b[k];
    const d = (11 - s % 11) % 11;
    return b + (d === 10 ? 'X' : d);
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

  async function capaGoogle(isbn) {
    for (const v of await google(isbn)) {
      const l = v.imageLinks, u = l && (l.thumbnail || l.smallThumbnail);
      if (u) return u.replace(/^http:/, 'https:').replace('&edge=curl', '');
    }
    return null;
  }

  const capa = memo(new Map(), async isbn => {
    const i10 = isbn10(isbn);
    return (i10 && await testarImagem('https://images-na.ssl-images-amazon.com/images/P/' + i10 + '.01.LZZZZZZZ.jpg'))
      || await capaGoogle(isbn)
      || await testarImagem('https://covers.openlibrary.org/b/isbn/' + isbn + '-M.jpg?default=false');
  });

  // {sinopse, autores, editora}: o que achar; campos vazios ficam ''.
  const info = memo(new Map(), async isbn => {
    const out = {sinopse: '', autores: '', editora: ''};
    const junta = (k, v) => { if (!out[k] && v) out[k] = String(v).trim(); };
    const autores = a => Array.isArray(a) ? a.filter(Boolean).join(', ') : '';

    for (const v of await google(isbn)) { junta('sinopse', v.description); junta('autores', autores(v.authors)); junta('editora', v.publisher); }
    if (!out.sinopse || !out.autores) {
      const b = await json('https://brasilapi.com.br/api/isbn/v1/' + isbn);
      if (b) { junta('sinopse', b.synopsis); junta('autores', autores(b.authors)); junta('editora', b.publisher); }
    }
    if (!out.sinopse) {
      const ed = await json('https://openlibrary.org/isbn/' + isbn + '.json');
      const w = ed && ed.works && ed.works[0] && ed.works[0].key;
      const d = x => x && (typeof x === 'string' ? x : x.value);
      junta('sinopse', d(ed && ed.description));
      if (!out.sinopse && w) junta('sinopse', d((await json('https://openlibrary.org' + w + '.json') || {}).description));
    }
    out.sinopse = out.sinopse.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return out;
  });

  const amazon = isbn => 'https://www.amazon.com.br/s?k=' + isbn + '&i=stripbooks';

  return {capa, info, amazon};
})();

// Janela no meio da tela com a capa grande; embaixo o título e os pares [rótulo, valor].
const abrirCapa = (() => {
  let dlg = null;
  return (url, titulo, pares) => {
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.className = 'capadlg';
      dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
      document.body.appendChild(dlg);
    }
    const fechar = document.createElement('button'); fechar.type = 'button'; fechar.className = 'fechar';
    fechar.textContent = '×'; fechar.title = 'Fechar (Esc)'; fechar.setAttribute('aria-label', 'Fechar');
    fechar.addEventListener('click', () => dlg.close());
    const img = document.createElement('img'); img.alt = 'Capa de ' + titulo; img.referrerPolicy = 'no-referrer';
    img.src = url;
    const grande = url.replace(/zoom=\d/, 'zoom=0').replace('-M.jpg', '-L.jpg');
    if (grande !== url) { const gi = new Image(); gi.referrerPolicy = 'no-referrer'; gi.onload = () => { if (gi.naturalWidth > img.naturalWidth) img.src = grande; }; gi.src = grande; }
    const h = document.createElement('h3'); h.textContent = titulo;
    const dl = document.createElement('dl');
    pares.forEach(([k, v]) => {
      const dt = document.createElement('dt'); dt.textContent = k;
      const dd = document.createElement('dd'); dd.textContent = v;
      dl.append(dt, dd);
    });
    dlg.replaceChildren(fechar, img, h, dl);
    dlg.showModal();
  };
})();

// Miniatura de capa dentro de el; clicar abre a janela grande com titulo e pares().
function miniCapa(el, isbn, titulo, pares) {
  el.classList.add('busca');
  Livros.capa(isbn).then(url => {
    el.classList.remove('busca');
    if (!url) { el.textContent = '—'; el.title = 'Capa não encontrada'; return; }
    const b = document.createElement('button');
    b.type = 'button'; b.title = 'Ver a capa maior';
    const img = document.createElement('img'); img.src = url; img.alt = 'Capa'; img.referrerPolicy = 'no-referrer';
    img.onerror = () => { el.textContent = '—'; };
    b.addEventListener('click', () => abrirCapa(url, titulo, pares()));
    b.appendChild(img); el.replaceChildren(b);
  });
}
