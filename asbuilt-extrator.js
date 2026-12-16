/* As-built · extrator: IFCs da obra (arquitetura, estrutura, elétrica, hidráulica, gás) → modelo leve por pavimento.
   O modo campo e as pranchas usam só esse modelo; os IFCs ficam no computador.
   Entrada: os resultados de IFCReader.readIFC (ifc-leitor.js). Tudo em metros, nas coordenadas absolutas do projeto
   (os modelos precisam estar no mesmo sistema).

   Como cada parte é obtida:
   - Pavimentos: pelos nomes e cotas da arquitetura (cópias de pavimento valem pela cota).
   - Paredes: corte horizontal da malha de cada IfcWall a 1,00 m do piso. Revestimento e pintura costumam vir
     como paredes finas separadas; as paralelas e encostadas viram um "pano", que se move junto no campo.
   - Ambientes: a planta é rasterizada (paredes, estrutura, portas e janelas fechadas) e cada região fechada vira um ambiente.
   - Pontos: um por conjunto (tomada, interruptor, saída de água, ralo, registro, ponto de gás…), no pavimento da sua cota.
   - Apartamentos: um por quadro de distribuição (QD) da elétrica; os pontos da elétrica vão pela rede até o quadro,
     depois pelo ambiente e pela proximidade. Hidráulica e gás vão pelo recorte do apartamento. */
