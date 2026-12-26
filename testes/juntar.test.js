/* Testes da junção de medições e de plantas feitas em dois aparelhos (As-built 2). Rodar: node --test testes/*.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert');
require('../ab2-base.js'); require('../ab2-cotas.js');
const C = globalThis.AB2Cotas, B = globalThis.AB2Base, copia = o => JSON.parse(JSON.stringify(o));
const nos2 = (a, b, f) => { f(C.juntar(copia(a), copia(b))); f(C.juntar(copia(b), copia(a))); };   // a ordem não pode mudar o resultado

test('cada item vale o mais novo: a correção não é desfeita, o que só um mediu entra, o apagado continua apagado', () => {
  const a = {}; C.gravar(a, 'm|c1', 257, 'ana'); C.gravar(a, 'm|c2', 300, 'ana'); C.gravar(a, 'a|p1', 31, 'ana');
  const b = copia(a); C.gravar(b, 'm|c1', 260, 'bia'); C.gravar(b, 'm|c2', null, 'bia'); C.gravar(a, 'm|c3', 90, 'ana');   // a cópia da ana ficou velha em c1 e c2
  nos2(a, b, u => { assert.deepStrictEqual(u.medidas, { c1: 260, c3: 90 }); assert.deepStrictEqual(u.alturas, { p1: 31 }); assert.strictEqual(u.reg['m|c1'][1], 'bia'); });
});

test('corrigir com o relógio atrasado: a correção fica mais nova que a medida corrigida', () => {
  const u = { medidas: { c1: 257 }, reg: { 'm|c1': ['2999-01-01T00:00:00.000Z', 'ana'] }, em: '2999-01-01T00:00:00.000Z' }, v = copia(u);
  C.gravar(v, 'm|c1', 255, 'bia'); nos2(u, v, x => assert.strictEqual(x.medidas.c1, 255));
});

test('posição dos pontos: mover, remover e acrescentar em aparelhos diferentes se somam', () => {
  const a = {}, b = {}; C.gravar(a, 'e|gas|p1', { mov: [1, 2] }, 'ana'); C.gravar(b, 'e|gas|p2', { apag: 1 }, 'bia'); C.gravar(b, 'e|gas|n1', { novo: { id: 'n1', x: 5 } }, 'bia');
  nos2(a, b, u => assert.deepStrictEqual(u.ed, { gas: { mov: { p1: [1, 2] }, apag: { p2: 1 }, novos: [{ id: 'n1', x: 5 }] } }));
  C.gravar(b, 'e|gas|n1', undefined, 'bia'); assert.deepStrictEqual(b.ed.gas.novos, [], 'ponto acrescentado e depois removido sai');
});

test('medições de antes (sem hora por item): nada se perde, vale a do apartamento mais novo; juntar de novo não muda', () => {
  const a = { medidas: { c1: 257, c2: 90 }, em: '2026-12-01', por: 'ana' }, b = { medidas: { c1: 260, c3: 70 }, em: '2026-12-02', por: 'bia' };
  nos2(a, b, u => { assert.deepStrictEqual(u.medidas, { c1: 260, c2: 90, c3: 70 }); assert.strictEqual(u.por, 'bia'); assert.ok(C.mesmas(C.juntar(u, u), u) && !C.mesmas(u, a)); });
});

test('planta: dois finais editados em dois aparelhos se somam; no mesmo final fica o deste aparelho e avisa', () => {
  const t0 = { nome: 'A', vis: { a: 1 }, finais: [{ final: '01', n: 0 }, { final: '02', n: 0 }], disc: { gas: { n: 0 } } }, s0 = B.somas(t0);
  const meu = copia(t0), dele = copia(t0); meu.finais[0].n = 1; dele.finais[1].n = 2; dele.finais.push({ final: '03', n: 3 }); dele.disc.eletrica = { n: 4 };
  const r = B.juntarPlantas(meu, dele, s0);
  assert.deepStrictEqual([r.mudou.sort(), r.dois], [['d|eletrica', 'f|02', 'f|03'], []]); assert.deepStrictEqual(meu.finais.map(f => f.final + f.n), ['011', '022', '033']); assert.strictEqual(meu.disc.eletrica.n, 4);
  const m2 = copia(t0), d2 = copia(t0); m2.finais[0].n = 7; d2.finais[0].n = 8; assert.deepStrictEqual(B.juntarPlantas(m2, d2, s0), { mudou: [], dois: ['f|01'] }); assert.strictEqual(m2.finais[0].n, 7);
});
