/* As-built 2 · cotas dos cômodos.
   Cada final (o apartamento-tipo) tem as suas cotas: dois pontos (as faces das paredes) e o afastamento da linha de cota.
   O valor de projeto é a distância entre os pontos. Cada apartamento real (401, 501…) guarda só a medida feita em campo;
   o desenho fica sempre na medida de projeto, só o número muda (e sai em vermelho, com o de projeto ao lado).
   propor(): para cada cômodo do final, todas as medidas diferentes de face a face (nas direções das paredes) e cada trecho de
   parede de canto a canto (shaft, recuo, o pano entre os dois), com o nome do pedaço em que caem. Metros, como o resto. */
(function (root) {
  'use strict';
  const r4 = v => Math.round(v * 1e4) / 1e4;
  let seq = 0; const novoId = () => 'c' + Date.now().toString(36) + (seq++).toString(36);

  // distância do ponto p, na direção u, até o primeiro segmento [x0,y0,x1,y1]
  function raio(p, u, segs) {
    let best = Infinity;
    for (const s of segs) { const ex = s[2] - s[0], ey = s[3] - s[1], den = u[0] * ey - u[1] * ex; if (Math.abs(den) < 1e-12) continue;
      const t = ((s[0] - p[0]) * ey - (s[1] - p[1]) * ex) / den, w = ((s[0] - p[0]) * u[1] - (s[1] - p[1]) * u[0]) / den;
      if (t > 1e-4 && w >= -1e-6 && w <= 1 + 1e-6 && t < best) best = t; }
    return best;
  }
  // direção principal das paredes perto do cômodo (ângulo módulo 90°, ponderado pelo comprimento)
  function direcao(segs, bb) {
    const bins = new Float64Array(90);
    for (const s of segs) { const mx = (s[0] + s[2]) / 2, my = (s[1] + s[3]) / 2; if (mx < bb[0] - 0.3 || mx > bb[2] + 0.3 || my < bb[1] - 0.3 || my > bb[3] + 0.3) continue;
      let a = Math.atan2(s[3] - s[1], s[2] - s[0]) * 180 / Math.PI; a = ((a % 90) + 90) % 90; bins[Math.round(a) % 90] += Math.hypot(s[2] - s[0], s[3] - s[1]); }
    let m = 0; for (let i = 1; i < 90; i++) if (bins[i] > bins[m]) m = i;
    const a = m * Math.PI / 180; return [Math.cos(a), Math.sin(a)];
  }
  /* vão da porta pelo arco de giro: o centro do arco é a dobradiça; as linhas dobradiça → pontas do arco são o vão (a soleira) e a
     folha aberta. Devolve as duas [[x0,y0,x1,y1], …] ou null. */
  function vaoDaPorta(pts, segs) {
    if (pts.length < 5) return null; const [a, m, c] = [pts[0], pts[pts.length >> 1], pts[pts.length - 1]];
    const d = 2 * (a[0] * (m[1] - c[1]) + m[0] * (c[1] - a[1]) + c[0] * (a[1] - m[1])); if (Math.abs(d) < 1e-9) return null;
    const q = v => v[0] * v[0] + v[1] * v[1], h = [(q(a) * (m[1] - c[1]) + q(m) * (c[1] - a[1]) + q(c) * (a[1] - m[1])) / d, (q(a) * (c[0] - m[0]) + q(m) * (a[0] - c[0]) + q(c) * (m[0] - a[0])) / d];
    const r = Math.hypot(a[0] - h[0], a[1] - h[1]); if (r < 0.4 || r > 1.4) return null;   // folha de 40 a 140 cm
    return [[h[0], h[1], a[0], a[1]], [h[0], h[1], c[0], c[1]]];   // as duas: qual é o vão e qual é a folha não importa, nenhuma pode ser cruzada
  }
  const cruza = (p, q, s) => { const d1 = (s[2] - s[0]) * (p[1] - s[1]) - (s[3] - s[1]) * (p[0] - s[0]), d2 = (s[2] - s[0]) * (q[1] - s[1]) - (s[3] - s[1]) * (q[0] - s[0]),
    d3 = (q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]), d4 = (q[0] - p[0]) * (s[3] - p[1]) - (q[1] - p[1]) * (s[2] - p[0]); return d1 * d2 < 0 && d3 * d4 < 0; };
  /* trechos de parede do cômodo l, de canto a canto. O canto é outra parede ou o fim da própria face; degrau de até 4 cm (pilar
     rente à parede) não conta. Porta ou janela no meio da parede não é canto: o trecho segue até o fim da parede. n: normal para dentro. */
  function trechos(R, l, segs, vaos) {
    const out = [], mais = (p, u, t) => [p[0] + u[0] * t, p[1] + u[1] * t];
    for (const s of segs) { const L = Math.hypot(s[2] - s[0], s[3] - s[1]); if (L < 0.02) continue; const o = [s[0], s[1]], u = [(s[2] - s[0]) / L, (s[3] - s[1]) / L];
      for (const n of [[-u[1], u[0]], [u[1], -u[0]]]) {
        const visto = t => { const q = mais(mais(o, u, t), n, 0.15), c = R.cel(q[0], q[1]); return c >= 0 && R.lab[c] === l && raio(q, [-n[0], -n[1]], segs) > 0.13; };   // a face da frente (a chapa do shaft tem duas linhas)
        let t0 = Math.min(0.025, L / 2); while (t0 < L && !visto(t0)) t0 += 0.05; if (t0 >= L) continue;
        // as paredes em linha com esta, em metros ao longo de u
        const em = q => (q[0] - o[0]) * u[0] + (q[1] - o[1]) * u[1], fora = q => Math.abs((q[0] - o[0]) * n[0] + (q[1] - o[1]) * n[1]);
        const linha = segs.filter(k => fora([k[0], k[1]]) < 0.04 && fora([k[2], k[3]]) < 0.04).map(k => [em([k[0], k[1]]), em([k[2], k[3]])]);
        // uma ponta (d: 1 para a frente, -1 para trás): [posição, é canto que sai]; null se não acaba em parede
        const ponta = d => { const v = [u[0] * d, u[1] * d], ls = linha.map(([a, b]) => [Math.min(a * d, b * d), Math.max(a * d, b * d)]), r = h => raio(mais(mais(o, u, t0), n, h), v, segs), r6 = r(0.06), r10 = r(0.1);
          const parede = t0 * d + r6 + (Math.abs(r10 - r6) < 0.03 ? (r6 - r10) * 1.5 : 0);   // até a parede que fecha o canto (inclinada: acerta para o pé da face)
          let f = t0 * d; for (;;) { let k; while ((k = ls.find(([a, b]) => a < f + 0.02 && b > f + 1e-6))) f = k[1];
            if (f > parede - 0.03) return [parede, false];
            const c = mais(o, u, (f + 0.08) * d), A = mais(c, n, 0.02), B = mais(c, n, -0.35);   // logo depois da ponta: vão de porta ou janela?
            if (!vaos.some(e => { const le = Math.hypot(e[2] - e[0], e[3] - e[1]); return le > 0.3 && Math.abs((e[2] - e[0]) * u[1] - (e[3] - e[1]) * u[0]) < 0.3 * le && cruza(A, B, e); })) return [f, true];
            const prox = Math.min(...ls.map(k => k[0]).filter(a => a > f)); if (Math.min(prox, parede) > f + 3.5) return null; if (prox > parede) return [parede, false]; f = prox; } };
        const F = ponta(1), T = ponta(-1); if (!F || !T) continue; const a = -T[0], b = F[0];
        if (b - a < (F[1] && T[1] ? 0.26 : 0.12)) continue;   // topo de parede: é só a espessura
        if (!out.some(r => { const x = em(r.a), y = em(r.b); return Math.abs(r.u[0] * u[1] - r.u[1] * u[0]) < 0.02 && Math.abs(Math.min(x, y) - a) < 0.05 && Math.abs(Math.max(x, y) - b) < 0.05; })) out.push({ a: mais(o, u, a), b: mais(o, u, b), u, n, L: b - a });
      } }
    return out;
  }
  const distPS = (p, s) => { const dx = s[2] - s[0], dy = s[3] - s[1], t = Math.max(0, Math.min(1, ((p[0] - s[0]) * dx + (p[1] - s[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p[0] - s[0] - dx * t, p[1] - s[1] - dy * t); };
  /* esq: linhas de esquadria do final (trechos [x0,y0,x1,y1]); portas: as polilinhas dos arcos de giro; pecas: os móveis (dão nome ao
     cômodo sem nome no projeto). A cota termina em parede ou pilar; a única exceção é janela de FACHADA (do outro lado só há área
     externa): termina no caixilho. Nunca atravessa o vão de uma porta nem um cômodo com nome.
     ja: as cotas que o final já tem. A que mede a mesma coisa fica (com o id, que guarda as medidas feitas) e nenhuma é apagada. */
  function propor(R, P, segs, textos, dentro, esq, portas, pecas, ja) {
    // o número é escrito acima da linha: o centro e os cantos dele com a prancha em 1:50 (q: ponto da linha; sg: a linha)
    const pontosNum = (q, sg, ct) => { const L = Math.hypot(sg[2] - sg[0], sg[3] - sg[1]) || 1, k = sg[2] - sg[0] < -1e-9 || (Math.abs(sg[2] - sg[0]) < 1e-9 && sg[3] < sg[1]) ? -1 / L : 1 / L, u = [(sg[2] - sg[0]) * k, (sg[3] - sg[1]) * k], m = String(valor(ct).proj).length * 0.044;
      return [[0, 0.115], [-m, 0.06], [m, 0.06], [-m, 0.17], [m, 0.17]].map(([a, b]) => [q[0] + u[0] * a - u[1] * b, q[1] + u[1] * a + u[0] * b]); };
    ja = (ja || []).slice(); const meio = c => [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2], numero = c => { const { p1, p2 } = linha(c), t = c.t || 0.5; return [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t]; }, postas = ja.map(c => { const { p1, p2 } = linha(c), sg = [...p1, ...p2]; return [pontosNum(numero(c), sg, c)[0], sg]; });
    const igual = (c, n) => { const L = Math.hypot(n.b[0] - n.a[0], n.b[1] - n.a[1]), u = [(n.b[0] - n.a[0]) / L, (n.b[1] - n.a[1]) / L], ao = q => (q[0] - n.a[0]) * u[0] + (q[1] - n.a[1]) * u[1], lado = q => (q[1] - n.a[1]) * u[0] - (q[0] - n.a[0]) * u[1], x = ao(c.a), y = ao(c.b);
      return !c.disc && Math.abs(lado(c.a) - lado(c.b)) < 0.05 && Math.abs(Math.min(x, y)) < 0.05 && Math.abs(Math.max(x, y) - L) < 0.05 && !segs.some(s => cruza(meio(c), meio(n), s)); };
    esq = esq || []; const vaos = (portas || []).map(pts => vaoDaPorta(pts, segs)).filter(Boolean).flat(), ponto = c => { const x = c % R.W; return [R.x0 + (x + 0.5) * R.g, R.y0 + ((c - x) / R.W + 0.5) * R.g]; };
    const comodo = l => !R.regs[l].fora && !R.regs[l].fino && R.regs[l].area >= 1;
    if (!R.cels) { R.cels = new Map(); for (let c = 0; c < R.lab.length; c++) { const l = R.lab[c]; if (l >= 0 && comodo(l)) (R.cels.get(l) || R.cels.set(l, []).get(l)).push(c); } }   // uma vez por planta: os 12 finais usam a mesma grade
    // nome de cada pedaço: o texto pode cair em cima da porta (obstáculo da grade): vale o cômodo mais perto, primeiro os que não têm nome
    const nomes = new Map(), poe = (l, c, t) => (nomes.get(l) || nomes.set(l, []).get(l)).push([c, t.t.replace(/\s*\n\s*/g, ' ')]), soltos = [];
    for (const t of textos || []) { if (t.k !== 'nome') continue; const c = R.cel(t.x, t.y); if (c >= 0 && R.lab[c] >= 0) poe(R.lab[c], c, t); else soltos.push(t); }
    for (const t of soltos) { let best = null, bd = Infinity; for (const [l, cels] of R.cels) for (const c of cels) { const q = ponto(c), dd = Math.hypot(q[0] - t.x, q[1] - t.y) + (nomes.has(l) ? 0.8 : 0); if (dd < 0.8 && dd < bd) { bd = dd; best = [l, c]; } } if (best) poe(best[0], best[1], t); }
    for (const p of pecas || []) { const q = p.linhas.flat(), [x0, y0, x1, y1] = [Math.min(...q.map(v => v[0])), Math.min(...q.map(v => v[1])), Math.max(...q.map(v => v[0])), Math.max(...q.map(v => v[1]))], c = R.cel((x0 + x1) / 2, (y0 + y1) / 2), l = c < 0 ? -1 : R.lab[c], lado = [x1 - x0, y1 - y0].sort((a, b) => a - b);
      const t = /vaso/i.test(p.fam) ? 'BANHO' : lado[0] > 1.2 && lado[0] < 2.1 && lado[1] > 1.8 && lado[1] < 2.3 ? 'DORMITÓRIO' : ''; if (t && l >= 0 && !nomes.has(l)) poe(l, c, { t }); }
    const comNome = new Set(nomes.keys()), cotas = [];
    for (const [l, cels] of R.cels) {
      if (cels.filter((c, i) => i % 7 === 0 && dentro(...ponto(c), P)).length < 0.6 * cels.length / 7) continue;
      // ponto mais longe da borda do cômodo (camadas de fora para dentro) e o pedaço de cada célula: o nome mais perto, andando por dentro
      const dist = new Map(), fila = [], viz = c => [c - 1, c + 1, c - R.W, c + R.W];
      for (const c of cels) { const x = c % R.W; if (x === 0 || x === R.W - 1 || viz(c).some(v => R.lab[v] !== l)) { dist.set(c, 0); fila.push(c); } }
      for (let h = 0; h < fila.length; h++) { const c = fila[h]; for (const v of viz(c)) if (R.lab[v] === l && !dist.has(v)) { dist.set(v, dist.get(c) + 1); fila.push(v); } }
      const pedaco = new Map(), f2 = (nomes.get(l) || []).map(([c, t]) => (pedaco.set(c, t), c));
      for (let h = 0; h < f2.length; h++) for (const v of viz(f2[h])) if (R.lab[v] === l && !pedaco.has(v)) { pedaco.set(v, pedaco.get(f2[h])); f2.push(v); }
      const ambEm = q => { let best = '', bd = 1; for (let y = -12; y <= 12; y++) for (let x = -12; x <= 12; x++) { const c = R.cel(q[0] + x * R.g, q[1] + y * R.g), dd = Math.hypot(x, y) * R.g; if (c >= 0 && dd < bd && pedaco.has(c)) { bd = dd; best = pedaco.get(c); } } return best || (nomes.get(l) || [[0, '']])[0][1]; };
      // a medida não pode atravessar uma porta para o cômodo vizinho: entrar mais de 25 cm em outro cômodo reprova. Regiões pequenas e sem nome (o chuveiro atrás
      // do vidro do box, um pedacinho dentro da caixa de uma porta) não contam
      const dentroDoComodo = (p, u, t) => { let fora = 0; for (let s = R.g; s < t - R.g; s += R.g / 2) { const c = R.cel(p[0] + u[0] * s, p[1] + u[1] * s); if (c < 0) return false; const ll = R.lab[c]; if (ll >= 0 && ll !== l && !R.regs[ll].fino && (comNome.has(ll) || R.regs[ll].area > 1.5) && (fora += R.g / 2) > 0.25) return false; } return true; };
      const xs = cels.map(c => ponto(c)[0]), ys = cels.map(c => ponto(c)[1]), centro = [xs.reduce((a, b) => a + b) / xs.length, ys.reduce((a, b) => a + b) / ys.length];
      const d = direcao(segs, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]), n = [-d[1], d[0]];
      // cada cota vai para o lugar mais livre entre as opções [cota, custo]: número longe (50 cm) dos outros números e dos nomes, fora da parede, e nenhuma linha sobre número
      const nums = (textos || []).filter(t => t.k === 'nome' && Math.abs(t.x - centro[0]) < 12 && Math.abs(t.y - centro[1]) < 12).flatMap(t => { const m = Math.max(...t.t.split('\n').map(x => x.length)) * (t.h || 0.1) * 0.35; return [[t.x - m, t.y], [t.x, t.y], [t.x + m, t.y]]; }).concat(postas.map(k => k[0])), linhas = postas.map(k => k[1]), dessa = [];
      const entra = (ct, tipo) => { const q = numero(ct); ct.amb = ambEm(q); dessa.push({ ct, tipo, ang: Math.atan2(q[0] - centro[0], q[1] - centro[1]) }); };
      const por = (ops, tipo) => { let best = null, bn = -Infinity; const k = ja.findIndex(c => igual(c, ops[0][0])); if (k >= 0) return entra(ja.splice(k, 1)[0], tipo);
        for (const [ct, custo] of ops) { const { p1, p2 } = linha(ct), sg = [...p1, ...p2], mk = k => [(k[0] + k[2]) / 2, (k[1] + k[3]) / 2];
          const coladas = Math.max(0, ...linhas.filter(e => Math.abs((e[2] - e[0]) * (sg[3] - sg[1]) - (e[3] - e[1]) * (sg[2] - sg[0])) < 0.02).map(e => 0.15 - Math.min(distPS(mk(e), sg), distPS(mk(sg), e)))) * 8;   // linha paralela a menos de 15 cm de outra
          for (const t of [0.5, 0.35, 0.65, 0.2, 0.8]) { const q = [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t];
            const z = pontosNum(q, sg, ct), naParede = z.filter(e => { const c = R.cel(e[0], e[1]); return c < 0 || R.lab[c] !== l; }).length;
            const v = Math.min(0.5, ...nums.map(e => Math.hypot(e[0] - z[0][0], e[1] - z[0][1]))) * 2 + Math.min(0.2, ...linhas.map(e => distPS(q, e)), ...nums.map(e => distPS(e, sg))) * 3 - custo - Math.abs(t - 0.5) * 0.3 - coladas - naParede * 0.12;
            if (v > bn) { bn = v; best = [ct, t, sg, z[0]]; } } }
        const [ct, t, sg, z] = best; if (t !== 0.5) ct.t = t; entra(ct, tipo); nums.push(z); linhas.push(sg); };
      // janela de fachada: saindo do cômodo por uma esquadria (obstáculo da grade) e, logo depois, só área externa: para no caixilho
      const fachada = (p, u, tMax) => { let saiu = false;
        for (let t = R.g; t < Math.min(tMax, 30); t += R.g / 2) { const c = R.cel(p[0] + u[0] * t, p[1] + u[1] * t); if (c < 0) return null; const ll = R.lab[c]; if (ll === l) { saiu = false; continue; } if (ll >= 0) return null;
          if (saiu) continue; saiu = true; let ext = false;
          for (let s2 = t; s2 < t + 1.5; s2 += R.g / 2) { const c2 = R.cel(p[0] + u[0] * s2, p[1] + u[1] * s2); if (c2 < 0) { ext = true; break; } const l2 = R.lab[c2]; if (l2 >= 0) { ext = R.regs[l2].fora; break; } }
          if (!ext) return null; const q = [p[0] + u[0] * (t - R.g), p[1] + u[1] * (t - R.g)], e = raio(q, u, esq); return e < R.g * 4 ? t - R.g + e : null; }   // sem caixilho ali é parede (com pilar dentro)
        return null; };
      const lado = (p, u) => { const a = raio(p, u, segs), f = fachada(p, u, a); return f != null && f < a ? f : a; };
      const medir = (p, u) => { const m = [-u[0], -u[1]], a1 = lado(p, u), a2 = lado(p, m); if (!isFinite(a1) || !isFinite(a2)) return null;
        const A = [p[0] - u[0] * a2, p[1] - u[1] * a2], Bq = [p[0] + u[0] * a1, p[1] + u[1] * a1];
        if (vaos.some(s => cruza(A, Bq, s))) return null;   // atravessa o vão (ou a folha) de uma porta: não é medida deste cômodo
        const ok = a1 + a2 <= 30 && a1 + a2 >= 0.5 && dentroDoComodo(p, u, a1) && dentroDoComodo(p, m, a2);
        return ok ? { p, a1, a2, L: a1 + a2 } : null; };
      const atras = t => vaos.some(v => { const m = [(v[0] + v[2]) / 2 - t.a[0], (v[1] + v[3]) / 2 - t.a[1]], x = m[0] * t.u[0] + m[1] * t.u[1], y = m[0] * t.n[0] + m[1] * t.n[1], dx = v[2] - v[0], dy = v[3] - v[1];
        return y > 0.03 && y < 0.45 && x > 0 && x < t.L && Math.abs(dx * t.n[0] + dy * t.n[1]) < 0.3 * Math.hypot(dx, dy); });   // folha aberta rente à parede: o trecho fica atrás da porta
      const faces = trechos(R, l, segs, [...vaos, ...esq]).filter(t => !atras(t)), deParede = [];
      /* varredura: em cada direção u, uma medida a cada 5 cm ao longo do cômodo (pelo ponto mais de dentro daquela faixa).
         Posições seguidas com a mesma medida e a mesma parede de partida formam uma faixa (a cozinha, o estar…); cada faixa
         de 30 cm ou mais vira uma cota. */
      for (const u of [d, n]) {
        const w = [-u[1], u[0]], bucket = new Map();
        for (const c of cels) { const q = ponto(c), b = Math.round((q[0] * w[0] + q[1] * w[1]) / R.g); (bucket.get(b) || bucket.set(b, []).get(b)).push({ c, su: q[0] * u[0] + q[1] * u[1], dd: dist.get(c) || 0 }); }
        // cada faixa de 5 cm se divide nos trechos entre paredes (a cozinha e o estar, um atrás do outro): mede cada trecho pelo seu ponto mais de dentro
        const porB = new Map();
        for (const [b, cs] of bucket) { cs.sort((x, y) => x.su - y.su); let run = [cs[0]];
          const fecha = () => { if (run.length * R.g >= 0.3) { const sd = run.reduce((m, x) => x.dd > m.dd ? x : m); const r = medir(ponto(sd.c), u); if (r) (porB.get(b) || porB.set(b, []).get(b)).push(Object.assign(r, { b, ini: (r.p[0] - u[0] * r.a2) * u[0] + (r.p[1] - u[1] * r.a2) * u[1] })); } };
          for (let q = 1; q < cs.length; q++) { if (cs[q].su - cs[q - 1].su > R.g * 1.5) { fecha(); run = []; } run.push(cs[q]); } fecha(); }
        const faixas = [];
        for (const b of [...porB.keys()].sort((x, y) => x - y)) for (const r of porB.get(b)) {
          const f = faixas.find(f => f.fim === b - 1 && Math.abs(r.L - f.L) < 0.025 && Math.abs(r.ini - f.ini) < 0.025);
          if (f) { f.itens.push(r); f.fim = b; } else if (!faixas.some(f => f.fim === b && Math.abs(r.L - f.L) < 0.025 && Math.abs(r.ini - f.ini) < 0.025)) faixas.push({ L: r.L, ini: r.ini, fim: b, itens: [r] }); }
        faixas.sort((a, b) => b.itens.length - a.itens.length);
        let boas = faixas.filter(f => f.itens.length * R.g >= 0.3);
        // nenhuma faixa larga (a porta ocupa quase toda a parede, como no banho do studio): vale a melhor que tenha 10 cm, para o cômodo não ficar sem a medida
        if (!boas.length) boas = faixas.filter(f => f.itens.length * R.g >= 0.1).slice(0, 1);
        // parede inclinada (cada posição dá uma medida): valem os trechos das duas pontas, que têm lugar certo para medir
        if (faces.some(t => Math.abs(t.u[0] * u[0] + t.u[1] * u[1]) > 0.99 && t.L > 1)) boas = boas.filter(f => { const r = f.itens[f.itens.length >> 1], [a, b] = [0.02, -0.02].map(k => medir([r.p[0] + w[0] * k, r.p[1] + w[1] * k], u)); return !a || !b || Math.abs(a.L - b.L) < 0.004; });
        const esc = [];
        for (const f of boas) if (!esc.some(e => Math.abs(e.ini - f.ini) < 0.05 && Math.abs(e.ini + e.L - f.ini - f.L) < 0.05)) { esc.push(f); deParede.push([u, f]); }
        // o trecho igual a uma medida de parede a parede não se repete
        for (const e of esc) for (let q = faces.length - 1; q >= 0; q--) { const t = faces[q], [x, y] = [t.a[0] * u[0] + t.a[1] * u[1], t.b[0] * u[0] + t.b[1] * u[1]]; if (Math.abs(t.u[0] * u[0] + t.u[1] * u[1]) > 0.999 && Math.abs(Math.min(x, y) - e.ini) < 0.05 && Math.abs(Math.max(x, y) - e.ini - e.L) < 0.05) faces.splice(q, 1); }
      }
      // primeiro quem tem menos lugar para o número (trecho curto, faixa estreita). O trecho sai com a linha ao lado da parede, sem cruzar outra parede nem ficar atrás de porta
      const barra = vaos.map(([x0, y0, x1, y1]) => { const L = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / L * 0.15, uy = (y1 - y0) / L * 0.15; return [x0 - ux, y0 - uy, x1 + ux, y1 + uy]; });   // o vão e a folha com 15 cm a mais: rente à dobradiça ainda é a porta
      const livre = ct => { const { p1, p2 } = linha(ct), f = e => [p1[0] + (p2[0] - p1[0]) * e, p1[1] + (p2[1] - p1[1]) * e]; return !segs.some(s => cruza(f(0.03), f(0.97), s)) && !barra.some(s => cruza(p1, p2, s) || cruza(ct.a, p1, s) || cruza(ct.b, p2, s)); };
      const por1 = faces.map(t => { const sinal = -t.u[1] * t.n[0] + t.u[0] * t.n[1] > 0 ? 1 : -1; return [0.2 + t.L * 0.2, [0.2, 0.12, 0.3, 0.45].map(o => [nova(t.a, t.b, o * sinal), o]).filter(([ct]) => livre(ct)), 1]; });
      const por0 = deParede.map(([u, f]) => [f.itens.length * R.g, f.itens.map((r, k) => [nova([r.p[0] - u[0] * r.a2, r.p[1] - u[1] * r.a2], [r.p[0] + u[0] * r.a1, r.p[1] + u[1] * r.a1], 0), Math.abs(k - (f.itens.length >> 1)) * R.g * 0.1]), 0]).map(([l, ops, t]) => { const longe = ops.filter(([ct]) => !barra.some(s => cruza(ct.a, ct.b, s))); return [l, longe.length ? longe : ops, t]; });
      for (const [, ops, tipo] of por1.concat(por0).sort((a, b) => a[0] - b[0])) if (ops.length) por(ops, tipo);
      // na ordem de medir: pedaço por pedaço, primeiro as de parede a parede, depois os trechos em volta do cômodo
      const ordem = [...new Set(dessa.map(q => q.ct.amb))]; cotas.push(...dessa.sort((a, b) => ordem.indexOf(a.ct.amb) - ordem.indexOf(b.ct.amb) || a.tipo - b.tipo || (a.tipo ? a.ang - b.ang : 0)).map(q => q.ct));
    }
    return cotas.concat(ja);
  }
  const nova = (a, b, off, amb) => ({ id: novoId(), a: [r4(a[0]), r4(a[1])], b: [r4(b[0]), r4(b[1])], off: r4(off || 0), amb: amb || '' });
  // afastamento da linha de cota até o ponto p (com sinal, na normal da cota)
  const afastamento = (c, p) => { const dx = c.b[0] - c.a[0], dy = c.b[1] - c.a[1], L = Math.hypot(dx, dy) || 1; return r4(((p[0] - c.a[0]) * -dy + (p[1] - c.a[1]) * dx) / L); };
  // pontos da linha de cota (deslocada) e a normal
  function linha(c) { const dx = c.b[0] - c.a[0], dy = c.b[1] - c.a[1], L = Math.hypot(dx, dy) || 1, n = [-dy / L, dx / L], o = c.off || 0;
    return { p1: [c.a[0] + n[0] * o, c.a[1] + n[1] * o], p2: [c.b[0] + n[0] * o, c.b[1] + n[1] * o], n, L }; }
  // valor de projeto (cm), medida do apartamento e o texto da cota
  function valor(c, uni) {
    const proj = Math.round(Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]) * 100), m = uni && uni.medidas ? uni.medidas[c.id] : undefined, real = m == null || m === '' ? null : +m;
    const mudou = real != null && Math.abs(real - proj) >= 0.5;
    return { proj, real, mudou, txt: real == null ? String(proj) : (fmt(real) + (mudou ? ' (proj. ' + proj + ')' : '')) };
  }
  const fmt = v => (Math.round(v * 10) / 10).toString().replace('.', ',');
  // cota no papel (API do jsPDF): linha, traços a 45° nas pontas, chamadas até as faces, texto em cima, legível.
  // A prancha vai para o cliente: sai só o valor (o medido, ou o de projeto se não foi medido), sem destaque de diferença
  function desenharPdf(pdf, X, Y, c, uni, PT) {
    const { p1, p2 } = linha(c), v0 = valor(c, uni), v = { mudou: false, txt: v0.real == null ? String(v0.proj) : fmt(v0.real) }, x1 = X(p1[0]), y1 = Y(p1[1]), x2 = X(p2[0]), y2 = Y(p2[1]), L = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / L, uy = (y2 - y1) / L;
    const cor = v.mudou ? [200, 30, 30] : [25, 25, 25]; pdf.setDrawColor(...cor); pdf.setLineWidth(0.13); pdf.line(x1, y1, x2, y2);
    if (c.off) { pdf.setLineWidth(0.08); pdf.line(X(c.a[0]), Y(c.a[1]), x1, y1); pdf.line(X(c.b[0]), Y(c.b[1]), x2, y2); }
    pdf.setLineWidth(0.2); for (const [x, y] of [[x1, y1], [x2, y2]]) pdf.line(x - (ux - uy) * 0.8, y - (uy + ux) * 0.8, x + (ux - uy) * 0.8, y + (uy + ux) * 0.8);
    let ang = -Math.atan2(uy, ux) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang <= -90) ang += 180; const t = ang * Math.PI / 180;
    pdf.setFont('helvetica', v.mudou ? 'bold' : 'normal'); pdf.setFontSize(PT ? PT(2.2) : 9); pdf.setTextColor(...cor);
    const f = c.t || 0.5; pdf.text(v.txt, x1 + (x2 - x1) * f - Math.sin(t) * 1.2, y1 + (y2 - y1) * f - Math.cos(t) * 1.2, { align: 'center', angle: ang });
    return v;
  }

  /* ---------------- medidas de um apartamento ----------------
     u = { medidas: {cota: cm}, alturas: {ponto: cm}, ed: {disciplina: {mov, apag, novos}}, reg: {item: [quando, quem]}, em, por }
     item: 'm|<cota>', 'a|<ponto>' ou 'e|<disciplina>|<ponto>' (posição). reg guarda, por item, quando e quem mexeu, também no que
     foi apagado: sem isso a correção (ou a medida apagada) de uma pessoa era desfeita pela cópia antiga de outra. */
  function doItem(u, k) { const [g, a, b] = k.split('|'); if (g !== 'e') return ((g === 'm' ? u.medidas : u.alturas) || {})[a];
    const e = (u.ed || {})[a] || {}, v = { mov: (e.mov || {})[b], apag: (e.apag || {})[b], novo: (e.novos || []).find(q => q.id === b) }; return v.mov || v.apag || v.novo ? v : undefined; }
  function porItem(u, k, v) { const [g, a, b] = k.split('|');
    if (g !== 'e') { const n = g === 'm' ? 'medidas' : 'alturas', o = u[n] || (u[n] = {}); if (v == null) delete o[a]; else o[a] = v; return; }
    if (!v && !(u.ed || {})[a]) return; const e = (u.ed || (u.ed = {}))[a] || (u.ed[a] = {});
    e.mov = e.mov || {}; e.apag = e.apag || {}; e.novos = (e.novos || []).filter(q => q.id !== b); delete e.mov[b]; delete e.apag[b];
    if (v && v.mov) e.mov[b] = v.mov; if (v && v.apag) e.apag[b] = v.apag; if (v && v.novo) e.novos.push(v.novo); }
  const itens = u => [...new Set([...Object.keys(u.medidas || {}).map(i => 'm|' + i), ...Object.keys(u.alturas || {}).map(i => 'a|' + i),
    ...Object.entries(u.ed || {}).flatMap(([d, e]) => [...Object.keys(e.mov || {}), ...Object.keys(e.apag || {}), ...(e.novos || []).map(q => q.id)].map(i => 'e|' + d + '|' + i)), ...Object.keys(u.reg || {})])];
  // quem corrige depois de ver a medida do outro fica sempre mais novo, mesmo com o relógio do aparelho atrasado
  function gravar(u, k, v, quem) { const ant = u.reg && u.reg[k] ? Date.parse(u.reg[k][0]) : 0, em = new Date(Math.max(Date.now(), ant + 1)).toISOString();
    porItem(u, k, v); (u.reg || (u.reg = {}))[k] = [em, quem || '']; u.em = em; }
  // junta duas cópias do mesmo apartamento: em cada item vale o mais novo (sem hora própria, a do apartamento). Tanto faz a ordem
  function juntar(a, b) { const o = { medidas: {}, alturas: {} }, peso = (u, k) => { const v = doItem(u, k); return ((u.reg || {})[k] || [v === undefined ? '' : u.em || ''])[0] + ' ' + (JSON.stringify(v) || ''); };
    for (const k of new Set([...itens(a), ...itens(b)])) { const u = peso(a, k) > peso(b, k) ? a : b, v = doItem(u, k); if (v !== undefined) porItem(o, k, v); if ((u.reg || {})[k]) (o.reg || (o.reg = {}))[k] = u.reg[k]; }
    const m = (a.em || '') > (b.em || '') ? a : b; o.em = m.em || ''; o.por = m.por || ''; return o; }
  const mesmas = (a, b) => [...new Set([...itens(a), ...itens(b)])].every(k => JSON.stringify([doItem(a, k), (a.reg || {})[k]]) === JSON.stringify([doItem(b, k), (b.reg || {})[k]]));

  root.AB2Cotas = { propor, vaoDaPorta, nova, afastamento, linha, valor, desenharPdf, raio, fmt, gravar, juntar, mesmas };
})(typeof window !== 'undefined' ? window : globalThis);
