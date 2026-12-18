/* Testes das cotas dos cômodos (As-built 2). Rodar: node --test testes/*.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert');
require('../dxf-leitor.js'); require('../ab2-base.js'); require('../ab2-cotas.js');
const B = globalThis.AB2Base, C = globalThis.AB2Cotas, G = require('./gerar-dxf.js');

test('propor: medidas face a face dos cômodos do final 01, longe do nome do cômodo', () => {
  const b = B.montarBase(DXFLeitor.lerDXF(G.dxf())), [f] = B.proporFinais(b), r = B.recorteFinal(b, f.poly);
  const segs = r.linhas.filter(l => l.cat === 'parede' || l.cat === 'pilar').flatMap(l => l.segs);
  // como o app chama: com as esquadrias e os arcos das portas (o vão da porta não pode ser atravessado)
  const esq = r.linhas.filter(l => l.cat === 'esquadria'), cs = C.propor(B.raster(b, 0.05), f.poly, segs, b.textos, B.dentro, esq.flatMap(l => l.segs), esq.filter(l => l.pts.length >= 6).map(l => l.pts)), cm = c => C.valor(c).proj;
  console.log(cs.map(c => (c.amb || '?') + ' ' + cm(c)).join(' | '));
  const estar = cs.filter(c => c.amb === 'ESTAR'), nome = b.textos.find(t => t.t === 'ESTAR');
  assert.ok(estar.length >= 1 && estar.every(c => cm(c) > 150 && cm(c) < 400), 'estar medido entre paredes');
  // o número da cota fica longe do nome do cômodo (a linha foge dele quando dá; senão, o número anda ao longo dela)
  for (const c of estar) { const { p1, p2 } = C.linha(c), t = c.t || 0.5, q = [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t];
    assert.ok(Math.hypot(nome.x - q[0], nome.y - q[1]) > 0.6, 'o número da cota não fica em cima do nome'); }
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

test('prancha (vai ao cliente): só o valor medido, preto, sem o de projeto entre parênteses', () => {
  const CT = globalThis.AB2Cotas, txt = [], cores = [], pdf = new Proxy({}, { get: (o, k) => k === 'text' ? t => txt.push(t) : k === 'setTextColor' ? (...c) => cores.push(c) : () => {} });
  const c = CT.nova([0, 0], [2.2, 0], 0), I = v => v;
  CT.desenharPdf(pdf, I, I, c, { medidas: { [c.id]: 247 } });
  CT.desenharPdf(pdf, I, I, c, { medidas: {} });
  assert.deepStrictEqual(txt, ['247', '220']); assert.ok(cores.every(k => k.join() === '25,25,25'), 'tudo preto');
});
