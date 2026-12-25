/* As-built 2 · prancha (folha NBR) e desenho da base de um final.
   Folha (NBR 10068): A4 ou A3; margem esquerda 25 mm (arquivamento), demais 10 mm no A3 e 7 mm no A4; legenda (selo) de
   178 mm de largura no canto inferior direito. Dobra (NBR 13142): o A3 dobra para o tamanho A4 a partir da direita, a 185 mm,
   e o resto ao meio: marcas curtas nas bordas. Todo texto tem pelo menos 2,5 mm de altura de letra (MIN).
   O desenho usa só a API do jsPDF; telaPdf() imita essa API num canvas, para a pré-visualização sair igual ao PDF. */
(function (root) {
  'use strict';
  const FOLHAS = { a4: [297, 210], a3: [420, 297] }, ESCALAS = [20, 25, 30, 35, 40, 45, 50, 60, 75, 100, 125, 150, 200];   // as mesmas do seletor da prancha
  const PT = mm => mm / (0.7 * 0.3528);   // altura da letra (mm) → tamanho da fonte (pt)
  const MIN = 2.5, PT_MIN = mm => PT(Math.max(MIN, mm));
  // o mesmo pdf, sem letra menor que o mínimo (para o que é desenhado por outras funções)
  const comPiso = pdf => Object.assign(Object.create(pdf), { setFontSize: v => pdf.setFontSize(Math.max(v, PT(MIN))) });

  function folha(formato, orient, alt) {   // alt: altura do selo (52 mm; mais, se os nomes pedirem duas linhas)
    let [W, H] = FOLHAS[formato] || FOLHAS.a3; if (orient === 'retrato') [W, H] = [H, W];
    const m = { e: 25, d: formato === 'a4' ? 7 : 10, s: formato === 'a4' ? 7 : 10, i: formato === 'a4' ? 7 : 10 };
    const q = [m.e, m.s, W - m.e - m.d, H - m.s - m.i], seloH = alt || 52, seloW = 178, x = q[0], larg = q[2] - seloW;
    const selo = [x + larg, q[1] + q[3] - seloH, seloW, seloH]; let kp, notas, faixa = 0;
    // planta de localização e notas (com as revisões): ao lado do selo; na folha da largura dele (A4 em pé), numa faixa acima
    if (larg > 150) { kp = [x + 82, selo[1], larg - 82, seloH]; notas = [x + 4, selo[1] + 1, 75, seloH - 3]; }
    else if (larg > 40) { kp = [x, selo[1], larg, 25]; notas = [x + 4, selo[1] + 26, larg - 7, seloH - 28]; }
    else { faixa = 36; kp = [x, selo[1] - faixa, 98, faixa]; notas = [x + 101, selo[1] - faixa + 1, q[2] - 104, faixa - 3]; }
    const area = [x + 4, q[1] + 4, q[2] - 8, q[3] - seloH - faixa - 8];   // o desenho: o quadro sem o selo e o que fica ao lado dele
    const dobras = formato === 'a3' && W > H ? [W - 185, (W - 185) / 2] : [];
    return { W, H, m, quadro: q, selo, area, notas, kp, dobras, formato, orient: W > H ? 'paisagem' : 'retrato' };
  }
  // automática: a maior escala da lista em que o desenho cabe inteiro na área (de 1:20 em diante)
  const escalaQueCabe = (w, h, area) => ESCALAS.find(e => w * 1000 / e <= area[2] && h * 1000 / e <= area[3]) || 250;   // a maior (menor denominador) em que o desenho cabe inteiro

  const LEG = 62;   // coluna da legenda (mm)
  /* uma orientação só para as folhas do apartamento, [[largura, altura, com legenda]]: a que deixa maior a folha mais apertada; empate: a soma
     das escalas e, por fim, paisagem */
  const orientar = (formato, folhas) => { const [p, r] = ['paisagem', 'retrato'].map(o => { const a = folha(formato, o).area, es = folhas.map(([w, h, leg]) => escalaQueCabe(w, h, [0, 0, a[2] - (leg ? LEG : 0), a[3]])); return [Math.max(...es), es.reduce((s, e) => s + e, 0)]; }); return r[0] < p[0] || (r[0] === p[0] && r[1] < p[1]) ? 'retrato' : 'paisagem'; };

  function margens(pdf, F) {
    pdf.setDrawColor(0); pdf.setLineWidth(F.formato === 'a3' ? 0.7 : 0.5); pdf.rect(...F.quadro);
    pdf.setLineWidth(0.2); for (const x of F.dobras) { pdf.line(x, 0, x, 5); pdf.line(x, F.H - 5, x, F.H); }   // marcas de dobra
  }

  // escreve em (x, y) sem passar da largura w: a letra diminui até o mínimo e só então o texto é cortado (com reticências)
  function escreve(pdf, t, x, y, w, alt, o) { o = o || {}; t = String(t || ''); pdf.setFont('helvetica', o.b ? 'bold' : 'normal'); pdf.setTextColor(o.cor || 0);
    pdf.setFontSize(PT(alt)); const l = pdf.getTextWidth(t); if (l > w) pdf.setFontSize(PT(Math.max(MIN, alt * w / l * 0.99)));
    if (pdf.getTextWidth(t) > w) { while (t && pdf.getTextWidth(t + '...') > w) t = t.slice(0, -1); t = t.trimEnd() + '...'; }
    pdf.text(t, x, y, o.centro ? { align: 'center' } : undefined); }

  // o texto inteiro na largura w: a letra diminui até o mínimo e, se ainda não couber, quebra em até "max" linhas. corta: nem assim coube
  function linhasDe(pdf, t, w, alt, b, max) { t = String(t || '').trim(); pdf.setFont('helvetica', b ? 'bold' : 'normal'); pdf.setFontSize(PT(alt)); const l = pdf.getTextWidth(t); if (l <= w || alt * w / l * 0.99 >= MIN) return { ls: [t], alt };
    pdf.setFontSize(PT(MIN)); const ls = ['']; for (let p of t.split(/\s+/)) { const u = ls.length - 1, j = ls[u] ? ls[u] + ' ' + p : p; if (pdf.getTextWidth(j) <= w) { ls[u] = j; continue; } if (ls[u]) ls.push('');
      while (pdf.getTextWidth(p) > w && p.length > 1) { let n = p.length; while (n > 1 && pdf.getTextWidth(p.slice(0, n)) > w) n--; ls[ls.length - 1] = p.slice(0, n); ls.push(''); p = p.slice(n); } ls[ls.length - 1] = p; }
    return ls.length <= max ? { ls, alt: MIN } : { ls: ls.slice(0, max - 1).concat(ls.slice(max - 1).join(' ')), alt: MIN, corta: true }; }
  // medidas do selo: as linhas da obra e dos campos, a altura de cada faixa e o que nem em duas linhas coube. Registro e ART nunca cortam
  function medirSelo(pdf, d) { const lw = 36, e = d.logoEmpresa ? lw : 0, f = d.logoEmpreendimento ? lw : 0, cw = 178 - e - f - 4, corta = [];
    const mede = (rot, t, w, alt, b, max) => { const q = linhasDe(pdf, t, w, alt, b, max); if (q.corta) corta.push(rot); return q; };
    const obra = [['Empreendimento', d.empreendimento, 3.5, true], ['Endereço', d.endereco, MIN], ['Empresa', d.empresa, MIN]].filter(l => l[1]).flatMap(([rot, t, alt, b]) => { const q = mede(rot, t, cw, alt, b, 2); return q.ls.map(s => [s, q.alt, b]); });
    // campos lado a lado: [rótulo, valor, largura, altura da letra, negrito, linhas]
    const faixas = [[['Apartamento', d.unidade, 27, 3, true], ['Pavimento', d.pavimentos, 23], ['Escala', d.escala, 19], [d.rotuloData || 'Data', d.data, 35], ['Revisão', d.revisao, 18], ['Folha', d.folha, 17], ['Número do desenho', d.numero, 39, 3, true]],
      [['Responsável técnico', d.responsavel, 77], ['Registro profissional', d.registro, 54, 0, false, 9]], [['Proprietário', d.proprietario, 77], ['ART ou RRT', d.art, 54, 0, false, 9]]]
      .map(cs => cs.map(([rot, t, w, alt, b, max]) => ({ rot, w, b, ...mede(rot, t, w - 3, alt || 2.8, b, max || 2) }))), hs = faixas.map(cs => 9 + (Math.max(...cs.map(c => c.ls.length)) - 1) * 2.8), ho = 15 + Math.max(0, obra.length - 3) * 4;
    return { e, f, cw, obra, faixas, hs, ho, corta, alt: ho + 10 + hs[0] + hs[1] + hs[2] }; }
  const alturaSelo = (pdf, d) => medirSelo(pdf, d || {}).alt;

  /* legenda (selo), 178 x 52 mm (mais alta se um nome pedir duas linhas): logotipos e obra; AS BUILT e o conteúdo; os dados da folha; quem responde.
     Cada campo tem o rótulo em cima (cinza) e o valor embaixo (preto). */
  function selo(pdf, r, d) {
    const [x, y, w, h] = r, xf = x + w, M = medirSelo(pdf, d); pdf.setDrawColor(0); pdf.setLineWidth(0.5); pdf.rect(x, y, w, h);
    const linhaH = (yy, x2) => pdf.line(x, yy, x2 || xf, yy), col = (xx, y0, y1) => pdf.line(xx, y0, xx, y1);
    // imagem no meio da caixa, do maior tamanho que couber
    const imagem = (img, bx, by, bw, bh) => { if (!img) return; try { const p = pdf.getImageProperties(img), f = Math.min(bw / p.width, bh / p.height); pdf.addImage(img, bx + (bw - p.width * f) / 2, by + (bh - p.height * f) / 2, p.width * f, p.height * f, undefined, 'FAST'); } catch (e) {} };
    const linha = (cs, yy, hh) => { let cx = x; cs.forEach((c, i) => { if (i) col(cx, yy, yy + hh); escreve(pdf, c.rot, cx + 1.5, yy + 3.5, c.w - 3, MIN, { cor: 90 }); c.ls.forEach((s, n) => escreve(pdf, s, cx + 1.5, yy + 7.8 - (c.ls.length > 1 ? 0.9 : 0) + n * 3.2, c.w - 3, c.alt, { b: c.b })); cx += c.w; }); };
    const y1 = y + M.ho, y2 = y1 + 10, y3 = y2 + M.hs[0], y4 = y3 + M.hs[1], lw = 36, { e, f, cw, obra } = M, cx = x + e + (w - e - f) / 2;
    pdf.setLineWidth(0.2); imagem(d.logoEmpresa, x + 2, y + 2, lw - 4, 11); imagem(d.logoEmpreendimento, xf - lw + 2, y + 2, lw - 4, 11); if (e) col(x + e, y, y1); if (f) col(xf - f, y, y1);
    let yy = y + M.ho / 2 + 3.5 - ((obra.length - 1) * 4.3 + 3.5) / 2;
    for (const [t, alt, b] of obra) { escreve(pdf, t, cx, yy, cw, alt, { b, centro: true }); yy += 4.3; }
    pdf.setLineWidth(0.35); linhaH(y1); pdf.setLineWidth(0.2);
    escreve(pdf, 'AS BUILT', x + 1.5, y1 + 7.2, 42, 4.5, { b: true }); col(x + 45, y1, y2); escreve(pdf, d.conteudo, x + 48, y1 + 6.8, w - 50, 3.5, { b: true });
    linhaH(y2); linha(M.faixas[0], y2, M.hs[0]); linhaH(y3);
    // a assinatura ocupa as duas linhas, à direita (sem ela, o espaço fica para assinar à mão)
    const xa = x + 131; col(xa, y3, y + h); escreve(pdf, 'Assinatura', xa + 1.5, y3 + 3.5, 40, MIN, { cor: 90 }); imagem(d.assinatura, xa + 2, y3 + 4.3, xf - xa - 4, y + h - y3 - 5);
    linha(M.faixas[1], y3, M.hs[1]); linhaH(y4, xa); linha(M.faixas[2], y4, M.hs[2]);
    return { corta: M.corta };
  }

  /* notas e, embaixo, o quadro de revisões [número, data, descrição], da mais nova para a mais antiga. Devolve false se algo não coube */
  function notasRevisoes(pdf, box, notas, revs) {
    const [x, y, w, h] = box, dx = [0, 11, 33]; let yy = y + 3.2, coube = true;
    const titulo = t => { escreve(pdf, t, x, yy, w, MIN, { b: true }); yy += 4.4; };
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(PT(MIN)); const ls = (notas || []).flatMap(n => pdf.splitTextToSize(n, w)), nRev = Math.min((revs || []).length, 1), cabem = Math.max(0, Math.floor((h - (nRev ? 13 : 4.5)) / 4));
    if (ls.length) { titulo('NOTAS'); if (ls.length > cabem) coube = false; for (const l of ls.slice(0, cabem)) { escreve(pdf, l, x, yy, w + 1, MIN); yy += 4; } yy += 1.4; }
    if (!nRev) return coube; titulo('REVISÕES'); pdf.setDrawColor(0); pdf.setLineWidth(0.13);
    for (const [i, r] of revs.slice().reverse().entries()) { pdf.setFont('helvetica', 'normal'); pdf.setFontSize(PT(MIN)); const desc = pdf.splitTextToSize(r[2] || '', w - dx[2]); if (i && yy + (desc.length - 1) * 3.8 > y + h) return false;
      pdf.line(x, yy - 3.4, x + w, yy - 3.4); for (const c of [0, 1]) escreve(pdf, r[c], x + dx[c], yy, dx[c + 1] - dx[c] - 1, MIN); desc.forEach((l, n) => escreve(pdf, l, x + dx[2], yy + n * 3.8, w - dx[2] + 1, MIN)); yy += 4.5 + (desc.length - 1) * 3.8; }
    return coube;
  }
  // símbolo de norte: g = graus, no sentido do relógio, a partir do alto da folha
  function norte(pdf, x, y, r, g) { const a = g * Math.PI / 180, P = (u, v) => [x + (u * Math.cos(a) + v * Math.sin(a)) * r, y + (u * Math.sin(a) - v * Math.cos(a)) * r];
    const tri = (q, st) => pdf.lines([1, 2].map(i => [q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]]), q[0][0], q[0][1], [1, 1], st, true);
    pdf.setDrawColor(0); pdf.setFillColor(0); pdf.setLineWidth(0.2); pdf.circle(x, y, r, 'S'); tri([P(0, 1), P(0.32, -0.6), P(0, -0.3)], 'S'); tri([P(0, 1), P(-0.32, -0.6), P(0, -0.3)], 'F');
    const n = P(0, 1.65); escreve(pdf, 'N', n[0], n[1] + 1.25, 9, MIN, { b: true, centro: true }); }

  /* ---------------- base do final ----------------
     vis: { cat: {parede, pilar, esquadria, forro, hachura, cota, outro, texto, etiqueta}, fam: {'Vaso sanitário': true…}, txt: {nome, nota, etiqueta, apto} } */
  const VIS_PADRAO = { cat: { parede: true, pilar: true, esquadria: true, forro: false, hachura: false, cota: false, outro: false, texto: false, etiqueta: false },
    fam: {}, txt: { nome: true, nota: false, etiqueta: false, apto: false } };
  const visCat = (vis, c) => vis && vis.cat[c] !== undefined ? vis.cat[c] : VIS_PADRAO.cat[c];
  const ESTILO = { parede: [0.5, 0], pilar: [0.35, 0], esquadria: [0.18, 40], forro: [0.1, 150], hachura: [0.1, 170], cota: [0.1, 120], outro: [0.13, 120], texto: [0.1, 120], etiqueta: [0.1, 120] };
  function desenharBase(pdf, rec, vis, X, Y, k, opt) {
    opt = opt || {}; vis = vis || VIS_PADRAO; const ve = c => visCat(vis, c);
    const atenuar = opt.opacidade != null ? v => Math.round(255 - (255 - v) * opt.opacidade) : v => v;
    // pilares cheios
    pdf.setFillColor(atenuar(170)); if (ve('pilar')) for (const l of rec.linhas) if (l.cat === 'pilar' && l.fechado) { const q = l.pts, rel = q.slice(1).map((t, i) => [X(t[0]) - X(q[i][0]), Y(t[1]) - Y(q[i][1])]); pdf.lines(rel, X(q[0][0]), Y(q[0][1]), [1, 1], 'F', true); }
    for (const l of rec.linhas) { if (!ve(l.cat)) continue; const [lw, cor] = ESTILO[l.cat] || ESTILO.outro; pdf.setLineWidth(lw * (k < 25 && lw > 0.2 ? 0.7 : 1)); pdf.setDrawColor(atenuar(cor)); for (const s of l.segs) pdf.line(X(s[0]), Y(s[1]), X(s[2]), Y(s[3])); }
    pdf.setLineWidth(0.13); pdf.setDrawColor(atenuar(110));
    for (const p of rec.pecas) { if (vis.fam[p.fam] === false) continue; for (const q of p.linhas) for (let i = 0; i + 1 < q.length; i++) pdf.line(X(q[i][0]), Y(q[i][1]), X(q[i + 1][0]), Y(q[i + 1][1])); }
  }
  // louça e móveis que aparecem na folha (mm): os traços e a caixa de cada um
  const pecasNaFolha = (rec, vis, X, Y) => rec.pecas.filter(p => ((vis || VIS_PADRAO).fam || {})[p.fam] !== false).flatMap(p => p.linhas.flatMap(q => q.slice(1).map((v, i) => [X(q[i][0]), Y(q[i][1]), X(v[0]), Y(v[1])])));
  const caixasPecas = (rec, vis, X, Y) => rec.pecas.filter(p => ((vis || VIS_PADRAO).fam || {})[p.fam] !== false).map(p => { const q = p.linhas.flat(), xs = q.map(v => X(v[0])), ys = q.map(v => Y(v[1])); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; });
  // textos da planta que aparecem na folha: linhas, ângulo, altura (mm no papel: legível, sem exagero) e a caixa de cada linha { c, u, hw, hh } na folha
  // A: a área do desenho; o texto que passaria dela (o nome da laje técnica na beira) vem para dentro
  function textosDaBase(pdf, rec, vis, X, Y, k, A) { vis = vis || VIS_PADRAO;
    return rec.textos.filter(t => vis.txt[t.k] !== undefined ? vis.txt[t.k] : VIS_PADRAO.txt[t.k]).map(t => { const nome = t.k === 'nome', alt = Math.max(MIN, Math.min(nome ? 3 : MIN, t.h * k)), ls = t.t.split('\n');
      let a = -t.rot * 180 / Math.PI; while (a > 90) a -= 180; while (a <= -90) a += 180; const r = a * Math.PI / 180, u = [Math.cos(r), -Math.sin(r)], v = [-u[1], u[0]];
      pdf.setFont('helvetica', nome ? 'bold' : 'normal'); pdf.setFontSize(PT(alt));
      const larg = Math.max(...ls.map(s => pdf.getTextWidth(s))) / 2, alto = ls.length * alt * 0.75, mx = larg * Math.abs(u[0]) + alto * Math.abs(u[1]), my = larg * Math.abs(u[1]) + alto * Math.abs(u[0]), px = Math.max(A[0] + mx, Math.min(A[0] + A[2] - mx, X(t.x))), py = Math.max(A[1] + my, Math.min(A[1] + A[3] - my, Y(t.y)));
      return { nome, alt, ls: ls.map((s, i) => { const d = (i - (ls.length - 1) / 2) * alt * 1.5, c = [px + v[0] * d, py + v[1] * d]; return { s, a, x: c[0] + v[0] * alt / 2, y: c[1] + v[1] * alt / 2, c, u, hw: pdf.getTextWidth(s) / 2, hh: alt / 2 }; }) }; }); }
  // o texto sai com o fundo limpo (as linhas da mobília e da porta não passam por dentro da letra), menos em cima de parede
  function limparAtras(pdf, q, paredes) { const m = 0.35, w = q.hw + m, h = q.hh + m, [a, b] = q.u; if (paredes.some(s => root.AB2Cotas.bate({ c: q.c, u: q.u, hw: w, hh: h }, s))) return;
    pdf.setFillColor(255); pdf.lines([[2 * w * a, 2 * w * b], [-2 * h * b, 2 * h * a], [-2 * w * a, -2 * w * b]], q.c[0] - w * a + h * b, q.c[1] - w * b - h * a, [1, 1], 'F', true); }
  /* nome de cômodo na folha (mm): fica onde está se couber livre; senão, em duas linhas ou no lugar livre mais perto (até 35 mm) do mesmo cômodo,
     sem cruzar parede. mesmo(a, b): os dois pontos são do mesmo cômodo (a porta aberta não tem parede). ob: { segs: tubos ou linhas de cota, caixas: símbolos e máquinas, pecas: louça };
     numeros: por cota, as caixas onde o número dela cabe (o nome deixa pelo menos uma livre) };
     finas: as outras linhas da planta. LAJE TÉCNICA também gira e fica na laje; sem lugar livre nela, vai para fora, encostada, com um fio até ela */
  function acomodarNomes(pdf, ts, paredes, finas, ob, A, mesmo) { const bate = (q, s) => root.AB2Cotas.bate(q, s), postos = [], cruza = (a, b, s) => { const d = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]), c = [s[0], s[1]], e = [s[2], s[3]]; return d(a, b, c) * d(a, b, e) < 0 && d(c, e, a) * d(c, e, b) < 0; };
    for (const t of ts) { if (!t.nome) continue; const uma = t.ls.map(l => l.s), laje = /LAJE/.test(uma[0]), a0 = t.ls[0].a, reto = [0, 90, -90].includes(Math.round(a0)); if (!reto || (a0 && !laje)) continue;
      const meio = [t.ls.reduce((s, l) => s + l.c[0], 0) / t.ls.length, t.ls.reduce((s, l) => s + l.c[1], 0) / t.ls.length], monta = (ss, a, alt = t.alt) => { pdf.setFont('helvetica', 'bold'); pdf.setFontSize(PT(alt)); const ws = ss.map(s => pdf.getTextWidth(s) / 2), hw = Math.max(...ws) + 0.6, hh = ((ss.length - 1) * 1.5 + 1) * alt / 2 + 0.6; return { ss, ws, a, alt, hw: a ? hh : hw, hh: a ? hw : hh }; };
      const p = uma.length === 1 && /^\S+ \S+$/.test(uma[0]) ? uma[0].split(' ') : null, formas = [monta(uma, a0)].concat(p ? [monta(p, a0)] : [], laje ? [uma].concat(p ? [p] : []).map(ss => monta(ss, a0 ? 0 : 90)) : []), extras = uma.length === 2 ? [monta([uma.join(' ')], a0)] : []; if (t.alt > MIN) extras.push(...formas.concat(extras).map(f => monta(f.ss, f.a, MIN)));   // só quando as outras não cabem: numa linha só e com a letra no mínimo
      const custo = (f, x, y) => { const cx = [x - f.hw, y - f.hh, x + f.hw, y + f.hh]; if (cx[0] < A[0] || cx[1] < A[1] || cx[2] > A[0] + A[2] || cx[3] > A[1] + A[3]) return 1e6; const q = { c: [x, y], u: [1, 0], hw: f.hw, hh: f.hh }, folga = { c: q.c, u: q.u, hw: f.hw + 0.8, hh: f.hh + 0.8 };
        return 60 * paredes.filter(s => bate(q, s)).length + ob.segs.reduce((n, s) => n + (bate(q, s) ? 40 : bate(folga, s) ? 25 : 0), 0) + 25 * ob.caixas.concat(postos).filter(b => b[0] < cx[2] && b[2] > cx[0] && b[1] < cx[3] && b[3] > cx[1]).length + (laje ? 25 : 2) * finas.filter(s => bate(q, s)).length + 2 * Math.min(5, (ob.pecas || []).filter(s => bate(q, s)).length) + 25 * (ob.numeros || []).filter(l => l.length && l.every(b => b[0] < cx[2] && b[2] > cx[0] && b[1] < cx[3] && b[3] > cx[1])).length; };
      let m = null; const testa = fs => { fs.forEach((f, i) => { const n = custo(f, ...meio) + i; if (!m || n < m.n) m = { n, f, x: meio[0], y: meio[1] }; });
      if (m.n >= 25) for (let r = 1.5; r <= 35 && r * 0.4 < m.n; r += 1.5) for (let k = 0; k < 24; k++) { const x = meio[0] + r * Math.cos(k * Math.PI / 12), y = meio[1] + r * Math.sin(k * Math.PI / 12); if (paredes.some(s => cruza(meio, [x, y], s)) || (laje && finas.some(s => cruza(meio, [x, y], s))) || (mesmo && !mesmo(meio, [x, y]))) continue; fs.forEach((f, i) => { const n = custo(f, x, y) + r * 0.4 + i; if (n < m.n) m = { n, f, x, y }; }); } };
      testa(formas); if (m.n >= 25) testa(extras);
      if (laje && m.n >= 25) { let b = null; for (let r = 3; r <= 60; r += 1.5) for (let k = 0; k < 24; k++) { const x = meio[0] + r * Math.cos(k * Math.PI / 12), y = meio[1] + r * Math.sin(k * Math.PI / 12); if (paredes.some(s => cruza(meio, [x, y], s))) continue;
          for (const f of formas.concat(extras)) { const e = [Math.max(x - f.hw, Math.min(x + f.hw, meio[0])), Math.max(y - f.hh, Math.min(y + f.hh, meio[1]))], L = Math.hypot(meio[0] - e[0], meio[1] - e[1]), u = [(meio[0] - e[0]) / L, (meio[1] - e[1]) / L]; if (L < 0.5) continue;
            const ds = finas.filter(s => cruza(e, meio, s)).map(s => { const w = [s[2] - s[0], s[3] - s[1]]; return ((s[0] - e[0]) * w[1] - (s[1] - e[1]) * w[0]) / (u[0] * w[1] - u[1] * w[0]); }); if (!ds.length) continue;   // não passa do contorno da laje: ainda está dentro
            const d0 = Math.min(...ds), d = Math.min(L, Math.max(...ds.filter(v => v < d0 + 2)) + 1.2), fio = [...e, e[0] + u[0] * d, e[1] + u[1] * d], n = custo(f, x, y) + 2 * d + (extras.includes(f) ? 5 : 0) + 25 * ob.caixas.filter(c => bate({ c: [(c[0] + c[2]) / 2, (c[1] + c[3]) / 2], u: [1, 0], hw: (c[2] - c[0]) / 2, hh: (c[3] - c[1]) / 2 }, fio)).length; if (!b || n < b.n) b = { n, f, x, y, fio }; } }
        if (b && b.n < m.n) { m = b; t.fio = b.fio; } }
      const { f, x, y } = m; postos.push([x - f.hw, y - f.hh, x + f.hw, y + f.hh]); if (f === formas[0] && x === meio[0] && y === meio[1]) continue;
      const r = f.a * Math.PI / 180, u = [Math.round(Math.cos(r)), -Math.round(Math.sin(r))], v = [-u[1], u[0]];
      t.ls = f.ss.map((s, i) => { const d = (i - (f.ss.length - 1) / 2) * f.alt * 1.5, c = [x + v[0] * d, y + v[1] * d]; return { s, a: f.a, x: c[0] + v[0] * f.alt / 2, y: c[1] + v[1] * f.alt / 2, c, u, hw: f.ws[i], hh: f.alt / 2 }; }); t.alt = f.alt; } }
  /* os nomes na tela de Medições desviam dos símbolos com a conta da folha. s: px por metro da vista inteira; med(texto, px): largura em px;
     caixas(X, Y, g): símbolos e tubos (g: mm por px). Devolve Map texto -> { x, y (m), px, a (rad), ls, hw, hh (px), fio (m) }, só dos nomes que mudaram de lugar */
  function nomesNaTela(rec, vis, s, med, caixas, mesmo) {
    const g = 0.25, k = s * g, X = x => (x - rec.bb[0]) * k, Y = y => (rec.bb[3] - y) * k, m = [X, Y], volta = q => [rec.bb[0] + q[0] / k, rec.bb[3] - q[1] / k]; let alt = 0;   // letra de 10 px = o mínimo da folha
    const pdf = { setFont() {}, setFontSize(pt) { alt = pt / PT(1); }, getTextWidth: t => med(t, alt / g) * g }, segs = c => rec.linhas.filter(l => c.includes(l.cat) && visCat(vis, l.cat)).flatMap(l => l.segs.map(q => [X(q[0]), Y(q[1]), X(q[2]), Y(q[3])]));
    const ts = rec.textos.filter(t => t.k === 'nome').map(t => { const alt = Math.max(10, Math.min(15, t.h * s)) * g, c = [X(t.x), Y(t.y)], a = Math.round(t.rot * 180 / Math.PI), ss = t.t.split('\n'); return { t, nome: true, alt, ls: ss.map((s, i) => ({ s, a, c: Math.abs(a) === 90 ? [c[0] + (i - (ss.length - 1) / 2) * alt * 1.5, c[1]] : [c[0], c[1] + (i - (ss.length - 1) / 2) * alt * 1.5] })) }; }), antes = ts.map(t => t.ls);
    acomodarNomes(pdf, ts, segs(['parede', 'pilar']), segs(['esquadria', 'outro']), Object.assign({ pecas: pecasNaFolha(rec, vis, X, Y) }, caixas(X, Y, g)), [-4, -4, X(rec.bb[2]) + 8, Y(rec.bb[1]) + 8], mesmo && ((a, b) => mesmo(volta(a), volta(b))));
    return new Map(ts.filter((t, i) => t.ls !== antes[i]).map(t => { const n = t.ls.length, c = volta([t.ls.reduce((v, l) => v + l.c[0], 0) / n, t.ls.reduce((v, l) => v + l.c[1], 0) / n]); return [t.t, { x: c[0], y: c[1], px: t.alt / g, a: -t.ls[0].a * Math.PI / 180, ls: t.ls.map(l => l.s), fio: t.fio && [...volta(t.fio.slice(0, 2)), ...volta(t.fio.slice(2))] }]; }));
  }
  function desenharTextos(pdf, ts, paredes, cor) {
    for (const t of ts) if (t.fio) { pdf.setDrawColor(cor != null ? cor : 30); pdf.setLineWidth(0.13); pdf.line(...t.fio); }
    for (const t of ts) for (const l of t.ls) { limparAtras(pdf, l, paredes); pdf.setFont('helvetica', t.nome ? 'bold' : 'normal'); pdf.setFontSize(PT(t.alt)); pdf.setTextColor(cor != null ? cor : t.nome ? 30 : 90); pdf.text(l.s, l.x, l.y, { align: 'center', angle: l.a }); } }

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
    const F = folha(p.formato, p.orient, alturaSelo(pdf, Object.assign({ escala: '1:100' }, p.d))), rec = p.recorte, bw = rec.bb[2] - rec.bb[0], bh = rec.bb[3] - rec.bb[1];
    margens(pdf, F);
    // com legenda (disciplinas): uma coluna de 62 mm à direita do desenho. A escala pedida que não cabe na folha dá lugar à automática
    const A = p.legenda ? [F.area[0], F.area[1], F.area[2] - LEG, F.area[3]] : F.area, cabe = escalaQueCabe(bw, bh, A), esc = Math.max(p.escala || 0, cabe), k = 1000 / esc;
    const ox = A[0] + (A[2] - bw * k) / 2 - rec.bb[0] * k, oy = A[1] + (A[3] - bh * k) / 2 + rec.bb[3] * k;
    const X = x => ox + x * k, Y = y => oy - y * k;
    desenharBase(pdf, rec, p.vis, X, Y, k, { opacidade: p.opacidadeBase });
    // paredes e nomes na folha (mm): as cotas desviam deles. "nomes" escreve os nomes, depois das linhas e antes dos números e símbolos
    const paredes = rec.linhas.filter(l => l.cat === 'parede' || l.cat === 'pilar').flatMap(l => l.segs.map(s => [X(s[0]), Y(s[1]), X(s[2]), Y(s[3])])), textos = textosDaBase(pdf, rec, p.vis, X, Y, k, A), ob = Object.assign({ segs: [], caixas: [], pecas: pecasNaFolha(rec, p.vis, X, Y) }, p.obstaculos && p.obstaculos(X, Y, k, paredes)), cheias = paredes.concat(ob.tubos === false ? [] : ob.segs), nomes = () => desenharTextos(pdf, textos, cheias, p.opacidadeBase != null ? 110 : null);
    acomodarNomes(pdf, textos, paredes, rec.linhas.filter(l => ['esquadria', 'outro'].includes(l.cat) && visCat(p.vis, l.cat)).flatMap(l => l.segs.map(s => [X(s[0]), Y(s[1]), X(s[2]), Y(s[3])])), ob, A, p.mesmoComodo && ((a, b) => p.mesmoComodo(...[a, b].map(q => [(q[0] - ox) / k, (oy - q[1]) / k]))));
    if (p.desenhar) p.desenhar(pdf, X, Y, k, { nomes, paredes, pecas: caixasPecas(rec, p.vis, X, Y), caixas: textos.flatMap(t => t.ls), limpar: q => limparAtras(pdf, q, paredes) }); else nomes();   // cotas ou pontos da disciplina
    if (p.legenda) { const lx = A[0] + A[2] + 4; pdf.setDrawColor(0); pdf.setLineWidth(0.18); pdf.line(lx - 2, A[1], lx - 2, A[1] + A[3]); p.legenda(pdf, lx + 1, A[1], 56, A[3], k); }
    if (p.chave) { const [x, y, w, h] = F.kp, n = p.norte != null && p.norte !== '' && isFinite(p.norte) ? 14 : 0; pdf.setDrawColor(0); pdf.setLineWidth(0.25); pdf.rect(x, y, w, h);
      localizacao(comPiso(pdf), [x, y, w - n, h], p.chave, false); if (n) norte(pdf, x + w - n / 2 - 1, y + h / 2, 3.6, +p.norte); }
    // sem título nem escala embaixo do desenho: os dois já estão no selo (conteúdo, unidade e escala)
    const coube = notasRevisoes(pdf, F.notas, p.notas, p.revisoes);
    const { corta } = selo(pdf, F.selo, Object.assign({}, p.d, { escala: '1:' + esc }));
    return { corta, escala: esc, folha: F, naoCabe: !!p.escala && p.escala < esc, coube };
  }

  // o jsPDF centraliza o texto girado como se estivesse deitado (o número da cota vertical saía meia palavra para o lado, às vezes
  // dentro da parede): aqui o começo do texto é achado no ângulo dele, e o PDF sai igual à pré-visualização
  function centrarGirado(pdf) { const text = pdf.text.bind(pdf);
    pdf.text = (t, x, y, o) => { if (!o || !o.angle || o.align !== 'center') return text(t, x, y, o); const a = o.angle * Math.PI / 180, m = pdf.getTextWidth(t) / 2; return text(t, x - Math.cos(a) * m, y + Math.sin(a) * m, { angle: o.angle }); };
    return pdf; }

  /* imitação da API do jsPDF num canvas (mm → px), só o que a prancha usa */
  const IMGS = new Map();
  function telaPdf(ctx, s, aoCarregar, papel) {   // papel: a cor do fundo, no lugar do branco dos miolos e do cinza das máquinas (tema escuro)
    let fs = 10, fonte = 'normal', lw = 0.2; const fonteMm = () => (fonte === 'bold' ? '700 ' : '400 ') + (fs * 0.3528) + 'px Helvetica, Arial, sans-serif'; const cor = v => Array.isArray(v) ? `rgb(${v.join(',')})` : `rgb(${v},${v},${v})`;
    const arg = a => a.length >= 3 ? [a[0], a[1], a[2]] : a[0];
    const imgs = IMGS;   // as mesmas imagens em todas as pré-visualizações: criar de novo a cada desenho recarregava e redesenhava sem parar
    return {
      setLineWidth: v => { lw = v; }, setDrawColor: (...a) => { ctx.strokeStyle = cor(arg(a)); }, setFillColor: (...a) => { const c = cor(arg(a)); ctx.fillStyle = !papel ? c : c === 'rgb(255,255,255)' ? papel : c === 'rgb(236,236,236)' ? 'rgba(128,128,128,.25)' : c; }, setTextColor: (...a) => { ctx.__txt = cor(arg(a)); },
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

  root.AB2Prancha = { chavePav, meio, localizacao, folha, orientar, alturaSelo, escalaQueCabe, margens, selo, desenharBase, prancha, MIN, PT_MIN, nomesNaTela, centrarGirado, telaPdf, VIS_PADRAO, FOLHAS, PT };
})(typeof window !== 'undefined' ? window : globalThis);
