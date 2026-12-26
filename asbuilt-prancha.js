/* As-built · símbolos dos pontos (NBR 5444 na elétrica) e a legenda deles, usados pelo As-built 2 (ab2-disc.js)
   na tela e na prancha em PDF (jsPDF). Alturas em centímetros. */
(function (root) {
  'use strict';
  const SIMB = {
    tomada: ['T', 'Tomada'], 'tomada-piso': ['TP', 'Tomada de piso'], interruptor: ['S', 'Interruptor'], misto: ['TS', 'Tomada + interruptor'],
    campainha: ['C', 'Campainha / pulsador'], forca: ['F', 'Ponto de força'], interfone: ['IF', 'Interfone'], dados: ['D', 'Dados / telecom'],
    exaustor: ['E', 'Exaustor'], luz: ['L', 'Ponto de luz (teto)'], 'luz-parede': ['L', 'Ponto de luz na parede'], caixa: ['CX', 'Caixa'], passagem: ['CP', 'Caixa de passagem'], 'caixa-piso': ['P', 'Caixa de piso'],
    qd: ['QD', 'Quadro de distribuição'],
    // hidráulica
    agua: ['AF', 'Água fria'], 'agua-quente': ['AQ', 'Água quente'], esgoto: ['ES', 'Esgoto'], 'esgoto-piso': ['ES', 'Esgoto da bacia'], ralo: ['RA', 'Ralo'], 'caixa-sifonada': ['CS', 'Caixa sifonada'],
    registro: ['RG', 'Registro / válvula'], hidrometro: ['HD', 'Hidrômetro'], dreno: ['DR', 'Dreno (ar-condicionado)'], coluna: ['CO', 'Coluna'],
    // gás
    gas: ['G', 'Ponto de gás'], 'registro-gas': ['RG', 'Registro de gás'], medidor: ['MD', 'Medidor de gás'], regulador: ['RE', 'Regulador'], ventilacao: ['V', 'Ventilação'],
    terminal: ['?', 'Terminal'], novo: ['+', 'Ponto adicionado']
  };
  // tipos de cada disciplina (para o "+ Ponto" e a revisão dos tipos)
  const TIPOS = { eletrica: ['tomada', 'tomada-piso', 'interruptor', 'misto', 'campainha', 'forca', 'interfone', 'dados', 'exaustor', 'luz', 'luz-parede', 'caixa', 'passagem', 'caixa-piso', 'qd'],
    hidraulica: ['agua', 'agua-quente', 'esgoto', 'ralo', 'caixa-sifonada', 'registro', 'hidrometro', 'dreno'], gas: ['gas', 'registro-gas', 'medidor', 'regulador', 'ventilacao'] };
  // ponto de gás: o aparelho pela altura (o IFC só diz 'ponto de gás'): alto é o aquecedor, baixo é o fogão
  const aparelhoGas = p => p.h != null && p.h >= 100 ? 'aquecedor' : 'fogão';
  const classeAlt = h => h == null || h <= 45 ? 0 : h <= 160 ? 1 : 2;
  const NOME_ALT = ['baixa (até 45 cm)', 'média (46 a 160 cm)', 'alta (acima de 160 cm)'];
  // o que há na caixa, na ordem do projeto: 1 = tomada de 10 A, 2 = de 20 A ("2 Tomadas 2P+T 20A" → [2, 2]; "1 Tom. 10A + 1 Tom. 20A" → [1, 2])
  function tomadas(t) { const o = []; for (const q of String(t || '').split('+ ')) { if (!/\btom(ada|\.)/i.test(q)) continue; const n = Math.min(4, +(q.match(/(\d+)\s*tom/i) || [0, 1])[1] || 1); for (let i = 0; i < n; i++) o.push(/20\s*A\b/i.test(q) ? 2 : 1); } return o.length ? o : [1]; }
  function teclas(t) { t = String(t || '').toLowerCase(); if (/intermedi/.test(t)) return 'i'; if (/paralel/.test(t)) return 'p'; const m = t.match(/(\d)\s*(teclas?|se[cç])/); return m && +m[1] > 1 ? m[1] : '1'; }
  const saidaDados = t => /tv|antena|coax/i.test(t) ? 'TV' : /telef/i.test(t) ? 'TF' : 'RJ';
  const NOME_TECLA = { 1: 'Interruptor simples', 2: 'Interruptor de 2 teclas', 3: 'Interruptor de 3 teclas', p: 'Interruptor paralelo', i: 'Interruptor intermediário' };
  const NO_CENTRO = new Set(['luz', 'exaustor', 'caixa-piso', 'tomada-piso', 'ralo', 'caixa-sifonada', 'coluna', 'esgoto-piso']);
  /* símbolo do ponto, pela legenda do projeto elétrico da obra (NBR 5444): um risquinho saindo da face da parede e os símbolos em fila,
     cada um diferente pela forma, sem letra miúda. d: para dentro do cômodo; k: tamanho (1 = a tomada com 2,4 mm); "a" entra no cômodo e
     "b" corre ao longo da parede. Devolve onde a fila acaba (em a). Os do meio do cômodo ficam centrados no ponto (devolve 0) */
  function simbNBR(pdf, p, x, y, d, k, cor) {
    k = k || 1; const ux = d[0], uy = -d[1], vx = -uy, vy = ux;          // no papel o y desce
    const Pt = (a, b) => [x + ux * a * k + vx * b * k, y + uy * a * k + vy * b * k];
    const linha = (a1, b1, a2, b2) => { const A = Pt(a1, b1), B = Pt(a2, b2); pdf.line(A[0], A[1], B[0], B[1]); };
    const poli = (pts, st, aberto) => { const q = pts.map(t => Pt(t[0], t[1])); pdf.lines(q.slice(1).map((t, i) => [t[0] - q[i][0], t[1] - q[i][1]]), q[0][0], q[0][1], [1, 1], st, !aberto); };
    const circ = (a, b, r, st) => { const c = Pt(a, b); pdf.circle(c[0], c[1], r * k, st); };
    const oco = f => { pdf.setFillColor(255, 255, 255); f(); pdf.setFillColor(...cor); };
    const txt = (t, a, b) => { const c = Pt(a, b), h = 2.5 * Math.max(k, 1); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(h / 0.247); pdf.text(t, c[0], c[1] + h * 0.5, { align: 'center' }); };   // letra: nunca menos de 2,5 mm no papel
    const arco = (a, r, st) => { const q = []; for (let i = 0; i <= 12; i++) { const t = Math.PI * i / 12; q.push([a + Math.sin(t) * r, Math.cos(t) * r]); } poli(q, st); };
    pdf.setDrawColor(...cor); pdf.setFillColor(...cor); pdf.setTextColor(...cor); pdf.setLineWidth(0.22 * k);
    const cls = classeAlt(p.h); let a = 0; const haste = () => { linha(a, 0, a + 0.9, 0); a += 0.9; };
    const tri = a0 => { const q = [[a0, -1.2], [a0 + 2.3, 0], [a0, 1.2]]; oco(() => poli(q, 'FD')); if (cls === 2) poli(q, 'FD'); if (cls === 1) poli([[a0, 0], [a0 + 2.3, 0], [a0, 1.2]], 'FD'); };
    switch (p.k) {
      case 'luz': { const c = String(p.circ || '').split(/[ /,]/)[0]; oco(() => circ(0, 0, 2.2, 'FD')); if (c) return txt(c, 0, 0), 0; pdf.line(x - 2.2 * k, y, x + 2.2 * k, y); pdf.line(x, y, x, y + 2.2 * k); return 0; }
      case 'exaustor': oco(() => circ(0, 0, 1.9, 'FD')); linha(-1.3, -1.3, 1.3, 1.3); linha(-1.3, 1.3, 1.3, -1.3); return 0;
      case 'caixa-piso': oco(() => poli([[-1.4, -1.4], [1.4, -1.4], [1.4, 1.4], [-1.4, 1.4]], 'FD')); poli([[-0.7, -0.7], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]], 'FD'); return 0;
      case 'tomada-piso': oco(() => poli([[-1.7, -1.7], [1.7, -1.7], [1.7, 1.7], [-1.7, 1.7]], 'FD')); poli([[-1, -1], [1.1, 0], [-1, 1]], /20\s*A/i.test(p.conteudo) ? 'FD' : 'S'); return 0;
      case 'ralo': oco(() => circ(0, 0, 1.2, 'FD')); circ(0, 0, 0.4, 'F'); return 0;
      case 'caixa-sifonada': oco(() => poli([[-1.6, -1.6], [1.6, -1.6], [1.6, 1.6], [-1.6, 1.6]], 'FD')); circ(0, 0, 1, 'S'); return 0;
      case 'esgoto-piso': oco(() => circ(0, 0, 1.4, 'FD')); circ(0, 0, 0.6, 'S'); return 0;
      case 'coluna': oco(() => circ(0, 0, 1.8, 'FD')); circ(0, 0, 1.1, 'FD'); return 0;
      case 'qd': oco(() => poli([[0, -3.2], [2, -3.2], [2, 3.2], [0, 3.2]], 'FD')); poli([[0, -3.2], [2, 3.2], [0, 3.2]], 'FD'); return 2;
    }
    if (p.k === 'tomada' || p.k === 'misto') { for (const t of tomadas(p.conteudo)) { haste(); if (t === 2) { oco(() => circ(a + 1.45, 0, 1.45, 'FD')); tri(a + 0.7); a += 2.9; } else { tri(a); a += 2.3; } } if (p.k === 'tomada') return a; }
    haste();
    switch (p.k) {
      case 'misto': case 'interruptor': { const t = teclas(p.conteudo), c = a + 1.2; if (t === 'p') circ(c, 0, 1.2, 'FD'); else oco(() => circ(c, 0, 1.2, 'FD'));
        if (t === '2') linha(a, 0, a + 2.4, 0); if (t === '3') { linha(c, 0, a, 0); linha(c, 0, c + 0.6, 1.04); linha(c, 0, c + 0.6, -1.04); } if (t === 'i') { linha(c - 0.85, -0.85, c + 0.85, 0.85); linha(c - 0.85, 0.85, c + 0.85, -0.85); } return a + 2.4; }
      case 'forca': oco(() => circ(a + 1.3, 0, 1.3, 'FD')); if (cls === 2) circ(a + 1.3, 0, 1.3, 'F'); linha(a + 0.2, -0.65, a + 2.4, -0.65); linha(a + 0.2, 0.65, a + 2.4, 0.65); linha(a + 2.6, 0, a + 3, 0); linha(a + 3, -0.9, a + 3, 0.9); return a + 3;
      case 'campainha': if (/puls|bot/i.test(p.conteudo)) { oco(() => circ(a + 1.2, 0, 1.2, 'FD')); circ(a + 1.2, 0, 0.5, 'F'); return a + 2.4; } oco(() => poli([[a, -1.2], [a + 2.4, -1.2], [a + 2.4, 1.2], [a, 1.2]], 'FD')); linha(a + 2.4, 1.2, a + 3, 1.9); circ(a + 3, 1.9, 0.5, 'F'); return a + 3;
      case 'interfone': poli([[a, -0.45], [a + 0.7, -0.45], [a + 0.7, 0.45], [a, 0.45]], 'FD'); poli([[a, -1.6], [a + 0.7, -1.6], [a + 0.7, 1.6], [a, 1.6]], 'FD'); for (const b of [-1, 1]) poli([[a + 0.7, b * 0.7], [a + 1.9, b * 0.7], [a + 1.9, b * 1.6], [a + 0.7, b * 1.6]], 'FD'); return a + 1.9;   // o monofone do interfone
      case 'dados': oco(() => poli([[a, 0], [a + 2.4, -1.4], [a + 2.4, 1.4]], 'FD')); linha(a + 3, -1.4, a + 3, 1.4); if (saidaDados(p.conteudo) === 'TV') linha(a + 1.6, -0.9, a + 1.6, 0.9); return a + 3;
      case 'luz-parede': arco(a, 1.6, 'FD'); return a + 1.6;
      case 'caixa': oco(() => poli([[a, -1.2], [a + 2.4, -1.2], [a + 2.4, 1.2], [a, 1.2]], 'FD')); linha(a, 1.2, a + 2.4, -1.2); return a + 2.4;
      case 'passagem': oco(() => poli([[a, -1.2], [a + 2.4, -1.2], [a + 2.4, 1.2], [a, 1.2]], 'FD')); linha(a, -1.2, a + 2.4, 1.2); linha(a, 1.2, a + 2.4, -1.2); return a + 2.4;
      // gás: não há símbolo normalizado (a NBR 15526 não traz legenda gráfica); a convenção usual de projeto, a de fluxograma de tubulação
      case 'gas': circ(a + 1.3, 0, 1.3, 'FD'); return a + 2.6;                                                                               // ponto de utilização: bolinha cheia
      case 'registro-gas': oco(() => poli([[a, -1.2], [a, 1.2], [a + 2.6, -1.2], [a + 2.6, 1.2]], 'FD')); return a + 2.6;                    // válvula: dois triângulos pela ponta
      case 'regulador': oco(() => poli([[a, -1.2], [a, 1.2], [a + 2.6, -1.2], [a + 2.6, 1.2]], 'FD')); linha(a + 1.3, 0, a + 1.3, -1.6); linha(a + 0.4, -1.6, a + 2.2, -1.6); return a + 2.6;   // válvula com diafragma
      case 'medidor': oco(() => poli([[a, -2], [a + 4, -2], [a + 4, 2], [a, 2]], 'FD')); txt('M', a + 2, 0); return a + 4;
      case 'ventilacao': if (!/exaust/i.test(p.conteudo || '')) { oco(() => poli([[a, -1.7], [a + 1.8, -1.7], [a + 1.8, 1.7], [a, 1.7]], 'FD')); for (const b of [-0.85, 0, 0.85]) linha(a, b, a + 1.8, b); return a + 1.8; }   // grelha: as aletas
        oco(() => circ(a + 1.4, 0, 1.4, 'FD')); linha(a + 0.5, 0, a + 2.9, 0); poli([[a + 2.1, -0.6], [a + 3.3, 0], [a + 2.1, 0.6]], 'FD'); return a + 3.3;   // chaminé: a seta para fora
      // hidráulica: a cor diz o sistema; água entra (bolinha cheia), esgoto sai (anel), registro é a válvula
      case 'registro': if (/monocomando/i.test(p.conteudo)) { oco(() => circ(a + 1.7, 0, 1.7, 'FD')); circ(a + 1.7, 0, 0.6, 'F'); linha(a + 1.7, 0, a + 4.3, 0); return a + 4.3; }   // o volante com a alavanca
        oco(() => poli([[a, -1.2], [a, 1.2], [a + 2.6, -1.2], [a + 2.6, 1.2]], 'FD')); return a + 2.6;
      case 'agua': case 'agua-quente': circ(a + 1, 0, 1, 'FD'); return a + 2;
      case 'esgoto': case 'dreno': oco(() => circ(a + 1.1, 0, 1.1, 'FD')); circ(a + 1.1, 0, 0.45, 'S'); return a + 2.2;
      default: { const t = (SIMB[p.k] || SIMB.terminal)[0], r = t.length > 1 ? 2.6 : 1.9; oco(() => circ(a + r, 0, r, 'FD')); txt(t, a + r, 0); return a + 2 * r; }
    }
  }
  // itens da legenda, pelo que aparece na prancha
  const NOME_HID = { agua: 'Ponto de água', 'agua-quente': 'Ponto de água', esgoto: 'Ponto de esgoto', registro: 'Registro', coluna: 'Coluna' };
  function legendaNBR(pontos) { const L = new Map(); const add = (ch, p, t) => { if (!L.has(ch)) L.set(ch, { p, t }); };
    for (const q of pontos) { const c = classeAlt(q.h), base = { k: q.k, conteudo: q.conteudo, h: q.h, circ: '', s: q.s }, tom = t => add('t' + t + c, Object.assign({}, base, { k: 'tomada', conteudo: 'Tomada ' + (t === 2 ? '20A' : '10A') }), 'Tomada de ' + (t === 2 ? '20 A ' : '10 A ') + NOME_ALT[c]);
      if (q.k === 'tomada') tomadas(q.conteudo).forEach(tom);
      else if (q.k === 'misto') { tomadas(q.conteudo).forEach(tom); const t = teclas(q.conteudo); add('s' + t, Object.assign({}, base, { k: 'interruptor' }), NOME_TECLA[t]); }
      else if (q.k === 'forca') add('f' + c, base, 'Ponto de força, saída de fio');
      else if (q.k === 'interruptor') { const t = teclas(q.conteudo); add('s' + t, base, NOME_TECLA[t]); }
      else if (q.k === 'campainha') add(/puls|bot/i.test(q.conteudo) ? 'cp' : 'cc', base, /puls|bot/i.test(q.conteudo) ? 'Botão de campainha' : 'Campainha');
      else if (q.k === 'dados') { const t = saidaDados(q.conteudo); add('d' + t, base, { TV: 'Tomada de TV', TF: 'Tomada de telefone', RJ: 'Dados (RJ45)' }[t]); }
      else if (q.k === 'gas') add('g', base, 'Ponto de gás');
      else if (q.k === 'ventilacao') { const e = /exaust/i.test(q.conteudo || ''), fo = /forro/i.test(q.nome + q.conteudo); add('v' + e + fo, base, e ? 'Terminal de exaustão' : 'Grelha de ventilação' + (fo ? ' no forro' : '')); }
      else if (q.k === 'esgoto' && q.s === 'gordura') add('eg', base, 'Esgoto da pia de cozinha (gordura)');
      else if (q.s && NOME_HID[q.k]) add(NOME_HID[q.k], Object.assign(base, { s: null }), NOME_HID[q.k]);   // a cor do sistema já está na linha do tubo
      else if (q.k === 'registro' && /monocomando/i.test(q.conteudo)) add('rm', base, 'Monocomando do chuveiro');
      else add(q.k + (q.s || ''), Object.assign(base, q.k === 'luz' && q.circ ? { circ: '1' } : {}), q.k === 'luz' ? 'Ponto de luz no teto' + (q.circ ? ', com o circuito' : '') : (SIMB[q.k] || SIMB.terminal)[1]); }
    const ord = Object.keys(SIMB); return [...L.values()].sort((a, b) => ord.indexOf(a.p.k) - ord.indexOf(b.p.k) || a.t.slice(0, 14).localeCompare(b.t.slice(0, 14)) || classeAlt(a.p.h) - classeAlt(b.p.h)); }

  /* ---------------- prancha (jsPDF) ---------------- */
  root.AsBuiltPrancha = { SIMB, TIPOS, simbNBR, legendaNBR, aparelhoGas, NO_CENTRO };
})(typeof window !== 'undefined' ? window : globalThis);
