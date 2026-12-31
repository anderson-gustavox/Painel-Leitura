'use strict';
// Navegação entre as telas pelo endereço (#precificacao, #conferencia, #pedidos, #estoque, #ilhas, #frete, #metas).
function route() {
  const h = location.hash, c = h === '#conferencia', d = h === '#pedidos', e = h === '#estoque', f = h === '#frete', m = h === '#metas' || h.startsWith('#metas/'), i = h === '#ilhas' || h.startsWith('#ilhas/'), p = !c && !d && !e && !f && !m && !i;
  $('v-prec').hidden = !p; $('v-conf').hidden = !c; $('v-ped').hidden = !d; $('v-est').hidden = !e; $('v-frete').hidden = !f; $('v-metas').hidden = !m; $('v-ilh').hidden = !i;
  $('nPrec').classList.toggle('on', p); $('nConf').classList.toggle('on', c); $('nPed').classList.toggle('on', d); $('nEst').classList.toggle('on', e); $('nFre').classList.toggle('on', f); $('nMet').classList.toggle('on', m); $('nIlh').classList.toggle('on', i);
  [['nPrec', p], ['nConf', c], ['nPed', d], ['nEst', e], ['nFre', f], ['nMet', m], ['nIlh', i]].forEach(([id, on]) => { if (on) $(id).setAttribute('aria-current', 'page'); else $(id).removeAttribute('aria-current'); });
  if (c) $('cscan').focus();
  if (d && !$('pdMain').hidden) $('pdCod').focus();
  if (!m) document.title = 'Painel Leitura';
  // no celular o menu rola para o lado: a página aberta fica sempre à vista
  mostrarAberta();
  if (m && window.Metas) Metas.abrir(h);
  if (window.IlhasTela) i ? IlhasTela.abrir(h) : IlhasTela.sair();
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
