/* As-built · leitura dos IFCs das disciplinas para o As-built 2: pavimentos (niveis) e pontos de cada disciplina
   (lerDisciplina: elétrica, hidráulica, gás), um por conjunto, no pavimento da sua cota.
   Entrada: os resultados de IFCReader.readIFC (ifc-leitor.js). Tudo em metros, nas coordenadas do projeto. */
(function (root) {
  'use strict';
  const r3 = v => Math.round(v * 1000) / 1000;
  const centro = bb => [(bb[0] + bb[3]) / 2, (bb[1] + bb[4]) / 2, (bb[2] + bb[5]) / 2];

  /* ---------------- raster da planta: ambientes ---------------- */
  const NOME_DISC = { eletrica: 'elétrica', hidraulica: 'hidráulica', gas: 'instalação de gás' };

  function numeroPav(nome) {
    const s = String(nome || ''); let m = s.match(/(\d+)\s*[°ºo]?\s*pav/i) || s.match(/pav[a-z]*\s*[-_ ]?\s*(\d+)/i);
    if (m) return String(+m[1]);
    if (/t[ée]rreo/i.test(s)) return 'T'; if (/rooftop|ático|atico/i.test(s)) return 'R';
    return null;
  }
  const nomeDoNum = n => n === 'T' ? 'Térreo' : n === 'R' ? 'Rooftop' : n + 'º Pavimento';
  // pavimentos da arquitetura: {num, nome, elev, storeys:[ids], paredes}
  function niveis(arq) {
    const cW = new Map(); arq.elements.forEach(e => { if (/^IFCWALL/.test(e.type)) cW.set(e.storey, (cW.get(e.storey) || 0) + 1); });
    const porNum = new Map();
    for (const s of arq.storeys) { const n = numeroPav(s.name); if (!n) continue; const e = r3(s.elev); const c = porNum.get(n); if (!c || e < c.elev) porNum.set(n, { num: n, nome: nomeDoNum(n), elev: e }); }
    let L = [...porNum.values()].sort((a, b) => a.elev - b.elev);
    // sem nomes reconhecíveis: cada cota com paredes vira um pavimento
    if (!L.length) { const es = [...new Set(arq.storeys.filter(s => cW.get(s.id)).map(s => r3(s.elev)))].sort((a, b) => a - b); L = es.map((e, i) => ({ num: String(i + 1), nome: 'Pavimento ' + (i + 1), elev: e })); }
    // dois números na mesma cota (cópias): fica o 1º
    L = L.filter((l, i) => !L.some((o, j) => j < i && Math.abs(o.elev - l.elev) < 0.15));
    L.forEach(l => { l.storeys = []; l.paredes = 0; });
    for (const s of arq.storeys) { let best = null, bd = 0.16; for (const l of L) { const d = Math.abs(l.elev - s.elev); if (d < bd) { bd = d; best = l; } } if (best) { best.storeys.push(s.id); best.paredes += cW.get(s.id) || 0; } }
    return L;
  }
  // em que pavimento está a cota z: o mais alto com piso até 15 cm acima de z
  function nivelDaCota(L, z) { let r = null; for (const l of L) if (l.elev - 0.15 <= z) r = l; return r; }

  // panos: paredes paralelas encostadas (núcleo + revestimentos) viram uma parede só
  const ehComponente = n => /n[ãa]o\s*list[aá]vel|espelho|m[óo]dulo/i.test(n);
  function tipoPonto(n, ifc) {
    const s = n.toLowerCase();
    if (/quadro de distribui|^qdc/.test(s)) return 'qd';
    if (/qgbt|medi[çc][ãa]o/.test(s)) return 'outro';
    if (/interfone/.test(s)) return 'interfone';
    if (/rj45|coaxial|placa_4x|telefon|l[óo]gica|opt17/.test(s)) return 'dados';
    if (/exaust/.test(s)) return 'exaustor';
    if (/campainha|pulsador|cigarra/.test(s)) return 'campainha';
    if (/ponto de for[çc]a|sa[íi]da de fio/.test(s)) return 'forca';
    if (/piso/.test(s) && /tomada/.test(s)) return 'tomada-piso';
    if (/tomada/.test(s) && /interrup|tecla|paralelo|simples/.test(s.replace(/^[^:]*:/, ''))) return 'misto';
    if (/tomada/.test(s)) return 'tomada';
    if (/interrup|tecla|paralelo|simples/.test(s)) return 'interruptor';
    if (/octogonal|4x4.*teto|teto/.test(s)) return 'luz';
    if (/caixa.*piso|piso.*caixa/.test(s)) return 'caixa-piso';
    if (/passagem/.test(s)) return 'passagem';
    if (/caixa/.test(s)) return 'caixa';
    return ifc === 'IFCFLOWTERMINAL' ? 'terminal' : 'outro';
  }
  // "Família:Tipo:123" → {familia, tipo}
  function partesNome(n) { const p = String(n || '').split(':'); if (p.length > 2 && /^\d+$/.test(p[p.length - 1])) p.pop(); return { familia: p[0] || '', tipo: p.slice(1).join(':') || p[0] || '' }; }
  const limpaConteudo = t => String(t || '').replace(/^\s*[a-z]\s*[.)]\s*/i, '').replace(/^\s*\d+[.-]\w*\s*/, '').trim();

  /* ---------------- leitura de uma disciplina ---------------- */
  // sistemas (IfcSystem) de cada elemento e portas livres (sem conexão)
  function redeDe(dis) {
    const F = dis.step; const sis = new Map();
    for (const id of F.of('IFCRELASSIGNSTOGROUP')) { const a = F.get(id).a; const gq = a[6] && F.get(a[6]); if (!gq || !/SYSTEM/.test(gq.type)) continue; const nm = String(gq.a[2] || '').trim(); if (!nm) continue;
      for (const o of a[4] || []) (sis.get(o.r) || sis.set(o.r, new Set()).get(o.r)).add(nm); }
    const portEl = new Map(), nPorts = new Map(); for (const id of F.of('IFCRELCONNECTSPORTTOELEMENT')) { const a = F.get(id).a; if (a[4] && a[5]) { portEl.set(a[4].r, a[5].r); nPorts.set(a[5].r, (nPorts.get(a[5].r) || 0) + 1); } }
    const ligadas = new Set(), pares = [];
    for (const id of F.of('IFCRELCONNECTSPORTS')) { const a = F.get(id).a; const p1 = a[4] && a[4].r, p2 = a[5] && a[5].r; ligadas.add(p1); ligadas.add(p2); const x = portEl.get(p1), y = portEl.get(p2); if (x && y) pares.push([x, y]); }
    const livres = new Map(); for (const [p, e] of portEl) if (!ligadas.has(p)) livres.set(e, (livres.get(e) || 0) + 1);
    return { sis, pares, livres, nPorts };
  }
  const nomeSistema = s => String(s || '').replace(/^unmep\s+(aqua|slope|pluv)\s*-\s*/i, '').replace(/^\.?dh_/i, '').replace(/_/g, ' ').trim();

  // elétrica de um pavimento: pontos (com caixas e módulos agrupados) e quadros
  function eletricaDoNivel(dis, elsD, R0, avisos) {
    const oD = dis.origin; const abs = e => { const c = centro(e.bb); return [c[0] + oD[0], c[1] + oD[1], c[2] + oD[2]]; };
    const circ = R0.sis;
    const refDe = e => { try { const pr = dis.props(e.eid); const r = pr.find(p => p.k === 'Reference' && /Common/.test(p.g)) || pr.find(p => p.k === 'Reference'); return r ? r.v : ''; } catch (x) { return ''; } };
    // rede: portas de conexão + peças que se tocam (2 cm) → grupos; o grupo com QD define o apartamento
    const idx = new Map(elsD.map((e, i) => [e.eid, i])); const pr2 = elsD.map((_, i) => i); const f2 = i => pr2[i] === i ? i : (pr2[i] = f2(pr2[i])); const u2 = (a, b) => { a = f2(a); b = f2(b); if (a !== b) pr2[a] = b; };
    for (const [x0, y0] of R0.pares) { const x = idx.get(x0), y = idx.get(y0); if (x != null && y != null) u2(x, y); }
    const tol = 0.02, cel = 0.5, G = new Map();
    elsD.forEach((e, i) => { for (let x = Math.floor((e.bb[0] - tol) / cel); x <= Math.floor((e.bb[3] + tol) / cel); x++) for (let y = Math.floor((e.bb[1] - tol) / cel); y <= Math.floor((e.bb[4] + tol) / cel); y++) { const k = x + ',' + y; (G.get(k) || G.set(k, []).get(k)).push(i); } });
    const toca = (a, b) => a.bb[0] - tol <= b.bb[3] && b.bb[0] - tol <= a.bb[3] && a.bb[1] - tol <= b.bb[4] && b.bb[1] - tol <= a.bb[4] && a.bb[2] - tol <= b.bb[5] && b.bb[2] - tol <= a.bb[5];
    const qdIdx = elsD.map((e, i) => tipoPonto(e.name, e.type) === 'qd' ? i : -1).filter(i => i >= 0); const ehQd = new Set(qdIdx);
    for (const l of G.values()) for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { if (ehQd.has(l[i]) && ehQd.has(l[j])) continue; if (toca(elsD[l[i]], elsD[l[j]])) u2(l[i], l[j]); }
    // apartamentos: um por QD; posição = 1º número do nome do quadro
    const aptos = []; const aptoDoGrupo = new Map(); const usados = new Set();
    qdIdx.forEach(i => { const e = elsD[i]; const pn = partesNome(e.name); const m = (pn.tipo.match(/(\d+)/) || [])[1];
      let pos = m ? String(+m).padStart(2, '0') : ''; if (!pos || usados.has(pos)) { let k = 1; while (usados.has(String(k).padStart(2, '0'))) k++; pos = String(k).padStart(2, '0'); avisos.push('Quadro "' + pn.tipo + '" sem número único; ficou como posição ' + pos + '.'); }
      usados.add(pos); const c = abs(e); const a = { pos, qd: e.gid, qdNome: pn.tipo, x: r3(c[0]), y: r3(c[1]) }; aptos.push(a);
      const g = f2(i); if (aptoDoGrupo.has(g)) avisos.push('Os quadros ' + aptoDoGrupo.get(g).qdNome + ' e ' + pn.tipo + ' estão na mesma rede de eletrodutos.'); else aptoDoGrupo.set(g, a); });
    aptos.sort((a, b) => a.pos.localeCompare(b.pos, 'pt', { numeric: true }));
    const pontos = [], comps = [], caixas = [];
    elsD.forEach((e, i) => {
      const t = tipoPonto(e.name, e.type); const pn = partesNome(e.name); const c = abs(e);
      const via = aptoDoGrupo.get(f2(i)); const base = { eid: e.eid, id: e.gid, x: r3(c[0]), y: r3(c[1]), z0: r3(e.bb[2] + oD[2]), z1: r3(e.bb[5] + oD[2]), apto: via ? via.pos : null, via: via ? 'rede' : null };
      if (e.type === 'IFCFLOWSEGMENT' || /curva|cotovelo|luva|conector|eletroduto/i.test(pn.familia) && e.type === 'IFCFLOWFITTING' && !/caixa/i.test(e.name)) return;
      if (e.type === 'IFCFLOWFITTING') { caixas.push(Object.assign(base, { k: t, nome: pn.tipo, familia: pn.familia })); return; }
      if (ehComponente(e.name)) { comps.push(Object.assign(base, { nome: pn.tipo })); return; }
      let ct = limpaConteudo(refDe(e) || pn.tipo);
      if (t === 'interruptor' && !/interr|tecla/i.test(ct)) ct = 'Interruptor ' + ct.toLowerCase();
      else if (t === 'exaustor' && !/exaust/i.test(ct)) ct = 'Exaustor (' + ct.toLowerCase() + ')';
      else if (t === 'dados' && !/rj45|dados|l[óo]gica/i.test(ct)) ct = 'Dados: ' + ct.replace(/^[A-Z0-9]+-P[ÇC]-/i, '').replace(/_/g, ' ');
      pontos.push(Object.assign(base, { k: t, familia: pn.familia, nome: pn.tipo, conteudo: ct, circ: [...(circ.get(e.eid) || [])] }));
    });
    const perto = (a, b, d) => Math.hypot(a.x - b.x, a.y - b.y) < d && Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0) > -0.02;
    for (const cx of caixas) {
      const p = pontos.find(p => !p.caixa && perto(p, cx, 0.12));
      if (p) { p.caixa = cx.id; p.z0 = Math.min(p.z0, cx.z0); p.z1 = Math.max(p.z1, cx.z1); if (!p.apto && cx.apto) { p.apto = cx.apto; p.via = 'rede'; } continue; }
      const dim = ((cx.familia + ' ' + cx.nome).match(/(\d)\s*x\s*(\d)/) || []).slice(1, 3).join('x');
      const rot = { luz: 'Ponto de luz', passagem: 'Caixa de passagem', 'caixa-piso': 'Caixa de piso' }[cx.k] || 'Caixa';
      pontos.push(Object.assign(cx, { conteudo: rot + (/octogonal/i.test(cx.familia) ? ', caixa octogonal' : '') + (dim ? ' ' + dim : '') + (/drywall/i.test(cx.familia) ? ' (drywall)' : ''), circ: [...(circ.get(cx.eid) || [])] }));
    }
    let soltos = 0;
    for (const m of comps) { let best = null, bd = 0.15; for (const p of pontos) { const d = Math.hypot(p.x - m.x, p.y - m.y) + Math.max(0, Math.max(p.z0, m.z0) - Math.min(p.z1, m.z1)); if (d < bd) { bd = d; best = p; } }
      if (best) { (best.mods = best.mods || []).push(m.id); (circ.get(m.eid) || []).forEach(c => { if (!best.circ.includes(c)) best.circ.push(c); }); if (!best.apto && m.apto) { best.apto = m.apto; best.via = 'rede'; } } else soltos++; }
    if (soltos) avisos.push(soltos + ' módulo(s) não listável(is) sem conjunto a menos de 15 cm (ignorados).');
    return { pontos: pontos.filter(p => p.k !== 'outro').map(p => { delete p.eid; return p; }), aptos, modulos: comps.length };
  }

  /* ---------------- classificação: hidráulica e gás ---------------- */
  const bitola = n => { const m = String(n).match(/(\d+(?:[.,]\d+)?\s*\/\s*\d+|\d+(?:\.\d+\/\d+)?)\s*["”]/); return m ? m[1].replace(/\s/g, '') + '"' : ''; };
  function aparelhoDe(n) { const t = partesNome(n).tipo.replace(/^unmep\s*(-\s*)?/i, ''); const m = t.match(/^[A-Z]{2,5}\s*-\s*(.+)$/); let s = (m ? m[1] : t).replace(/\s*\d+$/, '').trim();
    if (/peça gen/i.test(s) || !s || /^[\d\s/.,-]*$/.test(s)) s = partesNome(n).familia.replace(/^(UnMEP_)?(PH_(AF|AQ|ESG)_)?/i, '').replace(/Peça Genérica.*$/i, '').replace(/_/g, ' ').trim();
    return s.charAt(0).toUpperCase() + s.slice(1).toLowerCase().replace(/higienica/, 'higiênica'); }
  // classe de um elemento de hidráulica (null = não é ponto)
  function tipoHid(e, sis, livres, zRel) {
    const n = e.name, s = [...(sis || [])].join(' '), fam = partesNome(n).familia;
    if (/NAOUTILIZAR/i.test(n) || e.type === 'IFCFLOWSEGMENT') return null;
    const q = /AAQ|quente/i.test(s) || /_AQ_/.test(fam), esg = /esgoto|gordura/i.test(s) || /_ESG_/.test(fam), pluv = /pluv|DAC/i.test(s);
    if (/hidr[oô]metro/i.test(n)) return ['hidrometro', 'Hidrômetro ' + (q ? 'água quente' : 'água fria')];
    if (/registro de gaveta/i.test(n)) return ['registro', 'Registro de gaveta ' + bitola(n) + (q ? ', água quente' : ', água fria')];
    if (/monocomando|registro de press/i.test(n)) return ['registro', (/monocomando/i.test(n) ? 'Registro monocomando ' : 'Registro de pressão ') + bitola(n)];
    if (/v[aá]lvula de esfera/i.test(n)) return ['registro', 'Válvula de esfera ' + bitola(n) + (q ? ', água quente' : ', água fria')];
    if (/caixa sifonada/i.test(n)) return ['caixa-sifonada', 'Caixa sifonada ' + (partesNome(n).familia.match(/\d+\s*x\s*\d+(\s*x\s*\d+)?/) || [''])[0].replace(/\s/g, '')];
    if (/caixa de gordura/i.test(n)) return ['caixa-sifonada', 'Caixa de gordura'];
    if (/ralo/i.test(n)) return ['ralo', /linear/i.test(n) ? 'Ralo linear' : 'Ralo'];
    if (e.type === 'IFCFLOWTERMINAL') { if (/ventila/i.test(s)) return null; return [esg ? 'esgoto' : q ? 'agua-quente' : 'agua', 'APARELHO']; }
    if (e.type !== 'IFCFLOWFITTING') return null;
    if (pluv) return livres && zRel > 0.3 && /rosca/i.test(fam) ? ['dreno', 'Dreno (ar-condicionado)'] : null;
    if (esg && !/ventila/i.test(s)) return livres && zRel > 0.03 && zRel < 1.6 ? ['esgoto', 'Ponto de esgoto'] : null;
    if (/bucha de lat|rosca f[eê]mea|com rosca/i.test(fam)) return [q ? 'agua-quente' : 'agua', (q ? 'Água quente ' : 'Água fria ') + (bitola(n) || '')];
    return null;
  }
  function tipoGas(e, sis) {
    const n = e.name, s = [...(sis || [])].join(' ');
    if (e.type === 'IFCFLOWSEGMENT') return null;
    if (/ventila/i.test(s) || /grelha|terminal tipo/i.test(n)) return /grelha|terminal/i.test(n) ? ['ventilacao', /grelha/i.test(n) ? 'Grelha de ventilação' + (/forro/i.test(n) ? ' no forro' : '') : 'Terminal de exaustão'] : null;
    if (/medidor/i.test(n) && !/abrigo/i.test(n)) return ['medidor', 'Medidor de gás ' + (partesNome(n).familia.match(/G\s*\d+(?:[.,]\d+)?/i) || [''])[0]];
    if (/regulador/i.test(n)) return ['regulador', 'Regulador de pressão'];
    if (/v[aá]lvula|registro/i.test(n)) return ['registro-gas', 'Registro de gás ' + bitola(n)];
    if (/cotovelo f[eê]mea|bico|ponto de g/i.test(n)) return ['gas', 'Ponto de gás ' + bitola(n)];
    return null;
  }
  function hidGasDoNivel(dis, elsD, R0, disciplina, nivel) {
    const oD = dis.origin; const pontos = [], terminais = [];
    for (const e of elsD) {
      const zRel = e.bb[2] + oD[2] - nivel.elev; const sis = R0.sis.get(e.eid);
      const t = disciplina === 'gas' ? tipoGas(e, sis) : tipoHid(e, sis, R0.livres.get(e.eid) || 0, zRel); if (!t) continue;
      const c = centro(e.bb); const pn = partesNome(e.name);
      const p = { id: e.gid, k: t[0], x: r3(c[0] + oD[0]), y: r3(c[1] + oD[1]), z0: r3(e.bb[2] + oD[2]), z1: r3(e.bb[5] + oD[2]), familia: pn.familia, nome: pn.tipo, conteudo: t[1].trim(), circ: [...(sis || [])].map(nomeSistema), apto: null, via: null };
      if (t[1] === 'APARELHO') { p.aparelho = aparelhoDe(e.name); terminais.push(p); } else pontos.push(p);
    }
    // aparelhos (peças genéricas): dão nome à saída mais perto; sem saída perto, viram ponto. A do piso (bacia) não toma a saída da parede (ducha higiênica)
    for (const t of terminais) { let best = null, bd = t.k === 'esgoto' ? 0.6 : 0.4;
      for (const p of pontos) { if (p.aparelho || (t.k === 'esgoto' ? p.k !== 'esgoto' : p.k !== t.k || t.z0 - nivel.elev < 0.15 && p.z0 - t.z1 > 0.2)) continue; const d = Math.hypot(p.x - t.x, p.y - t.y); if (d < bd) { bd = d; best = p; } }
      if (best) { best.aparelho = t.aparelho; best.conteudo = best.conteudo.replace(/\s*$/, '') + ', ' + t.aparelho; }
      else pontos.push(Object.assign(t, { conteudo: (t.k === 'esgoto' ? 'Esgoto' : t.k === 'agua-quente' ? 'Água quente' : 'Água fria') + ', ' + t.aparelho })); }
    // saídas repetidas no mesmo lugar (joelho + tê da mesma saída): fica uma
    const out = []; for (const p of pontos) { if (out.some(o => o.k === p.k && Math.hypot(o.x - p.x, o.y - p.y) < 0.03 && Math.abs(o.z0 - p.z0) < 0.05)) continue; out.push(p); }
    return { pontos: out };
  }

  // lê uma disciplina: elementos separados por pavimento pela cota (elétrica: base da peça; hidráulica e gás: topo)
  async function lerDisciplina(dis, L, disciplina, opt) {
    opt = opt || {}; const prog = opt.onProgress || (async () => {}); const oD = dis.origin, avisos = [];
    const R0 = redeDe(dis); const grupos = new Map();
    for (const e of dis.elements) { if (!e.bb) continue; const z = (disciplina === 'eletrica' ? e.bb[2] : e.bb[5]) + oD[2]; const l = nivelDaCota(L, z); if (!l) continue; (grupos.get(l.num) || grupos.set(l.num, []).get(l.num)).push(e); }
    const por = new Map(); let k = 0;
    for (const l of L) { const els = grupos.get(l.num); if (!els || els.length < 5) continue;
      await prog('Pontos do ' + l.nome, k++ / L.length);
      const av = []; const r = disciplina === 'eletrica' ? eletricaDoNivel(dis, els, R0, av) : hidGasDoNivel(dis, els, R0, disciplina, l);
      if (!r.pontos.length) continue;
      // nível da disciplina: o pavimento do próprio arquivo mais perto do piso da arquitetura
      let nd = null, bd = 0.3; for (const s of dis.storeys) { const d = Math.abs(s.elev - l.elev); if (d < bd) { bd = d; nd = s; } }
      r.nivel = { nome: nd ? nd.name : l.nome, elev: r3(nd ? nd.elev : l.elev) }; r.avisos = av; r.elementos = els.length;
      por.set(l.num, r); }
    if (!por.size) avisos.push('Nenhum ponto de ' + (NOME_DISC[disciplina] || disciplina) + ' encontrado nas cotas dos pavimentos da arquitetura. Confira se os modelos usam as mesmas coordenadas.');
    return { por, avisos, schema: dis.schema, arquivo: opt.nome || '' };
  }

  /* ---------------- montagem de um pavimento ---------------- */
  // pl: planta; est: estrutura (lista); ele: {pontos, aptos} da elétrica deste pavimento (ou emprestada de outro);
  // outros: {hidraulica:{pontos}, gas:{pontos}}. Devolve a base (planta + estrutura + apartamentos) e os pontos de cada disciplina.
  root.AsBuiltExtrator = { niveis, lerDisciplina };
})(typeof window !== 'undefined' ? window : globalThis);
