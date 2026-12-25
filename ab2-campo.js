/* As-built 2 · medição na obra (celular e tablet): a ordem de medir e o teclado de números.
   fila(): os itens na ordem de quem anda pelo apartamento: da porta de entrada para o cômodo mais perto, dele para o seguinte;
   dentro do cômodo, parede por parede em volta, sem pular de um lado para o outro. Metros, como o resto. */
(function (root) {
  'use strict';
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const distSeg = (p, a, b) => { const x = b[0] - a[0], y = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1))); return Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - y * t); };
  // DORMITÓRIO → Dormitório, COZ./ ÁR. SERV. → Coz./ Ár. Serv.
  const nomeBonito = t => String(t || '').toLowerCase().replace(/(^|[\s/(])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  // a parede, igual para os dois lados do traço: direção (0 a 180°) e distância da reta à origem
  function parede(p, u) { let a = Math.atan2(u[1], u[0]); if (a < 0) a += Math.PI; if (a > Math.PI - 1e-3) a -= Math.PI; return { a, o: -Math.sin(a) * p[0] + Math.cos(a) * p[1] }; }
  const mesmaParede = (p, q) => { if (!p || !q) return false; const d = Math.abs(p.a - q.a); return Math.min(d, Math.PI - d) < 0.05 && Math.abs((d > 1.5 ? -q.o : q.o) - p.o) < 0.15; };

  /* itens: [{id, geo: [[x,y]] ou [a,b], ponto: {dir}}]; o.cotas: as da arquitetura (dão o nome do cômodo); o.R: grade da planta
     (AB2Base.raster); o.segs: paredes [x0,y0,x1,y1]; o.entrada: [x,y] da porta. Devolve os mesmos itens, na ordem, cada um com
     com (chave do cômodo), comodo (nome, numerado quando repete), n, de (3 de 9 no cômodo) e par (a parede, ou null: de parede a parede). */
  function fila(itens, o) {
    const R = o.R, segs = o.segs || [], lab = q => { const c = R.cel(q[0], q[1]); return c < 0 ? -1 : R.lab[c]; };
    const lugar = (c, L) => { const { p1, p2 } = L(c), t = c.t || 0.5; return [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t]; };
    const ref = (o.cotas || []).filter(c => c.amb).map(c => ({ amb: c.amb, l: lab(lugar(c, o.linha)), a: c.a, b: c.b, q: lugar(c, o.linha) }));
    for (const r of ref) if (r.l < 0) { const v = ref.filter(x => x.l >= 0 && x.amb === r.amb).sort((x, y) => dist(x.q, r.q) - dist(y.q, r.q))[0]; if (v) r.l = v.l; }   // número em cima da parede
    const tapa = (a, b) => segs.some(s => { const f = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]), c = [s[0], s[1]], d = [s[2], s[3]]; return f(a, b, c) * f(a, b, d) < 0 && f(c, d, a) * f(c, d, b) < 0; });
    const comodo = q => { const l = lab(q), perto = ref.map(r => [distSeg(q, r.a, r.b), r]).sort((a, b) => a[0] - b[0]);
      const r = perto.find(x => l >= 0 && x[1].l === l) || perto.find(x => x[0] < 1.2 && [0.5, 0.2, 0.8].some(t => !tapa(q, [x[1].a[0] + (x[1].b[0] - x[1].a[0]) * t, x[1].a[1] + (x[1].b[1] - x[1].a[1]) * t])));   // atrás do vidro do box, por exemplo
      return r ? [r[1].l + '|' + r[1].amb, r[1].amb] : ['|', '']; };
    const C = new Map();
    for (const it of itens) { const g = it.geo, c = it.cota;
      if (g.length > 1) { const u = [g[1][0] - g[0][0], g[1][1] - g[0][1]], L = Math.hypot(u[0], u[1]) || 1, m = [(g[0][0] + g[1][0]) / 2, (g[0][1] + g[1][1]) / 2]; it.pos = c ? lugar(c, o.linha) : m;
        // trecho de parede: corre rente a uma parede paralela; de parede a parede: atravessa o cômodo
        it.par = segs.some(s => { const v = [s[2] - s[0], s[3] - s[1]], k = Math.hypot(v[0], v[1]); return k > 0.02 && Math.abs(v[0] * u[1] - v[1] * u[0]) < 0.03 * k * L && distSeg(m, [s[0], s[1]], [s[2], s[3]]) < 0.05; }) ? parede(m, u) : null; }
      else { const d = it.ponto && it.ponto.dir; it.pos = d ? [g[0][0] + d[0] * 0.15, g[0][1] + d[1] * 0.15] : g[0]; it.par = d ? parede(g[0], [-d[1], d[0]]) : null; }
      const [k, amb] = c && c.amb ? (r => r ? [r.l + '|' + r.amb, r.amb] : comodo(it.pos))(ref.find(r => r.a === c.a && r.b === c.b)) : comodo(it.pos);
      it.com = k; (C.get(k) || C.set(k, { k, amb, its: [] }).get(k)).its.push(it); }
    // os cômodos: da entrada para o mais perto, e assim por diante; os sem nome (corredor, área externa) por último
    const meio = l => [l.reduce((s, i) => s + i.pos[0], 0) / l.length, l.reduce((s, i) => s + i.pos[1], 0) / l.length], ordem = []; let aqui = o.entrada || (itens[0] && itens[0].pos) || [0, 0];
    const centro = k => { const q = ref.filter(r => r.l + '|' + r.amb === k); return q.length ? meio(q.map(r => ({ pos: r.q }))) : meio(C.get(k).its); };   // pelas cotas da arquitetura: a mesma ordem em todas as disciplinas
    const falta = new Set([...C.values()].map(c => Object.assign(c, { m: centro(c.k) })));
    // o primeiro é o cômodo da porta de entrada; depois, sem parede no meio (sala e cozinha juntas) conta 2 m a menos
    let ant = o.entrada ? comodo(o.entrada)[0] : ''; if (ant.split('|')[1]) aqui = centro(ant);
    while (falta.size) { const de = c => c.k === ant ? -9 : dist(aqui, c.m) - (c.k.split('|')[0] === ant.split('|')[0] ? 2 : 0), c = [...falta].sort((a, b) => (a.amb ? 0 : 1) - (b.amb ? 0 : 1) || de(a) - de(b))[0]; falta.delete(c); ordem.push(c); aqui = c.m; ant = c.k; }
    const amb = new Map(); for (const r of ref) { const s = amb.get(r.amb) || amb.set(r.amb, new Set()).get(r.amb); s.add(r.l + '|' + r.amb); }
    // número dos repetidos (Banho 1, Banho 2) de cima para baixo e da esquerda para a direita: a mesma regra de AB2Cotas.propor, para o número não trocar
    const num = c => { const s = amb.get(c.amb); if (!c.amb || !s || s.size < 2) return ''; return ' ' + ([...s].sort((a, b) => { const p = centro(a), q = centro(b); return Math.abs(p[1] - q[1]) > 0.5 ? q[1] - p[1] : p[0] - q[0]; }).indexOf(c.k) + 1); };
    const out = [];
    for (const c of ordem) { const nome = c.amb ? nomeBonito(c.amb) + num(c) : 'Fora dos cômodos', ps = [], ang = q => Math.atan2(q[1] - c.m[1], q[0] - c.m[0]);
      const soltos = c.its.filter(i => !i.par); for (const i of c.its) if (i.par) { const p = ps.find(x => mesmaParede(x.par, i.par) && dist(x.its[0].pos, i.pos) < 12); if (p) p.its.push(i); else ps.push({ par: i.par, its: [i] }); }
      // em volta do cômodo, no sentido do relógio, começando pela parede mais perto de quem chega
      for (const p of ps) p.g = -ang(meio(p.its)); const de = ordem[ordem.indexOf(c) - 1], ini = de ? de.m : o.entrada || c.m;
      ps.sort((a, b) => a.g - b.g); const k0 = ps.reduce((m, p, i) => dist(meio(p.its), ini) < dist(meio(ps[m].its), ini) ? i : m, 0), roda = ps.slice(k0).concat(ps.slice(0, k0));
      for (const p of roda) p.its.sort((a, b) => { const d = ang(b.pos) - ang(a.pos), w = d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d; return dist(a.geo[0], b.geo[0]) < 0.05 && a.ponto && b.ponto ? (a.ponto.h || 0) - (b.ponto.h || 0) : w; });   // na mesma prumada, de baixo para cima
      const l = soltos.concat(roda.flatMap(p => p.its)); l.forEach((i, n) => { i.comodo = nome; i.n = n + 1; i.de = l.length; out.push(i); }); }
    return out;
  }

  /* teclado de números: o texto depois da tecla (0-9, ',' ou 'x' para apagar). novo: o valor na tela é o já gravado, e o
     primeiro número começa outro */
  function tecla(t, k, novo) {
    if (k === 'x') return t.slice(0, -1); if (novo) t = '';
    if (k === ',') return t.includes(',') ? t : (t || '0') + ','; if (/,\d$/.test(t) && +t.replace(',', '.') >= 20) return t;   // em cm basta uma casa; em metros (2,47) cabem as duas
    if (/,\d\d$/.test(t) || /^\d{4}$/.test(t)) return t; return t === '0' ? k : t + k;
  }

  root.AB2Campo = { fila, tecla, parede, mesmaParede, nomeBonito };
})(typeof window !== 'undefined' ? window : globalThis);
