/* =====================================================================
   Modificações dos apartamentos
   - A Engenharia registra a modificação pedida pelo comprador e diz quais
     serviços ela afeta (com a instrução para a equipe de cada ofício).
   - Aprovada, a equipe de cada ofício dá "Estou ciente" (ou a Engenharia
     registra que avisou pessoalmente).
   - Frentes de trabalho (serviço × pavimento): ficam no Planejamento (a data
     prevista vem do médio prazo); o aviso de frente com ciência faltando e a
     liberação continuam abrindo aqui também.
   As regras de quem vê e quem pode o quê ficam no banco (banco-instalacao.sql, passo 17).
   A versão nova (novo/personalizacoes.js) define window.PERS_NOVA(M): recebe as
   funções daqui e desenha a lista e a ficha; formulários e gravação são estes mesmos.
   ===================================================================== */
(function () {
'use strict';
const $ = id => document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function toast(t, ms) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, ms || 4000); }
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const hoje = () => iso(new Date());
const somaDias = (s, n) => { const [y, m, d] = s.split('-').map(Number); const x = new Date(y, m - 1, d); x.setDate(x.getDate() + n); return iso(x); };
const fmtD = s => { if (!s) return '—'; const [y, m, d] = String(s).slice(0, 10).split('-'); return d + '/' + m + '/' + y; };
const fmtDs = s => { if (!s) return ''; const [, m, d] = String(s).slice(0, 10).split('-'); return d + '/' + m; };
const fmtDH = s => { if (!s) return '—'; const d = new Date(s); return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const LO = window.ListasObra;
const NOVA = !!window.PERS_NOVA; let TELA = null;
const SEP = NOVA ? ', ' : ' · ';
const AVISO_DIAS = 7;   // frentes previstas para os próximos dias entram nos avisos
const nPers = n => n + ' modifica' + (n > 1 ? 'ções' : 'ção');

const ST = { solicitada: 'Aguardando aprovação', aprovada: 'Aprovada', executada: 'Executada', conferida: 'Conferida', cancelada: 'Cancelada' };
const SIT = [['ativas', 'Ativas', ['solicitada', 'aprovada', 'executada']], ['solicitada', 'Aguardando aprovação', ['solicitada']], ['aprovada', 'Aprovadas', ['aprovada']],
  ['executada', 'Executadas', ['executada']], ['conferida', 'Conferidas', ['conferida']], ['cancelada', 'Canceladas', ['cancelada']], ['todas', 'Todas', Object.keys(ST)]];
const PAV_PADRAO = ['Térreo', 'Pavimento 02', 'Pavimento 03', 'Pavimento 04', 'Pavimento 05', 'Pavimento 06', 'Cobertura'].map(n => ({ nome: n, unidades: [] }));

let NV = null, sb = null, OBRA = null, OBRA_NOME = '';
let L = { servico: [], disciplina: [], comodo: [] }, CFG = { pavimentos: [] };
// IMPED: o que impede cada frente ('ciencia', 'aprovacao', 'pendencia'); NOVO: o banco já tem o passo 40 (sem ele, a tela segue a regra antiga)
let PERS = [], FRENTES = [], IMPED = [], ATIV = [], NOVO = false, ENVIANDO = false, TAB = 'lista';
const F = { q: '', pav: '', sit: 'ativas', falta: false };

/* ---------------- quem pode o quê (o banco confere de novo) ---------------- */
const edita = () => NV && ['admin', 'engenharia'].includes(NV.perfil);
// Produção não edita, mas registra que a equipe foi avisada
const registraCiencia = () => edita() || (NV && NV.perfil === 'producao');
const meusOficios = () => (NV && (NV.oficios || NV.disciplinas)) || [];
const ativos = t => LO.ativos(L[t] || []).map(x => x.valor);
const nomeDe = e => NV && NV.pessoas ? NV.pessoas.nome(e) : String(e || 'alguém').split('@')[0];
const ciencia = (p, sv) => (p.pers_ciencias || []).find(c => c.servico === sv);
const faltas = p => p.status === 'aprovada' ? (p.itens || []).filter(i => !ciencia(p, i.servico)) : [];
const cientes = (p, sv) => (p.pers_ciencias || []).filter(c => c.servico === sv);
// cada pessoa da equipe confirma a sua: a ciência de um colega não vale por mim
const estouCiente = (p, sv) => NOVO ? cientes(p, sv).some(c => c.por === String(NV.usuario.email || '').toLowerCase()) : !!ciencia(p, sv);
const podeCiente = (p, i) => p.status === 'aprovada' && (registraCiencia() ? !ciencia(p, i.servico) : meusOficios().includes(i.oficio) && !estouCiente(p, i.servico));
const minhaFalta = p => !registraCiencia() && (p.itens || []).some(i => podeCiente(p, i));
const veTudo = () => registraCiencia() || NV.perfil === 'consulta';   // os outros só leem as modificações do próprio serviço
const txtCientes = (p, sv) => cientes(p, sv).map(c => `${esc(nomeDe(c.por))}${SEP}${fmtDH(c.em)}${c.obs ? SEP + esc(c.obs) : ''}`).join('; ');
const ehPdf = a => /pdf/i.test(a.tipo || '') || /\.pdf$/i.test(a.nome || a.caminho || '');
const tamTxt = n => !n ? '' : n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1).replace('.', ',') + ' MB';
// PDF: abre por link assinado (no celular abre no leitor de PDF; o blob não abre)
async function abrirArq(caminho, nome) {
  const w = window.open('', '_blank');
  try { const { data, error } = await sb.storage.from('arquivos').createSignedUrl(caminho, 3600, { download: false }); if (error || !data || !data.signedUrl) throw error || new Error('sem link');
    if (w) w.location.href = data.signedUrl; else location.href = data.signedUrl; }
  catch (e) { try { const u = await NV.blobUrl(caminho); if (w) w.location.href = u; else { const a = document.createElement('a'); a.href = u; a.download = nome || 'projeto.pdf'; a.click(); } }
    catch (e2) { if (w) w.close(); toast('Não foi possível abrir o arquivo.'); } }
}
const emUso = (caminho, exceto) => PERS.some(x => x.id !== exceto && (x.arquivos || []).some(a => a.caminho === caminho));
const irmas = p => p.status === 'cancelada' ? [] : PERS.filter(x => x.id !== p.id && x.pavimento === p.pavimento && String(x.unidade) === String(p.unidade) && x.status === p.status);
// texto "por cômodo": linhas "Cômodo: …" (de modificações unificadas) viram blocos com o cômodo em destaque,
// e linhas com "•", "-" ou ";" viram uma lista
function textoBlocos(txt, p) {
  const t = String(txt || '').trim(); if (!t) return '';
  const coms = [...new Set([...String(p.comodo || '').split(/\s*,\s*/), ...comodosDe(p.unidade)].filter(Boolean))].sort((a, b) => b.length - a.length);
  const grupos = []; let g = null;
  t.split(/\n+/).forEach(l => { l = l.trim(); if (!l) return;
    const c = coms.find(c2 => l.toLowerCase().startsWith(c2.toLowerCase() + ':'));
    if (c) { g = { c, it: [] }; grupos.push(g); l = l.slice(c.length + 1).trim(); } else if (!g) { g = { c: '', it: [] }; grupos.push(g); }
    l = l.replace(/^[•\-*–]\s*/, '').replace(/;\s*$/, '').trim(); if (l) g.it.push(l); });
  if (!grupos.some(x => x.c) && grupos.length === 1 && grupos[0].it.length === 1) return `<p class="tx-p">${esc(grupos[0].it[0])}</p>`;
  return `<div class="tx">${grupos.map(x => `<div class="tx-b">${x.c ? `<span class="tx-c">${esc(x.c)}</span>` : ''}${x.it.length > 1 ? `<ul>${x.it.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : `<p>${esc(x.it[0] || '')}</p>`}</div>`).join('')}</div>`;
}
const rotLocal = p => [p.pavimento, 'Apto ' + p.unidade, p.comodo].filter(Boolean).join(SEP);
const ordPav = n => { const i = CFG.pavimentos.findIndex(x => x.nome === n); return i < 0 ? 999 : i; };
const unidadesDe = pav => ((CFG.pavimentos.find(x => x.nome === pav) || {}).unidades) || [];
const comodosDe = u => { const r = u ? LO.tipologiaDe(CFG.regras || {}, u) : null; return r ? r.comodos.slice() : ativos('comodo'); };
const comAtual = (arr, cur) => cur && !arr.includes(cur) ? arr.concat(cur) : arr;
// equipe padrão de um serviço (Listas e regras → Serviços → Equipe padrão)
const equipeDe = sv => { const o = ((L.servico || []).find(x => x.valor === sv) || { extra: {} }).extra.oficio || ''; return o && ativos('disciplina').includes(o) ? o : ''; };   // só se o ofício existe

/* ---------------- dados ---------------- */
async function carregar() {
  const [lp, lc, lo, lpe, lfr, li] = await Promise.all([
    sb.from('pend_listas').select('tipo,valor,ordem,extra').order('ordem'),
    sb.from('pend_config').select('pavimentos,regras,listas').eq('obra', OBRA).maybeSingle(),
    NV.obras.obter(OBRA),
    NV.todas(() => sb.from('personalizacoes').select('*, pers_ciencias(*)').eq('obra', OBRA).order('numero', { ascending: false }).order('id')),
    NV.todas(() => sb.from('frentes').select('*').eq('obra', OBRA).order('id')),
    NV.todas(() => sb.rpc('frente_impedimentos', { p_obra: OBRA }).order('id').order('servico').order('pavimento'))
  ]);
  if (lpe.error) { const e = new Error(lpe.error.message); e.banco = /personalizacoes|relation|schema cache/i.test(lpe.error.message || ''); throw e; }
  if (lfr.error) throw lfr.error; const semFn = li.error && li.error.code === 'PGRST202'; if (li.error && !semFn) throw li.error;
  if (!lo) { const e = new Error('obra não encontrada'); e.naoTem = true; throw e; }
  let cfg = lc; if (cfg.error) cfg = await sb.from('pend_config').select('pavimentos').eq('obra', OBRA).maybeSingle();
  const c = cfg.data || {};
  L = LO.efetivas(LO.deTabela(lp.data || []), c.listas || null);
  CFG = { pavimentos: (c.pavimentos && c.pavimentos.length) ? c.pavimentos : PAV_PADRAO, regras: LO.normRegras ? LO.normRegras(c.regras) : (c.regras || {}) };
  OBRA_NOME = lo.nome; PERS = lpe.data || []; FRENTES = lfr.data || []; NOVO = !semFn;
  IMPED = NOVO ? li.data || [] : PERS.flatMap(p => (p.itens || []).filter(i => p.status === 'solicitada' || (p.status === 'aprovada' && !ciencia(p, i.servico)))
    .map(i => ({ servico: i.servico, pavimento: p.pavimento, tipo: p.status === 'aprovada' ? 'ciencia' : 'aprovacao', id: p.id, numero: p.numero, unidade: p.unidade, titulo: p.titulo, desde: p.atualizado_em })));
  if (NOVA) await TELA.carregou();
  else { const at = NV.podeVer('planejamento') ? await NV.todas(() => sb.from('plan_atividades').select('id,servico,pavimentos,inicio,termino').eq('obra', OBRA).eq('ativa', true).eq('concluida', false).order('id')).catch(e => ({ error: e })) : {}; if (at.error) console.warn('médio prazo', at.error); ATIV = at.data || []; }
}
async function recarregar() { try { await carregar(); render(); const o = $('ovl'); if (!o.hidden && o.dataset.det) ficha(o.dataset.det, true); if (!o.hidden && o.dataset.fr) { const [s, p] = JSON.parse(o.dataset.fr); fichaFrente(s, p); } } catch (e) { console.warn(e); } }
document.addEventListener('visibilitychange', () => { if (!document.hidden && NV) recarregar(); });

/* ---------------- frentes: o que falta em cada serviço × pavimento ---------------- */
const frenteDe = (sv, pav) => FRENTES.find(f => f.servico === sv && f.pavimento === pav) || null;
const persDaFrente = (sv, pav) => PERS.filter(p => p.pavimento === pav && ['aprovada', 'executada', 'conferida', 'solicitada'].includes(p.status) && (p.itens || []).some(i => i.servico === sv));
const faltasFrente = (sv, pav) => persDaFrente(sv, pav).filter(p => p.status === 'aprovada' && !ciencia(p, sv));
const impedDe = (sv, pav) => IMPED.filter(i => i.servico === sv && i.pavimento === pav);
// frente já liberada: o que entrou ou mudou depois da liberação
const mudouDepois = f => f && f.liberada_em ? impedDe(f.servico, f.pavimento).filter(i => i.desde > f.liberada_em) : [];
const rotImped = i => (i.tipo === 'pendencia' ? 'pendência ' : '') + '#' + i.numero + (i.unidade ? ' do apto ' + i.unidade : '');
const lista = a => a.join(', ').replace(/, ([^,]*)$/, ' e $1');
// frentes que começam em breve (ou já deviam ter começado) e ainda têm ciência faltando
// a data do médio prazo; sem atividade nele, a prevista na frente
const inicioMedio = f => ATIV.filter(a => a.servico === f.servico && (a.pavimentos || []).includes(f.pavimento)).map(a => a.inicio || a.termino).filter(Boolean).sort()[0] || f.previsto;
function frentesEmRisco(inicio = inicioMedio) {
  const lim = somaDias(hoje(), AVISO_DIAS), r = [];
  for (const f0 of FRENTES) { const f = Object.assign({}, f0, { previsto: inicio(f0) }); if (f.liberada_em || !f.previsto || f.previsto > lim) continue; const fa = faltasFrente(f.servico, f.pavimento); if (fa.length) r.push({ f, fa }); }
  return r.sort((a, b) => a.f.previsto.localeCompare(b.f.previsto));
}

/* ======================= telas ======================= */
function render() {
  if (NOVA) return TELA.render();
  const m = $('main'), risco = frentesEmRisco(), minhas = PERS.filter(minhaFalta), refazer = FRENTES.filter(f => mudouDepois(f).length);
  const nAtivas = PERS.filter(p => ['solicitada', 'aprovada', 'executada'].includes(p.status)).length;
  m.innerHTML = `<nav class="crumbs" aria-label="Caminho"><a href="index.html">Obras</a><span>›</span><a href="index.html?obra=${encodeURIComponent(OBRA)}">${esc(OBRA_NOME)}</a><span>›</span><span>Modificações</span></nav>
    <div class="tabs"><div class="seg"><button type="button" class="tab" data-tab="lista" aria-pressed="${TAB !== 'painel'}">Modificações<b>${nAtivas}</b></button><button type="button" class="tab" data-tab="painel" aria-pressed="${TAB === 'painel'}">Painel</button><a class="tab" href="planejamento.html?obra=${encodeURIComponent(OBRA)}&aba=frentes" style="text-decoration:none" title="As frentes de trabalho ficam no Planejamento">Frentes de trabalho ↗</a></div></div>
    ${risco.length || minhas.length || refazer.length ? `<div class="alertas">${refazer.slice(0, 6).map(f => { const md = mudouDepois(f); return `<button type="button" class="alerta" data-fr='${esc(JSON.stringify([f.servico, f.pavimento]))}'><span class="ic">!</span><span><b>${esc(f.servico)}, ${esc(f.pavimento)}: liberada, mas algo mudou depois</b> ${esc(lista([...new Set(md.map(rotImped))].slice(0, 8)))}<small>${md.slice(0, 4).map(i => esc(i.titulo)).join('; ')}</small></span></button>`; }).join('')}${risco.slice(0, 6).map(({ f, fa }) => `<button type="button" class="alerta" data-fr='${esc(JSON.stringify([f.servico, f.pavimento]))}'><span class="ic">!</span><span><b>${esc(f.servico)} · ${esc(f.pavimento)}</b> ${f.previsto < hoje() ? 'devia ter começado em' : 'começa em'} ${fmtD(f.previsto)} e falta a ciência da equipe em ${nPers(fa.length)}<small>${fa.map(p => 'Apto ' + esc(p.unidade) + ': ' + esc(p.titulo)).join(' · ')}</small></span></button>`).join('')}
      ${minhas.length && !edita() ? `<button type="button" class="alerta info" data-minhas><span class="ic">✓</span><span><b>${nPers(minhas.length)} ${minhas.length > 1 ? 'aguardam' : 'aguarda'} o seu “Estou ciente”</b><small>Leia o que muda em cada apartamento antes de montar.</small></span></button>` : ''}</div>` : ''}
    <div id="tabBody"></div>`;
  m.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { TAB = b.dataset.tab; render(); });
  m.querySelectorAll('[data-fr]').forEach(b => b.onclick = () => { const [s, p] = JSON.parse(b.dataset.fr); fichaFrente(s, p); });
  if (m.querySelector('[data-minhas]')) m.querySelector('[data-minhas]').onclick = () => { TAB = 'lista'; F.falta = true; F.sit = 'ativas'; render(); };
  if (TAB === 'painel') renderPainel(); else renderLista();
  $('fab').hidden = !edita() || TAB === 'painel';
}

function filtrar() {
  const sts = (SIT.find(s => s[0] === F.sit) || SIT[0])[2], q = F.q.trim().toLowerCase();
  return PERS.filter(p => sts.includes(p.status) && (!F.pav || p.pavimento === F.pav) && (!F.falta || (registraCiencia() ? faltas(p).length : minhaFalta(p)))
    && (!q || [p.numero ? '#' + p.numero : '', p.unidade, p.comodo, p.titulo, p.descricao, p.solicitante, ...(p.itens || []).map(i => i.servico + ' ' + i.oficio + ' ' + i.instrucao)].join(' ').toLowerCase().includes(q)));
}
function cardHtml(p) {
  const fa = faltas(p), cls = p.status === 'solicitada' ? 'sol' : fa.length ? 'falta' : p.status === 'aprovada' || p.status === 'executada' || p.status === 'conferida' ? 'ok' : '';
  return `<button type="button" class="card ${cls}" data-p="${esc(p.id)}">
    <span class="c-top"><span class="c-loc">#${p.numero || '—'} · Apto ${esc(p.unidade)}${p.comodo ? ' · ' + esc(p.comodo) : ''}</span><span class="st st-${p.status}">${ST[p.status]}</span></span>
    <span class="c-tit">${esc(p.titulo)}</span>
    <span class="svs">${(p.itens || []).map(i => { const c = ciencia(p, i.servico); const k = p.status !== 'aprovada' ? '' : c ? 'ok' : 'falta';
      return `<span class="sv ${k}" title="${esc(i.oficio || '')}">${k === 'ok' ? '✓ ' : ''}${esc(i.servico)}${k === 'falta' ? ': falta ciência' : ''}</span>`; }).join('')}</span>
    ${edita() && irmas(p).length ? `<span class="c-uni">⧉ Pode unificar com ${irmas(p).map(x => '#' + x.numero).join(', ')}</span>` : ''}
  </button>`;
}
function renderLista() {
  const vis = filtrar(), cnt = s => PERS.filter(p => s[2].includes(p.status)).length;
  const nFalta = PERS.filter(p => registraCiencia() ? faltas(p).length : minhaFalta(p)).length;
  const pavs = [...new Set(PERS.map(p => p.pavimento))].sort((a, b) => ordPav(a) - ordPav(b));
  const grupos = new Map(); vis.slice().sort((a, b) => ordPav(a.pavimento) - ordPav(b.pavimento) || String(a.unidade).localeCompare(String(b.unidade), 'pt', { numeric: true }) || (a.numero || 0) - (b.numero || 0))
    .forEach(p => { if (!grupos.has(p.pavimento)) grupos.set(p.pavimento, []); grupos.get(p.pavimento).push(p); });
  $('tabBody').innerHTML = `<div class="filtros">
      <label class="busca"><svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M13 13l4.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><input id="fQ" type="search" placeholder="Buscar apto, serviço ou o que muda" value="${esc(F.q)}" aria-label="Buscar"></label>
      <select class="fsel${F.sit !== 'ativas' ? ' on' : ''}" id="fSit" aria-label="Situação">${SIT.map(s => `<option value="${s[0]}" ${F.sit === s[0] ? 'selected' : ''}>${s[1]} (${cnt(s)})</option>`).join('')}</select>
      <select class="fsel${F.pav ? ' on' : ''}" id="fPav" aria-label="Pavimento"><option value="">Todos os pavimentos</option>${pavs.map(n => `<option ${n === F.pav ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
      <button type="button" class="chip" id="fFalta" aria-pressed="${F.falta}">${registraCiencia() ? 'Falta ciência' : 'Aguardando meu “ciente”'} <b>${nFalta}</b></button>
    </div>
    ${vis.length ? [...grupos.entries()].map(([pav, L2]) => `<section class="grupo"><h2>${esc(pav)}</h2><div class="lista">${L2.map(cardHtml).join('')}</div></section>`).join('')
      : `<div class="vazio"><h3>${PERS.length ? 'Nenhuma modificação com estes filtros' : 'Nenhuma modificação registrada'}</h3><p class="muted" style="margin:0">${PERS.length ? 'Mude os filtros acima.' : edita() ? 'Registre aqui as modificações pedidas pelos compradores (ex.: fechar uma porta, mudar um ponto elétrico). As equipes de cada serviço afetado precisam confirmar que estão cientes antes de montar.' : 'Quando houver modificações que afetam o seu ofício, elas aparecem aqui.'}</p>${!PERS.length && edita() ? '<button class="btn" type="button" id="bNova2">+ Nova modificação</button>' : ''}</div>`}`;
  const b = $('tabBody');
  $('fQ').oninput = e => { F.q = e.target.value; clearTimeout(renderLista.t); renderLista.t = setTimeout(() => { renderLista(); const q = $('fQ'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 250); };
  $('fSit').onchange = e => { F.sit = e.target.value; renderLista(); };
  $('fPav').onchange = e => { F.pav = e.target.value; renderLista(); };
  $('fFalta').onclick = () => { F.falta = !F.falta; renderLista(); };
  if ($('bNova2')) $('bNova2').onclick = () => formPers(null);
  b.querySelectorAll('[data-p]').forEach(x => x.onclick = () => ficha(x.dataset.p));
}

/* ---------------- Painel: cada apartamento, andar por andar ----------------
   Cinza: sem modificação · Vermelho: tem serviço a fazer (aguardando aprovação ou aprovada)
   Amarelo: executada, falta conferir · Verde: tudo conferido (feito conforme). Canceladas não contam. */
const PSIT = { sem: ['Sem modificação', '#d9dee3', '#5d6b78'], ...(NOVA ? { aprovar: ['Falta aprovar', '#5f6fb3', '#ffffff'] } : {}), fazer: ['Serviço a fazer', '#e04b3c', '#ffffff'], conferir: ['Executada, falta conferir', '#f0b429', '#3b2a00'], ok: ['Concluída (conferida)', '#2e9d5b', '#ffffff'] };
function sitApto(pav, un) {
  const ms = PERS.filter(p => p.pavimento === pav && String(p.unidade) === String(un) && p.status !== 'cancelada');
  const k = !ms.length ? 'sem' : ms.some(p => p.status === 'aprovada' || !NOVA && p.status === 'solicitada') ? 'fazer' : ms.some(p => p.status === 'solicitada') ? 'aprovar' : ms.some(p => p.status === 'executada') ? 'conferir' : 'ok';
  // conta cada cômodo como uma modificação (as unificadas juntam vários cômodos num registro só)
  const n = ms.reduce((t, p) => t + Math.max(1, String(p.comodo || '').split(/\s*,\s*/).filter(Boolean).length), 0);
  // mudança em serviço de outra equipe: a pessoa não lê a ficha, mas precisa saber que existe
  const outros = veTudo() ? [] : IMPED.filter(i => i.tipo !== 'pendencia' && i.pavimento === pav && String(i.unidade) === String(un) && !ms.some(p => p.id === i.id));
  return { k, ms, n, outros };
}
// do andar mais alto para o mais baixo, como o prédio visto de frente
const pavsPainel = () => CFG.pavimentos.filter(x => (x.unidades || []).length || PERS.some(p => p.pavimento === x.nome)).slice().reverse();
const unsPainel = pv => { const u = (pv.unidades || []).map(String); PERS.forEach(p => { if (p.pavimento === pv.nome && !u.includes(String(p.unidade))) u.push(String(p.unidade)); }); return u.sort((a, b) => a.localeCompare(b, 'pt', { numeric: true })); };
function renderPainel() {
  const pavs = pavsPainel(), cont = { sem: 0, aprovar: 0, fazer: 0, conferir: 0, ok: 0 };
  const html = pavs.map(pv => `<section class="pp"><h3>${esc(pv.nome)}</h3><div class="pps">${unsPainel(pv).map(u => { const s2 = sitApto(pv.nome, u); cont[s2.k]++;
    return `<button type="button" class="pq ${s2.k}" data-ap='${esc(JSON.stringify([pv.nome, u]))}' title="${esc(PSIT[s2.k][0])}"><b>${esc(u)}</b>${s2.n ? `<small>${nPers(s2.n)}</small>` : s2.outros.length ? '<small>outro serviço</small>' : ''}</button>`; }).join('')}</div></section>`).join('');
  const tot = cont.sem + cont.fazer + cont.conferir + cont.ok;
  $('tabBody').innerHTML = `<div class="pleg">${Object.entries(PSIT).map(([k, v]) => `<span><i style="background:${v[1]}"></i>${v[0]} <b>${cont[k]}</b></span>`).join('')}
      <button type="button" class="btn" id="bPdfPainel" style="margin-left:auto">Exportar PDF</button></div>
    <p class="muted" style="margin:0">${tot} apartamentos · ${tot - cont.sem} com modificação${veTudo() ? '' : ' do seu serviço'}. Toque num apartamento para ver as modificações dele.</p>
    ${html || '<div class="vazio"><h3>Nenhum apartamento cadastrado</h3><p class="muted" style="margin:0">Os apartamentos de cada pavimento vêm do cadastro das Pendências (Listas e regras → Pavimentos).</p></div>'}`;
  $('tabBody').querySelectorAll('[data-ap]').forEach(b => b.onclick = () => { const [pv, u] = JSON.parse(b.dataset.ap); fichaApto(pv, u); });
  $('bPdfPainel').onclick = pdfPainel;
}
function fichaApto(pav, un) {
  const s2 = sitApto(pav, un);
  openSheet('Apto ' + un + SEP + pav, `<div style="display:grid;gap:10px">${s2.k === 'sem' && !veTudo() ? '' : `<div class="pleg"><span><i style="background:${PSIT[s2.k][1]}"></i>${PSIT[s2.k][0]}</span></div>`}
    ${s2.ms.length ? `<div class="lista">${s2.ms.map(cardHtml).join('')}</div>` : `<p class="muted" style="margin:0">${veTudo() ? 'Este apartamento não tem modificação.' : 'Nenhuma modificação do seu serviço neste apartamento.' + (s2.outros.length ? '' : ' Pode haver mudança já confirmada por outra equipe: na dúvida, pergunte à Engenharia.')}</p>`}
    ${s2.outros.length ? `<div class="alerta" style="cursor:default"><span class="ic">!</span><span><b>Há mudança em outro serviço deste apartamento</b>${s2.outros.map(i => `<small>${esc(i.servico)}: ${esc(i.titulo)}${i.tipo === 'aprovacao' ? ' (ainda não aprovada)' : ''}</small>`).join('')}</span></div>` : ''}</div>`,
    edita() ? `<button class="btn" type="button" id="aNova">+ Nova modificação neste apartamento</button>` : '');
  $('ovlB').querySelectorAll('[data-p]').forEach(x => x.onclick = () => ficha(x.dataset.p));
  if ($('aNova')) $('aNova').onclick = () => { formPers(null, { pavimento: pav, unidade: un }); };
}
// PDF para imprimir e colar na parede: página 1 o painel; depois a lista dos apartamentos modificados
async function pdfPainel() {
  const b = $('bPdfPainel') || {}; b.disabled = true; b.textContent = 'Gerando…';
  try {
    if (!window.jspdf) await AppObra.lib('jspdf');
    const pdf = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
    const W = 297, H = 210, M = 12, cor = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
    const pavs = pavsPainel(), cont = { sem: 0, aprovar: 0, fazer: 0, conferir: 0, ok: 0 };
    pavs.forEach(pv => unsPainel(pv).forEach(u => cont[sitApto(pv.nome, u).k]++));
    const cab = (titulo, sub) => { pdf.setFont('helvetica', 'bold'); pdf.setFontSize(17); pdf.setTextColor(16, 52, 84); pdf.text(titulo, M, M + 6);
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(10); pdf.setTextColor(90, 104, 118); pdf.text(sub, M, M + 12);
      pdf.text('Emitido em ' + new Date().toLocaleDateString('pt-BR'), W - M, M + 6, { align: 'right' }); pdf.setDrawColor(16, 52, 84); pdf.setLineWidth(0.6); pdf.line(M, M + 15, W - M, M + 15); };
    cab('Modificações dos apartamentos' + SEP + OBRA_NOME, 'Situação de cada apartamento, andar por andar');
    // legenda
    let lx = M; const ly = M + 22; pdf.setFontSize(9.5);
    Object.entries(PSIT).forEach(([k, v]) => { pdf.setFillColor(...cor(v[1])); pdf.roundedRect(lx, ly - 3.6, 5, 5, 1, 1, 'F'); pdf.setTextColor(40, 50, 60); const t = v[0] + ' (' + cont[k] + ')'; pdf.text(t, lx + 7, ly); lx += 12 + pdf.getTextWidth(t); });
    // grade: uma linha por andar
    const maxU = Math.max(1, ...pavs.map(pv => unsPainel(pv).length)), labW = 30, top = ly + 7, areaH = H - top - M;
    const g = 1.6, cw = Math.min(26, (W - 2 * M - labW - g * (maxU - 1)) / maxU), rh = Math.min(15, (areaH - g * (pavs.length - 1)) / Math.max(1, pavs.length));
    pavs.forEach((pv, r) => { const y = top + r * (rh + g);
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(Math.min(9.5, rh * 0.75)); pdf.setTextColor(16, 52, 84); pdf.text(pv.nome, M, y + rh / 2 + 1.2);
      unsPainel(pv).forEach((u, i) => { const x = M + labW + i * (cw + g), s2 = sitApto(pv.nome, u), c = PSIT[s2.k];
        pdf.setFillColor(...cor(c[1])); pdf.roundedRect(x, y, cw, rh, 1.4, 1.4, 'F');
        pdf.setTextColor(...cor(c[2])); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(Math.min(11, rh * 0.7)); pdf.text(String(u), x + cw / 2, y + rh / 2 + (s2.ms.length && rh > 9 ? 0 : 1.4), { align: 'center' });
        if (s2.n && rh > 9) { pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.5); pdf.text(nPers(s2.n), x + cw / 2, y + rh / 2 + 4, { align: 'center' }); } }); });
    // lista dos modificados (o que muda em cada um)
    const mods = []; pavs.slice().reverse().forEach(pv => unsPainel(pv).forEach(u => { const s2 = sitApto(pv.nome, u); if (s2.ms.length) mods.push([pv.nome, u, s2]); }));
    if (mods.length) {
      pdf.addPage(); cab('Apartamentos modificados' + SEP + OBRA_NOME, mods.length + ' apartamentos com modificação (sem as canceladas)');
      let y = M + 23; const col = (W - 2 * M - 8) / 2; let cx = M;
      const nova = () => { if (cx === M) { cx = M + col + 8; y = M + 23; } else { pdf.addPage(); cab('Apartamentos modificados' + SEP + OBRA_NOME, '(continuação)'); cx = M; y = M + 23; } };
      for (const [pv, u, s2] of mods) {
        const linhas = s2.ms.map(m => { pdf.setFontSize(8.6); return { m, ls: pdf.splitTextToSize('#' + (m.numero || '—') + ' ' + m.titulo + (m.comodo ? ' (' + m.comodo + ')' : '') + ' — ' + ST[m.status], col - 6) }; });
        const h = 7 + linhas.reduce((a, l) => a + l.ls.length * 3.7, 0) + 2; if (y + h > H - M) nova();
        const c = PSIT[s2.k]; pdf.setFillColor(...cor(c[1])); pdf.roundedRect(cx, y, 3, h - 2, 1, 1, 'F');
        pdf.setFont('helvetica', 'bold'); pdf.setFontSize(10); pdf.setTextColor(16, 52, 84); pdf.text('Apto ' + u + SEP + pv, cx + 5, y + 4.5);
        let yy = y + 9; pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.6); pdf.setTextColor(40, 50, 60);
        linhas.forEach(l => { pdf.text(l.ls, cx + 5, yy); yy += l.ls.length * 3.7; }); y += h + 2;
      }
    }
    const tot = pdf.getNumberOfPages(); for (let k = 1; k <= tot; k++) { pdf.setPage(k); pdf.setFontSize(8); pdf.setTextColor(140, 150, 160); pdf.text('Página ' + k + ' de ' + tot, W - M, H - 5, { align: 'right' }); }
    const u = URL.createObjectURL(pdf.output('blob')), a = document.createElement('a'); a.href = u; a.download = 'Painel_modificacoes_' + String(OBRA_NOME).replace(/[^\wÀ-ú]+/g, '_') + '.pdf'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000);
    toast('PDF gerado.');
  } catch (e) { console.error(e); toast('Não foi possível gerar o PDF: ' + (e.message || e)); }
  finally { b.disabled = false; b.textContent = 'Exportar PDF'; }
}

