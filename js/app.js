'use strict';
// Navegação entre as telas pelo endereço (#precificacao, #conferencia, #estoque).
function route() {
  const h = location.hash, c = h === '#conferencia', e = h === '#estoque', p = !c && !e;
  $('v-prec').hidden = !p; $('v-conf').hidden = !c; $('v-est').hidden = !e;
  $('nPrec').classList.toggle('on', p); $('nConf').classList.toggle('on', c); $('nEst').classList.toggle('on', e);
  if (c) $('cscan').focus();
}
addEventListener('hashchange', route);
route();
