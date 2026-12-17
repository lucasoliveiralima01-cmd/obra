/* Testes das cotas dos cômodos (As-built 2). Rodar: node --test testes/*.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert');
require('../dxf-leitor.js'); require('../ab2-base.js'); require('../ab2-cotas.js');
const B = globalThis.AB2Base, C = globalThis.AB2Cotas, G = require('./gerar-dxf.js');

test('propor: medidas face a face dos cômodos do final 01, longe do nome do cômodo', () => {
  const b = B.montarBase(DXFLeitor.lerDXF(G.dxf())), [f] = B.proporFinais(b), r = B.recorteFinal(b, f.poly);
  const segs = r.linhas.filter(l => l.cat === 'parede' || l.cat === 'pilar').flatMap(l => l.segs);
  const cs = C.propor(B.raster(b, 0.05), f.poly, segs, b.textos, B.dentro), cm = c => C.valor(c).proj;
  console.log(cs.map(c => (c.amb || '?') + ' ' + cm(c)).join(' | '));
  const estar = cs.filter(c => c.amb === 'ESTAR'), nome = b.textos.find(t => t.t === 'ESTAR');
  assert.ok(estar.length >= 1 && estar.every(c => cm(c) > 150 && cm(c) < 400), 'estar medido entre paredes');
  for (const c of estar) { const { p1, p2 } = C.linha(c), u = [(p2[0] - p1[0]) / C.linha(c).L, (p2[1] - p1[1]) / C.linha(c).L];
    assert.ok(Math.abs((nome.x - p1[0]) * u[1] - (nome.y - p1[1]) * u[0]) > 0.6, 'a cota não passa em cima do nome'); }
  for (const c of cs) assert.ok(cm(c) > 50 && cm(c) < 1000, 'nenhuma cota atravessa porta para o cômodo vizinho: ' + cm(c));
});

test('valor: projeto em cm; medida diferente sai com o de projeto ao lado; igual não', () => {
  const c = C.nova([0, 0], [2.5, 0], 0);
  assert.deepStrictEqual(C.valor(c), { proj: 250, real: null, mudou: false, txt: '250' });
  assert.strictEqual(C.valor(c, { medidas: { [c.id]: 247 } }).txt, '247 (proj. 250)');
  assert.strictEqual(C.valor(c, { medidas: { [c.id]: 250 } }).mudou, false);
  assert.strictEqual(C.afastamento(c, [1, 0.4]), 0.4, 'afastamento pela normal (esquerda da cota)');
  const L = C.linha(Object.assign({}, c, { off: 0.4 })); assert.deepStrictEqual([L.p1, L.p2], [[0, 0.4], [2.5, 0.4]]);
});
