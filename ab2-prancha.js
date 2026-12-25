/* As-built 2 · prancha (folha NBR) e desenho da base de um final.
   Folha (NBR 10068): A4 ou A3; margem esquerda 25 mm (arquivamento), demais 10 mm no A3 e 7 mm no A4; legenda (selo) de
   178 mm de largura no canto inferior direito. Dobra (NBR 13142): o A3 dobra para o tamanho A4 a partir da direita, a 185 mm,
   e o resto ao meio: marcas curtas nas bordas. Textos com pelo menos 2 mm de altura de letra.
   O desenho usa só a API do jsPDF; telaPdf() imita essa API num canvas, para a pré-visualização sair igual ao PDF. */
(function (root) {
  'use strict';
  const FOLHAS = { a4: [297, 210], a3: [420, 297] }, ESCALAS = [20, 25, 30, 35, 40, 45, 50, 60, 75, 100, 125, 150, 200];   // as mesmas do seletor da prancha
  const PT = mm => mm / (0.7 * 0.3528);   // altura da letra (mm) → tamanho da fonte (pt)

  function folha(formato, orient) {
    let [W, H] = FOLHAS[formato] || FOLHAS.a3; if (orient === 'retrato') [W, H] = [H, W];
    const m = { e: 25, d: formato === 'a4' ? 7 : 10, s: formato === 'a4' ? 7 : 10, i: formato === 'a4' ? 7 : 10 };
    const q = [m.e, m.s, W - m.e - m.d, H - m.s - m.i], seloH = formato === 'a4' ? 46 : 52, seloW = Math.min(178, q[2]);
    const selo = [q[0] + q[2] - seloW, q[1] + q[3] - seloH, seloW, seloH];
    // área do desenho: o quadro sem a faixa do selo; ao lado do selo (se sobrar) ficam as notas e a legenda
    const area = [q[0] + 4, q[1] + 4, q[2] - 8, q[3] - seloH - 8]; let notas = selo[0] - q[0] > 40 ? [q[0] + 4, selo[1] + 2, selo[0] - q[0] - 8, seloH - 4] : null, kp = null;
    // planta de localização: ao lado do selo quando sobra espaço (A3 paisagem); senão vai para a coluna da direita do desenho
    if (notas && notas[2] > 150) { const w = notas[2] + 4 - 62; kp = [selo[0] - w, selo[1], w, seloH]; notas = [notas[0], notas[1], notas[2] - w, notas[3]]; }   // colada no selo; ~60 mm ficam para as notas
    const dobras = formato === 'a3' && W > H ? [W - 185, (W - 185) / 2] : [];
    return { W, H, m, quadro: q, selo, area, notas, kp, dobras, formato, orient: W > H ? 'paisagem' : 'retrato' };
  }
  // automática: a maior escala da lista em que o desenho cabe inteiro na área (de 1:20 em diante)
  const escalaQueCabe = (w, h, area) => ESCALAS.find(e => w * 1000 / e <= area[2] && h * 1000 / e <= area[3]) || 250;   // a maior (menor denominador) em que o desenho cabe inteiro

  function margens(pdf, F) {
    pdf.setDrawColor(0); pdf.setLineWidth(F.formato === 'a3' ? 0.7 : 0.5); pdf.rect(...F.quadro);
    pdf.setLineWidth(0.2); for (const x of F.dobras) { pdf.line(x, 0, x, 5); pdf.line(x, F.H - 5, x, F.H); }   // marcas de dobra
  }

  // legenda (selo): dados da obra e logotipos (modelo de exportação) + dados da folha
  function selo(pdf, r, d) {
    const [x, y, w, h] = r; pdf.setDrawColor(0); pdf.setLineWidth(0.5); pdf.rect(x, y, w, h); pdf.setLineWidth(0.2);
    const campo = (rot, val, cx, cy, cw, ch, grande) => { pdf.setFont('helvetica', 'normal'); pdf.setFontSize(5.5); pdf.setTextColor(90); pdf.text(rot.toUpperCase(), cx + 1.2, cy + 2.4);
      pdf.setFont('helvetica', grande ? 'bold' : 'normal'); pdf.setFontSize(grande ? PT(2.6) : PT(2.1)); pdf.setTextColor(0);
      const linhas = pdf.splitTextToSize(String(val || '—'), cw - 2.4); pdf.text(linhas.slice(0, ch > 11 ? 2 : 1), cx + 1.2, cy + ch - 1.6 - (ch > 11 && linhas.length > 1 ? 3.2 : 0)); };
    const linhaH = (yy) => pdf.line(x, yy, x + w, yy), col = (xx, y0, y1) => pdf.line(xx, y0, xx, y1);
    // imagem no meio da caixa, do maior tamanho que couber
    const imagem = (img, bx, by, bw, bh) => { if (!img) return; try { const p = pdf.getImageProperties(img), f = Math.min(bw / p.width, bh / p.height); pdf.addImage(img, bx + (bw - p.width * f) / 2, by + (bh - p.height * f) / 2, p.width * f, p.height * f, undefined, 'FAST'); } catch (e) {} };
    // 1ª faixa: logo da empresa | empreendimento e endereço | logo do empreendimento
    const h1 = h * 0.34, lw = 38;
    imagem(d.logoEmpresa, x + 2, y + 2, lw - 4, h1 - 4); imagem(d.logoEmpreendimento, x + w - lw + 2, y + 2, lw - 4, h1 - 4); col(x + lw, y, y + h1); col(x + w - lw, y, y + h1);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(PT(2.8)); pdf.setTextColor(0); pdf.text(pdf.splitTextToSize(d.empreendimento || 'Empreendimento', w - 2 * lw - 4)[0], x + w / 2, y + h1 / 2 - 0.5, { align: 'center' });
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(PT(2)); pdf.text(pdf.splitTextToSize([d.endereco, d.empresa].filter(Boolean).join(' · ') || ' ', w - 2 * lw - 4)[0], x + w / 2, y + h1 / 2 + 4.2, { align: 'center' });
    linhaH(y + h1);
    const r2 = (h - h1) / 4; let yy = y + h1;
    campo('Conteúdo', d.conteudo, x, yy, w, r2, true); yy += r2; linhaH(yy);
    // campos lado a lado: [rótulo, valor, largura (parte do selo)]
    const linha = cs => { let cx = x; cs.forEach(([rot, val, f], i) => { if (i) col(cx, yy, yy + r2); campo(rot, val, cx, yy, w * f, r2); cx += w * f; }); };
    linha([['Unidade', d.unidade, 0.13], ['Pavimento', d.pavimentos, 0.17], ['Disciplina', d.disciplina, 0.17], ['Escala', d.escala, 0.12], ['Data', d.data, 0.16], ['Revisão', d.revisao, 0.12], ['Folha', d.folha, 0.13]]); yy += r2; linhaH(yy);
    // quem responde; a assinatura ocupa as duas linhas, à direita (sem ela, o espaço fica para assinar à mão)
    const xa = x + w * 0.62; col(xa, yy, y + h); campo('Assinatura', ' ', xa, yy, x + w - xa, r2); imagem(d.assinatura, xa + 2, yy + 3, x + w - xa - 4, 2 * r2 - 4);
    linha([['Responsável técnico', [d.responsavel, d.registro].filter(Boolean).join(' · '), 0.62]]); yy += r2; pdf.line(x, yy, xa, yy);
    linha([['Proprietário', d.proprietario, 0.38], ['ART / RRT', d.art, 0.24]]);
  }

  /* ---------------- base do final ----------------
     vis: { cat: {parede, pilar, esquadria, forro, hachura, cota, outro, texto, etiqueta}, fam: {'Vaso sanitário': true…}, txt: {nome, nota, etiqueta, apto} } */
  const VIS_PADRAO = { cat: { parede: true, pilar: true, esquadria: true, forro: false, hachura: false, cota: false, outro: false, texto: false, etiqueta: false },
    fam: {}, txt: { nome: true, nota: false, etiqueta: false, apto: false } };
  const ESTILO = { parede: [0.35, 0], pilar: [0.25, 0], esquadria: [0.18, 40], forro: [0.1, 150], hachura: [0.1, 170], cota: [0.1, 120], outro: [0.13, 120], texto: [0.1, 120], etiqueta: [0.1, 120] };
  function desenharBase(pdf, rec, vis, X, Y, k, opt) {
    opt = opt || {}; vis = vis || VIS_PADRAO; const ve = c => vis.cat[c] !== undefined ? vis.cat[c] : VIS_PADRAO.cat[c];
    const atenuar = opt.opacidade != null ? v => Math.round(255 - (255 - v) * opt.opacidade) : v => v;
    // pilares cheios
    pdf.setFillColor(atenuar(170)); if (ve('pilar')) for (const l of rec.linhas) if (l.cat === 'pilar' && l.fechado) { const q = l.pts, rel = q.slice(1).map((t, i) => [X(t[0]) - X(q[i][0]), Y(t[1]) - Y(q[i][1])]); pdf.lines(rel, X(q[0][0]), Y(q[0][1]), [1, 1], 'F', true); }
    for (const l of rec.linhas) { if (!ve(l.cat)) continue; const [lw, cor] = ESTILO[l.cat] || ESTILO.outro; pdf.setLineWidth(lw); pdf.setDrawColor(atenuar(cor)); for (const s of l.segs) pdf.line(X(s[0]), Y(s[1]), X(s[2]), Y(s[3])); }
    pdf.setLineWidth(0.13); pdf.setDrawColor(atenuar(110));
    for (const p of rec.pecas) { if (vis.fam[p.fam] === false) continue; for (const q of p.linhas) for (let i = 0; i + 1 < q.length; i++) pdf.line(X(q[i][0]), Y(q[i][1]), X(q[i + 1][0]), Y(q[i + 1][1])); }
    for (const t of rec.textos) { if (!(vis.txt[t.k] !== undefined ? vis.txt[t.k] : VIS_PADRAO.txt[t.k])) continue;
      const nome = t.k === 'nome', alt = Math.max(nome ? 2.5 : 2, Math.min(nome ? 3.5 : 2.5, t.h * k));   // mm no papel: legível, sem exagero
      let a = -t.rot * 180 / Math.PI; while (a > 90) a -= 180; while (a <= -90) a += 180;
      pdf.setFont('helvetica', nome ? 'bold' : 'normal'); pdf.setFontSize(PT(alt)); pdf.setTextColor(atenuar(nome ? 30 : 90));
      const ls = t.t.split('\n'); ls.forEach((s, i) => pdf.text(s, X(t.x), Y(t.y) + (i - (ls.length - 1) / 2) * alt * 1.5 + alt / 2, { align: 'center', angle: a })); }
  }

  /* localização de um pavimento: só os finais que existem nele e a parte comum que os cerca (a torre encurta em cima: o corredor
     dos finais que não existem não sobra). dentro: AB2Base.dentro. Sem pavimento, ou com todos os finais: a planta toda */
  function chavePav(linhas, finais, pav, dentro) {
    const tem = finais.filter(f => pav && f.pavs.includes(+pav) && f.poly.length > 2); if (!tem.length || tem.length === finais.length) return { linhas, finais };
    const pts = tem.flatMap(f => f.poly), bb = [Math.min(...pts.map(q => q[0])), Math.min(...pts.map(q => q[1])), Math.max(...pts.map(q => q[0])), Math.max(...pts.map(q => q[1]))], nao = finais.filter(f => !tem.includes(f) && f.poly.length > 2), out = [];
    // com 3 cm de folga: a face da parede fica em cima do contorno
    const em = (x, y, F) => F.some(f => [[0, 0], [0.03, 0], [-0.03, 0], [0, 0.03], [0, -0.03]].some(([a, b]) => dentro(x + a, y + b, f.poly)));
    for (const [x0, y0, x1, y1] of linhas) { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.1), P = i => [x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n]; let ini = -1;
      for (let i = 0; i <= n; i++) { const [x, y] = P(i + 0.5), v = i < n && x >= bb[0] - 0.03 && x <= bb[2] + 0.03 && y >= bb[1] - 0.03 && y <= bb[3] + 0.03 && (em(x, y, tem) || !em(x, y, nao)); if (v && ini < 0) ini = i; if (!v && ini >= 0) { out.push([...P(ini), ...P(i)]); ini = -1; } } }
    return { linhas: out, finais: tem };
  }
  // meio do contorno (centro de área), para o número do final
  function meio(P) { let a = 0, x = 0, y = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length], k = p[0] * q[1] - q[0] * p[1]; a += k; x += (p[0] + q[0]) * k; y += (p[1] + q[1]) * k; }); return Math.abs(a) > 1e-9 ? [x / (3 * a), y / (3 * a)] : P[0] || [0, 0]; }

  /* prancha de um final. p = { formato, orient, recorte, vis, titulo, escala?, notas: [texto], d: dados do selo } */
  /* planta de localização (sem escala): o pavimento em traço fino, os finais com o número e o da prancha em destaque.
     chave = { linhas: [[x1, y1, x2, y2]] (paredes e pilares do pavimento), finais: [{ final, poly }], sel, tam } */
  function localizacao(pdf, box, chave, moldura) {
    const [bx, by, bw, bh] = box, pts = chave.finais.flatMap(f => f.poly).concat(chave.linhas.flatMap(l => [[l[0], l[1]], [l[2], l[3]]]));
    if (!pts.length) return;
    const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]), bb = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const tt = 4.5, f = Math.min((bw - 3) / (bb[2] - bb[0] || 1), (bh - tt - 1.5) / (bb[3] - bb[1] || 1)), ox = bx + (bw - (bb[2] - bb[0]) * f) / 2, oy = by + tt + (bh - tt - (bb[3] - bb[1]) * f) / 2;
    const X = x => ox + (x - bb[0]) * f, Y = y => oy + (bb[3] - y) * f;
    pdf.setDrawColor(0); pdf.setLineWidth(0.25); if (moldura) pdf.rect(bx, by, bw, bh);
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(PT(1.8)); pdf.setTextColor(0); pdf.text('LOCALIZAÇÃO NO PAVIMENTO', bx + 2, by + 3.6);
    const poli = (P, st) => { const q = P.map(v => [X(v[0]), Y(v[1])]); pdf.lines(q.slice(1).map((t, i) => [t[0] - q[i][0], t[1] - q[i][1]]), q[0][0], q[0][1], [1, 1], st, true); };
    const sel = chave.finais.find(g => g.final === chave.sel);
    if (sel && sel.poly.length > 2) { pdf.setFillColor(205); poli(sel.poly, 'F'); }
    pdf.setDrawColor(150); pdf.setLineWidth(0.08); for (const l of chave.linhas) pdf.line(X(l[0]), Y(l[1]), X(l[2]), Y(l[3]));
    pdf.setDrawColor(120); pdf.setLineWidth(0.12); for (const g of chave.finais) if (g !== sel && g.poly.length > 2) poli(g.poly, 'S');
    if (sel && sel.poly.length > 2) { pdf.setDrawColor(0); pdf.setLineWidth(0.45); poli(sel.poly, 'S'); }
    // número de cada final: onde o usuário pôs (g.rotulo), senão no meio do contorno; todos do mesmo tamanho (chave.tam: 1 = 2,5 mm)
    for (const g of chave.finais) { if (g.poly.length < 3) continue; const r = g.rotulo, m = meio(g.poly), alt = 2.5 * (chave.tam || 1);
      pdf.setFont('helvetica', g === sel ? 'bold' : 'normal'); pdf.setFontSize(PT(alt)); pdf.setTextColor(g === sel ? 0 : 90); pdf.text(g.final, X(r ? r.x : m[0]), Y(r ? r.y : m[1]) + alt / 2, { align: 'center' }); }
  }
  function prancha(pdf, p) {
    const F = folha(p.formato, p.orient), rec = p.recorte, bw = rec.bb[2] - rec.bb[0], bh = rec.bb[3] - rec.bb[1];
    margens(pdf, F);
    // com legenda (disciplinas): uma coluna de 62 mm à direita do desenho
    const col = p.legenda || (p.chave && !F.kp), A = col ? [F.area[0], F.area[1], F.area[2] - 62, F.area[3]] : F.area, esc = p.escala || escalaQueCabe(bw, bh, A), k = 1000 / esc;
    const ox = A[0] + (A[2] - bw * k) / 2 - rec.bb[0] * k, oy = A[1] + (A[3] - bh * k) / 2 + rec.bb[3] * k;
    const X = x => ox + x * k, Y = y => oy - y * k;
    desenharBase(pdf, rec, p.vis, X, Y, k, { opacidade: p.opacidadeBase });
    if (p.desenhar) p.desenhar(pdf, X, Y, k);   // cotas ou pontos da disciplina
    let colY = A[1]; const lx = A[0] + A[2] + 4;
    if (col) { pdf.setDrawColor(0); pdf.setLineWidth(0.18); pdf.line(lx - 2, A[1], lx - 2, A[1] + A[3]); }
    if (p.chave) { if (F.kp) localizacao(pdf, F.kp, p.chave, true); else { localizacao(pdf, [lx, A[1], 58, 46], p.chave, false); colY += 50; } }
    if (p.legenda) p.legenda(pdf, lx + 1, colY, 56, A[1] + A[3] - colY);
    // título do desenho, embaixo (NBR: título e escala junto da vista)
    // sem título nem escala embaixo do desenho: os dois já estão no selo (conteúdo, unidade e escala)
    if (F.notas && p.notas && p.notas.length) { const [nx, ny, nw] = F.notas; pdf.setFont('helvetica', 'bold'); pdf.setFontSize(PT(2.2)); pdf.text('NOTAS', nx, ny + 3);
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(PT(2)); let yy = ny + 7.5; for (const n of p.notas) { const ls = pdf.splitTextToSize(n, nw); pdf.text(ls, nx, yy); yy += ls.length * 3.4; } }
    selo(pdf, F.selo, Object.assign({}, p.d, { escala: '1:' + esc }));
    return { escala: esc, folha: F };
  }

  // o jsPDF centraliza o texto girado como se estivesse deitado (o número da cota vertical saía meia palavra para o lado, às vezes
  // dentro da parede): aqui o começo do texto é achado no ângulo dele, e o PDF sai igual à pré-visualização
  function centrarGirado(pdf) { const text = pdf.text.bind(pdf);
    pdf.text = (t, x, y, o) => { if (!o || !o.angle || o.align !== 'center') return text(t, x, y, o); const a = o.angle * Math.PI / 180, m = pdf.getTextWidth(t) / 2; return text(t, x - Math.cos(a) * m, y + Math.sin(a) * m, { angle: o.angle }); };
    return pdf; }

  /* imitação da API do jsPDF num canvas (mm → px), só o que a prancha usa */
  const IMGS = new Map();
  function telaPdf(ctx, s, aoCarregar) {
    let fs = 10, fonte = 'normal', lw = 0.2; const fonteMm = () => (fonte === 'bold' ? '700 ' : '400 ') + (fs * 0.3528) + 'px Helvetica, Arial, sans-serif'; const cor = v => Array.isArray(v) ? `rgb(${v.join(',')})` : `rgb(${v},${v},${v})`;
    const arg = a => a.length >= 3 ? [a[0], a[1], a[2]] : a[0];
    const imgs = IMGS;   // as mesmas imagens em todas as pré-visualizações: criar de novo a cada desenho recarregava e redesenhava sem parar
    return {
      setLineWidth: v => { lw = v; }, setDrawColor: (...a) => { ctx.strokeStyle = cor(arg(a)); }, setFillColor: (...a) => { ctx.fillStyle = cor(arg(a)); }, setTextColor: (...a) => { ctx.__txt = cor(arg(a)); },
      setFont: (f, st) => { fonte = st || 'normal'; }, setFontSize: v => { fs = v; }, setLineDashPattern: (d) => ctx.setLineDash((d || []).map(v => v * s)),
      line: (a, b, c, d) => { ctx.lineWidth = Math.max(0.6, lw * s); ctx.beginPath(); ctx.moveTo(a * s, b * s); ctx.lineTo(c * s, d * s); ctx.stroke(); },
      rect: (x, y, w, h, st) => { ctx.lineWidth = Math.max(0.6, lw * s); if (st === 'F' || st === 'FD') ctx.fillRect(x * s, y * s, w * s, h * s); if (st !== 'F') ctx.strokeRect(x * s, y * s, w * s, h * s); },
      lines: (rel, x, y, sc, st, fechado) => { ctx.beginPath(); ctx.moveTo(x * s, y * s); let cx = x, cy = y; for (const [dx, dy] of rel) { cx += dx; cy += dy; ctx.lineTo(cx * s, cy * s); } if (fechado) ctx.closePath();
        ctx.lineWidth = Math.max(0.6, lw * s); if (st === 'F' || st === 'FD') ctx.fill(); if (st !== 'F') ctx.stroke(); },
      circle: (x, y, r, st) => { ctx.beginPath(); ctx.arc(x * s, y * s, r * s, 0, 7); if (st === 'F' || st === 'FD') ctx.fill(); if (st !== 'F') ctx.stroke(); },
      text: (t, x, y, o) => { o = o || {}; ctx.save(); ctx.fillStyle = ctx.__txt || '#000'; ctx.font = (fonte === 'bold' ? '700 ' : '400 ') + (fs * 0.3528 * s) + 'px Helvetica, Arial, sans-serif';
        ctx.textAlign = o.align === 'center' ? 'center' : o.align === 'right' ? 'right' : 'left'; ctx.translate(x * s, y * s); if (o.angle) ctx.rotate(-o.angle * Math.PI / 180);
        (Array.isArray(t) ? t : [t]).forEach((l, i) => ctx.fillText(l, 0, i * fs * 0.3528 * 1.15 * s)); ctx.restore(); },
      getTextWidth: t => { ctx.font = fonteMm(); return ctx.measureText(t).width; },
      splitTextToSize: (t, w) => { ctx.font = fonteMm(); const o = []; for (const par of String(t).split('\n')) { let l = ''; for (const p of par.split(' ')) { const c = l ? l + ' ' + p : p; if (l && ctx.measureText(c).width > w) { o.push(l); l = p; } else l = c; } o.push(l); } return o; },
      getImageProperties: src => { const im = imgs.get(src); if (im) return { width: im.naturalWidth || 1, height: im.naturalHeight || 1 }; const n = new Image(); n.onload = () => aoCarregar && aoCarregar(); n.src = src; imgs.set(src, n); return { width: n.naturalWidth || 1, height: n.naturalHeight || 1 }; },
      addImage: (src, x, y, w, h) => { const im = imgs.get(src); if (im && im.complete && im.naturalWidth) ctx.drawImage(im, x * s, y * s, w * s, h * s); }
    };
  }

  root.AB2Prancha = { chavePav, meio, localizacao, folha, escalaQueCabe, margens, selo, desenharBase, prancha, centrarGirado, telaPdf, VIS_PADRAO, FOLHAS, PT };
})(typeof window !== 'undefined' ? window : globalThis);
