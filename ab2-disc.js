/* As-built 2 · disciplinas (elétrica, gás, hidráulica) sobre a base do tipo.
   Os pontos vêm do IFC de cada disciplina (AsBuiltExtrator.lerDisciplina), no pavimento de referência do tipo (o 1º dele).
   O IFC está nas coordenadas do projeto; a base é o DXF. O encaixe sai dos pilares: os do DXF (camada de pilar) casados
   com os do IFC da estrutura (ou da arquitetura) cortados no mesmo pavimento (DXFLeitor.alinhar).
   Cada ponto guarda a altura (cm, centro da caixa) e o lado da parede para onde o símbolo abre. Na obra mede-se do CONTRAPISO
   (o apartamento é entregue sem revestimento): hp é a altura como está no projeto e h a mesma no contrapiso, a que se usa em tudo.
   Em campo, como nas cotas, o desenho fica onde está e só o número (a altura) muda. */
(function (root) {
  'use strict';
  const r3 = v => Math.round(v * 1000) / 1000;
  const NOMES = { eletrica: 'Elétrica', hidraulica: 'Hidráulica', gas: 'Gás', clima: 'Climatização' };
  /* climatização: as peças vêm como "Família:Tipo" do Revit (IfcBuildingElementProxy, IfcFlowTerminal, IfcFlowController);
     tubulação, conexões, furações de viga, suportes e filtros ficam de fora */
  const CLIMA = [[/caixa polar/i, 'caixa-polar'], [/evaporadora/i, 'evaporadora'], [/condensadora/i, 'condensadora'], [/espera para dreno/i, 'dreno'],
    [/silent|ventilador/i, 'ventilador'], [/grelha|ventidec/i, 'grelha'], [/veneziana/i, 'veneziana'], [/al[cç]ap[aã]o/i, 'alcapao']];
  // o padrão mostra só as máquinas (e a tubulação entre elas); o resto aparece com t.vis.climaTudo
  const CLIMA_PADRAO = ['evaporadora', 'condensadora'];
  const pontosDisc = (t, k) => k !== 'clima' || (t.vis || {}).climaTudo ? t.disc[k].pontos : t.disc[k].pontos.filter(p => CLIMA_PADRAO.includes(p.k));
  // capacidade curta: "… 18.000Btu/h" → 18k (sem capacidade no nome: vazio)
  const btu = p => { const m = String(p.conteudo || '').match(/(\d{1,3}(?:\.\d{3})+)\s*btu/i); return m ? Math.round(+m[1].replace(/\./g, '') / 1000) + 'k' : ''; };
  const SIMB_CLIMA = { evaporadora: ['EV', 'Evaporadora'], condensadora: ['CD', 'Unidade condensadora'], 'caixa-polar': ['PL', 'Caixa polar da evaporadora'],
    dreno: ['DR', 'Espera para dreno'], ventilador: ['VT', 'Exaustor / ventilador'], grelha: ['GR', 'Grelha / difusor'], veneziana: ['VZ', 'Veneziana'], alcapao: ['AL', 'Alçapão'] };
  if (root.AsBuiltPrancha) { Object.assign(root.AsBuiltPrancha.SIMB, SIMB_CLIMA); root.AsBuiltPrancha.TIPOS.clima = Object.keys(SIMB_CLIMA); }
  // peças de climatização do pavimento num (L = pavimentos do IFC, AsBuiltExtrator.niveis): pela cota da base de cada peça
  // para onde a condensadora sopra: o lado -y da peça no projeto (conferido na malha das de 9.000 a 21.000 desta obra)
  function frenteDe(dis, e) { const q = dis.step && dis.step.get(e.eid), m = q && q.a[5] && dis.place(q.a[5]); return m && m[3] * m[3] + m[4] * m[4] > 0.9 ? { fr: [-m[3], -m[4]] } : {}; }
  function climaDoNivel(dis, L, num) {
    const o = dis.origin, i = L.findIndex(l => l.num === num); if (i < 0) return null;
    const z0 = L[i].elev - 0.15, z1 = L[i + 1] ? L[i + 1].elev - 0.15 : Infinity, pontos = [];
    for (const e of dis.elements) { if (!e.bb) continue; const z = e.bb[2] + o[2], c = CLIMA.find(x => x[0].test(e.name || '')); if (!c || z < z0 || z >= z1) continue;
      const nome = String(e.name).replace(/:\d+$/, ''), [fam, tipo] = nome.split(':');
      pontos.push({ id: e.gid, k: c[1], x: (e.bb[0] + e.bb[3]) / 2 + o[0], y: (e.bb[1] + e.bb[4]) / 2 + o[1], z0: z, z1: e.bb[5] + o[2], L: r3(Math.max(e.bb[3] - e.bb[0], e.bb[4] - e.bb[1])), P: r3(Math.min(e.bb[3] - e.bb[0], e.bb[4] - e.bb[1])), ax: e.bb[3] - e.bb[0] >= e.bb[4] - e.bb[1] ? [1, 0] : [0, 1],
        nome: SIMB_CLIMA[c[1]][1], conteudo: (fam.replace(/^B2P-/, '') + (tipo ? ', ' + tipo : '')).trim(), circ: [], ...(c[1] === 'condensadora' ? frenteDe(dis, e) : {}) }); }
    return { nivel: { nome: L[i].nome, elev: L[i].elev }, pontos, z: [z0, z1] };
  }

  /* ---------------- tubulação do IFC ----------------
     cadeias: os tubos do pavimento emendados em caminhos. Liga pelas portas do IFC (IfcRelConnectsPorts) e, onde o projeto deixou
     folga, pelas pontas livres a até 5 cm do mesmo serviço. O caminho para nas máquinas e registros, numa ponta livre ou num T.
     tubo(nome): é tubo desta disciplina; zs(serviço): faixa de cota do pavimento. Cada caminho: { tr: [{ a, b, d }] em ordem, ini, fim: { eid, x, t }, serv, rede } */
  function servicoDe(s) {
    s = String(s || '').toLowerCase();
    return /l\.s\.|suc/.test(s) ? 'succao' : /l\.l\.|l[ií]quid/.test(s) ? 'liquido' : /dreno|dac\b/.test(s) ? 'dreno' : /ventila/.test(s) ? 'ventilacao' : /gordura/.test(s) ? 'gordura' : /esgoto|cloacal/.test(s) ? 'esgoto'
      : /pluv/.test(s) ? 'pluvial' : /aaq|quente/.test(s) ? 'agua-quente' : /aaf|fria/.test(s) ? 'agua' : /g[aá]s/.test(s) ? 'gas' : '';
  }
  function cadeias(dis, tubo, zs) {
    const F = dis.step, sc = dis.scale, D3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), serv = new Map(), portas = new Map(), dono = new Map(), par = new Map();
    for (const id of F.of('IFCRELASSIGNSTOGROUP')) { const a = F.get(id).a, g = a[6] && F.get(a[6]); if (!g || !/SYSTEM/.test(g.type)) continue; const s = servicoDe(g.a[2] + ' ' + (g.a[4] || '')); if (s) for (const o of a[4] || []) if (!serv.has(o.r)) serv.set(o.r, s); }
    const bb = new Map(dis.elements.map(e => [e.eid, e])), ehT = id => F.type(id) === 'IFCFLOWSEGMENT' && tubo(F.get(id).a[2] || ''), ehC = id => F.type(id) === 'IFCFLOWFITTING';
    for (const id of F.of('IFCRELCONNECTSPORTTOELEMENT')) { const a = F.get(id).a; if (!a[4] || !a[5]) continue; const p = F.get(a[4].r); if (!p || !p.a[5]) continue;
      const M = dis.place(p.a[5]), q = { p: a[4].r, e: a[5].r, x: [M[9] * sc, M[10] * sc, M[11] * sc] }; (portas.get(q.e) || portas.set(q.e, []).get(q.e)).push(q); dono.set(q.p, q); }
    for (const [e, ps] of portas) { const [z0, z1] = zs(serv.get(e) || ''), z = ps.reduce((t, q) => t + q.x[2], 0) / ps.length; if (z < z0 || z >= z1) { portas.delete(e); for (const q of ps) dono.delete(q.p); } }
    for (const id of F.of('IFCRELCONNECTSPORTS')) { const a = F.get(id).a, x = a[4] && dono.get(a[4].r), y = a[5] && dono.get(a[5].r); if (x && y) { par.set(x.p, y); par.set(y.p, x); } }
    // peça desenhada duas vezes no mesmo lugar: fica uma (as pontas livres das duas se ligariam entre si e o ramal iria e voltaria)
    const pc = [...portas].map(([e, ps]) => ({ e, t: F.type(e), s: serv.get(e), n: ps.length, c: [0, 1, 2].map(i => ps.reduce((t, q) => t + q.x[i], 0) / ps.length), ps })).filter(q => q.n > 1).sort((a, b) => a.c[0] - b.c[0] || a.e - b.e), fora = new Set();
    pc.forEach((a, i) => { if (!fora.has(a.e)) for (let j = i + 1; j < pc.length && pc[j].c[0] - a.c[0] < 0.005; j++) { const b = pc[j]; if (a.t === b.t && a.s === b.s && a.n === b.n && D3(a.c, b.c) < 0.005 && b.ps.every(q => a.ps.some(o => D3(o.x, q.x) < 0.005))) fora.add(b.e); } });
    for (const e of fora) { for (const q of portas.get(e)) { const o = par.get(q.p); if (o) par.delete(o.p); par.delete(q.p); dono.delete(q.p); } portas.delete(e); }
    // tubo com uma porta só (a outra ponta ficou livre no projeto): a ponta de lá sai da caixa do tubo
    for (const [e, ps] of portas) { const b = ps.length === 1 && ehT(e) && (bb.get(e) || {}).bb; if (!b) continue; const o = dis.origin || [0, 0, 0], h = [0, 1, 2].reduce((m, i) => b[i + 3] - b[i] > b[m + 3] - b[m] ? i : m, 0), x = ps[0].x.slice(), lo = b[h] + o[h], hi = b[h + 3] + o[h];
      x[h] = Math.abs(x[h] - lo) < Math.abs(x[h] - hi) ? hi : lo; const q = { p: 'livre' + e, e, x }; ps.push(q); dono.set(q.p, q); }
    // folgas do projeto: pontas livres, da mais perto para a mais longe
    const liv = [...dono.values()].filter(q => !par.has(q.p)).sort((a, b) => a.x[0] - b.x[0]), pares = [];
    for (let i = 0; i < liv.length; i++) for (let j = i + 1; j < liv.length && liv[j].x[0] - liv[i].x[0] < 0.05; j++) { const a = liv[i], b = liv[j], d = D3(a.x, b.x), sa = serv.get(a.e), sb = serv.get(b.e);
      if (d < 0.05 && a.e !== b.e && !(sa && sb && sa !== sb) && (ehT(a.e) || ehT(b.e) || ehC(a.e) && ehC(b.e))) pares.push([d, a, b]); }
    for (const [, a, b] of pares.sort((p, q) => p[0] - q[0])) if (!par.has(a.p) && !par.has(b.p)) { par.set(a.p, b); par.set(b.p, a); }
    // redes (o que está ligado, contando os T) e centro de cada T: o meio das duas portas mais afastadas
    const rd = new Map(), raiz = e => { let r = e; while (rd.has(r) && rd.get(r) !== r) r = rd.get(r); return r; };
    for (const q of dono.values()) { const o = par.get(q.p); if (!o || !(ehT(q.e) || ehC(q.e)) || !(ehT(o.e) || ehC(o.e))) continue; const a = raiz(q.e), b = raiz(o.e); if (a !== b) rd.set(a, b); }
    const extremos = ps => { let m = null; for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) { const d = D3(ps[i].x, ps[j].x); if (!m || d > m[0]) m = [d, ps[i], ps[j]]; } return m && [m[1], m[2]]; };
    const usado = new Set(), out = [], diam = e => { const b = bb.get(e) && bb.get(e).bb; return b ? [b[3] - b[0], b[4] - b[1], b[5] - b[2]].sort((p, q) => p - q)[0] : 0; };
    // a partir da porta q (saída do tubo) até onde o caminho acaba
    const andar = q => { const tr = []; for (;;) { const o = par.get(q.p); if (!o) return { tr, fim: { x: q.x } }; const ps = portas.get(o.e);
      if (ehT(o.e)) { const xs = extremos(ps); if (usado.has(o.e) || !xs || !xs.includes(o)) return { tr, fim: { x: o.x, eid: o.e, t: true } }; usado.add(o.e); const s = xs[0] === o ? xs[1] : xs[0]; tr.push({ a: o.x, b: s.x, d: diam(o.e) }); q = s; continue; }
      if (!ehC(o.e)) return { tr, fim: { x: o.x, eid: o.e } };
      const sai = ps.filter(z => z !== o && par.has(z.p));
      if (sai.length > 1) { const xs = extremos(ps); return { tr, fim: { x: [0, 1, 2].map(i => (xs[0].x[i] + xs[1].x[i]) / 2), eid: o.e, t: true } }; }
      if (!sai.length || tr.n > 500) return { tr, fim: { x: (ps.find(z => z !== o) || o).x, eid: o.e } };
      tr.n = (tr.n || 0) + 1; q = sai[0]; } };
    for (const e0 of portas.keys()) { if (!ehT(e0) || usado.has(e0)) continue; const ex = extremos(portas.get(e0)); if (!ex) continue; usado.add(e0);
      const A = andar(ex[0]), Z = andar(ex[1]);
      out.push({ tr: A.tr.reverse().map(t => ({ a: t.b, b: t.a, d: t.d })).concat([{ a: ex[0].x, b: ex[1].x, d: diam(e0) }], Z.tr), ini: A.fim, fim: Z.fim, serv: serv.get(e0) || '', rede: raiz(e0), nome: (bb.get(e0) || {}).name || '' }); }
    return out;
  }
  const inverter = c => Object.assign({}, c, { tr: c.tr.slice().reverse().map(t => ({ a: t.b, b: t.a, d: t.d })), ini: c.fim, fim: c.ini });
  /* caminho em planta: trechos retos que fecham nas quinas (a curva do projeto vira o encontro das duas retas; o editor arredonda).
     sobe: onde a tubulação anda mais de 50 cm na vertical, [x, y, +1 sobe / -1 desce] */
  function planificar(c) {
    const xy = p => [p[0], p[1]], dd = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), sobe = [], tr = [];
    for (const t of c.tr) { const h = dd(t.a, t.b), dz = t.b[2] - t.a[2];
      if (h < Math.abs(dz) * 0.2) { const u = sobe[sobe.length - 1]; if (u && dd(u, t.a) < 0.05) u[2] += dz; else sobe.push([t.a[0], t.a[1], dz]); } else if (h > 0.03) tr.push({ a: xy(t.a), b: xy(t.b), u: [(t.b[0] - t.a[0]) / h, (t.b[1] - t.a[1]) / h], h }); }
    const pts = [xy(c.ini.x)];
    tr.forEach((s, i) => { const o = tr[i + 1]; if (!o) return; const cr = s.u[0] * o.u[1] - s.u[1] * o.u[0], w = [o.a[0] - s.b[0], o.a[1] - s.b[1]];
      if (Math.abs(cr) > 0.05) { const k = (w[0] * o.u[1] - w[1] * o.u[0]) / cr, q = [s.b[0] + s.u[0] * k, s.b[1] + s.u[1] * k]; if (dd(q, s.b) < 0.4) pts.push(q); else pts.push(s.b, o.a); }
      else if (Math.abs(w[0] * s.u[1] - w[1] * s.u[0]) > 0.03 || s.u[0] * o.u[0] + s.u[1] * o.u[1] < 0 && s.h > 0.3) pts.push(s.b, o.a); });
    pts.push(xy(c.fim.x)); return { pts: enxugar(pts), sobe: sobe.filter(v => Math.abs(v[2]) > 0.5).map(v => [v[0], v[1], Math.sign(v[2])]) };
  }
  // tira pontos repetidos e os do meio de uma reta (até 1,5 cm fora dela)
  function enxugar(P) { const o = []; for (const p of P) { if (o.length && Math.hypot(p[0] - o[o.length - 1][0], p[1] - o[o.length - 1][1]) < 0.015) continue; o.push(p); }
    for (let i = 1; i + 1 < o.length;) { const a = o[i - 1], b = o[i], c = o[i + 1], L = Math.hypot(c[0] - a[0], c[1] - a[1]); if (L < 0.015 ? Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.06 : (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) > 0 && Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / L < 0.015) { o.splice(i, 1); if (i > 1) i--; } else i++; }
    return o; }
  // tira da linha os desvios menores que tol (Douglas-Peucker): o sobe e desce de cada conexão não vira rabisco na planta
  function reduzir(P, tol) { if (P.length < 3) return P; const a = P[0], b = P[P.length - 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; let m = 0, k = 0;
    for (let i = 1; i < P.length - 1; i++) { const t = L2 && Math.max(0, Math.min(1, ((P[i][0] - a[0]) * dx + (P[i][1] - a[1]) * dy) / L2)), d = Math.hypot(P[i][0] - a[0] - dx * t, P[i][1] - a[1] - dy * t); if (d > m) { m = d; k = i; } }
    return m <= tol ? [a, b] : reduzir(P.slice(0, k + 1), tol).slice(0, -1).concat(reduzir(P.slice(k), tol)); }
  // trecho quase no esquadro (até 12 cm fora) fica no esquadro; as pontas não saem do lugar (a sobra vira um cotovelo na chegada)
  function aprumar(P) { const o = P.map(p => p.slice()), torto = (a, b, h) => Math.abs(a[h] - b[h]) > 0.001 && Math.abs(a[h] - b[h]) < 0.12 && Math.abs(a[1 - h] - b[1 - h]) > 0.15;
    for (let i = 1; i < o.length; i++) for (const h of [0, 1]) if (torto(o[i - 1], o[i], h)) { if (i < o.length - 1) o[i][h] = o[i - 1][h]; else { const c = o[i].slice(); c[h] = o[i - 1][h]; o.splice(i, 0, c); i++; } break; }
    return o; }
  const ORDEM = ['agua', 'agua-quente', 'esgoto', 'gordura', 'ventilacao', 'dreno'], naOrdem = ts => ts.slice().sort((a, b) => ORDEM.indexOf(a.s) - ORDEM.indexOf(b.s));   // na legenda; no desenho, ao contrário: a água fria por cima
  const mediana = v => v.slice().sort((a, b) => a - b)[Math.floor(v.length / 2)] || 0;
  const POL = [[6.35, '1/4"'], [9.52, '3/8"'], [12.7, '1/2"'], [15.87, '5/8"'], [19.05, '3/4"'], [22.2, '7/8"']], polegada = m => POL.reduce((b, q) => Math.abs(q[0] - m * 1000) < Math.abs(b[0] - m * 1000) ? q : b)[1];

  /* climatização: um caminho por par sucção/líquido, da evaporadora à condensadora. x: o resultado de climaDoNivel. Devolve
     { tubos: [{ ev, cd, pts, sobe, d: ['1/4"', '3/8"'] }], sem: [evaporadoras sem caminho certo] } */
  function tubosClima(dis, x) {
    const ps = new Map(dis.elements.map(e => [e.eid, e])), evs = x.pontos.filter(p => p.k === 'evaporadora'), cds = x.pontos.filter(p => p.k === 'condensadora'), cs = cadeias(dis, n => /cobre/i.test(n), () => x.z);
    const el = new Map([...ps.values()].map(e => [e.gid, e])), o = dis.origin, caixa = p => { const b = el.get(p.id).bb; return [b[0] + o[0], b[1] + o[1], b[3] + o[0], b[4] + o[1]]; };
    const aCaixa = (q, b) => Math.hypot(Math.max(b[0] - q[0], 0, q[0] - b[2]), Math.max(b[1] - q[1], 0, q[1] - b[3])), sem = [], rotas = [];
    for (const ev of evs) { const b = caixa(ev), z = [ev.z0 - 0.1, ev.z1 + 0.1], toca = q => (q.eid && ps.get(q.eid) && ps.get(q.eid).gid === ev.id) || (!q.eid && q.x[2] > z[0] && q.x[2] < z[1] && aCaixa(q.x, b) < 0.08);
      const meus = cs.map(c => toca(c.ini) ? c : toca(c.fim) ? inverter(c) : null).filter(c => c && !c.fim.t), S = meus.find(c => c.serv === 'succao'), Lq = meus.find(c => c.serv === 'liquido'), c = S || Lq;
      if (!c || S && Lq && Math.hypot(S.fim.x[0] - Lq.fim.x[0], S.fim.x[1] - Lq.fim.x[1]) > 0.15) { sem.push(ev); continue; }   // os dois tubos têm de chegar juntos
      rotas.push({ ev, c, d: [Lq, S].filter(Boolean).map(q => polegada(mediana(q.tr.map(t => t.d)))) }); }
    // condensadora de cada caminho: da mesma capacidade, da mais perto para a mais longe (até 2 m do fim do tubo)
    const pares = rotas.flatMap(r => cds.filter(c => btu(c) === btu(r.ev)).map(c => [aCaixa(r.c.fim.x, caixa(c)), r, c])).filter(p => p[0] < 2).sort((a, b) => a[0] - b[0]), usadas = new Set(), tubos = [];
    for (const [, r, cd] of pares) { if (r.cd || usadas.has(cd)) continue; r.cd = cd; usadas.add(cd); }
    for (const r of rotas) { if (r.cd) tubos.push(Object.assign({ ev: r.ev.id, cd: r.cd.id, d: r.d }, planificar(r.c))); else sem.push(r.ev); }
    return { tubos, sem };
  }
  // gás: os caminhos ligados a um ponto de gás do pavimento, do medidor aos pontos (os T partem o caminho). x: o pavimento de lerDisciplina
  /* gás: as peças (regulador, registro) que servem a mais de um medidor. A rede vai pelas ligações do IFC e, nas portas soltas, até 6 cm (o
     projeto não liga registro, união e regulador), e para no medidor. Tirada a peça, se nenhum lado fica com um medidor só, ela é comum.
     Devolve Map(id → { para: Map(medidor → caminho até ele: Map(peça → registro ou medidor logo depois dela, sem tubo no meio)), antes: ela e as peças do lado da prumada })
     shortcut: com medidores nos dois lados da peça, vale o lado com menos; rede em anel pede outra conta */
  function comunsGas(dis, x) {
    const F = dis.step, sc = dis.scale, e = x.nivel.elev, ps = [], por = new Map(), viz = new Map(), eid = new Map(dis.elements.map(q => [q.gid, q.eid])), pt = new Map(x.pontos.map(p => [eid.get(p.id), p])), eh = (q, k) => (pt.get(q) || {}).k === k, liga = (a, b) => (viz.get(a) || viz.set(a, new Set()).get(a)).add(b), o = new Map();
    for (const id of F.of('IFCRELCONNECTSPORTTOELEMENT')) { const a = F.get(id).a, p = a[4] && F.get(a[4].r); if (!p || !p.a[5] || !a[5]) continue; const M = dis.place(p.a[5]), z = M[11] * sc; if (z > e - 0.15 && z < e + 2.5) { const q = [M[9] * sc, M[10] * sc, z, a[5].r]; ps.push(q); por.set(a[4].r, q); } }
    for (const id of F.of('IFCRELCONNECTSPORTS')) { const a = F.get(id).a, p = a[4] && por.get(a[4].r), q = a[5] && por.get(a[5].r); if (p && q) { liga(p[3], q[3]); liga(q[3], p[3]); p.ok = q.ok = true; } }
    const soltas = ps.filter(q => !q.ok).sort((a, b) => a[0] - b[0]); for (let i = 0; i < soltas.length; i++) for (let j = i + 1; j < soltas.length && soltas[j][0] - soltas[i][0] < 0.06; j++) { const a = soltas[i], b = soltas[j]; if (a[3] !== b[3] && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 0.06) { liga(a[3], b[3]); liga(b[3], a[3]); } }
    for (const [q0, p] of pt) if (p.k === 'regulador' || p.k === 'registro-gas') { const visto = new Set([q0]), lados = [];
      for (const v of viz.get(q0) || []) { if (visto.has(v)) continue; const pai = new Map([[v, null]]), fila = [v]; visto.add(v); for (const q of fila) if (!eh(q, 'medidor')) for (const w of viz.get(q) || []) if (!visto.has(w)) { visto.add(w); pai.set(w, q); fila.push(w); }
        lados.push({ pai, fila, med: fila.filter(q => eh(q, 'medidor')) }); }
      const com = lados.filter(l => l.med.length).sort((a, b) => a.med.length - b.med.length); if (!com.length || com[0].med.length < 2) continue;
      const para = new Map(com[0].med.map(m => { const cam = new Map(); let prox = null; for (let q = m; q != null; q = com[0].pai.get(q)) { cam.set(q, prox); prox = pt.get(q) || (F.type(q) === 'IFCFLOWSEGMENT' ? null : prox); } return [pt.get(m).id, cam]; }));
      o.set(p.id, { para, antes: new Set([q0, ...lados.filter(l => l !== com[0]).flatMap(l => l.fila)]) }); }
    return o;
  }
  // o ponto sai na folha deste final: é dele, ou é peça comum (com: os outros finais dela)
  const doFinal = (p, fin) => p.final === fin || !!p.com && p.com.includes(fin);
  function tubosGas(dis, x) {
    const el = new Map(dis.elements.map(e => [e.eid, e.gid])), e = x.nivel.elev, k = new Map(x.pontos.map(p => [p.id, p])), cs = cadeias(dis, n => /multicamada|gaspex|pex|cobre|a[cç]o/i.test(n), s => s === 'ventilacao' ? [0, 0] : [e - 0.15, e + 2.5]), redes = new Map();
    for (const c of cs) for (const q of [c.ini, c.fim]) { const p = q.eid && k.get(el.get(q.eid)); if (p && p.k === 'gas') (redes.get(c.rede) || redes.set(c.rede, []).get(c.rede)).push(p.id); }
    /* o regulador fica entre duas pontas livres: a ligação dele entra na folha do final dele, com as duas pontas emendadas nele. A peça que
       serve a mais de um medidor (liga) é comum: cada final recebe o caminho dela até o medidor dele e o que vem antes dela */
    const doTubo = c => ({ pts: planificar(c).pts, d: [Math.round(mediana(c.tr.map(t => t.d)) * 1000) + ' mm'], mat: 'multicamada' }), comuns = comunsGas(dis, x), extra = [];
    for (const g of x.pontos) { const cm = comuns.get(g.id); if (cm) g.liga = [...cm.para.keys()]; if (g.k !== 'regulador') continue;
      const l = cs.flatMap(c => [[c, c.ini], [c, c.fim]]).filter(([c, q]) => !redes.has(c.rede) && Math.hypot(q.x[0] - g.x, q.x[1] - g.y) < 0.1 && q.x[2] > g.z0 && q.x[2] < g.z1), m = [0, 1, 2].map(i => l.reduce((t, e) => t + e[1].x[i], 0) / l.length); for (const e of l) e[1].x = m;
      if (!cm) { for (const [c] of l) redes.set(c.rede, [g.id]); continue; }
      const perto = new Set(l.map(e => e[0].rede)); for (const [med, cam] of cm.para) for (const c of cs) if (perto.has(c.rede) && [c.ini, c.fim].every(q => !q.eid || cam.has(q.eid) || cm.antes.has(q.eid))) { const o = doTubo(c);
        // do T até o registro sem tubo no meio (peça com peça): o traço acaba nele, também quando ele fica em cima do trecho que vai ao T
        for (const [q, fim] of [[c.ini, 0], [c.fim, 1]]) { const v = q.t && cam.get(q.eid); if (v) { if (!fim) o.pts.reverse(); const u = [v.x, v.y], z = naLinha(o.pts.slice(-2), u); if (Math.hypot(z[0] - u[0], z[1] - u[1]) < 0.05) o.pts[o.pts.length - 1] = z; else o.pts.push(u); if (!fim) o.pts.reverse(); } }
        extra.push({ gas: med, ...o }); } }
    return { tubos: cs.filter(c => redes.has(c.rede)).map(c => ({ gas: redes.get(c.rede)[0], ...doTubo(c) })).concat(extra).filter(t => t.pts.length > 1), sem: x.pontos.filter(p => p.k === 'gas' && ![...redes.values()].some(r => r.includes(p.id))) };
  }
  /* hidráulica: os tubos de dentro dos apartamentos, por sistema, já na base. O que passa fora do contorno (corredor, barrilete, prumada) não entra;
     as colunas do shaft viram um ponto cada, em x.pontos (chamar antes de importar). evs (opcional): evaporadoras já importadas, para dizer de quem é o dreno na parede de divisa. Devolve { tubos: [{ base, final, s, d, mat, pts }], sem } */
  const MATS = [[/ppr/i, 'PPR'], [/pex/i, 'PEX'], [/marrom|sold[aá]vel/i, 'PVC marrom'], [/refor[cç]ada/i, 'PVC série reforçada'], [/esgoto|normal/i, 'PVC série normal'], [/cobre/i, 'cobre'], [/pvc/i, 'PVC']];
  function tubosHid(dis, x, M, finais, cortarSeg, evs, guardados) {
    const e = x.nivel.elev, o = dis.origin, el = new Map(dis.elements.map(q => [q.eid, q])), R2 = q => aplicar(M, q[0], q[1]).map(r3), tubos = [], cols = [];
    // faixa de cota do pavimento: o esgoto corre embaixo da laje; a água, no contrapiso ou no forro
    const zs = s => !SERV[s] ? [0, 0] : /esgoto|gordura|ventilacao/.test(s) ? [e - 0.9, e + 1.6] : [e - 0.5, e + 2.75];
    const roscas = dis.elements.filter(q => q.bb && q.type === 'IFCFLOWFITTING' && /rosca/i.test(q.name) && Math.abs((q.bb[2] + q.bb[5]) / 2 + o[2] - e) < 0.2), rosca = q => roscas.find(r => Math.hypot(meio(r)[0] - q.x[0], meio(r)[1] - q.x[1]) < 0.06 && Math.abs(q.x[2] - e) < 0.2);
    const cs = guardados || cadeias(dis, n => /tubo|pvc|ppr|pex/i.test(n), zs), vert = t => Math.hypot(t.a[0] - t.b[0], t.a[1] - t.b[1]) < Math.abs(t.a[2] - t.b[2]) * 0.2, meio = q => q.bb && [(q.bb[0] + q.bb[3]) / 2 + o[0], (q.bb[1] + q.bb[4]) / 2 + o[1]];
    // de quem é cada rede ligada: do final com mais metros dela; o dreno, do final da evaporadora mais perto
    const D2 = q => Math.hypot(q[2] - q[0], q[3] - q[1]), redes = new Map(), cand = []; for (const c of cs) { const k = c.rede + c.serv, r = redes.get(k) || redes.set(k, { m: finais.map(() => 0) }).get(k);
      for (const t of c.tr) { const a = R2(t.a), b = R2(t.b); finais.forEach((f, i) => { for (const q of cortarSeg(a, b, f.poly)) r.m[i] += D2(q); }); } if (c.serv === 'dreno') for (const q of [c.ini, c.fim]) if (q.x[2] > e + 1.5) { if (!q.t && !(r.boca && r.boca[2] >= q.x[2])) r.boca = q.x; for (const v of evs || []) { const p = R2(q.x), d = Math.hypot(v.x - p[0], v.y - p[1]); if (d < 1.2) cand.push([d, r, v, q.x]); } } }
    // um dreno por evaporadora, do mais perto para o mais longe: as duas da parede de divisa não trocam de dono
    const comDreno = new Set(), saida = (q, f) => ({ id: 'dreno' + q.map(v => Math.round(v * 100)).join('_'), k: 'dreno', apto: f, x: q[0], y: q[1], z0: q[2], z1: q[2], nome: '', conteudo: 'Dreno do ar-condicionado', circ: [] });
    const semEv = !(evs || []).length; if (cand.length || semEv && [...redes.values()].some(r => r.boca)) x.pontos = x.pontos.filter(p => p.k !== 'dreno');
    for (const [, r, v, q] of cand.sort((a, b) => a[0] - b[0])) if (!r.ev && !comDreno.has(v)) { r.ev = v.final; comDreno.add(v); x.pontos.push(saida(q, v.final)); }
    // climatização ainda não importada: a boca mais alta da rede, do final com mais metros dela
    if (semEv) for (const r of redes.values()) if (r.boca) x.pontos.push(saida(r.boca, (finais[r.m.indexOf(Math.max(...r.m))] || {}).final));
    // rede com menos de meio metro em planta (gordura que desce direto no shaft): do mesmo final da rede maior mais perto
    const servido = c => { const l = [...(pontas.get(c.rede + c.serv) || [])].sort((a, b) => b[1] - a[1]); return l[0] && !(l[1] && l[1][1] === l[0][1]) ? l[0][0] : null; };
    const rd = c => redes.get(c.rede + c.serv), grande = c => Math.max(...rd(c).m) >= 0.5, donoDe = c => { const r = rd(c), m = Math.max(...r.m); if (r.f !== undefined) return r.f; r.f = finais.find(f => f.final === r.ev) || servido(c) || (m > 0.03 ? finais[r.m.indexOf(m)] : null);
      if (!r.ev && m < 0.5) { let bd = 0.5; for (const o of cs) if (o.serv && rd(o) !== r && grande(o)) for (const q of [o.ini, o.fim]) for (const v of [c.ini, c.fim]) { const d = Math.hypot(q.x[0] - v.x[0], q.x[1] - v.x[1]); if (d < bd) { bd = d; r.f = donoDe(o); } } }
      return r.f; };
    const coluna = (s, p, f) => { if (!cols.some(c => c.s === s && Math.hypot(c.x - p[0], c.y - p[1]) < 0.2)) { cols.push({ s, x: p[0], y: p[1] }); x.pontos.push({ id: 'col' + s + p.slice(0, 2).map(v => Math.round(v * 100)).join('_'), k: 'coluna', s, apto: f && f.final, x: p[0], y: p[1], nome: 'Coluna', conteudo: 'Coluna de ' + SERV[s][0].toLowerCase(), circ: [] }); } };
    // armário dos hidrômetros do prédio (vários juntos): nem eles, nem os registros e tubos dali são do apartamento
    const hs = x.pontos.filter(p => p.k === 'hidrometro'), predio = hs.filter(h => hs.filter(q => Math.hypot(q.x - h.x, q.y - h.y) < 1).length > 2), noArm = q => predio.some(h => Math.hypot(h.x - q.x, h.y - q.y) < 0.6); x.pontos = x.pontos.filter(p => p.aparelho || !noArm(p));   // o armário é do prédio, mas a saída com nome de aparelho (a pia do outro lado da parede) é do apartamento
    predio.forEach(h => { [h.bx, h.by] = R2([h.x, h.y]); });
    // o ramal de água de um apartamento passa pela parede do vizinho: é de quem tem as pontas dela, não de quem tem mais metros
    const pontas = new Map(); for (const c of cs) if (/agua/.test(c.serv)) for (const q of [c.ini, c.fim]) { if (q.t || noArm({ x: q.x[0], y: q.x[1] })) continue; const p = R2(q.x), l = finais.filter(f => root.AB2Base.dentro(p[0], p[1], f.poly)), k = c.rede + c.serv; if (l.length === 1) (pontas.get(k) || pontas.set(k, new Map()).get(k)).set(l[0], (pontas.get(k).get(l[0]) || 0) + 1); }
    // bacia, no piso: o esgoto é a boca do tubo de 100 e a água a do ramal dela (a caixa da peça no IFC sai de lado)
    const bocas = s => cs.filter(c => c.serv === s).flatMap(c => [c.ini, c.fim].filter(q => !q.t && Math.abs(q.x[2] - e) < 0.15).map(q => q.x)), noPiso = { esgoto: bocas('esgoto'), agua: bocas('agua') };
    for (const p of x.pontos) if (noPiso[p.k] && (p.z0 + p.z1) / 2 - e < (p.k === 'agua' ? 0.15 : 0.1)) { const b = noPiso[p.k].map(v => [Math.hypot(p.x - v[0], p.y - v[1]), v]).sort((a, b) => a[0] - b[0])[0]; if (b && b[0] < (p.k === 'agua' ? 0.4 : 0.25)) { p.x = b[1][0]; p.y = b[1][1]; } }
    // espera do dreno da condensadora: a conexão com rosca rente ao piso da laje técnica, sem altura a medir. Fica onde o projeto a põe (sai: para onde o cano sai)
    const servidos = new Map(); for (const c of cs) if (c.serv === 'dreno') for (const q of [c.ini, c.fim]) if (!q.t && rosca(q)) { const g = finais.find(g => root.AB2Base.dentro(...R2(q.x), g.poly)) || donoDe(c); if (!g) continue;
      const tr = q === c.fim ? c.tr.slice().reverse() : c.tr.map(t => ({ a: t.b, b: t.a })), t = tr.find(t => Math.hypot(t.a[0] - t.b[0], t.a[1] - t.b[1]) > 0.01 && !vert(t)), L = t && Math.hypot(t.b[0] - t.a[0], t.b[1] - t.a[1]);
      x.pontos.push(Object.assign(saida(q.x, g.final), { z0: e, z1: e, conteudo: 'Dreno da condensadora, no piso' }, t && { sai: [(t.b[0] - t.a[0]) / L, (t.b[1] - t.a[1]) / L] })); (servidos.get(c.rede) || servidos.set(c.rede, new Set()).get(c.rede)).add(g); }
    for (const c of cs) { const ag = /agua/.test(c.serv); const f = donoDe(c); if (!f || ag && mediana(c.tr.map(t => t.d)) > 0.03) continue;   // água acima de 25 mm é rede do prédio
      // ponta sem sentido no papel: a espera tampada
      if (c.tr.reduce((s, t) => s + Math.hypot(t.a[0] - t.b[0], t.a[1] - t.b[1]), 0) < 0.3 && [c.ini, c.fim].some(q => /[_ ]cap\b/i.test(!q.t && el.get(q.eid) && el.get(q.eid).name || ''))) continue;
      // saída na parede que o projeto não marcou com aparelho (lavatório): a ponta do ramal, entre 20 cm e 2,3 m do piso
      for (const q of [c.ini, c.fim]) { const z = q.x[2] - e, n = q.eid && el.get(q.eid) ? el.get(q.eid).type : '', k = c.serv === 'gordura' ? 'esgoto' : c.serv, lim = { agua: [0.2, 2.3], 'agua-quente': [0.2, 2.3], esgoto: [0.2, 1.5] }[k];
        if (!lim || z < lim[0] || z > lim[1] || q.t && ag || n === 'IFCFLOWCONTROLLER' || noArm({ x: q.x[0], y: q.x[1] })) continue;
        if (!x.pontos.some(p => (p.k === k || p.k === 'registro') && Math.hypot(p.x - q.x[0], p.y - q.x[1]) < (p.k === k ? 0.25 : 0.08) && Math.abs((p.z0 + p.z1) / 2 - q.x[2]) < 0.35)) x.pontos.push({ id: 'pt' + c.serv + [q.x[0], q.x[1], z].map(v => Math.round(v * 100)).join('_'), k, s: c.serv, x: q.x[0], y: q.x[1], z0: q.x[2], z1: q.x[2], nome: '', conteudo: SERV[c.serv][0], circ: [] }); }
      // coluna: o tubo grosso em pé, ou a junção no shaft onde o ramal acaba (a prumada fica no arquivo de outra folha)
      const tr = []; for (const t of c.tr) if (!ag && vert(t) && t.d > 0.036 && Math.abs(t.a[2] - t.b[2]) > 1) coluna(c.serv, t.a, f); else tr.push(t);
      const ponta = q0 => { const q = q0.eid && el.get(q0.eid), n = q && q.name || ''; if (!ag && !q0.t && /te[_ ]|jun[cç]/i.test(n) && (q0.x[2] < e || c.serv === 'ventilacao')) coluna(c.serv, q0.x, f); return q && /ralo|caixa sifonada/i.test(n) && meio(q) || q0.x; };   // o ramal chega ao meio da caixa e do ralo
      const pts = planificar(Object.assign({}, c, { ini: { x: ponta(c.ini) }, fim: { x: ponta(c.fim) } })).pts.map(R2); pts.splice(0, pts.length, ...aprumar(reduzir(pts, 0.05))); if (pts.length < 2 || !tr.length) continue;
      const curto = tr.every(t => Math.hypot(t.a[0] - t.b[0], t.a[1] - t.b[1], t.a[2] - t.b[2]) <= t.d * 1.05), nom = [20, 25, 32, 40, 50, 75, 100, 150].map(v => [v, 0]); for (const t of tr) { const L = Math.hypot(t.a[0] - t.b[0], t.a[1] - t.b[1], t.a[2] - t.b[2]); if (L > t.d * 1.05 || curto) nom.reduce((a, b) => Math.abs(b[0] - t.d * 1000) < Math.abs(a[0] - t.d * 1000) ? b : a)[1] += L; } const d = nom.sort((a, b) => b[1] - a[1])[0], mt = MATS.find(m => m[0].test(c.nome));
      const por = (final, p) => tubos.push({ base: true, final, s: c.serv, d: d[1] ? [d[0] + ' mm'] : [], mat: mt && mt[1], pts: enxugar(p) });
      // só a parte de dentro do contorno do dono
      let P = null; const out = []; for (let i = 1; i < pts.length; i++) for (const q of cortarSeg(pts[i - 1], pts[i], f.poly)) { if (P && Math.hypot(P[P.length - 1][0] - q[0], P[P.length - 1][1] - q[1]) < 0.01) P.push([q[2], q[3]]); else out.push(P = [[q[0], q[1]], [q[2], q[3]]]); }
      const beira = p => ag && p.every(v => aoContorno(v[0], v[1], f.poly) < 0.35) && ![pts[0], pts[pts.length - 1]].some(v => p.some(w => Math.hypot(v[0] - w[0], v[1] - w[1]) < 0.01));   // passa no corredor, rente ao contorno: não é trecho de dentro
      for (const p of out) if (!beira(p) && p.slice(1).reduce((t, q, j) => t + D2([...p[j], ...q]), 0) > 0.06 && !(ag && p.every(v => predio.some(h => Math.hypot(h.bx - v[0], h.by - v[1]) < 0.6)))) por(f.final, p);
      // a rede do vizinho que serve a espera de outro apartamento aparece nos dois: neste, só os trechos que entram no contorno dele
      if (c.serv === 'dreno') for (const g of servidos.get(c.rede) || []) if (g !== f) { let P = null; const o = []; for (let i = 1; i < pts.length; i++) for (const q of cortarSeg(pts[i - 1], pts[i], g.poly)) { if (![0, 0.5, 1].some(t => root.AB2Base.dentro(q[0] + (q[2] - q[0]) * t, q[1] + (q[3] - q[1]) * t, g.poly))) continue;
          if (P && Math.hypot(P[P.length - 1][0] - q[0], P[P.length - 1][1] - q[1]) < 0.01) P.push([q[2], q[3]]); else o.push(P = [[q[0], q[1]], [q[2], q[3]]]); } for (const p of o) por(g.final, p); } }
    // o ponto é do mesmo apartamento da ponta de tubo mais perto dele (na parede de divisa os dois contornos se cruzam)
    for (const p of x.pontos) for (const s of [sistema(p), null]) { let bd = 0.3; if (!p.apto) for (const c of cs) if (!s || c.serv === s) for (const q of [c.ini, c.fim]) { const v = Math.hypot(p.x - q.x[0], p.y - q.x[1]); if (v < bd) { const f = donoDe(c); if (f) { bd = v; p.apto = f.final; } } } }
    // dreno sem a climatização: guarda as redes para achar o dono quando as evaporadoras chegarem (drenosDe)
    const dr = !guardados && semEv ? cs.filter(c => c.serv === 'dreno') : [], ids = new Set(dr.flatMap(c => [c.ini, c.fim].flatMap(q => [q.eid, (rosca(q) || {}).eid])));
    x.soDentro = true; return Object.assign({ tubos, sem: [] }, dr.length ? { drenos: { nivel: x.nivel, origin: o, cs: dr, elements: dis.elements.filter(q => ids.has(q.eid)).map(({ eid, type, name, bb }) => ({ eid, type, name, bb })) } } : {});
  }
  /* a climatização entrou depois da hidráulica: os drenos guardados ganham o dono certo (o final da evaporadora de cada um), como se ela
     tivesse vindo antes. pontos: x -> pontos na base (importar). Devolve o de porTubos, ou null se não há o que acertar */
  function drenosDe(t, cortarSeg, pontos, trocar) {
    const h = t.disc.hidraulica, g = h && h.drenos, evs = ((t.disc.clima || {}).pontos || []).filter(q => q.k === 'evaporadora'); if (!g || !evs.length) return null;
    const x = { nivel: g.nivel, pontos: [] }; Object.assign(x, tubosHid(g, x, t.ref.M, t.finais, cortarSeg, evs, g.cs)); const novos = pontos(x); for (const p of novos) p.hp = p.h;   // altura do projeto: os outros pontos já têm a deles
    h.pontos = h.pontos.filter(p => p.k !== 'dreno' && !(p.k === 'coluna' && p.s === 'dreno')).concat(novos); const r = porTubos(t, 'hidraulica', x, t.ref.M, trocar, 'dreno'); if (!r.mantidos.length || trocar) delete h.drenos; return r;
  }
  /* na base: o trecho atrás da evaporadora anda com ela até a parede (p.ajuste) e a ponta de fora chega à condensadora. O projeto acaba o
     tubo na parede da laje técnica; quando a máquina está mais para o lado, a linha segue entre a parede e as máquinas até a dela.
     Devolve esse complemento em metros (0: o tubo do projeto já chega na máquina) */
  function assentar(o, ev, cd) {
    const pts = o.pts, aj = ev.ajuste || 0, mv = q => { q[0] = r3(q[0] + ev.dir[0] * aj); q[1] = r3(q[1] + ev.dir[1] * aj); }, w = q => q[0] * ev.dir[0] + q[1] * ev.dir[1], w0 = w(pts[0]);
    if (aj) { let n = 0; while (n < pts.length && Math.abs(w(pts[n]) - w0) < 0.03) n++; for (const v of o.sobe || []) if (Math.abs(w(v) - w0) < 0.03) mv(v); for (let i = 0; i < n; i++) mv(pts[i]); }
    const h = cd.ax && Math.abs(cd.ax[1]) > 0.5 ? 1 : 0, v = 1 - h, c = [cd.x, cd.y], a = (cd.L || 0.9) / 2, b = (cd.P || 0.39) / 2, E = pts[pts.length - 1], de = pts[pts.length - 2] || E;
    // a ligação é na tampa lateral da máquina; sem saber a frente (planta importada antes), em qualquer lugar dela
    const u = cd.fr, tampa = CORPO.condensadora.tampa, wc = u ? (h ? u[0] : -u[1]) * (a - tampa / 2) : 0, meia = u ? tampa / 2 : a;
    const s = de[v] > c[v] ? 1 : -1, yb = c[v] + s * b;
    if (Math.abs(E[h] - c[h] - wc) <= meia + 0.02 && Math.abs(E[v] - c[v]) <= b + 0.05) { if (u && Math.abs(de[h] - E[h]) < 0.03 && (E[v] - yb) * s > -0.05) E[v] = r3(yb - s * 0.05); return 0; }   // já chega nela: só encosta na tampa
    const fora = (E[v] - yb) * s, yp = fora > 0.02 && fora < 0.25 ? E[v] : yb + s * 0.05, lado = u ? c[h] + wc : Math.max(c[h] - a + 0.08, Math.min(c[h] + a - 0.08, E[h])), P = (x, y) => (h ? [y, x] : [x, y]).map(r3);
    if (Math.abs(de[h] - E[h]) < 0.03) pts.pop(); pts.push(P(E[h], yp), P(lado, yp), P(lado, yb - s * (u ? 0.05 : 0.02))); o.pts = enxugar(pts); return r3(Math.abs(lado - E[h]));
  }
  /* tubos do IFC nos finais: entram em f.gas (o mesmo editor de tubos do gás), com disc quando não são de gás. p0 guarda como veio do
     projeto: importar de novo troca só o que ninguém mexeu. O final em que o usuário já desenhou ou ajustou tubos desta disciplina
     fica como está (trocar: vale o do projeto). Devolve { postos, mantidos: [finais] } */
  const tubosDe = (f, k) => ((f && f.gas) || []).filter(t => (t.disc || 'gas') === k);
  function porTubos(t, k, x, M, trocar, so) {   // so: só os tubos desse serviço
    const final = id => (t.disc[k].pontos.find(p => p.id === id) || {}).final, porF = new Map(), R2 = q => aplicar(M, q[0], q[1]).map(r3), mantidos = []; let n = 0, postos = 0;
    for (const u of x.tubos) { const fin = u.final || final(u.ev || u.gas); if (!fin) continue; const o = { id: 'x' + k[0] + (so || '') + (n++), pts: u.base ? u.pts.map(q => q.map(r3)) : u.pts.map(R2), d: u.d, r: u.base ? 0.04 : 0.12 }; if (k !== 'gas') o.disc = k;
      for (const c of ['mat', 's', 'ev', 'cd']) if (u[c]) o[c] = u[c]; if (u.sobe && u.sobe.length) o.sobe = u.sobe.map(v => R2(v).concat(v[2]));
      if (u.cd) { const a = t.disc[k].pontos.find(p => p.id === u.ev), c = t.disc[k].pontos.find(p => p.id === u.cd); c.final = a.final; const m = assentar(o, a, c); if (m) o.comp = m; }   // a condensadora é do apartamento da evaporadora dela
      // hidráulica: a ponta do ramal chega ao ponto do mesmo sistema, que foi levado para a face da parede
      if (u.base) { for (let v = 0; v < 2; v++) { o.pts.reverse(); const P = o.pts, n = P.length - 1, q = P[n], w = P[n - 1]; let m = null, bd = 0.16;
          for (const p of t.disc[k].pontos) if (p.final === fin && p.k !== 'coluna' && (p.s === u.s || !p.s && p.k === 'registro')) { const d = Math.hypot(p.x - q[0], p.y - q[1]); if (d < bd) { bd = d; m = p; } }
          if (m && bd > 0.01) { const h = Math.abs(w[0] - q[0]) < 0.02 ? 1 : Math.abs(w[1] - q[1]) < 0.02 ? 0 : -1; if (h >= 0) q[h] = h ? m.y : m.x; P.push([m.x, m.y]); } }
        o.pts = enxugar(aprumar(o.pts)); }
      if (o.pts.length < 2) continue;   // só sobe na parede: o ponto já mostra
      o.p0 = JSON.stringify(o.pts); (porF.get(fin) || porF.set(fin, []).get(fin)).push(o); }
    for (const f of t.finais) { const tem = tubosDe(f, k).filter(o => !so || o.s === so), novos = porF.get(f.final) || []; if (!trocar && tem.some(o => o.p0 !== JSON.stringify(o.pts))) { if (novos.length) mantidos.push(f.final); continue; }
      if (!tem.length && !novos.length) continue; f.gas = (f.gas || []).filter(o => !tem.includes(o)).concat(novos); postos += novos.length; }
    return { postos, mantidos };
  }

  // centro dos pilares que cruzam a altura z (IFC lido com bb; coordenadas absolutas)
  function pilaresIfc(ifc, z) {
    const o = ifc.origin;
    return ifc.elements.filter(e => /^IFCCOLUMN/.test(e.type) && e.bb && e.bb[2] + o[2] <= z && e.bb[5] + o[2] >= z)
      .map(e => ({ x: (e.bb[0] + e.bb[3]) / 2 + o[0], y: (e.bb[1] + e.bb[4]) / 2 + o[1] }));
  }
  // pilares da base (polígonos fechados da categoria pilar)
  const pilaresBase = base => base.linhas.filter(l => l.cat === 'pilar' && l.fechado).map(l => { const xs = l.pts.map(p => p[0]), ys = l.pts.map(p => p[1]);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }; });
  // M leva a base ao IFC ([a,b,c,d,e,f]: x' = a x + c y + e); a inversa leva o IFC à base
  function inversa(M) { const [a, b, c, d, e, f] = M, det = a * d - b * c; return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det]; }
  const aplicar = (M, x, y) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]];

  /* de que disciplina é o IFC, pelas palavras nos nomes das peças (texto do arquivo, antes da leitura pesada): 'eletrica', 'gas',
     'hidraulica', 'clima', 'obra' (arquitetura ou estrutura) ou null, se não dá para dizer.
     k0: onde o usuário importou; se ela tem pelo menos metade do que a maior tem, é um IFC com várias juntas e vale a escolha dele */
  const PALAVRAS = { eletrica: /eletroduto|condu[ií]te|tomada (2p|baixa|m[eé]dia|alta)|interruptor|interrupor|disjuntor|caixa de luz|ilumina[cç]/i, gas: /(^|[^a-zà-ú])g[aá]s([^a-zà-ú]|$)|multicamada/i,
    hidraulica: /_(af|aq|afaq|esg|esgpluv)_|[aá]gua (fria|quente)|esgoto|hidr[oô]metro|sifonad/i, clima: /evaporadora|condensadora|(^|[^a-z])duto (flex|redondo|retangular)|veneziana|climatiza/i };
  function disciplinaDe(txt, k0) {
    const n = { eletrica: 0, gas: 0, hidraulica: 0, clima: 0, obra: 0 }, re = /= ?IFC([A-Z0-9]+)\('[^']*',#\d+,'([^']*)'/g;
    for (let m; (m = re.exec(txt));) { if (/^(WALL|COLUMN|BEAM|SLAB)/.test(m[1])) { n.obra++; continue; } if (!/^(FLOW|BUILDINGELEMENTPROXY|DISTRIBUTION|PIPE|DUCT|CABLE|OUTLET|LIGHT|SWITCH|VALVE|SANITARY|WASTE|SYSTEM)/.test(m[1])) continue;
      const s = m[2].replace(/\\X2\\00(..)\\X0\\|\\X\\(..)/g, (_, a, b) => String.fromCharCode(parseInt(a || b, 16))); for (const k in PALAVRAS) if (PALAVRAS[k].test(s)) n[k]++; }
    const obra = n.obra; delete n.obra; const [k, q] = Object.entries(n).sort((a, b) => b[1] - a[1])[0]; return q >= 5 ? n[k0] >= q / 2 ? k0 : k : obra >= 5 ? 'obra' : null;
  }

  /* encaixe: niv = pavimento do IFC de referência ({elev}); devolve {M (IFC → base), ok, total} ou null.
     Exige quase todos os pilares do DXF em cima de um do IFC (o mesmo critério do painel antigo). */
  function encaixar(base, ifc, niv, D) {
    const pd = pilaresBase(base), pi = pilaresIfc(ifc, niv.elev + 1.0), a = D.alinhar(pd, pi);
    if (!a || a.escala !== 1 || a.ok < Math.max(3, 0.8 * a.total)) return a ? { erro: 'só ' + a.ok + ' dos ' + a.total + ' pilares da planta bateram com os do arquivo da estrutura.', pilares: [pd.length, pi.length] } : { erro: pi.length ? 'não deu para casar os pilares da planta (' + pd.length + ') com os do arquivo da estrutura (' + pi.length + ').' : 'o arquivo não tem pilares neste pavimento.' };
    return { M: inversa(a.M).map(v => Math.round(v * 1e9) / 1e9), ok: a.ok, total: a.total, espelho: a.espelho };
  }

  /* pilares de cada pavimento que diferem dos do pavimento de referência (o da planta), na base: { '2': [{ de, para }] }, caixas
     [x0,y0,x1,y1]; de null: só existe lá; para null: não existe lá. niveis: AsBuiltExtrator.niveis; pavimento sem nível no arquivo (só os
     citados no meio e até 4 acima do último): a altura sai dos vizinhos. shortcut: a caixa do pilar; pilar girado que mude de tamanho sairia reto */
  function pilaresPorPav(ifc, niveis, ref, M, base) {
    const N = niveis.filter(n => /^\d+$/.test(n.num)).map(n => [+n.num, n.elev]).sort((a, b) => a[0] - b[0]), R = N.find(n => n[0] === +ref); if (!R) return {};
    const o = ifc.origin, em = z => ifc.elements.filter(e => /^IFCCOLUMN/.test(e.type) && e.bb && e.bb[2] + o[2] <= z + 1 && e.bb[5] + o[2] >= z + 1).map(e => { const a = aplicar(M, e.bb[0] + o[0], e.bb[1] + o[1]), b = aplicar(M, e.bb[3] + o[0], e.bb[4] + o[1]);
      return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])].map(r3); }).filter(q => q[2] > base.bb[0] && q[0] < base.bb[2] && q[3] > base.bb[1] && q[1] < base.bb[3]);
    const alt = p => { const i = N.findIndex(n => n[0] >= p); if (i >= 0 && N[i][0] === p) return N[i][1]; const [a, b] = i > 0 ? [N[i - 1], N[i]] : [N[N.length - 2], N[N.length - 1]]; return a && b ? a[1] + (b[1] - a[1]) * (p - a[0]) / (b[0] - a[0]) : null; };
    const refs = em(R[1]), out = {}, sobre = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 0.02 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.02;
    for (let p = N[0][0]; p <= N[N.length - 1][0] + 4; p++) { const z = p === R[0] ? null : alt(p), ps = z == null ? [] : em(z); if (!ps.length) continue; const l = [];
      for (const q of ps) { const r = refs.find(r => sobre(r, q)); if (!r) l.push({ de: null, para: q }); else if (r.some((v, i) => Math.abs(v - q[i]) > 0.01)) l.push({ de: r, para: q }); }
      for (const r of refs) if (!ps.some(q => sobre(r, q))) l.push({ de: r, para: null });
      if (l.length) out[p] = l; }
    return out;
  }

  // para que lado da parede o ponto abre: a normal da parede mais perto que aponta para um cômodo (grade da base)
  function sentido(R, segs, x, y) {
    let best = null, bd = 0.35;
    for (const s of segs) { const dx = s[2] - s[0], dy = s[3] - s[1], L2 = dx * dx + dy * dy; if (L2 < 1e-6) continue; const t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (y - s[1]) * dy) / L2));
      const d = Math.hypot(x - s[0] - dx * t, y - s[1] - dy * t); if (d < bd) { bd = d; const L = Math.sqrt(L2); best = [-dy / L, dx / L]; } }
    if (!best) return null;
    // numa das faces da parede (até 36 cm de espessura): abre para longe da outra face
    const fs = faces(segs, x, y, best).filter(o => Math.abs(o) < 0.36), ate = s => Math.min(...fs.map(o => o * s).filter(o => o > 0.02)), f = ate(1), t = ate(-1), vira = v => (v ? [-best[0], -best[1]] : best).map(r3);
    if (f !== t && fs.some(o => Math.abs(o) <= 0.02)) return vira(f < t);
    if (isFinite(f) && isFinite(t) && Math.abs(f - t) > 0.02) return vira(t < f);   // embutido na parede: a face mais perto
    const livre = (u, r) => { const c = R.cel(x + u[0] * r, y + u[1] * r); if (c < 0) return false; const l = R.lab[c]; return l >= 0 && !R.regs[l].fora; };
    for (const r of [0.2, 0.35, 0.5]) { const a = livre(best, r), b = livre([-best[0], -best[1]], r); if (a !== b) return vira(b); }
    return best.map(r3);
  }

  /* pontos de um pavimento (resultado de lerDisciplina .por.get(num)) na base: x, y (m), h (cm), dir, final */
  const segsParede = base => base.linhas.filter(l => l.cat === 'parede' || l.cat === 'pilar').flatMap(l => l.pts.slice(1).map((q, i) => [l.pts[i][0], l.pts[i][1], q[0], q[1]]));
  const aoContorno = (x, y, P) => Math.min(...P.map((a, i) => { const b = P[(i + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1e-12))); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t); }));
  /* quanto andar (m, no sentido de dir) para o ponto ficar na face da parede para onde ele abre: a face paralela mais para dentro do
     cômodo, entre atras e frente. null: não há parede ali */
  const ateFace = (segs, x, y, dir, atras, frente) => faces(segs, x, y, dir).reduce((m, o) => o >= -atras && o <= frente && (m == null || o > m) ? o : m, null);
  // distância, no sentido de dir, às linhas de parede perpendiculares a dir que passam na frente ou atrás do ponto
  function faces(segs, x, y, dir) {
    const out = [], w = [-dir[1], dir[0]];
    for (const s of segs) { const dx = s[2] - s[0], dy = s[3] - s[1], L = Math.hypot(dx, dy); if (L < 0.05 || Math.abs(dx * dir[0] + dy * dir[1]) / L > 0.05) continue;
      const a = (s[0] - x) * w[0] + (s[1] - y) * w[1], b = (s[2] - x) * w[0] + (s[3] - y) * w[1]; if (Math.min(a, b) > 0.03 || Math.max(a, b) < -0.03) continue;
      out.push((s[0] - x) * dir[0] + (s[1] - y) * dir[1]); }
    return out;
  }
  // tubo cortado no contorno: a ponta que segue para fora do apartamento, com o sentido dela. [[x, y, ux, uy, tubo]]
  // vizinhos: tubos dos outros finais; quem acaba num deles também segue para fora
  function pontasFora(tubos, poly, pontos, vizinhos) {
    const o = [], fins = t => [[t.pts[0], t.pts[1]], [t.pts[t.pts.length - 1], t.pts[t.pts.length - 2]]], D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), vao = (p, t, m) => D(naLinha(t.pts, p), p) < (m || 0.05);
    for (const t of tubos) for (const [p, a] of fins(t)) { const L = D(p, a), u = [(p[0] - a[0]) / L, (p[1] - a[1]) / L]; if (!L || pontos.some(q => Math.hypot(q.x - p[0], q.y - p[1]) < 0.12)) continue;
      if (aoContorno(p[0], p[1], poly) >= 0.1 && root.AB2Base.dentro(p[0], p[1], poly) && !(vizinhos || []).some(v => v.s === t.s && v.disc === t.disc && vao(p, v, 0.3))) continue;   // 0,3 m: a coluna do vizinho, encostada na divisa
      const igual = w => fins(w).some(([q, b]) => D(p, q) < 0.05 && (q[0] - b[0]) * u[0] + (q[1] - b[1]) * u[1] > 0.9 * D(q, b));   // dois ramais que saem juntos pelo mesmo tubo: um sinal só
      const liga = w => { const q = naLinha(w.pts, p); return vao(p, w) && (p[0] - q[0]) * u[0] + (p[1] - q[1]) * u[1] < 0.02; };   // o tubo que a ponta já cruzou e passou (a prumada é adiante) não conta
      if (tubos.some(w => w !== t && w.s === t.s && !igual(w) && liga(w)) || o.some(q => q[4].s === t.s && D(q, p) < 0.05)) continue; o.push([p[0], p[1], u[0], u[1], t]); }
    return o;
  }
  /* tubos de sistemas diferentes um em cima do outro na planta saem lado a lado, a d metros, só no desenho: cada reta (com as que a continuam,
     do mesmo sistema) anda para o lado o mínimo que livra as já postas, na ordem da legenda, com o gás parado. O dado não muda.
     Devolve, por tubo, { pts (os mesmos vértices, andados), ini, fim (o ponto certo, quando a ponta é num ponto e a reta andou) } */
  function ladoALado(tubos, pontos, d) {
    const S = [], chave = t => t.s || t.disc || 'gas', ponto = (a, n) => a[0] * n[0] + a[1] * n[1], cruz = (a, b) => Math.abs(a[0] * b[1] - a[1] * b[0]), D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const de = tubos.map(t => t.pts.slice(1).map((b, i) => { const a = t.pts[i], L = D(a, b); if (L < 1e-6) return null; let u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; if (u[0] < -1e-6 || Math.abs(u[0]) < 1e-6 && u[1] < 0) u = [-u[0], -u[1]];
      const x = [ponto(a, u), ponto(b, u)].sort((p, q) => p - q), s = { a, b, u, n: [-u[1], u[0]], x0: x[0], x1: x[1], s: chave(t), L, g: null }; S.push(s); return s; }));
    const gs = []; for (const s of S) if (!s.g) { s.g = { l: [s], s: s.s, d: 0 }; gs.push(s.g); for (const r of s.g.l) for (const q of S) if (!q.g && q.s === r.s && cruz(q.u, r.u) < 0.05 && Math.abs(ponto(q.a, r.n) - ponto(r.a, r.n)) < 0.02 && Math.min(ponto(q.a, r.u), ponto(q.b, r.u)) < r.x1 + 0.03 && Math.max(ponto(q.a, r.u), ponto(q.b, r.u)) > r.x0 - 0.03) { q.g = s.g; s.g.l.push(q); } }
    const ord = g => g.s === 'gas' ? -9 : ORDEM.indexOf(g.s), postas = []; gs.sort((a, b) => ord(a) - ord(b) || b.l.reduce((t, s) => t + s.L, 0) - a.l.reduce((t, s) => t + s.L, 0));
    for (const g of gs) { const ps = []; for (const s of g.l) for (const q of postas) if (q.s !== s.s && cruz(q.u, s.u) < 0.1) { const e = [ponto(q.a, s.u), ponto(q.b, s.u)].sort((a, b) => a - b); if (Math.min(e[1], s.x1) - Math.max(e[0], s.x0) > 1.5 * d) ps.push((ponto(q.a, s.n) + ponto(q.b, s.n)) / 2 + q.g.d - (ponto(s.a, s.n) + ponto(s.b, s.n)) / 2); }
      const livre = v => ps.every(p => Math.abs(v - p) > d * 0.98); if (!livre(0)) { const c = ps.flatMap(p => [p - d, p + d]).filter(v => Math.abs(v) < 4 * d && livre(v)).sort((a, b) => Math.abs(a) - Math.abs(b)); if (c.length) g.d = c[0]; }
      postas.push(...g.l); }
    // para onde vai o vértice comum a duas retas que andaram
    const vai = (p, s, q) => { const z = q ? s.n[0] * q.n[1] - s.n[1] * q.n[0] : 0; if (Math.abs(z) < 0.3) { const m = q && Math.abs(q.g.d) > Math.abs(s.g.d) ? q : s; return [p[0] + m.n[0] * m.g.d, p[1] + m.n[1] * m.g.d]; }
      return [p[0] + (s.g.d * q.n[1] - q.g.d * s.n[1]) / z, p[1] + (q.g.d * s.n[0] - s.g.d * q.n[0]) / z]; };
    return tubos.map((t, i) => { const l = de[i], ult = l.length - 1; if (l.some(s => !s)) return { pts: t.pts }; const outra = (p, s) => S.find(q => q.s === s.s && q.g !== s.g && cruz(q.u, s.u) > 0.3 && D(naLinha([q.a, q.b], p), p) < 0.05);
      const pts = t.pts.map((p, j) => j && j <= ult ? vai(p, l[j - 1], l[j]) : vai(p, l[j ? ult : 0], outra(p, l[j ? ult : 0]))), preso = j => D(pts[j], t.pts[j]) > 1e-6 && pontos.some(q => Math.hypot(q.x - t.pts[j][0], q.y - t.pts[j][1]) < 0.06) ? t.pts[j] : null; return { pts, ini: preso(0), fim: preso(ult + 1) }; });
  }
  // o sinal dela: a quebra de tubo, um risco em Z atravessado
  function desenharQuebra(pdf, x, y, ux, uy, cor, u) { const P = [[0, -1.3], [0.45, -0.3], [-0.45, 0.3], [0, 1.3]].map(([a, b]) => [x + (ux * a + uy * b) * u, y - (uy * a - ux * b) * u]); pdf.setDrawColor(...cor); pdf.setLineWidth(0.25 * u); for (let i = 1; i < 4; i++) pdf.line(...P[i - 1], ...P[i]); }
  // sistema do ponto de hidráulica (a cor dele); o monocomando mistura os dois e fica sem
  const sistema = p => p.s || (/monocomando/i.test(p.conteudo) ? undefined : p.k === 'registro' || p.k === 'hidrometro' ? /quente/i.test(p.conteudo) ? 'agua-quente' : 'agua' : p.k === 'ralo' || p.k === 'caixa-sifonada' || p.k === 'esgoto-piso' ? 'esgoto' : p.k === 'esgoto' && /gordura/i.test((p.circ || []).join()) ? 'gordura' : SERV[p.k] ? p.k : undefined);
  function importar(r, M, base, R, finais, dentro) {
    const segs = segsParede(base);
    const elev = r.nivel.elev, sem = k => ['luz', 'exaustor', 'caixa-piso', 'tomada-piso', 'ralo', 'caixa-sifonada', 'condensadora', 'ventilador', 'alcapao', 'coluna'].includes(k);
    // de que final é o ponto: o do quadro (rede da elétrica), senão o contorno onde fica o lado para onde ele abre
    // (na parede de divisa, que entra nos dois contornos, vale o cômodo)
    // fora de todos os contornos (condensadora na laje técnica, por exemplo): o final mais perto, até 2,5 m
    const perto = (x, y) => { let best = null, bd = 2.5; for (const f of finais) { const d = aoContorno(x, y, f.poly); if (d < bd) { bd = d; best = f; } } return best; };
    // ponto no meio da parede fina (shaft): abre para o mesmo lado dos vizinhos dele, do mesmo apartamento (água fria, quente e esgoto da pia)
    const pre = r.soDentro ? r.pontos.map(p => { const [x, y] = aplicar(M, p.x, p.y); return { p, x, y, d: sentido(R, segs, x, y) }; }) : [], doVizinho = p => { const e = pre.find(q => q.p === p); if (!e || !e.d || !p.apto) return null; let n = 0;
      for (const q of pre) if (q !== e && q.d && q.p.apto === p.apto && Math.hypot(q.x - e.x, q.y - e.y) < 0.3 && Math.abs((q.x - e.x) * e.d[0] + (q.y - e.y) * e.d[1]) < 0.1) { const c = q.d[0] * e.d[0] + q.d[1] * e.d[1]; n += c < -0.9 ? 1 : c > 0.9 ? -1 : 0; } return n > 1 ? e.d.map(v => -v || 0) : e.d; };
    const out = r.pontos.map(p => { let [x, y] = aplicar(M, p.x, p.y); const fr = p.fr && [M[0] * p.fr[0] + M[2] * p.fr[1], M[1] * p.fr[0] + M[3] * p.fr[1]].map(r3), dir = fr || p.sai && [M[0] * p.sai[0] + M[2] * p.sai[1], M[1] * p.sai[0] + M[3] * p.sai[1]].map(r3) || doVizinho(p) || sentido(R, segs, x, y) || [0, 1];
      const piso = p.k === 'esgoto' && r.soDentro && (p.z0 + p.z1) / 2 - elev < 0.1;   // esgoto da bacia: no piso, sem altura a medir
      const aguaPiso = r.soDentro && p.k === 'agua' && (p.z0 + p.z1) / 2 - elev < 0.15;   // água da bacia: o projeto a deixa no piso, sem altura; fica para medir
      let ajuste = 0;
      if (p.k === 'evaporadora' && p.P) { x -= dir[0] * p.P / 2; y -= dir[1] * p.P / 2; ajuste = ateFace(segs, x, y, dir, 0.2, p.P / 2) || 0; }   // o aparelho encosta na parede: o ponto vai do centro para as costas dele, e daí para a face
      else if (!sem(p.k) && !piso && !p.sai && p.k !== 'medidor' && (r.soDentro || !SIMB_CLIMA[p.k])) ajuste = ateFace(segs, x, y, dir, r.soDentro ? 0.12 : 0.05, r.soDentro ? 0.12 : 0.05) || 0;   // caixa na parede: o símbolo sai da face
      x += dir[0] * ajuste; y += dir[1] * ajuste;
      const fin = (a, b) => { const fs = finais.filter(f => f.poly.length && dentro(a, b, f.poly)); return r.soDentro && fs[1] ? fs.reduce((m, f) => aoContorno(a, b, f.poly) > aoContorno(a, b, m.poly) ? f : m) : fs[0]; };   // hidráulica, nos dois contornos: o mais para dentro
      // o contorno vence a rede: só fica com quem não o contém o dreno, que é da evaporadora dele
      const dono = finais.find(f => f.final === p.apto), cru = aplicar(M, p.x, p.y), em = finais.filter(f => f.poly.length && (dentro(x, y, f.poly) || dentro(cru[0], cru[1], f.poly))), f = dono && (p.k === 'dreno' || !em.length || em.includes(dono)) ? dono : dono && em.length ? em[0] : fin(x + dir[0] * 0.3, y + dir[1] * 0.3) || fin(x, y) || (r.soDentro ? null : perto(x, y));
      // elétrica: caixa 4x2 sem módulo acima de 45 cm é ponto de luz na parede (no projeto da obra a caixa com placa cega fica a 30 cm)
      const luz = p.k === 'caixa' && /4x2/i.test(p.conteudo || '') && p.z0 - elev > 0.45;
      return { id: p.id, k: luz ? 'luz-parede' : piso ? 'esgoto-piso' : p.k, s: r.soDentro ? sistema(p) : undefined, x: r3(x), y: r3(y), h: sem(p.k) || piso || aguaPiso || r.soDentro && (p.z0 + p.z1) / 2 - elev < 0.1 || p.z0 == null || r.soDentro === undefined && /no forro/.test(p.conteudo) ? null : Math.round(((p.k === 'evaporadora' ? p.z0 : (p.z0 + p.z1) / 2) - elev) * 100 + 0.02), L: p.L, P: p.P, ax: p.ax, ...(fr ? { fr } : {}), ajuste: p.k === 'evaporadora' ? r3(ajuste) : undefined, ...(aguaPiso ? { medir: 1 } : {}), nome: p.nome || '', conteudo: p.conteudo || '',
        circ: (p.circ || []).filter(c => c && !/não nomeado/.test(c)).join(', '), final: f ? f.final : null, dir, ...(p.liga ? { liga: p.liga } : {}) }; });
    // caixa polar e dreno ficam dentro da parede, atrás da evaporadora: abrem para o lado dela e são do mesmo apartamento
    const evs = out.filter(q => q.k === 'evaporadora');
    for (const q of out) if (q.k === 'caixa-polar' || q.k === 'dreno') { let ev = null, bd = 1.2; for (const e of evs) { const d = Math.hypot(e.x - q.x, e.y - q.y); if (d < bd) { bd = d; ev = e; } } if (ev) { q.dir = ev.dir; q.final = ev.final; } }
    return r.soDentro ? out.filter(q => q.final) : out;
  }

  /* edições de um apartamento sobre os pontos do projeto (modo restrito): ed = {mov: {id: [x, y, pers]}, apag: {id: 1}, novos: [ponto]}.
     O ponto do projeto não muda: o movido leva a posição nova (e a original em x0, y0), o apagado sai, o novo entra.
     pers (opcional): 1 = ponto personalizado, escolha do cliente. */
  function aplicarEdicoes(pontos, ed) {
    if (!ed) return pontos; const mov = ed.mov || {}, apag = ed.apag || {};
    return pontos.filter(p => !apag[p.id]).map(p => mov[p.id] ? Object.assign({}, p, { x: mov[p.id][0], y: mov[p.id][1], x0: p.x, y0: p.y, movido: mov[p.id][0] !== p.x || mov[p.id][1] !== p.y, pers: !!mov[p.id][2] }) : p)
      .concat((ed.novos || []).map(p => Object.assign({}, p, { novo: true })));
  }
  // sentido ao longo da parede: à direita de quem olha para ela (o ponto abre para dir)
  const aoLongo = dir => [-dir[1], dir[0]];
  // deslocamento (m, com sinal, ao longo da parede) do ponto movido em relação ao projeto
  const deslocamento = p => p.movido ? r3((p.x - p.x0) * aoLongo(p.dir)[0] + (p.y - p.y0) * aoLongo(p.dir)[1]) : 0;
  // ponto novo encostado na face da parede mais perto do toque (até 60 cm): posição na face e o lado para onde abre
  function naParede(segs, R, x, y, tol) {
    let best = null, bd = tol || 0.6;
    for (const s of segs) { const dx = s[2] - s[0], dy = s[3] - s[1], L2 = dx * dx + dy * dy; if (L2 < 1e-6) continue; const t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (y - s[1]) * dy) / L2));
      const q = [s[0] + dx * t, s[1] + dy * t], d = Math.hypot(x - q[0], y - q[1]); if (d < bd) { bd = d; best = q; } }
    if (!best) return null; const dir = sentido(R, segs, best[0], best[1]) || [0, 1];
    return { x: r3(best[0]), y: r3(best[1]), dir };
  }
  /* de onde cada projeto conta a altura e o que somar para chegar ao contrapiso. esp: espessuras (cm) do contrapiso e do
     revestimento; as da arquitetura desta obra: laje 19,08, contrapiso 19,14, piso cerâmico 19,15 */
  const PISOS = { acab: 'piso acabado', contra: 'contrapiso', laje: 'laje' }, ESP = { contra: 6, acab: 1 };
  /* as caixas 4x2 da elétrica vêm no IFC todas com a mesma folga abaixo da altura escrita no projeto (27, 67, 107 = 30, 70, 110):
     se a maioria tem o mesmo resto, a folga é essa, e a altura volta à escrita (múltiplo de 5); o que não casa fica como está */
  function semFolga(hs) {
    const c = new Map(); for (const h of hs) if (h != null) { const r = ((h % 10) + 10) % 10; c.set(r, (c.get(r) || 0) + 1); }
    const [r, n] = [...c].sort((a, b) => b[1] - a[1])[0] || [0, 0], f = r > 5 ? 10 - r : -r, tot = [...c.values()].reduce((a, b) => a + b, 0);
    if (!f || Math.abs(f) > 4 || n < 0.6 * tot) return hs;
    return hs.map(h => { if (h == null) return h; const m = Math.round((h + f) / 5) * 5; return Math.abs(h + f - m) <= 1 ? m : h; });
  }
  function acertarAlturas(t) {
    t.esp = Object.assign({}, ESP, t.esp);
    for (const [k, d] of Object.entries(t.disc || {})) {
      d.piso = d.piso || 'acab';
      if (d.pontos.some(p => p.hp === undefined)) { const hs = d.pontos.map(p => p.h); (k === 'eletrica' ? semFolga(hs) : hs).forEach((h, i) => { d.pontos[i].hp = h; }); }   // acabou de vir do IFC
      for (const p of d.pontos) if (p.k === 'ventilacao' && /forro/i.test(p.nome)) p.hp = null;   // grelha no forro: o projeto a põe na cota do piso, não é altura
      const s = d.piso === 'laje' ? -t.esp.contra : d.piso === 'contra' ? 0 : t.esp.acab; for (const p of d.pontos) p.h = p.hp == null ? null : p.hp + s; }
  }
  /* gás: medidor, registro e regulador ficam no armário do corredor, junto da parede de outro apartamento (o medidor do 401 saía no
     403). Só entram os finais que têm ponto de gás, e cada peça vai para um deles, a mais perto primeiro (confere com o caminho dos
     tubos no IFC desta obra). Pode rodar quantas vezes for: o resultado é o mesmo. */
  function acertarGas(t) {
    const ps = t.disc && t.disc.gas ? t.disc.gas.pontos : [], com = (t.finais || []).filter(f => f.poly.length && ps.some(p => p.k === 'gas' && p.final === f.final)); if (!com.length) return;
    for (const k of ['medidor', 'registro-gas', 'regulador']) { const falta = new Set(ps.filter(p => p.k === k)), pares = [...falta].flatMap(p => com.map(f => [aoContorno(p.x, p.y, f.poly), p, f])).sort((a, b) => a[0] - b[0]);
      for (let livres = new Set(com); falta.size;) { const par = pares.find(([, p, f]) => falta.has(p) && livres.has(f)); if (!par) { livres = new Set(com); continue; } par[1].final = par[2].final; falta.delete(par[1]); livres.delete(par[2]); } }
    for (const p of ps) if (p.liga) { const fs = [...new Set(p.liga.map(id => (ps.find(q => q.id === id) || {}).final).filter(Boolean))]; if (fs.length && !fs.includes(p.final)) p.final = fs[0]; p.com = fs.filter(f => f !== p.final); }   // peça comum: de quem são os medidores que ela serve
  }
  // altura do ponto no apartamento: a medida (uni.alturas[id]) ou a de projeto
  function altura(p, uni) { const m = uni && uni.alturas ? uni.alturas[p.id] : undefined, real = m == null || m === '' ? null : +m;
    return { proj: p.h, real, mudou: real != null && p.h != null && Math.abs(real - p.h) >= 0.5 }; }

  const CENTRO = p => (root.AsBuiltPrancha ? root.AsBuiltPrancha.NO_CENTRO : new Set()).has(p.k) || ['condensadora', 'ventilador', 'alcapao'].includes(p.k);
  const EH_MAQ = p => p.k === 'evaporadora' || p.k === 'condensadora';
  const COR_PERS = [150, 30, 140];   // ponto personalizado: na tela e na prancha
  /* medidas (m) das peças do projeto, iguais em todas as capacidades: a caixa do IFC (L x P) da condensadora vai dos pés de trás aos da
     frente, com a tampa das ligações num lado; a da evaporadora traz 5,5 cm de ligações atrás, que ficam na parede.
     shortcut: valem para os modelos desta obra; outro modelo muda alguns centímetros nos detalhes, não no tamanho */
  const CORPO = { evaporadora: { atras: 0.055, aba: 0.092 }, condensadora: { tampa: 0.092, costas: 0.03, frente: 0.33, grade: 0.35, tampaFim: 0.29 } };
  // a máquina no tamanho dela: os quatro cantos (m). A evaporadora encosta as costas no ponto; a condensadora tem o ponto no meio.
  // u: para onde sai o ar; w: ao longo do comprimento, para o lado da tampa das ligações
  function maquina(p) {
    const ev = p.k === 'evaporadora', L = (p.L || 0.9) / 2, P = ev ? (p.P || 0.311) - CORPO.evaporadora.atras : p.P || 0.385, u = ev ? p.dir : p.fr || (p.ax ? [-p.ax[1], p.ax[0]] : p.dir), w = [-u[1], u[0]], a0 = ev ? 0 : -P / 2;
    return { u, w, L, P, a0, q: [[a0, -L], [a0 + P, -L], [a0 + P, L], [a0, L]].map(([a, b]) => [p.x + u[0] * a + w[0] * b, p.y + u[1] * a + w[1] * b]) };
  }
  /* silhueta de cima, em metros: a = das costas para a frente (saída do ar), b = ao longo, + para o lado das ligações.
     [{ q: [[a, b]…], fecha, fino, cinza }], na ordem de desenhar */
  function silhueta(p) {
    const { L, P } = maquina(p), ret = (a0, b0, a1, b1) => [[a0, b0], [a1, b0], [a1, b1], [a0, b1]];
    // retângulo com os cantos arredondados: r0 atrás, r1 na frente
    const cantos = (a0, b0, a1, b1, r0, r1) => [[a0 + r0, b0 + r0, 180, r0], [a1 - r1, b0 + r1, 270, r1], [a1 - r1, b1 - r1, 0, r1], [a0 + r0, b1 - r0, 90, r0]].flatMap(([a, b, g, r]) => [0, 30, 60, 90].map(t => (g + t) * Math.PI / 180).map(t => [a + r * Math.cos(t), b + r * Math.sin(t)]));
    if (p.k === 'evaporadora') { const f = P - 0.03, j = L - CORPO.evaporadora.aba; return [{ q: cantos(0, -L, P, L, 0.008, 0.03), fecha: true }, { q: [[f, -L], [f, L]], fino: true }, { q: [[0, j], [f, j]], fino: true }, ...[0.03, 0.055].map(a => ({ q: [[a, -L + 0.03], [a, j - 0.03]], fino: true }))]; }
    const c = CORPO.condensadora, k = P / 0.385, a = v => (v * k) - P / 2, bT = L - c.tampa, pe = b => [ret(a(0), b - 0.02, a(c.costas + 0.02), b + 0.02), ret(a(c.frente - 0.02), b - 0.02, a(0.385), b + 0.02)];
    return [...[L - 0.232, -L + 0.14].flatMap(pe).map(q => ({ q, fecha: true, fino: true })), { q: ret(a(c.frente - 0.02), -L + 0.04, a(c.grade), L - 0.292), fecha: true, fino: true, cinza: true },
      { q: ret(a(c.costas), bT - 0.02, a(c.tampaFim), L), fecha: true, fino: true }, { q: cantos(a(c.costas), -L, a(c.frente), bT, 0.015, 0.015), fecha: true, cinza: true }];
  }
  const capacidade = p => btu(p) && btu(p).replace('k', '.000 Btu/h');
  function desenharMaquina(pdf, X, Y, p, cor, tela, semTexto) {
    const m = maquina(p), F = ([a, b]) => [X(p.x + m.u[0] * a + m.w[0] * b), Y(p.y + m.u[1] * a + m.w[1] * b)], ev = p.k === 'evaporadora', mm = Math.abs(X(1) - X(0));
    pdf.setDrawColor(...cor); for (const t of silhueta(p).slice(0, semTexto && ev ? 4 : 9)) { const q = t.q.map(F); pdf.setLineWidth((t.fino ? 0.15 : 0.35) * (tela ? 4.5 : semTexto ? 0.7 : 1)); if (!t.fecha) { pdf.line(q[0][0], q[0][1], q[1][0], q[1][1]); continue; }
      const f = t.cinza ? 236 : 255; pdf.setFillColor(f, f, f); pdf.lines(q.slice(1).map((v, i) => [v[0] - q[i][0], v[1] - q[i][1]]), q[0][0], q[0][1], [1, 1], 'FD', true); }
    // a capacidade, no espaço livre do corpo; na escala pequena só o número e, se nem ele cabe, só a silhueta
    let t = capacidade(p); if (!t || semTexto) return; const [a0, a1, b0, b1] = ev ? [0.055, m.P - 0.03, -m.L, m.L - CORPO.evaporadora.aba] : [m.P * (0.03 / 0.385 - 0.5), m.P * (0.33 / 0.385 - 0.5), -m.L, m.L - CORPO.condensadora.tampa], vao = (a1 - a0) * mm, comp = (b1 - b0) * mm;
    pdf.setFont('helvetica', 'bold'); let h = tela ? Math.min(15, vao * 0.5) : 2.5; const larg = () => { pdf.setFontSize(h / 0.247); return pdf.getTextWidth ? pdf.getTextWidth(t) : t.length * h * 0.6; };
    if (!tela && larg() > comp - 1) t = t.replace(' Btu/h', ''); if (tela && larg() > comp * 0.92) h *= comp * 0.92 / larg(); if (tela ? h < 6 : larg() > comp - 1 || vao < 2.9) return; larg();
    pdf.setTextColor(...cor); const c = F([(a0 + a1) / 2, (b0 + b1) / 2]); if (Math.abs(m.w[1]) > 0.5) pdf.text(t, c[0] + h * 0.5, c[1], { align: 'center', angle: 90 }); else pdf.text(t, c[0], c[1] + h * 0.5, { align: 'center' });   // de pé, lê de baixo para cima
  }
  function simbolo(pdf, p, x, y, d, k, cor, AP) {
    if (!SIMB_CLIMA[p.k] || AP.SIMB[p.k] !== SIMB_CLIMA[p.k]) return AP.simbNBR(pdf, p, x, y, d, k, cor);
    if (p.k === 'ventilador') return AP.simbNBR(pdf, Object.assign({}, p, { k: 'exaustor' }), x, y, d, k, cor);
    return AP.simbNBR(pdf, Object.assign({}, p, { k: p.k === 'dreno' ? 'dreno' : p.k }), x, y, d, k, cor);
  }
  const NADA = new Proxy({}, { get: () => () => {} }), extensao = (p, AP) => simbolo(NADA, p, 0, 0, [1, 0], 1, [0, 0, 0], AP);

  // circuitos da caixa: "5,6, 9,10" no projeto são dois, 5,6 e 9,10
  const circTexto = p => /^\d/.test(p.circ || '') ? String(p.circ).split(', ').slice(0, 2).join('/') : '';
  /* desenho dos pontos (API do jsPDF, mm): os símbolos, saindo da face da parede e em fila quando estão no mesmo lugar, e ao lado de cada
     um a altura (na prancha, também o circuito). Nenhum símbolo ou número fica em cima de outro: o símbolo se afasta da parede, o número
     procura o lugar livre mais perto e, se foi longe, ganha um fio até o símbolo. Na prancha sai tudo preto e só o valor (não há sinal de
     diferença entre projeto e obra), menos o ponto personalizado. kk: tamanho do símbolo; cor0: cor da camada, só na tela (medido = verde,
     mudado = vermelho, selId = laranja); evitar: [[x1, y1, x2, y2]] (m) de paredes e tubos, que o número não deve cruzar;
     cheio: [[x0, y0, x1, y1]] (já no papel) onde não se desenha, os nomes dos cômodos */
  // as caixas dos símbolos na folha (as filas inteiras), para os nomes dos cômodos desviarem delas; 1 mm a mais embaixo e à direita, de onde vem o acento do nome (a caixa do nome não conta com ele)
  const filas = (X, Y, pontos, AP, kk) => desenharPontos(null, X, Y, pontos, null, AP, kk).map(b => [b[0], b[1], b[2] + 1, b[3] + 1]);
  // gás: o ponto encostado num tubo ganha a haste até ele (tb), para o regulador não parecer solto. segs: [[x1, y1, x2, y2]] dos tubos
  function ateOTubo(pontos, segs) {
    return pontos.map(p => { if (!/^(medidor|regulador|registro)$/.test(p.k) || !p.dir) return p; let m = 0.2;
      for (const [x1, y1, x2, y2] of segs) { const a = x2 - x1, b = y2 - y1, k = b * p.dir[0] - a * p.dir[1]; if (Math.abs(k) < 1e-6) continue;   // tubo paralelo à haste
        const w = [p.x - x1, p.y - y1], e = (w[0] * b - w[1] * a) / k, t = (w[0] * p.dir[1] - w[1] * p.dir[0]) / -k; if (e > 0.005 && e < m && t > -0.01 && t < 1.01) m = e; }
      return m < 0.2 ? Object.assign({}, p, { tb: [p.x - p.dir[0] * m, p.y - p.dir[1] * m] }) : p; });
  }
  function desenharPontos(pdf, X, Y, pontos, uni, AP, kk, PT, cor0, selId, evitar, cheio) {
    // caixa polar e dreno atrás de uma evaporadora (e o dreno junto da condensadora): na ponta do aparelho, ao longo da parede
    const evs = pontos.filter(EH_MAQ), evDe = q => evs.find(e => (e.k === 'evaporadora' || q.k === 'dreno') && (() => { const w = aoLongo(e.dir), dx = q.x - e.x, dy = q.y - e.y; return Math.abs(dx * w[0] + dy * w[1]) < (e.L || 0.9) / 2 + 0.1 && Math.abs(dx * e.dir[0] + dy * e.dir[1]) < 0.4; })());
    pontos = pontos.map(q => { if (q.k !== 'caixa-polar' && q.k !== 'dreno') return q; const e = evDe(q); if (!e) return q;
      const w = aoLongo(e.dir), t = (q.x - e.x) * w[0] + (q.y - e.y) * w[1], s = t < 0 ? -1 : 1, b = s * ((e.L || 0.9) / 2 + 0.12);
      return Object.assign({}, q, { x: e.x + w[0] * b, y: e.y + w[1] * b, dir: e.dir }); });
    const corDe = p => { const a = altura(p, uni); return p.pers && p.id !== selId ? COR_PERS : !cor0 ? (SERV[p.s] ? SERV[p.s][1] : [20, 20, 20]) : p.id === selId ? [230, 110, 0] : a.mudou || p.movido || p.novo ? [200, 30, 30] : a.real != null ? [40, 160, 90] : p.cor || SERV[p.s] && SERV[p.s][1] || cor0; }, valor = p => { const a = altura(p, uni); return a.real != null ? a.real : a.proj; };
    const ocup = [], bate = b => ocup.reduce((t, o) => t + Math.max(0, Math.min(b[2], o[2]) - Math.max(b[0], o[0])) * Math.max(0, Math.min(b[3], o[3]) - Math.max(b[1], o[1])), 0), caixa = (...ps) => [Math.min(...ps.map(p => p[0])), Math.min(...ps.map(p => p[1])), Math.max(...ps.map(p => p[0])), Math.max(...ps.map(p => p[1]))];
    const rot = [];   // números a pôr: { p, c (meio do símbolo), u, v (para dentro do cômodo e ao longo da parede), ru, rv (meio tamanho do símbolo) }
    for (const p of pontos) if (EH_MAQ(p)) { const m = maquina(p); ocup.push(caixa(...m.q.map(v => [X(v[0]), Y(v[1])]))); }
    // pontos do mesmo conjunto (até 15 cm, na mesma face) se encadeiam, como no projeto
    const grupos = []; for (const p of pontos) { if (EH_MAQ(p) || CENTRO(p)) continue; const g = grupos.find(g => g[0].dir[0] * p.dir[0] + g[0].dir[1] * p.dir[1] > 0.9 && Math.hypot(g[0].x - p.x, g[0].y - p.y) < (SIMB_CLIMA[p.k] && SIMB_CLIMA[g[0].k] ? 0.3 : 0.15)); if (g) g.push(p); else grupos.push([p]); }
    for (const g of grupos) { const d = g[0].dir, u = [d[0], -d[1]], v = [d[1], d[0]], x0 = X(g[0].x), y0 = Y(g[0].y), exts = g.map(p => extensao(Object.assign({}, p, { h: valor(p) }), AP)), tot = exts.reduce((a, b) => a + b, 0), P = (a, b) => [x0 + (u[0] * a + v[0] * b) * kk, y0 + (u[1] * a + v[1] * b) * kk];
      // em cima de outro símbolo (dois pontos vizinhos, canto): a fila começa mais longe da parede, com o risquinho até lá
      let ini = 0; while (ini < 14 && bate(caixa(P(ini + 0.3, -1.25), P(ini + tot, 1.25))) > 0.3 * kk * kk) ini += 0.5; if (ini >= 14) ini = 0;
      ocup.push(caixa(P(ini + 0.3, -1.25), P(ini + tot, 1.25))); g.ini = ini; let a = ini;
      g.forEach((p, i) => { const b0 = a; a += exts[i]; const larg = p.k === 'qd' ? 3.2 : p.k === 'medidor' ? 2 : 1.4; rot.push({ p, g, c: P((b0 + 0.9 + a) / 2, 0), u, v, ru: (a - b0 - 0.9) / 2 * kk, rv: larg * kk }); }); }
    if (!pdf) return ocup.concat(pontos.filter(p => !EH_MAQ(p) && CENTRO(p)).map(p => [X(p.x) - 2.2 * kk, Y(p.y) - 2.2 * kk, X(p.x) + 2.2 * kk, Y(p.y) + 2.2 * kk]));
    for (const b of cheio || []) ocup.push(b);   // a fila de símbolos não sai do lugar por causa de um nome: a haste riscaria o nome
    for (const p of pontos) if (EH_MAQ(p)) desenharMaquina(pdf, X, Y, p, corDe(p), !!cor0);
    // no teto e no piso: se cair em cima de um símbolo da parede ou do nome do cômodo, sai para o lado (até 6 mm no papel)
    for (const p of pontos) if (!EH_MAQ(p) && CENTRO(p)) { const r = 2.7 * kk, cx = (a, b) => [X(p.x) + a - r, Y(p.y) + b - r, X(p.x) + a + r, Y(p.y) + b + r]; let m = [0, 0, bate(cx(0, 0))];
      for (let e = 0.5; m[2] > 0.05 && e <= 6; e += 0.5) for (let i = 0; i < 16; i++) { const a = Math.cos(i * Math.PI / 8) * e * kk, b = Math.sin(i * Math.PI / 8) * e * kk, n = bate(cx(a, b)); if (n < m[2] - 0.05) m = [a, b, n]; }
      ocup.push(cx(m[0], m[1])); simbolo(pdf, p, X(p.x) + m[0], Y(p.y) + m[1], p.dir, kk, corDe(p), AP); }
    for (const g of grupos) { const d = g[0].dir, x0 = X(g[0].x), y0 = Y(g[0].y); let a = g.ini;
      if (a) { pdf.setDrawColor(...corDe(g[0])); pdf.setLineWidth(0.22 * kk); pdf.line(x0, y0, x0 + d[0] * a * kk, y0 - d[1] * a * kk); }
      const tb = (g.find(p => p.tb) || {}).tb; if (tb) { pdf.setDrawColor(...corDe(g[0])); pdf.setLineWidth(0.22 * kk); pdf.line(X(tb[0]), Y(tb[1]), x0, y0); }
      for (const p of g) a += simbolo(pdf, Object.assign({}, p, { h: valor(p) }), x0 + d[0] * a * kk, y0 - d[1] * a * kk, d, kk, corDe(p), AP); }
    for (const p of pontos) if (p.k === 'evaporadora') { const m = maquina(p), c = [p.x + m.u[0] * m.P / 2, p.y + m.u[1] * m.P / 2], k = Math.abs(X(1) - X(0)); rot.push({ p, c: [X(c[0]), Y(c[1])], u: [p.dir[0], -p.dir[1]], v: [p.dir[1], p.dir[0]], ru: m.P / 2 * k, rv: m.L * k, frente: true }); }
    const segs = (evitar || []).map(s => [X(s[0]), Y(s[1]), X(s[2]), Y(s[3])]), H = cor0 ? 2 * kk : 2.5;
    // quanto do segmento passa por dentro da caixa (mm)
    const dentroDe = (s, b) => { let t0 = 0, t1 = 1; const dx = s[2] - s[0], dy = s[3] - s[1]; for (const [p, q] of [[-dx, s[0] - b[0]], [dx, b[2] - s[0]], [-dy, s[1] - b[1]], [dy, b[3] - s[1]]]) { if (Math.abs(p) < 1e-9) { if (q < 0) return 0; continue; } const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); if (t0 >= t1) return 0; } return (t1 - t0) * Math.hypot(dx, dy); };
    const cxSim = o => { const x = Math.abs(o.u[0]) * o.ru + Math.abs(o.v[0]) * o.rv, y = Math.abs(o.u[1]) * o.ru + Math.abs(o.v[1]) * o.rv; return [o.c[0] - x, o.c[1] - y, o.c[0] + x, o.c[1] + y]; };
    // o fio do número até a borda do símbolo (por dentro ele viraria outro símbolo)
    const fioDe = (r, bx) => { const q = [Math.max(bx[0], Math.min(bx[2], r.c[0])), Math.max(bx[1], Math.min(bx[3], r.c[1]))], b = cxSim(r), z = [Math.max(b[0], Math.min(b[2], q[0])), Math.max(b[1], Math.min(b[3], q[1]))]; return [z[0], z[1], q[0], q[1]]; };
    const lado = (s, x, y) => (s[2] - s[0]) * (y - s[1]) - (s[3] - s[1]) * (x - s[0]), cruzam = (a, b) => lado(a, b[0], b[1]) * lado(a, b[2], b[3]) < 0 && lado(b, a[0], a[1]) * lado(b, a[2], a[3]) < 0;
    // dois números de símbolos vizinhos em ordem trocada, ou os fios deles cruzados: um seria lido como do outro
    const inverte = (r, c, bx, o) => { const dx = o.r.c[0] - r.c[0], dy = o.r.c[1] - r.c[1], L = Math.hypot(dx, dy); if (L > 12 || L < 0.1) return false;
      return o.r.g === r.g && ((o.best.c[0] - c[0]) * dx + (o.best.c[1] - c[1]) * dy) / L < -0.5 || cruzam(fioDe(r, bx), fioDe(o.r, o.best.bx)); };
    const vao = (b, o) => { const x = Math.abs(o.u[0]) * o.ru + Math.abs(o.v[0]) * o.rv, y = Math.abs(o.u[1]) * o.ru + Math.abs(o.v[1]) * o.rv; return Math.hypot(Math.max(b[0] - o.c[0] - x, 0, o.c[0] - x - b[2]), Math.max(b[1] - o.c[1] - y, 0, o.c[1] - y - b[3])); };
    const trocadoDe = (r, b) => { const d = vao(b, r); return rot.some(o => o !== r && vao(b, o) < d + 0.5); };
    // o fio também não passa por cima de outro número (mm)
    const comFio = (lg, tr) => lg > 2.5 || tr, sobre = (r, bx, lg, out) => { const f = comFio(lg, lg > 1 && trocadoDe(r, bx)) && fioDe(r, bx); return out.reduce((t, o) => t + 3 * ((f ? dentroDe(f, o.best.bx) : 0) + (comFio(o.best.longe, o.tr) ? dentroDe(fioDe(o.r, o.best.bx), bx) : 0)), 0); };
    const lugar = rs => { const oc0 = ocup.length, out = []; let soma = 0; for (const r of rs) { const p = r.p, a = altura(p, uni), h = valor(p); if (h == null) continue; const mudou = !!cor0 && a.mudou;
      const circ = !cor0 && p.k !== 'qd' && /^\d/.test(p.circ || '') ? ' C' + circTexto(p) : '', tx = String(Math.round(h)) + (p.k === 'gas' && AP.aparelhoGas ? ' ' + AP.aparelhoGas(p) : '') + circ + (mudou && a.proj != null ? ' (' + a.proj + ')' : '');
      pdf.setFont('helvetica', mudou ? 'bold' : 'normal'); pdf.setFontSize(PT ? PT(cor0 ? 1.6 * kk : 2.5) : 7); const w = pdf.getTextWidth ? pdf.getTextWidth(tx) : tx.length * H * 0.75, gap = 0.7 * (cor0 ? kk : 1);
      // mais perto do símbolo de outro ponto do que do seu: o número seria lido como do outro
      const trocado = b => trocadoDe(r, b);
      let best = null; const du = (Math.abs(r.u[0]) * w + Math.abs(r.u[1]) * H) / 2, dv = (Math.abs(r.v[0]) * w + Math.abs(r.v[1]) * H) / 2;
      const tenta = (a, b, custo) => { const c = [r.c[0] + r.u[0] * a + r.v[0] * b, r.c[1] + r.u[1] * a + r.v[1] * b], bx = [c[0] - w / 2 - 0.3, c[1] - H / 2 - 0.3, c[0] + w / 2 + 0.3, c[1] + H / 2 + 0.3];
        const lg = Math.max(0, Math.abs(a) - r.ru - du, Math.abs(b) - r.rv - dv), fio = lg > 2.5 * (cor0 ? kk : 1) ? [r.c[0], r.c[1], Math.max(bx[0], Math.min(bx[2], r.c[0])), Math.max(bx[1], Math.min(bx[3], r.c[1]))] : null;   // o fio até o número também não passa por cima do nome do cômodo
        const n = custo + (!cor0 && out.some(o => inverte(r, c, bx, o)) ? 9 : 0) + (cor0 ? 0 : sobre(r, bx, lg, out)) + (trocado(bx) ? lg > 1.5 ? 1.5 : 9 : 0) + (fio ? (cheio || []).reduce((t, q) => t + 3 * dentroDe(fio, q), 0) + (cor0 ? 0 : rot.reduce((t, o) => t + (o === r ? 0 : dentroDe(fio, cxSim(o))), 0)) : 0) + 4 * bate(bx) + (evitar ? segs.reduce((t, s) => t + dentroDe(s, bx), 0) : 0); if (!best || n < best.n - 1e-6) best = { n, c, bx, longe: lg }; };
      const passo = H * 0.8; for (const e of [0, 1, 2, 3, 4, 5, 6]) { if (best && best.n < e * 0.8) break;
        tenta(r.ru + gap + du + e * passo, 0, e * 0.8 + (r.frente ? 0 : 0.7)); for (const s of [1, -1]) for (const t of [0, 1, -1, 2, -2, 3, -3]) tenta(t * passo, s * (r.rv + gap + dv + e * passo), e * 0.8 + Math.abs(t) * 0.5 + (r.frente ? 3 : 0)); }
      ocup.push(best.bx); soma += best.n; out.push({ r, p, tx, best, mudou, tr: trocado(best.bx) }); } ocup.length = oc0; return { soma, out }; };
    // o lugar de um número depende dos que já foram postos: na prancha, a melhor de quatro ordens
    const ops = cor0 ? [rot] : [rot, rot.slice().reverse(), rot.slice().sort((a, b) => a.c[0] - b.c[0]), rot.slice().sort((a, b) => b.c[0] - a.c[0])];
    for (const { r, p, tx, best, mudou, tr } of ops.map(lugar).reduce((m, q) => q.soma < m.soma - 1e-6 ? q : m).out) { const cor = corDe(p); if (!cor0) { pdf.setFillColor(255, 255, 255); pdf.rect(best.bx[0], best.bx[1], best.bx[2] - best.bx[0], best.bx[3] - best.bx[1], 'F'); }   // no papel, as linhas claras da planta não passam por dentro do número
      pdf.setFont('helvetica', mudou ? 'bold' : 'normal'); pdf.setFontSize(PT ? PT(cor0 ? 1.6 * kk : 2.5) : 7); pdf.setTextColor(...cor);
      if (best.longe > 2.5 * (cor0 ? kk : 1) || !cor0 && tr) { const f = fioDe(r, best.bx); pdf.setDrawColor(...cor); pdf.setLineWidth(cor0 ? 0.8 : 0.1); if (Math.hypot(f[2] - f[0], f[3] - f[1]) > 1) pdf.line(...f); }
      pdf.text(tx, best.c[0], best.c[1] + H / 2, { align: 'center' }); }
  }
  const SERV = { agua: ['Água fria', [30, 105, 215]], 'agua-quente': ['Água quente', [210, 40, 60]], esgoto: ['Esgoto', [150, 95, 50]], gordura: ['Gordura', [235, 120, 80]], ventilacao: ['Ventilação', [185, 160, 0]], dreno: ['Dreno do ar-condicionado', [0, 155, 110]] };
  /* tubulação em planta: cor do serviço e, onde desce ou sobe na parede, o círculo com o ponto */
  const COR_CLIMA = [52, 92, 140], corTubo = t => t.disc === 'clima' ? COR_CLIMA : t.s && SERV[t.s] ? SERV[t.s][1] : [222, 170, 0];
  // o ponto da linha mais perto de q (o tubo pode ter sido arrastado depois da importação)
  function naLinha(P, q) { let m = null, bd = Infinity; for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1e-9))), c = [a[0] + dx * t, a[1] + dy * t], d = Math.hypot(q[0] - c[0], q[1] - c[1]); if (d < bd) { bd = d; m = c; } } return m; }
  function desenharSobe(pdf, x, y, cor, u) { pdf.setDrawColor(...cor); pdf.setFillColor(255, 255, 255); pdf.setLineWidth(0.3 * u); pdf.circle(x, y, 1.2 * u, 'FD'); pdf.setFillColor(...cor); pdf.circle(x, y, 0.45 * u, 'F'); }
  /* legenda dos tubos que aparecem: [{ cor, nome }] ou [{ desenho, nome }], para desenharLegenda. pontos: para dizer a máquina de cada bitola */
  function legendaTubos(tubos, pontos) {
    const m = new Map(), o = []; for (const t of naOrdem(tubos)) { const k = t.s || t.disc || 'gas', g = m.get(k) || m.set(k, { t, d: new Set(), mat: new Map() }).get(k), ev = t.ev && pontos.find(p => p.id === t.ev); if (t.mat) g.mat.set(t.mat, (g.mat.get(t.mat) || 0) + t.pts.length); (t.disc === 'clima' ? [(t.d || []).join(' e ') + (ev && btu(ev) ? ' (' + btu(ev).replace('k', '.000') + ')' : '')] : t.d || []).filter(Boolean).forEach(d => g.d.add(d)); }
    for (const { t, d, mat } of m.values()) { const ds = t.disc === 'clima' ? [...d].sort().join(', ') : [...d].map(q => parseFloat(q)).sort((a, b) => b - a).join(', ').replace(/, (\d+)$/, ' e $1') + ' mm';
      o.push({ cor: corTubo(t), nome: (t.disc === 'clima' ? 'Tubulação de cobre' : t.s && SERV[t.s] ? SERV[t.s][0] : 'Tubulação de gás') + (mat.size ? ', ' + [...mat].filter(([, n]) => n > [...mat.values()].reduce((a, b) => a + b) * 0.1).map(q => q[0]).join(' e ') : '') + (d.size ? ': ' + ds : '') }); }
    if (tubos.some(t => t.sobe && t.sobe.length)) o.push({ nome: 'A tubulação desce pela parede', desenho: (pdf, x, y) => desenharSobe(pdf, x + 4, y, corTubo(tubos.find(t => t.sobe && t.sobe.length)), 1) });
    return o;
  }
  // legenda: símbolos que aparecem, numa coluna (x, y, largura); devolve a altura usada
  // linhas: itens de traço antes dos símbolos (a tubulação), [{ cor: [r,g,b], nome }] ou [{ desenho(pdf, x, y), nome }]; kk: o tamanho dos símbolos no desenho
  function desenharLegenda(pdf, x, y, w, pontos, AP, PT, titulo, hMax, linhas, kk) {
    const k = kk || 1, maq = pontos.filter(EH_MAQ), resto = pontos.filter(p => !EH_MAQ(p)), itens = AP.legendaNBR(resto), eletr = resto.some(q => q.k !== 'qd' && /^\d/.test(q.circ || '')), tx0 = 12, H = 2.5, circs = resto.filter(q => q.k !== 'qd').map(q => circTexto(q)), ex = (circs.join('/').match(/\d+,\d+/) || [''])[0];
    const nota = [resto.some(q => q.h != null) ? 'Número ao lado do ponto: altura em cm, do contrapiso ao centro ' + (eletr ? 'da caixa.' : 'do ponto.') : '', maq.some(q => q.k === 'evaporadora') ? 'Número na evaporadora: altura em cm, do contrapiso à base do aparelho.' : '', eletr ? 'C e um número: o circuito no quadro.' : '', eletr && circs.some(c => /\d,\d/.test(c)) ? 'C' + ex + ': um circuito só, que ocupa as posições ' + ex.replace(',', ' e ') + ' do quadro.' : '', eletr && circs.some(c => /\/|\d, \d/.test(c)) ? 'Barra: a caixa tem mais de um circuito.' : '', resto.some(q => q.medir) ? 'Ponto de água da bacia: a saída fica junto ao piso.' : '', resto.some(q => q.s) ? 'Cor do símbolo: a do sistema.' : ''].filter(Boolean).join('\n');
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(PT(H)); const ln = pdf.splitTextToSize(nota, w), todos = (linhas || []).map(l => ({ l, nome: l.nome }))
      .concat(['evaporadora', 'condensadora'].filter(q => maq.some(p => p.k === q)).map(q => ({ maq: q, nome: SIMB_CLIMA[q][1] })), itens.map(i => ({ i, nome: i.t })), pontos.some(p => p.pers) ? [{ pers: true, nome: 'Ponto personalizado' }] : []).map(o => Object.assign(o, { q: pdf.splitTextToSize(o.nome, w - tx0).slice(0, 3) }));
    const extra = todos.reduce((a, o) => a + (o.q.length - 1) * 3.4, 0), passo = Math.max(4.2, Math.min(6.4, hMax ? (hMax - 9 - extra - ln.length * 3.6 - 2) / Math.max(1, todos.length) : 6.4));
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(PT(H)); pdf.setTextColor(0); pdf.text(titulo || 'LEGENDA', x, y + 3); let yy = y + 9;
    for (const o of todos) {
      if (o.l) { if (o.l.desenho) o.l.desenho(pdf, x, yy); else { pdf.setDrawColor(...o.l.cor); pdf.setLineWidth(0.7); pdf.line(x, yy, x + 9, yy); } }
      else if (o.maq) { const p = Object.assign({}, maq.find(q => q.k === o.maq), { x: 0, y: 0, dir: [0, -1], fr: [0, -1] }), e = 9.5 / (p.L || 0.9), m = maquina(p); desenharMaquina(pdf, v => x + 4.75 + v * e, v => yy - (v - (m.u[1] * (m.a0 + m.P / 2))) * e, p, [20, 20, 20], false, true); }
      else if (o.pers) { pdf.setFillColor(...COR_PERS); pdf.rect(x + 1, yy - 1.3, 5, 2.6, 'F'); }
      else { const p = o.i.p, qd = p.k === 'qd'; simbolo(pdf, p, x + (qd ? 4 : AP.NO_CENTRO.has(p.k) || p.k === 'ventilador' ? 3 : 0.5), yy + (qd ? k : 0), qd ? [0, 1] : [1, 0], Math.min(k, passo / 3.6), p.s && SERV[p.s] ? SERV[p.s][1] : [20, 20, 20], AP); }
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(PT(H)); pdf.setTextColor(0); o.q.forEach((l, i) => pdf.text(l, x + tx0, yy + H / 2 + i * 3.4)); yy += passo + (o.q.length - 1) * 3.4; }
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(PT(H)); pdf.setTextColor(0); ln.forEach((l, i) => pdf.text(l, x, yy + 2 + i * 3.6));
    return yy + 2 + ln.length * 3.6 - y;
  }

  root.AB2Disc = { disciplinaDe, pontasFora, ladoALado, filas, ateOTubo, doFinal, desenharQuebra, naOrdem, pontosDisc, btu, cadeias, planificar, tubosClima, tubosGas, tubosHid, drenosDe, sistema, tubosDe, porTubos, NOMES, SIMB_CLIMA, climaDoNivel, COR_PERS, COR_CLIMA, SERV, corTubo, naLinha, desenharSobe, legendaTubos, maquina, silhueta, simbolo, segsParede, aplicarEdicoes, aoLongo, deslocamento, naParede, PISOS, acertarAlturas, acertarGas, pilaresPorPav, pilaresIfc, pilaresBase, inversa, aplicar, encaixar, sentido, importar, altura, desenharPontos, desenharLegenda };
})(typeof window !== 'undefined' ? window : globalThis);
