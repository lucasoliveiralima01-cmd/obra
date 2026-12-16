/* As-built · leitor de DXF (ASCII) → linhas e textos por camada, com os blocos já expandidos.
   Lê LINE, LWPOLYLINE, POLYLINE, ARC, CIRCLE, ELLIPSE (aprox.), SPLINE (pelos pontos), TEXT, MTEXT, ATTRIB,
   MULTILEADER (só o texto) e INSERT (blocos, com escala, giro, repetição e aninhados). Cotas e hachuras ficam de fora:
   as medidas vêm do IFC e do campo. Coordenadas nas unidades do desenho.
   Saída: { versao, unidades, entidades: [{ tipo: 'linha', camada, bloco, pts, fechado } | { tipo: 'texto', camada, bloco, x, y, h, rot, texto }] }
   x, y dos textos de várias linhas (MTEXT): o centro da caixa do texto. */
(function (root) {
  'use strict';
  const TAU = Math.PI * 2, rad = g => g * Math.PI / 180;

  // texto do MTEXT sem os códigos de formatação
  function limparMtext(t) {
    return String(t || '')
      .replace(/\\U\+([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
      .replace(/\\[PX]/g, '\n').replace(/\\~/g, ' ')
      .replace(/\\[ACFHQTWfhpc][^;]*;/g, '').replace(/\\S([^;]*);/g, (_, f) => f.replace(/[#^]/, '/'))
      .replace(/\\[LlOoKk]/g, '').replace(/\\\\/g, '\\').replace(/[{}]/g, '')
      .replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%[uUoO]/g, '')
      .replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
  }

  function lerDXF(entrada) {
    let txt = entrada;
    if (typeof entrada !== 'string') {   // ArrayBuffer/Uint8Array: UTF-8 a partir do AutoCAD 2007 (AC1021), antes disso ANSI
      const b = entrada instanceof Uint8Array ? entrada : new Uint8Array(entrada);
      const ini = new TextDecoder('latin1').decode(b.subarray(0, 4000)); const m = ini.match(/\$ACADVER\s*\r?\n\s*1\s*\r?\n\s*AC(\d{4})/);
      txt = new TextDecoder(m && +m[1] >= 1021 ? 'utf-8' : 'windows-1252').decode(b);
    }
    const L = txt.split(/\r?\n/); const P = [];
    for (let i = 0; i + 1 < L.length; i += 2) P.push([+L[i].trim(), L[i + 1]]);
    // seções → listas de entidades cruas: { t: tipo, g: [[código, valor]] }
    let unidades = 0, versao = ''; const blocos = new Map(), ents = []; let sec = null, alvo = null, bloco = null;
    for (let i = 0; i < P.length; i++) {
      const [c, v] = P[i];
      if (c === 0 && v === 'SECTION') { sec = P[i + 1] && P[i + 1][1]; i++; continue; }
      if (c === 0 && v === 'ENDSEC') { sec = null; alvo = null; continue; }
      if (sec === 'HEADER' && c === 9) { if (v === '$INSUNITS') unidades = +P[i + 1][1]; if (v === '$ACADVER') versao = P[i + 1][1].trim(); continue; }
      if (sec === 'BLOCKS') {
        if (c === 0 && v === 'BLOCK') { bloco = { nome: '', x: 0, y: 0, ents: [] }; alvo = null; let j = i + 1;
          for (; j < P.length && P[j][0] !== 0; j++) { if (P[j][0] === 2) bloco.nome = P[j][1]; if (P[j][0] === 10) bloco.x = +P[j][1]; if (P[j][0] === 20) bloco.y = +P[j][1]; }
          blocos.set(bloco.nome, bloco); i = j - 1; continue; }
        if (c === 0 && v === 'ENDBLK') { bloco = null; alvo = null; continue; }
        if (c === 0 && bloco) { alvo = { t: v, g: [] }; bloco.ents.push(alvo); continue; }
      } else if (sec === 'ENTITIES' && c === 0) { alvo = { t: v, g: [] }; ents.push(alvo); continue; }
      if (alvo) alvo.g.push([c, v]);
    }
    const um = (e, c, d) => { const p = e.g.find(x => x[0] === c); return p ? p[1] : d; };
    const num = (e, c, d) => { const p = e.g.find(x => x[0] === c); return p ? +p[1] : d; };
    const out = [];
    // POLYLINE antiga: VERTEX seguidos até SEQEND (junta os vértices na entidade)
    const juntarVertices = lista => { const o = []; for (let i = 0; i < lista.length; i++) { const e = lista[i];
      if (e.t === 'POLYLINE') { e.vs = []; while (lista[i + 1] && lista[i + 1].t === 'VERTEX') { const v = lista[++i]; e.vs.push([num(v, 10, 0), num(v, 20, 0), num(v, 42, 0)]); } if (lista[i + 1] && lista[i + 1].t === 'SEQEND') i++; }
      if (e.t === 'INSERT') { e.atr = []; while (lista[i + 1] && (lista[i + 1].t === 'ATTRIB' || lista[i + 1].t === 'SEQEND')) { const a = lista[++i]; if (a.t === 'ATTRIB') e.atr.push(a); } }
      o.push(e); } return o; };
    // trecho de arco pelo "bulge" entre dois vértices
    const comBulge = vs => { const o = []; for (let i = 0; i < vs.length; i++) { const [x, y, b] = vs[i]; o.push([x, y]); const q = vs[i + 1] || null; if (!q || !b) continue;
      const a = 4 * Math.atan(b), dx = q[0] - x, dy = q[1] - y, cd = Math.hypot(dx, dy); if (cd < 1e-9) continue;
      const h = cd / (2 * Math.tan(a / 2)), cx = (x + q[0]) / 2 - dy / cd * h, cy = (y + q[1]) / 2 + dx / cd * h, R = Math.abs(cd / (2 * Math.sin(a / 2)));
      const a0 = Math.atan2(y - cy, x - cx), n = Math.max(2, Math.ceil(Math.abs(a) / (TAU / 36)));
      for (let k = 1; k < n; k++) { const t = a0 + a * k / n; o.push([cx + R * Math.cos(t), cy + R * Math.sin(t)]); } } return o; };
    const arco = (cx, cy, r, a0, a1) => { while (a1 <= a0) a1 += TAU; const n = Math.max(4, Math.ceil((a1 - a0) / (TAU / 48))), o = []; for (let k = 0; k <= n; k++) { const t = a0 + (a1 - a0) * k / n; o.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } return o; };
    // M: [a, b, c, d, e, f] → x' = a x + c y + e ; y' = b x + d y + f
    const ap = (M, x, y) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]];
    const mul = (A, B) => [A[0] * B[0] + A[2] * B[1], A[1] * B[0] + A[3] * B[1], A[0] * B[2] + A[2] * B[3], A[1] * B[2] + A[3] * B[3], A[0] * B[4] + A[2] * B[5] + A[4], A[1] * B[4] + A[3] * B[5] + A[5]];
    let inst = 0, peca = 0;   // peca: nº do INSERT de primeiro nível (as linhas de uma mesma peça, como um vaso, ficam juntas)
    const linha = (M, camada, blocoN, pts, fechado) => { if (pts.length < 2) return; out.push({ tipo: 'linha', camada, bloco: blocoN, peca, pts: pts.map(p => ap(M, p[0], p[1])), fechado: !!fechado }); };
    const texto = (M, camada, blocoN, x, y, h, rot, t) => { t = limparMtext(t); if (!t) return; const [X, Y] = ap(M, x, y), esc = Math.hypot(M[0], M[1]);
      out.push({ tipo: 'texto', camada, bloco: blocoN, peca, x: X, y: Y, h: h * esc, rot: rot + Math.atan2(M[1], M[0]), texto: t }); };
    function emitir(lista, M, camadaPai, blocoN, prof) {
      for (const e of juntarVertices(lista)) {
        let cam = um(e, 8, '0'); if (cam === '0' && camadaPai) cam = camadaPai;
        switch (e.t) {
          case 'LINE': linha(M, cam, blocoN, [[num(e, 10, 0), num(e, 20, 0)], [num(e, 11, 0), num(e, 21, 0)]]); break;
          case 'LWPOLYLINE': { const vs = []; for (const [c, v] of e.g) { if (c === 10) vs.push([+v, 0, 0]); else if (c === 20 && vs.length) vs[vs.length - 1][1] = +v; else if (c === 42 && vs.length) vs[vs.length - 1][2] = +v; }
            const fe = (num(e, 70, 0) & 1) === 1; if (fe && vs.length) vs.push([vs[0][0], vs[0][1], 0]); linha(M, cam, blocoN, comBulge(vs), fe); break; }
          case 'POLYLINE': { const vs = e.vs || []; const fe = (num(e, 70, 0) & 1) === 1; if (fe && vs.length) vs.push([vs[0][0], vs[0][1], 0]); linha(M, cam, blocoN, comBulge(vs), fe); break; }
          case 'ARC': linha(M, cam, blocoN, arco(num(e, 10, 0), num(e, 20, 0), num(e, 40, 0), rad(num(e, 50, 0)), rad(num(e, 51, 360)))); break;
          case 'CIRCLE': linha(M, cam, blocoN, arco(num(e, 10, 0), num(e, 20, 0), num(e, 40, 0), 0, TAU), true); break;
          case 'ELLIPSE': { const cx = num(e, 10, 0), cy = num(e, 20, 0), mx = num(e, 11, 1), my = num(e, 21, 0), k = num(e, 40, 1), t0 = num(e, 41, 0), t1 = num(e, 42, TAU), o = [];
            const n = 48; let a1 = t1; while (a1 <= t0) a1 += TAU; for (let i = 0; i <= n; i++) { const t = t0 + (a1 - t0) * i / n; o.push([cx + mx * Math.cos(t) - my * k * Math.sin(t), cy + my * Math.cos(t) + mx * k * Math.sin(t)]); } linha(M, cam, blocoN, o); break; }
          case 'SPLINE': { const o = []; const fit = e.g.some(x => x[0] === 11); for (const [c, v] of e.g) { if (c === (fit ? 11 : 10)) o.push([+v, 0]); else if (c === (fit ? 21 : 20) && o.length) o[o.length - 1][1] = +v; } linha(M, cam, blocoN, o); break; }
          case 'TEXT': case 'ATTRIB': { const al = e.g.some(x => x[0] === 11) && (num(e, 72, 0) || num(e, 73, 0)); texto(M, cam, blocoN, num(e, al ? 11 : 10, 0), num(e, al ? 21 : 20, 0), num(e, 40, 1), rad(num(e, 50, 0)), um(e, 1, '')); break; }
          case 'MTEXT': { const fim = e.g.findIndex(x => x[0] === 101), m = fim >= 0 ? { t: e.t, g: e.g.slice(0, fim) } : e;   // depois do 101 ("Embedded Object") os códigos se repetem com outro sentido
            const t = m.g.filter(x => x[0] === 3).map(x => x[1]).join('') + um(m, 1, ''); const dx = num(m, 11, null), dy = num(m, 21, null);
            // o ponto do DXF é o de encaixe (71: 1 = em cima à esquerda … 9 = embaixo à direita): leva para o centro da caixa do texto
            const r = dx != null ? Math.atan2(dy || 0, dx) : num(m, 50, 0), h = num(m, 40, 1), ap = num(m, 71, 1) || 1, nl = limparMtext(t).split('\n').length;
            const w = num(m, 41, 0) || Math.max(...limparMtext(t).split('\n').map(x => x.length)) * h * 0.7, hh = num(m, 46, 0) || nl * h * 1.6;
            const ox = [0.5, 0, -0.5][(ap - 1) % 3] * w, oy = [-0.5, 0, 0.5][Math.floor((ap - 1) / 3)] * hh;
            texto(M, cam, blocoN, num(m, 10, 0) + ox * Math.cos(r) - oy * Math.sin(r), num(m, 20, 0) + ox * Math.sin(r) + oy * Math.cos(r), h, r, t); break; }
          case 'MULTILEADER': { const t = um(e, 304, ''); if (!t) break; const ix = e.g.findIndex(x => x[0] === 12); const x = ix >= 0 ? +e.g[ix][1] : num(e, 10, 0), y = ix >= 0 ? +(e.g.slice(ix).find(q => q[0] === 22) || [0, 0])[1] : num(e, 20, 0);
            texto(M, cam, blocoN, x, y, num(e, 41, 1), 0, t); break; }
          case 'INSERT': { const antes = peca; if (!prof) peca = ++inst; const b = blocos.get(um(e, 2, '')); (e.atr || []).forEach(a => texto(M, cam, blocoN || um(e, 2, ''), num(a, 10, 0), num(a, 20, 0), num(a, 40, 1), rad(num(a, 50, 0)), um(a, 1, '')));
            if (!b || prof > 8) { peca = antes; break; } const sx = num(e, 41, 1), sy = num(e, 42, sx), r = rad(num(e, 50, 0)), nc = num(e, 70, 1) || 1, nr = num(e, 71, 1) || 1, dc = num(e, 44, 0), dr = num(e, 45, 0);
            for (let ci = 0; ci < nc; ci++) for (let ri = 0; ri < nr; ri++) {
              const cos = Math.cos(r), sin = Math.sin(r), ox = num(e, 10, 0) + cos * ci * dc - sin * ri * dr, oy = num(e, 20, 0) + sin * ci * dc + cos * ri * dr;
              const T = [cos * sx, sin * sx, -sin * sy, cos * sy, ox - (cos * sx * b.x - sin * sy * b.y), oy - (sin * sx * b.x + cos * sy * b.y)];
              emitir(b.ents, mul(M, T), cam, blocoN || b.nome, prof + 1); }
            peca = antes; break; }
          default: break;   // DIMENSION, HATCH, VIEWPORT, …: fora
        }
      }
    }
    emitir(ents, [1, 0, 0, 1, 0, 0], null, '', 0);
    return { versao, unidades, entidades: out };
  }

  // pilares do DXF: polígonos fechados pequenos nas camadas de pilar/estrutura → centro e tamanho
  function pilaresDXF(dxf) {
    return dxf.entidades.filter(e => e.tipo === 'linha' && e.fechado && /pilar|column|estrut/i.test(e.camada)).map(e => {
      const xs = e.pts.map(p => p[0]), ys = e.pts.map(p => p[1]); return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) }; });
  }
  /* Encaixe do DXF no IFC pelos pilares (os mesmos nos dois): para cada escala de unidade provável e com ou sem espelho,
     um par de pilares do DXF bem afastados é casado com cada par do IFC à mesma distância; a transformação que leva mais
     pilares do DXF a cair em cima de um pilar do IFC (até 5 cm) vence. Devolve { M, ok, total, escala, espelho } ou null. */
  function alinhar(pd, pi) {
    if (pd.length < 3 || pi.length < 3) return null;
    const tol = 0.05; let best = null;
    const pares = []; for (let i = 0; i < pd.length; i++) for (let j = i + 1; j < pd.length; j++) pares.push([i, j, Math.hypot(pd[i].x - pd[j].x, pd[i].y - pd[j].y)]);
    pares.sort((a, b) => b[2] - a[2]); const base = pares.slice(0, 6);
    for (const esc of [0.01, 0.001, 1, 0.0254]) for (const esp of [1, -1]) {
      const D = pd.map(p => [p.x * esc * esp, p.y * esc]);
      for (const [i, j, dij] of base) { const d = dij * esc;
        for (let k = 0; k < pi.length; k++) for (let l = 0; l < pi.length; l++) { if (k === l) continue;
          const dkl = Math.hypot(pi[k].x - pi[l].x, pi[k].y - pi[l].y); if (Math.abs(dkl - d) > 0.03) continue;
          const a0 = Math.atan2(D[j][1] - D[i][1], D[j][0] - D[i][0]), a1 = Math.atan2(pi[l].y - pi[k].y, pi[l].x - pi[k].x), r = a1 - a0, c = Math.cos(r), s = Math.sin(r);
          const tx = pi[k].x - (c * D[i][0] - s * D[i][1]), ty = pi[k].y - (s * D[i][0] + c * D[i][1]);
          let ok = 0; for (const q of D) { const x = c * q[0] - s * q[1] + tx, y = s * q[0] + c * q[1] + ty; if (pi.some(p => Math.abs(p.x - x) < tol && Math.abs(p.y - y) < tol)) ok++; }
          if (!best || ok > best.ok) best = { ok, total: pd.length, escala: esc, espelho: esp < 0, M: [c * esc * esp, s * esc * esp, -s * esc, c * esc, tx, ty] }; } }
    }
    return best;
  }
  // aplica a transformação M ([a,b,c,d,e,f]) a todas as entidades (coordenadas do IFC, em metros)
  function transformar(dxf, M) {
    const ap = (x, y) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]], esc = Math.hypot(M[0], M[1]), esp = M[0] * M[3] - M[1] * M[2] < 0;
    return dxf.entidades.map(e => e.tipo === 'linha' ? Object.assign({}, e, { pts: e.pts.map(p => ap(p[0], p[1])) })
      : Object.assign({}, e, (() => { const [x, y] = ap(e.x, e.y), u = ap(Math.cos(e.rot), Math.sin(e.rot)), o = ap(0, 0); let rot = Math.atan2(u[1] - o[1], u[0] - o[0]); if (esp) rot += Math.PI; return { x, y, h: e.h * esc, rot }; })()));
  }

  root.DXFLeitor = { lerDXF, limparMtext, pilaresDXF, alinhar, transformar };
})(typeof window !== 'undefined' ? window : globalThis);
