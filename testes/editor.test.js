/* Testes do editor de linhas do As-built 2. Rodar: node --test testes/*.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert');
require('../ab2-editor.js'); const E = globalThis.AB2Editor;
// um "L": parede horizontal de (0,0) a (4,0) e vertical de (2,-1) a (2,3); uma solta de (5,1) a (6,1)
const des = () => ({ linhas: [{ id: 'h', cat: 'parede', a: [0, 0], b: [4, 0] }, { id: 'v', cat: 'parede', a: [2, -1], b: [2, 3] }, { id: 's', cat: 'parede', a: [5, 1], b: [6, 1] }], pecas: [], textos: [], cheios: [] });

test('encaixe: ponta antes de interseção, interseção antes de meio, perpendicular a partir do ponto anterior', () => {
  const d = des();
  assert.deepStrictEqual(E.encaixe(d, [3.98, 0.02], 0.1).tipo, 'ponta');
  assert.deepStrictEqual(E.encaixe(d, [2.03, 0.04], 0.1), { p: [2, 0], tipo: 'interseção', ord: 1 });
  assert.strictEqual(E.encaixe(d, [5.52, 1.03], 0.1).tipo, 'meio');
  const pp = E.encaixe(d, [3.1, 0.05], 0.15, [3, 2]); assert.strictEqual(pp.tipo, 'perpendicular'); assert.deepStrictEqual(pp.p, [3, 0]);
});

test('ponto digitado: comprimento na direção do cursor (com orto), ângulo e relativo', () => {
  assert.deepStrictEqual(E.pontoDigitado([1, 1], '250', [3, 1.4], true), [3.5, 1]);
  assert.deepStrictEqual(E.pontoDigitado([0, 0], '100<90', null), [0, 1]);
  assert.deepStrictEqual(E.pontoDigitado([1, 1], '@30;-12', null), [1.3, 0.88]);
  assert.deepStrictEqual(E.pontoDigitado([1, 1], '@30,-12', null), [1.3, 0.88]);
  assert.strictEqual(E.pontoDigitado([1, 1], 'abc', [2, 2]), null);
});

test('aparar: tira só o trecho entre cruzamentos; sem cruzamento, a linha toda', () => {
  const d = des(); E.aparar(d, 'h', [3, 0]);   // corta a parte da direita da horizontal (depois do cruzamento em x = 2)
  assert.deepStrictEqual(d.linhas.filter(l => l.a[1] === 0 && l.b[1] === 0).map(l => [l.a, l.b]), [[[0, 0], [2, 0]]]);
  E.aparar(d, 's', [5.5, 1]); assert.ok(!d.linhas.some(l => l.id === 's'));
});

test('estender até a próxima linha; comprimento em cm; mover e copiar; apagar', () => {
  const d = des(); d.linhas.push({ id: 'c', cat: 'parede', a: [0, 2], b: [1, 2] });
  assert.ok(E.estender(d, 'c', [0.9, 2])); assert.deepStrictEqual(d.linhas.find(l => l.id === 'c').b, [2, 2], 'até a vertical');
  assert.ok(E.comprimento(d, 's', 250)); assert.deepStrictEqual(d.linhas.find(l => l.id === 's').b, [7.5, 1]);
  const novos = E.mover(d, ['s'], 0, 1, true); assert.strictEqual(novos.length, 1); assert.deepStrictEqual(d.linhas.find(l => l.id === novos[0]).a, [5, 2]);
  E.mover(d, ['s'], -1, 0); assert.deepStrictEqual(d.linhas.find(l => l.id === 's').a, [4, 1]);
  assert.ok(E.apagar(d, ['s'])); assert.ok(!d.linhas.some(l => l.id === 's'));
});

test('congelar e voltar para o formato da prancha (pilar cheio continua cheio)', () => {
  const rec = { linhas: [{ cat: 'parede', segs: [[0, 0, 1, 0]] }, { cat: 'pilar', segs: [[0, 0, 0.2, 0]], fechado: true, pts: [[0, 0], [0.2, 0], [0.2, 0.2], [0, 0.2], [0, 0]] }],
    pecas: [{ fam: 'Vaso sanitário', c: [0.5, 0.5], linhas: [[[0.4, 0.4], [0.6, 0.6]]] }], textos: [{ x: 0.5, y: 0.8, h: 0.1, rot: 0, t: 'BANHO', k: 'nome' }] };
  const d = E.congelar(rec), r = E.paraRecorte(d);
  assert.strictEqual(d.linhas.length, 2); assert.strictEqual(d.cheios.length, 1); assert.ok(d.pecas[0].id && d.textos[0].id);
  assert.ok(r.linhas.some(l => l.cat === 'pilar' && l.fechado && l.pts.length === 5)); assert.deepStrictEqual(r.bb, [0, 0, 1, 0.6]);
  assert.deepStrictEqual(E.naJanela(d, [0.35, 0.35, 0.65, 0.9]).length, 2, 'a janela pega o vaso e o texto');
});

test('contorno recorta o desenho editado: o que fica fora não sai na prancha', () => {
  require('../ab2-base.js'); const B = globalThis.AB2Base, d = des();
  d.pecas.push({ id: 'p1', fam: 'Vaso sanitário', c: [9, 9], linhas: [[[8.9, 9], [9.1, 9]]] });
  const r = E.recortarDesenho(d, [[0, -0.5], [3, -0.5], [3, 1.5], [0, 1.5]], B.cortarSeg, B.dentro);
  const segs = r.linhas.flatMap(l => l.segs);
  assert.ok(segs.some(s => Math.abs(s[0]) < 1e-9 && Math.abs(s[2] - 3.08) < 1e-3), 'horizontal cortada na borda (com a folga de 8 cm)');
  assert.ok(!segs.some(s => s[0] >= 5), 'a linha solta de fora sai'); assert.strictEqual(r.pecas.length, 0, 'peça de fora sai');
});

test('limpar contorno: tira cantos repetidos e alinhados, mantém os de verdade', () => {
  const P = [[0, 0], [1, 0.005], [2, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1.01]];
  assert.deepStrictEqual(E.limparContorno(P), [[0, 0], [2, 0], [2, 2], [0, 2]]);
});

test('contorno aumentado num desenho editado: entra só o que o DXF tem na área nova', () => {
  require('../ab2-base.js'); const B = globalThis.AB2Base;
  const base = { linhas: [{ cat: 'parede', pts: [[0, 0], [4, 0]] }, { cat: 'esquadria', pts: [[0, 2.5], [4, 2.5]] }],
    pecas: [{ fam: 'Vaso sanitário', c: [1, 1], linhas: [[[0.9, 1], [1.1, 1]]] }], textos: [{ x: 2, y: 2.4, h: 0.1, rot: 0, t: 'ABA INCÊNDIO', k: 'nota' }] };
  const P0 = [[-0.5, -0.5], [4.5, -0.5], [4.5, 1.5], [-0.5, 1.5]], d = E.congelar(B.recorteFinal(Object.assign({ bb: [0, 0, 4, 2.5] }, base), P0));
  d.areas = [P0]; const paredesAntes = d.linhas.filter(l => l.cat === 'parede').length;
  E.apagar(d, d.pecas.map(p => p.id));   // o usuário apagou o vaso
  const n = E.incorporar(d, base, [[-0.5, -0.5], [4.5, -0.5], [4.5, 3], [-0.5, 3]], B.cortarSeg, B.dentro);
  assert.ok(n >= 2, 'guarda-corpo (linha) e texto da área nova entram');
  assert.ok(d.linhas.some(l => l.cat === 'esquadria' && Math.abs(l.a[1] - 2.5) < 1e-6), 'a linha da sacada entrou');
  assert.strictEqual(d.linhas.filter(l => l.cat === 'parede').length, paredesAntes, 'a parede de antes não entra de novo');
  assert.strictEqual(d.pecas.length, 0, 'o vaso apagado não volta'); assert.strictEqual(d.areas.length, 2);
  assert.strictEqual(E.incorporar(d, base, [[-0.5, -0.5], [4.5, -0.5], [4.5, 3], [-0.5, 3]], B.cortarSeg, B.dentro), 0, 'de novo: nada repetido');
});

test('selecionar na ponta comum de duas linhas: fica a que aparece (dentro do contorno), não a clara de fora', () => {
  const d = { linhas: [{ id: 'fora', a: [0, 0], b: [4, 0] }, { id: 'dentro', a: [4, 0], b: [9, 0] }], pecas: [], textos: [] };
  assert.strictEqual(E.achar(d, [4, 0.01], 0.1).id, 'fora', 'sem contorno: o empate fica com a primeira');
  assert.strictEqual(E.achar(d, [4, 0.01], 0.1, l => l.id === 'fora').id, 'dentro');
  assert.strictEqual(E.achar(d, [2, 0.01], 0.1, l => l.id === 'fora').id, 'fora', 'longe da outra, a clara ainda se seleciona');
});

test('linha mexida à mão aparece inteira, mesmo passando do contorno; a do DXF é cortada', () => {
  const P = [[0, 0], [4, 0], [4, 4], [0, 4]], B = require('../ab2-base.js') && globalThis.AB2Base;
  const d = { linhas: [{ id: 'dxf', cat: 'parede', a: [1, 1], b: [6, 1] }, { id: 'mao', cat: 'parede', a: [1, 2], b: [3, 2] }], pecas: [], textos: [] };
  assert.ok(E.comprimento(d, 'mao', 500));
  const segs = E.recortarDesenho(d, P, B.cortarSeg, B.dentro).linhas.find(l => l.cat === 'parede').segs;
  assert.ok(segs.some(s => s[2] < 4.2 && s[1] === 1), 'a do DXF para no contorno (com a folga de 8 cm)');
  assert.ok(segs.some(s => Math.abs(s[2] - 6) < 1e-9 && s[1] === 2), 'a mexida vai até 6 m');
});

test('linhas sobrepostas viram uma só; encostadas ponta com ponta e de outra categoria ficam', () => {
  const L = (id, a, b, cat) => ({ id, cat: cat || 'parede', a, b });
  const d = { linhas: [L('a', [0, 0], [4, 0]), ...Array.from({ length: 30 }, (_, i) => L('r' + i, [1, 0.001], [2, 0.001])), L('b', [5, 0], [3, 0]),   // 30 cópias dentro + uma que passa do fim (invertida)
    L('c', [5, 0], [7, 0]), L('e', [0, 0], [4, 0], 'esquadria'), L('v', [0, 1], [0, 3]), L('v2', [0, 2], [0, 4]), L('z', [9, 9], [9, 9])], pecas: [], textos: [] };
  assert.strictEqual(E.juntarSobrepostas(d), 33);
  const p = d.linhas.find(l => l.id === 'a'); assert.deepStrictEqual([p.a, p.b], [[0, 0], [5, 0]], 'a de 0 a 4 e a de 3 a 5 viram 0 a 5');
  assert.ok(d.linhas.some(l => l.id === 'c'), 'encostada na ponta (5 a 7) fica separada');
  assert.ok(d.linhas.some(l => l.id === 'e'), 'esquadria em cima da parede fica');
  const v = d.linhas.find(l => l.id === 'v'); assert.deepStrictEqual([v.a, v.b], [[0, 1], [0, 4]], 'vertical: 1 a 3 com 2 a 4 vira 1 a 4');
  assert.strictEqual(E.juntarSobrepostas(d), 0, 'de novo: nada mais a juntar');
});

test('curvar: a quina do tubo vira arco tangente aos dois trechos; trecho curto encolhe o raio', () => {
  const o = E.curvar([[0, 0], [2, 0], [2, 2]], 0.3), c = [1.7, 0.3];
  assert.deepStrictEqual(o[0], [0, 0]); assert.deepStrictEqual(o[o.length - 1], [2, 2]);
  assert.deepStrictEqual(o[1], [1.7, 0], 'o arco começa 30 cm antes da quina');
  assert.deepStrictEqual(o[o.length - 2], [2, 0.3], 'e termina 30 cm depois');
  assert.ok(o.slice(1, -1).every(q => Math.abs(Math.hypot(q[0] - c[0], q[1] - c[1]) - 0.3) < 1e-3), 'todos os pontos a 30 cm do centro');
  const k = E.curvar([[0, 0], [0.2, 0], [0.2, 2]], 0.3); assert.ok(Math.abs(k[1][0] - 0.1) < 1e-9, 'trecho de 20 cm: o arco começa na metade');
  assert.strictEqual(E.curvar([[0, 0], [1, 0], [2, 0]], 0.3).length, 3, 'reto: nada muda');
});

test('curvas do tubo: raio por quina e onde cada curva começa e termina', () => {
  const pts = [[0, 0], [2, 0], [2, 2], [4, 2]];
  const k = E.tangentes(pts, 0.3, [null, 0.5]);
  assert.deepStrictEqual(k.map(x => x.i), [1, 2]);
  assert.ok(Math.abs(k[0].T1[0] - 1.5) < 1e-9 && Math.abs(k[0].T2[1] - 0.5) < 1e-9, 'quina 1 com raio próprio de 50 cm');
  assert.ok(Math.abs(k[1].T1[1] - 1.7) < 1e-9, 'quina 2 com o raio do tubo (30 cm)');
  const o = E.curvar(pts, 0.3, 4, [null, 0.5]); assert.deepStrictEqual(o[1], [1.5, 0]);
});

test('conexões do gás: T na derivação, na quina e com o tronco em dois pedaços; quina simples e cruzamento sem ponta não são T', () => {
  const T = (id, ...pts) => ({ id, pts }), n = ts => E.conexoes(ts).tes.length;
  const k = E.conexoes([T('a', [0, 0], [5, 0]), T('b', [2, 0.001], [2, 1])]);
  assert.strictEqual(k.tes.length, 1); assert.strictEqual(k.tes[0].dirs.length, 3); assert.deepStrictEqual(k.quinas, {});
  assert.deepStrictEqual(E.conexoes([T('a', [0, 0], [2, 0], [2, 2]), T('b', [2, 0], [4, 0])]).quinas, { a: [1] }, 'T em cima da quina: ali não há curva');
  assert.strictEqual(n([T('a', [0, 0], [2, 0]), T('b', [2, 0], [4, 0]), T('c', [2, 0], [2, 1])]), 1, 'três pontas juntas: um T só');
  assert.strictEqual(E.conexoes([T('a', [0, 0], [4, 0]), T('b', [2, 0], [2, 1]), T('c', [2, 0], [2, -1])]).tes[0].dirs.length, 4, 'cruzeta');
  assert.strictEqual(n([T('a', [0, 0], [2, 0]), T('b', [2, 0], [2, 1])]), 0, 'emenda em quina');
  assert.strictEqual(n([T('a', [0, 0], [4, 0]), T('b', [2, -1], [2, 1])]), 0, 'tubos que só se cruzam');
});

test('parede de divisa: o que muda num final muda no vizinho; ajuste à mão do vizinho fica; a fachada, que só encosta, não anda', () => {
  const L = (id, a, b, x) => Object.assign({ id, cat: 'parede', a, b }, x), eu = { linhas: [L('d', [5, 0], [5, 4]), L('f', [0, 4], [5, 4])] };
  const viz = () => ({ linhas: [L('v1', [5, 4], [5, 1]), L('v2', [4.8, 4], [9, 4]), L('v3', [5, 0], [5, 1])] }), r = E.retratar(eu);
  eu.linhas[0].a = [5.1, 0]; eu.linhas[0].b = [5.1, 4]; eu.linhas[1].a = [0, 4.1]; eu.linhas[1].b = [5, 4.1];
  const v = viz(); assert.deepStrictEqual(E.refletir(r, eu, v), { n: 2, conflitos: 0 }); assert.deepStrictEqual(v.linhas.map(l => [l.a, l.b]), [[[5.1, 4], [5.1, 1]], [[4.8, 4], [9, 4]], [[5.1, 0], [5.1, 1]]]);
  const w = viz(); w.linhas[0].livre = 1; assert.deepStrictEqual(E.refletir(r, eu, w), { n: 1, conflitos: 1 }); assert.deepStrictEqual(w.linhas[0].a, [5, 4], 'o ajuste do vizinho ficou');
  const e2 = { linhas: [L('d', [5, 0], [5, 3.5])] }, v2 = viz(); E.refletir(E.retratar({ linhas: [L('d', [5, 0], [5, 4])] }), e2, v2); assert.deepStrictEqual(v2.linhas[0].a, [5, 3.5], 'ponta encurtada: a mesma ponta anda');
});

test('ajuste de um pavimento: guarda só o que difere e não muda o desenho de todos', () => {
  const d = des(), n = E.comAjuste(d, null); n.linhas[0].b = [3, 0]; n.linhas.splice(2, 1); n.linhas.push({ id: 'x', cat: 'parede', a: [0, 1], b: [1, 1] });
  const dif = E.ajusteDe(d, n); assert.deepStrictEqual(dif.tira.sort(), ['h', 's']); assert.strictEqual(dif.poe.linhas.length, 2); assert.deepStrictEqual(d.linhas[0].b, [4, 0]);
  const o = l => l.slice().sort((a, b) => a.id < b.id ? -1 : 1); assert.deepStrictEqual(o(E.comAjuste(d, dif).linhas), o(n.linhas)); assert.strictEqual(E.ajusteDe(d, E.comAjuste(d, null)), null, 'igual: nada a guardar');
});

test('pilar do pavimento: troca o contorno e o preenchimento; pilar que alguém tirou não volta', () => {
  const q = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]], P = q(1, 1, 1.2, 1.6), d = des(); d.cheios = [{ id: 'c', pts: P }]; P.slice(1).forEach((v, i) => d.linhas.push({ id: 'k' + i, cat: 'pilar', a: P[i], b: v }));
  const o = E.trocarPilares(d, [{ de: [1, 1, 1.2, 1.6], para: [1, 0.7, 1.2, 1.6] }], p => p), pil = o.linhas.filter(l => l.cat === 'pilar'); assert.strictEqual(pil.length, 4); assert.strictEqual(Math.min(...pil.map(l => l.a[1])), 0.7); assert.strictEqual(o.cheios.length, 1); assert.strictEqual(d.cheios[0].pts[0][1], 1);
  d.cheios = []; assert.strictEqual(E.trocarPilares(d, [{ de: [1, 1, 1.2, 1.6], para: [1, 0.7, 1.2, 1.6] }], p => p).cheios.length, 0);
});

test('encaixe: em cima da parede, o meio de uma linha do forro ao lado não puxa; o meio da própria parede sim', () => {
  const d = { linhas: [{ id: 'p', cat: 'parede', a: [0, 0], b: [0, 4] }, { id: 'f', cat: 'forro', a: [0.2, 0], b: [0.2, 2.6] }], pecas: [], textos: [] };
  const e = E.encaixe(d, [0.02, 1.3], 0.25); assert.ok(Math.abs(e.p[0]) < 1e-9, 'foi para ' + e.p); assert.strictEqual(E.encaixe(d, [0.02, 1.95], 0.25).tipo, 'meio');
  assert.deepStrictEqual(E.encaixe(d, [0.19, 1.3], 0.15).p, [0.2, 1.3], 'com o cursor na linha do forro, ela puxa');
});
