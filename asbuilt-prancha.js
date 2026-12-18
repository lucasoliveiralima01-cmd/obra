/* As-built · símbolos dos pontos (NBR 5444 na elétrica) e a legenda deles, usados pelo As-built 2 (ab2-disc.js)
   na tela e na prancha em PDF (jsPDF). Alturas em centímetros. */
(function (root) {
  'use strict';
  const SIMB = {
    tomada: ['T', 'Tomada'], 'tomada-piso': ['TP', 'Tomada de piso'], interruptor: ['S', 'Interruptor'], misto: ['TS', 'Tomada + interruptor'],
    campainha: ['C', 'Campainha / pulsador'], forca: ['F', 'Ponto de força'], interfone: ['IF', 'Interfone'], dados: ['D', 'Dados / telecom'],
    exaustor: ['E', 'Exaustor'], luz: ['L', 'Ponto de luz (teto)'], caixa: ['CX', 'Caixa'], passagem: ['CP', 'Caixa de passagem'], 'caixa-piso': ['P', 'Caixa de piso'],
    qd: ['QD', 'Quadro de distribuição'],
    // hidráulica
    agua: ['AF', 'Água fria'], 'agua-quente': ['AQ', 'Água quente'], esgoto: ['ES', 'Esgoto'], ralo: ['RA', 'Ralo'], 'caixa-sifonada': ['CS', 'Caixa sifonada'],
    registro: ['RG', 'Registro / válvula'], hidrometro: ['HD', 'Hidrômetro'], dreno: ['DR', 'Dreno (ar-condicionado)'],
    // gás
    gas: ['G', 'Ponto de gás'], 'registro-gas': ['RG', 'Registro de gás'], medidor: ['MD', 'Medidor de gás'], regulador: ['RE', 'Regulador'], ventilacao: ['V', 'Ventilação'],
    terminal: ['?', 'Terminal'], novo: ['+', 'Ponto adicionado']
  };
  // tipos de cada disciplina (para o "+ Ponto" e a revisão dos tipos)
  const TIPOS = { eletrica: ['tomada', 'tomada-piso', 'interruptor', 'misto', 'campainha', 'forca', 'interfone', 'dados', 'exaustor', 'luz', 'caixa', 'passagem', 'caixa-piso', 'qd'],
    hidraulica: ['agua', 'agua-quente', 'esgoto', 'ralo', 'caixa-sifonada', 'registro', 'hidrometro', 'dreno'], gas: ['gas', 'registro-gas', 'medidor', 'regulador', 'ventilacao'] };
  // sigla do ponto no desenho e na legenda: o terminal de exaustão (chaminé do aquecedor) e a grelha vêm do IFC como "ventilacao"; EX separa um do outro
  const siglaDe = p => p.k === 'ventilacao' && /exaust/i.test(p.conteudo || '') ? 'EX' : (SIMB[p.k] || SIMB.terminal)[0];
  // ponto de gás: o aparelho pela altura (o IFC só diz 'ponto de gás'): alto é o aquecedor, baixo é o fogão
  const aparelhoGas = p => p.h != null && p.h >= 100 ? 'aquecedor' : 'fogão';
  const classeAlt = h => h == null || h <= 45 ? 0 : h <= 160 ? 1 : 2;
  const NOME_ALT = ['baixa (até 45 cm)', 'média (46 a 160 cm)', 'alta (acima de 160 cm)'];
  function qtdTomadas(t) { t = String(t || ''); const m = t.match(/^\s*(\d+)\s*tom/i); if (m) return Math.min(3, +m[1]); const c = (t.match(/\btom(ada|\.)/gi) || []).length; return Math.max(1, Math.min(3, c)); }
  function textoInterruptor(t) { t = String(t || '').toLowerCase(); if (/intermedi/.test(t)) return 'S4W'; if (/paralel/.test(t)) return 'S3W'; const m = t.match(/(\d)\s*teclas?/); if (m && +m[1] > 1) return 'S' + m[1]; return 'S'; }
  // sentido "para dentro do cômodo" do ponto (no plano), pela face da parede onde a caixa está
  function simbNBR(pdf, p, x, y, dirPlano, k, cor) {
    k = k || 1; const ux = dirPlano[0], uy = -dirPlano[1], vx = -uy, vy = ux;          // no papel o y desce
    const Pt = (a, b) => [x + ux * a * k + vx * b * k, y + uy * a * k + vy * b * k];
    const linha = (a1, b1, a2, b2) => { const A = Pt(a1, b1), B = Pt(a2, b2); pdf.line(A[0], A[1], B[0], B[1]); };
    const poli = (pts, estilo) => { const q = pts.map(t => Pt(t[0], t[1])); const rel = q.slice(1).map((t, i) => [t[0] - q[i][0], t[1] - q[i][1]]); pdf.lines(rel, q[0][0], q[0][1], [1, 1], estilo, true); };
    const circ = (a, b, r, estilo) => { const c = Pt(a, b); pdf.circle(c[0], c[1], r * k, estilo); };
    const txt = (t, a, b, fs) => { const c = Pt(a, b); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(fs * k); pdf.text(t, c[0], c[1] + fs * k * 0.12, { align: 'center' }); };
    pdf.setDrawColor(...cor); pdf.setFillColor(...cor); pdf.setTextColor(...cor); pdf.setLineWidth(0.22 * k);
    const seta = (b, cls) => { poli([[0, b], [2.2, b - 1.15], [2.2, b + 1.15]], cls === 2 ? 'FD' : 'S'); if (cls === 1) poli([[0, b], [2.2, b], [2.2, b + 1.15]], 'F'); };
    const tom = (b0, qt, cls) => { for (let i = 0; i < qt; i++) seta(b0 + (i - (qt - 1) / 2) * 2.5, cls); };
    const h = p.h, cls = classeAlt(h);
    switch (p.k) {
      case 'tomada': tom(0, qtdTomadas(p.conteudo), cls); break;
      case 'forca': tom(0, 1, cls); linha(2.9, -1.3, 2.9, 1.3); break;                                   // TUE: seta com traço
      case 'misto': tom(-1.6, Math.max(1, qtdTomadas(p.conteudo) - 0), cls); pdf.setFillColor(255, 255, 255); circ(1.3, 2.4, 1.05, 'FD'); pdf.setFillColor(...cor); txt('S', 1.3, 2.4, 3.4); break;
      case 'interruptor': { const t = textoInterruptor(p.conteudo); pdf.setFillColor(255, 255, 255); circ(1.5, 0, t.length > 1 ? 1.45 : 1.15, 'FD'); txt(t, 1.5, 0, t.length > 2 ? 2.6 : 3.4); break; }
      case 'luz': { pdf.setFillColor(255, 255, 255); circ(0, 0, 2, 'FD'); const A = [x - 2 * k, y], B = [x + 2 * k, y]; pdf.line(A[0], A[1], B[0], B[1]);
        pdf.setFont('helvetica', 'normal'); pdf.setFontSize(3.2 * k); if (p.circ) pdf.text(String(p.circ).split(/[ /,]/)[0], x, y - 0.5 * k, { align: 'center' }); break; }
      case 'exaustor': pdf.setFillColor(255, 255, 255); circ(0, 0, 1.9, 'FD'); linha(-1.3, -1.3, 1.3, 1.3); linha(-1.3, 1.3, 1.3, -1.3); break;
      case 'campainha': if (/puls|bot/i.test(p.conteudo)) { poli([[0.4, -1.1], [2.6, -1.1], [2.6, 1.1], [0.4, 1.1]], 'S'); circ(1.5, 0, 0.6, 'F'); }
        else { const q = []; for (let i = 0; i <= 10; i++) { const t = Math.PI * i / 10; q.push([Math.sin(t) * 1.8, Math.cos(t) * 1.8]); } poli(q, 'S'); linha(0, -1.8, 0, 1.8); } break;
      case 'interfone': case 'dados': { pdf.setFillColor(255, 255, 255); poli([[0.3, -1.3], [2.9, -1.3], [2.9, 1.3], [0.3, 1.3]], 'FD'); const t = p.k === 'interfone' ? 'IF' : /tv|antena|coax/i.test(p.conteudo) ? 'TV' : /telef/i.test(p.conteudo) ? 'TF' : 'RJ'; txt(t, 1.6, 0, 2.8); break; }
      case 'qd': poli([[0, -3.2], [2.6, -3.2], [2.6, 3.2], [0, 3.2]], 'S'); poli([[0, -3.2], [2.6, 3.2], [0, 3.2]], 'F'); break;
      case 'caixa': case 'passagem': poli([[0.2, -1.2], [2.6, -1.2], [2.6, 1.2], [0.2, 1.2]], 'S'); linha(0.2, -1.2, 2.6, 1.2); linha(0.2, 1.2, 2.6, -1.2); break;
      case 'caixa-piso': poli([[-1.4, -1.4], [1.4, -1.4], [1.4, 1.4], [-1.4, 1.4]], 'S'); poli([[-0.8, -0.8], [0.8, -0.8], [0.8, 0.8], [-0.8, 0.8]], 'S'); break;
      case 'tomada-piso': poli([[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]], 'S'); poli([[-1, 0], [0.9, -0.95], [0.9, 0.95]], 'FD'); break;
      // gás: não há símbolo normalizado (a NBR 15526 não traz legenda gráfica); a convenção usual de projeto, a de fluxograma de tubulação:
      case 'gas': circ(1.3, 0, 1.2, 'F'); pdf.setTextColor(255, 255, 255); txt('G', 1.3, 0, 3); pdf.setTextColor(...cor); break;          // ponto de utilização: bolinha cheia
      case 'registro-gas': poli([[0.3, -1.2], [0.3, 1.2], [2.7, -1.2], [2.7, 1.2]], 'S'); break;                                            // válvula: dois triângulos pela ponta
      case 'regulador': poli([[0.3, -1.2], [0.3, 1.2], [2.7, -1.2], [2.7, 1.2]], 'S'); linha(1.5, 0, 1.5, -2); { const q = []; for (let i = 0; i <= 8; i++) { const t = Math.PI * i / 8; q.push([1.5 + Math.cos(t) * 0.9, -2 - Math.sin(t) * 0.9]); } poli(q, 'S'); } break;   // válvula com diafragma
      case 'medidor': poli([[0.2, -1.5], [3.4, -1.5], [3.4, 1.5], [0.2, 1.5]], 'S'); txt('M', 1.8, 0, 3); break;
      case 'ventilacao': if (siglaDe(p) === 'V') { poli([[0.2, -1.6], [1.6, -1.6], [1.6, 1.6], [0.2, 1.6]], 'S'); for (const b of [-0.8, 0, 0.8]) linha(0.2, b, 1.6, b); break; }   // grelha: as aletas
      // hidráulica, gás e o resto: a sigla do tipo num círculo (G, RG, MD, RE, V, AF, AQ, ES, RA…), a mesma da legenda
      default: { const cod = siglaDe(p), r = cod.length > 1 ? 1.55 : 1.15; pdf.setFillColor(255, 255, 255); circ(r + 0.1, 0, r, 'FD'); txt(cod, r + 0.1, 0, cod.length > 1 ? 2.5 : 3.2); }
    }
    return Pt(4.9, 0);   // onde cabe o rótulo (depois do símbolo)
  }
  // itens da legenda normativa, pelo que aparece na prancha
  function legendaNBR(pontos) { const L = new Map(); const add = (ch, p, t) => { if (!L.has(ch)) L.set(ch, { p, t }); };
    for (const q of pontos) { const c = classeAlt(q.h); const base = { k: q.k, conteudo: q.conteudo, h: q.h, circ: '' };
      if (q.k === 'tomada') { add('t' + c, Object.assign({}, base, { conteudo: 'Tomada' }), 'Tomada ' + NOME_ALT[c]); if (qtdTomadas(q.conteudo) > 1) add('t2', Object.assign({}, base, { conteudo: '2 Tomadas', h: 30 }), 'Uma seta por tomada (2 setas = dupla)'); }
      else if (q.k === 'forca') add('f' + c, base, 'Ponto de força / TUE ' + NOME_ALT[c]);
      else if (q.k === 'interruptor') { const t = textoInterruptor(q.conteudo); add('s' + t, base, { S: 'Interruptor simples', S2: 'Interruptor de 2 seções', S3: 'Interruptor de 3 seções', S3W: 'Interruptor paralelo (three-way)', S4W: 'Interruptor intermediário (four-way)' }[t] || 'Interruptor'); }
      else if (q.k === 'campainha') add(/puls|bot/i.test(q.conteudo) ? 'cp' : 'cc', base, /puls|bot/i.test(q.conteudo) ? 'Botão de campainha' : 'Campainha');
      else if (q.k === 'dados') { const t = /tv|antena|coax/i.test(q.conteudo) ? 'TV' : /telef/i.test(q.conteudo) ? 'TF' : 'RJ'; add('d' + t, base, { TV: 'Tomada de TV', TF: 'Tomada de telefone', RJ: 'Tomada de dados (RJ45)' }[t]); }
      else if (q.k === 'gas') add('g' + aparelhoGas(q), base, 'Ponto de gás (' + aparelhoGas(q) + ')');
      else if (q.k === 'ventilacao' && siglaDe(q) === 'EX') add('ex', base, 'Terminal de exaustão (chaminé)'); else add(q.k, base, q.k === 'ventilacao' ? 'Grelha de ventilação' : (SIMB[q.k] || SIMB.terminal)[1]); }
    return [...L.values()]; }

  /* ---------------- prancha (jsPDF) ---------------- */
  root.AsBuiltPrancha = { SIMB, TIPOS, simbNBR, legendaNBR, aparelhoGas };
})(typeof window !== 'undefined' ? window : globalThis);
