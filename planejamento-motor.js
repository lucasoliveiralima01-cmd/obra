/* =====================================================================
   Planejamento da obra
   - Médio prazo e PCP (plano semanal) vêm do PDF do planejamento: a Engenharia
     anexa cada versão nova, revisa o que o sistema não reconheceu e importa.
   - Semana: o que começa, termina e está no PCP em cada dia, o que preparar
     para a semana seguinte e o que está atrasado.
   - Quadro: atividades do médio prazo × dias (seg a sex, fora feriados) de
     cada semana, começando pela próxima; exporta em PDF.
   - Médio prazo: todas as atividades, com situação, avisos de cada disciplina,
     histórico de datas (reprogramações) e ligação com serviço e pavimento.
   - Frentes de trabalho (serviço × pavimento): a data prevista vem do
     planejamento; a liberação depende do "Estou ciente" das Modificações.
   - Revisar: erros encontrados no planejamento (datas trocadas, ano errado,
     fora da sequência, ordem entre serviços).
   Quem vê e quem importa: banco.sql, passo 23.
   A versão nova (novo/planejamento.html) define window.PLAN_NOVA antes deste arquivo: as telas novas
   ficam lá e usam as contas, as fichas e a gravação daqui (o objeto M, no fim).
   ===================================================================== */
(function () {
'use strict';
const $ = id => document.getElementById(id);
const NOVA = window.PLAN_NOVA || null;
const perguntar = async t => NOVA ? NOVA.perguntar(t) : confirm(t);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function toast(t, ms, acao) { if (NOVA) return NOVA.aviso(t, ms, acao); const el = $('toast'); el.textContent = t; if (acao) { const b = document.createElement('button'); b.type = 'button'; b.className = 'tb'; b.textContent = acao[0]; b.onclick = () => { el.hidden = true; acao[1](); }; el.appendChild(b); } el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, ms || 4000); }
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const hoje = () => iso(new Date());
const dt = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const somaDias = (s, n) => { const x = dt(s); x.setDate(x.getDate() + n); return iso(x); };
const difDias = (a, b) => Math.round((dt(b) - dt(a)) / 864e5);
const segunda = s => { const x = dt(s); const w = (x.getDay() + 6) % 7; x.setDate(x.getDate() - w); return iso(x); };
const fmtD = s => { if (!s) return '—'; const [y, m, d] = String(s).slice(0, 10).split('-'); return d + '/' + m + '/' + y; };
const fmtDs = s => { if (!s) return ''; const [, m, d] = String(s).slice(0, 10).split('-'); return d + '/' + m; };
const fmtDH = s => { if (!s) return '—'; const d = new Date(s); return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
const DSEM = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const LO = window.ListasObra, PP = window.PlanoPDF, norm = PP.norm;
const PAV_PADRAO = ['Térreo', 'Pavimento 02', 'Pavimento 03', 'Pavimento 04', 'Pavimento 05', 'Pavimento 06', 'Cobertura'].map(n => ({ nome: n, unidades: [] }));
const AVISO_DIAS = 7;
const nPers = n => n + ' modifica' + (n > 1 ? 'ções' : 'ção');
const plural = (n, s, p) => n + ' ' + (n === 1 ? s : (p || s + 's'));

let NV = null, sb = null, OBRA = null, OBRA_NOME = '';
let L = { servico: [] }, CFG = { pavimentos: [] };
let VERS = [], ATV = [], HIST = null, PCP = [], MAPA = { servico: {}, local: {}, aviso: {} }, FRENTES = [], PERS = [], IMP = [], AVISO_LEITURA = [];
let TAB = 'semana', SEM = segunda(hoje()), COLS_EXTRA = [], FERIADOS = {}, FER_CACHE = {};
const F = { q: '', grupo: '', pav: '', sit: '' };

const edita = () => NV && ['admin', 'engenharia'].includes(NV.perfil);
const ativos = t => LO.ativos(L[t] || []).map(x => x.valor);
const pavNomes = () => CFG.pavimentos.map(x => x.nome);
const nomeDe = e => NV && NV.pessoas ? NV.pessoas.nome(e) : String(e || 'alguém').split('@')[0];
const erroMsg = e => { const t = PendFila.emPortugues(String((e && (e.message || e.error_description)) || e).replace(/^.*?:\s*(?=Falta|Só|Você|O PDF)/, '')); return t.charAt(0).toUpperCase() + t.slice(1); };   // nada em inglês na tela
const ultimaMP = () => VERS.find(v => v.tipo === 'mp') || null;

/* ---------------- dados ---------------- */
async function carregar() {
  const [lp, lc, lo, lv, la, lm] = await Promise.all([
    NV.todas(() => sb.from('pend_listas').select('tipo,valor,ordem,extra').order('ordem').order('tipo').order('valor')),
    sb.from('pend_config').select('pavimentos,listas').eq('obra', OBRA).maybeSingle(),
    NV.obras.obter(OBRA),
    NV.todas(() => sb.from('plan_versoes').select('*').eq('obra', OBRA).order('criado_em', { ascending: false }).order('id')),
    NV.todas(() => sb.from('plan_atividades').select('*').eq('obra', OBRA).order('id')),
    NV.todas(() => sb.from('plan_mapa').select('*').eq('obra', OBRA).order('tipo').order('origem'))
  ]);
  if (lv.error) { const e = new Error(lv.error.message); e.banco = /plan_|relation|schema cache/i.test(lv.error.message || ''); throw e; }
  for (const r of [la, lm]) if (r.error) throw r.error;   // atividade faltando pareceria "nada nesta semana"
  if (!lo) { const e = new Error('obra não encontrada'); e.naoTem = true; throw e; }
  const c = (lc && lc.data) || {};
  L = LO.efetivas(LO.deTabela(lp.data || []), c.listas || null);
  CFG = { pavimentos: (c.pavimentos && c.pavimentos.length) ? c.pavimentos : PAV_PADRAO };
  OBRA_NOME = lo.nome; VERS = lv.data || []; ATV = la.data || [];
  MAPA = { servico: {}, local: {}, aviso: {} }; (lm.data || []).forEach(m => { if (MAPA[m.tipo]) MAPA[m.tipo][m.origem] = m.destino; });
  // PCP: a versão mais nova de cada semana (as 8 últimas semanas)
  const semanas = new Map(); VERS.filter(v => v.tipo === 'pcp').forEach(v => { const s = segunda(v.referencia); if (!semanas.has(s)) semanas.set(s, v); });
  const ids = [...semanas.values()].slice(0, 8).map(v => v.id);
  const mp = ultimaMP();
  const [lpc, lfr, lpe, lfe, lor, lim] = await Promise.all([
    ids.length ? NV.todas(() => sb.from('plan_pcp').select('*').in('versao', ids).order('ordem').order('id')) : Promise.resolve({ data: [] }),
    NV.todas(() => sb.from('frentes').select('*').eq('obra', OBRA).order('id')),
    NV.todas(() => sb.from('personalizacoes').select('*, pers_ciencias(*)').eq('obra', OBRA).order('id')),
    NV.todas(() => sb.from('feriados').select('data,nome').order('data')),
    mp ? NV.todas(() => sb.from('plan_hist').select('atividade').eq('versao', mp.id).order('id')) : Promise.resolve({ data: [] }),
    NV.todas(() => sb.rpc('frente_impedimentos', { p_obra: OBRA }).order('tipo').order('id').order('servico').order('pavimento'))
  ]);
  if (lpc.error) throw lpc.error;
  // na ordem do PDF: o histórico guarda as linhas na ordem em que foram lidas
  const pos = new Map(((lor && lor.data) || []).map((h, i) => [h.atividade, i])); ATV.sort((x, y) => (pos.has(x.id) ? pos.get(x.id) : 1e9) - (pos.has(y.id) ? pos.get(y.id) : 1e9));
  AVISO_LEITURA = [[lfr, 'as frentes'], [lpe, 'as modificações'], [lim, 'o que impede cada frente']].filter(x => x[0].error).map(x => x[1]);
  IMP = lim.error ? [] : (lim.data || []);
  PCP = (lpc.data || []).map(i => Object.assign(i, { v: VERS.find(v => v.id === i.versao) }));
  FRENTES = lfr.error ? [] : (lfr.data || []); PERS = lpe.error ? PERS : (lpe.data || []);   // falhou: fica com a lista de antes, nunca com "nenhuma"
  FERIADOS = {}; ((lfe && !lfe.error && lfe.data) || []).forEach(f => { FERIADOS[f.data] = f.nome; }); FER_CACHE = {};
  HIST = null; AV_CACHE = null;
  if (NOVA) await NOVA.carregou();
}
// versão nova: a última lista lida, para abrir sem sinal (o nome do comprador não vai para o aparelho)
const tirarCopia = () => ({ L, CFG, OBRA_NOME, VERS, ATV, MAPA, PCP: PCP.map(i => Object.assign({}, i, { v: undefined })), IMP, FRENTES, PERS: PERS.map(p => Object.assign({}, p, { solicitante: undefined })), FERIADOS });
function usarCopia(c) { ({ L, CFG, OBRA_NOME, VERS, ATV, MAPA, IMP, FRENTES, PERS, FERIADOS } = c); PCP = c.PCP.map(i => Object.assign(i, { v: VERS.find(v => v.id === i.versao) })); FER_CACHE = {}; HIST = null; AV_CACHE = null; }
// sem sinal, ou com sinal ruim por mais de 10 segundos, vale a cópia; se a leitura chegar depois, a tela troca sozinha
async function carregarNova() {
  const lendo = carregar(); let prazo;
  try { await Promise.race([lendo, new Promise((_, nao) => { prazo = setTimeout(() => nao(new Error('fetch: demorou demais')), 10000); })]); }
  catch (e) { const c = (!navigator.onLine || /fetch|network|load failed/i.test(String(e.message || e))) && await NOVA.copia(NV); if (!c) return lendo; usarCopia(c); lendo.then(() => render(), () => {}); }
  finally { clearTimeout(prazo); }
}
async function recarregar() { if (NOVA && !navigator.onLine) return; try { await carregar(); render(); } catch (e) { toast('Não foi possível atualizar: ' + erroMsg(e)); } }
document.addEventListener('visibilitychange', () => { if (!document.hidden && NV && $('ovl').hidden) recarregar(); });

/* ---------------- situação de uma atividade (sempre em relação a hoje) ---------------- */
function situacao(a) {
  const h = hoje(), si = segunda(h), sf = somaDias(si, 4), ini = a.inicio, fim = a.termino;
  if (a.concluida) return ['conc', 'Concluída'];
  if (!ini && !fim) return ['nd', 'Sem data'];
  if (fim && (periodo(a).fer ? fim : uFim(fim)) < h) return ['atr', 'Atrasada'];
  if (!fim && ini < h) return ['and', 'Começou, sem término'];
  const i0 = ini || fim, f0 = fim || ini;
  if (i0 <= h && f0 >= h) return ['and', 'Em andamento'];
  if (i0 <= sf && f0 >= si) return ['sem', 'Esta semana'];
  if (i0 <= somaDias(h, 21)) return ['prox', 'Próximas'];
  return ['mais', 'Mais adiante'];
}
const rotAtv = a => a.atividade + (a.local ? ' · ' + a.local : '');
const datas = a => { if (a.inicio && a.termino) { const n = duracaoUtil(a); return fmtDs(a.inicio) + ' → ' + fmtDs(a.termino) + (n ? ' · ' + n + (n === 1 ? ' dia útil' : ' dias úteis') : ''); }
  return a.termino ? 'até ' + fmtDs(a.termino) : a.inicio ? 'de ' + fmtDs(a.inicio) : 'sem data'; };

/* ---------------- erros e pontos de atenção do planejamento ---------------- */
// regras de ordem entre serviços no mesmo pavimento (antes → depois). estrita: o seguinte não pode começar antes de o anterior terminar
const ORDEM = [
  [/DRYWALL ESTRUTURA/, /DRYWALL PLAQUEAMENTO/, false], [/DRYWALL PLAQUEAMENTO/, /DRYWALL FITAMENTO/, false],
  [/HIDRAULICA DRYWALL/, /DRYWALL PLAQUEAMENTO/, false], [/ELETRICA DRYWALL/, /DRYWALL PLAQUEAMENTO/, false],
  [/DRYWALL FITAMENTO/, /^PINTURA$/, false], [/IMPERMEABILIZACAO E MURETA BOX/, /^CERAMICA$/, true],
  [/PREPARACAO PARA IMPERMEABILIZACAO/, /IMPERMEABILIZACAO COM MANTA/, true], [/IMPERMEABILIZACAO COM MANTA/, /PROTECAO MECANICA|CONTRAPISO SOBRE IMPERMEABILIZACAO/, true]
];
const chLocal = r => (r.pavimentos && r.pavimentos.length ? r.pavimentos.join('+') : norm(r.local).replace(/[º°]/g, '').replace(/^(\d+)$/, n => String(+n)));
function verificar(linhas, ref) {
  const A = []; const nome = r => r.atividade + (r.local ? ' · ' + r.local : '');
  const add = (nivel, r, txt, tipo) => A.push({ nivel, tipo, chave: r ? r.chave : null, grupo: r ? r.grupo : '', item: r ? nome(r) : '', txt });
  for (const r of linhas) {
    if (!r.atividade || /^\(SEM DESCRICAO\)$/.test(norm(r.atividade))) add('erro', r, 'Linha sem descrição' + (r.terminoTxt || r.inicioTxt ? ' (data "' + (r.inicioTxt || r.terminoTxt) + '")' : '') + '.', 'vazia');
    if (r.inicioTxt && !r.inicio) add('erro', r, 'Início "' + r.inicioTxt + '" não é uma data.', 'data');
    if (r.terminoTxt && !r.termino) add('erro', r, 'Término "' + r.terminoTxt + '" não é uma data.', 'data');
    if (r.inicio && r.termino && r.termino < r.inicio) add('erro', r, 'Termina (' + fmtD(r.termino) + ') antes de começar (' + fmtD(r.inicio) + ').', 'inverso');
    // começar e terminar só em dia útil (o período pode ter fim de semana no meio)
    const FDS = { 6: 'sábado', 0: 'domingo' };
    if (r.inicio && FDS[dt(r.inicio).getDay()] != null) add('erro', r, 'Início ' + fmtD(r.inicio) + ' cai num ' + FDS[dt(r.inicio).getDay()] + ': a atividade tem que começar em dia útil; seria ' + fmtD(uIni(r.inicio)) + '?', 'fds');
    if (r.termino && FDS[dt(r.termino).getDay()] != null) add('erro', r, 'Término ' + fmtD(r.termino) + ' cai num ' + FDS[dt(r.termino).getDay()] + ': a atividade tem que terminar em dia útil; seria ' + fmtD(uFim(r.termino)) + '?', 'fds');
  }
  // mesma atividade em vários pavimentos: ano trocado e fora da sequência
  const porAtv = new Map(); linhas.forEach(r => { if (!r.atividade) return; const k = norm(r.grupo) + '|' + norm(r.atividade); if (!porAtv.has(k)) porAtv.set(k, []); porAtv.get(k).push(r); });
  for (const G of porAtv.values()) {
    const ds = G.map(r => r.inicio || r.termino).filter(Boolean).sort(); if (ds.length < 3) continue;
    const med = ds[ds.length >> 1];
    for (const r of G) for (const c of ['inicio', 'termino']) { const d = r[c]; if (!d) continue;
      const off = Math.abs(difDias(med, d)); if (off < 240) continue;
      const y = +d.slice(0, 4), alt = [y - 1, y + 1].map(n => n + d.slice(4)).find(x => Math.abs(difDias(med, x)) < 120);
      if (alt) add('erro', r, (c === 'inicio' ? 'Início' : 'Término') + ' ' + fmtD(d) + ': provável ano errado (as outras ficam perto de ' + fmtD(med) + '; seria ' + fmtD(alt) + '?).', 'ano'); }
    if (G.length >= 4) {
      const v = G.filter(r => r.inicio && !A.some(x => x.chave === r.chave && x.tipo === 'ano'));
      let sobe = 0; for (let i = 1; i < v.length; i++) if (v[i].inicio >= v[i - 1].inicio) sobe++;
      if (v.length >= 4 && sobe / (v.length - 1) >= 0.6) for (let i = 1; i < v.length; i++) if (difDias(v[i].inicio, v[i - 1].inicio) > 14)
        add('atencao', v[i], 'Fora da sequência: começa em ' + fmtD(v[i].inicio) + ', antes de ' + v[i - 1].local + ' (' + fmtD(v[i - 1].inicio) + '), que vem antes na lista.', 'seq');
    }
  }
  // ordem entre serviços no mesmo pavimento
  for (const [pa, pb, estrita] of ORDEM) {
    const As = linhas.filter(r => pa.test(norm(r.atividade)) && !r.concluida), Bs = linhas.filter(r => pb.test(norm(r.atividade)) && !r.concluida);
    for (const b of Bs) { const a = As.find(x => chLocal(x) === chLocal(b)); if (!a || !b.inicio) continue;
      const aIni = a.inicio; if (!aIni) continue;
      if (b.inicio < aIni) add('erro', b, 'Começa (' + fmtD(b.inicio) + ') antes de "' + a.atividade + '" no mesmo local (' + fmtD(aIni) + ').', 'ordem');
      else if (estrita && a.termino && b.inicio <= a.termino) add('atencao', b, 'Começa (' + fmtD(b.inicio) + ') antes de terminar "' + a.atividade + '" (' + fmtD(a.termino) + ').', 'ordem'); }
  }
  // repetida (mesma atividade e local duas vezes)
  const ch = new Map(); linhas.forEach(r => { const k = norm(r.grupo) + '|' + norm(r.atividade) + '|' + norm(r.local); ch.set(k, (ch.get(k) || 0) + 1); });
  for (const [k, n] of ch) if (n > 1) { const r = linhas.find(x => norm(x.grupo) + '|' + norm(x.atividade) + '|' + norm(x.local) === k); add('atencao', r, 'Aparece ' + n + ' vezes no planejamento.', 'dup'); }
  if (ref) for (const r of linhas) for (const c of ['inicio', 'termino']) if (r[c] && difDias(ref, r[c]) > 400 && !A.some(x => x.chave === r.chave && x.tipo === 'ano')) add('atencao', r, 'Data muito distante: ' + fmtD(r[c]) + '.', 'longe');
  return A;
}
// avisos calculados sobre as atividades como estão agora (depois de correções e conclusões no app),
// tirando os que a Engenharia já conferiu ("está certo")
const chaveAviso = x => (x.chave || '') + '|' + x.txt;
let AV_CACHE = null;
function avisosAtuais(todos) {
  if (!AV_CACHE) { const v = ultimaMP(); const at = ATV.filter(a => a.ativa);
    const L2 = verificar(at, v ? v.referencia : null);
    at.filter(a => a.ajuste).forEach(a => L2.push({ nivel: 'ajuste', tipo: 'ajuste', chave: a.chave, grupo: a.grupo, item: rotAtv(a), txt: a.ajuste + ' → ' + datas(a) }));
    AV_CACHE = L2; }
  return todos ? AV_CACHE : AV_CACHE.filter(x => x.nivel === 'ajuste' || !MAPA.aviso[chaveAviso(x)]);
}
const conferidos = () => (AV_CACHE || avisosAtuais(true)) && AV_CACHE.filter(x => x.nivel !== 'ajuste' && MAPA.aviso[chaveAviso(x)]);
const avisosDe = chave => avisosAtuais().filter(x => x.chave === chave);

/* ---------------- ligações: serviço, frentes, modificações, PCP ---------------- */
const frenteDe = (sv, pav) => FRENTES.find(f => f.servico === sv && f.pavimento === pav) || null;
const ciencia = (p, sv) => (p.pers_ciencias || []).find(c => c.servico === sv);
const persDaFrente = (sv, pav) => PERS.filter(p => p.pavimento === pav && ['aprovada', 'executada', 'conferida', 'solicitada'].includes(p.status) && (p.itens || []).some(i => i.servico === sv));
// o que impede a frente (vem do banco): modificação sem ciência ou em aprovação e pendência que trava o serviço
const impDe = (sv, pav, tipo) => IMP.filter(x => x.servico === sv && x.pavimento === pav && (!tipo || x.tipo === tipo));
const listaE = l => { l = [...new Set(l)]; return l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1] : l[0] || ''; };
const aptos = L2 => { const u = L2.map(x => x.unidade).filter(Boolean).sort((a, b) => String(a).localeCompare(String(b), 'pt', { numeric: true })); return listaE(u); };
const noApto = L2 => { const n = new Set(L2.map(x => x.unidade).filter(Boolean)).size; return n ? (n > 1 ? 'aptos ' : 'apto ') + aptos(L2) : ''; };
const art = (a, L2) => a + (new Set(L2.map(x => x.unidade)).size > 1 ? 's ' : ' ') + noApto(L2);   // "no apto 402", "nos aptos 804 e 806"
const travam = L2 => 'pendência' + (L2.length > 1 ? 's ' : ' ') + listaE(L2.map(x => '#' + x.numero)) + (L2.length > 1 ? ' travam' : ' trava');
// situação de uma frente. Liberada volta a alertar quando algo muda depois da liberação; quem ficou de fora continua de fora
function estadoFrente(sv, pav) {
  const fr = frenteDe(sv, pav), lib = !!(fr && fr.liberada_em), imp = impDe(sv, pav), fora = lib ? fr.fora || [] : [];
  const dep = lib ? imp.filter(x => new Date(x.desde) > new Date(fr.liberada_em)) : imp, de = t => dep.filter(x => x.tipo === t);
  return { fr, lib, imp, fora, novos: lib ? dep : [], pend: de('pendencia'), cien: de('ciencia'), apr: de('aprovacao'), ps: persDaFrente(sv, pav) };
}
const atvsDaFrente = (sv, pav) => ATV.filter(a => a.ativa && a.servico === sv && (a.pavimentos || []).includes(pav)).sort((a, b) => String(a.inicio || a.termino || '9').localeCompare(String(b.inicio || b.termino || '9')));
// o que trava ou pede atenção numa atividade (para "o que preparar")
function bandeiras(a) {
  const f = [];
  if (a.servico && !a.concluida) for (const pav of a.pavimentos || []) { const e = estadoFrente(a.servico, pav), p = pav + (e.lib ? ' (já liberada): ' : ': ');
    if (e.pend.length) f.push(['bad', p + travam(e.pend)]);
    if (e.cien.length) f.push(['bad', p + 'falta ciência ' + art('no', e.cien)]);
    if (e.apr.length) f.push(['warn', p + 'modificação em aprovação ' + art('no', e.apr)]);
    if (e.fora.length) f.push(['warn', pav + ': liberada menos ' + art('o', e.fora)]);
    const cientes = e.ps.filter(x => !e.novos.concat(e.lib ? e.fora : e.imp).some(i => i.id === x.id)); if (cientes.length) f.push(['info', pav + ': ' + noApto(cientes) + (cientes.length > 1 ? ' modificados' : ' modificado')]);
    if (e.lib) { if (!e.novos.length && !e.fora.length) f.push(['ok', pav + ': frente liberada']); } else if (e.ps.length && !e.imp.length) f.push(['warn', pav + ': frente a liberar']); }
  const av = avisosDe(a.chave); if (av.some(x => x.nivel === 'erro')) f.push(['bad', 'erro no planejamento']); else if (av.length) f.push(['warn', 'conferir datas']);
  if (a.n_mudancas) f.push(['info', 'reprogramada ' + a.n_mudancas + '×']);
  if (!a.equipe) f.push(['warn', 'sem equipe']);
  return f;
}
const flagsHtml = a => { const f = bandeiras(a); return f.length ? `<span class="flags">${f.map(([k, t]) => `<span class="fl ${k}">${esc(t)}</span>`).join('')}</span>` : ''; };
// item do PCP → atividade do médio prazo (ligação feita à mão ou sugerida pelo texto, pavimento e semana)
const STOP = new Set(['PARA', 'COM', 'DOS', 'DAS', 'NOS', 'NAS', 'NOS', 'PAVIMENTO', 'ANDAR', 'PAV', 'APTO', 'TODOS', 'TODAS', 'DIAS', 'DIA', 'LADO', 'FACHADA', 'GERAL', 'PAVEI', 'EQUIPE', 'QUE', 'POR', 'SEM', 'AOS', 'UMA', 'TETO', 'PAREDE', 'PAREDES']);
const tokens = s => new Set(norm(s).replace(/[^A-Z0-9 ]/g, ' ').split(' ').filter(w => w.length >= 3 && !/^\d/.test(w) && !STOP.has(w)).map(w => w.replace(/(COES|CAO|MENTO|S)$/, '')));
// atrasadas: só na versão nova, para achar a atividade que já devia ter terminado antes da semana do PCP
function ligacaoPCP(it, atrasadas) {
  if (it.ligado === 'nenhum') return null;
  if (it.ligado === 'manual' && it.atividade) { const a = ATV.find(x => x.id === it.atividade); return a ? { a, auto: false } : null; }
  const v = it.v || {}; const ini = v.referencia, fim = v.proxima || (ini && somaDias(ini, 5));
  const pvs = PP.pavimentosNoTexto(it.texto, pavNomes()); const tk = tokens(it.texto + ' ' + it.frente);
  let best = null, bs = 1.5;
  for (const a of ATV) { if (!a.ativa || a.concluida) continue;
    const ai = a.inicio || a.termino, af = a.termino || a.inicio; if (ini && ai && (ai > fim || (af < ini && !atrasadas))) continue;
    const ta = tokens(a.atividade + ' ' + a.grupo); let s = 0; tk.forEach(w => { if (ta.has(w)) s++; });
    if (pvs.length) { if (!(a.pavimentos || []).some(p => pvs.includes(p))) continue; s += 1.5; }
    if (s > bs) { bs = s; best = a; } }
  return best ? { a: best, auto: true } : null;
}

/* ======================= telas ======================= */
function render() {
  if (NOVA) return NOVA.render();
  const m = $('main'), av = avisosAtuais(), nErr = av.filter(x => x.nivel === 'erro').length, nAt = av.filter(x => x.nivel === 'atencao').length;
  const v = ultimaMP();
  m.innerHTML = `<nav class="crumbs" aria-label="Caminho"><a href="index.html">Obras</a><span>›</span><a href="index.html?obra=${encodeURIComponent(OBRA)}">${esc(OBRA_NOME)}</a><span>›</span><span>Planejamento</span></nav>
    <div class="tabs"><div class="seg">${[['semana', 'Semana'], ['quadro', 'Quadro'], ['mp', 'Médio prazo'], ['frentes', 'Frentes'], ['revisar', 'Revisar', nErr + nAt], ['hist', 'Histórico']]
      .map(([k, t, n]) => `<button type="button" class="tab${k === 'revisar' && nErr ? ' erro' : ''}" data-tab="${k}" aria-pressed="${TAB === k}">${t}${n ? `<b>${n}</b>` : ''}</button>`).join('')}</div></div>
    ${v || edita() ? `<div class="topo">${v ? `<p class="muted" style="margin:0">Médio prazo da reunião de <b>${fmtD(v.referencia)}</b>${v.proxima ? ' · próxima em ' + fmtD(v.proxima) : ''} · importado ${fmtDH(v.criado_em)} por ${esc(nomeDe(v.criado_por))}</p>` : '<span></span>'}${edita() && VERS.length ? '<button class="btn sm" type="button" id="bImp">⇪ Importar PDF</button>' : ''}</div>` : ''}
    ${AVISO_LEITURA.length ? `<div class="alerta"><span class="ic">!</span><span><b>Não deu para ler ${esc(listaE(AVISO_LEITURA))}</b><small>Os avisos desta tela podem estar incompletos. Recarregue antes de liberar qualquer frente.</small></span></div>` : ''}
    <div id="tabBody" style="display:grid;gap:14px"></div>`;
  m.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { TAB = b.dataset.tab; render(); });
  if ($('bImp')) $('bImp').onclick = () => $('arqPdf').click();
  if (!VERS.length) { $('tabBody').innerHTML = `<div class="vazio"><h3>Nenhum planejamento importado</h3><p class="muted" style="margin:0">${edita() ? 'Anexe o PDF do <b>médio prazo</b> (e, se quiser, o do <b>PCP</b> da semana). O sistema lê as atividades e as datas, aponta os erros e liga cada atividade às frentes e às modificações.' : 'Quando a Engenharia importar o médio prazo, ele aparece aqui.'}</p>${edita() ? '<button class="btn" type="button" id="bImp0">⇪ Importar PDF</button>' : ''}</div>`;
    if ($('bImp0')) $('bImp0').onclick = () => $('arqPdf').click(); }
  else ({ semana: renderSemana, quadro: renderQuadro, mp: renderMP, frentes: renderFrentes, revisar: renderRevisar, hist: renderHist }[TAB] || renderSemana)();
}
const grupoUtil = a => { const g = norm(a.grupo).split(/[ /]/)[0]; return a.grupo && !norm(a.atividade).includes(g) ? a.grupo.length > 26 ? a.grupo.slice(0, 24) + '…' : a.grupo : ''; };
const linhaAtv = (a, mk, extra) => { const [k] = situacao(a); const av = avisosDe(a.chave);
  const cor = /mk ini/.test(mk || '') ? 'c-ini' : /mk fim/.test(mk || '') ? 'c-fim' : /mk and/.test(mk || '') ? 'c-and' : '';
  return `<button type="button" class="at ${k === 'atr' ? 'atr' : cor || (av.some(x => x.nivel === 'erro') ? 'err' : a.concluida ? 'ok' : '')}" data-a="${esc(a.id)}">${mk || '<span></span>'}<b>${esc(rotAtv(a))}</b><span class="tg">${esc(a.equipe || '')}</span>
    <small>${[grupoUtil(a), datas(a), extra].filter(Boolean).map(esc).join(' · ')}</small>${flagsHtml(a)}</button>`; };
