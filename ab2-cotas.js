/* As-built 2 · cotas dos cômodos.
   Cada final (o apartamento-tipo) tem as suas cotas: dois pontos (as faces das paredes) e o afastamento da linha de cota.
   O valor de projeto é a distância entre os pontos. Cada apartamento real (401, 501…) guarda só a medida feita em campo;
   o desenho fica sempre na medida de projeto, só o número muda (e sai em vermelho, com o de projeto ao lado).
   propor(): para cada cômodo do final, as duas medidas internas de face a face, passando pelo ponto mais longe das paredes,
   na direção das paredes do cômodo e na perpendicular. Metros, como o resto. */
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
  /* cotas propostas de um final. R: grade da base (AB2Base.raster); P: contorno; segs: paredes e pilares do desenho do final;
     textos: para o nome do cômodo. */
  function propor(R, P, segs, textos, dentro) {
    const conta = new Map();
    for (let c = 0; c < R.lab.length; c++) { const l = R.lab[c]; if (l < 0) continue; const k = conta.get(l) || conta.set(l, { n: 0, d: 0, cels: [] }).get(l); k.n++; k.cels.push(c);
      const x = c % R.W, y = (c - x) / R.W; if (dentro(R.x0 + (x + 0.5) * R.g, R.y0 + (y + 0.5) * R.g, P)) k.d++; }
    const cotas = [];
    for (const [l, k] of conta) {
      const rg = R.regs[l]; if (rg.fora || rg.fino || rg.area < 1 || k.d < 0.6 * k.n) continue;
      // ponto mais longe da borda do cômodo (camadas de fora para dentro)
      const dist = new Map(), fila = [];
      for (const c of k.cels) { const x = c % R.W; const viz = [c - 1, c + 1, c - R.W, c + R.W]; if (x === 0 || x === R.W - 1 || viz.some(v => R.lab[v] !== l)) { dist.set(c, 0); fila.push(c); } }
      for (let h = 0; h < fila.length; h++) { const c = fila[h]; for (const v of [c - 1, c + 1, c - R.W, c + R.W]) if (R.lab[v] === l && !dist.has(v)) { dist.set(v, dist.get(c) + 1); fila.push(v); } }
      // candidatos: do ponto mais central para os outros; em cada direção vale o primeiro em que a medida fica entre
      // paredes do próprio cômodo (o raio não pode sair pelo vão de uma porta para o cômodo vizinho)
      const md = Math.max(...dist.values()), cands = [...dist].filter(([, d]) => d >= Math.max(2, md * 0.4)).sort((a, b) => b[1] - a[1]).slice(0, 400).map(([c]) => c);
      const ponto = c => { const x = c % R.W; return [R.x0 + (x + 0.5) * R.g, R.y0 + ((c - x) / R.W + 0.5) * R.g]; };
      const dentroDoComodo = (p, u, t) => { for (let s = R.g; s < t - R.g; s += R.g / 2) { const c = R.cel(p[0] + u[0] * s, p[1] + u[1] * s); if (c < 0) return false; const ll = R.lab[c]; if (ll >= 0 && ll !== l && !R.regs[ll].fino && R.regs[ll].area > 0.3) return false; } return true; };
      const xs = k.cels.map(c => R.x0 + (c % R.W) * R.g), ys = k.cels.map(c => R.y0 + Math.floor(c / R.W) * R.g);
      const d = direcao(segs, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]), n = [-d[1], d[0]];
      const nome = (textos || []).find(t => t.k === 'nome' && R.lab[R.cel(t.x, t.y)] === l);
      // a medida vale no ponto mais central; a linha foge (60 cm) do nome do cômodo e do número da outra cota se ali a medida for a mesma (até 3 cm)
      const evitar = nome ? [[nome.x, nome.y]] : [], longeDoNome = (p, u) => evitar.every(t => Math.abs((t[0] - p[0]) * u[1] - (t[1] - p[1]) * u[0]) > 0.6);
      const medir = (c, u) => { const p = ponto(c), m = [-u[0], -u[1]], a1 = raio(p, u, segs), a2 = raio(p, m, segs);
        return isFinite(a1) && isFinite(a2) && a1 + a2 <= 30 && dentroDoComodo(p, u, a1) && dentroDoComodo(p, m, a2) ? { p, a1, a2 } : null; };
      for (const u of [d, n]) { let r = null; for (const c of cands) if ((r = medir(c, u))) break; if (!r) continue;
        if (!longeDoNome(r.p, u)) for (const c of cands) { const q = longeDoNome(ponto(c), u) && medir(c, u); if (q && Math.abs(q.a1 + q.a2 - r.a1 - r.a2) <= 0.03) { r = q; break; } }
        const ct = { id: novoId(), a: [r4(r.p[0] - u[0] * r.a2), r4(r.p[1] - u[1] * r.a2)], b: [r4(r.p[0] + u[0] * r.a1), r4(r.p[1] + u[1] * r.a1)], off: 0, amb: nome ? nome.t.replace(/\s*\n\s*/g, ' ') : '' };
        const em = t => [ct.a[0] + (ct.b[0] - ct.a[0]) * t, ct.a[1] + (ct.b[1] - ct.a[1]) * t], livre = q => evitar.every(e => Math.hypot(e[0] - q[0], e[1] - q[1]) > 0.6);
        if (!livre(em(0.5))) { const t = [0.35, 0.65, 0.25, 0.75, 0.2, 0.8].find(t => livre(em(t))); if (t) ct.t = t; }   // sem posição livre para a linha: o número anda ao longo dela
        cotas.push(ct); evitar.push(em(ct.t || 0.5)); }
    }
    return cotas;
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
  // cota no papel (API do jsPDF): linha, traços a 45° nas pontas, chamadas até as faces, texto em cima, legível
  function desenharPdf(pdf, X, Y, c, uni, PT) {
    const { p1, p2 } = linha(c), v = valor(c, uni), x1 = X(p1[0]), y1 = Y(p1[1]), x2 = X(p2[0]), y2 = Y(p2[1]), L = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / L, uy = (y2 - y1) / L;
    const cor = v.mudou ? [200, 30, 30] : [25, 25, 25]; pdf.setDrawColor(...cor); pdf.setLineWidth(0.13); pdf.line(x1, y1, x2, y2);
    if (c.off) { pdf.setLineWidth(0.08); pdf.line(X(c.a[0]), Y(c.a[1]), x1, y1); pdf.line(X(c.b[0]), Y(c.b[1]), x2, y2); }
    pdf.setLineWidth(0.2); for (const [x, y] of [[x1, y1], [x2, y2]]) pdf.line(x - (ux - uy) * 0.8, y - (uy + ux) * 0.8, x + (ux - uy) * 0.8, y + (uy + ux) * 0.8);
    let ang = -Math.atan2(uy, ux) * 180 / Math.PI; if (ang > 90) ang -= 180; if (ang <= -90) ang += 180; const t = ang * Math.PI / 180;
    pdf.setFont('helvetica', v.mudou ? 'bold' : 'normal'); pdf.setFontSize(PT ? PT(2.2) : 9); pdf.setTextColor(...cor);
    const f = c.t || 0.5; pdf.text(v.txt, x1 + (x2 - x1) * f - Math.sin(t) * 1.2, y1 + (y2 - y1) * f - Math.cos(t) * 1.2, { align: 'center', angle: ang });
    return v;
  }

  root.AB2Cotas = { propor, nova, afastamento, linha, valor, desenharPdf, raio, fmt };
})(typeof window !== 'undefined' ? window : globalThis);
