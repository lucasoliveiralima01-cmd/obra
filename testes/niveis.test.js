/* Níveis do modelo que a obra não cadastrou entram na altura certa, sem mexer nos cadastrados. */
'use strict';
const test = require('node:test'), assert = require('node:assert'); global.window = {}; require('../listas-comum.js'); const LO = window.ListasObra;
const obra = n => n.map(nome => ({ nome, unidades: ['x'] })), pl = (...l) => l.map(([pavimento, elevacao]) => ({ pavimento, elevacao })), nomes = (o, p) => LO.comNiveis(o, p).map(x => x.nome);
test('térreo, subsolo e cobertura entram na altura; repetir não duplica', () => {
  const o = obra(['2º pavimento', '3º pavimento']), p = pl(['Cobertura', 9], ['Subsolo', -3], ['Térreo', 0], ['2º Pavimento', 3], ['3º pavimento', 6]);
  const r = LO.comNiveis(o, p); assert.deepEqual(r.map(x => x.nome), ['Subsolo', 'Térreo', '2º pavimento', '3º pavimento', 'Cobertura']); assert.deepEqual(r[1], { nome: 'Térreo', unidades: [], nivel: true }); assert.deepEqual(LO.comNiveis(r, p), r); assert.equal(o.length, 2);
});
test('nível ligado à obra com outro nome não aparece duas vezes; sem planta, nada muda', () => {
  assert.deepEqual(nomes(obra(['Térreo', 'Tipo 1', 'Tipo 2']), pl(['00 - Terreo', 0], ['N1', 3], ['N2', 6], ['Cob', 9])), ['Térreo', 'Tipo 1', 'Tipo 2', 'Cob']); assert.deepEqual(nomes(obra(['A']), []), ['A']); assert.deepEqual(nomes([], pl(['Térreo', 0])), ['Térreo']);
});
