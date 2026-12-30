/* =====================================================================
   Leitura dos PDFs do planejamento (médio prazo e PCP)
   - Médio prazo: seções (disciplinas) com Atividade · Local · Início · Término · Equipe · Situação,
     os avisos amarelos de cada seção e os Avisos gerais.
   - PCP (plano semanal): frentes (equipe · empresa), pessoas, itens e os dias marcados (2ª a Sáb).
   Lê o texto do PDF com a posição de cada palavra (pdf.js), monta as linhas e separa as colunas
   pelas posições do cabeçalho de cada tabela. Nada é adivinhado em silêncio: o que não deu para
   ler vai em "problemas", para a pessoa corrigir na revisão.
   Funciona no navegador (window.PlanoPDF) e no Node (module.exports), para os testes.
   ===================================================================== */
(function (root) {
  'use strict';
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/\s+/g, ' ').trim();
  const pad = n => String(n).padStart(2, '0');
  // dd/mm/aaaa ou dd/mm/aa → aaaa-mm-dd (data que não existe → null)
  function dataBR(t) {
    const m = String(t || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})$/); if (!m) return null;
    const d = +m[1], mo = +m[2], y = +m[3] + (m[3].length === 2 ? 2000 : 0); const o = new Date(Date.UTC(y, mo - 1, d));
    if (o.getUTCFullYear() !== y || o.getUTCMonth() !== mo - 1 || o.getUTCDate() !== d) return null;
    return y + '-' + pad(mo) + '-' + pad(d);
  }

  /* ---------- PDF → páginas com as palavras e suas posições ---------- */
  let carregando = null;
  function pdfjs() {
    if (root.pdfjsLib) return Promise.resolve(root.pdfjsLib);
    if (carregando) return carregando;
    carregando = new Promise((ok, erro) => {
      const s = document.createElement('script'); s.src = PDFJS + 'pdf.min.js';
      s.onload = () => { root.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; ok(root.pdfjsLib); };
      s.onerror = () => { carregando = null; erro(new Error('Não foi possível carregar o leitor de PDF (sem internet?).')); };
      document.head.appendChild(s);
    });
    return carregando;
  }
  async function paginas(dados, lib) {
    lib = lib || await pdfjs();
    const doc = await lib.getDocument({ data: dados }).promise; const out = [];
    for (let p = 1; p <= doc.numPages; p++) {
      const pg = await doc.getPage(p); const vp = pg.getViewport({ scale: 1 }); const tc = await pg.getTextContent();
      const items = [];
      for (const it of tc.items) { const s = (it.str || '').trim(); if (!s) continue;
        items.push({ s, x: it.transform[4], y: vp.height - it.transform[5], w: it.width, h: it.height || Math.abs(it.transform[3]), f: it.fontName }); }
      out.push({ n: p, w: vp.width, h: vp.height, items });
    }
    return out;
  }
  // agrupa as palavras em linhas (mesma altura, com folga) e ordena da esquerda para a direita
  function linhas(pg, tol) {
    const its = pg.items.filter(i => i.y > 30 && i.y < pg.h - 20).sort((a, b) => a.y - b.y || a.x - b.x);   // sem cabeçalho e rodapé do navegador
    const L = [];
    for (const i of its) { const l = L.length && Math.abs(L[L.length - 1].y - i.y) <= tol ? L[L.length - 1] : null;
      if (l) l.items.push(i); else L.push({ y: i.y, items: [i], pag: pg.n }); }
    L.forEach(l => { l.items.sort((a, b) => a.x - b.x); l.h = Math.max(...l.items.map(i => i.h)); l.txt = l.items.map(i => i.s).join(' '); });
    return L;
  }
  const todasLinhas = (pags, tol) => pags.flatMap(p => linhas(p, tol));
  function tipo(pags) {
    const t = norm(pags.slice(0, 1).flatMap(p => p.items.map(i => i.s)).join(' '));
    if (/PLANEJAMENTO DE MEDIO PRAZO/.test(t)) return 'mp';
    if (/PLANO SEMANAL|PCP/.test(t) && /\b2ª|\b2A\b|SEMANA \d/.test(t)) return 'pcp';
    return null;
  }

  /* ---------- médio prazo ---------- */
  const COLS_MP = { ATIVIDADE: 'atividade', LOCAL: 'local', INICIO: 'inicio', TERMINO: 'termino', EQUIPE: 'equipe', SITUACAO: 'situacao' };
  function lerMP(pags) {
    const L = todasLinhas(pags, 2.2);
    const R = { tipo: 'mp', titulo: '', obra: '', reuniao: null, proxima: null, participantes: '', emitido: '', grupos: [], gerais: [], problemas: [], semColuna: [] };
    const hs = L.filter(l => l.items.length >= 3).map(l => l.h).sort((a, b) => a - b); const hRow = hs.length ? hs[hs.length >> 1] : 8;
    let g = null, cols = null, ult = null, nota = null, notaY = 0, gerais = false, fonteTit = null;
    const novoGrupo = nome => { g = { nome, linhas: [], notas: [] }; R.grupos.push(g); cols = null; ult = null; nota = null; };
    for (let k = 0; k < L.length; k++) {
      const l = L[k], t = norm(l.txt);
      // título e cabeçalho do documento
      if (!R.titulo && /PLANEJAMENTO DE MEDIO PRAZO/.test(t)) { R.titulo = l.txt; const m = l.txt.split(/—|–| - /); R.obra = (m[1] || '').trim(); continue; }
      if (/^REUNIAO DE /.test(t)) { const d = l.txt.match(/\d{1,2}\/\d{1,2}\/(?:\d{4}|\d{2})\b/g) || []; R.reuniao = dataBR(d[0]); R.proxima = dataBR(d[1]); continue; }
      if (/^PARTICIPANTES/.test(t)) { R.participantes = l.txt.replace(/^Participantes:\s*/i, ''); continue; }
      if (/^EMITIDO PELO/.test(t)) { R.emitido = l.txt; gerais = false; continue; }
      // cabeçalho de uma tabela: guarda onde começa cada coluna
      const nh = l.items.map(i => norm(i.s));
      if (nh.includes('ATIVIDADE') && nh.includes('SITUACAO')) {
        cols = l.items.map(i => ({ k: COLS_MP[norm(i.s)], x: i.x })).filter(c => c.k).sort((a, b) => a.x - b.x);
        for (const [n, k] of [['Local', 'local'], ['Início', 'inicio'], ['Término', 'termino']]) if (!cols.some(c => c.k === k) && !R.semColuna.includes(n)) R.semColuna.push(n);
        if (!g) novoGrupo('(sem nome)'); continue;
      }
      // título de seção: uma palavra/frase sozinha, maior que o texto das linhas
      if (l.items.length === 1 && l.h > hRow * 1.08 && !/^\d/.test(t)) {
        fonteTit = l.items[0].f;
        if (t === 'AVISOS GERAIS') { gerais = true; g = null; cols = null; continue; }
        gerais = false; novoGrupo(l.txt.trim()); continue;
      }
      if (gerais) { R.gerais.push(l.txt.trim()); continue; }
      if (!g || !cols) { if (t) R.problemas.push({ pag: l.pag, txt: l.txt, motivo: 'Linha fora de uma tabela' }); continue; }
      // separa as palavras pelas colunas
      const v = {}; for (const i of l.items) { let c = cols[0]; for (const cc of cols) if (i.x >= cc.x - 1.5) c = cc; v[c.k] = (v[c.k] ? v[c.k] + ' ' : '') + i.s; }
      const so = Object.keys(v);
      // aviso amarelo da seção: texto em negrito só na 1ª coluna (sem situação)
      const negrito = fonteTit && l.items[0].f === fonteTit;
      if (!v.situacao && so.length === 1 && so[0] === 'atividade' && (negrito || nota)) {
        const perto = nota && l.y - notaY < hRow * 1.45;
        if (perto) nota.texto += ' ' + l.txt.trim(); else if (negrito) { nota = { texto: l.txt.trim() }; g.notas.push(nota); }
        else { if (ult) ult.atividade += ' ' + l.txt.trim(); }
        notaY = l.y; continue;
      }
      nota = null;
      if (v.situacao || (v.atividade && dataBR(v.inicio) && dataBR(v.termino))) {   // linha nova: tem a situação ou, se ela veio em branco, as duas datas
        ult = { atividade: (v.atividade || '').trim(), local: (v.local || '').trim(), inicioTxt: (v.inicio || '').trim(), terminoTxt: (v.termino || '').trim(),
          equipe: (v.equipe || '').trim(), situacao: (v.situacao || '').trim(), pag: l.pag };
        g.linhas.push(ult);
      } else if (ult) {   // continuação (texto quebrado em 2 linhas)
        for (const c of ['atividade', 'local', 'equipe', 'inicioTxt', 'terminoTxt']) { const kk = c.replace('Txt', ''); if (v[kk]) ult[c] = (ult[c] + ' ' + v[kk]).trim(); }
      } else R.problemas.push({ pag: l.pag, txt: l.txt, motivo: 'Linha sem atividade' });
    }
    for (const gg of R.grupos) for (const r of gg.linhas) {
      r.inicio = dataBR(r.inicioTxt); r.termino = dataBR(r.terminoTxt);
      r.concluida = /^CONCLUID/.test(norm(r.situacao));
    }
    return R;
  }

  /* ---------- PCP (plano semanal) ---------- */
  const DIAS = ['2ª', '3ª', '4ª', '5ª', '6ª', 'SÁB'];
  function lerPCP(pags) {
    const L = todasLinhas(pags, 3);
    const R = { tipo: 'pcp', titulo: '', semana: null, ppc: '', frentes: [], problemas: [] };
    let F = null, cols = null, ult = null;
    for (const l of L) {
      const t = norm(l.txt);
      if (!R.titulo && /PLANO SEMANAL/.test(t)) { R.titulo = l.items.filter(i => /plano semanal/i.test(i.s)).map(i => i.s).join(' ') || l.txt; }
      if (!R.ppc) { const m = l.txt.match(/PPC da semana:?\s*(\d+\s*%(?:\s*\(\d+\/\d+\))?)/i); if (m) R.ppc = m[1]; }
      if (!R.semana) { const m = l.txt.match(/Semana\s+(\d{1,2})\/(\d{1,2})\s+a\s+(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/i);
        if (m) { const y2 = +m[5] + (m[5].length === 2 ? 2000 : 0), y1 = +m[2] > +m[4] ? y2 - 1 : y2; R.semana = { ini: dataBR(m[1] + '/' + m[2] + '/' + y1), fim: dataBR(m[3] + '/' + m[4] + '/' + y2) }; continue; } }
      const nh = l.items.map(i => i.s.toUpperCase());
      if (nh[0] === 'ID' && nh.includes('2ª')) {   // cabeçalho de uma frente
        cols = { dias: DIAS.map(d => { const i = l.items.find(x => x.s.toUpperCase() === d); return i ? i.x + i.w / 2 : null; }),
          ok: (l.items.find(x => norm(x.s) === 'OK') || {}).x, motivo: (l.items.find(x => norm(x.s) === 'MOTIVO') || {}).x, ppc: (l.items.find(x => norm(x.s) === 'PPC') || {}).x,
          txt: (l.items[1] || {}).x || 60 };
        const nome = l.items.filter(i => i.x >= cols.txt - 1 && i.x < (cols.dias[0] || 400) - 20).map(i => i.s).join(' ');
        const m = nome.match(/^(.*?)\s*·\s*(.*?)(?:\s*\((\d+)\))?$/);
        F = { nome: (m ? m[1] : nome).trim(), empresa: m ? (m[2] || '').trim() : '', n: m && m[3] ? +m[3] : null, pessoas: '', itens: [], ppc: '' };
        R.frentes.push(F); ult = null; continue;
      }
      if (!F || !cols) continue;
      if (/PPC DA FRENTE/.test(t)) { const p = l.items.filter(i => i.x > (cols.motivo || 700) - 5 && !/ppc da frente/i.test(i.s)).map(i => i.s).join(' '); F.ppc = p === '—' ? '' : p; F = null; cols = null; continue; }
      const id = l.items[0] && l.items[0].x < cols.txt - 5 && /^\d+$/.test(l.items[0].s) ? +l.items[0].s : null;
      const texto = l.items.filter(i => i.x >= cols.txt - 1 && i.x < (cols.dias[0] || 400) - 15).map(i => i.s).join(' ').trim();
      const dias = []; let ok = '', motivo = '';
      for (const i of l.items) { const cx = i.x + i.w / 2;
        if (cols.ok != null && i.x >= cols.ok - 6 && (cols.motivo == null || i.x < cols.motivo - 4)) { ok += i.s; continue; }
        if (cols.motivo != null && i.x >= cols.motivo - 4 && (cols.ppc == null || i.x < cols.ppc - 4)) { motivo += (motivo ? ' ' : '') + i.s; continue; }
        if (/^x$/i.test(i.s)) { let b = -1, bd = 14; cols.dias.forEach((d, j) => { if (d != null && Math.abs(d - cx) < bd) { bd = Math.abs(d - cx); b = j; } }); if (b >= 0 && !dias.includes(b)) dias.push(b); } }
      if (id != null) {
        if (!texto && !dias.length) { ult = null; continue; }   // linha vazia do modelo
        ult = { id, texto, dias: dias.sort(), ok: ok.trim(), motivo: motivo.trim() }; F.itens.push(ult);
      } else if (ult) { if (texto) ult.texto = (ult.texto + ' ' + texto).trim(); dias.forEach(d => { if (!ult.dias.includes(d)) ult.dias.push(d); }); ult.dias.sort(); }
      else if (!F.itens.length && texto) F.pessoas = (F.pessoas ? F.pessoas + ' ' : '') + texto;
    }
    if (!R.semana) R.problemas.push({ motivo: 'Não achei a semana (ex.: "Semana 16/11 a 21/11/2026") no PDF.' });
    return R;
  }

  /* ---------- locais e pavimentos ---------- */
  // "8º", "3°", "10", "4º AO 7º", "2º E 3°", "8º AO ROOF", "TÉRREO", "ROOF", "COB" → nomes de pavimento da obra
  // pavs: lista de nomes cadastrados (na ordem do prédio). Devolve { pavs: [...], geral: bool } ou null (não entendeu)
  function numPav(nome) { const m = norm(nome).match(/(\d+)/); return m ? +m[1] : null; }
  function tokenPav(tok, pavs) {
    // "2º PAV", "PAV 3", "3º PAVIMENTO", "4º ANDAR": tira a palavra e fica o número
    const t = norm(tok).replace(/[º°ª.]/g, ' ').replace(/\b(PAVIMENTOS?|PAVTOS?|PAVS?|ANDARES|ANDAR|PISO)\b/g, ' ').replace(/\s+/g, ' ').trim();
    if (!t) return null;
    // "TIPO": os pavimentos tipo (os numerados, sem térreo, subsolo e cobertura)
    if (/^(TIPO|TIPOS|PAV TIPO)$/.test(t)) { const ps = pavs.filter(x => numPav(x) != null && !/SUBSOLO|GARAGEM|TERREO|COBERTURA|ROOF|ATICO/.test(norm(x))); return ps.length ? ps : null; }
    if (/^\d+$/.test(t)) { const n = +t; const p = pavs.find(x => numPav(x) === n && !/SUBSOLO|GARAGEM G/.test(norm(x))); return p ? [p] : null; }
    if (/^(TERREO|TER|TERR)$/.test(t)) { const p = pavs.find(x => /TERREO/.test(norm(x))); return p ? [p] : null; }
    if (/^(ROOF|ROOFTOP|ROOFT|COB|COBERT|COBERTURA|ATICO)$/.test(t)) { const p = pavs.find(x => /COBERTURA|ROOF|ATICO/.test(norm(x))); return p ? [p] : null; }
    return null;
  }
  function pavimentosDe(local, pavs) {
    const t = norm(local);
    if (!t) return { pavs: [], geral: true };
    const partes = t.split(/\s+E\s+|,|\//).map(s => s.trim()).filter(Boolean); const out = [];
    for (const p of partes) {
      const r = p.split(/\s+(?:AO|A|ATE)\s+/);
      if (r.length === 2) { const a = tokenPav(r[0], pavs), b = tokenPav(r[1], pavs); if (!a || !b) return null;
        let i = pavs.indexOf(a[0]), j = pavs.indexOf(b[0]); if (i > j) [i, j] = [j, i]; out.push(...pavs.slice(i, j + 1)); continue; }
      const a = tokenPav(p, pavs); if (!a) return null; out.push(...a);
    }
    return { pavs: [...new Set(out)], geral: false };
  }
  // locais que não são pavimento (a atividade fica sem pavimento, sem erro)
  const LOCAL_GERAL = /^(GERAL|FACH|FACHADA|FACHADAS|PISCINA|SACADAS?|VIZINHO|ELEVAD|ELEVADORES?|RESERVAT|RESERVATORIO|CHURRASQUEIRAS?|GARAGEM|EXTERNO|EXTERNA|ANDAIME|CANTEIRO)$/;
  // pavimentos citados num texto livre (PCP): "5ºPAV", "8º E 9º PAVIMENTOS", "4º AO 6º ANDAR", "DO 5º AO TÉRREO",
  // "ENTRE O 5º E O TÉRREO", "3º PAVIMENTO AO ROOFTOP", "APTO 412"
  function pavimentosNoTexto(txt, pavs) {
    const T = norm(txt).match(/\d+|[A-Z]+|[^\sA-Z\d]/g) || [], out = new Set();
    const PAV = /^(PAV|PAVS|PAVTOS?|PAVIMENTOS?|ANDAR|ANDARES)$/, NOME = { TERREO: 'TERREO', ROOF: 'ROOF', ROOFTOP: 'ROOF', COBERTURA: 'ROOF' }, UNID = /^(APTOS?|APARTAMENTOS?|APS?|UNIDADES?|FINAL|FINAIS)$/;
    // um pavimento a partir da palavra i: { t, ord (tem º), pav (tem a palavra "pavimento"), nome, f (onde acaba) }
    const ler = i => { if (NOME[T[i]]) return { t: NOME[T[i]], nome: true, f: i + 1 }; if (!/^\d{1,2}$/.test(T[i] || '')) return null;
      let f = i + 1; const ord = /^[º°]$/.test(T[f] || ''); if (ord || T[f] === 'ª') f++; if (T[f] === '.') f++;
      const pav = PAV.test(T[f] || ''); if (pav) f++; if (pav && T[f] === '.') f++; return { t: T[i], ord, pav, f }; };
    // o que liga um pavimento ao seguinte: "e", vírgula ou barra (lista); "ao", "a", "até" (de um ao outro)
    const elo = i => { const faixa = /^(AO|A|ATE)$/.test(T[i] || ''); if (!faixa && !/^(E|,|\/)$/.test(T[i] || '')) return null; let f = i + 1; while (/^(E|O|DO|NO|AO)$/.test(T[f] || '')) f++; return { faixa, f }; };
    const um = t => { const p = tokenPav(t, pavs); return p ? p[0] : null; };
    for (let i = 0; i < T.length;) {
      if (UNID.test(T[i])) {   // "APTOS 01 A 12", "APTO 412 E 512": números de apartamento, não de pavimento
        i++; if (T[i] === '.') i++;
        while (/^\d+$/.test(T[i] || '')) { const p = ler(i); if (p && (p.ord || p.pav)) break; if (/^\d{3,4}$/.test(T[i])) { const n = um(String(Math.floor(+T[i] / 100))); if (n) out.add(n); } i++; const e = elo(i); if (e && /^\d+$/.test(T[e.f] || '')) i = e.f; }
        continue; }
      const p0 = ler(i); if (!p0) { i++; continue; }
      const L = [p0]; let e;
      while ((e = elo(L[L.length - 1].f))) { const p = ler(e.f); if (!p) break; p.faixa = e.faixa || (L.length === 1 && (T[i - 1] === 'ENTRE' || T[i - 2] === 'ENTRE')); p.virg = !e.faixa && T[L[L.length - 1].f] !== 'E'; L.push(p); }
      const ult = L.map(p => !!p.pav).lastIndexOf(true), nome = L.some(p => p.nome), fim = L[L.length - 1].f;
      // sem a palavra "pavimento", o número só vale com º ou numa faixa que tem térreo ou cobertura; depois dela, só com º
      const vale = L.map((p, k) => { if (p.nome) return true; const faixa = p.faixa || (L[k + 1] && L[k + 1].faixa);
        if (k <= ult) return p.ord || p.pav || !(L[k + 1] && L[k + 1].virg && L.some(x => x.ord));
        if (ult >= 0) return p.ord && (faixa || k < L.length - 1 || !/^[A-Z]/.test(T[fim] || '') || /^(E|EM|COM|NO|NA|DE|DO|DA|PARA)$/.test(T[fim]));
        return nome && (p.ord || faixa); });
      L.forEach((p, k) => { if (!vale[k]) return; const b = um(p.t); if (!b) return; out.add(b);
        const a = p.faixa && k && vale[k - 1] && um(L[k - 1].t); if (a) { const x = pavs.indexOf(a), y = pavs.indexOf(b); pavs.slice(Math.min(x, y), Math.max(x, y) + 1).forEach(n => out.add(n)); } });
      i = fim;
    }
    return [...out].sort((a, b) => pavs.indexOf(a) - pavs.indexOf(b));
  }
  // "(+3 DIAS)" ou "+3 DIAS": o serviço continua mais 3 dias na semana seguinte
  const diasAMais = txt => { const m = norm(txt).match(/\+\s*(\d{1,2})\s*DIAS?\b/); return m ? +m[1] : 0; };

  /* ---------- motivos do PCP: o sistema da empresa imprime só o código ---------- */
  const MOTIVOS = { '1.1': 'Falta no trabalho', '1.2': 'Baixa produtividade (mesma equipe)', '1.3': 'Modificação da equipe (decisão gerencial)', '1.4': 'Problema na gerência do serviço (encarregado ou mestre)',
    '1.5': 'Falta de programação de mão de obra', '1.6': 'Superestimação da produtividade', '1.7': 'Funcionário não fornecido pelo empreiteiro', '2.1': 'Falta de programação de materiais', '2.2': 'Atraso na entrega',
    '2.3': 'Falta de materiais por perda acima do previsto', '2.4': 'Falta de materiais do empreiteiro', '3.1': 'Falta de programação de equipamentos', '3.2': 'Falta de programação de equipamentos do empreiteiro',
    '3.3': 'Manutenção', '3.4': 'Mau dimensionamento', '4.3': 'Incompatibilidade entre projetos', '4.4': 'Alteração de projeto', '5.1': 'Modificação dos planos', '5.2': 'Atraso da tarefa antecedente do próprio',
    '5.3': 'Atraso da tarefa antecedente de terceiros', '5.4': 'Pré-requisito do plano não foi cumprido', '5.5': 'Falha na solicitação do recurso', '5.6': 'Interferência entre equipes de trabalho',
    '6.1': 'Solicitação de paralisação por falta de proteção coletiva', '6.2': 'Solicitação de paralisação por falta de EPI', '7.1': 'Falha na inspeção dos serviços', '7.2': 'Condições adversas do tempo', '7.3': 'Falta de liberação de órgãos públicos' };
  const motivoTxt = t => String(t || '').replace(/\b(\d)\.(\d)\b/g, c => MOTIVOS[c] || c);

  /* ---------- o PDF foi bem lido? ----------
     Devolve { recusa: [não dá para importar], confirma: [só importa se a pessoa marcar que conferiu] }.
     ant: { n: quantas linhas valem hoje, ref: data da reunião atual } */
  function conferirMP(R, ant) {
    const L = R.grupos.flatMap(g => g.linhas), recusa = [], confirma = [];
    const semData = L.filter(r => !r.inicio && !r.termino && !/^SEM DATA/.test(norm(r.situacao)));
    if (!L.length) recusa.push('Não achei nenhuma atividade neste PDF.');
    else if (R.semColuna.length) recusa.push('Não achei a coluna ' + R.semColuna.join(' nem a coluna ') + ' no PDF, então as datas ou os locais ficariam errados.');
    else if (semData.length > L.length * 0.2) recusa.push('Não consegui ler a data de ' + semData.length + ' das ' + L.length + ' atividades.');
    if (ant && ant.n && L.length < ant.n * 0.7) confirma.push('Este PDF tem ' + L.length + ' atividades e o planejamento atual tem ' + ant.n + '. O que falta sai do planejamento.');
    if (ant && ant.ref && R.reuniao && R.reuniao < ant.ref) confirma.push('Este PDF é de uma reunião mais antiga que a atual. As datas voltariam para trás.');
    if (!R.reuniao) confirma.push('Não achei a data da reunião no PDF.');
    return { recusa, confirma };
  }
  function conferirPCP(R, ant) {
    const I = R.frentes.flatMap(f => f.itens), recusa = [], confirma = [];
    if (!I.length) recusa.push('Não achei nenhum serviço neste PCP.');
    else if (!I.some(i => i.dias.length)) recusa.push('Não consegui ler em que dias os serviços estão marcados.');
    if (ant && ant.n && I.length < ant.n * 0.5) confirma.push('Este PCP tem ' + I.length + ' serviços e o ' + (ant.mesma ? 'desta semana que já está no site' : 'último importado') + ' tem ' + ant.n + '.');
    return { recusa, confirma };
  }

  const API = { paginas, tipo, lerMP, lerPCP, pavimentosDe, pavimentosNoTexto, LOCAL_GERAL, norm, dataBR, linhas, diasAMais, motivoTxt, MOTIVOS, conferirMP, conferirPCP };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.PlanoPDF = API;
})(typeof window !== 'undefined' ? window : globalThis);
