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
  assert.ok(estar.length >= 2 && estar.every(c => cm(c) < 400), 'estar medido entre paredes');
  // o número da cota fica longe do nome do cômodo (a linha foge dele quando dá; senão, o número anda ao longo dela)
  for (const c of estar) { const { p1, p2 } = C.linha(c), t = c.t || 0.5, q = [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t];
    assert.ok(Math.hypot(nome.x - q[0], nome.y - q[1]) > 0.4, 'o número da cota não fica em cima do nome'); }
  for (const c of cs) assert.ok(cm(c) >= 12 && cm(c) < 1000, 'nenhuma cota atravessa porta para o cômodo vizinho: ' + cm(c));
});

test('propor: cada pedaço da área integrada, shaft e parede com porta; as cotas que já existem ficam', () => {
  // estar (3,5 x 5) aberto para a cozinha (2,5 x 2), shaft de 30 x 20 no canto e porta no meio da parede do estar
  const L = (cat, ...pts) => ({ cat, pts }), arco = []; for (let i = 0; i <= 8; i++) arco.push([3.65 + 0.8 * Math.cos(i * Math.PI / 16), 1 + 0.8 * Math.sin(i * Math.PI / 16)]);
  const base = { bb: [-0.15, -0.15, 6.15, 5.15], linhas: [L('parede', [3.5, 1.8], [3.5, 3], [6, 3], [6, 5], [0, 5], [0, 0], [3.5, 0], [3.5, 1], [3.65, 1], [3.65, -0.15], [-0.15, -0.15], [-0.15, 5.15], [6.15, 5.15], [6.15, 2.85], [3.65, 2.85], [3.65, 1.8], [3.5, 1.8]),
    L('parede', [0, 4.8], [0.3, 4.8], [0.3, 5]), Object.assign(L('esquadria', ...arco), { peca: 1 }), Object.assign(L('esquadria', [3.65, 1], [4.45, 1]), { peca: 1 })], textos: [{ k: 'nome', t: 'ESTAR', x: 1.7, y: 1.5, h: 0.1 }, { k: 'nome', t: 'COZINHA', x: 5, y: 4.2, h: 0.1 }] };
  const P = [[-0.15, -0.15], [6.15, -0.15], [6.15, 5.15], [-0.15, 5.15]], segs = c => base.linhas.filter(l => l.cat === c).flatMap(l => l.pts.slice(1).map((q, i) => [...l.pts[i], ...q]));
  const R = B.raster(base, 0.05), roda = ja => C.propor(R, P, segs('parede'), base.textos, B.dentro, segs('esquadria'), [arco], [], ja), cs = roda(), cm = c => C.valor(c).proj, de = n => cs.filter(c => c.amb === n).map(cm).sort((a, b) => a - b);
  assert.deepStrictEqual(de('COZINHA'), [200, 250, 570, 600], 'a cozinha tem a profundidade, a parede dela e as larguras que vão até ela'); assert.deepStrictEqual(de('ESTAR'), [20, 30, 300, 350, 480, 500]);
  assert.ok(!cs.some(c => [100, 120].includes(cm(c))), 'nenhuma cota termina na porta: a parede de 300 vai de canto a canto');
  // o número sai acima da linha (à esquerda, na vertical): em 1:50 ele não encosta na parede nem em outro número
  const centro = c => { const { p1, p2 } = C.linha(c), t = c.t || 0.5, deitada = Math.abs(p2[0] - p1[0]) > Math.abs(p2[1] - p1[1]); return [p1[0] + (p2[0] - p1[0]) * t - (deitada ? 0 : 0.115), p1[1] + (p2[1] - p1[1]) * t + (deitada ? 0.115 : 0)]; }, zs = cs.map(centro);
  const daParede = q => Math.min(...segs('parede').map(([x0, y0, x1, y1]) => { const dx = x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((q[0] - x0) * dx + (q[1] - y0) * dy) / (dx * dx + dy * dy))); return Math.hypot(q[0] - x0 - dx * t, q[1] - y0 - dy * t); }));
  zs.forEach((z, i) => { assert.ok(daParede(z) > 0.05, 'número na parede: ' + cm(cs[i])); zs.slice(i + 1).forEach((y, k) => assert.ok(Math.hypot(z[0] - y[0], z[1] - y[1]) > 0.15, 'número sobre número: ' + cm(cs[i]) + ' e ' + cm(cs[i + 1 + k]))); });
  // a medida já feita (mesmas paredes, em outra altura do cômodo) continua com o id; a manual e a do gás também ficam
  const velha = C.nova([3.5, 0.4], [0, 0.4], 0), manual = C.nova([1, 0], [1, 2.2], 0, 'minha'), gas = Object.assign(C.nova([0, 1], [3.5, 1], 0), { disc: 'gas' }), j = roda([velha, manual, gas]);
  assert.strictEqual(j.length, cs.length + 2); for (const c of [velha, manual, gas]) assert.ok(j.some(k => k.id === c.id), 'a cota que já existe fica'); assert.strictEqual(j.find(c => c.id === velha.id).amb, 'ESTAR');
  // arrumar: a proposta antiga muda de lugar com o mesmo id e a mesma medida; a feita à mão e a do gás ficam onde estão
  const torta = Object.assign(C.nova([3.5, 0.03], [0, 0.03], 0), { t: 0.05 }), m0 = JSON.stringify([manual, gas]), arr = C.propor(R, P, segs('parede'), base.textos, B.dentro, segs('esquadria'), [arco], [], [torta, manual, gas], true), nv = arr.find(c => c.id === torta.id);
  assert.ok(nv && cm(nv) === 350 && nv.a[1] > 0.2, 'a cota colada na parede sai dela: ' + JSON.stringify(nv)); assert.strictEqual(JSON.stringify([manual, gas].map(c => arr.find(k => k.id === c.id))), m0);
  assert.deepStrictEqual(roda(j).map(c => c.id).sort(), j.map(c => c.id).sort(), 'propor de novo não muda nada');
});

