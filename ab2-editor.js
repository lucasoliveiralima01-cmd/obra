/* As-built 2 · editor de linhas do desenho de um final (como num CAD).
   Ao começar a editar, o recorte automático do final vira um desenho "congelado": linhas soltas (com o tipo: parede,
   esquadria, peça…), peças (vaso, pia… inteiras) e textos. Daí em diante o que está no desenho é o que sai na prancha.
   Funções puras (sem tela), em metros: encaixe, aparar, estender, comprimento, mover/copiar, ponto digitado. */
(function (root) {
  'use strict';
  const r4 = v => Math.round(v * 1e4) / 1e4;
  let seq = 0; const novoId = p => (p || 'l') + Date.now().toString(36) + (seq++).toString(36);

  // recorte (AB2Base.recorteFinal) → desenho editável
  function congelar(rec) {
    const linhas = [], cheios = [];
    for (const l of rec.linhas) { for (const s of l.segs) linhas.push({ id: novoId('l'), cat: l.cat, a: [r4(s[0]), r4(s[1])], b: [r4(s[2]), r4(s[3])] });
      if (l.cat === 'pilar' && l.fechado) cheios.push({ id: novoId('c'), pts: l.pts.map(p => p.slice()) }); }
    return { linhas, cheios, pecas: rec.pecas.map(p => ({ id: novoId('p'), fam: p.fam, c: p.c.slice(), linhas: p.linhas.map(q => q.map(v => v.slice())) })),
      textos: rec.textos.map(t => Object.assign({ id: novoId('t') }, t)) };
  }
  // desenho → formato do recorte (para a prancha e a tela)
  function paraRecorte(d) {
    const porCat = new Map(); let bb = [Infinity, Infinity, -Infinity, -Infinity]; const inc = (x, y) => { bb[0] = Math.min(bb[0], x); bb[1] = Math.min(bb[1], y); bb[2] = Math.max(bb[2], x); bb[3] = Math.max(bb[3], y); };
    for (const l of d.linhas) { (porCat.get(l.cat) || porCat.set(l.cat, []).get(l.cat)).push([l.a[0], l.a[1], l.b[0], l.b[1]]); inc(...l.a); inc(...l.b); }
    const linhas = [...porCat].map(([cat, segs]) => ({ cat, segs, fechado: false, pts: [] }));
    for (const c of d.cheios || []) linhas.push({ cat: 'pilar', segs: [], fechado: true, pts: c.pts });
    for (const p of d.pecas) for (const q of p.linhas) q.forEach(v => inc(...v));
    if (!isFinite(bb[0])) bb = [0, 0, 1, 1];
    return { linhas, pecas: d.pecas, textos: d.textos, bb };
  }

  // desenho recortado pelo contorno do final (a área que aparece): linhas cortadas (com a folga da borda), peças e textos de
  // dentro, pilares com algum canto dentro. cortarSeg vem do AB2Base (mesma regra do recorte automático)
  function recortarDesenho(d, P, cortarSeg, dentro) {
    if (!P || P.length < 3) return paraRecorte(d);
    // linha feita ou mexida à mão (livre), ou trazida do ajuste do vizinho (viz), aparece inteira, mesmo passando do contorno; as do DXF, só a parte de dentro
    const linhas = d.linhas.flatMap(l => l.livre || l.viz ? [l] : cortarSeg(l.a, l.b, P).map(s => ({ cat: l.cat, a: [s[0], s[1]], b: [s[2], s[3]] })));
    return paraRecorte({ linhas, cheios: (d.cheios || []).filter(c => c.pts.some(v => dentro(v[0], v[1], P))), pecas: d.pecas.filter(q => dentro(q.c[0], q.c[1], P)), textos: d.textos.filter(t => dentro(t.x, t.y, P)) });
  }

  // contorno aumentado num desenho editado: o que o DXF tem na área nova (dentro do contorno e fora das áreas já trazidas)
  // entra no desenho, editável. d.areas guarda as áreas já trazidas, para nada entrar repetido nem voltar o que foi apagado.
  function trechosFora(a, b, Q, dentro) {   // pedaços do segmento ab fora do polígono Q
    const ts = [0, 1]; for (let i = 0; i < Q.length; i++) { const c = cruza(a, b, Q[i], Q[(i + 1) % Q.length]); if (c && c.t > 0 && c.t < 1 && c.u >= 0 && c.u <= 1) ts.push(c.t); }
    ts.sort((x, y) => x - y); const o = [];
    for (let i = 0; i + 1 < ts.length; i++) { const t0 = ts[i], t1 = ts[i + 1]; if (t1 - t0 < 1e-9) continue; const tm = (t0 + t1) / 2; if (dentro(a[0] + (b[0] - a[0]) * tm, a[1] + (b[1] - a[1]) * tm, Q)) continue;
      o.push([a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0, a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1]); }
    return o;
  }
  function incorporar(d, base, P, cortarSeg, dentro) {
    const areas = d.areas || (d.areas = []), fora = (x, y) => !areas.some(Q => dentro(x, y, Q)); let n = 0;
    for (const l of base.linhas) for (let i = 0; i + 1 < l.pts.length; i++) for (const sg of cortarSeg(l.pts[i], l.pts[i + 1], P)) {
      let pedacos = [[sg[0], sg[1], sg[2], sg[3]]]; for (const Q of areas) pedacos = pedacos.flatMap(q => trechosFora([q[0], q[1]], [q[2], q[3]], Q, dentro));
      for (const q of pedacos) if (Math.hypot(q[2] - q[0], q[3] - q[1]) > 0.02) { linha(d, [q[0], q[1]], [q[2], q[3]], l.cat); n++; } }
    for (const p of base.pecas) if (dentro(p.c[0], p.c[1], P) && fora(p.c[0], p.c[1])) { d.pecas.push({ id: novoId('p'), fam: p.fam, c: p.c.slice(), linhas: p.linhas.map(q => q.map(v => v.slice())) }); n++; }
    for (const t of base.textos) if (dentro(t.x, t.y, P) && fora(t.x, t.y)) { d.textos.push(Object.assign({ id: novoId('t') }, t)); n++; }
    areas.push(P.map(v => v.slice()));
    return n;
  }

  // contorno sem cantos inúteis: tira os repetidos (até 5 cm do anterior) e os que estão na reta dos vizinhos (até 5 cm dela,
  // o degrau da grade da proposta automática)
  function limparContorno(P, tol) {
    tol = tol || 0.05; let p = P.map(v => v.slice()), mudou = true;
    while (mudou && p.length > 3) { mudou = false;
      for (let i = 0; i < p.length && p.length > 3; i++) { const a = p[(i - 1 + p.length) % p.length], b = p[i], c = p[(i + 1) % p.length];
        if (dist(a, b) < tol || distSeg(b, a, c) < tol) { p.splice(i, 1); mudou = true; i--; } } }
    return p;
  }

  /* ---------------- geometria ---------------- */
  function cruza(a, b, c, d) {   // segmentos ab e cd: t ao longo de ab, u ao longo de cd
    const dx = b[0] - a[0], dy = b[1] - a[1], ex = d[0] - c[0], ey = d[1] - c[1], den = dx * ey - dy * ex; if (Math.abs(den) < 1e-12) return null;
    const t = ((c[0] - a[0]) * ey - (c[1] - a[1]) * ex) / den, u = ((c[0] - a[0]) * dy - (c[1] - a[1]) * dx) / den; return { t, u, p: [a[0] + dx * t, a[1] + dy * t] };
  }
  const projetar = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-12, t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2; return { t, p: [a[0] + dx * t, a[1] + dy * t] }; };
  const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const distSeg = (p, a, b) => { const r = projetar(p, a, b), t = Math.max(0, Math.min(1, r.t)); return dist(p, [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); };

  /* encaixe perto de p (tol em metros, já convertido da tela): ponta > interseção > meio > perpendicular (a partir de "de") > próximo.
     Com o cursor em cima de uma parede ou pilar, o que está fora dela e mais longe do cursor (o meio de uma linha do forro) não puxa */
  function encaixe(d, p, tol, de, extras) {
    const ls = d.linhas.concat(extras || []).filter(l => distSeg(p, l.a, l.b) < tol * 4);
    const cands = [];
    for (const l of ls) { for (const q of [l.a, l.b]) cands.push({ p: q, tipo: 'ponta', ord: 0, l }); cands.push({ p: [(l.a[0] + l.b[0]) / 2, (l.a[1] + l.b[1]) / 2], tipo: 'meio', ord: 2, l }); }
    for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length; j++) { const c = cruza(ls[i].a, ls[i].b, ls[j].a, ls[j].b); if (c && c.t >= -1e-6 && c.t <= 1 + 1e-6 && c.u >= -1e-6 && c.u <= 1 + 1e-6) cands.push({ p: c.p, tipo: 'interseção', ord: 1 }); }
    if (de) for (const l of ls) { const r = projetar(de, l.a, l.b); if (r.t > 0 && r.t < 1) cands.push({ p: r.p, tipo: 'perpendicular', ord: 3 }); }
    const forte = l => l.cat === 'parede' || l.cat === 'pilar', sob = ls.filter(l => forte(l) && distSeg(p, l.a, l.b) < tol / 2), dSob = Math.min(...sob.map(l => distSeg(p, l.a, l.b)));
    const solta = c => c.l && c.l.cat && !forte(c.l) && dist(c.p, p) > dSob && !sob.some(l => distSeg(c.p, l.a, l.b) < 0.005);   // sem cat: ponto ou tubo de disciplina, que continua puxando
    const perto = cands.filter(c => dist(c.p, p) < tol && !solta(c)).map(({ p, tipo, ord }) => ({ p, tipo, ord })).sort((x, y) => x.ord - y.ord || dist(x.p, p) - dist(y.p, p))[0];
    if (perto) return perto;
    let melhor = null; for (const l of ls) { const r = projetar(p, l.a, l.b); if (r.t < 0 || r.t > 1) continue; const dd = dist(r.p, p); if (dd < tol && (!melhor || dd < melhor.dd)) melhor = { p: r.p, tipo: 'próximo', ord: 4, dd }; }
    return melhor;
  }

  // ponto digitado a partir de "de": "250" (cm na direção do cursor), "250<45" (cm e ângulo), "@30,-12" (cm relativos)
  function pontoDigitado(de, texto, cursor, orto) {
    const s = String(texto || '').trim();
    let m = s.match(/^@\s*(-?\d+(?:\.\d+)?)\s*[;,]\s*(-?\d+(?:\.\d+)?)$/);   // relativo: @x;y ou @x,y (cm; decimal com ponto)
    if (m) return [r4(de[0] + +m[1] / 100), r4(de[1] + +m[2] / 100)];
    m = s.replace(',', '.').match(/^(\d+(?:\.\d+)?)\s*<\s*(-?\d+(?:\.\d+)?)$/);   // 250<45
    if (m) { const L = +m[1] / 100, a = +m[2] * Math.PI / 180; return [r4(de[0] + L * Math.cos(a)), r4(de[1] + L * Math.sin(a))]; }
    m = s.replace(',', '.').match(/^(\d+(?:\.\d+)?)$/);   // 250: na direção do cursor
    if (m && cursor) { let dx = cursor[0] - de[0], dy = cursor[1] - de[1]; if (orto) { if (Math.abs(dx) >= Math.abs(dy)) dy = 0; else dx = 0; }
      const n = Math.hypot(dx, dy) || 1, L = +m[1] / 100; return [r4(de[0] + dx / n * L), r4(de[1] + dy / n * L)]; }
    return null;
  }
  const orto = (de, p) => Math.abs(p[0] - de[0]) >= Math.abs(p[1] - de[1]) ? [p[0], de[1]] : [de[0], p[1]];

  /* linhas sobrepostas (mesma categoria, na mesma reta, até tol de distância): viram uma só, do começo da primeira ao fim da última.
     Encostadas ponta com ponta continuam separadas. Linhas sem comprimento saem. Devolve quantas linhas saíram. */
  function juntarSobrepostas(d, tol) {
    tol = tol || 0.005; const n0 = d.linhas.length, info = [];
    for (const l of d.linhas) { let dx = l.b[0] - l.a[0], dy = l.b[1] - l.a[1]; const L = Math.hypot(dx, dy); if (L < 1e-4) continue;
      if (dx < -1e-9 || (Math.abs(dx) <= 1e-9 && dy < 0)) { dx = -dx; dy = -dy; } const ux = dx / L, uy = dy / L;
      const ta = l.a[0] * ux + l.a[1] * uy, tb = l.b[0] * ux + l.b[1] * uy;
      info.push({ l, ux, uy, ang: Math.atan2(uy, ux), off: -uy * l.a[0] + ux * l.a[1], t0: Math.min(ta, tb), t1: Math.max(ta, tb) }); }
    info.sort((p, q) => p.l.cat < q.l.cat ? -1 : p.l.cat > q.l.cat ? 1 : p.ang - q.ang || p.off - q.off);
    const fica = new Set(), grupos = [];
    for (const x of info) { const g = grupos.find(g => g.cat === x.l.cat && Math.abs(g.ang - x.ang) < 0.002 && Math.abs(g.off - x.off) < tol);   // shortcut: busca linear nos grupos abertos; basta para alguns milhares de linhas
      if (g) g.itens.push(x); else grupos.push({ cat: x.l.cat, ang: x.ang, off: x.off, itens: [x] }); }
    for (const g of grupos) { const it = g.itens.sort((p, q) => p.t0 - q.t0); let cur = null;
      const fecha = () => { if (!cur) return; const r = cur.ref, P = t => [r4(r.l.a[0] + r.ux * (t - (r.l.a[0] * r.ux + r.l.a[1] * r.uy))), r4(r.l.a[1] + r.uy * (t - (r.l.a[0] * r.ux + r.l.a[1] * r.uy)))];
        if (cur.n > 1) { r.l.a = P(cur.t0); r.l.b = P(cur.t1); if (cur.livre) r.l.livre = 1; } fica.add(r.l); };
      for (const x of it) { if (cur && x.t0 < cur.t1 - tol) { cur.t1 = Math.max(cur.t1, x.t1); cur.n++; if (x.l.livre) cur.livre = 1; continue; }
        fecha(); cur = { ref: x, t0: x.t0, t1: x.t1, n: 1, livre: x.l.livre }; }
      fecha(); }
    d.linhas = d.linhas.filter(l => fica.has(l)); return n0 - d.linhas.length;
  }

  /* tubulação de gás com curvas: cada mudança de direção vira um arco (raio r, m) tangente aos dois trechos, como o tubo
     multicamada se curva; o raio encolhe se o trecho for curto (o arco não passa da metade de nenhum dos dois). n: pedaços por arco */
  // curvas de cada quina interna: raio rs[i] (se houver) ou r; devolve onde começa (T1) e termina (T2) cada arco, o centro e o giro
  function tangentes(pts, r, rs) {
    const o = [];
    for (let i = 1; i + 1 < pts.length; i++) {
      const A = pts[i - 1], B = pts[i], C = pts[i + 1], L1 = dist(A, B), L2 = dist(B, C), ri = rs && rs[i] != null ? rs[i] : r;
      if (!(ri > 0) || L1 < 1e-6 || L2 < 1e-6) continue;
      const u1 = [(B[0] - A[0]) / L1, (B[1] - A[1]) / L1], u2 = [(C[0] - B[0]) / L2, (C[1] - B[1]) / L2];
      const th = Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1]))); if (th < 1e-3 || th > Math.PI - 1e-3) continue;
      const t = Math.min(ri * Math.tan(th / 2), Math.min(L1, L2) / 2), rr = t / Math.tan(th / 2), sg = u1[0] * u2[1] - u1[1] * u2[0] > 0 ? 1 : -1;
      const T1 = [B[0] - u1[0] * t, B[1] - u1[1] * t], T2 = [B[0] + u2[0] * t, B[1] + u2[1] * t], c = [T1[0] - u1[1] * sg * rr, T1[1] + u1[0] * sg * rr];
      o.push({ i, B, T1, T2, u1, u2, th, rr, sg, c });
    }
    return o;
  }
  // conexões da tubulação: ponta de tubo onde se encontram 3 ou mais direções (T; 4 = cruzeta). dirs: para onde sai cada braço.
  // quinas: { id do tubo: [vértices em cima da conexão] }, que não fazem curva (quem vira ali é a peça)
  function conexoes(tubos, tol) {
    tol = tol || 0.03; const tes = [], quinas = {}, uni = (A, B) => { const L = dist(A, B) || 1; return [(B[0] - A[0]) / L, (B[1] - A[1]) / L]; };
    const ts = (tubos || []).filter(t => t.pts.length > 1);
    for (const t0 of ts) for (const p of [t0.pts[0], t0.pts[t0.pts.length - 1]]) {
      if (tes.some(k => dist(k.p, p) < tol)) continue;
      const dirs = [], qs = [], poe = d => { if (!dirs.some(e => e[0] * d[0] + e[1] * d[1] > 0.97)) dirs.push(d); };
      for (const t of ts) { const P = t.pts, v = P.findIndex(q => dist(q, p) < tol);
        if (v >= 0) { if (v > 0) poe(uni(P[v], P[v - 1])); if (v + 1 < P.length) poe(uni(P[v], P[v + 1])); if (v > 0 && v + 1 < P.length) qs.push([t.id, v]); continue; }
        for (let i = 1; i < P.length; i++) if (distSeg(p, P[i - 1], P[i]) < tol) { const u = uni(P[i - 1], P[i]); poe(u); poe([-u[0], -u[1]]); break; } }
      if (dirs.length < 3) continue;
      tes.push({ p: p.slice(), dirs }); for (const [id, v] of qs) (quinas[id] || (quinas[id] = [])).push(v);
    }
    return { tes, quinas };
  }
  function curvar(pts, r, n, rs) {
    n = n || 10; if (pts.length < 3) return pts.map(p => p.slice());
    const cs = new Map(tangentes(pts, r, rs).map(k => [k.i, k])), o = [pts[0].slice()];
    for (let i = 1; i + 1 < pts.length; i++) { const k = cs.get(i); if (!k) { o.push(pts[i].slice()); continue; }
      const a1 = Math.atan2(k.T1[1] - k.c[1], k.T1[0] - k.c[0]);
      for (let j = 0; j <= n; j++) { const a = a1 + k.sg * k.th * j / n; o.push([r4(k.c[0] + k.rr * Math.cos(a)), r4(k.c[1] + k.rr * Math.sin(a))]); } }
    o.push(pts[pts.length - 1].slice()); return o;
  }

  /* ---------------- comandos (mudam d; devolvem true se mudou) ---------------- */
  function linha(d, a, b, cat) { if (dist(a, b) < 1e-4) return null; const l = { id: novoId('l'), cat: cat || 'parede', a: [r4(a[0]), r4(a[1])], b: [r4(b[0]), r4(b[1])] }; d.linhas.push(l); return l; }
  // aparar: tira o trecho da linha clicado, entre os cruzamentos vizinhos com outras linhas (sem cruzamento: a linha toda)
  function aparar(d, id, p) {
    const i = d.linhas.findIndex(l => l.id === id); if (i < 0) return false; const L = d.linhas[i], tc = projetar(p, L.a, L.b).t;
    const ts = d.linhas.filter(o => o !== L).map(o => cruza(L.a, L.b, o.a, o.b)).filter(c => c && c.t > 1e-6 && c.t < 1 - 1e-6 && c.u >= -1e-6 && c.u <= 1 + 1e-6).map(c => c.t);
    const t0 = Math.max(0, ...ts.filter(t => t < tc)), t1 = Math.min(1, ...ts.filter(t => t > tc));
    const P = t => [r4(L.a[0] + (L.b[0] - L.a[0]) * t), r4(L.a[1] + (L.b[1] - L.a[1]) * t)];
    const novas = []; if (t0 > 1e-6) novas.push(Object.assign({}, L, { id: novoId('l'), a: L.a.slice(), b: P(t0) })); if (t1 < 1 - 1e-6) novas.push(Object.assign({}, L, { id: novoId('l'), a: P(t1), b: L.b.slice() }));
    if (novas.length === 1) novas[0].id = L.id;   // só encurtou: continua a mesma linha (a parede de divisa acompanha no vizinho)
    d.linhas.splice(i, 1, ...novas); return true;
  }
  // estender: a ponta mais perto do clique vai até a primeira linha que encontrar (até 20 m)
  function estender(d, id, p) {
    const L = d.linhas.find(l => l.id === id); if (!L) return false; const pontaB = dist(p, L.b) < dist(p, L.a), len = dist(L.a, L.b) || 1;
    let melhor = null;
    for (const o of d.linhas) { if (o === L) continue; const c = cruza(L.a, L.b, o.a, o.b); if (!c || c.u < -1e-6 || c.u > 1 + 1e-6) continue;
      const alem = pontaB ? (c.t - 1) * len : -c.t * len; if (alem > 1e-4 && alem < 20 && (!melhor || alem < melhor.alem)) melhor = { alem, p: c.p }; }
    if (!melhor) return false; L[pontaB ? 'b' : 'a'] = [r4(melhor.p[0]), r4(melhor.p[1])]; L.livre = 1; return true;
  }
  // comprimento (cm), mantendo a ponta "a" no lugar
  function comprimento(d, id, cm) { const L = d.linhas.find(l => l.id === id); if (!L || !(cm > 0)) return false; const len = dist(L.a, L.b) || 1, k = cm / 100 / len;
    L.b = [r4(L.a[0] + (L.b[0] - L.a[0]) * k), r4(L.a[1] + (L.b[1] - L.a[1]) * k)]; L.livre = 1; return true; }
  // mover (ou copiar) o que está selecionado: ids de linhas, peças e textos
  function mover(d, ids, dx, dy, copiar) {
    const sel = new Set(ids), mv = v => [r4(v[0] + dx), r4(v[1] + dy)], novos = [];
    for (const l of d.linhas.slice()) if (sel.has(l.id)) { const n = copiar ? Object.assign({}, l, { id: novoId('l') }) : l; n.a = mv(l.a); n.b = mv(l.b); n.livre = 1; if (copiar) { d.linhas.push(n); novos.push(n.id); } }
    for (const p of d.pecas.slice()) if (sel.has(p.id)) { const n = copiar ? { id: novoId('p'), fam: p.fam } : p; n.c = mv(p.c); n.linhas = p.linhas.map(q => q.map(mv)); if (copiar) { d.pecas.push(n); novos.push(n.id); } }
    for (const t of d.textos.slice()) if (sel.has(t.id)) { const n = copiar ? Object.assign({}, t, { id: novoId('t') }) : t; [n.x, n.y] = mv([t.x, t.y]); if (copiar) { d.textos.push(n); novos.push(n.id); } }
    for (const c of (d.cheios || []).slice()) if (sel.has(c.id)) { const n = copiar ? { id: novoId('c') } : c; n.pts = c.pts.map(mv); if (copiar) { d.cheios.push(n); novos.push(n.id); } }
    return novos;
  }
  function apagar(d, ids) { const s = new Set(ids); const n0 = d.linhas.length + d.pecas.length + d.textos.length + (d.cheios || []).length;
    d.linhas = d.linhas.filter(l => !s.has(l.id)); d.pecas = d.pecas.filter(p => !s.has(p.id)); d.textos = d.textos.filter(t => !s.has(t.id)); d.cheios = (d.cheios || []).filter(c => !s.has(c.id));
    return n0 !== d.linhas.length + d.pecas.length + d.textos.length + d.cheios.length; }
  // o que está perto do ponto (para selecionar): linha, peça (pelas suas linhas), texto ou pilar cheio
  // fora(l): a linha não aparece no ponto (fora do contorno, desenhada clara); perde o empate para a que aparece
  function achar(d, p, tol, fora) {
    let melhor = null; const ve = (id, dd, k) => { if (dd < tol && (!melhor || dd < melhor.dd)) melhor = { id, dd, k }; };
    for (const l of d.linhas) { const dd = distSeg(p, l.a, l.b); ve(l.id, dd < tol && fora && fora(l) ? dd + tol * 0.5 : dd, 'linha'); }
    for (const q of d.pecas) for (const ln of q.linhas) for (let i = 0; i + 1 < ln.length; i++) ve(q.id, distSeg(p, ln[i], ln[i + 1]) + tol * 0.3, 'peca');
    for (const t of d.textos) ve(t.id, dist(p, [t.x, t.y]) + tol * 0.2, 'texto');
    return melhor;
  }
  // tudo o que toca a janela [x0,y0,x1,y1]
  function naJanela(d, j) {
    const den = (x, y) => x >= j[0] && x <= j[2] && y >= j[1] && y <= j[3];
    const corta = (a, b) => den(...a) || den(...b) || [[[j[0], j[1]], [j[2], j[1]]], [[j[2], j[1]], [j[2], j[3]]], [[j[2], j[3]], [j[0], j[3]]], [[j[0], j[3]], [j[0], j[1]]]].some(([c, e]) => { const r = cruza(a, b, c, e); return r && r.t >= 0 && r.t <= 1 && r.u >= 0 && r.u <= 1; });
    return [...d.linhas.filter(l => corta(l.a, l.b)).map(l => l.id), ...d.pecas.filter(q => q.linhas.some(ln => ln.some((v, i) => i && corta(ln[i - 1], v)))).map(q => q.id),
      ...d.textos.filter(t => den(t.x, t.y)).map(t => t.id), ...(d.cheios || []).filter(c => c.pts.some(v => den(...v))).map(c => c.id)];
  }

  /* ---------------- parede de divisa: um desenho em cada final ----------------
     o que mudou num final (retrato antes, de retratar) vai para a mesma face no desenho do vizinho. Vale para linha movida ou de ponta
     ajustada; apagar não passa (a parede do vizinho não pode sumir). Linha que o vizinho já ajustou à mão fica como está e conta em "conflitos". */
  const retratar = d => ({ ger: d.ger, l: new Map(d.linhas.map(l => [l.id, { a: l.a.slice(), b: l.b.slice() }])), c: new Map((d.cheios || []).map(c => [c.id, c.pts.map(v => v.slice())])) });
  function refletir(antes, d, viz) {
    let n = 0, conflitos = 0; const T = 0.005, junto = (p, q) => dist(p, q) < T;
    for (const l of d.linhas) { const o = antes.l.get(l.id); if (!o || (l.cat !== 'parede' && l.cat !== 'pilar') || (dist(o.a, l.a) < 5e-4 && dist(o.b, l.b) < 5e-4)) continue;
      const L = dist(o.a, o.b); if (L < 0.01) continue; const u = [(o.b[0] - o.a[0]) / L, (o.b[1] - o.a[1]) / L], va = [l.a[0] - o.a[0], l.a[1] - o.a[1]], vb = [l.b[0] - o.b[0], l.b[1] - o.b[1]];
      const k = Math.hypot(va[0] - vb[0], va[1] - vb[1]) < T ? va[1] * u[0] - va[0] * u[1] : 0, lado = [-u[1] * k, u[0] * k]; if (Math.abs(k) > 0.5) continue;   // k: quanto a face andou para o lado (mais de 50 cm é outra parede)
      for (const m of viz.linhas) { if (m.cat !== l.cat) continue; const pa = projetar(m.a, o.a, o.b), pb = projetar(m.b, o.a, o.b); if (dist(pa.p, m.a) > 0.003 || dist(pb.p, m.b) > 0.003) continue;
        const t0 = Math.min(pa.t, pb.t), t1 = Math.max(pa.t, pb.t); if (Math.min(1, t1) - Math.max(0, t0) < 0.6 * (t1 - t0)) continue;   // é a mesma face (e não a fachada, que só encosta aqui)
        const vai = p => junto(p, o.a) ? l.a.slice() : junto(p, o.b) ? l.b.slice() : [r4(p[0] + lado[0]), r4(p[1] + lado[1])], a = vai(m.a), b = vai(m.b); if (dist(a, m.a) < 5e-4 && dist(b, m.b) < 5e-4) continue;
        if (m.livre) { conflitos++; continue; } m.a = a; m.b = b; m.viz = 1; n++; } }
    for (const c of d.cheios || []) { const o = antes.c.get(c.id); if (!o || o.length !== c.pts.length || o.every((v, i) => dist(v, c.pts[i]) < 5e-4)) continue;
      const m = (viz.cheios || []).find(m => m.pts.length === o.length && m.pts.every((v, i) => dist(v, o[i]) < T)); if (m) { m.pts = c.pts.map(v => v.slice()); n++; } }
    return { n, conflitos };
  }

  /* ---------------- ajuste de um pavimento só ----------------
     o desenho do final vale para todos os pavimentos; um pavimento guarda só o que difere: { tira: [ids], poe: { linhas, cheios, pecas, textos } } */
  const PARTES = ['linhas', 'cheios', 'pecas', 'textos'], copia = v => JSON.parse(JSON.stringify(v));
  function comAjuste(d, dif) { const o = copia(d); if (!dif) return o; const fora = new Set(dif.tira); for (const k of PARTES) o[k] = (o[k] || []).filter(x => !fora.has(x.id)).concat(copia(dif.poe[k] || [])); return o; }
  function ajusteDe(d, novo) { const tira = [], poe = {}; for (const k of PARTES) { const a = new Map((d[k] || []).map(x => [x.id, JSON.stringify(x)])), b = new Set();
      for (const x of novo[k] || []) { b.add(x.id); if (a.get(x.id) === JSON.stringify(x)) continue; (poe[k] || (poe[k] = [])).push(copia(x)); if (a.has(x.id)) tira.push(x.id); } for (const id of a.keys()) if (!b.has(id)) tira.push(id); }
    return tira.length || Object.keys(poe).length ? { tira, poe } : null; }
  /* pilares do pavimento no desenho: lista = [{ de: [x0,y0,x1,y1] | null, para }] (AB2Disc.pilaresPorPav); pedaco(pts) corta no contorno.
     Pilar que alguém já tirou ou mudou de lugar no desenho fica como está. */
  function trocarPilares(d, lista, pedaco) { const o = copia(d); o.cheios = o.cheios || [];
    (lista || []).forEach(({ de, para }, i) => { if (de) { const dentroDe = v => v[0] > de[0] - 0.03 && v[0] < de[2] + 0.03 && v[1] > de[1] - 0.03 && v[1] < de[3] + 0.03, sai = o.cheios.filter(c => c.pts.every(dentroDe)); if (!sai.length) return;
        o.cheios = o.cheios.filter(c => !sai.includes(c)); const naBorda = v => sai.some(c => c.pts.some((p, j) => j && distSeg(v, c.pts[j - 1], p) < 0.006)); o.linhas = o.linhas.filter(l => !(l.cat === 'pilar' && !l.livre && naBorda(l.a) && naBorda(l.b))); }
      const q = para && pedaco([[para[0], para[1]], [para[2], para[1]], [para[2], para[3]], [para[0], para[3]], [para[0], para[1]]]); if (!q) return;
      o.cheios.push({ id: 'pv' + i, pts: q }); for (let j = 1; j < q.length; j++) if (dist(q[j - 1], q[j]) > 1e-4) o.linhas.push({ id: 'pv' + i + '_' + j, cat: 'pilar', a: q[j - 1].slice(), b: q[j].slice() }); });
    return o; }

  root.AB2Editor = { retratar, refletir, comAjuste, ajusteDe, trocarPilares, curvar, tangentes, conexoes, juntarSobrepostas, congelar, paraRecorte, recortarDesenho, limparContorno, incorporar, encaixe, pontoDigitado, orto, linha, aparar, estender, comprimento, mover, apagar, achar, naJanela, cruza, dist, distSeg };
})(typeof window !== 'undefined' ? window : globalThis);
