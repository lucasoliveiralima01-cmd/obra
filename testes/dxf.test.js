/* Testes do leitor de DXF e do encaixe no IFC. Rodar: node --test testes/*.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert');
require('../dxf-leitor.js'); const D = globalThis.DXFLeitor;
const { planta, eletrica, X } = require('./planta-exemplo.js');

// DXF mínimo: cabeçalho, um bloco (cadeira) inserido girado, linha, polilinha com arco, textos e pilares
const g = pares => pares.map(([c, v]) => c + '\n' + v).join('\n');
const ret = (cam, x0, y0, x1, y1) => [[0, 'LWPOLYLINE'], [8, cam], [90, 4], [70, 1], [10, x0], [20, y0], [10, x1], [20, y0], [10, x1], [20, y1], [10, x0], [20, y1]];
function dxfExemplo(pilares) {
  return g([[0, 'SECTION'], [2, 'HEADER'], [9, '$ACADVER'], [1, 'AC1032'], [9, '$INSUNITS'], [70, 5], [0, 'ENDSEC'],
    [0, 'SECTION'], [2, 'BLOCKS'], [0, 'BLOCK'], [8, '0'], [2, 'CADEIRA'], [10, 0], [20, 0], [0, 'LINE'], [8, '0'], [10, 0], [20, 0], [11, 50], [21, 0], [0, 'ENDBLK'],
    [0, 'BLOCK'], [8, '0'], [2, 'BANCO'], [10, 0], [20, 0], [0, 'LINE'], [8, '0'], [10, 10], [20, 0], [11, 10], [21, 50], [0, 'ENDBLK'], [0, 'ENDSEC'],
    [0, 'SECTION'], [2, 'ENTITIES'],
    [0, 'INSERT'], [8, 'ARQ-Móveis'], [2, 'CADEIRA'], [10, 100], [20, 100], [50, 90],
    [0, 'INSERT'], [8, 'ARQ-Móveis'], [2, 'BANCO'], [10, 300], [20, 100], [41, -1],
    [0, 'LWPOLYLINE'], [8, 'ARQ-Esquadria'], [90, 2], [70, 0], [10, 0], [20, 0], [42, 1], [10, 200], [20, 0],
    [0, 'MTEXT'], [8, 'ARQ-Textos'], [10, 250], [20, 450], [40, 10], [1, '\\pxqc;{\\fArial|b0;DORMIT\\U+00D3RIO}'],
    [0, 'MTEXT'], [8, 'ARQ-Textos'], [10, 250], [20, 420], [40, 8], [1, 'FORRO H=240cm'], [101, 'Embedded Object'], [10, 1], [20, 0], [11, 250], [21, 420],
    [0, 'MTEXT'], [8, 'ARQ-Texto Esquadria'], [10, 250], [20, 310], [40, 7], [1, 'PM11\\POSSO 82,5x213/20'],
    ...pilares.flatMap(([x, y]) => ret('ARQ-Pilares', x - 10, y - 10, x + 10, y + 10)),
    [0, 'ENDSEC'], [0, 'EOF']]);
}

test('DXF: blocos girados, arco pelo bulge, texto do MTEXT limpo', () => {
  const d = D.lerDXF(dxfExemplo([]));
  assert.strictEqual(d.versao, 'AC1032');
  const cad = d.entidades.find(e => e.bloco === 'CADEIRA'); assert.strictEqual(cad.camada, 'ARQ-Móveis', 'herda a camada do INSERT');
  assert.ok(Math.abs(cad.pts[1][0] - 100) < 1e-9 && Math.abs(cad.pts[1][1] - 150) < 1e-9, 'girada 90°: a linha de 50 sobe');
  const esp = d.entidades.find(e => e.bloco === 'BANCO');   // espelhada: só 41 = -1 (o 42 omitido vale 1, não -1)
  assert.deepStrictEqual(esp.pts, [[290, 100], [290, 150]], 'espelhada em x, sem virar de cabeça para baixo');
  const arc = d.entidades.find(e => e.camada === 'ARQ-Esquadria'); assert.ok(arc.pts.length > 5);
  assert.ok(arc.pts.every(p => Math.abs(Math.hypot(p[0] - 100, p[1]) - 100) < 1e-6), 'semicírculo de raio 100 com centro (100, 0)');
  assert.ok(arc.pts.some(p => p[1] < -90), 'bulge 1 (positivo): da esquerda para a direita, passa por baixo');
  assert.deepStrictEqual(d.entidades.filter(e => e.tipo === 'texto').map(e => e.texto), ['DORMITÓRIO', 'FORRO H=240cm', 'PM11\nOSSO 82,5x213/20']);
  assert.ok(d.entidades.filter(e => e.tipo === 'texto').every(e => e.rot === 0), 'texto deitado (o 11/21 depois do 101 não é a direção)');
});

test('DXF: encaixe no IFC pelos pilares (centímetros, girado e deslocado)', () => {
  const pc = [[0, 0], [400, 0], [400, 300], [0, 300], [900, 120]];          // DXF em cm
  const r = 0.3, M = (x, y) => ({ x: 0.01 * (Math.cos(r) * x - Math.sin(r) * y) + 12, y: 0.01 * (Math.sin(r) * x + Math.cos(r) * y) - 7 });
  const ifc = pc.map(([x, y]) => M(x, y)).concat([{ x: 50, y: 50 }]);    // + um pilar que o DXF não tem
  const a = D.alinhar(D.pilaresDXF(D.lerDXF(dxfExemplo(pc))), ifc);
  assert.strictEqual(a.ok, 5); assert.strictEqual(a.escala, 0.01); assert.strictEqual(a.espelho, false);
  const q = D.transformar({ entidades: [{ tipo: 'texto', x: 400, y: 300, h: 10, rot: 0, texto: 't' }] }, a.M)[0], e = M(400, 300);
  assert.ok(Math.abs(q.x - e.x) < 1e-6 && Math.abs(q.y - e.y) < 1e-6 && Math.abs(q.h - 0.1) < 1e-9);
});

test('DXF: nome e forro vão para o cômodo, etiqueta para o vão mais perto, arco dá o lado da porta', () => {
  // planta de exemplo (m): quarto do 01 em cima (y 3,05 a 5,8), porta em x 2 a 3 na divisória y = 3
  const an = { textos: [{ x: 2.5, y: 4.5, h: 0.1, rot: 0, t: 'DORMITÓRIO', esq: false }, { x: 2.5, y: 4.2, h: 0.08, rot: 0, t: 'FORRO H=240cm', esq: false },
    { x: 2.5, y: 3.3, h: 0.07, rot: 0, t: 'PM11\nOSSO 82,5x213/20', esq: true }, { x: 7, y: 3, h: 0.1, rot: 0, t: 'EXAUSTOR', esq: false }],
    fundo: [], arcos: [{ c: [3, 3.05], m: [2.3, 3.75], r: 1 }] };
  const pl = planta(); pl.anot = an;
  const m = X.montarPavimento(pl, [], eletrica(), {});
  const q = m.base.ambientes.find(a => a.apto === '01' && a.nome); assert.strictEqual(q.nome, 'DORMITÓRIO'); assert.strictEqual(q.forro, 240);
  const p = m.base.aberturas.find(a => a.id === 'porta-1'); assert.strictEqual(p.tag, 'PM11 · OSSO 82,5x213/20'); assert.deepStrictEqual(p.giro.h, [3, 3.05]);
  assert.deepStrictEqual(m.base.notas.map(t => t.t), ['EXAUSTOR']);
  require('../asbuilt-prancha.js'); const AP = globalThis.AsBuiltPrancha;
  const gab = Object.assign({}, m.base, { disciplina: 'eletrica', pontos: m.pontos.eletrica, niveis: [{ id: 'dis', nome: 'P', elev: 0 }] });
  const v = AP.montarApto(gab, '01', null, {}).vaos.find(x => x.id === 'porta-1');
  assert.strictEqual(v.dob, 1, 'dobradiça em x = 3 (centro do arco), não pela regra'); assert.strictEqual(v.sg, 1, 'abre para o quarto');
});
