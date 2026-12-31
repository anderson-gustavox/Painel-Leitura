'use strict';
// ===== Entrada de frete: cartão "Lançar no Nerus" =====
// O Painel só monta a fila e mostra o andamento. Quem lança é o robô, que é instalado à parte neste navegador.
// Os dois conversam por eventos no document, com `detail` sempre em texto JSON: 'frete-robo:ola', ':fila' e ':resolver' vão; 'frete-robo:estado' volta.
// O que chega é tratado como não confiável: formato conferido, nota desconhecida ignorada, e tudo entra na página como texto.
window.FreteRobo = (() => {
  const VERSAO = 1, ENVIADAS = 'frete:enviadas', PARADA = 120000; // sem novidade por 2 minutos: a nota foi interrompida
  const ANDANDO = ['preenchendo', 'gravando', 'gravada', 'completando'];
  let selecionadas, todas, robo = 'procurando', versao = '', verifica = false, espera, esperaFila, ids = '', falhou = false, travado = false, desenhado = '';
  const naoGuardou = new Map();   // id -> situação que o robô mandou e o navegador não conseguiu guardar
  let recusadas = new Map();      // id -> motivo
  let enviadas = new Set();       // ids mandados nesta aba, para contar o andamento
  const pedidos = new Map();      // id -> {s, t}: resposta da pessoa que o robô ainda não confirmou
  const semProtocolo = new Set(); // ids que a pessoa disse que estão no Nerus sem protocolo e chave
  const completar = new Map();    // id -> quando foi mandada ao robô para completar
  const avisados = new Map();     // id -> quando o robô foi avisado do que a pessoa fez aqui
  let doRobo = null;              // última resposta do robô: {lanc, fila}
  const p = {};                   // as partes do cartão

  function el(tag, classe, texto) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto != null) e.textContent = texto;
    return e;
  }
  function botao(classe, texto, fn) {
    const b = el('button', classe, texto);
    b.type = 'button'; b.addEventListener('click', fn);
    return b;
  }
  const plural = (n, um, varios) => nf(n) + ' ' + (n === 1 ? um : varios);
  const reais = l => brl(l.reduce((t, n) => t + Math.round(n.valor * 100), 0) / 100);
  const estado = id => FreteCore.situacaoLanc(id);
  // A nota pode já ter saído da lista: número e série também estão na chave de acesso.
  function nome(id) {
    const n = todas().find(x => x.id === id), daChave = /^\d{6}.{14}57\d{22}$/.test(id);
    if (n && n.num) return 'Nota ' + n.num + ', série ' + n.serie + (n.emit.nome ? ', ' + n.emit.nome : '');
    return daChave ? 'Nota ' + +id.slice(25, 34) + ', série ' + +id.slice(22, 25) : id.replace(/^arq:/, 'Arquivo ');
  }
  function parada(id) {
    const x = FreteCore.lanc(id), passou = Date.now() - Date.parse(x && x.em);
    return !(Math.abs(passou) < PARADA); // data ilegível conta como parada
  }
  // 'preenchendo' não entra: o robô mesmo devolve como erro, porque nada foi gravado.
  const paraConferir = () => FreteCore.emAberto().filter(id => estado(id) === 'conferir' || (estado(id) !== 'preenchendo' && (parada(id) || (estado(id) === 'gravada' && (semProtocolo.has(id) || FreteCore.lanc(id).obs)))));
  // Gravadas que podem ir de novo ao robô: ele só põe o protocolo e a chave.
  const paraCompletar = () => { const c = new Set(paraConferir()); return todas().filter(n => c.has(n.id) && !n.cancelada && estado(n.id) === 'gravada' && !(Date.now() - completar.get(n.id) < PARADA)); };

  // ----- Conversa com o robô -----
  const mandar = (tipo, dados) => document.dispatchEvent(new CustomEvent('frete-robo:' + tipo, {detail: JSON.stringify({v: VERSAO, ...dados})}));
  // O robô guarda a fila dele. O que mudou aqui depois do envio (lançada à mão, cancelada) precisa chegar lá.
  function contar() {
    if (robo !== 'ok' || !doRobo) return;
    const agora = Date.now(), novas = l => l.filter(id => !(agora - avisados.get(id) < 5000)), canc = FreteCore.canceladas();
    const mao = novas(FreteCore.aMao().filter(id => (doRobo.lanc[id] || {}).s !== 'lancada')), fora = novas((doRobo.fila || []).filter(id => canc.has(id)));
    [...mao, ...fora].forEach(id => avisados.set(id, agora));
    if (mao.length) { if (doRobo.fila) mandar('mao', {ids: mao}); else mao.filter(id => doRobo.lanc[id]).forEach(id => mandar('resolver', {id, s: 'lancada'})); } // robô antigo só entende uma por vez
    if (fora.length) mandar('tirar', {ids: fora});
  }
  function desfazer(id) { avisados.delete(id); if (robo === 'ok') mandar('desfazer', {ids: [id]}); }
  function ola() {
    clearTimeout(espera);
    espera = setTimeout(() => { if (robo === 'procurando') { robo = 'sem'; atualizar(); } }, 1500);
    mandar('ola');
  }
  // Enquanto houver um destes problemas, nada é enviado e o aviso não sai da tela.
  function bloqueio() {
    const q = FreteCore.problema();
    return q === 'ilegivel' ? ILEGIVEL : q || naoGuardou.size || falhou ? SEM_GUARDAR : '';
  }
  function avisar(texto) { const b = bloqueio(); travado = !!b; p.aviso.textContent = b || texto; }
  const texto = (t, max) => typeof t === 'string' ? t.trim().slice(0, max) : '';
  const objeto = x => !!x && typeof x === 'object' && !Array.isArray(x);

  // Copia o que o robô diz. A lançada não muda mais, e a que já está gravada no Nerus nunca volta a ser liberada.
  function copiar(id, x) {
    const antes = FreteCore.lanc(id) || {s: 'pendente', obs: '', em: ''}, obs = texto(x.obs, 300);
    naoGuardou.delete(id);
    if (antes.s === 'lancada' && x.s !== 'lancada') return false;
    if (/^(gravada|completando)$/.test(antes.s) && /^(pendente|preenchendo|gravando|erro)$/.test(x.s)) return false;
    const em = !isNaN(Date.parse(texto(x.em, 40))) ? new Date(x.em).toISOString() : '';
    if (antes.s === x.s && (x.s === 'pendente' || (antes.obs === obs && (!em || em === antes.em)))) return false;
    if (!FreteCore.marcarLanc(id, x.s, obs, em)) { naoGuardou.set(id, {s: x.s, obs, em}); return false; }
    return true;
  }
  function receber(ev) {
    let d = null;
    try { d = typeof ev.detail === 'string' ? JSON.parse(ev.detail) : null; } catch (e) {}
    if (!objeto(d)) { avisar('Chegou uma resposta do robô que o Painel não entendeu. Ela foi ignorada.'); return; }
    clearTimeout(espera);
    if (d.v !== VERSAO) { robo = 'versao'; atualizar(); return; }
    robo = 'ok'; versao = texto(d.versao, 12); verifica = d.verifica === true;
    clearTimeout(esperaFila);
    const conhecidas = new Set([...todas().map(n => n.id), ...FreteCore.emAberto()]), lanc = objeto(d.lanc) ? d.lanc : null;
    if (lanc) doRobo = {lanc, fila: Array.isArray(d.fila) ? d.fila : null};
    let mudou = false, estranhas = 0;
    if (falhou) falhou = !guardarLocal('frete:prova', '1');
    // o que faltou guardar é tentado de novo, mesmo que o robô não repita
    [...naoGuardou].forEach(([id, x]) => { mudou = copiar(id, x) || mudou; });
    Object.entries(lanc || {}).forEach(([id, x]) => {
      if (!conhecidas.has(id)) return;
      if (!objeto(x) || !FreteCore.ESTADOS.includes(x.s)) { estranhas++; return; }
      if (!copiar(id, x)) return;
      mudou = true; recusadas.delete(id);
      if (x.s !== 'gravada') { semProtocolo.delete(id); completar.delete(id); }
    });
    if (Array.isArray(d.recusadas)) d.recusadas.forEach(r => {
      if (objeto(r) && conhecidas.has(r.id)) { recusadas.set(r.id, texto(r.motivo, 300) || 'O robô não disse o motivo.'); enviadas.delete(r.id); completar.delete(r.id); }
    });
    // O que a pessoa respondeu só vale quando o robô confirma. Nota que ele não tem mais na conta está liberada.
    if (lanc) pedidos.forEach((q, id) => {
      if (!Object.hasOwn(lanc, id) && q.s === 'pendente' && /^(gravando|conferir)$/.test(estado(id))) mudou = copiar(id, {s: 'pendente'}) || mudou;
      if (q.s === 'gravada' && estado(id) === 'gravada') semProtocolo.add(id);
      if (estado(id) === q.s || Object.hasOwn(lanc, id)) { clearTimeout(q.t); pedidos.delete(id); }
    });
    p.msg.textContent = texto(d.msg, 500);
    avisar(estranhas ? 'O robô mandou uma situação que o Painel não conhece em ' + plural(estranhas, 'nota', 'notas') + '. Peça a atualização do Painel ao responsável.' : '');
    guardarEnviadas();
    if (mudou) document.dispatchEvent(new CustomEvent('frete:lanc'));
    atualizar();
  }
  const SEM_GUARDAR = 'Este navegador não conseguiu guardar o andamento. Nada mais será enviado até isso se resolver, para nenhuma nota repetir. Libere espaço no navegador e recarregue a página.';
  const ILEGIVEL = 'O histórico do que já foi lançado está estragado neste navegador. Nada será enviado, para nenhuma nota repetir. Chame o responsável.';
  function guardarEnviadas() { try { sessionStorage.setItem(ENVIADAS, JSON.stringify([...enviadas])); } catch (e) {} }

  // ----- Confirmação -----
  function perguntar(titulo, frase, sim, fn) {
    p.dT.textContent = titulo; p.dP.textContent = frase; p.dS.textContent = sim;
    p.dS.onclick = () => { p.dlg.close(); fn(); };
    p.dlg.showModal();
    p.dN.focus();
  }
  const podeEnviar = () => robo === 'ok' && !bloqueio() && selecionadas().length > 0;
  function pedirEnvio() {
    const l = selecionadas(), escolhidas = new Set(l.map(n => n.id)), jaForam = l.filter(n => enviadas.has(n.id) && estado(n.id) === 'pendente').length;
    if (!podeEnviar()) return;
    perguntar('Enviar ' + plural(l.length, 'nota', 'notas') + ' para o robô?', 'Total de ' + reais(l) + '.'
      + (jaForam ? ' ' + plural(jaForam, 'delas já foi enviada', 'delas já foram enviadas') + ' e ainda não ' + (jaForam === 1 ? 'começou' : 'começaram') + '. Veja se o robô não está com a fila antes de enviar de novo.' : '')
      + (verifica && !p.ver.checked ? ' O robô não vai verificar se elas já foram lançadas. Se alguma já estiver no Nerus, ela será gravada em dobro.' : ''),
    'Enviar', () => enviar(escolhidas));
  }
  function enviar(escolhidas) {
    // confere de novo: outra aba pode ter lançado enquanto a pergunta estava aberta
    const l = selecionadas().filter(n => escolhidas.has(n.id));
    if (!podeEnviar() || !l.length) { atualizar(); return; }
    mandarFila(l, n => FreteCore.marcarLanc(n.id, 'pendente')); // a que deu erro volta a pendente
  }
  function enviarParaCompletar() {
    const l = paraCompletar();
    if (robo !== 'ok' || bloqueio() || !l.length) { atualizar(); return; }
    // continua gravada: só o robô muda isso
    mandarFila(l, n => { const x = FreteCore.lanc(n.id); return FreteCore.marcarLanc(n.id, x.s, x.obs, x.em); });
  }
  function mandarFila(l, guardar) {
    // se não der para guardar, não envia nada
    if (!l.every(guardar)) { falhou = true; avisar(''); atualizar(); return false; }
    recusadas.clear();
    l.forEach(n => { if (estado(n.id) === 'gravada') completar.set(n.id, Date.now()); });
    enviadas = new Set([...[...enviadas].filter(id => !/^(lancada|erro)$/.test(estado(id))), ...l.map(n => n.id)]);
    guardarEnviadas(); avisar('');
    document.dispatchEvent(new CustomEvent('frete:lanc'));
    clearTimeout(esperaFila);
    esperaFila = setTimeout(() => avisar('O robô não confirmou que recebeu a fila. Veja se ele está com as notas antes de enviar de novo.'), 3000);
    mandar('fila', {verificar: p.ver.checked, notas: l.map(n => ({
      id: n.id, num: n.num, serie: n.serie, modelo: n.modelo, chave: n.chave, protocolo: n.protocolo, data: n.data, cfop: n.cfop,
      emit: {nome: n.emit.nome, cnpj: n.emit.cnpj}, tomador: {nome: n.tomador.nome, cnpj: n.tomador.cnpj},
      valor: n.valor, bc: n.bc, aliq: n.aliq, icms: n.icms, cst: n.cst, avisos: n.motivos || []
    }))});
    p.ver.checked = true; // desligar vale para um envio só
    atualizar();
    return true;
  }
  function resolver(id, s) {
    if (robo !== 'ok' || pedidos.has(id)) return;
    pedidos.set(id, {s, t: setTimeout(() => {
      pedidos.delete(id); atualizar();
      avisar('O robô não respondeu. ' + nome(id) + ' continua esperando a conferência.');
    }, 3000)});
    avisar('');
    atualizar();
    mandar('resolver', {id, s});
  }

  // ----- Desenho -----
  function linhaConferir(id) {
    const s = estado(id), x = FreteCore.lanc(id), li = el('li'), t = el('div'), a = el('div', 'acts'), gravou = s === 'gravada' || s === 'completando', n = nome(id);
    t.append(el('b', '', n), el('span', '', gravou ? 'Esta nota já foi gravada no Nerus. Falta o protocolo e a chave.' : (x && x.obs) || 'O lançamento parou no meio. Procure esta nota no Nerus.'));
    if (gravou && x && x.obs) t.append(el('span', '', x.obs));
    if (todas().some(x => x.id === id && x.cancelada)) t.append(el('span', '', 'A transportadora cancelou esta nota. Confira o lançamento no Nerus.'));
    a.append(botao('sec', 'Está lançada, com protocolo e chave', () => resolver(id, 'lancada')));
    if (!gravou) a.append(
      botao('sec', 'Está lançada, mas sem protocolo e chave', () => resolver(id, 'gravada')),
      botao('sec', 'Não está no Nerus', () => perguntar('Esta nota não está mesmo no Nerus?', n + '. Se ela já estiver lá e você confirmar, ela pode ser lançada duas vezes.', 'Não está no Nerus', () => resolver(id, 'pendente'))));
    else if (!todas().some(x => x.id === id)) t.append(el('span', '', 'Para o robô completar, envie de novo o arquivo desta nota.'));
    a.querySelectorAll('button').forEach(b => { b.disabled = robo !== 'ok' || pedidos.has(id); b.setAttribute('aria-label', b.textContent + ': ' + n); });
    li.append(t, a);
    return li;
  }
  function andamento() {
    const l = todas().filter(n => enviadas.has(n.id)), q = f => l.filter(n => f(estado(n.id))).length, conf = new Set(paraConferir());
    const feitas = q(s => s === 'lancada'), erro = q(s => s === 'erro'), fila = q(s => s === 'pendente'), dif = l.filter(n => conf.has(n.id)).length;
    const agora = todas().filter(n => ANDANDO.includes(estado(n.id)) && !conf.has(n.id));
    p.and.hidden = !l.length && !agora.length;
    if (p.and.hidden) return;
    p.andT.textContent = l.length ? nf(feitas) + ' de ' + plural(l.length, 'nota lançada', 'notas lançadas') : 'Lançamento em andamento';
    p.barra.parentNode.hidden = !l.length;
    p.barra.style.width = (l.length ? feitas / l.length * 100 : 0) + '%';
    const partes = agora.slice(0, 1).map(n => 'Agora: nota ' + n.num);
    if (fila) partes.push(nf(fila) + ' na fila');
    if (erro) partes.push(nf(erro) + ' com erro');
    if (dif) partes.push(nf(dif) + ' para conferir');
    p.andD.textContent = partes.join(' · ');
  }
  const SITUACAO = {procurando: 'Procurando o robô…', sem: 'O robô não está instalado neste navegador. Peça a instalação ao responsável.', versao: 'O robô instalado é de outra versão. Peça a atualização ao responsável.'};
  function escrever(e, t) { if (e.textContent !== t) e.textContent = t; } // não repete a leitura em voz alta
  function atualizar() {
    if (!p.raiz) return;
    contar();
    // chegou nota nova na lista: o robô pode já conhecer alguma
    const agora = todas().map(n => n.id).join(' ');
    if (agora !== ids) { ids = agora; if (robo === 'ok' && agora) { ola(); } }
    const l = selecionadas(), conf = paraConferir(), trava = bloqueio();
    if (trava || travado) { travado = !!trava; escrever(p.aviso, trava); }
    escrever(p.tem, SITUACAO[robo] || 'Robô instalado neste navegador' + (versao ? ', versão ' + versao : '') + '.');
    p.tem.className = 'frt-rtem ' + robo;
    p.denovo.hidden = robo !== 'sem' && robo !== 'versao';
    escrever(p.quantas, l.length ? plural(l.length, 'nota vai', 'notas vão') + ' para o robô, ' + reais(l) : 'Marque na lista as notas que vão para o robô.');
    p.enviar.textContent = l.length ? 'Enviar ' + plural(l.length, 'nota', 'notas') + ' para o robô' : 'Enviar notas para o robô';
    p.enviar.disabled = !podeEnviar();
    p.verL.hidden = robo !== 'ok' || !verifica; // robô antigo não sabe verificar
    andamento();
    const rec = [...recusadas], comp = paraCompletar();
    const assinatura = JSON.stringify([robo, conf.map(id => [nome(id), FreteCore.lanc(id), pedidos.has(id), todas().some(n => n.id === id && n.cancelada)]), rec, comp.map(n => n.id), trava]);
    if (assinatura === desenhado) return; // não troca os botões debaixo do cursor
    desenhado = assinatura;
    const foco = p.raiz.contains(document.activeElement) && document.activeElement.getAttribute('aria-label');
    p.conf.hidden = !conf.length;
    p.confL.replaceChildren(...conf.map(linhaConferir));
    p.comp.hidden = !comp.length;
    p.compT.textContent = plural(comp.length, 'nota já gravada só precisa', 'notas já gravadas só precisam') + ' do protocolo e da chave.';
    p.compB.disabled = robo !== 'ok' || !!trava;
    p.rec.hidden = !rec.length;
    p.recT.textContent = plural(rec.length, 'nota recusada', 'notas recusadas') + ' pelo robô';
    p.recL.replaceChildren(...rec.map(([id, m]) => { const li = el('li'); li.append(el('b', '', nome(id)), el('span', '', m)); return li; }));
    if (foco) { const b = [...p.confL.querySelectorAll('button')].find(x => x.getAttribute('aria-label') === foco); if (b) b.focus({preventScroll: true}); }
  }

  function montar(div, sel, lista) {
    selecionadas = sel; todas = lista;
    try { const e = JSON.parse(sessionStorage.getItem(ENVIADAS)); if (Array.isArray(e)) enviadas = new Set(e); } catch (e) {}
    const r = p.raiz = el('section', 'card frt-robo'), h = el('h2', '', 'Lançar no Nerus');
    h.id = 'frRoboH'; r.setAttribute('aria-labelledby', 'frRoboH');
    r.append(h, el('p', 'frt-rzero', 'Antes de começar, você precisa estar logado no Nerus, na parte que corresponde ao lançamento de notas de frete.'));

    const tem = el('div', 'frt-rlin');
    p.tem = el('p'); p.tem.setAttribute('role', 'status');
    p.denovo = botao('sec', 'Verificar de novo', () => { robo = 'procurando'; atualizar(); ola(); });
    tem.append(p.tem, p.denovo);

    const envio = el('div', 'frt-renv');
    p.quantas = el('b'); p.enviar = botao('', '', pedirEnvio); p.enviar.id = 'frEnviar';
    envio.append(p.quantas, p.enviar);

    p.verL = el('label', 'chk frt-rver'); p.ver = el('input'); p.ver.type = 'checkbox'; p.ver.id = 'frVerificar'; p.ver.checked = true;
    p.verL.append(p.ver, ' Verificar se as notas já foram lançadas no Nerus');
    p.verL.title = 'O robô procura cada nota pela chave de acesso antes de lançar e pula as que já existem. Desmarque para ganhar tempo só quando tiver certeza de que nenhuma foi lançada.';

    p.aviso = el('p', 'frt-rav'); p.aviso.setAttribute('role', 'alert');
    p.msg = el('p', 'frt-rmsg'); p.msg.setAttribute('role', 'status');

    p.and = el('div', 'frt-rand'); p.andT = el('b'); p.andD = el('span'); p.barra = el('i');
    const prog = el('div', 'prog'); prog.appendChild(p.barra);
    p.and.append(p.andT, prog, p.andD);

    const caixa = (classe, titulo) => { const c = el('div', 'frt-rcx ' + classe), t = el('h3', '', titulo), ul = el('ul'); c.append(t, ul); c.hidden = true; return [c, t, ul]; };
    [p.conf, , p.confL] = caixa('conf', 'Confira no Nerus antes de repetir');
    p.comp = el('div', 'frt-rcomp'); p.compT = el('span'); p.compB = botao('', 'Mandar o robô completar', enviarParaCompletar);
    p.comp.append(p.compT, p.compB); p.conf.appendChild(p.comp);
    [p.rec, p.recT, p.recL] = caixa('rec', '');

    p.dlg = el('dialog', 'capadlg'); p.dT = el('h3'); p.dP = el('p', 'sub'); p.dS = botao('', ''); p.dN = botao('sec', 'Cancelar', () => p.dlg.close());
    p.dT.id = 'frRoboD'; p.dlg.setAttribute('aria-labelledby', 'frRoboD');
    const a = el('div', 'acts'); a.append(p.dS, p.dN);
    p.dlg.append(p.dT, p.dP, a);

    r.append(tem, envio, p.verL, p.aviso, p.msg, p.and, p.conf, p.rec, p.dlg);
    div.replaceChildren(r);
    document.addEventListener('frete-robo:estado', receber);
    ids = todas().map(n => n.id).join(' ');
    atualizar(); ola();
    // o tempo passa sem evento nenhum: é assim que uma nota em andamento vira interrompida
    setInterval(() => { if (!div.closest('[hidden]') && FreteCore.emAberto().length) { if (robo === 'ok') mandar('ola'); atualizar(); } }, 20000);
  }
  return {montar, atualizar, desfazer, enviada: id => enviadas.has(id) && estado(id) !== 'erro'};
})();
