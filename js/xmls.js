'use strict';
// Abre .xml, .zip e .rar e devolve os XMLs que estão dentro (usado pela análise em lote e pela entrada de frete).
// quer: quais nomes de arquivo servem; sem ele, só .xml.
const extrairXmls = (() => {
  let unrarPronto = null;
  const ehRar = u8 => u8[0] === 0x52 && u8[1] === 0x61 && u8[2] === 0x72 && u8[3] === 0x21; // "Rar!"
  const ehZip = u8 => u8[0] === 0x50 && u8[1] === 0x4B && u8[2] === 0x03 && u8[3] === 0x04; // "PK.."

  // O leitor de RAR (WASM, ~350 KB) só é carregado quando aparece um .rar.
  function carregarUnrar() {
    if (!unrarPronto) unrarPronto = new Promise((ok, falha) => {
      const s = document.createElement('script');
      s.src = 'vendor/unrar.js';
      s.onload = ok;
      s.onerror = () => { unrarPronto = null; s.remove(); falha(new Error('não consegui carregar o leitor de RAR')); };
      document.head.appendChild(s);
    });
    return unrarPronto;
  }

  async function extrairXmls(arquivos, quer = /\.xml$/i) {
    const xmls = [], fora = [];
    for (const f of arquivos) {
      const u8 = new Uint8Array(await f.arrayBuffer());
      if (ehRar(u8)) {
        await carregarUnrar();
        let lista;
        try { lista = await Unrar.extrair(u8); } catch (e) {
          throw new Error('Não consegui abrir o RAR "' + f.name + '"' + (e && e.reason === 'ERAR_MISSING_PASSWORD' ? ': ele tem senha.' : ' (' + ((e && e.message) || 'erro') + ').'));
        }
        lista.forEach(x => quer.test(x.nome) ? xmls.push(x) : fora.push(x.nome));
      } else if (ehZip(u8)) {
        const z = XLSX.CFB.read(u8, {type: 'array'});
        z.FileIndex.forEach((e, i) => {
          if (e.type !== 2 || !e.content) return;
          const nome = z.FullPaths[i];
          if (quer.test(nome)) xmls.push({nome, dados: e.content instanceof Uint8Array ? e.content : Uint8Array.from(e.content)});
          else if (!/Sh33tJ5/.test(nome)) fora.push(nome);
        });
      } else if (quer.test(f.name)) xmls.push({nome: f.name, dados: u8});
      else fora.push(f.name);
    }
    return {xmls, fora};
  }
  return extrairXmls;
})();
