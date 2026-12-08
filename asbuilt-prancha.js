/* As-built · geometria do apartamento com os desvios aplicados, cotas e prancha em PDF.
   Usado pela tela do campo (desenho no canvas) e pela prancha (jsPDF), para que os dois mostrem a mesma coisa.
   Unidades: o gabarito está em metros; alturas, deslocamentos e medidas digitados em centímetros. */
(function (root) {
  'use strict';
  const SIMB = {
    tomada: ['T', 'Tomada'], 'tomada-piso': ['TP', 'Tomada de piso'], interruptor: ['S', 'Interruptor'], misto: ['TS', 'Tomada + interruptor'],
    campainha: ['C', 'Campainha / pulsador'], forca: ['F', 'Ponto de força'], interfone: ['IF', 'Interfone'], dados: ['D', 'Dados / telecom'],
    exaustor: ['E', 'Exaustor'], luz: ['L', 'Ponto de luz (teto)'], caixa: ['CX', 'Caixa'], passagem: ['CP', 'Caixa de passagem'], 'caixa-piso': ['P', 'Caixa de piso'],
    qd: ['QD', 'Quadro de distribuição'], terminal: ['?', 'Terminal'], novo: ['+', 'Ponto adicionado']
  };
  const semAltura = k => k === 'luz' || k === 'exaustor' || k === 'caixa-piso' || k === 'tomada-piso';
  const dentro = (x, y, P) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { if ((P[i][1] > y) !== (P[j][1] > y) && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; } return c; };

  // nível de referência das alturas (m) e qual ponto da caixa é medido
  function nivelRef(gab, cfg) {
    cfg = cfg || {}; if (cfg.nivel === 'outro' && isFinite(+cfg.nivelOutro)) return +cfg.nivelOutro;
    const n = (gab.niveis || []).find(x => x.id === (cfg.nivel || 'dis')) || gab.niveis[0]; return n.elev;
  }
  function alturaProjeto(p, gab, cfg) {
    if (semAltura(p.k)) return null; cfg = cfg || {};
    const z = cfg.ponto === 'base' ? p.z0 : cfg.ponto === 'topo' ? p.z1 : (p.z0 + p.z1) / 2;
    return Math.round((z - nivelRef(gab, cfg)) * 100);
  }
  const textoNivel = (gab, cfg) => { cfg = cfg || {}; const n = cfg.nivel === 'outro' ? { nome: 'Nível informado' } : (gab.niveis || []).find(x => x.id === (cfg.nivel || 'dis')) || {};
    return (cfg.ponto === 'base' ? 'base' : cfg.ponto === 'topo' ? 'topo' : 'centro') + ' da caixa, a partir de ' + String(n.nome || '').replace(/^Nível/, 'nível') + ' = ' + nivelRef(gab, cfg).toFixed(2).replace('.', ',') + ' m'; };

  /* geometria do apartamento (posição pos) com os desvios da unidade (uni pode ser null) */
  function montarApto(gab, pos, uni, cfg) {
    const ap = gab.aptos.find(a => a.pos === pos); if (!ap) return null;
    uni = uni || {}; const ds = uni.elementos || {}, dp = uni.paredes || {};
    const P = ap.poly; const ins = (x, y) => !P.length || dentro(x, y, P);
    const panos = new Map(gab.panos.map(p => [p.id, p]));
    const shift = id => { const d = dp[id]; const pn = panos.get(id); if (!d || !pn || !d.desloc) return [0, 0]; const m = d.desloc / 100; return [-pn.d[1] * m, pn.d[0] * m]; };
    const paredes = []; const usados = new Set();
    for (const w of gab.paredes) { const s0 = w.sec.filter(s => ins((s[0] + s[2]) / 2, (s[1] + s[3]) / 2)); if (!s0.length) continue;
      const [dx, dy] = shift(w.pano); usados.add(w.pano);
      paredes.push({ id: w.id, pano: w.pano, nucleo: w.larg >= 0.05, mov: !!(dx || dy), segs: s0.map(s => [s[0] + dx, s[1] + dy, s[2] + dx, s[3] + dy]) }); }
    const aberturas = gab.aberturas.map(a => ({ k: a.k, segs: a.sec.filter(s => ins((s[0] + s[2]) / 2, (s[1] + s[3]) / 2)) })).filter(a => a.segs.length);
    const outros = (gab.outros || []).map(o => o.sec.filter(s => ins((s[0] + s[2]) / 2, (s[1] + s[3]) / 2))).filter(s => s.length);
    const pontos = gab.pontos.filter(p => p.apto === pos).map(p => {
      const d = ds[p.id] || {}; const [sx, sy] = p.pano ? shift(p.pano) : [0, 0]; const pn = p.pano && panos.get(p.pano);
      const al = d.desloc && pn ? d.desloc / 100 : 0;
      const h0 = alturaProjeto(p, gab, cfg); const h = d.altura != null && d.altura !== '' ? +d.altura : h0;
      return { id: p.id, k: p.k, x0: p.x, y0: p.y, x: p.x + sx + (pn ? pn.d[0] * al : 0), y: p.y + sy + (pn ? pn.d[1] * al : 0), h0, h, hMudou: h0 != null && h !== h0,
        conteudo0: p.conteudo, conteudo: d.conteudo || p.conteudo, cMudou: !!d.conteudo && d.conteudo !== p.conteudo, circ: (p.circ || []).join(' / '),
        removido: !!d.removido, obs: d.obs || '', fotos: d.fotos || [], desloc: d.desloc || 0, pano: p.pano, nome: p.nome, mods: (p.mods || []).length,
        mudou: !!(d.removido || d.desloc || d.conteudo && d.conteudo !== p.conteudo || (h0 != null && h !== h0) || d.obs) };
    });
    for (const a of uni.adicionados || []) pontos.push({ id: a.id, k: a.k || 'novo', novo: true, x: a.x, y: a.y, x0: a.x, y0: a.y, h0: null, h: a.altura != null && a.altura !== '' ? +a.altura : null, hMudou: false,
      conteudo0: '', conteudo: a.conteudo || 'Ponto adicionado', cMudou: false, circ: a.circ || '', removido: false, obs: a.obs || '', fotos: a.fotos || [], desloc: 0, pano: a.pano || null, mudou: true });
    // numeração estável: de cima para baixo, da esquerda para a direita
    const ord = pontos.slice().sort((a, b) => (b.y0 - a.y0) > 0.4 ? 1 : (a.y0 - b.y0) > 0.4 ? -1 : a.x0 - b.x0);
    ord.forEach((p, i) => { p.n = i + 1; });
    const eletro = (gab.eletrodutos || []).filter(e => e.apto === pos).map(e => e.l);
    let bb = [Infinity, Infinity, -Infinity, -Infinity]; const inc = (x, y) => { bb[0] = Math.min(bb[0], x); bb[1] = Math.min(bb[1], y); bb[2] = Math.max(bb[2], x); bb[3] = Math.max(bb[3], y); };
    (P.length ? P : []).forEach(q => inc(q[0], q[1])); paredes.forEach(w => w.segs.forEach(s => { inc(s[0], s[1]); inc(s[2], s[3]); }));
    return { apto: ap, poly: P, paredes, aberturas, outros, pontos: ord, eletro, bb, panos };
  }

  // interseção de um raio com os segmentos (distância ao 1º, ignorando os de um pano)
  function raio(geo, x, y, dx, dy, ignorar) {
    let best = Infinity;
    const testa = s => { const ex = s[2] - s[0], ey = s[3] - s[1]; const den = dx * ey - dy * ex; if (Math.abs(den) < 1e-12) return;
      const t = ((s[0] - x) * ey - (s[1] - y) * ex) / den, u = ((s[0] - x) * dy - (s[1] - y) * dx) / den; if (t > 1e-4 && u >= -1e-6 && u <= 1 + 1e-6 && t < best) best = t; };
    geo.paredes.forEach(w => { if (w.pano !== ignorar) w.segs.forEach(testa); });
    return best;
  }
  // frente do pano no ponto (s ao longo, faces n0/n1 já deslocadas)
  function faces(geo, panoId, uni) {
    const pn = geo.panos.get(panoId); if (!pn) return null; const d = ((uni && uni.paredes) || {})[panoId]; const m = d && d.desloc ? d.desloc / 100 : 0;
    return { d: pn.d, n: [-pn.d[1], pn.d[0]], n0: pn.n0 + m, n1: pn.n1 + m, s0: pn.s0, s1: pn.s1, esp: pn.esp };
  }
  // cota da caixa até o canto: ao longo da parede hospedeira, para os dois lados, a partir da face do lado do ponto
  function cotas(geo, p, uni) {
    if (!p.pano) return null; const f = faces(geo, p.pano, uni); if (!f) return null;
    const nP = p.x * f.n[0] + p.y * f.n[1]; const lado = nP > (f.n0 + f.n1) / 2 ? 1 : -1; const nf = (lado > 0 ? f.n1 : f.n0) + lado * 0.02;
    const bx = p.x + (nf - nP) * f.n[0], by = p.y + (nf - nP) * f.n[1];
    const a = raio(geo, bx, by, f.d[0], f.d[1], p.pano), b = raio(geo, bx, by, -f.d[0], -f.d[1], p.pano);
    if (!isFinite(a) && !isFinite(b)) return null;
    const usa = isFinite(a) && (!isFinite(b) || a <= b) ? { dist: a, dir: f.d } : { dist: b, dir: [-f.d[0], -f.d[1]] };
    return { x: bx, y: by, dist: Math.round(usa.dist * 100), dx: usa.dir[0], dy: usa.dir[1], lado };
  }
  // medida interna do projeto entre a face do pano e a parede em frente, nos dois lados, no ponto (x,y)
  function medidaInterna(geo, panoId, x, y, uni) {
    const f = faces(geo, panoId, uni); if (!f) return null; const s = x * f.d[0] + y * f.d[1];
    const pt = nn => [f.d[0] * s + f.n[0] * nn, f.d[1] * s + f.n[1] * nn];
    const [ax, ay] = pt(f.n1 + 0.002), [bx, by] = pt(f.n0 - 0.002);
    const mais = raio(geo, ax, ay, f.n[0], f.n[1], panoId), menos = raio(geo, bx, by, -f.n[0], -f.n[1], panoId);
    return { mais: isFinite(mais) && mais < 15 ? Math.round(mais * 1000) / 10 : null, menos: isFinite(menos) && menos < 15 ? Math.round(menos * 1000) / 10 : null, n: f.n, s };
  }

  /* ---------------- prancha (jsPDF) ---------------- */
  const FORMATOS = { a3: [420, 297], a2: [594, 420], a1: [841, 594], a4: [297, 210] };
  const ESCALAS = [20, 25, 50, 75, 100, 125, 150, 200];
  // selo provisório: layout próprio, fácil de trocar pelo oficial (mesmos dados em "d")
  function desenharSelo(pdf, x, y, w, h, d) {
    pdf.setDrawColor(30); pdf.setLineWidth(0.35); pdf.rect(x, y, w, h);
    const lh = h / 7; let yy = y;
    const linha = () => { yy += lh; pdf.setLineWidth(0.15); pdf.line(x, yy, x + w, yy); };
    const campo = (rot, val, cx, cw, big) => { pdf.setFont('helvetica', 'normal'); pdf.setFontSize(5.5); pdf.setTextColor(110); pdf.text(rot.toUpperCase(), cx + 1.5, yy + 2.6);
      pdf.setFont('helvetica', big ? 'bold' : 'normal'); pdf.setFontSize(big ? 10 : 8); pdf.setTextColor(20); pdf.text(pdf.splitTextToSize(String(val || '—'), cw - 3)[0], cx + 1.5, yy + lh - 1.6); };
    // linha 1–2: logo + obra
    const lw = d.logo ? Math.min(w * 0.32, 2 * lh * 2.2) : 0;
    if (d.logo) { try { pdf.addImage(d.logo, x + 1.5, y + 1.5, lw - 3, 2 * lh - 3, undefined, 'FAST'); } catch (e) {} pdf.setLineWidth(0.15); pdf.line(x + lw, y, x + lw, y + 2 * lh); }
    campo('Obra', d.obra, x + lw, w - lw, true); yy += lh; campo('Empresa', d.empresa, x + lw, w - lw); linha();
    campo('Título', 'As-built de ' + d.disciplina + ' · Apartamento ' + d.unidade, x, w, true); linha();
    const c3 = w / 3;
    campo('Apartamento', d.unidade, x, c3); campo('Pavimento', d.pavimento, x + c3, c3); campo('Disciplina', d.disciplina, x + 2 * c3, c3); [1, 2].forEach(i => pdf.line(x + c3 * i, yy, x + c3 * i, yy + lh)); linha();
    campo('Responsável', d.responsavel, x, 2 * c3); campo('Data', d.data, x + 2 * c3, c3); pdf.line(x + 2 * c3, yy, x + 2 * c3, yy + lh); linha();
    campo('Escala', d.escala, x, c3); campo('Revisão', d.revisao, x + c3, c3); campo('Prancha', d.prancha, x + 2 * c3, c3); [1, 2].forEach(i => pdf.line(x + c3 * i, yy, x + c3 * i, yy + lh)); linha();
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(5.5); pdf.setTextColor(110);
    pdf.text(pdf.splitTextToSize('Projeto original (IFC) + desvios medidos em campo. Alturas: ' + d.nivel + '.', w - 3), x + 1.5, yy + 2.6);
  }

  function prancha(pdf, gab, pos, uni, cfg, info) {
    cfg = cfg || {}; info = info || {};
    const geo = montarApto(gab, pos, uni, cfg); if (!geo) throw new Error('Apartamento ' + pos + ' não está no gabarito.');
    const [W, H] = FORMATOS[cfg.formato || 'a3'] || FORMATOS.a3; const M = 10;
    pdf.setLineWidth(0.5); pdf.setDrawColor(30); pdf.rect(M / 2, M / 2, W - M, H - M);
    const colW = W >= 400 ? 128 : 100, seloH = 52;
    const ax = M, ay = M, aw = W - 2 * M - colW - 6, ah = H - 2 * M;
    // escala: a maior que cabe (com folga para cotas)
    const bw = geo.bb[2] - geo.bb[0], bh = geo.bb[3] - geo.bb[1];
    const esc = ESCALAS.find(e => bw * 1000 / e <= aw - 16 && bh * 1000 / e <= ah - 24) || 250; const k = 1000 / esc;
    const ox = ax + (aw - bw * k) / 2 - geo.bb[0] * k, oy = ay + 14 + (ah - 14 - bh * k) / 2 + geo.bb[3] * k;
    const X = x => ox + x * k, Y = y => oy - y * k;
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(14); pdf.setTextColor(20); pdf.text('Apartamento ' + info.unidade + ' · As-built de ' + (info.disciplina || 'elétrica'), ax, ay + 6);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(90); pdf.text('Planta · escala 1:' + esc + ' · medidas em centímetros · alturas: ' + textoNivel(gab, cfg), ax, ay + 11);
    // eletrodutos (tracejado claro)
    pdf.setDrawColor(225, 140, 160); pdf.setLineWidth(0.18); pdf.setLineDashPattern([1.2, 0.8], 0);
    geo.eletro.forEach(s => pdf.line(X(s[0]), Y(s[1]), X(s[2]), Y(s[3]))); pdf.setLineDashPattern([], 0);
    // paredes (movidas em vermelho) e aberturas
    geo.paredes.forEach(w => { pdf.setDrawColor(w.mov ? 200 : 25, w.mov ? 40 : 25, w.mov ? 40 : 25); pdf.setLineWidth(w.nucleo ? 0.35 : 0.12); w.segs.forEach(s => pdf.line(X(s[0]), Y(s[1]), X(s[2]), Y(s[3]))); });
    pdf.setDrawColor(120); pdf.setLineWidth(0.12); geo.aberturas.forEach(a => a.segs.forEach(s => pdf.line(X(s[0]), Y(s[1]), X(s[2]), Y(s[3])))); geo.outros.forEach(o => o.forEach(s => pdf.line(X(s[0]), Y(s[1]), X(s[2]), Y(s[3]))));
    // pontos, alturas e cotas
    for (const p of geo.pontos) {
      const x = X(p.x), y = Y(p.y), r = 2.1; const vermelho = p.mudou;
      if (p.removido) { pdf.setDrawColor(200, 40, 40); pdf.setLineWidth(0.3); pdf.line(x - r, y - r, x + r, y + r); pdf.line(x - r, y + r, x + r, y - r); }
      if (p.desloc) { pdf.setDrawColor(150); pdf.setLineWidth(0.12); pdf.setLineDashPattern([0.6, 0.6], 0); pdf.line(X(p.x0), Y(p.y0), x, y); pdf.circle(X(p.x0), Y(p.y0), 1.2); pdf.setLineDashPattern([], 0); }
      pdf.setDrawColor(vermelho ? 200 : 20, vermelho ? 40 : 60, vermelho ? 40 : 110); pdf.setFillColor(255, 255, 255); pdf.setLineWidth(vermelho ? 0.4 : 0.25);
      if (p.k === 'qd') pdf.rect(x - 3, y - 1.4, 6, 2.8, 'FD'); else pdf.circle(x, y, r, 'FD');
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(p.k === 'qd' ? 5 : 4.6); pdf.setTextColor(vermelho ? 190 : 20, vermelho ? 30 : 50, vermelho ? 30 : 100);
      pdf.text((SIMB[p.k] || SIMB.terminal)[0], x, y + 0.6, { align: 'center' });
      // número do ponto e altura
      pdf.setFontSize(5.2); pdf.setTextColor(20); pdf.text(String(p.n), x + r + 0.6, y - 1);
      if (p.h != null && !p.removido) { pdf.setFont('helvetica', p.hMudou ? 'bold' : 'normal'); pdf.setTextColor(p.hMudou ? 200 : 70, p.hMudou ? 30 : 70, p.hMudou ? 30 : 70);
        pdf.text('h' + p.h + (p.hMudou ? ' (proj. ' + p.h0 + ')' : ''), x + r + 0.6, y + 2.2); }
      // cota até o canto
      const c = !p.removido && cotas(geo, p, uni);
      if (c && c.dist > 0 && c.dist < 800) { const x1 = X(c.x), y1 = Y(c.y), x2 = X(c.x + c.dx * c.dist / 100), y2 = Y(c.y + c.dy * c.dist / 100);
        pdf.setDrawColor(40, 110, 170); pdf.setLineWidth(0.1); pdf.line(x1, y1, x2, y2); pdf.line(x2 - 0.8 * c.dy, y2 - 0.8 * c.dx, x2 + 0.8 * c.dy, y2 + 0.8 * c.dx);
        const vert = Math.abs(c.dy) > 0.5; pdf.setFont('helvetica', 'normal'); pdf.setFontSize(4.6); pdf.setTextColor(40, 110, 170);
        pdf.text(String(c.dist), (x1 + x2) / 2 + (vert ? 0.8 : 0), (y1 + y2) / 2 + (vert ? 0.8 : -0.7), vert ? {} : { align: 'center' }); }
    }
    // tabela de pontos
    const tx = W - M - colW, tw = colW; let ty = ay + 2;
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); pdf.setTextColor(20); pdf.text('Pontos (' + geo.pontos.length + ')', tx, ty + 3); ty += 6;
    const cols = [[0, 7, 'Nº'], [7, 10, 'Tipo'], [17, tw - 17 - 50, 'Conteúdo'], [tw - 50, 18, 'Circuito'], [tw - 32, 16, 'Alt. proj.'], [tw - 16, 16, 'Alt. real']];
    const rowH = Math.min(4.2, (H - M - seloH - 18 - ty) / Math.max(1, geo.pontos.length + 1));
    const fs = Math.max(4.2, Math.min(6.4, rowH * 1.55));
    pdf.setFillColor(230, 235, 240); pdf.rect(tx, ty, tw, rowH, 'F'); pdf.setFontSize(fs); cols.forEach(c => pdf.text(c[2], tx + c[0] + 0.8, ty + rowH - 1.1)); ty += rowH;
    pdf.setFont('helvetica', 'normal');
    for (const p of geo.pontos) {
      if (p.mudou) { pdf.setFillColor(253, 232, 228); pdf.rect(tx, ty, tw, rowH, 'F'); }
      pdf.setTextColor(p.mudou ? 170 : 20, p.mudou ? 30 : 20, p.mudou ? 30 : 20);
      const cont = (p.removido ? '[REMOVIDO] ' : '') + p.conteudo + (p.cMudou ? ' (proj.: ' + p.conteudo0 + ')' : '') + (p.desloc ? ' · desloc. ' + (p.desloc > 0 ? '+' : '') + p.desloc : '') + (p.obs ? ' · ' + p.obs : '');
      const v = [String(p.n), (SIMB[p.k] || SIMB.terminal)[0], cont, p.circ || '—', p.h0 == null ? '—' : String(p.h0), p.h == null ? '—' : String(p.h)];
      cols.forEach((c, i) => pdf.text(pdf.splitTextToSize(v[i], c[1] - 1.2)[0] || '', tx + c[0] + 0.8, ty + rowH - 1.1));
      pdf.setDrawColor(220); pdf.setLineWidth(0.08); pdf.line(tx, ty + rowH, tx + tw, ty + rowH); ty += rowH;
    }
    // legenda curta
    ty += 3; pdf.setFontSize(5.6); pdf.setTextColor(90); const usados = [...new Set(geo.pontos.map(p => p.k))];
    const leg = usados.map(k => (SIMB[k] || SIMB.terminal)[0] + ' ' + (SIMB[k] || SIMB.terminal)[1]).join(' · ') + ' · Em vermelho: diferente do projeto. Azul: cota da caixa ao canto (cm).';
    const ll = pdf.splitTextToSize(leg, tw); if (ty + ll.length * 2.6 < H - M - seloH - 2) pdf.text(ll, tx, ty + 2);
    desenharSelo(pdf, tx, H - M - seloH, tw, seloH, Object.assign({}, info, { escala: '1:' + esc, nivel: textoNivel(gab, cfg) }));
    return { escala: esc, pontos: geo.pontos.length, desvios: geo.pontos.filter(p => p.mudou).length };
  }

  root.AsBuiltPrancha = { SIMB, semAltura, nivelRef, alturaProjeto, textoNivel, montarApto, cotas, medidaInterna, faces, raio, prancha, desenharSelo, FORMATOS, dentro };
})(typeof window !== 'undefined' ? window : globalThis);
