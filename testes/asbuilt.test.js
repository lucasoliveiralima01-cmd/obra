/* Testes do as-built (recorte dos apartamentos e paredes movidas). Rodar: node --test testes/ */
'use strict';
const test = require('node:test'), assert = require('node:assert');
const { planta, eletrica, X } = require('./planta-exemplo.js');
require('../asbuilt-prancha.js'); require('../ifc-leitor.js');
const AP = globalThis.AsBuiltPrancha, G = require('./gerar-ifc.js');

const pav = () => X.montarPavimento(planta(), [], eletrica(), {});
const gabDe = m => Object.assign({}, m.base, { disciplina: 'eletrica', pontos: m.pontos.eletrica, niveis: [{ id: 'dis', nome: 'Piso', elev: 0 }] });
const apto = (m, pos) => m.base.aptos.find(a => a.pos === pos);
const maxX = w => Math.max(...w.segs.flatMap(s => [s[0], s[2]])), minX = w => Math.min(...w.segs.flatMap(s => [s[0], s[2]]));

test('cômodo sem nenhum ponto entra no apartamento pela porta', () => {
  const a = apto(pav(), '01');
  assert.strictEqual(a.ambientes, 2);
  assert.ok(AP.dentro(2.5, 4.5, a.poly), 'o quarto (y > 3) faz parte do recorte do 01');
});

test('lotes dos apartamentos não se sobrepõem: divisa no meio da parede', () => {
  const m = pav(), a = apto(m, '01'), b = apto(m, '02');
  assert.ok(AP.dentro(4.95, 3, a.divisa) && !AP.dentro(4.95, 3, b.divisa), 'meia parede do lado do 01');
  assert.ok(AP.dentro(5.05, 3, b.divisa) && !AP.dentro(5.05, 3, a.divisa), 'meia parede do lado do 02');
});

test('hidráulica na face da divisa vai para o apartamento do lado certo', () => {
  const p = (id, x) => ({ id, k: 'agua', x, y: 3, z0: 0.5, z1: 0.6, conteudo: 'Água fria', circ: [] });
  const m = X.montarPavimento(planta(), [], eletrica(), { hidraulica: { pontos: [p('h1', 4.87), p('h2', 5.13)] } });
  const h = Object.fromEntries(m.pontos.hidraulica.map(q => [q.id, q.apto]));
  assert.deepStrictEqual(h, { h1: '01', h2: '02' });
});

test('prancha: parede comprida (fachada) é cortada no apartamento, não some nem invade o vizinho', () => {
  const g = AP.montarApto(gabDe(pav()), '01', null, {});
  const sul = g.paredes.find(w => w.id === 'ext-sul'), norte = g.paredes.find(w => w.id === 'ext-norte');
  assert.ok(sul && norte, 'as duas fachadas aparecem');
  assert.ok(maxX(sul) < 5.3 && maxX(norte) < 5.3, 'param logo depois da divisa (vão de 10 m não entra inteiro)');
  assert.ok(sul.segs.length >= 3 && norte.segs.length >= 3, 'face de dentro e de fora');
  const div = g.paredes.find(w => w.id === 'divisa'); assert.ok(minX(div) <= 4.9 + 1e-6 && maxX(div) >= 5.1 - 1e-6, 'divisa inteira');
});

test('parede movida: a que encosta nela estica ou encurta junto; os pontos dela acompanham', () => {
  const gab = gabDe(pav()), pano = gab.paredes.find(w => w.id === 'divisa').pano;
  // desloc -5: a divisa vai 5 cm para a direita (o cômodo do 01 fica 5 cm maior)
  const g = AP.montarApto(gab, '01', { paredes: { [pano]: { desloc: -5 } } }, {});
  const div = g.paredes.find(w => w.id === 'divisa'), b = g.paredes.find(w => w.id === 'div-b'), a = g.paredes.find(w => w.id === 'div-a');
  assert.ok(Math.abs(minX(div) - 4.95) < 1e-6 && div.mov);
  assert.ok(Math.abs(maxX(b) - 4.95) < 1e-6 && b.estendida, 'divisória esticou até a parede');
  assert.ok(!a.mov, 'a outra metade (do outro lado da porta) não encosta: fica');
  const p = g.pontos.find(q => q.id === 'e2'); assert.ok(Math.abs(p.x - (p.x0 + 0.05)) < 1e-6, 'tomada da divisa andou junto');
  // e para o outro lado: parede 5 cm para dentro, a divisória encurta
  const g2 = AP.montarApto(gab, '01', { paredes: { [pano]: { desloc: 5 } } }, {});
  assert.ok(Math.abs(maxX(g2.paredes.find(w => w.id === 'div-b')) - 4.85) < 1e-6);
});

