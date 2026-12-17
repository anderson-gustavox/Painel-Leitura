'use strict';
// Leitura da planilha de estoque. Usado pelo worker (em segundo plano) e, se o worker
// não estiver disponível (ex.: arquivo aberto direto do disco), pela própria página.
// Devolve {erro} ou {linhas, sem, anos}.
self.lerPlanilhaEstoque = (() => {
  const nrm = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const brn = s => { if (typeof s === 'number') return s; const v = parseFloat(String(s || '').trim().replace(/\./g, '').replace(',', '.')); return isNaN(v) ? 0 : v; };
  const S = v => String(v == null ? '' : v).trim();
  const need = {isbn: 'isbn', desc: 'descricao', ed: 'editora', custo: 'preco custo', ctot: 'custo total', et: 'estoque total', cons: 'qtd. consignada', prop: 'estoque proprio', loc: 'localizacao nerus', ent: 'ultima entrada'};

  return buf => {
    const wb = XLSX.read(buf, {type: 'array'});
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {header: 1, raw: true, defval: ''});
    const head = (rows[0] || []).map(nrm);
    const x = {}, miss = [];
    for (const k in need) { const i = head.indexOf(need[k]); if (i < 0) miss.push(need[k]); else x[k] = i; }
    if (miss.length) return {erro: 'Não consegui ler: faltam as colunas ' + miss.join(', ') + '.'};
    const iss = head.indexOf('localizacao ss');
    let sem = 0;
    const linhas = [];
    for (let n = 1; n < rows.length; n++) {
      const r = rows[n];
      if (!S(r[x.isbn])) continue;
      let ano = 0, mes = 0, ent = '';
      const d = r[x.ent];
      if (typeof d === 'number') {
        const p = XLSX.SSF.parse_date_code(d);
        if (p) { ano = p.y; mes = p.m; ent = String(p.d).padStart(2, '0') + '/' + String(p.m).padStart(2, '0') + '/' + p.y; }
      } else {
        const m = S(d).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
        if (m) { ano = +m[3]; mes = +m[2]; ent = m[0]; }
      }
      if (!ano) sem++;
      linhas.push({
        isbn: S(r[x.isbn]), desc: S(r[x.desc]), ed: S(r[x.ed]) || '(Sem editora)',
        custo: brn(r[x.custo]), ctot: brn(r[x.ctot]), et: brn(r[x.et]), cons: brn(r[x.cons]), prop: brn(r[x.prop]),
        loc: S(r[x.loc]) || (iss >= 0 ? S(r[iss]) : ''), ano, mes, ent
      });
    }
    if (!linhas.length) return {erro: 'A planilha não tem nenhum produto.'};
    const anos = [...new Set(linhas.map(r => r.ano))].sort((a, b) => b - a);
    return {linhas, sem, anos};
  };
})();
