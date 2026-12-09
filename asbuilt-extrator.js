/* As-built · extrator: IFC de arquitetura + IFC de disciplina → "gabarito do pavimento tipo" (JSON leve).
   O modo campo e as pranchas usam só este gabarito; o IFC fica para o computador.
   Entrada: os resultados de IFCReader.readIFC (ifc-leitor.js) dos dois modelos.
   Tudo em metros, nas coordenadas absolutas do projeto (os dois modelos precisam estar no mesmo sistema).

   Como cada parte é obtida:
   - Paredes: corte horizontal da malha de cada IfcWall a 1,00 m do piso. Revestimento e pintura costumam vir
     como paredes finas separadas; as paralelas e encostadas viram um "pano", que se move junto no campo.
   - Ambientes: IfcSpace se houver; senão, a planta é rasterizada (paredes, portas e janelas fechadas) e cada
     região fechada vira um ambiente.
   - Pontos: um por conjunto (tomada, interruptor…). Os "módulos não listáveis" e espelhos entram no conjunto
     mais próximo; a caixa no mesmo lugar fica ligada ao ponto.
   - Apartamento de cada elemento: a rede (portas de conexão + peças que se tocam) até o quadro (QD).
     O que não chega a um QD vai pelo ambiente onde está e, por último, pelo ponto já atribuído mais perto. */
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

  /* ---------------- classificação dos elementos da elétrica ---------------- */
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

  /* ---------------- extração ---------------- */
  // arq, dis: resultados de readIFC; opt: {disciplina:'eletrica', arqStorey, disStorey, corte}
  async function extrair(arq, dis, opt) {
    opt = opt || {}; const prog = opt.onProgress || (async () => {}); const avisos = [];
    const disciplina = opt.disciplina || 'eletrica';
    // pavimentos: o da disciplina é o que tem mais elementos; o da arquitetura, o mesmo nível com mais paredes
    const conta = (res, f) => { const c = new Map(); res.elements.forEach(e => { if (f(e)) c.set(e.storey, (c.get(e.storey) || 0) + 1); }); return c; };
    const cD = conta(dis, () => true); const stD = opt.disStorey ? dis.storeys.find(s => s.id === opt.disStorey) : dis.storeys.slice().sort((a, b) => (cD.get(b.id) || 0) - (cD.get(a.id) || 0))[0];
    if (!stD) throw new Error('O IFC da disciplina não tem pavimento.');
    const cW = conta(arq, e => /^IFCWALL/.test(e.type));
    const candArq = arq.storeys.filter(s => cW.get(s.id)).map(s => ({ id: s.id, nome: s.name, elev: r3(s.elev), paredes: cW.get(s.id) }));
    let stA = opt.arqStorey ? arq.storeys.find(s => s.id === opt.arqStorey) : null;
    if (!stA) { const perto = candArq.filter(s => Math.abs(s.elev - stD.elev) < 0.5); const pick = (perto.length ? perto : candArq).slice().sort((a, b) => b.paredes - a.paredes || Math.abs(a.elev - stD.elev) - Math.abs(b.elev - stD.elev))[0]; stA = pick && arq.storeys.find(s => s.id === pick.id); }
    if (!stA) throw new Error('A arquitetura não tem paredes no pavimento correspondente.');
    const oA = arq.origin, oD = dis.origin;
    const zCorte = stA.elev + (opt.corte || SEC);
    await prog('Cortando as paredes', .05);

    /* paredes e aberturas */
    const elsA = arq.elements.filter(e => e.storey === stA.id && e.pos);
    const paredes = [], aberturas = [], outros = [];
    for (const e of elsA) {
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
    if (!paredes.length) throw new Error('Nenhuma parede cortada a ' + (opt.corte || SEC) + ' m no pavimento ' + stA.name + '.');
    // estrutura (opcional): pilares e paredes de concreto cortados na mesma altura, pela elevação (os pilares
    // costumam pertencer ao pavimento de baixo no modelo estrutural)
    const estrutura = [];
    if (opt.estrutura) { const E = opt.estrutura, oE = E.origin;
      for (const e of E.elements) { if (!e.pos || !e.bb || !/^IFCCOLUMN|^IFCWALL|IFCBUILDINGELEMENTPROXY|IFCMEMBER/.test(e.type)) continue;
        if (e.bb[2] + oE[2] > zCorte || e.bb[5] + oE[2] < zCorte) continue;
        const sec = cortar(e.pos, zCorte - oE[2], oE[0], oE[1]); if (sec.length) estrutura.push({ id: e.gid, tipo: /COLUMN/.test(e.type) ? 'pilar' : /WALL/.test(e.type) ? 'parede de concreto' : 'estrutura', sec: sec.map(s => s.map(r3)) }); }
      const bA = [Infinity, Infinity, -Infinity, -Infinity]; paredes.forEach(p => p.sec.forEach(s => { bA[0] = Math.min(bA[0], s[0], s[2]); bA[1] = Math.min(bA[1], s[1], s[3]); bA[2] = Math.max(bA[2], s[0], s[2]); bA[3] = Math.max(bA[3], s[1], s[3]); }));
      const fora = estrutura.filter(e => e.sec.every(s => s[0] < bA[0] - 1 || s[0] > bA[2] + 1 || s[1] < bA[1] - 1 || s[1] > bA[3] + 1)).length;
      if (!estrutura.length) avisos.push('O IFC da estrutura não tem pilares nem paredes na altura do corte (' + zCorte.toFixed(2).replace('.', ',') + ' m). Os pilares ficam como prováveis.');
      else if (fora > estrutura.length / 2) avisos.push('A maior parte da estrutura ficou fora da planta da arquitetura: confira se os dois IFCs usam as mesmas coordenadas.'); }
    // panos: paredes paralelas encostadas (núcleo + revestimentos)
    const par = paredes.map((_, i) => i); const f = i => par[i] === i ? i : (par[i] = f(par[i]));
    for (let i = 0; i < paredes.length; i++) for (let j = i + 1; j < paredes.length; j++) {
      const a = paredes[i].ax, b = paredes[j].ax; if (Math.abs(a.d[0] * b.d[1] - a.d[1] * b.d[0]) > 0.02) continue;
      // projeta b no referencial de a
      const nx = -a.d[1], ny = a.d[0]; const bn = [], bs = [];
      for (const s of paredes[j].sec) for (const [x, y] of [[s[0], s[1]], [s[2], s[3]]]) { bn.push(x * nx + y * ny); bs.push(x * a.d[0] + y * a.d[1]); }
      const bn0 = Math.min(...bn), bn1 = Math.max(...bn), bs0 = Math.min(...bs), bs1 = Math.max(...bs);
      const gapN = Math.max(a.n0 - bn1, bn0 - a.n1), sobre = Math.min(a.s1, bs1) - Math.max(a.s0, bs0);
      if (gapN < 0.012 && sobre > 0.05) { const ri = f(i), rj = f(j); if (ri !== rj) par[ri] = rj; }
    }
    const grupos = new Map(); paredes.forEach((p, i) => { const r = f(i); (grupos.get(r) || grupos.set(r, []).get(r)).push(p); });
    const panos = [...grupos.values()].map(ws => { const nucleo = ws.slice().sort((a, b) => b.larg - a.larg)[0]; const ax = eixoDe(ws.flatMap(w => w.sec));
      return { id: nucleo.id, tipo: nucleo.tipo, membros: ws.map(w => w.id), d: ax.d, s0: ax.s0, s1: ax.s1, n0: ax.n0, n1: ax.n1, esp: r3(ax.n1 - ax.n0) }; });
    const panoDe = new Map(); panos.forEach(p => p.membros.forEach(m => panoDe.set(m, p.id)));
    paredes.forEach(p => { p.pano = panoDe.get(p.id); delete p.ax; });
    await prog('Separando os ambientes', .25);

    /* ambientes */
    let bb = [Infinity, Infinity, -Infinity, -Infinity];
    paredes.forEach(p => p.sec.forEach(s => { bb[0] = Math.min(bb[0], s[0], s[2]); bb[1] = Math.min(bb[1], s[1], s[3]); bb[2] = Math.max(bb[2], s[0], s[2]); bb[3] = Math.max(bb[3], s[1], s[3]); }));
    const R = ambientes(paredes.concat(outros, estrutura), aberturas, bb, 0.05);
    await prog('Lendo a ' + disciplina, .45);

    /* elementos da disciplina */
    const F = dis.step; const elsD = dis.elements.filter(e => e.bb && (e.storey === stD.id || dis.storeys.length === 1));
    const abs = e => { const c = centro(e.bb); return [c[0] + oD[0], c[1] + oD[1], c[2] + oD[2]]; };
    // circuitos (IfcSystem) de cada elemento
    const circ = new Map();
    for (const id of F.of('IFCRELASSIGNSTOGROUP')) { const a = F.get(id).a; const gq = a[6] && F.get(a[6]); if (!gq || !/SYSTEM/.test(gq.type)) continue; const nm = String(gq.a[2] || '').trim(); if (!nm) continue;
      for (const o of a[4] || []) (circ.get(o.r) || circ.set(o.r, new Set()).get(o.r)).add(nm); }
    // referência e tipo
    const refDe = e => { try { const pr = dis.props(e.eid); const r = pr.find(p => p.k === 'Reference' && /Common/.test(p.g)) || pr.find(p => p.k === 'Reference'); return r ? r.v : ''; } catch (x) { return ''; } };

    /* rede: portas de conexão + peças que se tocam (2 cm) → grupos; o grupo com QD define o apartamento */
    const idx = new Map(elsD.map((e, i) => [e.eid, i])); const pr2 = elsD.map((_, i) => i); const f2 = i => pr2[i] === i ? i : (pr2[i] = f2(pr2[i])); const u2 = (a, b) => { a = f2(a); b = f2(b); if (a !== b) pr2[a] = b; };
    const portEl = new Map(); for (const id of F.of('IFCRELCONNECTSPORTTOELEMENT')) { const a = F.get(id).a; if (a[4] && a[5]) portEl.set(a[4].r, a[5].r); }
    for (const id of F.of('IFCRELCONNECTSPORTS')) { const a = F.get(id).a; const x = idx.get(portEl.get(a[4] && a[4].r)), y = idx.get(portEl.get(a[5] && a[5].r)); if (x != null && y != null) u2(x, y); }
    const tol = 0.02, cel = 0.5, G = new Map();
    elsD.forEach((e, i) => { for (let x = Math.floor((e.bb[0] - tol) / cel); x <= Math.floor((e.bb[3] + tol) / cel); x++) for (let y = Math.floor((e.bb[1] - tol) / cel); y <= Math.floor((e.bb[4] + tol) / cel); y++) { const k = x + ',' + y; (G.get(k) || G.set(k, []).get(k)).push(i); } });
    const toca = (a, b) => a.bb[0] - tol <= b.bb[3] && b.bb[0] - tol <= a.bb[3] && a.bb[1] - tol <= b.bb[4] && b.bb[1] - tol <= a.bb[4] && a.bb[2] - tol <= b.bb[5] && b.bb[2] - tol <= a.bb[5];
    const qdIdx = elsD.map((e, i) => tipoPonto(e.name, e.type) === 'qd' ? i : -1).filter(i => i >= 0);
    const ehQd = new Set(qdIdx);
    for (const l of G.values()) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { if (ehQd.has(l[i]) && ehQd.has(l[j])) continue; if (toca(elsD[l[i]], elsD[l[j]])) u2(l[i], l[j]); }
    // apartamentos: um por QD; posição = 1º número do nome do quadro
    const aptos = []; const aptoDoGrupo = new Map(); const usados = new Set();
    qdIdx.forEach(i => { const e = elsD[i]; const pn = partesNome(e.name); const m = (pn.tipo.match(/(\d+)/) || [])[1];
      let pos = m ? String(+m).padStart(2, '0') : ''; if (!pos || usados.has(pos)) { let k = 1; while (usados.has(String(k).padStart(2, '0'))) k++; pos = String(k).padStart(2, '0'); avisos.push('Quadro "' + pn.tipo + '" sem número único; ficou como posição ' + pos + '.'); }
      usados.add(pos); const c = abs(e);
      const a = { pos, qd: e.gid, qdNome: pn.tipo, x: r3(c[0]), y: r3(c[1]) }; aptos.push(a);
      const g = f2(i); if (aptoDoGrupo.has(g)) avisos.push('Os quadros ' + aptoDoGrupo.get(g).qdNome + ' e ' + pn.tipo + ' estão na mesma rede de eletrodutos.'); else aptoDoGrupo.set(g, a); });
    aptos.sort((a, b) => a.pos.localeCompare(b.pos, 'pt', { numeric: true }));
    await prog('Montando os pontos', .6);

    /* pontos, caixas e componentes */
    const pontos = [], comps = [], caixas = [], eletro = [];
    elsD.forEach((e, i) => {
      const t = tipoPonto(e.name, e.type); const pn = partesNome(e.name); const c = abs(e);
      const via = aptoDoGrupo.get(f2(i)); const base = { i, eid: e.eid, id: e.gid, x: r3(c[0]), y: r3(c[1]), z0: r3(e.bb[2] + oD[2]), z1: r3(e.bb[5] + oD[2]), apto: via ? via.pos : null, via: via ? 'rede' : null };
      if (e.type === 'IFCFLOWSEGMENT' || /curva|cotovelo|luva|conector|eletroduto/i.test(pn.familia) && e.type === 'IFCFLOWFITTING' && !/caixa/i.test(e.name)) { eletro.push(Object.assign(base, { linha: pontasDe(e, oD) })); return; }
      if (e.type === 'IFCFLOWFITTING') { caixas.push(Object.assign(base, { k: t, nome: pn.tipo, familia: pn.familia })); return; }
      if (ehComponente(e.name)) { comps.push(Object.assign(base, { nome: pn.tipo })); return; }
      const ref = refDe(e);
      let ct = limpaConteudo(ref || pn.tipo);
      if (t === 'interruptor' && !/interr|tecla/i.test(ct)) ct = 'Interruptor ' + ct.toLowerCase();
      else if (t === 'exaustor' && !/exaust/i.test(ct)) ct = 'Exaustor (' + ct.toLowerCase() + ')';
      else if (t === 'dados' && !/rj45|dados|l[óo]gica/i.test(ct)) ct = 'Dados · ' + ct.replace(/^[A-Z0-9]+-P[ÇC]-/i, '').replace(/_/g, ' ');
      pontos.push(Object.assign(base, { k: t, familia: pn.familia, nome: pn.tipo, conteudo: ct, circ: [...(circ.get(e.eid) || [])] }));
    });
    // caixa no mesmo lugar do ponto → ligada a ele; o resto vira ponto próprio (luz no teto, passagem, piso)
    const perto = (a, b, d) => Math.hypot(a.x - b.x, a.y - b.y) < d && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > -0.02;
    for (const cx of caixas) {
      const p = pontos.find(p => !p.caixa && perto(p, cx, 0.12));
      if (p) { p.caixa = cx.id; p.z0 = Math.min(p.z0, cx.z0); p.z1 = Math.max(p.z1, cx.z1); if (!p.apto && cx.apto) { p.apto = cx.apto; p.via = 'rede'; } continue; }
      const dim = ((cx.familia + ' ' + cx.nome).match(/(\d)\s*x\s*(\d)/) || []).slice(1, 3).join('x');
      const rot = { luz: 'Ponto de luz', passagem: 'Caixa de passagem', 'caixa-piso': 'Caixa de piso' }[cx.k] || 'Caixa';
      pontos.push(Object.assign(cx, { conteudo: rot + (/octogonal/i.test(cx.familia) ? ' · caixa octogonal' : '') + (dim ? ' ' + dim : '') + (/drywall/i.test(cx.familia) ? ' (drywall)' : ''), circ: [...(circ.get(cx.eid) || [])] }));
    }
    // componentes (módulos não listáveis, espelhos) → conjunto mais perto (15 cm)
    let soltos = 0;
    for (const m of comps) { let best = null, bd = 0.15; for (const p of pontos) { const d = Math.hypot(p.x - m.x, p.y - m.y) + Math.max(0, Math.max(p.z0, m.z0) - Math.min(p.z1, m.z1)); if (d < bd) { bd = d; best = p; } }
      if (best) { (best.mods = best.mods || []).push(m.id); (circ.get(m.eid) || []).forEach(c => { if (!best.circ.includes(c)) best.circ.push(c); }); if (!best.apto && m.apto) { best.apto = m.apto; best.via = 'rede'; } } else soltos++; }
    if (soltos) avisos.push(soltos + ' módulo(s) não listável(is) sem conjunto a menos de 15 cm (ignorados).');
    await prog('Atribuindo aos apartamentos', .75);

    /* ambientes → apartamento (votos dos pontos já atribuídos), e o que sobrou pelo ambiente */
    const votos = new Map();
    const regPerto = new Map(); pontos.forEach(p => regPerto.set(p.id, regioesPerto(R, p.x, p.y, 0.3)));
    pontos.forEach(p => { if (!p.apto) return; for (const [l, w] of regPerto.get(p.id)) { const v = votos.get(l) || votos.set(l, new Map()).get(l); v.set(p.apto, (v.get(p.apto) || 0) + w); } });
    aptos.forEach(a => { for (const [l, w] of regioesPerto(R, a.x, a.y, 0.4)) { const v = votos.get(l) || votos.set(l, new Map()).get(l); v.set(a.pos, (v.get(a.pos) || 0) + 5 * w); } });
    const regApto = new Map(); for (const [l, v] of votos) { const tot = [...v.values()].reduce((s, x) => s + x, 0); const [pos, w] = [...v.entries()].sort((a, b) => b[1] - a[1])[0]; if (w / tot > 0.6 && R.regs[l].area > 0.3) regApto.set(l, pos); }
    const semApto = [];
    for (const p of pontos) { if (p.apto) continue; const c = new Map(); for (const [l, w] of regPerto.get(p.id)) { const a = regApto.get(l); if (a) c.set(a, (c.get(a) || 0) + w); }
      const best = [...c.entries()].sort((a, b) => b[1] - a[1])[0]; if (best) { p.apto = best[0]; p.via = 'ambiente'; } else semApto.push(p); }
    for (const p of semApto) { let best = null, bd = 3; for (const q of pontos) { if (!q.apto || q.via === 'proximidade') continue; const d = Math.hypot(p.x - q.x, p.y - q.y); if (d < bd) { bd = d; best = q; } }
      if (best) { p.apto = best.apto; p.via = 'proximidade'; } }
    for (const s of eletro) if (!s.apto) { let best = null, bd = 1.5; const m = [(s.linha[0] + s.linha[2]) / 2, (s.linha[1] + s.linha[3]) / 2]; for (const q of pontos) { if (!q.apto) continue; const d = Math.hypot(m[0] - q.x, m[1] - q.y); if (d < bd) { bd = d; best = q; } } if (best) s.apto = best.apto; }
    // polígono de cada apartamento: os seus ambientes + as paredes em volta (dilatação de 30 cm)
    await prog('Recortando os apartamentos', .85);
    const k = Math.round(0.3 / R.g);
    for (const a of aptos) {
      const regs = new Set([...regApto.entries()].filter(([, p]) => p === a.pos).map(([l]) => l));
      const base = new Uint8Array(R.W * R.H); for (let i = 0; i < base.length; i++) if (R.lab[i] >= 0 && regs.has(R.lab[i])) base[i] = 1;
      const dil = new Uint8Array(R.W * R.H);   // dilatação quadrada separável
      const tmp = new Uint8Array(R.W * R.H);
      for (let y = 0; y < R.H; y++) { let run = -1e9; for (let x = 0; x < R.W; x++) { if (base[y * R.W + x]) run = x; if (x - run <= k) tmp[y * R.W + x] = 1; } run = 1e9; for (let x = R.W - 1; x >= 0; x--) { if (base[y * R.W + x]) run = x; if (run - x <= k) tmp[y * R.W + x] = 1; } }
      for (let x = 0; x < R.W; x++) { let run = -1e9; for (let y = 0; y < R.H; y++) { if (tmp[y * R.W + x]) run = y; if (y - run <= k) dil[y * R.W + x] = 1; } run = 1e9; for (let y = R.H - 1; y >= 0; y--) { if (tmp[y * R.W + x]) run = y; if (run - y <= k) dil[y * R.W + x] = 1; } }
      a.poly = contorno(R, i => dil[i] === 1);
      a.ambientes = regs.size; a.area = r3([...regs].reduce((s, l) => s + R.regs[l].area, 0));
      if (!a.poly.length) avisos.push('Não foi possível recortar o apartamento da posição ' + a.pos + ' (sem ambientes fechados).');
    }
    // ambientes (para os nomes de cômodo e o toque na planta)
    const amb = []; for (const [l, pos] of regApto) { const reg = R.regs[l]; if (reg.area < 0.8) continue; amb.push({ id: 'r' + l, apto: pos, area: r3(reg.area), poly: contorno(R, i => R.lab[i] === l) }); }
    // parede hospedeira de cada ponto: o pano mais perto (até 12 cm da face)
    for (const p of pontos) { let best = null, bd = 0.12;
      for (const pn of panos) { const s = p.x * pn.d[0] + p.y * pn.d[1], n = p.x * -pn.d[1] + p.y * pn.d[0]; if (s < pn.s0 - 0.05 || s > pn.s1 + 0.05) continue; const d = n < pn.n0 ? pn.n0 - n : n > pn.n1 ? n - pn.n1 : 0; if (d < bd) { bd = d; best = pn; } }
      if (best) p.pano = best.id; }

    const limpa = o => { delete o.i; delete o.eid; return o; };
    const pts = pontos.filter(p => p.k !== 'outro').map(limpa);
    const g = {
      v: 1, disciplina, criado: new Date().toISOString(),
      fontes: { arq: { arquivo: opt.nomeArq || '', schema: arq.schema, pav: stA.name, elev: r3(stA.elev) }, dis: { arquivo: opt.nomeDis || '', schema: dis.schema, pav: stD.name, elev: r3(stD.elev) }, est: opt.estrutura ? { arquivo: opt.nomeEst || '', schema: opt.estrutura.schema, elementos: estrutura.length } : null },
      pavimentosArq: candArq, corte: opt.corte || SEC,
      niveis: [{ id: 'dis', nome: 'Nível da ' + ({ eletrica: 'elétrica', hidraulica: 'hidráulica', gas: 'instalação de gás' }[disciplina] || disciplina) + ' (' + stD.name + ')', elev: r3(stD.elev) }, { id: 'arq', nome: 'Nível da arquitetura (' + stA.name + ')', elev: r3(stA.elev) }],
      bbox: bb.map(r3), paredes: paredes.map(p => ({ id: p.id, pano: p.pano, tipo: p.tipo, larg: p.larg, sec: p.sec })), panos,
      aberturas: aberturas.map(a => ({ id: a.id, k: a.k, nome: a.nome, sec: a.sec, ret: a.ret })), outros, estrutura,
      ambientes: amb, aptos, pontos: pts,
      eletrodutos: eletro.filter(s => s.linha && Math.hypot(s.linha[2] - s.linha[0], s.linha[3] - s.linha[1]) > 0.02).map(s => ({ id: s.id, apto: s.apto, l: s.linha })),
      resumo: { paredes: paredes.length, panos: panos.length, pontos: pts.length, porVia: pts.reduce((o, p) => { o[p.via || 'sem'] = (o[p.via || 'sem'] || 0) + 1; return o; }, {}), modulos: comps.length },
      avisos
    };
    await prog('Pronto', 1);
    return g;
  }
  // eletroduto: as duas pontas mais distantes da malha (no plano)
  function pontasDe(e, o) {
    const p = e.pos; if (!p || p.length < 6) return null; let a = 0, b = 0, d = -1;
    for (let i = 0; i < p.length; i += 3) { const q = Math.hypot(p[i] - p[0], p[i + 1] - p[1], p[i + 2] - p[2]); if (q > d) { d = q; a = i; } }
    d = -1; for (let i = 0; i < p.length; i += 3) { const q = Math.hypot(p[i] - p[a], p[i + 1] - p[a + 1], p[i + 2] - p[a + 2]); if (q > d) { d = q; b = i; } }
    return [p[a] + o[0], p[a + 1] + o[1], p[b] + o[0], p[b + 1] + o[1]].map(r3);
  }

  root.AsBuiltExtrator = { extrair, cortar, dentroPoli, partesNome, tipoPonto };
})(typeof window !== 'undefined' ? window : globalThis);
