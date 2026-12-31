'use strict';
// Entrada de frete: leitura e conferência do CT-e (nota de frete eletrônica, em XML ou PDF) e registro do que já foi lançado. Sem tela.
const FreteCore = (() => {
  const MODELO = '57'; // CT-e. NF-e é 55, NFC-e é 65 e CT-e OS (passageiros, valores) é 67.
  const NOMES = {55: 'NF-e, nota de produto', 65: 'NFC-e, cupom', 67: 'CT-e OS, outros serviços', 58: 'MDF-e, manifesto de carga'};
  const LISTA = 'frete:lista', LANC = 'frete:lanc', CANC = 'frete:canceladas';

  // ----- Chave de acesso -----
  // Desde 2026 o CNPJ pode ter letras, e elas entram na chave (posições 7 a 18).
  const CHAVE = /^\d{6}[0-9A-Z]{12}\d{26}$/;
  // Dígito verificador: módulo 11, pesos de 2 a 9 da direita para a esquerda; a letra vale o código ASCII menos 48.
  function dvChave(c) {
    let soma = 0;
    for (let i = 0; i < 43; i++) soma += (c.charCodeAt(42 - i) - 48) * (2 + i % 8);
    const r = soma % 11;
    return r < 2 ? 0 : 11 - r;
  }
  const semZeros = s => String(s).replace(/^0+(?=.)/, '');

  // ----- Leitura -----
  const el = (pai, t) => (pai && pai.getElementsByTagNameNS('*', t)[0]) || null;
  const txt = (pai, t) => pai ? g(pai, t) : '';
  const parte = p => ({nome: txt(p, 'xNome'), cnpj: txt(p, 'CNPJ') || txt(p, 'CPF')});

  // Quem paga o frete: um código aponta para outra parte da nota, ou os dados vêm no próprio grupo.
  function tomador(inf, ide) {
    const grupo = el(ide, 'toma4') || el(ide, 'toma3') || el(ide, 'toma03') || el(inf, 'toma');
    if (!grupo) return {nome: '', cnpj: ''};
    if (txt(grupo, 'xNome')) return parte(grupo);
    const cod = grupo.localName === 'toma' ? grupo.textContent.trim() : txt(grupo, 'toma');
    return parte(el(inf, {0: 'rem', 1: 'exped', 2: 'receb', 3: 'dest'}[cod] || 'nenhum'));
  }

  const todosDe = (doc, t) => [...doc.getElementsByTagNameNS('*', t)];
  // Eventos do arquivo (pode ter vários). Cancelamento aceito pela Sefaz vira a chave cancelada; outro evento vira ''.
  function eventosDe(doc) {
    const l = todosDe(doc, 'procEventoCTe');
    return (l.length ? l : [doc]).map(evento).filter(e => e !== null);
  }
  function evento(doc) {
    const inf = el(doc, 'infEvento');
    if (!inf) return null;
    const ret = el(doc, 'retEventoCTe'), st = txt(ret, 'cStat');
    return txt(inf, 'tpEvento') === '110111' && (!st || /^13[456]$/.test(st)) ? txt(inf, 'chCTe') : '';
  }

  function conferir(n, extra) {
    const c = n.chave, valida = CHAVE.test(c), lista = [];
    const por = (campo, rot, valor, motivo) => lista.push({campo, rot, ok: !motivo, valor, motivo: motivo || ''});
    por('num', 'Número', n.num, !/^\d+$/.test(n.num) ? 'Não achei o número da nota no arquivo.'
      : valida && semZeros(c.slice(25, 34)) !== semZeros(n.num) ? 'O número não bate com o que está na chave de acesso.' : '');
    por('serie', 'Série', n.serie, !/^\d+$/.test(n.serie) ? 'Não achei a série da nota no arquivo.'
      : valida && semZeros(c.slice(22, 25)) !== semZeros(n.serie) ? 'A série não bate com a que está na chave de acesso.' : '');
    por('modelo', 'Modelo', n.modelo, !n.modelo ? 'Não achei o modelo no arquivo.'
      : n.modelo !== MODELO ? 'Modelo ' + n.modelo + (NOMES[n.modelo] ? ' (' + NOMES[n.modelo] + ')' : '') + '. A nota de frete é modelo ' + MODELO + '.'
      : valida && c.slice(20, 22) !== n.modelo ? 'O modelo não bate com o que está na chave de acesso.' : '');
    por('chave', 'Chave de acesso', c, !c ? 'Não achei a chave de acesso no arquivo.'
      : !valida ? 'A chave de acesso não tem os 44 caracteres certos.'
      : dvChave(c) !== +c[43] ? 'A chave de acesso está errada: o último dígito não confere.'
      : extra.chProt && extra.chProt !== c ? 'O protocolo do arquivo é de outra nota.'
      : n.emit.cnpj.length === 14 && c.slice(6, 20) !== n.emit.cnpj ? 'O CNPJ da transportadora não bate com o da chave de acesso.' : '');
    por('protocolo', 'Protocolo', n.protocolo, !n.protocolo ? n.origem === 'pdf' ? 'Não achei o protocolo de autorização no PDF.' : 'O XML veio sem o protocolo de autorização. Baixe de novo o XML já autorizado.'
      : !/^\d{15}$/.test(n.protocolo) ? 'O protocolo não tem os 15 dígitos.'
      : extra.cStat !== '100' && extra.cStat !== '150' ? 'A Sefaz não autorizou esta nota' + (extra.xMotivo ? ': ' + extra.xMotivo : '') + '.' : '');
    return lista;
  }

  // Define a situação. Pode rodar de novo quando o cancelamento chega depois da nota.
  function classificar(n) {
    const m = n.checks.filter(c => !c.ok).map(c => c.motivo);
    if (n.avisos) m.push(...n.avisos);
    let fora = !n.checks[2].ok && n.modelo !== MODELO || n.teste || !!n.negada;
    if (n.teste) m.unshift('Nota de teste (homologação), sem valor fiscal.');
    if (n.cancelada) { fora = true; m.unshift('Nota cancelada pela transportadora.'); }
    n.motivos = m;
    n.situacao = fora ? 'fora' : m.length ? 'atencao' : 'pronta';
    return n;
  }

  // Nota que não deu para ler como CT-e.
  function ilegivel(arquivo, modelo, motivo) {
    const vazio = {nome: '', cnpj: ''};
    const n = {id: 'arq:' + arquivo, arquivo, num: '', serie: '', modelo, chave: '', protocolo: '', data: '', cfop: '', natOp: '',
      emit: vazio, tomador: vazio, remet: vazio, dest: vazio, valor: 0, bc: 0, aliq: 0, icms: 0, cst: '', nfes: [], cancelada: false, situacao: 'fora'};
    n.checks = conferir(n, {});
    n.motivos = [motivo];
    return n;
  }

  // Um arquivo pode trazer mais de uma nota: cada uma é lida com o protocolo dela.
  function deXml(doc, arquivo) {
    const infs = todosDe(doc, 'infCte');
    if (infs.length < 2) return [deDoc(doc, arquivo)];
    return infs.map((inf, i) => {
      let no = inf;
      while (no.parentElement && todosDe(no.parentElement, 'infCte').length === 1) no = no.parentElement;
      const n = deDoc(no, arquivo);
      if (i && n.id.startsWith('arq:')) n.id += '#' + (i + 1);
      return n;
    });
  }

  // Um documento XML vira nota. Aceita CT-e 3.00 e 4.00, o CT-e simplificado e o arquivo sem protocolo (que é acusado).
  function deDoc(doc, arquivo) {
    const inf = el(doc, 'infCte');
    if (!inf) {
      const mod = txt(el(doc, 'ide'), 'mod');
      return ilegivel(arquivo, mod, mod && mod !== MODELO ? 'Modelo ' + mod + (NOMES[mod] ? ' (' + NOMES[mod] + ')' : '') + '. A nota de frete é modelo ' + MODELO + '.' : 'Este XML não é uma nota de frete (CT-e).');
    }
    const ide = el(inf, 'ide'), prot = el(doc, 'infProt'), imp = el(el(inf, 'imp'), 'ICMS'), valores = el(inf, 'total') || el(inf, 'vPrest');
    const imposto = (...tags) => { for (const t of tags) { const v = txt(imp, t); if (v) return num(v); } return 0; };
    const chave = (inf.getAttribute('Id') || '').replace(/^CTe/i, '').trim().toUpperCase();
    const n = {
      id: CHAVE.test(chave) ? chave : 'arq:' + arquivo, arquivo,
      num: txt(ide, 'nCT'), serie: txt(ide, 'serie'), modelo: txt(ide, 'mod'), chave,
      protocolo: txt(prot, 'nProt'), data: txt(ide, 'dhEmi').slice(0, 10), cfop: txt(ide, 'CFOP'), natOp: txt(ide, 'natOp'),
      emit: parte(el(inf, 'emit')), tomador: tomador(inf, ide), remet: parte(el(inf, 'rem')), dest: parte(el(inf, 'dest')),
      valor: num(txt(valores, 'vTPrest')),
      bc: imposto('vBC', 'vBCOutraUF', 'vBCSTRet'), aliq: imposto('pICMS', 'pICMSOutraUF', 'pICMSSTRet'), icms: imposto('vICMS', 'vICMSOutraUF', 'vICMSSTRet'),
      cst: txt(imp, 'CST'),
      nfes: [...inf.getElementsByTagNameNS('*', 'infNFe')].map(x => txt(x, 'chave') || txt(x, 'chNFe')).filter(Boolean),
      cancelada: false, teste: txt(ide, 'tpAmb') === '2' || txt(prot, 'tpAmb') === '2', avisos: []
    };
    const cStat = txt(prot, 'cStat'), receber = txt(valores, 'vRec') || txt(valores, 'vTRec');
    n.negada = !!cStat && cStat !== '100' && cStat !== '150';
    if (receber && num(receber) !== n.valor) n.avisos.push(DIVERGE);
    return fechar(n, txt(ide, 'tpCTe'), {cStat, xMotivo: txt(prot, 'xMotivo'), chProt: txt(prot, 'chCTe').toUpperCase()});
  }

  const DIVERGE = 'O valor total e o valor a receber são diferentes. Confira.';
  // Avisos, conferência e situação: igual para XML e PDF. Tipo 0 é a nota normal e 5 é a simplificada; o resto é avisado.
  function fechar(n, tpCTe, extra) {
    const tipo = {1: 'complementar (só completa o valor de outra)', 2: 'de anulação', 3: 'substituta (entra no lugar de outra)', 6: 'substituta (entra no lugar de outra)'}[tpCTe];
    if (tipo) n.avisos.push('Nota de frete ' + tipo + '. Confira antes de lançar.');
    else if (tpCTe !== '0' && tpCTe !== '5') n.avisos.push('Não reconheci o tipo da nota (normal, complementar ou substituta). Confira antes de lançar.');
    if (!(n.valor > 0)) n.avisos.push('O valor do frete está zerado ou não foi achado.');
    n.checks = conferir(n, extra);
    return classificar(n);
  }

  // PDF -> notas. O protocolo impresso já é o de autorização; não há como conferir na Sefaz por aqui.
  async function dePdf(dados, arquivo) {
    let r;
    try { r = await FretePdf.ler(dados); } catch (e) {
      if (typeof LeitorPdf === 'undefined') throw e; // o leitor não carregou: não é culpa do arquivo
      return [ilegivel(arquivo, '', e && e.name === 'PasswordException' ? 'O PDF tem senha.' : 'O PDF está danificado.')];
    }
    if (r.imagem) return [ilegivel(arquivo, '', 'Este PDF é uma imagem, sem texto para ler. Envie o XML desta nota.')];
    if (!r.notas.length) return [ilegivel(arquivo, '', 'Este PDF não é uma nota de frete, ou tem um formato que não conheço. Envie o XML se for uma.')];
    return r.notas.map((c, i) => {
      const {dacte, diverge, tipo, ...n} = c;
      Object.assign(n, {id: CHAVE.test(n.chave) ? n.chave : 'arq:' + arquivo + (i ? '#' + (i + 1) : ''), arquivo, origem: 'pdf', avisos: []});
      if (diverge) n.avisos.push(DIVERGE);
      return fechar(n, tipo, {cStat: '100'});
    });
  }

  // A mesma nota veio duas vezes: fica a completa; se as duas estão iguais, o XML vale mais que o PDF.
  // O PDF não diz se a Sefaz negou nem se é de teste: quando o XML diz, vale o XML.
  function escolher(antiga, nova) {
    const peso = n => (n.checks.every(c => c.ok) ? 2 : 0) + (n.origem === 'pdf' ? 0 : 1);
    let [fica, sai] = peso(nova) > peso(antiga) ? [nova, antiga] : [antiga, nova];
    if (fica.origem === 'pdf' && sai.origem !== 'pdf' && (sai.negada || sai.teste)) [fica, sai] = [sai, fica];
    if (sai.cancelada && !fica.cancelada) { fica.cancelada = true; classificar(fica); }
    return fica;
  }

  async function lerArquivos(files, aoProgresso) {
    const {xmls, fora} = await extrairXmls(files, /\.(xml|pdf)$/i);
    const porId = new Map(), repetidas = [];
    let eventos = 0;
    const por = n => {
      const antes = porId.get(n.id), fica = antes ? escolher(antes, n) : n;
      if (antes) repetidas.push((fica === n ? antes : n).arquivo);
      porId.set(n.id, fica);
    };
    for (let i = 0; i < xmls.length; i++) {
      // devolve a vez à tela de tempos em tempos, para o andamento aparecer
      if (i % 20 === 0) { if (aoProgresso) aoProgresso(i, xmls.length); await new Promise(r => setTimeout(r)); }
      const x = xmls[i];
      if (/\.pdf$/i.test(x.nome)) { (await dePdf(x.dados, x.nome)).forEach(por); continue; }
      const doc = lerXml(textoXml(x.dados));
      if (!doc) { por(ilegivel(x.nome, '', 'O arquivo está danificado ou não é um XML.')); continue; }
      const evs = eventosDe(doc);
      eventos += evs.length;
      evs.forEach(ev => { if (ev) cancMem.add(ev.toUpperCase()); });
      if (!evs.length || el(doc, 'infCte')) deXml(doc, x.nome).forEach(por);
    }
    if (aoProgresso) aoProgresso(xmls.length, xmls.length);
    guardarCanceladas();
    return {notas: aplicarCancelamentos([...porId.values()]), repetidas, ignorados: fora, eventos};
  }

  // ----- O que fica guardado no navegador -----
  function ler(chave, padrao) {
    try { return JSON.parse(localStorage.getItem(chave)) || padrao; } catch (e) { return padrao; }
  }
  // Existe, mas não dá para entender: nunca é tratado como vazio nem gravado por cima.
  function estragado(chave, lista) {
    const t = localStorage.getItem(chave);
    if (t === null) return false;
    try { const v = JSON.parse(t); return !v || typeof v !== 'object' || Array.isArray(v) !== lista; } catch (e) { return true; }
  }
  // As canceladas também ficam na memória: se o navegador não conseguir guardar, elas continuam valendo aqui.
  const cancMem = new Set();
  const canceladas = () => new Set([...(estragado(CANC, true) ? [] : ler(CANC, [])), ...cancMem]);
  function guardarCanceladas() {
    if (estragado(CANC, true)) return false;
    const salvas = new Set(ler(CANC, []));
    return [...cancMem].every(c => salvas.has(c)) || guardarLocal(CANC, JSON.stringify([...canceladas()]));
  }
  // Motivo para não lançar nada agora: 'ilegivel' (histórico estragado), 'cheio' (cancelamento sem guardar) ou ''.
  function problema() {
    if (estragado(LANC, false) || estragado(CANC, true)) return 'ilegivel';
    return guardarCanceladas() ? '' : 'cheio';
  }
  function aplicarCancelamentos(notas) {
    const c = canceladas();
    notas.forEach(n => { if (!n.cancelada && c.has(n.chave)) { n.cancelada = true; classificar(n); } });
    return notas;
  }
  // Também marca as notas cujo cancelamento chegou num envio posterior.
  const guardar = notas => guardarLocal(LISTA, JSON.stringify(aplicarCancelamentos(notas)));
  function recuperar() { const l = ler(LISTA, null); return Array.isArray(l) && l.length ? aplicarCancelamentos(l) : null; }
  function limpar() { localStorage.removeItem(LISTA); }

  // Histórico do que já foi lançado: sobrevive a "Limpar lista", para a mesma nota não entrar duas vezes.
  // Só relê quando o texto guardado mudou (a tela pergunta nota por nota, e outra aba pode ter gravado).
  let bruto = null, historico = {}, ruim = false;
  function lancados() {
    const t = localStorage.getItem(LANC);
    if (t !== bruto) { bruto = t; ruim = estragado(LANC, false); historico = ruim ? {} : ler(LANC, {}); }
    return historico;
  }
  // erro: certeza de que não gravou. conferir: dúvida, só a pessoa libera depois de olhar no Nerus.
  // De preenchendo a completando: em andamento, ou interrompida no meio.
  const ESTADOS = ['pendente', 'preenchendo', 'gravando', 'gravada', 'completando', 'lancada', 'erro', 'conferir'];
  // Situação guardada que esta versão não conhece vira dúvida: nunca libera a nota.
  function lanc(id) {
    const t = lancados();
    if (ruim) return {s: 'conferir', obs: 'O histórico guardado neste navegador não pôde ser lido.', em: ''};
    const x = Object.hasOwn(t, id) ? t[id] : null;
    return x && !ESTADOS.includes(x.s) ? {...x, s: 'conferir'} : x;
  }
  const situacaoLanc = id => (lanc(id) || {}).s || 'pendente';
  // Só estas podem ser marcadas e entrar numa fila nova.
  const livre = id => /^(pendente|erro)$/.test(situacaoLanc(id));
  // Notas do histórico em andamento, interrompidas ou em dúvida, mesmo as que já saíram da lista.
  // Notas que a pessoa disse que lançou sem o robô.
  const A_MAO = 'Marcada à mão', aMao = () => problema() === 'ilegivel' ? [] : Object.entries(lancados()).filter(([, x]) => x && x.s === 'lancada' && x.obs === A_MAO).map(([id]) => id);
  const emAberto = () => Object.keys(lancados()).filter(id => !livre(id) && situacaoLanc(id) !== 'lancada');
  // Devolve false se não conseguiu guardar: quem lança precisa parar, senão a nota pode repetir.
  function marcarLanc(id, s, obs, em) {
    if (!ESTADOS.includes(s) || estragado(LANC, false)) return false;
    const t = ler(LANC, {});
    if (s === 'pendente') delete t[id]; else t[id] = {s, obs: obs || '', em: em || new Date().toISOString()};
    return guardarLocal(LANC, JSON.stringify(t));
  }

  function resumo(notas) {
    const q = s => notas.filter(n => n.situacao === s).length;
    return {total: notas.length, prontas: q('pronta'), atencao: q('atencao'), fora: q('fora'),
      valor: notas.reduce((s, n) => n.situacao === 'fora' ? s : s + Math.round(n.valor * 100), 0) / 100};
  }

  return {MODELO, canceladas, aplicarCancelamentos, problema, escolher, lerArquivos, deDoc, resumo, guardar, recuperar, limpar, ESTADOS, lanc, situacaoLanc, livre, emAberto, A_MAO, aMao, marcarLanc, dvChave};
})();
