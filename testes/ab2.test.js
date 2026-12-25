/* Testes do As-built 2 (base do tipo pelo DXF e folha NBR). Rodar: node --test testes/*.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert');
require('../dxf-leitor.js'); require('../ab2-base.js'); require('../ab2-prancha.js'); require('../ab2-cotas.js');
const B = globalThis.AB2Base, F = globalThis.AB2Prancha, G = require('./gerar-dxf.js');
const base = () => B.montarBase(DXFLeitor.lerDXF(G.dxf()));

test('base: unidade pelo tamanho do prédio (cabeçalho errado), peças por família, textos classificados', () => {
  const b = base();
  assert.strictEqual(b.unidade, 0.01, 'cm, apesar do $INSUNITS = 1 (polegada)');
  assert.deepStrictEqual(b.bb, [0, 0, 10, 6]);
  assert.deepStrictEqual(b.pecas.map(p => p.fam).sort(), ['Móveis (outros)', 'Sofá', 'Vaso sanitário'], 'a mesa (polilinha solta na camada de móveis) também é peça');
  const k = Object.fromEntries(b.textos.map(t => [t.t.split('\n')[0], t.k]));
  assert.deepStrictEqual(k, { APTOS: 'apto', 'DORMITÓRIO': 'nome', ESTAR: 'nome', 'CIRCULAÇÃO': 'nome', PM01: 'etiqueta' });
});

test('finais: pelos títulos; cômodos ligados por porta; closet sem porta entra; circulação fica de fora', () => {
  const b = base(), fs = B.proporFinais(b);
  assert.deepStrictEqual(fs.map(f => [f.final, f.pavs]), [['01', [1, 2, 3]], ['02', [1, 2, 3]]]);
  const [a, c] = fs, d = (x, y, f) => B.dentro(x, y, f.poly);
  assert.ok(d(1.5, 4.5, a) && d(3.8, 5.0, a), '01: sala e dormitório (pela porta)');
  assert.ok(d(4.65, 4.2, a), '01: closet sem porta, cercado só pelo 01');
  assert.ok(!d(1.5, 2.0, a) && !d(1.5, 2.0, c), 'circulação: de ninguém');
  assert.ok(d(7.5, 4.5, c) && !d(7.5, 4.5, a) && !d(3.8, 5, c));
  assert.ok(d(4.99, 4.5, a) && d(4.99, 4.5, c), 'a parede de divisa entra inteira nos dois');
});

test('contorno exato: reto, em cima das faces de fora, com a laje técnica; a divisa inteira nos dois; nenhuma ponta de parede solta', () => {
  const b = base(), fs = B.proporFinais(b), [a, c] = fs, dist = (x, y, q) => { const ex = q[2] - q[0], ey = q[3] - q[1], t = Math.max(0, Math.min(1, ((x - q[0]) * ex + (y - q[1]) * ey) / (ex * ex + ey * ey || 1e-12))); return Math.hypot(x - q[0] - t * ex, y - q[1] - t * ey); };
  assert.ok(a.exato && c.exato); assert.ok(a.poly.length <= 10 && c.poly.length <= 6, 'poucos cantos: ' + [a.poly.length, c.poly.length]);
  assert.ok(B.dentro(2, 6.3, a.poly), 'a laje técnica é do 01'); assert.ok(!B.dentro(2, 6.3, c.poly));
  assert.ok(a.poly.concat(c.poly).every(p => p[0] >= -0.001 && p[0] <= 10.001 && p[1] >= 3.499 && p[1] <= 6.601), 'nada além das faces: ' + JSON.stringify([a.poly, c.poly]));
  for (const f of fs) { const r = B.recorteFinal(b, f.poly, f.exato), pega = k => r.linhas.filter(l => k.includes(l.cat)).flatMap(l => l.segs), todos = pega(['parede', 'pilar', 'esquadria']);
    for (const x of [4.92, 5.07]) assert.ok(pega(['parede']).filter(s => Math.abs(s[0] - x) < 0.01 && Math.abs(s[2] - x) < 0.01).reduce((t, s) => t + Math.abs(s[3] - s[1]), 0) > 2, f.final + ': a face da divisa em x = ' + x);
    for (const s of pega(['parede'])) for (const [x, y] of [[s[0], s[1]], [s[2], s[3]]]) assert.ok(todos.some(q => q !== s && dist(x, y, q) < 0.01), f.final + ': ponta solta em ' + [x, y]); }
});

test('recorte de um final: linhas cortadas no contorno, peças e textos de dentro', () => {
  const b = base(), [a] = B.proporFinais(b), r = B.recorteFinal(b, a.poly);
  assert.deepStrictEqual(r.pecas.map(p => p.fam), ['Vaso sanitário']);
  assert.ok(r.textos.some(t => t.t === 'DORMITÓRIO') && !r.textos.some(t => t.t === 'CIRCULAÇÃO'));
  assert.ok(r.linhas.every(l => l.segs.every(s => s[0] < 5.65 && s[2] < 5.65)), 'do 02, no máximo a fachada até 50 cm além da divisa');
  assert.ok(r.linhas.some(l => l.cat === 'parede' && l.segs.some(s => Math.abs(s[0] - 5.07) < 0.01 && Math.abs(s[2] - 5.07) < 0.01)), 'a face do lado do 02 da parede de divisa sai');
  assert.ok(!r.linhas.some(l => l.segs.some(s => Math.max(s[0], s[2]) > 5.12 && Math.min(s[1], s[3]) > 4.45 && Math.max(s[1], s[3]) < 4.65)), 'a parede do 02 que nasce na divisa não aparece no 01');
  const Q = [[0, 0], [1, 0], [1, 1], [0, 1]], arred = l => l.map(s => s.map(v => +v.toFixed(3)));
  assert.deepStrictEqual(arred(B.cortarSeg([-1, 0.5], [2, 0.5], Q)), [[-0.08, 0.5, 1.08, 0.5]], 'corta com 8 cm de folga');
  assert.deepStrictEqual(arred(B.cortarSeg([-3, 1.03], [9, 1.03], Q)), [[-0.074, 1.03, 1.074, 1.03]], 'face de fora (3 cm fora do contorno): fica o trecho ao lado, inteiro');
});

test('folha NBR: margens, selo de 178 mm, dobras do A3, escala que cabe', () => {
  const a3 = F.folha('a3', 'paisagem'), a4 = F.folha('a4', 'retrato');
  assert.deepStrictEqual(a3.quadro, [25, 10, 385, 277], 'A3: 25 à esquerda, 10 nas outras');
  assert.deepStrictEqual(a4.quadro, [25, 7, 178, 283], 'A4: 25 à esquerda, 7 nas outras');
  assert.strictEqual(a3.selo[2], 178); assert.strictEqual(a3.selo[0] + a3.selo[2], 410, 'selo encostado no canto inferior direito');
  assert.deepStrictEqual(a3.dobras, [235, 117.5], 'A3 dobra a 185 mm da direita e o resto ao meio');
  assert.strictEqual(F.escalaQueCabe(10, 6, a3.area), 30); assert.strictEqual(F.escalaQueCabe(10, 6, a4.area), 60);
  // cabe em 1:35 e não em 1:30: sai 1:35 (antes a lista pulava de 1:25 para 1:50)
  const w35 = a3.area[2] * 35 / 1000 - 0.01; assert.strictEqual(F.escalaQueCabe(w35, 2, a3.area), 35);
});

test('selo: assinatura dentro da caixa dela, ART e folha escritas; sem assinatura, o espaço fica vazio', () => {
  const pdf = () => { const l = [], im = []; return { l, im, getImageProperties: () => ({ width: 700, height: 240 }), addImage: (s, ...r) => im.push([s, ...r]), text: (t, x, y) => l.push([String(t), x, y]), getTextWidth: t => t.length * 1.8,
    ...Object.fromEntries(['setDrawColor', 'setLineWidth', 'setFont', 'setFontSize', 'setTextColor', 'rect', 'line'].map(k => [k, () => {}])) }; };
  const r = [107, 151, 178, 52], d = { conteudo: 'Planta', unidade: '401', art: 'SI123', folha: '2/4', numero: '401-ELE-01', responsavel: 'Fulano', registro: 'CREA 1' }, a = pdf(), b = pdf();
  F.selo(a, r, { ...d, assinatura: 'png' }); F.selo(b, r, d); assert.deepStrictEqual(b.im, []);
  const [, x, y, w, h] = a.im[0]; assert.ok(Math.abs(w / h - 700 / 240) < 1e-6, 'sem deformar'); const rot = a.l.find(t => t[0] === 'Assinatura');
  assert.ok(x >= rot[1] && x + w <= r[0] + r[2] && y >= rot[2] && y + h <= r[1] + r[3], 'dentro da caixa: ' + [x, y, w, h]);
  for (const t of ['AS BUILT', 'ART ou RRT', 'SI123', 'Folha', '2/4', '401-ELE-01', 'Fulano', 'CREA 1']) assert.ok(a.l.some(v => v[0] === t), 'falta no selo: ' + t);
});

test('prancha: nenhuma letra abaixo de 2,5 mm, nada fora da margem, e a escala que não cabe dá lugar à que cabe', () => {
  const rec = { bb: [0, 0, 9, 6], pecas: [], textos: [{ k: 'nome', t: 'ESTAR', x: 2, y: 2, h: 0.05, rot: 0 }], linhas: [{ cat: 'parede', segs: [[0, 0, 9, 0], [9, 0, 9, 6]], pts: [] }] };
  const chave = { sel: '01', linhas: [[0, 0, 9, 6]], finais: [{ final: '01', poly: [[0, 0], [9, 0], [9, 6]] }] }, d = { unidade: '401', conteudo: 'Planta', responsavel: 'Nome muito comprido '.repeat(9), data: '01/01/2027' };
  for (const formato of ['a3', 'a4']) for (const orient of ['paisagem', 'retrato']) { let fs = 0; const alt = [], ts = [], pdf = { setFontSize: v => { fs = v; }, getTextWidth: t => t.length * fs * 0.2, splitTextToSize: t => [t], text: (t, x, y) => { alt.push(fs * 0.7 * 0.3528); ts.push([t, x, y]); }, ...Object.fromEntries(['setDrawColor', 'setFillColor', 'setLineWidth', 'setFont', 'setTextColor', 'rect', 'line', 'lines', 'circle'].map(k => [k, () => {}])) };
    const r = F.prancha(pdf, { formato, orient, recorte: rec, escala: 10, chave, norte: '30', notas: ['Nota'], revisoes: [['R00', '01/01/2027', 'Emissão inicial'], ['R01', '02/01/2027', 'Cozinha']], d }), q = r.folha.quadro;
    assert.ok(Math.min(...alt) > 2.499, formato + ' ' + orient + ': letra de ' + Math.min(...alt)); assert.ok(r.naoCabe && r.escala > 10 && r.coube, 'escala 1:10 não cabe');
    for (const [t, x, y] of ts) assert.ok(x > q[0] && x < q[0] + q[2] && y > q[1] && y < q[1] + q[3], 'fora da margem: ' + t); for (const t of ['N', 'R01', 'Cozinha']) assert.ok(ts.some(v => v[0] === t), 'falta ' + t); }
});

test('texto girado e centralizado: o meio do texto fica no ponto pedido, como na pré-visualização', () => {
  const v = [], pdf = F.centrarGirado({ text: (...a) => v.push(a), getTextWidth: () => 6 }), o = { align: 'center' };
  pdf.text('537', 50, 80, { ...o, angle: 90 }); pdf.text('302', 50, 80, { ...o, angle: 0 });
  assert.ok(Math.abs(v[0][1] - 50) < 1e-9 && v[0][2] === 83 && !v[0][3].align, 'de pé: começa 3 mm abaixo do ponto'); assert.deepStrictEqual(v[1], ['302', 50, 80, { ...o, angle: 0 }], 'deitado: o jsPDF já acerta');
});

test('laje técnica: linha solta para fora da fachada entra quando o contorno a cobre; cortada pelo contorno, não', () => {
  const b = base(), [f] = B.proporFinais(b), laje = r => r.linhas.flatMap(l => l.segs).filter(s => s[1] > 6.05 || s[3] > 6.05);
  const curto = f.poly.map(p => [p[0], Math.min(p[1], 6)]); assert.strictEqual(laje(B.recorteFinal(b, curto)).length, 0, 'contorno só até a fachada: a laje não entra');
  const P = f.poly.map(p => [p[0], p[1] > 5.5 ? 6.8 : p[1]]), r = B.recorteFinal(b, P);
  assert.strictEqual(laje(r).length, 3, 'as 3 linhas do U (2 laterais e a frente)');
  assert.ok(r.extFora.length >= 3, 'e marcadas como "para fora" (para o reparo dos desenhos já preparados)');
  const meio = P.map(p => [p[0], p[1] > 5.5 ? 6.3 : p[1]]);
  assert.strictEqual(laje(B.recorteFinal(b, meio)).filter(s => Math.abs(s[1] - s[3]) < 1e-9 && s[1] > 6.05).length, 0, 'contorno no meio da laje: a frente fica fora e as laterais cortadas não entram');
});

test('arco de porta solto (camada de esquadria) inteiro dentro do contorno fica inteiro, mesmo sem cômodo do apto a 60 cm', () => {
  // arco na circulação (que não é do 01), com o contorno puxado até ele: o filtro do vizinho cortava trechos assim
  const b = base(), [f] = B.proporFinais(b), arco = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI / 2; arco.push([1.0 + 0.5 * Math.cos(a), 1.9 + 0.5 * Math.sin(a)]); }
  b.linhas.push({ cat: 'esquadria', pts: arco, fechado: false, peca: 0 });
  const P = f.poly.map(p => [p[0], p[1] < 3.7 ? 1.7 : p[1]]), r = B.recorteFinal(b, P), l = r.linhas.find(x => x.pts === arco);
  assert.ok(l && l.segs.length === 12, 'os 12 trechos do arco: ' + (l ? l.segs.length : 0));
});

test('pilar dividido entre dois finais: o pedaço de dentro do contorno sai cheio', () => {
  const pil = [[4, 0], [6, 0], [6, 1], [4, 1], [4, 0]], P = [[0, 0], [5, 0], [5, 3], [0, 3]];
  const q = B.pedacoPilar(pil, P); assert.ok(q, 'tem pedaço');
  const xs = q.map(v => v[0]), ys = q.map(v => v[1]);
  assert.deepStrictEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [4, 5, 0, 1], 'só a metade de dentro (x de 4 a 5)');
  assert.strictEqual(B.pedacoPilar(pil, [[0, 0], [3, 0], [3, 3], [0, 3]]), null, 'fora do contorno: nada');
  // contorno com reentrância (côncavo): continua certo
  const L = [[0, 0], [5, 0], [5, 0.5], [4.5, 0.5], [4.5, 3], [0, 3]], q2 = B.pedacoPilar(pil, L), a = Math.abs(q2.slice(0, -1).reduce((t, v, i, arr) => { const w = arr[(i + 1) % arr.length]; return t + v[0] * w[1] - w[0] * v[1]; }, 0) / 2);
  assert.ok(Math.abs(a - 0.75) < 1e-6, 'área do pedaço com a reentrância: ' + a);
});

test('localização por pavimento: só os finais que existem nele, e o corredor dos outros não sobra', () => {
  const q = (x0, x1, pavs, final) => ({ final, pavs, poly: [[x0, 2], [x1, 2], [x1, 6], [x0, 6]] }), fs = [q(0, 5, [2, 3], '01'), q(5, 20, [3], '02')], ls = [[0, 6, 20, 6], [0, 1, 20, 1], [0, 3, 0, 5]];
  assert.strictEqual(F.chavePav(ls, fs, 3, B.dentro).linhas, ls, 'com todos: a planta toda');
  const k = F.chavePav(ls, fs, 2, B.dentro); assert.deepStrictEqual(k.finais.map(f => f.final), ['01']); assert.ok(k.linhas.every(l => Math.max(l[0], l[2]) < 5.11), JSON.stringify(k.linhas)); assert.strictEqual(k.linhas.length, 2, 'a fachada do 01, cortada, e a lateral');
  assert.deepStrictEqual(F.meio([[0, 0], [1, 0], [2, 0], [2, 2], [0, 2]]).map(v => +v.toFixed(6)), [1, 1], 'canto a mais não puxa o número');
});

test('nomes dos cômodos: banho com porta só para o dormitório é o da suíte; na dúvida, número; nome dado à mão fica', () => {
  // embaixo: dormitório 1 e sala; em cima: banho A, banho B e dormitório 2. Portas: [x, y, direção da parede] com vão de 80 cm
  const planta = portas => { const W = (a, b) => { const h = a[1] === b[1] ? 0 : 1, vs = portas.filter(p => (p[2] === 'h' ? 0 : 1) === h && (h ? p[0] === a[0] && p[1] > a[1] && p[1] < b[1] : p[1] === a[1] && p[0] > a[0] && p[0] < b[0])), o = []; let q = a; for (const p of vs) { const e = p.slice(0, 2); e[h] += 0.8; o.push([q, p.slice(0, 2)]); q = e; } return o.concat([[q, b]]).map(pts => ({ cat: 'parede', pts })); };
    const arco = p => ({ cat: 'esquadria', pts: Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Math.PI / 2; return p[2] === 'h' ? [p[0] + 0.8 * Math.cos(a), p[1] - 0.8 * Math.sin(a)] : [p[0] + 0.8 * Math.sin(a), p[1] + 0.8 * Math.cos(a)]; }) }), T = (t, x, y, m) => Object.assign({ id: t + x, k: 'nome', t, x, y, h: 0.1 }, m), vaso = (x, y) => ({ fam: 'Vaso sanitário', c: [x, y], linhas: [[[x, y], [x + 0.3, y + 0.3]]] });
    return { bb: [0, 0, 8, 5], linhas: [W([0, 0], [8, 0]), W([0, 3], [8, 3]), W([0, 5], [8, 5]), W([0, 0], [0, 5]), W([8, 0], [8, 5]), W([3, 0], [3, 5]), W([5, 3], [5, 5])].flat().concat(portas.map(arco)), pecas: [vaso(1, 4), vaso(4, 4)], textos: [T('BANHO', 1, 4.5), T('BANHO', 4, 4.5), T('DORMITÓRIO', 1.5, 1.5), T('ESTAR', 6, 1), T('DORMITÓRIO', 6.5, 4)] }; };
  const P = [[0, 0], [8, 0], [8, 5], [0, 5]], roda = (b, t) => B.nomear(b, P, t || b.textos), n = l => l.map(t => t.t.replace('\n', ' ')), sala = [3, 1, 'v'], b = planta([[1, 3, 'h'], [3.5, 3, 'h'], [5, 3.5, 'v'], sala]), r = roda(b);
  assert.deepStrictEqual(n(r), ['BANHO SUÍTE', 'BANHO SOCIAL', 'SUÍTE', 'ESTAR', 'DORMITÓRIO']); assert.deepStrictEqual(r.map(t => t.id), b.textos.map(t => t.id)); assert.deepStrictEqual(roda(b, r), r, 'de novo: nada muda');
  assert.deepStrictEqual(n(roda(planta([[1, 3, 'h'], [5, 3.5, 'v'], sala]))), ['BANHO 1', 'BANHO 2', 'DORMITÓRIO 2', 'ESTAR', 'DORMITÓRIO 1'], 'os dois banhos só para dormitório: dúvida');
  const mao = roda(b, b.textos.map(t => t.t === 'DORMITÓRIO' && t.x < 3 ? Object.assign({}, t, { t: 'QUARTO MASTER', mao: 1 }) : t)); assert.deepStrictEqual(n(mao).slice(0, 3), ['BANHO SUÍTE', 'BANHO SOCIAL', 'QUARTO MASTER']);
});

test('contorno exato: pilar com a maior parte no apartamento entra inteiro; a laje técnica sem nome no projeto ganha o nome', () => {
  const b = base(), pil = y => ({ cat: 'pilar', fechado: true, pts: [[2, y], [2.2, y], [2.2, 4], [2, 4], [2, y]] }), com = y => { const b2 = Object.assign({}, b, { linhas: b.linhas.concat(pil(y)) }); return B.proporFinais(b2)[0].poly; };
  assert.ok(!B.dentro(2.1, 3.3, B.proporFinais(b)[0].poly)); assert.ok(B.dentro(2.1, 3.3, com(3.25)), '1/3 dele no corredor: entra inteiro'); assert.ok(!B.dentro(2.1, 2.7, com(2.2)), 'quase todo no corredor: cortado na parede');
  const [a, c] = B.proporFinais(b), sem = Object.assign({}, b, { textos: b.textos.filter(t => !/LAJE/.test(t.t)) }), lajes = P => B.recorteFinal(sem, P, 1).textos.filter(t => t.t === 'LAJE TÉCNICA');
  assert.strictEqual(lajes(a.poly).length, 1); assert.ok(lajes(a.poly)[0].y > 6 && !lajes(a.poly)[0].rot); assert.strictEqual(lajes(c.poly).length, 0);
});

test('selo: nome comprido quebra em duas linhas sem cortar; registro e ART inteiros; avisa o que não coube; vazio não imprime texto de exemplo', () => {
  let fs = 0; const ts = [], pdf = { getTextWidth: t => t.length * fs * 0.18, setFontSize: v => { fs = v; }, text: t => ts.push([String(t), fs]), ...Object.fromEntries(['setDrawColor', 'setLineWidth', 'setFont', 'setTextColor', 'rect', 'line'].map(k => [k, () => {}])) };
  const faz = d => { ts.length = 0; const h = F.alturaSelo(pdf, d); return [F.selo(pdf, [0, 0, 178, h], d).corta, h]; }, tudo = () => ts.map(t => t[0]).join(' ');
  const resp = 'Nome Completo Muito Comprido do Responsável Técnico Pela Obra Toda', reg = 'Engenheiro Civil e de Segurança do Trabalho, CREA/RS 000000-D, visto CREA/SC 111111';
  let [corta, h] = faz({ responsavel: resp, registro: reg, art: 'A'.repeat(70) }); assert.deepStrictEqual(corta, []); assert.ok(h > 52, 'o selo cresce: ' + h);
  assert.ok(tudo().includes(resp) && tudo().includes(reg), tudo()); assert.strictEqual(ts.map(t => t[0]).filter(t => /^A+$/.test(t)).join('').length, 70); assert.ok(!tudo().includes('...') && Math.min(...ts.map(t => t[1])) > 7);
  [corta, h] = faz({ responsavel: 'Fulano', registro: 'CREA 1' }); assert.strictEqual(h, 52); assert.ok(!/Empreendimento/.test(tudo()));
  assert.deepStrictEqual(faz({ responsavel: resp.repeat(4) })[0], ['Responsável técnico']);
});

test('orientação automática: a que dá o desenho maior', () => { assert.strictEqual(F.orientar('a4', [[14, 8]]), 'paisagem'); assert.strictEqual(F.orientar('a4', [[6, 13]]), 'retrato'); assert.strictEqual(F.orientar('a3', [[1, 1]]), 'paisagem', 'empate'); assert.strictEqual(F.orientar('a4', [[9, 7], [6, 13]]), 'retrato', 'uma só para o apartamento: a da folha mais apertada'); });

test('nome do cômodo sai de cima do tubo, sem atravessar parede', () => {
  const rec = { bb: [0, 0, 9, 6], pecas: [], textos: [{ k: 'nome', t: 'ESTAR', x: 4, y: 3, h: 0.15, rot: 0 }], linhas: [{ cat: 'parede', segs: [[0, 0, 9, 0], [9, 0, 9, 6], [9, 6, 0, 6], [0, 6, 0, 0]], pts: [] }] };
  const nome = ob => { let fs = 0, r = null, y0 = 0; const pdf = new Proxy({ setFontSize: v => { fs = v; }, getTextWidth: t => t.length * fs * 0.2, splitTextToSize: t => [t], text: (t, x, y) => { if (t === 'ESTAR') r = [x, y]; } }, { get: (o, k) => o[k] || (() => pdf) });
    F.prancha(pdf, { formato: 'a3', orient: 'paisagem', recorte: rec, d: {}, vis: undefined, obstaculos: (X, Y) => { y0 = Y(3); return { segs: ob ? [[X(0), Y(3), X(9), Y(3)]] : [], caixas: [] }; } }); return Math.abs(r[1] - y0); };
  assert.ok(nome(false) < 3, 'sem tubo, fica no lugar: ' + nome(false)); assert.ok(nome(true) > 3 && nome(true) < 36, 'com o tubo, sai de cima: ' + nome(true));
});

test('LAJE TÉCNICA: gira ou quebra para caber fora da máquina e fica na laje; sem lugar nela, sai encostada do lado de fora, com fio', () => {
  // laje de 3 x 1 m embaixo da sala; a máquina ocupa o meio e a parte direita
  const nome = maqs => { let fs = 0; const r = [], fios = [], pdf = new Proxy({ line: (...l) => fios.push(l), setFontSize: v => { fs = v; }, getTextWidth: t => t.length * fs * 0.2, splitTextToSize: t => [t], text: (t, x, y, o) => { if (/LAJE|TÉCNICA/.test(t)) r.push([t, x, y, (o || {}).angle || 0]); } }, { get: (o, k) => o[k] || (() => pdf) }); let ref;
    const rec = { bb: [0, -1, 9, 6], pecas: [], textos: [{ k: 'nome', t: 'LAJE TÉCNICA', x: 1.5, y: -0.5, h: 0.1, rot: 0 }], linhas: [{ cat: 'parede', segs: [[0, 0, 9, 0], [9, 0, 9, 6], [9, 6, 0, 6], [0, 6, 0, 0]], pts: [] }, { cat: 'esquadria', segs: [[0, 0, 0, -1], [0, -1, 3, -1], [3, -1, 3, 0]], pts: [] }] };
    F.prancha(pdf, { formato: 'a3', orient: 'paisagem', recorte: rec, d: {}, obstaculos: (X, Y) => { ref = [X(0), Y(0), X(3), Y(-1)]; return { segs: [], caixas: maqs.map(m => [X(m[0]), Y(m[3]), X(m[2]), Y(m[1])]) }; } }); return { r, ref, fios }; };
  assert.strictEqual(nome([]).r.length, 1); const { r, ref } = nome([[0.8, -0.9, 3, -0.1]]); assert.ok(r.length && r.every(t => t[1] > ref[0] && t[1] < ref[0] + (ref[2] - ref[0]) * 0.27 && t[2] > ref[1] && t[2] < ref[3]), JSON.stringify([r, ref]));
  const c = nome([[0.1, -0.9, 2.9, -0.1]]), [x0, y0, x1, y1] = c.ref, dentro = (x, y) => x > x0 && x < x1 && y > y0 && y < y1; assert.ok(c.r.length && c.r.every(t => !dentro(t[1], t[2])), 'o nome nunca some: ' + JSON.stringify(c.r));
  assert.ok(c.fios.some(([a, b, d, e]) => !dentro(a, b) && dentro(d, e) && Math.hypot(a - d, b - e) < 8), 'fio curto do nome até a laje');
});

test('número da cota: anda na linha para sair de cima da louça', () => {
  const C = globalThis.AB2Cotas, ts = [], pdf = new Proxy({}, { get: (o, k) => k === 'text' ? (t, x) => ts.push(x) : () => {} }), c = C.nova([0, 0], [60, 0], 0); C.desenharPdf(pdf, v => v, v => v, c, null, null, { pecas: [[12, -8, 48, 8]] }); assert.ok(ts[0] < 9 || ts[0] > 51, 'x = ' + ts[0]);
});

test('nome e número da cota: o nome deixa lugar para o número, e o número não sai sobre o nome', () => {
  const C = globalThis.AB2Cotas, Y = v => 100 - v, X = v => v, cota = C.nova([0, 0], [12, 0], 0), l = C.lugaresNum(X, Y, [cota], null, []); assert.ok(l.length === 1 && l[0].length);
  assert.ok(C.lugaresNum(X, Y, [cota], null, [[0, 97.75, 12, 97.75]])[0].length < l[0].length, 'em cima de parede não conta como lugar');
  // número com duas saídas: em cima do nome ou de duas paredes
  const ts = [], pdf = new Proxy({}, { get: (o, k) => k === 'text' ? (t, x) => ts.push(x) : () => {} }), nome = { c: [30, -2.25], u: [1, 0], hw: 20, hh: 1.5 };
  C.desenharPdf(pdf, X, v => -v, C.nova([0, 0], [60, 0], 0), null, null, { caixas: [nome], paredes: [[0, -2, 9, -2], [51, -2, 60, -2], [0, -2.5, 9, -2.5], [51, -2.5, 60, -2.5]] }); assert.ok(ts[0] < 10 || ts[0] > 50, 'x = ' + ts[0]);
  // na prancha: a linha da cota passa longe do nome, mas o número só cabe onde ele está
  const onde = numeros => { let p; const q = new Proxy({ getTextWidth: t => t.length, splitTextToSize: t => [t], text: (t, x, y) => { if (t === 'BANHO') p = [x, y]; } }, { get: (o, k) => o[k] || (() => q) }); let ref;
    F.prancha(q, { formato: 'a3', orient: 'paisagem', d: {}, recorte: { bb: [0, 0, 9, 6], pecas: [], textos: [{ k: 'nome', t: 'BANHO', x: 4.5, y: 3, h: 0.1, rot: 0 }], linhas: [{ cat: 'parede', segs: [[0, 0, 9, 0], [9, 0, 9, 6], [9, 6, 0, 6], [0, 6, 0, 0]], pts: [] }] }, obstaculos: (X, Y) => { ref = [X(4.5), Y(3)]; return { segs: [], tubos: false, numeros: numeros ? [[[ref[0] - 2, ref[1] - 1, ref[0] + 2, ref[1] + 1]]] : [] }; } }); return Math.hypot(p[0] - ref[0], p[1] - ref[1]); };
  assert.ok(onde(false) < 2 && onde(true) > 2, 'o nome sai do único lugar do número');
});

test('tela de Medições: o nome sai de cima do símbolo e do número dele, sem trocar de cômodo; quem está livre não muda', () => {
  const F = globalThis.AB2Prancha, q = (a, b) => ({ cat: 'parede', segs: [[...a, ...b]] }), t = (t, x, y) => ({ k: 'nome', t, x, y, rot: 0, h: 0.2 });
  const rec = { bb: [0, 0, 10, 5], linhas: [q([0, 0], [10, 0]), q([10, 0], [10, 5]), q([10, 5], [0, 5]), q([0, 5], [0, 0]), q([5, 0], [5, 5])], pecas: [], textos: [t('SALA', 2.5, 2.5), t('QUARTO', 7.5, 2.5)] }, s = 60, med = (x, px) => x.length * px * 0.65;
  const caixa = [2.2, 2.2, 2.9, 2.7], r = F.nomesNaTela(rec, null, s, med, (X, Y) => ({ segs: [], caixas: [[X(caixa[0]), Y(caixa[3]), X(caixa[2]), Y(caixa[1])]] }));
  assert.deepStrictEqual([...r.keys()].map(k => k.t), ['SALA']); const m = r.get(rec.textos[0]), w = med('SALA', m.px) / 2 / s, h = m.px / 2 / s;
  assert.ok(m.x + w < caixa[0] || m.x - w > caixa[2] || m.y + h < caixa[1] || m.y - h > caixa[3], 'ainda em cima: ' + JSON.stringify(m)); assert.ok(m.x > w && m.x < 5 - w && m.y > 0 && m.y < 5); assert.deepStrictEqual(m.ls, ['SALA']); assert.ok(m.px >= 10 && m.px <= 15);
});
