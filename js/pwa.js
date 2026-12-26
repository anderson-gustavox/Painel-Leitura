'use strict';
// Instalar o Painel como aplicativo (PWA) e abrir sem internet (sw.js).
(() => {
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) addEventListener('load', () => navigator.serviceWorker.register('sw.js', {updateViaCache: 'none'}).catch(() => {}));

  const bt = $('btInstalar'), dlg = $('dlgInstalar');
  const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let pedido = null;
  const mostrar = () => { bt.hidden = instalado() || !(pedido || ios); };

  // Android e computador (Chrome, Edge): o navegador avisa quando dá para instalar.
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); pedido = e; mostrar(); });
  addEventListener('appinstalled', () => { pedido = null; bt.hidden = true; });
  bt.addEventListener('click', async () => {
    if (!pedido) { dlg.showModal(); return; } // iPhone: só dá para instalar pelo menu Compartilhar
    const p = pedido; pedido = null;
    try { await p.prompt(); await p.userChoice; } catch (e) {}
    mostrar();
  });
  dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('button')) dlg.close(); });
  mostrar();
})();
