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
  /* vão da porta pelo arco de giro: o centro do arco é a dobradiça; as linhas dobradiça → pontas do arco são o vão (a soleira) e a
     folha aberta. Devolve as duas [[x0,y0,x1,y1], …] ou null. */
  function vaoDaPorta(pts, segs) {
    if (pts.length < 5) return null; const [a, m, c] = [pts[0], pts[pts.length >> 1], pts[pts.length - 1]];
    const d = 2 * (a[0] * (m[1] - c[1]) + m[0] * (c[1] - a[1]) + c[0] * (a[1] - m[1])); if (Math.abs(d) < 1e-9) return null;
    const q = v => v[0] * v[0] + v[1] * v[1], h = [(q(a) * (m[1] - c[1]) + q(m) * (c[1] - a[1]) + q(c) * (a[1] - m[1])) / d, (q(a) * (c[0] - m[0]) + q(m) * (a[0] - c[0]) + q(c) * (m[0] - a[0])) / d];
    const r = Math.hypot(a[0] - h[0], a[1] - h[1]); if (r < 0.4 || r > 1.4) return null;   // folha de 40 a 140 cm
    return [[h[0], h[1], a[0], a[1]], [h[0], h[1], c[0], c[1]]];   // as duas: qual é o vão e qual é a folha não importa, nenhuma pode ser cruzada
  }
  /* esq: linhas de esquadria do final (trechos [x0,y0,x1,y1]); portas: as polilinhas dos arcos de giro.
     A cota termina em parede ou pilar; a única exceção é janela de FACHADA (do outro lado só há área externa): termina no caixilho.
     Nunca atravessa o vão de uma porta nem um cômodo com nome. */
  function propor(R, P, segs, textos, dentro, esq, portas) {
    esq = esq || []; const vaos = (portas || []).map(pts => vaoDaPorta(pts, segs)).filter(Boolean).flat();
    const cruza = (p, q, s) => { const d1 = (s[2] - s[0]) * (p[1] - s[1]) - (s[3] - s[1]) * (p[0] - s[0]), d2 = (s[2] - s[0]) * (q[1] - s[1]) - (s[3] - s[1]) * (q[0] - s[0]),
      d3 = (q[0] - p[0]) * (s[1] - p[1]) - (q[1] - p[1]) * (s[0] - p[0]), d4 = (q[0] - p[0]) * (s[3] - p[1]) - (q[1] - p[1]) * (s[2] - p[0]); return d1 * d2 < 0 && d3 * d4 < 0; };
    const comNome = new Set((textos || []).filter(t => t.k === 'nome').map(t => R.lab[R.cel(t.x, t.y)]).filter(l => l >= 0));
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
      const ponto = c => { const x = c % R.W; return [R.x0 + (x + 0.5) * R.g, R.y0 + ((c - x) / R.W + 0.5) * R.g]; };
      // a medida não pode atravessar uma porta para o cômodo vizinho: entrar mais de 25 cm em outro cômodo reprova. Regiões pequenas e sem nome (o chuveiro atrás
      // do vidro do box, um pedacinho dentro da caixa de uma porta) não contam
      const dentroDoComodo = (p, u, t) => { let fora = 0; for (let s = R.g; s < t - R.g; s += R.g / 2) { const c = R.cel(p[0] + u[0] * s, p[1] + u[1] * s); if (c < 0) return false; const ll = R.lab[c]; if (ll >= 0 && ll !== l && !R.regs[ll].fino && (comNome.has(ll) || R.regs[ll].area > 1.5) && (fora += R.g / 2) > 0.25) return false; } return true; };
      const xs = k.cels.map(c => R.x0 + (c % R.W) * R.g), ys = k.cels.map(c => R.y0 + Math.floor(c / R.W) * R.g);
      const d = direcao(segs, [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]), n = [-d[1], d[0]];
      const nome = (textos || []).find(t => t.k === 'nome' && R.lab[R.cel(t.x, t.y)] === l), amb = nome ? nome.t.replace(/\s*\n\s*/g, ' ') : '';
      const evitar = nome ? [[nome.x, nome.y]] : [];
      // janela de fachada: saindo do cômodo por uma esquadria (obstáculo da grade) e, logo depois, só área externa: para no caixilho
      const fachada = (p, u, tMax) => { let saiu = false;
        for (let t = R.g; t < Math.min(tMax, 30); t += R.g / 2) { const c = R.cel(p[0] + u[0] * t, p[1] + u[1] * t); if (c < 0) return null; const ll = R.lab[c]; if (ll === l) { saiu = false; continue; } if (ll >= 0) return null;
          if (saiu) continue; saiu = true; let ext = false;
          for (let s2 = t; s2 < t + 1.5; s2 += R.g / 2) { const c2 = R.cel(p[0] + u[0] * s2, p[1] + u[1] * s2); if (c2 < 0) { ext = true; break; } const l2 = R.lab[c2]; if (l2 >= 0) { ext = R.regs[l2].fora; break; } }
          if (!ext) return null; const q = [p[0] + u[0] * (t - R.g), p[1] + u[1] * (t - R.g)], e = raio(q, u, esq); return isFinite(e) && e < R.g * 3 ? t - R.g + e : t; }
        return null; };
      const lado = (p, u) => { const a = raio(p, u, segs), f = fachada(p, u, a); return f != null && f < a ? f : a; };
      const medir = (p, u) => { const m = [-u[0], -u[1]], a1 = lado(p, u), a2 = lado(p, m); if (!isFinite(a1) || !isFinite(a2)) return null;
        const A = [p[0] - u[0] * a2, p[1] - u[1] * a2], Bq = [p[0] + u[0] * a1, p[1] + u[1] * a1];
        if (vaos.some(s => cruza(A, Bq, s))) return null;   // atravessa o vão (ou a folha) de uma porta: não é medida deste cômodo   // atravessa o vão de uma porta: não é medida deste cômodo
        const ok = a1 + a2 <= 30 && a1 + a2 >= 0.5 && dentroDoComodo(p, u, a1) && dentroDoComodo(p, m, a2);
        return ok ? { p, a1, a2, L: a1 + a2 } : null; };
      /* varredura: em cada direção u, uma medida a cada 5 cm ao longo do cômodo (pelo ponto mais de dentro daquela faixa).
         Posições seguidas com a mesma medida e a mesma parede de partida formam uma faixa (a cozinha, o estar…); cada faixa
         larga o bastante vira uma cota: a mais larga sempre, as outras quando a medida é outra (até 3 por direção). */
      for (const u of [d, n]) {
        const w = [-u[1], u[0]], bucket = new Map();
        for (const c of k.cels) { const q = ponto(c), b = Math.round((q[0] * w[0] + q[1] * w[1]) / R.g); (bucket.get(b) || bucket.set(b, []).get(b)).push({ c, su: q[0] * u[0] + q[1] * u[1], dd: dist.get(c) || 0 }); }
        // cada faixa de 5 cm se divide nos trechos entre paredes (a cozinha e o estar, um atrás do outro): mede cada trecho pelo seu ponto mais de dentro
        const porB = new Map();
        for (const [b, cs] of bucket) { cs.sort((x, y) => x.su - y.su); let run = [cs[0]];
          const fecha = () => { if (run.length * R.g >= 0.3) { const sd = run.reduce((m, x) => x.dd > m.dd ? x : m); const r = medir(ponto(sd.c), u); if (r) (porB.get(b) || porB.set(b, []).get(b)).push(Object.assign(r, { b, ini: (r.p[0] - u[0] * r.a2) * u[0] + (r.p[1] - u[1] * r.a2) * u[1] })); } };
          for (let q = 1; q < cs.length; q++) { if (cs[q].su - cs[q - 1].su > R.g * 1.5) { fecha(); run = []; } run.push(cs[q]); } fecha(); }
        const faixas = [];
        for (const b of [...porB.keys()].sort((x, y) => x - y)) for (const r of porB.get(b)) {
          const f = faixas.find(f => f.fim === b - 1 && Math.abs(r.L - f.L) < 0.025 && Math.abs(r.ini - f.ini) < 0.025);
          if (f) { f.itens.push(r); f.fim = b; } else if (!faixas.some(f => f.fim === b && Math.abs(r.L - f.L) < 0.025 && Math.abs(r.ini - f.ini) < 0.025)) faixas.push({ L: r.L, ini: r.ini, fim: b, itens: [r] }); }
        let boas = faixas.filter(f => f.itens.length * R.g >= 0.3).sort((a, b) => b.itens.length - a.itens.length); const esc = [];
        // nenhuma faixa larga (a porta ocupa quase toda a parede, como no banho do studio): vale a melhor que tenha 10 cm, para o cômodo não ficar sem a medida
        if (!boas.length) boas = faixas.filter(f => f.itens.length * R.g >= 0.1).sort((a, b) => b.itens.length - a.itens.length).slice(0, 1);
        // banheiro e cômodo pequeno (até 4 m²): uma por direção; nos maiores, outra só para trecho de fato diferente
        const max = rg.area <= 4 ? 1 : rg.area > 8 ? 4 : 3, ord = boas;   // a faixa mais larga: a medida que vale na maior parte do cômodo
        for (const f of ord) { if (esc.length >= max) break; if (esc.length && (f.itens.length * R.g < 0.6 || f.L < 1 || esc.some(e => Math.abs(e.L - f.L) < 0.2))) continue; esc.push(f); }
        for (const f of esc) {
          // na faixa: o mais perto do meio, fugindo (60 cm) do nome do cômodo e dos números das outras cotas
          const meio = f.itens[f.itens.length >> 1], longe = r => evitar.every(t => Math.abs((t[0] - r.p[0]) * u[1] - (t[1] - r.p[1]) * u[0]) > 0.6);
          const r = longe(meio) ? meio : f.itens.filter(longe).sort((a, b) => Math.abs(a.b - meio.b) - Math.abs(b.b - meio.b))[0] || meio;
          const ct = { id: novoId(), a: [r4(r.p[0] - u[0] * r.a2), r4(r.p[1] - u[1] * r.a2)], b: [r4(r.p[0] + u[0] * r.a1), r4(r.p[1] + u[1] * r.a1)], off: 0, amb };
          const em = t => [ct.a[0] + (ct.b[0] - ct.a[0]) * t, ct.a[1] + (ct.b[1] - ct.a[1]) * t], livre = q => evitar.every(e => Math.hypot(e[0] - q[0], e[1] - q[1]) > 0.6);
          if (!livre(em(0.5))) { const t = [0.35, 0.65, 0.25, 0.75, 0.2, 0.8].find(t => livre(em(t))); if (t) ct.t = t; }   // sem posição livre para a linha: o número anda ao longo dela
          cotas.push(ct); evitar.push(em(ct.t || 0.5)); }
      }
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
