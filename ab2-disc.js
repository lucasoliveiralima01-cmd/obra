/* As-built 2 · disciplinas (elétrica, gás, hidráulica) sobre a base do tipo.
   Os pontos vêm do IFC de cada disciplina (AsBuiltExtrator.lerDisciplina), no pavimento de referência do tipo (o 1º dele).
   O IFC está nas coordenadas do projeto; a base é o DXF. O encaixe sai dos pilares: os do DXF (camada de pilar) casados
   com os do IFC da estrutura (ou da arquitetura) cortados no mesmo pavimento (DXFLeitor.alinhar).
   Cada ponto guarda a altura (cm, centro da caixa) e o lado da parede para onde o símbolo abre. Na obra mede-se do CONTRAPISO
   (o apartamento é entregue sem revestimento): hp é a altura como está no projeto e h a mesma no contrapiso, a que se usa em tudo.
   Em campo, como nas cotas, o desenho fica onde está e só o número (a altura) muda. */
(function (root) {
  'use strict';
  const r3 = v => Math.round(v * 1000) / 1000;
  const NOMES = { eletrica: 'Elétrica', hidraulica: 'Hidráulica', gas: 'Gás', clima: 'Climatização' };
  /* climatização: as peças vêm como "Família:Tipo" do Revit (IfcBuildingElementProxy, IfcFlowTerminal, IfcFlowController);
     tubulação, conexões, furações de viga, suportes e filtros ficam de fora */
  const CLIMA = [[/caixa polar/i, 'caixa-polar'], [/evaporadora/i, 'evaporadora'], [/condensadora/i, 'condensadora'], [/espera para dreno/i, 'dreno'],
    [/silent|ventilador/i, 'ventilador'], [/grelha|ventidec/i, 'grelha'], [/veneziana/i, 'veneziana'], [/al[cç]ap[aã]o/i, 'alcapao']];
  const SIMB_CLIMA = { evaporadora: ['EV', 'Evaporadora'], condensadora: ['CD', 'Unidade condensadora'], 'caixa-polar': ['PL', 'Caixa polar da evaporadora'],
    dreno: ['DR', 'Espera para dreno'], ventilador: ['VT', 'Exaustor / ventilador'], grelha: ['GR', 'Grelha / difusor'], veneziana: ['VZ', 'Veneziana'], alcapao: ['AL', 'Alçapão'] };
  if (root.AsBuiltPrancha) { Object.assign(root.AsBuiltPrancha.SIMB, SIMB_CLIMA); root.AsBuiltPrancha.TIPOS.clima = Object.keys(SIMB_CLIMA); }
  // peças de climatização do pavimento num (L = pavimentos do IFC, AsBuiltExtrator.niveis): pela cota da base de cada peça
  function climaDoNivel(dis, L, num) {
    const o = dis.origin, i = L.findIndex(l => l.num === num); if (i < 0) return null;
    const z0 = L[i].elev - 0.15, z1 = L[i + 1] ? L[i + 1].elev - 0.15 : Infinity, pontos = [];
    for (const e of dis.elements) { if (!e.bb) continue; const z = e.bb[2] + o[2], c = CLIMA.find(x => x[0].test(e.name || '')); if (!c || z < z0 || z >= z1) continue;
      const nome = String(e.name).replace(/:\d+$/, ''), [fam, tipo] = nome.split(':');
      pontos.push({ id: e.gid, k: c[1], x: (e.bb[0] + e.bb[3]) / 2 + o[0], y: (e.bb[1] + e.bb[4]) / 2 + o[1], z0: z, z1: e.bb[5] + o[2], L: r3(Math.max(e.bb[3] - e.bb[0], e.bb[4] - e.bb[1])), P: r3(Math.min(e.bb[3] - e.bb[0], e.bb[4] - e.bb[1])),
        nome: SIMB_CLIMA[c[1]][1], conteudo: (fam.replace(/^B2P-/, '') + (tipo ? ' · ' + tipo : '')).trim(), circ: [] }); }
    return { nivel: { nome: L[i].nome, elev: L[i].elev }, pontos };
  }

  // centro dos pilares que cruzam a altura z (IFC lido com bb; coordenadas absolutas)
  function pilaresIfc(ifc, z) {
    const o = ifc.origin;
    return ifc.elements.filter(e => /^IFCCOLUMN/.test(e.type) && e.bb && e.bb[2] + o[2] <= z && e.bb[5] + o[2] >= z)
      .map(e => ({ x: (e.bb[0] + e.bb[3]) / 2 + o[0], y: (e.bb[1] + e.bb[4]) / 2 + o[1] }));
  }
  // pilares da base (polígonos fechados da categoria pilar)
  const pilaresBase = base => base.linhas.filter(l => l.cat === 'pilar' && l.fechado).map(l => { const xs = l.pts.map(p => p[0]), ys = l.pts.map(p => p[1]);
    return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }; });
  // M leva a base ao IFC ([a,b,c,d,e,f]: x' = a x + c y + e); a inversa leva o IFC à base
  function inversa(M) { const [a, b, c, d, e, f] = M, det = a * d - b * c; return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det]; }
  const aplicar = (M, x, y) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]];

  /* encaixe: niv = pavimento do IFC de referência ({elev}); devolve {M (IFC → base), ok, total} ou null.
     Exige quase todos os pilares do DXF em cima de um do IFC (o mesmo critério do painel antigo). */
  function encaixar(base, ifc, niv, D) {
    const pd = pilaresBase(base), pi = pilaresIfc(ifc, niv.elev + 1.0), a = D.alinhar(pd, pi);
    if (!a || a.escala !== 1 || a.ok < Math.max(3, 0.8 * a.total)) return a ? { erro: 'só ' + a.ok + ' de ' + a.total + ' pilares do DXF caíram sobre os do IFC', pilares: [pd.length, pi.length] } : { erro: 'pilares insuficientes (DXF ' + pd.length + ', IFC ' + pi.length + ')' };
    return { M: inversa(a.M).map(v => Math.round(v * 1e9) / 1e9), ok: a.ok, total: a.total, espelho: a.espelho };
  }

  /* pilares de cada pavimento que diferem dos do pavimento de referência (o da planta), na base: { '2': [{ de, para }] }, caixas
     [x0,y0,x1,y1]; de null: só existe lá; para null: não existe lá. niveis: AsBuiltExtrator.niveis; pavimento sem nível no arquivo (só os
     citados no meio e até 4 acima do último): a altura sai dos vizinhos. shortcut: a caixa do pilar; pilar girado que mude de tamanho sairia reto */
  function pilaresPorPav(ifc, niveis, ref, M, base) {
    const N = niveis.filter(n => /^\d+$/.test(n.num)).map(n => [+n.num, n.elev]).sort((a, b) => a[0] - b[0]), R = N.find(n => n[0] === +ref); if (!R) return {};
    const o = ifc.origin, em = z => ifc.elements.filter(e => /^IFCCOLUMN/.test(e.type) && e.bb && e.bb[2] + o[2] <= z + 1 && e.bb[5] + o[2] >= z + 1).map(e => { const a = aplicar(M, e.bb[0] + o[0], e.bb[1] + o[1]), b = aplicar(M, e.bb[3] + o[0], e.bb[4] + o[1]);
      return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])].map(r3); }).filter(q => q[2] > base.bb[0] && q[0] < base.bb[2] && q[3] > base.bb[1] && q[1] < base.bb[3]);
    const alt = p => { const i = N.findIndex(n => n[0] >= p); if (i >= 0 && N[i][0] === p) return N[i][1]; const [a, b] = i > 0 ? [N[i - 1], N[i]] : [N[N.length - 2], N[N.length - 1]]; return a && b ? a[1] + (b[1] - a[1]) * (p - a[0]) / (b[0] - a[0]) : null; };
    const refs = em(R[1]), out = {}, sobre = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 0.02 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 0.02;
    for (let p = N[0][0]; p <= N[N.length - 1][0] + 4; p++) { const z = p === R[0] ? null : alt(p), ps = z == null ? [] : em(z); if (!ps.length) continue; const l = [];
      for (const q of ps) { const r = refs.find(r => sobre(r, q)); if (!r) l.push({ de: null, para: q }); else if (r.some((v, i) => Math.abs(v - q[i]) > 0.01)) l.push({ de: r, para: q }); }
      for (const r of refs) if (!ps.some(q => sobre(r, q))) l.push({ de: r, para: null });
      if (l.length) out[p] = l; }
    return out;
  }

  // para que lado da parede o ponto abre: a normal da parede mais perto que aponta para um cômodo (grade da base)
  function sentido(R, segs, x, y) {
    let best = null, bd = 0.35;
    for (const s of segs) { const dx = s[2] - s[0], dy = s[3] - s[1], L2 = dx * dx + dy * dy; if (L2 < 1e-6) continue; const t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (y - s[1]) * dy) / L2));
      const d = Math.hypot(x - s[0] - dx * t, y - s[1] - dy * t); if (d < bd) { bd = d; const L = Math.sqrt(L2); best = [-dy / L, dx / L]; } }
    if (!best) return null;
    const livre = (u, r) => { const c = R.cel(x + u[0] * r, y + u[1] * r); if (c < 0) return false; const l = R.lab[c]; return l >= 0 && !R.regs[l].fora; };
    for (const r of [0.2, 0.35, 0.5]) { const a = livre(best, r), b = livre([-best[0], -best[1]], r); if (a !== b) return a ? best.map(r3) : [-best[0], -best[1]].map(r3); }
    return best.map(r3);
  }

  /* pontos de um pavimento (resultado de lerDisciplina .por.get(num)) na base: x, y (m), h (cm), dir, final */
  const segsParede = base => base.linhas.filter(l => l.cat === 'parede' || l.cat === 'pilar').flatMap(l => l.pts.slice(1).map((q, i) => [l.pts[i][0], l.pts[i][1], q[0], q[1]]));
  const aoContorno = (x, y, P) => Math.min(...P.map((a, i) => { const b = P[(i + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1e-12))); return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t); }));
  function importar(r, M, base, R, finais, dentro) {
    const segs = segsParede(base);
    const elev = r.nivel.elev, sem = k => ['luz', 'exaustor', 'caixa-piso', 'tomada-piso', 'ralo', 'caixa-sifonada', 'condensadora', 'ventilador', 'alcapao'].includes(k);
    // de que final é o ponto: o do quadro (rede da elétrica), senão o contorno onde fica o lado para onde ele abre
    // (na parede de divisa, que entra nos dois contornos, vale o cômodo)
    // fora de todos os contornos (condensadora na laje técnica, por exemplo): o final mais perto, até 2,5 m
    const perto = (x, y) => { let best = null, bd = 2.5; for (const f of finais) { const d = aoContorno(x, y, f.poly); if (d < bd) { bd = d; best = f; } } return best; };
    const out = r.pontos.map(p => { let [x, y] = aplicar(M, p.x, p.y); const dir = sentido(R, segs, x, y) || [0, 1];
      if (p.k === 'evaporadora' && p.P) { x -= dir[0] * p.P / 2; y -= dir[1] * p.P / 2; }   // o aparelho encosta na parede: o ponto vai do centro para a face
      const fin = (a, b) => finais.find(f => f.poly.length && dentro(a, b, f.poly));
      const f = finais.find(f => f.final === p.apto) || fin(x + dir[0] * 0.3, y + dir[1] * 0.3) || fin(x, y) || perto(x, y);
      return { id: p.id, k: p.k, x: r3(x), y: r3(y), h: sem(p.k) || p.z0 == null ? null : Math.round(((p.k === 'evaporadora' ? p.z0 : (p.z0 + p.z1) / 2) - elev) * 100), L: p.L, nome: p.nome || '', conteudo: p.conteudo || '',
        circ: (p.circ || []).filter(c => c && !/não nomeado/.test(c)).join(', '), final: f ? f.final : null, dir }; });
    // caixa polar e dreno ficam dentro da parede, atrás da evaporadora: abrem para o lado dela e são do mesmo apartamento
    const evs = out.filter(q => q.k === 'evaporadora');
    for (const q of out) if (q.k === 'caixa-polar' || q.k === 'dreno') { let ev = null, bd = 1.2; for (const e of evs) { const d = Math.hypot(e.x - q.x, e.y - q.y); if (d < bd) { bd = d; ev = e; } } if (ev) { q.dir = ev.dir; q.final = ev.final; } }
    return out;
  }

  /* edições de um apartamento sobre os pontos do projeto (modo restrito): ed = {mov: {id: [x, y]}, apag: {id: 1}, novos: [ponto]}.
     O ponto do projeto não muda: o movido leva a posição nova (e a original em x0, y0), o apagado sai, o novo entra. */
  function aplicarEdicoes(pontos, ed) {
    if (!ed) return pontos; const mov = ed.mov || {}, apag = ed.apag || {};
    return pontos.filter(p => !apag[p.id]).map(p => mov[p.id] ? Object.assign({}, p, { x: mov[p.id][0], y: mov[p.id][1], x0: p.x, y0: p.y, movido: true }) : p)
      .concat((ed.novos || []).map(p => Object.assign({}, p, { novo: true })));
  }
  // sentido ao longo da parede: à direita de quem olha para ela (o ponto abre para dir)
  const aoLongo = dir => [-dir[1], dir[0]];
  // deslocamento (m, com sinal, ao longo da parede) do ponto movido em relação ao projeto
  const deslocamento = p => p.movido ? r3((p.x - p.x0) * aoLongo(p.dir)[0] + (p.y - p.y0) * aoLongo(p.dir)[1]) : 0;
  // ponto novo encostado na face da parede mais perto do toque (até 60 cm): posição na face e o lado para onde abre
  function naParede(segs, R, x, y, tol) {
    let best = null, bd = tol || 0.6;
    for (const s of segs) { const dx = s[2] - s[0], dy = s[3] - s[1], L2 = dx * dx + dy * dy; if (L2 < 1e-6) continue; const t = Math.max(0, Math.min(1, ((x - s[0]) * dx + (y - s[1]) * dy) / L2));
      const q = [s[0] + dx * t, s[1] + dy * t], d = Math.hypot(x - q[0], y - q[1]); if (d < bd) { bd = d; best = q; } }
    if (!best) return null; const dir = sentido(R, segs, best[0], best[1]) || [0, 1];
    return { x: r3(best[0]), y: r3(best[1]), dir };
  }
  /* de onde cada projeto conta a altura e o que somar para chegar ao contrapiso. esp: espessuras (cm) do contrapiso e do
     revestimento; as da arquitetura desta obra: laje 19,08, contrapiso 19,14, piso cerâmico 19,15 */
  const PISOS = { acab: 'piso acabado', contra: 'contrapiso', laje: 'laje' }, ESP = { contra: 6, acab: 1 };
  /* as caixas 4x2 da elétrica vêm no IFC todas com a mesma folga abaixo da altura escrita no projeto (27, 67, 107 = 30, 70, 110):
     se a maioria tem o mesmo resto, a folga é essa, e a altura volta à escrita (múltiplo de 5); o que não casa fica como está */
  function semFolga(hs) {
    const c = new Map(); for (const h of hs) if (h != null) { const r = ((h % 10) + 10) % 10; c.set(r, (c.get(r) || 0) + 1); }
    const [r, n] = [...c].sort((a, b) => b[1] - a[1])[0] || [0, 0], f = r > 5 ? 10 - r : -r, tot = [...c.values()].reduce((a, b) => a + b, 0);
    if (!f || Math.abs(f) > 4 || n < 0.6 * tot) return hs;
    return hs.map(h => { if (h == null) return h; const m = Math.round((h + f) / 5) * 5; return Math.abs(h + f - m) <= 1 ? m : h; });
  }
  function acertarAlturas(t) {
    t.esp = Object.assign({}, ESP, t.esp);
    for (const [k, d] of Object.entries(t.disc || {})) {
      d.piso = d.piso || 'acab';
      if (d.pontos.some(p => p.hp === undefined)) { const hs = d.pontos.map(p => p.h); (k === 'eletrica' ? semFolga(hs) : hs).forEach((h, i) => { d.pontos[i].hp = h; }); }   // acabou de vir do IFC
      const s = d.piso === 'laje' ? -t.esp.contra : d.piso === 'contra' ? 0 : t.esp.acab; for (const p of d.pontos) p.h = p.hp == null ? null : p.hp + s; }
  }
  /* gás: medidor, registro e regulador ficam no armário do corredor, junto da parede de outro apartamento (o medidor do 401 saía no
     403). Só entram os finais que têm ponto de gás, e cada peça vai para um deles, a mais perto primeiro (confere com o caminho dos
     tubos no IFC desta obra). Pode rodar quantas vezes for: o resultado é o mesmo. */
  function acertarGas(t) {
    const ps = t.disc && t.disc.gas ? t.disc.gas.pontos : [], com = (t.finais || []).filter(f => f.poly.length && ps.some(p => p.k === 'gas' && p.final === f.final)); if (!com.length) return;
    for (const k of ['medidor', 'registro-gas', 'regulador']) { const falta = new Set(ps.filter(p => p.k === k)), pares = [...falta].flatMap(p => com.map(f => [aoContorno(p.x, p.y, f.poly), p, f])).sort((a, b) => a[0] - b[0]);
      for (let livres = new Set(com); falta.size;) { const par = pares.find(([, p, f]) => falta.has(p) && livres.has(f)); if (!par) { livres = new Set(com); continue; } par[1].final = par[2].final; falta.delete(par[1]); livres.delete(par[2]); } }
  }
  // altura do ponto no apartamento: a medida (uni.alturas[id]) ou a de projeto
  function altura(p, uni) { const m = uni && uni.alturas ? uni.alturas[p.id] : undefined, real = m == null || m === '' ? null : +m;
    return { proj: p.h, real, mudou: real != null && p.h != null && Math.abs(real - p.h) >= 0.5 }; }

  /* desenho dos pontos (API do jsPDF, mm): símbolo NBR 5444 e a altura ao lado; em vermelho o que mudou.
     AP = AsBuiltPrancha (simbNBR). kk: tamanho do símbolo (1 = o da norma em 1:50); cor0: cor da camada na tela
     (lá, medido e igual = verde); selId: o ponto escolhido (laranja). */
  /* símbolo de um ponto de parede, como no projeto elétrico: um risquinho saindo da parede e o símbolo depois dele.
     Tomada: triângulo com a base para a parede e a ponta para dentro do cômodo; vazio = baixa (até 45 cm),
     metade cheia = média (até 160 cm), cheio = alta. Várias tomadas na mesma caixa: risquinho, seta, risquinho, seta…
     "a" entra no cômodo e "b" corre ao longo da parede (mm no papel, vezes k). Devolve onde o símbolo termina (em a). */
  const CENTRO = new Set(['luz', 'exaustor', 'caixa-piso', 'tomada-piso', 'condensadora', 'ventilador', 'alcapao']);
  const classeAlt = h => h == null || h <= 45 ? 0 : h <= 160 ? 1 : 2;
  function qtdTomadas(t) { t = String(t || ''); const m = t.match(/^\s*(\d+)\s*tom/i); if (m) return Math.min(4, +m[1]); return Math.max(1, Math.min(4, (t.match(/\btom(ada|\.)/gi) || []).length)); }
  function simbolo(pdf, p, x, y, d, k, cor, AP) {
    const ux = d[0], uy = -d[1], vx = -uy, vy = ux, Pt = (a, b) => [x + ux * a * k + vx * b * k, y + uy * a * k + vy * b * k];   // no papel o y desce
    const poli = (pts, st) => { const q = pts.map(t => Pt(t[0], t[1])); pdf.lines(q.slice(1).map((t, i) => [t[0] - q[i][0], t[1] - q[i][1]]), q[0][0], q[0][1], [1, 1], st, true); };
    const linha = (a1, b1, a2, b2) => { const A = Pt(a1, b1), B = Pt(a2, b2); pdf.line(A[0], A[1], B[0], B[1]); };
    pdf.setDrawColor(...cor); pdf.setFillColor(...cor); pdf.setLineWidth(0.22 * k);
    // caixa com sigla (climatização): de a0 a a1 entrando no cômodo, ±hb ao longo da parede
    const caixa = (a0, a1, hb, txt, est) => { poli([[a0, -hb], [a1, -hb], [a1, hb], [a0, hb]], est || 'S'); const c = Pt((a0 + a1) / 2, 0); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(Math.min(a1 - a0, 2 * hb) * 0.7 / 0.3528 * k); pdf.setTextColor(...cor); pdf.text(txt, c[0], c[1] + Math.min(a1 - a0, 2 * hb) * 0.2 * k, { align: 'center' }); };
    if (CENTRO.has(p.k)) {
      if (!SIMB_CLIMA[p.k]) { AP.simbNBR(pdf, p, x, y, d, k, cor); return 0; }
      if (p.k === 'ventilador') AP.simbNBR(pdf, Object.assign({}, p, { k: 'exaustor' }), x, y, d, k, cor); else caixa(-2, 2, 2, SIMB_CLIMA[p.k][0]);
      return 0; }
    const haste = a => { linha(a, 0, a + 0.9, 0); return a + 0.9; };
    const seta = (a0, c) => { const a = haste(a0); poli([[a, -1.2], [a + 2.3, 0], [a, 1.2]], c === 2 ? 'FD' : 'S'); if (c === 1) poli([[a, 0], [a + 2.3, 0], [a, 1.2]], 'FD'); return a + 2.3; };
    const c = classeAlt(p.h); let a = 0;
    if (p.k === 'tomada' || p.k === 'forca' || p.k === 'misto') {
      for (let i = 0; i < (p.k === 'forca' ? 1 : qtdTomadas(p.conteudo)); i++) a = seta(a, c);
      if (p.k === 'forca') { linha(a + 0.5, -1.2, a + 0.5, 1.2); a += 0.5; }   // TUE: traço depois da ponta
      if (p.k !== 'misto') return a;
    }
    if (p.k === 'evaporadora') { const hb = Math.max(2, (p.L || 0.9) * 10.5); caixa(0, 1.8, hb, 'EV'); return 1.8; }   // no comprimento do aparelho, colada na parede
    if (SIMB_CLIMA[p.k]) { a = haste(0); caixa(a, a + 2.4, 1.2, SIMB_CLIMA[p.k][0]); return a + 2.4; }
    // interruptor, quadro, dados…: o símbolo da norma depois do risquinho (no misto, depois das tomadas)
    a = haste(a); const o = Pt(a, 0); AP.simbNBR(pdf, p.k === 'misto' ? Object.assign({}, p, { k: 'interruptor', conteudo: String(p.conteudo).replace(/.*\+/, '') }) : p, o[0], o[1], d, k, cor);
    return a + 3;
  }

  /* desenho dos pontos (API do jsPDF, mm): símbolo e a altura ao lado; em vermelho o que mudou (só na tela, cor0; na prancha, que vai ao cliente, sai tudo preto e só o valor).
     AP = AsBuiltPrancha (simbNBR). kk: tamanho do símbolo (1 = o da norma em 1:50); cor0: cor da camada na tela
     (lá, medido e igual = verde); selId: o ponto escolhido (laranja). */
  function desenharPontos(pdf, X, Y, pontos, uni, AP, kk, PT, cor0, selId) {
    // caixa polar e dreno atrás de uma evaporadora (e o dreno junto da condensadora): desenhados na ponta do aparelho, ao longo da parede
    const evs = pontos.filter(q => q.k === 'evaporadora' || q.k === 'condensadora'), evDe = q => evs.find(e => (e.k === 'evaporadora' || q.k === 'dreno') && (() => { const w = aoLongo(e.dir), dx = q.x - e.x, dy = q.y - e.y; return Math.abs(dx * w[0] + dy * w[1]) < (e.L || 0.9) / 2 + 0.1 && Math.abs(dx * e.dir[0] + dy * e.dir[1]) < 0.4; })());
    pontos = pontos.map(q => { if (q.k !== 'caixa-polar' && q.k !== 'dreno') return q; const e = evDe(q); if (!e) return q;
      const w = aoLongo(e.dir), t = (q.x - e.x) * w[0] + (q.y - e.y) * w[1], s = t < 0 ? -1 : 1, b = s * ((e.L || 0.9) / 2 + 0.12);
      return Object.assign({}, q, { x: e.x + w[0] * b, y: e.y + w[1] * b, dir: e.dir }); });
    // pontos do mesmo conjunto (até 15 cm, na parede) se encadeiam saindo da parede, como no projeto; cada um com a sua altura ao lado
    const grupos = []; for (const p of pontos) { const g = !CENTRO.has(p.k) && grupos.find(g => !CENTRO.has(g[0].k) && Math.hypot(g[0].x - p.x, g[0].y - p.y) < (SIMB_CLIMA[p.k] && SIMB_CLIMA[g[0].k] && p.k !== 'evaporadora' && g[0].k !== 'evaporadora' ? 0.3 : 0.15)); if (g) g.push(p); else grupos.push([p]); }
    // lado do número: o da parede com menos conjuntos vizinhos (até 40 cm)
    const ladoDe = g => { const d = g[0].dir, w = [d[1], -d[0]], n = s => grupos.filter(o => o !== g && Math.hypot(o[0].x - g[0].x, o[0].y - g[0].y) < 0.4 && ((o[0].x - g[0].x) * w[0] + (o[0].y - g[0].y) * w[1]) * s > 0).length; return n(-1) < n(1) ? -1 : 1; };
    // espaço já ocupado no papel (símbolos e números já postos): cada número vai para a primeira posição livre
    const ocup = []; for (const g of grupos) { const cx = X(g[0].x), cy = Y(g[0].y), r = 1.3 * kk; ocup.push([cx - r, cy - r, cx + r, cy + r]); }
    const sobre = b => ocup.reduce((t, o) => t + Math.max(0, Math.min(b[2], o[2]) - Math.max(b[0], o[0])) * Math.max(0, Math.min(b[3], o[3]) - Math.max(b[1], o[1])), 0);
    for (const g of grupos) { const sg = ladoDe(g), d = g[0].dir, x0 = X(g[0].x), y0 = Y(g[0].y); let a0 = 0;
      g.forEach((p, i) => { const sg2 = g.length > 1 && Math.abs(d[0]) > 0.5 && i % 2 ? -sg : sg;   // corrente na horizontal: números alternam em cima e embaixo
        const alt0 = altura(p, uni), a = cor0 ? alt0 : Object.assign({}, alt0, { mudou: false }), cor = !cor0 ? [20, 20, 20] : p.id === selId ? [230, 110, 0] : a.mudou || p.movido || p.novo ? [200, 30, 30] : a.real != null && cor0 ? [40, 160, 90] : cor0 || [20, 20, 20], h = a.real != null ? a.real : a.proj;
        const x = x0 + d[0] * a0 * kk, y = y0 - d[1] * a0 * kk;
        let fim;
        if (p.desenho) {   // máquina com o desenho do CAD (climatização): as linhas do bloco, na posição do ponto
          pdf.setDrawColor(...cor); pdf.setLineWidth(0.13); for (const q of p.desenho) for (let j = 0; j + 1 < q.length; j++) pdf.line(X(p.x + q[j][0]), Y(p.y + q[j][1]), X(p.x + q[j + 1][0]), Y(p.y + q[j + 1][1]));
          fim = p.k === 'evaporadora' ? 1.8 : 0;
        } else fim = simbolo(pdf, Object.assign({}, p, { h }), x, y, d, kk, cor, AP);
        // número ao lado do símbolo, no meio dele (no papel: u = (d0, -d1) entra no cômodo, v corre ao longo da parede); na evaporadora, na frente dela
        const ev = p.k === 'evaporadora', am = ev ? a0 + fim + 1.6 : a0 + Math.max(fim, 2.4) / 2 + 0.4, lado = ev ? 0 : 2.3, vx = d[1] * sg2, vy = d[0] * sg2;
        let e = [x0 + d[0] * am * kk + vx * lado * kk, y0 - d[1] * am * kk + vy * lado * kk];
        if (ev && p.desenho) { const fundo = Math.max(...p.desenho.flat().map(q => q[0] * d[0] + q[1] * d[1])) + 0.12; e = [X(p.x + d[0] * fundo), Y(p.y + d[1] * fundo)]; }   // depois das setas do desenho
        a0 += fim;
        if (h == null) return;
        pdf.setFont('helvetica', a.mudou ? 'bold' : 'normal'); pdf.setFontSize(PT ? PT(1.6 * kk) : 5); pdf.setTextColor(...cor);
        const tx = String(Math.round(h)) + (p.k === 'gas' && AP.aparelhoGas ? ' · ' + AP.aparelhoGas(p) : '') + (a.mudou && a.proj != null ? ' (' + a.proj + ')' : '');
        if (ev) { pdf.text(tx, e[0], e[1] + 0.6 * kk, { align: 'center' }); return; }
        // posições candidatas: o lado escolhido, o outro lado, e as duas mais afastadas da parede; fica a primeira sem sobreposição
        const w = pdf.getTextWidth ? pdf.getTextWidth(tx) : tx.length * 0.9 * kk, hT = 1.6 * kk;
        const pos = (s2, ext) => { const ux = d[1] * s2, uy = d[0] * s2, amx = am + ext, ex = x0 + d[0] * amx * kk + ux * lado * kk, ey = y0 - d[1] * amx * kk + uy * lado * kk,
          al = ux > 0.5 ? 'left' : ux < -0.5 ? 'right' : 'center', by = ey + (Math.abs(uy) > 0.5 ? (uy > 0 ? 1.6 : 0) : 0.6) * kk, x1 = al === 'left' ? ex : al === 'right' ? ex - w : ex - w / 2;
          return { ex, by, al, box: [x1, by - hT, x1 + w, by + 0.3 * hT] }; };
        const cs = [[sg2, 0], [-sg2, 0], [sg2, 2.6], [-sg2, 2.6], [sg2, 5.2], [-sg2, 5.2]].map(([s2, x2]) => pos(s2, x2));
        const c = cs.find(q => !sobre(q.box)) || cs.reduce((m, q) => sobre(q.box) < sobre(m.box) ? q : m);
        ocup.push(c.box); pdf.text(tx, c.ex, c.by, { align: c.al });
      }); }
  }
  /* desenho das máquinas pelo DXF de climatização do projeto: cada bloco de condensadora ou evaporadora (todas as linhas
     de um mesmo bloco inserido) vira o desenho do ponto do IFC mais perto, do mesmo tipo. O DXF fica nas coordenadas do
     IFC com um deslocamento (e em outra unidade): o deslocamento sai do par máquina do DXF / ponto do IFC que mais se repete. */
  function maquinasDXF(dxf, unidade) {
    const g = new Map();   // um bloco inserido = uma máquina (as linhas dos sub-blocos dele vêm com o mesmo e.peca)
    for (const e of dxf.entidades) { const b = e.bloco || ''; if (e.peca && /CONDENSADORA|EVAPORADORA/i.test(b) && !/CAIXA POLAR/i.test(b) && !g.has(e.peca)) g.set(e.peca, { k: /CONDENSADORA/i.test(b) ? 'condensadora' : 'evaporadora', linhas: [] }); }
    for (const e of dxf.entidades) { const m = e.tipo === 'linha' && g.get(e.peca); if (m) m.linhas.push(e.pts.map(p => [p[0] * unidade, p[1] * unidade])); }
    return [...g.values()].map(m => { const xs = m.linhas.flat().map(p => p[0]), ys = m.linhas.flat().map(p => p[1]); m.c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; return m; });
  }
  // pontos: os da climatização (na base); M: IFC → base. Grava p.desenho (linhas relativas ao ponto, em metros) e devolve quantos
  function anexarDesenhos(pontos, maq, M) {
    const Mi = inversa(M), alvo = pontos.filter(p => p.k === 'condensadora' || p.k === 'evaporadora').map(p => ({ p, i: aplicar(Mi, p.x, p.y) }));
    let best = null, bv = 0;
    for (const a of alvo) for (const m of maq) { if (m.k !== a.p.k) continue; const t = [a.i[0] - m.c[0], a.i[1] - m.c[1]];
      let v = 0; for (const b of alvo) if (maq.some(n => n.k === b.p.k && Math.hypot(n.c[0] + t[0] - b.i[0], n.c[1] + t[1] - b.i[1]) < 0.5)) v++; if (v > bv) { bv = v; best = t; } }
    if (!best || bv < Math.min(3, alvo.length)) return 0;
    let n = 0; const usadas = new Set();
    for (const a of alvo) { let m0 = null, bd = 0.8; for (const m of maq) { if (m.k !== a.p.k || usadas.has(m)) continue; const d = Math.hypot(m.c[0] + best[0] - a.i[0], m.c[1] + best[1] - a.i[1]); if (d < bd) { bd = d; m0 = m; } }
      if (!m0) continue; usadas.add(m0); n++;
      a.p.desenho = m0.linhas.map(l => l.map(q => { const b = aplicar(M, q[0] + best[0], q[1] + best[1]); return [r3(b[0] - a.p.x), r3(b[1] - a.p.y)]; })); }
    return n;
  }
  // legenda: símbolos que aparecem, numa coluna (x, y, largura); devolve a altura usada
  // linhas: itens de traço antes dos símbolos (ex.: a tubulação de gás), [{ cor: [r,g,b], nome }] ou [{ desenho(pdf, x, y), nome }]
  function desenharLegenda(pdf, x, y, w, pontos, AP, PT, titulo, hMax, linhas) {
    // cabe na altura que sobra (hMax): o passo entre os itens encolhe até 4 mm antes de passar do limite
    const itens = AP.legendaNBR(pontos), nota = 'Números ao lado dos pontos: altura em cm até o contrapiso (centro da caixa' + (pontos.some(q => q.k === 'evaporadora') ? '; na evaporadora, a base do aparelho' : '') + ').';
    pdf.setFontSize(PT(1.6)); const ln = pdf.splitTextToSize(nota, w), hN = ln.length * 2.6 + 2;
    const passo = hMax ? Math.max(4, Math.min(6, (hMax - 8 - hN) / Math.max(1, itens.length + (linhas || []).length))) : 6, fs = passo < 5 ? 1.5 : 1.8;
    // nome comprido quebra em duas linhas (antes saía cortado)
    const nome = t => { pdf.setFont('helvetica', 'normal'); pdf.setFontSize(PT(fs)); pdf.setTextColor(0); const q = pdf.splitTextToSize(t, w - 11).slice(0, 2); q.forEach((l, i) => pdf.text(l, x + 10.5, yy + 0.7 + i * fs * 1.5)); yy += passo + (q.length - 1) * fs * 1.5; };
    pdf.setFont('helvetica', 'bold'); pdf.setFontSize(PT(2.2)); pdf.setTextColor(0); pdf.text(titulo || 'LEGENDA', x, y + 3); let yy = y + 8.5;
    for (const l of linhas || []) { if (l.desenho) l.desenho(pdf, x, yy); else { pdf.setDrawColor(...l.cor); pdf.setLineWidth(0.6); pdf.line(x, yy, x + 8, yy); } nome(l.nome); }
    for (const it of itens) { simbolo(pdf, Object.assign({}, it.p, { L: 0.3 }), x + (CENTRO.has(it.p.k) ? 2.5 : 0), yy, [1, 0], passo < 5 ? 0.62 : 0.75, [20, 20, 20], AP); nome(it.t); }
    pdf.setFontSize(PT(1.6)); pdf.text(ln, x, yy + 1.5);
    return yy - y;
  }

  root.AB2Disc = { NOMES, SIMB_CLIMA, climaDoNivel, maquinasDXF, anexarDesenhos, simbolo, segsParede, aplicarEdicoes, aoLongo, deslocamento, naParede, PISOS, acertarAlturas, acertarGas, pilaresPorPav, pilaresIfc, pilaresBase, inversa, aplicar, encaixar, sentido, importar, altura, desenharPontos, desenharLegenda };
})(typeof window !== 'undefined' ? window : globalThis);