// linha com o botão ✓ (marcar como concluída) para a Engenharia
const linhaCk = (a, mk, extra) => edita() && !a.concluida ? `<div class="atw">${linhaAtv(a, mk, extra)}<button type="button" class="ck" data-ck="${esc(a.id)}" title="Marcar como concluída" aria-label="Marcar ${esc(rotAtv(a))} como concluída">✓</button></div>` : linhaAtv(a, mk, extra);
async function concluir(id, sim) {
  const a = ATV.find(x => x.id === id); if (!a) return;
  const { error } = await sb.rpc('plan_concluir', { p_id: id, p_concluida: sim });
  if (error) { toast('Não foi possível: ' + erroMsg(error)); return; }
  a.concluida = sim; a.concluida_app = sim; AV_CACHE = null;
  if ($('ovl').hidden) render(); else { closeSheet(); render(); }
  toast(sim ? 'Concluída: ' + rotAtv(a) : 'Reaberta: ' + rotAtv(a), 6000, sim ? ['Desfazer', () => concluir(id, false)] : null);
}
// listas recolhíveis lembram se estavam abertas (a tela é redesenhada depois de cada ✓)
const ABERTOS = new Map();
document.addEventListener('toggle', ev => { const d = ev.target; if (d && d.dataset && d.dataset.k) ABERTOS.set(d.dataset.k, d.open); }, true);
const ab = (k, def) => ` data-k="${esc(k)}"${(ABERTOS.has(k) ? ABERTOS.get(k) : def) ? ' open' : ''}`;
const ligarCliques = el => { el.querySelectorAll('[data-ck]').forEach(b => b.onclick = ev => { ev.stopPropagation(); b.disabled = true; concluir(b.dataset.ck, true); }); el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => fichaAtv(b.dataset.a)); el.querySelectorAll('[data-pcp]').forEach(b => b.onclick = () => fichaPCP(b.dataset.pcp)); };

/* ---------------- Semana: a semana toda ou um dia + o que preparar ---------------- */
let DIA = null;   // null = semana toda; 0..4 = segunda..sexta (só os dias úteis)
const UTEIS = [0, 1, 2, 3, 4];
// dias úteis (segunda a sexta) entre duas datas: de a (exclusivo) até b (inclusivo)
// o médio prazo dá um período; o trabalho acontece nos dias úteis dentro dele:
// início no fim de semana → segunda seguinte; término no fim de semana → sexta anterior
const diaSem = d => dt(d).getDay();
// feriado e recesso contam como fim de semana, na Semana e no Quadro
const util = d => diaSem(d) >= 1 && diaSem(d) <= 5 && !feriado(d);
const uIni = d => { while (d && !util(d)) d = somaDias(d, 1); return d; };
const uFim = d => { while (d && !util(d)) d = somaDias(d, -1); return d; };
// os dias em que a atividade acontece: de i a f. fer: o período inteiro cai em feriado ou fim de semana (precisa de nova data)
const periodo = a => { const i0 = a.inicio || a.termino, f0 = a.termino || a.inicio; if (!i0) return { i: null, f: null, fer: false };
  const f = uFim(f0), i = a.inicio ? uIni(i0) : f; return a.termino && f < i ? { i, f, fer: f0 >= i0 } : { i, f: a.termino ? f : i, fer: false }; };
const duracaoUtil = a => { const i = uIni(a.inicio), f = uFim(a.termino); return i && f && f >= i ? diasUteis(somaDias(i, -1), f) : null; };
function diasUteis(a, b) { let n = 0, d = a; while (d < b) { d = somaDias(d, 1); if (util(d)) n++; } return n; }
// o que devia ter terminado antes da semana si e não está concluído (só para a semana atual e a seguinte)
function sobrou(si) { const h = hoje(); if (somaDias(si, 6) < h || si > somaDias(segunda(h), 7)) return []; const lim = si <= h ? h : si;
  return ATV.filter(a => a.ativa && !a.concluida).filter(a => { const p = periodo(a); return p.f && (p.fer ? (a.termino || a.inicio) : p.f) < lim; }).sort((a, b) => periodo(a).f.localeCompare(periodo(b).f)); }
