'use strict';
// ===== Metas: banco no navegador (IndexedDB) =====
// Todo registro tem a chave em "k". Cada arquivo importado é gravado numa transação só:
// ou entra inteiro, ou não entra nada. Nada sai do computador.
(function (raiz) {
  const NOME = 'painel-metas';
  const VERSAO_BANCO = 1;          // versão do IndexedDB (estrutura das tabelas)
  const VERSAO_DADOS = 1;          // versão do formato dos dados (vai no backup)
  const TABELAS = ['importacoes', 'vendas_loja', 'vendas_pessoa', 'vendas_categoria', 'vendas_grupo', 'vendas_pessoa_categoria',
    'produtos', 'produtos_vendidos', 'escala', 'dias_loja', 'totais_periodo', 'pessoas', 'funcoes_pessoa', 'categorias',
    'datas_especiais', 'anotacoes', 'metas', 'metas_alteracoes', 'acompanhamentos', 'configuracoes'];

  let dbp = null;
  const req = r => new Promise((ok, falha) => { r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); });
  const fim = tx => {
    const p = new Promise((ok, falha) => {
      tx.oncomplete = () => ok();
      tx.onabort = () => falha(tx.error || new Error('Gravação cancelada: nada foi gravado.'));
    });
    p.catch(() => {}); // quem chama decide; nunca fica erro solto no console
    return p;
  };

  // Migrações: cada passo leva a estrutura de uma versão para a seguinte, sem apagar dados.
  const MIGRAR = {
    1: (db, tx) => { TABELAS.forEach(t => { if (!db.objectStoreNames.contains(t)) db.createObjectStore(t, {keyPath: 'k'}); }); }
  };

  function abrir() {
    if (!dbp) dbp = new Promise((ok, falha) => {
      if (!raiz.indexedDB) { falha(new Error('Este navegador não tem IndexedDB.')); return; }
      const r = indexedDB.open(NOME, VERSAO_BANCO);
      r.onupgradeneeded = e => { for (let v = e.oldVersion + 1; v <= VERSAO_BANCO; v++) MIGRAR[v](r.result, r.transaction); };
      r.onsuccess = () => { const db = r.result; db.onversionchange = () => { db.close(); dbp = null; }; ok(db); };
      r.onerror = () => falha(r.error);
      r.onblocked = () => falha(new Error('Feche as outras abas do painel e recarregue.'));
    });
    return dbp;
  }

  async function todos(tabela) { const db = await abrir(); return req(db.transaction(tabela).objectStore(tabela).getAll()); }
  async function porPrefixo(tabela, pre) { const db = await abrir(); return req(db.transaction(tabela).objectStore(tabela).getAll(IDBKeyRange.bound(pre, pre + '\uffff'))); }
  async function um(tabela, k) { const db = await abrir(); return req(db.transaction(tabela).objectStore(tabela).get(k)); }

  // Grava e apaga numa transação só. ops: [{t, put: rec} | {t, del: k}]
  async function gravar(ops) {
    if (!ops.length) return;
    const db = await abrir(), ts = [...new Set(ops.map(o => o.t))], tx = db.transaction(ts, 'readwrite');
    try { ops.forEach(o => { const s = tx.objectStore(o.t); if ('put' in o) s.put(o.put); else s.delete(o.del); }); }
    catch (e) { tx.abort(); throw e; }
    return fim(tx);
  }

  // Grava uma importação: registra o que foi criado e o que foi substituído, para poder desfazer.
  // plano: {imp: registro da importação, escritas: [{t, rec}]}
  async function aplicarImportacao(plano) {
    const db = await abrir(), ts = [...new Set(plano.escritas.map(e => e.t).concat('importacoes'))];
    const tx = db.transaction(ts, 'readwrite'), criados = [], substituidos = [];
    const p = fim(tx);
    try {
      let pend = plano.escritas.length;
      const terminar = () => { plano.imp.criados = criados; plano.imp.substituidos = substituidos; tx.objectStore('importacoes').put(plano.imp); };
      if (!pend) terminar();
      plano.escritas.forEach(e => {
        const s = tx.objectStore(e.t), g = s.get(e.rec.k);
        g.onsuccess = () => {
          if (g.result) substituidos.push({t: e.t, antigo: g.result}); else criados.push({t: e.t, k: e.rec.k});
          s.put(e.rec);
          if (--pend === 0) terminar();
        };
      });
    } catch (e) { try { tx.abort(); } catch (_) {} throw e; }
    await p;
    return plano.imp;
  }

  // Desfaz uma importação: só mexe no que ainda é dela (se outra importação substituiu depois, fica como está).
  async function desfazerImportacao(id) {
    const imp = await um('importacoes', id);
    if (!imp) throw new Error('Importação não encontrada.');
    const ts = [...new Set((imp.criados || []).map(c => c.t).concat((imp.substituidos || []).map(c => c.t), 'importacoes'))];
    const db = await abrir(), tx = db.transaction(ts, 'readwrite'), p = fim(tx);
    (imp.criados || []).forEach(c => {
      const s = tx.objectStore(c.t), g = s.get(c.k);
      g.onsuccess = () => { if (g.result && g.result.importacao_id === id) s.delete(c.k); };
    });
    (imp.substituidos || []).forEach(c => {
      const s = tx.objectStore(c.t), g = s.get(c.antigo.k);
      g.onsuccess = () => { if (g.result && g.result.importacao_id === id) s.put(c.antigo); };
    });
    tx.objectStore('importacoes').delete(id);
    await p;
    return imp;
  }

  // Carrega tudo o que a tela usa (os produtos vendidos ficam de fora: são lidos só quando precisa).
  async function carregarTudo() {
    const r = {};
    for (const t of TABELAS) if (t !== 'produtos_vendidos' && t !== 'produtos') r[t] = await todos(t);
    return r;
  }

  // ----- Backup -----
  async function exportarBackup() {
    const dados = {};
    for (const t of TABELAS) dados[t] = await todos(t);
    return {formato: 'painel-metas', versao: VERSAO_DADOS, exportado_em: new Date().toISOString(), dados};
  }
  // Atualiza um backup antigo para o formato atual (por enquanto só existe a versão 1).
  function migrarBackup(b) {
    if (!b || b.formato !== 'painel-metas' || !b.dados) throw new Error('Este arquivo não é um backup do módulo Metas.');
    if (!(b.versao >= 1)) throw new Error('Versão de backup desconhecida.');
    if (b.versao > VERSAO_DADOS) throw new Error('Este backup é de uma versão mais nova do painel. Atualize a página e tente de novo.');
    return b;
  }
  async function restaurarBackup(b) {
    b = migrarBackup(b);
    const db = await abrir(), tx = db.transaction(TABELAS, 'readwrite'), p = fim(tx);
    try {
      TABELAS.forEach(t => {
        const s = tx.objectStore(t);
        s.clear();
        (b.dados[t] || []).forEach(rec => { if (rec && rec.k != null) s.put(rec); });
      });
    } catch (e) { tx.abort(); throw e; } // arquivo estragado: cancela tudo, inclusive a limpeza
    await p;
  }
  async function temDados() {
    const db = await abrir();
    for (const t of ['vendas_loja', 'importacoes', 'metas']) if (await req(db.transaction(t).objectStore(t).count())) return true;
    return false;
  }
  async function apagarTudo() {
    const db = await abrir(), tx = db.transaction(TABELAS, 'readwrite'), p = fim(tx);
    TABELAS.forEach(t => tx.objectStore(t).clear());
    return p;
  }

  raiz.MetasDB = {TABELAS, VERSAO_DADOS, abrir, todos, um, porPrefixo, gravar, aplicarImportacao, desfazerImportacao, carregarTudo, exportarBackup, restaurarBackup, migrarBackup, temDados, apagarTudo};
})(typeof self !== 'undefined' ? self : this);
