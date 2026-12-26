'use strict';
// Tela "Temas das ilhas" (#ilhas/estante/temas): vê e troca o tema de cada lugar numa lista só.
// Tema repetido é normal (duas ilhas de Juvenil, por exemplo): aparece como informação, nunca como erro.
window.IlhasTemas = (() => {
  const C = IlhasCore;
  // {h, nomeGrupo, juntar, editar(g, foco), endereco(id), ico} vêm de js/ilhas-estante.js
  function criar({h, nomeGrupo, juntar, editar, endereco, ico}) {
    const s = {ver: 'lugar', tipo: 'ilha', so: ''};
    const el = h('div', {class: 'ilt'});
    const nLugares = (n, tipo) => n + ' ' + (tipo === 'ilha' ? (n === 1 ? 'ilha' : 'ilhas') : tipo === 'estante' ? (n === 1 ? 'conjunto de estantes' : 'conjuntos de estantes') : n === 1 ? 'lugar' : 'lugares');

    function pintar() {
      const gs = Ilhas.grupos.filter(g => g.tipo !== 'outro'), daqui = gs.filter(g => g.tipo === s.tipo), por = C.porTema(gs, Ilhas.temasDe);
      const semTema = daqui.filter(g => !Ilhas.temasDe(g.id).length), rep = por.filter(x => x.grupos.filter(g => g.tipo === s.tipo).length > 1);
      if (s.so === 'sem' && !semTema.length) s.so = '';
      const op = (campo, v, txt) => h('button', {type: 'button', class: 'chip' + (s[campo] === v ? ' on' : ''), 'aria-pressed': String(s[campo] === v), 'data-foco': 'ilt:' + campo + v, clique() { s[campo] = campo === 'so' && s.so === v ? '' : v; el.dispatchEvent(new Event('pintar')); }}, txt);
      const linha = g => {
        const ts = Ilhas.temasDe(g.id), iguais = [...new Set(ts.flatMap(t => por.find(x => x.tema === t).grupos))].filter(x => x !== g && x.tipo === g.tipo);
        return h('li', null, h('button', {type: 'button', class: 'ilt-linha', 'data-foco': 'ilt:g' + g.id, 'data-grupo': g.id, 'aria-label': nomeGrupo(g) + ': ' + (ts.length ? juntar(ts.map(C.nomeTema)) : 'sem tema') + '. Trocar temas', clique: () => editar(g, 'ilt:g' + g.id)},
          h('span', {class: 'ilt-nome'}, nomeGrupo(g)),
          h('span', {class: 'ilt-meio'}, ts.length ? h('span', {class: 'ilt-temas'}, ts.map(t => h('span', {class: 'ilt-tema'}, C.nomeTema(t)))) : h('span', {class: 'ilt-sem'}, 'Sem tema'),
            iguais.length > 0 && h('small', null, 'Mesmo tema: ' + juntar(iguais.slice(0, 4).map(nomeGrupo).concat(iguais.length > 4 ? ['mais ' + (iguais.length - 4)] : [])))),
          h('span', {class: 'ilt-acao'}, ts.length ? 'Trocar' : 'Escolher')));
      };
      const lista = s.so === 'sem' ? semTema : daqui;
      el.replaceChildren(...[
        h('a', {class: 'ile-volta', href: endereco('')}, ico('volta'), 'Todas as ilhas e estantes'),
        h('h2', {class: 'ile-h', tabindex: '-1'}, 'Temas das ilhas'),
        h('p', {class: 'ilt-intro'}, 'Toque num lugar para escolher os temas dele. É pelo tema que o app avisa quando um livro está fora do lugar.'),
        h('div', {class: 'ilt-ctrl'}, h('div', {class: 'chips', role: 'group', 'aria-label': 'Organizar'}, op('ver', 'lugar', 'Por lugar'), op('ver', 'tema', 'Por tema')),
          s.ver === 'lugar' && h('div', {class: 'chips', role: 'group', 'aria-label': 'Mostrar'}, op('tipo', 'ilha', 'Ilhas'), op('tipo', 'estante', 'Estantes'), semTema.length > 0 && op('so', 'sem', 'Só sem tema (' + semTema.length + ')'))),
        s.ver === 'lugar' && h('p', {class: 'ilt-resumo', role: 'status'}, nLugares(daqui.length - semTema.length, s.tipo) + ' com tema, ' + semTema.length + ' sem.' + (rep.length ? ' ' + (rep.length === 1 ? '1 tema aparece' : rep.length + ' temas aparecem') + ' em mais de um lugar, e tudo bem.' : '')),
        s.ver === 'lugar' ? h('ul', {class: 'ilt-lista'}, lista.map(linha))
          : h('div', {class: 'ilt-por'}, por.map(x => h('section', {class: 'ilt-grupo', 'data-tema': x.tema}, h('h3', null, C.nomeTema(x.tema), h('small', null, nLugares(x.grupos.length))),
            h('div', {class: 'chips'}, x.grupos.map(g => h('button', {type: 'button', class: 'chip', 'data-foco': 'ilt:t' + x.tema + g.id, 'aria-label': nomeGrupo(g) + '. Trocar temas', clique: () => editar(g, 'ilt:t' + x.tema + g.id)}, nomeGrupo(g))))))),
      ].filter(Boolean));
    }
    return {el, pintar};
  }
  return {criar};
})();
