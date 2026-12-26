'use strict';
// Ilhas e estantes: junta as telas. Endereços: #ilhas (ler) e #ilhas/estante/<grupo> (ver os livros).
window.IlhasTela = (() => {
  const topo = $('ilTopo');
  topo.innerHTML = `<div class="il-abas" role="group" aria-label="O que fazer"><a id="ilAbaLer" href="#ilhas">Ler com a câmera</a><a id="ilAbaVer" href="#ilhas/estante">Ver os livros</a></div>
<div class="card drop" id="ilDrop"><strong>Envie a planilha de localizações</strong><span class="hint">Arquivo .xlsx exportado do SimpleSet. Ele fica salvo só neste aparelho.</span><input type="file" id="ilXls" accept=".xlsx,.xls" hidden></div>
<p class="err" id="ilErro" role="alert"></p>`;
  $('ilPe').innerHTML = '<p class="il-arq" id="ilArq" hidden><span></span> <button type="button" class="sec" id="ilTrocar">Trocar planilha</button></p>';
  const ilBusca = document.createElement('div'), ilAnda = document.createElement('div'); topo.append(ilBusca, ilAnda);
  IlhasExtras.botaoBusca(ilBusca); IlhasExtras.andamento(ilAnda, {recolhido: true});
  let montou = false, aberta = false, erroArq = '';

  function desenhar() {
    const tem = Ilhas.grupos.length > 0, ver = location.hash.startsWith('#ilhas/estante');
    $('ilDrop').hidden = tem; $('ilArq').hidden = !tem; $('ilArq').firstElementChild.textContent = Ilhas.arquivo;
    topo.firstElementChild.hidden = !tem;
    $('ilErro').textContent = Ilhas.erro || erroArq;
    [['ilAbaLer', !ver], ['ilAbaVer', ver]].forEach(([id, on]) => { $(id).classList.toggle('on', on); if (on) $(id).setAttribute('aria-current', 'page'); else $(id).removeAttribute('aria-current'); });
    $('ilLeitura').hidden = !tem || ver; $('ilEstante').hidden = !tem || !ver;
    ilAnda.hidden = ver;
    if (!tem) return;
    if (!montou) { montou = true; IlhasLeitura.montar($('ilLeitura')); IlhasEstante.montar($('ilEstante')); }
    if (ver) {
      IlhasLeitura.sair();
      let id = ''; try { id = decodeURIComponent(location.hash.split('/')[2] || ''); } catch (e) {}
      IlhasEstante.abrir(id);
    } else { IlhasEstante.sair(); IlhasLeitura.abrir(); }
  }
  async function importar(f) {
    erroArq = '';
    const r = await Ilhas.importar(f);
    erroArq = r.erro || (r.semLocal ? r.semLocal + (r.semLocal > 1 ? ' leituras estão' : ' leitura está') + ' em localização que não existe na planilha nova. Continuam salvas e voltam se você enviar a planilha anterior.' : '');
    $('ilErro').textContent = Ilhas.erro || erroArq;
  }
  areaArquivo('ilDrop', 'ilXls', importar);
  $('ilTrocar').addEventListener('click', () => $('ilXls').click());
  Ilhas.aoMudar(m => { if (aberta && (m === 'dados' || m === 'erro')) desenhar(); });

  return {
    abrir() { aberta = true; document.title = 'Ilhas e estantes · Painel Leitura'; Ilhas.pronto.then(async () => {
      const base = Ilhas.carregarBase();
      if (!Ilhas.grupos.length) await base; // primeira vez: espera a planilha que vem no app
      if (aberta) desenhar();
    }); },
    sair() { if (!aberta) return; aberta = false; if (montou) { IlhasLeitura.sair(); IlhasEstante.sair(); } },
  };
})();