const semDia = si => ATV.filter(a => a.ativa && !a.concluida && periodo(a).fer && a.inicio <= somaDias(si, 6) && a.termino >= si);
const quando = a => a.termino ? 'terminava ' + fmtDs(a.termino) : 'começou ' + fmtDs(a.inicio) + ', sem término';
const blocoSobrou = (si, L2) => { if (!L2.length) return ''; const h = hoje(), n = L2.length;
  return `<details class="box atr"${ab('atr')}><summary><b>${si <= h ? plural(n, 'atrasada') : n + (n === 1 ? ' ainda não concluída' : ' ainda não concluídas')}</b><small>${si <= h ? (n === 1 ? 'devia' : 'deviam') + ' ter terminado antes de hoje' : n === 1 ? 'termina antes desta semana. Se não ficar pronta, continua nela' : 'terminam antes desta semana. Se não ficarem prontas, continuam nela'}${edita() ? '. Toque em ✓ no que já foi feito' : ''}</small></summary><div class="lst">${L2.map(a => { const f = periodo(a).f, d = f < h ? diasUteis(f, h) : 0;
    return linhaCk(a, '<span class="mk ' + (d ? 'atr' : 'fim') + '">' + (d ? d + (d === 1 ? ' dia útil' : ' dias úteis') : 'até ' + fmtDs(f)) + '</span>'); }).join('')}</div></details>`; };
const blocoSemDia = L2 => L2.length ? `<details class="box" open><summary><b>${plural(L2.length, 'atividade')} só em feriado ou fim de semana</b><small>${L2.length === 1 ? 'precisa' : 'precisam'} de nova data</small></summary><div class="lst">${L2.map(a => linhaCk(a, '<span class="mk atr">' + fmtDs(a.inicio) + '</span>')).join('')}</div></details>` : '';
function renderSemana() {
  const si = SEM, sf = somaDias(si, 4), sd = somaDias(si, 6), h = hoje(), prox = somaDias(si, 7), proxF = somaDias(si, 11);
  const at = ATV.filter(a => a.ativa && !a.concluida && !periodo(a).fer);
  const pcpSem = PCP.filter(i => i.v && segunda(i.v.referencia) === si), sabado = pcpSem.some(i => (i.dias || []).includes(5));
  // sem PCP desta semana: o que o PCP anterior marcou com "+3 dias" continua
  const segue = pcpSem.length ? [] : PCP.filter(i => i.v && segunda(i.v.referencia) === somaDias(si, -7) && PP.diasAMais(i.texto));
  const pcpV = pcpSem.length ? pcpSem[0].v : null, ppc = ((pcpV || {}).resumo || {}).ppc || {};
  if (DIA == null && si === segunda(h) && h <= sf && !renderSemana.escolheu) DIA = difDias(si, h);
  const ini0 = a => periodo(a).i, fim0 = a => periodo(a).f, temUtil = UTEIS.some(k => util(somaDias(si, k)));
  const atrasada = a => situacao(a)[0] === 'atr';
  // num dia: começa, termina e em execução (começou antes e termina depois)
  const noDia = d => ({ ini: at.filter(a => a.inicio && uIni(a.inicio) === d), fim: at.filter(a => a.termino && uFim(a.termino) === d && !(a.inicio && uIni(a.inicio) === d)),
    and: util(d) ? at.filter(a => ini0(a) && ini0(a) < d && fim0(a) > d) : [] });
  // atrasada aparece em vermelho no lugar dela (começa, em execução ou termina)
  const mk = (a, cls, txt) => atrasada(a) ? '<span class="mk atr">atrasada</span>' : '<span class="mk ' + cls + '">' + txt + '</span>';
  const cont = k => { const x = noDia(somaDias(si, k)); return x.ini.length + x.fim.length; };
  const blocoPCP = its => { const grp = new Map(); its.forEach(i => { const g = i.frente + (i.empresa && i.empresa !== i.frente ? ' · ' + i.empresa : ''); if (!grp.has(g)) grp.set(g, []); grp.get(g).push(i); });
    return [...grp.entries()].map(([g, L2]) => `<details class="box"${ab('pcp:' + g)}><summary>${esc(g)} <small>${plural(L2.length, 'item', 'itens')}${(ppc.equipes || {})[g] ? '. PPC ' + esc(ppc.equipes[g]) : ''}</small></summary><div class="lst">${L2.map(pcpHtml).join('')}</div></details>`).join(''); };
  const sec = (cls, tit, L2, linha, vazio, sub) => `<section class="secao"><h3><span class="pt ${cls}"></span>${tit} <small>${L2.length}${sub ? ' · ' + sub : ''}</small></h3>${L2.length ? `<div class="lst">${L2.map(linha).join('')}</div>` : `<span class="vz">${vazio}</span>`}</section>`;
  const dd = d => { const k = difDias(si, d); return (k >= 0 && k <= 4 ? ['Seg', 'Ter', 'Qua', 'Qui', 'Sex'][k] + ' ' : '') + fmtDs(d); };
  let corpo;
  if (DIA == null) {
    const ini = at.filter(a => a.inicio && uIni(a.inicio) >= si && uIni(a.inicio) <= sf).sort((a, b) => uIni(a.inicio).localeCompare(uIni(b.inicio)));
    const fim = at.filter(a => a.termino && uFim(a.termino) >= si && uFim(a.termino) <= sf && !(a.inicio && uIni(a.inicio) >= si)).sort((a, b) => uFim(a.termino).localeCompare(uFim(b.termino)));
    const and = !temUtil ? [] : at.filter(a => ini0(a) && ini0(a) < si && fim0(a) > sf).sort((a, b) => fim0(a).localeCompare(fim0(b)));
    corpo = sec('ini', 'Começam nesta semana', ini, a => (atrasada(a) ? linhaCk : linhaAtv)(a, mk(a, 'ini', dd(uIni(a.inicio)))), 'Nada começa nesta semana.')
      + sec('and', 'Em execução a semana toda', and, a => linhaCk(a, mk(a, 'and', 'até ' + fmtDs(fim0(a)))), 'Nada em execução a semana toda.')
      + sec('fim', 'Terminam nesta semana', fim, a => linhaCk(a, mk(a, 'fim', dd(uFim(a.termino)))), 'Nada termina nesta semana.')
      + (pcpSem.length ? `<section class="secao"><h3>PCP da semana <small>${plural(pcpSem.length, 'item', 'itens')} por equipe${ppc.semana ? '. PPC da semana: ' + esc(ppc.semana) : ''}</small></h3>${blocoPCP(pcpSem)}</section>` : '')
      + (segue.length ? `<section class="secao"><h3>Continua do PCP anterior <small>${plural(segue.length, 'serviço marcado', 'serviços marcados')} com mais dias</small></h3>${blocoPCP(segue)}</section>` : '');
  } else {
    const d = somaDias(si, DIA), x = noDia(d), pc = pcpSem.filter(i => (i.dias || []).includes(DIA));
    corpo = `<section class="secao"><h3>${DSEM[DIA]}, ${fmtD(d)}${d === h ? ' <small>hoje</small>' : ''}${feriado(d) ? ' <small>feriado: ' + esc(feriado(d)) + '</small>' : ''}</h3></section>`
      + sec('ini', 'Começam', x.ini, a => (atrasada(a) ? linhaCk : linhaAtv)(a, mk(a, 'ini', 'começa')), 'Nada começa neste dia.')
      + sec('and', 'Em execução', x.and, a => linhaCk(a, mk(a, 'and', 'até ' + fmtDs(fim0(a)))), 'Nada em execução neste dia.')
      + sec('fim', 'Terminam', x.fim, a => linhaCk(a, mk(a, 'fim', 'termina')), 'Nada termina neste dia.')
      + (pc.length ? `<section class="secao"><h3>No PCP <small>${plural(pc.length, 'item', 'itens')} marcados para ${DSEM[DIA].toLowerCase()}</small></h3>${blocoPCP(pc)}</section>` : pcpV ? '<span class="vz">Nada do PCP marcado para este dia.</span>' : '');
  }
  // preparar: começa na semana seguinte (segunda a sexta); atrasadas (em dias úteis)
  const prep = at.filter(a => a.inicio && uIni(a.inicio) >= prox && uIni(a.inicio) <= proxF).sort((a, b) => a.inicio.localeCompare(b.inicio));
  const travadas = prep.filter(a => bandeiras(a).some(f => f[0] === 'bad'));
  $('tabBody').innerHTML = `<div class="semnav"><button class="btn ghost sm" id="sAnt" type="button" aria-label="Semana anterior">‹</button><h2>${fmtDs(si)} a ${fmtD(sf)}</h2>${si !== segunda(h) ? '<button class="btn ghost sm" id="sHoje" type="button">Hoje</button>' : ''}<button class="btn ghost sm" id="sProx" type="button" aria-label="Semana seguinte">›</button></div>
    <div class="chips" role="group" aria-label="Dia"><button type="button" class="chip" data-dia="" aria-pressed="${DIA == null}">Semana</button>${UTEIS.concat(sabado ? 5 : []).map(k => { const d = somaDias(si, k), n = k < 5 ? cont(k) : pcpSem.filter(i => i.dias.includes(5)).length;
      return `<button type="button" class="chip${d === h ? ' hj' : ''}" data-dia="${k}" aria-pressed="${DIA === k}">${DSEM[k].slice(0, 3)} ${d.slice(8)}${n ? `<span class="n">${n}</span>` : ''}</button>`; }).join('')}</div>
    <div class="leg"><span><span class="pt ini" style="display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--accent)"></span> começa</span><span><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--warn)"></span> em execução</span><span><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--ok)"></span> termina</span><span><span style="display:inline-block;width:9px;height:9px;border-radius:50%;background:var(--bad)"></span> atrasada</span></div>
    ${blocoSobrou(si, sobrou(si))}${blocoSemDia(semDia(si))}
    ${corpo}
    <details class="box"${ab('prep', travadas.length > 0)}><summary>Preparar para a semana seguinte <small>${plural(prep.length, 'começa', 'começam')} de ${fmtDs(prox)} a ${fmtDs(proxF)}${travadas.length ? ' · ' + travadas.length + ' com pendência' : ''}</small></summary>
      ${prep.length ? `<div class="lst">${prep.map(a => linhaAtv(a, '<span class="mk ini">' + fmtDs(a.inicio) + '</span>')).join('')}</div>` : '<span class="vz">Nada começa na semana seguinte.</span>'}</details>
    <p class="muted" style="margin:0">Dias úteis: segunda a sexta, fora feriados. O período do médio prazo vale só nesses dias (término no sábado conta como sexta).${UTEIS.some(k => feriado(somaDias(si, k))) ? ' Feriado: ' + UTEIS.map(k => somaDias(si, k)).filter(feriado).map(d => fmtDs(d) + ' ' + esc(feriado(d))).join(', ') + '.' : ''} ${pcpV ? `PCP importado em ${fmtDH(pcpV.criado_em)}.` : `Sem PCP desta semana.${edita() ? ' Importe o PDF do plano semanal para ver as tarefas de cada dia.' : ''}`}</p>`;
  $('sAnt').onclick = () => { SEM = somaDias(SEM, -7); DIA = null; renderSemana.escolheu = true; renderSemana(); };
  $('sProx').onclick = () => { SEM = somaDias(SEM, 7); DIA = null; renderSemana.escolheu = true; renderSemana(); };
  if ($('sHoje')) $('sHoje').onclick = () => { SEM = segunda(hoje()); DIA = null; renderSemana.escolheu = false; renderSemana(); };
  $('tabBody').querySelectorAll('[data-dia]').forEach(b => b.onclick = () => { DIA = b.dataset.dia === '' ? null : +b.dataset.dia; renderSemana.escolheu = true; renderSemana(); });
  ligarCliques($('tabBody'));
}
/* ---------------- Quadro: o que acontece em cada dia da semana ---------------- */
// feriados: os nacionais, os de RS e Porto Alegre e os cadastrados na tabela feriados (mesma regra do aviso das 8h)
function pascoa(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3),
  h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return iso(new Date(y, Math.floor(n / 31) - 1, n % 31 + 1)); }
const FIXOS = { '01-01': 'Confraternização', '02-02': 'Navegantes', '04-21': 'Tiradentes', '05-01': 'Dia do Trabalho', '09-07': 'Independência', '09-20': 'Farroupilha',
  '10-12': 'N. S. Aparecida', '11-02': 'Finados', '11-15': 'República', '11-20': 'Consciência Negra', '12-25': 'Natal' };