/* ======================= janelas ======================= */
function openSheet(t, body, foot, form) { const o = $('ovl'); delete o.dataset.det; delete o.dataset.fr; $('ovlT').textContent = t; $('ovlB').innerHTML = body; $('ovlF').innerHTML = foot || ''; o.hidden = false; if (form) o.dataset.form = '1'; else delete o.dataset.form; $('ovlB').scrollTop = 0; }
function closeSheet() { if (NOVA) TELA.fechou(); const o = $('ovl'); o.hidden = true; $('ovlB').innerHTML = ''; $('ovlF').innerHTML = ''; delete o.dataset.form; delete o.dataset.det; delete o.dataset.fr; render(); }
$('ovl').addEventListener('click', ev => { if (ev.target === $('ovl') && !$('ovl').dataset.form) closeSheet(); });
const podeFechar = () => ENVIANDO ? confirm('Ainda está enviando. Se fechar agora, pode não ficar salvo. Fechar mesmo assim?') : !$('ovl').dataset.form || confirm('Fechar sem salvar?');
$('ovlX').onclick = () => { if (podeFechar()) { if ($('pTit') && RASC.novo) RASC.limpar(); closeSheet(); } };
window.addEventListener('beforeunload', ev => { if (ENVIANDO) { ev.preventDefault(); ev.returnValue = ''; } });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') { if (!$('viewer').hidden) { $('viewer').hidden = true; return; } if (!$('ovl').hidden && !$('ovl').dataset.form) closeSheet(); } });
$('viewer').onclick = () => { $('viewer').hidden = true; };
$('viewerX').onclick = ev => { ev.stopPropagation(); $('viewer').hidden = true; };
document.addEventListener('click', ev => { const img = ev.target.closest('img[data-zoom]'); if (!img || !img.src) return; $('viewerImg').src = img.src; $('viewer').hidden = false; });
const erroMsg = e => { const t = String((e && (e.message || e.error_description)) || e);
  return /failed to fetch|networkerror|load failed|network request|fetch failed/i.test(t) ? 'sem sinal. Confira a internet e tente de novo.' : t.replace(/^.*?:\s*(?=Falta|Só|Você)/, ''); };

