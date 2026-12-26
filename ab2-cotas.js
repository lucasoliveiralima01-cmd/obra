/* As-built 2 · cotas dos cômodos.
   Cada final (o apartamento-tipo) tem as suas cotas: dois pontos (as faces das paredes) e o afastamento da linha de cota.
   O valor de projeto é a distância entre os pontos. Cada apartamento real (401, 501…) guarda só a medida feita em campo;
   o desenho fica sempre na medida de projeto, só o número muda (e sai em vermelho, com o de projeto ao lado).
   propor(): o comprimento e a largura de cada cômodo (g: 'p', principal) e a largura e a profundidade de cada shaft, vistas de dentro
   do cômodo (g: 's'), com o nome do pedaço em que caem. Pilar não é cotado. Metros, como o resto.
   Letra de 2,5 mm no papel. */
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
  /* ---------------- lugar do número ----------------
     O número é escrito em cima da linha. Caixa dele: { c: centro, u: direção, hw, hh: meia largura e meia altura }. As medidas da
     letra são em mm no papel; k = mm no papel por unidade do desenho (na folha, 1; ao propor, 20 = 1:50). */
  // o trecho s = [x0, y0, x1, y1] entra na caixa { c: centro, u: direção, hw, hh: meia largura e meia altura }?
  function bate(q, s) { let t0 = 0, t1 = 1; const f = (x, y) => [(x - q.c[0]) * q.u[0] + (y - q.c[1]) * q.u[1], -(x - q.c[0]) * q.u[1] + (y - q.c[1]) * q.u[0]], A = f(s[0], s[1]), B = f(s[2], s[3]);
    for (const [a, b, m] of [[A[0], B[0], q.hw], [A[1], B[1], q.hh]]) { const d = b - a; if (Math.abs(d) < 1e-9) { if (Math.abs(a) >= m) return false; continue; } const p = (-m - a) / d, r = (m - a) / d; t0 = Math.max(t0, Math.min(p, r)); t1 = Math.min(t1, Math.max(p, r)); }
    return t1 - t0 > 1e-9; }
  const caixa = q => { const [a, b] = q.u, p = (x, y) => [q.c[0] + a * x - b * y, q.c[1] + b * x + a * y], v = [p(-q.hw, -q.hh), p(q.hw, -q.hh), p(q.hw, q.hh), p(-q.hw, q.hh)]; return [0, 1, 2, 3].map(i => [...v[i], ...v[(i + 1) % 4]]).concat([[...v[0], ...v[2]]]); };
  const LETRA = 2.5, larguraNum = t => String(t).replace(',', '').length * 1.99 + (/,/.test(t) ? 1 : 0);
  // t: posição ao longo da linha (0 a 1; fora disso, a cota é curta e o número fica depois da ponta). baixo: a folha tem o y para baixo
  function caixaNum(sg, t, larg, k, baixo) { const L = Math.hypot(sg[2] - sg[0], sg[3] - sg[1]) || 1; let u = [(sg[2] - sg[0]) / L, (sg[3] - sg[1]) / L]; const y = baixo ? -u[1] : u[1];
    if (u[0] < -1e-6 || (Math.abs(u[0]) < 1e-6 && y < 0)) u = [-u[0], -u[1]]; const d = (LETRA / 2 + 1) / k, n = baixo ? [u[1], -u[0]] : [-u[1], u[0]];
    return { c: [sg[0] + (sg[2] - sg[0]) * t + n[0] * d, sg[1] + (sg[3] - sg[1]) * t + n[1] * d], u, hw: (larg / 2 + 0.4) / k, hh: (LETRA / 2 + 0.25) / k }; }
  const posicoes = (L, larg, k) => { const f = (larg / 2 + 1.6) / k / L, dentro = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.12, 0.88].filter(t => Math.min(t, 1 - t) * L > (larg / 2 + 0.8) / k || t === 0.5); return L * k < larg + 9 ? dentro.concat(1 + f, -f) : dentro; };
  // o que o número encontra ali: parede, outro número ou nome (não pode); linha de cota, porta ou louça (melhor não); caixas: a de cada louça (na cota curta não: sairia para dentro da parede)
  function custoNum(q, m) { let v = 0; const conta = (ls, peso, max) => { let n = 0; for (const s of ls) if (bate(q, s) && ++n >= max) break; v += n * peso; };
    conta(m.paredes, 8, 2); conta(m.nums, 8, 2); conta(m.nomes, m.pesoNome || 8, 1); conta(m.linhas, 4, 2); if (m.pecas) conta(m.pecas, 0.5, 3);
    if (m.caixas) { const [x, y] = q.c, a = Math.abs(q.u[0]) * q.hw + Math.abs(q.u[1]) * q.hh, b = Math.abs(q.u[1]) * q.hw + Math.abs(q.u[0]) * q.hh; if (m.caixas.some(c => c[0] < x + a && c[2] > x - a && c[1] < y + b && c[3] > y - b)) v += 3; } return v; }
  const pontoDe = (R, c) => { const x = c % R.W; return [R.x0 + (x + 0.5) * R.g, R.y0 + ((c - x) / R.W + 0.5) * R.g]; };
  const ehDoFinal = (R, cels, P, dentro) => cels.filter((c, i) => i % 7 === 0 && dentro(...pontoDe(R, c), P)).length >= 0.6 * cels.length / 7;
  // nomes de cada cômodo (região da grade): Map região → [[célula do texto, nome]]
  function nomesDosComodos(R, P, textos, pecas, dentro) { const ponto = c => pontoDe(R, c), doFinal = cels => ehDoFinal(R, cels, P, dentro);
    const comodo = l => !R.regs[l].fora && !R.regs[l].fino && R.regs[l].area >= 1;
    if (!R.cels) { R.cels = new Map(); for (let c = 0; c < R.lab.length; c++) { const l = R.lab[c]; if (l >= 0 && comodo(l)) (R.cels.get(l) || R.cels.set(l, []).get(l)).push(c); } }   // uma vez por planta: os 12 finais usam a mesma grade
    // nome de cada pedaço: o texto pode cair em cima da porta (obstáculo da grade): vale o cômodo mais perto, primeiro os que não têm nome
    const nomes = new Map(), poe = (l, c, t) => (nomes.get(l) || nomes.set(l, []).get(l)).push([c, t.t.replace(/\s*\n\s*/g, ' ')]), soltos = [];
    for (const t of textos || []) { if (t.k !== 'nome') continue; const c = R.cel(t.x, t.y); if (c >= 0 && R.lab[c] >= 0) poe(R.lab[c], c, t); else soltos.push(t); }
    for (const t of soltos) { let best = null, bd = Infinity; for (const [l, cels] of R.cels) for (const c of cels) { const q = ponto(c), dd = Math.hypot(q[0] - t.x, q[1] - t.y) + (nomes.has(l) ? 0.8 : 0); if (dd < 0.8 && dd < bd) { bd = dd; best = [l, c]; } } if (best) poe(best[0], best[1], t); }
    for (const p of pecas || []) { const q = p.linhas.flat(), [x0, y0, x1, y1] = [Math.min(...q.map(v => v[0])), Math.min(...q.map(v => v[1])), Math.max(...q.map(v => v[0])), Math.max(...q.map(v => v[1]))], c = R.cel((x0 + x1) / 2, (y0 + y1) / 2), l = c < 0 ? -1 : R.lab[c], lado = [x1 - x0, y1 - y0].sort((a, b) => a - b);
      const t = /vaso/i.test(p.fam) ? 'BANHO' : lado[0] > 1.2 && lado[0] < 2.1 && lado[1] > 1.8 && lado[1] < 2.3 ? 'DORMITÓRIO' : ''; if (t && l >= 0 && !nomes.has(l)) poe(l, c, { t }); }
    // nome repetido no apartamento (dois banhos): "BANHO 1", "BANHO 2", de cima para baixo e da esquerda para a direita
    const porNome = new Map(); for (const [l, cels] of R.cels) if (nomes.has(l) && doFinal(cels)) for (const n of nomes.get(l)) (porNome.get(n[1]) || porNome.set(n[1], []).get(n[1])).push(n);
    for (const ns of porNome.values()) if (ns.length > 1) ns.sort((a, b) => { const p = ponto(a[0]), q = ponto(b[0]); return Math.abs(p[1] - q[1]) > 0.5 ? q[1] - p[1] : p[0] - q[0]; }).forEach((n, i) => { n[1] += ' ' + (i + 1); });
    return nomes; }
  // o nome do cômodo mudou: cada cota passa a dizer o de onde ela está (o id e a medida ficam). Cota sem cômodo e de instalação não mudam
  function renomear(cotas, R, P, textos, pecas, dentro) { const nomes = nomesDosComodos(R, P, textos, pecas, dentro);
    for (const c of cotas) { if (c.disc || !c.amb) continue; const { p1, p2 } = linha(c), q = [(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2]; let l = -1, bd = 0.6;
      for (let y = -12; y <= 12; y++) for (let x = -12; x <= 12; x++) { const k = R.cel(q[0] + x * R.g, q[1] + y * R.g), d = Math.hypot(x, y) * R.g; if (k >= 0 && d < bd && nomes.has(R.lab[k])) { bd = d; l = R.lab[k]; } }
      const ns = nomes.get(l); if (ns && !ns.some(n => n[1] === c.amb)) c.amb = ns.map(n => [Math.hypot(...pontoDe(R, n[0]).map((v, i) => v - q[i])), n[1]]).sort((a, b) => a[0] - b[0])[0][1]; }
    return cotas; }
  /* esq: linhas de esquadria do final (trechos [x0,y0,x1,y1]); portas: as polilinhas dos arcos de giro; pecas: os móveis (dão nome ao
     cômodo sem nome no projeto). A cota termina em parede ou pilar; a única exceção é janela de FACHADA (do outro lado só há área
     externa): termina no caixilho. Nunca atravessa o vão de uma porta nem um cômodo com nome.
     ja: as cotas que o final já tem. A que mede a mesma coisa fica (com o id, que guarda as medidas feitas) e nenhuma é apagada.
     arrumar: essas mudam só de lugar (o id e a medida ficam); as que a pessoa criou, arrastou ou moveu (mao) nunca mudam. As que o sistema
     propunha antes e não propõe mais (trecho de parede, pilar, dentro de parede) saem, menos as com medida (o.medidas: ids) e as postas à mão.
     o.shafts: AB2Base.shafts. o.classes (Map vazio): não propõe nada; devolve nele o tipo de cada cota de ja: 'p', 's' ou 'x' (das antigas
     que não se propõem mais); a que não é de nenhuma proposta fica de fora do Map. */
  function propor(R, P, segs, textos, dentro, esq, portas, pecas, ja, arrumar, o) {
    o = o || {}; const antigas = arrumar || o.classes;
    // lugar das cotas: calculado em 1:50 (nas escalas maiores sobra espaço)
    const K = 20, postas = []; ja = (ja || []).slice(); const meio = c => [(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2], numero = c => { const { p1, p2 } = linha(c), t = c.t || 0.5; return [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t]; };
    const posta = (c, t) => { const { p1, p2 } = linha(c), sg = [...p1, ...p2]; return { sg, cx: caixa(caixaNum(sg, t || c.t || 0.5, larguraNum(valor(c).proj), K)) }; }; for (const c of ja) if (!arrumar || c.disc || c.mao) postas.push(posta(c));
    const igual = (c, n) => { const L = Math.hypot(n.b[0] - n.a[0], n.b[1] - n.a[1]), u = [(n.b[0] - n.a[0]) / L, (n.b[1] - n.a[1]) / L], ao = q => (q[0] - n.a[0]) * u[0] + (q[1] - n.a[1]) * u[1], lado = q => (q[1] - n.a[1]) * u[0] - (q[0] - n.a[0]) * u[1], x = ao(c.a), y = ao(c.b);
      return !c.disc && Math.abs(lado(c.a) - lado(c.b)) < 0.05 && Math.abs(Math.min(x, y)) < 0.05 && Math.abs(Math.max(x, y) - L) < 0.05 && !segs.some(s => cruza(meio(c), meio(n), s)); };
    esq = esq || []; const vaos = (portas || []).map(pts => vaoDaPorta(pts, segs)).filter(Boolean).flat(), ponto = c => pontoDe(R, c);
    const nomes = nomesDosComodos(R, P, textos, pecas, dentro);
    const comNome = new Set(nomes.keys()), doShaft = new Set(), cotas = [], escolher = [], doComodo = [], doFinal = cels => ehDoFinal(R, cels, P, dentro);
    for (const [l, cels] of R.cels) {
      if (!doFinal(cels)) continue;
      // sem nome e sem porta: vazio de parede dupla, shaft ou lado de fora, onde ninguém entra para medir
      const entrase = comNome.has(l) || vaos.some(s => { const m = [(s[0] + s[2]) / 2, (s[1] + s[3]) / 2], L = Math.hypot(s[2] - s[0], s[3] - s[1]); return [1, -1].some(k => { for (let t = 0.05; t < 0.5; t += 0.05) { const q = [m[0] - (s[3] - s[1]) / L * t * k, m[1] + (s[2] - s[0]) / L * t * k], c = R.cel(...q); if (segs.some(w => cruza(m, q, w))) return false; if (c >= 0 && R.lab[c] === l) return true; } return false; }); });
      if (!entrase && !antigas) continue;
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
      /* cada cota vai para o lugar mais livre entre as opções [cota, custo]: em linha com as vizinhas (cadeia), longe das paralelas, sem
         cruzar louça, e com o número fora de parede, nome, porta e outro número. Depois de todas postas, cada uma escolhe de novo, já vendo as outras. */
      const perto = s => { const m = 0.6; return Math.max(s[0], s[2]) > cx0 - m && Math.min(s[0], s[2]) < cx1 + m && Math.max(s[1], s[3]) > cy0 - m && Math.min(s[1], s[3]) < cy1 + m; }, [cx0, cx1, cy0, cy1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const paredes = segs.filter(perto), louca = (pecas || []).flatMap(p => p.linhas.flatMap(q => q.slice(1).map((v, i) => [...q[i], ...v]))).filter(perto), cxLouca = (pecas || []).map(p => { const q = p.linhas.flat(); return [Math.min(...q.map(v => v[0])), Math.min(...q.map(v => v[1])), Math.max(...q.map(v => v[0])), Math.max(...q.map(v => v[1]))]; }).filter(perto), portasP = [...vaos, ...(portas || []).flatMap(q => q.slice(1).map((v, i) => [...q[i], ...v]))].filter(perto);
      const meus = (textos || []).filter(t => t.k === 'nome' && perto([t.x, t.y, t.x, t.y])), centros = meus.map(t => [t.x, t.y]), nomesP = meus.flatMap(t => { const ls = t.t.split('\n'), w = Math.max(...ls.map(x => x.length)) * 2.95 / K; return caixa({ c: [t.x, t.y], u: [Math.cos(t.rot || 0), Math.sin(t.rot || 0)], hw: w / 2 + 0.1, hh: ls.length * 4.5 / K / 2 + 0.1 }); });
      let todas = []; const dessa = [], entra = (ct, tipo, g) => { const q = numero(ct); ct.amb = ambEm(q); if (g !== 'x') ct.g = g; else delete ct.g; dessa.push({ ct, tipo, ang: Math.atan2(q[0] - centro[0], q[1] - centro[1]) }); };
      const custoLinha = (sg, outras) => { const L = Math.hypot(sg[2] - sg[0], sg[3] - sg[1]) || 1, u = [(sg[2] - sg[0]) / L, (sg[3] - sg[1]) / L]; let v = 0, cadeia = 0;
        for (const o of outras) { const e = o.sg, a = (e[0] - sg[0]) * u[0] + (e[1] - sg[1]) * u[1], b = (e[2] - sg[0]) * u[0] + (e[3] - sg[1]) * u[1], da = (e[1] - sg[1]) * u[0] - (e[0] - sg[0]) * u[1], db = (e[3] - sg[1]) * u[0] - (e[2] - sg[0]) * u[1];
          if (o.cx.some(c => cruza([sg[0], sg[1]], [sg[2], sg[3]], c))) v += 4;
          if (Math.abs(da - db) > 0.02) { if (cruza([sg[0], sg[1]], [sg[2], sg[3]], e)) v += 0.15; continue; }
          const junto = Math.min(L, Math.max(a, b)) - Math.max(0, Math.min(a, b)), dist = Math.abs(da);
          if (junto > 0.03) { if (dist < 0.08) v += 16; else if (dist < 0.3) v += 1 + (0.3 - dist) * 10; } else if (junto > -0.3 && dist < 0.005) cadeia = 1; else if (junto > -0.3 && dist < 0.12) v += 0.6; }   // quase em linha: ou alinha, ou afasta
        // em cima da linha de uma parede ou de um shaft: não se sabe qual é a cota
        for (const s of paredes) { const at = (x, y) => (x - sg[0]) * u[0] + (y - sg[1]) * u[1], la = (x, y) => Math.abs((y - sg[1]) * u[0] - (x - sg[0]) * u[1]), a = at(s[0], s[1]), b = at(s[2], s[3]); const longe = Math.max(la(s[0], s[1]), la(s[2], s[3])); if (longe < 0.08 && Math.min(L, Math.max(a, b)) - Math.max(0, Math.min(a, b)) > -0.06 && Math.abs(a - b) > 0.1) v += longe < 0.05 ? 14 : 1; }
        let n = 0; for (const s of louca) if (cruza([sg[0], sg[1]], [sg[2], sg[3]], s)) n++;
        return v - cadeia + Math.min(n, 12) * 0.04 + (nomesP.some(s => cruza([sg[0], sg[1]], [sg[2], sg[3]], s)) ? 5 : 0); };
      const melhor = (it, outras) => { let best = null, bn = Infinity; const nums = outras.flatMap(o => o.cx), linhas = outras.map(o => o.sg);
        // opções em linha com uma cota vizinha já posta, entre a primeira e a última posição possíveis
        const [c0] = it.ops[0], L = Math.hypot(c0.b[0] - c0.a[0], c0.b[1] - c0.a[1]), u = [(c0.b[0] - c0.a[0]) / L, (c0.b[1] - c0.a[1]) / L], lat = q => (q[1] - c0.a[1]) * u[0] - (q[0] - c0.a[0]) * u[1], ao = q => (q[0] - c0.a[0]) * u[0] + (q[1] - c0.a[1]) * u[1], mais = [];
        for (const e of linhas) { const p = [e[0], e[1]], q = [e[2], e[3]], d = lat(p); if (Math.abs(d - lat(q)) > 0.01 || Math.min(L, Math.max(ao(p), ao(q))) - Math.max(0, Math.min(ao(p), ao(q))) < -0.3) continue;
          if (it.tipo) { const s = Math.sign(c0.off || 1); if (d * s > 0.1 && d * s < 0.8) { const ct = Object.assign({}, c0, { off: r4(d) }); if (it.livre(ct)) mais.push([ct, 0.1 + Math.abs(d * s - 0.2) * 0.5]); } }
          else { const viz = it.ops.find(([c]) => Math.abs(lat(linha(c).p1) - d) < 0.026); if (viz) { const n = [-u[1], u[0]], k = d - lat(viz[0].a); mais.push([Object.assign({}, viz[0], { a: viz[0].a.map((v, i) => r4(v + n[i] * k)), b: viz[0].b.map((v, i) => r4(v + n[i] * k)) }), viz[1]]); } } }
        const larg = larguraNum(valor(c0).proj);
        for (const [ct, custo] of it.ops.concat(mais)) { const { p1, p2 } = linha(ct), sg = [...p1, ...p2], v0 = custo + custoLinha(sg, outras); if (v0 >= bn) continue;
          for (const t of posicoes(L, larg, K)) { const q = caixaNum(sg, t, larg, K), v1 = v0 + Math.abs(t - 0.5) * 0.4 + (t < 0 || t > 1 ? 0.3 : 0); if (v1 >= bn) continue;
            const cx = caixa(q), c = R.cel(q.c[0], q.c[1]), v = v1 + custoNum(q, { paredes, nums, nomes: nomesP, linhas, pecas: louca, caixas: L * K < larg + 9 ? null : cxLouca }) + (portasP.some(s => bate(q, s)) ? 2 : 0) + centros.reduce((a, e) => a + Math.max(0, 0.5 - Math.hypot(e[0] - q.c[0], e[1] - q.c[1])) * 6, 0) + (c < 0 || R.lab[c] !== l ? 1 : 0);
            if (v < bn) { bn = v; best = { ct, t, sg, cx }; } } }
        return best; };
      /* a parede andou e a cota antiga não: a mesma medida com uma ponta só fora do lugar (até 60 cm). A nova toma o lugar dela, nunca duas na
         mesma linha. A posta à mão só entra nisso se a ponta não está mais em parede nenhuma */
      const velhaDe = n => { let k = -1, bd = 0.6; const L = Math.hypot(n.b[0] - n.a[0], n.b[1] - n.a[1]), u = [(n.b[0] - n.a[0]) / L, (n.b[1] - n.a[1]) / L], ao = q => (q[0] - n.a[0]) * u[0] + (q[1] - n.a[1]) * u[1], lado = q => (q[1] - n.a[1]) * u[0] - (q[0] - n.a[0]) * u[1];
        ja.forEach((c, i) => { const k0 = R.cel(...numero(c)); if (c.disc || k0 < 0 || (R.lab[k0] !== l && R.lab[k0] >= 0) || Math.abs(lado(c.a) - lado(c.b)) > 0.05) return; const x = Math.min(ao(c.a), ao(c.b)), y = Math.max(ao(c.a), ao(c.b)), dif = Math.max(Math.abs(x), Math.abs(y - L)); if (dif >= bd || Math.min(Math.abs(x), Math.abs(y - L)) > 0.05 || Math.min(L, y) - Math.max(0, x) < 0.5 * Math.max(L, y - x)) return;
          const solta = [c.a, c.b].some(e => !paredes.concat(esq).some(s => { const dx = s[2] - s[0], dy = s[3] - s[1], t = Math.max(0, Math.min(1, ((e[0] - s[0]) * dx + (e[1] - s[1]) * dy) / (dx * dx + dy * dy || 1e-9))); return Math.hypot(e[0] - s[0] - t * dx, e[1] - s[1] - t * dy) < 0.004; }));
          if ((c.mao && !solta) || todas.some(([t, trecho]) => igual(c, t) && (!trecho || Math.abs(lado(c.a) - lado(t.a)) < 0.65)) || segs.some(s => cruza(meio(c), meio(n), s) && !solta)) return; bd = dif; k = i; }); return k; };
      const por = ([, ops, tipo], g) => { let k = ja.findIndex(c => igual(c, ops[0][0])); if (k < 0 && g !== 'x') k = velhaDe(ops[0][0]); const velha = k >= 0 && ja.splice(k, 1)[0];
        if (o.classes) { if (velha) o.classes.set(velha.id, g); return; }
        if (g === 'x') { if (velha && (!arrumar || velha.mao || (o.medidas && o.medidas.has(velha.id)))) { if (arrumar && !velha.mao) postas.push(posta(velha)); entra(velha, tipo, g); } return; }
        if (velha && (!arrumar || velha.mao)) return entra(velha, tipo, g); const it = { ops, tipo, livre, velha, melhor, entra, g }; it.lugar = melhor(it, postas); postas.push(it.lugar); escolher.push(it); };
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
      /* o trecho é a chapa de um shaft: logo atrás, ou até 12 cm para trás, depois da outra face da chapa, está o vão, e o trecho é do tamanho dele
         (a parede grande que passa atrás de um shaft do vizinho não é). Devolve o shaft e a direção. */
      const shaftDe = t => { if (!o.shafts) return null; const tr = [-t.n[0], -t.n[1]]; for (const f of [0.5, 0.35, 0.65, 0.2, 0.8]) { const m = [t.a[0] + (t.b[0] - t.a[0]) * f, t.a[1] + (t.b[1] - t.a[1]) * f], e = raio([m[0] + tr[0] * 0.004, m[1] + tr[1] * 0.004], tr, segs), em = v => o.shafts.em(m[0] + tr[0] * (v + 0.044), m[1] + tr[1] * (v + 0.044));
        const s = em(e < 0.12 ? e : 0), q = o.shafts.bb.get(s); if (!q || (e >= 0.12 && t.L > 1)) continue;   // sem a chapa e comprida: é o miolo da parede
        const L = Math.abs(t.u[0]) * (q[2] - q[0]) + Math.abs(t.u[1]) * (q[3] - q[1]); return t.L > L - 0.06 && t.L < L + (e < 0.12 ? 0.3 : 0.06) ? s + '|' + (Math.abs(t.u[0]) > Math.abs(t.u[1])) : null; } return null; };
      const faces = trechos(R, l, segs, [...vaos, ...esq]).map(t => Object.assign(t, { sh: shaftDe(t) })).filter(t => t.sh != null || !atras(t)), deParede = [];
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
        faixas.sort((a, b) => b.itens.length - a.itens.length); const eixo = u === d ? 0 : 1;
        let boas = faixas.filter(f => f.itens.length * R.g >= 0.3);
        // nenhuma faixa larga (a porta ocupa quase toda a parede, como no banho do studio): vale a melhor que tenha 10 cm, para o cômodo não ficar sem a medida
        if (!boas.length) boas = faixas.filter(f => f.itens.length * R.g >= 0.1).slice(0, 1);
        // parede inclinada (cada posição dá uma medida): valem os trechos das duas pontas, que têm lugar certo para medir
        if (faces.some(t => Math.abs(t.u[0] * u[0] + t.u[1] * u[1]) > 0.99 && t.L > 1)) boas = boas.filter(f => { const r = f.itens[f.itens.length >> 1], [a, b] = [0.02, -0.02].map(k => medir([r.p[0] + w[0] * k, r.p[1] + w[1] * k], u)); return !a || !b || Math.abs(a.L - b.L) < 0.004; });
        const esc = [];
        for (const f of boas) if (!esc.some(e => Math.abs(e.ini - f.ini) < 0.05 && Math.abs(e.ini + e.L - f.ini - f.L) < 0.05)) { esc.push(f); deParede.push([u, f, eixo]); }
        // o trecho igual a uma medida de parede a parede não se repete
        for (const e of esc) for (let q = faces.length - 1; q >= 0; q--) { const t = faces[q]; if (t.sh != null) continue; const [x, y] = [t.a[0] * u[0] + t.a[1] * u[1], t.b[0] * u[0] + t.b[1] * u[1]]; if (Math.abs(t.u[0] * u[0] + t.u[1] * u[1]) > 0.999 && Math.abs(Math.min(x, y) - e.ini) < 0.05 && Math.abs(Math.max(x, y) - e.ini - e.L) < 0.05) faces.splice(q, 1); }
      }
      // primeiro quem tem menos lugar para o número (trecho curto, faixa estreita). O trecho sai com a linha ao lado da parede, sem cruzar outra parede nem ficar atrás de porta
      const barra = vaos.map(([x0, y0, x1, y1]) => { const L = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / L * 0.15, uy = (y1 - y0) / L * 0.15; return [x0 - ux, y0 - uy, x1 + ux, y1 + uy]; });   // o vão e a folha com 15 cm a mais: rente à dobradiça ainda é a porta
      const livre = ct => { const { p1, p2 } = linha(ct), f = e => [p1[0] + (p2[0] - p1[0]) * e, p1[1] + (p2[1] - p1[1]) * e]; return !segs.some(s => cruza(f(0.03), f(0.97), s)) && !barra.some(s => cruza(p1, p2, s) || cruza(ct.a, p1, s) || cruza(ct.b, p2, s)); };
      const por1 = faces.map(t => { const sinal = -t.u[1] * t.n[0] + t.u[0] * t.n[1] > 0 ? 1 : -1; return [0.2 + t.L * 0.2, [0.25, 0.2, 0.3, 0.4, 0.5, 0.6, 0.15].map(o => [nova(t.a, t.b, o * sinal), Math.abs(o - 0.25)]).filter(([ct]) => livre(ct)), 1, t]; });
      const por0 = deParede.map(([u, f, eixo]) => [f.itens.length * R.g, f.itens.map((r, k) => [nova([r.p[0] - u[0] * r.a2, r.p[1] - u[1] * r.a2], [r.p[0] + u[0] * r.a1, r.p[1] + u[1] * r.a1], 0), Math.abs(k - (f.itens.length >> 1)) * R.g * 0.1]), 0, eixo]).map(([l, ops, t, e]) => [l, ops.map(([ct, v]) => [ct, v + (barra.some(s => cruza(ct.a, ct.b, s)) ? 3 : 0)]), t, e]);   // a menos de 15 cm da porta só quando o resto é pior (em cima da linha do shaft)
      // principais: em cada pedaço com nome e em cada direção, a medida mais comprida entre as faixas largas (40% da mais larga ou mais)
      const grupos = new Map(); for (const k of por0) { const c = k[1][k[1].length >> 1][0], g = k[3] + ambEm([(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2]); (grupos.get(g) || grupos.set(g, []).get(g)).push(k); }
      const comp = k => Math.hypot(k[1][0][0].b[0] - k[1][0][0].a[0], k[1][0][0].b[1] - k[1][0][0].a[1]), classe = new Map();
      if (entrase) for (const ks of grupos.values()) { const w = Math.max(...ks.map(k => k[0])); classe.set(ks.filter(k => k[0] >= 0.4 * w).reduce((a, b) => comp(b) > comp(a) + 0.015 ? b : a), 'p'); }
      // sem parede de frente para medir (a do outro lado é inclinada): vale a parede inteira, de canto a canto
      if (entrase) for (const amb of new Set((nomes.get(l) || []).map(x => x[1]))) [d, n].forEach((u, e) => { if (grupos.has(e + amb)) return; const ks = por1.filter(k => k[1].length && k[3].sh == null && k[3].L > 1 && Math.abs(k[3].u[0] * u[0] + k[3].u[1] * u[1]) > 0.99 && ambEm(numero(k[1][0][0])) === amb); if (ks.length) classe.set(ks.reduce((a, b) => b[3].L > a[3].L ? b : a), 'p'); });
      // shafts: largura e profundidade, uma vez cada
      if (entrase) for (const k of por1) if (k[1].length && k[3].sh != null && !doShaft.has(k[3].sh)) { doShaft.add(k[3].sh); classe.set(k, 's'); }
      todas = por1.concat(por0).filter(k => k[1].length).map(k => [k[1][0][0], k[2]]);
      const ordem = k => 'psx'.indexOf(classe.get(k) || 'x');
      for (const k of por1.concat(por0).filter(k => k[1].length).sort((a, b) => (antigas ? ordem(a) - ordem(b) : 0) || a[0] - b[0])) por(k, classe.get(k) || 'x');
      doComodo.push(dessa);
    }
    if (o.classes) return o.classes;
    for (let v = 0; v < 3; v++) for (const it of escolher) { postas.splice(postas.indexOf(it.lugar), 1); it.lugar = it.melhor(it, postas); postas.push(it.lugar); }
    for (const { lugar: { ct, t }, velha, tipo, entra, g } of escolher) { if (t !== 0.5) ct.t = Math.round(t * 1000) / 1000; if (velha) { delete velha.t; const { a, b, off } = ct; Object.assign(velha, { a, b, off }, ct.t ? { t: ct.t } : {}); } entra(velha || ct, tipo, g); }
    // na ordem de medir: pedaço por pedaço, primeiro as de parede a parede, depois os trechos em volta do cômodo
    for (const dessa of doComodo) { const ordem = [...new Set(dessa.map(q => q.ct.amb))]; cotas.push(...dessa.sort((a, b) => ordem.indexOf(a.ct.amb) - ordem.indexOf(b.ct.amb) || a.tipo - b.tipo || (a.tipo ? a.ang - b.ang : 0)).map(q => q.ct)); }
    return cotas.concat(renomear(ja, R, P, textos, pecas, dentro));
  }
  /* parede movida no desenho: a ponta da cota que estava na face vai com ela (mesmo id, a medida feita continua). antes: AB2Editor.retratar
     de antes da mudança; d: o desenho agora. Muda as próprias cotas; devolve { n: quantas andaram, duvida: as que tinham mais de uma face na ponta }. */
  function acompanhar(antes, d, cotas) { const r = { n: 0, duvida: [] }, T = 0.006, E = globalThis.AB2Editor, fixa = (a, b) => E.dist(a, b) < 5e-4;
    const ls = d.linhas.filter(l => l.cat === 'parede' || l.cat === 'pilar' || l.cat === 'esquadria').map(l => { const o = antes.l.get(l.id) || l, L = E.dist(o.a, o.b) || 1; return { o, l, L, u: [(o.b[0] - o.a[0]) / L, (o.b[1] - o.a[1]) / L], foi: !fixa(o.a, l.a) || !fixa(o.b, l.b) }; });
    if (antes.ger !== d.ger || !ls.some(x => x.foi)) return r;
    for (const c of cotas) { const L = E.dist(c.a, c.b), u = [(c.b[0] - c.a[0]) / L, (c.b[1] - c.a[1]) / L]; if (!(L > 0.01)) continue; let duvida = false;
      // quanto a ponta p anda na direção da cota: até a nova posição da face em que ela estava
      const anda = p => { const s = [], na = ls.filter(x => Math.abs(u[0] * x.u[1] - u[1] * x.u[0]) > 0.3 && E.distSeg(p, x.o.a, x.o.b) < T); if (!na.some(x => x.foi)) return 0; const meio = na.filter(x => E.dist(p, x.o.a) > 0.01 && E.dist(p, x.o.b) > 0.01);
        for (const x of meio.length ? meio : na) { if (!x.foi) { s.push(0); continue; } const v = [x.l.b[0] - x.l.a[0], x.l.b[1] - x.l.a[1]], den = u[0] * v[1] - u[1] * v[0]; if (Math.abs(den) > 0.1 * Math.hypot(...v)) s.push(((x.l.a[0] - p[0]) * v[1] - (x.l.a[1] - p[1]) * v[0]) / den); }
        if (!s.length || s.some(v => Math.abs(v - s[0]) > 0.002)) { duvida = true; return 0; } return s[0]; };
      // cota de um trecho (shaft): as duas pontas na mesma face, que andou para o lado
      const rente = ls.filter(x => Math.abs(u[0] * x.u[1] - u[1] * x.u[0]) < 0.01 && E.distSeg(c.a, x.o.a, x.o.b) < T && E.distSeg(c.b, x.o.a, x.o.b) < T), lado = rente.map(x => x.foi ? (x.l.a[1] - x.o.a[1]) * u[0] - (x.l.a[0] - x.o.a[0]) * u[1] : 0), k = lado.length && lado.every(v => Math.abs(v - lado[0]) < 0.002) ? lado[0] : 0;
      const sa = anda(c.a), sb = anda(c.b), nl = L + sb - sa; if (duvida || nl < 0.05) { r.duvida.push(c); continue; } if (Math.abs(sa) + Math.abs(sb) + Math.abs(k) < 5e-4) continue;
      const vai = (p, s) => [r4(p[0] + u[0] * s - u[1] * k), r4(p[1] + u[1] * s + u[0] * k)]; c.a = vai(c.a, sa); c.b = vai(c.b, sb); r.n++; }
    return r; }
  // cotas com ponta fora de qualquer linha do desenho
  const soltas = (d, cotas) => cotas.filter(c => !c.disc && [c.a, c.b].some(p => !d.linhas.some(l => globalThis.AB2Editor.distSeg(p, l.a, l.b) < 0.015)));
  /* a cota sai na prancha e na fila? Completa: principais e shafts; Principais: só as principais. A que tem medida, a posta à mão e a
     que não se sabe de onde veio saem sempre. classes: o tipo das antigas, sem marca (propor com o.classes) */
  const sai = (c, so, medidas, classes) => { const g = c.g || (classes && classes.get(c.id)), m = medidas && medidas[c.id]; return !!(c.disc || c.mao || (m != null && m !== '') || !g || g === 'p' || (g === 's' && !so)); };
  const nova = (a, b, off, amb) => ({ id: novoId(), a: [r4(a[0]), r4(a[1])], b: [r4(b[0]), r4(b[1])], off: r4(off || 0), amb: amb || '' });
  // afastamento da linha de cota até o ponto p (com sinal, na normal da cota)
  const afastamento = (c, p) => { const dx = c.b[0] - c.a[0], dy = c.b[1] - c.a[1], L = Math.hypot(dx, dy) || 1; return r4(((p[0] - c.a[0]) * -dy + (p[1] - c.a[1]) * dx) / L); };
  // pontos da linha de cota (deslocada) e a normal
  function linha(c) { const dx = c.b[0] - c.a[0], dy = c.b[1] - c.a[1], L = Math.hypot(dx, dy) || 1, n = [-dy / L, dx / L], o = c.off || 0;
    return { p1: [c.a[0] + n[0] * o, c.a[1] + n[1] * o], p2: [c.b[0] + n[0] * o, c.b[1] + n[1] * o], n, L }; }
  // valor de projeto (cm), medida do apartamento e o texto da cota. O 0,02: meio centímetro (536,5) sobe sempre, mesmo gravado como 536,49
  function valor(c, uni) {
    const proj = Math.round(Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]) * 100 + 0.02), m = uni && uni.medidas ? uni.medidas[c.id] : undefined, real = m == null || m === '' ? null : +m;
    const mudou = real != null && Math.abs(real - proj) >= 0.5;
    return { proj, real, mudou, txt: real == null ? String(proj) : (fmt(real) + (mudou ? ' (proj. ' + proj + ')' : '')) };
  }
  const fmt = v => (Math.round(v * 10) / 10).toString().replace('.', ',');
  /* cotas no papel (API do jsPDF): linha fina, traços a 45° nas pontas, chamadas até as faces e o número em cima. A linha fica onde está
     no desenho; o número anda ao longo dela quando cairia em parede, nome ou outro número.
     A prancha vai para o cliente: sai só o valor (o medido, ou o de projeto se não foi medido), sem destaque de diferença.
     m (da prancha): { nomes(): escreve os nomes, depois das linhas; paredes: trechos; caixas: as dos nomes; limpar(caixa): fundo branco; pecas: caixas da louça } */
  // as cotas na folha (mm), cada uma com as posições (ts) que o número pode ter na linha
  function naFolha(X, Y, cotas, uni) { const its = [].concat(cotas).map(c => { const { p1, p2 } = linha(c), v = valor(c, uni), txt = v.real == null ? String(v.proj) : fmt(v.real), larg = larguraNum(txt), sg = [X(p1[0]), Y(p1[1]), X(p2[0]), Y(p2[1])], L = Math.hypot(sg[2] - sg[0], sg[3] - sg[1]) || 1;
      const ch = c.off ? [[X(c.a[0]), Y(c.a[1]), sg[0], sg[1]], [X(c.b[0]), Y(c.b[1]), sg[2], sg[3]]] : []; return { txt, larg, sg, L, ch, t: c.t || 0.5 }; });
    for (const it of its) { it.ts = [...new Set([it.t < 0 || it.t > 1 ? 0.5 : it.t, ...posicoes(it.L, it.larg, 1), ...Array.from({ length: 31 }, (x, i) => 0.05 + i * 0.03).filter(t => Math.min(t, 1 - t) * it.L > it.larg / 2 + 0.8)])]; it.q = caixaNum(it.sg, it.t = it.ts[0], it.larg, 1, true); } return its; }
  // por cota, as caixas [x0, y0, x1, y1] em que o número não pega parede: o nome do cômodo deixa pelo menos uma livre
  const lugaresNum = (X, Y, cotas, uni, paredes) => naFolha(X, Y, cotas, uni).map(it => it.ts.map(t => caixaNum(it.sg, t, it.larg, 1, true)).filter(q => !paredes.some(s => bate(q, s))).map(q => { const a = Math.abs(q.u[0]) * q.hw + Math.abs(q.u[1]) * q.hh, b = Math.abs(q.u[1]) * q.hw + Math.abs(q.u[0]) * q.hh; return [q.c[0] - a, q.c[1] - b, q.c[0] + a, q.c[1] + b]; }));
  function desenharPdf(pdf, X, Y, cotas, uni, PT, m) { m = m || {}; const its = naFolha(X, Y, cotas, uni), nomes = (m.caixas || []).flatMap(caixa);
    for (let volta = 0; volta < 3; volta++) for (const it of its.slice().sort((a, b) => a.L - b.L)) { const o = its.filter(x => x !== it), meio = { paredes: m.paredes || [], nums: o.flatMap(x => caixa(x.q)), nomes, pesoNome: 40, linhas: o.flatMap(x => [x.sg, ...x.ch]), caixas: it.L < it.larg + 9 ? null : m.pecas }; let bn = Infinity;
      for (const t of it.ts) { const q = caixaNum(it.sg, t, it.larg, 1, true), v = custoNum(q, meio) + Math.abs(t - it.ts[0]) * 0.4 + (t < 0 || t > 1 ? 0.3 : 0); if (v < bn - 1e-9) { bn = v; it.t = t; it.q = q; } } }
    pdf.setDrawColor(25, 25, 25);
    for (const { sg: [x1, y1, x2, y2], L, ch, t, larg } of its) { const ux = (x2 - x1) / L, uy = (y2 - y1) / L, f = (larg + 2) / L, a = t < 0 ? -f : 0, b = t > 1 ? 1 + f : 1;   // número depois da ponta: a linha vai até ele
      pdf.setLineWidth(0.13); pdf.line(x1 + (x2 - x1) * a, y1 + (y2 - y1) * a, x1 + (x2 - x1) * b, y1 + (y2 - y1) * b); pdf.setLineWidth(0.1); for (const s of ch) pdf.line(...s);
      pdf.setLineWidth(0.3); for (const [x, y] of [[x1, y1], [x2, y2]]) pdf.line(x - (ux - uy) * 0.8, y - (uy + ux) * 0.8, x + (ux - uy) * 0.8, y + (uy + ux) * 0.8); }
    if (m.nomes) m.nomes();
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(PT ? PT(LETRA) : 9); pdf.setTextColor(25, 25, 25);
    for (const { q, txt } of its) { if (m.limpar) m.limpar({ c: q.c, u: q.u, hw: q.hw - 0.5, hh: LETRA / 2 }); const h = LETRA / 2; pdf.text(txt, q.c[0] - q.u[1] * h, q.c[1] + q.u[0] * h, { align: 'center', angle: -Math.atan2(q.u[1], q.u[0]) * 180 / Math.PI }); }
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

  root.AB2Cotas = { lugaresNum, acompanhar, soltas, sai, renomear, propor, vaoDaPorta, nova, afastamento, linha, valor, desenharPdf, bate, raio, fmt, gravar, juntar, mesmas };
})(typeof window !== 'undefined' ? window : globalThis);
