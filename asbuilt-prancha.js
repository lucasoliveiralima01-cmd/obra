/* As-built · geometria do apartamento com os desvios aplicados, cotas e prancha em PDF.
   Usado pela tela do campo (desenho no canvas) e pela prancha (jsPDF), para que os dois mostrem a mesma coisa.
   Unidades: o gabarito está em metros; alturas, deslocamentos e medidas digitados em centímetros. */
(function (root) {
  'use strict';
  const SIMB = {
    tomada: ['T', 'Tomada'], 'tomada-piso': ['TP', 'Tomada de piso'], interruptor: ['S', 'Interruptor'], misto: ['TS', 'Tomada + interruptor'],
    campainha: ['C', 'Campainha / pulsador'], forca: ['F', 'Ponto de força'], interfone: ['IF', 'Interfone'], dados: ['D', 'Dados / telecom'],
    exaustor: ['E', 'Exaustor'], luz: ['L', 'Ponto de luz (teto)'], caixa: ['CX', 'Caixa'], passagem: ['CP', 'Caixa de passagem'], 'caixa-piso': ['P', 'Caixa de piso'],
    qd: ['QD', 'Quadro de distribuição'],
    // hidráulica
    agua: ['AF', 'Água fria'], 'agua-quente': ['AQ', 'Água quente'], esgoto: ['ES', 'Esgoto'], ralo: ['RA', 'Ralo'], 'caixa-sifonada': ['CS', 'Caixa sifonada'],
    registro: ['RG', 'Registro / válvula'], hidrometro: ['HD', 'Hidrômetro'], dreno: ['DR', 'Dreno (ar-condicionado)'],
    // gás
    gas: ['G', 'Ponto de gás'], 'registro-gas': ['RG', 'Registro de gás'], medidor: ['MD', 'Medidor de gás'], regulador: ['RE', 'Regulador'], ventilacao: ['V', 'Ventilação'],
    terminal: ['?', 'Terminal'], novo: ['+', 'Ponto adicionado']
  };
  // tipos de cada disciplina (para o "+ Ponto" e a revisão dos tipos)
  const TIPOS = { eletrica: ['tomada', 'tomada-piso', 'interruptor', 'misto', 'campainha', 'forca', 'interfone', 'dados', 'exaustor', 'luz', 'caixa', 'passagem', 'caixa-piso', 'qd'],
    hidraulica: ['agua', 'agua-quente', 'esgoto', 'ralo', 'caixa-sifonada', 'registro', 'hidrometro', 'dreno'], gas: ['gas', 'registro-gas', 'medidor', 'regulador', 'ventilacao'] };
  const semAltura = k => k === 'luz' || k === 'exaustor' || k === 'caixa-piso' || k === 'tomada-piso' || k === 'ralo' || k === 'caixa-sifonada';
  const dentro = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; } return c; };

  // dentro do polígono ou a até 6 cm da borda: a face de fora da parede cai em cima do contorno, ou logo fora dele
  // (o contorno vem de uma grade de 5 cm)
  const BORDA = 0.06;
  const dentroOuBorda = (x, y, P) => dentro(x, y, P) || P.some((a, i) => { const b = P[(i + 1) % P.length], L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1e-12;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / L2)); return Math.hypot(x - a[0] - t * (b[0] - a[0]), y - a[1] - t * (b[1] - a[1])) < BORDA; });
  // pedaços de um segmento [x1,y1,x2,y2] que ficam dentro do polígono (com a folga da borda). Paredes compridas, como
  // a fachada, passam por vários apartamentos: cada um desenha só o seu trecho. Percorre o segmento a cada 2 cm e
  // acha o ponto exato onde ele entra e sai por bisseção.
  // pedaço cortado com menos de 10 cm some (ponta de parede do vizinho que encosta na divisa)
  function recortar(s, P) {
    if (!P || !P.length) return [s];
    const ex = s[2] - s[0], ey = s[3] - s[1], ok = t => dentroOuBorda(s[0] + ex * t, s[1] + ey * t, P);
    const bx = P.reduce((m, q) => [Math.min(m[0], q[0]), Math.min(m[1], q[1]), Math.max(m[2], q[0]), Math.max(m[3], q[1])], [Infinity, Infinity, -Infinity, -Infinity]);
    if (Math.max(s[0], s[2]) < bx[0] - BORDA || Math.min(s[0], s[2]) > bx[2] + BORDA || Math.max(s[1], s[3]) < bx[1] - BORDA || Math.min(s[1], s[3]) > bx[3] + BORDA) return [];
    const n = Math.max(1, Math.ceil(Math.hypot(ex, ey) / 0.02)), out = [], pedaco = (a, b) => { if (b - a > 1e-4 && (b - a > 1 - 1e-9 || (b - a) * Math.hypot(ex, ey) >= 0.1)) out.push([s[0] + ex * a, s[1] + ey * a, s[0] + ex * b, s[1] + ey * b]); };
    let ant = ok(0), ini = 0;
    for (let i = 1; i <= n; i++) { const v = ok(i / n); if (v === ant) continue;
      let a = (i - 1) / n, b = i / n; for (let k = 0; k < 24; k++) { const m = (a + b) / 2; if (ok(m) === ant) a = m; else b = m; }
      if (ant) pedaco(ini, a); else ini = b; ant = v; }
    if (ant) pedaco(ini, 1);
    return out;
  }

  // trechos [s0, s1] do eixo de um pano em que alguma parte da espessura está dentro do polígono (a cada 2 cm).
  // Pano fino (revestimento solto) vale com a folga da borda. Trecho cortado com menos de 10 cm some.
  function faixasNoPoligono(pn, P) {
    const d = pn.d, n = [-d[1], d[0]], pt = (s, m) => [d[0] * s + n[0] * m, d[1] * s + n[1] * m], fino = pn.esp < 0.03;
    const ns = fino ? [(pn.n0 + pn.n1) / 2] : [pn.n0 + 0.01, (pn.n0 + pn.n1) / 2, pn.n1 - 0.01];
    const ok = s => ns.some(m => { const [x, y] = pt(s, m); return fino ? dentroOuBorda(x, y, P) : dentro(x, y, P); });
    const L = pn.s1 - pn.s0, k = Math.max(1, Math.ceil(L / 0.02)), out = []; let ini = null;
    for (let i = 0; i <= k; i++) { const s = pn.s0 + L * i / k, v = ok(s);
      if (v && ini == null) ini = i ? s - L / k / 2 : pn.s0; if (!v && ini != null) { out.push([ini, s - L / k / 2]); ini = null; } }
    if (ini != null) out.push([ini, pn.s1]);
    return out.filter(t => t[1] - t[0] >= 0.1 || t[1] - t[0] >= L - 1e-6).map(t => [t[0] === pn.s0 ? -Infinity : t[0], t[1] === pn.s1 ? Infinity : t[1]]);
  }
  // pedaços de um segmento da parede dentro dos trechos do eixo
  function recortarNoEixo(sg, pn, tr) {
    const a = sg[0] * pn.d[0] + sg[1] * pn.d[1], b = sg[2] * pn.d[0] + sg[3] * pn.d[1], out = [];
    if (Math.abs(b - a) < 1e-6) return tr.some(t => a >= t[0] - 1e-3 && a <= t[1] + 1e-3) ? [sg] : [];
    for (const t of tr) { const u = Math.max(0, Math.min(1, (t[0] - a) / (b - a))), v = Math.max(0, Math.min(1, (t[1] - a) / (b - a))), t0 = Math.min(u, v), t1 = Math.max(u, v);
      if (t1 - t0 > 1e-4) out.push([sg[0] + (sg[2] - sg[0]) * t0, sg[1] + (sg[3] - sg[1]) * t0, sg[0] + (sg[2] - sg[0]) * t1, sg[1] + (sg[3] - sg[1]) * t1]); }
    return out;
  }

  // polígono cortado na faixa a <= s <= b do eixo d (Sutherland-Hodgman nos dois lados)
  function cortarFaixa(q, d, a, b) {
    const lado = (pts, f) => { const o = []; for (let i = 0; i < pts.length; i++) { const A = pts[i], B = pts[(i + 1) % pts.length], fa = f(A), fb = f(B);
      if (fa >= 0) o.push(A); if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); o.push([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]); } } return o; };
    const sv = v => v[0] * d[0] + v[1] * d[1]; let o = q;
    if (isFinite(a)) o = lado(o, v => sv(v) - a); if (isFinite(b) && o.length) o = lado(o, v => b - sv(v));
    return o;
  }

  // nível de referência das alturas (m) e qual ponto da caixa é medido
  function nivelRef(gab, cfg) {
    cfg = cfg || {}; if (cfg.nivel === 'outro' && isFinite(+cfg.nivelOutro)) return +cfg.nivelOutro;
    const n = (gab.niveis || []).find(x => x.id === (cfg.nivel || 'dis')) || gab.niveis[0]; return n.elev;
  }
  function alturaProjeto(p, gab, cfg) {
    if (semAltura(p.k)) return null; cfg = cfg || {};
    const z = cfg.ponto === 'base' ? p.z0 : cfg.ponto === 'topo' ? p.z1 : (p.z0 + p.z1) / 2;
    return Math.round((z - nivelRef(gab, cfg)) * 100);
  }
  const textoNivel = (gab, cfg) => { cfg = cfg || {}; const n = cfg.nivel === 'outro' ? { nome: 'Nível informado' } : (gab.niveis || []).find(x => x.id === (cfg.nivel || 'dis')) || {};
    const oq = !gab.disciplina || gab.disciplina === 'eletrica' ? ' da caixa' : ' do ponto';
    return (cfg.ponto === 'base' ? 'base' : cfg.ponto === 'topo' ? 'topo' : 'centro') + oq + ', a partir de ' + String(n.nome || '').replace(/^Nível/, 'nível') + ' = ' + nivelRef(gab, cfg).toFixed(2).replace('.', ',') + ' m'; };

