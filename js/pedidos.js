'use strict';
// ===== Conferência de pedidos (Mercado Livre e Shopee) =====
// Carrega os relatórios de vendas, lê o QR Code / código de barras da etiqueta e marca o pacote como conferido.
// Mostra o progresso total e o de cada plataforma separado.
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const KEY = 'ml-conferencia-v1';
  let S = {pk: [], done: {}, files: {}, tab: 'falta', plat: ''};

  // Plataformas: ordem fixa e classe de cor.
  const ORDEM = ['Mercado Livre', 'Shopee'];
  const plat = p => p.src || 'Mercado Livre';
  const cls = src => src === 'Shopee' ? 'sp' : src === 'Mercado Livre' ? 'ml' : 'ou';
  const plats = () => [...new Set(S.pk.map(plat))].sort((a, b) => (ORDEM.indexOf(a) + 1 || 99) - (ORDEM.indexOf(b) + 1 || 99) || a.localeCompare(b));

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
      throw new Error('Formato não reconhecido. Use o relatório de vendas do Mercado Livre ou o de pedidos da Shopee.');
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
        p = {id: key, src: 'Shopee', vendas: [ped], env: '', rast: v(r, c.rast), st, desc: '', comp: v(r, c.comp) || v(r, c.user), cid: last(r, 'Cidade'), forma: v(r, c.op) || 'Shopee', prazo: v(r, c.prazo), data: v(r, c.data), itens: []};
        map.set(key, p); out.push(p);
      }
      if (!tit) continue;
      const un = parseFloat(String(r[c.un] ?? '').replace(',', '.')) || 1;
      p.itens.push({tit, var: v(r, c.var), sku: v(r, c.sku) || v(r, c.skuP), pub: '', un});
    }
    return out.filter(p => p.itens.length).map(p => ({...p, stPt: traduz(p.st), can: /cancel/i.test(p.st)}));
  }
  // Procura o pacote a partir do texto lido no QR / código de barras.
  function acha(pk, txt) {
    let t = String(txt || '').trim(); if (!t) return null;
    try { const j = JSON.parse(t); if (j && (j.id || j.shipment_id)) t = String(j.id || j.shipment_id) + ' ' + t; } catch (e) {}
    const up = t.toUpperCase();
    const toks = up.match(/[A-Z0-9]{6,}/g) || [];
    const nums = up.match(/\d{8,}/g) || [];
    const chaves = p => [p.env, ...p.vendas, p.rast].filter(k => k && k.length > 5).map(k => k.toUpperCase());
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
        S = Object.assign(S, d); S.files = S.files || {};
        if (d.file && !S.files['Mercado Livre']) S.files['Mercado Livre'] = d.file;
        S.pk.forEach(p => { p.src = p.src || 'Mercado Livre'; });
      }
    } catch (e) {}
  }

  // Outra aba gravou: pega os pacotes e as conferências dela (aba e filtro abertos aqui não mudam).
  addEventListener('storage', e => {
    if (e.key !== KEY || !e.newValue) return;
    const {tab, plat: pl} = S; carrega(); S.tab = tab; S.plat = pl; tudo();
  });

  async function carregaArquivos(files) {
    const msgs = [], erros = [], lidas = new Set();
    for (const f of files) {
      try {
        const wb = XLSX.read(await f.arrayBuffer(), {type: 'array'});
        const ws = wb.Sheets[wb.SheetNames[0]];
        // número comprido (ISBN, venda, envio) sairia como 9,78E+12: usa o valor inteiro
        for (const k in ws) { const c = ws[k]; if (c && c.t === 'n' && Number.isInteger(c.v) && /E\+/i.test(c.w || XLSX.utils.format_cell(c))) c.w = String(c.v); }
        const rows = XLSX.utils.sheet_to_json(ws, {header: 1, raw: false, defval: ''});
        const pk = parse(rows);
        if (!pk.length) throw new Error('nenhum pedido encontrado');
        const src = pk[0].src;
        // O relatório novo substitui o anterior da plataforma; os enviados juntos são somados.
        const novos = new Set(pk.map(p => p.id)), junto = lidas.has(src);
        S.pk = S.pk.filter(p => plat(p) !== src || (junto && !novos.has(p.id))).concat(pk);
        S.files[src] = junto ? S.files[src] + ' + ' + f.name : f.name;
        lidas.add(src);
        msgs.push(`${pk.length} pacotes da ${src === 'Shopee' ? 'Shopee' : 'planilha do Mercado Livre'}`);
      } catch (err) { erros.push(`${f.name}: ${err.message}`); }
    }
    const ids = new Set(S.pk.map(p => p.id));
    for (const k of Object.keys(S.done)) if (!ids.has(k)) delete S.done[k];
    salva(); tudo();
    mostra((msgs.length ? `<div class="card pd-card ok"><div class="pd-verd"><span class="pd-dot"></span>Carregado: ${esc(msgs.join(' e '))}</div><p class="pd-meta">Agora leia a etiqueta de cada pacote.</p></div>` : '') +
      (erros.length ? `<div class="card pd-card no"><div class="pd-verd"><span class="pd-dot"></span>Não consegui ler</div><p class="pd-meta">${erros.map(esc).join('<br>')}</p></div>` : ''));
    if (msgs.length) $('pdCod').focus();
  }
  areaArquivo('pdDrop', 'pdXls', carregaArquivos, true);
  $('pdTroca').addEventListener('click', () => $('pdXls').click());

  /* ---------- leitura do QR (jsQR só é carregado quando precisa) ---------- */
  let jsqrP = null;
  const precisaJsQR = () => jsqrP || (jsqrP = new Promise((ok, falha) => {
    if (window.jsQR) return ok();
    const s = document.createElement('script');
    s.src = 'vendor/jsQR.js'; s.onload = ok; s.onerror = () => { jsqrP = null; falha(new Error('não consegui carregar o leitor de QR Code')); };
    document.head.appendChild(s);
  }));
  async function lerImagem(file) {
    const bmp = await createImageBitmap(file);
    if ('BarcodeDetector' in window) {
      try { const d = new BarcodeDetector(); const r = await d.detect(bmp); if (r.length) return r.map(x => x.rawValue); } catch (e) {}
    }
    await precisaJsQR();
    const cv = document.createElement('canvas'), cx = cv.getContext('2d', {willReadFrequently: true});
    for (const max of [1400, 1000, 700, 2000]) {
      const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
      cv.width = Math.round(bmp.width * k); cv.height = Math.round(bmp.height * k);
      cx.drawImage(bmp, 0, 0, cv.width, cv.height);
      const img = cx.getImageData(0, 0, cv.width, cv.height);
      const q = jsQR(img.data, img.width, img.height, {inversionAttempts: 'attemptBoth'});
      if (q && q.data) return [q.data];
    }
    return [];
  }
  $('pdFoto').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    mostra('<div class="card pd-card"><div class="pd-verd">Lendo etiqueta…</div></div>');
    try {
      const lidos = await lerImagem(f);
      if (!lidos.length) mostra(`<div class="card pd-card no"><div class="pd-verd"><span class="pd-dot"></span>Não achei o QR Code na foto</div><p class="pd-meta">Tente de novo mais perto, com o QR inteiro e bem iluminado, ou digite o número do envio.</p></div>`);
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
    try {
      stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: 'environment'}});
      if (location.hash !== '#pedidos') return fecha(); // saiu da tela enquanto a câmera abria
      const v = $('pdVid'); v.srcObject = stream; await v.play(); $('pdLive').hidden = false;
      const det = 'BarcodeDetector' in window ? new BarcodeDetector() : null;
      if (!det) await precisaJsQR();
      const cv = document.createElement('canvas'), cx = cv.getContext('2d', {willReadFrequently: true});
      const tick = async () => {
        if (!stream) return;
        let txt = '';
        try {
          if (det) { const r = await det.detect(v); if (r.length) txt = r.map(x => x.rawValue).join(' '); }
          else if (v.videoWidth) { const k = Math.min(1, 800 / v.videoWidth); cv.width = v.videoWidth * k; cv.height = v.videoHeight * k; cx.drawImage(v, 0, 0, cv.width, cv.height); const q = jsQR(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height); if (q) txt = q.data; }
        } catch (e) {}
        if (txt) { fecha(); confere(txt); if (navigator.vibrate) navigator.vibrate(80); }
        else loop = setTimeout(tick, 200);
      };
      tick();
    } catch (e) {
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
  function tagsHTML(p, semPlat) {
    return `${semPlat ? '' : platTag(p)}<span class="pd-tag">${esc(p.forma)}</span>${p.prazo ? `<span class="pd-tag">Enviar até ${esc(p.prazo.slice(8, 10) + '/' + p.prazo.slice(5, 7) + ' ' + p.prazo.slice(11, 16))}</span>` : ''}<span class="pd-tag${p.can ? ' r' : /Sem dados|Atrasado|pronta|Não pago/.test(p.stPt) ? ' w' : ''}">${esc(p.stPt)}</span>`;
  }
  function metaHTML(p) {
    return `<p class="pd-meta">${esc(p.comp)}${p.cid ? ' · ' + esc(p.cid) : ''}<br>${p.src === 'Shopee' ? 'Pedido' : 'Venda'} ${esc(p.vendas.join(', '))} · ${p.env ? 'Envio ' + esc(p.env) : 'Rastreio ' + esc(p.rast || '—')}</p>`;
  }
  // Card do resultado com a faixa da cor da plataforma.
  const cardP = (p, est, corpo) => `<div class="card pd-card ${est} pl-${cls(plat(p))}">${corpo}</div>`;
  function confere(txt) {
    if (!S.pk.length) { mostra('<div class="card pd-card no"><div class="pd-verd"><span class="pd-dot"></span>Carregue a planilha primeiro</div></div>'); return; }
    const r = acha(S.pk, txt);
    if (!r) { mostra(`<div class="card pd-card no"><div class="pd-verd"><span class="pd-dot"></span>Não está na lista</div><p class="pd-meta">Código lido: ${esc(String(txt).slice(0, 120))}</p><p class="pd-meta">Pode ser um pedido de outro relatório. Confira se a planilha é a mais recente.</p></div>`); return; }
    if (r.livro) {
      const pend = r.livro.filter(p => !S.done[p.id] && !p.can);
      mostra(`<div class="card pd-card dup"><div class="pd-verd"><span class="pd-dot"></span>Esse código é de um livro</div><p class="pd-meta">EAN ${esc(r.sku)} aparece em ${r.livro.length} pacote(s), ${pend.length} ainda faltando.</p>${pend.slice(0, 8).map(p => `<div class="pd-pk pl-${cls(plat(p))}"><h3>${esc(p.comp)}</h3><span></span><p>${tagsHTML(p)} Venda ${esc(p.vendas.join(', '))} · ${p.itens.map(i => i.un + '× ' + esc(i.tit)).join(' + ')}</p></div>`).join('')}</div>`);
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
  function mostra(h) { $('pdRes').innerHTML = h; }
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
  function filtra(arr) {
    const q = $('pdBusca').value.trim().toLowerCase(), f = $('pdEnvio').value;
    return arr.filter(p => (!S.plat || plat(p) === S.plat) && (!f || p.forma === f) && (!q || [p.comp, p.cid, p.env, p.rast, ...p.vendas, ...p.itens.map(i => i.tit + ' ' + i.sku)].join(' ').toLowerCase().includes(q)));
  }
  function pkHTML(p, btn) {
    return `<div class="pd-pk pl-${cls(plat(p))}"><h3>${esc(p.comp)}</h3><span>${btn}</span><p>${tagsHTML(p, true)} ${p.src === 'Shopee' ? 'Pedido' : 'Venda'} ${esc(p.vendas.join(', '))} · ${p.env ? 'Envio ' + esc(p.env) : 'Rastreio ' + esc(p.rast || '—')}${S.done[p.id] ? ' · conferido ' + esc(S.done[p.id]) : ''}</p><ul>${p.itens.map(i => `<li>${i.un}× ${esc(i.tit)}${i.var && i.var !== '-' ? ' (' + esc(i.var) + ')' : ''}</li>`).join('')}</ul></div>`;
  }
  // Separa a lista em blocos por plataforma, cada um com cabeçalho colorido.
  function porPlat(arr, linha, vazio) {
    if (!arr.length) return `<p class="pd-vazio">${vazio}</p>`;
    return plats().map(src => {
      const a = arr.filter(p => plat(p) === src); if (!a.length) return '';
      return `<div class="pd-grupo pl-${cls(src)}"><div class="pd-grupo-cab"><span class="pd-pl ${cls(src)}">${esc(src)}</span><span>${a.length} pacote${a.length > 1 ? 's' : ''}</span></div>${a.map(linha).join('')}</div>`;
    }).join('');
  }
  function tudo() {
    const has = S.pk.length > 0;
    $('pdMain').hidden = !has; $('pdDrop').hidden = has;
    if (!has) { $('pdSub').textContent = 'Carregue o relatório do Mercado Livre e/ou da Shopee (.xlsx) e leia as etiquetas.'; return; }
    const ps = plats(); if (S.plat && !ps.includes(S.plat)) S.plat = '';
    progresso();
    $('pdArq').textContent = Object.values(S.files).join(' + ');
    const psel = $('pdPlat');
    psel.innerHTML = '<option value="">Plataformas: todas</option>' + ps.map(f => `<option>${esc(f)}</option>`).join(''); psel.value = S.plat;
    const fs = [...new Set(S.pk.filter(p => !S.plat || plat(p) === S.plat).map(p => p.forma))].sort(), sel = $('pdEnvio'), cur = sel.value;
    sel.innerHTML = '<option value="">Todas as entregas</option>' + fs.map(f => `<option>${esc(f)}</option>`).join(''); sel.value = fs.includes(cur) ? cur : '';

    const val = S.pk.filter(p => !p.can), ok = val.filter(p => S.done[p.id]), falta = val.filter(p => !S.done[p.id]), can = S.pk.filter(p => p.can);
    const nLiv = new Set(filtra(falta).flatMap(p => p.itens.map(i => i.sku || i.tit))).size;
    const qt = {falta: filtra(falta).length, livros: nLiv, ok: filtra(ok).length, can: filtra(can).length};
    document.querySelectorAll('#pdTabs [data-t]').forEach(b => {
      const on = b.dataset.t === S.tab;
      b.classList.toggle('on', on); b.setAttribute('aria-selected', on);
      b.innerHTML = esc({falta: 'Faltam', livros: 'Livros a separar', ok: 'Conferidos', can: 'Cancelados'}[b.dataset.t]) + ` <small>${qt[b.dataset.t]}</small>`;
    });

    let h;
    if (S.tab === 'falta') h = porPlat(filtra(falta), p => pkHTML(p, `<button class="pd-sm" data-ok="${esc(p.id)}" type="button">Conferir</button>`), 'Nada faltando aqui.');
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