(function (root) {
  'use strict';
  const r3 = v => Math.round(v * 1000) / 1000;
  const SEC = 1.0;   // altura do corte da planta (m acima do piso da arquitetura)

  // corte de uma malha (triângulos) no plano z: segmentos [x1,y1,x2,y2]
  function cortar(pos, z, ox, oy) {
    const s = [];
    for (let i = 0; i < pos.length; i += 9) {
      const o = [];
      for (let k = 0; k < 3; k++) {
        const a = i + k * 3, b = i + ((k + 1) % 3) * 3, za = pos[a + 2] - z, zb = pos[b + 2] - z;
        if ((za < 0 && zb >= 0) || (za >= 0 && zb < 0)) { const t = za / (za - zb); o.push(pos[a] + (pos[b] - pos[a]) * t + ox, pos[a + 1] + (pos[b + 1] - pos[a + 1]) * t + oy); }
      }
      if (o.length === 4 && Math.hypot(o[2] - o[0], o[3] - o[1]) > 1e-4) s.push(o.map(r3));
    }
    return s;
  }
  // direção principal de um conjunto de segmentos (o mais comprido manda, ponderado pelo comprimento)
  function eixoDe(segs) {
    let best = null, bl = 0;
    for (const s of segs) { const l = Math.hypot(s[2] - s[0], s[3] - s[1]); if (l > bl) { bl = l; best = s; } }
    if (!best) return null;
    let dx = best[2] - best[0], dy = best[3] - best[1]; const l = Math.hypot(dx, dy); dx /= l; dy /= l;
    if (dx < -1e-6 || (Math.abs(dx) < 1e-6 && dy < 0)) { dx = -dx; dy = -dy; }
    const nx = -dy, ny = dx; let s0 = Infinity, s1 = -Infinity, n0 = Infinity, n1 = -Infinity;
    for (const s of segs) for (const [x, y] of [[s[0], s[1]], [s[2], s[3]]]) { const a = x * dx + y * dy, b = x * nx + y * ny; if (a < s0) s0 = a; if (a > s1) s1 = a; if (b < n0) n0 = b; if (b > n1) n1 = b; }
    return { d: [r3(dx), r3(dy)], s0: r3(s0), s1: r3(s1), n0: r3(n0), n1: r3(n1) };
  }
  const centro = bb => [(bb[0] + bb[3]) / 2, (bb[1] + bb[4]) / 2, (bb[2] + bb[5]) / 2];

  /* ---------------- raster da planta: ambientes ---------------- */
  function ambientes(paredes, aberturas, bb, passo) {
    const g = passo, x0 = bb[0] - 0.5, y0 = bb[1] - 0.5, W = Math.ceil((bb[2] - bb[0] + 1) / g), H = Math.ceil((bb[3] - bb[1] + 1) / g);
    const M = new Uint8Array(W * H);  // 1 = obstáculo
    const marcaSeg = s => { const n = Math.ceil(Math.hypot(s[2] - s[0], s[3] - s[1]) / (g / 2)) + 1;
      for (let i = 0; i <= n; i++) { const x = Math.floor((s[0] + (s[2] - s[0]) * i / n - x0) / g), y = Math.floor((s[1] + (s[3] - s[1]) * i / n - y0) / g); if (x >= 0 && y >= 0 && x < W && y < H) M[y * W + x] = 1; } };
    // preenche o contorno de cada elemento (par/ímpar por linha) e marca as bordas
    const preenche = segs => {
      let ya = Infinity, yb = -Infinity; for (const s of segs) { ya = Math.min(ya, s[1], s[3]); yb = Math.max(yb, s[1], s[3]); }
      for (let y = Math.floor((ya - y0) / g); y <= Math.floor((yb - y0) / g); y++) {
        const yc = y0 + (y + .5) * g, xs = [];
        for (const s of segs) { if ((s[1] <= yc) !== (s[3] <= yc)) xs.push(s[0] + (yc - s[1]) / (s[3] - s[1]) * (s[2] - s[0])); }
        xs.sort((a, b) => a - b);
        for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.floor((xs[k] - x0) / g); x <= Math.floor((xs[k + 1] - x0) / g); x++) if (x >= 0 && x < W && y >= 0 && y < H) M[y * W + x] = 1;
      }
      segs.forEach(marcaSeg);
    };
    paredes.forEach(p => preenche(p.sec));
    // portas e janelas fechadas: retângulo do corte (ou da caixa) no plano
    aberturas.forEach(a => { const e = a.ret; if (!e) return; for (let y = Math.floor((e[1] - y0) / g); y <= Math.floor((e[3] - y0) / g); y++) for (let x = Math.floor((e[0] - x0) / g); x <= Math.floor((e[2] - x0) / g); x++) if (x >= 0 && y >= 0 && x < W && y < H) M[y * W + x] = 1; });
    // fecha frestas de um pixel
    const D = M.slice(); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (M[y * W + x]) { D[y * W + x - 1] = D[y * W + x + 1] = D[(y - 1) * W + x] = D[(y + 1) * W + x] = 1; }
    // regiões livres (4-vizinhança)
    const lab = new Int32Array(W * H).fill(-1); const regs = []; const fila = new Int32Array(W * H);
    for (let i = 0; i < W * H; i++) {
      if (D[i] || lab[i] >= 0) continue;
      const id = regs.length; let n = 0, ini = 0, fim = 0, borda = false; fila[fim++] = i; lab[i] = id;
      while (ini < fim) { const c = fila[ini++]; n++; const x = c % W, y = (c - x) / W; if (x === 0 || y === 0 || x === W - 1 || y === H - 1) borda = true;
        if (x > 0 && !D[c - 1] && lab[c - 1] < 0) { lab[c - 1] = id; fila[fim++] = c - 1; } if (x < W - 1 && !D[c + 1] && lab[c + 1] < 0) { lab[c + 1] = id; fila[fim++] = c + 1; }
        if (y > 0 && !D[c - W] && lab[c - W] < 0) { lab[c - W] = id; fila[fim++] = c - W; } if (y < H - 1 && !D[c + W] && lab[c + W] < 0) { lab[c + W] = id; fila[fim++] = c + W; } }
      regs.push({ id, n, area: n * g * g, fora: borda });
    }
    return { g, x0, y0, W, H, lab, regs };
  }
  // região livre mais votada perto de (x,y) num raio r
  function regioesPerto(R, x, y, r) {
    const out = new Map(); const cx = Math.floor((x - R.x0) / R.g), cy = Math.floor((y - R.y0) / R.g), k = Math.ceil(r / R.g);
    for (let j = cy - k; j <= cy + k; j++) for (let i = cx - k; i <= cx + k; i++) { if (i < 0 || j < 0 || i >= R.W || j >= R.H) continue; const l = R.lab[j * R.W + i]; if (l < 0 || R.regs[l].fora) continue; const d = Math.hypot(i - cx, j - cy); out.set(l, (out.get(l) || 0) + 1 / (1 + d)); }
    return out;
  }
  // contorno de uma máscara (células) → polígono simplificado
  function contorno(R, dentro) {
    const { W, H, g, x0, y0 } = R; const ins = (x, y) => x >= 0 && y >= 0 && x < W && y < H && dentro(y * W + x);
    // arestas de fronteira orientadas (anti-horário por dentro) num mapa ponto → próximo
    const nx = new Map(); const key = (x, y) => x + ',' + y;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (!ins(x, y)) continue;
      if (!ins(x, y - 1)) nx.set(key(x, y), [x + 1, y]); if (!ins(x + 1, y)) nx.set(key(x + 1, y), [x + 1, y + 1]);
      if (!ins(x, y + 1)) nx.set(key(x + 1, y + 1), [x, y + 1]); if (!ins(x - 1, y)) nx.set(key(x, y + 1), [x, y]); }
    const polys = [];
    while (nx.size) { const [k0] = nx.keys(); let [x, y] = k0.split(',').map(Number); const p = []; let guard = 0;
      while (guard++ < 1e6) { const k = key(x, y); const n = nx.get(k); if (!n) break; nx.delete(k); p.push([x0 + x * g, y0 + y * g]); [x, y] = n; if (key(x, y) === k0) break; }
      if (p.length > 3) polys.push(simplifica(p, g * 0.75)); }
    polys.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
    return polys[0] ? polys[0].map(q => [r3(q[0]), r3(q[1])]) : [];
  }
  function area(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; }
  function simplifica(p, tol) { // Douglas-Peucker em polígono fechado
    if (p.length < 4) return p;
    const dp = (a, b) => { let md = 0, mi = -1; const [ax, ay] = p[a], [bx, by] = p[b % p.length]; const L = Math.hypot(bx - ax, by - ay) || 1e-9;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((bx - ax) * (ay - p[i][1]) - (ax - p[i][0]) * (by - ay)) / L; if (d > md) { md = d; mi = i; } }
      return md > tol ? dp(a, mi).concat(dp(mi, b).slice(1)) : [a, b]; };
    let far = 0, fd = 0; for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]); if (d > fd) { fd = d; far = i; } }
    const ix = dp(0, far).concat(dp(far, p.length).slice(1)); ix.pop();
    return ix.map(i => p[i % p.length]);
  }
  const dentroPoli = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; } return c; };

  /* ======================= extração em etapas =======================
     1. niveis(arq): os pavimentos do prédio, pelos nomes e cotas da arquitetura. Pavimentos repetidos
        (grupos do Revit) aparecem com o mesmo nome em cotas diferentes: vale a cota.
     2. planta(arq, nivel): paredes, panos, vãos e guarda-corpos cortados a 1,00 m do piso.
     3. estruturaPorNivel(est, niveis): pilares e paredes de concreto cortados na mesma altura de cada pavimento.
     4. lerDisciplina(dis, niveis, disc): os pontos de cada pavimento, separados pela COTA de cada peça (os
        pavimentos dentro dos IFCs de instalações nem sempre estão certos). A elétrica também dá os quadros (QD),
        que definem os apartamentos.
     5. montarPavimento(...): ambientes, recorte dos apartamentos e atribuição dos pontos. Usa só dados leves
        (os do passo 2 a 4), então pode ser refeito quando chega um arquivo novo (ex.: só a estrutura). */
  const NOME_DISC = { eletrica: 'elétrica', hidraulica: 'hidráulica', gas: 'instalação de gás' };

  function numeroPav(nome) {
    const s = String(nome || ''); let m = s.match(/(\d+)\s*[°ºo]?\s*pav/i) || s.match(/pav[a-z]*\s*[-_ ]?\s*(\d+)/i);
    if (m) return String(+m[1]);
    if (/t[ée]rreo/i.test(s)) return 'T'; if (/rooftop|ático|atico/i.test(s)) return 'R';
    return null;
  }
  const nomeDoNum = n => n === 'T' ? 'Térreo' : n === 'R' ? 'Rooftop' : n + 'º Pavimento';
  // pavimentos da arquitetura: {num, nome, elev, storeys:[ids], paredes}
  function niveis(arq) {
    const cW = new Map(); arq.elements.forEach(e => { if (/^IFCWALL/.test(e.type)) cW.set(e.storey, (cW.get(e.storey) || 0) + 1); });
    const porNum = new Map();
    for (const s of arq.storeys) { const n = numeroPav(s.name); if (!n) continue; const e = r3(s.elev); const c = porNum.get(n); if (!c || e < c.elev) porNum.set(n, { num: n, nome: nomeDoNum(n), elev: e }); }
    let L = [...porNum.values()].sort((a, b) => a.elev - b.elev);
    // sem nomes reconhecíveis: cada cota com paredes vira um pavimento
    if (!L.length) { const es = [...new Set(arq.storeys.filter(s => cW.get(s.id)).map(s => r3(s.elev)))].sort((a, b) => a - b); L = es.map((e, i) => ({ num: String(i + 1), nome: 'Pavimento ' + (i + 1), elev: e })); }
    // dois números na mesma cota (cópias): fica o 1º
    L = L.filter((l, i) => !L.some((o, j) => j < i && Math.abs(o.elev - l.elev) < 0.15));
    L.forEach(l => { l.storeys = []; l.paredes = 0; });
    for (const s of arq.storeys) { let best = null, bd = 0.16; for (const l of L) { const d = Math.abs(l.elev - s.elev); if (d < bd) { bd = d; best = l; } } if (best) { best.storeys.push(s.id); best.paredes += cW.get(s.id) || 0; } }
    return L;
  }
  // em que pavimento está a cota z: o mais alto com piso até 15 cm acima de z
  function nivelDaCota(L, z) { let r = null; for (const l of L) if (l.elev - 0.15 <= z) r = l; return r; }

  // panos: paredes paralelas encostadas (núcleo + revestimentos) viram uma parede só
  function panosDe(paredes) {
    const par = paredes.map((_, i) => i); const f = i => par[i] === i ? i : (par[i] = f(par[i]));
    for (let i = 0; i < paredes.length; i++) for (let j = i + 1; j < paredes.length; j++) {
      const a = paredes[i].ax, b = paredes[j].ax; if (Math.abs(a.d[0] * b.d[1] - a.d[1] * b.d[0]) > 0.02) continue;
      const nx = -a.d[1], ny = a.d[0]; let bn0 = Infinity, bn1 = -Infinity, bs0 = Infinity, bs1 = -Infinity;
      for (const s of paredes[j].sec) for (const [x, y] of [[s[0], s[1]], [s[2], s[3]]]) { const n = x * nx + y * ny, t = x * a.d[0] + y * a.d[1]; if (n < bn0) bn0 = n; if (n > bn1) bn1 = n; if (t < bs0) bs0 = t; if (t > bs1) bs1 = t; }
      const gapN = Math.max(a.n0 - bn1, bn0 - a.n1), sobre = Math.min(a.s1, bs1) - Math.max(a.s0, bs0);
      if (gapN < 0.012 && sobre > 0.05) { const ri = f(i), rj = f(j); if (ri !== rj) par[ri] = rj; }
    }
    const grupos = new Map(); paredes.forEach((p, i) => { const r = f(i); (grupos.get(r) || grupos.set(r, []).get(r)).push(p); });
    const panos = [...grupos.values()].map(ws => { const nucleo = ws.slice().sort((a, b) => b.larg - a.larg)[0]; const ax = eixoDe(ws.flatMap(w => w.sec));
      return { id: nucleo.id, tipo: nucleo.tipo, membros: ws.map(w => w.id), d: ax.d, s0: ax.s0, s1: ax.s1, n0: ax.n0, n1: ax.n1, esp: r3(ax.n1 - ax.n0) }; });
    return panos;
  }

  // paredes, panos e aberturas de um pavimento
  function planta(arq, nivel, opt) {
    opt = opt || {}; const oA = arq.origin, corte = opt.corte || SEC, zCorte = nivel.elev + corte;
    const st = new Set(nivel.storeys); const elsA = arq.elements.filter(e => st.has(e.storey) && e.pos);
    const paredes = [], aberturas = [], outros = [], loucas = [];
    for (const e of elsA) {
      // louças e metais ficam abaixo do corte: cortadas na altura delas (base, meio e topo), sem chuveiro e o que está no alto
      if (/IFCFLOWTERMINAL|IFCSANITARYTERMINAL/.test(e.type)) { const z0 = e.bb[2], h = e.bb[5] - z0; if (z0 + oA[2] > nivel.elev + 1.2 || h < 0.05) continue;
        const sec = [0.2, 0.6, 0.97].flatMap(f => cortar(e.pos, z0 + h * f, oA[0], oA[1])); if (sec.length) loucas.push({ id: e.gid, nome: partesNome(e.name).familia, sec }); continue; }
      if (e.bb[2] + oA[2] > zCorte + 0.01 || e.bb[5] + oA[2] < zCorte - 0.01) { if (!(e.type === 'IFCDOOR' || e.type === 'IFCWINDOW')) continue; }
      const sec = cortar(e.pos, zCorte - oA[2], oA[0], oA[1]);
      if (/^IFCWALL|IFCCURTAINWALL|IFCCOLUMN/.test(e.type)) {
        if (!sec.length) continue; const ax = eixoDe(sec); if (!ax) continue;
        const pr = (() => { try { return arq.props(e.eid); } catch (x) { return []; } })(); const P = k => (pr.find(p => p.k === k) || {}).v;
        paredes.push({ id: e.gid, tipo: partesNome(e.name).tipo, larg: +(P('Largura') || 0) || r3(ax.n1 - ax.n0), funcao: P('Função') || '', sec, ax });
      } else if (e.type === 'IFCDOOR' || e.type === 'IFCWINDOW') {
        const bb = e.bb; const ret = [bb[0] + oA[0], bb[1] + oA[1], bb[3] + oA[0], bb[4] + oA[1]].map(r3);
        aberturas.push({ id: e.gid, k: e.type === 'IFCDOOR' ? 'porta' : 'janela', nome: partesNome(e.name).tipo, sec, ret });
      } else if (sec.length && /IFCRAILING|IFCPLATE|IFCMEMBER|IFCSTAIR/.test(e.type)) outros.push({ id: e.gid, sec });
    }
    if (!paredes.length) return null;
    const panos = panosDe(paredes);
    const panoDe = new Map(); panos.forEach(p => p.membros.forEach(m => panoDe.set(m, p.id)));
    const bb = [Infinity, Infinity, -Infinity, -Infinity];
    paredes.forEach(p => p.sec.forEach(s => { bb[0] = Math.min(bb[0], s[0], s[2]); bb[1] = Math.min(bb[1], s[1], s[3]); bb[2] = Math.max(bb[2], s[0], s[2]); bb[3] = Math.max(bb[3], s[1], s[3]); }));
    return {
      corte, bbox: bb.map(r3), paredes: paredes.map(p => ({ id: p.id, pano: panoDe.get(p.id), tipo: p.tipo, larg: p.larg, sec: p.sec })), panos,
      aberturas: aberturas.filter(a => a.sec.length || a.ret).map(a => ({ id: a.id, k: a.k, nome: a.nome, sec: a.sec, ret: a.ret })), outros, loucas,
      arq: { arquivo: opt.nome || '', schema: arq.schema, pav: nivel.nome, elev: nivel.elev }
    };
  }

  /* anotações do projeto arquitetônico em DXF, já encaixado (coordenadas do IFC, em metros): só o que o IFC não tem.
     Camadas pelo nome: textos (nomes dos cômodos, forro, notas), etiquetas de esquadria, arcos das portas, mobiliário e
     equipamentos (desenho de fundo). Paredes, pilares, cotas e hachuras ficam de fora: vêm do IFC e do campo. */
  const CAM = { fundo: /m[oó]ve|mobili|layout|furn|equip|lou[cç]|bancad|sanit|metais/i, esq: /esquadr|porta|janela|door|window/i, fora: /cota|dim|hachur|hatch|parede|wall|pilar|column|estrut|viewport|forro|avista/i };
  function anotacoesDXF(ents, bb) {
    const em = (x, y) => x > bb[0] - 1 && x < bb[2] + 1 && y > bb[1] - 1 && y < bb[3] + 1, o = { textos: [], fundo: [], arcos: [] };
    for (const e of ents) {
      if (e.tipo === 'texto') { const t = e.texto.replace(/\s+\n\s*|\n/g, '\n').trim(); if (!t || /^LEADER_LINE$/i.test(t) || /cota|dim/i.test(e.camada) || !em(e.x, e.y)) continue;
        o.textos.push({ x: r3(e.x), y: r3(e.y), h: r3(e.h), rot: Math.round(e.rot * 1000) / 1000, t, esq: CAM.esq.test(e.camada) || /\b(OSSO|LUZ)\b/.test(t) }); continue; }
      const xs = e.pts.map(p => p[0]), ys = e.pts.map(p => p[1]); if (!em((Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2)) continue;
      const pts = e.pts.map(p => [r3(p[0]), r3(p[1])]);
      if (CAM.esq.test(e.camada) && !e.fechado && pts.length >= 5) { const a = pts[0], b = pts[pts.length - 1], m = pts[pts.length >> 1];   // arco de porta: centro = dobradiça
        const d = 2 * (a[0] * (m[1] - b[1]) + m[0] * (b[1] - a[1]) + b[0] * (a[1] - m[1])); if (Math.abs(d) < 1e-9) continue;
        const ux = ((a[0] ** 2 + a[1] ** 2) * (m[1] - b[1]) + (m[0] ** 2 + m[1] ** 2) * (b[1] - a[1]) + (b[0] ** 2 + b[1] ** 2) * (a[1] - m[1])) / d, uy = ((a[0] ** 2 + a[1] ** 2) * (b[0] - m[0]) + (m[0] ** 2 + m[1] ** 2) * (a[0] - b[0]) + (b[0] ** 2 + b[1] ** 2) * (m[0] - a[0])) / d;
        const r = Math.hypot(a[0] - ux, a[1] - uy); if (r > 0.4 && r < 1.4) o.arcos.push({ c: [r3(ux), r3(uy)], m, r: r3(r) }); continue; }
      if (CAM.fundo.test(e.camada) && !CAM.fora.test(e.camada)) o.fundo.push(pts);
    }
    return o;
  }
  // distribui as anotações: nome e forro dos cômodos, etiqueta e arco de cada vão, notas soltas
  const NAO_NOME = /FORRO|SANCA|H\s*=|Ø|AL[CÇ]AP|EXAUST|GRELHA|PROJE[CÇ]|VIGA|OSSO|LUZ|APTO|CONDENS|GUARDA|ABA |INC[EÊ]NDIO|MEDIDOR|LEADER|\d{2,}/i;
  function aplicarAnotacoes(an, amb, aberturas) {
    const usados = new Set(), notas = [];
    for (const a of amb) { const dentro = an.textos.filter(t => !t.esq && dentroPoli(t.x, t.y, a.poly));
      const nomes = dentro.filter(t => !NAO_NOME.test(t.t) && /[A-ZÀ-Ú]{3}/.test(t.t)).sort((p, q) => q.h - p.h);
      if (nomes.length) { a.nome = [...new Set(nomes.map(t => t.t.replace(/\s*\n\s*/g, ' ')))].join(' · '); nomes.forEach(t => usados.add(t)); }
      const fo = dentro.find(t => /FORRO/i.test(t.t) && /H\s*=\s*[\d,.]+/i.test(t.t)); if (fo) { a.forro = +fo.t.match(/H\s*=\s*([\d,.]+)/i)[1].replace(',', '.'); usados.add(fo); } }
    for (const t of an.textos.filter(t => t.esq)) { let best = null, bd = 1.5; for (const ab of aberturas) { if (!ab.ret) continue; const d = Math.hypot(t.x - (ab.ret[0] + ab.ret[2]) / 2, t.y - (ab.ret[1] + ab.ret[3]) / 2); if (d < bd) { bd = d; best = ab; } }
      if (best && (!best.tagD || bd < best.tagD)) { best.tag = t.t.replace(/\s*\n\s*/g, ' · '); best.tagD = bd; } usados.add(t); }
    for (const ab of aberturas) { delete ab.tagD; if (ab.k !== 'porta' || !ab.ret) continue; const cx = (ab.ret[0] + ab.ret[2]) / 2, cy = (ab.ret[1] + ab.ret[3]) / 2;
      const arc = an.arcos.filter(q => Math.hypot(q.c[0] - cx, q.c[1] - cy) < q.r + 0.15).sort((p, q) => Math.hypot(p.c[0] - cx, p.c[1] - cy) - Math.hypot(q.c[0] - cx, q.c[1] - cy))[0];
      if (arc) ab.giro = { h: arc.c, m: arc.m }; }
    for (const t of an.textos) if (!usados.has(t)) notas.push(t);
    return notas;
  }

  // estrutura cortada na altura do corte de cada pavimento. Se nada for cortado, tenta compensar uma diferença de
  // cota entre os modelos (estrutura modelada com outra origem vertical), pelos números dos pavimentos.
  function estruturaPorNivel(est, L, opt) {
    opt = opt || {}; const corte = opt.corte || SEC, oE = est.origin, avisos = [];
    const els = est.elements.filter(e => e.pos && e.bb && /^IFCCOLUMN|^IFCWALL|IFCBUILDINGELEMENTPROXY|IFCMEMBER/.test(e.type));
    const cortarEm = (z) => { const out = []; for (const e of els) { if (e.bb[2] + oE[2] > z || e.bb[5] + oE[2] < z) continue;
      const sec = cortar(e.pos, z - oE[2], oE[0], oE[1]); if (sec.length) out.push({ id: e.gid, tipo: /COLUMN/.test(e.type) ? 'pilar' : /WALL/.test(e.type) ? 'parede de concreto' : 'estrutura', sec }); } return out; };
    let dz = 0; const tot = () => L.reduce((s, l) => s + cortarEm(l.elev + corte + dz).length, 0);
    // pavimentos com o mesmo número nos dois modelos e cotas diferentes (> 20 cm, sempre a mesma diferença): compensa
    const difs = []; for (const s of est.storeys) { const k = numeroPav(s.name); const l = k && L.find(x => x.num === k); if (l) difs.push(s.elev - l.elev); }
    difs.sort((a, b) => a - b); const med = difs.length ? difs[Math.floor(difs.length / 2)] : 0;
    const coerente = difs.filter(d => Math.abs(d - med) < 0.1).length >= difs.length * 0.6;
    let n = tot();
    // só compensa se a cota corrigida cortar bem mais peças (nomes como "Teto do 3º" não podem enganar)
    if (Math.abs(med) > 0.2 && Math.abs(med) < 200 && coerente) { dz = med; const n1 = tot(); if (n1 <= 1.5 * n) { dz = 0; } else { n = n1; avisos.push('A estrutura está ' + Math.abs(med).toFixed(2).replace('.', ',') + ' m ' + (med > 0 ? 'acima' : 'abaixo') + ' da arquitetura (pelos nomes dos pavimentos); foi compensado.'); } }
    const por = new Map(); for (const l of L) por.set(l.num, cortarEm(l.elev + corte + dz));
    if (!n) { let z0 = Infinity, z1 = -Infinity; els.forEach(e => { z0 = Math.min(z0, e.bb[2] + oE[2]); z1 = Math.max(z1, e.bb[5] + oE[2]); });
      avisos.push(els.length ? 'Nenhum pilar da estrutura cruza a altura de corte dos pavimentos (estrutura entre ' + z0.toFixed(2).replace('.', ',') + ' e ' + z1.toFixed(2).replace('.', ',') + ' m). Confira se é o modelo certo.' : 'O IFC da estrutura não tem pilares nem paredes com geometria.'); }
    return { por, avisos, elementos: els.length, arquivo: opt.nome || '', schema: est.schema };
  }

  /* ---------------- classificação: elétrica ---------------- */
  const ehComponente = n => /n[ãa]o\s*list[aá]vel|espelho|m[óo]dulo/i.test(n);
  function tipoPonto(n, ifc) {
    const s = n.toLowerCase();
    if (/quadro de distribui|^qdc/.test(s)) return 'qd';
    if (/qgbt|medi[çc][ãa]o/.test(s)) return 'outro';
    if (/interfone/.test(s)) return 'interfone';
    if (/rj45|coaxial|placa_4x|telefon|l[óo]gica|opt17/.test(s)) return 'dados';
    if (/exaust/.test(s)) return 'exaustor';
    if (/campainha|pulsador|cigarra/.test(s)) return 'campainha';
    if (/ponto de for[çc]a|sa[íi]da de fio/.test(s)) return 'forca';
    if (/piso/.test(s) && /tomada/.test(s)) return 'tomada-piso';
    if (/tomada/.test(s) && /interrup|tecla|paralelo|simples/.test(s.replace(/^[^:]*:/, ''))) return 'misto';
    if (/tomada/.test(s)) return 'tomada';
    if (/interrup|tecla|paralelo|simples/.test(s)) return 'interruptor';
    if (/octogonal|4x4.*teto|teto/.test(s)) return 'luz';
    if (/caixa.*piso|piso.*caixa/.test(s)) return 'caixa-piso';
    if (/passagem/.test(s)) return 'passagem';
    if (/caixa/.test(s)) return 'caixa';
    return ifc === 'IFCFLOWTERMINAL' ? 'terminal' : 'outro';
  }
  // "Família:Tipo:123" → {familia, tipo}
  function partesNome(n) { const p = String(n || '').split(':'); if (p.length > 2 && /^\d+$/.test(p[p.length - 1])) p.pop(); return { familia: p[0] || '', tipo: p.slice(1).join(':') || p[0] || '' }; }
  const limpaConteudo = t => String(t || '').replace(/^\s*[a-z]\s*[.)]\s*/i, '').replace(/^\s*\d+[.-]\w*\s*/, '').trim();

  /* ---------------- leitura de uma disciplina ---------------- */
  // sistemas (IfcSystem) de cada elemento e portas livres (sem conexão)
  function redeDe(dis) {
    const F = dis.step; const sis = new Map();
    for (const id of F.of('IFCRELASSIGNSTOGROUP')) { const a = F.get(id).a; const gq = a[6] && F.get(a[6]); if (!gq || !/SYSTEM/.test(gq.type)) continue; const nm = String(gq.a[2] || '').trim(); if (!nm) continue;
      for (const o of a[4] || []) (sis.get(o.r) || sis.set(o.r, new Set()).get(o.r)).add(nm); }
    const portEl = new Map(), nPorts = new Map(); for (const id of F.of('IFCRELCONNECTSPORTTOELEMENT')) { const a = F.get(id).a; if (a[4] && a[5]) { portEl.set(a[4].r, a[5].r); nPorts.set(a[5].r, (nPorts.get(a[5].r) || 0) + 1); } }
    const ligadas = new Set(), pares = [];
    for (const id of F.of('IFCRELCONNECTSPORTS')) { const a = F.get(id).a; const p1 = a[4] && a[4].r, p2 = a[5] && a[5].r; ligadas.add(p1); ligadas.add(p2); const x = portEl.get(p1), y = portEl.get(p2); if (x && y) pares.push([x, y]); }
    const livres = new Map(); for (const [p, e] of portEl) if (!ligadas.has(p)) livres.set(e, (livres.get(e) || 0) + 1);
    return { sis, pares, livres, nPorts };
  }
  const nomeSistema = s => String(s || '').replace(/^unmep\s+(aqua|slope|pluv)\s*-\s*/i, '').replace(/^\.?dh_/i, '').replace(/_/g, ' ').trim();

  // elétrica de um pavimento: pontos (com caixas e módulos agrupados) e quadros
  function eletricaDoNivel(dis, elsD, R0, avisos) {
    const oD = dis.origin; const abs = e => { const c = centro(e.bb); return [c[0] + oD[0], c[1] + oD[1], c[2] + oD[2]]; };
    const circ = R0.sis;
    const refDe = e => { try { const pr = dis.props(e.eid); const r = pr.find(p => p.k === 'Reference' && /Common/.test(p.g)) || pr.find(p => p.k === 'Reference'); return r ? r.v : ''; } catch (x) { return ''; } };
    // rede: portas de conexão + peças que se tocam (2 cm) → grupos; o grupo com QD define o apartamento
    const idx = new Map(elsD.map((e, i) => [e.eid, i])); const pr2 = elsD.map((_, i) => i); const f2 = i => pr2[i] === i ? i : (pr2[i] = f2(pr2[i])); const u2 = (a, b) => { a = f2(a); b = f2(b); if (a !== b) pr2[a] = b; };
    for (const [x0, y0] of R0.pares) { const x = idx.get(x0), y = idx.get(y0); if (x != null && y != null) u2(x, y); }
    const tol = 0.02, cel = 0.5, G = new Map();
    elsD.forEach((e, i) => { for (let x = Math.floor((e.bb[0] - tol) / cel); x <= Math.floor((e.bb[3] + tol) / cel); x++) for (let y = Math.floor((e.bb[1] - tol) / cel); y <= Math.floor((e.bb[4] + tol) / cel); y++) { const k = x + ',' + y; (G.get(k) || G.set(k, []).get(k)).push(i); } });
    const toca = (a, b) => a.bb[0] - tol <= b.bb[3] && b.bb[0] - tol <= a.bb[3] && a.bb[1] - tol <= b.bb[4] && b.bb[1] - tol <= a.bb[4] && a.bb[2] - tol <= b.bb[5] && b.bb[2] - tol <= a.bb[5];
    const qdIdx = elsD.map((e, i) => tipoPonto(e.name, e.type) === 'qd' ? i : -1).filter(i => i >= 0); const ehQd = new Set(qdIdx);
    for (const l of G.values()) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { if (ehQd.has(l[i]) && ehQd.has(l[j])) continue; if (toca(elsD[l[i]], elsD[l[j]])) u2(l[i], l[j]); }
    // apartamentos: um por QD; posição = 1º número do nome do quadro
    const aptos = []; const aptoDoGrupo = new Map(); const usados = new Set();
    qdIdx.forEach(i => { const e = elsD[i]; const pn = partesNome(e.name); const m = (pn.tipo.match(/(\d+)/) || [])[1];
      let pos = m ? String(+m).padStart(2, '0') : ''; if (!pos || usados.has(pos)) { let k = 1; while (usados.has(String(k).padStart(2, '0'))) k++; pos = String(k).padStart(2, '0'); avisos.push('Quadro "' + pn.tipo + '" sem número único; ficou como posição ' + pos + '.'); }
      usados.add(pos); const c = abs(e); const a = { pos, qd: e.gid, qdNome: pn.tipo, x: r3(c[0]), y: r3(c[1]) }; aptos.push(a);
      const g = f2(i); if (aptoDoGrupo.has(g)) avisos.push('Os quadros ' + aptoDoGrupo.get(g).qdNome + ' e ' + pn.tipo + ' estão na mesma rede de eletrodutos.'); else aptoDoGrupo.set(g, a); });
    aptos.sort((a, b) => a.pos.localeCompare(b.pos, 'pt', { numeric: true }));
    const pontos = [], comps = [], caixas = [];
    elsD.forEach((e, i) => {
      const t = tipoPonto(e.name, e.type); const pn = partesNome(e.name); const c = abs(e);
      const via = aptoDoGrupo.get(f2(i)); const base = { eid: e.eid, id: e.gid, x: r3(c[0]), y: r3(c[1]), z0: r3(e.bb[2] + oD[2]), z1: r3(e.bb[5] + oD[2]), apto: via ? via.pos : null, via: via ? 'rede' : null };
      if (e.type === 'IFCFLOWSEGMENT' || /curva|cotovelo|luva|conector|eletroduto/i.test(pn.familia) && e.type === 'IFCFLOWFITTING' && !/caixa/i.test(e.name)) return;
      if (e.type === 'IFCFLOWFITTING') { caixas.push(Object.assign(base, { k: t, nome: pn.tipo, familia: pn.familia })); return; }
      if (ehComponente(e.name)) { comps.push(Object.assign(base, { nome: pn.tipo })); return; }
      let ct = limpaConteudo(refDe(e) || pn.tipo);
      if (t === 'interruptor' && !/interr|tecla/i.test(ct)) ct = 'Interruptor ' + ct.toLowerCase();
      else if (t === 'exaustor' && !/exaust/i.test(ct)) ct = 'Exaustor (' + ct.toLowerCase() + ')';
      else if (t === 'dados' && !/rj45|dados|l[óo]gica/i.test(ct)) ct = 'Dados · ' + ct.replace(/^[A-Z0-9]+-P[ÇC]-/i, '').replace(/_/g, ' ');
      pontos.push(Object.assign(base, { k: t, familia: pn.familia, nome: pn.tipo, conteudo: ct, circ: [...(circ.get(e.eid) || [])] }));
    });
    const perto = (a, b, d) => Math.hypot(a.x - b.x, a.y - b.y) < d && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > -0.02;
    for (const cx of caixas) {
      const p = pontos.find(p => !p.caixa && perto(p, cx, 0.12));
      if (p) { p.caixa = cx.id; p.z0 = Math.min(p.z0, cx.z0); p.z1 = Math.max(p.z1, cx.z1); if (!p.apto && cx.apto) { p.apto = cx.apto; p.via = 'rede'; } continue; }
      const dim = ((cx.familia + ' ' + cx.nome).match(/(\d)\s*x\s*(\d)/) || []).slice(1, 3).join('x');
      const rot = { luz: 'Ponto de luz', passagem: 'Caixa de passagem', 'caixa-piso': 'Caixa de piso' }[cx.k] || 'Caixa';
      pontos.push(Object.assign(cx, { conteudo: rot + (/octogonal/i.test(cx.familia) ? ' · caixa octogonal' : '') + (dim ? ' ' + dim : '') + (/drywall/i.test(cx.familia) ? ' (drywall)' : ''), circ: [...(circ.get(cx.eid) || [])] }));
    }
    let soltos = 0;
    for (const m of comps) { let best = null, bd = 0.15; for (const p of pontos) { const d = Math.hypot(p.x - m.x, p.y - m.y) + Math.max(0, Math.max(p.z0, m.z0) - Math.min(p.z1, m.z1)); if (d < bd) { bd = d; best = p; } }
      if (best) { (best.mods = best.mods || []).push(m.id); (circ.get(m.eid) || []).forEach(c => { if (!best.circ.includes(c)) best.circ.push(c); }); if (!best.apto && m.apto) { best.apto = m.apto; best.via = 'rede'; } } else soltos++; }
    if (soltos) avisos.push(soltos + ' módulo(s) não listável(is) sem conjunto a menos de 15 cm (ignorados).');
    return { pontos: pontos.filter(p => p.k !== 'outro').map(p => { delete p.eid; return p; }), aptos, modulos: comps.length };
  }

  /* ---------------- classificação: hidráulica e gás ---------------- */
  const bitola = n => { const m = String(n).match(/(\d+(?:[.,]\d+)?\s*\/\s*\d+|\d+(?:\.\d+\/\d+)?)\s*["”]/); return m ? m[1].replace(/\s/g, '') + '"' : ''; };
  function aparelhoDe(n) { const t = partesNome(n).tipo.replace(/^unmep\s*(-\s*)?/i, ''); const m = t.match(/^[A-Z]{2,5}\s*-\s*(.+)$/); let s = (m ? m[1] : t).replace(/\s*\d+$/, '').trim();
    if (/peça gen/i.test(s) || !s || /^[\d\s/.,-]*$/.test(s)) s = partesNome(n).familia.replace(/^UnMEP_|^PH_(AF|AQ|ESG)_/gi, '').replace(/Peça Genérica.*$/i, '').replace(/_/g, ' ').trim();
    return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replace(/higienica/, 'higiênica'); }
  // classe de um elemento de hidráulica (null = não é ponto)
  function tipoHid(e, sis, livres, zRel) {
    const n = e.name, s = [...(sis || [])].join(' '), fam = partesNome(n).familia;
    if (/NAOUTILIZAR/i.test(n) || e.type === 'IFCFLOWSEGMENT') return null;
    const q = /AAQ|quente/i.test(s) || /_AQ_/.test(fam), esg = /esgoto|gordura/i.test(s) || /_ESG_/.test(fam), pluv = /pluv|DAC/i.test(s);
    if (/hidr[oô]metro/i.test(n)) return ['hidrometro', 'Hidrômetro ' + (q ? 'água quente' : 'água fria')];
    if (/registro de gaveta/i.test(n)) return ['registro', 'Registro de gaveta ' + bitola(n) + (q ? ' · água quente' : ' · água fria')];
    if (/monocomando|registro de press/i.test(n)) return ['registro', (/monocomando/i.test(n) ? 'Registro monocomando ' : 'Registro de pressão ') + bitola(n)];
    if (/v[aá]lvula de esfera/i.test(n)) return ['registro', 'Válvula de esfera ' + bitola(n) + (q ? ' · água quente' : ' · água fria')];
    if (/caixa sifonada/i.test(n)) return ['caixa-sifonada', 'Caixa sifonada ' + (partesNome(n).familia.match(/\d+\s*x\s*\d+(\s*x\s*\d+)?/) || [''])[0].replace(/\s/g, '')];
    if (/caixa de gordura/i.test(n)) return ['caixa-sifonada', 'Caixa de gordura'];
    if (/ralo/i.test(n)) return ['ralo', /linear/i.test(n) ? 'Ralo linear' : 'Ralo'];
    if (e.type === 'IFCFLOWTERMINAL') { if (/ventila/i.test(s)) return null; return [esg ? 'esgoto' : q ? 'agua-quente' : 'agua', 'APARELHO']; }
    if (e.type !== 'IFCFLOWFITTING') return null;
    if (pluv) return livres && zRel > 0.3 ? ['dreno', 'Dreno (ar-condicionado)'] : null;
    if (esg && !/ventila/i.test(s)) return livres && zRel > 0.03 && zRel < 1.6 ? ['esgoto', 'Ponto de esgoto'] : null;
    if (/bucha de lat|rosca f[eê]mea|com rosca/i.test(fam)) return [q ? 'agua-quente' : 'agua', (q ? 'Água quente ' : 'Água fria ') + (bitola(n) || '')];
    if (/_(cap|plug)\b|:cap|cap:/i.test(fam) && zRel > 0.03) return [q ? 'agua-quente' : 'agua', (q ? 'Água quente' : 'Água fria') + ' · espera com cap'];
    return null;
  }
  function tipoGas(e, sis) {
    const n = e.name, s = [...(sis || [])].join(' ');
    if (e.type === 'IFCFLOWSEGMENT') return null;
    if (/ventila/i.test(s) || /grelha|terminal tipo/i.test(n)) return /grelha|terminal/i.test(n) ? ['ventilacao', /grelha/i.test(n) ? 'Grelha de ventilação' : 'Terminal de exaustão'] : null;
    if (/medidor/i.test(n) && !/abrigo/i.test(n)) return ['medidor', 'Medidor de gás ' + (partesNome(n).familia.match(/G\s*\d+(?:[.,]\d+)?/i) || [''])[0]];
    if (/regulador/i.test(n)) return ['regulador', 'Regulador de pressão'];
    if (/v[aá]lvula|registro/i.test(n)) return ['registro-gas', 'Registro de gás ' + bitola(n)];
    if (/cotovelo f[eê]mea|bico|ponto de g/i.test(n)) return ['gas', 'Ponto de gás ' + bitola(n)];
    return null;
  }
  function hidGasDoNivel(dis, elsD, R0, disciplina, nivel) {
    const oD = dis.origin; const pontos = [], terminais = [];
    for (const e of elsD) {
      const zRel = e.bb[2] + oD[2] - nivel.elev; const sis = R0.sis.get(e.eid);
      const t = disciplina === 'gas' ? tipoGas(e, sis) : tipoHid(e, sis, R0.livres.get(e.eid) || 0, zRel); if (!t) continue;
      const c = centro(e.bb); const pn = partesNome(e.name);
      const p = { id: e.gid, k: t[0], x: r3(c[0] + oD[0]), y: r3(c[1] + oD[1]), z0: r3(e.bb[2] + oD[2]), z1: r3(e.bb[5] + oD[2]), familia: pn.familia, nome: pn.tipo, conteudo: t[1].trim(), circ: [...(sis || [])].map(nomeSistema), apto: null, via: null };
      if (t[1] === 'APARELHO') { p.aparelho = aparelhoDe(e.name); terminais.push(p); } else pontos.push(p);
    }
    // aparelhos (peças genéricas): dão nome à saída mais perto; sem saída perto, viram ponto
    for (const t of terminais) { let best = null, bd = t.k === 'esgoto' ? 0.6 : 0.4;
      for (const p of pontos) { if (p.aparelho || (t.k === 'esgoto' ? p.k !== 'esgoto' : p.k !== t.k)) continue; const d = Math.hypot(p.x - t.x, p.y - t.y); if (d < bd) { bd = d; best = p; } }
      if (best) { best.aparelho = t.aparelho; best.conteudo = best.conteudo.replace(/\s*$/, '') + ' · ' + t.aparelho; }
      else pontos.push(Object.assign(t, { conteudo: (t.k === 'esgoto' ? 'Esgoto' : t.k === 'agua-quente' ? 'Água quente' : 'Água fria') + ' · ' + t.aparelho })); }
    // saídas repetidas no mesmo lugar (joelho + tê da mesma saída): fica uma
    const out = []; for (const p of pontos) { if (out.some(o => o.k === p.k && Math.hypot(o.x - p.x, o.y - p.y) < 0.03 && Math.abs(o.z0 - p.z0) < 0.05)) continue; out.push(p); }
    return { pontos: out };
  }

  // lê uma disciplina: elementos separados por pavimento pela cota (elétrica: base da peça; hidráulica e gás: topo)
  async function lerDisciplina(dis, L, disciplina, opt) {
    opt = opt || {}; const prog = opt.onProgress || (async () => {}); const oD = dis.origin, avisos = [];
    const R0 = redeDe(dis); const grupos = new Map();
    for (const e of dis.elements) { if (!e.bb) continue; const z = (disciplina === 'eletrica' ? e.bb[2] : e.bb[5]) + oD[2]; const l = nivelDaCota(L, z); if (!l) continue; (grupos.get(l.num) || grupos.set(l.num, []).get(l.num)).push(e); }
    const por = new Map(); let k = 0;
    for (const l of L) { const els = grupos.get(l.num); if (!els || els.length < 5) continue;
      await prog('Pontos do ' + l.nome, k++ / L.length);
      const av = []; const r = disciplina === 'eletrica' ? eletricaDoNivel(dis, els, R0, av) : hidGasDoNivel(dis, els, R0, disciplina, l);
      if (!r.pontos.length) continue;
      // nível da disciplina: o pavimento do próprio arquivo mais perto do piso da arquitetura
      let nd = null, bd = 0.3; for (const s of dis.storeys) { const d = Math.abs(s.elev - l.elev); if (d < bd) { bd = d; nd = s; } }
      r.nivel = { nome: nd ? nd.name : l.nome, elev: r3(nd ? nd.elev : l.elev) }; r.avisos = av; r.elementos = els.length;
      por.set(l.num, r); }
    if (!por.size) avisos.push('Nenhum ponto de ' + (NOME_DISC[disciplina] || disciplina) + ' encontrado nas cotas dos pavimentos da arquitetura. Confira se os modelos usam as mesmas coordenadas.');
    return { por, avisos, schema: dis.schema, arquivo: opt.nome || '' };
  }

  /* ---------------- montagem de um pavimento ---------------- */
  // pl: planta; est: estrutura (lista); ele: {pontos, aptos} da elétrica deste pavimento (ou emprestada de outro);
  // outros: {hidraulica:{pontos}, gas:{pontos}}. Devolve a base (planta + estrutura + apartamentos) e os pontos de cada disciplina.
  function montarPavimento(pl, est, ele, outros, opt) {
    opt = opt || {}; const avisos = [];
    const R = ambientes(pl.paredes.concat(pl.outros || [], est || []), pl.aberturas, pl.bbox, 0.05);
    // elétrica emprestada de outro pavimento (ele.emprestada): serve só para recortar os apartamentos
    const pontosE = (ele.pontos || []).map(p => Object.assign({}, p, p.via === 'rede' ? {} : { apto: null, via: null }));
    const aptos = (ele.aptos || []).map(a => ({ pos: a.pos, qd: a.qd, qdNome: a.qdNome, x: a.x, y: a.y }));
    const votos = new Map();
    const regPerto = new Map(); pontosE.forEach(p => regPerto.set(p.id, regioesPerto(R, p.x, p.y, 0.3)));
    pontosE.forEach(p => { if (!p.apto) return; for (const [l, w] of regPerto.get(p.id)) { const v = votos.get(l) || votos.set(l, new Map()).get(l); v.set(p.apto, (v.get(p.apto) || 0) + w); } });
    aptos.forEach(a => { for (const [l, w] of regioesPerto(R, a.x, a.y, 0.4)) { const v = votos.get(l) || votos.set(l, new Map()).get(l); v.set(a.pos, (v.get(a.pos) || 0) + 5 * w); } });
    const regApto = new Map(); for (const [l, v] of votos) { const tot = [...v.values()].reduce((s, x) => s + x, 0); const [pos, w] = [...v.entries()].sort((a, b) => b[1] - a[1])[0]; if (w / tot > 0.6 && R.regs[l].area > 0.3) regApto.set(l, pos); }
    // cômodos sem ponto (quarto vazio, closet, varanda): entram no apartamento do cômodo vizinho pela porta.
    // Só quando todas as portas dele dão para um único apartamento (o hall do prédio, com portas de vários, fica de fora).
    const vizPorta = new Map();
    pl.aberturas.forEach(ab => { if (ab.k !== 'porta' || !ab.ret) return; const e = ab.ret, m = 0.15, ls = new Set();
      for (let j = Math.floor((e[1] - m - R.y0) / R.g); j <= Math.floor((e[3] + m - R.y0) / R.g); j++) for (let i = Math.floor((e[0] - m - R.x0) / R.g); i <= Math.floor((e[2] + m - R.x0) / R.g); i++) {
        if (i < 0 || j < 0 || i >= R.W || j >= R.H) continue; const l = R.lab[j * R.W + i]; if (l >= 0 && !R.regs[l].fora && R.regs[l].area > 0.3) ls.add(l); }
      for (const l of ls) for (const o of ls) if (l !== o) (vizPorta.get(l) || vizPorta.set(l, new Set()).get(l)).add(o); });
    for (let mudou = true; mudou;) { mudou = false;
      for (const [l, vs] of vizPorta) { if (regApto.has(l) || votos.has(l)) continue; const ap = new Set([...vs].map(v => regApto.get(v)).filter(Boolean));
        if (ap.size === 1) { regApto.set(l, [...ap][0]); mudou = true; } } }
    const semApto = [];
    for (const p of pontosE) { if (p.apto) continue; const c = new Map(); for (const [l, w] of regPerto.get(p.id)) { const a = regApto.get(l); if (a) c.set(a, (c.get(a) || 0) + w); }
      const best = [...c.entries()].sort((a, b) => b[1] - a[1])[0]; if (best) { p.apto = best[0]; p.via = 'ambiente'; } else semApto.push(p); }
    for (const p of semApto) { let best = null, bd = 3; for (const q of pontosE) { if (!q.apto || q.via === 'proximidade') continue; const d = Math.hypot(p.x - q.x, p.y - q.y); if (d < bd) { bd = d; best = q; } }
      if (best) { p.apto = best.apto; p.via = 'proximidade'; } }
    // recorte de cada apartamento: os seus cômodos + o que está em volta. Nunca entra num cômodo de outro apartamento.
    //  - poly (desenho da prancha): até 30 cm por paredes e pilares, só deste apto (a parede de divisa entra inteira nos dois
    //    lados), mais até 60 cm por paredes e vãos livres que não são de apartamento (folga entre revestimento e parede,
    //    shaft, rua, corredor), aí dividido com os vizinhos pelo meio (folga entre duas paredes de divisa não pega a do vizinho);
    //  - divisa (lote para hidráulica e gás): até 30 cm só por paredes, dividido com os vizinhos pelo meio, sem sobrepor.
    // sacada: vão livre (não é de apartamento nem rua) cercado por guarda-corpo e com porta ou janela para um cômodo de
    // apartamento. Pode ser corrida, passando por vários apartamentos: é dividida entre eles pela proximidade.
    const cel = (x, y) => { const i = Math.floor((x - R.x0) / R.g), j = Math.floor((y - R.y0) / R.g); return i < 0 || j < 0 || i >= R.W || j >= R.H ? -1 : j * R.W + i; };
    const labsPerto = (x, y, r) => { const o = new Set(); for (let dy = -r; dy <= r; dy += R.g) for (let dx = -r; dx <= r; dx += R.g) { const c = cel(x + dx, y + dy); if (c >= 0 && R.lab[c] >= 0) o.add(R.lab[c]); } return o; };
    const comGuarda = new Set();
    (pl.outros || []).forEach(o => o.sec.forEach(q => { const n = Math.ceil(Math.hypot(q[2] - q[0], q[3] - q[1]) / R.g) + 1;
      for (let i = 0; i <= n; i++) labsPerto(q[0] + (q[2] - q[0]) * i / n, q[1] + (q[3] - q[1]) * i / n, 2 * R.g).forEach(l => comGuarda.add(l)); }));
    const sacadas = new Set();
    pl.aberturas.forEach(ab => { if (!ab.ret) return; const e = ab.ret, ls = new Set(); for (let y = e[1] - 0.15; y <= e[3] + 0.15; y += R.g) for (let x = e[0] - 0.15; x <= e[2] + 0.15; x += R.g) { const c = cel(x, y); if (c >= 0 && R.lab[c] >= 0) ls.add(R.lab[c]); }
      if (![...ls].some(l => regApto.has(l))) return;
      for (const l of ls) if (!regApto.has(l) && !R.regs[l].fora && R.regs[l].area > 0.3 && comGuarda.has(l)) sacadas.add(l); });
    // livre(l): 0 = não entra; 1 = entra até o limite k. Sacada: só quando todos crescem juntos (so == null), sem limite,
    // dividida pelo meio entre os vizinhos, e mais 20 cm depois dela (o guarda-corpo)
    const idx = new Map(aptos.map((a, i) => [a.pos, i]));
    // cada célula guarda a célula de cômodo mais perto em linha reta (src), corrigida quando um vizinho traz uma mais perto,
    // e fica com o apartamento dela: sem isso, no empate quem vem antes na fila ganha sempre e a divisão escorrega para o lado
    const d2 = (a, b) => { const ax = a % R.W, bx = b % R.W, ay = (a - ax) / R.W, by = (b - bx) / R.W; return (ax - bx) ** 2 + (ay - by) ** 2; };
    const crescer = (so, k, livre) => { const dono = new Int16Array(R.W * R.H).fill(-1), dist = new Uint16Array(R.W * R.H), src = new Int32Array(R.W * R.H).fill(-1), fila = [];
      for (let i = 0; i < dono.length; i++) { const l = R.lab[i]; if (l < 0 || !regApto.has(l)) continue; const ai = idx.get(regApto.get(l)); if (ai == null || (so != null && ai !== so)) continue; dono[i] = ai; src[i] = i; fila.push(i); }
      for (let h = 0; h < fila.length; h++) { const c = fila[h], naSacada = R.lab[c] >= 0 && sacadas.has(R.lab[c]); if (dist[c] >= k && !naSacada) continue; const x = c % R.W, y = (c - x) / R.W;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if ((!dx && !dy) || xx < 0 || yy < 0 || xx >= R.W || yy >= R.H) continue;
          const n = yy * R.W + xx, l = R.lab[n], v = l < 0 ? 1 : regApto.has(l) ? 0 : sacadas.has(l) ? (so == null ? 2 : 0) : livre(l); if (!v) continue;
          if (dono[n] >= 0 && (src[n] === src[c] || d2(n, src[c]) >= d2(n, src[n]))) continue;
          dono[n] = dono[c]; src[n] = src[c]; dist[n] = v === 2 ? Math.min(dist[c], k) : naSacada ? Math.max(dist[c], k - 4) : dist[c] + 1; fila.push(n); } }
      return dono; };
    const k30 = Math.round(0.3 / R.g), lote = crescer(null, k30, () => 0), perto = crescer(null, 2 * k30, () => 1);
    aptos.forEach((a, ai) => {
      const regs = [...regApto.entries()].filter(([, p]) => p === a.pos).map(([l]) => l);
      const meu = crescer(ai, k30, () => 0); a.poly = contorno(R, i => meu[i] === ai || perto[i] === ai); a.divisa = contorno(R, i => lote[i] === ai);
      a.ambientes = regs.length; a.area = r3(regs.reduce((s, l) => s + R.regs[l].area, 0));
      if (!a.poly.length) avisos.push('Não foi possível recortar o apartamento da posição ' + a.pos + ' (sem ambientes fechados).');
    });
    const amb = []; for (const [l, pos] of regApto) { const reg = R.regs[l]; if (reg.area < 0.8) continue; amb.push({ id: 'r' + l, apto: pos, area: r3(reg.area), poly: contorno(R, i => R.lab[i] === l) }); }
    // anotações do DXF (nomes, forro, esquadrias, portas, notas, mobiliário)
    const aberturas = pl.aberturas.map(a => Object.assign({}, a)); let notas = [], fundo = [];
    if (pl.anot) { notas = aplicarAnotacoes(pl.anot, amb, aberturas); fundo = pl.anot.fundo; }
    // pano (parede) de cada ponto: o mais perto, até 12 cm da face
    const hospedar = pts => { for (const p of pts) { let best = null, bd = 0.12; delete p.pano;
      for (const pn of pl.panos) { const s = p.x * pn.d[0] + p.y * pn.d[1], n = p.x * -pn.d[1] + p.y * pn.d[0]; if (s < pn.s0 - 0.05 || s > pn.s1 + 0.05) continue; const d = n < pn.n0 ? pn.n0 - n : n > pn.n1 ? n - pn.n1 : 0; if (d < bd) { bd = d; best = pn; } }
      if (best) p.pano = best.id; } return pts; };
    if (ele.emprestada) { for (let i = aptos.length - 1; i >= 0; i--) if (!aptos[i].poly.length) aptos.splice(i, 1); avisos.length = 0; }
    const pontos = ele.emprestada ? {} : { eletrica: hospedar(pontosE) };
    // hidráulica e gás: pelo polígono do apartamento; fora dele, pelo apartamento mais perto (até 40 cm: ponto na face de fora da parede)
    const distPoli = (x, y, P) => { let m = Infinity; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; const L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1e-9; const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / L2)); m = Math.min(m, Math.hypot(x - a[0] - t * (b[0] - a[0]), y - a[1] - t * (b[1] - a[1]))); } return m; };
    for (const [disc, d] of Object.entries(outros || {})) { if (!d) continue; let comum = 0;
      const pts = d.pontos.map(p => { const q = Object.assign({}, p); const a = aptos.find(a => a.divisa.length && dentroPoli(q.x, q.y, a.divisa));
        if (a) { q.apto = a.pos; q.via = 'planta'; } else { let best = null, bd = 0.4; for (const b of aptos) { if (!b.divisa.length) continue; const dd = distPoli(q.x, q.y, b.divisa); if (dd < bd) { bd = dd; best = b; } } if (best) { q.apto = best.pos; q.via = 'proximidade'; } else { q.apto = null; comum++; } }
        return q; });
      pontos[disc] = hospedar(pts); if (comum) avisos.push(comum + ' ponto(s) de ' + NOME_DISC[disc] + ' fora dos apartamentos (áreas comuns, shafts): não entram nas pranchas.'); }
    const base = Object.assign({}, pl, { estrutura: est || [], ambientes: amb, aptos, aberturas, notas, fundo });
    if (opt.depurar) opt.depurar({ R, regApto, perto, lote, sacadas });
    return { base, pontos, avisos };
  }

  /* ---------------- comparação entre pavimentos ---------------- */
  // pontos e pilares de uma posição num pavimento contra o de referência
  function comparar(A, B, pos) {
    const pa = A.pontos.filter(p => p.apto === pos), pb = B.pontos.filter(p => p.apto === pos);
    const usados = new Set(); let iguais = 0; const desl = [], aMais = [], aMenos = [];
    const pares = []; pa.forEach((p, i) => pb.forEach((q, j) => { if (p.k !== q.k) return; const d = Math.hypot(p.x - q.x, p.y - q.y); if (d < 0.6) pares.push([d, i, j]); }));
    pares.sort((a, b) => a[0] - b[0]); const ua = new Set();
    for (const [d, i, j] of pares) { if (ua.has(i) || usados.has(j)) continue; ua.add(i); usados.add(j); const p = pa[i], q = pb[j];
      const dz = Math.round(((q.z0 + q.z1) / 2 - B.nivel.elev - ((p.z0 + p.z1) / 2 - A.nivel.elev)) * 100);
      if (d > 0.02 || Math.abs(dz) > 2) desl.push({ conteudo: q.conteudo, cm: Math.round(d * 100), dz }); else iguais++; }
    pb.forEach((q, j) => { if (!usados.has(j)) aMais.push(q.conteudo); }); pa.forEach((p, i) => { if (!ua.has(i)) aMenos.push(p.conteudo); });
    return { iguais, deslocados: desl, aMais, aMenos };
  }
  function compararEstrutura(ea, eb, poly) {
    const caixa = e => { let b = [Infinity, Infinity, -Infinity, -Infinity]; e.sec.forEach(s => { b[0] = Math.min(b[0], s[0], s[2]); b[1] = Math.min(b[1], s[1], s[3]); b[2] = Math.max(b[2], s[0], s[2]); b[3] = Math.max(b[3], s[1], s[3]); }); return b; };
    const dentroA = b => !poly || !poly.length || dentroPoli((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, poly);
    const A = (ea || []).map(caixa).filter(dentroA), B = (eb || []).map(caixa).filter(dentroA); const out = [];
    for (const b of B) { const a = A.find(a => Math.hypot((a[0] + a[2]) / 2 - (b[0] + b[2]) / 2, (a[1] + a[3]) / 2 - (b[1] + b[3]) / 2) < 0.5);
      const dim = x => Math.round((x[2] - x[0]) * 100) + '×' + Math.round((x[3] - x[1]) * 100);
      if (!a) out.push('pilar novo ' + dim(b)); else if (dim(a) !== dim(b)) out.push('pilar ' + dim(a) + ' → ' + dim(b)); }
    return out;
  }

  /* ---------------- extração antiga (1 pavimento, 2 arquivos): mantida para compatibilidade ---------------- */
  async function extrair(arq, dis, opt) {
    opt = opt || {}; const disciplina = opt.disciplina || 'eletrica';
    const L = niveis(arq); const D = await lerDisciplina(dis, L, disciplina, {});
    const num = [...D.por.keys()][0]; if (!num) throw new Error('Nenhum ponto encontrado.');
    const l = L.find(x => x.num === num); const pl = planta(arq, l, { nome: opt.nomeArq }); if (!pl) throw new Error('Sem paredes no ' + l.nome + '.');
    const est = opt.estrutura ? estruturaPorNivel(opt.estrutura, [l]).por.get(num) : [];
    const r = D.por.get(num); const m = montarPavimento(pl, est, disciplina === 'eletrica' ? r : { pontos: [], aptos: [] }, disciplina === 'eletrica' ? {} : { [disciplina]: r });
    return Object.assign({}, m.base, { v: 1, disciplina, pontos: m.pontos[disciplina], niveis: [{ id: 'dis', nome: 'Nível da ' + NOME_DISC[disciplina] + ' (' + r.nivel.nome + ')', elev: r.nivel.elev }, { id: 'arq', nome: 'Nível da arquitetura (' + l.nome + ')', elev: l.elev }], avisos: m.avisos });
  }

  root.AsBuiltExtrator = { anotacoesDXF, aplicarAnotacoes, niveis, panosDe, eixoDe, numeroPav, nomeDoNum, nivelDaCota, planta, estruturaPorNivel, lerDisciplina, montarPavimento, comparar, compararEstrutura, extrair, cortar, dentroPoli, partesNome, tipoPonto, NOME_DISC };
})(typeof window !== 'undefined' ? window : globalThis);