test('medida interna de projeto entre parede e a parede em frente', () => {
  const gab = gabDe(pav()), geo = AP.montarApto(gab, '01', null, {});
  const pano = gab.paredes.find(w => w.id === 'divisa').pano;
  const mi = AP.medidaInterna(geo, pano, 5, 1.5, null);
  assert.ok([mi.mais, mi.menos].includes(470), 'da face da divisa (4,90) até a face da parede oeste (0,20) = 470 cm');
});

test('recortar: segmento que atravessa o polígono fica só com o trecho de dentro', () => {
  const P = [[0, 0], [1, 0], [1, 1], [0, 1]];
  // com a folga de 6 cm da borda
  assert.deepStrictEqual(AP.recortar([-1, 0.5, 2, 0.5], P).map(s => s.map(v => +v.toFixed(3))), [[-0.06, 0.5, 1.06, 0.5]]);
  // correndo por fora, paralelo à borda e a 2 cm dela: só o trecho ao lado do polígono
  assert.deepStrictEqual(AP.recortar([-1, 1.02, 5, 1.02], P).map(s => s.map(v => +v.toFixed(2))), [[-0.06, 1.02, 1.06, 1.02]]);
  assert.deepStrictEqual(AP.recortar([2, 2, 3, 3], P), []);
});

test('ponta a ponta: IFCs gerados (4 apartamentos, com revestimentos) passam pelo leitor e pelo extrator', async () => {
  const arq = await IFCReader.readIFC(G.arquitetura(), {}), ele = await IFCReader.readIFC(G.eletrica(), {});
  const L = X.niveis(arq); assert.strictEqual(L.length, 1); assert.ok(L[0].paredes >= 30, 'a tela só processa pavimentos com 30+ paredes');
  const pl = X.planta(arq, L[0], {}); assert.strictEqual(pl.panos.length, 14, 'núcleo + 2 revestimentos = 1 pano'); assert.strictEqual(pl.aberturas.length, 2);
  const D = await X.lerDisciplina(ele, L, 'eletrica', {}); const r = D.por.get(L[0].num);
  assert.ok(r.pontos.every(p => p.apto && p.via === 'rede'), 'todos os pontos ligados ao quadro pela rede');
  const m = X.montarPavimento(pl, [], r, {});
  assert.deepStrictEqual(m.base.aptos.map(a => [a.pos, a.ambientes]), [['01', 2], ['02', 1], ['03', 2], ['04', 1]]);
  // revestimento externo da fachada (1 cm por fora do contorno) não pode seguir para dentro do vizinho
  const gab = Object.assign({}, m.base, { disciplina: 'eletrica', pontos: m.pontos.eletrica, niveis: [{ id: 'dis', nome: 'P', elev: 0 }] });
  for (const pos of ['01', '03']) { const g = AP.montarApto(gab, pos, null, {}), mx = Math.max(...g.paredes.map(maxX)); assert.ok(mx < 5.3, pos + ': paredes terminam na divisa (até x ' + mx.toFixed(2) + ')'); }
});

// variações da planta de exemplo com o que apareceu nos IFCs reais (apto 402)
const comParedes = (tira, poe) => { const pl = planta(); const ps = pl.paredes.filter(p => !tira.includes(p.id)).map(p => Object.assign({}, p, { ax: X.eixoDe(p.sec) }));
  for (const [id, x0, y0, x1, y1] of poe) { const sec = [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]]; ps.push({ id, tipo: 'Alvenaria', larg: Math.min(x1 - x0, y1 - y0), sec, ax: X.eixoDe(sec) }); }
  const panos = X.panosDe(ps); pl.paredes = ps.map(p => ({ id: p.id, pano: panos.find(q => q.membros.includes(p.id)).id, tipo: p.tipo, larg: p.larg, sec: p.sec })); pl.panos = panos; pl.bbox = [-0.5, 0, 10, 6]; return pl; };
const comprimento = w => w ? w.segs.reduce((s, q) => s + Math.hypot(q[2] - q[0], q[3] - q[1]), 0) : 0;

test('fachada com revestimento afastado da parede (mais de 30 cm da face de dentro): o revestimento sai inteiro', () => {
  const m = X.montarPavimento(comParedes([], [['rev-oeste', -0.35, 0, -0.33, 6]]), [], eletrica(), {});
  const g = AP.montarApto(gabDe(m), '01', null, {}), rev = g.paredes.find(w => w.id === 'rev-oeste');
  assert.ok(comprimento(rev) > 2 * 5.9, 'as duas faces do revestimento, de ponta a ponta (' + comprimento(rev).toFixed(2) + ' m)');
});

