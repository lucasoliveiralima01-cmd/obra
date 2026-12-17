/* Testes das disciplinas do As-built 2 (encaixe pelos pilares, importação dos pontos). Rodar: node --test testes/*.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert');
require('../dxf-leitor.js'); require('../ab2-base.js'); require('../ab2-disc.js');
const B = globalThis.AB2Base, D = globalThis.AB2Disc, G = require('./gerar-dxf.js');
const base = () => B.montarBase(DXFLeitor.lerDXF(G.dxf()));

test('inversa: ida e volta', () => {
  const M = [Math.cos(0.3), Math.sin(0.3), -Math.sin(0.3), Math.cos(0.3), 12, -7], I = D.inversa(M), p = D.aplicar(I, ...D.aplicar(M, 3.2, -1.5));
  assert.ok(Math.abs(p[0] - 3.2) < 1e-9 && Math.abs(p[1] + 1.5) < 1e-9);
});

test('encaixar: pilares do IFC deslocados; o M leva o IFC para a base; pilares de outro pavimento não contam', () => {
  const b = base(), pb = D.pilaresBase(b); assert.ok(pb.length >= 3, 'a planta de exemplo tem pilares');
  const col = (x, y, z0, z1) => ({ type: 'IFCCOLUMN', bb: [x - 0.1, y - 0.1, z0, x + 0.1, y + 0.1, z1] });
  const ifc = { origin: [100, 50, 0], elements: pb.map(p => col(p.x - 100 + 30, p.y - 50 - 4, 10, 12.8)).concat([col(5, 5, 13, 15.8), col(-3, 2, 13, 15.8)]) };
  const e = D.encaixar(b, ifc, { elev: 10 }, DXFLeitor); assert.ok(e.M, JSON.stringify(e));
  assert.strictEqual(e.ok, pb.length); const q = D.aplicar(e.M, pb[0].x + 30, pb[0].y - 4); assert.ok(Math.hypot(q[0] - pb[0].x, q[1] - pb[0].y) < 1e-6);
  assert.ok(D.encaixar(b, ifc, { elev: 20 }, DXFLeitor).erro, 'sem pilares nessa altura: erro, não um encaixe errado');
});

test('importar: posição na base, altura de projeto, lado da parede e final (do quadro ou do lado onde abre)', () => {
  const b = base(), fs = B.proporFinais(b), R = B.raster(b, 0.05), [f1, f2] = fs;
  // parede de divisa em x 4,92 a 5,07 (entra nos dois contornos): o ponto encostado do lado do 02 abre para +x e é do 02
  const r = { nivel: { elev: 0 }, pontos: [
    { id: 'a', k: 'tomada', x: 5.08, y: 5.2, z0: 0.24, z1: 0.36, circ: ['3', '<não nomeado>'] },
    { id: 'b', k: 'luz', x: 2, y: 4.5, z0: 2.6, z1: 2.7 },
    { id: 'c', k: 'tomada', x: 5.08, y: 5.2, z0: 1, z1: 1.1, apto: '01' } ] };
  const [a, l, c] = D.importar(r, [1, 0, 0, 1, 0, 0], b, R, fs, B.dentro);
  assert.ok(B.dentro(5.08, 5.2, f1.poly) && B.dentro(5.08, 5.2, f2.poly), 'o ponto está nos dois contornos');
  assert.strictEqual(a.h, 30); assert.deepStrictEqual(a.dir.map(v => v + 0), [1, 0]); assert.strictEqual(a.final, f2.final); assert.strictEqual(a.circ, '3');
  assert.strictEqual(l.h, null, 'ponto de luz: sem altura'); assert.strictEqual(l.final, f1.final);
  assert.strictEqual(c.final, '01', 'o quadro (rede) manda');
});

test('altura: medida diferente do projeto', () => {
  const p = { id: 'x', h: 30 };
  assert.deepStrictEqual(D.altura(p, { alturas: { x: 33 } }), { proj: 30, real: 33, mudou: true });
  assert.strictEqual(D.altura(p, null).mudou, false);
});

test('edições do apartamento: mover, apagar e acrescentar sem mexer no projeto', () => {
  const proj = [{ id: 'a', x: 1, y: 2, dir: [0, -1] }, { id: 'b', x: 3, y: 2, dir: [0, -1] }], copia = JSON.stringify(proj);
  const r = D.aplicarEdicoes(proj, { mov: { a: [1.2, 2] }, apag: { b: 1 }, novos: [{ id: 'n', x: 5, y: 2, dir: [0, -1] }] });
  assert.deepStrictEqual(r.map(p => p.id), ['a', 'n']); assert.strictEqual(JSON.stringify(proj), copia, 'o projeto não muda');
  assert.ok(r[0].movido && r[0].x0 === 1 && r[1].novo);
  assert.strictEqual(D.deslocamento(r[0]), 0.2, 'parede norte, abrindo para baixo: +x é a direita de quem olha a parede');
  assert.strictEqual(D.aplicarEdicoes(proj, null), proj);
});

test('naParede: o ponto novo encosta na face mais perto e abre para o cômodo', () => {
  const b = base(), R = B.raster(b, 0.05), q = D.naParede(D.segsParede(b), R, 2.0, 5.55);
  assert.deepStrictEqual([q.x, q.y, q.dir.map(v => v + 0)], [2, 5.85, [0, -1]]);
  assert.strictEqual(D.naParede(D.segsParede(b), R, 2.0, 4.6), null, 'longe das paredes (mais de 60 cm): não acrescenta');
});
