'use strict';
// Navegação entre as telas pelo endereço (#precificacao, #conferencia, #pedidos, #estoque).
function route() {
  const h = location.hash, c = h === '#conferencia', d = h === '#pedidos', e = h === '#estoque', p = !c && !d && !e;
  $('v-prec').hidden = !p; $('v-conf').hidden = !c; $('v-ped').hidden = !d; $('v-est').hidden = !e;
  $('nPrec').classList.toggle('on', p); $('nConf').classList.toggle('on', c); $('nPed').classList.toggle('on', d); $('nEst').classList.toggle('on', e);
  if (c) $('cscan').focus();
  if (d && !$('pdMain').hidden) $('pdCod').focus();
}
addEventListener('hashchange', route);
route();
