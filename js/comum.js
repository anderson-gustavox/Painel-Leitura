'use strict';
// Funções compartilhadas pelas três telas.

const $ = id => document.getElementById(id);

// Formatadores criados uma vez só (toLocaleString cria um novo a cada chamada, o que pesa em tabelas grandes).
const fmtBRL = new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'});
const fmtPct = new Intl.NumberFormat('pt-BR', {maximumFractionDigits: 2});
const fmtNum = new Intl.NumberFormat('pt-BR');
const brl = n => fmtBRL.format(n);
const pc = n => fmtPct.format(n * 100) + '%';
const nf = n => fmtNum.format(n);

const num = s => parseFloat(s) || 0;

// Texto da primeira tag com esse nome (ignora namespace da NF-e).
const g = (el, t) => { const n = el.getElementsByTagNameNS('*', t)[0]; return n ? n.textContent.trim() : ''; };

// Sem acento, minúsculo, sem espaços nas pontas.
const nrm = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

// Lê o XML; devolve null se não for XML válido.
function lerXml(texto) {
  const doc = new DOMParser().parseFromString(texto, 'text/xml');
  return doc.getElementsByTagName('parsererror').length ? null : doc;
}

// Guarda no navegador. Se estiver cheio, apaga as capas e sinopses guardadas (dá para buscar de novo) e tenta outra vez.
function guardarLocal(chave, valor) {
  try { localStorage.setItem(chave, valor); return true; } catch (e) {}
  try {
    Object.keys(localStorage).forEach(k => { if (k.startsWith('livro:') && k !== 'livro:googleOff') localStorage.removeItem(k); });
    localStorage.setItem(chave, valor); return true;
  } catch (e) { return false; }
}

// Cria uma célula com texto (e classe opcional) no fim da linha.
function td(tr, texto, classe) {
  const c = document.createElement('td');
  c.textContent = texto;
  if (classe) c.className = classe;
  tr.appendChild(c);
  return c;
}

// Baixa um Blob como arquivo.
function baixar(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// Liga uma área "clique ou arraste" a um <input type=file>; chama aoEscolher(File).
// Com varios = true, chama aoEscolher([File, ...]) com todos os arquivos escolhidos.
function areaArquivo(dropId, inputId, aoEscolher, varios) {
  const drop = $(dropId), inp = $(inputId);
  const entregar = lista => { if (lista.length) aoEscolher(varios ? [...lista] : lista[0]); };
  drop.addEventListener('click', e => { if (e.target !== inp) inp.click(); });
  inp.addEventListener('change', () => {
    const fs = [...inp.files];
    inp.value = ''; // permite escolher o mesmo arquivo de novo
    entregar(fs);
  });
  drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', e => {
    e.preventDefault(); drop.classList.remove('over');
    entregar(e.dataTransfer.files);
  });
}

// Pequeno atraso para filtros digitados (não recalcula a cada tecla).
function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
