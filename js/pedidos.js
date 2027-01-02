'use strict';
// ===== Conferência de pedidos (Mercado Livre, Shopee e Amazon) =====
// Carrega os relatórios de vendas, lê o QR Code / código de barras da etiqueta e marca o pacote como conferido.
// Mostra o progresso total e o de cada plataforma separado.
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const KEY = 'ml-conferencia-v1';
  let S = {pk: [], done: {}, files: {}, tab: 'falta', plat: '', prz: [], dias: []};

  // Plataformas: ordem fixa e classe de cor.
  const ORDEM = ['Mercado Livre', 'Shopee', 'Amazon'];
  const plat = p => p.src || 'Mercado Livre';
  const cls = src => ({'Mercado Livre': 'ml', 'Shopee': 'sp', 'Amazon': 'az'})[src] || 'ou';
  const rotVenda = p => plat(p) === 'Mercado Livre' ? 'Venda' : 'Pedido';
  const nome = p => p.comp || rotVenda(p) + ' ' + p.vendas.join(', '); // a lista da Amazon não traz o comprador
  const plats = () => [...new Set(S.pk.map(plat))].sort((a, b) => (ORDEM.indexOf(a) + 1 || 99) - (ORDEM.indexOf(b) + 1 || 99) || a.localeCompare(b));

  /* ---------- prazo de envio ---------- */
  // Tudo no horário de Brasília (UTC-3, sem horário de verão), igual ao dos relatórios.
  const brasilia = ms => new Date(ms - 3 * 36e5).toISOString().slice(0, 16).replace('T', ' ');
  const hoje = () => brasilia(Date.now()).slice(0, 10);
  const PRAZOS = [['atras', 'Atrasados'], ['hoje', 'Vencem hoje'], ['prox', 'Próximos dias'], ['sem', 'Sem prazo']];
  // Dias até o prazo: negativo = atrasado, 0 = hoje. null = o relatório não diz.
  function dias(p) {
    const m = String(p.prazo || '').match(/^\d{4}-\d\d-\d\d/), n = m ? Math.round((Date.parse(m[0]) - Date.parse(hoje())) / 864e5) : NaN;
    return Number.isNaN(n) ? null : n;
  }
  function situacao(p) {
    if (p.can) return 'sem';
    if (/^Atrasado/.test(p.stPt)) return 'atras'; // o Mercado Livre só diz isso, sem a data
    const d = /^(enviad|conclu|entreg|a caminho)/i.test(p.stPt) ? null : dias(p); // já saiu: não vence mais
    return d === null ? 'sem' : d < 0 ? 'atras' : d ? 'prox' : 'hoje';
  }
  // Dia do prazo ("2027-01-04"), para o calendário. '' = o relatório não traz a data.
  const diaDe = p => dias(p) === null ? '' : p.prazo.slice(0, 10);
  const rank = p => PRAZOS.findIndex(x => x[0] === situacao(p));
  const porPrazo = arr => [...arr].sort((a, b) => rank(a) - rank(b) || String(a.prazo || '').localeCompare(String(b.prazo || '')));

  /* ---------- leitura da planilha ---------- */
  function traduz(st) {
    const s = String(st || '').trim();
    if (/cancel/i.test(s)) return 'Cancelado';
    if (/sin datos fiscales/i.test(s)) return 'Sem dados fiscais';
    if (/^a enviar/i.test(s)) return 'A enviar';
    if (/n[aã]o pago/i.test(s)) return 'Não pago';
    if (/lista para imprimir/i.test(s)) return 'Etiqueta pronta p/ imprimir';
    if (/etiqueta impresa/i.test(s)) return 'Etiqueta impressa';
    const m = s.match(/demorad[oa]\s+(\d+)/i); if (m) return 'Atrasado ' + m[1] + (m[1] === '1' ? ' dia' : ' dias');
    if (/entregad/i.test(s)) return 'Entregue';
    if (/en camino|en tr[aá]nsito/i.test(s)) return 'A caminho';
    return s || '—';
  }
  function entrega(f) {
    const s = String(f || '');
    if (/flex/i.test(s)) return 'Flex';
    if (/correo|despacho/i.test(s)) return 'Correios / agência';
    if (/full/i.test(s)) return 'Full';
    return s.trim() || 'Outra';
  }
  function parse(rows) {
    const hi = rows.findIndex(r => r && String(r[0] || '').trim() === '# de venta');
    if (hi < 0) {
      const si = rows.findIndex(r => r && r.some(x => String(x || '').trim() === 'ID do pedido'));
      if (si >= 0) return parseShopee(rows, si);
      const ai = rows.findIndex(r => r && ['order-id', 'sku', 'product-name'].every(n => r.some(x => String(x || '').trim() === n)));
      if (ai >= 0) return parseAmazon(rows, ai);
      throw new Error('Formato não reconhecido. Use o relatório de vendas do Mercado Livre, o de pedidos da Shopee ou a lista de envio da Amazon (.txt).');
    }
    const H = rows[hi].map(h => String(h || '').trim());
    const col = n => H.indexOf(n);
    const c = {venda: col('# de venta'), data: col('Fecha de venta'), st: col('Estado'), desc: col('Descripción del estado'), un: col('Unidades'), sku: col('SKU'), tit: col('Título de la publicación'), var: col('Variante'), comp: col('Comprador'), cid: col('Ciudad'), forma: col('Forma de entrega'), env: col('Identificador de envío'), rast: col('Número de seguimiento'), pub: col('# de publicación')};
    const v = (r, i) => i < 0 ? '' : String(r[i] ?? '').trim();
    const map = new Map(), out = [];
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i]; if (!r || !r.length) continue;
      const venda = v(r, c.venda), tit = v(r, c.tit), env = v(r, c.env);
      if (!venda && !tit) continue;
      const key = env || venda || ('l' + i);
      let p = map.get(key);
      if (!p) {
        p = {id: key, src: 'Mercado Livre', vendas: [], env, rast: v(r, c.rast), st: v(r, c.st), desc: v(r, c.desc), comp: v(r, c.comp), cid: v(r, c.cid), forma: entrega(v(r, c.forma)), data: v(r, c.data), itens: []};
        map.set(key, p); out.push(p);
      }
      if (venda && !p.vendas.includes(venda)) p.vendas.push(venda);
      if (!p.rast) p.rast = v(r, c.rast);
      if (!p.comp) p.comp = v(r, c.comp);
      if (!tit) continue;
      const un = parseFloat(String(r[c.un] ?? '').replace(',', '.')) || 1;
      p.itens.push({tit, var: v(r, c.var), sku: v(r, c.sku), pub: v(r, c.pub), un});
      if (/cancel/i.test(v(r, c.st))) p.st = v(r, c.st);
    }
    return out.filter(p => p.itens.length).map(p => ({...p, stPt: traduz(p.st), can: /cancel/i.test(p.st)}));
  }
  function parseShopee(rows, hi) {
    const H = rows[hi].map(h => String(h || '').trim());
    const v = (r, i) => i < 0 ? '' : String(r[i] ?? '').trim();
    const last = (r, n) => { for (let i = H.length - 1; i >= 0; i--) if (H[i] === n && v(r, i)) return v(r, i); return ''; };
    const col = n => H.indexOf(n);
    const c = {ped: col('ID do pedido'), st: col('Status do pedido'), dev: col('Status da Devolução / Reembolso'), rast: col('Número de rastreamento'), op: col('Opção de envio'), met: col('Método de envio'), prazo: col('Data prevista de envio'), data: col('Data de criação do pedido'), tit: col('Nome do Produto'), sku: col('Número de referência SKU'), skuP: col('Nº de referência do SKU principal'), var: col('Nome da variação'), un: col('Quantidade'), comp: col('Nome do destinatário'), user: col('Nome de usuário (comprador)')};
    const map = new Map(), out = [];
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i]; if (!r || !r.length) continue;
      const ped = v(r, c.ped), tit = v(r, c.tit);
      if (!ped) continue;
      const key = 'SP:' + ped;
      let p = map.get(key);
      if (!p) {
        const st = v(r, c.st) + (v(r, c.dev) ? ' · ' + v(r, c.dev) : '');
        p = {id: key, src: 'Shopee', vendas: [ped], env: '', rast: v(r, c.rast), st, desc: '', comp: v(r, c.comp) || v(r, c.user), cid: last(r, 'Cidade'), forma: v(r, c.op) || 'Shopee', prazo: v(r, c.prazo).replace(/^(\d\d)\/(\d\d)\/(\d{4})/, '$3-$2-$1'), data: v(r, c.data), itens: []};
        map.set(key, p); out.push(p);
      }
      if (!tit) continue;
      const un = parseFloat(String(r[c.un] ?? '').replace(',', '.')) || 1;
      p.itens.push({tit, var: v(r, c.var), sku: v(r, c.sku) || v(r, c.skuP), pub: '', un});
    }
    return out.filter(p => p.itens.length).map(p => ({...p, stPt: traduz(p.st), can: /cancel/i.test(p.st)}));
  }
  // "&atilde;" -> "ã" (a Amazon manda alguns nomes assim). O documento criado aqui não roda nada.
  const semEntidade = s => /&(#\w+|\w+);/.test(s) ? new DOMParser().parseFromString(s.replace(/</g, '&lt;'), 'text/html').body.textContent : s;
  const MES = {Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12'};
  // "Mon, Dec 28 2026, 1:00 PM-6:00 PM GMT-03:00" -> "28/12 13h–18h"
  function coleta(s) {
    const m = s.match(/([A-Z][a-z]{2}) (\d{1,2}),? \d{4}, (\d{1,2}):(\d\d) ([AP]M) ?- ?(\d{1,2}):(\d\d) ([AP]M)/);
    if (!m || !MES[m[1]]) return '';
    const h = (x, min, ap) => (+x % 12 + (ap === 'PM' ? 12 : 0)) + 'h' + (min === '00' ? '' : min);
    return `${m[2].padStart(2, '0')}/${MES[m[1]]} ${h(m[3], m[4], m[5])}–${h(m[6], m[7], m[8])}`;
  }
  const CAPA = {paperback: 'Brochura', hardcover: 'Capa dura', 'mass market paperback': 'Livro de bolso', 'spiral-bound': 'Espiral', 'board book': 'Livro cartonado'};
  // "Título [Paperback] [2025] Autor" -> título e "Brochura · 2025 · Autor"
  function produto(s) {
    const m = s.match(/^(.*?\S)\s*\[([^\]]+)\]\s*\[(\d{4})\]\s*(.*)$/);
    return m ? {tit: m[1], var: [CAPA[m[2].toLowerCase()] || m[2], m[3], m[4]].filter(Boolean).join(' · ')} : {tit: s, var: ''};
  }
  function parseAmazon(rows, hi) {
    const H = rows[hi].map(h => String(h || '').trim());
    const v = (r, n) => { const i = H.indexOf(n); return i < 0 ? '' : semEntidade(String(r[i] ?? '').trim()); };
    const map = new Map(), out = [];
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i]; if (!r || !r.length) continue;
      const ped = v(r, 'order-id'), nomeP = v(r, 'product-name'), item = v(r, 'order-item-id'), rast = v(r, 'tracking-id'), sku = v(r, 'sku');
      if (!ped || !nomeP) continue;
      // O mesmo pedido pode sair em mais de um pacote: quem separa é o rastreio, que entra no id.
      const base = 'AZ:' + (v(r, 'package-identifier') || ped), pacs = map.get(base) || [];
      map.set(base, pacs);
      let p = rast ? pacs.find(x => x.rast === rast) || pacs.find(x => !x.rast) : pacs[0];
      if (!p) {
        const uf = v(r, 'ship-state'), serv = v(r, 'ship-service-level');
        p = {id: base, src: 'Amazon', vendas: [ped], env: '', rast: '', st: 'A enviar', stPt: 'A enviar', can: false, desc: '', comp: '', cid: [v(r, 'ship-city'), uf.length === 2 ? uf.toUpperCase() : uf].filter(Boolean).join(' - '), forma: !serv || /^standard$/i.test(serv) ? 'Envio padrão' : serv, prazo: '', coleta: coleta(v(r, 'pickup-slot')), data: v(r, 'purchase-date'), itens: [], vistos: new Set()};
        pacs.push(p); out.push(p);
      }
      if (rast) { p.rast = rast; p.id = base + '|' + rast; }
      if (/^true$/i.test(v(r, 'verge-of-cancellation'))) p.st = p.stPt = 'Risco de cancelamento';
      // A hora vem em UTC: 02:59 do dia 29 é 23:59 do dia 28 aqui. Vale o item que vence antes.
      const env = v(r, 'expected-ship-date'), t = Date.parse(/T[\d:.]+$/.test(env) ? env + 'Z' : env), prazo = Number.isNaN(t) ? '' : brasilia(t);
      if (prazo && (!p.prazo || prazo < p.prazo)) p.prazo = prazo;
      // Linha repetida. O livro entra na conta porque o Excel estraga números compridos (1,23457E+14).
      const k = [item, sku, nomeP].join('|');
      if (item && p.vistos.has(k)) continue;
      p.vistos.add(k);
      p.itens.push({...produto(nomeP), sku, pub: v(r, 'asin'), un: parseFloat(v(r, 'quantity-purchased').replace(',', '.')) || 1});
    }
    return out.map(({vistos, ...p}) => p);
  }
  // A lista da Amazon é texto separado por tabulação. Devolve as linhas, ou null se for outro tipo de arquivo.
  function linhasTexto(buf) {
    const b = new Uint8Array(buf);
    if ((b[0] === 0x50 && b[1] === 0x4B) || b[0] === 0xD0) return null; // .xlsx e .xls
    let t;
    try { t = new TextDecoder(b[0] === 0xFF && b[1] === 0xFE ? 'utf-16le' : 'utf-8', {fatal: true}).decode(b); } catch (e) { t = new TextDecoder('windows-1252').decode(b); }
    const l = t.split(/\r\n|\n|\r/);
    return l.slice(0, 10).some(x => x.includes('order-id') && x.includes('\t')) ? l.map(x => x.split('\t')) : null;
  }
  // Procura o pacote a partir do texto lido no QR / código de barras.
  function acha(pk, txt) {
    let t = String(txt || '').trim(); if (!t) return null;
    try { const j = JSON.parse(t); if (j && (j.id || j.shipment_id)) t = String(j.id || j.shipment_id) + ' ' + t; } catch (e) {}
    const up = t.toUpperCase();
    const toks = up.match(/[A-Z0-9]{6,}/g) || [];
    const nums = up.match(/\d{8,}/g) || [];
    const chaves = p => [p.env, ...p.vendas, p.rast].filter(k => k && k.length > 5).map(k => k.toUpperCase());
    // Amazon: número do pedido com ou sem traços, ou rastreio com ou sem o "tx" do final.
    const az = pk.filter(p => p.src === 'Amazon');
    if (az.length) {
      const limpo = x => x.toUpperCase().replace(/TX$/, ''), lidos = new Set(toks.map(limpo));
      let hit = az.find(p => p.rast && lidos.has(limpo(p.rast)));
      if (hit) return {p: hit, how: 'rastreio'};
      const peds = (up.match(/(?<!\d)\d{3}\D?\d{7}\D?\d{7}(?!\d)/g) || []).map(x => x.replace(/\D/g, ''));
      const hits = az.filter(p => p.vendas.some(x => peds.includes(x.replace(/\D/g, ''))));
      if (hits.length > 1) return {varios: hits};
      if (hits.length) return {p: hits[0], how: 'venda'};
    }
    for (const p of pk) {
      if (p.env && nums.includes(p.env)) return {p, how: 'envio'};
      if (p.vendas.some(x => toks.includes(x.toUpperCase()) || nums.includes(x))) return {p, how: 'venda'};
      if (p.rast && toks.includes(p.rast.toUpperCase())) return {p, how: 'rastreio'};
    }
    for (const p of pk) {
      if (p.env && nums.some(n => n.includes(p.env))) return {p, how: 'envio'};
      if (chaves(p).some(k => k.length >= 10 && /[A-Z]/.test(k) && up.includes(k))) return {p, how: 'rastreio'};
    }
    const hits = pk.filter(p => p.itens.some(i => i.sku && nums.includes(i.sku)));
    if (hits.length) return {livro: hits, sku: nums.find(n => hits[0].itens.some(i => i.sku === n))};
    return null;
  }

  const salva = () => guardarLocal(KEY, JSON.stringify(S));
  function carrega() {
    try {
      const d = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (d && d.pk) {
        S = Object.assign(S, d); S.files = S.files || {}; S.prz = Array.isArray(S.prz) ? S.prz : []; S.dias = Array.isArray(S.dias) ? S.dias : [];
        if (d.file && !S.files['Mercado Livre']) S.files['Mercado Livre'] = d.file;
        S.pk.forEach(p => { p.src = p.src || 'Mercado Livre'; });
      }
    } catch (e) {}
  }

  // Outra aba gravou: pega os pacotes e as conferências dela (aba e filtro abertos aqui não mudam).
  addEventListener('storage', e => {
    if (e.key !== KEY || !e.newValue) return;
    const {tab, plat: pl, prz, dias: ds} = S; carrega(); S.tab = tab; S.plat = pl; S.prz = prz; S.dias = ds; tudo();
  });

  async function carregaArquivos(files) {
    const msgs = [], erros = [], lidas = new Set();
    for (const f of files) {
      try {
        const buf = await f.arrayBuffer();
        let rows = linhasTexto(buf);
        if (!rows) {
          const wb = XLSX.read(buf, {type: 'array'});
          const ws = wb.Sheets[wb.SheetNames[0]];
          // número comprido (ISBN, venda, envio) sairia como 9,78E+12: usa o valor inteiro
          for (const k in ws) { const c = ws[k]; if (c && c.t === 'n' && Number.isInteger(c.v) && /E\+/i.test(c.w || XLSX.utils.format_cell(c))) c.w = String(c.v); }
          rows = XLSX.utils.sheet_to_json(ws, {header: 1, raw: false, defval: ''});
        }
        const pk = parse(rows);
        if (!pk.length) throw new Error('nenhum pedido encontrado');
        const src = pk[0].src;
        // O relatório novo substitui o anterior da plataforma; os enviados juntos são somados.
        const novos = new Set(pk.map(p => p.id)), junto = lidas.has(src);
        S.pk = S.pk.filter(p => plat(p) !== src || (junto && !novos.has(p.id))).concat(pk);
        S.files[src] = junto ? S.files[src] + ' + ' + f.name : f.name;
        lidas.add(src);
        msgs.push(`${pk.length} ${pk.length > 1 ? 'pacotes' : 'pacote'} da ${src === 'Mercado Livre' ? 'planilha do Mercado Livre' : src}`);
      } catch (err) { erros.push(`${f.name}: ${err.message}`); }
    }
    const ids = new Set(S.pk.map(p => p.id));
    // Pedido da Amazon conferido antes de ter rastreio: a conferência passa para o pacote, se for um só.
    for (const k of Object.keys(S.done)) {
      if (!k.startsWith('AZ:') || k.includes('|') || ids.has(k)) continue;
      const pacs = S.pk.filter(p => p.id.startsWith(k + '|'));
      if (pacs.length === 1 && !S.done[pacs[0].id]) S.done[pacs[0].id] = S.done[k];
    }
    for (const k of Object.keys(S.done)) if (!ids.has(k)) delete S.done[k];
    if (msgs.length) { S.prz = []; S.dias = []; calMes = ''; } // lista nova começa mostrando tudo
    salva(); tudo();
    const nPrz = k => S.pk.filter(p => lidas.has(plat(p)) && !p.can && situacao(p) === k).length;
    const resumo = [['atras', 'atrasado', 'atrasados'], ['hoje', 'vence hoje', 'vencem hoje'], ['prox', 'para os próximos dias', 'para os próximos dias']].map(([k, um, mais]) => [nPrz(k), um, mais]).filter(x => x[0]).map(([n, um, mais]) => n + ' ' + (n > 1 ? mais : um)).join(', ');
    mostra((msgs.length ? `<div class="card pd-card ok"><div class="pd-verd"><span class="pd-dot"></span>Carregado: ${esc(msgs.join(' e '))}</div>${resumo ? `<p class="pd-meta"><b>Prazo de envio:</b> ${resumo}.</p>` : ''}<p class="pd-meta">Agora leia a etiqueta de cada pacote.</p></div>` : '') +
      (erros.length ? `<div class="card pd-card no"><div class="pd-verd"><span class="pd-dot"></span>Não consegui ler</div><p class="pd-meta">${erros.map(esc).join('<br>')}</p></div>` : ''));
    if (msgs.length) $('pdCod').focus();
  }
  areaArquivo('pdDrop', 'pdXls', carregaArquivos, true);
  $('pdTroca').addEventListener('click', () => $('pdXls').click());

  /* ---------- leitura do QR e do código de barras (os leitores só são carregados quando precisa) ---------- */
  const script = src => { let p = null; return () => p || (p = new Promise((ok, falha) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => { p = null; s.remove(); falha(new Error('não consegui carregar o leitor de etiquetas')); };
    document.head.appendChild(s);
  })); };
  const carregaJsQR = script('vendor/jsQR.js'), carregaZXing = script('vendor/zxing-reader.js');
  const precisaJsQR = () => window.jsQR ? Promise.resolve() : carregaJsQR();
  // Sem leitor próprio no navegador (iPhone), o rastreio em código de barras (Code 128) é lido pelo zxing.
  async function lerBarras(img, realce) {
    if (!window.LeitorZXing) await carregaZXing();
    return (await LeitorZXing.ler(img, realce, true)).map(a => a.texto);
  }
  // O código lido é mesmo de um pacote da lista? A etiqueta pode trazer outros (CEP, site).
  const serve = txt => { const r = acha(S.pk, txt); return !!(r && !r.livro); };
  async function lerImagem(file) {
    const vistos = new Set(), bom = l => { l.forEach(x => vistos.add(x)); return serve([...vistos].join(' ')); };
    const bmp = await createImageBitmap(file);
    if ('BarcodeDetector' in window) {
      try { const d = new BarcodeDetector(); const r = await d.detect(bmp); if (bom(r.map(x => x.rawValue))) return [...vistos]; } catch (e) {}
    }
    await precisaJsQR();
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', {willReadFrequently: true});
    for (const max of [1400, 1000, 700, 2000]) {
      const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
      cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      cx.drawImage(bmp, 0, 0, cv.width, cv.height);
      const img = cx.getImageData(0, 0, cv.width, cv.height);
      const q = jsQR(img.data, img.width, img.height, {inversionAttempts: 'attemptBoth'});
      if (q && q.data && bom([q.data])) return [...vistos];
    }
    for (const [max, realce] of [[2000, false], [2000, true], [1200, false]]) {
      const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
      cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      cx.drawImage(bmp, 0, 0, cv.width, cv.height);
      try { if (bom(await lerBarras(cx.getImageData(0, 0, cv.width, cv.height), realce))) break; } catch (e) { if (!vistos.size) throw e; break; }
    }
    return [...vistos];
  }
  $('pdFoto').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    mostra('<div class="card pd-card"><div class="pd-verd">Lendo etiqueta…</div></div>');
    try {
      const lidos = await lerImagem(f);
      if (!lidos.length) mostra(`<div class="card pd-card no"><div class="pd-verd"><span class="pd-dot"></span>Não achei o código na foto</div><p class="pd-meta">Tente de novo mais perto, com o código inteiro e bem iluminado, ou digite o número do pedido ou do rastreio.</p></div>`);
      else confere(lidos.join(' '));
    } catch (err) { mostra(`<div class="card pd-card no"><div class="pd-verd"><span class="pd-dot"></span>Erro ao ler a foto</div><p class="pd-meta">${esc(err.message)}</p></div>`); }
    e.target.value = '';
  });

  /* ---------- câmera ao vivo (só quando o navegador permite) ---------- */
  let stream = null, loop = 0, abrindo = false;
  const podeCam = !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && (!document.featurePolicy || document.featurePolicy.allowsFeature('camera'));
  if (podeCam) $('pdLiveBtn').hidden = false;
  $('pdLiveBtn').addEventListener('click', async () => {
    if (stream || abrindo) return;
    abrindo = true;
    let meu = null; // esta abertura da câmera: se fechar e abrir outra, a leitura pendente não vale
    try {
      meu = stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment'}});
      if (location.hash !== '#pedidos') return fecha(); // saiu da tela enquanto a câmera abria
      const v = $('pdVid'); v.srcObject = stream; await v.play(); if (stream !== meu) return; $('pdLive').hidden = false;
      const det = 'BarcodeDetector' in window ? new BarcodeDetector() : null;
      if (!det) await precisaJsQR();
      if (stream !== meu) return;
      const cv = document.createElement('canvas'), cx = cv.getContext('2d', {willReadFrequently: true});
      let n = 0, semAchar = 0;
      const vistos = new Set();
      const tick = async () => {
        if (stream !== meu) return;
        let txt = '';
        try {
          if (det) { const r = await det.detect(v); if (r.length) txt = r.map(x => x.rawValue).join(' '); }
          else if (v.videoWidth) {
            const quadro = max => { const k = Math.min(1, max / v.videoWidth); cv.width = v.videoWidth * k; cv.height = v.videoHeight * k; cx.drawImage(v, 0, 0, cv.width, cv.height); return cx.getImageData(0, 0, cv.width, cv.height); };
            const q = jsQR(quadro(800).data, cv.width, cv.height);
            txt = q ? q.data : '';
            if (!serve(txt)) txt = [txt, ...await lerBarras(quadro(1600), n++ % 2 === 1)].filter(Boolean).join(' ');
          }
        } catch (e) {}
        if (stream !== meu) return; // fechou enquanto lia
        // Leu um código que não é da lista: tenta mais um pouco, o rastreio pode estar ao lado.
        if (txt) { vistos.add(txt); txt = [...vistos].join(' '); }
        if (txt && !serve(txt) && semAchar++ < 6) txt = '';
        if (txt) { fecha(); confere(txt); if (navigator.vibrate) navigator.vibrate(80); }
        else loop = setTimeout(tick, 200);
      };
      tick();
    } catch (e) {
      if (meu && stream !== meu) return; // fecharam enquanto abria
      fecha();
      $('pdLiveBtn').hidden = true;
      mostra(`<div class="card pd-card dup"><div class="pd-verd"><span class="pd-dot"></span>Câmera ao vivo bloqueada aqui</div><p class="pd-meta">Use o botão "Ler etiqueta com a câmera", que tira uma foto.</p></div>`);
    } finally { abrindo = false; }
  });
  addEventListener('hashchange', () => { if (stream && location.hash !== '#pedidos') fecha(); });
  function fecha() { clearTimeout(loop); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; $('pdLive').hidden = true; }
  $('pdLiveX').addEventListener('click', fecha);

  $('pdForm').addEventListener('submit', e => { e.preventDefault(); const t = $('pdCod').value; if (t.trim()) { confere(t); $('pdCod').value = ''; } });

  /* ---------- conferência ---------- */
  const hora = () => new Date().toLocaleTimeString('pt-BR', {hour: '2-digit', minute: '2-digit'});
  const platTag = p => `<span class="pd-pl ${cls(plat(p))}">${esc(plat(p))}</span>`;
  function itensHTML(p) {
    return '<ul class="pd-its">' + p.itens.map(i => `<li><span class="pd-qty">${i.un}×</span><div><b>${esc(i.tit)}</b>${i.var && i.var !== '-' ? `<small>${esc(i.var)}</small>` : ''}<small>EAN/SKU ${esc(i.sku || '—')}</small></div></li>`).join('') + '</ul>';
  }
  function venceTag(p) {
    if (p.can || /^Atrasado/.test(p.stPt)) return '';
    const k = situacao(p), d = dias(p); if (k === 'sem') return '';
    const txt = k === 'hoje' ? 'Vence hoje' : k === 'atras' ? `Atrasado ${-d} ${d < -1 ? 'dias' : 'dia'}` : d === 1 ? 'Vence amanhã' : `Vence em ${d} dias`;
    return `<span class="pd-tag${k === 'atras' ? ' r' : k === 'hoje' ? ' w' : ''}">${txt}</span>`;
  }
  function tagsHTML(p, semPlat) {
    const prazo = /^\d{4}-\d\d-\d\d/.test(p.prazo || '') ? p.prazo.slice(8, 10) + '/' + p.prazo.slice(5, 7) + ' ' + p.prazo.slice(11, 16) : p.prazo;
    return `${semPlat ? '' : platTag(p)}${venceTag(p)}${p.forma === 'Envio padrão' ? '' : `<span class="pd-tag">${esc(p.forma)}</span>`}${prazo ? `<span class="pd-tag">Enviar até ${esc(prazo)}</span>` : ''}${p.coleta ? `<span class="pd-tag">Coleta ${esc(p.coleta)}</span>` : ''}${p.src === 'Amazon' && p.stPt === 'A enviar' ? '' : `<span class="pd-tag${p.can || /^Atrasado/.test(p.stPt) ? ' r' : /Sem dados|pronta|Não pago|Risco/.test(p.stPt) ? ' w' : ''}">${esc(p.stPt)}</span>`}`;
  }
  const refHTML = p => `${p.comp ? `${rotVenda(p)} ${esc(p.vendas.join(', '))} · ` : ''}${p.env ? 'Envio ' + esc(p.env) : 'Rastreio ' + esc(p.rast || '—')}`;
  function metaHTML(p) {
    return `<p class="pd-meta">${esc(nome(p))}${p.cid ? ' · ' + esc(p.cid) : ''}<br>${refHTML(p)}</p>`;
  }
  // Card do resultado com a faixa da cor da plataforma.
  const cardP = (p, est, corpo) => `<div class="card pd-card ${est} pl-${cls(plat(p))}">${corpo}</div>`;
  function confere(txt) {
    if (!S.pk.length) { mostra('<div class="card pd-card no"><div class="pd-verd"><span class="pd-dot"></span>Carregue a planilha primeiro</div></div>'); return; }
    const r = acha(S.pk, txt);
    if (!r) { mostra(`<div class="card pd-card no"><div class="pd-verd"><span class="pd-dot"></span>Não está na lista</div><p class="pd-meta">Código lido: ${esc(String(txt).slice(0, 120))}</p><p class="pd-meta">Pode ser um pedido de outro relatório. Confira se a planilha é a mais recente.</p></div>`); return; }
    if (r.varios) {
      const f = r.varios.filter(p => !S.done[p.id]).length;
      mostra(`<div class="card pd-card dup"><div class="pd-verd"><span class="pd-dot"></span>Pedido com ${r.varios.length} pacotes: bipe o rastreio</div><p class="pd-meta">${f ? `${f > 1 ? 'Faltam' : 'Falta'} ${f}.` : 'Todos já conferidos.'}</p>${r.varios.map(p => `<div class="pd-pk pl-az"><h3>Rastreio ${esc(p.rast || '—')}</h3><span></span><p>${tagsHTML(p)}${S.done[p.id] ? ' conferido ' + esc(S.done[p.id]) : ''} ${p.itens.map(i => i.un + '× ' + esc(i.tit)).join(' + ')}</p></div>`).join('')}</div>`);
      return;
    }
    if (r.livro) {
      const pend = r.livro.filter(p => !S.done[p.id] && !p.can);
      mostra(`<div class="card pd-card dup"><div class="pd-verd"><span class="pd-dot"></span>Esse código é de um livro</div><p class="pd-meta">EAN ${esc(r.sku)} aparece em ${r.livro.length} pacote(s), ${pend.length} ainda faltando.</p>${pend.slice(0, 8).map(p => `<div class="pd-pk pl-${cls(plat(p))}"><h3>${esc(nome(p))}</h3><span></span><p>${tagsHTML(p)} ${refHTML(p)} · ${p.itens.map(i => i.un + '× ' + esc(i.tit)).join(' + ')}</p></div>`).join('')}</div>`);
      return;
    }
    const p = r.p;
    if (p.can) { mostra(cardP(p, 'can', `<div class="pd-verd"><span class="pd-dot"></span>Cancelado — não despachar</div>${metaHTML(p)}<div>${tagsHTML(p)}</div>${itensHTML(p)}`)); return; }
    if (S.done[p.id]) {
      mostra(cardP(p, 'dup', `<div class="pd-verd"><span class="pd-dot"></span>Já conferido às ${esc(S.done[p.id])}</div>${metaHTML(p)}<div>${tagsHTML(p)}</div>${itensHTML(p)}<div class="acts"><button class="sec" data-un="${esc(p.id)}" type="button">Voltar para "Faltam"</button></div>`));
      return;
    }
    S.done[p.id] = hora(); salva(); tudo();
    const n = p.itens.reduce((a, i) => a + i.un, 0);
    mostra(cardP(p, 'ok', `<div class="pd-verd"><span class="pd-dot"></span>Na lista · ${n} ${n > 1 ? 'itens' : 'item'} no pacote</div>${metaHTML(p)}<div>${tagsHTML(p)}</div>${itensHTML(p)}<div class="acts"><button class="sec" data-un="${esc(p.id)}" type="button">Desfazer conferência</button></div>`));
    if (navigator.vibrate) navigator.vibrate(60);
  }
  function mostra(h) {
    $('pdRes').innerHTML = h;
    // No celular o botão da câmera é fixo: quem leu lá embaixo na lista precisa ver a resposta.
    if (h && matchMedia('(max-width:760px)').matches) $('pdRes').scrollIntoView({block: 'nearest'});
  }
  $('pdRes').addEventListener('click', e => {
    const b = e.target.closest('[data-un]');
    if (b) { delete S.done[b.dataset.un]; salva(); tudo(); mostra('<div class="card pd-card"><div class="pd-verd">Conferência desfeita</div></div>'); }
  });

  /* ---------- progresso ---------- */
  const conta = arr => {
    const val = arr.filter(p => !p.can), ok = val.filter(p => S.done[p.id]);
    return {val: val.length, ok: ok.length, falta: val.length - ok.length, can: arr.length - val.length, pct: val.length ? ok.length / val.length : 0};
  };
  const pctTxt = x => Math.floor(x * 100) + '%';
  function progresso() {
    const t = conta(S.pk);
    $('pdTot').textContent = t.val; $('pdOk').textContent = t.ok; $('pdFalta').textContent = t.falta; $('pdCan').textContent = t.can;
    $('pdBar').style.width = t.pct * 100 + '%'; $('pdPct').textContent = pctTxt(t.pct);
    $('pdBar').parentElement.classList.toggle('cheia', t.val > 0 && !t.falta);
    $('pdSub').textContent = t.falta ? `${t.falta > 1 ? 'Faltam' : 'Falta'} ${t.falta} de ${t.val} pacotes.` : 'Tudo conferido.';
    // Um painel por plataforma, com barra própria. Clicar filtra as listas por ela.
    $('pdPlats').innerHTML = plats().map(src => {
      const c = conta(S.pk.filter(p => plat(p) === src)), on = S.plat === src;
      return `<button type="button" class="pd-plat pl-${cls(src)}${on ? ' on' : ''}${c.val && !c.falta ? ' cheia' : ''}" data-plat="${esc(src)}" aria-pressed="${on}" title="${on ? 'Mostrar todas as plataformas nas listas' : 'Mostrar só ' + esc(src) + ' nas listas'}">
<span class="pd-plat-cab"><span class="pd-plat-nome">${esc(src)}</span><b>${pctTxt(c.pct)}</b></span>
<span class="prog pd-prog"><i style="width:${c.pct * 100}%"></i></span>
<span class="pd-plat-num"><span><b>${c.ok}</b> de ${c.val} conferidos</span><span>${c.falta ? `<b>${c.falta}</b> ${c.falta > 1 ? 'faltam' : 'falta'}` : 'completo ✓'}${c.can ? ` · ${c.can} cancel.` : ''}</span></span>
<span class="pd-plat-arq">${esc(S.files[src] || '')}</span>
</button>`;
    }).join('');
  }
  $('pdPlats').addEventListener('click', e => {
    const b = e.target.closest('[data-plat]'); if (!b) return;
    S.plat = S.plat === b.dataset.plat ? '' : b.dataset.plat; salva(); tudo();
  });

  /* ---------- listas ---------- */
  function filtra(arr, semPrazo) {
    const q = $('pdBusca').value.trim().toLowerCase(), f = $('pdEnvio').value;
    return arr.filter(p => (!S.plat || plat(p) === S.plat) && (!f || p.forma === f) && (semPrazo || ((!S.prz.length || S.prz.includes(situacao(p))) && (!S.dias.length || S.dias.includes(diaDe(p))))) && (!q || [p.comp, p.cid, p.env, p.rast, ...p.vendas, ...p.itens.map(i => i.tit + ' ' + i.var + ' ' + i.sku)].join(' ').toLowerCase().includes(q)));
  }
  function pkHTML(p, btn) {
    return `<div class="pd-pk pl-${cls(plat(p))}"><h3>${esc(nome(p))}</h3><span>${btn}</span><p>${tagsHTML(p, true)} ${!p.comp && p.cid ? esc(p.cid) + ' · ' : ''}${refHTML(p)}${S.done[p.id] ? ' · conferido ' + esc(S.done[p.id]) : ''}</p><ul>${p.itens.map(i => `<li>${i.un}× ${esc(i.tit)}${i.var && i.var !== '-' ? ' (' + esc(i.var) + ')' : ''}</li>`).join('')}</ul></div>`;
  }
  // Separa a lista em blocos por plataforma, cada um com cabeçalho colorido.
  // Com comPrazo = true, ordena pelo prazo e separa atrasados, hoje e próximos dias dentro de cada plataforma.
  function porPlat(arr, linha, vazio, comPrazo) {
    if (!arr.length) return `<p class="pd-vazio">${vazio}</p>`;
    return plats().map(src => {
      const a = arr.filter(p => plat(p) === src); if (!a.length) return '';
      return `<div class="pd-grupo pl-${cls(src)}"><div class="pd-grupo-cab"><span class="pd-pl ${cls(src)}">${esc(src)}</span><span>${a.length} pacote${a.length > 1 ? 's' : ''}</span></div>${comPrazo ? blocosPrazo(a, linha) : a.map(linha).join('')}</div>`;
    }).join('');
  }
  function blocosPrazo(arr, linha) {
    if (arr.every(p => situacao(p) === 'sem')) return arr.map(linha).join('');
    const a = porPrazo(arr);
    return PRAZOS.map(([k, rot]) => { const b = a.filter(p => situacao(p) === k); return b.length ? `<div class="pd-prz-cab ${k}">${rot} <b>${b.length}</b></div>` + b.map(linha).join('') : ''; }).join('');
  }
  // Botões do prazo: dá para ligar mais de um (atrasados + hoje). Os números são os da aba aberta.
  function filtroPrazo(base) {
    const tem = new Set(S.pk.filter(p => !S.plat || plat(p) === S.plat).map(situacao)), usa = ['atras', 'hoje', 'prox'].some(k => tem.has(k));
    S.prz = usa ? S.prz.filter(k => k !== 'sem' || tem.has('sem')) : [];
    $('pdPrazo').hidden = !usa;
    if (!usa) return;
    const a = filtra(base, true), n = k => a.filter(p => situacao(p) === k).length;
    $('pdPrazo').innerHTML = `<button type="button" class="chip${S.prz.length ? '' : ' on'}" data-prz="" aria-pressed="${!S.prz.length}">Todos <small>${a.length}</small></button>` + PRAZOS.filter(x => x[0] !== 'sem' || tem.has('sem')).map(([k, rot]) => `<button type="button" class="chip ${k}${S.prz.includes(k) ? ' on' : ''}" data-prz="${k}" aria-pressed="${S.prz.includes(k)}">${rot} <small>${n(k)}</small></button>`).join('');
  }

  /* ---------- calendário: filtra pelo dia do prazo de envio ---------- */
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  let calAberto = false, calMes = ''; // calMes: "2027-01"; vazio = escolhe sozinho
  const ddmm = d => d.slice(8, 10) + '/' + d.slice(5, 7);
  const somaMes = (m, n) => { const [a, b] = m.split('-').map(Number); return new Date(Date.UTC(a, b - 1 + n, 1)).toISOString().slice(0, 7); };
  // base: pacotes da aba (nas abas Faltam, Livros e Conferidos, todos os válidos, para o dia já conferido continuar marcado).
  function calendario(base) {
    const todos = [...new Set(S.pk.map(diaDe).filter(Boolean))].sort();
    S.dias = S.dias.filter(d => todos.includes(d)).sort();
    const n = S.dias.length;
    $('pdDataTxt').textContent = !n ? 'todas' : n < 4 ? S.dias.map(ddmm).join(', ') : n + ' dias';
    $('pdDataBtn').classList.toggle('on', n > 0);
    $('pdDataBtn').setAttribute('aria-expanded', calAberto);
    $('pdDataX').hidden = !n;
    $('pdCal').hidden = !calAberto;
    if (!calAberto) return;
    const h = hoje(), porDia = new Map(), a = filtra(base, true);
    for (const p of a) { const d = diaDe(p); if (!d) continue; const x = porDia.get(d) || {n: 0, falta: 0}; x.n++; if (!S.done[p.id]) x.falta++; porDia.set(d, x); }
    const ds = [...porDia.keys()].sort();
    if (!calMes) calMes = (S.dias[0] || ds.find(d => d >= h) || ds[ds.length - 1] || h).slice(0, 7);
    const meses = [...todos, h].map(d => d.slice(0, 7)).sort(), [ano, mes] = calMes.split('-').map(Number);
    const vazios = new Date(Date.UTC(ano, mes - 1, 1)).getUTCDay(), fim = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    const cel = [];
    for (let i = 1; i <= fim; i++) {
      const d = calMes + '-' + String(i).padStart(2, '0'), x = porDia.get(d), on = S.dias.includes(d), pronto = x && !x.falta && S.tab !== 'can';
      const diz = !x ? 'sem pedidos' : `${x.n} ${x.n > 1 ? 'pacotes' : 'pacote'}${S.tab === 'can' ? '' : pronto ? ', tudo conferido' : `, ${x.falta > 1 ? 'faltam' : 'falta'} ${x.falta}`}`;
      cel.push(`<button type="button" class="pd-dia${x ? pronto ? ' tem pronto' : ' tem' : ''}${on ? ' on' : ''}${d === h ? ' hoje' : ''}" data-dia="${d}" aria-pressed="${on}" aria-label="${i} de ${MESES[mes - 1]}${d === h ? ' (hoje)' : ''}: ${diz}" title="${diz}"${x || on ? '' : ' disabled'}><b>${i}</b><small>${!x ? '' : pronto ? '✓' : S.tab === 'can' ? x.n : x.falta}</small></button>`);
    }
    const sem = a.filter(p => !diaDe(p)), de = [...new Set(sem.map(plat))].join(', ');
    $('pdCal').innerHTML = `<div class="pd-cal-cab"><button type="button" class="sec" data-mes="-1" aria-label="Mês anterior"${calMes <= meses[0] ? ' disabled' : ''}>‹</button><b aria-live="polite">${MESES[mes - 1]} de ${ano}</b><button type="button" class="sec" data-mes="1" aria-label="Próximo mês"${calMes >= meses[meses.length - 1] ? ' disabled' : ''}>›</button></div>
<div class="pd-cal-sem" aria-hidden="true">${['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'].map(x => `<span>${x}</span>`).join('')}</div>
<div class="pd-cal-dias">${'<span></span>'.repeat(vazios)}${cel.join('')}</div>
<p class="pd-cal-leg">${S.tab === 'can' ? '<span class="tem">Com cancelados</span>' : '<span class="tem">Com pedidos (quantos faltam)</span><span class="pronto">Tudo conferido</span>'}<span>Sem pedidos</span></p>
${sem.length ? `<p class="pd-cal-obs">${sem.length} ${sem.length > 1 ? 'pacotes' : 'pacote'} (${esc(de)}) sem data de envio no relatório: só ${sem.length > 1 ? 'aparecem' : 'aparece'} com "todas" as datas.</p>` : ''}
<div class="acts"><button type="button" data-fecha>Pronto</button></div>`;
  }
  const fechaCal = () => { calAberto = false; tudo(); $('pdDataBtn').focus(); };
  $('pdDataBtn').addEventListener('click', () => { calAberto = !calAberto; calMes = ''; tudo(); });
  $('pdDataX').addEventListener('click', () => { S.dias = []; salva(); tudo(); $('pdDataBtn').focus(); });
  $('pdCal').addEventListener('keydown', e => { if (e.key === 'Escape') fechaCal(); });
  $('pdCal').addEventListener('click', e => {
    const d = e.target.closest('[data-dia]')?.dataset.dia, m = e.target.closest('[data-mes]')?.dataset.mes;
    if (e.target.closest('[data-fecha]')) return fechaCal();
    if (m) { calMes = somaMes(calMes, +m); tudo(); $('pdCal').querySelector(`[data-mes="${m}"]`).focus(); }
    if (!d) return;
    S.dias = S.dias.includes(d) ? S.dias.filter(x => x !== d) : [...S.dias, d];
    S.prz = []; // o dia vale no lugar de "Atrasados", "Vencem hoje"…
    salva(); tudo();
    $('pdCal').querySelector(`[data-dia="${d}"]`)?.focus();
  });

  let diaTela = '';
  function tudo() {
    diaTela = hoje();
    const has = S.pk.length > 0;
    $('pdMain').hidden = !has; $('pdDrop').hidden = has;
    if (!has) { $('pdSub').textContent = 'Carregue a lista do Mercado Livre, da Shopee ou da Amazon e leia as etiquetas.'; return; }
    const ps = plats(); if (S.plat && !ps.includes(S.plat)) S.plat = '';
    progresso();
    $('pdArq').textContent = Object.values(S.files).join(' + ');
    const psel = $('pdPlat');
    psel.innerHTML = '<option value="">Plataformas: todas</option>' + ps.map(f => `<option>${esc(f)}</option>`).join(''); psel.value = S.plat;
    const fs = [...new Set(S.pk.filter(p => !S.plat || plat(p) === S.plat).map(p => p.forma))].sort(), sel = $('pdEnvio'), cur = sel.value;
    sel.innerHTML = '<option value="">Todas as entregas</option>' + fs.map(f => `<option>${esc(f)}</option>`).join(''); sel.value = fs.includes(cur) ? cur : '';

    const val = S.pk.filter(p => !p.can), ok = val.filter(p => S.done[p.id]), falta = val.filter(p => !S.done[p.id]), can = S.pk.filter(p => p.can);
    calendario(S.tab === 'can' ? can : val);
    filtroPrazo({ok, can}[S.tab] || falta);
    const nLiv = new Set(filtra(falta).flatMap(p => p.itens.map(i => i.sku || i.tit))).size;
    const qt = {falta: filtra(falta).length, livros: nLiv, ok: filtra(ok).length, can: filtra(can).length};
    document.querySelectorAll('#pdTabs [data-t]').forEach(b => {
      const on = b.dataset.t === S.tab;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', on);
      b.innerHTML = esc({falta: 'Faltam', livros: 'Livros a separar', ok: 'Conferidos', can: 'Cancelados'}[b.dataset.t]) + ` <small>${qt[b.dataset.t]}</small>`;
    });

    let h;
    if (S.tab === 'falta') h = porPlat(filtra(falta), p => pkHTML(p, `<button class="pd-sm" data-ok="${esc(p.id)}" type="button">Conferir</button>`), S.dias.length ? 'Nada faltando para essa data.' : 'Nada faltando aqui.', true);
    else if (S.tab === 'ok') h = porPlat(filtra(ok).sort((x, y) => String(S.done[y.id]).localeCompare(String(S.done[x.id]))), p => pkHTML(p, `<button class="sec pd-sm" data-un2="${esc(p.id)}" type="button">Desfazer</button>`), 'Nenhum pacote conferido ainda.');
    else if (S.tab === 'can') h = porPlat(filtra(can), p => pkHTML(p, ''), 'Nenhum cancelado.');
    else {
      // Livros somados de todas as plataformas, com quanto vai para cada uma.
      const m = new Map();
      for (const p of filtra(falta)) for (const i of p.itens) {
        const k = i.sku || i.tit, x = m.get(k) || {tit: i.tit, sku: i.sku, un: 0, pk: 0, por: {}};
        x.un += i.un; x.pk++; x.por[plat(p)] = (x.por[plat(p)] || 0) + i.un; m.set(k, x);
      }
      const a = [...m.values()].sort((x, y) => y.un - x.un || x.tit.localeCompare(y.tit));
      h = a.length ? a.map(x => `<div class="pd-agg"><span class="pd-qty">${x.un}</span><div><b>${esc(x.tit)}</b><small>EAN/SKU ${esc(x.sku || '—')} · ${x.pk} pacote(s)</small><span class="pd-por">${ps.filter(s => x.por[s]).map(s => `<span class="pd-pl ${cls(s)}">${esc(s)} · ${x.por[s]}</span>`).join('')}</span></div></div>`).join('') : '<p class="pd-vazio">Nenhum livro para separar.</p>';
    }
    $('pdLista').innerHTML = h;
  }
  $('pdTabs').addEventListener('click', e => { const b = e.target.closest('[data-t]'); if (b) { S.tab = b.dataset.t; salva(); tudo(); } });
  $('pdPrazo').addEventListener('click', e => {
    const b = e.target.closest('[data-prz]'); if (!b) return;
    const k = b.dataset.prz;
    S.dias = [];
    S.prz = !k ? [] : S.prz.includes(k) ? S.prz.filter(x => x !== k) : [...S.prz, k];
    salva(); tudo();
    $('pdPrazo').querySelector(`[data-prz="${k}"]`)?.focus();
  });
  // Virou o dia com a tela aberta: "hoje" muda.
  const viraDia = () => { if (S.pk.length && diaTela !== hoje()) tudo(); };
  setInterval(viraDia, 60000);
  document.addEventListener('visibilitychange', viraDia);
  $('pdBusca').addEventListener('input', debounce(tudo, 150));
  $('pdEnvio').addEventListener('change', tudo);
  $('pdPlat').addEventListener('change', () => { S.plat = $('pdPlat').value; salva(); tudo(); });
  $('pdLista').addEventListener('click', e => {
    const a = e.target.closest('[data-ok]'), b = e.target.closest('[data-un2]');
    if (a) { S.done[a.dataset.ok] = hora(); salva(); tudo(); }
    if (b) { delete S.done[b.dataset.un2]; salva(); tudo(); }
  });
  $('pdZerar').addEventListener('click', () => $('pdConfirm').showModal());
  $('pdNao').addEventListener('click', () => $('pdConfirm').close());
  $('pdSim').addEventListener('click', () => { S.done = {}; salva(); tudo(); $('pdConfirm').close(); mostra(''); });

  carrega(); tudo();
})();
