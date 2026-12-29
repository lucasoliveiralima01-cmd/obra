/* Contas que ficam dentro das páginas: número digitado, resultados do concreto e cura da fachada. Rodar: node --test testes/*.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const pag = n => fs.readFileSync(path.join(__dirname, '..', n), 'utf8');
// trecho da página entre dois marcos, com o que ele precisa por fora
const tirar = (html, de, ate, volta, fora = {}) => { const i = html.indexOf(de), j = html.indexOf(ate, i); assert.ok(i >= 0 && j > i, 'não achei ' + de); return new Function(...Object.keys(fora), html.slice(i, j) + ';return ' + volta)(...Object.values(fora)); };

test('almoxarifado: "1.000" é mil, "2,5" é dois e meio', () => {
  const num = tirar(pag('almoxarifado-motor.js'), 'const num = v =>', '\n', 'num');
  for (const [t, v] of [['1.000', 1000], ['1.250,5', 1250.5], ['2,5', 2.5], ['2.5', 2.5], ['', null], ['abc', null], [7, 7]]) assert.strictEqual(num(t), v, String(t));
});

const conc = pag('concretagem-motor.js'), AGES = ['7', '28', '63'];
test('concreto: sem fck nunca aprova', () => {
  const st = tirar(conc, 'function ageState(', 'function truckStatus(', 'ageState', { addDays: () => '2026-01-29', today: () => '2026-02-10' });
  const cam = (fck, r) => ({ data: '2026-01-01', fck, cps: { 28: { on: true, n: 2, r } } });
  assert.deepStrictEqual([[30, [12]], [30, [31]], [null, [12]], ['', [50]], [0, [50]], [null, []]].map(([f, r]) => st({}, cam(f, r), '28').st), ['bad', 'ok', 'semfck', 'semfck', 'semfck', 'pend']);
});

test('concreto: a planilha de volta não apaga o terceiro corpo de prova', () => {
  const numBR = v => v == null || v === '' ? null : +String(v).trim().replace(',', '.'), M = tirar(conc, 'const outrosRes=', '\nasync function exportExcelBasic', '{ outrosRes, lerOutros, juntarCps }', { AGES, numBR });
  const velho = { 7: { on: true, n: 2, r: [20, 21] }, 28: { on: true, n: 3, r: [25, 28, 31.5] } };
  assert.strictEqual(M.outrosRes({ cps: velho }), '28 dias: 31,5'); assert.deepStrictEqual(M.lerOutros('28 dias: 31,5 / 33; 63 dias: 40'), { 28: [31.5, 33], 63: [40] });
  const vazio = { on: false, n: 2, r: [] };
  const j = M.juntarCps(velho, { 7: { on: true, n: 3, r: [22, 21] }, 28: { on: true, n: 2, r: [25, 28] }, 63: vazio });   // planilha antiga, sem a coluna dos outros
  assert.deepStrictEqual([j[7], j[28]], [{ on: true, n: 2, r: [22, 21] }, { on: true, n: 3, r: [25, 28, 31.5] }], 'corrige o que mudou e mantém o que a planilha não trouxe');
  assert.deepStrictEqual(M.juntarCps(velho, { 7: vazio, 28: vazio, 63: vazio })[28].r, [25, 28, 31.5]);
});

test('fachada: mudar a cura vale para as próximas aplicações', () => {
  const cam = { id: 'c', cura: 2, curas: [{ ate: '2026-11-10T00:00:00Z', cura: 21 }, { ate: '2026-12-01T00:00:00Z', cura: 14 }] };
  const cura = tirar(pag('fachadas-motor.js'), 'const curaDe =', '\nconst libera', 'curaApl', { camById: () => cam });
  assert.deepStrictEqual(['2026-11-01', '2026-11-20', '2026-12-05', undefined].map(criado => cura({ camada: 'c', criado })), [21, 14, 2, 21]);
});
