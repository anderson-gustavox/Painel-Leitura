'use strict';
// Navegação entre as telas pelo endereço (#precificacao, #conferencia, #pedidos, #estoque, #metas).
function route() {
  const h = location.hash, c = h === '#conferencia', d = h === '#pedidos', e = h === '#estoque', m = h === '#metas' || h.startsWith('#metas/'), p = !c && !d && !e && !m;
  $('v-prec').hidden = !p; $('v-conf').hidden = !c; $('v-ped').hidden = !d; $('v-est').hidden = !e; $('v-metas').hidden = !m;
  $('nPrec').classList.toggle('on', p); $('nConf').classList.toggle('on', c); $('nPed').classList.toggle('on', d); $('nEst').classList.toggle('on', e); $('nMet').classList.toggle('on', m);
  [['nPrec', p], ['nConf', c], ['nPed', d], ['nEst', e], ['nMet', m]].forEach(([id, on]) => { if (on) $(id).setAttribute('aria-current', 'page'); else $(id).removeAttribute('aria-current'); });
  if (c) $('cscan').focus();
  if (d && !$('pdMain').hidden) $('pdCod').focus();
  if (!m) document.title = 'Painel Leitura';
  // no celular o menu rola para o lado: a página aberta fica sempre à vista
  mostrarAberta();
  if (m && window.Metas) Metas.abrir(h);
}
function mostrarAberta() {
  const on = document.querySelector('nav a.on'), n = on && on.parentElement;
  if (n && n.scrollWidth > n.clientWidth) { const a = on.getBoundingClientRect(), b = n.getBoundingClientRect(); n.scrollLeft += (a.left + a.width / 2) - (b.left + b.width / 2); }
}
// o Voltar do navegador: cada tela devolve a própria posição (o painel de Metas guarda a do ranking)
if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
addEventListener('resize', mostrarAberta);
addEventListener('hashchange', route);
route();
