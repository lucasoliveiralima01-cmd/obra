/* Testes da medição na obra (As-built 2): ordem de caminhada e teclado de números. Rodar: node --test testes/*.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert');
require('../ab2-cotas.js'); require('../ab2-campo.js');
const { fila, tecla, mesmaParede } = globalThis.AB2Campo;

// sala (0 a 4 m) com a porta de entrada embaixo; banho de cima (0 a 2) e outro à direita (4 a 6): paredes finas
const segs = [[0, 0, 4, 0], [4, 0, 4, 3], [4, 3, 0, 3], [0, 3, 0, 0], [4.1, 0, 6, 0], [6, 0, 6, 3], [6, 3, 4.1, 3], [4.1, 3, 4.1, 0], [0, 3.1, 4, 3.1], [4, 3.1, 4, 5], [4, 5, 0, 5], [0, 5, 0, 3.1]];
const R = { lab: [0, 1, 2, -1], cel: (x, y) => x > 0 && x < 4 && y > 0 && y < 3 ? 0 : x > 4.1 && x < 6 && y > 0 && y < 3 ? 1 : x > 0 && x < 4 && y > 3.1 && y < 5 ? 2 : 3 };
const cota = (id, a, b, amb) => ({ id, a, b, off: 0, amb }), cotas = [cota('b2', [0, 4], [4, 4], 'BANHO'), cota('s1', [0, 1.4], [4, 1.4], 'ESTAR'), cota('b1', [4.1, 2], [6, 2], 'BANHO'), cota('s2', [4, 0], [4, 3], 'ESTAR')];
const o = { R, segs, cotas, linha: globalThis.AB2Cotas.linha, entrada: [3.2, 0.1] };
const pt = (id, x, y, dir, h) => ({ id, geo: [[x, y]], ponto: { dir, h } });

test('começa no cômodo da entrada, numera os cômodos com o mesmo nome e conta dentro de cada um', () => {
  const l = fila(cotas.map(c => ({ id: c.id, geo: [c.a, c.b], cota: c })), o);
  assert.deepStrictEqual(l.map(i => [i.id, i.comodo, i.n, i.de]), [['s1', 'Estar', 1, 2], ['s2', 'Estar', 2, 2], ['b1', 'Banho 2', 1, 1], ['b2', 'Banho 1', 1, 1]]);
  assert.ok(!l[0].par && l[1].par, 'de parede a parede não tem parede; o trecho rente à parede tem');
});

test('pontos: parede por parede, em volta do cômodo; na mesma prumada, de baixo para cima; fora dos cômodos, no fim', () => {
  const l = fila([pt('fora', 9, 9, [0, 1], 30), pt('n2', 3, 3, [0, -1], 30), pt('l', 4, 1.5, [-1, 0], 30), pt('n1alto', 1, 3, [0, -1], 210), pt('o', 0, 1, [1, 0], 30), pt('n1', 1, 3, [0, -1], 30), pt('banho', 4.1, 1.5, [1, 0], 30)], o);
  const ids = l.map(i => i.id); assert.deepStrictEqual(ids.slice(-2), ['banho', 'fora']); assert.strictEqual(l[6].comodo, 'Fora dos cômodos');
  const sala = ids.slice(0, 5); assert.ok(sala.indexOf('n1alto') === sala.indexOf('n1') + 1 && Math.abs(sala.indexOf('n2') - sala.indexOf('n1')) <= 2, sala.join());
  const de = id => l.find(i => i.id === id).par; assert.ok(mesmaParede(de('n1'), de('n2')) && !mesmaParede(de('n1'), de('o')) && mesmaParede(de('l'), l.find(i => i.id === 'banho').par));
});

test('teclado: troca o valor gravado, uma vírgula só, uma casa em cm e duas em metros', () => {
  const dig = (ks, t = '', novo) => [...ks].reduce((s, k, i) => tecla(s, k, novo && !i), t);
  assert.strictEqual(dig('301'), '301'); assert.strictEqual(dig('2,47'), '2,47'); assert.strictEqual(dig('302,,55'), '302,5'); assert.strictEqual(dig(',5'), '0,5');
  assert.strictEqual(dig('45', '301', true), '45'); assert.strictEqual(dig('x', '301', true), '30'); assert.strictEqual(dig('12345'), '1234');
});
