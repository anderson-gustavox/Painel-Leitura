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

  // Capa pelo ISBN (js/capas.js): só busca quando a linha aparece na tela, depois de abrir a editora.
  function capaCel(tr, isbn, {r, un, c}) {
    const cel = td(tr, '', 'l capa');
    const cod = isbnLimpo(isbn);
    if (!cod) return;
    quandoVisivel(cel, () => miniCapa(cel, cod, r.desc, () => [
      ['ISBN', r.isbn], ['Localização', r.loc || '—'], ['Última entrada', r.ent || '—'],
      ['Quantidade', nf(un)], ['Custo unitário', brl(un ? c / un : 0)]]));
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
