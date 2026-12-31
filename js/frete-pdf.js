'use strict';
// Entrada de frete: lê o DACTE (o PDF da nota de frete). Só PDF com texto; o que é imagem escaneada é avisado.
// Os dados são achados pelo rótulo e pela posição na página, no layout dos PDFs baixados do Qive.
// Devolve os campos; quem confere e classifica é o FreteCore.
const FretePdf = (() => {
  let pronto = null;
  // O leitor (~1,7 MB) só é carregado quando aparece um PDF.
  function carregar() {
    if (!pronto) pronto = new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = 'vendor/pdf-leitor.js';
      s.onload = ok;
      s.onerror = () => { pronto = null; s.remove(); falha(new Error('Não consegui carregar o leitor de PDF. Confira a internet e tente de novo.')); };
      document.head.appendChild(s);
    });
    return pronto;
  }

  // Bytes do PDF -> páginas; cada página é uma lista de {x, y, w, s} (y cresce para cima).
  async function paginas(dados) {
    await carregar();
    const tarefa = LeitorPdf.getDocument({data: new Uint8Array(dados), isEvalSupported: false, enableXfa: false, useSystemFonts: true, verbosity: 0});
    try {
      const doc = await tarefa.promise, r = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const c = await (await doc.getPage(i)).getTextContent();
        r.push(c.items.filter(t => t.str && t.str.trim()).map(t => ({x: t.transform[4], y: t.transform[5], w: t.width, s: t.str.trim()})));
      }
      return r;
    } finally { await tarefa.destroy(); }
  }

  const DINHEIRO = /^(?:R\$\s*)?\d[\d.]*,\d\d$/;
  const valor = s => s ? num(s.replace(/[^\d,]/g, '').replace(',', '.')) : 0;
  const so = s => s.replace(/[\s.\-/]/g, '').toUpperCase();
  const CHAVE = /^\d{6}[0-9A-Z]{12}\d{26}$/;
  const vale = c => CHAVE.test(c) && FreteCore.dvChave(c) === +c[43];

  function leitor(itens) {
    const rot = (nome, onde) => itens.find(i => nrm(i.s) === nome && (!onde || onde(i)));
    // o mais perto logo abaixo do rótulo, na mesma coluna
    const abaixo = (r, alto, re, folga) => r && itens.filter(i => i !== r && i.y < r.y - 3 && i.y >= r.y - alto && i.x + i.w > r.x - 2 && i.x < r.x + r.w + (folga || 2) && (!re || re.test(i.s))).sort((a, b) => b.y - a.y || a.x - b.x)[0];
    // o primeiro à direita do rótulo, na mesma linha
    const aoLado = (r, ate) => r && itens.filter(i => Math.abs(i.y - r.y) < 3 && i.x >= r.x + r.w - 1 && i.x < ate).sort((a, b) => a.x - b.x)[0];
    return {rot, abaixo, aoLado, s: i => i ? i.s : ''};
  }

  function parte(l, nome, ate) {
    const r = l.rot(nome);
    if (!r) return {nome: '', cnpj: ''};
    const doc = l.rot('cnpj/cpf', i => i.y < r.y && i.y > r.y - 45 && Math.abs(i.x - r.x) < 8);
    const c = so(l.s(l.aoLado(doc, r.x + 160)));
    return {nome: l.s(l.aoLado(r, ate)), cnpj: /^(\d{11}|[0-9A-Z]{12}\d\d)$/.test(c) ? c : ''};
  }

  const chaveDa = itens => { const l = leitor(itens), c = so(l.s(l.abaixo(l.rot('chave de acesso'), 16, /^[\dA-Z .\-/]{44,}$/i, 170))); return CHAVE.test(c) ? c : ''; };

  const numeroDa = itens => { const l = leitor(itens); return l.s(l.abaixo(l.rot('numero'), 18, /^[\d.]+$/)).replace(/\./g, ''); };
  // Página com o cabeçalho de uma nota de frete, mesmo que a chave não tenha sido lida.
  const temCabecalho = itens => { const l = leitor(itens); return !!l.rot('dacte') || ['modelo', 'serie', 'numero'].every(r => l.rot(r)); };

  // Páginas de uma nota -> campos.
  function campos(pags) {
    const itens = pags[0], todos = pags.flat(), l = leitor(itens);
    const chave = chaveDa(itens);
    const prot = l.s(l.abaixo(l.rot('protocolo de autorizacao de uso'), 20, /^\d{15}\b/, 80));
    const emissao = l.s(l.abaixo(l.rot('data e hora de emissao'), 14, /^\d\d\/\d\d\/\d{4}/)).slice(0, 10);
    const cfop = l.s(l.abaixo(l.rot('cfop - natureza da prestacao'), 20, /^\d{4}\b/)).match(/^(\d{4})\s*-?\s*(.*)$/) || [];
    // transportadora: quadro de cima, à esquerda; o nome é a primeira linha dele
    const doc = itens.find(i => i.x < 195 && /^CNPJ\/CPF:\s*\S/i.test(i.s)), titulo = l.rot('dacte');
    const quadro = doc && titulo ? itens.filter(i => i.x + i.w / 2 < 197 && i.y > doc.y && i.y < titulo.y + 6).sort((a, b) => b.y - a.y) : [];
    const total = l.s(l.abaixo(l.rot('valor total do servico'), 32, DINHEIRO)), receber = l.s(l.abaixo(l.rot('valor a receber'), 32, DINHEIRO));
    const debaixo = (nome, re) => l.s(l.abaixo(l.rot(nome), 18, re));
    const tipo = nrm(debaixo('tipo do cte'));
    return {
      dacte: !!chave || temCabecalho(itens),
      num: numeroDa(itens), serie: debaixo('serie', /^\d{1,3}$/), modelo: debaixo('modelo', /^\d\d$/), chave,
      protocolo: prot.slice(0, 15), data: emissao.split('/').reverse().join('-'), cfop: cfop[1] || '', natOp: cfop[2] || '',
      emit: {nome: quadro.length ? quadro[0].s : '', cnpj: doc ? so(doc.s.replace(/^[^:]*:/, '')) : ''},
      tomador: parte(l, 'tomador do servico', 350), remet: parte(l, 'remetente', 298), dest: parte(l, 'destinatario', 1e4),
      valor: valor(total), diverge: !!total && !!receber && valor(total) !== valor(receber),
      bc: valor(debaixo('base de calculo', DINHEIRO)), aliq: valor(debaixo('aliq icms', DINHEIRO)), icms: valor(debaixo('valor icms', DINHEIRO)),
      cst: (debaixo('situacao tributaria', /^\d\d\s*-/).match(/^\d\d/) || [''])[0],
      nfes: [...new Set(todos.map(i => so(i.s)).filter(c => vale(c) && c.slice(20, 22) === '55'))],
      tipo: /^normal/.test(tipo) ? '0' : /^complement/.test(tipo) ? '1' : /^anula/.test(tipo) ? '2' : /^substitu/.test(tipo) ? '3' : '',
      cancelada: todos.some(i => /^(ct-?e |dacte )?cancelad[oa]$/.test(nrm(i.s))),
      teste: todos.some(i => /sem valor fiscal|homologacao/.test(nrm(i.s)))
    };
  }

  // Um arquivo pode ter várias notas juntas, ou uma nota em mais de uma página.
  async function ler(dados) {
    const pags = await paginas(dados);
    if (!pags.some(p => p.length)) return {imagem: true, notas: []};
    const grupos = [];
    pags.forEach(p => {
      const c = chaveDa(p), g = grupos[grupos.length - 1];
      // sem chave, mas com cabeçalho e outro número (ou nenhum): é outra nota, e ela precisa aparecer como incompleta
      const outra = !c && temCabecalho(p) && (!numeroDa(p) || numeroDa(p) !== (g && g.num));
      if (g && !outra && (!c || c === g.chave)) g.pags.push(p); else grupos.push({chave: c, num: numeroDa(p), pags: [p]});
    });
    return {imagem: false, notas: grupos.map(g => campos(g.pags)).filter(n => n.dacte)};
  }
  return {ler};
})();
