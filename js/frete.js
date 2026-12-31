'use strict';
// ===== Entrada de frete: a tela =====
// Recebe os XMLs e PDFs, mostra o que foi lido em cada nota e deixa escolher quais serão lançadas.
// A leitura é do FreteCore (js/frete-core.js); a automação é do FreteRobo (js/frete-robo.js).
// Tudo o que vem do XML entra na página como texto (textContent), nunca como HTML.
(() => {
  const SEL = 'frete:sel';
  let notas = [], filtro = '', busca = '', lendo = 0, fila = Promise.resolve();
  let sel = new Set();            // ids marcados
  const abertas = new Set();      // ids com o detalhe aberto
  let linhas = new Map();         // id -> {n, corpo, tr, caixa, lanc, bt} do que está desenhado
  let ultima = new Map();         // id -> última situação de lançamento vista

  // ----- Peças -----
  const TRACOS = {
    ok: 'm5 12.5 4.500 4.500L19 7.500', erro: 'M6.500 6.500l11 11M17.500 6.500l-11 11', atencao: 'M12 3.500 2.500 20h19zM12 10v4.500M12 17v.01',
    fora: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM5.700 5.700l12.600 12.600', copiar: 'M9 9h11v11H9zM5 15H4V4h11v1', seta: 'm6 9 6 6 6-6', andando: 'M20 12a8 8 0 1 1-2.500-5.800M20 3v5h-5', espera: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7.500V12l3 2'
  };
  function icone(nome) {
    const ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'frt-i');
    p.setAttribute('d', TRACOS[nome]); s.appendChild(p);
    return s;
  }
  function el(tag, classe, texto) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto != null) e.textContent = texto;
    return e;
  }
  const plural = (n, um, varios) => nf(n) + ' ' + (n === 1 ? um : varios);
  const grupos = c => c.replace(/(.{4})(?=.)/g, '$1 ');
  const curta = c => c.length > 20 ? c.slice(0, 4) + ' … ' + grupos(c.slice(-8)) : c;
  const dataBR = d => /^\d{4}-\d\d-\d\d$/.test(d) ? d.split('-').reverse().join('/') : d;
  const cnpjBR = c => c.length === 14 ? c.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, '$1.$2.$3/$4-$5') : c.length === 11 ? c.replace(/^(.{3})(.{3})(.{3})(.{2})$/, '$1.$2.$3-$4') : c;
  const nomeNota = n => n.num ? 'nota ' + n.num : 'nota do arquivo ' + n.arquivo;
  const escolhivel = n => n.situacao !== 'fora';
  const estado = n => FreteCore.situacaoLanc(n.id);
  const lancada = n => estado(n) === 'lancada';
  const marcavel = n => escolhivel(n) && FreteCore.livre(n.id); // só a que está por lançar ou deu erro
  const reais = lista => brl(lista.reduce((t, n) => t + Math.round(n.valor * 100), 0) / 100);
  // problemas primeiro, depois pelo número
  const ORDEM = {atencao: 0, fora: 1, pronta: 2};
  const porOrdem = (x, y) => ORDEM[x.situacao] - ORDEM[y.situacao] || num(x.num) - num(y.num);

  async function copiar(texto) {
    try { await navigator.clipboard.writeText(texto); return true; } catch (e) {}
    // sem permissão, ou página aberta direto do arquivo
    const t = el('textarea'); t.value = texto; t.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(t); t.select();
    let deu = false;
    try { deu = document.execCommand('copy'); } catch (e) {}
    t.remove();
    return deu;
  }
  function botaoCopiar(texto, oque, comTexto) {
    const b = el('button', 'sec frt-cp'), rot = comTexto ? el('span', '', 'Copiar') : null;
    let volta;
    b.type = 'button'; b.title = 'Copiar ' + oque; b.setAttribute('aria-label', 'Copiar ' + oque);
    b.append(icone('copiar'), ...(rot ? [rot] : []));
    b.addEventListener('click', async () => {
      const deu = await copiar(texto);
      b.replaceChild(icone(deu ? 'ok' : 'erro'), b.firstChild);
      if (rot) rot.textContent = deu ? 'Copiado' : 'Não copiou';
      $('frFala').textContent = deu ? 'Copiado: ' + oque + '.' : 'Não consegui copiar.';
      b.focus({preventScroll: true});
      clearTimeout(volta);
      volta = setTimeout(() => { b.replaceChild(icone('copiar'), b.firstChild); if (rot) rot.textContent = 'Copiar'; }, 1800);
    });
    return b;
  }

  // ----- Envio -----
  // Um envio espera o anterior acabar: dá para soltar mais arquivos no meio da leitura.
  function enviar(arquivos) {
    if (!arquivos.length) return;
    lendo++; ocupado();
    fila = fila.then(() => ler(arquivos)).finally(() => { lendo--; ocupado(); });
  }
  function ocupado() {
    $('frProg').hidden = !lendo;
    $('frLimpar').disabled = !!lendo;
  }
  function andamento(feitas, total) {
    $('frProgT').textContent = total ? 'Lendo ' + nf(feitas) + ' de ' + nf(total) : 'Abrindo os arquivos…';
    $('frProgB').style.width = (total ? feitas / total * 100 : 0) + '%';
  }
  async function ler(arquivos) {
    andamento(0, 0);
    $('frErr').textContent = ''; $('frAviso').textContent = '';
    let r;
    try { r = await FreteCore.lerArquivos(arquivos, andamento); }
    catch (e) { $('frErr').textContent = e.message || 'Não consegui abrir os arquivos.'; return; }
    const {novas, repetidas} = somar(r.notas), foraAntes = notas.filter(n => n.cancelada).length;
    const guardou = !notas.length || FreteCore.guardar(notas); // também marca as canceladas que chegaram agora
    const canceladas = notas.filter(n => n.cancelada).length - foraAntes;
    novas.forEach(n => { if (n.situacao === 'pronta' && estado(n) === 'pendente') sel.add(n.id); });
    filtro = busca = $('frQ').value = '';
    const av = [], rep = r.repetidas.length + repetidas;
    if (rep) av.push(plural(rep, 'nota repetida não entrou de novo.', 'notas repetidas não entraram de novo.'));
    if (canceladas > 0) av.push(plural(canceladas, 'nota da lista foi cancelada e ficou de fora.', 'notas da lista foram canceladas e ficaram de fora.'));
    if (r.ignorados.length) av.push(plural(r.ignorados.length, 'arquivo não é XML nem PDF e foi ignorado: ', 'arquivos não são XML nem PDF e foram ignorados: ') + r.ignorados.slice(0, 3).join(', ') + (r.ignorados.length > 3 ? ' e outros' : '') + '.');
    if (!guardou) av.push('Não deu para guardar a lista neste navegador. Se fechar a página, envie de novo.');
    if (!notas.length) { $('frErr').textContent = ['Nenhuma nota de frete nestes arquivos.', ...av].join(' '); return; }
    $('frAviso').textContent = av.join(' ');
    tudo();
  }
  // Junta sem repetir. Se a mesma nota vier completa agora (com protocolo, por exemplo), vale a nova.
  function somar(lista) {
    const novas = [], onde = new Map(notas.map((n, i) => [n.id, i]));
    let repetidas = 0;
    lista.forEach(n => {
      const i = onde.get(n.id);
      if (i === undefined) { notas.push(n); novas.push(n); }
      else {
        const antes = notas[i], fica = notas[i] = FreteCore.escolher(antes, n);
        // trocar PDF por XML não mexe na marca que a pessoa já fez
        if (fica === n && antes.situacao !== 'pronta') novas.push(n); else repetidas++;
      }
    });
    return {novas, repetidas};
  }

  // ----- Resumo -----
  function frase(r) {
    if (r.prontas === r.total) return r.total === 1 ? 'A nota foi lida por completo.' : 'Todas as ' + nf(r.total) + ' notas foram lidas por completo.';
    let t = r.prontas ? nf(r.prontas) + ' de ' + nf(r.total) + ' notas ' + (r.prontas === 1 ? 'lida' : 'lidas') + ' por completo.' : r.total === 1 ? 'A nota não está pronta.' : 'Nenhuma das ' + nf(r.total) + ' notas está pronta.';
    if (r.atencao) t += ' ' + plural(r.atencao, 'precisa', 'precisam') + ' da sua atenção.';
    if (r.fora) t += ' ' + plural(r.fora, 'ficou', 'ficaram') + ' de fora.';
    return t;
  }
  function tudo() {
    $('frOut').hidden = !notas.length;
    // o cancelamento pode ter chegado depois: nota de fora nunca fica marcada
    notas.forEach(n => { if (!marcavel(n)) sel.delete(n.id); });
    notas.forEach(n => ultima.set(n.id, estado(n)));
    const r = FreteCore.resumo(notas);
    $('frFrase').textContent = notas.length ? frase(r).replace(/(\d) /g, '$1\u00a0') : '';
    $('frRes').classList.toggle('tudo-ok', r.prontas === r.total);
    $('frValor').textContent = brl(r.valor);
    $('frValorN').hidden = !r.fora;
    const q = {'': r.total, pronta: r.prontas, atencao: r.atencao, fora: r.fora};
    document.querySelectorAll('#frFil .chip').forEach(b => {
      b.querySelector('b').textContent = nf(q[b.dataset.f]);
      b.disabled = !q[b.dataset.f];
    });
    lista(); selecao();
  }

  // ----- Lista -----
  function visiveis() {
    const b = nrm(busca), d = b.replace(/[\s.\-/]/g, '');
    const acha = n => !b || (/^\d+$/.test(d) && (n.num.includes(d) || n.chave.includes(d))) || nrm(n.chave) === d || nrm(n.emit.nome || n.arquivo).includes(b);
    return notas.filter(n => (!filtro || n.situacao === filtro) && acha(n)).sort(porOrdem);
  }
  function lista() {
    const vis = visiveis(), f = document.createDocumentFragment(), t = $('frTab');
    document.querySelectorAll('#frFil .chip').forEach(b => { const on = b.dataset.f === filtro; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    linhas = new Map();
    vis.forEach(n => f.appendChild(linha(n)));
    t.querySelectorAll('tbody').forEach(b => b.remove());
    t.appendChild(f);
    t.hidden = !vis.length;
    $('frVazio').hidden = !!vis.length;
  }

  const CURTO = {num: 'Nota', serie: 'Série', modelo: 'Modelo', chave: 'Chave', protocolo: 'Protocolo'};
  function celCheck(tr, c) {
    const cel = td(tr, '', 'l frt-c c-' + c.campo + (c.ok ? '' : ' ruim'));
    const v = !c.valor ? (c.campo === 'serie' || c.campo === 'chave' ? 'não lida' : 'não lido') : c.campo === 'chave' ? curta(c.valor) : c.valor;
    cel.append(icone(c.ok ? 'ok' : 'erro'), el('span', 'frt-rot', c.campo === 'num' && !c.valor ? 'Número' : CURTO[c.campo]), el('span', 'frt-v', v), el('span', 'frt-so', c.ok ? 'certo' : 'com problema'));
    if (c.campo === 'chave' && c.valor) cel.appendChild(botaoCopiar(c.valor, 'a chave de acesso'));
  }
  // Linha de aviso embaixo da nota: ícone, título e frases.
  function aviso(classe, ic, titulo, frases) {
    const tr = el('tr', 'frt-m ' + classe), c = td(tr, '', 'l'), caixa = el('div'), ps = el('div');
    c.colSpan = 10;
    frases.forEach((x, i) => {
      const p = el('p');
      if (!i) p.appendChild(el('b', '', titulo + ' '));
      p.append(x); ps.appendChild(p);
    });
    caixa.append(icone(ic), ps); c.appendChild(caixa);
    return tr;
  }

  function linha(n) {
    const corpo = el('tbody', 'frt-n ' + n.situacao), tr = el('tr', 'frt-l'), l = {n, corpo, tr};
    linhas.set(n.id, l);
    const rot = el('label'), cx = l.caixa = el('input');
    cx.type = 'checkbox'; cx.checked = sel.has(n.id);
    cx.setAttribute('aria-label', 'Marcar ' + nomeNota(n) + ' para lançar');
    cx.addEventListener('change', () => { if (cx.checked) sel.add(n.id); else sel.delete(n.id); selecao(); });
    rot.appendChild(cx);
    td(tr, '', 'frt-ck').appendChild(rot);
    n.checks.forEach(c => celCheck(tr, c));
    td(tr, '', 'l frt-tr').appendChild(el('span', '', n.emit.nome || n.arquivo)); // nome comprido corta em duas linhas; o detalhe mostra inteiro
    td(tr, n.valor ? brl(n.valor) : '—', 'frt-val');
    l.lanc = td(tr, '', 'l frt-la');
    const bt = l.bt = el('button', 'sec frt-ab');
    bt.type = 'button'; bt.setAttribute('aria-label', 'Detalhes da ' + nomeNota(n)); bt.appendChild(icone('seta'));
    td(tr, '', 'frt-cab').appendChild(bt);
    corpo.appendChild(tr);
    situacao(l);
    if (n.motivos.length) corpo.appendChild(n.situacao === 'fora' ? aviso('', 'fora', 'Fora:', n.motivos) : aviso('', 'atencao', 'Atenção:', n.motivos));
    abrir(l, abertas.has(n.id));
    corpo.addEventListener('click', e => {
      if (!e.target.closest('.frt-ab') && (e.target.closest('button,label,input,.frt-d') || String(getSelection()))) return;
      abrir(l, !abertas.has(n.id));
    });
    return corpo;
  }

  // situação: [ícone, texto, título da observação]
  const LANC = {
    pendente: ['espera', 'Por lançar'], preenchendo: ['andando', 'Preenchendo'], gravando: ['andando', 'Gravando'], gravada: ['andando', 'Incompleta'], completando: ['andando', 'Completando'],
    lancada: ['ok', 'Já lançada'], erro: ['atencao', 'Deu erro', 'Erro ao lançar:'], conferir: ['atencao', 'Conferir', 'Confira no Nerus:']
  };
  function situacao(l) {
    const fora = !escolhivel(l.n), s = estado(l.n), r = fora ? ['fora', 'Não lança'] : LANC[s], x = FreteCore.lanc(l.n.id), velha = l.corpo.querySelector('.frt-er');
    l.lanc.className = 'l frt-la ' + (fora ? 'nada' : s);
    l.lanc.replaceChildren(...(fora ? [] : [icone(r[0])]), el('span', '', r[1]));
    l.caixa.disabled = !marcavel(l.n);
    l.caixa.parentNode.title = fora ? 'Esta nota ficou de fora e não pode ser lançada' : s === 'lancada' ? 'Esta nota já foi lançada' : l.caixa.disabled ? 'Esta nota está em andamento ou precisa ser conferida no Nerus' : '';
    if (velha) velha.remove();
    if (r[2] && x && x.obs) l.tr.after(aviso('frt-er', 'atencao', r[2], [x.obs]));
  }

  // ----- Detalhe -----
  function documento(c) {
    const s = el('small', '', c.length === 11 ? 'CPF ' : 'CNPJ ');
    s.appendChild(el('span', 'frt-doc', cnpjBR(c)));
    return s;
  }
  function abrir(l, sim) {
    const tem = l.corpo.querySelector('.frt-d');
    if (sim) abertas.add(l.n.id); else abertas.delete(l.n.id);
    l.bt.setAttribute('aria-expanded', sim);
    l.corpo.classList.toggle('aberta', sim);
    if (tem) tem.remove();
    if (sim) l.corpo.appendChild(detalhe(l.n));
  }
  function detalhe(n) {
    const tr = el('tr', 'frt-d'), c = td(tr, '', 'l'), dl = el('dl');
    c.colSpan = 10;
    const item = (rot, partes, classe) => {
      const d = el('div', classe), dd = el('dd');
      dd.append(...(partes.length ? partes : ['—']));
      d.append(el('dt', '', rot), dd); dl.appendChild(d);
    };
    const quem = p => [p.nome || '—', ...(p.cnpj ? [documento(p.cnpj)] : [])];
    const codigo = (texto, oque, mostra) => texto ? [el('span', 'frt-cod', mostra || texto), botaoCopiar(texto, oque, true)] : [];
    const la = FreteCore.lanc(n.id);
    item('Chave de acesso', codigo(n.chave, 'a chave de acesso', grupos(n.chave)), 'g');
    item('Protocolo', codigo(n.protocolo, 'o protocolo'));
    item('Data de emissão', [dataBR(n.data) || '—']);
    item('CFOP', [n.cfop || '—', ...(n.natOp ? [el('small', '', n.natOp)] : [])]);
    item('Transportadora', quem(n.emit));
    item('Tomador (quem paga)', quem(n.tomador));
    item('Remetente', quem(n.remet));
    item('Destinatário', quem(n.dest));
    item('Valor do frete', [brl(n.valor)]);
    item('ICMS', [brl(n.icms), el('small', '', 'Base ' + brl(n.bc) + ', alíquota ' + fmtPct.format(n.aliq) + '%' + (n.cst ? ', CST ' + n.cst : ''))]);
    if (la && la.s === 'lancada' && la.em) {
      const quando = [new Date(la.em).toLocaleString('pt-BR', {dateStyle: 'short', timeStyle: 'short'})];
      if (la.obs === A_MAO) {
        const b = el('button', 'sec', 'Desfazer');
        b.type = 'button'; b.setAttribute('aria-label', 'Desfazer: a ' + nomeNota(n) + ' não foi lançada à mão');
        b.addEventListener('click', () => {
          if ((FreteCore.lanc(n.id) || {}).obs !== A_MAO) return; // o robô já confirmou que está lançada
          if (!FreteCore.marcarLanc(n.id, 'pendente')) { $('frAviso').textContent = NAO_GUARDOU; return; }
          if (window.FreteRobo) FreteRobo.desfazer(n.id);
          mudouLanc();
        });
        quando.push(el('small', '', A_MAO), b);
      }
      item('Lançada em', quando);
    }
    const ul = el('ul');
    n.nfes.forEach(k => {
      const li = el('li');
      li.append(el('b', '', 'NF-e ' + (num(k.slice(25, 34)) || '')), el('span', 'frt-cod', grupos(k)), botaoCopiar(k, 'a chave da NF-e', true));
      ul.appendChild(li);
    });
    item('NF-e transportadas (' + n.nfes.length + ')', n.nfes.length ? [ul] : [], 'g');
    item('Arquivo', [n.arquivo], 'g');
    c.appendChild(dl);
    return tr;
  }

  // ----- Lançada à mão -----
  const A_MAO = FreteCore.A_MAO, NAO_GUARDOU = 'Não deu para guardar neste navegador. Nada foi marcado.';
  function mudouLanc() {
    document.dispatchEvent(new CustomEvent('frete:lanc'));
    linhas.forEach(l => { if (abertas.has(l.n.id)) abrir(l, true); });
  }
  // A que já foi mandada ao robô fica de fora: ele pode estar com ela na fila.
  const paraMao = () => selecionadas().filter(n => !(window.FreteRobo && FreteRobo.enviada(n.id)));
  function marcarMao(ids) {
    const l = paraMao().filter(n => ids.has(n.id)), foram = l.filter(n => FreteCore.marcarLanc(n.id, 'lancada', A_MAO)).length;
    $('frAviso').textContent = foram < l.length ? foram ? 'Só deu para guardar ' + plural(foram, 'nota', 'notas') + ' neste navegador. Confira as outras.' : NAO_GUARDOU
      : plural(foram, 'nota marcada como lançada', 'notas marcadas como lançadas') + ' à mão.' + (foram < ids.size ? ' As outras mudaram de situação e não foram marcadas.' : '');
    mudouLanc();
  }

  // ----- Seleção -----
  // a nota pode ter sido cancelada em outra aba: confere na hora
  const selecionadas = () => { const c = FreteCore.canceladas(); return notas.filter(n => sel.has(n.id) && marcavel(n) && !c.has(n.chave)).sort((a, b) => num(a.num) - num(b.num)); };
  function selecao() {
    const s = selecionadas(), presas = notas.filter(n => escolhivel(n) && !marcavel(n)), feitas = presas.filter(lancada).length, meio = presas.length - feitas;
    const livres = notas.filter(n => n.situacao === 'pronta' && marcavel(n)), marc = livres.filter(n => sel.has(n.id)).length;
    const todas = $('frTodas');
    todas.checked = !!livres.length && marc === livres.length;
    todas.indeterminate = marc > 0 && marc < livres.length;
    todas.disabled = !livres.length;
    $('frTodasN').textContent = '(' + nf(livres.length) + ')';
    $('frSelN').textContent = s.length ? plural(s.length, 'nota marcada', 'notas marcadas') + ', ' + reais(s) : 'Nenhuma nota marcada';
    $('frMao').hidden = !paraMao().length;
    const av = [];
    if (feitas) av.push(plural(feitas, 'nota já foi lançada e não entra', 'notas já foram lançadas e não entram') + ' de novo.');
    if (meio) av.push(plural(meio, 'nota está em andamento ou espera', 'notas estão em andamento ou esperam') + ' conferência no Nerus.');
    $('frSelAv').textContent = av.join(' ');
    try { sessionStorage.setItem(SEL, JSON.stringify([...sel])); } catch (e) {}
    if (window.FreteRobo) FreteRobo.atualizar();
  }
  const caixas = () => linhas.forEach(l => { l.caixa.checked = sel.has(l.n.id); });

  // O andamento do lançamento mudou, aqui ou em outra aba: só as situações são redesenhadas.
  // Nota que mudou de situação sai da seleção, para não entrar duas vezes. A que deu erro pode ser marcada de novo à mão.
  function lancamentos() {
    if (!notas.length) return;
    notas.forEach(n => {
      const s = estado(n);
      if (!marcavel(n) || (s === 'erro' && ultima.get(n.id) !== s)) sel.delete(n.id);
      ultima.set(n.id, s);
    });
    linhas.forEach(situacao); caixas(); selecao();
  }

  // ----- Excel -----
  function exportar() {
    const SIT = {pronta: 'Pronta', atencao: 'Atenção', fora: 'Fora'};
    // [título, largura, valor]
    const COL = [['Situação', 10, n => SIT[n.situacao]], ['Motivo', 40, n => n.motivos.join(' ')], ['Número', 10, n => n.num], ['Série', 7, n => n.serie], ['Modelo', 8, n => n.modelo],
      ['Chave de acesso', 47, n => n.chave], ['Protocolo', 18, n => n.protocolo], ['Emissão', 11, n => dataBR(n.data)], ['Transportadora', 32, n => n.emit.nome], ['CNPJ da transportadora', 20, n => cnpjBR(n.emit.cnpj)],
      ['Valor do frete', 13, n => n.valor], ['CFOP', 7, n => n.cfop], ['Natureza', 28, n => n.natOp], ['Tomador', 28, n => n.tomador.nome], ['Remetente', 28, n => n.remet.nome], ['Destinatário', 28, n => n.dest.nome],
      ['Base do ICMS', 13, n => n.bc], ['Alíquota (%)', 11, n => n.aliq], ['ICMS', 11, n => n.icms], ['CST', 6, n => n.cst], ['Chaves das NF-e', 47, n => n.nfes.join(' ').slice(0, 32000)], // o Excel aceita até 32.767 letras por célula
      ['Lançamento', 12, n => escolhivel(n) ? LANC[estado(n)][1] : 'Não lança'], ['Arquivo', 30, n => n.arquivo]];
    const ws = XLSX.utils.aoa_to_sheet([COL.map(c => c[0]), ...[...notas].sort(porOrdem).map(n => COL.map(c => c[2](n)))]);
    // texto continua texto (chave e protocolo não viram número); valores com duas casas
    for (const k in ws) if (k[0] !== '!') ws[k].z = ws[k].t === 's' ? '@' : '#,##0.00';
    ws['!cols'] = COL.map(c => ({wch: c[1]}));
    ws['!autofilter'] = {ref: ws['!ref']};
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Notas de frete');
    baixar(new Blob([XLSX.write(wb, {type: 'array', bookType: 'xlsx'})], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}), 'notas-de-frete.xlsx');
  }

  // ----- Ligações -----
  areaArquivo('frDrop', 'frFile', enviar, true);
  // soltar um pouco fora do quadro também vale (senão o navegador abriria o arquivo)
  const tela = $('v-frete');
  tela.addEventListener('dragover', e => e.preventDefault());
  tela.addEventListener('drop', e => { if (e.defaultPrevented) return; e.preventDefault(); enviar([...e.dataTransfer.files]); });
  $('frFil').addEventListener('click', e => { const b = e.target.closest('.chip'); if (b) { filtro = b.dataset.f; lista(); } });
  $('frQ').addEventListener('input', debounce(() => { busca = $('frQ').value; lista(); }, 150));
  $('frVer').addEventListener('click', () => { filtro = busca = $('frQ').value = ''; lista(); $('frQ').focus(); });
  $('frTodas').addEventListener('change', e => {
    notas.forEach(n => { if (n.situacao === 'pronta' && marcavel(n)) { if (e.target.checked) sel.add(n.id); else sel.delete(n.id); } });
    caixas(); selecao();
  });
  $('frExp').addEventListener('click', exportar);
  $('frLimpar').addEventListener('click', () => {
    $('frConfT').textContent = notas.length === 1 ? 'A nota sai da tela.' : 'As ' + nf(notas.length) + ' notas saem da tela.';
    $('frConf').showModal();
  });
  let aMarcar = new Set();
  $('frMao').addEventListener('click', () => {
    const l = paraMao(), foraDaqui = selecionadas().length - l.length;
    if (!l.length) return;
    aMarcar = new Set(l.map(n => n.id));
    $('frMaoH').textContent = (l.length === 1 ? 'A nota ' + l[0].num + ' já está no Nerus?' : 'As ' + nf(l.length) + ' notas marcadas já estão no Nerus?') + (foraDaqui ? ' As já enviadas ao robô não entram.' : '');
    $('frMaoD').showModal(); $('frMaoNao').focus();
  });
  $('frMaoNao').addEventListener('click', () => $('frMaoD').close());
  $('frMaoSim').addEventListener('click', () => { $('frMaoD').close(); marcarMao(aMarcar); });
  $('frNao').addEventListener('click', () => $('frConf').close());
  $('frSim').addEventListener('click', () => {
    $('frConf').close();
    if (lendo) return;
    FreteCore.limpar();
    notas = []; sel = new Set(); ultima = new Map(); abertas.clear();
    filtro = busca = $('frQ').value = '';
    $('frErr').textContent = $('frAviso').textContent = '';
    tudo();
    $('frAbrir').focus();
  });
  document.addEventListener('frete:lanc', lancamentos);
  addEventListener('storage', e => {
    if (e.key === 'frete:lanc') lancamentos();
    if (e.key === 'frete:canceladas' && notas.length) { FreteCore.aplicarCancelamentos(notas); tudo(); }
  });

  // A lista aberta volta depois do F5, com as mesmas notas marcadas. A que deu erro volta desmarcada.
  notas = FreteCore.recuperar() || [];
  if (notas.length) {
    let s = null;
    try { s = JSON.parse(sessionStorage.getItem(SEL)); } catch (e) {}
    const ids = Array.isArray(s) ? new Set(s) : null;
    notas.forEach(n => { if (estado(n) === 'pendente' && (ids ? ids.has(n.id) : n.situacao === 'pronta')) sel.add(n.id); });
  }
  if (window.FreteRobo) FreteRobo.montar($('frRobo'), selecionadas, () => notas);
  tudo();
})();
