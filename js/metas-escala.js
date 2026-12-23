'use strict';
// ===== Metas: escala do mezanino (leitura, conferência, modelo .xlsx e instrução para IA) =====
// Sem tela e sem banco. Uma linha por pessoa e por dia: data; vendedor; situacao; turno; observacao.
(function (raiz) {
  const C = typeof module !== 'undefined' && module.exports ? require('./metas-core.js') : raiz.MetasCore;
  const {nrm, isoDe, diasDoMes, mesDe} = C;
  const SITUACOES = ['Loja', 'Mezanino', 'Folga', 'Férias', 'Falta'];
  const NOVA = '+nova';
  const TURNOS = ['Dia todo', 'Manhã', 'Tarde', 'Noite'];
  const PREFERENCIA = ['Mezanino', 'Loja', 'Falta', 'Folga', 'Férias']; // turnos diferentes no mesmo dia: o que fica no registro do dia

  // Situação: canônica, '' (vazia) ou null (ilegível)
  function lerSituacao(t) {
    const n = nrm(t);
    if (!n) return '';
    const s = SITUACOES.find(x => nrm(x) === n);
    if (s) return s;
    if (/^mez/.test(n)) return 'Mezanino';
    if (/^ferias?$/.test(n)) return 'Férias';
    return null;
  }
  // Turno: vazio = Dia todo; null = ilegível
  function lerTurno(t) {
    const n = nrm(t);
    if (!n) return 'Dia todo';
    const s = TURNOS.find(x => nrm(x) === n);
    if (s) return s;
    if (n === 'integral' || n === 'dia inteiro' || n === 'todo') return 'Dia todo';
    return null;
  }
  // Data: DD/MM/AAAA, DD/MM/AA, AAAA-MM-DD ou número de série do Excel
  function lerData(v) {
    if (v == null || v === '') return null;
    if (typeof v === 'number' && v > 20000 && v < 80000) {
      const ms = Math.round((v - 25569) * 86400000), d = new Date(ms);
      return isoDe(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
    }
    if (v instanceof Date && !isNaN(v)) return isoDe(v.getFullYear(), v.getMonth() + 1, v.getDate());
    const s = String(v).trim();
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) { const iso = m[1] + '-' + m[2] + '-' + m[3]; return C.brIso(C.isoBR(iso)) === iso ? iso : null; }
    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/);
    if (m) return C.brIso(m[1] + '/' + m[2] + '/20' + m[3]) || null;
    return C.brIso(s) || null;
  }

  // Texto colado (de planilha, CSV ou resposta da IA) -> linhas de células
  function linhasDeTexto(txt) {
    return String(txt || '').split(/\r?\n/).map(l => l.replace(/^\s*\|/, '').replace(/\|\s*$/, '')).filter(l => l.trim() && !/^[\s|:-]+$/.test(l)).map(l => {
      const sep = l.includes('\t') ? '\t' : l.includes(';') ? ';' : l.includes('|') ? '|' : ',';
      return l.split(sep).map(c => c.trim().replace(/^"(.*)"$/, '$1'));
    });
  }
  // Planilha -> linhas da primeira aba que tenha o cabeçalho da escala
  function linhasDePlanilha(wb, X) {
    for (const nome of wb.SheetNames) {
      const linhas = X.utils.sheet_to_json(wb.Sheets[nome], {header: 1, raw: true, defval: ''});
      if (acharCabecalho(linhas)) return linhas;
    }
    return [];
  }

  const COLUNAS = {data: ['data', 'dia'], vendedor: ['vendedor', 'nome', 'pessoa', 'funcionario'], situacao: ['situacao', 'local', 'onde'], turno: ['turno', 'periodo'], observacao: ['observacao', 'obs', 'observacoes']};
  function acharCabecalho(linhas) {
    for (let i = 0; i < Math.min(linhas.length, 10); i++) {
      const cab = (linhas[i] || []).map(c => nrm(c));
      const ix = {};
      Object.entries(COLUNAS).forEach(([k, nomes]) => { ix[k] = cab.findIndex(c => nomes.includes(c)); });
      if (ix.data >= 0 && ix.vendedor >= 0 && ix.situacao >= 0) return {linha: i, ix};
    }
    return null;
  }

  // Linhas -> itens lidos (ainda sem conferir com o sistema)
  function interpretar(linhas) {
    const cab = acharCabecalho(linhas);
    if (!cab) return {erro: 'Não achei o cabeçalho data; vendedor; situacao (turno e observacao são opcionais).', itens: []};
    const itens = [];
    let emBranco = 0;
    linhas.slice(cab.linha + 1).forEach((l, j) => {
      const cel = k => cab.ix[k] >= 0 ? l[cab.ix[k]] : '';
      if (!String(cel('data')).trim() && !String(cel('vendedor')).trim()) return;
      const sitBruta = String(cel('situacao') || '').trim(), turBruto = String(cel('turno') || '').trim();
      // Linha do modelo sem situação e sem observação: ainda não preenchida, fica de fora sem aviso
      if (!sitBruta && !String(cel('observacao') || '').trim()) { emBranco++; return; }
      itens.push({linha: cab.linha + j + 2, dataBruta: String(cel('data')), data: lerData(cel('data')), nome: String(cel('vendedor') || '').trim(),
        sitBruta, situacao: lerSituacao(sitBruta), turBruto, turno: lerTurno(turBruto), obs: String(cel('observacao') || '').trim()});
    });
    return {itens, emBranco};
  }

  const sobrepoe = (a, b) => a === 'Dia todo' || b === 'Dia todo' || a === b;

  // Confere com o sistema. assoc: Map(nome normalizado -> pid) com as associações feitas na prévia.
  // Devolve {ano, mes, itens (com status e problemas), registros (um por pessoa e dia), mezanino: Map(pid -> dias), resumo}
  function planejar(itens, M, opts) {
    opts = opts || {};
    const assoc = opts.assoc || new Map();
    // Mês da escala: o mais comum entre as datas lidas (ou o pedido)
    let ano = opts.ano, mes = opts.mes;
    if (!ano) {
      const cont = new Map();
      itens.forEach(it => { if (it.data) { const k = it.data.slice(0, 7); cont.set(k, (cont.get(k) || 0) + 1); } });
      const top = [...cont].sort((a, b) => b[1] - a[1])[0];
      if (top) { ano = +top[0].slice(0, 4); mes = +top[0].slice(5); }
    }
    const ini = ano ? isoDe(ano, mes, 1) : '', fim = ano ? isoDe(ano, mes, C.ultimoDia(ano, mes)) : '';
    const conhecidos = [...M.pessoas.values()].filter(p => !p.especial);
    const sugerir = nome => {
      const t = nrm(nome).split(' ').filter(x => x.length > 2);
      if (!t.length) return [];
      return conhecidos.map(p => ({p, n: nrm([p.nome].concat(p.outros_nomes || []).join(' '))})).filter(x => t.every(w => x.n.includes(w)) || x.n.split(' ')[0] === t[0])
        .sort((a, b) => (t.every(w => b.n.includes(w)) ? 1 : 0) - (t.every(w => a.n.includes(w)) ? 1 : 0)).slice(0, 5).map(x => x.p.id);
    };
    const novas = new Map();
    itens.forEach(it => {
      it.problemas = []; it.aviso = [];
      const a = assoc.get(nrm(it.nome));
      // NOVA: pessoa que ainda não vendeu (vendedor novo); entra no cadastro ao salvar a escala
      if (a === NOVA && it.nome) { it.pid = 'p:' + nrm(it.nome); if (!M.pessoas.has(it.pid) && !novas.has(it.pid)) novas.set(it.pid, {k: it.pid, id: it.pid, nome: it.nome.trim(), outros_nomes: [], data_entrada: null, data_saida: null, especial: ''}); }
      else it.pid = a || M.nomeParaId.get(nrm(it.nome)) || '';
      if (!it.nome) it.problemas.push('sem nome');
      else if (!it.pid) { it.problemas.push('nome desconhecido: associe a uma pessoa'); it.sugestoes = sugerir(it.nome); }
      if (!it.data) it.problemas.push('data ilegível' + (it.dataBruta ? ' (' + it.dataBruta + ')' : ''));
      else if (ano && (it.data < ini || it.data > fim)) it.problemas.push('data fora de ' + C.MESES[mes - 1] + ' de ' + ano);
      if (it.situacao === null) it.problemas.push('situação desconhecida: ' + it.sitBruta);
      else if (it.situacao === '' || /conferir/i.test(it.obs)) it.problemas.push('CONFERIR' + (it.obs && !/^conferir$/i.test(it.obs) ? ': ' + it.obs : ''));
      if (it.turno === null) it.problemas.push('turno desconhecido: ' + it.turBruto);
    });
    // Mesma pessoa no mesmo dia
    const grupos = new Map();
    itens.filter(it => it.pid && it.data && it.situacao && it.turno && !it.problemas.length).forEach(it => {
      const k = it.data + '|' + it.pid; (grupos.get(k) || grupos.set(k, []).get(k)).push(it);
    });
    const registros = [];
    grupos.forEach((gs, k) => {
      const unicos = [];
      gs.forEach(it => {
        const igual = unicos.find(u => u.situacao === it.situacao && u.turno === it.turno);
        if (igual) it.aviso.push('linha repetida (igual à linha ' + igual.linha + ')'); else unicos.push(it);
      });
      for (let i = 0; i < unicos.length; i++) for (let j = i + 1; j < unicos.length; j++) {
        const a = unicos[i], b = unicos[j];
        if (a.situacao !== b.situacao && sobrepoe(a.turno, b.turno)) {
          const t = 'conflito: ' + a.situacao + ' (' + a.turno + ', linha ' + a.linha + ') e ' + b.situacao + ' (' + b.turno + ', linha ' + b.linha + ') no mesmo turno';
          [a, b].forEach(x => { if (!x.problemas.includes(t)) x.problemas.push(t); });
        }
      }
      if (unicos.some(u => u.problemas.length)) return;
      const principal = unicos.slice().sort((a, b) => PREFERENCIA.indexOf(a.situacao) - PREFERENCIA.indexOf(b.situacao))[0];
      const outros = unicos.filter(u => u !== principal);
      const [data, pid] = k.split('|');
      registros.push({k, data, pessoa_id: pid, situacao: principal.situacao, turno: principal.turno,
        observacao: [principal.obs].concat(outros.map(o => o.situacao + ' (' + o.turno + ')' + (o.obs ? ': ' + o.obs : ''))).filter(Boolean).join(' · '), importado: true});
    });
    itens.forEach(it => { it.status = it.problemas.length ? 'erro' : it.aviso.length ? 'aviso' : 'ok'; });
    const mezanino = new Map();
    registros.forEach(r => { if (r.situacao === 'Mezanino') mezanino.set(r.pessoa_id, (mezanino.get(r.pessoa_id) || 0) + 1); });
    const resumo = {linhas: itens.length, ok: itens.filter(i => i.status !== 'erro').length, erros: itens.filter(i => i.status === 'erro').length,
      conferir: itens.filter(i => i.problemas.some(p => p.startsWith('CONFERIR'))).length,
      desconhecidos: [...new Set(itens.filter(i => i.nome && !i.pid).map(i => i.nome))],
      foraDoMes: itens.filter(i => i.problemas.some(p => p.startsWith('data fora'))).length,
      conflitos: itens.filter(i => i.problemas.some(p => p.startsWith('conflito'))).length,
      repetidas: itens.filter(i => i.aviso.length).length};
    return {ano, mes, ini, fim, itens, registros, mezanino, resumo, pessoasNovas: [...novas.values()].filter(p => registros.some(r => r.pessoa_id === p.id))};
  }

  // Operações de gravação: a escala do mês substitui a anterior (os dias marcados à mão no mês também).
  function operacoes(plano, M) {
    const ops = (plano.pessoasNovas || []).map(p => ({t: 'pessoas', put: p}));
    M.escala.forEach(e => { if (e.data >= plano.ini && e.data <= plano.fim) ops.push({t: 'escala', del: e.k}); });
    plano.registros.forEach(r => ops.push({t: 'escala', put: r}));
    return ops;
  }
  const temEscalaNoMes = (M, ano, mes) => { const ini = isoDe(ano, mes, 1), fim = isoDe(ano, mes, C.ultimoDia(ano, mes)); let n = 0; M.escala.forEach(e => { if (e.data >= ini && e.data <= fim) n++; }); return n; };

  // Instrução para a IA transformar a escala visual do RH em tabela
  function instrucaoIA(nomes) {
    return 'Transforme a escala anexada em uma tabela com as colunas:\n' +
      'data; vendedor; situacao; turno; observacao\n' +
      '- Uma linha por pessoa e por dia. Data no formato DD/MM/AAAA.\n' +
      '- situacao: Loja, Mezanino, Folga, Férias ou Falta.\n' +
      '- turno: Dia todo, Manhã, Tarde ou Noite.\n' +
      '- Use os nomes exatamente como nesta lista: ' + nomes.join(', ') + '\n' +
      '- Não invente. Se algo estiver ilegível ou ambíguo, deixe a situacao\n' +
      '  vazia e escreva "CONFERIR" na observacao.\n' +
      '- Não inclua CPF, telefone ou outros dados pessoais.\n' +
      '- No fim, informe quantos dias de mezanino cada pessoa teve.';
  }

  // Modelo .xlsx: aba Escala (uma linha por pessoa e dia do mês, já com datas e nomes), Instruções e Listas.
  // As listas de escolha (validação de dados) são acrescentadas no XML, porque o SheetJS livre não as escreve.
  function modeloXlsx(X, o) {
    const nomes = o.nomes.length ? o.nomes : ['NOME DA PESSOA'];
    const dias = diasDoMes(o.ano, o.mes);
    const linhas = [['data', 'vendedor', 'situacao', 'turno', 'observacao']];
    dias.forEach(d => nomes.forEach(n => linhas.push([C.isoBR(d), n, '', 'Dia todo', ''])));
    const wb = X.utils.book_new();
    const ws = X.utils.aoa_to_sheet(linhas);
    ws['!cols'] = [{wch: 12}, {wch: 34}, {wch: 12}, {wch: 10}, {wch: 34}];
    ws['!autofilter'] = {ref: 'A1:E' + linhas.length};
    X.utils.book_append_sheet(wb, ws, 'Escala');
    const instr = [
      ['Escala do mezanino — ' + C.MESES[o.mes - 1] + ' de ' + o.ano],
      [''],
      ['Uma linha por pessoa e por dia. As datas e os nomes já estão preenchidos: escolha a situação de cada linha.'],
      ['situacao: Loja, Mezanino, Folga, Férias ou Falta (lista de escolha na coluna C).'],
      ['turno: Dia todo, Manhã, Tarde ou Noite (lista na coluna D). Mezanino em parte do dia fica separado das médias.'],
      ['Mesma pessoa em dois turnos diferentes no mesmo dia: copie a linha e mude o turno (ex.: Mezanino de manhã e Loja à tarde).'],
      ['Linha sem situação é ignorada. Se tiver dúvida, escreva CONFERIR na observação.'],
      ['Nome que não estiver na lista: use o nome exatamente como aparece no sistema (aba Listas).'],
      ['Dia sem venda não é folga: só marque Folga, Férias ou Falta quando for o caso.'],
      [''],
      ['Exemplo:'],
      ['data', 'vendedor', 'situacao', 'turno', 'observacao'],
      [C.isoBR(dias[0]), nomes[0], 'Mezanino', 'Dia todo', ''],
      [C.isoBR(dias[1] || dias[0]), nomes[0], 'Loja', 'Dia todo', ''],
      [C.isoBR(dias[2] || dias[0]), nomes[0], 'Mezanino', 'Manhã', ''],
      [C.isoBR(dias[2] || dias[0]), nomes[0], 'Loja', 'Tarde', ''],
      [C.isoBR(dias[3] || dias[0]), nomes[0], 'Folga', 'Dia todo', '']];
    const wi = X.utils.aoa_to_sheet(instr);
    wi['!cols'] = [{wch: 14}, {wch: 30}, {wch: 12}, {wch: 10}, {wch: 20}];
    X.utils.book_append_sheet(wb, wi, 'Instruções');
    const wl = X.utils.aoa_to_sheet([['vendedor', 'situacao', 'turno']].concat(Array.from({length: Math.max(nomes.length, SITUACOES.length, TURNOS.length)}, (_, i) => [nomes[i] || '', SITUACOES[i] || '', TURNOS[i] || ''])));
    wl['!cols'] = [{wch: 34}, {wch: 12}, {wch: 10}];
    X.utils.book_append_sheet(wb, wl, 'Listas');
    const u8 = new Uint8Array(X.write(wb, {type: 'array', bookType: 'xlsx'}));
    // Validação: situacao e turno pela aba Listas; vendedor também
    const ultima = linhas.length + 500, n = nomes.length + 1;
    const dv = '<dataValidations count="3">' +
      '<dataValidation type="list" allowBlank="1" showInputMessage="1" showErrorMessage="1" errorTitle="Situação" error="Escolha Loja, Mezanino, Folga, Férias ou Falta" sqref="C2:C' + ultima + '"><formula1>Listas!$B$2:$B$6</formula1></dataValidation>' +
      '<dataValidation type="list" allowBlank="1" showErrorMessage="1" errorTitle="Turno" error="Escolha Dia todo, Manhã, Tarde ou Noite" sqref="D2:D' + ultima + '"><formula1>Listas!$C$2:$C$5</formula1></dataValidation>' +
      '<dataValidation type="list" allowBlank="1" showErrorMessage="0" sqref="B2:B' + ultima + '"><formula1>Listas!$A$2:$A$' + n + '</formula1></dataValidation>' +
      '</dataValidations>';
    const z = X.CFB.read(u8, {type: 'array'});
    const i = z.FullPaths.findIndex(p => /xl\/worksheets\/sheet1\.xml$/.test(p));
    if (i < 0) return u8;
    let xml = new TextDecoder().decode(z.FileIndex[i].content);
    // ordem do OOXML: ... autoFilter, ..., dataValidations, hyperlinks, printOptions, pageMargins ...
    if (/<hyperlinks|<printOptions|<pageMargins|<pageSetup|<headerFooter|<rowBreaks|<colBreaks|<customProperties|<cellWatches|<ignoredErrors|<smartTags|<drawing|<legacyDrawing|<tableParts|<extLst/.test(xml)) xml = xml.replace(/(<hyperlinks|<printOptions|<pageMargins|<pageSetup|<headerFooter|<rowBreaks|<colBreaks|<customProperties|<cellWatches|<ignoredErrors|<smartTags|<drawing|<legacyDrawing|<tableParts|<extLst)/, dv + '$1');
    else xml = xml.replace('</worksheet>', dv + '</worksheet>');
    z.FileIndex[i].content = new TextEncoder().encode(xml);
    z.FileIndex[i].size = z.FileIndex[i].content.length;
    return new Uint8Array(X.CFB.write(z, {fileType: 'zip', type: 'array'}));
  }

  const API = {NOVA, SITUACOES, TURNOS, lerSituacao, lerTurno, lerData, linhasDeTexto, linhasDePlanilha, interpretar, planejar, operacoes, temEscalaNoMes, instrucaoIA, modeloXlsx};
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else raiz.MetasEscala = API;
})(typeof self !== 'undefined' ? self : this);
