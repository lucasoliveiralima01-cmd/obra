/* Testes das disciplinas do As-built 2 (encaixe pelos pilares, importação dos pontos). Rodar: node --test testes/*.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert');
require('../dxf-leitor.js'); require('../ab2-base.js'); require('../asbuilt-prancha.js'); require('../ab2-disc.js');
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
    { id: 'a', k: 'tomada', x: 5.06, y: 5.2, z0: 0.24, z1: 0.36, circ: ['3', '<não nomeado>'] },
    { id: 'b', k: 'luz', x: 2, y: 4.5, z0: 2.6, z1: 2.7 },
    { id: 'c', k: 'tomada', x: 5.06, y: 5.2, z0: 1, z1: 1.1, apto: '01' } ] };
  const [a, l, c] = D.importar(r, [1, 0, 0, 1, 0, 0], b, R, fs, B.dentro);
  assert.ok(B.dentro(5.06, 5.2, f1.poly) && B.dentro(5.06, 5.2, f2.poly), 'o ponto está nos dois contornos');
  assert.strictEqual(a.h, 30); assert.deepStrictEqual(a.dir.map(v => v + 0), [1, 0]); assert.strictEqual(a.final, f2.final); assert.strictEqual(a.circ, '3');
  assert.strictEqual(l.h, null, 'ponto de luz: sem altura'); assert.strictEqual(l.final, f1.final);
  assert.strictEqual(c.final, '01', 'o quadro (rede) manda');
});

test('altura: medida diferente do projeto', () => {
  const p = { id: 'x', h: 30 };
  assert.deepStrictEqual(D.altura(p, { alturas: { x: 33 } }), { proj: 30, real: 33, mudou: true });
  assert.strictEqual(D.altura(p, null).mudou, false);
});

test('alturas no contrapiso: sai a folga das caixas da elétrica, entra o revestimento; rodar de novo não muda; da laje desconta o contrapiso', () => {
  const pts = hs => hs.map((h, i) => ({ id: 'p' + i, h })), t = { disc: { eletrica: { pontos: pts([27, 27, 67, 107, 107, 147, 28, 150, null]) }, gas: { pontos: pts([48, 13]) } } }, hs = k => t.disc[k].pontos.map(p => p.h);
  D.acertarAlturas(t); D.acertarAlturas(t);
  assert.deepStrictEqual(t.disc.eletrica.pontos.map(p => p.hp), [30, 30, 70, 110, 110, 150, 30, 150, null], 'a altura escrita no projeto');
  assert.deepStrictEqual(hs('eletrica'), [31, 31, 71, 111, 111, 151, 31, 151, null]); assert.deepStrictEqual(hs('gas'), [49, 14]);
  t.disc.eletrica.piso = 'laje'; D.acertarAlturas(t); assert.strictEqual(hs('eletrica')[0], 24);
  t.disc.eletrica.pontos = pts([27, 27, 107]); D.acertarAlturas(t); assert.deepStrictEqual(hs('eletrica'), [24, 24, 104], 'IFC importado de novo: fica a escolha de onde o projeto conta');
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

test('climatização: peças do pavimento pelo nome; caixa polar não vira evaporadora; tubos ficam de fora', () => {
  const el = (name, bb) => ({ gid: name.slice(0, 6) + bb[0], name, bb });
  const dis = { origin: [0, 0, 0], elements: [
    el('B2P-EVAPORADORA HI-WALL INVERTER:18.000Btu/h:1', [0.34, 0.78, 21.35, 0.65, 1.83, 21.64]),
    el('B2P-CAIXA POLAR EVAPORADORAS:CPP 005:2', [0.34, 0.78, 21.33, 0.40, 1.17, 21.5]),
    el('B2P-ESPERA PARA DRENO:B2P-ESPERA PARA DRENO:3', [0.4, 0.9, 21.4, 0.45, 0.95, 21.45]),
    el('B2P-UNIDADE CONDENSADORA INVERTER QUENTE E FRIO:18.000Btu/h:4', [0.2, -0.7, 19.15, 1.1, -0.3, 19.8]),
    el('Tubo de cobre:1/4:5', [0, 0, 19.5, 1, 0.01, 19.51]),
    el('B2P-EVAPORADORA HI-WALL INVERTER:9.000Btu/h:6', [5, 5, 24.2, 5.3, 5.8, 24.5]) ] };   // 5º pavimento
  const L = [{ num: '4', nome: '4º Pavimento', elev: 19.15 }, { num: '5', nome: '5º Pavimento', elev: 22 }];
  const r = D.climaDoNivel(dis, L, '4');
  assert.deepStrictEqual(r.pontos.map(p => p.k), ['evaporadora', 'caixa-polar', 'dreno', 'condensadora']);
  const ev = r.pontos[0]; assert.strictEqual(ev.L, 1.05); assert.strictEqual(ev.P, 0.31); assert.strictEqual(r.nivel.elev, 19.15);
  assert.strictEqual(D.climaDoNivel(dis, L, '9'), null);
});

// IFC de mentira com tubos, conexões e portas, só com o que AB2Disc.cadeias usa. pecas: [{ id, tipo, nome, portas: [[x, y, z]…], d, serv }]; liga: [[peça, porta, peça, porta]…]
function ifcTubos(pecas, liga, elementos) {
  const ent = new Map(), por = {}, M = {}; let n = 10000; const add = (id, type, a) => { ent.set(id, { type, a }); (por[type] = por[type] || []).push(id); return id; }, P = {}, sist = {};
  for (const p of pecas) { add(p.id, p.tipo, [null, null, p.nome]); P[p.id] = p.portas.map(x => { const lp = n++, q = n++; M[lp] = x; add(q, 'IFCDISTRIBUTIONPORT', [null, null, null, null, null, { r: lp }]); add(n++, 'IFCRELCONNECTSPORTTOELEMENT', [null, null, null, null, { r: q }, { r: p.id }]); return q; }); if (p.serv) (sist[p.serv] = sist[p.serv] || []).push({ r: p.id }); }
  for (const [a, i, b, j] of liga) add(n++, 'IFCRELCONNECTSPORTS', [null, null, null, null, { r: P[a][i] }, { r: P[b][j] }]);
  for (const s in sist) { const g = add(n++, 'IFCSYSTEM', [null, null, s, null, '']); add(n++, 'IFCRELASSIGNSTOGROUP', [null, null, null, null, sist[s], null, { r: g }]); }
  const cx = (p, d) => [0, 1, 2].map(i => Math.min(...p.map(q => q[i])) - d / 2).concat([0, 1, 2].map(i => Math.max(...p.map(q => q[i])) + d / 2));
  return { scale: 1, origin: [0, 0, 0], step: { of: t => por[t] || [], get: id => ent.get(id && id.r || id), type: id => (ent.get(id) || {}).type }, place: r => { const x = M[r.r]; return [1, 0, 0, 0, 1, 0, 0, 0, 1, ...x]; },
    elements: pecas.map(p => ({ eid: p.id, gid: 'g' + p.id, type: p.tipo, name: p.nome, bb: cx(p.portas, p.d || 0.01) })).concat(elementos || []) };
}
const T = 'IFCFLOWSEGMENT', C = 'IFCFLOWFITTING';

test('hidráulica: o tubo fica no apartamento dono da rede, a coluna vira um ponto, a saída sem aparelho aparece e a rede do prédio não entra', () => {
  const finais = [{ final: '01', poly: [[0, 0], [5.1, 0], [5.1, 5], [0, 5]] }, { final: '02', poly: [[4.9, 0], [10, 0], [10, 5], [4.9, 5]] }], M = [1, 0, 0, 1, 0, 0];   // a parede de divisa está nos dois contornos
  const pvc = 'Tubo PVC Marrom Soldável', pecas = [
    { id: 1, tipo: T, nome: pvc, portas: [[2, 1, 2.4], [5, 1, 2.4]], d: 0.025, serv: 'Água Fria' }, { id: 2, tipo: C, nome: 'Joelho', portas: [[5, 1, 2.4], [5, 1.02, 2.38]], serv: 'Água Fria' }, { id: 3, tipo: T, nome: pvc, portas: [[5, 1.02, 2.38], [5, 3, 2.38]], d: 0.025, serv: 'Água Fria' },
    { id: 4, tipo: C, nome: 'Joelho', portas: [[5, 3, 2.38], [5, 3.02, 2.36]], serv: 'Água Fria' }, { id: 5, tipo: T, nome: pvc, portas: [[5, 3.02, 2.36]], d: 0.025, serv: 'Água Fria' },
    { id: 6, tipo: T, nome: 'Tubo PVC Esgoto Série Normal', portas: [[7, 1, -0.3], [9, 1, -0.3]], d: 0.1, serv: 'Esgoto' }, { id: 7, tipo: C, nome: 'SN_Te_Juncao', portas: [[9, 1, -0.3], [9.05, 1, -0.35]], serv: 'Esgoto' },
    { id: 8, tipo: T, nome: pvc, portas: [[1, 4, 2.4], [4, 4, 2.4]], d: 0.05, serv: 'Água Fria' }];
  const dis = ifcTubos(pecas, [[1, 1, 2, 0], [2, 1, 3, 0], [3, 1, 4, 0], [4, 1, 5, 0], [6, 1, 7, 0]]); dis.elements.find(q => q.eid === 5).bb = [4.99, 3.01, 0.6, 5.01, 3.03, 2.36];   // no projeto, a ponta do lavatório não tem porta
  const x = { nivel: { elev: 0 }, pontos: [] }, r = D.tubosHid(dis, x, M, finais, B.cortarSeg), de = (f, s) => r.tubos.filter(t => t.final === f && t.s === s);
  assert.strictEqual(r.tubos.length, 2, 'a água de 50 mm é do prédio'); assert.strictEqual(de('01', 'agua').length, 1, 'na parede de divisa, só do dono'); assert.deepStrictEqual([de('01', 'agua')[0].d, de('01', 'agua')[0].mat], [['25 mm'], 'PVC marrom']);
  assert.deepStrictEqual([de('02', 'esgoto')[0].d, de('02', 'esgoto')[0].mat], [['100 mm'], 'PVC série normal']);
  assert.deepStrictEqual(x.pontos.map(p => [p.k, p.s, p.apto, Math.round(p.x)]), [['agua', 'agua', '01', 5], ['coluna', 'esgoto', '02', 9]].concat([])); assert.ok(Math.abs(x.pontos[0].z0 - 0.6) < 0.01, 'altura da saída');
});

test('hidráulica antes ou depois da climatização: o dreno fica no final da evaporadora dele, com a mesma identificação e altura', () => {
  const quad = (a, b) => [[a, 0], [b, 0], [b, 5], [a, 5]], finais = [{ final: '01', poly: quad(0, 5) }, { final: '02', poly: quad(5, 10) }], pvc = 'Tubo PVC Dreno';
  // dreno na parede de divisa: 1 m dentro do 01, 40 cm no 02, onde está a evaporadora
  const dis = ifcTubos([{ id: 1, tipo: T, nome: pvc, portas: [[4, 1, -0.2], [5.4, 1, -0.2]], d: 0.025, serv: 'Dreno' }, { id: 2, tipo: C, nome: 'Joelho', portas: [[5.4, 1, -0.2], [5.4, 1.02, -0.18]], serv: 'Dreno' }, { id: 3, tipo: T, nome: pvc, portas: [[5.4, 1.02, -0.18], [5.4, 1.02, 2.2]], d: 0.025, serv: 'Dreno' }], [[1, 1, 2, 0], [2, 1, 3, 0]]);
  const evs = [{ id: 'e', k: 'evaporadora', x: 5.6, y: 1, final: '02' }], base = x => x.pontos.map(p => ({ id: p.id, k: p.k, s: 'dreno', x: p.x, y: p.y, final: p.apto, h: Math.round(p.z0 * 100) }));
  const importar = comClima => { const t = { ref: { M: [1, 0, 0, 1, 0, 0] }, finais: finais.map(f => ({ ...f })), disc: comClima ? { clima: { pontos: evs } } : {} }, x = { nivel: { elev: 0 }, pontos: [] }; Object.assign(x, D.tubosHid(dis, x, t.ref.M, t.finais, B.cortarSeg, comClima && evs));
    t.disc.hidraulica = { pontos: base(x), ...(x.drenos ? { drenos: JSON.parse(JSON.stringify(x.drenos)) } : {}) }; D.acertarAlturas(t); D.porTubos(t, 'hidraulica', x, t.ref.M); return t; };
  const certo = importar(true), t = importar(false), ver = t => [t.finais.map(f => D.tubosDe(f, 'hidraulica').map(o => o.pts)), t.disc.hidraulica.pontos];
  assert.strictEqual(certo.disc.hidraulica.pontos[0].final, '02'); assert.strictEqual(t.disc.hidraulica.pontos[0].final, '01', 'sem a evaporadora, vale o final com mais tubo');
  t.disc.clima = { pontos: evs }; assert.deepStrictEqual(D.drenosDe(t, B.cortarSeg, base).mantidos, []); D.acertarAlturas(t); assert.deepStrictEqual(ver(t), ver(certo)); assert.ok(!t.disc.hidraulica.drenos);
});

test('climatização: um caminho por par sucção/líquido, da evaporadora à condensadora da mesma capacidade, também onde o projeto deixou folga', () => {
  // evaporadora em (0 a 0,3; 0 a 1); os dois tubos descem pela parede e vão até a condensadora de 9k; no meio da sucção falta 1 cm
  const linha = (id, dx, s, d) => [{ id, tipo: T, nome: 'Tubo de cobre', portas: [[0.1 + dx, 1, 2.2], [0.1 + dx, 3, 2.2]], d, serv: s }, { id: id + 1, tipo: C, nome: 'Curva', portas: [[0.1 + dx, 3, 2.2], [0.1 + dx, 3.02, 2.18]], serv: s },
    { id: id + 2, tipo: T, nome: 'Tubo de cobre', portas: [[0.1 + dx, 3.02, 2.18], [0.1 + dx, 3.02, 0.5]], d, serv: s }, { id: id + 3, tipo: C, nome: 'Curva', portas: [[0.1 + dx, 3.02, 0.5], [0.12 + dx, 3.02, 0.48]], serv: s }, { id: id + 4, tipo: T, nome: 'Tubo de cobre', portas: [[(s === 'L.S.' ? 0.13 : 0.12) + dx, 3.02, 0.48], [2, 3.02, 0.48]], d, serv: s }];
  const suc = linha(10, 0, 'L.S.', 0.00952), liq = linha(20, 0.03, 'L.L.', 0.00635), pecas = suc.concat(liq), liga = [10, 20].flatMap(b => [[b, 1, b + 1, 0], [b + 1, 1, b + 2, 0], [b + 2, 1, b + 3, 0]]).concat([[23, 1, 24, 0]]);
  const el = (eid, name, bb) => ({ eid, gid: name.slice(0, 5) + eid, name, bb });
  const dis = ifcTubos(pecas, liga, [el(1, 'EVAPORADORA:9.000Btu/h:1', [0, 0, 2.1, 0.3, 1, 2.4]), el(2, 'UNIDADE CONDENSADORA:9.000Btu/h:2', [2.02, 2.8, 0, 2.9, 3.2, 0.6]), el(3, 'UNIDADE CONDENSADORA:18.000Btu/h:3', [2.01, 3, 0, 2.9, 3.4, 0.6]), el(4, 'EVAPORADORA:12.000Btu/h:4', [5, 5, 2.1, 5.3, 6, 2.4])]);
  const x = D.climaDoNivel(dis, [{ num: '4', nome: '4', elev: 0 }], '4'), r = D.tubosClima(dis, x);
  assert.strictEqual(r.tubos.length, 1, 'os dois tubos viram um caminho só'); const u = r.tubos[0];
  assert.deepStrictEqual([u.ev, u.cd, u.d], ['EVAPO1', 'UNIDA2', ['1/4"', '3/8"']], 'a condensadora de outra capacidade, mais perto, não serve');
  assert.deepStrictEqual(u.pts.map(p => p.map(v => Math.round(v * 100) / 100)), [[0.1, 1], [0.1, 3.02], [2, 3.02]]); assert.strictEqual(u.sobe.length, 1); assert.strictEqual(u.sobe[0][2], -1, 'desce na parede');
  assert.deepStrictEqual(r.sem.map(p => p.id), ['EVAPO4'], 'sem tubo: avisa, não inventa');
});

test('tubos do projeto nos finais: a condensadora vai para o final da evaporadora; o que foi ajustado à mão só sai se pedir', () => {
  const p = (id, k, x, y, final) => ({ id, k, x, y, final, dir: [1, 0], L: 0.9, P: 0.3, ajuste: 0 }), t = { finais: [{ final: '01' }, { final: '02', gas: [{ id: 'g1', pts: [[0, 0], [1, 0]] }] }], disc: { clima: { pontos: [p('e1', 'evaporadora', 0, 0, '01'), p('c1', 'condensadora', 3, 5, '02'), p('e2', 'evaporadora', 9, 0, '02'), p('c2', 'condensadora', 9, 5, '02')] } } };
  const x = { tubos: [{ ev: 'e1', cd: 'c1', d: ['1/4"', '3/8"'], pts: [[0, 0], [3, 0], [3, 5]], sobe: [[3, 1, -1]] }, { ev: 'e2', cd: 'c2', d: ['1/4"'], pts: [[9, 0], [9, 5]], sobe: [] }] }, M = [1, 0, 0, 1, 0, 0];
  assert.deepStrictEqual(D.porTubos(t, 'clima', x, M), { postos: 2, mantidos: [] }); assert.strictEqual(t.disc.clima.pontos[1].final, '01');
  assert.deepStrictEqual(t.finais[1].gas.map(o => o.disc || 'gas'), ['gas', 'clima'], 'o tubo de gás desenhado fica');
  D.tubosDe(t.finais[0], 'clima')[0].pts[1] = [3.2, 0]; const r = D.porTubos(t, 'clima', x, M); assert.deepStrictEqual(r, { postos: 1, mantidos: ['01'] });
  assert.deepStrictEqual(D.tubosDe(t.finais[0], 'clima')[0].pts[1], [3.2, 0]); assert.strictEqual(D.tubosDe(t.finais[1], 'clima').length, 1, 'importar de novo não repete');
  assert.deepStrictEqual(D.porTubos(t, 'clima', x, M, true).mantidos, []); assert.deepStrictEqual(D.tubosDe(t.finais[0], 'clima')[0].pts[1], [3, 0]);
});

test('climatização: por padrão só as máquinas; o resto com a opção; capacidade curta', () => {
  const t = { vis: {}, disc: { clima: { pontos: ['evaporadora', 'caixa-polar', 'dreno', 'condensadora', 'veneziana'].map(k => ({ k })) } } };
  assert.deepStrictEqual(D.pontosDisc(t, 'clima').map(p => p.k), ['evaporadora', 'condensadora']); t.vis.climaTudo = true; assert.strictEqual(D.pontosDisc(t, 'clima').length, 5);
  assert.strictEqual(D.btu({ conteudo: 'EVAPORADORA, 18.000Btu/h' }), '18k'); assert.strictEqual(D.btu({}), '');
});

test('importar: a caixa vai para a face da parede e abre para fora dela, mesmo com cômodo dos dois lados', () => {
  const b = base(), fs = B.proporFinais(b), R = B.raster(b, 0.05), r = x => ({ nivel: { elev: 0 }, pontos: [{ id: 'a', k: 'tomada', x, y: 5.2, z0: 0.24, z1: 0.36 }] });
  // divisa em x 4,92 a 5,07: caixa 1,5 cm para dentro de cada face
  const d = D.importar(r(5.055), [1, 0, 0, 1, 0, 0], b, R, fs, B.dentro)[0], e = D.importar(r(4.935), [1, 0, 0, 1, 0, 0], b, R, fs, B.dentro)[0];
  assert.deepStrictEqual([d.x, d.dir[0], d.final], [5.07, 1, fs[1].final]); assert.deepStrictEqual([e.x, e.dir[0], e.final], [4.92, -1, fs[0].final]);
});

test('elétrica: tomada de 10 A diferente da de 20 A no desenho e na legenda; nenhum símbolo nem número em cima de outro; ponto personalizado na legenda', () => {
  const AP = globalThis.AsBuiltPrancha, itens = AP.legendaNBR([{ k: 'tomada', conteudo: '1 Tom. 2P+T 10A + 1 Tom. 2P+T 20A', h: 111 }, { k: 'misto', conteudo: '2 Tomadas 2P+T 20A + 1 Interruptor Paralelo', h: 30 }]).map(i => i.t);
  assert.deepStrictEqual(itens, ['Tomada de 10 A média (46 a 160 cm)', 'Tomada de 20 A baixa (até 45 cm)', 'Tomada de 20 A média (46 a 160 cm)', 'Interruptor paralelo']);
  const traco = c => { let n = 0; AP.simbNBR(new Proxy({}, { get: (o, k) => k === 'circle' ? () => n++ : () => {} }), { k: 'tomada', conteudo: c, h: 30 }, 0, 0, [1, 0], 1, [0, 0, 0]); return n; }; assert.deepStrictEqual([traco('Tomada 2P+T 10A'), traco('Tomada 2P+T 20A')], [0, 1]);
  const txt = [], leg = [], pdf = (o, l) => new Proxy({}, { get: (q, k) => k === 'text' ? (t, x, y) => (o || []).push({ t: String(t), x, y }) : k === 'getTextWidth' ? t => t.length * 1.4 : k === 'splitTextToSize' ? t => String(t).split('\n') : () => {} });
  const ps = [0, 0.02, 0.2, 0.25].map((x, i) => ({ id: 'p' + i, k: 'tomada', conteudo: 'Tomada 2P+T 10A', h: 30 + i, circ: '2', x, y: 0, dir: [0, 1], pers: i === 3 }));
  D.desenharPontos(pdf(txt), x => x * 20, y => -y * 20, ps, null, AP, 1, mm => mm); assert.deepStrictEqual(txt.map(q => q.t).sort(), ['30 C2', '31 C2', '32 C2', '33 C2']);
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) assert.ok(Math.abs(txt[i].x - txt[j].x) > 6.9 || Math.abs(txt[i].y - txt[j].y) > 2.4, txt[i].t + ' em cima de ' + txt[j].t);
  D.desenharLegenda(pdf(leg), 0, 0, 56, ps, AP, mm => mm, '', 200, []); assert.ok(leg.some(q => q.t === 'Ponto personalizado'));
  leg.length = 0; D.desenharLegenda(pdf(leg), 0, 0, 56, ps.slice(0, 3), AP, mm => mm, '', 200, []); assert.ok(!leg.some(q => /personalizado/i.test(q.t)));
});

test('ponto personalizado: no lugar do projeto não é ponto movido; edição antiga, sem a marca, continua igual', () => {
  const proj = [{ id: 'a', x: 1, y: 2, dir: [0, -1] }], r = m => { const q = D.aplicarEdicoes(proj, { mov: { a: m } })[0]; return [q.movido, q.pers]; };
  assert.deepStrictEqual([r([1, 2, 1]), r([1.5, 2, 1]), r([1.5, 2])], [[false, true], [true, true], [true, false]]);
});

test('símbolos de gás e hidráulica: cada um com o seu símbolo (não "?"); exaustão separada da grelha; aparelho do ponto de gás', () => {
  require('../asbuilt-prancha.js'); const AP = globalThis.AsBuiltPrancha, txt = [];
  const pdf = new Proxy({}, { get: (o, k) => k === 'text' ? t => txt.push(t) : () => {} });
  const ps = [{ k: 'gas', conteudo: 'Ponto de gás 1/2"', h: 48 }, { k: 'ventilacao', conteudo: 'Terminal de exaustão', h: 249 }, { k: 'ventilacao', conteudo: 'Grelha de ventilação', h: 1 }, { k: 'esgoto', conteudo: 'Esgoto', h: 50 }];
  ps.forEach(p => AP.simbNBR(pdf, p, 0, 0, [1, 0], 1, [0, 0, 0]));
  assert.deepStrictEqual(txt, [], 'só formas, sem letra miúda dentro do símbolo');
  assert.deepStrictEqual(AP.legendaNBR(ps).map(i => i.t), ['Esgoto', 'Ponto de gás', 'Grelha de ventilação', 'Terminal de exaustão']);
  assert.strictEqual(AP.aparelhoGas({ k: 'gas', h: 128 }), 'aquecedor');
});

test('gás: cada apartamento com ponto de gás recebe o seu medidor e o seu registro, mesmo no armário do corredor junto de outro', () => {
  const q = (x0, y0) => [[x0, y0], [x0 + 5, y0], [x0 + 5, y0 + 5], [x0, y0 + 5]], fin = (final, x, y) => ({ final, poly: q(x, y) });
  // 01 embaixo, 02 em cima à esquerda, 03 em cima à direita; o armário fica encostado no 03, que não tem gás
  const p = (id, k, x, y, final) => ({ id, k, x, y, final });
  const t = { finais: [fin('01', 0, 0), fin('02', 0, 7), fin('03', 5.4, 7)], disc: { gas: { pontos: [p(1, 'gas', 1, 4, '01'), p(2, 'gas', 1, 8, '02'),
    p(3, 'medidor', 5.2, 6.9, '02'), p(4, 'medidor', 5.7, 6.9, '03'), p(5, 'registro-gas', 5.6, 6.9, '03'), p(6, 'registro-gas', 5.2, 6.9, '02'), p(7, 'regulador', 5.6, 6.9, '03')] } } };
  const dono = () => t.disc.gas.pontos.map(x => x.final).join();
  D.acertarGas(t); assert.strictEqual(dono(), '01,02,02,01,01,02,02'); D.acertarGas(t); assert.strictEqual(dono(), '01,02,02,01,01,02,02', 'rodar de novo não troca nada');
  const so = { finais: t.finais, disc: { gas: { pontos: [p(1, 'medidor', 5.7, 6.9, '03')] } } }; D.acertarGas(so); assert.strictEqual(so.disc.gas.pontos[0].final, '03', 'sem ponto de gás na planta: fica como veio');
  D.acertarGas({ finais: t.finais }); D.acertarGas({});
});

test('pilares por pavimento: só os que diferem do pavimento da planta; andar sem nível no arquivo sai pela altura', () => {
  const c = (x0, y0, x1, y1, z0, z1) => ({ type: 'IFCCOLUMN', bb: [x0, y0, z0, x1, y1, z1] }), ifc = { origin: [0, 0, 0], elements: [c(1, 0.7, 1.2, 1.6, 0, 3), c(1, 1, 1.2, 1.6, 3, 12), c(4, 1, 4.2, 1.6, 0, 9), c(30, 1, 31, 2, 0, 3)] };
  const r = D.pilaresPorPav(ifc, [{ num: '2', elev: 0 }, { num: '3', elev: 3 }, { num: '4', elev: 6 }], '3', [1, 0, 0, 1, 0, 0], { bb: [0, 0, 10, 6] });
  assert.deepStrictEqual(r, { 2: [{ de: [1, 1, 1.2, 1.6], para: [1, 0.7, 1.2, 1.6] }], 5: [{ de: [4, 1, 4.2, 1.6], para: null }] });
});

test('silhueta das máquinas: do tamanho delas (L x P), a frente para onde sai o ar, a tampa das ligações do lado certo e o tubo chegando nela', () => {
  const cd = { id: 'c', k: 'condensadora', x: 10, y: 5, L: 0.908, P: 0.385, ax: [1, 0], fr: [0, 1], dir: [0, 1] }, ev = { id: 'e', k: 'evaporadora', x: 2, y: 3, L: 1.05, P: 0.311, dir: [-1, 0] };
  const caixa = p => { const m = D.maquina(p), q = D.silhueta(p).flatMap(t => t.q).map(([a, b]) => [p.x + m.u[0] * a + m.w[0] * b, p.y + m.u[1] * a + m.w[1] * b]); return [Math.min(...q.map(v => v[0])), Math.min(...q.map(v => v[1])), Math.max(...q.map(v => v[0])), Math.max(...q.map(v => v[1]))].map(v => Math.round(v * 1000) / 1000); };
  assert.deepStrictEqual(caixa(cd), [9.546, 4.808, 10.454, 5.193]); assert.deepStrictEqual(caixa(ev), [1.744, 2.475, 2, 3.525], 'costas na parede; sem os 5,5 cm de ligações');
  const s = D.silhueta(cd), tampa = s[s.length - 2].q, grade = s[4].q; assert.ok(D.maquina(cd).w[0] === -1 && Math.max(...tampa.map(v => v[1])) === 0.454, 'soprando para cima, a tampa fica à esquerda'); assert.ok(Math.max(...grade.map(v => v[0])) > 0.15, 'grade na frente');
  // o projeto larga o tubo na parede, no outro lado da máquina: ele segue por trás dela até a tampa
  const t = { finais: [{ final: '01' }], disc: { clima: { pontos: [Object.assign({ final: '01' }, ev), Object.assign({ final: '01' }, cd)] } } };
  D.porTubos(t, 'clima', { tubos: [{ ev: 'e', cd: 'c', d: [], pts: [[2, 3], [10.4, 3], [10.4, 4.7]], sobe: [] }] }, [1, 0, 0, 1, 0, 0]); const P = t.finais[0].gas[0].pts, f = P[P.length - 1];
  assert.ok(Math.abs(f[0] - 9.592) < 0.002 && f[1] > 4.837 && f[1] < 5.1, 'termina na tampa: ' + f); assert.ok(P.slice(0, -1).every(q => q[1] < 4.808), 'por fora da máquina');
});

test('disciplina do arquivo: pelos nomes das peças; arquitetura e estrutura não são instalação; na dúvida não palpita', () => {
  const ifc = (tipo, nome, n) => Array.from({ length: n }, (_, i) => `#${i + 1}= ${tipo}('g${i}',#18,'${nome}:x',$);`).join('\n');
  const ele = ifc('IFCFLOWSEGMENT', 'Conduite sem conex\\X\\F5es', 9), hid = ifc('IFCFLOWFITTING', 'UnMEP_CON_AF_PVC_Joelho', 9), gas = ifc('IFCFLOWFITTING', 'G\\X\\C1S_Cotovelo', 9), cli = ifc('IFCBUILDINGELEMENTPROXY', 'B2P-UNIDADE CONDENSADORA', 9), obra = ifc('IFCWALLSTANDARDCASE', 'Parede com tomada baixa', 30);
  assert.deepStrictEqual([ele, hid, gas, cli, obra, ''].map(t => D.disciplinaDe(t)), ['eletrica', 'hidraulica', 'gas', 'clima', 'obra', null]);
  assert.strictEqual(D.disciplinaDe(gas + ifc('IFCFLOWFITTING', 'PVC Esgoto_Luva', 2), 'hidraulica'), 'gas', 'o tubo de ventilação do gás não faz dele hidráulica');
  assert.strictEqual(D.disciplinaDe(ele + hid + obra, 'hidraulica'), 'hidraulica', 'arquivo com várias juntas: vale onde o usuário importou');
});

test('hidráulica: o ramal que passa pela parede do vizinho é de quem tem as pontas; a saída da pia atrás do armário de hidrômetros fica', () => {
  const quad = (a, b) => [[a, 0], [b, 0], [b, 5], [a, 5]], finais = [{ final: '01', poly: quad(0, 5) }, { final: '02', poly: quad(5, 10) }], pvc = 'Tubo PVC Marrom Soldável';
  // 3 m dentro do 01, 1 m no 02, onde estão a saída e o registro
  const dis = ifcTubos([{ id: 1, tipo: T, nome: pvc, portas: [[2, -1, 0.5], [2, 1, 0.5]], d: 0.025, serv: 'Água Fria' }, { id: 2, tipo: C, nome: 'Joelho', portas: [[2, 1, 0.5], [2.02, 1, 0.5]], serv: 'Água Fria' }, { id: 3, tipo: T, nome: pvc, portas: [[2.02, 1, 0.5], [6, 1, 0.5]], d: 0.025, serv: 'Água Fria' }], [[1, 1, 2, 0], [2, 1, 3, 0]]);
  const h = x => ({ k: 'hidrometro', x, y: -0.3, z0: 1, z1: 1.1, conteudo: '', circ: [] }), pia = { id: 'pia', k: 'agua', aparelho: 'Pia', x: 8, y: 0.1, z0: 0.5, z1: 0.6, conteudo: 'Água fria, Pia', circ: [] };
  const x = { nivel: { elev: 0 }, pontos: [h(7.8), h(8), h(8.2), pia, { ...pia, id: 'solta', aparelho: undefined }] }, r = D.tubosHid(dis, x, [1, 0, 0, 1, 0, 0], finais, B.cortarSeg);
  assert.deepStrictEqual([...new Set(r.tubos.map(t => t.final))], ['02']); assert.deepStrictEqual(x.pontos.map(p => p.id).filter(i => i === 'pia' || i === 'solta'), ['pia']);
});

test('importar: o contorno vence a rede, menos no dreno; a água da bacia no piso fica sem altura e para medir', () => {
  const b = base(), fs = B.proporFinais(b), p = (id, k, z) => ({ id, k, x: 2, y: 4.5, z0: z, z1: z, apto: fs[1].final, conteudo: '', circ: [] });
  const [ag, dr, bc] = D.importar({ soDentro: true, nivel: { elev: 0 }, pontos: [p('a', 'agua', 1.8), p('d', 'dreno', 2), p('b', 'agua', 0)] }, [1, 0, 0, 1, 0, 0], b, B.raster(b, 0.05), fs, B.dentro);
  assert.deepStrictEqual([ag.final, dr.final], [fs[0].final, fs[1].final]); assert.deepStrictEqual([ag.h, ag.medir, bc.h, bc.medir], [180, undefined, null, 1]);
});

test('tubo que segue para fora: só a ponta cortada no contorno, sem ponto nem ligação ali; a prumada logo depois do ramal conta', () => {
  const poly = [[0, 0], [5, 0], [5, 5], [0, 5]], t = (...pts) => ({ s: 'agua', pts }), f = (ts, ps) => D.pontasFora(ts, poly, ps || []).map(q => q.slice(0, 4));
  assert.deepStrictEqual(f([t([1, 1], [4.92, 1])]), [[4.92, 1, 1, 0]]); assert.deepStrictEqual(f([t([1, 1], [4.92, 1])], [{ x: 4.95, y: 1 }]), []);
  assert.deepStrictEqual(f([t([1, 1], [4.92, 1]), t([4.92, 1], [4, 2])]), [], 'emenda em outro tubo não é saída');
  assert.strictEqual(f([t([3, 2], [3, -0.08]), t([1, 1], [1, -0.033], [3, -0.033], [3, 2])]).length, 1, 'passou do ramal: a prumada segue');
});

test('símbolos: interfone, tomada, monocomando e registro não se confundem nem girados; legenda da gordura e da grelha no forro', () => {
  const AP = globalThis.AsBuiltPrancha, forma = p => { const o = []; AP.simbNBR(new Proxy({}, { get: (_, k) => (...a) => { if (k === 'circle') o.push('c' + a[2].toFixed(1) + a[3]); if (k === 'lines') o.push('l' + a[0].length + a[4]); } }), p, 0, 0, [1, 0], 1, [0, 0, 0]); return o.sort().join(); };
  const fs = [{ k: 'interfone', h: 150 }, { k: 'tomada', conteudo: 'Tomada 2P+T 10A', h: 111 }, { k: 'registro', conteudo: 'Registro monocomando', h: 110 }, { k: 'registro', conteudo: 'Registro de gaveta', h: 181 }].map(p => forma({ conteudo: '', ...p }));
  assert.strictEqual(new Set(fs).size, 4, fs.join(' | '));
  assert.deepStrictEqual(AP.legendaNBR([{ k: 'esgoto', s: 'gordura', conteudo: '', h: 39 }, { k: 'ventilacao', conteudo: 'Grelha de ventilação no forro', h: null }]).map(i => i.t), ['Esgoto da pia de cozinha (gordura)', 'Grelha de ventilação no forro']);
});

test('elétrica: o número fica mais perto do seu símbolo que dos outros, ou ganha fio; a luz do teto sai de cima da tomada; circuitos explicados', () => {
  const AP = globalThis.AsBuiltPrancha, tm = (id, x, y, h, circ, dir) => ({ id, k: 'tomada', conteudo: 'Tomada 2P+T 20A', x, y, h, circ, dir });
  const pilha = [tm('a', 0, 0, 71, '5,6, 9,10', [0, -1]), tm('b', 0.05, 0, 72, '9', [0, -1]), tm('c', 0.02, 0, 191, '11', [0, -1]), tm('d', 0.2, 0, 111, '4', [0, -1]), tm('e', 0.22, 0, 112, '4', [0, -1]), tm('f', 0.6, -0.1, 171, '7,8', [0, -1]), tm('g', 0.6, -0.1, 113, '4', [0, -1])], luz = { id: 'l', k: 'luz', x: 2.0, y: -0.1, dir: [0, -1], conteudo: '', h: null }, tb = tm('t', 2, 0, 114, '3', [0, -1]);
  const txt = [], fios = [], cs = [], pdf = o => new Proxy({}, { get: (_, k) => k === 'text' ? (t, x, y) => o.push([String(t), x, y]) : k === 'getTextWidth' ? t => t.length * 1.4 : k === 'splitTextToSize' ? t => String(t).split('\n') : k === 'line' ? (...a) => fios.push(a) : k === 'circle' ? (x, y, r) => cs.push([x, y, r]) : () => {} });
  D.desenharPontos(pdf(txt), x => x * 33, y => -y * 33, pilha.concat(tb, luz), null, AP, 1, mm => mm);
  assert.strictEqual(txt.length, 8); assert.ok(txt.some(t => t[0] === '71 C5,6/9,10'));
  const teto = cs.reduce((m, c) => c[2] > m[2] ? c : m), tomada = cs.filter(c => c !== teto && Math.abs(c[0] - 66) < 3); assert.ok(tomada.length && tomada.every(c => Math.hypot(c[0] - teto[0], c[1] - teto[1]) > teto[2] + c[2]), 'luz em cima da tomada');
  const leg = []; D.desenharLegenda(pdf(leg), 0, 0, 56, pilha, AP, mm => mm, '', 200, []); const s = leg.map(q => q[0]).join(' '); assert.match(s, /C5,6: um circuito só, que ocupa as posições 5 e 6 do quadro\./); assert.match(s, /Barra: a caixa tem mais de um circuito\./);
  assert.deepStrictEqual(D.naOrdem([{ s: 'dreno' }, { s: 'agua-quente' }, { s: 'gordura' }, { s: 'agua' }]).map(t => t.s), ['agua', 'agua-quente', 'gordura', 'dreno']);
});

test('bacia no piso não toma a saída da ducha higiênica na parede', () => {
  require('../asbuilt-extrator.js'); const X = globalThis.AsBuiltExtrator, q = (id, tipo, nome, z) => ({ id, tipo, nome, portas: [[id / 100, 1, z]], serv: 'Água Fria' });
  const dis = Object.assign(ifcTubos([q(1, C, 'UnMEP_CON_AF_PVC_Joelho 90° com Bucha de Latao:UnMEP:1', 0.36), q(2, 'IFCFLOWTERMINAL', 'UnMEP_PH_AF_Peça Genérica de Piso:BS - Bacia sanitária:2', 0), q(12, 'IFCFLOWTERMINAL', 'UnMEP_PH_AF_Ducha Higiênica:UnMEP:3', 0.4), q(20, T, 'Tubo', 0.3), q(21, T, 'Tubo', 0.3), q(22, T, 'Tubo', 0.3)], []), { storeys: [{ id: 1, name: '4', elev: 0 }] });
  return X.lerDisciplina(dis, [{ num: '4', nome: '4', elev: 0 }], 'hidraulica').then(r => { const ps = r.por.get('4').pontos; assert.deepStrictEqual(ps.map(p => [p.z0 > 0.2, /bacia/i.test(p.conteudo), /ducha/i.test(p.conteudo)]), [[true, false, true], [false, true, false]]); });
});

test('tubos sobrepostos de sistemas diferentes saem lado a lado; a ponta volta ao ponto; o dado não muda', () => {
  const fria = { s: 'agua', pts: [[0, 0], [5, 0], [5, 3]] }, quente = { s: 'agua-quente', pts: [[0, 0.01], [5.01, 0.01], [5.01, 3]] }, ramal = { s: 'agua-quente', pts: [[2, 0.01], [2, -2]] }, antes = JSON.stringify([fria, quente, ramal]);
  const [a, b, c] = D.ladoALado([fria, quente, ramal], [{ x: 5.01, y: 3 }], 0.1), vao = (p, i, j) => Math.abs(p[i][j] - a.pts[i][j]);
  assert.deepStrictEqual(a.pts, fria.pts, 'a primeira da ordem não anda'); assert.ok(vao(b.pts, 0, 1) > 0.097 && vao(b.pts, 2, 0) > 0.097, 'paralelas a 1 mm no papel'); assert.strictEqual(b.pts.length, 3);
  assert.deepStrictEqual(b.fim, [5.01, 3]); assert.strictEqual(b.ini, null); assert.ok(Math.abs(c.pts[0][1] - b.pts[0][1]) < 1e-9, 'o ramal acompanha o tubo de onde sai'); assert.strictEqual(JSON.stringify([fria, quente, ramal]), antes);
  const so = D.ladoALado([fria, { s: 'agua-quente', pts: [[0, 1], [4, 1]] }], [], 0.1); assert.deepStrictEqual(so[1].pts, [[0, 1], [4, 1]], 'longe um do outro: ninguém anda');
});

test('segue para fora: dois ramais saindo juntos dão um sinal; quem acaba na coluna do vizinho e quem acaba fora do contorno também seguem', () => {
  const poly = [[0, 0], [5, 0], [5, 5], [0, 5]], t = (...pts) => ({ s: 'agua', pts }), n = (ts, vz) => D.pontasFora(ts, poly, [], vz).length;
  assert.strictEqual(n([t([2, 2], [2, 0.03]), t([3, 2], [2, 2.5], [2, 0.03])]), 1); assert.strictEqual(n([t([1, 1], [4.7, 1])]), 0, 'ponta no meio do apartamento'); assert.strictEqual(n([t([1, 1], [4.7, 1])], [t([4.95, 1], [6, 1])]), 1); assert.strictEqual(n([t([4, 1], [5.9, 1])]), 1);
});

test('dreno da condensadora: a conexão com rosca no piso da laje vira espera; a ponta sem rosca, não', () => {
  const finais = [{ final: '01', poly: [[0, 0], [5, 0], [5, 5], [0, 5]] }], pvc = 'Tubo PVC Marrom Soldável', ver = nome => { const x = { nivel: { elev: 0 }, pontos: [] };
    D.tubosHid(ifcTubos([{ id: 1, tipo: T, nome: pvc, portas: [[1, 1, 2.2], [4, 1, 0.05]], d: 0.025, serv: 'Dreno' }, { id: 2, tipo: C, nome, portas: [[4, 1, 0.05], [4.02, 1, 0.05]], serv: 'Dreno' }], [[1, 1, 2, 0]]), x, [1, 0, 0, 1, 0, 0], finais, B.cortarSeg); return x.pontos.filter(p => /condensadora/.test(p.conteudo)).map(p => [p.k, p.apto, Math.round(p.x)]); };
  assert.deepStrictEqual(ver('Joelho 90° com Rosca'), [['dreno', '01', 4]]); assert.deepStrictEqual(ver('Joelho 90°'), []);
});

test('gás: o regulador do abrigo sai ligado ao tubo, com as duas pontas emendadas nele', () => {
  const nome = 'Tubo Multicamada', dis = ifcTubos([{ id: 1, tipo: T, nome, portas: [[1, 1, 0.5], [2.95, 1, 0.5]], d: 0.02 }, { id: 2, tipo: T, nome, portas: [[3.05, 1, 0.5], [4, 1, 0.5]], d: 0.02 }], []);
  const r = D.tubosGas(dis, { nivel: { elev: 0 }, pontos: [{ id: 'r', k: 'regulador', x: 3, y: 1, z0: 0.4, z1: 0.6 }] });
  assert.strictEqual(r.tubos.length, 2); assert.ok(r.tubos.every(t => t.gas === 'r' && t.pts.some(p => Math.hypot(p[0] - 3, p[1] - 1) < 1e-6)));
});

test('a fila de símbolos não sai do lugar por causa do nome do cômodo; a caixa dela é informada para o nome desviar; bacia explicada na legenda', () => {
  const AP = globalThis.AsBuiltPrancha, tm = (id, h) => ({ id, k: 'tomada', conteudo: 'Tomada 2P+T 20A', x: 0, y: 0, h, circ: '4', dir: [0, -1] }), ps = [tm('a', 31), tm('b', 71)], X = x => x * 33, Y = y => -y * 33;
  const riscos = cheio => { const o = []; D.desenharPontos(new Proxy({}, { get: (_, k) => k === 'getTextWidth' ? t => t.length * 1.4 : k === 'circle' ? (x, y) => o.push(x + ',' + y) : () => {} }), X, Y, ps, null, AP, 1, mm => mm, null, null, [], cheio); return o.join(); };
  assert.ok(riscos([])); assert.strictEqual(riscos([[-8, 1, 8, 5]]), riscos([]));
  const f = D.filas(X, Y, ps, AP, 1); assert.strictEqual(f.length, 1); assert.ok(f[0][3] - f[0][1] > 6, 'a caixa cobre os dois símbolos');
  const leg = []; D.desenharLegenda(new Proxy({}, { get: (_, k) => k === 'text' ? t => leg.push(String(t)) : k === 'splitTextToSize' ? t => [t] : k === 'getTextWidth' ? () => 1 : () => {} }), 0, 0, 56, [{ id: 'w', k: 'agua', s: 'agua', x: 0, y: 0, h: null, medir: 1, conteudo: 'Bacia', dir: [0, 1] }], AP, mm => mm, '', 200, []); assert.match(leg.join(' '), /bacia: a saída fica junto ao piso/);
});

test('gás: o regulador que serve a dois medidores é dos dois finais, com o tubo até cada um; o registro de um só, não', () => {
  // prumada → regulador → T, com o registro e o medidor de cada lado; entre peças o projeto deixa folga de até 5 cm. terceiro: mais um medidor antes do regulador
  const nome = 'Tubo Multicamada', monta = so => { const pec = [{ id: 1, tipo: T, nome, portas: [[9, 1, 0.5], [7.05, 1, 0.5]], d: 0.02 }, { id: 2, tipo: 'IFCFLOWCONTROLLER', nome: 'Regulador', portas: [[7.03, 1, 0.5], [6.97, 1, 0.5]] }, { id: 3, tipo: T, nome, portas: [[6.95, 1, 0.5], [5, 1, 0.5]], d: 0.02 },
      { id: 4, tipo: C, nome: 'Te', portas: [[5, 1, 0.5], [4.95, 1, 0.5], [5, 1.05, 0.5]] }, { id: 5, tipo: T, nome, portas: [[4.95, 1, 0.5], [3, 1, 0.5]], d: 0.02 }, { id: 6, tipo: 'IFCFLOWCONTROLLER', nome: 'Registro', portas: [[2.97, 1, 0.5], [2.9, 1, 0.5]] }, { id: 7, tipo: 'IFCFLOWTERMINAL', nome: 'Medidor', portas: [[2.87, 1, 0.5]] }].concat(so ? [] : [
      { id: 10, tipo: C, nome: 'Niple', portas: [[5, 1.09, 0.5], [5, 1.1, 0.5]] }, { id: 8, tipo: 'IFCFLOWCONTROLLER', nome: 'Registro', portas: [[5, 1.1, 0.5], [5, 1.2, 0.5]] }, { id: 9, tipo: 'IFCFLOWTERMINAL', nome: 'Medidor', portas: [[5, 1.24, 0.5]] }]);
    const p = (n, k, x, y) => ({ id: 'g' + n, k, x, y, z0: 0.4, z1: 0.6 }), x = { nivel: { elev: 0 }, pontos: [p(2, 'regulador', 7, 1), p(6, 'registro-gas', 2.93, 1), p(7, 'medidor', 2.87, 1)].concat(so ? [] : [p(8, 'registro-gas', 5, 1.15), p(9, 'medidor', 5, 1.24)]) };
    return { x, r: D.tubosGas(ifcTubos(pec, [[3, 1, 4, 0], [4, 1, 5, 0]]), x) }; };
  const { x, r } = monta(), de = m => r.tubos.filter(t => t.gas === m).map(t => t.pts.map(q => q.map(v => +v.toFixed(2)).join(' ')).join(' > ')).sort();
  assert.deepStrictEqual(x.pontos.filter(p => p.liga).map(p => [p.id, p.liga.slice().sort().join()]), [['g2', 'g7,g9']]);
  assert.strictEqual(de('g7').length, 3, 'prumada, regulador ao T e T ao registro'); assert.strictEqual(de('g9').length, 2, 'sem o ramal do outro'); assert.ok(de('g9').some(s => /5 1.15/.test(s)), 'o traço chega ao registro dele: ' + de('g9')); assert.ok(r.tubos.every(t => t.gas !== 'g2'));
  const quad = (a, b) => [[a, 0], [b, 0], [b, 5], [a, 5]], q = (id, k, final, x, liga) => ({ id, k, x, y: 1, final, h: 50, liga }), t = { finais: [{ final: '01', poly: quad(0, 4) }, { final: '02', poly: quad(4, 8) }, { final: '03', poly: quad(8, 12) }], disc: { gas: { pontos: [q('a', 'gas', '01', 1), q('b', 'gas', '02', 6), q('g7', 'medidor', null, 2.87), q('g9', 'medidor', null, 5), q('g2', 'regulador', null, 7, ['g7', 'g9'])] } } };
  D.acertarGas(t); D.acertarGas(t); const g = t.disc.gas.pontos[4]; assert.deepStrictEqual(['01', '02', '03'].map(f => D.doFinal(g, f)), [true, true, false]); assert.strictEqual(D.doFinal({ final: '01' }, '02'), false);
  const um = monta(true); assert.ok(um.x.pontos.every(p => !p.liga), 'um medidor só: não é comum'); assert.ok(um.r.tubos.length && um.r.tubos.every(t => t.gas === 'g2'));
});

test('pilha de tomadas apertada: os números seguem a ordem dos símbolos, os fios não se cruzam nem passam por outro número', () => {
  const AP = globalThis.AsBuiltPrancha, d = [0, -1], q = (id, x, y, h, circ, k) => ({ id, k: k || 'tomada', conteudo: n[id] || 'Tomada 2P+T 20A', x, y, h, circ, dir: d }), n = { b: '2 Tomadas 2P+T 20A', d: '2 Tomadas 2P+T 20A', i: '2 Teclas Simples', j: 'Campainha Tipo Cigarra', k: 'Interfone', h: 'Caixa 4x2' };
  const ps = [q('b', 0.61, 0, 111, '4'), q('f', 1.02, -0.2, 171, '7,8'), q('g', 1.02, -0.2, 113, '4'), q('i', 0, 0, 111, '1', 'interruptor'), q('j', 0, 0, 211, '1', 'campainha'), q('d', 0.46, 0, 71, '5,6, 9,10'), q('c', 0.46, 0, 191, '11'), q('k', 0.15, 0, 151, '', 'interfone'), q('h', 1.02, -0.2, 211, '', 'luz-parede')], evitar = [[0.89, 0, 0.89, -0.2], [0.89, -0.2, 1.14, -0.2], [1.14, -0.14, 0.95, -0.14], [0.95, -0.14, 0.95, 0], [1.14, -4.8, 1.14, 0], [1.14, 0, -0.27, 0], [1.16, 0.17, 1.35, 0.17], [1.35, 0.17, 1.35, -0.47], [1.35, -0.47, 1.16, -0.47], [1.16, -0.47, 1.16, 0.17], [1.37, -0.47, 1.56, -0.47], [1.56, -0.47, 1.56, 0.17], [1.37, 0.17, 1.37, -0.47], [1.59, 0, 1.59, -0.5], [1.59, -0.5, 1.38, -0.5], [1.38, -0.5, 1.38, -5]];
  for (let e = 16; e <= 40; e++) { const txt = [], fios = []; let lw = 0; D.desenharPontos(new Proxy({}, { get: (_, k) => k === 'text' ? (t, x, y) => txt.push([String(t), x, y]) : k === 'getTextWidth' ? t => t.length * 1.35 : k === 'setLineWidth' ? v => { lw = v; } : k === 'line' ? (...a) => { if (lw === 0.1) fios.push(a); } : () => {} }), x => x * e, y => -y * e, ps, null, AP, Math.min(1.1, e / 22), mm => mm, null, null, evitar);
    const de = s => txt.find(t => t[0] === s); assert.ok(de('171 C7,8')[2] < de('113 C4')[2] && de('113 C4')[2] < de('211')[2] + 0.5, e + ': ' + txt.join(' '));
    const l = (s, x, y) => (s[2] - s[0]) * (y - s[1]) - (s[3] - s[1]) * (x - s[0]); for (const a of fios) for (const b of fios) assert.ok(!(l(a, b[0], b[1]) * l(a, b[2], b[3]) < 0 && l(b, a[0], a[1]) * l(b, a[2], a[3]) < 0), e + ': fios cruzados'); }
});

test('a caixa da fila reserva o acento do nome que fica embaixo dela', () => {
  const AP = globalThis.AsBuiltPrancha, p = { id: 'a', k: 'forca', conteudo: 'Ponto de força', x: 0, y: 0, h: 31, circ: '4', dir: [0, -1] }, [b] = D.filas(x => x * 33, y => -y * 33, [p], AP, 1);
  assert.ok(b[3] >= AP.simbNBR(new Proxy({}, { get: () => () => {} }), p, 0, 0, [0, -1], 1, [0, 0, 0]) + 0.99, 'embaixo: ' + b[3]);
});

test('dreno: o ramal desenhado duas vezes no projeto vira um, que acaba nas esperas das duas condensadoras em vez de ir e voltar', () => {
  const nome = 'Tubo PVC Marrom Soldável', te = 'Te', j = 'Joelho 90° com Rosca', s = { serv: 'Dreno', d: 0.025 }, finais = [{ final: '10', poly: [[0, 0], [5, 0], [5, 5], [0, 5]] }, { final: '11', poly: [[4.9, 0], [9, 0], [9, 5.5], [4.9, 5.5]] }];
  const jogo = n => [{ id: n + 1, tipo: C, nome: te, portas: [[4, 4, 0.03], [4, 4, -0.03], [4.03, 4, 0]], ...s }, { id: n + 2, tipo: T, nome, portas: [[4.03, 4, 0], [5.2, 4, 0]], ...s }, { id: n + 3, tipo: T, nome, portas: [[5.2, 4, 0], [5.2, 4.9, 0]], ...s }, { id: n + 4, tipo: C, nome: j, portas: [[5.2, 4.9, 0], [5.2, 4.92, 0.02]], ...s }];
  const liga = n => [[n + 1, 2, n + 2, 0], [n + 2, 1, n + 3, 0], [n + 3, 1, n + 4, 0]], x = { nivel: { elev: 0 }, pontos: [] };
  const r = D.tubosHid(ifcTubos([{ id: 50, tipo: T, nome, portas: [[4, 1, 2.3], [4, 4, 2.3]], ...s }, { id: 51, tipo: T, nome, portas: [[4, 4, 2.3], [4, 4, 0.03]], ...s }, ...jogo(100), ...jogo(200)], [[50, 1, 51, 0], [51, 1, 101, 0], ...liga(100), ...liga(200)]), x, [1, 0, 0, 1, 0, 0], finais, B.cortarSeg);
  assert.deepStrictEqual(x.pontos.filter(p => /condensadora/.test(p.conteudo)).map(p => [p.apto, p.x.toFixed(1), p.y.toFixed(1)]), [['11', '5.2', '4.9']]);
  // a espera é do 11 e a rede é do 10: o ramal sai nas duas folhas, sem o trecho que não entra no 11, e fica onde o projeto o pôs, virada para onde o cano sai
  assert.deepStrictEqual(r.tubos.filter(t => t.final === '11').map(t => t.pts.map(q => q.map(v => +v.toFixed(3)))), [[[4.82, 4], [5.2, 4], [5.2, 4.92]]]); const fora = D.pontasFora(r.tubos.filter(t => t.final === '11'), finais[1].poly, [{ x: 5.2, y: 4.92 }]); assert.deepStrictEqual(fora.map(q => q.slice(0, 4).map(v => +v.toFixed(3))), [[4.82, 4, -1, 0]]);
  const base = { linhas: [{ cat: 'parede', pts: [[0, 4.88], [9, 4.88]] }, { cat: 'parede', pts: [[0, 4.6], [9, 4.6]] }], bb: [0, 0, 9, 6], pecas: [], textos: [] }, e = D.importar(Object.assign(x, { soDentro: true }), [1, 0, 0, 1, 0, 0], base, B.raster(base, 0.05), finais, B.dentro).find(p => /condensadora/.test(p.conteudo)); assert.deepStrictEqual([e.final, e.x, e.y, e.dir.map(v => v + 0)], ['11', 5.2, 4.92, [0, 1]]);
  const idas = r.tubos.filter(t => t.final === '10' && t.pts.some(p => p[0] > 4.9)); assert.strictEqual(idas.length, 1); assert.strictEqual(new Set(idas[0].pts.map(String)).size, idas[0].pts.length, 'foi e voltou: ' + JSON.stringify(idas[0].pts)); assert.strictEqual(D.pontasFora(idas, finais[0].poly, []).length, 1, 'segue para fora');
});

test('gás: o regulador ao lado do tubo ganha a haste até ele; longe do tubo ou no fogão, não', () => {
  const p = (k, y) => ({ id: k, k, x: 1, y, dir: [0, -1], h: 50, conteudo: '' }), segs = [[0, 2, 3, 2]], f = (k, y) => D.ateOTubo([p(k, y)], segs)[0].tb;
  assert.deepStrictEqual(f('regulador', 1.96).map(v => +v.toFixed(3)), [1, 2]); assert.strictEqual(f('regulador', 1.5), undefined); assert.strictEqual(f('gas', 1.96), undefined); assert.strictEqual(f('regulador', 2.05), undefined, 'o símbolo já passa pelo tubo');
  const l = []; D.desenharPontos(new Proxy({}, { get: (_, k) => k === 'line' ? (...a) => l.push(a.map(v => +v.toFixed(1)).join()) : k === 'getTextWidth' ? () => 3 : () => {} }), x => x * 30, y => -y * 30, D.ateOTubo([p('regulador', 1.96)], segs), null, globalThis.AsBuiltPrancha, 1, mm => mm); assert.ok(l.includes('30,-60,30,-58.8'), l.join(' '));
});