// Sem o IFC da estrutura, os pilares ficam como vazios entre as paredes. Fecha os prováveis:
// da ponta solta de cada parede, procura outra parede a até 60 cm na mesma direção (repetindo, para
// fechar o pilar pelos dois lados), e junta duas paredes perpendiculares que terminam perto (pilar de canto).
// Vãos de porta e janela não são fechados. Cada grupo vira um retângulo.
function pilaresAuto(gab) {
  const obst = []; gab.paredes.forEach(w => w.sec.forEach(s => obst.push([s, w.pano]))); gab.aberturas.forEach(a => a.sec.forEach(s => obst.push([s, 'ab']))); (gab.outros || []).forEach(o => o.sec.forEach(s => obst.push([s, 'o'])));
  const raio = (x, y, dx, dy, ign) => { let best = Infinity; for (const [s, pn] of obst) { if (pn === ign) continue; const ex = s[2] - s[0], ey = s[3] - s[1]; const den = dx * ey - dy * ex; if (Math.abs(den) < 1e-12) continue;
    const t = ((s[0] - x) * ey - (s[1] - y) * ex) / den, u = ((s[0] - x) * dy - (s[1] - y) * dx) / den; if (t > -1e-4 && u >= -1e-6 && u <= 1 + 1e-6 && t < best) best = t; } return best; };
  const rets = gab.aberturas.map(a => a.ret);
  const ends = []; for (const pn of gab.panos) { if (pn.esp < 0.012) continue; ends.push([pn, pn.s0, -1], [pn, pn.s1, 1]); }
  const strips = []; let abertos = ends;
  for (let pass = 0; pass < 3 && abertos.length; pass++) {
    const novos = [], resta = [];
    for (const e of abertos) { const [pn, s, sg] = e; const n = [-pn.d[1], pn.d[0]]; const P = (ss, nn) => [pn.d[0] * ss + n[0] * nn, pn.d[1] * ss + n[1] * nn];
      const g = Math.min(...[0.15, 0.5, 0.85].map(f => { const nn = pn.n0 + (pn.n1 - pn.n0) * f; const [x, y] = P(s - sg * 0.002, nn); return raio(x, y, pn.d[0] * sg, pn.d[1] * sg, pn.id); }));
      if (g <= 0.03) continue; if (g > 0.6) { resta.push(e); continue; }
      const poly = [P(s, pn.n0), P(s + sg * g, pn.n0), P(s + sg * g, pn.n1), P(s, pn.n1)];
      const xs = poly.map(q => q[0]), ys = poly.map(q => q[1]); const b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      if (rets.some(r => Math.min(b[2], r[2]) - Math.max(b[0], r[0]) > 0.01 && Math.min(b[3], r[3]) - Math.max(b[1], r[1]) > 0.01)) continue;
      novos.push({ poly, b, d: pn.d });
    }
    novos.forEach(t => { strips.push(t); for (let i = 0; i < 4; i++) { const a = t.poly[i], c = t.poly[(i + 1) % 4]; obst.push([[a[0], a[1], c[0], c[1]], 'st']); } });
    if (!novos.length) break; abertos = resta;
  }
  // cantos: duas paredes perpendiculares que terminam perto uma da outra sem se encontrar
  const capa = ([pn, s, sg]) => { const n = [-pn.d[1], pn.d[0]]; const P = nn => [pn.d[0] * s + n[0] * nn, pn.d[1] * s + n[1] * nn]; const c = P((pn.n0 + pn.n1) / 2); return { pn, dir: [pn.d[0] * sg, pn.d[1] * sg], c, pts: [P(pn.n0), P(pn.n1)] }; };
  const cs = abertos.map(capa), usado = new Set();
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) { if (usado.has(i) || usado.has(j)) continue; const A = cs[i], B = cs[j];
    if (Math.abs(A.pn.d[0] * B.pn.d[0] + A.pn.d[1] * B.pn.d[1]) > 0.3) continue; const v = [B.c[0] - A.c[0], B.c[1] - A.c[1]]; if (Math.hypot(v[0], v[1]) > 0.9) continue;
    if (v[0] * A.dir[0] + v[1] * A.dir[1] < -0.05 || -(v[0] * B.dir[0] + v[1] * B.dir[1]) < -0.05) continue;
    const d = A.pn.d, n = [-d[1], d[0]]; const pts = A.pts.concat(B.pts); const ss = pts.map(q => q[0] * d[0] + q[1] * d[1]), nn = pts.map(q => q[0] * n[0] + q[1] * n[1]);
    const s0 = Math.min(...ss), s1 = Math.max(...ss), n0 = Math.min(...nn), n1 = Math.max(...nn); const P = (a, b) => [d[0] * a + n[0] * b, d[1] * a + n[1] * b];
    const poly = [P(s0, n0), P(s1, n0), P(s1, n1), P(s0, n1)]; const xs = poly.map(q => q[0]), ys = poly.map(q => q[1]); const b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    if (rets.some(r => Math.min(b[2], r[2]) - Math.max(b[0], r[0]) > 0.01 && Math.min(b[3], r[3]) - Math.max(b[1], r[1]) > 0.01)) continue;
    strips.push({ poly, b, d }); usado.add(i); usado.add(j); }
  abertos = abertos.filter((_, i) => !usado.has(i));
  // agrupa as faixas que se tocam e fecha cada grupo num retângulo (no referencial da parede)
  const par = strips.map((_, i) => i); const f = i => par[i] === i ? i : (par[i] = f(par[i]));
  for (let i = 0; i < strips.length; i++) for (let j = i + 1; j < strips.length; j++) { const a = strips[i].b, c = strips[j].b; if (Math.min(a[2], c[2]) - Math.max(a[0], c[0]) > -0.02 && Math.min(a[3], c[3]) - Math.max(a[1], c[1]) > -0.02) par[f(i)] = f(j); }
  const gr = new Map(); strips.forEach((t, i) => { const r = f(i); (gr.get(r) || gr.set(r, []).get(r)).push(t); });
  return [...gr.values()].map(ts => { const d = ts[0].d, n = [-d[1], d[0]]; const pts = ts.flatMap(t => t.poly); const ss = pts.map(q => q[0] * d[0] + q[1] * d[1]), nn = pts.map(q => q[0] * n[0] + q[1] * n[1]);
    const s0 = Math.min(...ss), s1 = Math.max(...ss), n0 = Math.min(...nn), n1 = Math.max(...nn); const P = (a, b) => [d[0] * a + n[0] * b, d[1] * a + n[1] * b];
    const poly = [P(s0, n0), P(s1, n0), P(s1, n1), P(s0, n1)]; return { poly, segs: poly.map((q, i) => [q[0], q[1], poly[(i + 1) % 4][0], poly[(i + 1) % 4][1]]), auto: true }; });
}

  // contornos fechados a partir dos segmentos do corte (estrutura vinda do IFC)
  function contornos(sec) {
    const k = (x, y) => Math.round(x * 500) + ',' + Math.round(y * 500); const adj = new Map(); const usado = new Set();
    sec.forEach((s, i) => { [k(s[0], s[1]), k(s[2], s[3])].forEach(c => (adj.get(c) || adj.set(c, []).get(c)).push(i)); });
    const loops = [];
    for (let i = 0; i < sec.length; i++) { if (usado.has(i)) continue; const L = [[sec[i][0], sec[i][1]]]; let cur = i, fim = k(sec[i][2], sec[i][3]); usado.add(i); L.push([sec[i][2], sec[i][3]]);
      for (let g = 0; g < sec.length; g++) { const nx = (adj.get(fim) || []).find(j => !usado.has(j)); if (nx == null) break; usado.add(nx); const s = sec[nx]; const a = k(s[0], s[1]) === fim; const q = a ? [s[2], s[3]] : [s[0], s[1]]; fim = k(q[0], q[1]); L.push(q); cur = nx; }
      if (L.length > 3 && fim === k(L[0][0], L[0][1])) loops.push(L.slice(0, -1)); }
    return loops;
  }
  const CACHE_C = new WeakMap(); const contornosDe = w => CACHE_C.get(w) || (CACHE_C.set(w, contornos(w.sec)), CACHE_C.get(w));
  const CACHE = new WeakMap();
  const cache = (gab, nome, f) => { let c = CACHE.get(gab); if (!c) CACHE.set(gab, c = {}); return c[nome] || (c[nome] = f()); };
  // estrutura: do IFC da estrutura quando foi carregado; senão, os pilares prováveis
  const estruturaDe = gab => cache(gab, 'est', () => (gab.estrutura && gab.estrutura.length)
    ? gab.estrutura.map(e => ({ id: e.id, segs: e.sec, polys: contornos(e.sec), auto: false }))
    : pilaresAuto(gab).map(e => ({ segs: e.segs, polys: [e.poly], auto: true })));
  // parede (pano) de cada porta e janela: a que contém o centro do vão
  const hospedeAberturas = gab => cache(gab, 'ab', () => { const m = new Map();
    for (const a of gab.aberturas) { const r = a.ret; if (!r) continue; const cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2; let best = null, bd = 0.12;
      for (const pn of gab.panos) { if (pn.esp < 0.03) continue; const s = cx * pn.d[0] + cy * pn.d[1], n = cx * -pn.d[1] + cy * pn.d[0]; const meia = (Math.abs((r[2] - r[0]) * pn.d[0]) + Math.abs((r[3] - r[1]) * pn.d[1])) / 2;   // parede partida na porta: a porta fica na ponta
        if (s < pn.s0 - meia - 0.02 || s > pn.s1 + meia + 0.02) continue;
        const d = n < pn.n0 ? pn.n0 - n : n > pn.n1 ? n - pn.n1 : 0; if (d < bd) { bd = d; best = pn; } }
      if (best) m.set(a.id, best.id); }
    return m; });

  /* geometria do apartamento (posição pos) com os desvios da unidade (uni pode ser null) */
  function montarApto(gab, pos, uni, cfg) {
    const ap = gab.aptos.find(a => a.pos === pos); if (!ap) return null;
    uni = uni || {}; const ds = uni.elementos || {}, dp = uni.paredes || {};
    const P = ap.poly; const ins = (x, y) => !P.length || dentro(x, y, P);
    const panos = new Map(gab.panos.map(p => [p.id, p]));
    const shift = id => { const d = dp[id]; const pn = panos.get(id); if (!d || !pn || !d.desloc) return [0, 0]; const m = d.desloc / 100; return [-pn.d[1] * m, pn.d[0] * m]; };
    // paredes movidas: a parede inteira (com os revestimentos) anda na perpendicular
    const movidas = Object.entries(dp).filter(([id, d]) => d && d.desloc && panos.get(id)).map(([id, d]) => { const pn = panos.get(id); return { pn, m: d.desloc / 100, n: [-pn.d[1], pn.d[0]] }; });
    // ponta de uma parede perpendicular encostada numa parede movida: estica ou encurta para continuar encostando
    const esticar = (w, o, q) => { const Q = panos.get(w.pano); let mudou = false; if (!Q) return false;
      for (const M of movidas) { if (M.pn.id === w.pano || Math.abs(Q.d[0] * M.pn.d[0] + Q.d[1] * M.pn.d[1]) > 0.5) continue;
        const L = Math.hypot(o[2] - o[0], o[3] - o[1]) || 1; const u = [(o[2] - o[0]) / L, (o[3] - o[1]) / L]; const un = u[0] * M.n[0] + u[1] * M.n[1];
        for (const e of [0, 1]) { const x = o[e * 2], y = o[e * 2 + 1]; const ss = x * M.pn.d[0] + y * M.pn.d[1], nn = x * M.n[0] + y * M.n[1];
          if (ss < M.pn.s0 - 0.03 || ss > M.pn.s1 + 0.03 || nn < M.pn.n0 - 0.03 || nn > M.pn.n1 + 0.03) continue;
          let dx, dy; if (Math.abs(un) < 0.3) { dx = M.n[0] * M.m; dy = M.n[1] * M.m; } else { const dir = e ? u : [-u[0], -u[1]]; const t = M.m / (e ? un : -un); dx = dir[0] * t; dy = dir[1] * t; }
          q[e * 2] += dx; q[e * 2 + 1] += dy; mudou = true; } }
      return mudou; };
    const paredes = []; const usados = new Set();
    // a parede é cortada só no comprimento: onde qualquer parte da espessura está no apartamento, saem as duas faces
    const trechos = new Map(), trechosDe = pn => trechos.get(pn.id) || trechos.set(pn.id, faixasNoPoligono(pn, P)).get(pn.id);
    for (const w of gab.paredes) { const pn = panos.get(w.pano); const s0 = !P.length ? w.sec : pn ? w.sec.flatMap(s => recortarNoEixo(s, pn, trechosDe(pn))) : w.sec.flatMap(s => recortar(s, P)); if (!s0.length) continue;
      const [dx, dy] = shift(w.pano); usados.add(w.pano); let est = false;
      const segs = s0.map(s => { const q = [s[0] + dx, s[1] + dy, s[2] + dx, s[3] + dy]; if (movidas.length && esticar(w, s, q)) est = true; return q; });
      // a mesma parede como polígonos fechados (para o desenho cheio): cortada nos mesmos trechos, movida e esticada vértice a vértice
      let L = contornosDe(w); if (P.length) L = pn ? L.flatMap(q => trechosDe(pn).map(t => cortarFaixa(q, pn.d, t[0], t[1]))).filter(q => q.length >= 3) : L.filter(q => q.some(v => ins(v[0], v[1])));
      const dir = pn ? pn.d : [1, 0];
      const polys = L.map(q => q.map(v => { const o = [v[0], v[1], v[0] + dir[0] * 1e-3, v[1] + dir[1] * 1e-3], r = [o[0] + dx, o[1] + dy, o[2] + dx, o[3] + dy]; if (movidas.length) esticar(w, o, r); return [r[0], r[1]]; }));
      paredes.push({ id: w.id, pano: w.pano, nucleo: w.larg >= 0.05, mov: !!(dx || dy) || est, estendida: est, segs, polys }); }
    const hosp = hospedeAberturas(gab);
    const aberturas = gab.aberturas.map(a => { const [dx, dy] = hosp.has(a.id) ? shift(hosp.get(a.id)) : [0, 0];
      return { id: a.id, k: a.k, pano: hosp.get(a.id) || null, mov: !!(dx || dy), segs: a.sec.flatMap(s => recortar(s, P)).map(s => [s[0] + dx, s[1] + dy, s[2] + dx, s[3] + dy]) }; }).filter(a => a.segs.length);
    // símbolo de cada vão (porta de giro: folha e arco; de correr; janela), na parede onde está
    const amb = (gab.ambientes || []).filter(a => a.apto === pos);
    const vaos = gab.aberturas.map(a => { const pid = hosp.get(a.id), pn = pid && panos.get(pid); if (!pn) return null;
      const pts = a.sec.length ? a.sec.flatMap(q => [[q[0], q[1]], [q[2], q[3]]]) : a.ret ? [[a.ret[0], a.ret[1]], [a.ret[2], a.ret[3]], [a.ret[0], a.ret[3]], [a.ret[2], a.ret[1]]] : [];
      if (!pts.length) return null; const ss = pts.map(v => v[0] * pn.d[0] + v[1] * pn.d[1]); const s0 = Math.min(...ss), s1 = Math.max(...ss); if (s1 - s0 < 0.2) return null;
      const n = [-pn.d[1], pn.d[0]], [dx, dy] = shift(pid), m = (dp[pid] && dp[pid].desloc || 0) / 100, n0 = pn.n0 + m, n1 = pn.n1 + m;
      const Pt = (ss, nn) => [pn.d[0] * ss + n[0] * nn, pn.d[1] * ss + n[1] * nn];   // nn já com o deslocamento da parede
      const meio = Pt((s0 + s1) / 2, (n0 + n1) / 2); if (P.length && !dentroOuBorda(meio[0], meio[1], P)) return null;
      const v = { id: a.id, k: a.k, nome: a.nome || '', s0, s1, n0, n1, d: pn.d, n, mov: !!(dx || dy), Pt, tag: a.tag || '' };
      if (a.k !== 'porta') { v.tipo = 'janela'; return v; }
      if (/correr|elevador|camar/i.test(a.nome || '')) { v.tipo = 'correr'; return v; }
      // shortcut: o IFC não diz o lado da dobradiça nem para onde abre; abre para dentro do apartamento ou do cômodo menor,
      // com a dobradiça do lado mais perto de uma parede. Trocar quando o IFC trouxer o tipo de abertura (SINGLE_SWING_LEFT/RIGHT).
      if (a.giro) {   // arco da porta no projeto (DXF): dobradiça no centro do arco, abre para o lado do arco
        const sh = a.giro.h[0] * pn.d[0] + a.giro.h[1] * pn.d[1], nm = a.giro.m[0] * n[0] + a.giro.m[1] * n[1] + m, sg = nm > (n0 + n1) / 2 ? 1 : -1;
        Object.assign(v, { tipo: 'giro', sg, face: sg > 0 ? n1 : n0, dob: Math.abs(sh - s1) < Math.abs(sh - s0) ? 1 : 0, tag: a.tag }); return v; }
      const ladoDe = sg => { const q = Pt((s0 + s1) / 2, (sg > 0 ? n1 : n0) + sg * 0.35); const r = amb.find(x => dentro(q[0], q[1], x.poly)); return { dentro: !P.length || dentro(q[0], q[1], P), area: r ? r.area : Infinity }; };
      const A = ladoDe(1), B = ladoDe(-1); const sg = A.dentro !== B.dentro ? (A.dentro ? 1 : -1) : A.area <= B.area ? 1 : -1;
      const face = sg > 0 ? n1 : n0; v.tipo = 'giro'; v.sg = sg;
      const ate = (ss, dir) => { const q = Pt(ss, face + sg * 0.1); return raio({ paredes, estrutura: [] }, q[0], q[1], pn.d[0] * dir, pn.d[1] * dir, null); };
      v.dob = ate(s0, -1) <= ate(s1, 1) ? 0 : 1; v.face = face;
      return v; }).filter(Boolean);
    // mobiliário, notas e louças: só os que estão num cômodo do apartamento (o recorte tem folga sobre corredor e vizinho)
    const noApto = (x, y) => !P.length || (amb.length ? amb.some(a => dentro(x, y, a.poly)) : dentro(x, y, P));
    const centro = pts => { const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]); return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; };
    const fundo = (gab.fundo || (gab.anot || {}).fundo || []).filter(q => noApto(...centro(q))), notas = (gab.notas || []).filter(t => noApto(t.x, t.y));
    const loucas = (gab.loucas || []).filter(o => noApto(...centro(o.sec.flatMap(q => [[q[0], q[1]], [q[2], q[3]]])))).map(o => o.sec);
    const estrutura = estruturaDe(gab).filter(e => !P.length || e.segs.some(s => ins(s[0], s[1]) || ins(s[2], s[3])));
    const outros = (gab.outros || []).map(o => o.sec.flatMap(s => recortar(s, P))).filter(s => s.length);
    const ign = new Set(((cfg || {}).ignorar || {})[gab.disciplina || 'eletrica'] || []);
    const pontos = gab.pontos.filter(p => p.apto === pos && !ign.has(p.k)).map(p => {
      const d = ds[p.id] || {}; const [sx, sy] = p.pano ? shift(p.pano) : [0, 0]; const pn = p.pano && panos.get(p.pano);
      const al = d.desloc && pn ? d.desloc / 100 : 0;
      const h0 = alturaProjeto(p, gab, cfg); const h = d.altura != null && d.altura !== '' ? +d.altura : h0;
      return { id: p.id, k: p.k, x0: p.x, y0: p.y, x: p.x + sx + (pn ? pn.d[0] * al : 0), y: p.y + sy + (pn ? pn.d[1] * al : 0), h0, h, hMudou: h0 != null && h !== h0,
        conteudo0: p.conteudo, conteudo: d.conteudo || p.conteudo, cMudou: !!d.conteudo && d.conteudo !== p.conteudo, circ: (p.circ || []).join(' / '),
        removido: !!d.removido, obs: d.obs || '', fotos: d.fotos || [], desloc: d.desloc || 0, pano: p.pano, nome: p.nome, mods: (p.mods || []).length,
        mudou: !!(d.removido || d.desloc || d.conteudo && d.conteudo !== p.conteudo || (h0 != null && h !== h0) || d.obs) };
    });
    for (const a of uni.adicionados || []) pontos.push({ id: a.id, k: a.k || 'novo', novo: true, x: a.x, y: a.y, x0: a.x, y0: a.y, h0: null, h: a.altura != null && a.altura !== '' ? +a.altura : null, hMudou: false,
      conteudo0: '', conteudo: a.conteudo || 'Ponto adicionado', cMudou: false, circ: a.circ || '', removido: false, obs: a.obs || '', fotos: a.fotos || [], desloc: 0, pano: a.pano || null, mudou: true });
    // numeração estável: de cima para baixo, da esquerda para a direita
    const ord = pontos.slice().sort((a, b) => (b.y0 - a.y0) > 0.4 ? 1 : (a.y0 - b.y0) > 0.4 ? -1 : a.x0 - b.x0);
    ord.forEach((p, i) => { p.n = i + 1; });
    let bb = [Infinity, Infinity, -Infinity, -Infinity]; const inc = (x, y) => { bb[0] = Math.min(bb[0], x); bb[1] = Math.min(bb[1], y); bb[2] = Math.max(bb[2], x); bb[3] = Math.max(bb[3], y); };
    (P.length ? P : []).forEach(q => inc(q[0], q[1])); paredes.forEach(w => w.segs.forEach(s => { inc(s[0], s[1]); inc(s[2], s[3]); }));
    return { apto: ap, poly: P, paredes, aberturas, outros, estrutura, pontos: ord, bb, panos, vaos, loucas, ambientes: amb, fundo, notas };
  }

  // interseção de um raio com os segmentos (distância ao 1º, ignorando os de um pano)
  function raio(geo, x, y, dx, dy, ignorar) {
    let best = Infinity;
    const testa = s => { const ex = s[2] - s[0], ey = s[3] - s[1]; const den = dx * ey - dy * ex; if (Math.abs(den) < 1e-12) return;
      const t = ((s[0] - x) * ey - (s[1] - y) * ex) / den, u = ((s[0] - x) * dy - (s[1] - y) * dx) / den; if (t > 1e-4 && u >= -1e-6 && u <= 1 + 1e-6 && t < best) best = t; };
    geo.paredes.forEach(w => { if (w.pano !== ignorar) w.segs.forEach(testa); }); (geo.estrutura || []).forEach(e => e.segs.forEach(testa));
    return best;
  }
  // frente do pano no ponto (s ao longo, faces n0/n1 já deslocadas)
  function faces(geo, panoId, uni) {
    const pn = geo.panos.get(panoId); if (!pn) return null; const d = ((uni && uni.paredes) || {})[panoId]; const m = d && d.desloc ? d.desloc / 100 : 0;
    return { d: pn.d, n: [-pn.d[1], pn.d[0]], n0: pn.n0 + m, n1: pn.n1 + m, s0: pn.s0, s1: pn.s1, esp: pn.esp };
  }
  // cota da caixa até o canto: ao longo da parede hospedeira, para os dois lados, a partir da face do lado do ponto
  function cotas(geo, p, uni) {
    if (!p.pano) return null; const f = faces(geo, p.pano, uni); if (!f) return null;
    const nP = p.x * f.n[0] + p.y * f.n[1]; const lado = nP > (f.n0 + f.n1) / 2 ? 1 : -1; const nf = (lado > 0 ? f.n1 : f.n0) + lado * 0.02;
    const bx = p.x + (nf - nP) * f.n[0], by = p.y + (nf - nP) * f.n[1];
    const a = raio(geo, bx, by, f.d[0], f.d[1], p.pano), b = raio(geo, bx, by, -f.d[0], -f.d[1], p.pano);
    if (!isFinite(a) && !isFinite(b)) return null;
    const usa = isFinite(a) && (!isFinite(b) || a <= b) ? { dist: a, dir: f.d } : { dist: b, dir: [-f.d[0], -f.d[1]] };
    return { x: bx, y: by, dist: Math.round(usa.dist * 100), dx: usa.dir[0], dy: usa.dir[1], lado };
  }
  // medida interna do projeto entre a face do pano e a parede em frente, nos dois lados, no ponto (x,y)
  function medidaInterna(geo, panoId, x, y, uni) {
    const f = faces(geo, panoId, uni); if (!f) return null; const s = x * f.d[0] + y * f.d[1];
    const pt = nn => [f.d[0] * s + f.n[0] * nn, f.d[1] * s + f.n[1] * nn];
    const [ax, ay] = pt(f.n1 + 0.002), [bx, by] = pt(f.n0 - 0.002);
    const mais = raio(geo, ax, ay, f.n[0], f.n[1], panoId), menos = raio(geo, bx, by, -f.n[0], -f.n[1], panoId);
    const cm = t => isFinite(t) && t < 15 ? Math.round((t + 0.002) * 1000) / 10 : null;   // + os 2 mm de onde o raio sai
    return { mais: cm(mais), menos: cm(menos), n: f.n, s };
  }

  /* ---------------- simbologia normativa (NBR 5444) ----------------
     Desenho em mm no papel, orientado pela parede: "a" entra no cômodo, "b" corre ao longo da parede.
     Tomada: triângulo com a ponta na parede (uma seta por tomada); vazio = baixa, metade cheio = média, cheio = alta. */
  const classeAlt = h => h == null || h <= 45 ? 0 : h <= 160 ? 1 : 2;
  const NOME_ALT = ['baixa (até 45 cm)', 'média (46 a 160 cm)', 'alta (acima de 160 cm)'];
  function qtdTomadas(t) { t = String(t || ''); const m = t.match(/^\s*(\d+)\s*tom/i); if (m) return Math.min(3, +m[1]); const c = (t.match(/\btom(ada|\.)/gi) || []).length; return Math.max(1, Math.min(3, c)); }
  function textoInterruptor(t) { t = String(t || '').toLowerCase(); if (/intermedi/.test(t)) return 'S4W'; if (/paralel/.test(t)) return 'S3W'; const m = t.match(/(\d)\s*teclas?/); if (m && +m[1] > 1) return 'S' + m[1]; return 'S'; }
  // sentido "para dentro do cômodo" do ponto (no plano), pela face da parede onde a caixa está
  function sentido(geo, p) { const pn = p.pano && geo.panos.get(p.pano); if (!pn) return [0, 1]; const n = [-pn.d[1], pn.d[0]]; const nn = p.x0 * n[0] + p.y0 * n[1]; return nn > (pn.n0 + pn.n1) / 2 ? n : [-n[0], -n[1]]; }
  function simbNBR(pdf, p, x, y, dirPlano, k, cor) {
    k = k || 1; const ux = dirPlano[0], uy = -dirPlano[1], vx = -uy, vy = ux;          // no papel o y desce
    const Pt = (a, b) => [x + ux * a * k + vx * b * k, y + uy * a * k + vy * b * k];
    const linha = (a1, b1, a2, b2) => { const A = Pt(a1, b1), B = Pt(a2, b2); pdf.line(A[0], A[1], B[0], B[1]); };
    const poli = (pts, estilo) => { const q = pts.map(t => Pt(t[0], t[1])); const rel = q.slice(1).map((t, i) => [t[0] - q[i][0], t[1] - q[i][1]]); pdf.lines(rel, q[0][0], q[0][1], [1, 1], estilo, true); };
    const circ = (a, b, r, estilo) => { const c = Pt(a, b); pdf.circle(c[0], c[1], r * k, estilo); };
    const txt = (t, a, b, fs) => { const c = Pt(a, b); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(fs * k); pdf.text(t, c[0], c[1] + fs * k * 0.12, { align: 'center' }); };
    pdf.setDrawColor(...cor); pdf.setFillColor(...cor); pdf.setTextColor(...cor); pdf.setLineWidth(0.22 * k);
    const seta = (b, cls) => { poli([[0, b], [2.2, b - 1.15], [2.2, b + 1.15]], cls === 2 ? 'FD' : 'S'); if (cls === 1) poli([[0, b], [2.2, b], [2.2, b + 1.15]], 'F'); };
    const tom = (b0, qt, cls) => { for (let i = 0; i < qt; i++) seta(b0 + (i - (qt - 1) / 2) * 2.5, cls); };
    const h = p.h, cls = classeAlt(h);
    switch (p.k) {
      case 'tomada': tom(0, qtdTomadas(p.conteudo), cls); break;
      case 'forca': tom(0, 1, cls); linha(2.9, -1.3, 2.9, 1.3); break;                                   // TUE: seta com traço
      case 'misto': tom(-1.6, Math.max(1, qtdTomadas(p.conteudo) - 0), cls); pdf.setFillColor(255, 255, 255); circ(1.3, 2.4, 1.05, 'FD'); pdf.setFillColor(...cor); txt('S', 1.3, 2.4, 3.4); break;
      case 'interruptor': { const t = textoInterruptor(p.conteudo); pdf.setFillColor(255, 255, 255); circ(1.5, 0, t.length > 1 ? 1.45 : 1.15, 'FD'); txt(t, 1.5, 0, t.length > 2 ? 2.6 : 3.4); break; }
      case 'luz': { pdf.setFillColor(255, 255, 255); circ(0, 0, 2, 'FD'); const A = [x - 2 * k, y], B = [x + 2 * k, y]; pdf.line(A[0], A[1], B[0], B[1]);
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(3.2 * k); if (p.circ) pdf.text(String(p.circ).split(/[ /,]/)[0], x, y - 0.5 * k, { align: 'center' }); break; }
      case 'exaustor': pdf.setFillColor(255, 255, 255); circ(0, 0, 1.9, 'FD'); linha(-1.3, -1.3, 1.3, 1.3); linha(-1.3, 1.3, 1.3, -1.3); break;
      case 'campainha': if (/puls|bot/i.test(p.conteudo)) { poli([[0.4, -1.1], [2.6, -1.1], [2.6, 1.1], [0.4, 1.1]], 'S'); circ(1.5, 0, 0.6, 'F'); }
        else { const q = []; for (let i = 0; i <= 10; i++) { const t = Math.PI * i / 10; q.push([Math.sin(t) * 1.8, Math.cos(t) * 1.8]); } poli(q, 'S'); linha(0, -1.8, 0, 1.8); } break;
      case 'interfone': case 'dados': { pdf.setFillColor(255, 255, 255); poli([[0.3, -1.3], [2.9, -1.3], [2.9, 1.3], [0.3, 1.3]], 'FD'); const t = p.k === 'interfone' ? 'IF' : /tv|antena|coax/i.test(p.conteudo) ? 'TV' : /telef/i.test(p.conteudo) ? 'TF' : 'RJ'; txt(t, 1.6, 0, 2.8); break; }
      case 'qd': poli([[0, -3.2], [2.6, -3.2], [2.6, 3.2], [0, 3.2]], 'S'); poli([[0, -3.2], [2.6, 3.2], [0, 3.2]], 'F'); break;
      case 'caixa': case 'passagem': poli([[0.2, -1.2], [2.6, -1.2], [2.6, 1.2], [0.2, 1.2]], 'S'); linha(0.2, -1.2, 2.6, 1.2); linha(0.2, 1.2, 2.6, -1.2); break;
      case 'caixa-piso': poli([[-1.4, -1.4], [1.4, -1.4], [1.4, 1.4], [-1.4, 1.4]], 'S'); poli([[-0.8, -0.8], [0.8, -0.8], [0.8, 0.8], [-0.8, 0.8]], 'S'); break;
      case 'tomada-piso': poli([[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]], 'S'); poli([[-1, 0], [0.9, -0.95], [0.9, 0.95]], 'FD'); break;
      default: pdf.setFillColor(255, 255, 255); circ(1.2, 0, 1.1, 'FD'); txt('?', 1.2, 0, 3);
    }
    return Pt(4.9, 0);   // onde cabe o rótulo (depois do símbolo)
  }
  // itens da legenda normativa, pelo que aparece na prancha
  function legendaNBR(pontos) { const L = new Map(); const add = (ch, p, t) => { if (!L.has(ch)) L.set(ch, { p, t }); };
    for (const q of pontos) { const c = classeAlt(q.h); const base = { k: q.k, conteudo: q.conteudo, h: q.h, circ: '' };
      if (q.k === 'tomada') { add('t' + c, Object.assign({}, base, { conteudo: 'Tomada' }), 'Tomada ' + NOME_ALT[c]); if (qtdTomadas(q.conteudo) > 1) add('t2', Object.assign({}, base, { conteudo: '2 Tomadas', h: 30 }), 'Uma seta por tomada (2 setas = dupla)'); }
      else if (q.k === 'forca') add('f' + c, base, 'Ponto de força / TUE ' + NOME_ALT[c]);
      else if (q.k === 'interruptor') { const t = textoInterruptor(q.conteudo); add('s' + t, base, { S: 'Interruptor simples', S2: 'Interruptor de 2 seções', S3: 'Interruptor de 3 seções', S3W: 'Interruptor paralelo (three-way)', S4W: 'Interruptor intermediário (four-way)' }[t] || 'Interruptor'); }
      else if (q.k === 'campainha') add(/puls|bot/i.test(q.conteudo) ? 'cp' : 'cc', base, /puls|bot/i.test(q.conteudo) ? 'Botão de campainha' : 'Campainha');
      else if (q.k === 'dados') { const t = /tv|antena|coax/i.test(q.conteudo) ? 'TV' : /telef/i.test(q.conteudo) ? 'TF' : 'RJ'; add('d' + t, base, { TV: 'Tomada de TV', TF: 'Tomada de telefone', RJ: 'Tomada de dados (RJ45)' }[t]); }
      else add(q.k, base, (SIMB[q.k] || SIMB.terminal)[1]); }
    return [...L.values()]; }

  /* ---------------- prancha (jsPDF) ---------------- */
  const FORMATOS = { a3: [420, 297], a2: [594, 420], a1: [841, 594], a4: [297, 210] };
  const ESCALAS = [20, 25, 50, 75, 100, 125, 150, 200];
  // selo provisório: layout próprio, fácil de trocar pelo oficial (mesmos dados em "d")
  function desenharSelo(pdf, x, y, w, h, d) {
    pdf.setDrawColor(30); pdf.setLineWidth(0.35); pdf.rect(x, y, w, h);
    const lh = h / 7; let yy = y;
    const linha = () => { yy += lh; pdf.setLineWidth(0.15); pdf.line(x, yy, x + w, yy); };
    const campo = (rot, val, cx, cw, big) => { pdf.setFont('helvetica', 'normal'); pdf.setFontSize(5.5); pdf.setTextColor(110); pdf.text(rot.toUpperCase(), cx + 1.5, yy + 2.6);
      pdf.setFont('helvetica', big ? 'bold' : 'normal'); pdf.setFontSize(big ? 10 : 8); pdf.setTextColor(20); pdf.text(pdf.splitTextToSize(String(val || '—'), cw - 3)[0], cx + 1.5, yy + lh - 1.6); };
    // linha 1–2: logo da empresa (esquerda) + obra e empresa + logo da obra (direita)
    const caixa = w * 0.27, bh = 2 * lh;
    const logo = (img, bx) => { try { const pr = pdf.getImageProperties(img); const f = Math.min((caixa - 3) / pr.width, (bh - 3) / pr.height); const iw = pr.width * f, ih = pr.height * f;
      pdf.addImage(img, bx + (caixa - iw) / 2, y + (bh - ih) / 2, iw, ih, undefined, 'FAST'); } catch (e) {} };
    const lw = d.logo ? caixa : 0, rw = d.logo2 ? caixa : 0; pdf.setLineWidth(0.15);
    if (d.logo) { logo(d.logo, x); pdf.line(x + lw, y, x + lw, y + bh); }
    if (d.logo2) { logo(d.logo2, x + w - rw); pdf.line(x + w - rw, y, x + w - rw, y + bh); }
    campo('Obra', d.obra, x + lw, w - lw - rw, true); yy += lh; campo('Empresa', d.empresa, x + lw, w - lw - rw); linha();
    campo('Título', 'As-built de ' + d.disciplina + ' · Apartamento ' + d.unidade, x, w, true); linha();
    const c3 = w / 3;
    campo('Apartamento', d.unidade, x, c3); campo('Pavimento', d.pavimento, x + c3, c3); campo('Disciplina', d.disciplina, x + 2 * c3, c3); [1, 2].forEach(i => pdf.line(x + c3 * i, yy, x + c3 * i, yy + lh)); linha();
    campo('Responsável', d.responsavel, x, 2 * c3); campo('Data', d.data, x + 2 * c3, c3); pdf.line(x + 2 * c3, yy, x + 2 * c3, yy + lh); linha();
    campo('Escala', d.escala, x, c3); campo('Revisão', d.revisao, x + c3, c3); campo('Prancha', d.prancha, x + 2 * c3, c3); [1, 2].forEach(i => pdf.line(x + c3 * i, yy, x + c3 * i, yy + lh)); linha();
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(5.5); pdf.setTextColor(110);
    pdf.text(pdf.splitTextToSize('Projeto original (IFC) + desvios medidos em campo.' + (d.nivel ? ' Alturas: ' + d.nivel + '.' : ''), w - 3), x + 1.5, yy + 2.6);
  }

  // planta base: paredes cheias com contorno único (traço largo e depois o preenchimento por cima: só sobra o contorno de
  // fora, as divisas entre núcleo e revestimento somem), estrutura, louças, guarda-corpos e o símbolo de cada vão
  function desenharBase(pdf, geo, X, Y, arq) {
    const caminho = (q, estilo) => { const rel = q.slice(1).map((t, i) => [X(t[0]) - X(q[i][0]), Y(t[1]) - Y(q[i][1])]); pdf.lines(rel, X(q[0][0]), Y(q[0][1]), [1, 1], estilo, true); };
    const linha = q => pdf.line(X(q[0]), Y(q[1]), X(q[2]), Y(q[3]));
    if (arq) pdf.setDrawColor(175), pdf.setLineWidth(0.08), (geo.fundo || []).forEach(q => { for (let i = 0; i + 1 < q.length; i++) pdf.line(X(q[i][0]), Y(q[i][1]), X(q[i + 1][0]), Y(q[i + 1][1])); });   // mobiliário (DXF)
    pdf.setLineWidth(0.5); geo.paredes.forEach(w => { pdf.setDrawColor(...(w.mov ? [200, 40, 40] : [25, 25, 25])); w.polys.forEach(q => caminho(q, 'S')); });
    pdf.setFillColor(222, 222, 222); geo.paredes.forEach(w => w.polys.forEach(q => caminho(q, 'F')));
    pdf.setLineWidth(0.2); geo.paredes.filter(w => !w.polys.length).forEach(w => { pdf.setDrawColor(...(w.mov ? [200, 40, 40] : [25, 25, 25])); w.segs.forEach(linha); });
    for (const e of geo.estrutura) { pdf.setFillColor(...(e.auto ? [205, 205, 205] : [150, 150, 150])); pdf.setDrawColor(40); pdf.setLineWidth(0.25); e.polys.forEach(q => caminho(q, 'FD')); if (!e.polys.length) e.segs.forEach(linha); }
    pdf.setDrawColor(130); pdf.setLineWidth(0.1); (geo.loucas || []).forEach(o => o.forEach(linha)); geo.outros.forEach(o => o.forEach(linha));
    const comSimb = new Set((geo.vaos || []).map(v => v.id));
    pdf.setLineWidth(0.12); geo.aberturas.filter(a => !comSimb.has(a.id)).forEach(a => { pdf.setDrawColor(...(a.mov ? [200, 40, 40] : [120, 120, 120])); a.segs.forEach(linha); });
    for (const v of geo.vaos || []) { const P = v.Pt, cor = v.mov ? [200, 40, 40] : [40, 40, 40]; const ret = [P(v.s0, v.n0), P(v.s1, v.n0), P(v.s1, v.n1), P(v.s0, v.n1)];
      pdf.setFillColor(255, 255, 255); caminho(ret, 'F'); pdf.setDrawColor(...cor); pdf.setLineWidth(0.15);
      if (v.tipo === 'janela') { caminho(ret, 'S'); for (const f of [0.4, 0.6]) { const a = P(v.s0, v.n0 + (v.n1 - v.n0) * f), b = P(v.s1, v.n0 + (v.n1 - v.n0) * f); pdf.line(X(a[0]), Y(a[1]), X(b[0]), Y(b[1])); } continue; }
      for (const ss of [v.s0, v.s1]) { const a = P(ss, v.n0), b = P(ss, v.n1); pdf.line(X(a[0]), Y(a[1]), X(b[0]), Y(b[1])); }   // batentes
      if (v.tipo === 'correr') { const w = v.s1 - v.s0, m = (v.n0 + v.n1) / 2; for (const [a0, a1, o] of [[v.s0, v.s0 + 0.55 * w, -0.012], [v.s1 - 0.55 * w, v.s1, 0.012]]) { const a = P(a0, m + o), b = P(a1, m + o); pdf.line(X(a[0]), Y(a[1]), X(b[0]), Y(b[1])); } continue; }
      const sH = v.dob ? v.s1 : v.s0, sO = v.dob ? v.s0 : v.s1, w = v.s1 - v.s0, H = P(sH, v.face), du = sO > sH ? 1 : -1;
      const ponto = t => [H[0] + (v.d[0] * du * Math.cos(t) + v.n[0] * v.sg * Math.sin(t)) * w, H[1] + (v.d[1] * du * Math.cos(t) + v.n[1] * v.sg * Math.sin(t)) * w];
      const fim = ponto(Math.PI / 2); pdf.setLineWidth(0.25); pdf.line(X(H[0]), Y(H[1]), X(fim[0]), Y(fim[1]));   // folha aberta
      pdf.setLineWidth(0.1); const arco = []; for (let i = 0; i <= 16; i++) arco.push(ponto(Math.PI / 2 * i / 16));
      for (let i = 0; i < 16; i++) pdf.line(X(arco[i][0]), Y(arco[i][1]), X(arco[i + 1][0]), Y(arco[i + 1][1])); }
    // etiqueta da esquadria (DXF), do lado de fora do vão, ao longo da parede; notas do projeto onde estão
    const ang = (dx, dy) => { let a = Math.atan2(dy, dx) * 180 / Math.PI; if (a > 90) a -= 180; if (a <= -90) a += 180; return a; };
    if (!arq) return;
    pdf.setFont('helvetica', 'normal'); pdf.setTextColor(0, 110, 150);
    for (const v of geo.vaos || []) { if (!v.tag) continue; const lado = v.tipo === 'giro' ? -v.sg : 1, q = v.Pt((v.s0 + v.s1) / 2, (lado > 0 ? v.n1 : v.n0) + lado * 0.12);
      const a = ang(X(v.d[0]) - X(0), Y(v.d[1]) - Y(0)); pdf.setFontSize(4.6); pdf.text(v.tag.split(' · ').filter(t => !/^LUZ/.test(t)).join(' · '), X(q[0]), Y(q[1]), { align: 'center', angle: a }); }
    pdf.setTextColor(110);
    for (const t of geo.notas || []) { const a = ang(Math.cos(t.rot), -Math.sin(t.rot)); pdf.setFontSize(Math.max(4, Math.min(7, t.h * (X(1) - X(0)) * 2.83 * 0.8)));
      pdf.text(t.t.split('\n'), X(t.x), Y(t.y), { angle: a }); }
  }

  const distPoli = (x, y, P) => { let m = Infinity; for (let j = 0; j < P.length; j++) { const A = P[j], B = P[(j + 1) % P.length], L2 = (B[0] - A[0]) ** 2 + (B[1] - A[1]) ** 2 || 1e-12;
    const t = Math.max(0, Math.min(1, ((x - A[0]) * (B[0] - A[0]) + (y - A[1]) * (B[1] - A[1])) / L2)); m = Math.min(m, Math.hypot(x - A[0] - t * (B[0] - A[0]), y - A[1] - t * (B[1] - A[1]))); } return m; };
  // cotas internas de cada cômodo (medidas com as paredes como estão no campo): de um ponto bem no meio do cômodo,
  // até a parede nos dois sentidos, ao longo da direção principal do cômodo e na perpendicular
  function cotasAmbientes(geo) {
    return (geo.ambientes || []).map((a, i) => {
      const P = a.poly; if (P.length < 3) return null;
      const xs = P.map(q => q[0]), ys = P.map(q => q[1]), bb = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      const distBorda = (x, y) => distPoli(x, y, P);
      let c = null, cd = -1; for (let y = bb[1] + 0.05; y < bb[3]; y += 0.1) for (let x = bb[0] + 0.05; x < bb[2]; x += 0.1) { if (!dentro(x, y, P)) continue; const d = distBorda(x, y); if (d > cd) { cd = d; c = [x, y]; } }
      if (!c) return null;
      let d = [1, 0], dl = 0; for (let j = 0; j < P.length; j++) { const A = P[j], B = P[(j + 1) % P.length], l = Math.hypot(B[0] - A[0], B[1] - A[1]); if (l > dl) { dl = l; d = [(B[0] - A[0]) / l, (B[1] - A[1]) / l]; } }
      // a direção exata vem da parede mais alinhada (o contorno do cômodo é de grade)
      let bp = -1; for (const pn of geo.panos.values()) { const v = Math.abs(pn.d[0] * d[0] + pn.d[1] * d[1]); if (v > bp) { bp = v; d = pn.d.slice(); } }
      if (Math.abs(d[0]) < Math.abs(d[1])) d = [d[1], -d[0]]; if (d[0] < 0) d = [-d[0], -d[1]];   // a primeira cota fica "deitada"
      const n = [-d[1], d[0]];
      const med = u => { const a1 = raio(geo, c[0], c[1], u[0], u[1], null), a2 = raio(geo, c[0], c[1], -u[0], -u[1], null); return isFinite(a1) && isFinite(a2) && a1 + a2 < 30 ? { p1: [c[0] - u[0] * a2, c[1] - u[1] * a2], p2: [c[0] + u[0] * a1, c[1] + u[1] * a1], cm: Math.round((a1 + a2) * 100) } : null; };
      return { n: i + 1, nome: a.nome || '', forro: a.forro || null, area: a.area, c, folga: cd, cotas: [med(d), med(n)].filter(Boolean) };
    }).filter(Boolean);
  }
  function desenharCotasAmb(pdf, geo, lista, X, Y) {
    for (const r of lista) {
      for (const ct of r.cotas) { const x1 = X(ct.p1[0]), y1 = Y(ct.p1[1]), x2 = X(ct.p2[0]), y2 = Y(ct.p2[1]); const L = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / L, uy = (y2 - y1) / L;
        const cor = ct.mudou ? [200, 40, 40] : [30, 30, 30]; pdf.setDrawColor(...cor); pdf.setLineWidth(0.12); pdf.line(x1, y1, x2, y2);
        for (const [x, y] of [[x1, y1], [x2, y2]]) pdf.line(x - (ux - uy) * 0.9, y - (uy + ux) * 0.9, x + (ux - uy) * 0.9, y + (uy + ux) * 0.9);   // traço a 45°
        let ang = -Math.atan2(uy, ux) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang <= -90) ang += 180; const t = ang * Math.PI / 180;
        const fx = x1 + (x2 - x1) * 0.75, fy = y1 + (y2 - y1) * 0.75, mx = fx - Math.sin(t) * 1.1, my = fy - Math.cos(t) * 1.1;   // a 3/4: as duas cotas se cruzam no meio
        pdf.setFont('helvetica', ct.mudou ? 'bold' : 'normal'); pdf.setFontSize(8); pdf.setTextColor(...cor);
        pdf.text(String(ct.cm) + (ct.mudou ? ' (proj. ' + ct.proj + ')' : ''), mx, my, { align: 'center', angle: ang }); }
      // número do cômodo e área, num canto livre do cômodo
      const q = r.rot || r.c; pdf.setFont('helvetica', 'bold'); pdf.setFontSize(7); pdf.setTextColor(60);
      pdf.text((r.nome || String(r.n)) + ' · ' + String(r.area.toFixed(2)).replace('.', ',') + ' m²', X(q[0]), Y(q[1]), { align: 'center' });
    }
  }

  function prancha(pdf, gab, pos, uni, cfg, info) {
    cfg = cfg || {}; info = info || {};
    const geo = montarApto(gab, pos, uni, cfg); if (!geo) throw new Error('Apartamento ' + pos + ' não está no gabarito.');
    const arq = gab.disciplina === 'arquitetura', ele = !arq && (!gab.disciplina || gab.disciplina === 'eletrica');
    // arquitetônico: cotas de cada cômodo, comparadas com o projeto (sem as paredes movidas)
    let cAmb = [];
    if (arq) { cAmb = cotasAmbientes(geo); const g0 = uni && uni.paredes && Object.keys(uni.paredes).length ? montarApto(gab, pos, null, cfg) : null;
      if (g0) cAmb.forEach(r => r.cotas.forEach(ct => { const u = [ct.p2[0] - ct.p1[0], ct.p2[1] - ct.p1[1]], L = Math.hypot(u[0], u[1]); const a1 = raio(g0, r.c[0], r.c[1], u[0] / L, u[1] / L, null), a2 = raio(g0, r.c[0], r.c[1], -u[0] / L, -u[1] / L, null);
        const p = Math.round((a1 + a2) * 100); if (isFinite(p) && p !== ct.cm) { ct.mudou = true; ct.proj = p; } }));
      // rótulo do cômodo: o ponto livre mais longe das cotas
      cAmb.forEach(r => { const amb = geo.ambientes[r.n - 1]; let best = null, bd = -1; const xs = amb.poly.map(q => q[0]), ys = amb.poly.map(q => q[1]);
        for (let y = Math.min(...ys) + 0.05; y < Math.max(...ys); y += 0.1) for (let x = Math.min(...xs) + 0.05; x < Math.max(...xs); x += 0.1) { if (!dentro(x, y, amb.poly)) continue;
          const dl = Math.min(...r.cotas.map(ct => { const ux = ct.p2[0] - ct.p1[0], uy = ct.p2[1] - ct.p1[1], L2 = ux * ux + uy * uy || 1e-9, t = Math.max(0, Math.min(1, ((x - ct.p1[0]) * ux + (y - ct.p1[1]) * uy) / L2)); return Math.hypot(x - ct.p1[0] - t * ux, y - ct.p1[1] - t * uy); }), 9);
          const v = Math.min(dl, distPoli(x, y, amb.poly), ...(geo.loucas || []).flat().map(q => Math.hypot(x - (q[0] + q[2]) / 2, y - (q[1] + q[3]) / 2))); if (v > bd) { bd = v; best = [x, y]; } }
        r.rot = best; }); }
    const nbr = ele && (cfg.simbologia || 'nbr') === 'nbr'; const leg = nbr ? legendaNBR(geo.pontos) : null;
    const [W, H] = FORMATOS[cfg.formato || 'a3'] || FORMATOS.a3; const M = 10;
    pdf.setLineWidth(0.5); pdf.setDrawColor(30); pdf.rect(M / 2, M / 2, W - M, H - M);
    const colW = W >= 400 ? 128 : 100, seloH = 52;
    const ax = M, ay = M, aw = W - 2 * M - colW - 6, ah = H - 2 * M;
    // escala: a maior que cabe (com folga para cotas)
    const bw = geo.bb[2] - geo.bb[0], bh = geo.bb[3] - geo.bb[1];
    const esc = ESCALAS.find(e => bw * 1000 / e <= aw - 16 && bh * 1000 / e <= ah - 24) || 250; const k = 1000 / esc;
    const ox = ax + (aw - bw * k) / 2 - geo.bb[0] * k, oy = ay + 14 + (ah - 14 - bh * k) / 2 + geo.bb[3] * k;
    const X = x => ox + x * k, Y = y => oy - y * k;
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(14); pdf.setTextColor(20); pdf.text('Apartamento ' + info.unidade + ' · As-built de ' + (info.disciplina || 'elétrica'), ax, ay + 6);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(90); pdf.text('Planta · escala 1:' + esc + ' · medidas em centímetros' + (arq ? '' : ' · alturas: ' + textoNivel(gab, cfg)), ax, ay + 11);
    desenharBase(pdf, geo, X, Y, arq);
    if (arq) desenharCotasAmb(pdf, geo, cAmb, X, Y);
    else { pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6); pdf.setTextColor(150);   // instalações: só o nome do cômodo, discreto
      (geo.ambientes || []).forEach(a => { if (!a.nome) return; const r = cotasAmbientes({ ambientes: [a], panos: geo.panos, paredes: geo.paredes, estrutura: geo.estrutura })[0]; if (r) pdf.text(a.nome, X(r.c[0]), Y(r.c[1]) + 6, { align: 'center' }); }); }
    // pontos, alturas e cotas. Pontos no mesmo lugar (ex.: duas caixas na mesma prumada) ficam lado a lado
    // ao longo da parede, com um rótulo só ("2·3  h67·h187").
    const grupos = []; { const feito = new Set(); for (const p of geo.pontos) { if (feito.has(p)) continue; const g = [p]; feito.add(p);
      for (const q of geo.pontos) if (!feito.has(q) && Math.hypot(X(p.x) - X(q.x), Y(p.y) - Y(q.y)) < 3) { g.push(q); feito.add(q); } grupos.push(g); } }
    const r = 2.1;
    for (const g of grupos) {
      let rot = null;
      g.forEach((p, i) => {
        const dir = sentido(geo, p), ux = dir[0], uy = -dir[1], vx = -uy, vy = ux; const off = (i - (g.length - 1) / 2) * (nbr ? 3.2 : 2 * r + 0.6);
        const x = X(p.x) + vx * off, y = Y(p.y) + vy * off; const vermelho = p.mudou;
        if (p.removido) { pdf.setDrawColor(200, 40, 40); pdf.setLineWidth(0.3); pdf.line(x - r, y - r, x + r, y + r); pdf.line(x - r, y + r, x + r, y - r); }
        if (p.desloc) { pdf.setDrawColor(150); pdf.setLineWidth(0.12); pdf.setLineDashPattern([0.6, 0.6], 0); pdf.line(X(p.x0), Y(p.y0), x, y); pdf.circle(X(p.x0), Y(p.y0), 1.2); pdf.setLineDashPattern([], 0); }
        let e = [x + r + 0.6, y];
        if (nbr) { const cor = p.novo ? [30, 130, 70] : vermelho ? [200, 40, 40] : [20, 20, 20]; const f = simbNBR(pdf, p, x, y, dir, 1, cor); if (!semAltura(p.k) && p.k !== 'luz') e = [f[0] + 0.4, f[1]]; }
        else { pdf.setDrawColor(vermelho ? 200 : 20, vermelho ? 40 : 60, vermelho ? 40 : 110); pdf.setFillColor(255, 255, 255); pdf.setLineWidth(vermelho ? 0.4 : 0.25);
          if (p.k === 'qd') pdf.rect(x - 3, y - 1.4, 6, 2.8, 'FD'); else pdf.circle(x, y, r, 'FD');
          pdf.setFont('helvetica', 'bold'); pdf.setFontSize(p.k === 'qd' ? 5 : 4.6); pdf.setTextColor(vermelho ? 190 : 20, vermelho ? 30 : 50, vermelho ? 30 : 100);
          pdf.text((SIMB[p.k] || SIMB.terminal)[0], x, y + 0.6, { align: 'center' }); if (g.length > 1) e = [X(p.x) + vx * ((g.length - 1) / 2 * (2 * r + 0.6)) + r + 0.6, Y(p.y)]; }
        if (!rot || (nbr && g.length > 1)) rot = e;   // rótulo depois do último símbolo do grupo
        // cota até o canto
        const c = !p.removido && cotas(geo, p, uni);
        if (c && c.dist > 0 && c.dist < 800) { const x1 = X(c.x), y1 = Y(c.y), x2 = X(c.x + c.dx * c.dist / 100), y2 = Y(c.y + c.dy * c.dist / 100);
          pdf.setDrawColor(40, 110, 170); pdf.setLineWidth(0.1); pdf.line(x1, y1, x2, y2); pdf.line(x2 - 0.8 * c.dy, y2 - 0.8 * c.dx, x2 + 0.8 * c.dy, y2 + 0.8 * c.dx);
          const vert = Math.abs(c.dy) > 0.5; pdf.setFont('helvetica', 'normal'); pdf.setFontSize(4.6); pdf.setTextColor(40, 110, 170);
          pdf.text(String(c.dist), (x1 + x2) / 2 + (vert ? 0.8 : 0), (y1 + y2) / 2 + (vert ? 0.8 : -0.7), vert ? {} : { align: 'center' }); }
      });
      // número(s) e altura(s)
      const [lx, ly] = rot; pdf.setFont('helvetica', 'bold'); pdf.setFontSize(5.2); pdf.setTextColor(20); pdf.text(g.map(p => p.n).join('·'), lx, ly - 1);
      let hx = lx; g.forEach(p => { if (p.h == null || p.removido) return; const t = 'h' + p.h + (p.hMudou ? ' (proj. ' + p.h0 + ')' : ''); pdf.setFont('helvetica', p.hMudou ? 'bold' : 'normal'); pdf.setFontSize(5.2);
        pdf.setTextColor(p.hMudou ? 200 : 70, p.hMudou ? 30 : 70, p.hMudou ? 30 : 70); pdf.text(t, hx, ly + 2.2); hx += pdf.getTextWidth(t + ' '); });
    }
    const tx = W - M - colW, tw = colW; let ty = ay + 2;
    if (arq) {   // tabela dos cômodos, nota e selo
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); pdf.setTextColor(20); pdf.text('Cômodos (' + cAmb.length + ')', tx, ty + 3); ty += 6;
      const cl = [[0, 7, 'Nº'], [7, 48, 'Cômodo'], [55, tw - 55 - 38, 'Medidas internas (cm)'], [tw - 38, 20, 'Área (m²)'], [tw - 18, 18, 'Forro (cm)']], rh = 4.6;
      pdf.setFillColor(230, 235, 240); pdf.rect(tx, ty, tw, rh, 'F'); pdf.setFontSize(6.4); cl.forEach(c => pdf.text(c[2], tx + c[0] + 0.8, ty + rh - 1.3)); ty += rh;
      pdf.setFont('helvetica', 'normal');
      for (const r of cAmb) { const mud = r.cotas.some(c => c.mudou); if (mud) { pdf.setFillColor(253, 232, 228); pdf.rect(tx, ty, tw, rh, 'F'); } pdf.setTextColor(mud ? 170 : 20, mud ? 30 : 20, mud ? 30 : 20);
        const v = [String(r.n), r.nome || '—', r.cotas.map(c => c.cm + (c.mudou ? ' (proj. ' + c.proj + ')' : '')).join(' × ') || '—', r.area.toFixed(2).replace('.', ','), r.forro ? String(r.forro) : '—'];
        cl.forEach((c, i) => pdf.text(pdf.splitTextToSize(v[i], c[1] - 1.2)[0] || '', tx + c[0] + 0.8, ty + rh - 1.3)); pdf.setDrawColor(220); pdf.setLineWidth(0.08); pdf.line(tx, ty + rh, tx + tw, ty + rh); ty += rh; }
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(5.6); pdf.setTextColor(90);
      pdf.text(pdf.splitTextToSize('Medidas internas de face a face das paredes, no meio de cada cômodo, já com as paredes na posição medida em campo. Em vermelho: parede ou medida diferente do projeto. Cinza escuro: estrutura.' + (geo.fundo && geo.fundo.length ? ' Nomes, forro, esquadrias, mobiliário e notas: do projeto arquitetônico (DXF); o mobiliário não acompanha paredes movidas.' : ''), tw), tx, ty + 4);
      desenharSelo(pdf, tx, H - M - seloH, tw, seloH, Object.assign({}, info, { escala: '1:' + esc, nivel: '' }));
      return { escala: esc, pontos: 0, desvios: cAmb.reduce((n, r) => n + r.cotas.filter(c => c.mudou).length, 0) };
    }
    // tabela de pontos
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); pdf.setTextColor(20); pdf.text('Pontos (' + geo.pontos.length + ')', tx, ty + 3); ty += 6;
    const cols = [[0, 7, 'Nº'], [7, 10, 'Tipo'], [17, tw - 17 - 50, 'Conteúdo'], [tw - 50, 18, ele ? 'Circuito' : 'Sistema'], [tw - 32, 16, 'Alt. proj.'], [tw - 16, 16, 'Alt. real']];
    const legH = nbr ? 6 + Math.ceil(leg.length / 2) * 4.4 + 6 : 0;
    const rowH = Math.min(4.2, (H - M - seloH - 18 - legH - ty) / Math.max(1, geo.pontos.length + 1));
    const fs = Math.max(4.2, Math.min(6.4, rowH * 1.55));
    pdf.setFillColor(230, 235, 240); pdf.rect(tx, ty, tw, rowH, 'F'); pdf.setFontSize(fs); cols.forEach(c => pdf.text(c[2], tx + c[0] + 0.8, ty + rowH - 1.1)); ty += rowH;
    pdf.setFont('helvetica', 'normal');
    for (const p of geo.pontos) {
      if (p.mudou) { pdf.setFillColor(253, 232, 228); pdf.rect(tx, ty, tw, rowH, 'F'); }
      pdf.setTextColor(p.mudou ? 170 : 20, p.mudou ? 30 : 20, p.mudou ? 30 : 20);
      const cont = (p.removido ? '[REMOVIDO] ' : '') + p.conteudo + (p.cMudou ? ' (proj.: ' + p.conteudo0 + ')' : '') + (p.desloc ? ' · desloc. ' + (p.desloc > 0 ? '+' : '') + p.desloc : '') + (p.obs ? ' · ' + p.obs : '');
      const v = [String(p.n), nbr ? '' : (SIMB[p.k] || SIMB.terminal)[0], cont, p.circ || '—', p.h0 == null ? '—' : String(p.h0), p.h == null ? '—' : String(p.h)];
      cols.forEach((c, i) => pdf.text(pdf.splitTextToSize(v[i], c[1] - 1.2)[0] || '', tx + c[0] + 0.8, ty + rowH - 1.1));
      if (nbr) { const kk = Math.min(0.62, rowH / 6.6); const cor = p.mudou ? [170, 30, 30] : [20, 20, 20]; const cen = ['luz', 'exaustor', 'caixa-piso', 'tomada-piso'].includes(p.k);
        simbNBR(pdf, p, tx + 8.2 + (cen ? 2.2 * kk : 0), ty + rowH / 2, [1, 0], kk, cor); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(fs); pdf.setLineWidth(0.08); }
      pdf.setDrawColor(220); pdf.setLineWidth(0.08); pdf.line(tx, ty + rowH, tx + tw, ty + rowH); ty += rowH;
    }
    // legenda
    ty += 3;
    if (nbr) { pdf.setFont('helvetica', 'bold'); pdf.setFontSize(6.4); pdf.setTextColor(20); pdf.text('Legenda (simbologia NBR 5444)', tx, ty + 2.5); ty += 5;
      const cw = tw / 2; leg.forEach((it, i) => { const cx = tx + (i % 2) * cw, cy = ty + Math.floor(i / 2) * 4.4 + 2;
        const cen = ['luz', 'exaustor', 'caixa-piso', 'tomada-piso'].includes(it.p.k); if (!cen) { pdf.setDrawColor(120); pdf.setLineWidth(0.3); pdf.line(cx + 1, cy - 2, cx + 1, cy + 2); }
        simbNBR(pdf, it.p, cx + (cen ? 3 : 1.1), cy, [1, 0], 0.75, [20, 20, 20]); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(5.2); pdf.setTextColor(40); pdf.text(pdf.splitTextToSize(it.t, cw - 8)[0], cx + 6.5, cy + 1); });
      ty += Math.ceil(leg.length / 2) * 4.4 + 1; }
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(5.4); pdf.setTextColor(90);
    const nota = (nbr ? '' : [...new Set(geo.pontos.map(p => p.k))].map(k => (SIMB[k] || SIMB.terminal)[0] + ' ' + (SIMB[k] || SIMB.terminal)[1]).join(' · ') + ' · ') + 'Em vermelho: diferente do projeto (paredes, vãos e pontos). Azul: cota ' + (ele ? 'da caixa' : 'do ponto') + ' ao canto (cm). Cinza: estrutura' + (geo.estrutura.some(e => e.auto) ? ' (pilares prováveis, sem o IFC da estrutura)' : '') + '.';
    const ll = pdf.splitTextToSize(nota, tw); if (ty + ll.length * 2.4 < H - M - seloH - 1) pdf.text(ll, tx, ty + 2);
    desenharSelo(pdf, tx, H - M - seloH, tw, seloH, Object.assign({}, info, { escala: '1:' + esc, nivel: textoNivel(gab, cfg) }));
    return { escala: esc, pontos: geo.pontos.length, desvios: geo.pontos.filter(p => p.mudou).length };
  }

  root.AsBuiltPrancha = { SIMB, TIPOS, simbNBR, legendaNBR, estruturaDe, pilaresAuto, sentido, semAltura, nivelRef, alturaProjeto, textoNivel, montarApto, cotas, medidaInterna, faces, raio, prancha, desenharSelo, FORMATOS, dentro, recortar, faixasNoPoligono, recortarNoEixo, cotasAmbientes, cortarFaixa };
})(typeof window !== 'undefined' ? window : globalThis);