/* ---------------- mudar a situação e excluir ---------------- */
async function mudarSituacao(p, st, txt, msg) { const { data, error } = await sb.from('personalizacoes').update({ status: st }).eq('id', p.id).eq('atualizado_em', p.atualizado_em).select('id'); if (error) { msg('Não foi possível: ' + erroMsg(error)); return; }
    if (!data.length) { await recarregar(); toast('Outra pessoa mudou esta modificação antes de você. Confira como ficou e toque de novo.', 7000); return; } toast(txt); await recarregar(); }
async function excluirMod(p, msg) { if (!confirm('Excluir de vez a modificação #' + p.numero + '?')) return;
    const { error } = await sb.from('personalizacoes').delete().eq('id', p.id); if (error) { msg('Não foi possível: ' + erroMsg(error)); return; }
    const cam = (p.arquivos || []).map(a => a.caminho).filter(c => !emUso(c, p.id)); if (cam.length) sb.storage.from('arquivos').remove(cam).catch(() => {});
    closeSheet(); toast('Modificação excluída.'); await recarregar(); }

/* ---------------- ficha da modificação ---------------- */
function ficha(id, manter) {
  if (NOVA) return TELA.ficha(id);
  const p = PERS.find(x => x.id === id); if (!p) { closeSheet(); return; }
  const rol = manter ? $('ovlB').scrollTop : 0;
  const imgs = (p.arquivos || []);
  const prox = { solicitada: ['aprovada', 'Aprovar e avisar as equipes'], aprovada: ['executada', 'Marcar como executada'], executada: ['conferida', 'Conferir (feito conforme)'] }[p.status];
  openSheet('Modificação #' + (p.numero || '—'), `<div class="fi" style="display:grid;gap:14px">
    <div style="display:grid;gap:6px"><h2 class="fi-tit">${esc(p.titulo)}</h2><p class="fi-loc">${esc(rotLocal(p))}</p>
      <div class="fi-meta"><span class="st st-${p.status}">${ST[p.status]}</span>${p.solicitante && NV.perfil !== 'producao' ? `<span>Pedido de: <b>${esc(p.solicitante)}</b></span>` : ''}<span>Registrada em ${fmtDH(p.criado_em)} por ${esc(nomeDe(p.criado_por))}</span></div>
      ${p.descricao && !(p.itens || []).every(i => String(i.instrucao || '').trim() === p.descricao.trim()) ? `<div class="fi-desc">${textoBlocos(p.descricao, p)}</div>` : ''}</div>
    ${p.status === 'solicitada' ? '<div class="alerta info"><span class="ic">i</span><span><b>Aguardando aprovação da Engenharia.</b><small>As equipes só são avisadas depois de aprovada.</small></span></div>' : ''}
    <h4>Serviços afetados</h4>
    ${(p.itens || []).map(i => { const c = ciencia(p, i.servico), k = p.status !== 'aprovada' && !c ? '' : c ? 'ok' : 'falta';
      return `<div class="svc ${k}"><div class="h"><b>${esc(i.servico)}</b><span class="muted">equipe: ${esc(i.oficio || '—')}</span></div>
        ${i.instrucao ? `<div class="ins">${textoBlocos(i.instrucao, p)}</div>` : ''}
        <div class="ci ${k}">${c ? `✓ Ciente: ${txtCientes(p, i.servico)}${podeCiente(p, i) ? ` <button type="button" class="btn sm ok" data-ci="${esc(i.servico)}">Estou ciente</button>` : ''}${edita() ? ` <button type="button" class="lnk" data-desf="${esc(i.servico)}">desfazer</button>` : ''}`
          : p.status === 'aprovada' ? `Falta a ciência da equipe${podeCiente(p, i) ? ` <button type="button" class="btn sm ${registraCiencia() ? 'ghost' : 'ok'}" data-ci="${esc(i.servico)}">${registraCiencia() ? 'Registrar que a equipe foi avisada' : 'Estou ciente'}</button>` : ''}` : '<span>A ciência é pedida depois da aprovação.</span>'}</div></div>`; }).join('')}
    ${imgs.some(a => !/^image\//.test(a.tipo || '')) ? `<h4>Projetos</h4><div class="projs">${imgs.filter(a => !/^image\//.test(a.tipo || '')).map(a => `<button type="button" class="proj" data-abrir="${esc(a.caminho)}" data-nome="${esc(a.nome || '')}"><i>${ehPdf(a) ? 'PDF' : 'ARQ'}</i><span>${esc(a.nome || 'arquivo')}<small>${[tamTxt(a.tam), 'toque para abrir'].filter(Boolean).join(SEP)}</small></span><b>Abrir ›</b></button>`).join('')}</div>` : ''}
    ${imgs.some(a => /^image\//.test(a.tipo || '')) ? `<h4>Fotos e croquis</h4><div class="arqs">${imgs.filter(a => /^image\//.test(a.tipo || '')).map(a => `<span class="arq"><img data-zoom data-arq="${esc(a.caminho)}" alt="${esc(a.nome || 'imagem')}"></span>`).join('')}</div>` : ''}
    <p class="muted" style="margin:0">Alterada em ${fmtDH(p.atualizado_em)} por ${esc(nomeDe(p.atualizado_por))}</p></div>`,
    edita() ? `<span class="msg" id="dMsg"></span>${p.status !== 'cancelada' && p.status !== 'conferida' ? '<button class="btn ghost danger" id="dCanc" type="button">Cancelar</button>' : ''}${['solicitada', 'cancelada'].includes(p.status) ? '<button class="btn ghost danger" id="dDel" type="button">Excluir</button>' : ''}${p.status === 'cancelada' ? '<button class="btn ghost" id="dReat" type="button">Reativar</button>' : ''}${irmas(p).length ? `<button class="btn ghost" id="dUni" type="button">Unificar (${irmas(p).length})</button>` : ''}<button class="btn ghost" id="dDup" type="button">Duplicar</button><button class="btn ghost" id="dEd" type="button">Editar</button>${prox ? `<button class="btn ${prox[0] === 'aprovada' ? '' : 'ok'}" id="dProx" type="button">${prox[1]}</button>` : ''}` : '<span class="msg" id="dMsg"></span>');
  $('ovl').dataset.det = id; if (rol) $('ovlB').scrollTop = rol;
  $('ovlB').querySelectorAll('img[data-arq]').forEach(img => NV.blobUrl(img.dataset.arq).then(u => { img.src = u; }).catch(() => { img.replaceWith(Object.assign(document.createElement('span'), { textContent: 'não carregou' })); }));
  $('ovlB').querySelectorAll('[data-abrir]').forEach(b => b.onclick = () => abrirArq(b.dataset.abrir, b.dataset.nome));
  const msg = t => { $('dMsg').className = 'msg err'; $('dMsg').textContent = t; };
  $('ovlB').querySelectorAll('[data-ci]').forEach(b => b.onclick = async () => {
    let obs = null; if (registraCiencia()) { obs = prompt('Quem da equipe foi avisado, e como? (ex.: “Mestre João, na reunião de segunda”)'); if (obs === null) return; if (!obs.trim()) { toast('Escreva quem foi avisado.'); return; } }
    b.disabled = true; const { error } = await sb.rpc('pers_ciente', { p_id: p.id, p_servico: b.dataset.ci, p_obs: obs });
    if (error) { b.disabled = false; msg('Não foi possível: ' + erroMsg(error)); return; } toast(registraCiencia() ? 'Ciência registrada.' : 'Obrigado! Ciência registrada.'); await recarregar(); });
  $('ovlB').querySelectorAll('[data-desf]').forEach(b => b.onclick = async () => { if (!confirm('Desfazer a ciência de ' + b.dataset.desf + '? A equipe vai precisar confirmar de novo.')) return;
    const { error } = await sb.rpc('pers_ciente_desfazer', { p_id: p.id, p_servico: b.dataset.desf }); if (error) { msg('Não foi possível: ' + erroMsg(error)); return; } await recarregar(); });
  const mudar = (st, txt) => mudarSituacao(p, st, txt, msg);
  if ($('dProx')) $('dProx').onclick = () => mudar(prox[0], prox[0] === 'aprovada' ? 'Aprovada. Quem não usa o site não recebe o aviso: avise e registre quem foi avisado.' : 'Situação atualizada.');
  if ($('dEd')) $('dEd').onclick = () => formPers(p.id);
  if ($('dDup')) $('dDup').onclick = () => duplicar(p.id);
  if ($('dUni')) $('dUni').onclick = () => unificar(p.id);
  if ($('dCanc')) $('dCanc').onclick = () => { if (confirm('Cancelar esta modificação? Ela deixa de cobrar ciência e de travar as frentes.')) mudar('cancelada', 'Modificação cancelada.'); };
  if ($('dReat')) $('dReat').onclick = () => mudar('solicitada', 'Reativada: aguardando aprovação.');
  if ($('dDel')) $('dDel').onclick = () => excluirMod(p, msg);
}

/* ---------------- duplicar para outros apartamentos ----------------
   Mesmo "o que muda", cômodo, detalhes, serviços (com equipe e instrução) e arquivos (copiados). */
function duplicar(id) {
  const p = PERS.find(x => x.id === id); if (!p) return;
  const sel = new Set(), ids = new Map(); let pav = p.pavimento,   // ids: o de cada apartamento não muda ao tentar de novo
     aprovar = !NOVA && p.status !== 'solicitada', copiaSol = false;
  const k = (pv, u) => pv + '|' + u;
  const desenhar = () => {
    const uns = unidadesDe(pav).map(String);
    const jaTem = u => PERS.some(x => x.pavimento === pav && String(x.unidade) === u && x.status !== 'cancelada' && x.titulo.trim().toLowerCase() === p.titulo.trim().toLowerCase());
    $('ovlB').innerHTML = `<div style="display:grid;gap:12px">
      <div class="alerta info" style="cursor:default"><span class="ic">⧉</span><span><b>#${p.numero}${SEP}${esc(p.titulo)}</b><small>Apto ${esc(p.unidade)}${SEP}${esc(p.pavimento)}${SEP}${(p.itens || []).map(i => esc(i.servico)).join(', ')}${(p.arquivos || []).length ? SEP + p.arquivos.length + ' arquivo(s)' : ''}</small></span></div>
      <div class="fld"><span class="l">Pavimento</span><div class="opts">${CFG.pavimentos.map(x => { const n = [...sel].filter(s2 => s2.startsWith(x.nome + '|')).length; return `<button type="button" class="opt" data-pav="${esc(x.nome)}" aria-pressed="${pav === x.nome}">${esc(x.nome)}${n ? ' <b>(' + n + ')</b>' : ''}</button>`; }).join('')}</div></div>
      <div class="fld"><span class="l">Para quais apartamentos <span class="req">*</span></span>${uns.length ? `<div class="opts">${uns.map(u => { const orig = pav === p.pavimento && u === String(p.unidade), on = sel.has(k(pav, u));
          return `<button type="button" class="opt" data-un="${esc(u)}" aria-pressed="${on}" ${orig ? 'disabled style="opacity:.45" title="É o apartamento original"' : jaTem(u) ? 'title="Já tem uma modificação com este mesmo título"' : ''}>${esc(u)}${!orig && jaTem(u) ? ' ⚠' : ''}</button>`; }).join('')}</div>
        <div class="opts"><button type="button" class="lnk" id="uTodos">Marcar todos deste andar</button><button type="button" class="lnk" id="uFinal">Mesmo final em todos os andares</button></div>`
        : '<p class="muted" style="margin:0">Este pavimento não tem apartamentos cadastrados.</p>'}</div>
      ${sel.size ? `<p class="muted" style="margin:0"><b>${sel.size} apartamento(s):</b> ${[...sel].map(s2 => s2.split('|')[1]).join(', ')}</p>` : ''}
      <label class="chk"><input type="checkbox" id="uSol" ${copiaSol ? 'checked' : ''}> Copiar também o "Pedido de" (${esc(p.solicitante || 'vazio')})</label>
      <label class="chk"><input type="checkbox" id="uApr" ${aprovar ? 'checked' : ''}> Já aprovadas: avisar as equipes agora</label></div>`;
    const B = $('ovlB');
    B.querySelectorAll('[data-pav]').forEach(b => b.onclick = () => { pav = b.dataset.pav; desenhar(); });
    B.querySelectorAll('[data-un]').forEach(b => b.onclick = () => { const kk = k(pav, b.dataset.un); if (sel.has(kk)) sel.delete(kk); else sel.add(kk); desenhar(); });
    if ($('uTodos')) $('uTodos').onclick = () => { uns.forEach(u => { if (!(pav === p.pavimento && u === String(p.unidade))) sel.add(k(pav, u)); }); desenhar(); };
    if ($('uFinal')) $('uFinal').onclick = () => { const fin = LO.finalDe(String(p.unidade)); CFG.pavimentos.forEach(x => (x.unidades || []).map(String).forEach(u => { if (LO.finalDe(u) === fin && !(x.nome === p.pavimento && u === String(p.unidade))) sel.add(k(x.nome, u)); })); desenhar(); };
    $('uSol').onchange = e => { copiaSol = e.target.checked; }; $('uApr').onchange = e => { aprovar = e.target.checked; };
  };
  openSheet('Duplicar modificação #' + p.numero, '', `<span class="msg" id="uMsg"></span><button class="btn ghost" id="uC" type="button">Voltar</button><button class="btn" id="uOk" type="button">Duplicar</button>`, true);
  desenhar();
  $('uC').onclick = () => { delete $('ovl').dataset.form; ficha(p.id); };
  $('uOk').onclick = async () => {
    const msg = t => { $('uMsg').className = 'msg err'; $('uMsg').textContent = t; };
    if (!sel.size) return msg('Marque ao menos um apartamento.');
    $('uOk').disabled = true; ENVIANDO = true; let feitos = 0; const total = sel.size; const nums = [];
    for (const s2 of sel) {
      const [pv, u] = s2.split('|'), nid = ids.get(s2) || uuid(); ids.set(s2, nid); $('uMsg').className = 'msg'; $('uMsg').textContent = 'Criando ' + (feitos + 1) + ' de ' + total + '…';
      // arquivos: uma cópia para cada modificação (assim apagar uma não apaga as outras)
      const arquivos = [];
      for (const a of p.arquivos || []) { const ext = String(a.caminho).split('.').pop(), dest = 'personalizacoes/' + OBRA + '/' + nid + '/' + uuid() + '.' + ext;
        let r; try { r = await sb.storage.from('arquivos').copy(a.caminho, dest); } catch (e) { r = { error: e }; }
        arquivos.push(r && r.error ? a : Object.assign({}, a, { caminho: dest })); }   // se a cópia falhar, aponta para o mesmo arquivo
      const row = { id: nid, obra: OBRA, status: aprovar ? 'aprovada' : 'solicitada', pavimento: pv, unidade: u, comodo: p.comodo, titulo: p.titulo, descricao: p.descricao,
        solicitante: copiaSol ? p.solicitante : null, itens: (p.itens || []).map(i => Object.assign({ servico: i.servico, oficio: i.oficio, instrucao: i.instrucao }, i.frase ? { frase: i.frase } : {})), arquivos };
      const { error } = await sb.from('personalizacoes').insert(row);
      if (error && error.code !== '23505') { ENVIANDO = false; if (!$('uOk')) return toast('A cópia para o ' + u + ' não foi salva: ' + erroMsg(error), 7000); $('uOk').disabled = false; await recarregar(); desenhar(); return msg((feitos ? feitos + ' criada(s); parou no ' + u + ': ' : 'Não foi possível: ') + erroMsg(error)); }
      sel.delete(s2); feitos++; nums.push(u);
    }
    ENVIANDO = false;
    delete $('ovl').dataset.form; closeSheet(); await recarregar();
    toast('Duplicada para ' + feitos + ' apartamento(s): ' + nums.join(', ') + (aprovar ? '. Quem não usa o site não recebe o aviso: avise e registre quem foi avisado.' : '. Aguardando aprovação.'), 6000);
  };
}

/* ---------------- unificar modificações do mesmo apartamento ----------------
   De quando só dava para marcar um cômodo: junta várias numa só (a aberta fica, as outras saem).
   Cômodos, serviços, detalhes e arquivos são somados. A ciência de um serviço só continua
   se a equipe já tinha dado ciência em todas as que tinham aquele serviço (o banco confere). */
function unificar(id) {
  const p = PERS.find(x => x.id === id); if (!p) return;
  const cand = irmas(p).sort((a, b) => (a.numero || 0) - (b.numero || 0)); const sel = new Set(cand.map(x => x.id));
  const partes = s => String(s || '').split(/\s*,\s*/).filter(Boolean);
  let titulo = p.titulo, descricao = null, descMexida = false;
  const juntar = () => {
    const todas = [p, ...cand.filter(x => sel.has(x.id))], rot = x => x.comodo || ('#' + x.numero);
    const ord = comodosDe(p.unidade), pos = v => { const i = ord.indexOf(v); return i < 0 ? 999 : i; };
    const coms = [...new Set(todas.flatMap(x => partes(x.comodo)))].sort((a, b) => pos(a) - pos(b));
    const textos = (lista) => { const d = lista.filter(t => t.t && t.t.trim()); const u = [...new Set(d.map(t => t.t.trim()))];
      return u.length <= 1 ? (u[0] || '') : d.filter((t, i) => d.findIndex(z => z.t.trim() === t.t.trim()) === i).map(t => t.r + ': ' + t.t.trim()).join('\n'); };
    const itens = []; todas.forEach(x => (x.itens || []).forEach(i => { if (!itens.some(z => z.servico === i.servico)) itens.push({ servico: i.servico, oficio: i.oficio, instrucao: '' }); }));
    itens.forEach(i => { const de = todas.map(x => ({ x, i: (x.itens || []).find(z => z.servico === i.servico) })).filter(o => o.i);
      i.oficio = (de.find(o => o.i.oficio) || { i: {} }).i.oficio || ''; i.instrucao = textos(de.map(o => ({ r: rot(o.x), t: o.i.instrucao }))); });
    const arquivos = []; todas.forEach(x => (x.arquivos || []).forEach(a => { if (!arquivos.some(z => z.caminho === a.caminho)) arquivos.push(a); }));
    const sol = [...new Set(todas.map(x => (x.solicitante || '').trim()).filter(Boolean))].join(', ');
    const ciOk = sv => todas.filter(x => (x.itens || []).some(i => i.servico === sv)).every(x => ciencia(x, sv));
    return { todas, comodo: coms.join(', '), itens, arquivos, solicitante: sol, descricao: textos(todas.map(x => ({ r: rot(x), t: x.descricao }))), ciOk };
  };
  const desenhar = () => {
    const j = juntar(); if (!descMexida) descricao = j.descricao;
    $('ovlB').innerHTML = `<div style="display:grid;gap:12px">
      <div class="alerta info" style="cursor:default"><span class="ic">⧉</span><span><b>Juntar numa só modificação</b><small>Fica a #${p.numero}; as marcadas abaixo saem da lista. Cômodos, serviços, detalhes e arquivos são somados.</small></span></div>
      <div class="fld"><span class="l">Juntar com a #${p.numero} (${esc(p.comodo || 'sem cômodo')})</span><div class="opts" style="flex-direction:column;align-items:stretch">${cand.map(x => `<button type="button" class="opt" data-j="${esc(x.id)}" aria-pressed="${sel.has(x.id)}" style="text-align:left">#${x.numero}${SEP}${esc(x.comodo || 'sem cômodo')}${SEP}${esc(x.titulo)}</button>`).join('')}</div></div>
      <div class="fld"><label for="jTit">O que muda <span class="req">*</span></label><input id="jTit" maxlength="140" value="${esc(titulo)}"></div>
      <div class="fld"><span class="l">Cômodos</span><p style="margin:0"><b>${esc(j.comodo || '—')}</b></p></div>
      <div class="fld"><span class="l">Serviços</span>${j.itens.map(i => `<div class="svc ${p.status === 'aprovada' ? (j.ciOk(i.servico) ? 'ok' : 'falta') : ''}" style="padding:8px 10px"><div class="h"><b>${esc(i.servico)}</b><span class="muted">equipe: ${esc(i.oficio || '—')}</span></div>${i.instrucao ? `<div class="ins">${textoBlocos(i.instrucao, { comodo: j.comodo, unidade: p.unidade })}</div>` : ''}${p.status === 'aprovada' ? `<div class="ci ${j.ciOk(i.servico) ? 'ok' : 'falta'}">${j.ciOk(i.servico) ? '✓ Ciência mantida' : 'Vai continuar faltando a ciência da equipe'}</div>` : ''}</div>`).join('')}</div>
      <div class="fld"><label for="jDesc">Detalhes</label><textarea id="jDesc" rows="4">${esc(descricao)}</textarea></div>
      ${j.arquivos.length ? `<p class="muted" style="margin:0">${j.arquivos.length} arquivo(s) juntos (projetos, fotos e croquis).</p>` : ''}</div>`;
    $('ovlB').querySelectorAll('[data-j]').forEach(b => b.onclick = () => { if (sel.has(b.dataset.j)) sel.delete(b.dataset.j); else sel.add(b.dataset.j); desenhar(); });
    $('jTit').oninput = e => { titulo = e.target.value; };
    $('jDesc').oninput = e => { descricao = e.target.value; descMexida = true; };
  };
  openSheet('Unificar modificação #' + p.numero, '', `<span class="msg" id="jMsg"></span><button class="btn ghost" id="jC" type="button">Voltar</button><button class="btn" id="jOk" type="button">Unificar</button>`, true);
  desenhar();
  $('jC').onclick = () => { delete $('ovl').dataset.form; ficha(p.id); };
  $('jOk').onclick = async () => {
    const msg = t => { $('jMsg').className = 'msg err'; $('jMsg').textContent = t; };
    if (!sel.size) return msg('Marque ao menos uma modificação para juntar.');
    if (!titulo.trim()) return msg('Escreva o que muda.');
    const j = juntar(), nums = cand.filter(x => sel.has(x.id)).map(x => '#' + x.numero);
    if (!confirm('Juntar ' + nums.join(', ') + ' na #' + p.numero + '? ' + (nums.length > 1 ? 'Elas saem' : 'Ela sai') + ' da lista.')) return;
    $('jOk').disabled = true;
    const { error } = await sb.rpc('pers_unificar', { p_manter: p.id, p_juntar: [...sel], p_dados: { titulo: titulo.trim(), comodo: j.comodo, descricao: (descricao || '').trim(), solicitante: j.solicitante, itens: j.itens, arquivos: j.arquivos } });
    if (error) { $('jOk').disabled = false; return msg(/pers_unificar|function|PGRST202/i.test(String(error.message || error.code || '')) && !/Só|mesmo apartamento/.test(error.message || '') ? 'Falta atualizar o banco: rode o banco.sql no Supabase (passo 32).' : 'Não foi possível: ' + erroMsg(error)); }
    delete $('ovl').dataset.form; await recarregar(); ficha(p.id); toast('Unificadas: ' + nums.join(', ') + ' agora fazem parte da #' + p.numero + '.', 6000);
  };
}

/* ---------------- cadastro / edição ---------------- */
async function reduzir(arq) {
  const u = URL.createObjectURL(arq), img = new Image();
  try { await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = u; }); } finally { setTimeout(() => URL.revokeObjectURL(u), 2000); }
  for (const lado of [1800, 1200]) { const sc = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight)); const cv = document.createElement('canvas');
    cv.width = Math.round(img.naturalWidth * sc); cv.height = Math.round(img.naturalHeight * sc); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const b = await new Promise(r => { try { cv.toBlob(r, 'image/jpeg', .82); } catch (e) { r(null); } }); cv.width = cv.height = 0; if (b) return b; }
  return arq;
}
const ROT_CAMPO = { titulo: 'o que muda', descricao: 'detalhes', pavimento: 'pavimento', unidade: 'apartamento', comodo: 'cômodos', solicitante: 'pedido de', itens: 'serviços afetados', arquivos: 'projeto e fotos', status: 'situação' };
// para comparar um campo sem ligar para a ordem das chaves nem para vazio x nulo
const canonP = (k, v) => k === 'itens' ? JSON.stringify((v || []).map(i => [i.servico || '', i.oficio || '', String(i.instrucao || '').trim(), ...(NOVA ? [String(i.frase || '').trim()] : [])])) : k === 'arquivos' ? JSON.stringify((v || []).map(a => a.caminho)) : String(v == null ? '' : v).trim();
// rascunho da modificação nova (só na nova versão): o texto fica neste aparelho até salvar, cancelar ou descartar
const RASC = { k: () => 'pers_rasc_' + OBRA + '_' + ((NV.usuario && NV.usuario.email) || ''), ler() { try { return NOVA && JSON.parse(localStorage.getItem(this.k())) || null; } catch (e) { return null; } },
  gravar(r) { try { localStorage.setItem(this.k(), JSON.stringify(r)); } catch (e) {} }, limpar() { try { localStorage.removeItem(this.k()); } catch (e) {} } };
function formPers(id, ini) {
  const ed = id ? PERS.find(x => x.id === id) : null;
  const f = ed ? JSON.parse(JSON.stringify(ed)) : { pavimento: (ini && ini.pavimento) || F.pav || '', unidade: (ini && ini.unidade) || '', comodo: '', titulo: '', descricao: '', solicitante: '', itens: [{ servico: '', oficio: '', instrucao: '' }], arquivos: [] };
  if (!f.itens || !f.itens.length) f.itens = [{ servico: '', oficio: '', instrucao: '' }];
  const guardado = !ed && (!ini || !ini.unidade || ini.rascunho) ? RASC.ler() : null; if (guardado) Object.assign(f, guardado.f, { arquivos: [] });
  const pid = ed ? ed.id : (guardado && guardado.pid) || uuid();   // criado ao abrir: tentar de novo não cria outra
  let aprovar = !ed && !NOVA; const novos = [], tirar = [];
  // cômodos: pode marcar vários (gravados juntos, separados por vírgula) e digitar outro
  const coms = String(f.comodo || '').split(/\s*,\s*/).filter(Boolean); let comOutro = '';
  const grupo = (lista, val, attr) => `<div class="opts" role="group">${lista.map(v => `<button type="button" class="opt" data-f="${attr}" data-v="${esc(v)}" aria-pressed="${val === v}">${esc(v)}</button>`).join('')}</div>`;
  const desenhar = () => {
    const uns = (f.pavimento && unidadesDe(f.pavimento)) || [];
    $('ovlB').innerHTML = `<div class="fld"><span class="l">Pavimento <span class="req">*</span></span>${grupo(comAtual(CFG.pavimentos.map(x => x.nome), f.pavimento), f.pavimento, 'pavimento')}</div>
      <div class="fld"><span class="l">Apartamento <span class="req">*</span></span>${uns.length ? grupo(comAtual(uns, f.unidade), f.unidade, 'unidade') : `<input id="pUn" placeholder="Número do apartamento" value="${esc(f.unidade || '')}">`}</div>
      <div class="fld"><span class="l">Cômodos <span class="muted" style="text-transform:none;letter-spacing:0">(pode marcar mais de um)</span></span>
        <div class="opts" role="group" aria-label="Cômodos">${[...new Set([...comodosDe(f.unidade), ...coms])].map(v => `<button type="button" class="opt" data-com="${esc(v)}" aria-pressed="${coms.includes(v)}">${esc(v)}</button>`).join('')}</div>
        <input id="pComO" value="${esc(comOutro)}" placeholder="Outro cômodo (opcional)" style="margin-top:6px"></div>
      <div class="fld"><label for="pTit">O que muda <span class="req">*</span></label><input id="pTit" maxlength="140" value="${esc(f.titulo || '')}" placeholder="Ex.: Fechar uma das duas portas do banheiro"></div>
      <div class="fld"><label for="pDesc">Detalhes</label><textarea id="pDesc" placeholder="Medidas, posição, o que fica e o que sai">${esc(f.descricao || '')}</textarea></div>
      <div class="fld"><label for="pSol">Pedido de (comprador / contrato)</label><input id="pSol" value="${esc(f.solicitante || '')}" placeholder="Ex.: Maria Souza${SEP}aditivo nº 12"></div>
      <div class="fld"><span class="l">Serviços afetados <span class="req">*</span> <span class="muted" style="text-transform:none;letter-spacing:0">${NOVA ? '(cada equipe recebe o aviso com a instrução e confirma que leu)' : '(cada equipe recebe a instrução e confirma que está ciente)'}</span></span>
        <div class="itens">${f.itens.map((i, k) => `<div class="item">
          <select data-is="${k}" aria-label="Serviço"><option value="">Serviço…</option>${comAtual(ativos('servico'), i.servico).map(s => `<option ${s === i.servico ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
          <select data-io="${k}" aria-label="Equipe (ofício)"><option value="">Equipe (ofício)…</option>${comAtual(ativos('disciplina'), i.oficio).map(s => `<option ${s === i.oficio ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
          <button type="button" class="btn sm ghost" data-irm="${k}" aria-label="Tirar este serviço" ${f.itens.length < 2 ? 'disabled' : ''}>×</button>
          <textarea data-ii="${k}" placeholder="Instrução para a equipe (ex.: montar a estrutura e as placas já com a porta 2 fechada)">${esc(i.instrucao || '')}</textarea>${NOVA ? `<label class="frase"><span>Frase da placa</span><input data-ifr="${k}" maxlength="70" value="${esc(i.frase || '')}" placeholder="Curta. Ex.: Porta do banheiro mudou de lado"></label>` : ''}</div>`).join('')}</div>
        <button type="button" class="btn sm ghost" id="pIAdd" style="justify-self:start">+ Serviço afetado</button></div>
      <div class="fld"><span class="l">Projeto, croqui e fotos <span class="muted" style="text-transform:none;letter-spacing:0">(o PDF do projeto vai na qualidade original)</span></span>
        <div class="arqs">${(f.arquivos || []).map((a, k) => /^image\//.test(a.tipo || '') ? `<span class="arq"><img data-arq="${esc(a.caminho)}" alt=""><button type="button" class="rm" data-arm="${k}" aria-label="Tirar">×</button></span>`
            : `<span class="arq pdf"><i>PDF</i><span>${esc(a.nome || 'arquivo')}<small>${tamTxt(a.tam)}</small></span><button type="button" class="rm" data-arm="${k}" aria-label="Tirar">×</button></span>`).join('')}
          ${novos.map((a, k) => a.url ? `<span class="arq"><img src="${a.url}" alt=""><button type="button" class="rm" data-nrm="${k}" aria-label="Tirar">×</button></span>`
            : `<span class="arq pdf"><i>PDF</i><span>${esc(a.nome)}<small>${tamTxt(a.tam)}</small></span><button type="button" class="rm" data-nrm="${k}" aria-label="Tirar">×</button></span>`).join('')}</div>
        <div class="addbts"><label class="addarq">${NOVA ? '' : '📐 '}Anexar projeto (PDF)<input type="file" id="pPdf" accept="application/pdf,.pdf" multiple></label>
          <label class="addarq">${NOVA ? '' : '📷 '}Fotos ou croqui<input type="file" id="pArq" accept="image/*" multiple></label></div></div>
      ${!ed ? `<label class="chk"><input type="checkbox" id="pApr" ${aprovar ? 'checked' : ''}> Já aprovada: avisar as equipes agora</label>` : ''}`;
    const B = $('ovlB');
    B.querySelectorAll('img[data-arq]').forEach(img => NV.blobUrl(img.dataset.arq).then(u => { img.src = u; }).catch(() => {}));
    B.querySelectorAll('[data-com]').forEach(b => b.onclick = () => { const v = b.dataset.com, i = coms.indexOf(v); if (i >= 0) coms.splice(i, 1); else coms.push(v); b.setAttribute('aria-pressed', i < 0); });
    B.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { ler(); const k = b.dataset.f, v = b.dataset.v; if (k === 'pavimento' && f.pavimento !== v) f.unidade = ''; f[k] = f[k] === v ? '' : v; desenhar(); });
    $('pIAdd').onclick = () => { ler(); f.itens.push({ servico: '', oficio: '', instrucao: '' }); desenhar(); };
    B.querySelectorAll('[data-irm]').forEach(b => b.onclick = () => { ler(); f.itens.splice(+b.dataset.irm, 1); desenhar(); });
    B.querySelectorAll('[data-arm]').forEach(b => b.onclick = () => { ler(); tirar.push(f.arquivos.splice(+b.dataset.arm, 1)[0]); desenhar(); });
    B.querySelectorAll('[data-nrm]').forEach(b => b.onclick = () => { ler(); const a = novos.splice(+b.dataset.nrm, 1)[0]; if (a.url) URL.revokeObjectURL(a.url); desenhar(); });
    // escolher o serviço já preenche a equipe padrão dele (Listas e regras → Serviços); dá para trocar
    B.querySelectorAll('[data-is]').forEach(s => s.onchange = () => { const k = +s.dataset.is, i = f.itens[k], antes = equipeDe(i.servico); ler();
      const nova = equipeDe(i.servico); if (nova && (!i.oficio || i.oficio === antes)) i.oficio = nova; desenhar(); });
    const anexar = async e => { ler(); for (const a of [...e.target.files]) {
        if (/^image\//.test(a.type)) { const b = await reduzir(a); novos.push({ blob: b, nome: a.name, tipo: 'image/jpeg', url: URL.createObjectURL(b) }); }
        else if (/pdf/i.test(a.type) || /\.pdf$/i.test(a.name)) { if (a.size > 50 * 1048576) { toast(a.name + ' passa de 50 MB: reduza o PDF antes de anexar.', 7000); continue; } novos.push({ blob: a, nome: a.name, tipo: 'application/pdf', tam: a.size }); }
        else toast(a.name + ': só PDF ou imagem.', 5000); } desenhar(); };
    $('pArq').onchange = anexar; $('pPdf').onchange = anexar;
    if ($('pApr')) $('pApr').onchange = e => { aprovar = e.target.checked; };
  };
  const ler = () => { const g = i => $(i) ? $(i).value : null;
    if (g('pUn') != null) f.unidade = g('pUn').trim(); if (g('pComO') != null) comOutro = g('pComO').trim(); const ord = comodosDe(f.unidade), pos = v => { const i = ord.indexOf(v); return i < 0 ? 999 : i; };
    f.comodo = [...coms.slice().sort((x, y) => pos(x) - pos(y)), ...comOutro.split(/\s*,\s*/)].filter((v, i, a) => v && a.indexOf(v) === i).join(', '); if (g('pTit') != null) f.titulo = g('pTit'); if (g('pDesc') != null) f.descricao = g('pDesc'); if (g('pSol') != null) f.solicitante = g('pSol');
    $('ovlB').querySelectorAll('[data-is]').forEach(s => { f.itens[+s.dataset.is].servico = s.value; }); $('ovlB').querySelectorAll('[data-io]').forEach(s => { f.itens[+s.dataset.io].oficio = s.value; });
    $('ovlB').querySelectorAll('[data-ii]').forEach(s => { f.itens[+s.dataset.ii].instrucao = s.value; }); $('ovlB').querySelectorAll('[data-ifr]').forEach(s => { f.itens[+s.dataset.ifr].frase = s.value; }); };
  RASC.novo = NOVA && !ed;
  // shortcut: o rascunho guarda o texto, não os arquivos; se fizer falta, guardar os arquivos no IndexedDB como a fila das pendências
  const rascunhar = () => { if (ed || !NOVA || !$('pTit')) return; ler(); if ([f.titulo, f.descricao, f.solicitante, f.comodo].some(x => String(x || '').trim()) || f.itens.some(i => i.servico || i.instrucao || i.frase)) RASC.gravar({ pid, f: Object.assign({}, f, { arquivos: [] }), anexos: novos.length }); };
  openSheet(ed ? 'Editar modificação #' + ed.numero : 'Nova modificação', '', `<span class="msg" id="pMsg"></span><button class="btn ghost" id="pC" type="button">Cancelar</button><button class="btn" id="pOk" type="button">${ed ? 'Salvar' : 'Registrar'}</button>`, true);
  desenhar(); $('ovlB').oninput = $('ovlB').onchange = rascunhar; $('ovlB').onclick = () => setTimeout(rascunhar);
  if (guardado && guardado.anexos) toast('O texto voltou. Anexe os arquivos de novo.', 6000);
  $('pC').onclick = () => { if (ENVIANDO && !podeFechar()) return; if (RASC.novo) RASC.limpar(); if (ed) { delete $('ovl').dataset.form; ficha(ed.id); } else closeSheet(); };
  $('pOk').onclick = async () => {
    ler(); const msg = t => { if (!$('pMsg')) return toast(t, 7000); $('pMsg').className = 'msg err'; $('pMsg').textContent = t; };
    const itens = f.itens.map(i => Object.assign({ servico: i.servico, oficio: i.oficio, instrucao: String(i.instrucao || '').trim() }, NOVA ? { frase: String(i.frase || '').trim() } : {})).filter(i => i.servico || i.oficio || i.instrucao);
    const falta = []; if (!f.pavimento) falta.push('pavimento'); if (!String(f.unidade || '').trim()) falta.push('apartamento'); if (!String(f.titulo || '').trim()) falta.push('o que muda');
    if (!itens.length) falta.push('ao menos um serviço afetado'); else if (itens.some(i => !i.servico || !i.oficio)) falta.push('serviço e equipe de cada item');
    if (new Set(itens.map(i => i.servico)).size < itens.length) falta.push('o mesmo serviço aparece duas vezes');
    if (falta.length) { msg('Falta: ' + falta.join(', ') + '.'); return; }
    $('pOk').disabled = true; $('pMsg').className = 'msg'; $('pMsg').textContent = 'Salvando…'; ENVIANDO = true;
    try {
      for (const a of novos) { if (a.caminho) continue; if (a.tam && $('pMsg')) $('pMsg').textContent = 'Enviando ' + a.nome + '…'; const ext = a.tipo === 'application/pdf' ? 'pdf' : 'jpg'; const caminho = 'personalizacoes/' + OBRA + '/' + pid + '/' + uuid() + '.' + ext;
        const { error } = await sb.storage.from('arquivos').upload(caminho, a.blob, { contentType: a.tipo, upsert: false }); if (error) throw error;
        a.caminho = caminho; }
      const arqs = de => de.filter(a => !tirar.some(t => t.caminho === a.caminho)).concat(novos.filter(a => !de.some(d => d.caminho === a.caminho)).map(a => Object.assign({ caminho: a.caminho, nome: a.nome, tipo: a.tipo }, a.tam ? { tam: a.tam } : {})));
      const row = { pavimento: f.pavimento, unidade: String(f.unidade).trim(), comodo: f.comodo || null, titulo: String(f.titulo).trim(), descricao: String(f.descricao || '').trim() || null, solicitante: String(f.solicitante || '').trim() || null, itens };
      const T = () => sb.from('personalizacoes');
      if (!ed) { const nova = Object.assign({ status: aprovar ? 'aprovada' : 'solicitada' }, row, { arquivos: arqs([]) });
        let r = await T().insert(Object.assign({ id: pid, obra: OBRA }, nova));
        if (r.error && r.error.code === '23505') r = await T().update(nova).eq('id', pid);   // a tentativa anterior chegou, só a resposta se perdeu
        if (r.error) throw r.error; }
      else { // envia só o que esta pessoa mudou, e só se ninguém mexeu desde que a tela abriu
        for (const k of Object.keys(row)) if (canonP(k, row[k]) === canonP(k, ed[k])) delete row[k];
        let atual = ed;
        for (;;) {
          const muda = Object.assign({}, row, novos.length || tirar.length ? { arquivos: arqs(atual.arquivos || []) } : {});
          if (!Object.keys(muda).length) break;
          const r = await T().update(muda).eq('id', pid).eq('atualizado_em', atual.atualizado_em).select('id'); if (r.error) throw r.error;
          if (r.data.length) break;
          const n = await T().select('*').eq('id', pid).maybeSingle(); if (n.error) throw n.error;
          if (!n.data) throw new Error('outra pessoa excluiu ou juntou esta modificação enquanto você editava.');
          const outros = Object.keys(ROT_CAMPO).filter(k => canonP(k, n.data[k]) !== canonP(k, atual[k])), bate = outros.filter(k => k in row);
          if (!confirm(nomeDe(n.data.atualizado_por) + ' mudou esta modificação enquanto você editava' + (outros.length ? ': ' + lista(outros.map(k => ROT_CAMPO[k])) : '') + '.\n\n'
            + (bate.length ? 'Se salvar, o seu texto fica no lugar do dela em: ' + lista(bate.map(k => ROT_CAMPO[k])) + '.' : 'As suas mudanças são em outros campos: as duas ficam.') + '\n\nSalvar a sua?')) throw new Error('você preferiu não gravar por cima. O seu texto continua nesta tela. Para ver como ficou o da outra pessoa, toque em Cancelar.');
          atual = n.data;
        } }
      const cam = tirar.map(a => a.caminho).filter(c => !emUso(c, pid)); if (cam.length) sb.storage.from('arquivos').remove(cam).catch(() => {});
      novos.forEach(a => a.url && URL.revokeObjectURL(a.url));
      ENVIANDO = false; if (RASC.novo) RASC.limpar(); const aberto = !!$('pOk'); delete $('ovl').dataset.form; await carregar(); render(); if (aberto) ficha(pid);
      toast(ed ? 'Modificação salva.' : aprovar ? 'Registrada e aprovada. Quem não usa o site não recebe o aviso: avise e registre quem foi avisado.' : 'Registrada: aguardando aprovação.', 5000);
    } catch (e) { console.error(e); ENVIANDO = false; if ($('pOk')) $('pOk').disabled = false; msg('Não foi possível salvar: ' + erroMsg(e)); }
  };
}

/* ---------------- uma frente: serviço × pavimento ---------------- */
function fichaFrente(sv, pav) {
  const fr = frenteDe(sv, pav), ps = persDaFrente(sv, pav), fa = faltasFrente(sv, pav);
  const lib = fr && fr.liberada_em, mudou = mudouDepois(fr), pend = impedDe(sv, pav).filter(i => i.tipo === 'pendencia'), fora = (lib && fr.fora) || [];
  const saem = [...new Set(impedDe(sv, pav).filter(i => i.tipo !== 'pendencia').map(i => i.unidade))].sort((a, b) => a.localeCompare(b, 'pt', { numeric: true }));
  const relibera = NOVO && (fora.length || mudou.length);
  const pedeJus = NOVO ? pend.length : fa.length;   // no banco novo, modificação sem ciência só tira aquele apartamento
  openSheet(sv + SEP + pav, `<div style="display:grid;gap:12px">
    ${lib ? `<div class="alerta" style="background:var(--ok-soft);border-color:var(--ok)"><span class="ic" style="background:var(--ok)">✓</span><span><b>Frente liberada</b> em ${fmtDH(fr.liberada_em)} por ${esc(nomeDe(fr.liberada_por))}${fr.justificativa ? `<small>Justificativa: ${esc(fr.justificativa)}</small>` : ''}</span></div>`
      : fa.length ? `<div class="alerta"><span class="ic">!</span><span><b>${NOVA ? 'Falta a equipe confirmar a leitura' : 'Falta a ciência da equipe'} em ${nPers(fa.length)}.</b><small>Confirme com a equipe antes de liberar a frente.</small></span></div>` : ''}
    ${fora.length ? `<p style="margin:0"><b>Ficaram de fora desta liberação:</b> ${esc(lista([...new Set(fora.map(x => 'apto ' + x.unidade))]))}. Quando estiver tudo certo com eles, libere de novo.</p>` : ''}
    ${mudou.length ? `<div class="alerta"><span class="ic">!</span><span><b>Liberada, mas mudou depois: ${esc(lista([...new Set(mudou.map(rotImped))]))}</b><small>${mudou.map(i => esc(i.titulo)).join('; ')}. Avise a equipe e libere de novo.</small></span></div>` : ''}
    ${pend.length ? `<div class="alerta"><span class="ic">!</span><span><b>${pend.length > 1 ? 'Pendências que travam' : 'Pendência que trava'} este serviço</b><small>${pend.map(i => esc(rotImped(i) + ', ' + i.titulo)).join('; ')}</small></span></div>` : ''}
    ${NOVO && edita() && saem.length ? `<p style="margin:0">Ao liberar ${lib ? 'de novo' : 'agora'}, ${saem.length > 1 ? 'ficam' : 'fica'} de fora: <b>${esc(lista(saem.map(u => 'apto ' + u)))}</b>, por modificação ${NOVA ? 'que a equipe não confirmou que leu' : 'sem ciência'} ou ainda em aprovação.</p>` : ''}
    <div class="fld"><label for="frPrev">Data prevista para começar</label>${edita() && !lib ? `<input type="date" id="frPrev" value="${esc((fr && fr.previsto) || '')}">` : `<span>${fr && fr.previsto ? fmtD(fr.previsto) : '—'}</span>`}
      <span class="muted">O aviso aparece ${AVISO_DIAS} dias antes, enquanto ${NOVA ? 'faltar avisar a equipe' : 'houver ciência faltando'}.</span></div>
    <h4 style="margin:0;font:700 1rem var(--f-disp)">Modificações neste trecho (${ps.length})</h4>
    ${ps.length ? ps.sort((a, b) => String(a.unidade).localeCompare(String(b.unidade), 'pt', { numeric: true })).map(p => { const i = (p.itens || []).find(x => x.servico === sv) || {}, c = ciencia(p, sv);
      const k = p.status === 'aprovada' ? (c ? 'ok' : 'falta') : '';
      return `<button type="button" class="svc ${k}" data-p="${esc(p.id)}" style="text-align:left;background:none;color:inherit;width:100%"><span class="h"><b>Apto ${esc(p.unidade)}${SEP}${esc(p.titulo)}</b><span class="st st-${p.status}">${ST[p.status]}</span></span>
        ${i.instrucao ? `<span class="ins">${esc(i.instrucao)}</span>` : ''}<span class="ci ${k}">${c ? (NOVA ? 'Avisada: ' : '✓ Ciente: ') + txtCientes(p, sv) : p.status === 'aprovada' ? (NOVA ? 'Falta a equipe confirmar a leitura (' : 'Falta a ciência da equipe (') + esc(i.oficio || '') + ')' : p.status === 'solicitada' ? 'Ainda não aprovada' : ''}</span></button>`; }).join('')
      : '<p class="muted" style="margin:0">Nenhuma modificação afeta este serviço neste pavimento.</p>'}
    ${edita() && (!lib || relibera) && pedeJus ? `<div class="fld"><label for="frJus">Liberar mesmo assim (justificativa)</label><textarea id="frJus" placeholder="Ex.: equipe avisada por telefone pelo mestre João"></textarea></div>` : ''}</div>`,
    edita() ? `<span class="msg" id="frMsg"></span>${lib ? '<button class="btn ghost danger" id="frDesf" type="button">Desfazer liberação</button>' + (relibera ? '<button class="btn ok" id="frLib" type="button">Liberar de novo</button>' : '') : '<button class="btn ghost" id="frSalvar" type="button">Salvar data</button><button class="btn ok" id="frLib" type="button">Liberar a frente</button>'}` : '');
  $('ovl').dataset.fr = JSON.stringify([sv, pav]);
  if (NOVA && registraCiencia()) TELA.frente(sv, pav, lib);
  $('ovlB').querySelectorAll('[data-p]').forEach(b => b.onclick = () => ficha(b.dataset.p));
  const msg = (t, ok) => { $('frMsg').className = 'msg ' + (ok ? 'ok' : 'err'); $('frMsg').textContent = t; };
  if ($('frSalvar')) $('frSalvar').onclick = async () => {
    const v = $('frPrev').value || null; const { error } = await sb.from('frentes').upsert({ obra: OBRA, servico: sv, pavimento: pav, previsto: v, atualizado_em: new Date().toISOString() }, { onConflict: 'obra,servico,pavimento' });
    if (error) { msg('Não foi possível: ' + erroMsg(error)); return; } toast('Data salva.'); await recarregar(); };
  if ($('frLib')) $('frLib').onclick = async () => {
    const jus = $('frJus') ? $('frJus').value.trim() : '';
    if (pedeJus && !jus) { msg((pend.length ? 'Há pendência que trava este serviço.' : NOVA ? 'Falta avisar a equipe.' : 'Falta a ciência da equipe.') + ' Para liberar mesmo assim, escreva a justificativa.'); $('frJus').focus(); return; }
    if ($('frPrev') && $('frPrev').value !== ((fr && fr.previsto) || '')) await sb.from('frentes').upsert({ obra: OBRA, servico: sv, pavimento: pav, previsto: $('frPrev').value || null }, { onConflict: 'obra,servico,pavimento' });
    const { error } = await sb.rpc('frente_liberar', { p_obra: OBRA, p_servico: sv, p_pavimento: pav, p_justificativa: jus || null });
    if (error) { await recarregar(); msg(erroMsg(error)); return; } toast('Frente liberada: ' + sv + SEP + pav + '.'); await recarregar(); };
  if ($('frDesf')) $('frDesf').onclick = async () => { if (!confirm('Desfazer a liberação desta frente?')) return;
    const { error } = await sb.from('frentes').update({ liberada_em: null, liberada_por: null, justificativa: null }).eq('id', fr.id); if (error) { msg('Não foi possível: ' + erroMsg(error)); return; } await recarregar(); };
}

/* ======================= início ======================= */
function assinar() {
  try { sb.channel('pers-' + OBRA).on('postgres_changes', { event: '*', schema: 'public', table: 'personalizacoes', filter: 'obra=eq.' + OBRA }, () => { clearTimeout(assinar.t); assinar.t = setTimeout(() => AppObra.quandoVisivel(recarregar), 500); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'pers_ciencias' }, () => { clearTimeout(assinar.t); assinar.t = setTimeout(() => AppObra.quandoVisivel(recarregar), 500); })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'frentes', filter: 'obra=eq.' + OBRA }, () => { clearTimeout(assinar.t); assinar.t = setTimeout(() => AppObra.quandoVisivel(recarregar), 500); }).subscribe(); } catch (e) {}
}
if (NOVA) { TELA = window.PERS_NOVA({ $, esc, fmtD, fmtDH, hoje, somaDias, lista, toast, erroMsg, nomeDe, ST, ehPdf, tamTxt, abrirArq, textoBlocos, comodosDe, ordPav, unidadesDe, edita, registraCiencia, veTudo, podeCiente, ciencia, cientes, txtCientes, irmas,
    RASC, carregar, recarregar, assinar, formPers, duplicar, unificar, fichaFrente, mudarSituacao, excluirMod, pdfPainel, pavsPainel, unsPainel, frentesEmRisco, mudouDepois, rotImped, openSheet, closeSheet, podeFechar, ROT_CAMPO,
    ligar: (nv, obra) => { NV = nv; sb = nv.cliente; OBRA = obra; }, get PERS() { return PERS; }, get FRENTES() { return FRENTES; }, get CFG() { return CFG; }, get OBRA_NOME() { return OBRA_NOME; }, get L() { return L; }, get enviando() { return ENVIANDO; } }); return; }
// veio da placa ou do Início e a lista não abriu, ou é de outro ofício: o que o aparelho sabe deste apartamento (nuvem.js). Nunca "original"
function doAparelho() {
  const q = new URLSearchParams(location.search), un = q.get('ap'), M = un && NV && NV.modsAgora(OBRA), m = M && M.get(un); if (!M) return '';
  const t = m && m.situacao !== 'original' ? '<b>O ' + esc(un) + ' é modificado.</b> ' + esc([...new Set(m.servicos.map(s => (s.servico ? s.servico + ': ' : '') + s.texto))].join('; ')) + (M.certo ? '' : '. Cópia de ' + (M.em ? NV.horaDe(M.em) : 'outro dia') + '. Confirme com a Engenharia.')
    : M.certo ? '' : +q.get('v') ? '<b>O ' + esc(un) + ' foi modificado: a placa da porta prova.</b> Siga a placa, versão ' + +q.get('v') + ', e não o projeto original. Antes de começar, pergunte à Engenharia.' : esc(NV.naoSei(M));
  return t ? '<div class="alerta">' + t + '</div>' : '';
}
(async function iniciar() {
  NV = await (window.NUVEM_PRONTA || Promise.resolve(null));
  if (!NV) { $('main').innerHTML = '<div class="vazio"><h3>Precisa do banco online</h3><p class="muted" style="margin:0">As modificações são compartilhadas pela equipe e precisam do Supabase configurado no config.js.</p></div>'; return; }
  sb = NV.cliente; OBRA = NV.obraId;
  try { await carregar(); }
  catch (e) {
    if (e.naoTem) { $('main').innerHTML = '<div class="vazio"><h3>Obra não encontrada</h3><a class="btn" href="index.html" style="text-decoration:none">Ver as obras</a></div>'; return; }
    if (e.banco) { $('main').innerHTML = '<div class="vazio"><h3>Falta preparar o banco</h3><p class="muted" style="margin:0">Rode o arquivo <b>banco.sql</b> no Supabase (SQL Editor) e recarregue a página.</p></div>'; return; }
    $('main').innerHTML = `<div class="vazio"><h3>Não foi possível carregar</h3><p class="muted" style="margin:0">${esc(erroMsg(e).replace(/^./, c => c.toUpperCase()))}</p>${doAparelho()}<button class="btn" onclick="location.reload()">Recarregar</button></div>`; return;
  }
  $('obraNome').textContent = OBRA_NOME; document.title = OBRA_NOME + ' · Modificações';
  $('fab').onclick = () => formPers(null);
  const q = new URLSearchParams(location.search);
  if (q.get('aba') === 'frentes') { location.replace('planejamento.html?obra=' + encodeURIComponent(OBRA) + '&aba=frentes'); return; }   // as frentes foram para o Planejamento
  render();
  // a placa e a versão nova abrem pelo apartamento
  if (q.get('ap') && !q.get('p')) { const m = PERS.filter(x => String(x.unidade) === q.get('ap') && x.status !== 'cancelada').sort((a, b) => (b.numero || 0) - (a.numero || 0))[0];
    if (m) ficha(m.id); else openSheet('Apartamento ' + q.get('ap'), '<p style="margin:0">' + (veTudo() ? 'O ' + esc(q.get('ap')) + ' não tem modificação.' : 'O ' + esc(q.get('ap')) + ' não tem modificação do seu serviço.') + '</p>' + doAparelho()); history.replaceState(null, '', location.pathname + '?obra=' + encodeURIComponent(OBRA)); }
  if (q.get('p')) { if (PERS.some(x => x.id === q.get('p'))) ficha(q.get('p')); else openSheet('Modificação não encontrada', '<p style="margin:0">' + (veTudo() ? 'Ela foi excluída ou juntada a outra do mesmo apartamento.' : 'Ela foi excluída, juntada a outra ou é de um serviço que não é o seu. Se tiver dúvida, pergunte à Engenharia.') + '</p>'); history.replaceState(null, '', location.pathname + '?obra=' + encodeURIComponent(OBRA)); }
  assinar();
})();
})();
