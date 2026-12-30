const test = require('node:test'), assert = require('node:assert'), C = require('../material-contas.js');
const finalDe = u => (String(u).match(/(\d{2})$/) || [])[1] || null;
const pr = { id: 'P', nome: 'Porcelanato', larg_cm: 60, comp_cm: 60, pecas_cx: 6 }, pr2 = { id: 'R', nome: 'Revestimento', larg_cm: 10, comp_cm: 30, pecas_cx: 34 };
const est = (id, final, amb, extra) => Object.assign({ id, local: 'apto', final, ambiente: amb, qtd: 9, perda: 10, produto: 'P', ordem: 1, partes: [{ parte: 'Piso', tipo: 'area', medida: 2.23 }, { parte: 'Parede', tipo: 'area', medida: 14.4 }] }, extra);
const uns = [2, 3, 4, 5, 6, 7, 8, 9, 10].map(p => p + '05');
let n = 0; const uuid = () => 'n' + (++n);

test('previsto: total igual ao de sempre e a perda repartida entre piso e parede', () => {
  const e = est('a', '05', 'Banheiro'); assert.equal(C.baseEst(e, pr), 7 + 40); assert.equal(C.totalEst(e, pr), 52);
  assert.deepEqual(C.etapasDe(e, pr), { tot: 52, piso: 8, parede: 44 }); assert.equal(C.limCx(52, 6), 54);
  assert.match(C.contaTxt(e, pr).join('\n'), /52 peças em caixas de 6 = 9 caixas/);
});
test('quantitativos: um apartamento diferente vira linha própria; se todos mudam, muda o final', () => {
  const E = [est('a', '05', 'Cozinha, parede', { produto: 'R', partes: [{ parte: 'Parede', tipo: 'area', medida: 4.35 }] })], s = o => Object.assign({ produto: 'R', perda: 10, partes: E[0].partes }, o);
  let r = C.aplicarMudancas(E, uns, new Map([['505|Cozinha, parede', s({ perda: 12 })]]), finalDe, uuid);
  assert.equal(r.grava.length, 2); const so = r.grava.find(x => x.local === 'unidade'), base = r.grava.find(x => x.local === 'apto');
  assert.equal(so.final, '505'); assert.equal(so.perda, 12); assert.equal(so.qtd, 1); assert.equal(base.qtd, 8); assert.equal(base.perda, 10);
  const E2 = [base, so]; assert.deepEqual(C.ambientesDe(E2, '505', finalDe).map(x => x.perda), [12]); assert.deepEqual(C.ambientesDe(E2, '605', finalDe).map(x => x.perda), [10]);
  // agora todos com 12%: volta a ser uma linha só, com as 9 repetições
  r = C.aplicarMudancas(E2, uns, new Map(uns.map(u => [u + '|Cozinha, parede', s({ perda: 12 })])), finalDe, uuid);
  assert.deepEqual(r.apaga, [so.id]); assert.equal(r.grava.length, 1); assert.equal(r.grava[0].perda, 12); assert.equal(r.grava[0].qtd, 9);
  assert.deepEqual(C.aplicarMudancas(E, uns, new Map([['505|Cozinha, parede', s({})]]), finalDe, uuid), { grava: [], apaga: [] });
});
test('acima do previsto: 1 caixa sai, o resto pede', () => {
  assert.deepEqual(C.repartir(5 * 6, 3 * 6, 6), { sai: 24, pede: 6, acima: 6 }); assert.deepEqual(C.repartir(18, 16, 6), { sai: 18, pede: 0, acima: 0 });
  assert.deepEqual(C.repartir(30, 18, 6, { livre: true }), { sai: 30, pede: 0, acima: 12 }); assert.deepEqual(C.repartir(12, 0, 6, { autorizado: 12 }), { sai: 12, pede: 0, acima: 12 });
  assert.deepEqual(C.repartir(6, 0, 6, { resta: 0 }), { sai: 0, pede: 6, acima: 0 });   // a caixa a mais já tinha saído
});
test('relatório: período, categoria, estoque de hoje e as três abas', () => {
  const D = { MAT: [{ id: 'l', nome: 'Luva', codigo: 'M0001', unidade: 'par', categoria: 'EPI' }, { id: 't', nome: 'Tinta', codigo: 'M0002', unidade: 'lata', categoria: 'Pintura' }], PROD: [pr], PAL: [{ id: 'pl', produto: 'P', serie: '1', caixas: 40, recebido_em: '2026-10-01T12:00:00' }],
    MOV: [{ material: 'l', tipo: 'entrada', qtd: 100, em: '2026-10-01T12:00:00' }, { material: 'l', tipo: 'saida', qtd: 90, em: '2026-11-10T09:00:00', pessoa_nome: 'Ana', empresa: 'Gesso Sul', por: 'x@t' }, { material: 'l', tipo: 'devolucao', qtd: 5, em: '2026-11-11T09:00:00', empresa: 'Gesso Sul' }, { material: 't', tipo: 'saida', qtd: 1, em: '2026-11-11T09:00:00' }],
    CMOV: [{ pallet: 'pl', tipo: 'entrega', pecas: 15, em: '2026-11-12T09:00:00', unidade: '505', ambiente: 'Banheiro', etapa: 'piso', funcionario_nome: 'Beto', motivo: 'Quebra no corte' }], empresaDe: m => m.empresa || '', empresaCer: () => 'Revest D' };
  let R = C.relatorio(D, '2026-11-01', '2026-11-30', 'EPI'); assert.equal(R.itens.length, 1); const x = R.itens[0];
  assert.deepEqual([x.entrou, x.saiu, x.devolvido, x.liquido, x.estoque, x.acaba], [0, 90, 5, 85, 15, 5]); assert.deepEqual(R.empresas.map(e => [e.nome, e.qtd]), [['Gesso Sul', 85]]);
  R = C.relatorio(D, '2026-11-01', '2026-11-30', ''); assert.equal(R.itens.find(i => i.cat === 'Cerâmica').saiu, 2.5); assert.equal(R.itens.find(i => i.cat === 'Cerâmica').estoque, 37.5);
  const A = C.abas(R, e => e || ''); assert.deepEqual(A.map(a => a.nome), ['Por item', 'Por empresa', 'Cada retirada']); assert.equal(A[2].linhas.length, 5); assert.ok(A.every(a => a.linhas.every(l => l.length === a.larg.length)));
});
test('números do Brasil: milhar, vírgula, ponto do teclado e por extenso', () => {
  for (const [t, v] of [['1.000', 1000], ['1.250,5', 1250.5], ['1,5', 1.5], ['2.5', 2.5], ['0.500', 0.5], ['1,000', 1], ['10,05', 10.05], ['abc', null], ['1.2.3', null], ['', null], [2.125, 2.125]]) assert.equal(C.num(t), v, String(t));
  assert.equal(C.extenso(1000), 'mil'); assert.equal(C.extenso(2350), 'dois mil trezentos e cinquenta'); assert.equal(C.extenso(1.05), 'um vírgula zero cinco'); assert.equal(C.extenso(100), 'cem');
  assert.equal(C.lido('12', 'kg'), ''); assert.equal(C.lido('1.000', 'kg'), 'Entendi: 1.000 kg (mil)'); assert.match(C.lido('1.2.3', 'kg'), /Não entendi/);
});
test('relatório: a mesma empresa escrita de dois jeitos é uma só; nada previsto não vira -0', () => {
  const m = (id, e) => ({ id, material: 'l', tipo: 'saida', qtd: 1, em: '2026-08-10T12:00:00', e }), D = { MAT: [{ id: 'l', nome: 'Luva', unidade: 'par' }], MOV: [m(1, 'Gesso Sul'), m(2, 'GESSO  SUL '), m(3, '')], empresaDe: x => x.e, empresaCer: () => '' };
  assert.deepEqual(C.relatorio(D, '2026-08-01', '2026-08-31', '').empresas.map(e => [e.nome, e.qtd]), [['Gesso Sul', 2], ['Sem empresa', 1]]);
  assert.ok(Object.is(C.totalEst({ partes: [], perda: 10 }, pr), 0));
});
test('outro lugar: reconhece o ambiente previsto e deixa passar o que não é', () => {
  const l = ['Cozinha, parede', 'Banheiro social'];
  for (const [t, r] of [['Cozinha', [l[0]]], ['parede da cozinha', [l[0]]], ['BANHEIRO', [l[1]]], ['Banheiro suíte', []], ['Depósito', []], ['Sacada, parede', []]]) assert.deepEqual(C.lugarPrevisto(t, l), r, t);
});
