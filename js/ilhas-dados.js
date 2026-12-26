'use strict';
// Ilhas e estantes: dados guardados no aparelho (IndexedDB) e consulta de tema/autor pelo ISBN.
// É a única ponte entre as telas e as regras: as telas chamam Ilhas.* e escutam Ilhas.aoMudar(fn).
const Ilhas = (() => {
  const C = IlhasCore;
  const st = {arquivo: '', base: '', locs: [], itens: [], leituras: [], temas: {}, manual: {}, livros: {}, atual: '', modoAutor: 'sobrenome'};
  let grupos = [], porLoc = {}, descDe = new Map(), locsDe = new Map();
  const ouvintes = new Set();
  const avisar = motivo => ouvintes.forEach(f => f(motivo));

  /* ---------- banco ---------- */
  let bancoP = null;
  const banco = () => bancoP || (bancoP = new Promise((ok, no) => {
    const r = indexedDB.open('painel-ilhas', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => { r.result.onclose = () => { bancoP = null; }; ok(r.result); };
    r.onerror = () => no(r.error);
  }));
  let falhou = '';
  // Uma transação por gravação, na hora: nada se perde se a página fechar.
  // Se o navegador fechou o banco (Safari em segundo plano), abre de novo e tenta mais uma vez.
  function escrever(fn) {
    const tentar = () => banco().then(b => new Promise((ok, no) => {
      const t = b.transaction('kv', 'readwrite'); fn(t.objectStore('kv'));
      t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error);
    }));
    return tentar().catch(() => { bancoP = null; return tentar(); })
      .then(() => { if (falhou) { falhou = ''; avisar('erro'); } }, e => { falhou = 'Não consegui salvar no aparelho (' + ((e && e.message) || 'erro') + '). Não feche a página.'; avisar('erro'); });
  }
  // Outras abas abertas recebem cada mudança; assim uma não apaga o que a outra gravou.
  const canal = 'BroadcastChannel' in window ? new BroadcastChannel('painel-ilhas') : null;
  function gravar(...chaves) {
    const vs = Object.fromEntries(chaves.map(k => [k, st[k]]));
    return escrever(o => chaves.forEach(k => o.put(vs[k], k))).then(() => { delete vs.atual; delete vs.livros; if (canal && Object.keys(vs).length) canal.postMessage({vs}); });
  }
  // Cada leitura é um registro próprio (chave l:hora:isbn).
  const chaveL = l => 'l:' + String(l.t).padStart(15, '0') + ':' + l.isbn;
  function aplicar(mais, menos) {
    const fora = new Set([...menos, ...mais].map(chaveL));
    st.leituras = st.leituras.filter(l => !fora.has(chaveL(l))).concat(mais).sort((a, b) => a.t - b.t);
  }
  function mudarLeituras(mais, menos) {
    aplicar(mais, menos);
    escrever(o => { menos.forEach(l => o.delete(chaveL(l))); mais.forEach(l => o.put(l, chaveL(l))); }).then(() => { if (canal) canal.postMessage({mais, menos}); });
    avisar('leituras');
  }
  if (canal) canal.onmessage = ({data: d}) => {
    if (d.vs) { Object.assign(st, d.vs); indexar(); avisar('dados'); avisar('livros'); } else { aplicar(d.mais, d.menos); avisar('leituras'); }
  };
  function indexar() {
    grupos = C.agrupar(st.locs); porLoc = {}; descDe = new Map(); locsDe = new Map();
    grupos.forEach(g => g.partes.forEach(p => { porLoc[p.id] = {grupo: g, parte: p}; }));
    st.itens.forEach(i => { if (i.desc && !descDe.has(i.isbn)) descDe.set(i.isbn, i.desc); if (locsDe.has(i.isbn)) locsDe.get(i.isbn).push(i.loc); else locsDe.set(i.isbn, [i.loc]); });
    if (!porLoc[st.atual]) st.atual = '';
  }
  const pronto = banco().then(b => new Promise((ok, no) => {
    const t = b.transaction('kv'), o = t.objectStore('kv');
    Object.keys(st).forEach(k => { if (k === 'leituras') return; const r = o.get(k); r.onsuccess = () => { if (r.result !== undefined) st[k] = r.result; }; });
    const ls = o.getAll(IDBKeyRange.bound('l:', 'l;')); ls.onsuccess = () => { st.leituras = ls.result; };
    t.oncomplete = ok; t.onerror = () => no(t.error);
  })).catch(() => { falhou = 'Este navegador não deixa salvar dados aqui. As leituras somem ao fechar a página.'; }).then(() => { indexar(); avisar('dados'); });

  /* ---------- planilha ---------- */
  async function importar(file) {
    let linhas;
    try {
      const wb = XLSX.read(await file.arrayBuffer(), {type: 'array'});
      const ws = wb.Sheets[wb.SheetNames[0]];
      linhas = XLSX.utils.sheet_to_json(ws, {header: 1, raw: false, defval: ''});
      // ISBN gravado como número sairia em notação científica: usa o valor puro da célula
      const crua = XLSX.utils.sheet_to_json(ws, {header: 1, raw: true, defval: ''}), k = (linhas[0] || []).findIndex(h => C.sem(h) === 'isbn');
      if (k >= 0) crua.forEach((r, i) => { if (i && typeof r[k] === 'number') linhas[i][k] = String(r[k]); });
    } catch (e) { return {erro: 'Não consegui abrir o arquivo. Envie a planilha de localizações em .xlsx.'}; }
    const r = C.lerLocalizacoes(linhas);
    if (r.erro) return r;
    st.locs = r.locs; st.itens = r.itens; st.arquivo = file.name; st.base = '';
    indexar(); await gravar('locs', 'itens', 'arquivo', 'base', 'atual'); avisar('dados');
    return {locs: r.locs.length, itens: r.itens.length, semLocal: st.leituras.filter(l => !porLoc[l.loc]).length};
  }

  // Planilha que já vem no app (dados/localizacoes-base.json, feita por tools/gerar-base-localizacoes.js).
  // Entra quando não há planilha, ou para trocar uma base mais antiga. Nunca substitui a que o usuário enviou.
  let baseP = null;
  const cabe = v => !st.locs.length || (st.base && st.base < v);
  function carregarBase() {
    if (st.locs.length && !st.base) return Promise.resolve();
    return baseP || (baseP = (async () => {
      const d = await json('dados/localizacoes-base.json');
      if (!d || !d.versao || !cabe(d.versao)) return;
      st.locs = d.locs.map(([id, nome, tipo]) => ({id, nome, tipo})); st.itens = d.itens.map(([isbn, desc, loc, data]) => ({isbn, desc, loc, data}));
      st.arquivo = d.nome; st.base = d.versao;
      indexar(); avisar('dados'); await gravar('locs', 'itens', 'arquivo', 'base', 'atual');
    })().finally(() => { baseP = null; }));
  }

  /* ---------- tema e autor (BrasilAPI e, se faltar, Open Library) ---------- */
  let persistiu = false;
  const fila = [], pedidos = new Map();
  let ativas = 0;
  const DIA = 864e5;
  // null = sem resposta (rede, limite); {} = respondeu que não conhece o livro
  async function json(u) {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
    try { const r = await fetch(u, {signal: ctl.signal}); return r.ok ? await r.json() : r.status === 404 ? {} : null; } catch (e) { return null; } finally { clearTimeout(t); }
  }
  async function consultar(isbn) {
    const b = await json('https://brasilapi.com.br/api/isbn/v1/' + isbn);
    const oficial = !!(b && b.subjects && b.subjects.length);
    let assuntos = (b && b.subjects) || [], autores = (b && b.authors) || [], titulo = (b && b.title) || '', o = {};
    if (!C.classificar(assuntos, titulo, oficial).temas.length || !autores.length) {
      o = await json('https://openlibrary.org/search.json?isbn=' + isbn + '&fields=title,author_name,subject');
      const d = (o && o.docs && o.docs[0]) || {};
      assuntos = assuntos.concat((d.subject || []).slice(0, 12)); if (!autores.length) autores = d.author_name || []; titulo = titulo || d.title || '';
    }
    if (b === null || o === null) { if (!assuntos.length && !autores.length) return null; }
    return {t: Date.now(), parcial: b === null || o === null, oficial, assuntos: assuntos.slice(0, 20), autor: S(autores[0]), titulo};
  }
  const S = v => String(v == null ? '' : v).trim();
  function rodar() {
    while (ativas < 4 && fila.length) {
      const isbn = fila.shift(); ativas++;
      consultar(isbn).then(r => { if (r) { const g = st.livros[isbn] || {}; r.autor = r.autor || g.autor || ''; r.titulo = r.titulo || g.titulo || ''; st.livros[isbn] = r; salvarLivros(); } }).finally(() => { ativas--; pedidos.delete(isbn); avisarLivros(); rodar(); });
    }
  }
  // No máximo uma vez a cada ms, sem esperar uma pausa (as respostas chegam uma atrás da outra).
  const acada = (fn, ms) => { let t = 0; return () => { if (!t) t = setTimeout(() => { t = 0; fn(); }, ms); }; };
  const salvarLivros = acada(() => gravar('livros'), 1500), avisarLivros = acada(() => avisar('livros'), 150);
  // urgente = livro que acabou de ser lido passa na frente
  function buscar(isbn, urgente) {
    // Sem assunto: tenta de novo em 7 dias, ou em 10 minutos se alguma fonte falhou.
    const g = st.livros[isbn], velho = g && !g.assuntos.length && Date.now() - g.t > (g.parcial ? 6e5 : 7 * DIA);
    if ((g && !velho) || !C.isbnValido(isbn)) return;
    if (pedidos.has(isbn)) { const i = fila.indexOf(isbn); if (urgente && i > 0) { fila.splice(i, 1); fila.unshift(isbn); } return; }
    pedidos.set(isbn, 1); if (urgente) fila.unshift(isbn); else fila.push(isbn);
    rodar();
  }

  /* ---------- o que as telas usam ---------- */
  // Temas marcados estante por estante, antes de elas serem juntadas, continuam valendo para o conjunto.
  function temasDe(gid) {
    const g = grupos.find(x => x.id === gid); if (!g) return st.temas[gid] || [];
    return [...new Set(g.antigos.flatMap(a => st.temas[a] || g.temasPadrao))];
  }
  // Completa {isbn, desc, loc, ...} com titulo, autor, temas, certeza, situacao, chave e buscando.
  function completar(l) {
    const d = st.livros[l.isbn], m = st.manual[l.isbn] || {}, desc = l.desc || descDe.get(l.isbn) || (d && d.titulo) || '';
    const c = m.temas ? {temas: m.temas, certeza: 'manual'} : d ? C.classificar(d.assuntos, desc + ' ' + d.titulo, d.oficial) : {temas: [], certeza: ''};
    const autor = m.autor || (d && d.autor) || '', p = porLoc[l.loc];
    const x = {...l, desc, autor, ...c, buscando: pedidos.has(l.isbn), chave: C.chaveAutor(autor, st.modoAutor)};
    const gs = (locsDe.get(l.isbn) || []).map(k => porLoc[k]).filter(Boolean).map(k => k.grupo.id), aqui = !!p && gs.includes(p.grupo.id);
    const s = C.situacao(x, p ? temasDe(p.grupo.id) : [], {aqui, temas: p ? gs.filter(g => g !== p.grupo.id).flatMap(temasDe) : []});
    x.situacao = s === 'cabe' ? 'indef' : s; x.cabe = s === 'cabe'; // cabe: não acusa, só pede para olhar
    return x;
  }
  const api = {
    pronto, importar, carregarBase, completar, temasDe, buscar,
    aoMudar(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); },
    get erro() { return falhou; }, get arquivo() { return st.arquivo; }, get grupos() { return grupos; },
    get modoAutor() { return st.modoAutor; }, get total() { return st.leituras.length; },
    // {grupo, parte} da localização em trabalho, ou null
    get atual() { return porLoc[st.atual] || null; },
    local: id => porLoc[id] || null,
    escolher(locId) { if (!porLoc[locId]) return; st.atual = locId; gravar('atual'); avisar('atual'); },
    // Livros completos de uma parte (planilha + leituras).
    livros(locId) { return C.livrosDaParte(locId, st.leituras, st.itens).map(completar); },
    // Dispara a consulta de tema/autor de todos os livros do grupo.
    consultarGrupo(gid) { const g = grupos.find(x => x.id === gid); if (g) g.partes.forEach(p => C.livrosDaParte(p.id, st.leituras, st.itens).forEach(l => buscar(l.isbn))); avisar('livros'); },
    // Leituras da parte, da mais nova para a mais antiga, completas; n é a posição na ordem de leitura.
    leituras(locId) { return st.leituras.filter(l => l.loc === locId).map((l, i) => ({...completar(l), t: l.t, n: i + 1})).reverse(); },
    // Registra um ISBN na localização atual. Devolve {erro} ou {livro, repetido, naPlanilha, outras:[{id,nome}], leitura}.
    ler(codigo) {
      const isbn = C.isbnValido(codigo);
      if (!isbn) return {erro: 'Código não é um ISBN válido: ' + S(codigo).slice(0, 30)};
      if (!api.atual) return {erro: 'Escolha a ilha ou estante antes de ler.'};
      const loc = st.atual, r = C.avaliarLeitura(isbn, loc, api.atual.grupo.partes.map(p => p.id), st.leituras, st.itens);
      const ult = st.leituras[st.leituras.length - 1], leitura = {isbn, loc, t: Math.max(Date.now(), ult ? ult.t + 1 : 0)};
      // pede ao navegador para não apagar os dados por falta de espaço
      if (!persistiu) { persistiu = true; try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {} }
      buscar(isbn, true); mudarLeituras([leitura], []);
      return {livro: completar({isbn, desc: '', loc}), repetido: r.repetido, naPlanilha: r.naPlanilha, outras: r.outras.map(id => ({id, nome: porLoc[id] ? porLoc[id].parte.nome.trim() : id})), leitura};
    },
    // Procura em todas as localizações por título, autor ou ISBN. {total, livros: [completo + lugares]}, só os primeiros max.
    // O autor só é conhecido dos livros já consultados: a planilha não traz essa coluna.
    procurar(texto, max = 20) {
      const nomes = new Map(descDe); st.itens.forEach(i => { if (!nomes.has(i.isbn)) nomes.set(i.isbn, i.desc); }); st.leituras.forEach(l => { if (!nomes.has(l.isbn)) nomes.set(l.isbn, ''); });
      const achados = C.procurar(texto, [...nomes].map(([isbn, desc]) => { const d = st.livros[isbn] || {}, m = st.manual[isbn] || {}; return {isbn, desc: desc || d.titulo || '', titulo: d.titulo || '', autor: m.autor || d.autor || ''}; }));
      return {total: achados.length, livros: achados.slice(0, max).map(l => api.ondeEsta(l.isbn))};
    },
    // Livro completo com lugares: [{loc, grupo, parte, naPlanilha, data, lido}]
    ondeEsta(isbn) { return {...completar({isbn, desc: ''}), lugares: C.lugaresDe(isbn, st.leituras, st.itens).filter(x => porLoc[x.loc]).map(x => ({...x, ...porLoc[x.loc]}))}; },
    // Lugares que combinam com o tema do livro: {certo, lugares: [{nome, grupos}]}. certo = false quando o tema é só palpite.
    sugerirLugar(isbn, locId) {
      const l = completar({isbn, desc: ''}), p = porLoc[locId];
      const pais = t => t === 'litbr' || t === 'litestr', juvenil = l.certeza !== 'manual' && l.temas.some(pais) && !l.temas.some(t => t === 'juvenil' || t === 'infantil') && !(p && temasDe(p.grupo.id).includes('juvenil'));
      return {juvenil, certo: l.certeza === 'alta' || l.certeza === 'manual', lugares: C.lugaresPorTema(l.temas, grupos, temasDe, p && p.grupo.id)};
    },
    // Conferência da parte (ver IlhasCore.fechar), com os livros completos.
    fechar(locId) { const r = C.fechar(locId, st.leituras, st.itens); ['faltam', 'mudaram', 'sobraram', 'semLeitura'].forEach(k => { r[k] = r[k].map(completar); }); return r; },
    // Lugares já começados, do mais recente para o mais antigo: [{loc, grupo, parte, total, lidos, novos, t}]
    andamento() { return C.andamento(st.leituras, st.itens).filter(x => porLoc[x.loc]).map(x => ({...x, ...porLoc[x.loc]})); },
    // Remove uma leitura pelo horário (t) e ISBN; devolve função que desfaz.
    remover(t, isbn) {
      const l = st.leituras.find(x => x.t === t && x.isbn === isbn); if (!l) return null;
      mudarLeituras([], [l]);
      return () => mudarLeituras([l], []);
    },
    // última leitura da localização em trabalho
    desfazerUltima() { const l = st.leituras.filter(x => x.loc === st.atual).pop(); if (!l) return null; api.remover(l.t, l.isbn); return completar(l); },
    limparParte(locId) { const tiradas = st.leituras.filter(l => l.loc === locId); mudarLeituras([], tiradas); return () => mudarLeituras(tiradas, []); },
    // Guarda em cada estante do conjunto: se a planilha nova mudar a numeração, o tema continua.
    definirTemas(gid, temas) { const g = grupos.find(x => x.id === gid); st.temas = {...st.temas, ...Object.fromEntries((g ? g.antigos : [gid]).map(a => [a, temas]))}; gravar('temas'); avisar('temas'); },
    // campos: {temas:[ids]} e/ou {autor:'...'}; null apaga a correção do campo
    corrigir(isbn, campos) {
      const m = {...st.manual[isbn], ...campos}; Object.keys(m).forEach(k => { if (m[k] == null || m[k] === '') delete m[k]; });
      st.manual = {...st.manual, [isbn]: m}; gravar('manual'); avisar('livros');
    },
    definirModoAutor(m) { st.modoAutor = m === 'nome' ? 'nome' : 'sobrenome'; gravar('modoAutor'); avisar('livros'); },
    // locId: uma localização ou várias em sequência (estantes do mesmo assunto), que contam como um espaço só.
    // Sugestão de ordem: {ordem:[livros], mover:[{livro,chave,depoisDe}], semAutor:n}. mover usa a ordem das leituras da parte.
    organizar(locId) {
      const locs = [].concat(locId), todos = locs.flatMap(k => api.livros(k)), lidos = locs.flatMap(k => [...new Map(api.leituras(k).reverse().map(l => [l.isbn, l])).values()]);
      return {ordem: C.ordenar(todos, st.modoAutor), mover: C.movimentos(lidos, st.modoAutor), semAutor: todos.filter(l => !l.chave).length};
    },
  };
  return api;
})();
