/* Processa IFCs reais como o painel (Preparar) e guarda o resultado intermediário, para repetir o recorte rápido.
   Uso: node testes/reais.js <pasta>   (a pasta tem arq.ifc, e opcionais est.ifc, ele.ifc, gas.ifc, hid.ifc)
   Grava <pasta>/cache.json: { niveis, pavs: {num: {nivel, planta, est, disc}} }. Os IFCs não vão para o Git. */
'use strict';
const fs = require('fs'), path = require('path');
require('../ifc-leitor.js'); require('../asbuilt-extrator.js'); const X = globalThis.AsBuiltExtrator;
const R = globalThis.IFCReader;
const pasta = process.argv[2] || 'testes/arquivos/reais';
const arqv = n => { const f = path.join(pasta, n); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null; };
const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a);

(async () => {
  const arq = await R.readIFC(arqv('arq.ifc'), {}); log('arquitetura lida');
  const L = X.niveis(arq), W = {};
  for (const l of L) { if (l.paredes < 30) continue; const pl = X.planta(arq, l, { nome: 'arq.ifc' }); if (pl) W[l.num] = { nivel: { num: l.num, nome: l.nome, elev: l.elev }, planta: pl, est: [], disc: {} }; }
  log('pavimentos com planta:', Object.keys(W).join(' '));
  const txtE = arqv('est.ifc');
  if (txtE) { const est = await R.readIFC(txtE, { keep: t => /^IFCCOLUMN|^IFCWALL|IFCBUILDINGELEMENTPROXY|IFCMEMBER/.test(t) });
    const r = X.estruturaPorNivel(est, Object.values(W).map(w => w.nivel), { nome: 'est.ifc' }); r.avisos.forEach(a => log('estrutura:', a));
    for (const [num, w] of Object.entries(W)) w.est = r.por.get(num) || []; log('estrutura lida'); }
  const niv = L.map(l => ({ num: l.num, nome: l.nome, elev: l.elev }));
  for (const [cat, f] of [['eletrica', 'ele.ifc'], ['hidraulica', 'hid.ifc'], ['gas', 'gas.ifc']]) {
    const txt = arqv(f); if (!txt) continue;
    const dis = await R.readIFC(txt, { mesh: () => false });
    const r = await X.lerDisciplina(dis, niv, cat, { nome: f }); r.avisos.forEach(a => log(f + ':', a));
    // mesma regra do painel: pavimentos com pelo menos 10% dos pontos; os outros pegam o de baixo mais perto
    const tem = [...r.por.entries()].map(([n, x]) => [n, x.pontos.length]), max = Math.max(0, ...tem.map(t => t[1]));
    const fortes = tem.filter(t => t[1] >= 0.1 * max).map(t => t[0]), elev = n => (L.find(l => l.num === n) || {}).elev;
    for (const t of fortes) if (W[t]) { const x = r.por.get(t); W[t].disc[cat] = { pontos: x.pontos, aptos: x.aptos, nivel: x.nivel, arquivo: f, origem: t }; }
    log(f, 'pavimentos:', fortes.join(' '), '· elev', fortes.map(elev).join(' '));
  }
  fs.writeFileSync(path.join(pasta, 'cache.json'), JSON.stringify({ niveis: niv, pavs: W }));
  log('cache gravado');
})().catch(e => { console.error(e); process.exit(1); });
