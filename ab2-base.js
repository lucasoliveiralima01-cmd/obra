/* As-built 2 · apartamento-tipo a partir da planta de arquitetura (DXF).
   Um tipo (ex.: Tipo A, 4º ao 7º) tem uma base só: a planta do pavimento, com cada final (01 a 12) recortado uma vez.
   Os apartamentos reais (401, 501…) usam a base do seu final; as diferenças ficam em cada apartamento.
   Unidades: metros, no sistema do DXF (sem deslocar), para casar de volta com o CAD.

   montarBase(dxf): linhas por categoria, peças (vaso, pia, sofá… = um bloco inserido), textos classificados.
   proporFinais(base): um contorno por final, pelos textos "APTOS 402 a 702": os cômodos ligados por porta ao cômodo do
     texto entram no apartamento; o cômodo alcançado por dois apartamentos (circulação) fica de fora. O contorno sai exato, em cima
     das faces de fora das paredes, com a parede de divisa inteira nos dois e a laje técnica (exato: 1); se a planta não fechar,
     vale o aproximado, até 50 cm por cima das paredes. É só uma proposta: ajusta-se à mão.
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
  const NAO_NOME = /FORRO|SANCA|BANDEIRA|VENEZIAN|BRISE|H\s*=|Ø|AL[CÇ]AP|EXAUST|GRELHA|PROJE[CÇ]|VIGA|OSSO|LUZ|APTO|CONDENS|GUARDA|ABA |INC[EÊ]NDIO|MEDIDOR|LEADER|\d{2,}/i;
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
    const falsas = new Set(folhasFalsas(linhas));
    return { unidade: f, bb: bb.map(r3), linhas: linhas.filter(l => !falsas.has(l)), pecas: ps, textos };
  }
  /* porta com duas folhas desenhadas no DXF (bloco dinâmico): a aberta, com o meio a ~metade do raio da dobradiça, é a certa;
     a outra, atravessada no vão (meio a ~1 raio), parece uma porta de correr e sai */
  function folhasFalsas(linhas) {
    const arcos = linhas.filter(l => l.cat === 'esquadria' && l.pts.length >= 6).map(l => { const P = l.pts, a = P[0], m = P[P.length >> 1], c = P[P.length - 1], s = q => q[0] * q[0] + q[1] * q[1];
      const d = 2 * (a[0] * (m[1] - c[1]) + m[0] * (c[1] - a[1]) + c[0] * (a[1] - m[1])); if (Math.abs(d) < 1e-9) return null;
      const h = [(s(a) * (m[1] - c[1]) + s(m) * (c[1] - a[1]) + s(c) * (a[1] - m[1])) / d, (s(a) * (c[0] - m[0]) + s(m) * (a[0] - c[0]) + s(c) * (m[0] - a[0])) / d];
      return { h, R: Math.hypot(a[0] - h[0], a[1] - h[1]) }; }).filter(x => x && x.R > 0.4 && x.R < 1.4);
    return linhas.filter(l => { if (l.cat !== 'esquadria' || !l.fechado || l.pts.length !== 5) return false;
      const xs = l.pts.map(q => q[0]), ys = l.pts.map(q => q[1]), w = Math.max(...xs) - Math.min(...xs), hh = Math.max(...ys) - Math.min(...ys);
      if (!(Math.max(w, hh) > 0.5 && Math.max(w, hh) < 1.3 && Math.min(w, hh) < 0.08)) return false;
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      let k = Infinity; for (const A of arcos) { const d = Math.hypot(cx - A.h[0], cy - A.h[1]); if (d < 1.6 * A.R) k = Math.min(k, d / A.R); }
      return k > 0.85 && k < 1.5; });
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
      regs.push({ n, area: n * g * g, fora, fino: true }); }
    // região fina (cavidade de parede dupla, shaft de drywall): nenhuma célula tem a vizinhança 5 x 5 toda dela (largura < 25 cm)
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) { const l = lab[y * W + x]; if (l < 0 || !regs[l].fino) continue; let cheio = true;
      for (let dy = -2; dy <= 2 && cheio; dy++) for (let dx = -2; dx <= 2; dx++) if (lab[(y + dy) * W + x + dx] !== l) { cheio = false; break; }
      if (cheio) regs[l].fino = false; }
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
    // contorno: os cômodos + até 50 cm por cima das paredes (e dos vãos minúsculos ou estreitos dentro delas), cada apartamento por si
    const k = Math.round(0.5 / g);   // até 50 cm de parede (a de divisa entra inteira); para antes de qualquer cômodo
    const exatos = contornosExatos(base, R, dono, finais.length);
    return finais.map((f, i) => {
      if (exatos[i]) return { final: f.final, pavs: f.pavs, poly: exatos[i], exato: 1, comodos: [...dono.values()].filter(d => d === i).length };
      const reg = new Uint8Array(R.W * R.H), dist = new Uint8Array(R.W * R.H), fila = [];
      for (let c = 0; c < reg.length; c++) { const l = R.lab[c]; if (l >= 0 && dono.get(l) === i) { reg[c] = 1; fila.push(c); } }
      for (let h = 0; h < fila.length; h++) { const c = fila[h]; if (dist[c] >= k) continue; const x = c % R.W, y = (c - x) / R.W;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= R.W || yy >= R.H) continue; const n = yy * R.W + xx, l = R.lab[n];
          if (reg[n] || (l >= 0 && R.regs[l].area > 0.3 && !R.regs[l].fino)) continue; reg[n] = 1; dist[n] = dist[c] + 1; fila.push(n); } }
      const comodos = [...dono.entries()].filter(([, d]) => d === i).map(([l]) => l);
      return { final: f.final, pavs: f.pavs, poly: contorno(R, c => reg[c] === 1), comodos: comodos.length };
    });
  }

  /* ---------------- contorno exato ----------------
     O contorno de cada final segue por fora a face das paredes, dos pilares e do guarda-corpo da laje técnica, em cima das linhas do DXF.
     Numa grade de 2 cm: os cômodos do final (já escolhidos na grade grossa), a laje técnica encostada na fachada deles, a parede em
     volta (de cada face, em linha reta, até o outro lado) e os cantos. A borda é desenhada e encaixada nas linhas do DXF. */
  const GE = 0.02, segsDe = (base, f) => base.linhas.filter(f).flatMap(l => l.pts.slice(1).map((p, i) => [...l.pts[i], ...p]));
  const PORTAS = new WeakMap();
  // portas de giro: a linha do vão (da dobradiça h até o batente e) e a espessura da parede ali (v)
  function portasGiro(base) {
    if (PORTAS.has(base)) return PORTAS.get(base); const S = segsDe(base, l => l.cat === 'parede' || l.cat === 'pilar'), cant = S.flatMap(s => [[s[0], s[1]], [s[2], s[3]]]), o = [];
    for (const l of base.linhas) { if (l.cat !== 'esquadria' || l.pts.length < 6) continue; const P = l.pts, a = P[0], m = P[P.length >> 1], c = P[P.length - 1], s = q => q[0] * q[0] + q[1] * q[1];
      const d = 2 * (a[0] * (m[1] - c[1]) + m[0] * (c[1] - a[1]) + c[0] * (a[1] - m[1])); if (Math.abs(d) < 1e-9) continue;
      const h = [(s(a) * (m[1] - c[1]) + s(m) * (c[1] - a[1]) + s(c) * (a[1] - m[1])) / d, (s(a) * (c[0] - m[0]) + s(m) * (a[0] - c[0]) + s(c) * (m[0] - a[0])) / d], R = Math.hypot(a[0] - h[0], a[1] - h[1]); if (!(R > 0.4 && R < 1.4)) continue;
      const perto = q => Math.min(...cant.map(v => Math.hypot(v[0] - q[0], v[1] - q[1]))), e = perto(a) < perto(c) ? a : c, u = [(e[0] - h[0]) / R, (e[1] - h[1]) / R]; let v = null, bd = 0.05;
      for (const q of S) for (const [i, j] of [[0, 2], [2, 0]]) for (const b of [h, e]) { const dd = Math.hypot(q[i] - b[0], q[i + 1] - b[1]), w = [q[j] - q[i], q[j + 1] - q[i + 1]], L = Math.hypot(...w); if (dd < bd && L > 0.04 && L < 0.6 && Math.abs(w[0] * u[0] + w[1] * u[1]) < 0.05 * L) { bd = dd; v = w; } }
      o.push({ l, h, e, v: v || [0, 0] }); }
    PORTAS.set(base, o); return o;
  }
  const FINAS = new WeakMap();
  function gradeFina(base) {
    if (FINAS.has(base)) return FINAS.get(base);
    const g = GE, x0 = base.bb[0] - 2.5, y0 = base.bb[1] - 2.5, W = Math.ceil((base.bb[2] - base.bb[0] + 5) / g), H = Math.ceil((base.bb[3] - base.bb[1] + 5) / g), M = new Uint8Array(W * H), portas = portasGiro(base);
    const cel = (x, y) => { const i = Math.floor((x - x0) / g), j = Math.floor((y - y0) / g); return i < 0 || j < 0 || i >= W || j >= H ? -1 : j * W + i; };
    const seg = (ax, ay, bx, by) => { const n = Math.ceil(Math.hypot(bx - ax, by - ay) / (g / 3)) + 1; for (let i = 0; i <= n; i++) { const c = cel(ax + (bx - ax) * i / n, ay + (by - ay) * i / n); if (c >= 0) M[c] = 1; } };
    const giro = new Set(portas.map(p => p.l)), folha = l => l.pts.length === 5 && l.fechado && portas.some(p => l.pts.some(q => Math.hypot(q[0] - p.h[0], q[1] - p.h[1]) < 0.06)), arcos = new Set(portas.filter(p => p.l.peca).map(p => p.l.peca));
    for (const l of base.linhas) { if (!(l.cat === 'parede' || l.cat === 'pilar' || (l.cat === 'esquadria' && !giro.has(l) && !folha(l) && !arcos.has(l.peca)))) continue; for (let i = 0; i + 1 < l.pts.length; i++) seg(...l.pts[i], ...l.pts[i + 1]); }
    // o vão da porta: cheio, na espessura da parede
    for (const { h, e, v } of portas) { const n = Math.ceil(Math.hypot(...v) / (g / 2)); for (let i = 0; i <= n; i++) { const t = n ? i / n : 0; seg(h[0] + v[0] * t, h[1] + v[1] * t, e[0] + v[0] * t, e[1] + v[1] * t); } }
    const lab = new Int32Array(W * H).fill(-1), regs = [], fila = new Int32Array(W * H);
    for (let i = 0; i < W * H; i++) { if (M[i] || lab[i] >= 0) continue; const id = regs.length; let a = 0, b = 0, borda = 0, fora = false; fila[b++] = i; lab[i] = id;
      while (a < b) { const c = fila[a++], x = c % W, y = (c - x) / W; if (!x || !y || x === W - 1 || y === H - 1) fora = true;
        for (const v of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, y > 0 ? c - W : -1, y < H - 1 ? c + W : -1]) { if (v < 0) continue; if (M[v]) borda++; else if (lab[v] < 0) { lab[v] = id; fila[b++] = v; } } }
      regs.push({ n: b, area: b * g * g, larg: 2 * b * g / (borda || 1), fora, ini: i }); }   // larg: largura média
    const F = { g, x0, y0, W, H, M, lab, regs, cel }; FINAS.set(base, F); return F;
  }
  // donos: por região da grade grossa R, o índice do final. Devolve um contorno por final (null: a planta não fecha; vale o aproximado)
  function contornosExatos(base, R, dono, nFin) {
    const F = gradeFina(base), { g, W, H, M, lab, regs } = F, conta = regs.map(() => new Map());
    for (let c = 0; c < lab.length; c++) { const l = lab[c]; if (l < 0 || regs[l].fora) continue; const x = c % W, k = R.cel(F.x0 + (x + 0.5) * g, F.y0 + ((c - x) / W + 0.5) * g), r = k < 0 ? -1 : R.lab[k]; if (r < 0) continue;
      const d = R.regs[r].fora ? -2 : dono.has(r) ? dono.get(r) : R.regs[r].area > 0.5 && !R.regs[r].fino ? -3 : -1; conta[l].set(d, (conta[l].get(d) || 0) + 1); }
    const ruim = new Set();
    // cada região: de um final (≥ 0), parede (-1: entre as faces, nicho pequeno) ou outra coisa (-2: circulação, shaft, poço)
    const de = regs.map((r, l) => { if (r.fora) return -2; const ord = [...conta[l]].filter(([d]) => d >= 0 || d < -1).sort((a, b) => b[1] - a[1]), t = ord.reduce((s, k) => s + k[1], 0);
      if (ord.length && ord[0][0] >= 0 && r.larg > 0.25) { for (const [d, n] of ord) if (n > 0.1 * t && d !== ord[0][0]) { ruim.add(ord[0][0]); if (d >= 0) ruim.add(d); } return ord[0][0]; }
      if (r.larg < 0.25 || r.area < 0.3) return -1; return -2; });
    // laje técnica: região fechada por linhas de esquadria (sem dono) do lado de fora, encostada na fachada de um cômodo
    const D = new Int16Array(W * H); for (let c = 0; c < D.length; c++) D[c] = lab[c] < 0 ? -1 : de[lab[c]];
    const passo = [1, -1, W, -W], alcance = (c, p, max) => { let k = 0; for (; k < max; k++) { c += p; if (c < 0 || c >= D.length || D[c] !== -1) return [k, c]; } return [k, -1]; };
    // nicho de shaft (a parede fina em volta, sem encostar em cômodo nenhum): é do cômodo do lado fino, e o vizinho para na divisa
    const nichos = regs.map(() => null); for (let c = 0; c < D.length; c++) { const l = lab[c]; if (l < 0 || de[l] !== -1 || regs[l].larg < 0.06) continue; const N = nichos[l] || (nichos[l] = { d: 99, i: -1 });
      for (const p of passo) { if (lab[c + p] === l) continue; const [k, z] = alcance(c, p, Math.round(0.13 / g)); if (z >= 0 && D[z] >= 0 && k < N.d) { N.d = k; N.i = D[z]; } } }
    for (const p of base.linhas) if (p.cat === 'pilar' && p.fechado) { const c = F.cel(...centroPil(p.pts)); if (c >= 0 && lab[c] >= 0) nichos[lab[c]] = null; }
    regs.forEach((r, l) => { const N = nichos[l]; if (N && N.i >= 0 && N.d * g > 0.045) de[l] = N.i; }); for (let c = 0; c < D.length; c++) if (lab[c] >= 0) D[c] = de[lab[c]];
    const lajes = new Set(), n80 = Math.round(0.8 / g);
    regs.forEach((r, l) => { if (r.fora || de[l] !== -2 || r.larg < 0.3 || r.area < 0.3) return; const y = Math.floor(r.ini / W); let c = r.ini, viuFora = 0, tot = 0;
      // o guarda-corpo é fino: de alguma borda até 15 cm chega a área externa
      for (let k = 0; k < lab.length; k += 7) { if (lab[k] !== l) continue; for (const p of passo) if (D[k + p] === -1) { tot++; const [n, z] = alcance(k, p, Math.round(0.15 / g)); if (z >= 0 && lab[z] >= 0 && regs[lab[z]].fora) viuFora++; } }
      if (tot && viuFora > 0.3 * tot) lajes.add(l); });
    for (const l of lajes) { const cs = []; for (let c = 0; c < lab.length; c++) if (lab[c] === l) cs.push(c); let fila = [];
      for (const c of cs) for (const p of passo) { if (D[c + p] !== -1) continue; const [, z] = alcance(c, p, n80); if (z >= 0 && D[z] >= 0 && lab[z] >= 0 && !lajes.has(lab[z])) { D[c] = D[z]; fila.push(c); break; } }
      // sem cômodo na frente (parede, pilar): o dono mais perto, andando pela laje; entre dois, divide no meio da divisa
      const achou = fila.slice(); for (let h = 0; h < fila.length; h++) { const c = fila[h]; for (const p of passo) if (lab[c + p] === l && D[c + p] === -2) { D[c + p] = D[c]; fila.push(c + p); } }
      if (achou.length) { const hor = Math.abs(achou[achou.length - 1] % W - achou[0] % W) * W > Math.abs(achou[achou.length - 1] - achou[0]), viz = new Map();   // divisão reta: vale o dono da beira da fachada
        for (const c of achou) viz.set(hor ? c % W : Math.floor(c / W), D[c]); const ks = [...viz.keys()].sort((a, b) => a - b);
        for (const c of cs) { const k = hor ? c % W : Math.floor(c / W); let b = ks[0]; for (const q of ks) if (Math.abs(q - k) < Math.abs(b - k)) b = q; D[c] = viz.get(b); } } }
    F.lajes = lajes;
    const faces = segsDe(base, l => l.cat === 'parede'), pilares = base.linhas.filter(l => l.cat === 'pilar' && l.fechado).map(l => [Math.min(...l.pts.map(p => p[0])), Math.min(...l.pts.map(p => p[1])), Math.max(...l.pts.map(p => p[0])), Math.max(...l.pts.map(p => p[1]))]);
    const out = [], mx = Math.round(1 / g), lim = Math.round(0.45 / g);
    for (let i = 0; i < nFin; i++) {
      if (ruim.has(i)) { out.push(null); continue; }
      // de cada face, em linha reta, até o outro lado da parede. Pico estreito (menos de 45 cm) numa face é a parede do vizinho que nasce do outro lado: não conta
      const C = new Uint8Array(W * H); let tem = false;
      for (let c = 0; c < D.length; c++) if (D[c] === i) { C[c] = 4; tem = true; } if (!tem) { out.push(null); continue; }
      for (let q = 0; q < 4; q++) { const p = passo[q], lado = q < 2 ? W : 1, visto = new Uint8Array(W * H), eh = c => c >= 0 && c < D.length && D[c] === i && D[c + p] === -1;
        for (let c0 = 0; c0 < D.length; c0++) { if (visto[c0] || !eh(c0)) continue; const face = [c0]; visto[c0] = 1;
          for (let c = c0; ;) { const n = [c + lado, c + lado + p, c + lado - p].find(v => eh(v) && !visto[v]); if (n == null) break; visto[n] = 1; face.push(n); c = n; }
          const prof = face.map(c => { const [k, z] = alcance(c, p, mx); return z < 0 ? 1e6 : k; }), N = prof.length, er = new Float64Array(N), w = Math.min(lim, N);
          for (let k = 0; k + w <= N; k++) { let m = Infinity; for (let j = k; j < k + w; j++) m = Math.min(m, prof[j]); for (let j = k; j < k + w; j++) er[j] = Math.max(er[j], m); }
          face.forEach((c, k) => { if (er[k] > mx) return; for (let j = 1; j <= er[k]; j++) C[c + p * j] |= q < 2 ? 1 : 2; }); } }
      // canto: na horizontal chega à parede de cima ou de baixo (2) e na vertical à do lado (1)
      const chega = (c, p, bit) => { for (let k = 0; k < mx; k++) { c += p; if (c < 0 || c >= D.length) return false; if (C[c] & bit) return true; if (D[c] !== -1) return false; } return false; };
      const cantos = []; for (let c = 0; c < D.length; c++) if (D[c] === -1 && !C[c] && (chega(c, 1, 2) || chega(c, -1, 2)) && (chega(c, W, 1) || chega(c, -W, 1))) cantos.push(c); for (const c of cantos) C[c] = 8;
      // vão na parede com o mesmo contorno dos dois lados: fecha
      const ate = (c, p) => { for (let k = 0; k <= lim; k++) { c += p; if (c < 0 || c >= D.length || (D[c] !== -1 && !C[c])) return 1e6; if (C[c]) return k; } return 1e6; };
      const vaos = []; for (let c = 0; c < D.length; c++) if (D[c] === -1 && !C[c] && (ate(c, 1) + ate(c, -1) <= lim || ate(c, W) + ate(c, -W) <= lim)) vaos.push(c); for (const c of vaos) C[c] = 8;
      // toco de parede que termina ali mesmo do lado de fora (até 50 cm): entra, para a parede fechar na ponta
      const m50 = Math.round(0.5 / g), tocos = []; for (let c = 0; c < D.length; c++) { if (D[c] !== -1 || C[c]) continue;
        for (const p of passo) { const [k, z] = alcance(c, p, m50); if (z < 0 || lab[z] < 0 || !regs[lab[z]].fora) continue; let j = 0, d = c; while (j < m50 && D[d] === -1 && !C[d]) { d -= p; j++; } if (C[d] && C[d] !== 4 && j + k <= m50) { tocos.push(c); break; } } }
      for (const c of tocos) C[c] = 16;
      // pilar com a maior parte no apartamento (passa ao lado do armário do corredor): entra inteiro, até as faces da parede em volta dele
      for (const [x0, y0, x1, y1] of pilares) { const cs = []; let n = 0; for (let y = y0 + g / 2; y < y1; y += g) for (let x = x0 + g / 2; x < x1; x += g) { const c = F.cel(x, y); if (c < 0) continue; cs.push(c); if (C[c]) n++; } if (n < 0.5 * cs.length || n > 0.97 * cs.length) continue;
        const q = [x0, y0, x1, y1]; for (const s of faces) { const v = Math.abs(s[0] - s[2]) < 0.002 ? 0 : Math.abs(s[1] - s[3]) < 0.002 ? 1 : -1; if (v < 0) continue; const w = 1 - v, lado = [q[w], q[w + 2]]; if (Math.min(lado[1], Math.max(s[w], s[w + 2])) - Math.max(lado[0], Math.min(s[w], s[w + 2])) < 0.3 * (lado[1] - lado[0])) continue;
          if (s[v] < q[v] && s[v] > [x0, y0][v] - 0.05) q[v] = s[v]; if (s[v] > q[v + 2] && s[v] < [x1, y1][v] + 0.05) q[v + 2] = s[v]; }
        for (let y = q[1] + g / 4; y < q[3]; y += g / 2) for (let x = q[0] + g / 4; x < q[2]; x += g / 2) { const c = F.cel(x, y); if (c >= 0 && D[c] === -1) C[c] = C[c] || 8; } }
      const bruto = contorno({ W, H, g, x0: F.x0, y0: F.y0 }, c => C[c] > 0); out.push(bruto.length > 3 ? encaixarContorno(base, bruto) : null);
    }
    return out;
  }
  // cada lado do contorno vai para cima da linha do DXF que está ali (ou para o alinhamento da mais perto); os cantos são os cruzamentos
  function encaixarContorno(base, P) {
    const S = segsDe(base, l => l.cat === 'parede' || l.cat === 'pilar' || l.cat === 'esquadria').filter(s => Math.hypot(s[2] - s[0], s[3] - s[1]) > 0.04), T = 0.045;
    const lados = P.map((a, i) => { const b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L]; let best = null, bn = 0;
      for (const s of S) { const l2 = Math.hypot(s[2] - s[0], s[3] - s[1]), w = [(s[2] - s[0]) / l2, (s[3] - s[1]) / l2]; if (Math.abs(w[0] * u[1] - w[1] * u[0]) > Math.max(0.03, Math.min(0.3, 0.03 / L))) continue;
        const d = q => Math.abs((q[0] - s[0]) * w[1] - (q[1] - s[1]) * w[0]), dd = Math.max(d(a), d(b)); if (dd > T) continue;
        const t = q => (q[0] - a[0]) * u[0] + (q[1] - a[1]) * u[1], t0 = Math.min(t(s), t([s[2], s[3]])), t1 = Math.max(t(s), t([s[2], s[3]])), sob = Math.min(L, t1) - Math.max(0, t0); if (sob < -1) continue;
        const nota = (sob > 0 ? 1 + sob / L : 0.5 + sob * 0.4) - dd * 12; if (nota > bn) { bn = nota; best = { o: [s[0], s[1]], u: w }; } }
      return best || { o: a, u, solto: true }; });
    // lados seguidos no mesmo alinhamento viram um só
    const J = []; lados.forEach((l, i) => { const k = J[J.length - 1], mesmo = (x, y) => Math.abs(x.u[0] * y.u[1] - x.u[1] * y.u[0]) < 0.003 && Math.abs((P[i][0] - x.o[0]) * x.u[1] - (P[i][1] - x.o[1]) * x.u[0] - ((P[i][0] - y.o[0]) * x.u[1] - (P[i][1] - y.o[1]) * x.u[0])) < 0.004; if (k && mesmo(k.l, l)) return; J.push({ l, p: P[i] }); });
    const o = []; J.forEach((k, i) => { const a = J[(i - 1 + J.length) % J.length].l, b = k.l, den = a.u[0] * b.u[1] - a.u[1] * b.u[0], pe = l => { const t = (k.p[0] - l.o[0]) * l.u[0] + (k.p[1] - l.o[1]) * l.u[1]; return [l.o[0] + l.u[0] * t, l.o[1] + l.u[1] * t]; };
      if (Math.abs(den) > 0.05) { const t = ((b.o[0] - a.o[0]) * b.u[1] - (b.o[1] - a.o[1]) * b.u[0]) / den, q = [a.o[0] + a.u[0] * t, a.o[1] + a.u[1] * t]; if (Math.hypot(q[0] - k.p[0], q[1] - k.p[1]) < 0.12) return o.push(q); }
      o.push(pe(a), pe(b)); });
    return reta(bicos(o.map(q => [r3(q[0]), r3(q[1])])));
  }
  // canto chanfrado em menos de 4 cm entre dois lados: um canto só, onde os lados se encontram
  function bicos(p) { for (let i = 0; i < p.length && p.length > 4; i++) { const n = p.length, a = p[(i - 1 + n) % n], b = p[i], c = p[(i + 1) % n], d = p[(i + 2) % n], u = [b[0] - a[0], b[1] - a[1]], v = [d[0] - c[0], d[1] - c[1]], den = u[0] * v[1] - u[1] * v[0], L = Math.hypot(b[0] - c[0], b[1] - c[1]);
      if (L < 0.004 || L > 0.04 || Math.abs(den) < 0.05 * Math.hypot(...u) * Math.hypot(...v)) continue; const t = ((c[0] - a[0]) * v[1] - (c[1] - a[1]) * v[0]) / den, q = [r3(a[0] + u[0] * t), r3(a[1] + u[1] * t)];
      if (Math.hypot(q[0] - b[0], q[1] - b[1]) < 0.06 && Math.hypot(q[0] - c[0], q[1] - c[1]) < 0.06) { p[i] = q; p.splice((i + 1) % n, 1); } } return p; }
  // tira os cantos repetidos e os que estão na reta dos vizinhos
  function reta(p) { for (let i = 0; i < p.length && p.length > 3;) { const a = p[(i - 1 + p.length) % p.length], b = p[i], c = p[(i + 1) % p.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.004 || (L > 1e-6 && Math.abs((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / L < 0.003)) { p.splice(i, 1); i = Math.max(0, i - 2); } else i++; } return p; }
  // o pilar que cabe no contorno: inteiro, ou só o pedaço de dentro (null: nada)
  function pilarNoContorno(pts, P, exato) { const q = (exato ? pts.every(p => dentro(p[0], p[1], P) || distPoli(p[0], p[1], P) < 0.02) : dentro(...centroPil(pts), P)) ? pts : pedacoPilar(pts, P); return q && Math.abs(area(q)) > 0.002 ? q : null; }
  // desenho de um final com o contorno exato: cada linha cortada em cima dele, e a parede (ou a laje) cortada fecha com um traço
  function recorteExato(base, P) {
    const F = gradeFina(base), linhas = [], xs = P.map(p => p[0]), ys = P.map(p => p[1]), bb = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], EPS = 0.006;
    const corta = (a, b) => cortarSeg(a, b, P, bb, EPS).map(s => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
      s.cortado.forEach((c, k) => { if (!c) return; let bt = 0, bd = 0.03;   // a ponta cortada para exatamente em cima do contorno
        P.forEach((p, i) => { const q = P[(i + 1) % P.length], e = [q[0] - p[0], q[1] - p[1]], den = d[0] * e[1] - d[1] * e[0], M = Math.hypot(...e); if (Math.abs(den) < 0.05 * M) return; const w = [p[0] - s[k * 2], p[1] - s[k * 2 + 1]], t = (w[0] * e[1] - w[1] * e[0]) / den, u = (w[0] * d[1] - w[1] * d[0]) / den; if (u > -0.01 / M && u < 1 + 0.01 / M && Math.abs(t) < bd) { bd = Math.abs(t); bt = t; } });
        s[k * 2] += d[0] * bt; s[k * 2 + 1] += d[1] * bt; }); return s; }).filter(s => Math.hypot(s[2] - s[0], s[3] - s[1]) > 0.012);
    const lados = q => q.slice(1).map((v, i) => [...q[i], ...v]);
    for (const l of base.linhas) {
      if (l.pts.every(p => p[0] < bb[0] - 0.05) || l.pts.every(p => p[0] > bb[2] + 0.05) || l.pts.every(p => p[1] < bb[1] - 0.05) || l.pts.every(p => p[1] > bb[3] + 0.05)) continue;
      if (l.cat === 'pilar' && l.fechado) { const q = pilarNoContorno(l.pts, P, 1); if (q) linhas.push({ cat: 'pilar', segs: lados(q), fechado: true, pts: q }); continue; }
      const segs = lados(l.pts).flatMap(s => corta([s[0], s[1]], [s[2], s[3]])); if (segs.length) linhas.push({ cat: l.cat, segs, fechado: l.fechado && segs.length === l.pts.length - 1, pts: l.pts });
    }
    const fixas = linhas.filter(l => l.cat === 'parede' || l.cat === 'pilar' || l.cat === 'esquadria').flatMap(l => l.segs.map(s => [...s, l.cat === 'parede' ? 0.03 : 0.012])).concat(portasGiro(base).flatMap(({ h, e, v }) => [[...h, ...e], [h[0] + v[0], h[1] + v[1], e[0] + v[0], e[1] + v[1]]]));   // no vão da porta não se fecha
    const fecho = { parede: [], esquadria: [] }, solidas = linhas.filter(l => l.cat === 'parede' || l.cat === 'pilar').flatMap(l => l.segs);
    const larga = (x, y) => { const c = F.cel(x, y), l = c < 0 ? -1 : F.lab[c]; return l >= 0 && F.regs[l].larg > 0.25; };
    P.forEach((a, i) => { const b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], tem = [];
      for (const s of fixas) { const d = (x, y) => (y - a[1]) * u[0] - (x - a[0]) * u[1], t = (x, y) => (x - a[0]) * u[0] + (y - a[1]) * u[1], d0 = d(s[0], s[1]), t0 = t(s[0], s[1]), t1 = t(s[2], s[3]); if (Math.abs(d0) > (s[4] || 0.012) || Math.abs(d0 - d(s[2], s[3])) > 0.005 || Math.abs(t1 - t0) < 0.01) continue; tem.push([Math.min(t0, t1), Math.max(t0, t1), d0]); }   // até 3 cm: a face com um ressalto pequeno, que o contorno não acompanha
      tem.sort((x, y) => x[0] - y[0]); let t = 0, da = 0; for (const [x, y, dd] of [...tem, [L, L, 0]]) { const f = Math.min(x, L); if (f - t > 0.012) { const o = Math.abs(da - dd) < 0.005 ? dd : 0, q = [t, f].flatMap(v => [r3(a[0] + u[0] * v - u[1] * o), r3(a[1] + u[1] * v + u[0] * o)]), m = [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2];
          const naParede = [[q[0], q[1]], [q[2], q[3]]].some(p => solidas.some(s => distPoli(p[0], p[1], [[s[0], s[1]], [s[2], s[3]]]) < 0.01));   // no canto do guarda-corpo não há parede
          fecho[!naParede || larga(m[0] - u[1] * 0.04, m[1] + u[0] * 0.04) && larga(m[0] + u[1] * 0.04, m[1] - u[0] * 0.04) ? 'esquadria' : 'parede'].push(q); } if (y > t) { t = y; da = dd; } } });
    for (const k in fecho) if (fecho[k].length) linhas.push({ cat: k, segs: fecho[k], fechado: false, pts: [] });
    // começo da parede do vizinho (até 3,5 cm até o contorno, sem encontrar nada ali): sai
    const todas = linhas.filter(l => l.cat !== 'hachura' && l.cat !== 'forro').flatMap(l => l.segs);
    for (const l of linhas) if (l.cat === 'parede') l.segs = l.segs.filter(s => !(s.cortado && Math.hypot(s[2] - s[0], s[3] - s[1]) < 0.035 && s.cortado.some((c, k) => c && !todas.some(q => q !== s && distPoli(s[k * 2], s[k * 2 + 1], [[q[0], q[1]], [q[2], q[3]]]) < 0.01))));
    // o nome da laje técnica vai para o meio da parte deste final
    const textos = base.textos.flatMap(t => { if (t.k !== 'nome' || !/LAJE/i.test(t.t)) return dentro(t.x, t.y, P) ? [t] : []; const c0 = F.cel(t.x, t.y), l = c0 < 0 ? -1 : F.lab[c0]; if (l < 0 || F.regs[l].fora) return dentro(t.x, t.y, P) ? [t] : [];
      let n = 0, x = 0, y = 0; for (let c = F.regs[l].ini; c < F.lab.length; c++) if (F.lab[c] === l) { const a = F.x0 + (c % F.W + 0.5) * F.g, b = F.y0 + (Math.floor(c / F.W) + 0.5) * F.g; if (dentro(a, b, P)) { n++; x += a; y += b; } } return n > 250 ? [Object.assign({}, t, { x: r3(x / n), y: r3(y / n) })] : []; }), pecas = base.pecas.filter(p => dentro(p.c[0], p.c[1], P));
    return { linhas, pecas, textos: nomear(base, P, textos), bb, extFora: [] };
  }
  // cômodo sem nome (nem no projeto nem em textos) e com cama: entra o nome DORMITÓRIO no meio dele (edita-se com a ferramenta Nome)
  function quartos(base, pecas, textos) {
    const F = gradeFina(base), nomes = base.textos.concat(textos).filter(t => t.k === 'nome'), com = new Set(nomes.map(t => regiaoEm(F, t.x, t.y))), o = [];
    for (const p of pecas) { const q = p.linhas.flat(), w = [0, 1].map(k => Math.max(...q.map(v => v[k])) - Math.min(...q.map(v => v[k]))).sort((a, b) => a - b); if (!(w[0] > 1.2 && w[0] < 2.1 && w[1] > 1.8 && w[1] < 2.3)) continue;
      const c0 = F.cel(...p.c), l = c0 < 0 ? -1 : F.lab[c0]; if (l < 0 || com.has(l) || F.regs[l].fora || F.regs[l].area < 5) continue; com.add(l); let n = 0, x = 0, y = 0; for (let c = F.regs[l].ini; c < F.lab.length; c++) if (F.lab[c] === l) { n++; x += c % F.W; y += Math.floor(c / F.W); }
      o.push({ x: r3(F.x0 + (x / n + 0.5) * F.g), y: r3(F.y0 + (y / n + 0.5) * F.g), h: (nomes[0] || { h: 0.1 }).h, rot: 0, t: 'DORMITÓRIO', k: 'nome' }); }
    return o;
  }
  // laje técnica do final sem nome no projeto: entra o nome no meio da parte dele, deitado ou em pé conforme o lado maior
  function nomesLajes(base, P, textos) { const F = gradeFina(base); if (!F.lajes) proporFinais(base); const nomes = base.textos.concat(textos).filter(t => t.k === 'nome'), o = [];
    for (const l of F.lajes || []) { if (nomes.some(t => dentro(t.x, t.y, P) && regiaoEm(F, t.x, t.y) === l)) continue; let n = 0, x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
      for (let c = F.regs[l].ini; c < F.lab.length; c++) if (F.lab[c] === l) { const x = F.x0 + (c % F.W + 0.5) * F.g, y = F.y0 + (Math.floor(c / F.W) + 0.5) * F.g; if (!dentro(x, y, P)) continue; n++; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      if (n > 250) o.push({ x: r3((x0 + x1) / 2), y: r3((y0 + y1) / 2), h: (nomes[0] || { h: 0.1 }).h, rot: y1 - y0 > x1 - x0 ? Math.PI / 2 : 0, t: 'LAJE TÉCNICA', k: 'nome' }); }
    return o; }
  /* a ponta solta a até 15 cm de uma linha, na direção dela, conta como encostada: a parede da divisa anda e a do shaft, que não estica, fica curta.
     A que passou da parede (cruza uma linha nos últimos 15 cm) fica como está */
  function encostar(S) { const F = 0.15, ate = (ax, ay, bx, by) => { const L = Math.hypot(bx - ax, by - ay), u = [(bx - ax) / L, (by - ay) / L]; let m = F; if (L < 0.05) return [bx, by];
      for (const s of S) { const w = [s[2] - s[0], s[3] - s[1]], d = u[0] * w[1] - u[1] * w[0], q = [s[0] - bx, s[1] - by]; if (Math.abs(d) < 1e-6) continue; const t = (q[0] * w[1] - q[1] * w[0]) / d, k = (q[0] * u[1] - q[1] * u[0]) / d, f = 0.005 / Math.hypot(...w); if (t > -Math.min(F, L - 0.005) && t < m && k > -f && k < 1 + f) m = t; }
      return m > 0.005 && m < F ? [bx + u[0] * m, by + u[1] * m] : [bx, by]; };
    return S.map(s => [...ate(s[2], s[3], s[0], s[1]), ...ate(...s)]); }
  // os shafts do desenho atual de um final (rec: o recorte, editado ou não), e não os da planta importada: a parede movida leva o miolo dela junto
  const shaftsDe = rec => shafts({ bb: rec.bb, linhas: encostar(rec.linhas.filter(l => l.cat === 'parede' || l.cat === 'pilar').flatMap(l => l.segs)).map(s => ({ cat: 'parede', pts: [[s[0], s[1]], [s[2], s[3]]] })).concat(rec.linhas.filter(l => l.cat === 'pilar' && l.fechado)) });
  /* shafts: os vãos fechados por parede, de 5 cm a 1 m² e sem pilar dentro. em(x, y): qual deles está no ponto (-1: nenhum); bb: a caixa de cada um.
     Quem decide se é shaft de um cômodo é AB2Cotas: a chapa fina com o vão atrás */
  const SHAFTS = new WeakMap();
  function shafts(base) { if (SHAFTS.has(base)) return SHAFTS.get(base); const F = gradeFina(base), bb = new Map(), pil = new Set(base.linhas.filter(l => l.cat === 'pilar' && l.fechado).map(l => { const c = F.cel(...centroPil(l.pts)); return c < 0 ? -1 : F.lab[c]; }));
    F.regs.forEach((r, l) => { if (!r.fora && r.area > 0.01 && r.area < 1 && r.larg > 0.05 && !pil.has(l)) bb.set(l, [1e9, 1e9, -1e9, -1e9]); });
    for (let c = 0; c < F.lab.length; c++) { const q = bb.get(F.lab[c]); if (!q) continue; const x = F.x0 + (c % F.W) * F.g, y = F.y0 + Math.floor(c / F.W) * F.g; q[0] = Math.min(q[0], x); q[1] = Math.min(q[1], y); q[2] = Math.max(q[2], x + F.g); q[3] = Math.max(q[3], y + F.g); }
    for (const [l, q] of bb) if (F.regs[l].area < 0.5 * (q[2] - q[0]) * (q[3] - q[1])) bb.delete(l);   // em L ou em volta de outro vão: é o miolo da parede
    const o = { bb, em: (x, y) => { const c = F.cel(x, y); return c >= 0 && bb.has(F.lab[c]) ? F.lab[c] : -1; } }; SHAFTS.set(base, o); return o; }
  // região da grade fina no ponto ou, em cima de uma linha, a mais perto até 30 cm (-1: nenhuma)
  function regiaoEm(F, x, y) { let best = -1, bd = 0.3; for (let j = -15; j <= 15; j++) for (let i = -15; i <= 15; i++) { const d = Math.hypot(i, j) * F.g, c = d < bd ? F.cel(x + i * F.g, y + j * F.g) : -1; if (c >= 0 && F.lab[c] >= 0) { bd = d; best = F.lab[c]; } } return best; }
  /* nomes dos cômodos de um final. Com 2 banhos: o que tem uma porta só, para um dormitório, é o BANHO SUÍTE e o dormitório é a SUÍTE;
     o outro, com porta para a sala ou o corredor, é o BANHO SOCIAL. Sem certeza, o nome que repete ganha número (de cima para baixo e
     da esquerda para a direita, como em AB2Cotas). Nome dado à mão (t.mao) nunca muda. textos: os do final; devolve uma lista nova, com
     os mesmos ids. shortcut: só vê porta de giro; se aparecer banho com porta de correr, incluir em portasGiro. */
  const simples = t => t.replace(/\s+/g, ' ').trim(), RE_BANHO = /^BANH(O|EIRO)( \d+| SOCIAL| SU[IÍ]TE)?$/i, RE_QUARTO = /^(DORMIT[OÓ]RIO( \d+)?|SU[IÍ]TE)$/i;
  function nomear(base, P, textos) {
    const F = gradeFina(base), pecas = base.pecas.filter(p => dentro(p.c[0], p.c[1], P)), out = textos.concat(quartos(base, pecas, textos), nomesLajes(base, P, textos)).map(t => Object.assign({}, t)), nomes = out.filter(t => t.k === 'nome' && dentro(t.x, t.y, P)), reg = new Map(nomes.map(t => [t, regiaoEm(F, t.x, t.y)]));
    const banhos = new Set(pecas.filter(p => /vaso/i.test(p.fam)).map(p => regiaoEm(F, ...p.c)).concat(nomes.filter(t => RE_BANHO.test(simples(t.t))).map(t => reg.get(t)))), quarto = l => nomes.some(t => reg.get(t) === l && /DORMIT|SU[IÍ]TE|QUARTO/i.test(t.t) && !banhos.has(l));
    if (banhos.size === 2 && !banhos.has(-1)) {
      const vai = new Map([...banhos].map(l => [l, []]));   // para onde dá cada porta do banho
      for (const { h, e, v } of portasGiro(base)) { const L = Math.hypot(e[0] - h[0], e[1] - h[1]), n = [(h[1] - e[1]) / L, (e[0] - h[0]) / L], m = [(h[0] + e[0] + v[0]) / 2, (h[1] + e[1] + v[1]) / 2];
        const [a, b] = [1, -1].map(k => { for (let d = 0.02; d < 0.6; d += 0.02) { const c = F.cel(m[0] + n[0] * d * k, m[1] + n[1] * d * k), l = c < 0 ? -1 : F.lab[c]; if (l >= 0 && F.regs[l].area > 0.5) return l; } return -1; });
        if (a !== b) { if (vai.has(a)) vai.get(a).push(b); if (vai.has(b)) vai.get(b).push(a); } }
      const suite = [...banhos].filter(l => vai.get(l).length === 1 && quarto(vai.get(l)[0])), social = [...banhos].filter(l => vai.get(l).some(k => k >= 0 && !quarto(k) && !banhos.has(k)));
      if (suite.length === 1 && social.length === 1) for (const t of nomes) { if (t.mao) continue; const l = reg.get(t), s = simples(t.t);
        if (banhos.has(l) && RE_BANHO.test(s)) t.t = l === suite[0] ? 'BANHO\nSUÍTE' : 'BANHO\nSOCIAL'; else if (l === vai.get(suite[0])[0] && RE_QUARTO.test(s)) t.t = 'SUÍTE'; } }
    const iguais = new Map(); for (const t of nomes) if (!/LAJE/i.test(t.t)) { const s = simples(t.t); (iguais.get(s) || iguais.set(s, []).get(s)).push(t); }
    for (const g of iguais.values()) if (g.length > 1) g.sort((a, b) => Math.abs(a.y - b.y) > 0.5 ? b.y - a.y : a.x - b.x).forEach((t, i) => { if (!t.mao) t.t += ' ' + (i + 1); });
    return out;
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
  function cortarSeg(a, b, P, bb, borda) {   // borda: a folga, se não for a de 8 cm (contorno exato: sem tirar tocos nem fechar falhas)
    const BD = borda || BORDA;
    bb = bb || [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))];
    if (Math.max(a[0], b[0]) < bb[0] - BD || Math.min(a[0], b[0]) > bb[2] + BD || Math.max(a[1], b[1]) < bb[1] - BD || Math.min(a[1], b[1]) > bb[3] + BD) return [];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy), ok = t => { const x = a[0] + dx * t, y = a[1] + dy * t; return dentro(x, y, P) || distPoli(x, y, P) < BD; };
    const n = Math.max(1, Math.ceil(L / 0.02)), tr = [], pedaco = (t0, t1) => { if (t1 - t0 > 1e-6) tr.push([t0, t1]); };
    let ant = ok(0), ini = 0;
    for (let i = 1; i <= n; i++) { const v = ok(i / n); if (v === ant) continue; let lo = (i - 1) / n, hi = i / n; for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (ok(m) === ant) lo = m; else hi = m; }
      if (ant) pedaco(ini, lo); else ini = hi; ant = v; }
    if (ant) pedaco(ini, 1);
    // falha de até 30 cm na mesma linha (a face oscila em cima do contorno): fecha; depois tira os tocos
    if (!borda) for (let i = tr.length - 1; i > 0; i--) if ((tr[i][0] - tr[i - 1][1]) * L < 0.3) { tr[i - 1][1] = tr[i][1]; tr.splice(i, 1); }
    return tr.filter(([t0, t1]) => t1 - t0 > 1 - 1e-9 || (t1 - t0) * L >= (borda ? 0.012 : 0.3)).map(([t0, t1]) => Object.assign([a[0] + dx * t0, a[1] + dy * t0, a[0] + dx * t1, a[1] + dy * t1], { cortado: [t0 > 1e-9, t1 < 1 - 1e-9] }));
  }
  // ponta cortada pelo contorno não fica pendurada: recua até a última parede (ou pilar) que a linha cruza ou toca.
  // A fachada termina no pilar ou na parede de divisa; a ponta de parede do vizinho, que nasce na face de fora da divisa, some.
  function recuarPontas(sg, paredes, propria) {
    let [x0, y0, x1, y1] = sg; const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy); if (L < 1e-9) return null;
    // cruzamentos com as outras paredes: tocando (até 1 cm da ponta da outra) e, à parte, no prolongamento dela (até 30 cm)
    const ts = [], tsP = [];
    for (const w of paredes) { if (w === propria) continue; const ex = w[2] - w[0], ey = w[3] - w[1], den = dx * ey - dy * ex, lw = Math.hypot(ex, ey); if (Math.abs(den) < 1e-9 * L * lw) continue;
      const t = ((w[0] - x0) * ey - (w[1] - y0) * ex) / den, u = ((w[0] - x0) * dy - (w[1] - y0) * dx) / den; if (!(t > 1e-6 && t < 1 - 1e-6)) continue;
      if (u >= -0.01 / lw && u <= 1 + 0.01 / lw) ts.push(t); else if (u >= -0.3 / lw && u <= 1 + 0.3 / lw && Math.abs(den) > 0.9 * L * lw) tsP.push(t); }
    let t0 = 0, t1 = 1;
    const ini = l => l.sort((a, b) => a - b)[0], fim = (l, m) => l.filter(t => t > m).sort((a, b) => b - a)[0];
    if (sg.cortado[0]) { const t = ini(ts.slice()) ?? ini(tsP.slice()); if (t != null) t0 = t; }
    if (sg.cortado[1]) { const t = fim(ts, t0) ?? fim(tsP, t0); if (t != null) t1 = t; }
    if ((t1 - t0) * L < 0.02) return null;
    const novo = [x0 + dx * t0, y0 + dy * t0, x0 + dx * t1, y0 + dy * t1], recuou = [t0 > 0, t1 < 1];
    // cortada e sem parede para recuar: fica só se for comprida (toco de menos de 30 cm sai)
    if (((sg.cortado[0] && !recuou[0]) || (sg.cortado[1] && !recuou[1])) && (t1 - t0) * L < 0.3) return null;
    return novo;
  }
  // a linha "enxerga" um cômodo do apartamento? Da linha, para os dois lados, na perpendicular, até 60 cm, andando só por
  // parede (célula ocupada) ou vão minúsculo/estreito dentro dela; um cômodo de outro (ou a circulação) no caminho bloqueia.
  const RASTERS = new WeakMap();
  function visao(base, P) {
    const R = RASTERS.get(base) || (RASTERS.set(base, raster(base, 0.05)), RASTERS.get(base)), proprio = new Uint8Array(R.regs.length), conta = new Map();
    const xs = P.map(p => p[0]), ys = P.map(p => p[1]), i0 = Math.max(0, Math.floor((Math.min(...xs) - R.x0) / R.g)), i1 = Math.min(R.W - 1, Math.ceil((Math.max(...xs) - R.x0) / R.g)), j0 = Math.max(0, Math.floor((Math.min(...ys) - R.y0) / R.g)), j1 = Math.min(R.H - 1, Math.ceil((Math.max(...ys) - R.y0) / R.g));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const l = R.lab[j * R.W + i]; if (l < 0) continue; const c = conta.get(l) || conta.set(l, [0, 0]).get(l); c[1]++; if (dentro(R.x0 + (i + 0.5) * R.g, R.y0 + (j + 0.5) * R.g, P)) c[0]++; }
    const comodo = l => l >= 0 && !R.regs[l].fora && R.regs[l].area > 0.3 && !R.regs[l].fino;
    for (const [l, [d]] of conta) if (comodo(l) && d > 0.6 * R.regs[l].n) proprio[l] = 1;   // cômodo do apartamento: a maior parte dentro do contorno
    const ve = (x, y, nx, ny) => { for (const sg of [1, -1]) for (let t = 0.01; t <= 0.6; t += R.g / 2) { const c = R.cel(x + nx * sg * t, y + ny * sg * t); if (c < 0) break; const l = R.lab[c];
      if (l < 0 || !comodo(l)) continue; if (proprio[l]) return true; break; } return false; };
    // dá para fora do prédio (laje técnica, sacada, floreira): de um dos lados, até 60 cm, só há área externa
    ve.fora = (x, y, nx, ny) => [1, -1].some(sg => { let viu = false; for (let t = 0.03; t <= 0.6; t += R.g) { const c = R.cel(x + nx * sg * t, y + ny * sg * t); if (c < 0) return viu; const l = R.lab[c]; if (l < 0) continue; if (!R.regs[l].fora) return false; viu = true; } return viu; });
    return ve;
  }
  // o trecho enxerga o apartamento em algum de 3 pontos (1/4, meio, 3/4)? Ponta de parede do vizinho e shaft dele não enxergam
  function enxerga(sg, ve) {
    const [x0, y0, x1, y1] = sg, dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy); if (L < 1e-9) return false;
    return [0.25, 0.5, 0.75].some(t => ve(x0 + dx * t, y0 + dy * t, -dy / L, dx / L));
  }
  // linha inteira dentro do contorno que dá para fora do prédio: é do apartamento (laje técnica, sacada); as pontas cortadas do vizinho não entram aqui
  function paraFora(sg, ve) { const [x0, y0, x1, y1] = sg, dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy); if (L < 1e-9) return false; return [0.25, 0.5, 0.75].some(t => ve.fora(x0 + dx * t, y0 + dy * t, -dy / L, dx / L)); }
  // interseção de polígonos (Sutherland–Hodgman): o sujeito pode ter qualquer forma; o recortador precisa ser convexo (o pilar)
  function recortarPoli(suj, rec) {
    rec = rec.length > 1 && rec[0][0] === rec[rec.length - 1][0] && rec[0][1] === rec[rec.length - 1][1] ? rec.slice(0, -1) : rec;
    const sg = area(rec) > 0 ? 1 : -1; let out = suj.map(v => v.slice());
    for (let i = 0; i < rec.length && out.length; i++) {
      const A = rec[i], Bq = rec[(i + 1) % rec.length], ok = p => sg * ((Bq[0] - A[0]) * (p[1] - A[1]) - (Bq[1] - A[1]) * (p[0] - A[0])) >= -1e-9;
      const cruz = (P, Q) => { const d1 = (Bq[0] - A[0]) * (P[1] - A[1]) - (Bq[1] - A[1]) * (P[0] - A[0]), d2 = (Bq[0] - A[0]) * (Q[1] - A[1]) - (Bq[1] - A[1]) * (Q[0] - A[0]), t = d1 / (d1 - d2); return [P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t]; };
      const ent = out; out = [];
      for (let j = 0; j < ent.length; j++) { const P = ent[j], Q = ent[(j + 1) % ent.length], pi = ok(P), qi = ok(Q); if (pi) out.push(P); if (pi !== qi) out.push(cruz(P, Q)); }
    }
    return out;
  }
  // pedaço do pilar fechado que fica dentro do contorno P (o pilar dividido entre dois finais): null se não sobra nada
  const pedacoPilar = (pts, P) => { const q = recortarPoli(P, pts); return q.length >= 3 && Math.abs(area(q)) > 1e-4 ? q.map(v => [r3(v[0]), r3(v[1])]).concat([[r3(q[0][0]), r3(q[0][1])]]) : null; };
  const centroPil = pts => { const q = pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1] ? pts.slice(0, -1) : pts; return [q.reduce((t, v) => t + v[0], 0) / q.length, q.reduce((t, v) => t + v[1], 0) / q.length]; };
  function recorteFinal(base, P, exato) {
    if (exato) return recorteExato(base, P);
    const ve = visao(base, P);
    const linhas = []; let bb = [Infinity, Infinity, -Infinity, -Infinity]; const inc = (x, y) => { bb[0] = Math.min(bb[0], x); bb[1] = Math.min(bb[1], y); bb[2] = Math.max(bb[2], x); bb[3] = Math.max(bb[3], y); };
    const bbP = [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))];
    const perto = l => l.pts.some(p => p[0] > bbP[0] - 1 && p[0] < bbP[2] + 1 && p[1] > bbP[1] - 1 && p[1] < bbP[3] + 1);
    const paredes = []; for (const l of base.linhas) if ((l.cat === 'parede' || l.cat === 'pilar') && perto(l)) for (let i = 0; i + 1 < l.pts.length; i++) paredes.push([...l.pts[i], ...l.pts[i + 1]]);
    // porta ou janela (um bloco): entra inteira ou sai inteira, pela maioria dos pontos dentro do contorno (com folga)
    const esq = new Map(); for (const l of base.linhas) if (l.cat === 'esquadria' && l.peca && perto(l)) (esq.get(l.peca) || esq.set(l.peca, []).get(l.peca)).push(l);
    const esqDentro = new Set(); for (const [k, ls] of esq) { const pts = ls.flatMap(l => l.pts); if (pts.filter(p => dentro(p[0], p[1], P) || distPoli(p[0], p[1], P) < BORDA).length >= 0.5 * pts.length) esqDentro.add(k); }
    const fora = [], extFora = [];   // fora: trechos que não enxergaram o apartamento (candidatos a arremate); extFora: os que o filtro antigo tirava (inteiros: arco de porta, laje técnica, sacada)
    for (const l of base.linhas) {
      if (!perto(l)) continue; const segs = [];
      if (l.cat === 'esquadria' && l.peca) { if (esqDentro.has(l.peca)) { for (let i = 0; i + 1 < l.pts.length; i++) segs.push([...l.pts[i], ...l.pts[i + 1]]); linhas.push({ cat: l.cat, segs, fechado: l.fechado, pts: l.pts }); segs.forEach(s => { inc(s[0], s[1]); inc(s[2], s[3]); }); } continue; }
      // pilar fechado com o centro dentro do contorno: entra inteiro e cheio, mesmo que uma ponta passe do contorno
      if (l.cat === 'pilar' && l.fechado && dentro(...centroPil(l.pts), P)) { for (let i = 0; i + 1 < l.pts.length; i++) segs.push([...l.pts[i], ...l.pts[i + 1]]);
        linhas.push({ cat: l.cat, segs, fechado: true, pts: l.pts }); segs.forEach(s => { inc(s[0], s[1]); inc(s[2], s[3]); }); continue; }
      for (let i = 0; i + 1 < l.pts.length; i++) { const orig = paredes.find(w => w[0] === l.pts[i][0] && w[1] === l.pts[i][1] && w[2] === l.pts[i + 1][0] && w[3] === l.pts[i + 1][1]);
        for (const sg of cortarSeg(l.pts[i], l.pts[i + 1], P, bbP)) { const r = sg.cortado[0] || sg.cortado[1] ? recuarPontas(sg, paredes, orig) : sg.slice(); if (!r) continue; const inteira = !sg.cortado[0] && !sg.cortado[1];
          if (l.cat === 'pilar' || enxerga(r, ve)) segs.push(r); else if (inteira && l.cat !== 'parede') { segs.push(r); extFora.push({ cat: l.cat, seg: r }); }   // arco de porta, bancada…: inteiro dentro do contorno, fica (o filtro do vizinho é para paredes e pedaços cortados)
          else if (inteira && paraFora(r, ve)) { segs.push(r); extFora.push({ cat: l.cat, seg: r }); } else if (l.cat === 'parede') fora.push({ l, r }); } }
      // pilar dividido com o vizinho (o centro fica do outro lado): o pedaço de dentro sai cheio, com a borda do corte
      if (l.cat === 'pilar' && l.fechado && segs.length) { const q = pedacoPilar(l.pts, P); if (q) { const sq = []; for (let i = 0; i + 1 < q.length; i++) sq.push([...q[i], ...q[i + 1]]); linhas.push({ cat: 'pilar', segs: sq, fechado: true, pts: q }); sq.forEach(s => { inc(s[0], s[1]); inc(s[2], s[3]); }); continue; } }
      if (segs.length) { linhas.push({ cat: l.cat, segs, fechado: l.fechado && segs.length === l.pts.length - 1, pts: l.pts }); segs.forEach(s => { inc(s[0], s[1]); inc(s[2], s[3]); }); }
    }
    // arremate: trecho curto (até 45 cm) que liga, pelas duas pontas, faces de parede que ficaram (a ponta da parede na quina)
    const pontas = () => linhas.filter(l => l.cat === 'parede' || l.cat === 'pilar').flatMap(l => l.segs);
    const toca = (x, y, ss) => ss.some(q => { const ex = q[2] - q[0], ey = q[3] - q[1], L2 = ex * ex + ey * ey || 1e-12, t = Math.max(0, Math.min(1, ((x - q[0]) * ex + (y - q[1]) * ey) / L2)); return Math.hypot(x - q[0] - t * ex, y - q[1] - t * ey) < 0.01; });
    for (let volta = 0; volta < 2; volta++) { const ss = pontas(); for (let i = fora.length - 1; i >= 0; i--) { const { l, r } = fora[i]; if (Math.hypot(r[2] - r[0], r[3] - r[1]) > 0.45 || !toca(r[0], r[1], ss) || !toca(r[2], r[3], ss)) continue;
      let alvo = linhas.find(x => x.pts === l.pts); if (!alvo) linhas.push(alvo = { cat: l.cat, segs: [], fechado: false, pts: l.pts }); alvo.segs.push(r); fora.splice(i, 1); } }
    const pecas = base.pecas.filter(p => dentro(p.c[0], p.c[1], P)), textos = base.textos.filter(t => dentro(t.x, t.y, P));
    P.forEach(q => inc(q[0], q[1]));
    return { linhas, pecas, textos, bb, extFora };
  }

  /* ---------------- duas pessoas na mesma planta ----------------
     partes que cada um mexe sozinho: cada final, cada disciplina e o resto (planta de fundo, o que aparece…). somas: a "impressão
     digital" de cada parte na última versão que este aparelho leu ou gravou; com ela se sabe quem mudou o quê. */
  const partes = t => { const o = {}; for (const f of t.finais || []) o['f|' + f.final] = f; for (const k in t.disc || {}) o['d|' + k] = t.disc[k];
    for (const k in t) if (k !== 'finais' && k !== 'disc') o['t|' + k] = t[k]; return o; };
  const soma = v => { const s = JSON.stringify(v) || ''; let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 31) ^ c; } return (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36) + '.' + s.length; };
  const somas = t => { const o = {}, p = partes(t); for (const k in p) o[k] = soma(p[k]); return o; };
  // traz para t (a planta deste aparelho) o que o outro mudou em o; o que os dois mudaram fica como está aqui e volta em "dois"
  function juntarPlantas(t, o, s0) {
    const A = partes(t), Bq = partes(o), mudou = [], dois = [];
    for (const k of new Set([...Object.keys(A), ...Object.keys(Bq)])) {
      const a = soma(A[k]), b = soma(Bq[k]), z = (s0 || {})[k] || soma(undefined); if (a === b || b === z) continue;   // igual, ou só daqui
      if (a !== z) { dois.push(k); continue; }
      const [g, n] = k.split('|'); mudou.push(k);
      if (g === 'f') { t.finais = t.finais.filter(f => f.final !== n); if (Bq[k]) t.finais.push(Bq[k]); t.finais.sort((x, y) => x.final.localeCompare(y.final)); }
      else { const d = g === 'd' ? t.disc || (t.disc = {}) : t; if (Bq[k] === undefined) delete d[n]; else d[n] = Bq[k]; } }
    return { mudou, dois };
  }

  root.AB2Base = { shafts, shaftsDe, encostar, nomear, somas, juntarPlantas, pilarNoContorno, pedacoPilar, recortarPoli, folhasFalsas, centroPil, raster, recuarPontas, montarBase, proporFinais, recorteFinal, cortarSeg, dentro, categoria, familia, tipoTexto, unidadeDe, titulos, area, FAMS: FAMS.map(f => f[0]), FAMS_FIXAS: ['Vaso sanitário', 'Pia e cuba', 'Tanque', 'Chuveiro'] };
})(typeof window !== 'undefined' ? window : globalThis);