test('divisa com duas paredes e folga entre elas: cada apartamento desenha só a sua', () => {
  const m = X.montarPavimento(comParedes(['divisa'], [['div-01', 4.8, 0.2, 4.9, 5.8], ['div-02', 5.1, 0.2, 5.2, 5.8]]), [], eletrica(), {});
  const tem = (pos, id) => comprimento(AP.montarApto(gabDe(m), pos, null, {}).paredes.find(w => w.id === id)) > 0.01;
  assert.ok(tem('01', 'div-01') && !tem('01', 'div-02'), '01: a sua parede, não a do 02');
  assert.ok(tem('02', 'div-02') && !tem('02', 'div-01'), '02: a sua parede, não a do 01');
});

test('parede cortada só no comprimento: a face de fora sai junto com a de dentro', () => {
  const P = [[0, 0], [1, 0], [1, 1], [0, 1]];
  // parede de 20 cm atravessando a borda de cima: face de dentro em y 0,95, face de fora em y 1,15 (fora do contorno)
  const pn = { d: [1, 0], s0: 0.2, s1: 0.8, n0: 0.95, n1: 1.15, esp: 0.2 };
  const tr = AP.faixasNoPoligono(pn, P), fora = AP.recortarNoEixo([0.2, 1.15, 0.8, 1.15], pn, tr);
  assert.strictEqual(fora.length, 1); assert.ok(Math.abs(fora[0][2] - fora[0][0] - 0.6) < 1e-6, 'face de fora inteira');
  assert.deepStrictEqual(AP.recortar([0.2, 1.15, 0.8, 1.15], P), [], 'o recorte simples perdia essa face');
});

test('sacada corrida com guarda-corpo: cada apartamento fica com o seu trecho', () => {
  const pl = planta(); pl.bbox = [0, -0.7, 10, 6];
  const r = (x0, y0, x1, y1) => [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]];
  pl.outros = [{ id: 'gc', sec: [...r(1, -0.65, 1.05, 0), ...r(1, -0.65, 9, -0.6), ...r(8.95, -0.65, 9, 0)] }];
  pl.aberturas.push({ id: 'jan-1', k: 'janela', nome: 'Janela de correr', sec: [], ret: [2, 0, 3, 0.2] }, { id: 'jan-2', k: 'janela', nome: 'Janela de correr', sec: [], ret: [7, 0, 8, 0.2] });
  const m = X.montarPavimento(pl, [], eletrica(), {}), gab = gabDe(m);
  const xs = pos => AP.montarApto(gab, pos, null, {}).outros.flat().flatMap(s => [s[0], s[2]]);
  const a = xs('01'), b = xs('02');
  assert.ok(a.length && Math.min(...a) <= 1.001 && Math.max(...a) > 4.7 && Math.max(...a) < 5.3, '01: do canto até a divisa');
  assert.ok(b.length && Math.max(...b) >= 8.999 && Math.min(...b) > 4.7 && Math.min(...b) < 5.3, '02: da divisa até o canto');
});

test('arquitetônico: cotas internas de cada cômodo, com a parede movida', () => {
  const gab = gabDe(pav()), pano = gab.paredes.find(w => w.id === 'divisa').pano;
  const med = uni => AP.cotasAmbientes(AP.montarApto(gab, '01', uni, {})).map(r => r.cotas.map(c => c.cm).sort((a, b) => a - b));
  assert.deepStrictEqual(med(null), [[275, 470], [275, 470]], 'sala e quarto: 4,70 x 2,75 (faces 0,20 a 4,90 e 0,20 a 2,95 / 3,05 a 5,80)');
  assert.deepStrictEqual(med({ paredes: { [pano]: { desloc: 3 } } }), [[275, 467], [275, 467]], 'divisa 3 cm para dentro: os dois cômodos encolhem');
});

test('porta de giro: abre para o cômodo menor, com a dobradiça do lado da parede mais perto', () => {
  const v = AP.montarApto(gabDe(pav()), '01', null, {}).vaos.find(q => q.id === 'porta-1');
  assert.strictEqual(v.tipo, 'giro'); assert.strictEqual(v.sg, 1, 'abre para o quarto (em cima), que é menor que a sala');
  assert.strictEqual(v.dob, 0, 'dobradiça em x = 2 (1,8 m da parede oeste; o outro lado fica a 1,9 m da divisa)');
});
