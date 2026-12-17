'use strict';
// ===== Precificação por XML =====
(() => {
  let items = [], tot = {vProd: 0, vNF: 0, num: ''}, ov = {};

  function load(text) {
    $('err').textContent = '';
    const doc = lerXml(text);
    const dets = doc ? [...doc.getElementsByTagNameNS('*', 'det')] : [];
    const t = doc && doc.getElementsByTagNameNS('*', 'ICMSTot')[0];
    if (!dets.length || !t) { $('err').textContent = 'Não consegui ler esse arquivo como NF-e. Confira se é o XML da nota.'; return; }
    tot = {vProd: num(g(t, 'vProd')), vNF: num(g(t, 'vNF')), num: g(doc, 'nNF')};
    items = dets.map(d => {
      const p = d.getElementsByTagNameNS('*', 'prod')[0];
      const qtd = num(g(p, 'qCom')), unit = num(g(p, 'vUnCom')), bruto = num(g(p, 'vProd')), desc = num(g(p, 'vDesc'));
      return {cod: g(p, 'cProd'), ean: g(p, 'cEAN'), nome: g(p, 'xProd'), qtd, unit, itemPct: desc > 0 && bruto > 0 ? desc / bruto : null};
    });
    const nota = tot.vProd > 0 ? 1 - tot.vNF / tot.vProd : 0;
    ov = {};
    $('pct').value = (nota * 100).toFixed(2);
    $('sNum').textContent = tot.num || '—';
    $('sProd').textContent = brl(tot.vProd);
    $('sNF').textContent = brl(tot.vNF);
    $('sPct').textContent = pc(nota);
    const com = items.filter(i => i.itemPct !== null).length;
    $('note').textContent = com ? com + ' item(ns) com desconto próprio no XML: usei o desconto do item, não o da nota.' : '';
    $('out').hidden = false;
    render();
  }

  function calc() {
    const nota = num($('pct').value) / 100, m = num($('mult').value), r = $('r90').checked;
    return items.map((i, k) => {
      const p = i.itemPct !== null ? i.itemPct : nota;
      const custo = i.unit * (1 - p);
      let v = custo * m;
      if (r && v > 0) { let x = Math.floor(v) + 0.9; if (x < v) x += 1; v = x; }
      const sug = Math.round(v * 100) / 100;
      const venda = ov[k] !== undefined ? ov[k] : sug;
      return {...i, p, custo, sug, venda, editado: ov[k] !== undefined, proprio: i.itemPct !== null};
    });
  }

  function render() {
    const frag = document.createDocumentFragment();
    calc().forEach((i, k) => {
      const tr = document.createElement('tr');
      td(tr, k + 1); td(tr, i.cod, 'l'); td(tr, i.ean, 'l'); td(tr, i.nome, 'l d');
      td(tr, i.qtd.toLocaleString('pt-BR')); td(tr, brl(i.unit));
      const tdp = td(tr, pc(i.p) + (i.proprio ? ' •' : ''));
      if (i.proprio) tdp.title = 'Desconto informado no XML para este item';
      td(tr, brl(i.custo));

      const tv = td(tr, '', 'v'), inp = document.createElement('input');
      const tdDesc = td(tr, ''), tdMarg = td(tr, '');
      inp.type = 'number'; inp.step = '0.01'; inp.min = '0';
      inp.value = i.venda.toFixed(2);
      inp.className = 'pv' + (i.editado ? ' ed' : '');
      const upd = () => {
        const v = num(inp.value);
        tdDesc.textContent = i.unit > 0 ? pc(1 - v / i.unit) : '—';
        tdMarg.textContent = v > 0 ? pc((v - i.custo) / v) : '—';
      };
      inp.addEventListener('input', () => { ov[k] = num(inp.value); inp.classList.add('ed'); upd(); });
      upd();
      tv.appendChild(inp);
      frag.appendChild(tr);
    });
    $('rows').replaceChildren(frag);
  }

  function exportarExcel() {
    const rows = calc().map((i, k) => ({
      '#': k + 1, 'Código': i.cod, 'EAN': i.ean, 'Descrição': i.nome, 'Qtd': i.qtd,
      'Preço de capa': i.unit, 'Desconto %': Math.round(i.p * 10000) / 100,
      'Custo real': Math.round(i.custo * 100) / 100, 'Preço de venda': i.venda,
      'Desconto ao cliente %': i.unit > 0 ? Math.round((1 - i.venda / i.unit) * 10000) / 100 : 0,
      'Margem %': i.venda > 0 ? Math.round((i.venda - i.custo) / i.venda * 10000) / 100 : 0
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Precificação');
    const buf = new Blob([XLSX.write(wb, {type: 'array', bookType: 'xlsx'})], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    baixar(buf, 'precificacao-nota-' + (tot.num || 'xml') + '.xlsx');
  }

  // CSV do modelo promoção: ISBN;;preço em centavos
  function exportarPromocao() {
    let skip = 0;
    const lines = calc().map(i => {
      const c = /^\d{8,14}$/.test(i.ean) ? i.ean : /^\d+$/.test(i.cod) ? i.cod : '';
      if (!c || !(i.venda > 0)) { skip++; return null; }
      return c + ';;' + Math.round(i.venda * 100);
    }).filter(Boolean);
    $('note').textContent = skip ? skip + ' item(ns) ficaram de fora por não ter ISBN numérico ou preço.' : '';
    baixar(new Blob([lines.join('\r\n') + '\r\n'], {type: 'text/csv'}), 'promocao-nota-' + (tot.num || 'xml') + '.csv');
  }

  ['pct', 'mult', 'r90'].forEach(id => $(id).addEventListener('input', render));
  $('clr').addEventListener('click', () => { ov = {}; render(); });
  $('exp').addEventListener('click', () => {
    try { exportarExcel(); } catch (e) { $('note').textContent = 'Não consegui gerar a planilha (' + ((e && e.message) || 'erro') + ').'; }
  });
  $('exp2').addEventListener('click', exportarPromocao);
  areaArquivo('drop', 'file', f => f.text().then(load));
})();
