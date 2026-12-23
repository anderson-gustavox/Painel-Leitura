'use strict';
// Navegação entre as telas pelo endereço (#precificacao, #conferencia, #pedidos, #estoque, #metas).
function route() {
  const h = location.hash, c = h === '#conferencia', d = h === '#pedidos', e = h === '#estoque', m = h === '#metas', p = !c && !d && !e && !m;
  $('v-prec').hidden = !p; $('v-conf').hidden = !c; $('v-ped').hidden = !d; $('v-est').hidden = !e; $('v-metas').hidden = !m;
  $('nPrec').classList.toggle('on', p); $('nConf').classList.toggle('on', c); $('nPed').classList.toggle('on', d); $('nEst').classList.toggle('on', e); $('nMet').classList.toggle('on', m);
  if (c) $('cscan').focus();
  if (d && !$('pdMain').hidden) $('pdCod').focus();
  if (m && window.Metas) Metas.abrir();
}
addEventListener('hashchange', route);
route();
