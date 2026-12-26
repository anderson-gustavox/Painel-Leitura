'use strict';
// Leitura da NF-e (usada pela análise de uma nota e pela análise em lote).

// Lê o texto do XML da NF-e; devolve null se não for uma NF-e com itens e totais.
function lerNFe(texto) {
  const doc = lerXml(texto);
  const dets = doc ? [...doc.getElementsByTagNameNS('*', 'det')] : [];
  const t = doc && doc.getElementsByTagNameNS('*', 'ICMSTot')[0];
  if (!dets.length || !t) return null;
  const inf = doc.getElementsByTagNameNS('*', 'infNFe')[0];
  const emit = doc.getElementsByTagNameNS('*', 'emit')[0];
  const itens = dets.map(d => {
    const p = d.getElementsByTagNameNS('*', 'prod')[0];
    const qtd = num(g(p, 'qCom')), unit = num(g(p, 'vUnCom')), bruto = num(g(p, 'vProd')), desc = num(g(p, 'vDesc'));
    const cod = g(p, 'cProd'), ean = g(p, 'cEAN');
    return {cod, ean, isbn: isbnLimpo(ean) || isbnLimpo(cod), nome: g(p, 'xProd'), qtd, unit, bruto, desc, cfop: g(p, 'CFOP'),
      itemPct: desc > 0 && bruto > 0 ? desc / bruto : null};
  });
  return {
    chave: inf ? (inf.getAttribute('Id') || '').replace(/\D/g, '') : '',
    num: g(doc, 'nNF'), serie: g(doc, 'serie'), data: (g(doc, 'dhEmi') || g(doc, 'dEmi')).slice(0, 10),
    natOp: g(doc, 'natOp'),
    emit: emit ? (g(emit, 'xFant') || g(emit, 'xNome')) : '', emitCnpj: emit ? g(emit, 'CNPJ') || g(emit, 'CPF') : '',
    vProd: num(g(t, 'vProd')), vNF: num(g(t, 'vNF')),
    itens
  };
}

// Bytes do XML para texto, respeitando o encoding declarado (quase sempre UTF-8).
function textoXml(u8) {
  const ini = new TextDecoder('latin1').decode(u8.subarray(0, 200));
  const m = ini.match(/encoding=["']([\w-]+)["']/i);
  try { return new TextDecoder(m ? m[1] : 'utf-8').decode(u8); } catch (e) { return new TextDecoder().decode(u8); }
}
