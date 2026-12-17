/* Desenha o recorte dos apartamentos de um pavimento real (cache de testes/reais.js) em PNG, para conferir a olho.
   Uso: node testes/desenhar-reais.js <pav> <apto> [pasta]   ex.: node testes/desenhar-reais.js 4 02
   Gera <pasta>/pav-<pav>.png (pavimento com o contorno de cada apto) e <pasta>/apto-<pav><apto>.png (o que a prancha desenha). */
'use strict';
const fs = require('fs'), path = require('path'), { chromium } = require('playwright');
require('../asbuilt-extrator.js'); require('../asbuilt-prancha.js');
const X = globalThis.AsBuiltExtrator, AP = globalThis.AsBuiltPrancha;
const [pav = '4', pos = '02', pasta = 'testes/arquivos/reais'] = process.argv.slice(2);
const c = JSON.parse(fs.readFileSync(path.join(pasta, 'cache.json'), 'utf8')), w = c.pavs[pav];
const ele = w.disc.eletrica || Object.values(c.pavs).map(v => v.disc.eletrica).find(Boolean);
const m = X.montarPavimento(w.planta, w.est, ele, w.disc.gas ? { gas: w.disc.gas } : {});
const cores = ['#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4', '#46f0f0', '#f032e6', '#bcf60c', '#fabebe', '#008080', '#e6beff'];

function svg(bb, desenho, larg) {
  const [x0, y0, x1, y1] = bb, s = larg / (x1 - x0), alt = Math.round((y1 - y0) * s);
  const P = (x, y) => ((x - x0) * s).toFixed(1) + ',' + ((y1 - y) * s).toFixed(1);
  const seg = (q, cor, e) => `<line x1="${P(q[0], q[1]).split(',')[0]}" y1="${P(q[0], q[1]).split(',')[1]}" x2="${P(q[2], q[3]).split(',')[0]}" y2="${P(q[2], q[3]).split(',')[1]}" stroke="${cor}" stroke-width="${e}"/>`;
  const pol = (p, cor, e, fill) => `<polygon points="${p.map(q => P(q[0], q[1])).join(' ')}" fill="${fill || 'none'}" stroke="${cor}" stroke-width="${e}"/>`;
  return { html: `<svg xmlns="http://www.w3.org/2000/svg" width="${larg}" height="${alt}" style="background:#13202b">${desenho(seg, pol)}</svg>`, larg, alt };
}
const pavSvg = svg([w.planta.bbox[0] - 1, w.planta.bbox[1] - 1, w.planta.bbox[2] + 1, w.planta.bbox[3] + 1], (seg, pol) =>
  w.planta.paredes.flatMap(p => p.sec.map(q => seg(q, '#9ab', 1))).join('') + (w.est || []).flatMap(e => e.sec.map(q => seg(q, '#fa0', 1.5))).join('') +
  m.base.aptos.map((a, i) => pol(a.divisa, cores[i % 12], 2, cores[i % 12] + '22')).join('') + m.base.aptos.map((a, i) => pol(a.poly, cores[i % 12], 1)).join(''), 2400);
// o que a prancha desenha (o campo usa o mesmo montarApto)
const gab = Object.assign({}, m.base, { disciplina: 'eletrica', pontos: m.pontos.eletrica || [], niveis: [{ id: 'dis', nome: 'Piso', elev: 0 }] });
const g = AP.montarApto(gab, pos, null, {}), a = m.base.aptos.find(q => q.pos === pos);
const bx = a.poly.map(q => q[0]), by = a.poly.map(q => q[1]);
const aptoSvg = svg([Math.min(...bx) - 0.5, Math.min(...by) - 0.5, Math.max(...bx) + 0.5, Math.max(...by) + 0.5], (seg, pol) =>
  pol(a.poly, '#e6194b', 1) + pol(a.divisa, '#3cb44b', 1) +
  g.paredes.flatMap(p => p.segs.map(q => seg(q, '#dde', 1.5))).join('') + (g.outros || []).flatMap(o => o.map(q => seg(q, '#f0f', 1.5))).join('') + (g.estrutura || []).flatMap(e => (e.segs || e.sec || []).map(q => seg(q, '#fa0', 2))).join(''), 1600);

(async () => {
  const b = await chromium.launch(), p = await b.newPage();
  for (const [nome, s] of [['pav-' + pav, pavSvg], ['apto-' + pav + pos, aptoSvg]]) {
    await p.setViewportSize({ width: s.larg, height: s.alt }); await p.setContent('<body style="margin:0">' + s.html);
    await p.screenshot({ path: path.join(pasta, nome + '.png') }); console.log(path.join(pasta, nome + '.png'));
  }
  await b.close();
  console.log('aptos:', m.base.aptos.map(q => q.pos + ':' + q.ambientes).join(' '), '| avisos:', m.avisos.join(' / '));
})();
