/* As-built 2 · apartamento-tipo a partir da planta de arquitetura (DXF).
   Um tipo (ex.: Tipo A, 4º ao 7º) tem uma base só: a planta do pavimento, com cada final (01 a 12) recortado uma vez.
   Os apartamentos reais (401, 501…) usam a base do seu final; as diferenças ficam em cada apartamento.
   Unidades: metros, no sistema do DXF (sem deslocar), para casar de volta com o CAD.

   montarBase(dxf): linhas por categoria, peças (vaso, pia, sofá… = um bloco inserido), textos classificados.
   proporFinais(base): um contorno por final, pelos textos "APTOS 402 a 702": os cômodos ligados por porta ao cômodo do
     texto entram no apartamento; o cômodo alcançado por dois apartamentos (circulação) fica de fora. Depois cresce até 30 cm
     por cima das paredes (a parede de divisa entra inteira). O contorno é só uma proposta: ajusta-se à mão.
   recorteFinal(base, poly): o que vai no desenho do final: linhas cortadas no contorno, peças e textos de dentro. */
(function (root) {
  'use strict';
  const r3 = v => Math.round(v * 1000) / 1000;

  // categoria pela camada (o nome das camadas muda de escritório para escritório; estes cobrem os usuais)
  const CATS = [['cota', /cota|dim/i], ['hachura', /hachur|hatch/i], ['pilar', /pilar|column|estrut/i], ['etiqueta', /texto.*esquadr|esquadr.*texto|tag/i],
    ['esquadria', /esquadr|porta|janela|door|window|guarda|gc\b/i], ['forro', /forro|ceiling|sanca/i], ['parede', /parede|wall|alvenar|drywall|gesso/i],
    ['peca', /equip|lou[cç]|sanit|metais|bancad|m[oó]ve|mobil|layout|furn/i], ['texto', /texto|text|anot|nome/i]];
  const categoria = camada => (CATS.find(c => c[1].test(camada)) || ['outro'])[0];
  // família da peça pelo nome do bloco (para ligar e desligar: "vaso", "pia"…)
  const FAMS = [['Vaso sanitário', /vaso|bacia/i], ['Pia e cuba', /\bpia\b|cuba|lavat/i], ['Tanque', /tanque/i], ['Chuveiro', /chuveiro|ducha/i], ['Fogão', /fog[aã]o|cooktop|\bfo\b/i],
    ['Geladeira', /geladeira|refriger/i], ['Máquina de lavar', /\bmlr\b|lavar|lava.?lou/i], ['Cama', /cama/i], ['Sofá', /sof[aá]/i], ['Mesa e cadeira', /mesa|cadeira/i], ['TV', /\btv\b/i],
    ['Armário', /arm[aá]rio|guarda.?roupa/i]];
  const familia = (bloco, camada) => { const f = FAMS.find(x => x[1].test(bloco || '')); return f ? f[0] : /m[oó]ve|mobil|layout|furn/i.test(camada) ? 'Móveis (outros)' : 'Equipamentos (outros)'; };
  // textos: nome de cômodo, etiqueta de esquadria, título do apartamento ou nota
  const NAO_NOME = /FORRO|SANCA|H\s*=|Ø|AL[CÇ]AP|EXAUST|GRELHA|PROJE[CÇ]|VIGA|OSSO|LUZ|APTO|CONDENS|GUARDA|ABA |INC[EÊ]NDIO|MEDIDOR|LEADER|\d{2,}/i;
  const RE_APTO = /APTOS?\.?\s*(\d{3,4})(?:\s*(?:a|à|ao|-)\s*(\d{3,4}))?/i;
  const tipoTexto = (t, cat) => cat === 'etiqueta' || /\b(OSSO|LUZ)\b/.test(t) ? 'etiqueta' : RE_APTO.test(t) ? 'apto' : !NAO_NOME.test(t) && /[A-ZÀ-Ú]{3}/.test(t) && t.length < 40 ? 'nome' : 'nota';

  // unidade do desenho: o cabeçalho ($INSUNITS) às vezes está errado; vale a que deixa o prédio com 8 a 500 m
  function unidadeDe(dxf) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const e of dxf.entidades) for (const [x, y] of e.tipo === 'linha' ? e.pts : [[e.x, e.y]]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const L = Math.max(x1 - x0, y1 - y0), cab = { 4: 0.001, 5: 0.01, 6: 1 }[dxf.unidades];
    const ok = f => L * f >= 8 && L * f <= 500;
    return cab && ok(cab) ? cab : [0.01, 0.001, 1, 0.0254].find(ok) || 1;
  }

  function montarBase(dxf, opt) {
    opt = opt || {}; const f = opt.unidade || unidadeDe(dxf), m = v => r3(v * f);
    const linhas = [], pecas = new Map(), textos = []; let bb = [Infinity, Infinity, -Infinity, -Infinity];
    for (const e of dxf.entidades) {
      const cat = categoria(e.camada);
      if (e.tipo === 'texto') { if (cat === 'cota' || /^LEADER_LINE$/i.test(e.texto)) continue; const t = e.texto.trim();
        textos.push({ x: m(e.x), y: m(e.y), h: r3(e.h * f), rot: Math.round(e.rot * 1000) / 1000, t, k: tipoTexto(t, cat) }); continue; }
      const pts = e.pts.map(p => [m(p[0]), m(p[1])]);
      if (cat === 'parede' || cat === 'pilar') for (const [x, y] of pts) { if (x < bb[0]) bb[0] = x; if (y < bb[1]) bb[1] = y; if (x > bb[2]) bb[2] = x; if (y > bb[3]) bb[3] = y; }   // o prédio: o resto do DXF (quadro da folha, peças soltas) fica fora
      // linha solta numa camada de móveis/equipamentos (ex.: a mesa) também é peça
      if (cat === 'peca') { const id = e.peca ? 'p' + e.peca : 'l' + linhas.length + '_' + pecas.size; let p = pecas.get(id); if (!p) pecas.set(id, p = { id, fam: familia(e.bloco, e.camada), linhas: [] }); p.linhas.push(pts); continue; }
      linhas.push({ cat, pts, fechado: e.fechado, peca: e.peca || 0 });
    }
    if (!isFinite(bb[0])) for (const l of linhas) for (const [x, y] of l.pts) { if (x < bb[0]) bb[0] = x; if (y < bb[1]) bb[1] = y; if (x > bb[2]) bb[2] = x; if (y > bb[3]) bb[3] = y; }
    const longe = (x, y) => x < bb[0] - 5 || x > bb[2] + 5 || y < bb[1] - 5 || y > bb[3] + 5;
    for (let i = linhas.length - 1; i >= 0; i--) if (linhas[i].pts.every(p => longe(p[0], p[1]))) linhas.splice(i, 1);
    for (let i = textos.length - 1; i >= 0; i--) if (longe(textos[i].x, textos[i].y)) textos.splice(i, 1);
    for (const p of pecas.values()) { const xs = p.linhas.flat().map(q => q[0]), ys = p.linhas.flat().map(q => q[1]); p.c = [r3((Math.min(...xs) + Math.max(...xs)) / 2), r3((Math.min(...ys) + Math.max(...ys)) / 2)]; }
    const ps = [...pecas.values()].filter(p => !longe(p.c[0], p.c[1]));
    return { unidade: f, bb: bb.map(r3), linhas, pecas: ps, textos };
  }

  /* ---------------- proposta de recorte dos finais ---------------- */
  function raster(base, g) {
    const x0 = base.bb[0] - 1, y0 = base.bb[1] - 1, W = Math.ceil((base.bb[2] - base.bb[0] + 2) / g), H = Math.ceil((base.bb[3] - base.bb[1] + 2) / g);
    const M = new Uint8Array(W * H), cel = (x, y) => { const i = Math.floor((x - x0) / g), j = Math.floor((y - y0) / g); return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i; };
    const seg = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (g / 2)) + 1; for (let i = 0; i <= n; i++) { const c = cel(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n); if (c >= 0) M[c] = 1; } };
    const caixa = (b) => { for (let y = b[1]; y <= b[3] + 1e-9; y += g / 2) for (let x = b[0]; x <= b[2] + 1e-9; x += g / 2) { const c = cel(x, y); if (c >= 0) M[c] = 1; } };
    const bbDe = pts => [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
    // portas e janelas: a caixa de cada uma vira obstáculo (fecha o vão: cada cômodo fica separado) e liga os cômodos dos dois lados
    const esq = new Map();
    for (const l of base.linhas) {
      if (l.cat === 'parede' || l.cat === 'pilar') { for (let i = 0; i + 1 < l.pts.length; i++) seg(l.pts[i], l.pts[i + 1]); if (l.cat === 'pilar' && l.fechado) caixa(bbDe(l.pts)); }
      else if (l.cat === 'esquadria') { const k = l.peca ? 'e' + l.peca : 'l' + esq.size; (esq.get(k) || esq.set(k, []).get(k)).push(...l.pts); }
    }
    const portas = [...esq.values()].map(bbDe); portas.forEach(caixa);
    // fecha frestas de uma célula
    const D = M.slice(); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) if (M[y * W + x]) D[y * W + x - 1] = D[y * W + x + 1] = D[(y - 1) * W + x] = D[(y + 1) * W + x] = 1;
    const lab = new Int32Array(W * H).fill(-1), regs = [], fila = new Int32Array(W * H);
    for (let i = 0; i < W * H; i++) { if (D[i] || lab[i] >= 0) continue; const id = regs.length; let n = 0, a = 0, b = 0, fora = false; fila[b++] = i; lab[i] = id;
      while (a < b) { const c = fila[a++]; n++; const x = c % W, y = (c - x) / W; if (!x || !y || x === W - 1 || y === H - 1) fora = true;
        for (const v of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, y > 0 ? c - W : -1, y < H - 1 ? c + W : -1]) if (v >= 0 && !D[v] && lab[v] < 0) { lab[v] = id; fila[b++] = v; } }
      regs.push({ n, area: n * g * g, fora }); }
    return { g, x0, y0, W, H, D, lab, regs, cel, portas };
  }
  function contorno(R, dentro) {
    const { W, H, g, x0, y0 } = R, ins = (x, y) => x >= 0 && y >= 0 && x < W && y < H && dentro(y * W + x), nx = new Map(), key = (x, y) => x + ',' + y;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { if (!ins(x, y)) continue;
      if (!ins(x, y - 1)) nx.set(key(x, y), [x + 1, y]); if (!ins(x + 1, y)) nx.set(key(x + 1, y), [x + 1, y + 1]);
      if (!ins(x, y + 1)) nx.set(key(x + 1, y + 1), [x, y + 1]); if (!ins(x - 1, y)) nx.set(key(x, y + 1), [x, y]); }
    const polys = [];
    while (nx.size) { const [k0] = nx.keys(); let [x, y] = k0.split(',').map(Number); const p = [];
      for (let k = 0; k < 1e6; k++) { const kk = key(x, y), n = nx.get(kk); if (!n) break; nx.delete(kk); p.push([x0 + x * g, y0 + y * g]); [x, y] = n; if (key(x, y) === k0) break; }
      if (p.length > 3) polys.push(simplificar(p, g * 0.8)); }
    polys.sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));
    return polys[0] ? polys[0].map(q => [r3(q[0]), r3(q[1])]) : [];
  }
  const area = p => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a / 2; };
  function simplificar(p, tol) {   // Douglas-Peucker em polígono fechado
    if (p.length < 4) return p;
    const dp = (a, b) => { let md = 0, mi = -1; const [ax, ay] = p[a], [bx, by] = p[b % p.length], L = Math.hypot(bx - ax, by - ay) || 1e-9;
      for (let i = a + 1; i < b; i++) { const d = Math.abs((bx - ax) * (ay - p[i][1]) - (ax - p[i][0]) * (by - ay)) / L; if (d > md) { md = d; mi = i; } }
      return md > tol ? dp(a, mi).concat(dp(mi, b).slice(1)) : [a, b]; };
    let far = 0, fd = 0; for (let i = 1; i < p.length; i++) { const d = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]); if (d > fd) { fd = d; far = i; } }
    const ix = dp(0, far).concat(dp(far, p.length).slice(1)); ix.pop(); return ix.map(i => p[i % p.length]);
  }

  // finais pelos textos de título ("APTOS 402 a 702", "APTO 406"): final = os dois últimos dígitos; pavimentos = o intervalo
  function titulos(base) {
    const o = new Map();
    for (const t of base.textos) { const m = t.t.match(RE_APTO); if (!m) continue; const a = +m[1], b = m[2] ? +m[2] : a, fin = String(a % 100).padStart(2, '0'), p0 = Math.floor(a / 100), p1 = Math.floor(b / 100);
      if (!o.has(fin)) o.set(fin, { final: fin, pavs: Array.from({ length: Math.max(1, p1 - p0 + 1) }, (_, i) => p0 + i), x: t.x, y: t.y }); }
    return [...o.values()].sort((a, b) => a.final.localeCompare(b.final));
  }

  function proporFinais(base, opt) {
    opt = opt || {}; const g = opt.passo || 0.05, R = raster(base, g), finais = titulos(base);
    const ok = l => l >= 0 && !R.regs[l].fora && R.regs[l].area > 0.5;
    // ligações entre cômodos: os dois lados de cada porta (cômodos a até 2 células da caixa)
    const viz = new Map(), liga = (a, b) => { (viz.get(a) || viz.set(a, new Set()).get(a)).add(b); };
    // do centro da caixa da porta, nas 4 direções, o primeiro cômodo depois da caixa (atravessando a parede, até 60 cm)
    for (const b of R.portas) { const ls = new Set(), cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const ini = dx ? (b[2] - b[0]) / 2 : (b[3] - b[1]) / 2;
        for (let t = ini; t <= ini + 0.6; t += g / 2) { const c = R.cel(cx + dx * t, cy + dy * t); if (c >= 0 && ok(R.lab[c])) { ls.add(R.lab[c]); break; } } }
      for (const a of ls) for (const c of ls) if (a !== c) liga(a, c); }
    // o cômodo de cada título; depois, em ondas, os vizinhos por porta. Alcançado por dois apartamentos na mesma onda: comum
    const regTit = (t, raio) => { for (let r = 0; r <= Math.round((raio || 0.5) / g); r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const c = R.cel(t.x + dx * g, t.y + dy * g); if (c >= 0 && ok(R.lab[c])) return R.lab[c]; } return -1; };
    const dono = new Map(), comum = new Set(); let onda = [];
    // cômodos com nome de área comum ficam de fora desde o início
    for (const t of base.textos) if (/ESCADA|ELEVADOR|CIRCULA|\bHALL\b|CORREDOR|SHAFT|LAJE\s*T[EÉ]C|MEDIDOR|LIXO|DUTO/i.test(t.t)) {   // dentro do prédio vale o cômodo do próprio texto; fora (ex.: o título embaixo da escada), o cômodo mais perto, até 80 cm
      const fora = t.x < base.bb[0] || t.x > base.bb[2] || t.y < base.bb[1] || t.y > base.bb[3], c = R.cel(t.x, t.y), l = fora ? regTit(t, 0.8) : c >= 0 && ok(R.lab[c]) ? R.lab[c] : -1; if (l >= 0 && !finais.some(f => regTit(f) === l)) comum.add(l); }   // o cômodo do título de um apartamento nunca é comum
    finais.forEach((f, i) => { const l = regTit(f); if (l < 0 || comum.has(l)) return; if (dono.has(l) && dono.get(l) !== i) comum.add(l); else { dono.set(l, i); onda.push(l); } });
    while (onda.length) { const nova = new Map();
      for (const l of onda) for (const v of viz.get(l) || []) { if (dono.has(v) || comum.has(v)) continue; const d = dono.get(l); if (nova.has(v) && nova.get(v) !== d) nova.set(v, -1); else nova.set(v, d); }
      onda = []; for (const [v, d] of nova) { if (d < 0) comum.add(v); else { dono.set(v, d); onda.push(v); } } }
    // espaços pequenos sem porta (box, nicho, closet) cercados só por um apartamento: entram nele (shaft entre dois fica de fora)
    for (let volta = 0; volta < 2; volta++) for (let l = 0; l < R.regs.length; l++) {
      if (!ok(l) || dono.has(l) || comum.has(l) || R.regs[l].area >= 4) continue;
      // atravessa as paredes em volta (até 30 cm) e anota a que distância chega a cada cômodo; vale o da parede mais fina
      const vistos = new Map(), dist = new Map(), fila = []; for (let c = 0; c < R.lab.length; c++) if (R.lab[c] === l) { fila.push(c); dist.set(c, 0); }
      for (let h = 0; h < fila.length; h++) { const c = fila[h], d = dist.get(c); if (d >= 6) continue; const x = c % R.W, y = (c - x) / R.W;
        for (const n of [x > 0 ? c - 1 : -1, x < R.W - 1 ? c + 1 : -1, y > 0 ? c - R.W : -1, y < R.H - 1 ? c + R.W : -1]) { if (n < 0 || dist.has(n)) continue; const ln = R.lab[n];
          if (ln >= 0 && ln !== l) { if (ok(ln) && !(vistos.get(ln) <= d)) vistos.set(ln, d); continue; } dist.set(n, d + 1); fila.push(n); } }
      const dmin = Math.min(...vistos.values()), perto = [...vistos].filter(([, d]) => d <= dmin + 1).map(([v]) => dono.has(v) ? dono.get(v) : -1), ap = new Set(perto);
      if (ap.size === 1 && !ap.has(-1)) dono.set(l, perto[0]); }
    // contorno: os cômodos + até 50 cm por cima das paredes (e dos vãos minúsculos dentro delas), cada apartamento por si
    const k = Math.round(0.5 / g);   // até 50 cm de parede (a de divisa entra inteira); para antes de qualquer cômodo
    return finais.map((f, i) => {
      const reg = new Uint8Array(R.W * R.H), dist = new Uint8Array(R.W * R.H), fila = [];
      for (let c = 0; c < reg.length; c++) { const l = R.lab[c]; if (l >= 0 && dono.get(l) === i) { reg[c] = 1; fila.push(c); } }
      for (let h = 0; h < fila.length; h++) { const c = fila[h]; if (dist[c] >= k) continue; const x = c % R.W, y = (c - x) / R.W;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= R.W || yy >= R.H) continue; const n = yy * R.W + xx, l = R.lab[n];
          if (reg[n] || (l >= 0 && R.regs[l].area > 0.3)) continue; reg[n] = 1; dist[n] = dist[c] + 1; fila.push(n); } }
      const comodos = [...dono.entries()].filter(([, d]) => d === i).map(([l]) => l);
      return { final: f.final, pavs: f.pavs, poly: contorno(R, c => reg[c] === 1), comodos: comodos.length };
    });
  }

  /* ---------------- recorte de um final ---------------- */
  const dentro = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c; };
  // trechos de um segmento dentro do polígono, com folga de 8 cm: a face de fora da parede cai em cima do contorno (que vem
  // de uma grade de 5 cm) e não pode sumir aos pedaços. Percorre o segmento a cada 2 cm e acha a entrada e a saída por bisseção.
  // Pedaço cortado com menos de 30 cm some (toco de parede do vizinho encostando na divisa: as do próprio apartamento não são
  // cortadas); falha de até 30 cm entre pedaços fecha.
  const BORDA = 0.08;
  const distPoli = (x, y, P) => { let m = Infinity; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], L2 = (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2 || 1e-12;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / L2)); m = Math.min(m, Math.hypot(x - a[0] - t * (b[0] - a[0]), y - a[1] - t * (b[1] - a[1]))); } return m; };
  function cortarSeg(a, b, P, bb) {
    bb = bb || [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))];
    if (Math.max(a[0], b[0]) < bb[0] - BORDA || Math.min(a[0], b[0]) > bb[2] + BORDA || Math.max(a[1], b[1]) < bb[1] - BORDA || Math.min(a[1], b[1]) > bb[3] + BORDA) return [];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), ok = t => { const x = a[0] + dx * t, y = a[1] + dy * t; return dentro(x, y, P) || distPoli(x, y, P) < BORDA; };
    const n = Math.max(1, Math.ceil(L / 0.02)), tr = [], pedaco = (t0, t1) => { if (t1 - t0 > 1e-6) tr.push([t0, t1]); };
    let ant = ok(0), ini = 0;
    for (let i = 1; i <= n; i++) { const v = ok(i / n); if (v === ant) continue; let lo = (i - 1) / n, hi = i / n; for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (ok(m) === ant) lo = m; else hi = m; }
      if (ant) pedaco(ini, lo); else ini = hi; ant = v; }
    if (ant) pedaco(ini, 1);
    // falha de até 30 cm na mesma linha (a face oscila em cima do contorno): fecha; depois tira os tocos
    for (let i = tr.length - 1; i > 0; i--) if ((tr[i][0] - tr[i - 1][1]) * L < 0.3) { tr[i - 1][1] = tr[i][1]; tr.splice(i, 1); }
    return tr.filter(([t0, t1]) => t1 - t0 > 1 - 1e-9 || (t1 - t0) * L >= 0.3).map(([t0, t1]) => [a[0] + dx * t0, a[1] + dy * t0, a[0] + dx * t1, a[1] + dy * t1]);
  }
  function recorteFinal(base, P) {
    const linhas = []; let bb = [Infinity, Infinity, -Infinity, -Infinity]; const inc = (x, y) => { bb[0] = Math.min(bb[0], x); bb[1] = Math.min(bb[1], y); bb[2] = Math.max(bb[2], x); bb[3] = Math.max(bb[3], y); };
    const bbP = [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))];
    for (const l of base.linhas) { const segs = []; for (let i = 0; i + 1 < l.pts.length; i++) segs.push(...cortarSeg(l.pts[i], l.pts[i + 1], P, bbP)); if (segs.length) { linhas.push({ cat: l.cat, segs, fechado: l.fechado && segs.length === l.pts.length - 1, pts: l.pts }); segs.forEach(s => { inc(s[0], s[1]); inc(s[2], s[3]); }); } }
    const pecas = base.pecas.filter(p => dentro(p.c[0], p.c[1], P)), textos = base.textos.filter(t => dentro(t.x, t.y, P));
    P.forEach(q => inc(q[0], q[1]));
    return { linhas, pecas, textos, bb };
  }

  root.AB2Base = { raster, montarBase, proporFinais, recorteFinal, cortarSeg, dentro, categoria, familia, tipoTexto, unidadeDe, titulos, area, FAMS: FAMS.map(f => f[0]) };
})(typeof window !== 'undefined' ? window : globalThis);
