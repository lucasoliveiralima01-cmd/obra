/* Testes das cotas dos cômodos (As-built 2). Rodar: node --test testes/*.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert');
require('../dxf-leitor.js'); require('../ab2-base.js'); require('../ab2-cotas.js'); require('../ab2-editor.js');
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
  const R = B.raster(base, 0.05), sh = { shafts: B.shafts(base) }, roda = ja => C.propor(R, P, segs('parede'), base.textos, B.dentro, segs('esquadria'), [arco], [], ja, false, sh), cs = roda(), cm = c => C.valor(c).proj, de = n => cs.filter(c => c.amb === n).map(cm).sort((a, b) => a - b);
  assert.deepStrictEqual(de('COZINHA'), [200, 600], 'a cozinha tem a profundidade e a largura que vai até ela'); assert.deepStrictEqual(de('ESTAR'), [20, 30, 350, 500]); assert.deepStrictEqual(cs.filter(c => c.g === 's').map(cm).sort(), [20, 30], 'só o shaft leva a marca de shaft'); assert.ok(cs.every(c => c.g));
  assert.ok(!cs.some(c => [100, 120].includes(cm(c))), 'nenhuma cota termina na porta: a parede de 300 vai de canto a canto');
  // o número sai acima da linha (à esquerda, na vertical): em 1:50 ele não encosta na parede nem em outro número
  const centro = c => { const { p1, p2 } = C.linha(c), t = c.t || 0.5, deitada = Math.abs(p2[0] - p1[0]) > Math.abs(p2[1] - p1[1]); return [p1[0] + (p2[0] - p1[0]) * t - (deitada ? 0 : 0.115), p1[1] + (p2[1] - p1[1]) * t + (deitada ? 0.115 : 0)]; }, zs = cs.map(centro);
  const daParede = q => Math.min(...segs('parede').map(([x0, y0, x1, y1]) => { const dx = x1 - x0, dy = y1 - y0, t = Math.max(0, Math.min(1, ((q[0] - x0) * dx + (q[1] - y0) * dy) / (dx * dx + dy * dy))); return Math.hypot(q[0] - x0 - dx * t, q[1] - y0 - dy * t); }));
  zs.forEach((z, i) => { assert.ok(daParede(z) > 0.05, 'número na parede: ' + cm(cs[i])); zs.slice(i + 1).forEach((y, k) => assert.ok(Math.hypot(z[0] - y[0], z[1] - y[1]) > 0.15, 'número sobre número: ' + cm(cs[i]) + ' e ' + cm(cs[i + 1 + k]))); });
  // a medida já feita (mesmas paredes, em outra altura do cômodo) continua com o id; a manual e a do gás também ficam
  const velha = C.nova([3.5, 0.4], [0, 0.4], 0), manual = C.nova([1, 0], [1, 2.2], 0, 'minha'), gas = Object.assign(C.nova([0, 1], [3.5, 1], 0), { disc: 'gas' }), j = roda([velha, manual, gas]);
  assert.strictEqual(j.length, cs.length + 2); for (const c of [velha, manual, gas]) assert.ok(j.some(k => k.id === c.id), 'a cota que já existe fica'); assert.strictEqual(j.find(c => c.id === velha.id).amb, 'ESTAR');
  // arrumar: a proposta antiga muda de lugar com o mesmo id e a mesma medida; a feita à mão e a do gás ficam onde estão
  const torta = Object.assign(C.nova([3.5, 0.03], [0, 0.03], 0), { t: 0.05 }), m0 = JSON.stringify([manual, gas]), arr = C.propor(R, P, segs('parede'), base.textos, B.dentro, segs('esquadria'), [arco], [], [torta, manual, gas], true, sh), nv = arr.find(c => c.id === torta.id);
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

test('Principais e Completa: shaft só na completa; com medida, à mão ou sem marca sai nas duas', () => {
  const c = (g, mais) => Object.assign(C.nova([0, 0], [1, 0], 0), g ? { g } : {}, mais), p = c('p'), s = c('s'), m = c('s'), mao = c('s', { mao: 1 }), sem = c(), velha = c(), med = { [m.id]: 98 }, cl = new Map([[velha.id, 'x']]), l = [p, s, m, mao, sem, velha];
  assert.deepStrictEqual(l.map(k => C.sai(k, false, med, cl)), [true, true, true, true, true, false]); assert.deepStrictEqual(l.map(k => C.sai(k, true, med, cl)), [true, false, true, true, true, false]);
  assert.ok(C.sai(velha, true, { [velha.id]: 0 }, cl), 'medida 0 também é medida');
});

test('propor: nada dentro da parede dupla, pilar não é cotado; o Arrumar tira as antigas e guarda as com medida', () => {
  // quarto de 4 x 3 com a parede de cima dupla (vão de 45 cm sem porta) e um pilar saliente de 60 x 20
  const L = (cat, ...pts) => ({ cat, pts }), sala = [[0, 0], [4, 0], [4, 3], [2.6, 3], [2.6, 2.8], [2, 2.8], [2, 3], [0, 3], [0, 0]], base = { bb: [-0.15, -0.15, 4.15, 3.75], linhas: [L('parede', ...sala), L('parede', [0, 3.15], [4, 3.15], [4, 3.6], [0, 3.6], [0, 3.15]), L('parede', [-0.15, -0.15], [4.15, -0.15], [4.15, 3.75], [-0.15, 3.75], [-0.15, -0.15]), Object.assign(L('pilar', [2.02, 2.82], [2.58, 2.82], [2.58, 3.13], [2.02, 3.13], [2.02, 2.82]), { fechado: true })], textos: [{ k: 'nome', t: 'SALA', x: 1.2, y: 1.2, h: 0.1 }] };
  const segs = base.linhas.flatMap(l => l.pts.slice(1).map((q, i) => [...l.pts[i], ...q])), R = B.raster(base, 0.05), P = [[-0.15, -0.15], [4.15, -0.15], [4.15, 3.75], [-0.15, 3.75]], roda = (ja, arr, medidas) => C.propor(R, P, segs, base.textos, B.dentro, [], [], [], ja, arr, { shafts: B.shafts(base), medidas }), cm = c => C.valor(c).proj;
  assert.deepStrictEqual(roda().map(cm).sort(), [300, 400]);
  const vao = C.nova([1, 3.15], [1, 3.6], 0), pilar = C.nova([2, 2.8], [2.6, 2.8], -0.2), vao2 = C.nova([3, 3.15], [3, 3.6], 0), arr = roda([vao, pilar], true, new Set([pilar.id]));
  assert.ok(!arr.includes(vao) && arr.includes(pilar), 'sai a do vão; a do pilar tem medida e fica'); assert.strictEqual(arr.length, 3); assert.ok(roda([vao2]).includes(vao2), 'Propor não tira nada');
});

test('meio centímetro arredonda igual, mesmo com o ruído das coordenadas', () => {
  for (const L of [5.365, 5.36495, 5.36505]) assert.strictEqual(C.valor(C.nova([0, 0], [L, 0], 0)).proj, 537); assert.strictEqual(C.valor(C.nova([0, 0], [5.364, 0], 0)).proj, 536);
});

test('parede movida: a ponta da cota vai com a face, com o mesmo id; Arrumar em planta antiga troca a velha, sem dobrar', () => {
  // dois quartos de 3 x 3 e uma parede de 10 cm entre eles, em x = 3
  const E = globalThis.AB2Editor, seg = (id, ...v) => ({ id, cat: 'parede', a: [v[0], v[1]], b: [v[2], v[3]] }), d = { ger: 1, linhas: [seg('e', 0, 0, 0, 3), seg('f1', 3, 0, 3, 3), seg('f2', 3.1, 0, 3.1, 3), seg('dd', 6.1, 0, 6.1, 3), seg('b1', 0, 0, 3, 0), seg('b2', 3.1, 0, 6.1, 0), seg('c1', 0, 3, 3, 3), seg('c2', 3.1, 3, 6.1, 3)], pecas: [], textos: [], cheios: [] };
  const esq = C.nova([0, 1], [3, 1], 0), dir = C.nova([6.1, 1], [3.1, 1], 0), alta = C.nova([1, 0], [1, 3], 0), cm = c => C.valor(c).proj, cs = [esq, dir, alta], velhas = JSON.parse(JSON.stringify(cs)), antes = E.retratar(d);
  E.mover(d, ['f1', 'f2'], 0.1, 0); const r = C.acompanhar(antes, d, cs);
  assert.deepStrictEqual(cs.map(cm), [310, 290, 300]); assert.deepStrictEqual(cs.map(c => c.id), velhas.map(c => c.id)); assert.strictEqual(r.n, 2); assert.strictEqual(r.duvida.length, 0);
  assert.strictEqual(C.valor(esq, { medidas: { [esq.id]: 309 } }).real, 309, 'a medida feita continua'); assert.strictEqual(C.soltas(d, cs).length, 0);
  // chapa do shaft (as duas pontas na mesma face) anda para o lado; linha partida em que só um pedaço andou: dúvida, não chuta
  const s = { ger: 1, pecas: [], textos: [], linhas: [seg('x', 0, 0, 1, 0), seg('y', 1, 0, 1, 2), seg('y2', 1, 2, 1, 4)] }, sh = C.nova([0, 0], [1, 0], 0.25), z = C.nova([0, 2], [1, 2], 0), as = E.retratar(s); E.mover(s, ['x'], 0, 0.05); E.mover(s, ['y'], 0.2, 0);
  const q = C.acompanhar(as, s, [sh, z]); assert.deepStrictEqual([sh.a, sh.b], [[0, 0.05], [1.2, 0.05]]); assert.deepStrictEqual(q.duvida, [z]);
  // planta gravada antes disso: as cotas ficaram nas faces velhas
  const base = { bb: [-0.1, -0.1, 6.2, 3.1], linhas: d.linhas.map(l => ({ cat: 'parede', pts: [l.a, l.b] })).concat({ cat: 'parede', pts: [[-0.1, -0.1], [6.2, -0.1], [6.2, 3.1], [-0.1, 3.1], [-0.1, -0.1]] }), textos: [{ k: 'nome', t: 'SUÍTE', x: 1.5, y: 1.5, h: 0.1 }, { k: 'nome', t: 'ESTAR', x: 4.6, y: 1.5, h: 0.1 }] }, segs = base.linhas.flatMap(l => l.pts.slice(1).map((v, i) => [...l.pts[i], ...v]));
  const roda = (ja, arr) => C.propor(B.raster(base, 0.05), [[-0.1, -0.1], [6.2, -0.1], [6.2, 3.1], [-0.1, 3.1]], segs, base.textos, B.dentro, [], [], [], ja, arr, { medidas: new Set([velhas[0].id]) }), nv = roda(JSON.parse(JSON.stringify(velhas)), true);
  assert.deepStrictEqual(nv.map(cm).sort(), [290, 300, 300, 310]); assert.deepStrictEqual(velhas.map(v => cm(nv.find(c => c.id === v.id))), [310, 290, 300], 'a mesma cota (e a medida dela) na face nova');
  assert.strictEqual(roda(JSON.parse(JSON.stringify(velhas))).length, 4, 'Propor também não dobra');
});

test('shaft sai do desenho atual: parede fina movida 12 cm não vira shaft pelo miolo antigo; o shaft movido continua sendo', () => {
  // cômodo de 5 x 3 com um banho à direita (parede de 10 cm em x = 3) e um shaft de 30 x 20 no canto
  const base = d => ({ bb: [-0.15, -0.15, 5.15, 3.15], linhas: [[[-0.15, -0.15], [5.15, -0.15], [5.15, 3.15], [-0.15, 3.15], [-0.15, -0.15]], [[0, 0], [3 + d, 0], [3 + d, 1.3], [3.1 + d, 1.3], [3.1 + d, 0], [5, 0], [5, 3], [0, 3], [0, 0]], [[3 + d, 0], [3.1 + d, 0]], [[0, 2.8], [0.3, 2.8], [0.3, 3]], [[0, 2.85], [0.25, 2.85], [0.25, 3]]].map(pts => ({ cat: 'parede', pts })), textos: [{ k: 'nome', t: 'STUDIO', x: 1.5, y: 1.5, h: 0.1 }] });
  const P = [[-0.15, -0.15], [5.15, -0.15], [5.15, 3.15], [-0.15, 3.15]], b0 = base(0), R = B.raster(b0, 0.05), rec = b => ({ bb: b.bb, linhas: [{ cat: 'parede', segs: b.linhas.flatMap(l => l.pts.slice(1).map((q, i) => [...l.pts[i], ...q])) }] });
  const s = (d, shafts) => C.propor(R, P, rec(base(d)).linhas[0].segs, b0.textos, B.dentro, [], [], [], [], false, { shafts }).filter(c => c.g === 's').map(c => C.valor(c).proj).sort();
  assert.deepStrictEqual(s(0, B.shaftsDe(rec(b0))), s(0, B.shafts(b0)), 'sem mexer, os mesmos da planta');
  assert.ok(s(0, B.shaftsDe(rec(b0))).length, 'o shaft do canto é achado');
  for (const d of [-0.12, -0.09, -0.06, 0.12]) assert.deepStrictEqual(s(d, B.shaftsDe(rec(base(d)))), s(0, B.shafts(b0)), 'parede movida ' + d);
  // a parede do canto (x = 0) sai 10 cm e a do shaft não estica: o shaft continua com as duas cotas
  const solta = base(0); solta.linhas = [...[[[0, 0], [0, 3]], [[0, 0], [3, 0], [3, 1.3], [3.1, 1.3], [3.1, 0], [5, 0], [5, 3], [0, 3]], [[0.1, 2.8], [0.3, 2.8], [0.3, 3]], [[0.1, 2.85], [0.25, 2.85], [0.25, 3]]].map(pts => ({ cat: 'parede', pts }))];
  assert.strictEqual(B.shaftsDe(rec(solta)).bb.size, 1, 'ponta solta de 10 cm conta como encostada');
  assert.ok([-0.12, -0.09, -0.06].some(d => s(d, B.shafts(b0)).includes(130)), 'com os shafts da planta importada a parede de 130 entrava como shaft');
});
