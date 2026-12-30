/* =====================================================================
   Cerâmicas
   - Estoque por pallet: os dados da etiqueta (tonalidade, tamanho/calibre,
     lote...). O código quadrado (DataMatrix) da etiqueta traz só a série
     do pallet; por isso o pallet é cadastrado uma vez, ao chegar.
   - Entrega: o almoxarifado lê o código com o celular e diz para quem,
     para qual apartamento/ambiente e quantas caixas. O saldo baixa sozinho.
   - Estimativa por ambiente (piso, parede, rodapé) com margem de perda,
     e o consumo de cada apartamento comparado a ela.
   O saldo é guardado em peças (a tela mostra caixas + peças).
   Regras de acesso no banco (banco-instalacao.sql, passo 20). As contas estão em material-contas.js.
   A versão nova (novo/almoxarifado.html) define window.CER_NOVA antes deste arquivo: as telas novas
   ficam lá e usam as contas, os formulários e a gravação daqui (o objeto M, no fim).
   ===================================================================== */
(function () {
'use strict';
const NOVA = window.CER_NOVA || null;
const perguntar = async t => NOVA ? NOVA.perguntar(t) : confirm(t), pedir = async (t, v) => NOVA ? NOVA.pedir(t, v) : prompt(t, v || '');
const $ = id => document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const desenho = (el, html) => C.trocar(el, html, NOVA && NOVA.arruma);   // redesenha sem tirar o foco nem o toque do lugar
function toast(t, ms) { if (NOVA) return NOVA.aviso(t, ms); const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, ms || 4000); }
const fmtD = s => { if (!s) return '—'; const d = new Date(s); return d.toLocaleDateString('pt-BR'); };
const fmtH = s => new Date(s).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const diaDe = s => { const d = new Date(s); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const n1 = v => (Math.round(v * 10) / 10).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
const n2 = v => (+v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const LO = window.ListasObra, C = window.MaterialContas, { num, noCampo } = C;
const PAV_PADRAO = ['Térreo', 'Pavimento 02', 'Pavimento 03', 'Pavimento 04', 'Pavimento 05', 'Pavimento 06', 'Cobertura'].map(n => ({ nome: n, unidades: [] }));
// ofícios de quem assenta cerâmica (aparecem primeiro na entrega)
const ASSENTA = ['azulejista', 'ceramista', 'revestimento', 'ladrilheiro', 'assentador'];
const TIPOS = { entrega: 'Entrega', devolucao: 'Devolução', quebra: 'Quebra', ajuste: 'Ajuste' };
const ETAPAS = { piso: 'Piso', parede: 'Parede', completo: 'Completo' };

let NV = null, sb = null, OBRA = null, OBRA_NOME = '';
let CFG = { pavimentos: [] }, PROD = [], EST = [], PAL = [], MOV = [], FUNC = [];
let TAB = 'entregas';
const ULT = { pav: '', etapa: 'piso' };   // último pavimento e etapa (entregas em sequência). A pessoa é escolhida a cada entrega: ficar a anterior já gerou registro errado
const F = { pav: '', func: '', tipo: '' };

/* ---------------- quem pode o quê (o banco confere de novo) ---------------- */
const estoque = () => NV && ['admin', 'engenharia', 'almoxarifado'].includes(NV.perfil);
const edita = () => NV && ['admin', 'engenharia'].includes(NV.perfil);
const nomeDe = e => NV && NV.pessoas ? NV.pessoas.nome(e) : String(e || 'alguém').split('@')[0];
const erroMsg = e => String((e && (e.message || e.error_description)) || e).replace(/^.*?:\s*(?=O pallet|O .+ já recebeu|Informe|Produto|Não dá|Só saíram|Este registro|Este pallet|Já saíram|Passa de)/, '').replace(/^.*(Failed to fetch|NetworkError|Load failed).*$/i, 'sem internet. Tente de novo: não grava em dobro.');
// grava uma vez só: os números (id) nascem com o formulário. Se a resposta se perdeu no caminho, confere se já entrou
// antes de dizer que falhou, e devolve o que está gravado. campo: por onde conferir (id ou entrega)
async function gravarUma(tab, rows, campo = 'id') {
  const l = [].concat(rows), { data, error } = await sb.from(tab).insert(l).select(); if (!error && data.length === l.length) return data;
  const ja = await sb.from(tab).select('*').eq(campo, l[0][campo]); if (ja.data && ja.data.length) return ja.data;
  throw error || new Error('Nada foi gravado. Tente de novo.');
}
const JA_ENTROU = 'O registro anterior já tinha entrado, com ', REFAZ = '. Se mudou, desfaça e registre de novo.';   // a pessoa mudou algo entre uma tentativa e outra

/* ---------------- contas ---------------- */
const { PROD0, m2Peca, pecasCalc, pecasParte, limCx } = C;
const prodDe = id => PROD.find(p => p.id === id) || PROD0;
const pcx = pal => C.pcx(prodDe(pal.produto));
const baseEst = e => C.baseEst(e, prodDe(e.produto)), totalEst = e => C.totalEst(e, prodDe(e.produto));   // peças por ambiente, com a perda
const fmtQ = (pc, n) => { const s = pc < 0 ? '−' : '', a = Math.abs(pc), cx = Math.floor(a / n), r = a % n; return s + (cx ? cx + ' cx' : '') + (cx && r ? ' + ' : '') + (r ? r + ' pç' : '') + (!cx && !r ? '0 cx' : ''); };
const fmtCx = (pc, n) => n1(pc / n) + ' cx';
// o que saiu de cada pallet (entregas e quebras menos devoluções e ajustes)
let SAI = {};
function contar() { SAI = {}; for (const m of MOV) SAI[m.pallet] = (SAI[m.pallet] || 0) + (m.tipo === 'entrega' || m.tipo === 'quebra' ? m.pecas : -m.pecas); }
const inicial = p => p.caixas * pcx(p);
const saldo = p => inicial(p) - (SAI[p.id] || 0);
const palDe = id => PAL.find(p => p.id === id) || null;
const partidaTxt = p => [p.tonalidade ? 'TON ' + p.tonalidade : '', p.tamanho ? 'TAM ' + p.tamanho : '', p.lote ? 'Lote ' + p.lote : ''].filter(Boolean).join(' · ') || 'Sem tonalidade/lote';
const partidaK = p => [p.produto, p.qualidade || '', p.tonalidade || '', p.tamanho || '', p.lote || ''].join('|');
// o pallet é identificado pelo código da etiqueta (série)
const plt = p => p.serie ? 'Pallet ' + p.serie : 'Pallet sem código';
// destino de uma entrega
const destK = (pav, un, amb) => [pav || '', un || '', amb || ''].join('|');
const destTxt = m => [m.unidade ? 'Apto ' + m.unidade : m.pavimento, m.unidade ? m.pavimento : '', m.ambiente].filter(Boolean).join(' · ') || 'Sem destino';
const ordPav = n => { const i = CFG.pavimentos.findIndex(x => x.nome === n); return i < 0 ? 999 : i; };
const unidadesDe = pav => ((CFG.pavimentos.find(x => x.nome === pav) || {}).unidades) || [];
const finalDe = u => LO.finalDe(u);
// ambientes da estimativa para um apartamento (pelo final; a medida só dele vale mais) ou para as áreas do pavimento.
// com o produto: só onde ele está previsto (a troca feita nos quantitativos já vem na estimativa)
function ambientesDe(un, produto) {
  const a = C.ambientesDe(EST, un, finalDe);
  return produto ? a.filter(e => !e.produto || e.produto === produto) : a;
}
const estDe = (un, amb, produto) => ambientesDe(un, produto).find(e => e.ambiente === amb) || null;
// o que já foi para um destino: peças líquidas (total e por etapa) e as partidas
function noDestino(pav, un, amb, exceto, lista) {
  const r = { pecas: 0, piso: 0, parede: 0, sem: 0, partidas: new Map(), movs: [] };
  for (const m of lista || MOV) { if (m.id === exceto || destK(m.pavimento, m.unidade, m.ambiente) !== destK(pav, un, amb) || !['entrega', 'devolucao'].includes(m.tipo)) continue;
    const v = m.tipo === 'entrega' ? m.pecas : -m.pecas; r.movs.push(m); r.pecas += v; r[m.etapa === 'piso' || m.etapa === 'parede' ? m.etapa : 'sem'] += v;
    const p = palDe(m.pallet); if (p && m.tipo === 'entrega') r.partidas.set(partidaK(p), p); }
  return r;
}
/* Etapas do banheiro: primeiro o piso, depois (com o piso curado) a parede.
   Piso = as peças da parte "Piso" da estimativa; Parede = o resto (parede, rodapé e a perda).
   Entrega antiga, sem etapa, conta primeiro para o piso. O que passa do piso (sobra da caixa) conta para a parede.
   Trava: piso + parede nunca passa do total do banheiro. */
function etapasDe(e) {
  if (!e) return null; if (NOVA) return C.etapasDe(e, prodDe(e.produto));   // na nova, o piso leva a perda dele
  const pt = (e.partes || []).find(x => /^piso$/i.test(String(x.parte || '').trim()));
  const tot = totalEst(e), piso = pt ? pecasParte(pt, prodDe(e.produto)) : 0;
  return piso > 0 && piso < tot ? { tot, piso, parede: tot - piso } : null;
}
function faltas(pav, un, amb, produto, lista) {
  const e = estDe(un || null, amb, produto); if (!e) return null;
  const d = noDestino(pav, un, amb, null, lista), tot = totalEst(e), et = etapasDe(e), resto = Math.max(0, tot - d.pecas);
  if (!et) return { e, d, tot, et: null, total: resto, piso: resto, parede: resto };
  const piso = Math.min(Math.max(0, et.piso - Math.max(0, d.piso + d.sem)), resto);
  return { e, d, tot, et, total: resto, piso, parede: Math.max(0, resto - piso), pisoEnt: et.piso - Math.max(0, et.piso - Math.max(0, d.piso + d.sem)) };
}

/* ---------------- dados ---------------- */
async function carregar() {
  const [lc, lo, lp, le, lpl, lm, lf] = await Promise.all([
    sb.from('pend_config').select('pavimentos,regras').eq('obra', OBRA).maybeSingle(),
    NV.obras.obter(OBRA),
    NV.todas(() => sb.from('cer_produtos').select('*').eq('obra', OBRA).order('criado_em').order('id')),
    NV.todas(() => sb.from('cer_estimativas').select('*').eq('obra', OBRA).order('ordem').order('id')),
    NV.todas(() => sb.from('cer_pallets').select('*').eq('obra', OBRA).order('recebido_em', { ascending: false }).order('id')),
    NV.todas(() => sb.from('cer_movs').select('*').eq('obra', OBRA).order('em', { ascending: false }).order('id')),
    NV.todas(() => sb.from('pend_funcionarios').select('id,obra,nome,cargos,ativo').order('nome').order('id'))
  ]);
  if (lp.error) { const e = new Error(lp.error.message); e.banco = /cer_produtos|relation|schema cache/i.test(lp.error.message || ''); throw e; }
  for (const r of [le, lpl, lm, lf]) if (r.error) throw r.error;   // leitura pela metade mostraria saldo errado
  if (!lo) { const e = new Error('obra não encontrada'); e.naoTem = true; throw e; }
  let cfg = lc; if (cfg.error) cfg = await sb.from('pend_config').select('pavimentos').eq('obra', OBRA).maybeSingle();
  const c = cfg.data || {};
  CFG = { pavimentos: (c.pavimentos && c.pavimentos.length) ? c.pavimentos : PAV_PADRAO, regras: c.regras || {} };
  OBRA_NOME = lo.nome; PROD = lp.data || []; EST = le.data || []; PAL = lpl.data || []; MOV = lm.data || [];
  FUNC = (lf.data || []).filter(f => f.ativo !== false && (!f.obra || f.obra === OBRA));
  contar();
}
async function recarregar() { try { await carregar(); render(); const o = $('ovl'); if (!o.hidden && o.dataset.pal && !o.dataset.form) fichaPallet(o.dataset.pal); } catch (e) { console.warn(e); } }
document.addEventListener('visibilitychange', () => { if (!document.hidden && NV) recarregar(); });

/* ======================= telas ======================= */
function render() {
  if (NOVA) return NOVA.render();
  const m = $('main'), nEst = PAL.filter(p => saldo(p) > 0).length;
  m.innerHTML = `<nav class="crumbs" aria-label="Caminho"><a href="index.html">Obras</a><span>›</span><a href="index.html?obra=${encodeURIComponent(OBRA)}">${esc(OBRA_NOME)}</a><span>›</span><span>Cerâmicas</span></nav>
    ${TAB === 'estimativa' ? `<div class="tabs" style="justify-content:space-between"><h2 style="margin:0;font:700 1.25rem var(--f-disp)">Estimativa</h2><button type="button" class="btn ghost sm" data-tab="entregas">‹ Voltar às entregas</button></div>`
      : `<div class="tabs"><div class="seg">${[['entregas', 'Entregas'], ['estoque', 'Estoque', nEst], ['aptos', '<span class="lg">Apartamentos</span><span class="sm">Aptos</span>']]
      .map(([k, t, n]) => `<button type="button" class="tab" data-tab="${k}" aria-pressed="${TAB === k}">${t}${n ? '<b>' + n + '</b>' : ''}</button>`).join('')}</div></div>`}
    <div id="tabBody"></div>`;
  m.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { TAB = b.dataset.tab; render(); });
  ({ estoque: renderEstoque, entregas: renderEntregas, aptos: renderAptos, estimativa: renderEstimativa })[TAB]();
  $('fab').hidden = !estoque();
}

/* ---------------- Estoque ---------------- */
function renderEstoque() {
  const B = $('tabBody');
  const totCx = PAL.reduce((s, p) => s + Math.max(0, saldo(p)) / pcx(p), 0);
  const entregue = MOV.filter(m => m.tipo === 'entrega').reduce((s, m) => { const p = palDe(m.pallet); return s + (p ? m.pecas / pcx(p) : 0); }, 0);
  const prods = PROD.filter(pr => PAL.some(p => p.produto === pr.id) || EST.some(e => e.produto === pr.id));
  B.innerHTML = `<div class="resumo">
      <div class="kpi"><b>${Math.floor(totCx).toLocaleString('pt-BR')}</b><span>caixas em estoque</span></div>
      <div class="kpi"><b>${PAL.filter(p => saldo(p) > 0).length}</b><span>pallets com saldo</span></div>
      <div class="kpi"><b>${Math.round(entregue).toLocaleString('pt-BR')}</b><span>caixas entregues</span></div>
    </div>
    ${estoque() && !NOVA ? `<div style="display:flex;flex-wrap:wrap;gap:8px"><button class="btn" type="button" id="bReceber">+ Receber pallet</button>${edita() ? '<button class="btn ghost" type="button" id="bProd">Produtos</button>' : ''}</div>` : ''}
    ${prods.length ? prods.map(prodHtml).join('') : `<div class="vazio"><h3>Nenhum pallet recebido</h3><p class="muted" style="margin:0">${estoque() ? 'Quando chegar material, toque em <b>Ler etiqueta</b> ou em <b>+ Receber pallet</b> e preencha os dados da etiqueta (tonalidade, tamanho e lote). Depois, cada entrega é só ler o código do pallet.' : 'Os pallets recebidos aparecem aqui.'}</p></div>`}`;
  if ($('bReceber')) $('bReceber').onclick = () => formPallet(null, {});
  if ($('bProd')) $('bProd').onclick = listaProdutos;
  B.querySelectorAll('[data-pal]').forEach(b => b.onclick = () => fichaPallet(b.dataset.pal));
  B.querySelectorAll('[data-vazios]').forEach(b => b.onclick = () => { b.closest('.partida').querySelectorAll('.vazio-pl').forEach(x => x.hidden = !x.hidden); b.remove(); });
}
function prodHtml(pr) {
  const pals = PAL.filter(p => p.produto === pr.id), n = +pr.pecas_cx || 6;
  const nec = EST.filter(e => e.produto === pr.id).reduce((s, e) => s + totalEst(e) * (+e.qtd || 0), 0);
  const rec = pals.reduce((s, p) => s + inicial(p), 0), sal = pals.reduce((s, p) => s + Math.max(0, saldo(p)), 0), ent = rec - sal;
  const falta = nec - rec;
  // partidas: produto + qualidade + tonalidade + tamanho + lote
  const parts = new Map(); pals.forEach(p => { const k = partidaK(p); if (!parts.has(k)) parts.set(k, []); parts.get(k).push(p); });
  const max = Math.max(nec, rec, 1);
  return `<section class="prod"><header><h2>${esc(pr.nome)}${pr.codigo ? ' <span class="muted">' + esc(pr.codigo) + '</span>' : ''}</h2><span class="muted">${n2(pr.larg_cm)}×${n2(pr.comp_cm)} cm · ${n} pç/cx · ${pr.cx_pallet} cx/pallet</span></header>
    ${nec ? `<div style="display:grid;gap:5px"><div class="barra" title="Recebido ${fmtCx(rec, n)} de ${fmtCx(nec, n)} estimadas"><i class="b-ent" style="width:${ent / max * 100}%"></i><i class="b-est" style="width:${sal / max * 100}%"></i></div>
      <div class="leg2"><span><i style="background:var(--accent)"></i>Entregue ${fmtCx(ent, n)}</span><span><i style="background:var(--ok)"></i>Em estoque ${fmtCx(sal, n)}</span><span>Estimado para a obra: <b>${fmtCx(nec, n)}</b> (${n1(nec / n / (+pr.cx_pallet || 40))} pallets)</span>${falta > 0 ? `<span class="ruim"><b style="color:var(--bad)">Falta receber ${fmtCx(falta, n)}</b></span>` : rec ? '<span style="color:var(--ok)"><b>Recebido tudo o estimado</b></span>' : ''}</div></div>` : ''}
    ${[...parts.values()].map(ps => { const s = ps.reduce((a, p) => a + Math.max(0, saldo(p)), 0), vz = ps.filter(p => saldo(p) <= 0).length;
      return `<div class="partida"><h3><span>${esc(partidaTxt(ps[0]))}${ps[0].qualidade && ps[0].qualidade !== 'A' ? ' <span class="tag warn">Qual ' + esc(ps[0].qualidade) + '</span>' : ''}</span><small>${fmtQ(s, n)} em ${ps.filter(p => saldo(p) > 0).length} pallet(s)</small></h3>
        ${ps.map(p => `<button type="button" class="pl${saldo(p) <= 0 ? ' vazio-pl' : ''}" data-pal="${esc(p.id)}" ${saldo(p) <= 0 ? 'hidden' : ''}><span class="n">${esc(p.serie || 'sem código')}</span><span class="d">${p.posicao ? esc(p.posicao) + ' · ' : ''}recebido ${fmtD(p.recebido_em)}</span><span class="q">${fmtQ(Math.max(0, saldo(p)), n)}<small>de ${p.caixas} cx</small></span></button>`).join('')}
        ${vz ? `<button type="button" class="lnk" data-vazios style="padding:6px 10px">Mostrar ${vz} pallet(s) já esvaziado(s)</button>` : ''}</div>`; }).join('')}
  </section>`;
}

/* ---------------- Entregas (movimentos) ---------------- */
const podeApagar = m => edita() || (estoque() && String(m.por || '').toLowerCase() === String(NV.usuario.email || '').toLowerCase() && Date.now() - new Date(m.em) < 864e5);
// id: de um movimento; se ele é parte de uma entrega para vários locais, desfaz a entrega inteira
async function desfazer(id) {
  const m = MOV.find(x => x.id === id); if (!m) return; const ms = m.entrega ? MOV.filter(x => x.entrega === m.entrega) : [m];
  const pl = palDe(m.pallet), volta = ms.reduce((s, x) => s + (x.tipo === 'devolucao' || x.tipo === 'ajuste' ? x.pecas : 0), 0);
  if (pl && volta > saldo(pl)) { toast('Não dá para desfazer: essas peças já saíram de novo do pallet e o saldo ficaria negativo. Desfaça antes a saída.', 8000); return; }
  if (!await perguntar('Desfazer ' + (ms.length > 1 ? 'esta entrega (' + ms.length + ' locais, ' : 'este movimento (' + TIPOS[m.tipo].toLowerCase() + ' de ') + fmtQ(ms.reduce((a, x) => a + x.pecas, 0), pcx(pl || {})) + ')? O saldo do pallet volta como estava.')) return;
  const { error } = await sb.from('cer_movs').delete().eq(m.entrega ? 'entrega' : 'id', m.entrega || m.id); if (error) toast('Não foi possível: ' + erroMsg(error), 7000); else toast('Movimento desfeito.'); await recarregar();
}
function renderEntregas() {
  const B = $('tabBody');
  const pavs = [...new Set(MOV.map(m => m.pavimento).filter(Boolean))].sort((a, b) => ordPav(a) - ordPav(b));
  const pess = [...new Set(MOV.map(m => m.funcionario_nome).filter(Boolean))].sort();
  const vis = MOV.filter(m => (!F.pav || m.pavimento === F.pav) && (!F.func || m.funcionario_nome === F.func) && (!F.tipo || m.tipo === F.tipo));
  // uma entrega para vários locais vira um cartão só (m.locais = as linhas dela)
  const grupos = []; const porEnt = new Map();
  vis.forEach(m => { if (m.entrega) { if (porEnt.has(m.entrega)) { const g = porEnt.get(m.entrega); g.locais.push(m); g.pecasT += m.pecas; return; } const g = Object.assign({}, m, { locais: [m], pecasT: m.pecas }); porEnt.set(m.entrega, g); grupos.push(g); }
    else grupos.push(Object.assign({}, m, { locais: [m], pecasT: m.pecas })); });
  const dias = new Map(); grupos.forEach(m => { const d = diaDe(m.em); if (!dias.has(d)) dias.set(d, []); dias.get(d).push(m); });
  const locTxt = m => m.locais.length > 1 ? m.locais.length + ' locais: ' + m.locais.map(x => (x.unidade || x.pavimento) + (x.unidade && ambientesDe(x.unidade).length > 1 ? ' ' + String(x.ambiente || '').replace(/^Banheiro\s*/i, '') : '')).join(', ') + ' · ' + [...new Set(m.locais.map(x => x.pavimento))].join(', ') : destTxt(m);
  desenho(B, `<div class="filtros">
      <select class="fsel${F.tipo ? ' on' : ''}" id="fTipo" aria-label="Tipo"><option value="">Todos os movimentos</option>${Object.entries(TIPOS).map(([k, t]) => `<option value="${k}" ${F.tipo === k ? 'selected' : ''}>${k === 'devolucao' ? 'Devoluções' : t + 's'}</option>`).join('')}</select>
      <select class="fsel${F.pav ? ' on' : ''}" id="fPav" aria-label="Pavimento"><option value="">Todos os pavimentos</option>${pavs.map(n => `<option ${n === F.pav ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <select class="fsel${F.func ? ' on' : ''}" id="fFunc" aria-label="Pessoa"><option value="">Todas as pessoas</option>${pess.map(n => `<option ${n === F.func ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
    </div>
    ${vis.length ? [...dias.entries()].map(([d, ms]) => `<section class="dia"><h3>${d === diaDe(new Date()) ? 'Hoje' : fmtD(d + 'T12:00:00')}</h3>${ms.map(m => { const p = palDe(m.pallet) || {}, n = p.id ? pcx(p) : 6, oQue = esc(TIPOS[m.tipo].toLowerCase() + ' de ' + fmtQ(m.pecasT, n) + (m.funcionario_nome ? ', ' + m.funcionario_nome : '') + (m.unidade || m.pavimento ? ', ' + (m.unidade || m.pavimento) : ''));
        return `<div class="mv ${m.tipo}"><span class="h">${fmtH(m.em)}</span><span class="t">${m.tipo === 'entrega' ? esc(m.funcionario_nome || 'Sem pessoa') + ' · ' + esc(locTxt(m)) + (m.etapa ? ' <span class="tag">' + ETAPAS[m.etapa] + '</span>' : '') : TIPOS[m.tipo] + (m.unidade || m.pavimento ? ' · ' + esc(destTxt(m)) : '')}
          <small>${esc(plt(p))} · ${esc(partidaTxt(p))} · por ${esc(nomeDe(m.por))}${m.obs ? ' · ' + esc(m.obs) : ''}${m.excecao ? ' · <b style="color:var(--bad)">outra partida liberada pela Engenharia: ' + esc(m.excecao) + '</b>' : ''}</small></span>
          <span style="display:grid;justify-items:end"><span class="q">${m.tipo === 'devolucao' ? '+' : ''}${fmtQ(m.pecasT, n)}</span>${edita() && m.tipo === 'entrega' ? `<button type="button" class="x" data-cor="${esc(m.id)}" aria-label="Corrigir ${oQue}">Corrigir</button>` : ''}${podeApagar(m) ? `<button type="button" class="x" data-del="${esc(m.id)}" aria-label="Desfazer ${oQue}">Desfazer</button>` : ''}</span></div>`; }).join('')}</section>`).join('')
      : `<div class="vazio"><h3>${MOV.length ? 'Nenhum movimento com estes filtros' : 'Nenhuma entrega registrada'}</h3><p class="muted" style="margin:0">${estoque() ? 'Para entregar, toque em <b>Ler etiqueta</b> e aponte o celular para o código do pallet.' : 'As entregas do almoxarifado aparecem aqui.'}</p></div>`}`);
  B.querySelectorAll('[data-cor]').forEach(b => b.onclick = () => corrigirEntrega(b.dataset.cor));
  $('fTipo').onchange = e => { F.tipo = e.target.value; renderEntregas(); };
  $('fPav').onchange = e => { F.pav = e.target.value; renderEntregas(); };
  $('fFunc').onchange = e => { F.func = e.target.value; renderEntregas(); };
  B.querySelectorAll('[data-del]').forEach(b => b.onclick = () => desfazer(b.dataset.del));
}

/* ---------------- Apartamentos: entregue × estimado ---------------- */
function situacao(pav, un, e) {
  const d = noDestino(pav, un, e.ambiente), est = totalEst(e), lim = limCx(est, pcx({ produto: e.produto }));
  const k = d.pecas <= 0 ? '' : d.pecas > lim ? 'acima' : d.pecas >= est ? 'ok' : 'parcial';
  return { d, est, k, mist: d.partidas.size > 1 };
}
const quanto = (s, np) => s.d.pecas ? fmtQ(s.d.pecas, np) + ' de ' + Math.ceil(s.est / np) + ' cx' : s.est ? Math.ceil(s.est / np) + ' cx · nada entregue' : 'nada a entregar';   // fornecida pelo cliente
// "Piso ✓ · Parede falta 4 cx" (só quando o ambiente tem as etapas e já recebeu algo)
function etapaTxt(pav, un, e) {
  const x = faltas(pav, un, e.ambiente, e.produto); if (!x || !x.et || x.d.pecas <= 0 || x.total === 0) return '';
  const np = pcx({ produto: e.produto }), q = v => v ? 'falta ' + fmtQ(v, np) : '✓';
  return `<small class="et"><span class="${x.piso ? '' : 'okk'}">Piso ${q(x.piso)}</span> · <span class="${x.parede ? '' : 'okk'}">Parede ${q(x.parede)}</span></small>`;
}
function renderAptos() {
  const B = $('tabBody'); const n = +((PROD[0] || PROD0).pecas_cx) || 6;
  const pavs = CFG.pavimentos.filter(p => (p.unidades || []).some(u => ambientesDe(u).length) || ambientesDe(null).length);
  let nOk = 0, nPar = 0, nAc = 0, nMist = 0, nTot = 0;
  const html = pavs.slice().reverse().map(p => {   // de cima para baixo, como nas outras telas
    const cel = [];
    for (const u of p.unidades || []) for (const e of ambientesDe(u)) { const s = situacao(p.nome, u, e); nTot++; if (s.k === 'ok') nOk++; else if (s.k === 'parcial') nPar++; else if (s.k === 'acima') nAc++; if (s.mist) nMist++;
      const np = pcx({ produto: e.produto });
      cel.push(`<button type="button" class="ap ${s.k}${s.mist ? ' mist' : ''}" data-ap='${esc(JSON.stringify([p.nome, u, e.ambiente]))}'><b>${esc(u)}${ambientesDe(u).length > 1 ? ' · ' + esc(e.ambiente.replace(/^Banheiro\s*/i, '') || e.ambiente) : ''}</b><small>${quanto(s, np)}${s.mist ? ' · <b style="color:var(--bad)">2 partidas</b>' : ''}</small>${etapaTxt(p.nome, u, e)}</button>`); }
    for (const e of ambientesDe(null)) { const s = situacao(p.nome, '', e); nTot++; const np = pcx({ produto: e.produto });
      cel.push(`<button type="button" class="ap ${s.k}${s.mist ? ' mist' : ''}" data-ap='${esc(JSON.stringify([p.nome, '', e.ambiente]))}'><b>${esc(e.ambiente)}</b><small>${quanto(s, np)}</small></button>`); }
    return cel.length ? `<section class="pav"><h3>${esc(p.nome)}</h3><div class="aps">${cel.join('')}</div></section>` : '';
  }).join('');
  // entregas para destinos fora do cadastro (ex.: apartamento digitado)
  B.innerHTML = EST.length ? `<div class="resumo q4"><div class="kpi bom"><b>${nOk}</b><span>ambientes completos</span></div><div class="kpi"><b>${nPar}</b><span>com entrega parcial</span></div>
      <div class="kpi${nAc ? ' ruim' : ''}"><b>${nAc}</b><span>acima do estimado</span></div><div class="kpi${nMist ? ' ruim' : ''}"><b>${nMist}</b><span>com duas partidas (tonalidade/lote)</span></div></div>
    <div class="leg2"><span><i style="background:var(--line)"></i>Nada entregue</span><span><i style="background:var(--warn)"></i>Parcial</span><span><i style="background:var(--ok)"></i>Completo</span><span><i style="background:var(--bad)"></i>Acima do estimado</span></div>
    ${html || '<div class="vazio"><h3>Nenhum apartamento cadastrado</h3><p class="muted" style="margin:0">Os apartamentos de cada pavimento vêm do cadastro das Pendências (Listas e regras → Pavimentos). O ambiente é ligado pelo final do apartamento (ex.: 401 → final 01).</p></div>'}`
    : `<div class="vazio"><h3>Sem estimativa</h3><p class="muted" style="margin:0">Cadastre em <b>Configurações (engrenagem) → Estimativa de cerâmicas</b> quanto vai em cada ambiente para comparar com o que foi entregue.</p></div>`;
  B.querySelectorAll('[data-ap]').forEach(b => b.onclick = () => { const [p, u, a] = JSON.parse(b.dataset.ap); fichaDestino(p, u, a); });
}
function fichaDestino(pav, un, amb) {
  const e = estDe(un, amb), d = noDestino(pav, un, amb), np = e ? pcx({ produto: e.produto }) : 6, est = e ? totalEst(e) : 0;
  const troca = !e || !e.produto ? [] : [...new Set([...d.partidas.values()].filter(p => p.produto !== e.produto).map(p => prodDe(p.produto).nome))];
  openSheet((un ? 'Apto ' + un : pav) + ' · ' + amb, `<div style="display:grid;gap:12px">
    ${e ? `<div class="tot"><span>Estimado: <b>${est} peças (${fmtCx(est, np)})</b>${+e.perda ? ' · com ' + n2(e.perda) + '% de perda' : ''}</span><span>Entregue: <b>${d.pecas} peças (${fmtQ(d.pecas, np)})</b>${d.pecas > limCx(est, np) ? ' · <b style="color:var(--bad)">' + (d.pecas - est) + ' peças acima</b>' : d.pecas > est ? ' · ' + (d.pecas - est) + ' peças de sobra da última caixa' : d.pecas < est ? ' · faltam ' + (est - d.pecas) + ' peças' : ''}</span></div>` : ''}
    ${troca.length ? `<div class="aviso2 bad"><b>Este ambiente recebeu ${troca.map(x => esc(x)).join(' e ')}, que não está previsto aqui.</b> Se foi engano, corrija ou desfaça a entrega.</div>` : ''}
    ${d.partidas.size > 1 ? `<div class="aviso2 bad"><b>Este ambiente recebeu ${d.partidas.size} partidas diferentes.</b> Tonalidade, tamanho ou lote diferentes no mesmo ambiente podem dar diferença de cor ou de junta. Confira antes de assentar.<br>${[...d.partidas.values()].map(p => esc(partidaTxt(p))).join('<br>')}</div>` : ''}
    ${(() => { const x = e ? faltas(pav, un, amb, e.produto) : null; if (!x || !x.et) return '';
      const lin = (t, est, falta) => `<span>${t}: estimado <b>${est} peças (${fmtQ(est, np)})</b> · ${falta ? 'falta <b>' + fmtQ(falta, np) + '</b>' : '<b style="color:var(--ok)">entregue ✓</b>'}</span>`;
      return `<div class="tot">${lin('Piso', x.et.piso, x.piso)}${lin('Parede e rodapé', x.et.parede, x.parede)}</div>`; })()}
    <h4 style="margin:0;font:700 1rem var(--f-disp)">Movimentos (${d.movs.length})</h4>
    ${d.movs.length ? d.movs.map(m => { const p = palDe(m.pallet) || {}; return `<div class="mv ${m.tipo}"><span class="h">${fmtD(m.em)}</span><span class="t">${TIPOS[m.tipo]}${m.etapa ? ' <span class="tag">' + ETAPAS[m.etapa] + '</span>' : ''}${m.funcionario_nome ? ' · ' + esc(m.funcionario_nome) : ''}<small>${esc(plt(p))} · ${esc(partidaTxt(p))}${m.obs ? ' · ' + esc(m.obs) : ''}</small></span><span style="display:grid;justify-items:end"><span class="q">${fmtQ(m.pecas, np)}</span>${edita() && m.tipo === 'entrega' ? `<button type="button" class="x" data-cor="${esc(m.id)}">Corrigir</button>` : ''}</span></div>`; }).join('') : '<p class="muted" style="margin:0">Nada entregue ainda.</p>'}
    ${edita() && d.movs.some(m => m.tipo === 'entrega') ? '<p class="muted" style="margin:0;font-size:.82rem">Para corrigir onde uma entrega foi usada, toque em <b>Corrigir</b> nela.</p>' : ''}</div>`, '');
  $('ovlB').querySelectorAll('[data-cor]').forEach(b => b.onclick = () => corrigirEntrega(b.dataset.cor));
  if (NOVA) NOVA.noDestino(pav, un, amb);
}

/* ---------------- Corrigir uma entrega: como ela foi usada de fato ----------------
   Ex.: entregue como "banheiro completo" para 401 suíte, 401 social, 402 e 403, mas usada
   no piso de todos os banheiros do andar. Só Engenharia e administradores.
   - Monta-se a distribuição como numa entrega: etapa, andar e locais; as peças de cada local
     saem sozinhas (o que o local precisa naquela etapa) e nunca passam do total da entrega.
   - O que sobrar: voltou ao estoque (volta para o saldo do pallet) ou ficou no último local.
   - Data, pessoa e pallet continuam os da entrega; a observação guarda como era. */
function corrigirEntrega(movId) {
  const m1 = MOV.find(m => m.id === movId); if (!m1) return;
  const orig = MOV.filter(m => m.tipo === 'entrega' && (m1.entrega ? m.entrega === m1.entrega : m.id === m1.id));
  const ids = new Set(orig.map(m => m.id)), p = palDe(m1.pallet) || {}, prod = p.produto, n = pcx(p);
  const T = orig.reduce((a, m) => a + m.pecas, 0), base = MOV.filter(m => !ids.has(m.id));
  const rotLocal = (un, amb) => un ? un + (ambientesDe(un, prod).length > 1 || !estDe(un, amb, prod) ? ' · ' + (String(amb || '').replace(/^Banheiro\s*/i, '') || amb) : '') : amb;
  const etTxt = et => et === 'completo' ? 'Banheiro completo' : ETAPAS[et];
  // distribuição atual (começa como está registrada)
  let L = orig.map(m => ({ pav: m.pavimento || '', un: m.unidade || '', amb: m.ambiente || '', etapa: m.etapa || 'completo', pc: m.pecas }));
  const A = { etapa: 'piso', pav: m1.pavimento || '', sel: [] };
  let sobra = 'estoque'; const novos = [], novoGrupo = uuid();   // números das linhas incluídas: os mesmos se salvar de novo depois de uma falha
  const virt = lista => base.concat(lista.map(r => ({ tipo: 'entrega', pecas: r.pc, pavimento: r.pav, unidade: r.un || null, ambiente: r.amb, etapa: r.etapa === 'completo' ? null : r.etapa, pallet: p.id })));
  const precisa = (d, et, lista) => { const x = faltas(d.pav, d.un, d.amb, prod, virt(lista)); if (!x) return null; return et === 'completo' || !x.et ? x.total : x[et]; };
  const K = d => destK(d.pav, d.un, d.amb) + '|' + d.etapa;
  const desenhar = () => {
    const usado = L.reduce((a, r) => a + r.pc, 0), resta = T - usado;
    // prévia do que vai ser incluído: cada local recebe o que precisa, até acabar a entrega
    const previa = []; let rr = resta;
    for (const d of A.sel) { const q = Math.min(precisa(d, A.etapa, L.concat(previa)) || 0, rr); if (q > 0) { previa.push(Object.assign({}, d, { etapa: A.etapa, pc: q })); rr -= q; } }
    const locais = []; if (A.pav) { for (const u of unidadesDe(A.pav)) for (const e of ambientesDe(u, prod)) locais.push({ pav: A.pav, un: u, amb: e.ambiente }); for (const e of ambientesDe(null, prod)) locais.push({ pav: A.pav, un: '', amb: e.ambiente }); }
    const chip = d => { const on = A.sel.some(x => destK(x.pav, x.un, x.amb) === destK(d.pav, d.un, d.amb)), pn = precisa(d, A.etapa, L);
      const dis = !on && (!pn || rr <= 0); return `<button type="button" class="opt" data-sel='${esc(JSON.stringify(d))}' aria-pressed="${on}" ${dis ? 'disabled style="opacity:.45"' : ''}>${esc(rotLocal(d.un, d.amb))}${pn === 0 ? ' ✓' : ''}</button>`; };
    const ult = L[L.length - 1];
    openSheet('Corrigir entrega', `<div style="display:grid;gap:12px">
      <div class="palinfo"><b>Entrega de ${fmtD(m1.em)}${m1.funcionario_nome ? ' · ' + esc(m1.funcionario_nome) : ''}</b><span>${esc(plt(p))} · ${esc(partidaTxt(p))}</span>
        <span>Total da entrega: <b>${fmtQ(T, n)}</b> (${T} peças) · registrada para ${orig.map(m => esc(rotLocal(m.unidade, m.ambiente) || m.pavimento) + ' (' + (m.etapa ? ETAPAS[m.etapa].toLowerCase() : 'completo') + ')').join(', ')}</span></div>
      <div class="fld"><span class="l">Como foi usada de fato</span>
        ${L.length ? `<div class="dist">${L.map((r, i) => `<div class="dl"><span><b>${esc(rotLocal(r.un, r.amb) || r.pav)}</b> <span class="muted">${esc(r.pav.replace(/Pavimento/i, 'Pav.'))}</span> <span class="tag">${etTxt(r.etapa)}</span></span><span class="q">${fmtQ(r.pc, n)}</span><button type="button" class="lnk" data-rm="${i}" aria-label="Tirar">×</button></div>`).join('')}</div>
          <div style="display:flex;justify-content:flex-end"><button type="button" class="lnk" id="cLimpa">Limpar tudo e montar de novo</button></div>`
          : '<p class="muted" style="margin:0">Nenhum local ainda. Escolha abaixo a etapa, o andar e os locais onde as peças foram usadas.</p>'}</div>
      <div class="tot"><span>Distribuído <b>${fmtQ(usado, n)}</b> de <b>${fmtQ(T, n)}</b></span><span>${resta > 0 ? 'Sobram <b>' + fmtQ(resta, n) + '</b> (' + resta + ' peças)' : resta === 0 ? '<b style="color:var(--ok)">Fechou com a entrega ✓</b>' : '<b style="color:var(--bad)">Passou ' + (-resta) + ' peças</b>'}</span></div>
      ${resta > 0 ? `<div class="incluir"><b>Incluir locais</b>
        <div class="fld"><span class="l">Etapa</span><div class="opts">${['piso', 'parede', 'completo'].map(k => `<button type="button" class="opt" data-et="${k}" aria-pressed="${A.etapa === k}">${etTxt(k)}</button>`).join('')}</div></div>
        <div class="fld"><span class="l">Andar</span><div class="opts">${CFG.pavimentos.map(x => `<button type="button" class="opt" data-pav="${esc(x.nome)}" aria-pressed="${A.pav === x.nome}">${esc(x.nome)}</button>`).join('')}</div></div>
        ${A.pav ? (locais.length ? `<div class="fld"><span class="l">Locais (${etTxt(A.etapa).toLowerCase()})</span><div class="opts">${locais.map(chip).join('')}</div>
          <div class="opts"><button type="button" class="lnk" id="cTodos">Marcar todos os que faltam neste andar</button></div></div>` : '<p class="muted" style="margin:0">Nenhum ambiente estimado neste andar.</p>') : ''}
        ${previa.length ? `<span class="muted" style="font-size:.85rem">${previa.map(r => esc(rotLocal(r.un, r.amb)) + ': ' + fmtQ(r.pc, n)).join(' · ')}${rr <= 0 ? ' · <b>a entrega acaba aqui</b>' : ''}</span>
          <button type="button" class="btn" id="cAdd">Incluir ${previa.length} local(is) · ${fmtQ(previa.reduce((a, r) => a + r.pc, 0), n)}</button>` : ''}</div>` : ''}
      ${resta > 0 && L.length ? `<div class="fld"><span class="l">E as ${resta} peças que sobram?</span><div class="opts">
        <button type="button" class="opt" data-sobra="estoque" aria-pressed="${sobra === 'estoque'}">Voltaram ao estoque</button>
        <button type="button" class="opt" data-sobra="ultimo" aria-pressed="${sobra === 'ultimo'}">Ficaram com ${esc(rotLocal(ult.un, ult.amb) || ult.pav)}</button></div></div>` : ''}
    </div>`, `<span class="msg" id="cMsg"></span><button class="btn" type="button" id="cOk">Salvar correção</button>`, true);
    const B = $('ovlB'), re = () => { const y = B.scrollTop; desenhar(); $('ovlB').scrollTop = y; };
    B.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { L.splice(+b.dataset.rm, 1); re(); });
    if ($('cLimpa')) $('cLimpa').onclick = () => { L = []; A.sel = []; re(); };
    B.querySelectorAll('[data-et]').forEach(b => b.onclick = () => { A.etapa = b.dataset.et; A.sel = []; re(); });
    B.querySelectorAll('[data-pav]').forEach(b => b.onclick = () => { A.pav = b.dataset.pav; re(); });
    B.querySelectorAll('[data-sel]').forEach(b => b.onclick = () => { const d = JSON.parse(b.dataset.sel), k = destK(d.pav, d.un, d.amb), i = A.sel.findIndex(x => destK(x.pav, x.un, x.amb) === k); if (i >= 0) A.sel.splice(i, 1); else A.sel.push(d); re(); });
    if ($('cTodos')) $('cTodos').onclick = () => { for (const d of locais) if ((precisa(d, A.etapa, L) || 0) > 0 && !A.sel.some(x => destK(x.pav, x.un, x.amb) === destK(d.pav, d.un, d.amb))) A.sel.push(d); re(); };
    if ($('cAdd')) $('cAdd').onclick = () => { for (const r of previa) { const i = L.findIndex(x => K(x) === K(r)); if (i >= 0) L[i].pc += r.pc; else L.push(r); } A.sel = []; re(); };
    B.querySelectorAll('[data-sobra]').forEach(b => b.onclick = () => { sobra = b.dataset.sobra; re(); });
    $('cOk').onclick = async () => {
      const erro = t => { $('cMsg').className = 'msg err'; $('cMsg').textContent = t; };
      if (!L.length) return erro('Inclua ao menos um local (ou use Desfazer na lista de entregas para cancelar a entrega).');
      const fim = L.map(r => Object.assign({}, r)), resta2 = T - fim.reduce((a, r) => a + r.pc, 0);
      if (resta2 < 0) return erro('A distribuição passou do total da entrega.');
      if (resta2 > 0 && sobra === 'ultimo') fim[fim.length - 1].pc += resta2;
      const hoje = new Date().toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }), nota = 'Corrigido em ' + hoje + ' por ' + nomeDe(NV.usuario.email);
      const era = 'era ' + orig.map(m => (rotLocal(m.unidade, m.ambiente) || m.pavimento) + ' ' + (m.etapa ? ETAPAS[m.etapa].toLowerCase() : 'completo') + ' ' + m.pecas + ' pç').join(', ');
      const grupo = fim.length > 1 ? (m1.entrega || novoGrupo) : (m1.entrega || null);
      const ops = [];
      // as linhas da entrega viram os locais novos; o que faltar de linha é incluído, o que sobrar sai
      orig.forEach((m, i) => { const r = fim[i];
        if (!r) { ops.push({ ord: 0, t: rotLocal(m.unidade, m.ambiente), f: () => sb.from('cer_movs').delete().eq('id', m.id) }); return; }
        const c = { pavimento: r.pav, unidade: r.un || null, ambiente: r.amb || null, etapa: r.etapa === 'completo' ? null : r.etapa, pecas: r.pc, obs: [m.obs, nota + ' (' + era + ')'].filter(Boolean).join(' · ') };
        if (grupo && m.entrega !== grupo) ops.push({ ord: 0.5, t: rotLocal(m.unidade, m.ambiente), f: () => sb.from('cer_movs').update({ entrega: grupo }).eq('id', m.id) });
        ops.push({ ord: r.pc > m.pecas ? 4 : 1, t: rotLocal(r.un, r.amb), f: () => sb.from('cer_movs').update(c).eq('id', m.id) }); });
      const extras = Math.max(0, fim.length - orig.length);
      novos.slice(extras).forEach(id => ops.push({ ord: 0, t: 'linha de antes', f: () => sb.from('cer_movs').delete().eq('id', id) }));
      fim.slice(orig.length).forEach((r, i) => { const row = { id: novos[i] || (novos[i] = uuid()), obra: OBRA, pallet: p.id, tipo: 'entrega', pecas: r.pc, pavimento: r.pav, unidade: r.un || null, ambiente: r.amb || null, entrega: grupo,
        etapa: r.etapa === 'completo' ? null : r.etapa, funcionario: m1.funcionario || null, funcionario_nome: m1.funcionario_nome || null, obs: nota + ' (incluído; ' + era + ')' };
        ops.push({ ord: 3, t: rotLocal(r.un, r.amb), f: async () => { const up = await sb.from('cer_movs').update(row).eq('id', row.id).select('id'); return up.error || up.data.length ? up : sb.from('cer_movs').insert(row); } }); });   // já entrou numa tentativa anterior: acerta em vez de repetir
      ops.sort((a, b) => a.ord - b.ord);   // primeiro o que libera peças do pallet, depois o que soma
      $('cOk').disabled = true; let feitas = 0;
      for (const o of ops) { const { error } = await o.f();
        if (error) { await recarregar(); $('cOk').disabled = false; return erro((feitas ? 'Parte foi salva; parou em ' + o.t + ': ' : '') + (/etapa/i.test(error.message || '') ? 'falta atualizar o banco (rode o banco.sql).' : erroMsg(error))); }
        feitas++; }
      delete $('ovl').dataset.form; closeSheet(); await recarregar();
      toast('Entrega corrigida: ' + fim.length + ' local(is)' + (resta2 > 0 && sobra === 'estoque' ? ' · ' + fmtQ(resta2, n) + ' voltaram ao estoque' : '') + '.', 6000);
    };
  };
  desenhar();
}

/* ---------------- Estimativa ---------------- */
function renderEstimativa() {
  const B = $('tabBody');
  const grupos = new Map(); EST.slice().sort((a, b) => (a.ordem || 0) - (b.ordem || 0)).forEach(e => { const k = e.grupo || 'Outros'; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(e); });
  const partesNomes = arr => { const s = []; arr.forEach(e => (e.partes || []).forEach(pt => { if (!s.includes(pt.parte)) s.push(pt.parte); })); return s; };
  B.innerHTML = `${edita() ? `<div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center"><button class="btn" type="button" id="bNovaEst">+ Ambiente</button>${EST.length ? '<button class="btn ghost" type="button" id="bPerda">Margem de perda de todos</button>' : ''}<span class="muted">Toque numa linha para ajustar medidas, peças e perda.</span></div>` : ''}
    ${EST.length ? [...grupos.entries()].map(([g, es]) => { const nomes = partesNomes(es);
      const tot = { pc: 0, m2: 0, cx: 0 }; const porProd = {};
      es.forEach(e => { const pr = prodDe(e.produto), t = totalEst(e) * (+e.qtd || 0); tot.pc += t; tot.m2 += t * m2Peca(pr); porProd[pr.id || '?'] = (porProd[pr.id || '?'] || 0) + t; });
      const prods = Object.keys(porProd).map(id => prodDe(id));
      return `<section class="grupo"><h2>${esc(g)}</h2><div class="tw"><table class="es"><thead>
        <tr><th rowspan="2">Final</th><th rowspan="2">Ambiente</th><th rowspan="2">Qtd.</th>${nomes.map(nm => `<th class="g" colspan="2">${esc(nm)}</th>`).join('')}<th class="g" rowspan="2">Perda</th><th rowspan="2">Peças/un.</th><th rowspan="2">Total peças</th><th rowspan="2">Total m²</th></tr>
        <tr>${nomes.map(() => '<th class="g">Medida</th><th>Peças</th>').join('')}</tr></thead><tbody>
        ${es.map(e => { const pr = prodDe(e.produto), t = totalEst(e);
          return `<tr data-est="${esc(e.id)}"><td>${e.local === 'apto' ? esc(e.final || '—') : e.local === 'pavimento' ? 'Pav.' : e.local === 'unidade' ? 'Só ' + esc(e.final) : 'Obra'}</td><td>${esc(e.ambiente)}</td><td>${e.qtd}</td>
            ${nomes.map(nm => { const pt = (e.partes || []).find(x => x.parte === nm); if (!pt) return '<td class="g mut">—</td><td></td>';
              const man = pt.pecas != null && pt.pecas !== ''; return `<td class="g">${n2(pt.medida)} ${pt.tipo === 'linear' ? 'm' : 'm²'}</td><td>${pecasParte(pt, pr)}${man ? ' <span class="tag warn" title="Ajustado à mão (calculado: ' + pecasCalc(pt, pr) + ')">aj.</span>' : ''}</td>`; }).join('')}
            <td class="g">${+e.perda ? n2(e.perda) + '%' : '<span class="mut">0%</span>'}</td><td><b>${t}</b> <span class="mut">${fmtCx(t, +pr.pecas_cx || 6)}</span></td><td>${(t * e.qtd).toLocaleString('pt-BR')}</td><td>${n2(t * e.qtd * m2Peca(pr))}</td></tr>`; }).join('')}
        </tbody><tfoot><tr><td colspan="${3 + nomes.length * 2 + 2}">Total ${esc(g.toLowerCase())}: ${es.reduce((s, e) => s + (+e.qtd || 0), 0)} ambientes</td><td>${tot.pc.toLocaleString('pt-BR')}</td><td>${n2(tot.m2)}</td></tr></tfoot></table></div>
        ${prods.map(pr => { const pc = porProd[pr.id || '?'], n = +pr.pecas_cx || 6, cx = Math.ceil(pc / n);
          return `<p class="muted" style="margin:0">${esc(pr.nome)}: <b>${pc.toLocaleString('pt-BR')} peças</b> = <b>${cx.toLocaleString('pt-BR')} caixas</b> = <b>${n1(cx / (+pr.cx_pallet || 40))} pallets</b> (${n2(pc * m2Peca(pr))} m²)${es.some(e => !+e.perda) ? ' · <b style="color:var(--warn)">há ambientes sem margem de perda</b>' : ''}</p>`; }).join('')}</section>`; }).join('')
      : `<div class="vazio"><h3>Nenhum ambiente estimado</h3><p class="muted" style="margin:0">Cadastre cada ambiente (ex.: banheiro do final 01) com as medidas de piso, parede e rodapé. O sistema calcula as peças pelo tamanho da peça e soma a margem de perda.</p></div>`}
    <p class="muted" style="margin:0">Peças por área: área ÷ área da peça, arredondado para cima. Rodapé: a peça é cortada em tiras da altura do rodapé (60×60 com rodapé de 10 cm = 6 tiras = 3,6 m por peça). A perda é somada por ambiente.</p>`;
  if ($('bNovaEst')) $('bNovaEst').onclick = () => formEst(null);
  if ($('bPerda')) $('bPerda').onclick = formPerdaTodos;
  if (edita()) B.querySelectorAll('[data-est]').forEach(r => r.onclick = () => formEst(r.dataset.est));
  else B.querySelectorAll('[data-est]').forEach(r => r.style.cursor = 'default');
}
function formPerdaTodos() {
  openSheet('Margem de perda', `<div class="fld"><label for="pT">Perda (quebra e desperdício) para todos os ambientes, em %</label><input id="pT" type="number" min="0" max="50" step="0.5" inputmode="decimal" value="${esc(EST[0] ? EST[0].perda : 10)}"></div>
    <p class="muted" style="margin:0">Depois dá para ajustar um ambiente específico tocando na linha dele.</p>`, '<span class="msg" id="pMsg"></span><button class="btn" type="button" id="pOk">Aplicar a todos</button>', true);
  $('pOk').onclick = async () => { const v = $('pT').value === '' ? null : +$('pT').value; if (v == null || v < 0 || v >= 100) { $('pMsg').className = 'msg err'; $('pMsg').textContent = 'Informe um número entre 0 e 99.'; return; }
    $('pOk').disabled = true; const { error } = await sb.from('cer_estimativas').update({ perda: v }).eq('obra', OBRA);
    if (error) { $('pOk').disabled = false; $('pMsg').className = 'msg err'; $('pMsg').textContent = erroMsg(error); return; }
    delete $('ovl').dataset.form; closeSheet(); toast('Perda de ' + n2(v) + '% aplicada a todos os ambientes.'); await recarregar(); };
}
function formEst(id) {
  const ed = id ? EST.find(e => e.id === id) : null;
  const f = ed ? JSON.parse(JSON.stringify(ed)) : { grupo: (EST[EST.length - 1] || {}).grupo || 'Banheiros', local: 'apto', final: '', ambiente: '', qtd: 1, perda: (EST[0] || {}).perda || 0, produto: (PROD[0] || {}).id || null, obs: '',
    partes: [{ parte: 'Piso', tipo: 'area', medida: '' }, { parte: 'Parede', tipo: 'area', medida: '' }, { parte: 'Rodapé', tipo: 'linear', medida: '', altura_cm: 10 }] };
  const grupos = [...new Set(['Banheiros', 'Sacadas', 'Corredores', 'Piscina'].concat(EST.map(e => e.grupo)))];
  const finaisCad = [...new Set(CFG.pavimentos.flatMap(p => (p.unidades || []).map(finalDe)).filter(Boolean))].sort();
  const repet = fin => CFG.pavimentos.reduce((s, p) => s + (p.unidades || []).filter(u => finalDe(u) === fin).length, 0) - EST.filter(e => e.local === 'unidade' && finalDe(e.final) === fin && e.ambiente === f.ambiente).length;
  const ler = () => { const B = $('ovlB'); f.grupo = $('eG').value.trim(); f.local = $('eL').value; f.final = $('eF') ? $('eF').value.trim() : f.local === 'unidade' ? f.final : ''; f.ambiente = $('eA').value.trim(); f.qtd = Math.max(0, parseInt($('eQ').value, 10) || 0);
    f.perda = +$('eP').value || 0; f.produto = $('ePr').value || null; f.obs = $('eO').value.trim();
    B.querySelectorAll('[data-pt]').forEach(r => { const pt = f.partes[+r.dataset.pt]; pt.parte = r.querySelector('[data-k=parte]').value.trim(); pt.tipo = r.querySelector('[data-k=tipo]').value; pt.medida = num(r.querySelector('[data-k=medida]').value);
      const h = r.querySelector('[data-k=altura_cm]'); if (h) pt.altura_cm = num(h.value) || 10; else delete pt.altura_cm;
      const pc = r.querySelector('[data-k=pecas]').value.trim(); pt.pecas = pc === '' ? null : Math.max(0, parseInt(pc, 10) || 0); }); };
  const desenhar = () => {
    const pr = prodDe(f.produto), t = totalEst(f), n = +pr.pecas_cx || 6;
    openSheet(ed ? 'Ambiente: ' + (f.final ? 'final ' + f.final + ' · ' : '') + f.ambiente : 'Novo ambiente', `
      <div class="g2"><div class="fld"><label for="eG">Grupo</label><input id="eG" list="eGl" value="${esc(f.grupo)}"><datalist id="eGl">${grupos.map(g => `<option value="${esc(g)}">`).join('')}</datalist></div>
        <div class="fld"><label for="eL">Onde</label><select id="eL"><option value="apto" ${f.local === 'apto' ? 'selected' : ''}>Em cada apartamento do final</option><option value="pavimento" ${f.local === 'pavimento' ? 'selected' : ''}>Em cada pavimento (corredor…)</option><option value="obra" ${f.local === 'obra' ? 'selected' : ''}>Uma vez na obra (piscina…)</option>${f.local === 'unidade' ? '<option value="unidade" selected>Só no apartamento ' + esc(f.final) + '</option>' : ''}</select></div>
        ${f.local === 'apto' ? `<div class="fld"><label for="eF">Final do apartamento <span class="req">*</span></label><input id="eF" list="eFl" inputmode="numeric" placeholder="01" value="${esc(f.final || '')}"><datalist id="eFl">${finaisCad.map(x => `<option value="${x}">`).join('')}</datalist></div>` : ''}
        <div class="fld"><label for="eA">Ambiente <span class="req">*</span></label><input id="eA" placeholder="Banheiro, Banheiro suíte, Sacada…" value="${esc(f.ambiente)}"></div>
        <div class="fld"><label for="eQ">Quantas vezes se repete</label><input id="eQ" type="number" min="0" inputmode="numeric" value="${esc(f.qtd)}">${f.local === 'apto' && f.final && repet(f.final) && repet(f.final) !== +f.qtd ? `<span class="muted">No cadastro de pavimentos há ${repet(f.final)} apartamentos com final ${esc(f.final)}. <button type="button" class="lnk" id="eQs">Usar ${repet(f.final)}</button></span>` : ''}</div>
        <div class="fld"><label for="ePr">Produto</label><select id="ePr">${PROD.map(p => `<option value="${esc(p.id)}" ${p.id === f.produto ? 'selected' : ''}>${esc(p.nome)} (${n2(p.larg_cm)}×${n2(p.comp_cm)})</option>`).join('')}${!PROD.length ? '<option value="">Cadastre um produto em Estoque → Produtos</option>' : ''}</select></div></div>
      <div class="fld"><span class="l">Partes (medidas de um ambiente)</span><div class="partes">${f.partes.map((pt, i) => `<div class="parte" data-pt="${i}">
          <label>Parte<input data-k="parte" value="${esc(pt.parte)}" placeholder="Piso"></label>
          <label>Tipo<select data-k="tipo"><option value="area" ${pt.tipo !== 'linear' ? 'selected' : ''}>Área (m²)</option><option value="linear" ${pt.tipo === 'linear' ? 'selected' : ''}>Linear (m)</option></select></label>
          <label>${pt.tipo === 'linear' ? 'Perímetro (m)' : 'Área (m²)'}<input data-k="medida" inputmode="decimal" value="${noCampo(pt.medida)}"></label>
          ${pt.tipo === 'linear' ? `<label>Altura (cm)<input data-k="altura_cm" inputmode="decimal" value="${noCampo(pt.altura_cm ?? 10)}"></label>` : '<span></span>'}
          <label>Peças<input data-k="pecas" inputmode="numeric" placeholder="${pecasCalc(pt, pr)} (calc.)" value="${pt.pecas ?? ''}" title="Deixe vazio para usar o cálculo"></label>
          <button type="button" class="rm" data-rm="${i}" aria-label="Tirar esta parte">×</button></div>`).join('')}</div>
        <button type="button" class="lnk" id="eAdd" style="justify-self:start">+ Parte</button>
        <span class="muted">Peças: deixe vazio para usar o cálculo; preencha para ajustar à mão (ex.: paginação real).</span></div>
      <div class="fld"><label for="eP">Margem de perda (%)</label><input id="eP" type="number" min="0" max="50" step="0.5" inputmode="decimal" value="${esc(f.perda)}" style="max-width:140px"></div>
      <div class="tot"><span>Por ambiente: ${baseEst(f)} peças${+f.perda ? ' + ' + n2(f.perda) + '% = <b>' + t + ' peças</b>' : ' (<b>sem margem de perda</b>)'} · ${fmtCx(t, n)} · ${n2(t * m2Peca(pr))} m²</span>
        <span>Na obra (× ${f.qtd}): <b>${(t * f.qtd).toLocaleString('pt-BR')} peças</b> · ${Math.ceil(t * f.qtd / n)} caixas</span></div>
      <div class="fld"><label for="eO">Observação</label><textarea id="eO" placeholder="Ex.: medidas conferidas na obra em 12/11">${esc(f.obs || '')}</textarea></div>`,
      `<span class="msg" id="eMsg"></span>${ed ? '<button class="btn danger" type="button" id="eDel">Excluir</button>' : ''}<button class="btn" type="button" id="eOk">Salvar</button>`, 'medida');
    const B = $('ovlB');
    B.querySelectorAll('input,select,textarea').forEach(x => x.onchange = () => { ler(); desenhar(); });
    B.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { ler(); f.partes.splice(+b.dataset.rm, 1); desenhar(); });
    $('eAdd').onclick = () => { ler(); f.partes.push({ parte: '', tipo: 'area', medida: null }); desenhar(); };
    if ($('eQs')) $('eQs').onclick = () => { ler(); f.qtd = repet(f.final); desenhar(); };
    const msg = t => { $('eMsg').className = 'msg err'; $('eMsg').textContent = t; };
    if ($('eDel')) $('eDel').onclick = async () => { if (!await perguntar('Excluir este ambiente da estimativa?')) return; const { error } = await sb.from('cer_estimativas').delete().eq('id', ed.id); if (error) { msg(erroMsg(error)); return; } delete $('ovl').dataset.form; closeSheet(); await recarregar(); };
    $('eOk').onclick = async () => {
      ler();
      if (!f.ambiente) { msg('Diga o ambiente.'); return; } if (f.local === 'apto' && !f.final) { msg('Diga o final do apartamento (ex.: 01).'); return; }
      if (f.local === 'apto') f.final = f.final.padStart(2, '0');
      const partes = f.partes.filter(pt => pt.parte && (pt.medida || pt.pecas != null)).map(pt => { const o = { parte: pt.parte, tipo: pt.tipo, medida: pt.medida || 0 }; if (pt.tipo === 'linear') o.altura_cm = pt.altura_cm || 10; if (pt.pecas != null) o.pecas = pt.pecas; return o; });
      const row = { grupo: f.grupo || 'Outros', local: f.local, final: f.local === 'apto' || f.local === 'unidade' ? f.final : null, ambiente: f.ambiente, qtd: f.qtd, perda: f.perda, produto: f.produto, obs: f.obs || null, partes };
      $('eOk').disabled = true;
      try { if (ed) { const { error } = await sb.from('cer_estimativas').update(row).eq('id', ed.id); if (error) throw error; } else await gravarUma('cer_estimativas', Object.assign({ id: f.novoId || (f.novoId = uuid()), obra: OBRA, ordem: EST.reduce((m, e) => Math.max(m, e.ordem || 0), 0) + 1 }, row)); }
      catch (e) { $('eOk').disabled = false; msg('Não foi possível salvar: ' + erroMsg(e)); return; }
      delete $('ovl').dataset.form; closeSheet(); toast('Estimativa salva.'); await recarregar();
    };
  };
  desenhar();
}

/* ---------------- Produtos ---------------- */
function listaProdutos() {
  openSheet('Produtos', `<div style="display:grid;gap:8px">${PROD.map(p => `<button type="button" class="pl" data-pr="${esc(p.id)}" style="border:1px solid var(--line);border-radius:9px"><span class="n">${esc(p.codigo || '—')}</span><span class="d"><b style="color:var(--ink)">${esc(p.nome)}</b><br>${n2(p.larg_cm)}×${n2(p.comp_cm)} cm · ${p.pecas_cx} pç/cx · ${p.cx_pallet} cx/pallet</span><span class="q">${PAL.filter(x => x.produto === p.id).length} pallet(s)</span></button>`).join('') || '<p class="muted" style="margin:0">Nenhum produto. Ele é criado ao receber o primeiro pallet.</p>'}</div>`,
    '<button class="btn" type="button" id="prNovo">+ Produto</button>');
  $('ovlB').querySelectorAll('[data-pr]').forEach(b => b.onclick = () => edita() ? formProduto(b.dataset.pr) : toast('Só a Engenharia muda o cadastro do produto. Avise se a etiqueta estiver diferente.'));
  $('prNovo').onclick = () => formProduto(null);
}
// lê "60X60" da descrição da etiqueta
const formatoDe = nome => { const m = /(\d{2,3}(?:[.,]\d)?)\s*[xX×]\s*(\d{2,3}(?:[.,]\d)?)/.exec(nome || ''); return m ? [num(m[1]), num(m[2])] : null; };
function camposProduto(p) {
  return `<div class="g2"><div class="fld"><label for="prC">Código</label><input id="prC" inputmode="numeric" placeholder="8067005" value="${esc(p.codigo || '')}"></div>
    <div class="fld" style="grid-column:span 2"><label for="prN">Descrição (como na etiqueta) <span class="req">*</span></label><input id="prN" placeholder="SERRA AMENDOA ESM ACET 60X60R" value="${esc(p.nome || '')}"></div>
    <div class="fld"><label for="prL">Peça: largura (cm)</label><input id="prL" inputmode="decimal" value="${esc(noCampo(p.larg_cm ?? 60))}"></div><div class="fld"><label for="prW">Peça: comprimento (cm)</label><input id="prW" inputmode="decimal" value="${esc(noCampo(p.comp_cm ?? 60))}"></div>
    <div class="fld"><label for="prPc">Peças por caixa</label><input id="prPc" type="number" min="1" inputmode="numeric" value="${esc(p.pecas_cx ?? 6)}"></div><div class="fld"><label for="prCx">Caixas por pallet</label><input id="prCx" type="number" min="1" inputmode="numeric" value="${esc(p.cx_pallet ?? 40)}"></div></div>`;
}
function lerProduto() {
  return { codigo: $('prC').value.trim() || null, nome: $('prN').value.trim(), larg_cm: num($('prL').value) || 60, comp_cm: num($('prW').value) || 60,
    pecas_cx: Math.max(1, parseInt($('prPc').value, 10) || 6), cx_pallet: Math.max(1, parseInt($('prCx').value, 10) || 40) };
}
function ligarFormato() { $('prN').onchange = () => { const fm = formatoDe($('prN').value); if (fm) { $('prL').value = noCampo(fm[0]); $('prW').value = noCampo(fm[1]); } }; }
function formProduto(id) {
  const ed = id ? PROD.find(p => p.id === id) : null, novoId = uuid();
  openSheet(ed ? 'Produto' : 'Novo produto', camposProduto(ed || {}), `<span class="msg" id="prMsg"></span>${ed && edita() && !PAL.some(p => p.produto === ed.id) ? '<button class="btn danger" type="button" id="prDel">Excluir</button>' : ''}<button class="btn" type="button" id="prOk">Salvar</button>`, true);
  ligarFormato();
  if ($('prDel')) $('prDel').onclick = async () => { if (!await perguntar('Excluir este produto?')) return; const { error } = await sb.from('cer_produtos').delete().eq('id', ed.id); if (error) { $('prMsg').className = 'msg err'; $('prMsg').textContent = erroMsg(error); return; } delete $('ovl').dataset.form; await recarregar(); listaProdutos(); };
  $('prOk').onclick = async () => { const row = lerProduto(); if (!row.nome) { $('prMsg').className = 'msg err'; $('prMsg').textContent = 'Escreva a descrição.'; return; }
    try { if (ed) { const { error } = await sb.from('cer_produtos').update(row).eq('id', ed.id); if (error) throw error; } else await gravarUma('cer_produtos', Object.assign({ id: novoId, obra: OBRA }, row)); }
    catch (e) { $('prMsg').className = 'msg err'; $('prMsg').textContent = erroMsg(e); return; } delete $('ovl').dataset.form; await recarregar(); listaProdutos(); };
}

/* ---------------- Pallet: ficha e recebimento ---------------- */
const CAMPOS_ETQ = [['qualidade', 'Qualidade (QUAL)', 'A'], ['tonalidade', 'Tonalidade (TON)', '5007'], ['tamanho', 'Tamanho/calibre (TAM)', '2'], ['lote', 'Lote', '0903857']];
const CAMPOS_MAIS = [['mar', 'MAR', '037'], ['tp', 'TP', '073'], ['pack', 'PACK', '006517'], ['ordem_fab', 'OF (ordem de fabricação)', '00441112'], ['turno', 'Turno', 'C'], ['fabricado', 'Data de fabricação', '22/08/26 01:02'], ['peso', 'Peso (kg)', '1524']];
function fichaPallet(id) {
  const p = palDe(id); if (!p) { closeSheet(); return; }
  const pr = prodDe(p.produto), n = pcx(p), s = saldo(p), movs = MOV.filter(m => m.pallet === p.id);
  openSheet(plt(p), `<div style="display:grid;gap:12px">
    <div class="palinfo"><b>${esc(pr.nome)}</b><span class="tags"><span class="tag">${esc(partidaTxt(p))}</span>${p.qualidade ? `<span class="tag${p.qualidade !== 'A' ? ' warn' : ''}">Qual ${esc(p.qualidade)}</span>` : ''}</span>
      <span>Saldo: <b>${fmtQ(Math.max(0, s), n)}</b> de ${p.caixas} cx${s <= 0 ? ' · <b style="color:var(--muted)">pallet vazio</b>' : ''}</span></div>
    ${p.foto ? `<img class="etq" data-foto="${esc(p.foto)}" alt="Foto da etiqueta">` : ''}
    <dl class="dados">${[['Série (código)', p.serie], ...CAMPOS_ETQ.map(c => [c[1], p[c[0]]]), ...CAMPOS_MAIS.map(c => [c[1], p[c[0]]]), ['Posição no depósito', p.posicao], ['Nota fiscal', p.nf], ['Recebido', fmtD(p.recebido_em) + ' por ' + nomeDe(p.recebido_por)], ['Observação', p.obs]]
      .filter(x => x[1] != null && x[1] !== '').map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    <h4 style="margin:0;font:700 1rem var(--f-disp)">Movimentos (${movs.length})</h4>
    ${movs.length ? movs.map(m => `<div class="mv ${m.tipo}"><span class="h">${fmtD(m.em)}</span><span class="t">${TIPOS[m.tipo]}${m.funcionario_nome ? ' · ' + esc(m.funcionario_nome) : ''}${m.unidade || m.pavimento ? ' · ' + esc(destTxt(m)) : ''}<small>por ${esc(nomeDe(m.por))}${m.obs ? ' · ' + esc(m.obs) : ''}</small></span><span class="q">${fmtQ(m.pecas, n)}</span></div>`).join('') : '<p class="muted" style="margin:0">Nenhuma entrega deste pallet ainda.</p>'}</div>`,
    estoque() ? `<button class="btn ghost" type="button" id="pEd">Editar dados</button>${s > 0 ? '<button class="btn ghost" type="button" id="pQb">Quebra</button>' : ''}<button class="btn ghost" type="button" id="pDv">Devolução</button>${s > 0 ? '<button class="btn" type="button" id="pEnt">Entregar</button>' : ''}` : '');
  $('ovl').dataset.pal = p.id;
  $('ovlB').querySelectorAll('img[data-foto]').forEach(img => NV.blobUrl(img.dataset.foto).then(u => { img.src = u; }).catch(() => img.remove()));
  if ($('pEd')) $('pEd').onclick = () => formPallet(p.id, {});
  if ($('pEnt')) $('pEnt').onclick = () => formMov(p.id, 'entrega');
  if ($('pDv')) $('pDv').onclick = () => formMov(p.id, 'devolucao');
  if ($('pQb')) $('pQb').onclick = () => formMov(p.id, 'quebra');
}
function formPallet(id, pre) {
  const ed = id ? palDe(id) : null;
  const f = Object.assign(ed ? JSON.parse(JSON.stringify(ed)) : { produto: (PAL[0] || {}).produto || (PROD[0] || {}).id || '', caixas: '' }, pre || {});
  let foto = null;   // { blob, url } nova foto da etiqueta
  let novoProd = !PROD.length; const ids = { prod: uuid(), pal: uuid() };
  const ultimo = PAL.find(p => p.id !== (ed && ed.id));
  const desenhar = () => {
    const pr = prodDe(f.produto);
    openSheet(ed ? 'Editar ' + plt(ed) : 'Receber pallet', `
      <p class="muted" style="margin:0">Copie os dados da etiqueta do pallet. A <b>tonalidade</b>, o <b>tamanho</b> e o <b>lote</b> são o que importa para não misturar peças no mesmo ambiente.</p>
      <div class="fld"><span class="l">Produto <span class="req">*</span></span>${novoProd ? camposProduto(Object.assign({}, f._np || {})) + (PROD.length ? '<button type="button" class="lnk" id="fpProdVolta" style="justify-self:start">Escolher um produto já cadastrado</button>' : '')
        : `<select id="fpProd">${PROD.map(p => `<option value="${esc(p.id)}" ${p.id === f.produto ? 'selected' : ''}>${esc(p.nome)}${p.codigo ? ' · ' + esc(p.codigo) : ''}</option>`).join('')}</select><button type="button" class="lnk" id="fpProdNovo" style="justify-self:start">+ Outro produto (primeira vez que chega)</button>`}</div>
      <div class="fld"><label for="fpSerie">Código da etiqueta (série)</label><div style="display:flex;gap:8px"><input id="fpSerie" inputmode="numeric" placeholder="1006107494" value="${esc(f.serie || '')}"><button class="btn ghost" type="button" id="fpLer">Ler código</button></div>
        <span class="muted">É o número embaixo do código quadrado. Com ele, a entrega é só ler o código.</span></div>
      ${!ed && ultimo ? `<button type="button" class="lnk" id="fpCopia" style="justify-self:start">Copiar tonalidade, tamanho e lote do último pallet (${esc(plt(ultimo))}: ${esc(partidaTxt(ultimo))})</button>` : ''}
      <div class="g2">${CAMPOS_ETQ.map(([k, t, ph]) => `<div class="fld"><label for="fp_${k}">${t}${['tonalidade', 'tamanho', 'lote'].includes(k) ? ' <span class="req">*</span>' : ''}</label><input id="fp_${k}" placeholder="${ph}" value="${esc(f[k] || '')}"></div>`).join('')}
        <div class="fld"><label for="fpCx">Caixas no pallet <span class="req">*</span></label><input id="fpCx" type="number" min="1" inputmode="numeric" placeholder="${esc(novoProd ? 40 : pr.cx_pallet)}" value="${esc(f.caixas || '')}"></div>
        <div class="fld"><label for="fpPos">Posição no depósito</label><input id="fpPos" placeholder="Ex.: fila B, 3º" value="${esc(f.posicao || '')}"></div></div>
      <div class="fld"><span class="l">Foto da etiqueta</span><div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center">${foto ? `<img class="etq" src="${foto.url}" alt="Foto nova" style="max-height:120px">` : f.foto ? `<img class="etq" data-foto="${esc(f.foto)}" alt="Foto da etiqueta" style="max-height:120px">` : ''}
        <label class="addarq">${foto || f.foto ? 'Trocar foto' : '📷 Tirar foto da etiqueta'}<input type="file" accept="image/*" capture="environment" id="fpFoto"></label></div></div>
      <details class="mais"><summary>Mais dados da etiqueta e nota fiscal</summary><div class="g2">${CAMPOS_MAIS.map(([k, t, ph]) => `<div class="fld"><label for="fp_${k}">${t}</label><input id="fp_${k}" placeholder="${ph}" value="${esc(noCampo(f[k]))}"></div>`).join('')}
        <div class="fld"><label for="fpNf">Nota fiscal</label><input id="fpNf" value="${esc(f.nf || '')}"></div></div>
        <div class="fld" style="margin-top:10px"><label for="fpObs">Observação</label><textarea id="fpObs" placeholder="Ex.: 2 caixas amassadas na chegada">${esc(f.obs || '')}</textarea></div></details>`,
      `<span class="msg" id="fpMsg"></span>${ed && edita() && !MOV.some(m => m.pallet === ed.id) ? '<button class="btn danger" type="button" id="fpDel">Excluir</button>' : ''}<button class="btn" type="button" id="fpOk">${ed ? 'Salvar' : 'Registrar pallet'}</button>`, true);
    const B = $('ovlB');
    B.querySelectorAll('img[data-foto]').forEach(img => NV.blobUrl(img.dataset.foto).then(u => { img.src = u; }).catch(() => img.remove()));
    if (novoProd) ligarFormato();
    if ($('fpProdNovo')) $('fpProdNovo').onclick = () => { ler(); novoProd = true; desenhar(); };
    if ($('fpProdVolta')) $('fpProdVolta').onclick = () => { ler(); novoProd = false; desenhar(); };
    if ($('fpProd')) $('fpProd').onchange = () => { ler(); desenhar(); };
    if ($('fpCopia')) $('fpCopia').onclick = () => { ler(); for (const k of ['produto', 'qualidade', 'tonalidade', 'tamanho', 'lote', 'mar', 'tp', 'ordem_fab', 'turno', 'fabricado']) if (ultimo[k] != null) f[k] = ultimo[k]; novoProd = false; desenhar(); toast('Copiado. Confira com a etiqueta deste pallet.'); };
    $('fpLer').onclick = async () => { ler(); const c = await lerCodigo('Leia o código da etiqueta'); if (c) { f.serie = c; desenhar(); } };
    $('fpFoto').onchange = async ev => { const a = ev.target.files && ev.target.files[0]; if (!a) return; ler();
      try { const b = await fotoGeoOu(a); if (foto) URL.revokeObjectURL(foto.url); foto = { blob: b, url: URL.createObjectURL(b) };
        // a foto também serve para ler o código, se ainda não tem
        if (!f.serie) { const c = await decodificarArquivo(a).catch(() => null); if (c) { f.serie = c; toast('Código lido da foto: ' + c); } }
      } catch (e) { toast('Não foi possível usar a foto: ' + (e.message || e)); } desenhar(); };
    if ($('fpDel')) $('fpDel').onclick = async () => { if (!await perguntar('Excluir este pallet?')) return; const { error } = await sb.from('cer_pallets').delete().eq('id', ed.id); if (error) { msg(erroMsg(error)); return; } delete $('ovl').dataset.form; closeSheet(); await recarregar(); };
    $('fpOk').onclick = salvar;
  };
  const ler = () => {
    if (novoProd && $('prN')) f._np = lerProduto(); if ($('fpProd')) f.produto = $('fpProd').value;
    f.serie = $('fpSerie').value.trim(); [...CAMPOS_ETQ, ...CAMPOS_MAIS].forEach(([k]) => { const x = $('fp_' + k); if (x) f[k] = x.value.trim(); });
    f.caixas = $('fpCx').value; f.posicao = $('fpPos').value.trim(); if ($('fpNf')) f.nf = $('fpNf').value.trim(); if ($('fpObs')) f.obs = $('fpObs').value.trim();
  };
  const msg = t => { $('fpMsg').className = 'msg err'; $('fpMsg').textContent = t; };
  async function salvar() {
    ler();
    const cx = parseInt(f.caixas, 10) || (novoProd ? (f._np && f._np.cx_pallet) : prodDe(f.produto).cx_pallet);
    const falta = []; if (novoProd && !(f._np && f._np.nome)) falta.push('descrição do produto'); if (!novoProd && !f.produto) falta.push('produto');
    if (!f.tonalidade) falta.push('tonalidade'); if (!f.tamanho) falta.push('tamanho'); if (!f.lote) falta.push('lote'); if (!cx) falta.push('caixas');
    if (falta.length) { msg('Falta: ' + falta.join(', ') + '.'); return; }
    if (f.serie && PAL.some(p => p.serie === f.serie && p.id !== (ed && ed.id))) { msg('Já existe um pallet com o código ' + f.serie + '.'); return; }
    if (ed && cx * pcx(ed) < (SAI[ed.id] || 0)) { msg('Já saíram ' + fmtQ(SAI[ed.id], pcx(ed)) + ' deste pallet; as caixas não podem ser menos que isso.'); return; }
    $('fpOk').disabled = true;
    try {
      if (novoProd) f.produto = (await gravarUma('cer_produtos', Object.assign({ id: ids.prod, obra: OBRA }, f._np)))[0].id;
      const pid = ed ? ed.id : ids.pal;
      let caminho = f.foto || null;
      if (foto) { caminho = 'ceramicas/' + OBRA + '/' + pid + '-' + Date.now().toString(36) + '.jpg'; const { error } = await sb.storage.from('arquivos').upload(caminho, foto.blob, { contentType: 'image/jpeg', upsert: false }); if (error) throw error; }
      const row = { produto: f.produto, serie: f.serie || null, caixas: cx, posicao: f.posicao || null, nf: f.nf || null, obs: f.obs || null, foto: caminho, peso: num(f.peso) };
      [...CAMPOS_ETQ, ...CAMPOS_MAIS].forEach(([k]) => { if (k !== 'peso') row[k] = f[k] || null; });
      let salvo = row;
      if (ed) { const { error } = await sb.from('cer_pallets').update(row).eq('id', ed.id); if (error) throw error; } else [salvo] = await gravarUma('cer_pallets', Object.assign({ id: pid, obra: OBRA }, row));
      if (foto) { URL.revokeObjectURL(foto.url); if (f.foto) sb.storage.from('arquivos').remove([f.foto]).catch(() => {}); }
      delete $('ovl').dataset.form; await carregar(); render(); fichaPallet(pid);
      toast(ed ? 'Pallet salvo.' : (salvo.caixas !== cx ? JA_ENTROU + salvo.caixas + ' caixas. Confira em Editar dados. ' : 'Pallet registrado: ' + cx + ' caixas · ') + partidaTxt(f) + '.', 5000);
    } catch (e) { console.error(e); $('fpOk').disabled = false; msg('Não foi possível salvar: ' + erroMsg(e)); }
  }
  desenhar();
}

/* ---------------- Entrega para um ou vários locais ----------------
   - Uma partida por andar: se o andar já tem outra partida (tonalidade, tamanho ou lote)
     deste produto, os locais dele ficam bloqueados (a Engenharia pode liberar com justificativa).
   - As caixas têm que bater com o que os locais marcados ainda precisam (pela estimativa):
     nem menos (faltaria num local) nem mais (sobraria). */
// partidas deste produto que já estão no andar (entregues menos devolvidas), diferentes da do pallet
function outrasPartidas(pav, p) {
  const net = new Map();
  for (const m of MOV) { if (m.pavimento !== pav || !['entrega', 'devolucao'].includes(m.tipo)) continue; const q = palDe(m.pallet); if (!q || q.produto !== p.produto) continue;
    const k = partidaK(q); if (!net.has(k)) net.set(k, { p: q, v: 0 }); net.get(k).v += m.tipo === 'entrega' ? m.pecas : -m.pecas; }
  return [...net.entries()].filter(([k, o]) => k !== partidaK(p) && o.v > 0).map(([, o]) => o.p);
}
function formEntrega(palId, pre) {
  const p = palDe(palId); if (!p) return; if (NOVA) return NOVA.entregar(p.id, pre);
  const pr = prodDe(p.produto), n = pcx(p);
  const f = Object.assign({ ent: uuid(), ids: [], func: '', pav: ULT.pav || '', etapa: ULT.etapa || 'piso', sel: [], cx: null, cxMao: false, pc: 0, obs: '', todos: false, exc: '' }, pre);
  const assenta = FUNC.filter(x => (x.cargos || []).some(c => ASSENTA.includes(String(c).toLowerCase())));
  const K = d => destK(d.pav, d.un, d.amb);
  // quanto um local ainda precisa (peças), pela estimativa; null = sem estimativa
  // na etapa escolhida (piso, parede ou o banheiro completo)
  const precisa = d => { const x = faltas(d.pav, d.un, d.amb, p.produto); if (!x) return null; return f.etapa === 'completo' || !x.et ? x.total : x[f.etapa]; };
  const rot = d => (d.un ? d.un : 'Pav.') + (ambientesDe(d.un || null, p.produto).length > 1 || !d.un ? ' · ' + (d.un ? d.amb.replace(/^Banheiro\s*/i, '') || d.amb : d.amb) : '');
  const desenhar = () => {
    const s = saldo(p);
    const bloq = pav => outrasPartidas(pav, p);
    const N = f.sel.reduce((a, d) => a + (precisa(d) || 0), 0), B = Math.ceil(N / n - 1e-9);
    // piso e parede: a quantidade exata (caixas + peças avulsas), para o banheiro fechar sem sobra; completo: caixas fechadas
    if (!f.cxMao) { if (f.etapa === 'completo') { f.cx = f.sel.length ? B : null; f.pc = 0; } else { f.cx = f.sel.length ? Math.floor(N / n) : null; f.pc = f.sel.length ? N % n : 0; } }
    // trava do banheiro: piso + parede nunca passa do total estimado (arredondado para a caixa)
    const teto = f.sel.reduce((a, d) => { const x = faltas(d.pav, d.un, d.amb, p.produto); return a + (x ? Math.max(0, limCx(x.tot, n) - x.d.pecas) : 0); }, 0);
    const q = (f.cx || 0) * n + (f.pc || 0);
    // validação: as caixas têm que fechar com os locais (a última caixa pode sobrar umas peças)
    let ok = false, aviso = '';
    if (!f.sel.length) aviso = '';
    else if (!N) aviso = 'Os locais marcados já receberam tudo o estimado.';
    else if (q > s) aviso = `O pallet tem só ${fmtQ(s, n)}. Desmarque locais (os marcados precisam de ${fmtQ(N, n)}).`;
    else if (q > limCx(N, n)) aviso = `${fmtQ(q, n)} é mais do que os locais marcados usam (${B} cx). Marque mais locais ou diminua para ${B} cx.`;
    else if (q > teto) aviso = `Com ${fmtQ(q, n)} o banheiro passa do total estimado. O máximo para os locais marcados é ${fmtQ(teto, n)}.`;
    else if (q <= (B - 1) * n) aviso = `${fmtQ(q, n)} não cobre os locais marcados (precisam de ${B} cx). Aumente para ${B} cx ou desmarque um local.`;
    else ok = true;
    const pavAtual = f.pav ? CFG.pavimentos.find(x => x.nome === f.pav) : null, uns = pavAtual ? pavAtual.unidades || [] : [];
    const outras = f.pav ? bloq(f.pav) : [], liberadoPorExc = outras.length && edita() && f.exc.trim();
    const selDoPav = pav => f.sel.filter(d => d.pav === pav).length;
    const chip = d => { const k = K(d), on = f.sel.some(x => K(x) === k), pn = precisa(d), dis = !on && (pn === 0 || pn == null || (outras.length && !liberadoPorExc));
      return `<button type="button" class="opt" data-sel='${esc(JSON.stringify(d))}' aria-pressed="${on}" ${dis ? 'disabled style="opacity:.45"' : ''} title="${pn == null ? 'Sem estimativa' : pn === 0 ? 'Já recebeu tudo' : 'Precisa de ' + fmtQ(pn, n)}">${esc(rot(d))}${pn === 0 ? ' ✓' : ''}</button>`; };
    const locais = [];
    for (const u of uns) for (const e of ambientesDe(u, p.produto)) locais.push({ pav: f.pav, un: u, amb: e.ambiente });
    for (const e of ambientesDe(null, p.produto)) locais.push({ pav: f.pav, un: '', amb: e.ambiente });
    openSheet('Entregar', `
      <div class="palinfo"><b>${esc(plt(p))} · ${esc(pr.nome)}</b><span class="tags"><span class="tag">${esc(partidaTxt(p))}</span>${p.qualidade ? `<span class="tag${p.qualidade !== 'A' ? ' warn' : ''}">Qual ${esc(p.qualidade)}</span>` : ''}</span><span>Saldo do pallet: <b>${fmtQ(s, n)}</b></span></div>
      <div class="fld"><span class="l">Para quem <span class="req">*</span></span><div class="opts">${(f.todos || !assenta.length ? FUNC : assenta).map(x => `<button type="button" class="opt" data-func="${esc(x.id)}" aria-pressed="${f.func === x.id}">${esc(x.nome)}</button>`).join('')}
        ${assenta.length && !f.todos ? '<button type="button" class="opt" data-todos style="border-style:dashed">Outra pessoa…</button>' : ''}</div>${!FUNC.length ? '<span class="muted">Nenhum funcionário cadastrado nesta obra (Listas e regras → Funcionários).</span>' : ''}</div>
      <div class="fld"><span class="l">Para qual etapa <span class="req">*</span></span><div class="opts">${Object.entries(ETAPAS).map(([k, t]) => `<button type="button" class="opt" data-etapa="${k}" aria-pressed="${f.etapa === k}">${k === 'completo' ? 'Banheiro completo' : t}</button>`).join('')}</div>
        <span class="muted" style="font-size:.82rem">${f.etapa === 'piso' ? 'Só o piso. A parede é entregue depois, com o piso curado.' : f.etapa === 'parede' ? 'Parede e rodapé: o saldo do banheiro depois do piso.' : 'Piso e parede juntos.'}</span></div>
      <div class="fld"><span class="l">Para onde <span class="req">*</span> <span style="text-transform:none;letter-spacing:0">(marque um ou vários locais)</span></span>
        <div class="opts">${CFG.pavimentos.map(x => { const b = bloq(x.nome).length, k = selDoPav(x.nome);
          return `<button type="button" class="opt" data-pav="${esc(x.nome)}" aria-pressed="${f.pav === x.nome}"${b ? ' style="border-color:var(--bad)"' : ''}>${esc(x.nome)}${k ? ' <b>(' + k + ')</b>' : ''}${b ? ' ⛔' : ''}</button>`; }).join('')}</div></div>
      ${f.pav ? `${outras.length ? `<div class="aviso2 bad"><b>${esc(f.pav)} já recebeu outra partida deste produto:</b> ${outras.map(x => esc(partidaTxt(x))).join(' e ')}. Este pallet é <b>${esc(partidaTxt(p))}</b>. Para não misturar tonalidade no mesmo andar, este pallet não pode ir para este andar${edita() ? '.' : '. Use um pallet da mesma partida ou fale com a Engenharia.'}
          ${edita() ? `<div class="fld" style="margin-top:8px"><label for="eExc">Liberar mesmo assim (Engenharia): justificativa</label><input id="eExc" value="${esc(f.exc)}" placeholder="Ex.: partida acabou; fornecedor sem estoque"></div>` : ''}</div>` : ''}
        ${locais.length ? `<div class="fld"><span class="l">Locais no ${esc(f.pav)}</span><div class="opts">${locais.map(chip).join('')}</div>
          ${outras.length && !liberadoPorExc ? '' : '<div class="opts"><button type="button" class="lnk" id="eTodosPav">Marcar todos os que faltam neste andar</button></div>'}</div>`
          : `<p class="muted" style="margin:0">${uns.length ? 'Este produto não está previsto neste andar (engrenagem → Estimativa de cerâmicas).' : 'Este pavimento não tem apartamentos cadastrados (Listas e regras → Pavimentos).'}</p>`}
        <button type="button" class="lnk" id="eFora" style="justify-self:start">Entregar em outro lugar, onde não está previsto</button>` : ''}
      ${f.sel.length ? `<div class="tot"><span><b>${f.sel.length} local(is) marcado(s)</b> · precisam de <b>${fmtQ(N, n)}</b> (${N} peças) = <b>${B} cx</b></span>
        <span style="display:flex;flex-wrap:wrap;gap:4px 10px;font-size:.85rem">${f.sel.map(d => `<span>${esc(d.pav.replace(/Pavimento/i, 'Pav.'))} ${esc(rot(d))}: ${fmtQ(precisa(d) || 0, n)} <button type="button" class="lnk" data-tira='${esc(K(d))}' aria-label="Desmarcar" style="padding:0">×</button></span>`).join('')}</span></div>` : ''}
      <div class="fld"><span class="l">Quantidade <span class="req">*</span></span><div class="qtd"><button type="button" id="mMenos" aria-label="Menos uma caixa">−</button><input id="mCx" type="number" min="0" inputmode="numeric" value="${f.cx ?? ''}" aria-label="Caixas"><button type="button" id="mMais" aria-label="Mais uma caixa">+</button><span>caixas</span></div>
        <details class="mais"${f.pc ? ' open' : ''}><summary>Peças avulsas (caixa aberta)</summary><div class="qtd"><input id="mPc" type="number" min="0" max="${n - 1}" inputmode="numeric" value="${f.pc || ''}" aria-label="Peças avulsas"><span>peças (cada caixa tem ${n})</span></div></details>
        ${aviso ? `<div class="aviso2 bad">${aviso}</div>` : ok ? `<span class="muted" style="color:var(--ok)">✓ ${fmtQ(q, n)} fecha com os locais marcados.</span>` : '<span class="muted">Marque os locais: a quantidade é calculada pela estimativa de cada um.</span>'}</div>
      <div class="fld"><label for="mObs">Observação (opcional)</label><input id="mObs" value="${esc(f.obs)}"></div>`,
      `<span class="msg" id="mMsg"></span><button class="btn" type="button" id="mOk" ${ok && f.func ? '' : 'aria-disabled="true"'}>Registrar entrega</button>`, true);
    const Bx = $('ovlB');
    const ler = () => { f.obs = $('mObs').value.trim(); if ($('eExc')) f.exc = $('eExc').value; const c = $('mCx').value === '' ? null : Math.max(0, parseInt($('mCx').value, 10) || 0), pc = Math.max(0, Math.min(n - 1, parseInt(($('mPc') || {}).value, 10) || 0));
      if (c !== f.cx || pc !== (f.pc || 0)) { f.cx = c; f.pc = pc; f.cxMao = true; } };
    const re = () => { const y = $('ovlB').scrollTop; desenhar(); $('ovlB').scrollTop = y; };
    Bx.querySelectorAll('[data-func]').forEach(b => b.onclick = () => { ler(); f.func = b.dataset.func; re(); });
    Bx.querySelectorAll('[data-todos]').forEach(b => b.onclick = () => { ler(); f.todos = true; re(); });
    Bx.querySelectorAll('[data-pav]').forEach(b => b.onclick = () => { ler(); f.pav = b.dataset.pav; re(); });
    Bx.querySelectorAll('[data-etapa]').forEach(b => b.onclick = () => { ler(); f.etapa = b.dataset.etapa; f.sel = f.sel.filter(d => (precisa(d) || 0) > 0); f.cxMao = false; re(); });
    Bx.querySelectorAll('[data-sel]').forEach(b => b.onclick = () => { ler(); const d = JSON.parse(b.dataset.sel), k = K(d), i = f.sel.findIndex(x => K(x) === k); if (i >= 0) f.sel.splice(i, 1); else f.sel.push(d); f.cxMao = false; re(); });
    Bx.querySelectorAll('[data-tira]').forEach(b => b.onclick = () => { ler(); f.sel = f.sel.filter(x => K(x) !== b.dataset.tira); f.cxMao = false; re(); });
    if ($('eTodosPav')) $('eTodosPav').onclick = () => { ler(); if (outras.length && !liberadoPorExc) return; for (const d of locais) if ((precisa(d) || 0) > 0 && !f.sel.some(x => K(x) === K(d))) f.sel.push(d); f.cxMao = false; re(); };
    if ($('eExc')) $('eExc').oninput = () => { const tinha = !!f.exc.trim(); f.exc = $('eExc').value; if (tinha !== !!f.exc.trim()) { re(); const x = $('eExc'); x.focus(); x.setSelectionRange(x.value.length, x.value.length); } };
    if ($('eFora')) $('eFora').onclick = () => { ler(); formMov(p.id, 'fora', { func: f.func, pav: f.pav, todos: f.todos }); };
    $('mMenos').onclick = () => { ler(); f.cx = Math.max(0, (f.cx || 0) - 1); f.cxMao = true; re(); };
    $('mMais').onclick = () => { ler(); f.cx = (f.cx || 0) + 1; f.cxMao = true; re(); };
    $('mCx').oninput = $('mPc').oninput = () => { ler(); re(); };
    $('mOk').onclick = async () => {
      ler(); const erro = t => { $('mMsg').className = 'msg err'; $('mMsg').textContent = t; };
      if (!f.func) return erro('Escolha para quem.');
      if (!f.sel.length) return erro('Marque ao menos um local.');
      if (!ok) return erro(aviso || 'Confira a quantidade.');
      // a mesma partida em cada andar marcado (a Engenharia pode liberar com justificativa)
      const pavsBloq = [...new Set(f.sel.map(d => d.pav))].filter(pv => bloq(pv).length);
      if (pavsBloq.length && !(edita() && f.exc.trim())) return erro('Outra partida já está em: ' + pavsBloq.join(', ') + '. Desmarque esses locais.');
      // reparte as peças: cada local recebe o que falta, e a sobra da última caixa fica no último
      const q2 = (f.cx || 0) * n + (f.pc || 0); let resta = q2; const ent = f.ent, fu = FUNC.find(x => x.id === f.func);
      const rows = f.sel.map((d, i) => { const dar = i === f.sel.length - 1 ? resta : Math.min(precisa(d) || 0, resta); resta -= dar;
        const x = faltas(d.pav, d.un, d.amb, p.produto), et = f.etapa !== 'completo' && x && x.et ? f.etapa : null;
        return { id: f.ids[i] || (f.ids[i] = uuid()), obra: OBRA, pallet: p.id, tipo: 'entrega', pecas: dar, pavimento: d.pav, unidade: d.un || null, ambiente: d.amb, entrega: ent, etapa: et,
          funcionario: fu ? fu.id : null, funcionario_nome: fu ? fu.nome : null, obs: f.obs || null, excecao: pavsBloq.includes(d.pav) ? f.exc.trim() : null }; }).filter(r => r.pecas > 0);
      $('mOk').disabled = true;
      let salvo; try { salvo = await gravarUma('cer_movs', rows, 'entrega'); }
      catch (error) { $('mOk').disabled = false; return erro(/etapa/i.test(error.message || '') ? 'Falta atualizar o banco: rode o banco.sql no Supabase (entrega por etapa).' : 'Não foi possível: ' + erroMsg(error)); }
      ULT.pav = f.pav; ULT.etapa = f.etapa;
      delete $('ovl').dataset.form; closeSheet(); await recarregar();
      const saiu = salvo.reduce((s, r) => s + r.pecas, 0), chave = l => l.map(r => destK(r.pavimento, r.unidade, r.ambiente) + r.pecas + (r.funcionario || '')).sort().join();
      if (chave(salvo) !== chave(rows)) { toast(JA_ENTROU + fmtQ(saiu, n) + ' para ' + (salvo[0].funcionario_nome || '?') + REFAZ, 9000); return; }
      toast('Entregue (' + (f.etapa === 'completo' ? 'banheiro completo' : ETAPAS[f.etapa].toLowerCase()) + '): ' + fmtQ(q2, n) + ' para ' + (fu ? fu.nome : '') + ' · ' + rows.length + ' local(is): ' + rows.map(r => (r.unidade || r.pavimento) + (ambientesDe(r.unidade || null, p.produto).length > 1 ? ' ' + r.ambiente.replace(/^Banheiro\s*/i, '') : '')).join(', ') + '.', 6000);
    };
  };
  desenhar();
}

/* ---------------- Devolução, quebra e entrega em outro lugar ----------------
   Outro lugar: onde o produto não está previsto. É escolha à parte, com motivo, e fica com o nome do lugar + FORA:
   assim não conta como piso nem parede de nenhum ambiente (nem na tela, nem no banco) e a Engenharia vê. */
const FORA = ' (fora do previsto)';
function formMov(palId, tipo, pre) {
  if (tipo === 'entrega') return formEntrega(palId);
  const p = palDe(palId); if (!p) return;
  const pr = prodDe(p.produto), n = pcx(p), fora = tipo === 'fora';
  const f = Object.assign({ id: uuid(), func: '', nome: '', pav: '', un: '', amb: '', motivo: '', cx: null, pc: 0, obs: '', todos: false }, pre);
  const assenta = FUNC.filter(x => (x.cargos || []).some(c => ASSENTA.includes(String(c).toLowerCase())));
  // devolução: os ambientes do produto e os que receberam este pallet
  const ambsDe = un => fora ? [] : [...new Set(ambientesDe(un || null, p.produto).map(e => e.ambiente).concat(MOV.filter(m => m.pallet === p.id && m.tipo === 'entrega' && m.pavimento === f.pav && (m.unidade || '') === (un || '')).map(m => m.ambiente)))].filter(Boolean);
  // o lugar digitado é um dos previstos: a saída é a entrega normal dele, que desconta e respeita o limite
  const previstos = () => fora && f.pav && f.amb ? C.lugarPrevisto(f.amb, ambientesDe(f.un || null, p.produto).map(e => e.ambiente)) : [];
  const avisoPrev = () => previstos().map(a => `<div class="aviso2 bad"><b>Este produto está previsto em ${esc(f.un || f.pav)}, ${esc(a)}.</b> Use a entrega normal, que desconta do que falta ali. <button type="button" class="btn" data-normal="${esc(a)}">Ir para a entrega normal</button></div>`).join('');
  const desenhar = () => {
    const s = saldo(p), uns = f.pav ? unidadesDe(f.pav) : [], ambs = f.pav ? ambsDe(f.un) : [];
    if (f.pav && ambs.length === 1 && (f.un || !uns.length)) f.amb = ambs[0];
    const qt = (f.cx || 0) * n + (f.pc || 0), outras = fora && f.pav ? outrasPartidas(f.pav, p) : [], quem = f.func ? (FUNC.find(x => x.id === f.func) || {}).nome : f.nome;
    openSheet({ fora: 'Entregar em outro lugar', devolucao: 'Devolução ao estoque', quebra: 'Registrar quebra' }[tipo], `
      <div class="palinfo"><b>${esc(plt(p))} · ${esc(pr.nome)}</b><span class="tags"><span class="tag">${esc(partidaTxt(p))}</span>${p.qualidade ? `<span class="tag${p.qualidade !== 'A' ? ' warn' : ''}">Qual ${esc(p.qualidade)}</span>` : ''}</span><span>Saldo do pallet: <b>${fmtQ(s, n)}</b></span></div>
      ${fora ? `<div class="aviso2"><b>Este produto não está previsto no lugar que você vai escolher.</b> A entrega fica registrada como fora do previsto: não conta como piso nem parede do apartamento, e a Engenharia fica sabendo.</div>
      <div class="fld"><span class="l">Para quem <span class="req">*</span></span>${quem ? `<div class="quem"><b>${esc(quem)}</b><button type="button" class="lnk" id="mTroca" style="margin-left:auto">Trocar</button></div>` : `<div class="opts">${(f.todos || !assenta.length ? FUNC : assenta).map(x => `<button type="button" class="opt" data-func="${esc(x.id)}" aria-pressed="false">${esc(x.nome)}</button>`).join('')}
        ${assenta.length && !f.todos ? '<button type="button" class="opt" data-todos style="border-style:dashed">Outra pessoa…</button>' : ''}</div>`}</div>` : ''}
      ${tipo !== 'quebra' ? `<div class="fld"><span class="l">${fora ? 'Para onde <span class="req">*</span>' : 'Voltou de onde (opcional)'}</span><div class="opts">${CFG.pavimentos.map(x => `<button type="button" class="opt" data-pav="${esc(x.nome)}" aria-pressed="${f.pav === x.nome}">${esc(x.nome)}</button>`).join('')}</div></div>
        ${f.pav ? (uns.length ? `<div class="fld"><span class="l">Apartamento</span><div class="opts">${uns.map(u => `<button type="button" class="opt" data-un="${esc(u)}" aria-pressed="${f.un === u}">${esc(u)}</button>`).join('')}${fora || ambsDe('').length ? `<button type="button" class="opt" data-un="" aria-pressed="${!f.un && (fora || !!f.amb)}">Áreas do pavimento</button>` : ''}</div></div>`
          : `<div class="fld"><label for="mUn">Apartamento</label><input id="mUn" inputmode="numeric" placeholder="Ex.: 201" value="${esc(f.un)}"></div>`) : ''}
        ${f.pav && ambs.length > 1 && (f.un || !uns.length || f.amb) ? `<div class="fld"><span class="l">Qual ambiente <span class="req">*</span></span><div class="opts">${ambs.map(a => `<button type="button" class="opt" data-amb="${esc(a)}" aria-pressed="${f.amb === a}">${esc(a)}</button>`).join('')}</div></div>` : ''}` : ''}
      ${fora ? `<div class="g2"><div class="fld"><label for="mAmb">Qual lugar <span class="req">*</span></label><input id="mAmb" placeholder="Ex.: Banheiro, Depósito" value="${esc(f.amb)}"></div><div class="fld"><label for="mMot">Por quê? <span class="req">*</span></label><input id="mMot" placeholder="Ex.: peça trocada pela Engenharia" value="${esc(f.motivo)}"></div></div><div id="mPrev" role="status">${avisoPrev()}</div>` : ''}
      ${outras.length ? `<div class="aviso2 bad"><b>${esc(f.pav)} já recebeu outra partida deste produto:</b> ${outras.map(x => esc(partidaTxt(x))).join(' e ')}. Este pallet é ${esc(partidaTxt(p))}. ${edita() ? 'Se registrar, o motivo fica como a sua liberação.' : 'Use um pallet da mesma partida ou fale com a Engenharia.'}</div>` : ''}
      <div class="fld"><span class="l">Quantidade <span class="req">*</span></span><div class="qtd"><button type="button" id="mMenos" aria-label="Menos uma caixa">−</button><input id="mCx" type="number" min="0" inputmode="numeric" value="${f.cx ?? ''}" aria-label="Caixas"><button type="button" id="mMais" aria-label="Mais uma caixa">+</button><span>caixas</span></div>
        <details class="mais"${f.pc ? ' open' : ''}><summary>Peças avulsas (caixa aberta)</summary><div class="qtd"><input id="mPc" type="number" min="0" max="${n - 1}" inputmode="numeric" value="${f.pc || ''}" aria-label="Peças avulsas"><span>peças (cada caixa tem ${n})</span></div></details>
        ${qt ? `<span class="muted">${qt} peças · ${n2(qt * m2Peca(pr))} m²</span>` : ''}
        ${tipo !== 'devolucao' && qt > s ? `<div class="aviso2 bad">O pallet tem só ${fmtQ(s, n)}.</div>` : ''}</div>
      <div class="fld"><label for="mObs">Observação${tipo === 'quebra' ? ' (onde/como quebrou)' : ' (opcional)'}</label><input id="mObs" value="${esc(f.obs)}" placeholder="${tipo === 'quebra' ? 'Ex.: caixa caiu no transporte' : ''}"></div>`,
      `<span class="msg" id="mMsg"></span><button class="btn${tipo === 'quebra' ? ' danger' : ''}" type="button" id="mOk">${{ fora: 'Registrar entrega', devolucao: 'Registrar devolução', quebra: 'Registrar quebra' }[tipo]}</button>`, true);
    const B = $('ovlB');
    const ler = () => { f.cx = $('mCx').value === '' ? null : Math.max(0, parseInt($('mCx').value, 10) || 0); f.pc = Math.max(0, Math.min(n - 1, parseInt(($('mPc') || {}).value, 10) || 0)); f.obs = $('mObs').value.trim(); if ($('mUn')) f.un = $('mUn').value.trim(); if (fora) { f.amb = $('mAmb').value.trim(); f.motivo = $('mMot').value.trim(); } };
    const toca = (s, fn) => B.querySelectorAll(s).forEach(b => b.onclick = () => { ler(); fn(b); desenhar(); });
    toca('[data-func]', b => { f.func = b.dataset.func; }); toca('[data-todos]', () => { f.todos = true; }); toca('#mTroca', () => { f.nome = f.func = ''; });
    toca('[data-pav]', b => { if (f.pav !== b.dataset.pav) { f.pav = b.dataset.pav; f.un = ''; if (!fora) f.amb = ''; } });
    toca('[data-un]', b => { f.un = b.dataset.un; if (!fora) f.amb = ''; }); toca('[data-amb]', b => { f.amb = b.dataset.amb; });
    toca('#mMenos', () => { f.cx = Math.max(0, (f.cx || 0) - 1); }); toca('#mMais', () => { f.cx = (f.cx || 0) + 1; });
    const liga = () => B.querySelectorAll('[data-normal]').forEach(b => b.onclick = () => { ler(); const d = { pav: f.pav, un: f.un, amb: b.dataset.normal }; delete $('ovl').dataset.form; closeSheet(); formEntrega(p.id, { func: f.func, nome: f.nome, pav: f.pav, etapa: 'completo', sel: [d] }); }); liga();
    if (fora) $('mAmb').oninput = () => { ler(); $('mPrev').innerHTML = avisoPrev(); liga(); };
    if ($('mUn')) $('mUn').oninput = () => { ler(); if (!fora) f.amb = ''; desenhar(); };
    $('mCx').oninput = $('mPc').oninput = () => { ler(); desenhar(); };
    $('mOk').onclick = async () => {
      ler(); const q = (f.cx || 0) * n + (f.pc || 0), ms = $('mMsg'); const erro = t => { ms.className = 'msg err'; ms.textContent = t; };
      if (fora && !f.func && !f.nome) return erro('Escolha para quem.');
      if (fora && !f.pav) return erro('Escolha o pavimento.');
      if (fora && !f.amb) return erro('Diga qual lugar.');
      if (previstos().length) return erro('Este produto está previsto aí: use a entrega normal.');
      if (fora && !f.motivo) return erro('Diga por quê.');
      if (f.pav && ambs.length > 1 && !f.amb && f.un) return erro('Escolha o ambiente.');
      if (!q) return erro('Informe a quantidade.');
      if (tipo !== 'devolucao' && q > saldo(p)) return erro('O pallet tem só ' + fmtQ(saldo(p), n) + '.');
      $('mOk').disabled = true;
      const fu = FUNC.find(x => x.id === f.func), nome = fu ? fu.nome : f.nome || null;
      const row = { id: f.id, obra: OBRA, pallet: p.id, tipo: fora ? 'entrega' : tipo, pecas: q, pavimento: f.pav || null, unidade: f.un || null, ambiente: f.amb ? f.amb + (fora ? FORA : '') : null, funcionario: fu ? fu.id : null, funcionario_nome: nome, obs: f.obs || null };
      if (fora) Object.assign(row, { motivo: f.motivo, excecao: outras.length && edita() ? f.motivo : null });
      let salvo; try { [salvo] = await gravarUma('cer_movs', row); } catch (error) { $('mOk').disabled = false; return erro('Não foi possível: ' + erroMsg(error)); }
      delete $('ovl').dataset.form; closeSheet(); await recarregar();
      toast(salvo.pecas !== q ? JA_ENTROU + fmtQ(salvo.pecas, n) + REFAZ : fora ? 'Entregue: ' + fmtQ(q, n) + ' para ' + nome + ' · ' + destTxt(row) + '.' : tipo === 'devolucao' ? 'Devolução registrada: ' + fmtQ(q, n) + ' voltaram ao pallet.' : 'Quebra registrada: ' + fmtQ(q, n) + '.', 5000);
    };
  };
  desenhar();
}

/* ======================= leitor do código da etiqueta ======================= */
// O código quadrado é um DataMatrix. Android (Chrome) lê com o leitor do próprio navegador;
// no iPhone (e onde não houver) usa a biblioteca zxing-wasm.
const ZX = 'https://cdn.jsdelivr.net/npm/zxing-wasm@3.1.5/dist/iife/reader/index.js';
const ZX_WASM = 'https://cdn.jsdelivr.net/npm/zxing-wasm@3.1.5/dist/reader/zxing_reader.wasm';
let detectorP = null;
function carregarScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('sem internet para carregar o leitor')); document.head.appendChild(s); }); }
function detector() {
  if (detectorP) return detectorP;
  detectorP = (async () => {
    if ('BarcodeDetector' in window) try {
      const fs = await window.BarcodeDetector.getSupportedFormats();
      if (fs.includes('data_matrix')) { const d = new window.BarcodeDetector({ formats: ['data_matrix', 'qr_code'] }); return async cv => { const r = await d.detect(cv); return r[0] ? r[0].rawValue : null; }; }
    } catch (e) {}
    if (!window.ZXingWASM) await carregarScript(ZX);
    window.ZXingWASM.setZXingModuleOverrides({ locateFile: (f, pre) => f.endsWith('.wasm') ? ZX_WASM : pre + f });
    return async cv => { const id = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height);
      const r = await window.ZXingWASM.readBarcodes(id, { formats: ['DataMatrix', 'QRCode'], tryHarder: true, maxNumberOfSymbols: 1 }); return r[0] && r[0].isValid !== false ? r[0].text : null; };
  })();
  detectorP.catch(() => { detectorP = null; });
  return detectorP;
}
const limpar = t => String(t || '').trim();
async function decodificarArquivo(arq) {
  const url = URL.createObjectURL(arq); const img = new Image();
  try { await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; }); } finally { setTimeout(() => URL.revokeObjectURL(url), 2000); }
  const det = await detector();
  for (const lado of [1600, 2400, 1000]) {
    const sc = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight)); const cv = document.createElement('canvas');
    cv.width = Math.round(img.naturalWidth * sc); cv.height = Math.round(img.naturalHeight * sc); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const t = await det(cv).catch(() => null); cv.width = cv.height = 0; if (t) return limpar(t);
  }
  return null;
}
// abre a câmera e devolve o texto do código (ou null se cancelar)
function lerCodigo(dica) {
  return new Promise(resolve => {
    const box = $('scan'), v = $('scanV'), st = $('scanSt'); let fim = false, stream = null, t = null;
    box.querySelector('.dica').textContent = dica || 'Aponte para o código quadrado da etiqueta do pallet';
    const acabar = val => { if (fim) return; fim = true; clearTimeout(t); if (stream) stream.getTracks().forEach(x => x.stop()); v.srcObject = null; box.hidden = true; $('scanF').value = ''; resolve(val ? limpar(val) : null); };
    box.hidden = false; st.textContent = 'Abrindo a câmera…';
    $('scanX').onclick = () => acabar(null);
    $('scanD').onclick = async () => { const x = await pedir('Número embaixo do código (ex.: 1006107494):'); if (x && x.trim()) acabar(x); };
    $('scanF').onchange = async ev => { const a = ev.target.files && ev.target.files[0]; if (!a) return; st.textContent = 'Lendo a foto…';
      const c = await decodificarArquivo(a).catch(e => { st.textContent = 'Não foi possível: ' + (e.message || e); return null; });
      if (c) acabar(c); else if (!fim) st.textContent = 'Não achei o código na foto. Tente mais perto, com a etiqueta inteira e sem reflexo, ou digite o número.'; };
    const cv = document.createElement('canvas');
    const ciclo = async det => {
      if (fim) return;
      if (v.readyState >= 2 && v.videoWidth) {
        const sc = Math.min(1, 1280 / Math.max(v.videoWidth, v.videoHeight)); cv.width = Math.round(v.videoWidth * sc); cv.height = Math.round(v.videoHeight * sc);
        cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
        try { const c = await det(cv); if (c) { if (navigator.vibrate) navigator.vibrate(80); acabar(c); return; } } catch (e) {}
      }
      t = setTimeout(() => ciclo(det), 220);
    };
    (async () => {
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('câmera indisponível neste navegador');
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        if (fim) { stream.getTracks().forEach(x => x.stop()); return; }
        v.srcObject = stream; await v.play().catch(() => {});
        st.textContent = 'Procurando o código…';
        const det = await detector(); ciclo(det);
      } catch (e) { if (!fim) st.textContent = 'Sem câmera ao vivo (' + (e.message || e.name || e) + '). Use "Tirar foto da etiqueta" ou digite o número.'; }
    })();
  });
}
// botão principal: lê a etiqueta e abre a entrega (ou o recebimento, se o pallet ainda não existe)
async function lerEtiqueta() {
  if (NOVA) return NOVA.ler();
  const c = await lerCodigo(); if (!c) return;
  const p = PAL.find(x => x.serie === c || (x.serie && c.includes(x.serie)));
  if (!p) {
    openSheet('Pallet não cadastrado', `<p style="margin:0">O código <b>${esc(c)}</b> ainda não está no estoque.</p><p class="muted" style="margin:0">Se o pallet acabou de chegar, registre o recebimento com os dados da etiqueta. Da próxima vez, ler este código já abre a entrega.</p>`,
      '<button class="btn ghost" type="button" id="nlOutro">Ler outro</button><button class="btn" type="button" id="nlRec">Receber este pallet</button>');
    $('nlOutro').onclick = () => { closeSheet(); lerEtiqueta(); };
    $('nlRec').onclick = () => formPallet(null, { serie: c });
    return;
  }
  if (saldo(p) <= 0) { toast(plt(p) + ' está vazio (já saiu tudo). Para devolver peças a ele, abra o pallet no Estoque.', 6000); fichaPallet(p.id); return; }
  formMov(p.id, 'entrega');
}

/* ---------------- janelas ---------------- */
function openSheet(t, body, foot, form) { C.janela($('ovl'), t, body, foot, form, NOVA && NOVA.arruma); }
function closeSheet() { const o = $('ovl'); o.hidden = true; $('ovlB').innerHTML = ''; $('ovlF').innerHTML = ''; delete o.dataset.form; delete o.dataset.pal; render(); }
$('ovl').addEventListener('click', ev => { if (ev.target === $('ovl') && !$('ovl').dataset.form) closeSheet(); });
$('ovlX').onclick = () => C.fecharJanela($('ovl'), perguntar, closeSheet);
document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !NOVA) { if (!$('viewer').hidden) { $('viewer').hidden = true; return; } if (!$('ovl').hidden && !$('ovl').dataset.form) closeSheet(); } });
$('viewer').onclick = () => { $('viewer').hidden = true; };
$('viewerX').onclick = ev => { ev.stopPropagation(); $('viewer').hidden = true; };
document.addEventListener('click', ev => { const img = ev.target.closest('img.etq'); if (!img || !img.src) return; $('viewerImg').src = img.src; $('viewer').hidden = false; });

const fotoGeoOu = async a => { if (window.FotoGeo) { try { return (await FotoGeo.processar(a, { origem: 'auto', avisar: t => toast(t, 7000) })).blob; } catch (e) { console.warn('foto-geo', e); } } return comprimir(a); };
async function comprimir(arq) {
  const url = URL.createObjectURL(arq); const img = new Image();
  try { await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('não foi possível ler a imagem')); img.src = url; }); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 2000); }
  for (const lado of [1600, 1200, 900]) {
    const sc = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(img.naturalWidth * sc)); cv.height = Math.max(1, Math.round(img.naturalHeight * sc));
    const ctx = cv.getContext('2d'); if (!ctx) continue;
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    const b = await new Promise(r => { try { cv.toBlob(r, 'image/jpeg', .8); } catch (e) { r(null); } });
    cv.width = cv.height = 0;
    if (b && b.size) return b;
  }
  if (/jpe?g/i.test(arq.type) && arq.size < 8e6) return arq;
  throw new Error('não foi possível reduzir a foto');
}

/* ======================= início ======================= */
(async function iniciar() {
  NV = await (window.NUVEM_PRONTA || Promise.resolve(null));
  if (NOVA && NV && !NV.podeVer('ceramica')) return NOVA.pronta(null);
  if (!NV) { $('main').innerHTML = '<div class="vazio"><h3>Precisa do banco online</h3><p class="muted" style="margin:0">O estoque de cerâmicas é compartilhado pela equipe e precisa do Supabase configurado no config.js.</p></div>'; return; }
  sb = NV.cliente; OBRA = NV.obraId;
  try { await carregar(); }
  catch (e) {
    if (e.naoTem) { $('main').innerHTML = '<div class="vazio"><h3>Obra não encontrada</h3><a class="btn" href="index.html" style="text-decoration:none">Ver as obras</a></div>'; return; }
    if (e.banco) { $('main').innerHTML = '<div class="vazio"><h3>Falta preparar o banco</h3><p class="muted" style="margin:0">Rode o arquivo <b>banco.sql</b> no Supabase (SQL Editor) e recarregue a página.</p></div>'; return; }
    $('main').innerHTML = `<div class="vazio"><h3>Não foi possível carregar</h3><p class="muted" style="margin:0">${esc(e.message || e)}</p><button class="btn" onclick="location.reload()">Recarregar</button></div>`; return;
  }
  if (!NOVA) { $('obraNome').textContent = OBRA_NOME; document.title = OBRA_NOME + ' · Cerâmicas';
  $('fab').onclick = lerEtiqueta;
  $('bEst').onclick = () => { TAB = 'estimativa'; render(); window.scrollTo(0, 0); }; }
  const q = new URLSearchParams(location.search);
  if (['estoque', 'entregas', 'aptos', 'estimativa'].includes(q.get('aba'))) TAB = q.get('aba');
  if (NOVA) await NOVA.pronta({ get PROD() { return PROD; }, get EST() { return EST; }, get PAL() { return PAL; }, get MOV() { return MOV; }, get FUNC() { return FUNC; }, get PAVS() { return CFG.pavimentos; }, ASSENTA, ETAPAS, JA_ENTROU, REFAZ,
    estoque, edita, nomeDe, erroMsg, saldo, prodDe, palDe, pcx, fmtQ, partidaTxt, partidaK, plt, destK, destTxt, finalDe, ambientesDe, estDe, totalEst, noDestino, faltas, outrasPartidas, situacao, podeApagar, desfazer, gravarUma, recarregar,
    renderEstoque, renderEntregas, renderAptos, renderEstimativa, fichaPallet, fichaDestino, formPallet, formMov, formProduto, listaProdutos, openSheet, closeSheet, uuid, num, n2 });
  render();
  // carrega o leitor em segundo plano (a primeira leitura fica rápida)
  if (estoque()) setTimeout(() => detector().catch(() => {}), 1500);
  try { sb.channel('cer-' + OBRA).on('postgres_changes', { event: '*', schema: 'public', table: 'cer_movs', filter: 'obra=eq.' + OBRA }, () => { clearTimeout(iniciar.t); iniciar.t = setTimeout(() => AppObra.quandoVisivel(recarregar), 500); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'cer_pallets', filter: 'obra=eq.' + OBRA }, () => { clearTimeout(iniciar.t); iniciar.t = setTimeout(() => AppObra.quandoVisivel(recarregar), 500); }).subscribe(); } catch (e) {}
})();
})();
