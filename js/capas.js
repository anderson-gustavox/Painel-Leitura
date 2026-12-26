'use strict';
// ===== Capas e informações do livro pelo ISBN (usado no controle de estoque e na análise por XML) =====
// Capa: Amazon, Google Livros e Open Library, nessa ordem.
// Sinopse: Google Livros, BrasilAPI e Open Library, consultados juntos; se não houver em português, é traduzida.
// O resultado fica guardado no navegador (localStorage), então o mesmo ISBN abre na hora da próxima vez.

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
  }), {rootMargin: '800px 0px'}) : null;
  return (el, fn) => { if (obs) { fns.set(el, fn); obs.observe(el); } else fn(el); };
})();

const Livros = (() => {
  // Filas separadas: capa (rápida, só imagem) não espera atrás da sinopse (várias consultas).
  function fila(max) {
    const f = [];
    let ativas = 0;
    const prox = () => {
      while (ativas < max && f.length) {
        ativas++;
        f.shift()().finally(() => { ativas--; prox(); });
      }
    };
    return tarefa => new Promise(ok => { f.push(() => tarefa().catch(() => null).then(ok)); prox(); });
  }
  const filaCapa = fila(8), filaInfo = fila(6);

  // Guarda no navegador o que já foi achado, para a próxima vez abrir na hora.
  // Achou: 60 dias. Não achou: 7 dias (pode aparecer depois).
  const DIA = 864e5;
  function lerGuardado(tipo, isbn) {
    try {
      const x = JSON.parse(localStorage.getItem('livro:' + tipo + ':' + isbn));
      if (x && Date.now() - x.t < (x.ok ? 60 : 7) * DIA) return x;
    } catch (e) {}
    return null;
  }
  function guardar(tipo, isbn, v, ok) {
    try { localStorage.setItem('livro:' + tipo + ':' + isbn, JSON.stringify({t: Date.now(), ok, v})); } catch (e) {}
  }

  const memo = (tipo, fila, achou, fn) => {
    const cache = new Map();
    return isbn => {
      if (!cache.has(isbn)) {
        const g = lerGuardado(tipo, isbn);
        const ctx = {falhou: false}; // fn marca quando a conexão falhou
        cache.set(isbn, g ? Promise.resolve(g.v) : fila(() => fn(isbn, ctx)).then(v => {
          const ok = achou(v);
          if (ok || (navigator.onLine !== false && !ctx.falhou)) guardar(tipo, isbn, v, ok); // sem conexão não grava como "não achou"
          else cache.delete(isbn); // e tenta de novo na próxima vez
          return v;
        }));
      }
      return cache.get(isbn);
    };
  };

  async function json(u, ctx) {
    try { const r = await fetch(u); if (r.status >= 500 && ctx) ctx.falhou = true; return r.ok ? await r.json() : null; } catch (e) { if (ctx) ctx.falhou = true; return null; }
  }

  // Google Livros: se ele recusar (sem cota), para de tentar por 6 horas, porque cada recusa demora mais de 1 segundo.
  let googleOff = +(localStorage.getItem('livro:googleOff') || 0) > Date.now();
  const gCache = new Map();
  function google(isbn) {
    if (googleOff) return Promise.resolve([]);
    if (!gCache.has(isbn)) gCache.set(isbn, (async () => {
      try {
        const r = await fetch('https://www.googleapis.com/books/v1/volumes?q=isbn:' + isbn + '&fields=items(volumeInfo(description,authors,publisher,imageLinks))');
        if (r.status === 429 || r.status === 403) {
          googleOff = true;
          try { localStorage.setItem('livro:googleOff', Date.now() + 6 * 36e5); } catch (e) {}
          return [];
        }
        const j = r.ok ? await r.json() : null;
        return ((j && j.items) || []).map(i => i.volumeInfo).filter(Boolean);
      } catch (e) { gCache.delete(isbn); const v = []; v.falhou = true; return v; }
    })());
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
  function testarImagem(u, ctx) {
    return new Promise(ok => {
      const i = new Image();
      i.referrerPolicy = 'no-referrer';
      i.onload = () => ok(i.naturalWidth > 10 ? u : null);
      i.onerror = () => { if (ctx) ctx.falhou = true; ok(null); };
      i.src = u;
    });
  }

  async function capaGoogle(isbn, ctx) {
    const vs = await google(isbn);
    if (vs.falhou) ctx.falhou = true;
    for (const v of vs) {
      const l = v.imageLinks, u = l && (l.thumbnail || l.smallThumbnail);
      if (u) return u.replace(/^http:/, 'https:').replace('&edge=curl', '');
    }
    return null;
  }

  const capa = memo('capa', filaCapa, v => !!v, async (isbn, ctx) => {
    const i10 = isbn10(isbn);
    return (i10 && await testarImagem('https://images-na.ssl-images-amazon.com/images/P/' + i10 + '.01.LZZZZZZZ.jpg', ctx)) // sem capa ela responde 1x1; erro aqui é falha de conexão
      || await capaGoogle(isbn, ctx)
      || await testarImagem('https://covers.openlibrary.org/b/isbn/' + isbn + '-M.jpg?default=false');
  });

  async function openLibrary(isbn, ctx) {
    const ed = await json('https://openlibrary.org/isbn/' + isbn + '.json', ctx);
    const d = x => x && (typeof x === 'string' ? x : x.value);
    const desc = d(ed && ed.description);
    if (desc) return desc;
    const w = ed && ed.works && ed.works[0] && ed.works[0].key;
    return w ? d((await json('https://openlibrary.org' + w + '.json', ctx) || {}).description) : '';
  }

  // Sinopse só vale em português: conta palavras comuns de cada língua (Open Library costuma trazer em inglês).
  const PT = new Set('de que o a os as do da dos das em um uma para com não é se por mais como seu sua seus suas ao no na nos nas ele ela eles são também sobre pelo pela foi já está muito quando sem até isso este esta essa ou mas vida livro obra'.split(' '));
  const EN = new Set('the and of to in is that it for with as his her this on be are was by from an you your their they which have has book life'.split(' '));
  const ES = new Set('el los las y del en un una por con su sus es para libro pero muy cuando sin hasta lo le'.split(' '));
  function emPortugues(t) {
    const ps = t.toLowerCase().match(/[a-zà-úç]+/g) || [];
    let pt = 0, en = 0, es = 0;
    ps.forEach(w => { if (PT.has(w)) pt++; if (EN.has(w)) en++; if (ES.has(w)) es++; });
    if (/[ãõç]/.test(t)) pt += 2;
    return pt >= 3 && pt > en && pt > es;
  }

  // Tradução automática para português: Google Tradutor; se ele recusar, MyMemory. Devolve {texto, de} ou null.
  // Os textos vão em pedaços (cortados no fim das frases) porque os tradutores têm limite de tamanho.
  function pedacos(t, max) {
    const frases = t.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [t];
    const out = [];
    let cur = '';
    frases.forEach(f => {
      while (f.length > max) { out.push(f.slice(0, max)); f = f.slice(max); }
      if ((cur + f).length > max) { if (cur) out.push(cur); cur = f; } else cur += f;
    });
    if (cur.trim()) out.push(cur);
    return out.map(x => x.trim()).filter(Boolean);
  }
  async function tradGoogle(t) {
    const ps = await Promise.all(pedacos(t, 1500).map(async q => {
      const r = await fetch('https://clients5.google.com/translate_a/t?client=dict-chrome-ex&sl=auto&tl=pt&q=' + encodeURIComponent(q));
      if (!r.ok) throw new Error('google ' + r.status);
      const j = await r.json(), x = Array.isArray(j[0]) ? j[0] : j;
      return {texto: String(x[0] || ''), de: String(x[1] || '')};
    }));
    return {texto: ps.map(x => x.texto).join(' '), de: ps[0] && ps[0].de};
  }
  async function tradMyMemory(t, de) {
    const ps = await Promise.all(pedacos(t, 450).map(async q => {
      const r = await fetch('https://api.mymemory.translated.net/get?mt=1&langpair=' + (de || 'en') + '|pt-BR&q=' + encodeURIComponent(q));
      const j = r.ok ? await r.json() : null;
      if (!j || j.responseStatus !== 200 || !j.responseData || !j.responseData.translatedText) throw new Error('mymemory');
      return j.responseData.translatedText;
    }));
    return {texto: ps.join(' '), de: de || 'en'};
  }
  async function traduzir(t, de) {
    for (const f of [() => tradGoogle(t), () => tradMyMemory(t, de)]) {
      try { const r = await f(); if (r.texto && emPortugues(r.texto)) return r; } catch (e) {}
    }
    return null;
  }
  function lingua(t) {
    const ps = t.toLowerCase().match(/[a-zà-úç]+/g) || [];
    let en = 0, es = 0;
    ps.forEach(w => { if (EN.has(w)) en++; if (ES.has(w)) es++; });
    return es > en ? 'es' : 'en';
  }

  // {sinopse, autores, editora, traduzida, original}: as três fontes são consultadas ao mesmo tempo.
  // Sinopse: a primeira em português; se nenhuma estiver, a primeira que houver, traduzida para o português.
  // traduzida: língua de origem ('en', 'es'...) quando foi traduzida; original: 'en'... quando não deu para traduzir.
  const info = memo('info4', filaInfo, v => !!(v && v.sinopse), async (isbn, ctx) => {
    const [gl, br, ol] = await Promise.all([google(isbn), json('https://brasilapi.com.br/api/isbn/v1/' + isbn, ctx), openLibrary(isbn, ctx)]);
    if (gl.falhou) ctx.falhou = true;
    const out = {sinopse: '', autores: '', editora: '', traduzida: '', original: ''};
    const limpa = v => String(v || '').replace(/<[^>]+>/g, ' ').replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, '$1').replace(/\s+/g, ' ').trim(); // tira HTML e marcação **negrito**
    const junta = (k, v) => { v = limpa(v); if (!out[k] && v) out[k] = v; };
    const autores = a => Array.isArray(a) ? a.filter(Boolean).join(', ') : '';
    const sinopses = [];
    gl.forEach(v => { sinopses.push(v.description); junta('autores', autores(v.authors)); junta('editora', v.publisher); });
    if (br) { sinopses.push(br.synopsis); junta('autores', autores(br.authors)); junta('editora', br.publisher); }
    sinopses.push(ol);
    const lista = sinopses.map(limpa).filter(t => t.length > 20);
    const pt = lista.find(emPortugues);
    if (pt) out.sinopse = pt;
    else if (lista.length) {
      const orig = lista[0], tr = await traduzir(orig, lingua(orig));
      if (tr) { out.sinopse = tr.texto; out.traduzida = tr.de || lingua(orig); }
      else { out.sinopse = orig; out.original = lingua(orig); }
    }
    return out;
  });

  const LINGUAS = {en: 'inglês', es: 'espanhol', fr: 'francês', it: 'italiano', de: 'alemão'};
  const nomeLingua = c => LINGUAS[String(c || '').slice(0, 2)] || 'outra língua';

  const amazon = isbn => 'https://www.amazon.com.br/s?k=' + isbn + '&i=stripbooks';

  return {capa, info, amazon, nomeLingua};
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
