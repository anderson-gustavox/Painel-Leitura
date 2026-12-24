// Lê a planilha de estoque em segundo plano, para a tela não travar com arquivos grandes.
importScripts('../vendor/xlsx.full.min.js?v=0.20.3', 'estoque-parse.js');

onmessage = e => {
  try { postMessage(lerPlanilhaEstoque(e.data)); }
  catch (err) { postMessage({erro: 'Não consegui ler a planilha (' + ((err && err.message) || 'erro') + ').'}); }
};