const feriado = d => d in FER_CACHE ? FER_CACHE[d] : (FER_CACHE[d] = FERIADOS[d] || FIXOS[d.slice(5)] || ({ '-48': 'Carnaval', '-47': 'Carnaval', '-2': 'Sexta-feira Santa', '60': 'Corpus Christi' })[difDias(pascoa(+d.slice(0, 4)), d)] || null);
let QSEM = null, QPAV = '';
// atividades da semana com os dias úteis em que cada uma acontece
function quadroDados(si) {
  const dias = UTEIS.map(k => somaDias(si, k)), fer = dias.map(feriado);
  const ini0 = a => periodo(a).i, fim0 = a => periodo(a).f, noPav = a => !QPAV || (a.pavimentos || []).includes(QPAV);
  const grupos = [...new Set(ATV.filter(a => a.ativa).map(a => a.grupo))];
  const linhas = ATV.filter(a => a.ativa && !a.concluida && ini0(a) && noPav(a))
    .map(a => ({ a, i: ini0(a), f: fim0(a), on: dias.map((d, k) => !fer[k] && ini0(a) <= d && d <= fim0(a)) }))
    .filter(x => x.on.some(Boolean))
    .sort((x, y) => grupos.indexOf(x.a.grupo) - grupos.indexOf(y.a.grupo) || x.i.localeCompare(y.i) || String(x.a.local || '').localeCompare(String(y.a.local || ''), 'pt', { numeric: true }));
  const G = new Map(); linhas.forEach(x => { const g = x.a.grupo || 'Outros'; if (!G.has(g)) G.set(g, []); G.get(g).push(x); });
  return { dias, fer, linhas, G, antes: sobrou(si).filter(noPav), semData: semDia(si).filter(noPav) };
}
function renderQuadro() {
  const h = hoje(), proxSeg = somaDias(segunda(h), 7); if (!QSEM) QSEM = proxSeg;
  const si = QSEM, { dias, fer, linhas, G, antes, semData } = quadroDados(si);
  const pavs = pavNomes().filter(p => ATV.some(a => a.ativa && !a.concluida && (a.pavimentos || []).includes(p)));
  const nDia = k => linhas.filter(x => x.on[k]).length;
  const nomeSem = si === segunda(h) ? 'Esta semana' : si === proxSeg ? 'Próxima semana' : '';
  const per = x => (x.i === x.f ? fmtDs(x.i) : fmtDs(x.i) + ' → ' + fmtDs(x.f));
  $('tabBody').innerHTML = `<div class="semnav"><button class="btn ghost sm" id="qAnt" type="button" aria-label="Semana anterior">‹</button><h2>${nomeSem ? nomeSem + ' · ' : ''}${fmtDs(si)} a ${fmtD(dias[4])}</h2>${si !== proxSeg ? '<button class="btn ghost sm" id="qProx2" type="button">Próxima</button>' : ''}${si !== segunda(h) ? '<button class="btn ghost sm" id="qHoje" type="button">Esta</button>' : ''}<button class="btn ghost sm" id="qProx" type="button" aria-label="Semana seguinte">›</button></div>
    <div class="filtros" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><select class="fsel${QPAV ? ' on' : ''}" id="qPav" aria-label="Pavimento"><option value="">Todos os pavimentos</option>${pavs.map(p => `<option${p === QPAV ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select>
      <span class="muted" style="flex:1 1 160px">${plural(linhas.length, 'atividade')} nesta semana</span>${linhas.length || antes.length || semData.length ? '<button class="btn ghost sm" id="qPdf" type="button">⇩ Baixar PDF</button>' : ''}</div>
    ${blocoSobrou(si, antes)}${blocoSemDia(semData)}
    <div class="qd"><table><colgroup><col>${dias.map(() => '<col class="d">').join('')}</colgroup>
      <thead><tr><th>Atividade</th>${dias.map((d, k) => `<th class="${d === h ? 'hj' : ''}${fer[k] ? ' fer' : ''}"${fer[k] ? ` title="${esc(fer[k])}"` : ''}>${DSEM[k].slice(0, 3)}<b>${d.slice(8)}</b><small>${fer[k] ? 'feriado' : nDia(k) || '–'}</small></th>`).join('')}</tr></thead>
      <tbody>${linhas.length ? [...G.entries()].map(([g, L2]) => `<tr class="g"><td colspan="6">${esc(g)}<small>${plural(L2.length, 'atividade')}</small></td></tr>` + L2.map(x => `<tr data-a="${esc(x.a.id)}"><td class="nm">${esc(rotAtv(x.a))}<small>${[x.a.equipe, per(x)].filter(Boolean).map(esc).join(' · ')}</small></td>${dias.map((d, k) => {
        const c = x.on[k] ? 'on' + (d === x.i || !x.on[k - 1] ? ' i' : '') + (d === x.f || !x.on[k + 1] ? ' f' : '') : fer[k] ? 'fer' : '';
        return `<td class="c ${c}">${x.on[k] ? '<span aria-label="sim">✕</span>' : ''}</td>`; }).join('')}</tr>`).join('')).join('')
        : `<tr><td colspan="6"><span class="vz">Nenhuma atividade do médio prazo nesta semana${QPAV ? ' em ' + esc(QPAV) : ''}.</span></td></tr>`}</tbody></table></div>
    <p class="muted" style="margin:0">✕ = dia em que a atividade está em execução pelo médio prazo (de segunda a sexta, fora feriados; começo ou término no fim de semana contam como segunda ou sexta). Toque numa linha para ver a atividade.${fer.some(Boolean) ? ' Feriado: ' + dias.map((d, k) => fer[k] ? fmtDs(d) + ' ' + fer[k] : '').filter(Boolean).join(', ') + '.' : ''}</p>`;
  const ir = n => { QSEM = n; renderQuadro(); };
  $('qAnt').onclick = () => ir(somaDias(si, -7)); $('qProx').onclick = () => ir(somaDias(si, 7));
  if ($('qHoje')) $('qHoje').onclick = () => ir(segunda(h));
  if ($('qProx2')) $('qProx2').onclick = () => ir(proxSeg);
  $('qPav').onchange = e => { QPAV = e.target.value; renderQuadro(); };
  if ($('qPdf')) $('qPdf').onclick = () => pdfQuadro(si);
  ligarCliques($('tabBody'));
}
// PDF do quadro (A4 deitado) para imprimir ou mandar no grupo
async function pdfQuadro(si) {
  try { await AppObra.lib('jspdf'); } catch (e) { toast('Sem internet para gerar o PDF.'); return; }
  const { dias, fer, linhas, G, antes, semData } = quadroDados(si);
  const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', orientation: 'landscape', compress: true });
  const W = 297, M = 10, CD = 22, X0 = M, XD = W - M - CD * 5, NAV = [34, 66, 92], AZ = [220, 235, 242], AZT = [7, 70, 105];
  let y = M, pag = 1;
  const cab = () => {
    pdf.setFillColor(...NAV); pdf.rect(0, 0, W, 18, 'F'); pdf.setTextColor(255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(14);
    pdf.text('Atividades da semana · ' + fmtDs(si) + ' a ' + fmtD(dias[4]), M, 11.5);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9); pdf.text(OBRA_NOME + (QPAV ? ' · ' + QPAV : '') + (ultimaMP() ? ' · médio prazo de ' + fmtD(ultimaMP().referencia) : ''), W - M, 11.5, { align: 'right' });
    y = 24; pdf.setTextColor(20, 34, 46); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9);
    pdf.text('Atividade', X0 + 2, y + 5);
    dias.forEach((d, k) => { const x = XD + k * CD + CD / 2; pdf.text(DSEM[k] + ' ' + fmtDs(d), x, y + 3.5, { align: 'center' });
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.5); pdf.setTextColor(fer[k] ? 194 : 90, fer[k] ? 59 : 107, fer[k] ? 47 : 120);
      pdf.text(fer[k] ? fer[k] : linhas.filter(l => l.on[k]).length + ' ativ.', x, y + 7, { align: 'center' }); pdf.setTextColor(20, 34, 46); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); });
    y += 9; pdf.setDrawColor(150); pdf.line(M, y, W - M, y);
  };
  const fimPag = () => { pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.5); pdf.setTextColor(120); pdf.text('Página ' + pag + ' · gerado em ' + fmtDH(new Date().toISOString()), W - M, 205, { align: 'right' }); };
  const cabe = alt => { if (y + alt > 200) { fimPag(); pdf.addPage(); pag++; cab(); } };
  cab();
  for (const [g, L2] of G) {
    cabe(7 + 8); y += 2; pdf.setFillColor(...NAV); pdf.rect(M, y, W - 2 * M, 6, 'F'); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); pdf.setTextColor(255);
    pdf.text(String(g).toUpperCase(), M + 2, y + 4.2); y += 6;
    for (const x of L2) {
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); const t = pdf.splitTextToSize(rotAtv(x.a), XD - X0 - 4);
      const alt = Math.max(9, t.length * 3.8 + 5); cabe(alt);
      pdf.setFillColor(...NAV); pdf.rect(M, y + 0.6, 1.2, alt - 1.2, 'F');
      pdf.setTextColor(20, 34, 46); pdf.text(t, X0 + 3.5, y + 4);
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(7.5); pdf.setTextColor(90, 107, 120);
      pdf.text([x.a.equipe, x.i === x.f ? fmtDs(x.i) : fmtDs(x.i) + ' a ' + fmtDs(x.f)].filter(Boolean).join(' · '), X0 + 3.5, y + t.length * 3.8 + 3);
      dias.forEach((d, k) => { const cx = XD + k * CD;
        if (fer[k]) { pdf.setFillColor(240, 240, 240); pdf.rect(cx, y, CD, alt, 'F'); }
        if (x.on[k]) { pdf.setFillColor(...AZ); pdf.rect(cx + (x.on[k - 1] ? 0 : 1.5), y + alt / 2 - 3, CD - (x.on[k - 1] ? 0 : 1.5) - (x.on[k + 1] ? 0 : 1.5), 6, 'F');
          pdf.setTextColor(...AZT); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11); pdf.text('X', cx + CD / 2, y + alt / 2 + 1.5, { align: 'center' }); } });
      y += alt; pdf.setDrawColor(215); pdf.line(M, y, W - M, y);
    }
  }
  // o que ficou para trás e o que está sem dia de trabalho
  for (const [t, L2, q] of [['Não concluídas de antes desta semana', antes, quando], ['Só em feriado ou fim de semana: precisam de nova data', semData, a => fmtDs(a.inicio) + ' a ' + fmtDs(a.termino)]]) if (L2.length) {
    cabe(7 + 6); y += 2; pdf.setFillColor(160, 45, 35); pdf.rect(M, y, W - 2 * M, 6, 'F'); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); pdf.setTextColor(255); pdf.text(t.toUpperCase(), M + 2, y + 4.2); y += 6;
    for (const a of L2) { pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); const tx = pdf.splitTextToSize(rotAtv(a), 170), alt = Math.max(6, tx.length * 3.8 + 2); cabe(alt); pdf.setTextColor(20, 34, 46); pdf.text(tx, X0 + 3.5, y + 4);
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.setTextColor(90, 107, 120); pdf.text(String(a.equipe || '').slice(0, 32), X0 + 178, y + 4); pdf.text(q(a), W - M - 2, y + 4, { align: 'right' }); y += alt; pdf.setDrawColor(215); pdf.line(M, y, W - M, y); }
  }
  fimPag();
  const nome = 'Atividades_semana_' + si.slice(8) + '-' + si.slice(5, 7) + '.pdf';
  // baixa o arquivo direto (no computador vai para Downloads; no celular, para a pasta de downloads)
  const a = document.createElement('a'); a.href = URL.createObjectURL(pdf.output('blob')); a.download = nome;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  toast('PDF baixado: ' + nome);
}
function pcpHtml(i) {
  const l = ligacaoPCP(i), mais = PP.diasAMais(i.texto);
  return `<button type="button" class="at" data-pcp="${esc(i.id)}"><span class="mk pcp">PCP</span><b>${esc(i.texto)}</b><span class="diasx">${[0, 1, 2, 3, 4, 5].map(k => `<i class="${(i.dias || []).includes(k) ? 'on' : ''}">${['S', 'T', 'Q', 'Q', 'S', 'S'][k]}</i>`).join('')}</span>
    ${l ? `<small>↔ ${esc(rotAtv(l.a))} · ${datas(l.a)}${l.auto ? ' (sugestão)' : ''}</small>` : ''}${mais || /^N/i.test(i.ok || '') ? `<span class="flags">${mais ? `<span class="fl info">continua mais ${plural(mais, 'dia')}</span>` : ''}${/^N/i.test(i.ok || '') ? `<span class="fl bad">não feito${i.motivo ? ': ' + esc(PP.motivoTxt(i.motivo)) : ''}</span>` : ''}</span>` : ''}</button>`;
}

/* ---------------- Médio prazo ---------------- */
function renderMP() {
  const v = ultimaMP(), notas = v ? (v.notas || []) : [];
  const at = ATV.filter(a => a.ativa);
  const grupos = [...new Set(at.map(a => a.grupo))];
  const SITS = [['', 'Todas as situações'], ['atr', 'Atrasadas'], ['and', 'Em andamento'], ['sem', 'Esta semana'], ['prox', 'Próximas 3 semanas'], ['mais', 'Mais adiante'], ['nd', 'Sem data'], ['conc', 'Concluídas'], ['err', 'Com erro ou atenção'], ['rep', 'Reprogramadas']];
  const q = norm(F.q);
  const vis = at.filter(a => (!F.grupo || a.grupo === F.grupo) && (!F.pav || (a.pavimentos || []).includes(F.pav))
    && (!F.sit || (F.sit === 'err' ? avisosDe(a.chave).length : F.sit === 'rep' ? a.n_mudancas > 0 : situacao(a)[0] === F.sit))
    && (!q || norm([a.atividade, a.local, a.equipe, a.grupo, a.servico].join(' ')).includes(q)));
  const ordem = new Map(grupos.map((g, i) => [g, i]));
  const G = new Map(); vis.forEach(a => { if (!G.has(a.grupo)) G.set(a.grupo, []); G.get(a.grupo).push(a); });
  const pavs = pavNomes().filter(p => at.some(a => (a.pavimentos || []).includes(p)));
  $('tabBody').innerHTML = `<div class="filtros">
      <label class="busca"><svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M13 13l4.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><input id="fQ" type="search" placeholder="Buscar atividade, local ou equipe" value="${esc(F.q)}" aria-label="Buscar"></label>
      <select class="fsel${F.grupo ? ' on' : ''}" id="fG" aria-label="Disciplina"><option value="">Todas as disciplinas</option>${grupos.map(g => `<option ${g === F.grupo ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select>
      <select class="fsel${F.pav ? ' on' : ''}" id="fP" aria-label="Pavimento"><option value="">Todos os pavimentos</option>${pavs.map(p => `<option ${p === F.pav ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
      <select class="fsel${F.sit ? ' on' : ''}" id="fS" aria-label="Situação">${SITS.map(([k, t]) => `<option value="${k}" ${k === F.sit ? 'selected' : ''}>${t}</option>`).join('')}</select>
    </div>
    <p class="muted" style="margin:0">${plural(vis.length, 'atividade')}${vis.length !== at.length ? ' de ' + at.length : ''}</p>
    ${[...G.entries()].sort((a, b) => ordem.get(a[0]) - ordem.get(b[0])).map(([g, L2]) => { const ns = notas.filter(n => n.grupo === g);
      return `<section class="gr"><h3>${esc(g)}<small>${plural(L2.length, 'atividade')}</small></h3>
        ${ns.length ? `<details><summary>${plural(ns.length, 'cuidado', 'cuidados')} desta disciplina</summary><div class="notas" style="margin-top:6px">${ns.map(n => `<div class="nota">${esc(n.texto)}</div>`).join('')}</div></details>` : ''}
        ${L2.slice().sort((a, b) => a.concluida - b.concluida).map(a => { const [k, t] = situacao(a); return linhaAtv(a, `<span class="sit sit-${k}">${t}</span>`); }).join('')}</section>`; }).join('') || '<div class="vazio"><h3>Nada com estes filtros</h3></div>'}`;
  $('fQ').oninput = e => { F.q = e.target.value; clearTimeout(renderMP.t); renderMP.t = setTimeout(() => { renderMP(); const x = $('fQ'); x.focus(); x.setSelectionRange(x.value.length, x.value.length); }, 250); };
  $('fG').onchange = e => { F.grupo = e.target.value; renderMP(); };
  $('fP').onchange = e => { F.pav = e.target.value; renderMP(); };
  $('fS').onchange = e => { F.sit = e.target.value; renderMP(); };
  ligarCliques($('tabBody'));
}

/* ---------------- Frentes (serviço × pavimento) ---------------- */
function servicosUsados() {
  const s = new Set(); PERS.forEach(p => p.status !== 'cancelada' && (p.itens || []).forEach(i => i.servico && s.add(i.servico)));
  FRENTES.forEach(f => s.add(f.servico)); ATV.forEach(a => a.ativa && a.servico && (a.pavimentos || []).length && s.add(a.servico)); COLS_EXTRA.forEach(x => s.add(x));
  const ord = ativos('servico'); return [...s].sort((a, b) => (ord.indexOf(a) < 0 ? 999 : ord.indexOf(a)) - (ord.indexOf(b) < 0 ? 999 : ord.indexOf(b)) || a.localeCompare(b));
}
function renderFrentes() {
  const svs = servicosUsados(), pavs = pavNomes().concat([...new Set(PERS.map(p => p.pavimento))].filter(n => !pavNomes().includes(n)));
  const resto = ativos('servico').filter(s => !svs.includes(s));
  if (!svs.length) { $('tabBody').innerHTML = `<div class="vazio"><h3>Nenhuma frente ainda</h3><p class="muted" style="margin:0">As colunas aparecem com os serviços ligados às atividades do planejamento e às modificações. Ligue as atividades aos serviços na importação do médio prazo.</p></div>`; return; }
  const cel = (sv, pav) => {
    const x = estadoFrente(sv, pav), { fr, ps } = x, as = atvsDaFrente(sv, pav).filter(a => !a.concluida);
    let s;
    if (x.lib && x.novos.length) { const m = x.cien.concat(x.apr); s = `<span class="s s-falta">Liberada, mas ${esc([x.pend.length ? travam(x.pend) : '', m.length ? noApto(m) + (new Set(m.map(y => y.unidade)).size > 1 ? ' mudaram' : ' mudou') : ''].filter(Boolean).join(' e '))}</span>`; }
    else if (x.lib && x.fora.length) s = `<span class="s s-sol">Liberada menos ${esc(noApto(x.fora))}${fr.justificativa ? ' ⚠' : ''}</span><span class="d">${fmtDs(fr.liberada_em)}</span>`;
    else if (x.lib) s = `<span class="s s-lib">Liberada${fr.justificativa ? ' ⚠' : ''}</span><span class="d">${fmtDs(fr.liberada_em)}</span>`;
    else if (x.pend.length) s = `<span class="s s-falta">${esc(travam(x.pend))}</span>`;
    else if (x.cien.length) s = `<span class="s s-falta">Falta ciência: ${esc(noApto(x.cien))}</span>`;
    else if (x.apr.length) s = `<span class="s s-sol">Em aprovação: ${esc(noApto(x.apr))}</span>`;
    else if (ps.length) s = `<span class="s s-pronta">Pronta para liberar</span>`;
    else if (as.length) s = `<span class="s s-nada">${as.some(a => situacao(a)[0] === 'atr') ? '<b style="color:var(--bad)">atrasada</b>' : 'planejada'}</span>`;
    else s = `<span class="s s-nada">—</span>`;
    const a0 = as[0]; const prev = !(fr && fr.liberada_em) ? (a0 ? `<span class="d">${datas(a0)}</span>` : fr && fr.previsto ? `<span class="d">prev. ${fmtDs(fr.previsto)}</span>` : '') : '';
    return `<button type="button" class="fc" data-fr='${esc(JSON.stringify([sv, pav]))}'>${s}${prev}${ps.length ? `<span class="d">${nPers(ps.length)}</span>` : ''}</button>`;
  };
  $('tabBody').innerHTML = `<p class="muted" style="margin:0">Cada célula é um serviço num pavimento. As datas vêm do <b>médio prazo</b> (a 1ª atividade ainda não concluída). Apartamento com modificação sem o “Estou ciente”, ou ainda em aprovação, <b>fica de fora</b> da liberação. Pendência que trava o serviço pede justificativa.</p>
    <div class="fr-wrap"><table class="fr"><thead><tr><th>Pavimento</th>${svs.map(s => `<th>${esc(s)}</th>`).join('')}</tr></thead>
    <tbody>${pavs.map(pav => `<tr><td>${esc(pav)}</td>${svs.map(sv => `<td>${cel(sv, pav)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <div class="leg"><span><span class="s s-lib" style="padding:1px 7px;border-radius:10px">Liberada</span> pode começar</span><span><span class="s s-falta" style="padding:1px 7px;border-radius:10px">Falta ciência</span> equipe ainda não confirmou</span><span><span class="s s-pronta" style="padding:1px 7px;border-radius:10px">Pronta</span> tudo confirmado, falta liberar</span><span><span class="s s-sol" style="padding:1px 7px;border-radius:10px">Liberada menos</span> estes apartamentos esperam</span><span>⚠ liberada com justificativa</span>
      ${edita() && resto.length ? `<select class="fsel" id="fAdd" style="margin-left:auto"><option value="">+ Acrescentar serviço…</option>${resto.map(s => `<option>${esc(s)}</option>`).join('')}</select>` : ''}</div>`;
  $('tabBody').querySelectorAll('[data-fr]').forEach(b => b.onclick = () => { const [s, p] = JSON.parse(b.dataset.fr); fichaFrente(s, p); });
  if ($('fAdd')) $('fAdd').onchange = e => { if (e.target.value) { COLS_EXTRA.push(e.target.value); renderFrentes(); } };
}
function fichaFrente(sv, pav) {
  const x = estadoFrente(sv, pav), { fr, ps, lib, fora, imp } = x, as = atvsDaFrente(sv, pav), trava = impDe(sv, pav, 'pendencia'), esperam = imp.filter(y => y.tipo !== 'pendencia'), deNovo = lib && (x.novos.length || fora.length);
  const ST = { solicitada: 'Aguardando aprovação', aprovada: 'Aprovada', executada: 'Executada', conferida: 'Conferida' };
  openSheet(sv + ' · ' + pav, `<div style="display:grid;gap:12px">
    ${lib ? `<div class="alerta" style="background:var(--ok-soft);border-color:var(--ok)"><span class="ic" style="background:var(--ok)">✓</span><span><b>Frente liberada</b> em ${fmtDH(fr.liberada_em)} por ${esc(nomeDe(fr.liberada_por))}${fr.justificativa ? `<small>Justificativa: ${esc(fr.justificativa)}</small>` : ''}</span></div>`
      : ''}
    ${x.novos.length ? `<div class="alerta"><span class="ic">!</span><span><b>Mudou depois da liberação</b><small>${esc(x.novos.map(y => y.tipo === 'pendencia' ? 'Pendência #' + y.numero + ' trava este serviço' : 'Apto ' + y.unidade + ': ' + y.titulo + (y.tipo === 'ciencia' ? ', falta a ciência da equipe' : ', em aprovação')).join('. '))}.</small></span></div>` : ''}
    ${fora.length ? `<div class="alerta info"><span class="ic">!</span><span><b>Ficou de fora: ${esc(noApto(fora))}</b><small>A equipe não pode começar ${new Set(fora.map(y => y.unidade)).size > 1 ? 'nesses apartamentos' : 'nesse apartamento'} até liberar de novo.</small></span></div>` : ''}
    ${!lib && esperam.length ? `<div class="alerta"><span class="ic">!</span><span><b>Vai ficar de fora da liberação: ${esc(noApto(esperam))}</b><small>${esc([x.cien.length ? 'Falta a ciência da equipe: ' + noApto(x.cien) : '', x.apr.length ? 'Modificação em aprovação: ' + noApto(x.apr) : ''].filter(Boolean).join('. '))}.</small></span></div>` : ''}
    ${trava.length ? `<h4 style="margin:0;font:700 1rem var(--f-disp)">Pendências que travam (${trava.length})</h4>${trava.map(y => `<a class="svc falta" href="pendencias.html?obra=${encodeURIComponent(OBRA)}&p=${encodeURIComponent(y.id)}" style="text-decoration:none;color:inherit"><span class="h"><b>#${esc(y.numero)}${y.unidade ? ' · Apto ' + esc(y.unidade) : ''}</b></span><span class="ins">${esc(y.titulo || '')}</span></a>`).join('')}` : ''}
    <h4 style="margin:0;font:700 1rem var(--f-disp)">No planejamento (${as.length})</h4>
    ${as.length ? as.map(a => { const [k, t] = situacao(a); return linhaAtv(a, `<span class="sit sit-${k}">${t}</span>`); }).join('') : `<div class="fld"><label for="frPrev">Data prevista para começar</label>${edita() && !lib ? `<input type="date" id="frPrev" value="${esc((fr && fr.previsto) || '')}">` : `<span>${fr && fr.previsto ? fmtD(fr.previsto) : '—'}</span>`}
      <span class="muted">Nenhuma atividade do médio prazo ligada a ${esc(sv)} neste pavimento. O aviso aparece ${AVISO_DIAS} dias antes, enquanto houver ciência faltando.</span></div>`}
    <h4 style="margin:0;font:700 1rem var(--f-disp)">Modificações neste trecho (${ps.length})</h4>
    ${ps.length ? ps.sort((a, b) => String(a.unidade).localeCompare(String(b.unidade), 'pt', { numeric: true })).map(p => { const i = (p.itens || []).find(x => x.servico === sv) || {}, c = ciencia(p, sv);
      const k = p.status === 'aprovada' ? (c ? 'ok' : 'falta') : '';
      return `<a class="svc ${k}" href="personalizacoes.html?obra=${encodeURIComponent(OBRA)}&p=${encodeURIComponent(p.id)}" style="text-decoration:none;color:inherit"><span class="h"><b>Apto ${esc(p.unidade)} · ${esc(p.titulo)}</b><span class="st st-${p.status}">${ST[p.status] || p.status}</span></span>
        ${i.instrucao ? `<span class="ins">${esc(i.instrucao)}</span>` : ''}<span class="ci ${k}">${c ? '✓ Ciente: ' + esc(nomeDe(c.por)) + ' · ' + fmtDH(c.em) : p.status === 'aprovada' ? 'Falta a ciência da equipe (' + esc(i.oficio || '') + ')' : p.status === 'solicitada' ? 'Ainda não aprovada' : ''}</span></a>`; }).join('')
      : '<p class="muted" style="margin:0">Nenhuma modificação afeta este serviço neste pavimento.</p>'}
    ${edita() && (!lib || deNovo) && trava.length ? `<div class="fld"><label for="frJus">Por que liberar mesmo com pendência aberta? <span class="req">*</span></label><textarea id="frJus" placeholder="Ex.: a pendência é no hall e não atrapalha este serviço"></textarea></div>` : ''}</div>`,
    edita() ? `<span class="msg" id="frMsg"></span>${lib ? '<button class="btn ghost danger" id="frDesf" type="button">Desfazer liberação</button>' + (deNovo ? `<button class="btn ok" id="frLib" type="button">Liberar de novo${esperam.length ? ' menos ' + esc(art('o', esperam)) : ''}</button>` : '') : (as.length ? '' : '<button class="btn ghost" id="frSalvar" type="button">Salvar data</button>') + `<button class="btn ok" id="frLib" type="button">Liberar a frente${esperam.length ? ' menos ' + esc(art('o', esperam)) : ''}</button>`}` : '');
  ligarCliques($('ovlB'));
  const msg = (t, ok) => { $('frMsg').className = 'msg ' + (ok ? 'ok' : 'err'); $('frMsg').textContent = t; };
  if ($('frSalvar')) $('frSalvar').onclick = async () => {
    const v = $('frPrev').value || null; const { error } = await sb.from('frentes').upsert({ obra: OBRA, servico: sv, pavimento: pav, previsto: v, atualizado_em: new Date().toISOString() }, { onConflict: 'obra,servico,pavimento' });
    if (error) { msg('Não foi possível: ' + erroMsg(error)); return; } toast('Data salva.'); closeSheet(); await recarregar(); };
  if ($('frLib')) $('frLib').onclick = async () => {
    const jus = $('frJus') ? $('frJus').value.trim() : '';
    if (trava.length && !jus) { msg('Há pendência que trava este serviço. Para liberar mesmo assim, escreva a justificativa.'); $('frJus').focus(); return; }
    const { error } = await sb.rpc('frente_liberar', { p_obra: OBRA, p_servico: sv, p_pavimento: pav, p_justificativa: jus || null });
    if (error) { msg(erroMsg(error)); return; } closeSheet(); await recarregar(); const f2 = estadoFrente(sv, pav).fora; toast('Frente liberada: ' + sv + ', ' + pav + (f2.length ? ', menos ' + art('o', f2) + '. Avise a equipe.' : '.'), 7000); };
  if ($('frDesf')) $('frDesf').onclick = async () => { if (!await perguntar('Desfazer a liberação desta frente?')) return;
    const { error } = await sb.from('frentes').update({ liberada_em: null, liberada_por: null, justificativa: null }).eq('id', fr.id); if (error) { msg('Não foi possível: ' + erroMsg(error)); return; } closeSheet(); await recarregar(); };
}

/* ---------------- Revisar: erros e pontos de atenção ---------------- */
function avisoHtml(x, conf) {
  const a = x.chave && ATV.find(y => y.chave === x.chave);
  const k = encodeURIComponent(chaveAviso(x));
  return `<div class="avw ${conf ? 'ok' : x.nivel}"><p><b>${esc(x.item || x.grupo || '')}</b>${a && grupoUtil(a) ? ` <span class="muted">· ${esc(grupoUtil(a))}</span>` : ''}</p><p>${esc(x.txt)}</p>
    <div class="ac">${a ? `<button class="btn sm ghost" type="button" data-a="${esc(a.id)}">Abrir</button>` : ''}
      ${edita() && a && x.nivel !== 'ajuste' && !conf ? `<button class="btn sm" type="button" data-cor="${esc(a.id)}">Corrigir datas</button><button class="btn sm ghost" type="button" data-okav="${k}">Está certo</button>` : ''}
      ${edita() && conf ? `<button class="btn sm ghost" type="button" data-desav="${k}">Voltar a avisar</button>` : ''}</div></div>`;
}
function ligarAvisos(el) {
  ligarCliques(el);
  el.querySelectorAll('[data-cor]').forEach(b => b.onclick = () => corrigirDatas(b.dataset.cor));
  el.querySelectorAll('[data-okav]').forEach(b => b.onclick = () => marcarAviso(decodeURIComponent(b.dataset.okav), true));
  el.querySelectorAll('[data-desav]').forEach(b => b.onclick = () => marcarAviso(decodeURIComponent(b.dataset.desav), false));
}
async function marcarAviso(k, ok) {
  const r = ok ? await sb.from('plan_mapa').upsert({ obra: OBRA, tipo: 'aviso', origem: k, destino: true, atualizado_em: new Date().toISOString() }, { onConflict: 'obra,tipo,origem' })
    : await sb.from('plan_mapa').delete().eq('obra', OBRA).eq('tipo', 'aviso').eq('origem', k);
  if (r.error) { toast('Não foi possível: ' + erroMsg(r.error)); return; }
  if (ok) MAPA.aviso[k] = true; else delete MAPA.aviso[k];
  render(); toast(ok ? 'Aviso marcado como conferido.' : 'O aviso volta a aparecer.', 5000, ok ? ['Desfazer', () => marcarAviso(k, false)] : null);
}
function corrigirDatas(id) {
  const a = ATV.find(x => x.id === id); if (!a) return; const av = avisosAtuais(true).filter(x => x.chave === a.chave && x.nivel !== 'ajuste');
  const sugs = av.filter(x => x.tipo === 'ano' || x.tipo === 'fds').map(x => ({ c: /^Início/.test(x.txt) ? 'cIni' : 'cFim', alt: (x.txt.match(/seria (\d{2}\/\d{2}\/\d{4})/) || [])[1] })).filter(x => x.alt);
  openSheet('Corrigir datas', `<div style="display:grid;gap:12px"><p style="margin:0"><b>${esc(rotAtv(a))}</b><br><span class="muted">${esc(a.grupo || '')}</span></p>
    ${av.map(x => `<div class="nota" style="background:var(--bad-soft);border-color:var(--bad);color:var(--ink)">${esc(x.txt)}</div>`).join('')}
    <div class="fld"><label for="cIni">Início</label><input type="date" id="cIni" value="${esc(a.inicio || '')}"></div>
    <div class="fld"><label for="cFim">Término</label><input type="date" id="cFim" value="${esc(a.termino || '')}"></div>
    <p class="muted" style="margin:0">A correção fica guardada: enquanto o PDF trouxer a mesma data errada, ela continua valendo. Se o PDF mudar a data, vale a do PDF.${a.correcao ? ` No PDF: ${fmtD(a.correcao.pdf_inicio)} → ${fmtD(a.correcao.pdf_termino)}.` : ''}</p></div>`,
    '<span class="msg" id="cMsg"></span><button class="btn ghost" type="button" id="cC">Cancelar</button><button class="btn" type="button" id="cOk">Salvar</button>', true);
  sugs.forEach(x => { const [d, m, y] = x.alt.split('/'); $(x.c).value = y + '-' + m + '-' + d; });   // ano trocado: já sugere a data provável
  $('cC').onclick = () => closeSheet();
  $('cOk').onclick = async () => { const ini = $('cIni').value || null, fim = $('cFim').value || null;
    if (ini && fim && fim < ini) { $('cMsg').className = 'msg err'; $('cMsg').textContent = 'O término não pode ser antes do início.'; return; }
    const { error } = await sb.rpc('plan_corrigir', { p_id: a.id, p_inicio: ini, p_termino: fim });
    if (error) { $('cMsg').className = 'msg err'; $('cMsg').textContent = erroMsg(error); return; }
    closeSheet(); toast('Datas corrigidas.'); await recarregar(); };
}
function renderRevisar() {
  const av = avisosAtuais(), v = ultimaMP(), cf = conferidos();
  const E = av.filter(x => x.nivel === 'erro'), A = av.filter(x => x.nivel === 'atencao'), J = av.filter(x => x.nivel === 'ajuste');
  const sem = ATV.filter(a => a.ativa && !a.concluida && !a.inicio && !a.termino);
  $('tabBody').innerHTML = `${!v ? '<div class="vazio"><h3>Sem médio prazo</h3></div>' : `<p class="muted" style="margin:0">Conferência automática do médio prazo de ${fmtD(v.referencia)}. ${edita() ? 'Corrija as datas aqui ou marque “Está certo” quando o aviso não for um problema.' : ''}</p>`}
    <section class="secao"><h3>Erros <small>${E.length ? 'datas que não fazem sentido' : 'nenhum'}</small></h3>${E.map(x => avisoHtml(x)).join('')}</section>
    <section class="secao"><h3>Para conferir <small>${A.length ? 'pode estar certo, mas vale olhar' : 'nada'}</small></h3>${A.map(x => avisoHtml(x)).join('')}</section>
    ${J.length ? `<details class="box"${ab('rev:corr')}><summary>Corrigido à mão <small>${J.length}</small></summary><div class="lst">${J.map(x => avisoHtml(x)).join('')}</div></details>` : ''}
    ${cf.length ? `<details class="box"${ab('rev:conf')}><summary>Conferidos (“está certo”) <small>${cf.length}</small></summary><div class="lst">${cf.map(x => avisoHtml(x, true)).join('')}</div></details>` : ''}
    ${sem.length ? `<details class="box"${ab('rev:sem')}><summary>Sem data <small>${plural(sem.length, 'atividade')} sem início nem término</small></summary><div class="lst">${sem.map(a => linhaCk(a)).join('')}</div></details>` : ''}`;
  ligarAvisos($('tabBody'));
}

/* ---------------- Histórico (versões) ---------------- */
function renderHist() {
  $('tabBody').innerHTML = VERS.map(v => { const r = v.resumo || {};
    return `<button type="button" class="ver" data-v="${esc(v.id)}"><span class="h"><b>${v.tipo === 'mp' ? 'Médio prazo · reunião de ' + fmtD(v.referencia) : 'PCP · semana de ' + fmtDs(v.referencia) + ' a ' + fmtD(v.proxima)}</b><span class="muted">${fmtDH(v.criado_em)} · ${esc(nomeDe(v.criado_por))}</span></span>
      <span class="muted">${v.tipo === 'mp' ? [plural(v.n_linhas, 'atividade'), r.novas ? r.novas.length + ' novas' : '', r.mudou ? r.mudou.length + ' com data mudada' : '', r.sairam ? r.sairam.length + ' saíram' : '', (v.avisos || []).filter(x => x.nivel === 'erro').length + ' erros'].filter(Boolean).join(' · ') : plural(v.n_linhas, 'item', 'itens') + (r.ppc && r.ppc.semana ? '. PPC ' + esc(r.ppc.semana) : '')}</span></button>`; }).join('') || '<div class="vazio"><h3>Nada importado ainda</h3></div>';
  $('tabBody').querySelectorAll('[data-v]').forEach(b => b.onclick = () => fichaVersao(b.dataset.v));
}
async function abrirPDF(caminho) {
  try { const { data, error } = await sb.storage.from('arquivos').download(caminho); if (error) throw error; window.open(URL.createObjectURL(data), '_blank'); }
  catch (e) { toast('Não foi possível abrir o PDF: ' + erroMsg(e)); }
}
function fichaVersao(id) {
  const v = VERS.find(x => x.id === id); if (!v) return; const r = v.resumo || {};
  const lista = (t, L2, f) => L2 && L2.length ? `<h4 style="margin:0;font:700 1rem var(--f-disp)">${t} (${L2.length})</h4><div class="hist">${L2.map(f).join('')}</div>` : '';
  openSheet(v.tipo === 'mp' ? 'Médio prazo de ' + fmtD(v.referencia) : 'PCP de ' + fmtDs(v.referencia) + ' a ' + fmtD(v.proxima), `<dl class="kv"><dt>Importado</dt><dd>${fmtDH(v.criado_em)} por ${esc(nomeDe(v.criado_por))}</dd>
      ${v.tipo === 'mp' ? `<dt>Próxima reunião</dt><dd>${fmtD(v.proxima)}</dd>` : ''}<dt>Linhas</dt><dd>${v.n_linhas}</dd>${r.ppc && r.ppc.semana ? `<dt>PPC da semana</dt><dd>${esc(r.ppc.semana)}</dd>` : ''}${r.ppc ? Object.entries(r.ppc.equipes || {}).map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join('') : ''}</dl>
    ${lista('Datas que mudaram', r.mudou, x => `<div class="mud"><b>${esc(x.item)}</b><br><span class="d">${esc(x.de)} → ${esc(x.para)}</span></div>`)}
    ${lista('Novas', r.novas, x => `<div>${esc(x)}</div>`)}
    ${lista('Saíram do planejamento', r.sairam, x => `<div>${esc(x)}</div>`)}
    ${v.tipo === 'mp' && (v.gerais || []).length ? `<details><summary class="muted" style="cursor:pointer;font-weight:600">Avisos gerais da reunião</summary><p style="white-space:pre-wrap;font-size:.86rem">${esc(v.gerais.join('\n'))}</p></details>` : ''}`,
    (v.arquivo ? '<button class="btn ghost" type="button" id="vPdf">Abrir o PDF</button>' : '') + (edita() ? (v.tipo === 'pcp' ? '<button class="btn danger" type="button" id="vDel">Excluir este PCP</button>' : v === ultimaMP() ? '<button class="btn danger" type="button" id="vDes">Desfazer esta importação</button>' : '') : ''));
  if ($('vPdf')) $('vPdf').onclick = () => abrirPDF(v.arquivo);
  if ($('vDel')) $('vDel').onclick = async () => { if (!await perguntar('Excluir o PCP da semana de ' + fmtDs(v.referencia) + '?')) return;
    const { error } = await sb.rpc('plan_excluir_pcp', { p_id: v.id }); if (error) { toast('Não foi possível: ' + erroMsg(error)); return; }
    if (v.arquivo) sb.storage.from('arquivos').remove([v.arquivo]).catch(() => {}); closeSheet(); toast('PCP excluído.'); await recarregar(); };
  if ($('vDes')) $('vDes').onclick = () => desfazerImportacao();
}

/* ---------------- ficha de uma atividade (com histórico) ---------------- */
async function fichaAtv(id) {
  const a = ATV.find(x => x.id === id); if (!a) return; const [k, t] = situacao(a); const av = avisosDe(a.chave);
  const v = ultimaMP(), ns = v ? (v.notas || []).filter(n => n.grupo === a.grupo) : [];
  const pcp = PCP.filter(i => { const l = ligacaoPCP(i); return l && l.a.id === a.id; });
  const frentes = a.servico ? (a.pavimentos || []).map(p => ({ p, fa: impDe(a.servico, p), ps: persDaFrente(a.servico, p), fr: frenteDe(a.servico, p) })) : [];
  openSheet(a.atividade, `<div style="display:grid;gap:12px">
    <p class="fi-loc" style="margin:0;font-weight:600;color:var(--accent)">${esc(a.grupo || '')}${a.local ? ' · ' + esc(a.local) : ''}</p>
    <dl class="kv"><dt>Situação</dt><dd><span class="sit sit-${k}">${t}</span></dd><dt>Início</dt><dd>${fmtD(a.inicio)}</dd><dt>Término</dt><dd>${fmtD(a.termino)}</dd><dt>Equipe</dt><dd>${esc(a.equipe || '—')}</dd>
      <dt>Serviço</dt><dd>${esc(a.servico || 'não ligado')}</dd><dt>Pavimentos</dt><dd>${esc((a.pavimentos || []).join(', ') || 'geral')}</dd>${a.concluida_app ? `<dt>Concluída</dt><dd>no app${a.concluida_em ? ' em ' + fmtDH(a.concluida_em) : ''}${a.concluida_por ? ' por ' + esc(nomeDe(a.concluida_por)) : ''}</dd>` : ''}${a.ajuste ? `<dt>Ajuste</dt><dd>${esc(a.ajuste)}</dd>` : ''}</dl>
    ${av.length ? av.map(x => avisoHtml(x)).join('') : ''}
    ${frentes.length ? `<h4 style="margin:0;font:700 1rem var(--f-disp)">Frentes e modificações</h4>${frentes.map(x => `<button type="button" class="at" data-fr='${esc(JSON.stringify([a.servico, x.p]))}'><span></span><b>${esc(a.servico)} · ${esc(x.p)}</b><span class="tg">${x.fr && x.fr.liberada_em ? 'liberada' : ''}</span><small>${esc([x.ps.length ? nPers(x.ps.length) + ': ' + noApto(x.ps) : 'sem modificações', x.fa.length ? x.fa.length + (x.fa.length > 1 ? ' impedimentos' : ' impedimento') : ''].filter(Boolean).join('. '))}</small></button>`).join('')}` : ''}
    ${pcp.length ? `<h4 style="margin:0;font:700 1rem var(--f-disp)">No PCP</h4>${pcp.map(pcpHtml).join('')}` : ''}
    ${ns.length ? `<details><summary class="muted" style="cursor:pointer;font-weight:600">Cuidados de ${esc(a.grupo)} (${ns.length})</summary><div class="notas" style="margin-top:6px">${ns.map(n => `<div class="nota">${esc(n.texto)}</div>`).join('')}</div></details>` : ''}
    <h4 style="margin:0;font:700 1rem var(--f-disp)">Histórico ${a.n_mudancas ? `<span class="fl info">reprogramada ${a.n_mudancas}×</span>` : ''}</h4><div id="aHist" class="muted">Carregando…</div></div>`,
    edita() ? `<button class="btn ghost" type="button" id="aCor">Corrigir datas</button>${a.concluida ? `<button class="btn ghost" type="button" id="aReab">Reabrir</button>` : `<button class="btn ok" type="button" id="aConc">✓ Concluída</button>`}` : '');
  ligarAvisos($('ovlB'));
  if ($('aCor')) $('aCor').onclick = () => corrigirDatas(a.id);
  if ($('aConc')) $('aConc').onclick = () => concluir(a.id, true);
  if ($('aReab')) $('aReab').onclick = () => concluir(a.id, false);
  $('ovlB').querySelectorAll('[data-fr]').forEach(b => b.onclick = () => { const [s, p] = JSON.parse(b.dataset.fr); fichaFrente(s, p); });
  $('ovlB').querySelectorAll('[data-pcp]').forEach(b => b.onclick = () => fichaPCP(b.dataset.pcp));
  const { data, error } = await sb.from('plan_hist').select('*').eq('atividade', a.id).order('id');
  const el = $('aHist'); if (!el) return;
  if (error) { el.textContent = 'Não foi possível carregar o histórico.'; return; }
  let ant = null; el.className = 'hist';
  el.innerHTML = (data || []).map(h => { const vv = VERS.find(x => x.id === h.versao) || {}; const txt = h.ativa ? (h.concluida ? 'concluída' : (fmtDs(h.inicio) || '—') + ' → ' + (fmtDs(h.termino) || '—')) : 'saiu do planejamento';
    const mud = ant && (ant.inicio !== h.inicio || ant.termino !== h.termino || ant.ativa !== h.ativa); ant = h;
    return `<div class="${mud ? 'mud' : ''}"><b>${txt}</b>${mud ? ' <span class="fl warn">mudou</span>' : ''}${h.ajuste ? ' <span class="fl info">ajustado à mão</span>' : ''}<br><span class="d">reunião de ${fmtD(vv.referencia)}</span></div>`; }).join('') || 'Sem histórico.';
}
function fichaPCP(id) {
  const i = PCP.find(x => x.id === id); if (!i) return; const l = ligacaoPCP(i); const v = i.v || {};
  const cand = ATV.filter(a => a.ativa && !a.concluida).sort((a, b) => (a.grupo + a.atividade + a.local).localeCompare(b.grupo + b.atividade + b.local));
  openSheet('PCP · ' + (i.frente || ''), `<div style="display:grid;gap:12px">
    <p style="margin:0;font-weight:700">${esc(i.texto)}</p>
    <dl class="kv"><dt>Frente</dt><dd>${esc(i.frente)}${i.empresa ? ' · ' + esc(i.empresa) : ''}</dd>${i.pessoas ? `<dt>Pessoas</dt><dd>${esc(i.pessoas)}</dd>` : ''}<dt>Semana</dt><dd>${fmtDs(v.referencia)} a ${fmtD(v.proxima)}</dd>
      <dt>Dias</dt><dd>${(i.dias || []).map(k => DSEM[k]).join(', ') || '—'}${PP.diasAMais(i.texto) ? ' e mais ' + plural(PP.diasAMais(i.texto), 'dia') + ' na semana seguinte' : ''}</dd>${i.ok ? `<dt>OK</dt><dd>${esc(i.ok)}</dd>` : ''}${i.motivo ? `<dt>Motivo</dt><dd>${esc(PP.motivoTxt(i.motivo))}</dd>` : ''}</dl>
    <div class="fld"><label for="pLig">Atividade do médio prazo</label>
      ${edita() ? `<select id="pLig"><option value="auto" ${i.ligado === 'auto' ? 'selected' : ''}>Automático${i.ligado === 'auto' && l ? ': ' + esc(rotAtv(l.a)) : ': nenhuma encontrada'}</option><option value="nenhum" ${i.ligado === 'nenhum' ? 'selected' : ''}>Não ligar</option>
        ${cand.map(a => `<option value="${esc(a.id)}" ${i.ligado === 'manual' && i.atividade === a.id ? 'selected' : ''}>${esc(a.grupo + ' · ' + rotAtv(a))}</option>`).join('')}</select>`
      : `<span>${l ? esc(rotAtv(l.a)) + (l.auto ? ' (sugestão)' : '') : 'nenhuma'}</span>`}
      <span class="muted">O sistema sugere pela descrição, pelo pavimento citado e pelas datas da semana. Escolha à mão se a sugestão estiver errada.</span></div>
    ${l ? linhaAtv(l.a) : ''}</div>`, edita() ? '<span class="msg" id="pMsg"></span><button class="btn" type="button" id="pOk">Salvar ligação</button>' : '');
  ligarCliques($('ovlB'));
  if ($('pOk')) $('pOk').onclick = async () => { const val = $('pLig').value;
    const row = val === 'auto' || val === 'nenhum' ? { ligado: val, atividade: null } : { ligado: 'manual', atividade: val };
    const { error } = await sb.from('plan_pcp').update(row).eq('id', i.id); if (error) { $('pMsg').className = 'msg err'; $('pMsg').textContent = erroMsg(error); return; }
    Object.assign(i, row); toast('Ligação salva.'); closeSheet(); render(); };
}

/* ======================= importação ======================= */
let BUF = null;
$('arqPdf').onchange = async e => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  toast('Lendo o PDF…', 20000);
  try {
    BUF = await f.arrayBuffer();
    const pags = await PP.paginas(new Uint8Array(BUF.slice(0)));
    const t = PP.tipo(pags);
    if (t === 'mp') revisarMP(PP.lerMP(pags), f.name);
    else if (t === 'pcp') revisarPCP(PP.lerPCP(pags), f.name);
    else { toast('Este PDF não parece ser um médio prazo nem um PCP.', 6000); return; }
    if (!NOVA) $('toast').hidden = true;
  } catch (err) { console.error(err); toast('Não foi possível ler o PDF: ' + erroMsg(err), 8000); }
};
// serviço sugerido: o nome do serviço aparece na disciplina (1º) ou na atividade
// palavras do médio prazo que querem dizer o mesmo serviço (com outro nome)
const SINONIMOS = { IMPERMEABILIZACAO: ['IMPERMEABILIZACAO', 'IMPERMEABILIZANTE'], IMPERMEAB: ['IMPERMEABILIZACAO'], MURETA: ['IMPERMEABILIZACAO', 'MURETA'],
  GAS: ['GAS', 'REDE DE GAS'], HIDROGAS: ['GAS'], SPLIT: ['AR CONDICIONADO', 'AR-CONDICIONADO', 'CLIMATIZACAO', 'SPLIT'], DRENO: ['AR CONDICIONADO', 'HIDRAULICA'],
  FACHADEIRO: ['ANDAIME', 'FACHADA'], ANDAIME: ['ANDAIME', 'FACHADA'], GESSO: ['FORRO', 'GESSO', 'DRYWALL'], FORRO: ['FORRO', 'GESSO'],
  CONTRAPISO: ['CONTRAPISO', 'REGULARIZACAO'], REGULARIZACOES: ['REBOCO', 'REGULARIZACAO'], EMBOCO: ['REBOCO'], CHAPISCO: ['REBOCO'],
  PORCELANATO: ['CERAMICA', 'REVESTIMENTO', 'PORCELANATO'], AZULEJO: ['CERAMICA', 'REVESTIMENTO'], REVESTIMENTO: ['CERAMICA', 'REVESTIMENTO'],
  EXAUSTAO: ['VENTILACAO', 'EXAUSTAO'], VENTILACAO: ['VENTILACAO', 'EXAUSTAO'], GUARDA: ['GUARDA CORPO', 'GUARDA-CORPO', 'SERRALHERIA'],
  ESQUADRIA: ['ESQUADRIAS', 'ESQUADRIA', 'ALUMINIO'], ESQUADRIAS: ['ESQUADRIAS', 'ESQUADRIA', 'ALUMINIO'], SPDA: ['ELETRICA', 'SPDA'], BUSWAY: ['ELETRICA'],
  ELETROCALHA: ['ELETRICA'], ELETROCALHAS: ['ELETRICA'], FIACAO: ['ELETRICA'], TELEFONIA: ['ELETRICA', 'TELEFONIA'], PISCINAS: ['PISCINA'] };
function sugerirServico(grupo, atividade) {
  const svs = ativos('servico'); const tok = s => norm(s).replace(/[^A-Z0-9 ]/g, ' ').split(' ').filter(w => w.length >= 3);
  // 1º o que a Engenharia já ligou: a mesma atividade em outro grupo, ou o serviço mais usado neste grupo
  const lig = Object.entries(MAPA.servico || {}).filter(([, v]) => typeof v === 'string' && svs.includes(v));
  const mesmaAtv = lig.filter(([k]) => k.split('|')[1] === norm(atividade)).map(([, v]) => v)[0];
  if (mesmaAtv) return mesmaAtv;
  const doGrupo = {}; lig.filter(([k]) => k.split('|')[0] === norm(grupo)).forEach(([, v]) => { doGrupo[v] = (doGrupo[v] || 0) + 1; });
  const maisUsado = Object.entries(doGrupo).sort((a, b) => b[1] - a[1])[0];
  if (maisUsado && maisUsado[1] >= 2) return maisUsado[0];
  const acha = txt => { const t = ' ' + norm(txt).replace(/[^A-Z0-9 ]/g, ' ') + ' '; const ok = svs.filter(s => { const w = tok(s); return w.length && w.every(x => t.includes(' ' + x + ' ') || t.includes(' ' + x)); });
    return ok.sort((a, b) => tok(b).length - tok(a).length)[0] || ''; };
  const pa = acha(norm(atividade).split(' ')[0]);   // pela atividade, só se o serviço é a 1ª palavra (ex.: "CERÂMICA", "PINTURA")
  // sinônimos: palavras do grupo (ou da atividade) que apontam para o nome do serviço
  const porSin = txt => { for (const w of norm(txt).replace(/[^A-Z0-9 ]/g, ' ').split(' ')) for (const alvo of SINONIMOS[w] || []) { const r = acha(alvo); if (r) return r; } return ''; };
  return acha(grupo) || pa || porSin(grupo) || porSin(atividade);
}
// o PDF foi mal lido: explica e não deixa importar. O planejamento atual continua valendo
function naoImporta(motivos, nomeArq) {
  openSheet('Este PDF não pode ser importado', `<div class="alerta"><span class="ic">!</span><span><b>${motivos.map(esc).join('<br>')}</b><small>Nada mudou: o planejamento atual continua valendo.</small></span></div>
    <p style="margin:0">Arquivo: ${esc(nomeArq)}</p><p class="muted" style="margin:0">Confira se é o PDF certo e gere o arquivo de novo no sistema da empresa. Foto ou PDF escaneado não funciona.</p>`, '<button class="btn" type="button" id="niOk">Entendi</button>');
  $('niOk').onclick = closeSheet;
}
// avisos que pedem um "conferi" antes de liberar o botão Importar
const confirmaHtml = L2 => L2.length ? `<div class="alerta"><span class="ic">!</span><span><b>Confira antes de importar</b><small>${L2.map(esc).join('<br>')}</small><label class="chk" style="margin-top:6px"><input type="checkbox" id="rConf"> Conferi, é para importar mesmo assim</label></span></div>` : '';
// redesenho por "change": espera o mouse ou o dedo soltar, para o toque não cair num botão que acabou de ser trocado
function aoSoltar(f) { let foi = false; const vai = () => { if (!foi) { foi = true; f(); } }; addEventListener('pointerup', () => setTimeout(vai), { once: true }); setTimeout(() => { if (!document.querySelector('button:active,input:active,select:active,a:active')) vai(); }); }
function ligarConfirma(ST) { const c = $('rConf'); if (!c) return; c.checked = !!ST.conferi; $('rOk').disabled = !c.checked; c.onchange = () => { ST.conferi = c.checked; $('rOk').disabled = !c.checked; }; }
const chaveAtv = (g, a) => norm(g) + '|' + norm(a);
function revisarMP(R, nomeArq) {
  const mp = ultimaMP(), CF = PP.conferirMP(R, { n: ATV.filter(a => a.ativa).length, ref: mp && mp.referencia });
  if (CF.recusa.length) { naoImporta(CF.recusa, nomeArq); return; }
  const pavs = pavNomes();
  // linhas com chave única (disciplina + atividade + local)
  const vistos = new Map(); const linhas = [];
  for (const g of R.grupos) for (const r of g.linhas) {
    let ch = norm(g.nome) + '|' + norm(r.atividade) + '|' + norm(r.local); const n = (vistos.get(ch) || 0) + 1; vistos.set(ch, n); if (n > 1) ch += '#' + n;
    const lin = Object.assign({}, r, { grupo: g.nome, chave: ch, pdf_inicio: r.inicio, pdf_termino: r.termino, ignorar: /^\(SEM DESCRICAO\)$/.test(norm(r.atividade)) || !r.atividade });
    // data corrigida no app: continua valendo enquanto o PDF trouxer a mesma data errada
    const ex = ATV.find(a => a.chave === ch), c = ex && ex.correcao;
    if (c && (c.pdf_inicio || null) === (r.inicio || null) && (c.pdf_termino || null) === (r.termino || null)) { lin.inicio = c.inicio || null; lin.termino = c.termino || null; lin.ajuste = ex.ajuste; lin.correcao = c; }
    linhas.push(lin);
  }
  // locais → pavimentos (o que a Engenharia já ligou vale; senão, pelas regras)
  const locais = new Map();
  for (const r of linhas) { const k = norm(r.local); if (locais.has(k)) continue;
    const m = MAPA.local[k]; let v;
    if (m && Array.isArray(m.pavs)) v = { pavs: m.pavs.filter(p => pavs.includes(p)), geral: !!m.geral, salvo: true };
    else { const p = PP.pavimentosDe(r.local, pavs); v = p ? Object.assign(p, { auto: true }) : PP.LOCAL_GERAL.test(k.replace(/[^A-Z]/g, '')) || !k ? { pavs: [], geral: true, auto: true } : null; }
    locais.set(k, { local: r.local, v }); }
  // atividades → serviço
  const servs = new Map();
  for (const r of linhas) { const k = chaveAtv(r.grupo, r.atividade); if (servs.has(k) || r.ignorar) continue;
    const m = MAPA.servico[k]; servs.set(k, { grupo: r.grupo, atividade: r.atividade, sv: typeof m === 'string' ? m : sugerirServico(r.grupo, r.atividade), salvo: typeof m === 'string' }); }
  const ST = { linhas, locais, servs, R, nomeArq, verTodos: false, confirma: CF.confirma, mesma: !!(mp && mp.referencia === R.reuniao) };
  desenharRevisao(ST);
}
function aplicarLinha(ST, r) {
  const l = ST.locais.get(norm(r.local)); const sv = ST.servs.get(chaveAtv(r.grupo, r.atividade));
  r.pavimentos = l && l.v ? l.v.pavs : []; r.servico = sv ? sv.sv : '';
}
function desenharRevisao(ST) {
  const { linhas, locais, servs, R } = ST;
  const usar = linhas.filter(r => !r.ignorar); usar.forEach(r => aplicarLinha(ST, r));
  const avisos = verificar(usar, R.reuniao).filter(x => !MAPA.aviso[chaveAviso(x)]);
  const atuais = new Map(ATV.filter(a => a.ativa).map(a => [a.chave, a]));
  const novas = usar.filter(r => !atuais.has(r.chave)), mud = usar.filter(r => { const a = atuais.get(r.chave); return a && (a.inicio !== r.inicio || a.termino !== r.termino); });
  const sairam = [...atuais.values()].filter(a => !usar.some(r => r.chave === a.chave));
  const semLocal = [...locais.values()].filter(x => !x.v);
  const svsList = [...servs.entries()]; const pendSv = svsList.filter(([, x]) => !x.sv && !x.salvo);
  const opSv = cur => '<option value="">— não ligar —</option>' + ativos('servico').concat(cur && !ativos('servico').includes(cur) ? [cur] : []).map(s => `<option ${s === cur ? 'selected' : ''}>${esc(s)}</option>`).join('');
  const comErro = linhas.filter(r => avisos.some(a => a.chave === r.chave && a.nivel === 'erro') || r.ignorar);
  const pavChips = (k, sel) => `<span class="pvs">${pavNomes().map(p => `<label><input type="checkbox" data-lp="${esc(k)}" value="${esc(p)}" ${sel.includes(p) ? 'checked' : ''}>${esc(p)}</label>`).join('')}</span>`;
  const rolar = $('ovlB').scrollTop;
  openSheet('Importar médio prazo', `<div class="rev">
    <p style="margin:0"><b>Planejamento de médio prazo</b><br><span class="muted">Reunião de ${fmtD(R.reuniao)}${R.proxima ? ' · próxima ' + fmtD(R.proxima) : ''} · ${esc(ST.nomeArq)}</span></p>
    ${confirmaHtml(ST.confirma)}${ST.mesma ? '<div class="alerta info"><span class="ic">!</span><span><b>O médio prazo desta reunião já foi importado</b><small>Importe de novo só se o PDF mudou.</small></span></div>' : ''}
    <div class="resumo"><span><b>${usar.length}</b>atividades</span><span><b>${novas.length}</b>novas</span><span><b>${mud.length}</b>com data mudada</span><span><b>${sairam.length}</b>saem</span><span><b>${avisos.filter(a => a.nivel === 'erro').length}</b>erros</span><span><b>${R.grupos.reduce((s, g) => s + g.notas.length, 0)}</b>cuidados</span></div>
    ${R.problemas.length ? `<div class="alerta info"><span class="ic">?</span><span><b>${plural(R.problemas.length, 'linha')} do PDF não ${R.problemas.length > 1 ? 'entraram' : 'entrou'} em nenhuma tabela</b><small>${R.problemas.slice(0, 5).map(p => esc(p.txt || p.motivo)).join(' · ')}</small></span></div>` : ''}
    ${comErro.length ? `<h4 style="margin:4px 0 0">1. Erros no planejamento (${comErro.length})</h4><p class="muted" style="margin:0">Corrija a data aqui (fica lembrada enquanto o PDF trouxer a mesma data errada) ou ignore a linha.</p>
      ${comErro.map(r => { const i = linhas.indexOf(r); const as = avisos.filter(a => a.chave === r.chave && a.nivel === 'erro');
        return `<div class="ln err"><b>${esc(r.grupo)} · ${esc(r.atividade || '(sem descrição)')}${r.local ? ' · ' + esc(r.local) : ''}</b><span class="muted">${as.map(a => esc(a.txt)).join(' ') || 'Linha ignorada.'}</span>
          <div class="row"><label class="muted">Início <input type="date" data-li="${i}" data-c="inicio" value="${esc(r.inicio || '')}"></label><label class="muted">Término <input type="date" data-li="${i}" data-c="termino" value="${esc(r.termino || '')}"></label>
          <label class="chk" style="font-size:.84rem"><input type="checkbox" data-ign="${i}" ${r.ignorar ? 'checked' : ''}> ignorar esta linha</label></div></div>`; }).join('')}` : ''}
    ${semLocal.length ? `<h4 style="margin:4px 0 0">2. Locais que não reconheci (${semLocal.length})</h4><p class="muted" style="margin:0">Marque os pavimentos de cada local ou deixe sem nenhum (local geral). Fica salvo para as próximas versões.</p>
      ${semLocal.map(x => `<div class="ln atn"><b>${esc(x.local)}</b>${pavChips(norm(x.local), [])}</div>`).join('')}` : ''}
    <h4 style="margin:4px 0 0">3. Atividades → serviços ${pendSv.length ? `(${pendSv.length} sem serviço)` : ''}</h4>
    <p class="muted" style="margin:0">O serviço liga a atividade às frentes e às modificações. Só precisa para o que tem frente (drywall, elétrica, cerâmica…). Fica salvo.</p>
    ${(ST.verTodos ? svsList : pendSv).map(([k, x]) => `<div class="ln"><b>${esc(x.grupo)} · ${esc(x.atividade)}</b><select data-sv="${esc(k)}">${opSv(x.sv)}</select></div>`).join('') || '<span class="vz">Todas as atividades já têm serviço (ou foram marcadas como “não ligar”).</span>'}
    <button type="button" class="lnk" id="rTodos">${ST.verTodos ? 'Mostrar só as sem serviço' : 'Ver todas as ligações (' + svsList.length + ')'}</button>
    ${[...locais.values()].filter(x => x.v && !x.v.geral).length ? `<details><summary class="muted" style="cursor:pointer;font-weight:600">Locais reconhecidos (${[...locais.values()].filter(x => x.v).length})</summary>
      ${[...locais.entries()].filter(([, x]) => x.v).map(([k, x]) => `<div class="ln"><b>${esc(x.local || '(sem local)')}</b>${x.v.geral ? '<span class="muted">geral (sem pavimento)</span>' : ''}${pavChips(k, x.v.pavs)}</div>`).join('')}</details>` : ''}
    ${mud.length ? `<details><summary class="muted" style="cursor:pointer;font-weight:600">Datas que mudam (${mud.length})</summary><div class="hist" style="margin-top:6px">${mud.map(r => { const a = atuais.get(r.chave); return `<div class="mud"><b>${esc(r.atividade)}${r.local ? ' · ' + esc(r.local) : ''}</b><br><span class="d">${datas(a)} → ${datas(r)}</span></div>`; }).join('')}</div></details>` : ''}
    ${sairam.length ? `<details><summary class="muted" style="cursor:pointer;font-weight:600">Saem do planejamento (${sairam.length})</summary><div class="hist" style="margin-top:6px">${sairam.map(a => `<div>${esc(rotAtv(a))}</div>`).join('')}</div></details>` : ''}
    ${avisos.filter(a => a.nivel === 'atencao').length ? `<details><summary class="muted" style="cursor:pointer;font-weight:600">Pontos para conferir (${avisos.filter(a => a.nivel === 'atencao').length})</summary><div style="display:grid;gap:6px;margin-top:6px">${avisos.filter(a => a.nivel === 'atencao').map(avisoHtml).join('')}</div></details>` : ''}
  </div>`, '<span class="msg" id="rMsg"></span><button class="btn ghost" type="button" id="rC">Cancelar</button><button class="btn" type="button" id="rOk">Importar</button>', true);
  $('ovlB').scrollTop = rolar; ligarConfirma(ST);
  const B = $('ovlB');
  B.querySelectorAll('[data-li]').forEach(x => x.onchange = () => { const r = linhas[+x.dataset.li]; r[x.dataset.c] = x.value || null; r.ajuste = 'Datas corrigidas na importação (no PDF: ' + (r.inicioTxt || '—') + ' → ' + (r.terminoTxt || '—') + ')';
    r.correcao = { pdf_inicio: r.pdf_inicio || null, pdf_termino: r.pdf_termino || null, inicio: r.inicio || null, termino: r.termino || null }; aoSoltar(() => desenharRevisao(ST)); });
  B.querySelectorAll('[data-ign]').forEach(x => x.onchange = () => { linhas[+x.dataset.ign].ignorar = x.checked; aoSoltar(() => desenharRevisao(ST)); });
  B.querySelectorAll('[data-sv]').forEach(x => x.onchange = () => { const s = servs.get(x.dataset.sv); s.sv = x.value; s.mexeu = true; s.salvo = false; });
  B.querySelectorAll('[data-lp]').forEach(x => x.onchange = () => { const k = x.dataset.lp; const sel = [...B.querySelectorAll('[data-lp="' + CSS.escape(k) + '"]:checked')].map(c => c.value);
    const l = locais.get(k); l.v = { pavs: sel, geral: !sel.length }; l.mexeu = true; });
  $('rTodos').onclick = () => { ST.verTodos = !ST.verTodos; desenharRevisao(ST); };
  $('rC').onclick = () => closeSheet();
  $('rOk').onclick = () => importarMP(ST, avisos, { novas, mud, sairam, atuais });
}
async function importarMP(ST, avisos, d) {
  const b = $('rOk'); b.disabled = true; const msg = t => { $('rMsg').className = 'msg err'; $('rMsg').textContent = t; };
  // locais ainda sem decisão: viram "geral"
  ST.locais.forEach(l => { if (!l.v) { l.v = { pavs: [], geral: true }; l.mexeu = true; } });
  const usar = ST.linhas.filter(r => !r.ignorar); usar.forEach(r => aplicarLinha(ST, r));
  avisos = verificar(usar, ST.R.reuniao).filter(x => !MAPA.aviso[chaveAviso(x)]);
  usar.filter(r => r.ajuste).forEach(r => avisos.push({ nivel: 'ajuste', tipo: 'ajuste', chave: r.chave, grupo: r.grupo, item: r.atividade + (r.local ? ' · ' + r.local : ''), txt: r.ajuste + ' → ' + datas(r) }));
  ST.linhas.filter(r => r.ignorar && r.atividade).forEach(r => avisos.push({ nivel: 'ajuste', tipo: 'ignorada', chave: null, grupo: r.grupo, item: r.atividade, txt: 'Linha ignorada na importação.' }));
  try {
    // 1. ligações (valem para as próximas versões)
    const mapa = [];
    ST.servs.forEach((x, k) => { if (x.mexeu || !x.salvo) mapa.push({ obra: OBRA, tipo: 'servico', origem: k, destino: x.sv || '', atualizado_em: new Date().toISOString() }); });
    ST.locais.forEach((x, k) => { if (x.mexeu) mapa.push({ obra: OBRA, tipo: 'local', origem: k, destino: { pavs: x.v.pavs, geral: x.v.geral }, atualizado_em: new Date().toISOString() }); });
    if (mapa.length) { const { error } = await sb.from('plan_mapa').upsert(mapa, { onConflict: 'obra,tipo,origem' }); if (error) throw error; }
    // 2. o PDF
    let arquivo = null; const vid = uuid();
    try { const cam = 'planejamento/' + OBRA + '/' + vid + '.pdf'; const { error } = await sb.storage.from('arquivos').upload(cam, new Blob([BUF], { type: 'application/pdf' }), { contentType: 'application/pdf', upsert: false }); if (!error) arquivo = cam; } catch (e) {}
    // 3. a versão
    const resumo = { novas: d.novas.map(r => r.atividade + (r.local ? ' · ' + r.local : '')), sairam: d.sairam.map(rotAtv),
      mudou: d.mud.map(r => ({ item: r.atividade + (r.local ? ' · ' + r.local : ''), de: datas(d.atuais.get(r.chave)), para: datas(r) })) };
    const notas = ST.R.grupos.flatMap(g => g.notas.map(n => ({ grupo: g.nome, texto: n.texto })));
    const linhas = usar.map(r => ({ chave: r.chave, grupo: r.grupo, atividade: r.atividade, local: r.local, equipe: r.equipe, servico: r.servico || '', pavimentos: r.pavimentos || [],
      inicio: r.inicio || null, termino: r.termino || null, concluida: !!r.concluida, ajuste: r.ajuste || '', correcao: r.correcao || null }));
    const { error } = await sb.rpc('plan_importar_mp', { p_obra: OBRA, p_versao: { titulo: ST.R.titulo, referencia: ST.R.reuniao, proxima: ST.R.proxima, arquivo, resumo, avisos, notas, gerais: ST.R.gerais }, p_linhas: linhas });
    if (error) throw error;
    closeSheet(); toast('Médio prazo importado: ' + plural(linhas.length, 'atividade') + (avisos.filter(a => a.nivel === 'erro').length ? ' · ' + avisos.filter(a => a.nivel === 'erro').length + ' erros para revisar' : '') + '.', 6000);
    TAB = avisos.some(a => a.nivel === 'erro') ? 'revisar' : 'semana'; await recarregar();
  } catch (e) { b.disabled = false; msg('Não foi possível importar: ' + erroMsg(e)); }
}
function revisarPCP(R, nomeArq) {
  if (!R.semana) { toast('Não achei a semana do PCP no PDF.', 6000); return; }
  const itens = R.frentes.flatMap((f, fi) => f.itens.map(i => ({ ordem: fi * 100 + i.id, frente: f.nome, empresa: f.empresa, pessoas: f.pessoas, item: i.id, texto: i.texto, dias: i.dias, ok: i.ok, motivo: i.motivo })));
  const ja = VERS.find(x => x.tipo === 'pcp' && segunda(x.referencia) === segunda(R.semana.ini)), ult = ja || VERS.find(x => x.tipo === 'pcp');
  const CF = PP.conferirPCP(R, ult && { n: ult.n_linhas, mesma: ult === ja }), ST = {}; if (CF.recusa.length) { naoImporta(CF.recusa, nomeArq); return; }
  const ppc = { semana: R.ppc, equipes: {} }; R.frentes.forEach(f => { if (f.ppc) ppc.equipes[f.nome + (f.empresa && f.empresa !== f.nome ? ' · ' + f.empresa : '')] = f.ppc; });
  const semServico = R.frentes.filter(f => !f.itens.length).map(f => f.nome);
  const v = { referencia: R.semana.ini, proxima: R.semana.fim };
  const lig = itens.map(i => ligacaoPCP(Object.assign({ v, ligado: 'auto' }, i)));
  openSheet('Importar PCP', `<div class="rev">
    <p style="margin:0"><b>Plano semanal (PCP)</b><br><span class="muted">Semana de ${fmtDs(R.semana.ini)} a ${fmtD(R.semana.fim)} · ${esc(nomeArq)}</span></p>
    ${confirmaHtml(CF.confirma)}${ja ? `<div class="alerta info"><span class="ic">!</span><span><b>Já existe um PCP desta semana</b><small>Importado em ${fmtDH(ja.criado_em)}. O novo passa a valer; o anterior fica no histórico.</small></span></div>` : ''}
    <div class="resumo"><span><b>${R.frentes.length}</b>frentes</span><span><b>${itens.length}</b>itens</span><span><b>${lig.filter(Boolean).length}</b>ligados ao médio prazo</span>${R.ppc ? `<span><b>${esc(R.ppc.split(' ')[0])}</b>PPC da semana</span>` : ''}</div>
    ${semServico.length ? `<p class="muted" style="margin:0">Sem serviço combinado: ${semServico.map(esc).join(', ')}.</p>` : ''}
    ${R.frentes.filter(f => f.itens.length).map(f => `<div class="pcpf"><b>${esc(f.nome)}${f.empresa ? ' · ' + esc(f.empresa) : ''}${f.pessoas ? ' — ' + esc(f.pessoas) : ''}</b>
      ${f.itens.map(i => { const k = itens.findIndex(x => x.frente === f.nome && x.item === i.id); const l = lig[k];
        return `<div class="at" style="cursor:default"><span class="mk pcp">${i.id}</span><b>${esc(i.texto)}</b><span class="diasx">${[0, 1, 2, 3, 4, 5].map(d => `<i class="${i.dias.includes(d) ? 'on' : ''}">${['S', 'T', 'Q', 'Q', 'S', 'S'][d]}</i>`).join('')}</span>${l ? `<small>↔ ${esc(rotAtv(l.a))} (sugestão)</small>` : ''}</div>`; }).join('')}</div>`).join('')}
    <p class="muted" style="margin:0">As ligações com o médio prazo são sugestões; depois de importar, toque num item para corrigir.</p></div>`,
    '<span class="msg" id="rMsg"></span><button class="btn ghost" type="button" id="rC">Cancelar</button><button class="btn" type="button" id="rOk">Importar</button>', true);
  ligarConfirma(ST);
  $('rC').onclick = () => closeSheet();
  $('rOk').onclick = async () => { const b = $('rOk'); b.disabled = true;
    try {
      let arquivo = null; const vid = uuid();
      try { const cam = 'planejamento/' + OBRA + '/' + vid + '.pdf'; const { error } = await sb.storage.from('arquivos').upload(cam, new Blob([BUF], { type: 'application/pdf' }), { contentType: 'application/pdf', upsert: false }); if (!error) arquivo = cam; } catch (e) {}
      const { error } = await sb.rpc('plan_importar_pcp', { p_obra: OBRA, p_versao: { titulo: R.titulo, referencia: R.semana.ini, proxima: R.semana.fim, arquivo, resumo: { ppc } }, p_itens: itens });
      if (error) throw error;
      closeSheet(); toast('PCP importado: ' + plural(itens.length, 'item', 'itens') + '.'); SEM = segunda(R.semana.ini); DIA = null; TAB = 'semana'; await recarregar();
    } catch (e) { b.disabled = false; $('rMsg').className = 'msg err'; $('rMsg').textContent = 'Não foi possível importar: ' + erroMsg(e); } };
}

/* ======================= manutenção (Engenharia) ======================= */
async function desfazerImportacao() {
  const v = ultimaMP(); if (!v) { toast('Não há médio prazo importado.'); return; }
  const ant = VERS.filter(x => x.tipo === 'mp')[1];
  if (!await perguntar('Desfazer a importação do médio prazo de ' + fmtD(v.referencia) + '?\n\n' + (ant ? 'As atividades voltam ao que eram no médio prazo de ' + fmtD(ant.referencia) + '.' : 'Era a única versão: as atividades do planejamento somem.') + ' As conclusões marcadas no app continuam.')) return;
  const { error } = await sb.rpc('plan_desfazer_mp', { p_obra: OBRA }); if (error) { toast('Não foi possível: ' + erroMsg(error)); return; }
  if (v.arquivo) sb.storage.from('arquivos').remove([v.arquivo]).catch(() => {});
  closeSheet(); toast('Importação desfeita.'); await recarregar();
}
function zerar() {
  openSheet('Zerar o planejamento', `<div style="display:grid;gap:12px">
    <p style="margin:0">Apaga <b>todas as versões</b> importadas (médio prazo e PCP), as atividades, o histórico, as conclusões e as correções feitas no app, e os PDFs guardados desta obra.</p>
    <p class="muted" style="margin:0">As modificações e as frentes de trabalho (inclusive as liberações) continuam.</p>
    <label class="chk"><input type="checkbox" id="zLig"> Apagar também as ligações salvas (atividade → serviço, local → pavimentos)</label>
    <div class="fld"><label for="zConf">Para confirmar, escreva ZERAR</label><input id="zConf" autocomplete="off"></div></div>`,
    '<span class="msg" id="zMsg"></span><button class="btn ghost" type="button" id="zC">Cancelar</button><button class="btn danger" type="button" id="zOk">Zerar</button>', true);
  $('zC').onclick = () => closeSheet();
  $('zOk').onclick = async () => {
    if ($('zConf').value.trim().toUpperCase() !== 'ZERAR') { $('zMsg').className = 'msg err'; $('zMsg').textContent = 'Escreva ZERAR para confirmar.'; return; }
    $('zOk').disabled = true;
    const arqs = VERS.map(v => v.arquivo).filter(Boolean);
    const { error } = await sb.rpc('plan_zerar', { p_obra: OBRA, p_ligacoes: $('zLig').checked });
    if (error) { $('zOk').disabled = false; $('zMsg').className = 'msg err'; $('zMsg').textContent = erroMsg(error); return; }
    if (arqs.length) sb.storage.from('arquivos').remove(arqs).catch(() => {});
    closeSheet(); TAB = 'semana'; toast('Planejamento zerado.'); await recarregar();
  };
}
// ligações salvas: atividade → serviço e local → pavimentos (trocar vale já para as atividades importadas)
function ligacoes() {
  const at = ATV.filter(a => a.ativa);
  const grupos = new Map(); at.forEach(a => { const k = chaveAtv(a.grupo, a.atividade); if (!grupos.has(k)) grupos.set(k, { grupo: a.grupo, atividade: a.atividade, ids: [], sv: a.servico || '' }); grupos.get(k).ids.push(a.id); });
  const locs = new Map(); at.forEach(a => { const k = norm(a.local); if (!locs.has(k)) locs.set(k, { local: a.local, ids: [], pavs: a.pavimentos || [] }); locs.get(k).ids.push(a.id); });
  const opSv = cur => '<option value="">— não ligar —</option>' + ativos('servico').concat(cur && !ativos('servico').includes(cur) ? [cur] : []).map(s => `<option ${s === cur ? 'selected' : ''}>${esc(s)}</option>`).join('');
  const F2 = { q: '' };
  const desenhar = () => { const q = norm(F2.q);
    $('ligL').innerHTML = `<h4 style="margin:0">Atividades → serviço</h4>${[...grupos.entries()].filter(([, x]) => !q || norm(x.grupo + ' ' + x.atividade + ' ' + x.sv).includes(q)).sort((a, b) => (a[1].grupo + a[1].atividade).localeCompare(b[1].grupo + b[1].atividade))
        .map(([k, x]) => `<div class="ln"><b>${esc(x.grupo)} · ${esc(x.atividade)}</b><span class="muted">${plural(x.ids.length, 'atividade')}</span><select data-lsv="${esc(k)}">${opSv(x.sv)}</select></div>`).join('')}
      <h4 style="margin:8px 0 0">Locais → pavimentos</h4>${[...locs.entries()].filter(([, x]) => !q || norm(x.local).includes(q)).map(([k, x]) => `<div class="ln"><b>${esc(x.local || '(sem local)')}</b><span class="muted">${plural(x.ids.length, 'atividade')} · ${x.pavs.length ? '' : 'geral (sem pavimento)'}</span><span class="pvs">${pavNomes().map(p => `<label><input type="checkbox" data-llp="${esc(k)}" value="${esc(p)}" ${x.pavs.includes(p) ? 'checked' : ''}>${esc(p)}</label>`).join('')}</span></div>`).join('')}`;
    $('ligL').querySelectorAll('[data-lsv]').forEach(x => x.onchange = async () => { const g = grupos.get(x.dataset.lsv); x.disabled = true;
      const [r1, r2] = await Promise.all([sb.from('plan_mapa').upsert({ obra: OBRA, tipo: 'servico', origem: x.dataset.lsv, destino: x.value, atualizado_em: new Date().toISOString() }, { onConflict: 'obra,tipo,origem' }),
        sb.rpc('plan_religar', { p_obra: OBRA, p_ids: g.ids, p_servico: x.value, p_pavimentos: null })]);
      x.disabled = false; if (r1.error || r2.error) { toast('Não foi possível: ' + erroMsg(r1.error || r2.error)); return; }
      g.sv = x.value; MAPA.servico[x.dataset.lsv] = x.value; ATV.forEach(a => { if (g.ids.includes(a.id)) a.servico = x.value || null; }); toast('Ligação salva.'); });
    $('ligL').querySelectorAll('[data-llp]').forEach(x => x.onchange = async () => { const k = x.dataset.llp, l = locs.get(k);
      const sel = [...$('ligL').querySelectorAll('[data-llp="' + CSS.escape(k) + '"]:checked')].map(c => c.value);
      const [r1, r2] = await Promise.all([sb.from('plan_mapa').upsert({ obra: OBRA, tipo: 'local', origem: k, destino: { pavs: sel, geral: !sel.length }, atualizado_em: new Date().toISOString() }, { onConflict: 'obra,tipo,origem' }),
        sb.rpc('plan_religar', { p_obra: OBRA, p_ids: l.ids, p_servico: null, p_pavimentos: sel })]);
      if (r1.error || r2.error) { toast('Não foi possível: ' + erroMsg(r1.error || r2.error)); return; }
      l.pavs = sel; ATV.forEach(a => { if (l.ids.includes(a.id)) a.pavimentos = sel; }); toast('Ligação salva.'); });
  };
  openSheet('Ligações do planejamento', `<div class="rev"><p class="muted" style="margin:0">Liga cada atividade a um serviço (para as frentes e as modificações) e cada local aos pavimentos. Vale já e nas próximas importações.</p>
    <label class="busca"><input id="ligQ" type="search" placeholder="Buscar" aria-label="Buscar"></label><div id="ligL" class="rev"></div></div>`, '<button class="btn" type="button" id="ligOk">Pronto</button>');
  desenhar(); $('ligQ').oninput = e => { F2.q = e.target.value; desenhar(); };
  $('ligOk').onclick = async () => { closeSheet(); await recarregar(); };
}

/* ======================= janelas ======================= */
function openSheet(t, body, foot, form) { const o = $('ovl'); $('ovlT').textContent = t; $('ovlB').innerHTML = body; $('ovlF').innerHTML = foot || ''; o.hidden = false; if (form) o.dataset.form = '1'; else delete o.dataset.form; if (!form) $('ovlB').scrollTop = 0; }
function closeSheet() { const o = $('ovl'); o.hidden = true; $('ovlB').innerHTML = ''; $('ovlF').innerHTML = ''; delete o.dataset.form; }
$('ovl').addEventListener('click', ev => { if (ev.target === $('ovl') && !$('ovl').dataset.form) closeSheet(); });
$('ovlX').onclick = async () => { if ($('ovl').dataset.form && !await perguntar('Fechar sem importar?')) return; closeSheet(); };
document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && !NOVA && !$('ovl').hidden && !$('ovl').dataset.form) closeSheet(); });

/* ======================= início ======================= */
(async function iniciar() {
  NV = await (window.NUVEM_PRONTA || Promise.resolve(null));
  if (!NV) { $('main').innerHTML = '<div class="vazio"><h3>Precisa do banco online</h3><p class="muted" style="margin:0">O planejamento é compartilhado pela equipe e precisa do Supabase configurado no config.js.</p></div>'; return; }
  if (NOVA && !NV.podeVer('planejamento')) return NOVA.pronta(null);
  sb = NV.cliente; OBRA = NV.obraId;
  try { await (NOVA ? carregarNova() : carregar()); }
  catch (e) {
    if (e.naoTem) { $('main').innerHTML = '<div class="vazio"><h3>Obra não encontrada</h3><a class="btn" href="index.html" style="text-decoration:none">Ver as obras</a></div>'; return; }
    if (e.banco) { $('main').innerHTML = '<div class="vazio"><h3>Falta preparar o banco</h3><p class="muted" style="margin:0">Rode o arquivo <b>banco.sql</b> no Supabase (SQL Editor) e recarregue a página.</p></div>'; return; }
    $('main').innerHTML = `<div class="vazio"><h3>Não foi possível carregar</h3><p class="muted" style="margin:0">${esc(erroMsg(e))}</p><button class="btn" onclick="location.reload()">Recarregar</button></div>`; return;
  }
  if (NOVA) await NOVA.pronta({ get VERS() { return VERS; }, get ATV() { return ATV; }, get PCP() { return PCP; }, get PERS() { return PERS; }, get PAVS() { return pavNomes(); }, get pavimentos() { return CFG.pavimentos; }, get copia() { return tirarCopia(); }, get TAB() { return TAB; }, get SEM() { return SEM; }, get AVISO_LEITURA() { return AVISO_LEITURA; },
    hoje, segunda, fmtD, edita, nomeDe, erroMsg, ultimaMP, avisosAtuais, situacao, rotAtv, datas, periodo, util, estadoFrente, ligacaoPCP, get servicos() { return ativos('servico'); }, concluir, recarregar, ligacoes, desfazerImportacao, zerar, fichaPCP,
    renderSemana, renderQuadro, renderMP, renderFrentes, renderRevisar, renderHist });
  else { $('obraNome').textContent = OBRA_NOME; document.title = OBRA_NOME + ' · Planejamento'; }
  const q = new URLSearchParams(location.search);
  if (['semana', 'quadro', 'mp', 'frentes', 'revisar', 'hist'].includes(q.get('aba'))) TAB = q.get('aba');
  render();
  if (edita() && window.AppObra && window.AppObra.itemMenu) {
    window.AppObra.itemMenu('Ligações de serviços e locais…', () => { if (!ATV.length) { toast('Importe um médio prazo primeiro.'); return; } ligacoes(); });
    window.AppObra.itemMenu('Desfazer a última importação…', desfazerImportacao);
    window.AppObra.itemMenu('Zerar o planejamento…', zerar);
  }
  if (q.get('aba') && !NOVA) history.replaceState(null, '', location.pathname + '?obra=' + encodeURIComponent(OBRA));
  try { sb.channel('plan-' + OBRA).on('postgres_changes', { event: '*', schema: 'public', table: 'frentes', filter: 'obra=eq.' + OBRA }, () => { if ($('ovl').hidden) { clearTimeout(iniciar.t); iniciar.t = setTimeout(() => AppObra.quandoVisivel(recarregar), 500); } }).subscribe(); } catch (e) {}
})();
})();