test('dois cômodos com o mesmo nome: a cota diz qual é; o nome que não repete fica como está', () => {
  const L = (...pts) => ({ cat: 'parede', pts }), nome = (t, x) => ({ k: 'nome', t, x, y: 1.5, h: 0.1 }), base = { bb: [-0.15, -0.15, 9.15, 3.15], linhas: [L([-0.15, -0.15], [9.15, -0.15], [9.15, 3.15], [-0.15, 3.15], [-0.15, -0.15]), ...[0, 3, 6].map(x => L([x + 0.05, 0], [x + 2.95, 0], [x + 2.95, 3], [x + 0.05, 3], [x + 0.05, 0]))], textos: [nome('BANHO', 7.5), nome('ESTAR', 4.5), nome('BANHO', 1.5)] };
  const segs = base.linhas.flatMap(l => l.pts.slice(1).map((q, i) => [...l.pts[i], ...q])), cs = C.propor(B.raster(base, 0.05), [[-0.15, -0.15], [9.15, -0.15], [9.15, 3.15], [-0.15, 3.15]], segs, base.textos, B.dentro);
  assert.deepStrictEqual([...new Set(cs.map(c => c.amb))].sort(), ['BANHO 1', 'BANHO 2', 'ESTAR']); assert.ok(cs.filter(c => c.amb === 'BANHO 1').every(c => c.a[0] < 3), 'da esquerda para a direita');
});

test('arrumar: cota arrastada, movida ou criada à mão (mao) não sai do lugar; as outras saem', () => {
  const b = B.montarBase(DXFLeitor.lerDXF(G.dxf())), [f] = B.proporFinais(b), r = B.recorteFinal(b, f.poly), segs = r.linhas.filter(l => l.cat === 'parede' || l.cat === 'pilar').flatMap(l => l.segs);
  const R = B.raster(b, 0.05), roda = (ja, arrumar) => C.propor(R, f.poly, segs, b.textos, B.dentro, [], [], [], ja, arrumar), cs = roda(), copia = () => JSON.parse(JSON.stringify(cs)), lugar = c => JSON.stringify([c.a, c.b, c.off, c.t]);
  // cada uma 12 cm para o lado, como arrastando
  const arrasta = c => { const { n } = C.linha(c); c.a = c.a.map((v, i) => v + n[i] * 0.12); c.b = c.b.map((v, i) => v + n[i] * 0.12); }, sem = copia(), com = copia(); sem.forEach(arrasta); com.forEach(c => { arrasta(c); c.mao = 1; });
  const s0 = sem.map(lugar), c0 = com.map(lugar), s1 = roda(sem, true), c1 = roda(com, true);
  assert.ok(sem.some((c, i) => lugar(c) !== s0[i]), 'sem a marca, o Arrumar põe de volta'); assert.deepStrictEqual(com.map(lugar), c0, 'com a marca, nenhuma sai do lugar');
  assert.deepStrictEqual(c1.filter(c => c.mao).map(c => c.id).sort(), cs.map(c => c.id).sort(), 'os ids ficam'); assert.strictEqual(roda(com).filter(c => c.mao).map(lugar).sort().join(), c0.slice().sort().join(), 'Propor também não move');
});

test('número da cota na folha: sai de cima da parede e de outro número, e a linha não muda', () => {
  const txt = [], ls = [], pdf = new Proxy({}, { get: (o, k) => k === 'text' ? (t, x, y) => txt.push([t, x, y]) : k === 'line' ? (...a) => ls.push(a) : () => {} }), a = C.nova([0, 0], [60, 0], 0), b = C.nova([30, -40], [30, 40], 0);
  C.desenharPdf(pdf, v => v, v => v, [a, b], null, null, { paredes: [[30, -3.5, 30, -1]] }); const [x, y] = txt[0].slice(1); assert.ok(Math.abs(x - 30) > 5 && y < 0, 'fora da parede: ' + x); assert.ok(ls.some(l => l.join() === '0,0,60,0'), 'a linha fica');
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

test('nome do cômodo trocado: a cota passa a dizer o nome novo, com o mesmo id; a de instalação não muda', () => {
  const L = (...pts) => ({ cat: 'parede', pts }), nome = (t, x) => ({ k: 'nome', t, x, y: 1.5, h: 0.1 }), base = { bb: [0, 0, 6, 3], linhas: [L([0, 0], [6, 0], [6, 3], [0, 3], [0, 0]), L([3, 0], [3, 3])], textos: [] }, cs = [C.nova([0, 1], [3, 1], 0, 'BANHO 1'), C.nova([3, 1], [6, 1], 0, 'BANHO 2'), Object.assign(C.nova([3, 2], [6, 2], 0, 'BANHO 2'), { disc: 'gas' })], ids = cs.map(c => c.id);
  C.renomear(cs, B.raster(base, 0.05), [[0, 0], [6, 0], [6, 3], [0, 3]], [nome('BANHO\nSUÍTE', 1.5), nome('BANHO\nSOCIAL', 4.5)], [], B.dentro);
  assert.deepStrictEqual(cs.map(c => c.amb), ['BANHO SUÍTE', 'BANHO SOCIAL', 'BANHO 2']); assert.deepStrictEqual(cs.map(c => c.id), ids);
});
