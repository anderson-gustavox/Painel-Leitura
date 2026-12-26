'use strict';
// Ilhas e estantes: regras sem tela (localizações, temas, leituras, repetidos e ordem por autor).
// Testes: node tests/ilhas.test.js
const IlhasCore = (() => {
  const sem = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const S = v => String(v == null ? '' : v).trim();

  /* ---------- ISBN ---------- */
  // Só aceita ISBN-13 (978/979) com dígito verificador certo: protege contra leitura torta da câmera.
  function isbnValido(v) {
    const c = String(v == null ? '' : v).replace(/[\s-]/g, '');
    if (!/^97[89]\d{10}$/.test(c)) return null;
    let s = 0;
    for (let i = 0; i < 12; i++) s += +c[i] * (i % 2 ? 3 : 1);
    return (10 - s % 10) % 10 === +c[12] ? c : null;
  }

  /* ---------- temas ---------- */
  // [id, nome, palavras (sem acento) que apontam para o tema]
  const TEMAS = [
    ['filosofia', 'Filosofia', 'filosofia filosofico filosofica filosofos filosofo philosophy estoicismo estoico estoica etica existencialismo socrates platao aristoteles seneca nietzsche'],
    ['politica', 'Política', 'politica politico politicas politics political democracia geopolitica ditadura fascismo comunismo socialismo populismo golpe'],
    ['historia', 'História', 'historia historico historica historicos historicas historias\u00a0reais history guerra nazismo holocausto escravidao colonialismo descolonizacao civilizacao'],
    ['sociologia', 'Sociologia e antropologia', 'sociologia antropologia ciencias\u00a0sociais direitos\u00a0humanos sociology anthropology racismo sociedade ethnology social\u00a0conditions'],
    ['psicologia', 'Psicologia', 'psicologia psicologo psicologos psicanalise psychology psiquiatria freud lacan terapia psicoterapia'],
    ['autoajuda', 'Autoajuda', 'autoajuda auto-ajuda autoconhecimento desenvolvimento\u00a0pessoal desenvolvimento-pessoal self-help self-actualization habitos produtividade'],
    ['religiao', 'Religião', 'religiao religioes religioso religiosa bible cristianismo cristao teologia igreja catolico evangelico religion biblia oracao judaismo devocional'],
    ['espirita', 'Espírita', 'espiritismo espirita espiritas mediunidade kardec'],
    ['esoterico', 'Esotérico', 'esoterismo esoterico tarot taro astrologia ocultismo magia\u00a0natural bruxaria wicca'],
    ['negocios', 'Negócios e economia', 'negocio negocios administracao economia financas investimentos marketing empreendedorismo lideranca business economics gestao contabilidade'],
    ['direito', 'Direito', 'direito juridico jurisprudencia legislacao'],
    ['saude', 'Saúde', 'saude medicina enfermagem nutricao dieta fisioterapia'],
    ['educacao', 'Educação', 'educacao pedagogia ensino didatica alfabetizacao'],
    ['familia', 'Pais e filhos', 'parentalidade maternidade paternidade gravidez pais\u00a0e\u00a0filhos'],
    ['biografia', 'Biografia', 'biografia biografias autobiografia autobiografias memorias biography'],
    ['poesia', 'Poesia', 'poesia poemas poetry'],
    ['litbr', 'Literatura brasileira', 'literatura\u00a0brasileira romance\u00a0brasileiro contos\u00a0brasileiros ficcao\u00a0brasileira'],
    ['litestr', 'Literatura estrangeira', 'literatura\u00a0estrangeira literatura\u00a0inglesa literatura\u00a0americana literatura\u00a0norte-americana literatura\u00a0francesa literatura\u00a0russa ficcao\u00a0estrangeira'],
    ['suspense', 'Suspense e terror', 'suspense terror thriller policial misterio horror crime'],
    ['fantasia', 'Fantasia e ficção científica', 'fantasia fantasy ficcao\u00a0cientifica science\u00a0fiction'],
    ['juvenil', 'Juvenil', 'juvenil juvenile\u00a0fiction jovem-adulto jovem\u00a0adulto infantojuvenil infanto-juvenil young\u00a0adult'],
    ['infantil', 'Infantil', 'infantil criancas children'],
    ['manga', 'Mangá e quadrinhos', 'manga quadrinhos hq comics graphic\u00a0novel'],
    ['arte', 'Arte e cultura', 'arte artes cinema musica fotografia arquitetura mitologia folclore'],
    ['informatica', 'Informática', 'informatica computacao programacao software'],
    ['idiomas', 'Idiomas e dicionários', 'dicionario idiomas gramatica lingua\u00a0inglesa'],
    ['feminismo', 'Feminismo e gênero', 'feminismo feminista genero feminism'],
    ['sexualidade', 'Sexualidade', 'sexualidade sexo'],
    ['jornalismo', 'Jornalismo', 'jornalismo jornalista reportagem'],
    ['gastronomia', 'Gastronomia', 'gastronomia culinaria receitas'],
    ['tecnico', 'Técnicos e concursos', 'concurso concursos engenharia tecnico vestibular'],
  ].map(([id, nome, p]) => ({id, nome, palavras: p.split(' ').map(x => x.replace(/\u00a0/g, ' '))}));
  const TEMA = Object.fromEntries(TEMAS.map(t => [t.id, t]));
  const nomeTema = id => (TEMA[id] || {nome: id}).nome;

  // Expressões que usam a palavra de um tema sem ser dele.
  const ENGANA = / (artes marciais|direitos humanos|direitos autorais) /g;
  const acha = texto => {
    let t = ' ' + sem(texto).replace(/[^a-z0-9-]+/g, ' ') + ' ';
    t = t.replace(/ (historias?|estorias?) em quadrinhos /g, ' quadrinhos ');
    const extra = t.includes(' direitos humanos ') ? ['sociologia'] : [];
    t = t.replace(ENGANA, ' ');
    return [...new Set(TEMAS.filter(x => x.palavras.some(p => t.includes(' ' + p + ' '))).map(x => x.id).concat(extra))];
  };
  // Assuntos que não dizem nada sobre o tema.
  const VAGO = /^(literatura|habito de leitura|assuntos gerais|ficcao|fiction|livro|livros|outros|geral|nao ficcao|new york times.*|nyt:.*)$/;

  const SOLTAS = /\b(historias?|guerras?|artes?|golpe|crime|misterio|magia|sexo|dieta|ensino|habitos|terapia|musica|fantasia|criancas|receitas|memorias|sociedade|poemas)\b/g;

  // assuntos: lista das fontes; o primeiro é a categoria oficial, a não ser que oficial = false (só Open Library).
  // titulo ajuda quando o assunto é vago.
  // Devolve {temas, certeza}: 'alta' = categoria oficial ou dois sinais; 'baixa' = um sinal só; '' = não identificado.
  function classificar(assuntos, titulo, oficial = true) {
    const as = (assuntos || []).map(S);
    const peso = {};
    as.forEach((a, i) => { if (a && !VAGO.test(sem(a))) acha(a).forEach(t => { peso[t] = (peso[t] || 0) + (oficial && i === 0 ? 2 : 1); }); });
    // Se os assuntos já dizem o tema, as palavras soltas do título não contam: 'A arte da guerra' de autoajuda não vira história.
    const firme = Object.values(peso).some(p => p >= 2);
    acha(firme ? sem(titulo).replace(SOLTAS, ' ') : titulo).forEach(t => { peso[t] = (peso[t] || 0) + 1; });
    const temas = Object.keys(peso).sort((a, b) => peso[b] - peso[a]);
    return {temas, certeza: !temas.length ? '' : peso[temas[0]] >= 2 ? 'alta' : 'baixa'};
  }

  // A ficha pública diz o país ou o gênero ('Literatura brasileira'), não a estante. Nestes lugares, estes temas não provam erro.
  const CABE = {
    juvenil: ['litbr', 'litestr', 'fantasia', 'suspense', 'poesia', 'manga', 'infantil'], infantil: ['litbr', 'litestr', 'fantasia', 'suspense', 'poesia', 'manga', 'juvenil'],
    suspense: ['litbr', 'litestr', 'fantasia'], fantasia: ['litbr', 'litestr', 'suspense'], poesia: ['litbr', 'litestr'],
    manga: ['litbr', 'litestr', 'fantasia', 'suspense', 'juvenil', 'infantil'], litbr: ['suspense', 'fantasia', 'poesia'], litestr: ['suspense', 'fantasia', 'poesia']};
  const PUBLICO = ['juvenil', 'infantil'];

  // 'ok' = bate com a ilha; 'fora' = tema conhecido e nenhum bate; 'indef' = não dá para afirmar; 'livre' = ilha sem tema.
  // 'cabe' = pode ser dali, mas a ficha do livro não confirma (romance brasileiro na ilha Juvenil).
  // planilha: {aqui: a planilha da loja põe o livro neste lugar, temas: temas dos outros lugares em que ela o põe}.
  function situacao(livro, temasIlha, planilha) {
    if (!temasIlha || !temasIlha.length) return 'livre';
    const t = (livro && livro.temas) || [], pl = planilha || {temas: []};
    if (t.some(x => temasIlha.includes(x))) return 'ok';
    if (livro && livro.certeza === 'manual' && t.length) return 'fora'; // o usuário já disse qual é o tema
    if (pl.temas.some(x => temasIlha.includes(x))) return 'ok';
    if (pl.aqui && temasIlha.some(x => PUBLICO.includes(x))) return 'ok'; // juvenil e infantil são para quem é o livro: a loja sabe, a ficha não
    const pais = ['litbr', 'litestr'].filter(x => temasIlha.includes(x)), trocado = pais.length === 1 && t.includes(pais[0] === 'litbr' ? 'litestr' : 'litbr');
    if (!trocado && temasIlha.some(x => (CABE[x] || []).some(y => t.includes(y)))) return pl.aqui ? 'ok' : 'cabe';
    if (!t.length || (livro.certeza !== 'alta' && livro.certeza !== 'manual')) return 'indef';
    return 'fora';
  }

  /* ---------- localizações ---------- */
  const TEMA_NOME = [['quadrinhos', 'manga'], ['autoajuda', 'autoajuda'], ['negocio', 'negocios'], ['gastronomia', 'gastronomia'], ['fantasia', 'fantasia'], [' infantil', 'infantil'], ['arte e cultura', 'arte'], ['biblias', 'religiao'], ['religiao', 'religiao'], ['biografia', 'biografia'], ['contabilidade', 'negocios'], ['adm ', 'negocios'], ['dicionario', 'idiomas'], [' direito ', 'direito'], ['educacao', 'educacao'], ['esotericos', 'esoterico'], ['espirita', 'espirita'], ['feminismo', 'feminismo'], ['filosofia', 'filosofia'], ['historia', 'historia'], ['informatica', 'informatica'], ['jornalismo', 'jornalismo'], ['infantojuvenil', 'juvenil'], ['juvenil', 'juvenil'], [' juv', 'juvenil'], ['lit. brasileira', 'litbr'], ['lit. estrangeira', 'litestr'], ['manga', 'manga'], ['pais e filhos', 'familia'], ['poesia', 'poesia'], ['politica', 'politica'], ['psicologia', 'psicologia'], ['saude', 'saude'], ['sexualidade', 'sexualidade'], ['sociologia', 'sociologia'], ['tecnicos', 'tecnico'], ['suspense', 'suspense'], ['darkside', 'suspense']];
  // Tema inicial: sai do nome da localização; as ilhas 26 e 29 foram informadas pelo usuário. Tudo pode ser trocado na tela.
  function temasPadrao(grupoId, nomes) {
    if (grupoId === 'ILHA 26') return ['filosofia', 'politica', 'historia'];
    if (grupoId === 'ILHA 29') return ['psicologia', 'saude']; // está escrito na etiqueta da ilha
    const n = nomes.map(x => ' ' + sem(x) + ' ').join('|');
    return [...new Set(TEMA_NOME.filter(([p]) => n.includes(p) && !(p === 'historia' && n.includes('quadrinhos')) && !(p === ' direito ' && n.includes('lado direito'))).map(x => x[1]))];
  }

  // 'ILHA 26 SAIA' -> ilha 26, saia; 'ILHA 26' -> ilha 26, parte de cima; 'AUTOAJUDA 26A' -> estante AUTOAJUDA 26, prateleira A.
  function lerNome(nome) {
    const n = S(nome).replace(/\s+/g, ' ');
    if (/^ILHA\b/i.test(n)) {
      const saia = /SAIA\)?$/i.test(n), m = n.match(/^ILHA\s+(\d+)\s*(.*)$/i);
      const extra = (m ? m[2] : '').replace(/-?\s*\(?SAIA\)?$/i, '').replace(/^[\s-]+|[\s-]+$/g, '');
      return {grupo: m ? 'ILHA ' + m[1] : n.replace(/\s*-?\s*SAIA$/i, ''), tipo: 'ilha', num: m ? +m[1] : Infinity, parte: saia ? 'saia' : 'cima', extra, rotulo: (saia ? 'Saia' : 'Parte de cima') + (extra ? ' · ' + extra : '')};
    }
    const e = n.match(/^(.*\d)([A-Z])$/i);
    if (e) return {grupo: e[1], tipo: 'estante', num: +e[1].match(/(\d+)$/)[1], parte: e[2].toUpperCase(), extra: '', rotulo: 'Prateleira ' + e[2].toUpperCase()};
    return {grupo: n, tipo: 'outro', num: Infinity, parte: '', extra: '', rotulo: n};
  }

  const COLUNAS = {id: 'id localizacao', nome: 'nome localizacao', tipo: 'tipo localizacao', isbn: 'isbn', desc: 'descricao', data: 'data da ultima localizacao'};
  // linhas: matriz da planilha (linha 0 = cabeçalho). Devolve {erro} ou {locs, itens}.
  // locs: [{id, nome}] (nome original, sem mexer); itens: [{isbn, desc, loc: id, data}].
  function lerLocalizacoes(linhas) {
    const head = (linhas[0] || []).map(sem), x = {}, falta = [];
    for (const k in COLUNAS) { const i = head.indexOf(COLUNAS[k]); if (i < 0) falta.push(COLUNAS[k]); else x[k] = i; }
    if (falta.length) return {erro: 'Esta não parece ser a planilha de localizações. Faltam as colunas: ' + falta.join(', ') + '.'};
    const locs = new Map(), itens = [];
    for (const r of linhas.slice(1)) {
      const id = S(r[x.id]), nome = String(r[x.nome] == null ? '' : r[x.nome]);
      if (!id || !S(nome)) continue;
      if (!locs.has(id)) locs.set(id, {id, nome, tipo: S(r[x.tipo])});
      const isbn = S(r[x.isbn]);
      if (isbn) itens.push({isbn, desc: S(r[x.desc]), loc: id, data: S(r[x.data])});
    }
    if (!locs.size) return {erro: 'A planilha não tem nenhuma localização.'};
    return {locs: [...locs.values()], itens};
  }

  // [145, 146, 147] -> '145 a 147'
  const faixa = ns => {
    const p = [];
    [...ns].sort((a, b) => a - b).forEach(n => { const u = p[p.length - 1]; if (u && n === u[1] + 1) u[1] = n; else p.push([n, n]); });
    return p.map(([a, b]) => a === b ? a : b === a + 1 ? a + ' e ' + b : a + ' a ' + b).join(', ');
  };
  // Estantes seguidas do mesmo assunto são um lugar só: BIOGRAFIA 145 até 150 vira 'BIOGRAFIA 145 a 150', com as prateleiras 145A, 145B... 150E.
  // O id é o da primeira estante; antigos guarda o nome de cada uma (temas e endereços de antes da junção).
  function juntarEstantes(gs) {
    const r = [], assunto = g => g.id.replace(/\s*\d+$/, '');
    let u = null;
    gs.filter(g => g.tipo === 'estante').sort((a, b) => assunto(a).localeCompare(assunto(b), 'pt-BR') || a.num - b.num).forEach(g => {
      const nome = assunto(g);
      if (u && u.nome === nome && g.num === u.nums[u.nums.length - 1] + 1) { u.nums.push(g.num); u.antigos.push(g.id); u.partes.push(...g.partes); } else r.push(u = {...g, nome, nums: [g.num], antigos: [g.id]});
    });
    r.forEach(g => { if (g.nums.length > 1) { g.titulo = g.nome + ' ' + faixa(g.nums); g.partes.forEach(p => { p.rotulo = p.num + p.parte; }); } });
    return gs.filter(g => g.tipo !== 'estante').concat(r).map(g => ({titulo: g.id, nome: g.id, nums: isFinite(g.num) ? [g.num] : [], antigos: [g.id], ...g}));
  }

  // [{id, titulo, nome, nums, antigos, tipo, num, partes: [{id, nome, parte, num, rotulo}], temasPadrao}] — ilhas primeiro, pelo número.
  function agrupar(locs) {
    const m = new Map();
    locs.forEach(l => {
      const p = lerNome(l.nome);
      if (!m.has(p.grupo)) m.set(p.grupo, {id: p.grupo, tipo: p.tipo, num: p.num, partes: []});
      m.get(p.grupo).partes.push({id: l.id, nome: l.nome, parte: p.parte, num: p.num, rotulo: p.rotulo});
    });
    const ord = {ilha: 0, estante: 1, outro: 2}, pp = p => p.parte === 'cima' ? '0' : p.parte === 'saia' ? '1' : p.parte;
    const gs = juntarEstantes([...m.values()]);
    gs.forEach(g => {
      g.partes.sort((a, b) => (g.nums.length > 1 ? a.num - b.num : 0) || pp(a).localeCompare(pp(b)) || a.nome.localeCompare(b.nome, 'pt-BR'));
      g.temasPadrao = temasPadrao(g.id, g.partes.map(p => p.nome));
    });
    return gs.sort((a, b) => ord[a.tipo] - ord[b.tipo] || (a.tipo === 'ilha' ? a.num - b.num : 0) || a.id.localeCompare(b.id, 'pt-BR', {numeric: true}));
  }

  // Quem usa cada tema, na ordem da lista de temas: [{tema, grupos}]. Tema sem lugar não entra.
  const porTema = (grupos, temasDe) => TEMAS.map(t => ({tema: t.id, grupos: grupos.filter(g => temasDe(g.id).includes(t.id))})).filter(x => x.grupos.length);

  // Texto da etiqueta colada no lugar ('ILHA 29', 'BIOGRAFIA 149B') -> {grupo, parte, num} ou null.
  // parte = null quando a etiqueta é do conjunto ('BIOGRAFIA 149' ou 'ILHA 18', que na planilha tem outro nome).
  function acharEtiqueta(texto, grupos) {
    const junto = s => sem(s).replace(/[^a-z0-9]/g, ''), semAcento = s => S(s).normalize('NFC').toLowerCase().replace(/[^a-z0-9]/g, ''); // a etiqueta pode vir com o acento estragado
    if (!junto(texto)) return null;
    const partes = grupos.flatMap(g => g.partes.map(p => ({grupo: g, parte: p, num: p.num})));
    for (const f of [junto, semAcento]) {
      const k = f(texto), ps = partes.filter(x => f(x.parte.nome) === k); if (ps.length === 1) return ps[0];
      const gs = grupos.flatMap(g => g.antigos.filter(a => f(a) === k).map(a => ({grupo: g, parte: null, num: lerNome(a + 'A').num}))); if (gs.length === 1) return gs[0];
    }
    const id = S(texto).trim(); return partes.find(x => x.parte.id === id) || null;
  }

  /* ---------- autor e ordem ---------- */
  // Só saia (estante na lateral da ilha) e estantes seguem ordem alfabética; a parte de cima da ilha, não.
  const temOrdem = nome => { const p = lerNome(nome); return p.tipo === 'estante' || p.parte === 'saia'; };
  const SUFIXO = new Set(['filho', 'junior', 'jr', 'neto', 'sobrinho', 'segundo']);
  // Três letras para a etiqueta: 'sobrenome' (padrão) 'Clóvis de Barros Filho' -> BAR; 'nome' -> CLO.
  function chaveAutor(autor, modo) {
    // só o primeiro autor quando vêm vários no mesmo texto
    let a = S(autor).replace(/\([^)]*\)/g, ' ').split(/;|&|\s+e\s+outr[oa]s?\b/i)[0].replace(/[Øø]/g, 'o').replace(/\.+(?=[\s,]|$)/g, ' ').trim();
    if (!a) return '';
    if (a.includes(',')) { const [s, n] = a.split(','); a = SUFIXO.has(sem(n)) ? s + ' ' + n : (n || '') + ' ' + s; }
    const ps = sem(a).replace(/[^a-z0-9\s]/g, '').split(/\s+/).filter(Boolean);
    if (!ps.length) return '';
    let k = ps.length - 1;
    if (modo === 'nome') k = 0; else while (k > 1 && SUFIXO.has(ps[k])) k--;
    return ps[k].slice(0, 3).toUpperCase();
  }

  // Livros na ordem sugerida: três letras do autor, depois autor, depois título. Sem autor vai para o fim.
  function ordenar(livros, modo) {
    return livros.map((l, i) => ({l, i, k: chaveAutor(l.autor, modo)})).sort((a, b) =>
      (!a.k - !b.k) || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0) || sem(a.l.autor).localeCompare(sem(b.l.autor)) || sem(a.l.desc).localeCompare(sem(b.l.desc)) || a.i - b.i).map(x => x.l);
  }

  // livros na ordem física (a das leituras). Devolve só os que precisam mudar de lugar:
  // [{livro, chave, depoisDe: livro|null}]. O maior trecho já em ordem fica parado (só as 3 letras contam).
  function movimentos(livros, modo) {
    const c = livros.filter(l => chaveAutor(l.autor, modo)), ks = c.map(l => chaveAutor(l.autor, modo));
    const fim = [], ant = [];
    ks.forEach((k, i) => {
      let a = 0, b = fim.length;
      while (a < b) { const m = (a + b) >> 1; if (ks[fim[m]] <= k) a = m + 1; else b = m; }
      ant[i] = a ? fim[a - 1] : -1; fim[a] = i;
    });
    const fixo = new Set();
    for (let i = fim.length ? fim[fim.length - 1] : -1; i >= 0; i = ant[i]) fixo.add(i);
    const ordem = c.map((l, i) => i).sort((a, b) => ks[a] < ks[b] ? -1 : ks[a] > ks[b] ? 1 : fixo.has(b) - fixo.has(a) || a - b);
    return ordem.map((i, p) => fixo.has(i) ? null : {livro: c[i], chave: ks[i], depoisDe: p ? c[ordem[p - 1]] : null}).filter(Boolean);
  }

  /* ---------- leituras ---------- */
  // leituras: [{isbn, loc, t}] na ordem em que foram lidas. partes: ids das localizações do mesmo grupo.
  // Diz o que a nova leitura significa, sem gravar nada:
  // repetido: {vezes, mesmaParte, loc, atras} (atras = quantos livros foram lidos depois do primeiro);
  // naPlanilha: já constava nesta parte; outras: outras localizações onde consta ou foi lido.
  function avaliarLeitura(isbn, loc, partes, leituras, itens) {
    const doGrupo = leituras.filter(l => partes.includes(l.loc)), antes = doGrupo.filter(l => l.isbn === isbn);
    const mesma = antes.filter(l => l.loc === loc), ref = mesma[mesma.length - 1] || antes[antes.length - 1];
    const naParte = leituras.filter(l => l.loc === (ref && ref.loc));
    const outras = new Set();
    itens.forEach(i => { if (i.isbn === isbn && i.loc !== loc) outras.add(i.loc); });
    leituras.forEach(l => { if (l.isbn === isbn && l.loc !== loc) outras.add(l.loc); });
    return {
      repetido: ref ? {vezes: antes.length + 1, mesmaParte: !!mesma.length, loc: ref.loc, atras: naParte.length - 1 - naParte.lastIndexOf(ref)} : null,
      naPlanilha: itens.some(i => i.isbn === isbn && i.loc === loc),
      outras: [...outras],
    };
  }

  // Livros de uma parte: planilha + leituras, um por ISBN.
  // origem: 'lido' (planilha e lido), 'novo' (lido, não estava na planilha), 'planilha' (ainda não lido).
  function livrosDaParte(loc, leituras, itens) {
    const m = new Map();
    leituras.forEach(l => {
      if (l.loc !== loc) return;
      const x = m.get(l.isbn);
      if (x) x.vezes++; else m.set(l.isbn, {isbn: l.isbn, desc: '', loc, data: '', origem: 'novo', vezes: 1});
    });
    itens.forEach(i => {
      if (i.loc !== loc) return;
      const x = m.get(i.isbn);
      if (x) { x.origem = 'lido'; x.desc = i.desc; x.data = i.data; } else m.set(i.isbn, {isbn: i.isbn, desc: i.desc, loc, data: i.data, origem: 'planilha', vezes: 0});
    });
    return [...m.values()];
  }

  /* ---------- procurar, sugerir lugar, fechar e andamento ---------- */
  const plano = s => sem(s).replace(/[^a-z0-9]+/g, ' ').trim();
  const CORTE = 34; // o SimpleSet corta a descrição em 35 letras
  // livros: [{isbn, desc, titulo, autor}]. Todas as palavras precisam aparecer, em qualquer ordem e sem acento.
  // Título inteiro digitado também acha a descrição cortada da planilha. Melhores primeiro.
  function procurar(texto, livros) {
    const q = plano(texto), ps = q.split(' ').filter(Boolean), num = /^[\d\s-]+$/.test(S(texto)) ? S(texto).replace(/\D/g, '') : '';
    if (q.length < 2) return [];
    const r = [];
    livros.forEach((l, i) => {
      const d = plano(l.desc), t = plano(l.titulo), tudo = ' ' + d + ' ' + t + ' ' + plano(l.autor) + ' ';
      let n = 9;
      if (num && String(l.isbn) === num) n = 0;
      else if (num.length >= 7 && String(l.isbn).includes(num)) n = 1;
      else if (d.startsWith(q) || t.startsWith(q)) n = 1;
      else if (ps.every(p => tudo.includes(' ' + p))) n = 2;
      else if (ps.every(p => tudo.includes(p))) n = 3;
      else if (S(l.desc).length >= CORTE && d.length > 20 && q.startsWith(d)) n = 1;
      else if (num.length >= 4 && String(l.isbn).includes(num)) n = 4;
      if (n < 9) r.push({l, i, n, d});
    });
    return r.sort((a, b) => a.n - b.n || a.d.localeCompare(b.d) || a.i - b.i).map(x => x.l);
  }

  // Onde um ISBN está: leituras (a mais recente primeiro) e depois a planilha. [{loc, naPlanilha, data, lido: hora|0}]
  function lugaresDe(isbn, leituras, itens) {
    const m = new Map(), pega = loc => m.get(loc) || (m.set(loc, {loc, naPlanilha: false, data: '', lido: 0}), m.get(loc));
    itens.forEach(i => { if (i.isbn === isbn) { const x = pega(i.loc); x.naPlanilha = true; x.data = i.data; } });
    leituras.forEach(l => { if (l.isbn === isbn) { const x = pega(l.loc); x.lido = Math.max(x.lido, l.t); } });
    return [...m.values()].sort((a, b) => b.lido - a.lido);
  }

  // Ilhas e estantes que combinam com os temas do livro (do mais forte para o mais fraco).
  // Estantes seguidas do mesmo assunto viram uma linha só: 'FILOSOFIA 142 a 144'. Devolve [{nome, grupos: [ids]}].
  function lugaresPorTema(temas, grupos, temasDe, menos) {
    const fam = new Map();
    grupos.forEach((g, i) => {
      if (g.id === menos) return;
      const ti = temasDe(g.id), k = (temas || []).findIndex(t => ti.includes(t));
      if (k < 0) return;
      const m = g.tipo === 'estante', nome = m ? g.nome : g.id, chave = k + '|' + ti.length + '|' + nome;
      if (!fam.has(chave)) fam.set(chave, {nome, k, q: ti.length, i, nums: [], grupos: []});
      const f = fam.get(chave); f.grupos.push(g.id); if (m) f.nums.push(...g.nums);
    });
    return [...fam.values()].sort((a, b) => a.k - b.k || a.q - b.q || a.i - b.i)
      .map(f => ({nome: f.nums.length ? f.nome + ' ' + faixa(f.nums) : f.nome.replace(/^ILHA\b/i, 'Ilha'), grupos: f.grupos}));
  }

  // Conferência de uma parte: o que a planilha diz contra o que foi lido.
  // faltam: na planilha e não lido; mudaram: na planilha daqui, mas lido só em lugar onde não consta (lidoEm);
  // sobraram: lido aqui sem constar aqui (constaEm = onde a planilha diz que está); semLeitura: código que não é ISBN, a câmera não lê.
  function fechar(loc, leituras, itens) {
    const r = {total: 0, lidos: 0, faltam: [], mudaram: [], sobraram: [], semLeitura: []};
    const livros = livrosDaParte(loc, leituras, itens), quais = new Set(livros.filter(l => l.origem !== 'lido').map(l => l.isbn));
    const consta = new Map(), lido = new Map(), por = (m, k, v) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(v); };
    itens.forEach(i => { if (i.loc !== loc && quais.has(i.isbn)) por(consta, i.isbn, i.loc); });
    leituras.forEach(l => { if (l.loc !== loc && quais.has(l.isbn)) por(lido, l.isbn, l.loc); });
    livros.forEach(l => {
      const constaEm = [...(consta.get(l.isbn) || [])], lidoEm = [...(lido.get(l.isbn) || [])], x = {...l, constaEm, lidoEm};
      if (l.origem === 'novo') return r.sobraram.push(x);
      if (l.origem === 'lido') { r.total++; r.lidos++; return; }
      if (!isbnValido(l.isbn)) return r.semLeitura.push(x);
      r.total++;
      (lidoEm.some(o => !constaEm.includes(o)) ? r.mudaram : r.faltam).push(x);
    });
    return r;
  }

  // Lugares com leitura, do mais recente para o mais antigo: [{loc, total, lidos, novos, t}].
  // total conta só o que a câmera consegue ler; novos = lidos que não constam ali.
  function andamento(leituras, itens) {
    const m = new Map();
    leituras.forEach(l => { const x = m.get(l.loc) || {loc: l.loc, total: 0, lidos: 0, novos: 0, t: 0, isbns: new Set()}; x.isbns.add(l.isbn); x.t = Math.max(x.t, l.t); m.set(l.loc, x); });
    itens.forEach(i => { const x = m.get(i.loc); if (!x) return; if (isbnValido(i.isbn)) x.total++; if (x.isbns.has(i.isbn)) x.lidos++; });
    return [...m.values()].map(({isbns, ...x}) => ({...x, novos: isbns.size - x.lidos})).sort((a, b) => b.t - a.t);
  }

  // Mostra os livros que tenham qualquer um dos temas escolhidos; sem escolha, mostra todos.
  const filtrarTemas = (livros, escolhidos) => !escolhidos.length ? livros : livros.filter(l => (l.temas || []).some(t => escolhidos.includes(t)));

  return {acharEtiqueta, porTema, temOrdem, isbnValido, TEMAS, nomeTema, classificar, situacao, lerNome, lerLocalizacoes, agrupar, chaveAutor, ordenar, movimentos, avaliarLeitura, livrosDaParte, filtrarTemas, sem, procurar, lugaresDe, lugaresPorTema, fechar, andamento};
})();
if (typeof module !== 'undefined') module.exports = IlhasCore;
