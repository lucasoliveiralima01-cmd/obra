/* Testes do passo a passo da planta e do quadro do que já foi medido (As-built 2). Rodar: node --test testes/*.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'); require('../ab2-painel.js'); const P = globalThis.AB2Painel;
const NOMES = { eletrica: 'Elétrica', gas: 'Gás' }, prox = (...a) => (P.passos(...a, NOMES).find(p => !p.feito) || {}).k;

test('próximo passo: na ordem, e planta de antes (já ajustada ou medida) não volta para conferir contorno', () => {
  const f = o => Object.assign({ final: '01', pavs: [4, 5] }, o), t = { finais: [f(), f({ final: '02' })] }, selo = { empreendimento: 'X', responsavel: 'Y', registro: 'Z' };
  assert.strictEqual(prox(null, {}, {}), 'dxf'); assert.strictEqual(prox(t, {}, {}), 'pavs'); assert.strictEqual(prox(Object.assign({ pavRef: 4 }, t), {}, {}), 'ref', 'pavimentos já postos à mão antes'); t.pavsOk = 1; assert.strictEqual(prox(t, {}, {}), 'ref'); t.ref = { ok: 5, total: 5 }; assert.strictEqual(prox(t, {}, {}), 'disc');
  t.disc = { gas: { pontos: [] } }; assert.strictEqual(prox(t, {}, {}), 'disc', 'falta uma instalação'); const d = P.passos(t, {}, {}, NOMES)[3]; assert.match(d.nota, /1 de 2, sem Elétrica/); assert.strictEqual(d.acao, 'IFC de Elétrica', 'o botão diz qual arquivo'); assert.match(P.passos(t, {}, {}, { ...NOMES, hidraulica: 'Hidráulica', clima: 'Climatização' })[3].nota, /, sem Elétrica, Hidráulica e Climatização$/);
  t.disc.eletrica = { pontos: [] }; assert.strictEqual(prox(t, {}, {}), 'contorno');
  t.finais[0].desenho = { areas: [[], []] }; assert.strictEqual(prox(t, {}, { 402: { medidas: {}, reg: {} } }), 'contorno'); assert.strictEqual(prox(t, {}, { 502: { medidas: { c1: 200 } } }), 'cotas');
  t.finais.forEach(g => { g.ctOk = 1; g.cotas = []; }); delete t.disc.eletrica;   // obra sem uma disciplina: com os contornos conferidos, segue
  assert.strictEqual(prox(t, { empreendimento: ' ' }, {}), 'selo'); assert.strictEqual(prox(t, selo, {}), undefined);
});

test('quadro: pavimentos de cada final, contagem por disciplina, última medida que ainda vale', () => {
  const fs = [{ final: '01', pavs: [2, 3] }, { final: '03', pavs: [3] }], u = { medidas: { a: 10 }, alturas: { p: 31 }, reg: { 'm|a': ['2026-01-02', 'ana'], 'a|p': ['2026-01-05', 'bia'], 'm|b': ['2026-01-09', 'caio'] } };
  const q = P.quadro(fs, { 301: u }, f => f.final === '01' ? ['cotas', 'gas'] : ['cotas'], (ap, f, k) => ap === '301' ? [k === 'gas' ? 0 : 3, 4] : [4, 4]);
  assert.deepStrictEqual(q.map(p => [p.pav, p.aptos.map(a => a.ap).join(), p.feitos, p.tot]), [[2, '201', 0, 8], [3, '301,303', 5, 12]]);
  assert.deepStrictEqual(q[1].aptos[0].cams, { cotas: [1, 4], gas: [4, 4] }); assert.deepStrictEqual(q[1].aptos[0].ult, ['2026-01-05', 'bia'], 'a medida apagada (b) não conta'); assert.strictEqual(q[0].aptos[0].ult, null);
});

test('pavimentos: o que se digita vale também para os finais de baixo com o mesmo valor', () => {
  const L = Array.from({ length: 12 }, () => [4, 7]); P.descer(L, 0, 0, 2); P.descer(L, 0, 1, 11); P.descer(L, 2, 0, 3); P.descer(L, 7, 1, 7);
  assert.deepStrictEqual([L[0], L[1], L[2], L[6], L[7], L[11]], [[2, 11], [2, 11], [3, 11], [3, 11], [3, 7], [3, 7]]);
  P.descer(L, 0, 1, 10); assert.deepStrictEqual(L.map(l => l[1]), [10, 10, 10, 10, 10, 10, 10, 7, 7, 7, 7, 7], 'os que já eram diferentes ficam');
});

test('arquivo trocado: diz o que fazer', () => { assert.strictEqual(P.arquivoErrado('planta.DXF', 'dxf'), ''); assert.match(P.arquivoErrado('planta.dwg', 'dxf'), /DWG.*Salvar como.*DXF/); assert.match(P.arquivoErrado('ele.rvt', 'ifc'), /RVT.*IFC/); });
