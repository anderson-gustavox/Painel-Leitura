'use strict';
// Entrada de frete: leitura e conferência do CT-e (nota de frete eletrônica) e registro do que já foi lançado. Sem tela.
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

  // Evento de cancelamento aceito pela Sefaz: devolve a chave cancelada. Outro evento: ''. Não é evento: null.
  function evento(doc) {
    const inf = el(doc, 'infEvento');
    if (!inf) return null;
    const ret = el(doc, 'retEventoCTe'), st = txt(ret, 'cStat');
    return txt(inf, 'tpEvento') === '110111' && (!st || /^13[456]$/.test(st)) ? txt(inf, 'chCTe') : '';
  }

  function conferir(n, extra) {
    const c = n.chave, valida = CHAVE.test(c), lista = [];
    const por = (campo, rot, valor, motivo) => lista.push({campo, rot, ok: !motivo, valor, motivo: motivo || ''});
    por('num', 'Número', n.num, !/^\d+$/.test(n.num) ? 'Não achei o número da nota no XML.'
      : valida && semZeros(c.slice(25, 34)) !== semZeros(n.num) ? 'O número não bate com o que está na chave de acesso.' : '');
    por('serie', 'Série', n.serie, !/^\d+$/.test(n.serie) ? 'Não achei a série da nota no XML.'
      : valida && semZeros(c.slice(22, 25)) !== semZeros(n.serie) ? 'A série não bate com a que está na chave de acesso.' : '');
    por('modelo', 'Modelo', n.modelo, !n.modelo ? 'Não achei o modelo no XML.'
      : n.modelo !== MODELO ? 'Modelo ' + n.modelo + (NOMES[n.modelo] ? ' (' + NOMES[n.modelo] + ')' : '') + '. A nota de frete é modelo ' + MODELO + '.'
      : valida && c.slice(20, 22) !== n.modelo ? 'O modelo não bate com o que está na chave de acesso.' : '');
    por('chave', 'Chave de acesso', c, !c ? 'Não achei a chave de acesso no XML.'
      : !valida ? 'A chave de acesso não tem os 44 caracteres certos.'
      : dvChave(c) !== +c[43] ? 'A chave de acesso está errada: o último dígito não confere.'
      : extra.chProt && extra.chProt !== c ? 'O protocolo do arquivo é de outra nota.'
      : n.emit.cnpj.length === 14 && c.slice(6, 20) !== n.emit.cnpj ? 'O CNPJ da transportadora não bate com o da chave de acesso.' : '');
    por('protocolo', 'Protocolo', n.protocolo, !n.protocolo ? 'O XML veio sem o protocolo de autorização. Baixe de novo o XML já autorizado.'
      : !/^\d{15}$/.test(n.protocolo) ? 'O protocolo não tem os 15 dígitos.'
      : extra.cStat !== '100' && extra.cStat !== '150' ? 'A Sefaz não autorizou esta nota' + (extra.xMotivo ? ': ' + extra.xMotivo : '') + '.' : '');
    return lista;
  }

  // Define a situação. Pode rodar de novo quando o cancelamento chega depois da nota.
  function classificar(n) {
    const m = n.checks.filter(c => !c.ok).map(c => c.motivo);
    if (n.avisos) m.push(...n.avisos);
    let fora = !n.checks[2].ok && n.modelo !== MODELO || n.teste;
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

  // Um documento XML vira nota. Aceita CT-e 3.00 e 4.00, o CT-e simplificado e o arquivo sem protocolo (que é acusado).
  function deDoc(doc, arquivo) {
    const inf = el(doc, 'infCte');
    if (!inf) {
      const mod = txt(el(doc, 'ide'), 'mod');
      return ilegivel(arquivo, mod, mod && mod !== MODELO ? 'Modelo ' + mod + (NOMES[mod] ? ' (' + NOMES[mod] + ')' : '') + '. A nota de frete é modelo ' + MODELO + '.' : 'Este XML não é uma nota de frete (CT-e).');
    }
    const ide = el(inf, 'ide'), prot = el(doc, 'infProt'), imp = el(el(inf, 'imp'), 'ICMS');
    const imposto = (...tags) => { for (const t of tags) { const v = txt(imp, t); if (v) return num(v); } return 0; };
    const chave = (inf.getAttribute('Id') || '').replace(/^CTe/i, '').trim().toUpperCase();
    const n = {
      id: CHAVE.test(chave) ? chave : 'arq:' + arquivo, arquivo,
      num: txt(ide, 'nCT'), serie: txt(ide, 'serie'), modelo: txt(ide, 'mod'), chave,
      protocolo: txt(prot, 'nProt'), data: txt(ide, 'dhEmi').slice(0, 10), cfop: txt(ide, 'CFOP'), natOp: txt(ide, 'natOp'),
      emit: parte(el(inf, 'emit')), tomador: tomador(inf, ide), remet: parte(el(inf, 'rem')), dest: parte(el(inf, 'dest')),
      valor: num(txt(el(inf, 'total') || el(inf, 'vPrest'), 'vTPrest')),
      bc: imposto('vBC', 'vBCOutraUF', 'vBCSTRet'), aliq: imposto('pICMS', 'pICMSOutraUF', 'pICMSSTRet'), icms: imposto('vICMS', 'vICMSOutraUF', 'vICMSSTRet'),
      cst: txt(imp, 'CST'),
      nfes: [...inf.getElementsByTagNameNS('*', 'infNFe')].map(x => txt(x, 'chave') || txt(x, 'chNFe')).filter(Boolean),
      cancelada: false, teste: txt(ide, 'tpAmb') === '2' || txt(prot, 'tpAmb') === '2', avisos: []
    };
    const tipo = {1: 'complementar (só completa o valor de outra)', 2: 'de anulação', 3: 'substituta (entra no lugar de outra)'}[txt(ide, 'tpCTe')];
    if (tipo) n.avisos.push('Nota de frete ' + tipo + '. Confira antes de lançar.');
    if (!(n.valor > 0)) n.avisos.push('O valor do frete está zerado ou não foi achado.');
    n.checks = conferir(n, {cStat: txt(prot, 'cStat'), xMotivo: txt(prot, 'xMotivo'), chProt: txt(prot, 'chCTe').toUpperCase()});
    return classificar(n);
  }

  async function lerArquivos(files, aoProgresso) {
    const {xmls, fora} = await extrairXmls(files);
    const porId = new Map(), repetidas = [], canc = canceladas();
    let eventos = 0;
    for (let i = 0; i < xmls.length; i++) {
      // devolve a vez à tela de tempos em tempos, para o andamento aparecer
      if (i % 20 === 0) { if (aoProgresso) aoProgresso(i, xmls.length); await new Promise(r => setTimeout(r)); }
      const x = xmls[i], doc = lerXml(textoXml(x.dados));
      const ev = doc && evento(doc);
      if (doc && ev !== null) { eventos++; if (ev) canc.add(ev.toUpperCase()); continue; }
      const n = doc ? deDoc(doc, x.nome) : ilegivel(x.nome, '', 'O arquivo está danificado ou não é um XML.');
      const antes = porId.get(n.id);
      if (antes) {
        repetidas.push(n.situacao === 'pronta' && antes.situacao !== 'pronta' ? antes.arquivo : n.arquivo);
        // a mesma nota com e sem protocolo: vale a completa
        if (n.situacao !== 'pronta' || antes.situacao === 'pronta') continue;
      }
      porId.set(n.id, n);
    }
    if (aoProgresso) aoProgresso(xmls.length, xmls.length);
    if (canc.size) guardarLocal(CANC, JSON.stringify([...canc]));
    return {notas: aplicarCancelamentos([...porId.values()]), repetidas, ignorados: fora, eventos};
  }

  // ----- O que fica guardado no navegador -----
  function ler(chave, padrao) {
    try { return JSON.parse(localStorage.getItem(chave)) || padrao; } catch (e) { return padrao; }
  }
  const canceladas = () => new Set(ler(CANC, []));
  function aplicarCancelamentos(notas) {
    const c = canceladas();
    notas.forEach(n => { if (!n.cancelada && c.has(n.chave)) { n.cancelada = true; classificar(n); } });
    return notas;
  }
  // Também marca as notas cujo cancelamento chegou num envio posterior.
  const guardar = notas => guardarLocal(LISTA, JSON.stringify(aplicarCancelamentos(notas)));
  function recuperar() { const l = ler(LISTA, null); return Array.isArray(l) && l.length ? l : null; }
  function limpar() { localStorage.removeItem(LISTA); }

  // Histórico do que já foi lançado: sobrevive a "Limpar lista", para a mesma nota não entrar duas vezes.
  // Só relê quando o texto guardado mudou (a tela pergunta nota por nota, e outra aba pode ter gravado).
  let bruto = null, historico = {};
  function lancados() {
    const t = localStorage.getItem(LANC);
    if (t !== bruto) { bruto = t; historico = ler(LANC, {}); }
    return historico;
  }
  const lanc = id => lancados()[id] || null;
  const situacaoLanc = id => (lanc(id) || {}).s || 'pendente';
  // Devolve false se não conseguiu guardar: quem lança precisa parar, senão a nota pode repetir.
  function marcarLanc(id, s, obs) {
    const t = ler(LANC, {});
    if (s === 'pendente') delete t[id]; else t[id] = {s, obs: obs || '', em: new Date().toISOString()};
    return guardarLocal(LANC, JSON.stringify(t));
  }

  function resumo(notas) {
    const q = s => notas.filter(n => n.situacao === s).length;
    return {total: notas.length, prontas: q('pronta'), atencao: q('atencao'), fora: q('fora'),
      valor: notas.reduce((s, n) => n.situacao === 'fora' ? s : s + Math.round(n.valor * 100), 0) / 100};
  }

  return {MODELO, lerArquivos, deDoc, resumo, guardar, recuperar, limpar, lanc, situacaoLanc, marcarLanc, dvChave};
})();
