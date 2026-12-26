'use strict';
// ===== Análise por XML: análise do conteúdo (capa, preços, sinopse) + precificação =====
// Também é usada pela análise em lote (lote.js), que abre cada nota com Analise.mostrar.
const Analise = (() => {
  let items = [], tot = {vProd: 0, vNF: 0, num: ''}, ov = {};

  function load(text) {
    $('err').textContent = '';
    const n = lerNFe(text);
    if (!n) { $('err').textContent = 'Não consegui ler esse arquivo como NF-e. Confira se é o XML da nota.'; return; }
    mostrar(n);
  }

  function mostrar(n) {
    tot = {vProd: n.vProd, vNF: n.vNF, num: n.num};
    items = n.itens;
    const nota = tot.vProd > 0 ? 1 - tot.vNF / tot.vProd : 0;
    ov = {};
    // Itens sem desconto próprio: o que sobra do desconto da nota depois de tirar o que já é dos outros itens.
    const sem = items.filter(i => i.itemPct === null), base = sem.reduce((s, i) => s + i.bruto, 0);
    const resto = sem.length < items.length && base > 0 ? (tot.vProd - tot.vNF - items.reduce((s, i) => s + (i.itemPct !== null ? i.desc : 0), 0)) / base : nota;
    $('pct').value = (Math.round(resto * 10000) / 100 || 0).toFixed(2);
    $('sNum').textContent = tot.num || '—';
    $('sProd').textContent = brl(tot.vProd);
    $('sNF').textContent = brl(tot.vNF);
    $('sPct').textContent = pc(nota);
    const com = items.filter(i => i.itemPct !== null).length;
    $('note').textContent = com ? com + ' item(ns) com desconto próprio no XML: usei o desconto do item, não o da nota.' : '';
    $('out').hidden = false;
    natureza(n.natOp);
    analise();
    render();
    atualizarFlut();
  }

  // ===== Natureza da operação, pelo CFOP de cada item =====
  // Nota de consignação não leva preço: a precificação some, mas pode ser aberta pelo botão.
  let consig = false;
  function natureza(natOp) {
    const cl = Cfop.daNota(items.map(i => i.cfop)), lista = cl.lista;
    const box = $('natop'), frag = document.createDocumentFragment();
    const tit = document.createElement('span'); tit.className = 'nt'; tit.textContent = 'Natureza da operação';
    frag.appendChild(tit);
    lista.forEach(x => {
      const l = document.createElement('div'); l.className = 'nl';
      const b = document.createElement('b'); b.className = 'nb ' + (x.info ? x.info.tipo : 'outra');
      b.textContent = x.info ? x.info.nome : 'CFOP não encontrado';
      const c = document.createElement('span'); c.className = 'nc';
      c.textContent = 'CFOP ' + (x.info ? x.info.cfop : x.codigo || '—');
      const d = document.createElement('span'); d.className = 'nd';
      d.textContent = x.info ? x.info.descricao + (x.info.obs ? ' (' + x.info.obs + ')' : '') : 'Esse CFOP não está na tabela.';
      l.append(b, c, d);
      if (lista.length > 1) { const q = document.createElement('span'); q.className = 'nq'; q.textContent = x.n + (x.n === 1 ? ' item' : ' itens'); l.appendChild(q); }
      frag.appendChild(l);
    });
    if (natOp) { const n = document.createElement('small'); n.className = 'nn'; n.textContent = 'Natureza escrita na nota: ' + natOp; frag.appendChild(n); }
    box.replaceChildren(frag);
    consig = cl.consignacao;
    mostrarPrec(!consig);
  }
  function mostrarPrec(sim) {
    $('precArea').hidden = !sim;
    $('out').classList.toggle('semprec', !sim);
    $('nconsig').hidden = !consig;
    $('vprec').textContent = sim ? 'Ocultar precificação' : 'Exibir precificação mesmo assim';
    $('nconsig').querySelector('span').textContent = sim
      ? 'Nota de consignação: consignação não leva preço, mas a precificação está aberta.'
      : 'Nota de consignação: consignação não leva preço, então a precificação está oculta.';
  }

  function calc() {
    const nota = num($('pct').value) / 100, m = num($('mult').value), r = $('r90').checked;
    return items.map((i, k) => {
      const p = i.itemPct !== null ? i.itemPct : nota;
      const custo = i.unit * (1 - p);
      let v = custo * m;
      if (r && v > 0) { let x = Math.floor(v) + 0.9; if (x < v - 1e-6) x += 1; v = x; }
      const sug = Math.round(v * 100) / 100;
      const venda = ov[k] !== undefined ? ov[k] : sug;
      return {...i, p, custo, sug, venda, editado: ov[k] !== undefined, proprio: i.itemPct !== null};
    });
  }

  function render() {
    const frag = document.createDocumentFragment(), lista = calc();
    lista.forEach((i, k) => {
      const tr = document.createElement('tr'); tr.id = 'prow-' + k;
      const tn = td(tr, ''), vb = document.createElement('button');
      vb.type = 'button'; vb.className = 'nlink'; vb.textContent = k + 1; vb.title = 'Voltar a este livro na análise do conteúdo';
      vb.addEventListener('click', () => irAnalise(k));
      tn.appendChild(vb);
      td(tr, i.cod, 'l'); td(tr, i.ean, 'l'); td(tr, i.nome, 'l d');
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
    atualizarAnalise(lista);
  }

  // ===== Análise do conteúdo =====
  // Um card por livro. Capa e sinopse só são buscadas quando o card aparece na tela.
  let cards = [];
  function analise() {
    const frag = document.createDocumentFragment();
    cards = items.map((i, k) => {
      const c = document.createElement('article'); c.className = 'ac'; c.id = 'ac-' + k;
      const capa = document.createElement('div'); capa.className = 'acapa';
      const corpo = document.createElement('div'); corpo.className = 'acorpo';
      const h = document.createElement('h3'); h.textContent = i.nome;
      const quem = document.createElement('div'); quem.className = 'aquem';
      const ids = document.createElement('div'); ids.className = 'aids';
      ids.textContent = (i.isbn ? 'ISBN ' + i.isbn : 'Código ' + i.cod) + ' · ' + i.qtd.toLocaleString('pt-BR') + (i.qtd === 1 ? ' unidade' : ' unidades');
      const precos = document.createElement('div'); precos.className = 'aprecos';
      const chip = (rot, dica) => {
        const d = document.createElement('div'); d.title = dica;
        const sp = document.createElement('span'); sp.textContent = rot;
        const b = document.createElement('b'); d.append(sp, b); precos.appendChild(d); return b;
      };
      const bCapa = chip('Preço de capa', 'Quanto a editora pede pelo livro (preço de capa no XML)');
      const bPago = chip('Pagou (custo)', 'Quanto saiu cada unidade depois do desconto');
      const bDesc = chip('Desconto', 'Desconto recebido sobre o preço de capa');
      const sin = document.createElement('p'); sin.className = 'asin'; sin.hidden = true;
      const acts = document.createElement('div'); acts.className = 'acts';
      const ir = document.createElement('button'); ir.type = 'button'; ir.className = 'so-prec'; ir.textContent = 'Ir para o preço ↓';
      ir.title = 'Leva até este livro na precificação, já com o preço de venda selecionado para editar';
      ir.addEventListener('click', () => irPreco(k));
      acts.appendChild(ir);
      if (i.isbn) {
        // A sinopse só é buscada quando a pessoa pede, para nota grande não ficar pesada.
        const vs = document.createElement('button'); vs.type = 'button'; vs.className = 'sec'; vs.textContent = 'Ver sinopse';
        vs.title = 'Busca a sinopse deste livro em português na internet';
        vs.addEventListener('click', () => {
          if (!sin.hidden) { sin.hidden = true; vs.textContent = 'Ver sinopse'; return; }
          sin.hidden = false; vs.textContent = 'Ocultar sinopse';
          if (sin.dataset.ok) return;
          sin.textContent = 'Buscando sinopse…'; sin.className = 'asin vazia'; vs.disabled = true;
          Livros.info(i.isbn).then(inf => {
            vs.disabled = false; sin.dataset.ok = '1';
            quem.textContent = [inf.autores, inf.editora].filter(Boolean).join(' · ');
            if (inf.sinopse) {
              sin.textContent = inf.sinopse; sin.className = 'asin';
              const aviso = inf.traduzida ? 'Traduzida automaticamente do ' + Livros.nomeLingua(inf.traduzida) + '.'
                : inf.original ? 'Não consegui traduzir: texto original em ' + Livros.nomeLingua(inf.original) + '.' : '';
              if (aviso) { const sm = document.createElement('small'); sm.className = 'atrad'; sm.textContent = aviso; sin.appendChild(sm); }
            } else sin.textContent = 'Sinopse não encontrada. Dá para ver na Amazon.';
          });
        });
        acts.appendChild(vs);
      }
      if (i.isbn) {
        const az = document.createElement('a'); az.className = 'btn sec'; az.textContent = 'Ver na Amazon ↗';
        az.href = Livros.amazon(i.isbn); az.target = '_blank'; az.rel = 'noopener';
        az.title = 'Abre a busca deste ISBN na Amazon, para ver a sinopse e mais detalhes';
        acts.appendChild(az);
      }
      const tag = document.createElement('div'); tag.className = 'afalta'; tag.hidden = true;
      corpo.append(tag, h, quem, ids, precos, sin, acts);
      c.append(capa, corpo);
      frag.appendChild(c);

      if (i.isbn) {
        quandoVisivel(c, () => {
          miniCapa(capa, i.isbn, i.nome, () => { const x = calc()[k]; return [['ISBN', i.isbn], ['Quantidade', x.qtd.toLocaleString('pt-BR')], ['Preço de capa', brl(x.unit)], ['Pagou (custo)', brl(x.custo)], ['Desconto', pc(x.p)]]; });
        });
      } else {
        capa.textContent = '—';
        sin.hidden = false; sin.className = 'asin vazia'; sin.textContent = 'Sem ISBN válido para buscar capa e sinopse.';
      }
      return {c, bCapa, bPago, bDesc, tag};
    });
    $('anal').replaceChildren(frag);
  }

  function atualizarAnalise(lista) {
    lista.forEach((i, k) => {
      const x = cards[k]; if (!x) return;
      x.bCapa.textContent = brl(i.unit); x.bPago.textContent = brl(i.custo);
      x.bDesc.textContent = pc(i.p) + (i.proprio ? ' •' : '');
    });
  }

  // Liga a análise e a precificação: um leva até o outro e destaca o destino.
  function destacar(el) { el.classList.remove('alvo'); void el.offsetWidth; el.classList.add('alvo'); }
  function irPreco(k) {
    const tr = $('prow-' + k); if (!tr) return;
    tr.scrollIntoView({behavior: 'smooth', block: 'center'});
    destacar(tr);
    const inp = tr.querySelector('input.pv');
    if (inp) { inp.focus({preventScroll: true}); inp.select(); }
  }
  function irAnalise(k) {
    const c = $('ac-' + k); if (!c) return;
    c.scrollIntoView({behavior: 'smooth', block: 'center'});
    destacar(c);
    const b = c.querySelector('.acts button');
    if (b) b.focus({preventScroll: true});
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
  // Botão flutuante: leva à precificação; quando já se está nela, volta para a análise.
  const irPrecificacao = () => { $('precT').scrollIntoView({behavior: 'smooth', block: 'start'}); $('pct').focus({preventScroll: true}); };
  const irTopoAnalise = () => $('analT').scrollIntoView({behavior: 'smooth', block: 'start'});
  const naPrecificacao = () => $('precT').getBoundingClientRect().top < innerHeight / 2;
  function atualizarFlut() {
    const f = $('flut'), em = naPrecificacao();
    f.textContent = em ? '↑ Voltar para a análise' : 'Ir para a precificação ↓';
    f.title = em ? 'Volta para o começo da análise do conteúdo' : 'Pula a análise do conteúdo e desce direto para a precificação';
  }
  let flutPend = false;
  addEventListener('scroll', () => { if (flutPend) return; flutPend = true; requestAnimationFrame(() => { flutPend = false; atualizarFlut(); }); }, {passive: true});
  $('flut').addEventListener('click', () => { if (naPrecificacao()) irTopoAnalise(); else irPrecificacao(); });
  $('subir').addEventListener('click', irTopoAnalise);
  $('vprec').addEventListener('click', () => {
    const abrir = $('precArea').hidden;
    mostrarPrec(abrir);
    if (abrir) irPrecificacao();
    atualizarFlut();
  });
  $('vean').addEventListener('change', e => $('ptab').classList.toggle('semean', !e.target.checked));
  $('clr').addEventListener('click', () => { ov = {}; render(); });
  $('exp').addEventListener('click', () => {
    try { exportarExcel(); } catch (e) { $('note').textContent = 'Não consegui gerar a planilha (' + ((e && e.message) || 'erro') + ').'; }
  });
  $('exp2').addEventListener('click', exportarPromocao);
  areaArquivo('drop', 'file', f => f.arrayBuffer().then(b => load(textoXml(new Uint8Array(b)))));

  // Marca os livros achados pela pesquisa do lote e leva até o primeiro.
  function marcar(ks) {
    cards.forEach((x, k) => x.c.classList.toggle('achado', ks.includes(k)));
    if (ks.length) irAnalise(ks[0]);
  }
  // Etiqueta nos livros que estão na lista de faltas (lote.js): Map(índice do item -> texto).
  function etiquetar(mapa) {
    cards.forEach((x, k) => {
      const t = mapa.get(k);
      x.tag.hidden = !t; x.tag.textContent = t || '';
      x.c.classList.toggle('nafalta', !!t);
    });
  }
  return {mostrar, marcar, etiquetar};
})();
