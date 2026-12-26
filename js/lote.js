'use strict';
// ===== Análise de XML em lote =====
// Abre um .rar baixado do Qive (ou .zip, ou vários .xml), lista as notas em forma de planilha e pesquisa livros nelas.
// Para não pesar, só uma nota fica aberta por vez: a análise completa (#out da tela de uma nota) é levada
// para baixo da linha da nota aberta e preenchida por Analise.mostrar.
(() => {
  let notas = [], filtro = '', aberta = null, achados = null;
  let unicaVisivel = false, outDoLote = false, unrarPronto = null;

  // ----- Troca entre "Uma nota" e "Análise de XML em lote" -----
  function modo(lote) {
    $('mUnica').classList.toggle('on', !lote); $('mUnica').setAttribute('aria-pressed', !lote);
    $('mLote').classList.toggle('on', lote); $('mLote').setAttribute('aria-pressed', lote);
    if (lote === !$('lote').hidden) return;
    if (lote) {
      unicaVisivel = !$('out').hidden;
      $('out').hidden = true;
    } else {
      fechar();
      // Se uma nota do lote foi aberta, a análise da tela de uma nota foi substituída: some até subir outro XML.
      $('out').hidden = outDoLote ? true : !unicaVisivel;
      outDoLote = false;
    }
    $('unica').hidden = lote; $('lote').hidden = !lote;
  }

  // ----- Leitura dos arquivos -----
  const ehRar = u8 => u8[0] === 0x52 && u8[1] === 0x61 && u8[2] === 0x72 && u8[3] === 0x21; // "Rar!"
  const ehZip = u8 => u8[0] === 0x50 && u8[1] === 0x4B && u8[2] === 0x03 && u8[3] === 0x04; // "PK.."

  // O leitor de RAR (WASM, ~350 KB) só é carregado quando aparece um .rar.
  function carregarUnrar() {
    if (!unrarPronto) unrarPronto = new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = 'vendor/unrar.js';
      s.onload = ok;
      s.onerror = () => { unrarPronto = null; s.remove(); falha(new Error('não consegui carregar o leitor de RAR')); };
      document.head.appendChild(s);
    });
    return unrarPronto;
  }

  async function extrairXmls(arquivos) {
    const xmls = [], fora = [];
    for (const f of arquivos) {
      const u8 = new Uint8Array(await f.arrayBuffer());
      if (ehRar(u8)) {
        await carregarUnrar();
        let lista;
        try { lista = await Unrar.extrair(u8); } catch (e) {
          throw new Error('Não consegui abrir o RAR "' + f.name + '"' + (e && e.reason === 'ERAR_MISSING_PASSWORD' ? ': ele tem senha.' : ' (' + ((e && e.message) || 'erro') + ').'));
        }
        lista.forEach(x => /\.xml$/i.test(x.nome) ? xmls.push(x) : fora.push(x.nome));
      } else if (ehZip(u8)) {
        const z = XLSX.CFB.read(u8, {type: 'array'});
        z.FileIndex.forEach((e, i) => {
          if (e.type !== 2 || !e.content) return;
          const nome = z.FullPaths[i];
          if (/\.xml$/i.test(nome)) xmls.push({nome, dados: e.content instanceof Uint8Array ? e.content : Uint8Array.from(e.content)});
          else if (!/Sh33tJ5/.test(nome)) fora.push(nome);
        });
      } else if (/\.xml$/i.test(f.name)) xmls.push({nome: f.name, dados: u8});
      else fora.push(f.name);
    }
    return {xmls, fora};
  }

  async function carregar(arquivos) {
    $('lerr').textContent = ''; $('lnote').textContent = '';
    $('ldrop').classList.add('lendo');
    const aviso = t => { $('lerr').textContent = t; };
    try {
      aviso('Abrindo o arquivo…');
      const {xmls, fora} = await extrairXmls(arquivos);
      if (!xmls.length) { aviso('Não achei nenhum XML ' + (fora.length ? 'nesse arquivo.' : 'para ler.') + ' Confira se é o .rar com os XMLs baixado do Qive.'); return; }
      const vistas = new Set(), canceladas = new Set(), lidas = [];
      let ign = 0, dup = 0;
      for (let i = 0; i < xmls.length; i++) {
        if (i % 40 === 0) { aviso('Lendo nota ' + (i + 1) + ' de ' + xmls.length + '…'); await new Promise(r => setTimeout(r)); }
        const x = xmls[i], txt = textoXml(x.dados), n = lerNFe(txt);
        if (!n) {
          // evento de cancelamento: marca a nota dele, se ela também veio
          const ch = /<(?:\w+:)?tpEvento>\s*11011[12]\s*</.test(txt) && txt.match(/<(?:\w+:)?chNFe>\s*(\d{44})\s*</);
          if (ch) canceladas.add(ch[1]);
          ign++; continue;
        }
        const chave = n.chave || x.nome;
        if (vistas.has(chave)) { dup++; continue; }
        vistas.add(chave);
        lidas.push(nota(n, x.nome));
      }
      lidas.forEach(x => { if (canceladas.has(x.n.chave)) x.cancelada = true; });
      aviso('');
      if (!lidas.length) { aviso('Nenhum dos ' + xmls.length + ' XMLs é uma NF-e com itens (podem ser eventos ou cancelamentos).'); return; }
      const obs = [];
      if (ign) obs.push(ign + ' XML(s) não são NF-e com itens (eventos, cancelamentos etc.) e ficaram de fora.');
      if (dup) obs.push(dup + ' nota(s) repetida(s) foram mostradas uma vez só.');
      if (fora.length) obs.push(fora.length + ' arquivo(s) que não são XML foram ignorados.');
      $('lnote').textContent = obs.join(' ');
      lidas.sort((a, b) => b.n.data.localeCompare(a.n.data) || num(b.n.num) - num(a.n.num));
      lidas.forEach((x, i) => { x.id = i; });
      fechar();
      notas = lidas; filtro = ''; $('lq').value = ''; achados = null;
      if (faltas) cruzar();
      montar();
      renderFaltas();
      $('lout').hidden = false;
    } catch (e) {
      aviso((e && e.message) || 'Não consegui ler esse arquivo.');
    } finally {
      $('ldrop').classList.remove('lendo');
    }
  }

  // Resumo de uma nota para a lista e para a pesquisa.
  function nota(n, arquivo) {
    const cl = Cfop.daNota(n.itens.map(i => i.cfop));
    const nomes = [...new Set(cl.lista.map(x => x.info ? x.info.nome : 'CFOP não encontrado'))];
    const tipo = nomes.length === 1 ? {nome: nomes[0], cls: cl.lista[0].info ? cl.lista[0].info.tipo : 'outra'} : {nome: 'Mista', cls: 'mista'};
    return {
      n, cl, tipo, arquivo, cancelada: /cancelad/i.test(arquivo),
      qtd: n.itens.reduce((s, i) => s + i.qtd, 0),
      nomes: n.itens.map(i => nrm(i.nome)),
      // Itens que entram no cruzamento com a lista de faltas: só compra e consignação (pelo CFOP do item).
      chega: n.itens.map(i => { const c = Cfop.buscar(i.cfop); return !!c && (c.tipo === 'compra' || c.tipo === 'consignacao'); }),
      digs: n.itens.map(i => [...new Set([i.isbn, i.ean, i.cod].map(digitos).filter(Boolean))]),
      faltas: new Map(),
      codigos: n.itens.map(i => [i.isbn, i.ean, i.cod].filter(Boolean).join(' ')),
      fornecedor: nrm(n.emit + ' ' + n.emitCnpj + ' ' + n.natOp)
    };
  }

  // ----- Lista (planilha) das notas -----
  const dataBR = d => /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : d || '—';
  function cel(row, texto, rot, cls) {
    const s = document.createElement('span');
    s.textContent = texto; s.dataset.r = rot;
    if (cls) s.className = cls;
    row.appendChild(s); return s;
  }

  function montar() {
    const frag = document.createDocumentFragment();
    notas.forEach(x => {
      const n = x.n, row = document.createElement('div');
      row.className = 'lrow lgrid'; row.id = 'ln-' + x.id;
      const sn = cel(row, n.num || '—', 'Nota', 'lnum');
      if (n.serie) { const sm = document.createElement('small'); sm.textContent = 'série ' + n.serie; sn.appendChild(sm); }
      cel(row, dataBR(n.data), 'Emissão');
      cel(row, n.emit || '—', 'Fornecedor', 'l lforn').title = (n.emit || '') + (n.emitCnpj ? ' · CNPJ ' + n.emitCnpj : '');
      const sc = cel(row, '', 'CFOP', 'lcfop');
      x.cl.lista.forEach(c => {
        const d = document.createElement('div');
        d.textContent = c.info ? c.info.cfop : c.codigo || '—';
        d.title = (c.info ? c.info.nome + ': ' + c.info.descricao : 'CFOP não encontrado na tabela') + (x.cl.lista.length > 1 ? ' (' + c.n + (c.n === 1 ? ' item)' : ' itens)') : '');
        sc.appendChild(d);
      });
      const sx = cel(row, '', 'Natureza', 'l lnat');
      const b = document.createElement('b'); b.className = 'nb ' + x.tipo.cls; b.textContent = x.tipo.nome;
      b.title = 'Natureza escrita na nota: ' + (n.natOp || '—');
      sx.appendChild(b);
      if (x.faltas.size) {
        const t = document.createElement('b'); t.className = 'nb falta';
        t.textContent = '★ ' + x.faltas.size + ' da lista de faltas';
        t.title = [...x.faltas].map(([k, f]) => x.n.itens[k].nome + (f.rank != null ? ' (#' + f.rank + ')' : '')).join('\n');
        sx.appendChild(t);
      }
      if (x.cancelada) { const t = document.createElement('b'); t.className = 'nb cancelada'; t.textContent = 'Cancelada'; t.title = 'O arquivo veio da pasta de notas canceladas'; sx.appendChild(t); }
      cel(row, nf(n.itens.length), 'Itens').title = nf(x.qtd) + ' unidade(s)';
      cel(row, brl(n.vProd), 'Total produtos');
      cel(row, brl(n.vNF), 'Total pago');
      cel(row, n.vProd > 0 ? pc(1 - n.vNF / n.vProd) : '—', 'Desconto');
      const sa = cel(row, '', '', 'lacao');
      const ab = document.createElement('button'); ab.type = 'button'; ab.textContent = 'Abrir nota';
      ab.title = 'Mostra a análise completa desta nota logo abaixo (conteúdo, quanto foi pago e precificação)';
      ab.addEventListener('click', () => aberta === x ? fechar(true) : abrir(x));
      sa.appendChild(ab);
      const ach = document.createElement('div'); ach.className = 'lach'; ach.hidden = true;
      x.el = row; x.btn = ab; x.ach = ach;
      frag.append(row, ach);
    });
    $('llista').replaceChildren(frag);
    chips();
    aplicar();
  }

  // Filtro por natureza da operação
  function chips() {
    const cont = new Map();
    notas.forEach(x => cont.set(x.tipo.nome, (cont.get(x.tipo.nome) || 0) + 1));
    const frag = document.createDocumentFragment();
    const comFaltas = notas.filter(x => x.faltas.size).length;
    if (filtro === FALTAS && !comFaltas) filtro = '';
    [['', 'Todas', notas.length], ...(comFaltas ? [[FALTAS, '★ Com livros da lista de faltas', comFaltas]] : []),
      ...[...cont].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, k, v])].forEach(([k, rot, v]) => {
      const c = document.createElement('button'); c.type = 'button'; c.className = 'chip' + (k === filtro ? ' on' : '');
      c.textContent = rot + ' (' + v + ')';
      c.title = k === FALTAS ? 'Mostra só as notas que têm algum livro da lista de faltas' : k ? 'Mostra só as notas de ' + rot.toLowerCase() : 'Mostra todas as notas';
      c.addEventListener('click', () => { filtro = k; chips(); aplicar(); });
      frag.appendChild(c);
    });
    $('lfil').replaceChildren(frag);
  }

  // ----- Pesquisa -----
  // Devolve Map(nota -> índices dos itens achados) ou null se a pesquisa estiver vazia.
  function procurar(texto) {
    const t = texto.trim();
    if (!t) return null;
    const dig = t.replace(/[\s.\-]/g, ''), soDig = /^\d+$/.test(dig), tn = nrm(t);
    const r = new Map();
    notas.forEach(x => {
      const ks = [];
      if (soDig) { if (dig.length >= 4) x.codigos.forEach((c, k) => { if (c.includes(dig)) ks.push(k); }); }
      else if (tn.length >= 2) x.nomes.forEach((s, k) => { if (s.includes(tn)) ks.push(k); });
      const naNota = soDig ? String(num(x.n.num)) === String(num(dig)) : tn.length >= 2 && x.fornecedor.includes(tn);
      if (ks.length || naNota) r.set(x, ks);
    });
    return r;
  }

  function aplicar() {
    achados = procurar($('lq').value);
    let vis = 0, prod = 0, pago = 0, qtd = 0, itens = 0;
    notas.forEach(x => {
      const ok = (!filtro || (filtro === FALTAS ? x.faltas.size > 0 : x.tipo.nome === filtro)) && (!achados || achados.has(x));
      x.el.hidden = !ok;
      const ks = ok && achados ? achados.get(x) : [];
      x.ach.hidden = !ks.length;
      if (ks.length) mostrarAchados(x, ks);
      if (!ok) { if (aberta === x) fechar(); return; }
      vis++; prod += x.n.vProd; pago += x.n.vNF; qtd += x.qtd; itens += ks.length;
    });
    $('lsN').textContent = vis === notas.length ? nf(vis) : nf(vis) + ' de ' + nf(notas.length);
    $('lsProd').textContent = brl(prod); $('lsNF').textContent = brl(pago); $('lsQtd').textContent = nf(qtd);
    const q = $('lq').value.trim();
    $('lmsg').textContent = !achados ? '' : !vis ? 'Nada encontrado para "' + q + '"' + (filtro === FALTAS ? ' nas notas com livros da lista de faltas' : filtro ? ' em ' + filtro.toLowerCase() : '') + '.'
      : '"' + q + '" ' + (itens ? 'aparece em ' + nf(itens) + (itens === 1 ? ' item' : ' itens') + ', ' : '') + 'em ' + nf(vis) + (vis === 1 ? ' nota' : ' notas') + '.';
    if (aberta && aberta.el.hidden) fechar();
  }

  // Lista os livros achados embaixo da linha da nota; clicar leva direto ao livro.
  function mostrarAchados(x, ks) {
    const frag = document.createDocumentFragment();
    const t = document.createElement('span'); t.textContent = 'Encontrado:'; frag.appendChild(t);
    ks.slice(0, 6).forEach(k => {
      const i = x.n.itens[k], b = document.createElement('button');
      b.type = 'button'; b.className = 'nlink';
      b.textContent = i.nome + (i.isbn ? ' (' + i.isbn + ')' : '');
      b.title = 'Abre esta nota direto neste livro';
      b.addEventListener('click', () => abrir(x, [k]));
      frag.appendChild(b);
    });
    if (ks.length > 6) { const m = document.createElement('span'); m.textContent = 'e mais ' + (ks.length - 6); frag.appendChild(m); }
    x.ach.replaceChildren(frag);
  }

  // Abre a primeira nota achada, já no livro. Com ISBN completo isso acontece sozinho; com texto, ao apertar Enter.
  function abrirPrimeiro() {
    if (!achados) return;
    const x = notas.find(n => !n.el.hidden && achados.has(n));
    if (x) abrir(x, achados.get(x));
  }

  // ----- Abrir e fechar uma nota -----
  function abrir(x, ks) {
    if (aberta !== x) {
      fechar();
      const exp = document.createElement('div'); exp.className = 'lexp';
      const fb = document.createElement('button'); fb.type = 'button'; fb.className = 'sec lfechar';
      fb.textContent = '↑ Fechar nota ' + (x.n.num || '');
      fb.title = 'Fecha a análise desta nota e volta para a lista';
      fb.addEventListener('click', () => fechar(true));
      exp.append($('out'), fb);
      x.ach.after(exp);
      x.exp = exp; aberta = x; outDoLote = true;
      x.el.classList.add('aberta'); x.btn.textContent = 'Fechar nota'; x.btn.classList.add('sec');
      Analise.mostrar(x.n);
      Analise.etiquetar(new Map([...x.faltas].map(([k, f]) => [k, '★ Lista de faltas' + (f.rank != null ? ' · #' + f.rank + ' no ranking' : '')])));
    }
    Analise.marcar(ks || []);
    if (!ks || !ks.length) x.el.scrollIntoView({behavior: 'smooth', block: 'start'});
  }

  function fechar(voltar) {
    if (!aberta) return;
    const x = aberta;
    aberta = null;
    $('out').hidden = true;
    $('unica').after($('out'));
    x.exp.remove(); x.exp = null;
    x.el.classList.remove('aberta'); x.btn.textContent = 'Abrir nota'; x.btn.classList.remove('sec');
    if (voltar) x.el.scrollIntoView({behavior: 'smooth', block: 'center'});
  }

  // ----- Lista de falta dos mais vendidos -----
  // Cruza cada livro da lista com os itens das notas: primeiro pelo código de barras (ISBN/EAN);
  // Só pelo código de barras (ISBN/EAN igual nos dois) e só com itens de compra ou consignação: o objetivo é saber
  // se o livro que falta vai chegar. Acerto de consignação fica de fora, porque é livro que já foi vendido.
  const FALTAS = '\u0000faltas'; // chave do filtro "com livros da lista de faltas"
  let faltas = null, ffiltro = 'isbn';
  function digitos(v) { return typeof v === 'number' ? String(Math.round(v)) : String(v == null ? '' : v).replace(/\D/g, ''); }

  async function carregarFaltas(f) {
    $('ferr').textContent = '';
    try {
      const wb = XLSX.read(new Uint8Array(await f.arrayBuffer()), {type: 'array'});
      const lista = lerFaltas(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {header: 1, raw: true, defval: ''}));
      if (!lista.length) { $('ferr').textContent = 'Não achei livros nessa planilha. Ela precisa ter a coluna do código de barras (ISBN) e a da descrição.'; return; }
      faltas = {nome: f.name, lista}; ffiltro = 'isbn';
      fechar(); cruzar(); montar(); renderFaltas();
      $('fres').scrollIntoView({behavior: 'smooth', block: 'start'});
    } catch (e) {
      $('ferr').textContent = 'Não consegui ler essa planilha (' + ((e && e.message) || 'erro') + ').';
    }
  }

  // Acha as colunas pelo cabeçalho (Barras/ISBN, Descrição, Ranking). Sem cabeçalho, usa a coluna com mais códigos.
  function lerFaltas(rows) {
    let ini = 0, cCod = -1, cDesc = -1, cRank = -1;
    for (let r = 0; r < Math.min(rows.length, 10) && cCod < 0; r++) {
      let barras = -1, cod = -1, desc = -1, rank = -1;
      rows[r].forEach((v, c) => {
        const h = nrm(v);
        if (!h || typeof v === 'number') return;
        if (barras < 0 && /barra|isbn|\bean/.test(h)) barras = c;
        else if (cod < 0 && /barra|isbn|ean|codigo|^cod/.test(h)) cod = c;
        else if (desc < 0 && /descri|titulo|livro|produto|nome/.test(h)) desc = c;
        else if (rank < 0 && /rank|posic|^#$/.test(h)) rank = c;
      });
      if (barras >= 0) cod = barras; // 'Código' sozinho pode ser o código interno
      if (cod >= 0) { cCod = cod; cDesc = desc; cRank = rank; ini = r + 1; }
    }
    if (cCod < 0) {
      const conta = [];
      rows.slice(0, 50).forEach(l => l.forEach((v, c) => { if (/^\d{8,14}$/.test(digitos(v))) conta[c] = (conta[c] || 0) + 1; }));
      for (let c = 0; c < conta.length; c++) if ((conta[c] || 0) > (conta[cCod] || 0)) cCod = c;
      if (cCod < 0) return [];
      cDesc = cCod === 0 ? 1 : 0;
    }
    const lista = [];
    rows.slice(ini).forEach((l, i) => {
      const cod = digitos(l[cCod]), desc = cDesc >= 0 ? String(l[cDesc]).trim() : '';
      if (!/^\d{8,14}$/.test(cod) && !desc) return;
      const rank = cRank >= 0 && l[cRank] !== '' && !isNaN(num(l[cRank])) ? num(l[cRank]) : null;
      lista.push({cod, desc, rank, ordem: i, achados: [], tipo: 'nao'});
    });
    const pos = f => f.rank == null ? Infinity : f.rank;
    return lista.sort((a, b) => pos(a) - pos(b) || a.ordem - b.ordem);
  }

  function cruzar() {
    const idx = new Map();
    notas.forEach(x => {
      x.faltas = new Map();
      if (x.cancelada) return;
      x.digs.forEach((ds, k) => {
        if (x.chega[k]) ds.forEach(d => { if (!idx.has(d)) idx.set(d, []); idx.get(d).push({x, k}); });
      });
    });
    faltas.lista.forEach(f => {
      const ach = f.cod ? idx.get(f.cod) || [] : [];
      f.achados = ach; f.tipo = ach.length ? 'isbn' : 'nao';
      ach.forEach(({x, k}) => { if (!x.faltas.has(k)) x.faltas.set(k, f); });
    });
  }

  const SIT = {isbn: 'Vão chegar', nao: 'Não estão nas notas', todos: 'Todos'};
  function renderFaltas() {
    $('fres').hidden = !faltas;
    if (!faltas) return;
    const L = faltas.lista, n = t => L.filter(f => f.tipo === t).length;
    $('fres-sub').textContent = faltas.nome + ': ' + n('isbn') + ' de ' + L.length + ' livros da lista estão em notas de compra ou de consignação'
      + ' (mesmo ISBN). Notas de acerto de consignação não entram, porque são livros que já foram vendidos.';
    const fc = document.createDocumentFragment();
    ['isbn', 'nao', 'todos'].forEach(t => {
      const c = document.createElement('button'); c.type = 'button'; c.className = 'chip' + (t === ffiltro ? ' on' : '');
      c.textContent = SIT[t] + ' (' + (t === 'todos' ? L.length : n(t)) + ')';
      c.addEventListener('click', () => { ffiltro = t; renderFaltas(); });
      fc.appendChild(c);
    });
    $('ffil').replaceChildren(fc);
    const frag = document.createDocumentFragment();
    L.filter(f => ffiltro === 'todos' || f.tipo === ffiltro).forEach(f => {
      const tr = document.createElement('tr'); tr.className = 'f-' + f.tipo;
      td(tr, f.rank != null ? nf(f.rank) : '—'); td(tr, f.cod || '—', 'l'); td(tr, f.desc, 'l d');
      const onde = td(tr, '', 'l onde');
      if (!f.achados.length) onde.textContent = 'Não está em nota de compra nem de consignação';
      f.achados.forEach(({x, k}) => {
        const i = x.n.itens[k], b = document.createElement('button');
        b.type = 'button'; b.className = 'nlink';
        b.textContent = 'Nota ' + (x.n.num || '—') + ' · ' + (x.n.emit || 'fornecedor?') + ' · ' + nf(i.qtd) + ' un. · ' + x.tipo.nome
;
        b.title = 'Abre esta nota direto neste livro';
        b.addEventListener('click', () => abrirDaFalta(x, k));
        onde.appendChild(b);
      });
      frag.appendChild(tr);
    });
    if (!frag.childNodes.length) { const tr = document.createElement('tr'); td(tr, 'Nenhum livro aqui.', 'l vazio').colSpan = 4; frag.appendChild(tr); }
    $('frows').replaceChildren(frag);
  }

  // Se a nota estiver escondida por filtro ou pesquisa, limpa os dois antes de abrir.
  function abrirDaFalta(x, k) {
    if (x.el.hidden) { filtro = ''; $('lq').value = ''; chips(); aplicar(); }
    abrir(x, [k]);
  }

  function exportarFaltas() {
    const rows = faltas.lista.map(f => ({
      'Ranking': f.rank != null ? f.rank : '', 'Código de barras': f.cod, 'Descrição': f.desc,
      'Situação': f.tipo === 'isbn' ? 'Vai chegar' : 'Não está nas notas',
      'Quantidade nas notas': f.achados.reduce((s, {x, k}) => s + x.n.itens[k].qtd, 0),
      'Notas': f.achados.map(({x, k}) => x.n.num + ' (' + x.n.emit + ', ' + nf(x.n.itens[k].qtd) + ' un., ' + x.tipo.nome + ')').join('; ')
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Faltas x notas');
    baixar(new Blob([XLSX.write(wb, {type: 'array', bookType: 'xlsx'})], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), 'lista-de-faltas-x-notas.xlsx');
  }

  areaArquivo('fdrop', 'ffile', carregarFaltas);
  $('fexp').addEventListener('click', () => { try { exportarFaltas(); } catch (e) { $('ferr').textContent = 'Não consegui gerar a planilha.'; } });
  $('frem').addEventListener('click', () => {
    faltas = null; fechar();
    notas.forEach(x => { x.faltas = new Map(); });
    montar(); renderFaltas();
  });

  // ----- Eventos -----
  $('mUnica').addEventListener('click', () => modo(false));
  $('mLote').addEventListener('click', () => modo(true));
  areaArquivo('ldrop', 'lfile', carregar, true);
  const pesquisar = debounce(() => {
    aplicar();
    if (/^(\d{9}[\dX]|\d{13})$/i.test($('lq').value.replace(/[\s.\-]/g, ''))) abrirPrimeiro();
  }, 250);
  $('lq').addEventListener('input', pesquisar);
  $('lq').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); aplicar(); abrirPrimeiro(); } });
})();
