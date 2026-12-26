'use strict';
// ===== Conferência física da nota =====
// Cada bipagem atualiza só a linha do livro bipado (e os totais), em vez de redesenhar a tabela inteira.
(() => {
  let cI = [], cMap = {}, cF = {}, cH = [], cX = {}, cNum = '', cChave = '';
  const linhas = new Map(); // chave do item -> {tr, inp, sit}

  const cMsg = (t, bad) => { const m = $('cmsg'); m.textContent = t; m.style.color = bad ? 'var(--warn)' : 'var(--certo)'; };

  let ac;
  function beep(ok) {
    if (!$('csom').checked) return;
    try {
      ac = ac || new AudioContext();
      const o = ac.createOscillator(), gn = ac.createGain();
      o.frequency.value = ok ? 880 : 220; gn.gain.value = .08;
      o.connect(gn); gn.connect(ac.destination);
      o.start(); o.stop(ac.currentTime + (ok ? .07 : .3));
    } catch (e) {}
  }

  const cSave = () => guardarLocal(cChave, JSON.stringify({f: cF, x: cX, h: cH}));
  // Outra aba com a mesma nota gravou: pega as leituras dela, para uma não apagar as da outra.
  addEventListener('storage', e => {
    if (!cChave || e.key !== cChave || !e.newValue) return;
    try { const s = JSON.parse(e.newValue); cF = s.f || {}; cX = s.x || {}; cH = s.h || []; } catch (x) { return; }
    cI.forEach(cRow); cStats();
  });

  function cLoad(text) {
    const doc = lerXml(text);
    const dets = doc ? [...doc.getElementsByTagNameNS('*', 'det')] : [];
    if (!dets.length) { $('cerr').textContent = 'Não consegui ler esse XML.'; return; }
    $('cerr').textContent = ''; $('cmsg').textContent = '';
    cI = []; cMap = {}; cF = {}; cX = {}; cH = [];
    const isb = s => /^\d{8,14}$/.test(s);
    dets.forEach(d => {
      const p = d.getElementsByTagNameNS('*', 'prod')[0];
      const ean = g(p, 'cEAN'), trib = g(p, 'cEANTrib'), cod = g(p, 'cProd');
      const k = isb(ean) ? ean : isb(trib) ? trib : cod, q = num(g(p, 'qCom'));
      if (cMap[k]) cMap[k].q += q;
      else { const it = {k, cod, ean: isb(ean) ? ean : '', nome: g(p, 'xProd'), q}; cMap[k] = it; cI.push(it); }
      [ean, trib, cod].forEach(a => { if (a && !cMap[a]) cMap[a] = cMap[k]; });
    });
    cNum = g(doc, 'nNF');
    // Fornecedores diferentes repetem o número da nota: a chave leva o CNPJ e a série.
    const emit = doc.getElementsByTagNameNS('*', 'emit')[0], velha = 'conf:' + cNum;
    cChave = 'conf:' + [emit ? g(emit, 'CNPJ') || g(emit, 'CPF') : '', g(doc, 'serie'), cNum].join(':');
    try {
      let s = JSON.parse(localStorage.getItem(cChave) || 'null');
      if (!s) { // salva só pelo número, antes de a chave mudar: vale se os livros forem desta nota
        const v = JSON.parse(localStorage.getItem(velha) || 'null'), ks = Object.keys((v && v.f) || {});
        if (ks.length && ks.every(k => cMap[k])) { s = v; if (guardarLocal(cChave, JSON.stringify(v))) localStorage.removeItem(velha); }
      }
      if (s) { cF = s.f || {}; cX = s.x || {}; cH = s.h || []; cMsg('Conferência anterior desta nota restaurada.'); }
    } catch (e) {}
    $('cNum').textContent = cNum || '—';
    $('cout').hidden = false;
    cBuild();
  }

  // Monta a tabela uma vez por nota.
  function cBuild() {
    linhas.clear();
    const frag = document.createDocumentFragment();
    cI.forEach((it, n) => {
      const tr = document.createElement('tr');
      td(tr, n + 1); td(tr, it.ean || it.cod, 'l'); td(tr, it.nome, 'l d'); td(tr, it.q);
      const tdf = td(tr, ''), inp = document.createElement('input');
      inp.type = 'number'; inp.min = '0'; inp.className = 'fi';
      inp.title = 'Quantidade física. Digite um número e aperte Enter para ajustar direto';
      inp.addEventListener('change', () => cSet(it, Math.max(0, parseInt(inp.value) || 0)));
      tdf.appendChild(inp);
      const sit = td(tr, '');
      const t2 = td(tr, '');
      [['−', 'Tira 1 unidade do físico', -1], ['+', 'Soma 1 unidade ao físico', 1], ['✓', 'Marca como conferido: físico igual à nota', 0]].forEach(([t, ti, s]) => {
        const b = document.createElement('button');
        b.className = 'qb'; b.textContent = t; b.title = ti;
        b.addEventListener('click', () => cSet(it, s === 0 ? it.q : Math.max(0, (cF[it.k] || 0) + s)));
        t2.appendChild(b);
      });
      linhas.set(it.k, {tr, inp, sit});
      cRow(it);
      frag.appendChild(tr);
    });
    $('crows').replaceChildren(frag);
    cStats();
  }

  // Atualiza a aparência de uma linha.
  function cRow(it) {
    const r = linhas.get(it.k); if (!r) return;
    const f = cF[it.k] || 0, d = f - it.q;
    r.tr.className = f === it.q ? 'ok' : f > it.q ? 'over' : '';
    r.inp.value = f;
    r.sit.textContent = f === it.q ? 'Concluído ✓' : f === 0 ? 'Não bipado' : d < 0 ? 'Faltam ' + (-d) : 'Passou ' + d;
  }

  // Recalcula totais, barra de progresso e avisos.
  function cStats() {
    let tot = 0, ok = 0, done = 0, over = 0;
    cI.forEach(it => {
      const f = cF[it.k] || 0;
      tot += it.q; ok += Math.min(f, it.q);
      if (f === it.q) done++;
      if (f > it.q) over += f - it.q;
    });
    const p = tot ? Math.round(ok / tot * 1000) / 10 : 0;
    $('cbar').style.width = p + '%';
    $('cpct').textContent = p.toLocaleString('pt-BR') + '%';
    $('cUn').textContent = ok + ' / ' + tot;
    $('cIt').textContent = done + ' / ' + cI.length;
    const ex = Object.entries(cX);
    $('cextra').textContent = (ex.length ? 'Fora da nota: ' + ex.map(([c, n]) => c + ' ×' + n).join(' · ') + '. ' : '') + (over ? 'Unidades a mais do que a nota: ' + over + '.' : '');
    if (tot && ok === tot && !over && !ex.length) cMsg('Tudo conferido ✓ O físico bate com a nota.');
    $('cscan').focus();
  }

  // Atualiza a linha do item, os totais e rola até ela.
  function cTouch(it) {
    cRow(it); cStats();
    const r = linhas.get(it.k);
    if (r) r.tr.scrollIntoView({block: 'nearest'});
  }

  function cSet(it, v) {
    const d = v - (cF[it.k] || 0);
    if (d) { cH.push({k: it.k, q: d}); cF[it.k] = v; cSave(); }
    cTouch(it);
  }

  function cScan(raw) {
    let s = raw.trim(); if (!s) return;
    let q = parseInt($('cq').value) || 1;
    const m = s.match(/^(\d+)\*(.+)$/);
    if (m) { q = parseInt(m[1]); s = m[2].trim(); }
    const it = cMap[s];
    if (!$('ckeep').checked) $('cq').value = 1;
    if (!it) {
      cX[s] = (cX[s] || 0) + q; cH.push({x: s, q});
      cMsg('Código ' + s + ' NÃO está na nota!', true); beep(false);
      cSave(); cStats();
    } else {
      cF[it.k] = (cF[it.k] || 0) + q; cH.push({k: it.k, q});
      const f = cF[it.k];
      cMsg(it.nome + ': ' + f + ' de ' + it.q, f > it.q); beep(f <= it.q);
      cSave(); cTouch(it);
    }
  }

  function cUndo() {
    const h = cH.pop(); if (!h) return;
    if (h.x) { cX[h.x] -= h.q; if (cX[h.x] <= 0) delete cX[h.x]; }
    else cF[h.k] = (cF[h.k] || 0) - h.q;
    cSave(); cMsg('Última ação desfeita.');
    if (h.k && cMap[h.k]) cTouch(cMap[h.k]); else cStats();
  }

  $('cscan').addEventListener('keydown', e => { if (e.key === 'Enter') { const v = e.target.value; e.target.value = ''; cScan(v); } });
  $('cundo').addEventListener('click', cUndo);
  let rt;
  $('creset').addEventListener('click', e => {
    const b = e.target;
    if (b.dataset.arm) {
      cF = {}; cX = {}; cH = []; cSave(); cMsg('Conferência zerada.');
      b.textContent = 'Zerar conferência'; delete b.dataset.arm;
      cI.forEach(cRow); cStats();
    } else {
      b.dataset.arm = 1; b.textContent = 'Clique de novo para zerar';
      clearTimeout(rt);
      rt = setTimeout(() => { b.textContent = 'Zerar conferência'; delete b.dataset.arm; }, 3000);
    }
  });
  areaArquivo('cdrop', 'cfile', f => f.arrayBuffer().then(b => cLoad(textoXml(new Uint8Array(b)))));
})();
