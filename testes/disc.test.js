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

test('desenho das máquinas: blocos do DXF casam com os pontos do IFC pelo deslocamento que mais se repete', () => {
  // três condensadoras no IFC (base = IFC deslocado de -10, 0); no DXF (cm) as mesmas deslocadas de +50 m e um bloco a mais longe
  const M = [1, 0, 0, 1, -10, 0], pts = [[12, 3], [14, 3], [16, 5]].map(([x, y], i) => ({ id: 'c' + i, k: 'condensadora', x: x - 10, y, dir: [0, 1] }));
  const caixa = (cx, cy, peca) => ({ tipo: 'linha', bloco: 'B2P-UNIDADE CONDENSADORA - 18', peca, pts: [[cx - 50, cy - 30], [cx + 50, cy - 30], [cx + 50, cy + 30], [cx - 50, cy + 30], [cx - 50, cy - 30]] });
  const dxf = { entidades: [caixa(6200, 300, 1), caixa(6400, 300, 2), caixa(6600, 500, 3), caixa(9000, 900, 4), { tipo: 'linha', bloco: 'VENTILADOR', peca: 1, pts: [[6190, 300], [6210, 300]] }] };
  const maq = D.maquinasDXF(dxf, 0.01); assert.strictEqual(maq.length, 4); assert.strictEqual(maq[0].linhas.length, 2, 'o sub-bloco do ventilador vem junto');
  assert.strictEqual(D.anexarDesenhos(pts, maq, M), 3);
  assert.deepStrictEqual(pts[0].desenho[0][0], [-0.5, -0.3], 'o desenho fica relativo ao ponto, em metros');
});

test('símbolos de gás e hidráulica: símbolo ou sigla do tipo (não "?"); exaustão separada da grelha; aparelho do ponto de gás', () => {
  require('../asbuilt-prancha.js'); const AP = globalThis.AsBuiltPrancha, txt = [];
  const pdf = new Proxy({}, { get: (o, k) => k === 'text' ? t => txt.push(t) : () => {} });
  const ps = [{ k: 'gas', conteudo: 'Ponto de gás 1/2"', h: 48 }, { k: 'ventilacao', conteudo: 'Terminal de exaustão', h: 249 }, { k: 'ventilacao', conteudo: 'Grelha de ventilação', h: 1 }, { k: 'esgoto', conteudo: 'Esgoto', h: 50 }];
  ps.forEach(p => AP.simbNBR(pdf, p, 0, 0, [1, 0], 1, [0, 0, 0]));
  assert.deepStrictEqual(txt, ['G', 'EX', 'ES'], 'grelha: desenho das aletas, sem letra');
  assert.deepStrictEqual(AP.legendaNBR(ps).map(i => i.t), ['Ponto de gás (fogão)', 'Terminal de exaustão (chaminé)', 'Grelha de ventilação', 'Esgoto']);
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
