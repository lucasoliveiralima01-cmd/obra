/* =====================================================================
   Modificações, versão nova: lista por apartamento e por serviço, a tela
   única do apartamento, as placas, o resumo do andar e o aviso ao empreiteiro.
   Cadastro, edição, duplicar, juntar, frentes e gravação são do motor da raiz
   (personalizacoes-motor.js = M). O que muda em cada apartamento vem de
   Casca.modificados (sem o comprador); os registros completos, de M.PERS.
   ===================================================================== */
(function () {
'use strict';
const dm = s => String(s || '').slice(8, 10) + '/' + String(s || '').slice(5, 7);
const localDe = s => { const d = new Date(s); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const mais = (s, n) => { const [y, m, d] = s.split('-').map(Number), x = new Date(Date.UTC(y, m - 1, d + n)); return x.toISOString().slice(0, 10); };
const junta = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1];
const natural = (a, b) => String(a).localeCompare(String(b), 'pt', { numeric: true });
const DIAS = 7;   // serviço que começa em até 7 dias (ou já começou): avisar agora

/* o prédio inteiro: { unidade → { un, pav, versao, placa, situacao, regs, sv } }. Junta o que todos veem (mods) com os
   registros que a pessoa pode ler, para nenhum registro antigo sem serviço ficar de fora */
function aptos(mods, pers) {
  const r = new Map();
  for (const [un, m] of mods) r.set(un, { un, pav: m.pavimento, versao: m.versao, placa: m.placa, situacao: m.situacao, regs: [], sv: (m.servicos || []).map(s => Object.assign({}, s)) });
  for (const p of pers) {
    const un = String(p.unidade); let x = r.get(un);
    if (!x) { if (p.status === 'cancelada') { r.set(un, x = { un, pav: p.pavimento, versao: 1, placa: null, situacao: 'cancelada', regs: [], sv: [] }); } else r.set(un, x = { un, pav: p.pavimento, versao: 1, placa: null, situacao: 'pronta', regs: [], sv: [] }); }
    x.regs.push(p); if (p.status === 'cancelada') continue;
    const sit = p.status === 'solicitada' ? 'a_aprovar' : p.status === 'aprovada' ? 'valendo' : 'pronta';
    if (!x.sv.some(s => s.id === p.id)) { x.sv.push(...((p.itens || []).length ? p.itens : [{ servico: '', oficio: '', instrucao: '' }]).map(i => ({ id: p.id, numero: p.numero, titulo: p.titulo, servico: i.servico, oficio: i.oficio, comodo: p.comodo, situacao: sit, texto: i.instrucao || [p.titulo, p.descricao].filter(Boolean).join('\n'), frase: i.frase })));
      if (x.situacao !== 'valendo' && (sit === 'valendo' || x.situacao !== 'a_aprovar')) x.situacao = sit; }
    x.sv.filter(s => s.id === p.id).forEach(s => { s.status = p.status; });
  }
  return r;
}
// situação de um serviço: [classe, ícone, texto, cor no prédio]. s.ini = quando a equipe entra
// artigo antes do ofício, como no Início (novo/inicio.js): 'o pedreiro', 'a serralheria'. Aqui a equipe é sempre um ofício da lista
const equipe = o => !o ? 'a equipe' : (/^\S*(eza|ança|ura|ção|aria|agem|ica)(\s|$)/i.test(o) ? 'a ' : 'o ') + o[0].toLowerCase() + o.slice(1);
const maius = t => t[0].toUpperCase() + t.slice(1);
function situacao(s, hj, avisa) {
  const eq = equipe(avisa && s.oficio);
  if (s.situacao === 'a_aprovar') return ['atencao', 'relogio', 'Falta aprovar', 'aprovar'];
  if (s.situacao === 'pronta') return s.status === 'executada' && !s.conferido_em ? ['atencao', '', 'Executada, falta conferir', 'conf'] : ['certo', 'ok', 'Feita e conferida', 'ok'];
  if (!s.servico) return ['atencao', '', 'Sem serviço marcado', 'm'];
  if (s.ciente) return ['fraco', '', 'Equipe avisada' + (s.ciente_em ? ' em ' + dm(localDe(s.ciente_em)) : ''), 'avisada'];
  // o site não sabe se o aviso chegou: só diz o que é certo
  if (s.avisado_em) return typeof Casca !== 'undefined' && Casca.semLogin(s.oficio) ? ['atencao', 'avisar', 'Avisar pessoalmente', 'm'] : ['atencao', '', maius(equipe(s.oficio)) + ' ainda não confirmou', 'm'];
  if (s.mudou) return ['pare', 'avisar', 'Mudou, avisar de novo', 'falta'];
  if (s.ini && s.ini <= mais(hj, DIAS)) return ['pare', 'avisar', 'Avisar ' + eq + ' hoje', 'falta'];
  return ['atencao', '', s.ini ? 'Avisar ' + eq + ' até ' + dm(s.ini) : 'Falta avisar ' + eq, 'm'];
}
const corApto = (x, hj) => { const c = x.sv.map(s => situacao(s, hj)[3]); return ['falta', 'm', 'avisada', 'aprovar', 'conf', 'ok'].find(k => c.includes(k)) || ''; };
const quando = (ini, hj) => ini < hj ? 'já está' : ini === hj ? 'entra hoje' : ini === mais(hj, 1) ? 'entra amanhã' : 'entra em ' + dm(ini);
// equipes para avisar hoje: [{ oficio, aptos: [{ un, ini }], pedidos: Map(id → serviços) }]
function paraAvisar(lista, hj) {
  const m = new Map();
  for (const x of lista) for (const s of x.sv) { if (situacao(s, hj)[3] !== 'falta') continue; const k = s.oficio || '';
    if (!m.has(k)) m.set(k, { oficio: k, aptos: new Map(), pedidos: new Map() }); const e = m.get(k); const a = e.aptos.get(x.un); if (!a || (s.ini && (!a.ini || s.ini < a.ini))) e.aptos.set(x.un, { un: x.un, ini: s.ini });
    if (!e.pedidos.has(s.id)) e.pedidos.set(s.id, []); e.pedidos.get(s.id).push(s.servico); }
  return [...m.values()].map(e => Object.assign(e, { aptos: [...e.aptos.values()].sort((a, b) => natural(a.un, b.un)) }));
}
const fraseEquipe = (e, hj) => { const g = new Map(); e.aptos.forEach(a => { const q = a.ini ? quando(a.ini, hj) : 'precisa saber do que mudou'; g.set(q, (g.get(q) || []).concat(a.un)); }); return maius(equipe(e.oficio)) + ' ' + junta([...g].map(([q, u]) => q.startsWith('precisa') ? q + ' no ' + junta(u) : q.replace(/^(já está|entra)/, '$1 no ' + junta(u)))); };
// o que cabe na placa: a frase curta; sem ela, a primeira frase da instrução. Cortou, manda ver a planta
function frasePlaca(s) {
  if ((s.frase || '').trim()) return s.frase.trim();
  const t = String(s.texto || s.titulo || '').replace(/\s+/g, ' ').trim(), f = (t.match(/^.{8,}?[.;](?=\s|$)/) || [t])[0].replace(/[.;]$/, '');
  if (!t) return 'Ver a planta'; if (f.length <= 80) return f.length < t.replace(/[.;]$/, '').length ? f + '. Ver a planta' : f;
  return f.slice(0, 70).replace(/\s+\S*$/, '') + '… Ver a planta';
}
const naPlaca = x => { const m = new Map(); x.sv.filter(s => s.situacao === 'valendo').forEach(s => { const k = s.servico || 'Modificado'; m.set(k, (m.get(k) || []).concat(frasePlaca(s))); }); return [...m].map(([servico, f]) => ({ servico, frase: f.join('. ').replace(/\.\. /g, '. ') })); };
// placa: '' = não precisa, 'colar', 'trocar', 'certa', 'tirar', 'pronta'
const placaDe = x => { const v = x.sv.some(s => s.situacao === 'valendo'); if (!v) return x.placa ? (x.situacao === 'original' || !x.sv.length ? 'tirar' : x.situacao === 'pronta' ? 'pronta' : 'tirar') : ''; return !x.placa ? 'colar' : x.placa.versao < x.versao ? 'trocar' : 'certa'; };
// mensagem para mandar ao empreiteiro
// aptos: APTOS da tela, de onde sai a frase curta da placa; sem ele, a instrução do banco encurtada
function textoAviso(a, obra, link, aptos) {
  const un = l => junta(l.map(String).sort(natural)), L = [`${obra}. ${a.servico}, ${a.pavimento}.`];
  L.push(a.liberados.length ? `Liberados: ${un(a.liberados)}.` : 'Nenhum apartamento liberado.');
  if (a.bloqueados.length) L.push('', 'Não entrar ainda:', ...a.bloqueados.map(b => `${b.unidade}: ${b.motivo === 'aprovacao' ? 'modificação esperando aprovação' : 'falta a equipe confirmar o que muda'}.`));
  const mod = new Map(); for (const m of a.modificados) if (!mod.has(m.unidade)) { const l = ((aptos && aptos.get(String(m.unidade)) || {}).sv || []).filter(s => s.servico === a.servico && s.situacao === 'valendo');
    mod.set(m.unidade, (l.length ? l : a.modificados.filter(x => x.unidade === m.unidade)).map(s => frasePlaca(s).replace(/\.? ?Ver a planta$/, '').trim()).filter(Boolean).map(t => /^.[A-ZÀ-Ú]/.test(t) ? t : t[0].toLowerCase() + t.slice(1))); }
  if (mod.size) L.push('', 'Modificados, não seguir o projeto original:', ...[...mod].map(([u, f]) => `${u}: ${f.concat('ver a placa').join(', ')}`));
  if (link) L.push('', 'Plantas: ' + link); return L.join('\n');
}
// histórico do apartamento, do mais novo para o mais antigo: [{ em, por, texto, det }]
function historia(regs, avisos, confs) {
  const ACAO = { aprovada: 'aprovou', alterada: 'mudou', cancelada: 'cancelou', reativada: 'reativou', unificada: 'juntou outra modificação na' }, out = [];
  for (const p of regs) { const n = 'nº ' + (p.numero || '?'); out.push({ em: p.criado_em, por: p.criado_por, texto: `registrou a ${n}: ${p.titulo}` });
    for (const h of p.historico || []) out.push({ em: h.em, por: h.por, texto: `${ACAO[h.acao] || h.acao || 'mudou'} a ${n}${h.versao && h.acao !== 'aprovada' ? '. Vale a versão ' + h.versao + ' dela' : ''}`, det: (h.servicos || []).map(s => ({ servico: s.servico, antes: s.antes, agora: s.saiu ? null : s.instrucao, saiu: !!s.saiu, projeto: !!s.projeto })), caiu: (h.ciencias || []).map(c => ({ servico: c.servico, por: c.por, em: c.em, obs: c.obs })) });
    for (const c of p.pers_ciencias || []) out.push({ em: c.em, por: c.por, texto: `confirmou ${c.servico}, ${n}${c.obs ? ': ' + c.obs : ''}` });
    for (const a of avisos || []) if (a.personalizacao === p.id) out.push({ em: a.em, por: a.por, texto: `enviou o aviso de ${a.servico}, ${n}` });
    for (const c of confs || []) if (c.personalizacao === p.id) { out.push({ em: c.em, por: c.por, texto: `conferiu ${c.servico}, ${n}` }); if (c.caiu_em) out.push({ em: c.caiu_em, por: null, texto: `A conferência de ${c.servico}, ${n}, deixou de valer` }); } }
  return out.filter(x => x.em).sort((a, b) => String(b.em).localeCompare(String(a.em)));
}
if (typeof module === 'object') { module.exports = { aptos, situacao, corApto, paraAvisar, fraseEquipe, frasePlaca, naPlaca, placaDe, textoAviso, historia }; return; }

window.TUTORIAL = [
  { alvo: '.abas', titulo: 'Do jeito que você procura', texto: 'Por apartamento, por serviço, o que falta aprovar e o que já foi feito.' },
  { alvo: '#avisar', titulo: 'Quem avisar hoje', texto: 'As equipes que estão entrando num apartamento modificado e ainda não sabem.' },
  { alvo: '.lat .predio', titulo: 'O prédio', texto: 'Cada quadradinho é um apartamento. Toque para abrir.' },
  { alvo: '.modl a', titulo: 'Tudo do apartamento numa tela', texto: 'O que muda em cada serviço, as plantas, o antes e depois, o histórico e a placa.' },
  { alvo: '[data-acao=placas]', titulo: 'Placas', texto: 'Quatro por folha A4, para plastificar e pendurar na porta.' }];

window.PERS_NOVA = function (M) {
  const { $, esc, hoje, fmtDH, nomeDe } = M, IC = (n, k) => Casca.icone(n, k), pl = (n, a, b) => n + ' ' + (n === 1 ? a : b), pg = $('pagina');
  const F = { aba: 'ap', q: '', sv: '', pav: '', falta: false };
  let C = null, MODS = new Map(), APTOS = new Map(), ATIV = [], MUDOU = {}, AP = null, FC = [], EXTRA = {}, SEM = false, N = 40; const FECHOU = new Set(), ABRIU = new Set();
  const obraQ = () => '?obra=' + encodeURIComponent(C.obra.id), numPav = n => (String(n).match(/\d+/) || [n])[0] + (/\d/.test(n) ? 'º' : '');
  const curto = u => { const s = String(u); return /^\d{3,4}$/.test(s) ? s.slice(-2) : s; };
  const deck = p => p.slice().sort((a, b) => M.ordPav(b) - M.ordPav(a));
  const erro = e => Casca.aviso('Não foi possível: ' + M.erroMsg(e), { erro: true });
  const chama = async (f, args, ok) => { const { error } = await C.sb.rpc(f, args); if (error) { erro(error); return false; } if (ok) Casca.aviso(ok); return true; };
  const link = u => obraQ() + '&ap=' + encodeURIComponent(u);
  const produz = () => M.registraCiencia();   // Engenharia e Produção
  const regDe = id => M.PERS.find(p => p.id === id);

  /* ---------------- dados ---------------- */
  const inicioDe = (s, p) => { const a = ATIV.filter(x => x.servico === s && (x.pavimentos || []).includes(p)).map(x => x.inicio || x.termino).filter(Boolean).sort()[0]; const f = M.FRENTES.find(x => x.servico === s && x.pavimento === p); const d = a || (f && f.previsto) || null, l = f && f.liberada_em && localDe(f.liberada_em); return l && (!d || d > hoje()) ? l : d; };   // liberada: a equipe já está no andar, a mesma conta do Início
  async function carregou() {
    const [m, at, ap] = await Promise.all([Casca.modificados(C.obra.id), C.ver('planejamento') ? C.nv.todas(() => C.sb.from('plan_atividades').select('id,servico,pavimentos,inicio,termino').eq('obra', C.obra.id).eq('ativa', true).eq('concluida', false).order('id')) : { data: [] }, C.nv.todas(() => C.sb.from('pers_aptos').select('unidade,mudou_em').eq('obra', C.obra.id).order('unidade'))]);
    MODS = m; ATIV = at.data || []; MUDOU = Object.fromEntries((ap.data || []).map(x => [x.unidade, x.mudou_em])); SEM = false;
    APTOS = aptos(MODS, M.PERS); for (const x of APTOS.values()) for (const s of x.sv) if (s.servico) s.ini = inicioDe(s.servico, x.pav);
    if (AP) await extras();
    try { localStorage.setItem('mod_cfg_' + C.obra.id, JSON.stringify(M.CFG.pavimentos)); } catch (e) {}
  }
  // avisos e conferências só entram no histórico do apartamento aberto
  async function extras() {
    const ids = ((APTOS.get(AP) || {}).regs || []).map(p => p.id); EXTRA = {}; if (!ids.length) return;
    const [a, c] = await Promise.all([C.sb.from('pers_avisos').select('personalizacao,servico,em,por').in('personalizacao', ids), C.sb.from('pers_conferencias').select('personalizacao,servico,em,por,caiu_em').in('personalizacao', ids)]); EXTRA = { ap: AP, avisos: a.data || [], confs: c.data || [] };
  }

  /* ---------------- pedaços ---------------- */
  const sitHtml = s => { const [c, i, t] = situacao(s, hoje(), M.edita()); return `<${c === 'fraco' ? 'span' : 'b'} class="sit ${c}">${i ? IC(i) : ''}${esc(t)}</${c === 'fraco' ? 'span' : 'b'}>`; };
  const seloAp = u => `<a href="${link(u)}" data-ap="${esc(u)}"><b class="ap">${esc(u)}</b></a>`;
  const vale = s => (!F.sv || s.servico === F.sv) && (!F.falta || (produz() ? s.situacao === 'valendo' && !s.ciente && s.servico : meu(s)));
  const meu = s => { const p = regDe(s.id); return !!p && !produz() && !naFila(s) && (p.itens || []).some(i => i.servico === s.servico && M.podeCiente(p, i)); };
  const bate = (x, s) => { const q = F.q.trim().toLowerCase(); if (!q) return true; const p = regDe(s.id) || {}; return [x.un, x.pav, 'nº ' + s.numero, '#' + s.numero, s.servico, s.oficio, s.texto, s.titulo, s.comodo, p.descricao, M.edita() ? p.solicitante : ''].join(' ').toLowerCase().includes(q); };
  const lista = f => [...APTOS.values()].filter(x => !F.pav || x.pav === F.pav).map(x => Object.assign({}, x, { sv: x.sv.filter(s => f(s) && vale(s) && bate(x, s)) })).filter(x => x.sv.length);
  const grupos = l => { const g = new Map(); l.sort((a, b) => natural(a.un, b.un)).forEach(x => { if (!g.has(x.pav)) g.set(x.pav, []); g.get(x.pav).push(x); }); return deck([...g.keys()]).map(p => [p, g.get(p)]); };
  // na lista, uma linha por apartamento: o que é, quais serviços e o que falta. O texto inteiro fica dentro do apartamento
  const resumoSit = x => { const v = x.sv.filter(s => s.situacao === 'valendo'), of = l => new Set(l.map(s => s.oficio || s.servico)).size, hj = hoje(), avisar = v.filter(s => s.servico && !s.ciente && !s.avisado_em), urg = v.some(s => situacao(s, hj)[3] === 'falta'), esp = v.filter(s => s.avisado_em && !s.ciente);
    if (x.sv.some(s => s.situacao === 'a_aprovar')) return ['atencao', 'Falta aprovar'];
    if (v.some(s => !s.servico)) return ['atencao', 'Sem serviço marcado'];
    if (avisar.length || urg) { const n = of(urg ? v.filter(s => situacao(s, hj)[3] === 'falta') : avisar); return [urg ? 'pare' : 'atencao', (urg ? 'Avisar hoje ' : 'Falta avisar ') + pl(n, 'equipe', 'equipes')]; }
    if (esp.length) return ['atencao', of(esp) === 1 ? 'Falta 1 equipe confirmar' : 'Faltam ' + of(esp) + ' equipes confirmarem'];
    if (v.length) return ['certo', 'Equipes avisadas'];
    return x.sv.some(s => s.status === 'executada' && !s.conferido_em) ? ['atencao', 'Falta conferir'] : ['certo', 'Feita e conferida']; };
  const linhaAp = x => { const t = [...new Set(x.sv.map(s => s.titulo).filter(Boolean))], sv = [...new Set(x.sv.map(s => s.servico || 'Sem serviço'))], [c, s] = resumoSit(x);
    return `<li><a class="mlin" href="${link(x.un)}" data-ap="${esc(x.un)}"><b class="ap">${esc(x.un)}</b><span class="o"><b>${esc(t[0] || 'Modificação')}</b>${t.length > 1 ? `<span class="fraco"> e mais ${t.length - 1}</span>` : ''}</span><span class="ets">${sv.map(z => `<span class="et">${esc(z)}</span>`).join('')}</span><b class="sit ${c}">${esc(s)}</b>${IC('avancar', 'p')}</a></li>`; };
  const noAndar = (pav, xs) => { const s = xs.flatMap(x => x.sv.filter(z => z.situacao !== 'pronta' && z.ini).map(z => ({ un: x.un, z }))).sort((a, b) => a.z.ini.localeCompare(b.z.ini))[0]; return !s ? '' : s.z.ini < hoje() ? s.z.servico + ' em andamento' : s.z.servico + ' ' + quando(s.z.ini, hoje()).replace('entra', 'entra no ' + s.un); };
  function predio(xs) {
    const pavs = M.pavsPainel(), maxU = Math.max(1, ...pavs.map(p => M.unsPainel(p).filter(u => curto(u).length < 3).length)), usadas = new Set(), n = [...APTOS.values()].filter(x => x.sv.length).length;
    const h = pavs.map(p => { const us = M.unsPainel(p); if (!us.length) return ''; return `<div style="--fila:${Math.ceil(us.length / 6)}"><b>${esc(numPav(p.nome))}</b>${us.map(u => { const x = APTOS.get(u), c = x ? corApto(x, hoje()) : ''; if (c) usadas.add(c); return `<button type="button" class="${c}${curto(u).length > 2 ? ' nome' : ''}" data-ap="${esc(u)}" aria-label="Apartamento ${esc(u)}${c ? ', ' + LEG[c][0].toLowerCase() : ''}">${esc(curto(u))}</button>`; }).join('')}</div>`; }).join('');
    return `<section class="secao"><header><h2>${pl(n, 'apartamento modificado', 'apartamentos modificados')}</h2></header>${MODS.certo ? '' : `<p class="pare" style="margin-bottom:12px"><b>${MODS.em ? 'Lista de ' + esc(C.nv.horaDe(MODS.em)) + '. ' : ''}Não sei se há outros modificados. Pergunte à Engenharia.</b></p>`}<div class="predio" style="--por-andar:${maxU}">${h}</div><div class="legenda">${Object.keys(LEG).filter(k => usadas.has(k)).map(k => `<span><i style="${LEG[k][1]}"></i>${LEG[k][0]}</span>`).join('')}</div></section>`;
  }
  const LEG = { falta: ['Avisar agora', 'background:var(--pare)'], m: ['Falta avisar', 'background:var(--placa)'], avisada: ['Equipe avisada', 'background:var(--acao)'], aprovar: ['Falta aprovar', 'border:2px dashed var(--atencao)'], conf: ['Falta conferir', 'border:2px dashed var(--certo)'], ok: ['Feita e conferida', 'background:var(--certo-f);box-shadow:inset 0 0 0 1.5px var(--certo)'] };

  /* ---------------- lista ---------------- */
  const conta = { aprovar: () => M.PERS.filter(p => p.status === 'solicitada').length || new Set([...APTOS.values()].flatMap(x => x.sv.filter(s => s.situacao === 'a_aprovar').map(s => s.id))).size, canc: () => M.PERS.filter(p => p.status === 'cancelada').length };
  function topoLista() {
    Casca.topo({ titulo: 'Modificações', acoes: [
      M.edita() && !SEM && { id: 'nova', texto: 'Nova modificação', icone: 'mais', principal: true, onclick: () => M.formPers(null) },
      produz() && !SEM && { id: 'placas', texto: 'Imprimir placas', icone: 'imprimir', onclick: () => folhaPlacas() },
      !produz() && { id: 'meus', texto: 'Esperam o meu ciente', icone: 'ok', principal: true, onclick: verMeus },
      { id: 'pdf', texto: 'PDF do prédio', icone: 'exportar', menu: !produz(), onclick: () => { Casca.aviso('Gerando o PDF…'); M.pdfPainel(); } }].filter(Boolean) });
  }
  const verMeus = () => { F.falta = true; F.aba = 'ap'; telaLista(); $('fFalta').scrollIntoView({ block: 'start' }); $('fFalta').focus({ preventScroll: true }); };
  function telaLista() {
    const eq = produz() ? paraAvisar([...APTOS.values()], hoje()) : [], meus = produz() ? [] : [...APTOS.values()].flatMap(x => x.sv.filter(meu)), refaz = M.FRENTES.filter(f => M.mudouDepois(f).length), risco = M.frentesEmRisco(f => inicioDe(f.servico, f.pavimento));
    const servs = [...new Set([...APTOS.values()].flatMap(x => x.sv.map(s => s.servico)).filter(Boolean))].sort(natural), pavs = deck([...new Set([...APTOS.values()].map(x => x.pav))]), nA = conta.aprovar(), nC = conta.canc();
    const rasc = M.edita() && !SEM ? M.RASC.ler() : null, aba = (k, t) => `<a href="#${k === 'ap' ? '' : k}" data-aba="${k}" ${F.aba === k ? 'aria-current="true"' : ''}>${t}</a>`, foco = document.activeElement && document.activeElement.id === 'fQ' ? $('fQ').selectionStart : null, rol = scrollY;
    pg.className = ''; pg.innerHTML = `<nav class="abas" aria-label="Vistas">${aba('ap', 'Por apartamento')}${aba('sv', 'Por serviço')}${aba('aprovar', 'A aprovar' + (nA ? ` (${nA})` : ''))}${aba('feitas', 'Já executadas')}${nC ? aba('canceladas', 'Canceladas') : ''}</nav>
      ${SEM ? `<p class="aviso" style="margin-top:20px">Sem sinal. Esta é a última cópia deste aparelho: dá para consultar e confirmar que leu, não para editar.</p>` : ''}
      <div class="colunas"><div>
      ${rasc ? `<div class="aviso" id="rasc" style="margin-top:20px;flex-wrap:wrap"><div class="corpo"><b>Modificação começada e não salva.</b> ${esc([rasc.f.titulo, rasc.f.unidade && 'no ' + rasc.f.unidade].filter(Boolean).join(', '))}</div><button type="button" class="bt" id="rCont">Continuar</button><button type="button" class="bt nu" id="rDesc">Descartar</button></div>` : ''}
      ${eq.length ? `<div class="aviso pare-f" id="avisar" style="margin-top:20px">${IC('avisar')}<div class="corpo"><b>${eq.length === 1 ? 'Avise uma equipe hoje.' : 'Avise ' + eq.length + ' equipes hoje.'}</b> ${esc(eq.slice(0, 4).map(e => fraseEquipe(e, hoje())).join('. '))}.${eq.length > 4 ? ' E mais ' + (eq.length - 4) + '.' : ''}</div>${M.edita() ? `<button type="button" class="bt" id="bAvisa">${eq.length === 1 ? 'Avisar a equipe' : 'Avisar as ' + eq.length + ' equipes'}</button>` : ''}</div>` : ''}
      ${meus.length ? `<div class="aviso pare-f" id="avisar" style="margin-top:20px">${IC('avisar')}<div class="corpo"><b>${pl(meus.length, 'mudança espera', 'mudanças esperam')} o seu "Estou ciente".</b> Leia antes de montar.</div></div>` : ''}
      ${(() => { const l = refaz.slice(0, 6).map(f => [f, 'pare', 'alerta', `<b>${esc(f.servico)}, ${esc(f.pavimento)}: liberada, mas algo mudou depois.</b> ${esc(junta([...new Set(M.mudouDepois(f).map(M.rotImped))].slice(0, 8)))}`])
        .concat(eq.length ? [] : risco.slice(0, 6).map(({ f, fa }) => [f, 'atencao', 'relogio', `<b>${esc(f.servico)}, ${esc(f.pavimento)}</b> ${f.previsto < hoje() ? 'devia ter começado em' : 'começa em'} ${dm(f.previsto)} e falta a equipe confirmar ${esc(junta(fa.map(p => p.unidade)))}.`]));
        return l.length ? `<details class="caixa" data-det="frentes"${ABRIU.has('frentes') ? ' open' : ''}><summary>${IC('baixo', 'p')}<b>${pl(l.length, 'frente', 'frentes')} com problema</b></summary><ul class="lista">${l.map(([f, c, ic, t]) => `<li><span class="${c}">${IC(ic)}</span><div class="corpo">${t}</div><button type="button" class="bt" data-fr="${esc(JSON.stringify([f.servico, f.pavimento]))}">Ver a frente</button></li>`).join('')}</ul></details>` : ''; })()}
      <div class="filtros"><label class="entra busca">${IC('buscar')}<input id="fQ" type="search" placeholder="Apartamento, serviço ou o que muda" value="${esc(F.q)}" aria-label="Buscar"></label>
        <select class="entra" id="fSv" aria-label="Serviço"><option value="">Serviços</option>${servs.map(s => `<option ${s === F.sv ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
        <select class="entra" id="fPav" aria-label="Pavimento"><option value="">Andares</option>${pavs.map(s => `<option ${s === F.pav ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select>
        ${F.aba === 'ap' || F.aba === 'sv' ? `<button type="button" class="chip" id="fFalta" aria-pressed="${F.falta}">${produz() ? 'Falta avisar' : 'Esperam o meu ciente' + (meus.length ? ` (${meus.length})` : '')}</button>` : ''}</div>
      <div id="corpo"></div></div><aside class="lat">${predio()}</aside></div>`;
    pg.querySelectorAll('[data-det]').forEach(d => d.ontoggle = () => ABRIU[d.open ? 'add' : 'delete'](d.dataset.det));
    corpo(); if (foco != null) { $('fQ').focus(); $('fQ').setSelectionRange(foco, foco); } if (scrollY !== rol) scrollTo(0, rol);
    pg.querySelectorAll('[data-aba]').forEach(a => a.onclick = ev => { ev.preventDefault(); F.aba = a.dataset.aba; if (!['ap', 'sv'].includes(F.aba)) F.falta = false; N = 40; history.pushState(null, '', obraQ() + (F.aba === 'ap' ? '' : '#' + F.aba)); telaLista(); });
    $('fQ').oninput = e => { F.q = e.target.value; clearTimeout(telaLista.t); telaLista.t = setTimeout(corpo, 200); };
    $('fSv').onchange = e => { F.sv = e.target.value; corpo(); }; $('fPav').onchange = e => { F.pav = e.target.value; corpo(); };
    if ($('fFalta')) $('fFalta').onclick = () => { F.falta = !F.falta; $('fFalta').setAttribute('aria-pressed', F.falta); corpo(); };
    if (rasc) { $('rCont').onclick = () => M.formPers(null, { rascunho: true }); $('rDesc').onclick = async () => { if (await Casca.pergunta({ titulo: 'Descartar o que você escreveu?', sim: 'Descartar', nao: 'Voltar', perigo: true })) { M.RASC.limpar(); telaLista(); } }; }
    if ($('bAvisa')) $('bAvisa').onclick = () => avisar(eq);
    ligar(pg);
  }
  const vazio = (t, p) => `<div class="vazio"><h2>${t}</h2><p>${p || ''}</p></div>`;
  function corpo() {
    const c = $('corpo'), filtro = F.q || F.sv || F.pav || F.falta, nada = F.falta && !produz() && !(F.q || F.sv || F.pav) ? vazio('Nada espera o seu ciente', 'Quando um apartamento mudar no seu serviço, ele aparece aqui.') : filtro ? vazio('Nada com estes filtros', 'Mude a busca ou os filtros acima.') : null; let h = '';
    if (F.aba === 'sv') h = porServico() || nada || vazio('Nenhuma modificação registrada');
    else if (F.aba === 'aprovar') { const l = lista(s => s.situacao === 'a_aprovar'); h = l.length ? grupos(l).map(([p, xs]) => `<section class="secao"><header><h2>${esc(p)}</h2></header><ul class="modl">${xs.map(x => `<li><div class="nums">${seloAp(x.un)}</div><div>${[...new Set(x.sv.map(s => s.id))].map(id => { const r = regDe(id), ss = x.sv.filter(s => s.id === id); return `<b class="t">${esc(ss[0].titulo)}</b><dl style="margin-top:8px">${ss.map(s => `<div><dt>${esc(s.servico || 'Sem serviço')}</dt><dd>${M.textoBlocos(s.texto, { comodo: s.comodo, unidade: x.un })}</dd><dd class="fraco">${esc(s.oficio || '')}</dd></div>`).join('')}</dl>${r && M.edita() ? `<div class="acts"><button type="button" class="bt principal" data-apr="${esc(id)}">Aprovar e avisar as equipes</button><button type="button" class="bt" data-ed="${esc(id)}">Editar</button></div>` : ''}`; }).join('<div style="height:18px"></div>')}</div></li>`).join('')}</ul></section>`).join('') : nada || vazio('Nada para aprovar', 'O que for registrado sem aprovação aparece aqui.'); }
    else if (F.aba === 'canceladas') { const l = M.PERS.filter(p => p.status === 'cancelada' && (!F.pav || p.pavimento === F.pav) && (!F.sv || (p.itens || []).some(i => i.servico === F.sv)) && (!F.q.trim() || [p.unidade, p.titulo, p.descricao, '#' + p.numero, ...(p.itens || []).map(i => i.servico + ' ' + i.instrucao)].join(' ').toLowerCase().includes(F.q.trim().toLowerCase()))); h = l.length ? `<ul class="modl" style="margin-top:14px">${l.map(p => `<li><div class="nums">${seloAp(p.unidade)}</div><div><b class="t">${esc(p.titulo)}</b><br><span class="fraco">nº ${p.numero}, ${esc(p.pavimento)}. Cancelada em ${dm(localDe(p.atualizado_em))}</span></div></li>`).join('')}</ul>` : nada || vazio('Nenhuma cancelada'); }
    else { const l = lista(F.aba === 'feitas' ? s => s.situacao === 'pronta' : () => true), g = grupos(l); let cabe = N; h = l.length ? g.map(([p, xs]) => { if (cabe <= 0) return ''; cabe -= xs.length; const q = noAndar(p, xs); return `<section class="secao andar"${FECHOU.has(p) && !filtro ? ' data-fechado' : ''}><header><h2><button type="button" class="abre" data-dobra="${esc(p)}" aria-expanded="${!(FECHOU.has(p) && !filtro)}">${IC('baixo', 'p')}${esc(p)}</button></h2><span class="fraco">${pl(xs.length, 'apartamento', 'apartamentos')}${q ? '. ' + esc(q) : ''}</span><span class="bts">${F.aba === 'ap' && xs.some(x => x.sv.some(s => s.situacao !== 'pronta')) ? `<button type="button" class="bt" data-rsm="${esc(p)}">${IC('imprimir')}Resumo do andar</button>` : ''}</span></header><ul class="modl">${xs.map(linhaAp).join('')}</ul></section>`; }).join('') + (cabe < 0 && l.length > N ? '<button type="button" class="bt" id="bMais" style="margin-top:20px">Mostrar mais andares</button>' : '')
      : nada || (F.aba === 'feitas' ? vazio('Nada executado ainda', 'Quando a Engenharia marcar como executada ou conferida, aparece aqui.') : vazio('Nenhuma modificação registrada', M.edita() ? 'Registre aqui o que cada comprador pediu para mudar. A equipe de cada serviço confirma que leu antes de montar.' : 'Quando um apartamento mudar, ele aparece aqui.')); }
    c.innerHTML = h; ligar(c); c.querySelectorAll('[data-dobra]').forEach(b => b.onclick = () => { const p = b.dataset.dobra; if (!FECHOU.delete(p)) FECHOU.add(p); b.closest('section').toggleAttribute('data-fechado', FECHOU.has(p)); b.setAttribute('aria-expanded', !FECHOU.has(p)); }); if ($('bMais')) $('bMais').onclick = () => { N += 40; corpo(); };
  }
  function porServico() {
    const m = new Map(); lista(s => s.situacao !== 'pronta').forEach(x => x.sv.forEach(s => { const k = s.servico || 'Sem serviço marcado'; if (!m.has(k)) m.set(k, { of: s.oficio, p: new Map() }); const g = m.get(k).p; if (!g.has(x.pav)) g.set(x.pav, []); g.get(x.pav).push([x, s]); }));
    return [...m].sort((a, b) => natural(a[0], b[0])).map(([sv, { of, p }]) => `<section class="secao"><header><h2>${esc(sv)}</h2><span class="fraco">${esc(of || '')}</span></header><ul class="modl">${deck([...p.keys()]).map(pav => { const l = p.get(pav), ini = l[0][1].ini, f = M.FRENTES.find(z => z.servico === sv && z.pavimento === pav);
      return `<li><b class="ap" style="min-width:0;font-size:calc(21px*var(--letra))">${esc(numPav(pav))}</b><div><dl>${l.map(([x, s]) => `<div><dt><a href="${link(x.un)}" data-ap="${esc(x.un)}">${esc(x.un)}</a></dt><dd>${M.textoBlocos(s.texto, { comodo: s.comodo, unidade: x.un })}</dd><dd>${sitHtml(s)}</dd></div>`).join('')}</dl>
        <div class="acts" style="align-items:center"><span class="fraco">${f && f.liberada_em ? 'Frente liberada em ' + dm(localDe(f.liberada_em)) : ini ? (ini < hoje() ? 'Começou em ' : 'Começa em ') + dm(ini) : 'Sem data'}</span>${sv !== 'Sem serviço marcado' && C.ver('planejamento') ? `<button type="button" class="bt" data-fr="${esc(JSON.stringify([sv, pav]))}">${M.edita() && !(f && f.liberada_em) ? 'Liberar a frente' : 'Ver a frente'}</button>` : ''}${produz() && f && f.liberada_em ? `<button type="button" class="bt" data-emp="${esc(JSON.stringify([sv, pav]))}">${IC('enviar')}Avisar</button>` : ''}</div></div></li>`; }).join('')}</ul></section>`).join('');
  }
  function ligar(r) {
    r.querySelectorAll('[data-ap]').forEach(a => a.onclick = ev => { if (ev.ctrlKey || ev.metaKey || ev.shiftKey) return; ev.preventDefault(); abrir(a.dataset.ap); });
    r.querySelectorAll('[data-fr]').forEach(b => b.onclick = () => M.fichaFrente(...JSON.parse(b.dataset.fr))); r.querySelectorAll('[data-emp]').forEach(b => b.onclick = () => empreiteiro(...JSON.parse(b.dataset.emp)));
    r.querySelectorAll('[data-rsm]').forEach(b => b.onclick = () => resumo(b.dataset.rsm)); r.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => M.formPers(b.dataset.ed));
    r.querySelectorAll('[data-apr]').forEach(b => b.onclick = async () => { if (!await certeza()) return; b.disabled = true; await M.mudarSituacao(regDe(b.dataset.apr), 'aprovada', txtAprovada(regDe(b.dataset.apr)), t => Casca.aviso(t, { erro: true })); b.disabled = false; });
  }
  const certeza = () => Casca.pergunta({ titulo: 'Aprovar esta modificação?', texto: 'As equipes dos serviços são avisadas agora.', sim: 'Aprovar e avisar', nao: 'Voltar' });
  // depois de aprovar: quem não tem acesso não recebe nada, e isso é dito na hora
  function txtAprovada(p) {
    const sem = [...new Set(((p && p.itens) || []).map(i => i.oficio))].filter(Casca.semLogin);
    return sem.length ? `Aprovada. Ninguém usa o site em: ${junta(sem)}. Avise a equipe e registre quem foi avisado.` : 'Aprovada. Falta a equipe confirmar. Quem não usa o site não recebe o aviso: avise e registre.';
  }
  async function avisar(eq) {
    const t = eq.flatMap(e => [...e.pedidos]); let ok = 0; for (const [id, sv] of t) { if (!await chama('pers_avisar', { p_id: id, p_servicos: sv })) break; ok++; }
    if (ok === t.length) Casca.aviso('Aviso enviado a quem usa o site. Quem não usa, avise pessoalmente e toque em Já avisei.'); await M.recarregar();
  }

  /* ---------------- o apartamento ---------------- */
  function abrir(u, semHist) {
    AP = String(u); EXTRA = {}; if (!semHist) history.pushState({ ap: AP }, '', link(AP)); scrollTo(0, 0); telaApto(); extras().then(() => { if (AP === String(u)) hist(); }).catch(e => console.warn(e));
  }
  function telaApto() {
    const x = APTOS.get(AP) || { un: AP, sv: [], regs: [], situacao: 'original', placa: null, pav: (M.CFG.pavimentos.find(p => (p.unidades || []).map(String).includes(AP)) || {}).nome || '', versao: 0 }, rol = scrollY;
    const eq = produz() ? paraAvisar([x], hoje()) : [], falta = x.sv.filter(s => s.situacao === 'valendo' && s.servico && !s.ciente && !s.avisado_em), vivos = x.regs.filter(p => p.status !== 'cancelada'), ed = M.edita() && !SEM, val = x.sv.some(s => s.situacao === 'valendo');
    const avTodos = eq.length ? eq : falta.length ? [{ pedidos: falta.reduce((m, s) => m.set(s.id, (m.get(s.id) || []).concat(s.servico)), new Map()) }] : [], nEq = eq.length || new Set(falta.map(s => s.oficio)).size, rotAv = nEq === 1 ? 'Avisar a equipe' : `Avisar as ${nEq} equipes`;
    const resto = [ed && { texto: vivos.length ? 'Outra modificação neste apartamento' : 'Nova modificação neste apartamento', icone: 'mais', principal: !vivos.length, onclick: () => M.formPers(null, { pavimento: x.pav, unidade: AP }) },
      produz() && x.pav && { texto: 'Resumo do andar', icone: 'imprimir', onclick: () => resumo(x.pav) }, { texto: 'Tudo do apartamento', icone: 'apartamento', href: Casca.link('apartamento.html' + obraQ() + '&ap=' + encodeURIComponent(AP)) }].filter(Boolean);
    Casca.topo({ titulo: 'Apartamento', selo: AP, sub: null, voltar: { texto: 'Modificações', onclick: () => { AP = null; history.pushState({}, '', obraQ() + (F.aba === 'ap' ? '' : '#' + F.aba)); topoLista(); telaLista(); scrollTo(0, 0); } },
      baixo: ed && nEq && matchMedia('(max-width:760px)').matches ? [{ texto: rotAv, icone: 'avisar', principal: true, onclick: () => avisar(avTodos) }] : undefined,
      acoes: [ed && vivos.length && { id: 'ed', texto: 'Editar', icone: 'editar', onclick: () => qual(vivos, 'Editar qual?', p => M.formPers(p.id)) }, produz() && !SEM && val && { id: 'placa', texto: 'Imprimir placa', icone: 'imprimir', onclick: () => folhaPlacas([AP]) },
        ...resto.map(o => Object.assign({ menu: ed && !o.principal }, o))].filter(Boolean) });
    const outros = M.veTudo() ? 0 : x.sv.filter(s => !regDe(s.id)).length;
    pg.className = 'ap1'; pg.innerHTML = `${eq.length ? `<div class="aviso pare-f" style="margin:6px 0 4px">${IC('avisar')}<div class="corpo"><b>${eq.length === 1 ? 'Avise uma equipe hoje.' : 'Avise ' + eq.length + ' equipes hoje.'}</b> ${esc(eq.map(e => fraseEquipe(e, hoje())).join('. '))}.<br>O aviso leva o texto do serviço e pede a confirmação de leitura.</div>${ed ? `<button type="button" class="bt principal so-pc" data-av>${esc(rotAv)}</button>` : ''}</div>` : ''}
      <p style="margin-top:14px">${esc(x.pav || 'Andar não cadastrado')}. ${val ? `Vale a versão ${x.versao}${MUDOU[AP] ? ', de ' + dm(localDe(MUDOU[AP])) : ''}.` : x.situacao === 'a_aprovar' ? 'A modificação ainda não foi aprovada.' : x.sv.length ? 'Tudo executado.' : MODS.certo ? 'Segue o projeto original.' : esc(Casca.naoSei(MODS))}</p>
      <div class="colunas"><div><section><h2 class="so-leitor">O que muda em cada serviço</h2>${produz() && x.sv.some(s => s.avisado_em && !s.ciente && s.situacao === 'valendo') ? '<p style="padding:14px 0 0">Quem não usa o site não recebe o aviso. Avise pessoalmente e toque em Já avisei.</p>' : ''}${x.sv.map((s, i) => servico(x, s, i)).join('') || (MODS.certo ? '<p style="padding:14px 0">Nada muda neste apartamento.</p>' : '')}${x.sv.length ? `<p style="padding:14px 0">${MODS.certo ? 'Os outros serviços seguem o projeto original.' : 'Isto é uma cópia e pode ter mudado. Confirme com a Engenharia.'}</p>` : ''}${outros && !M.veTudo() ? '<p class="fraco">As plantas e os detalhes aparecem no que é do seu serviço.</p>' : ''}</section>
      ${x.regs.length ? `<details class="caixa" data-det="reg"${ABRIU.has('reg') || ed && x.regs.some(p => p.status === 'solicitada') ? ' open' : ''}><summary>${IC('baixo', 'p')}<h2>${x.regs.length === 1 ? 'Registro' : 'Registros'}</h2><span class="fraco">situação, pedido, copiar, cancelar</span></summary>${x.regs.slice().sort((a, b) => (a.status === 'cancelada') - (b.status === 'cancelada') || (b.numero || 0) - (a.numero || 0)).map(registro).join('')}</details><details class="caixa" data-det="hist"${ABRIU.has('hist') ? ' open' : ''}><summary>${IC('baixo', 'p')}<h2>Histórico</h2><span class="fraco">quem mudou, avisou e confirmou</span></summary><ul class="hist" id="hist"></ul></details>` : ''}</div>
      <aside class="prjs"><section class="secao" style="margin-top:22px"><header><h2>Projetos</h2>${x.regs.length ? '<button type="button" class="bt nu" data-ad>Antes e depois</button>' : ''}</header><div id="prjs"></div></section>${placaHtml(x)}</aside></div>`;
    if (scrollY !== rol) scrollTo(0, rol); hist(); projetos(x); ligar(pg); const q = (s, fn) => pg.querySelectorAll(s).forEach(b => b.onclick = async () => { b.disabled = true; try { await fn(b); } finally { b.disabled = false; } });
    pg.querySelectorAll('[data-det]').forEach(d => d.ontoggle = () => ABRIU[d.open ? 'add' : 'delete'](d.dataset.det));
    q('[data-av]', () => avisar(avTodos)); q('[data-ad]', () => antesDepois(x)); q('[data-ja]', b => jaAvisei(x.sv[+b.dataset.ja]));
    q('[data-ci]', async b => { const s = x.sv[+b.dataset.ci]; await confirma(s, null, 'Obrigado. Sua confirmação foi registrada.'); });
    q('[data-tira]', async b => { await tirar(FC.filter(o => o.k === b.dataset.tira)); telaApto(); });
    q('[data-desf]', async b => { const s = x.sv[+b.dataset.desf]; if (await Casca.pergunta({ titulo: 'Desfazer a confirmação de ' + s.servico + '?', texto: 'A equipe vai precisar confirmar de novo.', sim: 'Desfazer', nao: 'Voltar' }) && await chama('pers_ciente_desfazer', { p_id: s.id, p_servico: s.servico })) await M.recarregar(); });
    q('[data-conf]', async b => { const s = x.sv[+b.dataset.conf]; if (await chama('pers_conferir', { p_id: s.id, p_servico: s.servico, p_conferido: s.situacao !== 'pronta' }, s.situacao === 'pronta' ? 'Conferência desfeita.' : 'Marcado como feito e conferido.')) await M.recarregar(); });
    q('[data-placa]', async b => { const v = b.dataset.placa ? +b.dataset.placa : null; if (await chama('pers_placa', { p_obra: C.obra.id, p_unidade: AP, p_versao: v }, v ? 'Placa registrada.' : 'Placa retirada.')) await M.recarregar(); });
    const diz = t => Casca.aviso(t, { erro: true }), P = b => regDe(b.dataset.r);
    q('[data-st]', async b => b.dataset.st === 'aprovada' && !await certeza() ? null : M.mudarSituacao(P(b), b.dataset.st, { aprovada: txtAprovada(P(b)), solicitada: 'Reativada. Falta aprovar.' }[b.dataset.st] || 'Situação atualizada.', diz));
    q('[data-canc]', async b => { if (await Casca.pergunta({ titulo: 'Cancelar esta modificação?', texto: 'Ela deixa de cobrar confirmação e de travar as frentes. O registro continua guardado.', sim: 'Cancelar a modificação', nao: 'Voltar', perigo: true })) await M.mudarSituacao(P(b), 'cancelada', 'Modificação cancelada.', diz); });
    q('[data-del]', b => M.excluirMod(P(b), diz)); q('[data-dup]', b => M.duplicar(b.dataset.r)); q('[data-uni]', b => M.unificar(b.dataset.r)); q('[data-edr]', b => M.formPers(b.dataset.r));
  }
  const qual = (l, t, fn) => { if (l.length === 1) return fn(l[0]); const f = Casca.folha({ titulo: t, html: `<div class="acts" style="display:grid">${l.map(p => `<button type="button" class="bt" data-q="${esc(p.id)}">nº ${p.numero}: ${esc(p.titulo)}</button>`).join('')}</div>` }); f.el.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { f.fechar(true); fn(regDe(b.dataset.q)); }); };
  // "Estou ciente" e "Já avisei" passam pela mesma fila das pendências: sem sinal, ficam no aparelho
  const naFila = s => FC.find(o => o.id === s.id && o.args.p_servico === s.servico);
  // sem sinal a tela não tem o registro: vale o ofício da pessoa, e o banco confere na chegada
  const podeC = (s, p, it) => !SEM ? !!it && M.podeCiente(p, it) : s.situacao === 'valendo' && !!s.servico && !s.ciente && (produz() || (C.nv.oficios || C.nv.disciplinas || []).includes(s.oficio));
  const lerFC = async () => { FC = (await PendFila.minhas()).filter(o => o.op === 'ciente' && o.obra === C.obra.id); };
  const tirar = async ops => { for (const o of ops) { PendFila.SAIU.add(o.k); await PendFila.idbDel('fila', o.k); } await lerFC(); Casca.sinal(); };
  async function confirma(s, obs, ok) {
    const velhas = FC.filter(o => o.id === s.id && o.args.p_servico === s.servico); if (velhas.length) await tirar(velhas);
    const o = await PendFila.enfileirar(C.obra.id, { op: 'ciente', id: s.id, args: { p_id: s.id, p_servico: s.servico, p_obs: obs } });
    if (navigator.onLine) await PendFila.enviar(); await lerFC(); Casca.sinal(); const f = FC.find(z => z.k === o.k);
    if (f && f.erro) { await tirar([f]); erro(new Error(PendFila.emPortugues(f.erro))); return render(); }
    Casca.aviso(f ? 'Guardado neste aparelho. Vai quando houver sinal.' : ok); if (f) render(); else await M.recarregar();
  }
  function servico(x, s, i) {
    const p = regDe(s.id), it = p && (p.itens || []).find(z => z.servico === s.servico), ci = p ? M.txtCientes(p, s.servico).replace(/ · /g, ', ') : '', op = naFila(s), pode = !(op && !op.erro) && podeC(s, p, it), blocos = M.textoBlocos(s.texto, { comodo: s.comodo, unidade: x.un }), ed = M.edita() && !SEM && p;
    return `<article class="sv caixa"><header><h3>${esc(s.servico || 'Sem serviço marcado')}</h3><span class="fraco">${esc(s.oficio || '')}</span>${s.ini && s.situacao !== 'pronta' ? `<span class="fraco">${s.ini < hoje() ? 'Começou em ' + dm(s.ini) : s.ini === hoje() ? 'Começa hoje' : s.ini === mais(hoje(), 1) ? 'Começa amanhã' : 'Começa em ' + dm(s.ini)}</span>` : ''}${sitHtml(s)}</header>
      <div class="o">${s.comodo && !blocos.includes('tx-c') ? `<b>${esc(s.comodo)}</b>` : ''}${blocos}</div>
      <div class="st">${op ? op.erro ? `<b class="sit pare">A sua confirmação não foi aceita: ${esc(PendFila.emPortugues(op.erro))}.</b><button type="button" class="bt nu" data-tira="${esc(op.k)}">Tirar o aviso</button>` : '<b class="sit atencao">Confirmação guardada neste aparelho. Vai quando houver sinal.</b>' : ''}${ci ? `<span class="fraco">${ci}</span>` : ''}${pode ? produz() ? `<button type="button" class="bt" data-ja="${i}">Já avisei</button>` : `<button type="button" class="bt principal" data-ci="${i}">Estou ciente</button>` : ''}
        ${ed && s.ciente && s.situacao === 'valendo' ? `<button type="button" class="bt" data-conf="${i}">Feito e conferido</button><button type="button" class="bt nu" data-desf="${i}">Desfazer a confirmação</button>` : ''}${ed && s.situacao === 'pronta' && s.servico ? `<button type="button" class="bt nu" data-conf="${i}">${s.status === 'executada' && !s.conferido_em ? '' : 'Desfazer a conferência'}</button>` : ''}</div></article>`.replace(/<button[^>]*><\/button>/, '');
  }
  function registro(p) {
    const ed = M.edita() && !SEM, prox = { solicitada: ['aprovada', 'Aprovar e avisar as equipes'], aprovada: ['executada', 'Marcar como executada'], executada: ['conferida', 'Conferir, feito conforme'] }[p.status], b = (a, t, c) => `<button type="button" class="bt ${c || ''}" ${a} data-r="${esc(p.id)}">${t}</button>`, ir = M.irmas(p).length;
    return `<article class="reg"><h3>nº ${p.numero || '?'}: ${esc(p.titulo)}</h3><dl><dt>Situação</dt><dd>${esc(M.ST[p.status] || p.status)}</dd>${p.comodo ? `<dt>Cômodos</dt><dd>${esc(p.comodo)}</dd>` : ''}${p.descricao ? `<dt>Detalhes</dt><dd>${esc(p.descricao)}</dd>` : ''}${p.solicitante && M.edita() ? `<dt>Pedido de</dt><dd>${esc(p.solicitante)}<br><span class="fraco">Só a Engenharia vê.</span></dd>` : ''}
      <dt>Registrada</dt><dd>${fmtDH(p.criado_em)} por ${esc(nomeDe(p.criado_por))}</dd>${p.atualizado_em && p.atualizado_em !== p.criado_em ? `<dt>Alterada</dt><dd>${fmtDH(p.atualizado_em)}${p.atualizado_por ? ' por ' + esc(nomeDe(p.atualizado_por)) : ''}</dd>` : ''}</dl>
      ${ed ? `<div class="acts">${prox ? b(`data-st="${prox[0]}"`, prox[1], p.status === 'solicitada' ? 'principal' : '') : ''}${p.status === 'cancelada' ? b('data-st="solicitada"', 'Reativar') : ''}${b('data-edr', 'Editar')}${b('data-dup', 'Copiar para outros')}${ir ? b('data-uni', `Juntar com ${ir === 1 ? 'a outra' : 'as outras ' + ir}`) : ''}${['cancelada', 'conferida'].includes(p.status) ? '' : b('data-canc', 'Cancelar', 'perigo')}${['solicitada', 'cancelada'].includes(p.status) ? b('data-del', 'Excluir', 'perigo') : ''}</div>` : ''}</article>`;
  }
  function hist() {
    const u = $('hist'), x = APTOS.get(AP); if (!u || !x) return; const h = historia(x.regs, EXTRA.avisos, EXTRA.confs);
    u.innerHTML = h.map(e => `<li><b title="${esc(fmtDH(e.em))}">${dm(localDe(e.em))}</b><span>${e.por ? esc(nomeDe(e.por)) + ' ' : ''}${esc(e.texto)}${e.por || /[.]$/.test(e.texto) ? '' : '.'}${(e.det || []).map(d => `<small><b>${esc(d.servico)}</b>${d.saiu ? ': saiu da modificação' : ''}${d.antes && d.antes !== d.agora ? '. Antes: ' + esc(d.antes.replace(/\.$/, '')) : ''}${d.agora ? '. Agora: ' + esc(d.agora.replace(/\.$/, '')) : ''}${d.projeto ? '. O projeto mudou' : ''}.</small>`).join('')}${(e.caiu || []).map(c => `<small>Deixou de valer a confirmação de ${esc(nomeDe(c.por))} em ${esc(c.servico)}, de ${dm(localDe(c.em))}${c.obs ? ' (' + esc(c.obs) + ')' : ''}</small>`).join('')}</span></li>`).join('');
  }
  async function jaAvisei(s) {
    const f = Casca.folha({ titulo: 'Quem foi avisado, e como?', html: `<p>${esc(s.servico)}, no ${esc(AP)}.</p><div class="fld" style="margin-top:12px"><label for="jaT">Escreva quem da equipe você avisou</label><input id="jaT" maxlength="200" placeholder="Ex.: o encarregado, na reunião de segunda"></div><p class="pare" id="jaE" hidden>Escreva quem foi avisado.</p><div class="acts" style="margin-top:16px"><button type="button" class="bt principal" id="jaOk">Registrar</button></div>` });
    const i = f.el.querySelector('#jaT'), vai = async () => { if (!i.value.trim()) { f.el.querySelector('#jaE').hidden = false; i.focus(); return; } const t = i.value.trim(); f.fechar(true); await confirma(s, 'Avisada pessoalmente: ' + t, 'Registrado que a equipe foi avisada.'); };
    f.el.querySelector('#jaOk').onclick = vai; i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); vai(); } }; i.focus();
  }

  /* ---------------- plantas ---------------- */
  const arqsDe = x => x.regs.filter(p => p.status !== 'cancelada').concat(x.regs.filter(p => p.status === 'cancelada')).flatMap(p => (p.arquivos || []).map(a => ({ a, p })));
  async function pdfjs() { if (!window.pdfjsLib) { const u = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/'; await AppObra.lib(u + 'pdf.min.js'); window.pdfjsLib.GlobalWorkerOptions.workerSrc = u + 'pdf.worker.min.js'; } return window.pdfjsLib; }
  const VISTAS = new Map();   // caminho → imagem pronta (a 1ª página do PDF, ou a foto)
  function vista(a) {
    if (!VISTAS.has(a.caminho)) { const t = (async () => { const u = await C.nv.blobUrl(a.caminho); if (!M.ehPdf(a)) return u; if (a.tam > 25 * 1048576) return null;   // shortcut: PDF acima de 25 MB só abre inteiro, rever se o celular aguentar
      const d = await (await pdfjs()).getDocument(u).promise, pag = await d.getPage(1), v = pag.getViewport({ scale: 1 }), e = 1500 / Math.max(v.width, v.height), vp = pag.getViewport({ scale: e }), cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height; await pag.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise; const r = cv.toDataURL('image/jpeg', .85); cv.width = cv.height = 0; d.destroy(); return r; })(); t.catch(() => VISTAS.delete(a.caminho)); VISTAS.set(a.caminho, t); }
    return VISTAS.get(a.caminho);
  }
  const quadro = (a, k, g) => `<figure class="prj"><div class="papel" data-v="${k}" data-g="${g ? 1 : ''}">Abrindo a planta…</div><figcaption><b>${esc(a.nome || 'Projeto')}</b><button type="button" class="bt nu" data-ab="${k}">Abrir</button></figcaption>${a.tam && g ? `<span class="fraco">${M.ehPdf(a) ? 'PDF, ' : ''}${M.tamTxt(a.tam)}</span>` : ''}</figure>`;
  function pintar(r, l) {
    r.querySelectorAll('[data-ab]').forEach(b => b.onclick = () => { const a = l[+b.dataset.ab]; M.abrirArq(a.caminho, a.nome); });
    r.querySelectorAll('[data-v]').forEach(d => { const a = l[+d.dataset.v]; vista(a).then(u => { if (!u) { d.textContent = 'Arquivo grande. Toque em Abrir.'; return; } const i = new Image(); i.className = 'planta' + (d.dataset.g ? ' g' : ''); i.alt = a.nome || 'Projeto'; i.dataset.zoom = ''; i.src = u; d.replaceWith(i); }).catch(() => { d.textContent = 'Não deu para mostrar aqui. Toque em Abrir.'; }); });
  }
  function projetos(x) {
    const l = arqsDe(x).map(z => z.a), d = $('prjs'); if (!l.length) { d.innerHTML = `<p style="padding:12px 0">${!x.regs.length && x.sv.some(s => s.projeto) ? 'Tem projeto. Ele aparece para a equipe do serviço e para a Engenharia.' : M.edita() && x.regs.length ? 'Nenhum projeto anexado. Toque em Editar para anexar o PDF ou uma foto.' : 'Nenhum projeto anexado.'}</p>`; return; }
    d.innerHTML = `<div style="height:16px"></div>${quadro(l[0], 0, true)}${l.length > 1 ? `<div class="pl2">${l.slice(1).map((a, i) => quadro(a, i + 1)).join('')}</div>` : ''}`; pintar(d, l);
  }
  async function antesDepois(x) {
    const f = Casca.folha({ titulo: 'Antes e depois, ' + AP, larga: true, html: '<p>Abrindo…</p>' }), LO = window.ListasObra; let pav = null;
    try { const { data } = await C.sb.from('pend_plantas').select('pavimento,caminho,elevacao').eq('obra', C.obra.id), mp = LO.mapaPlantas(M.CFG.pavimentos, data || []), n = mp[x.pav] || x.pav; pav = (data || []).find(z => z.pavimento === n) || null; } catch (e) { console.warn(e); }
    const l = arqsDe(x).map(z => z.a), op = [pav ? { caminho: pav.caminho, nome: 'Planta original do ' + x.pav, tipo: 'image/png' } : { nome: 'Sem a planta original' }].concat(l), dep = x.sv.filter(s => s.situacao !== 'a_aprovar'), ant = new Map();
    x.regs.forEach(p => (p.historico || []).forEach(h => (h.servicos || []).forEach(s => { if (s.antes && s.antes.trim() !== String(s.instrucao || '').trim()) ant.set(p.id + s.servico, s.antes); })));
    const lado = (id, t, i) => `<div><h3>${t}</h3>${l.length || pav ? `<select class="entra" id="${id}" aria-label="${t}">${op.map((a, k) => `<option value="${k}" ${k === i ? 'selected' : ''}>${esc(a.nome || 'Projeto ' + (k + 1))}</option>`).join('')}</select><div id="${id}v" style="margin-top:10px"></div>` : ''}</div>`;
    const c = f.el.querySelector('p').parentNode; c.innerHTML = `${!l.length && !pav ? '<p>Sem planta anexada. Compare pelo texto.</p>' : ''}${l.length || pav ? `<div class="lado2">${lado('adA', 'Antes', 0)}${lado('adD', 'Depois', op.length > 1 ? 1 : 0)}</div>` : ''}
      ${dep.length ? `<section class="secao"><header><h2>Em cada serviço</h2></header>${dep.map(s => { const a = ant.get(s.id + s.servico); return `<div class="lado2" style="padding:12px 0;border-bottom:1px solid var(--linha)"><div><b>${esc(s.servico || 'Sem serviço')}</b><br>${a ? esc(a) : 'Projeto original.'}</div><div>${l.length || pav ? '<b class="so-cel">Depois</b> ' : '<b>Depois</b><br>'}${esc(s.texto)}</div></div>`; }).join('')}</section>` : ''}`;
    for (const id of ['adA', 'adD']) { const s = c.querySelector('#' + id); if (!s) continue; const v = c.querySelector('#' + id + 'v'), vai = () => { const a = op[+s.value]; if (!a.caminho) { v.innerHTML = '<div class="papel planta">A planta original do andar aparece aqui depois que o Mapa de Risco gera as plantas. Se tiver o projeto antigo anexado, escolha acima.</div>'; return; } v.innerHTML = quadro(a, +s.value, true); pintar(v, op); }; s.onchange = vai; vai(); }
  }

  /* ---------------- placas ---------------- */
  function placaHtml(x) {
    const k = placaDe(x), b = (v, t, c) => produz() && !SEM ? `<button type="button" class="bt ${c || ''}" data-placa="${v || ''}">${t}</button>` : ''; if (!k && x.situacao !== 'a_aprovar') return '';
    const T = { '': 'A placa sai depois da aprovação.', colar: '<b class="atencao">Falta colar a placa.</b>', trocar: `<b class="atencao">Trocar a placa.</b> A pendurada é a versão ${x.placa && x.placa.versao}.`, certa: `Placa certa, versão ${x.placa && x.placa.versao}${x.placa && x.placa.em ? ', colada em ' + dm(localDe(x.placa.em)) + (x.placa.por ? ' por ' + esc(nomeDe(x.placa.por)) : '') : ''}.`, tirar: '<b class="pare">Tirar a placa.</b> Não há modificação valendo neste apartamento.', pronta: 'Tudo já foi executado. A placa pode sair quando a Engenharia terminar de conferir.' };
    return `<section class="secao"><header><h2>Placa na entrada</h2></header><p style="padding:12px 0">${T[k]}</p><div class="acts">${k === 'colar' || k === 'trocar' ? b(x.versao, 'Já colei a versão ' + x.versao) : ''}${x.placa ? b('', 'Tirei a placa') : ''}</div></section>`;
  }
  async function umaPlaca(x) {
    const svg = await Casca.qr(Casca.endereco('apartamento.html' + obraQ() + '&ap=' + encodeURIComponent(x.un) + '&v=' + x.versao), '20mm'), d = MUDOU[x.un] || new Date().toISOString(), n = String(x.un).length, dia = localDe(d);
    return `<div class="pl4"><i class="fu"></i><div class="mo">MODIFICADO</div><div class="nu"${n > 4 ? ` style="font-size:${Math.max(22, Math.round(440 / n))}pt;line-height:1"` : ''}>${esc(x.un)}</div><div class="svs">${naPlaca(x).map(s => `<p><b>${esc(s.servico)}</b>${esc(s.frase)}</p>`).join('')}</div><footer>${svg}<div><b>Não siga o projeto original.</b> Aponte a câmera para ver a planta.<br>Versão ${x.versao}, ${dia.slice(8)}/${dia.slice(5, 7)}/${dia.slice(2, 4)}</div></footer></div>`;
  }
  // diminui a letra até caber; se nem assim, tira os últimos serviços e avisa que há mais
  function encaixar(pl4) {
    const s = pl4.querySelector('.svs'), cabe = () => s.scrollHeight <= s.clientHeight + 1; for (const e of [1, .88, .76]) { s.style.setProperty('--e', e); if (cabe()) return; }
    let n = 0; while (!cabe() && s.children.length > 1) { const u = s.querySelector('.mm'); if (u) u.remove(); s.lastElementChild.remove(); n++; s.insertAdjacentHTML('beforeend', `<p class="mm">E mais ${pl(n, 'serviço', 'serviços')}. Ver a planta</p>`); }
  }
  async function folhasPlacas(xs, cor) {
    if (document.fonts) await Promise.all(['700 27pt "Titillium Web"', '600 16pt "Source Sans 3"'].map(f => document.fonts.load(f))).catch(() => {});
    const cx = document.createElement('div'); cx.id = 'medir'; document.body.append(cx);
    try { for (let i = 0; i < xs.length; i += 4) { const s = document.createElement('section'); s.className = 'folha-papel fl'; if (cor) s.style.setProperty('--am', '#ffd12b'); s.innerHTML = (await Promise.all(xs.slice(i, i + 4).map(umaPlaca))).join(''); cx.append(s); s.querySelectorAll('.pl4').forEach(encaixar); } return cx.innerHTML; } finally { cx.remove(); }
  }
  function folhaPlacas(so, pav) {
    if (!MODS.certo) return Casca.aviso('Sem confirmar com o banco, a placa pode sair vencida. Espere o sinal e recarregue a página.', { erro: true });
    const l = [...APTOS.values()].filter(x => placaDe(x) && (!so || so.includes(x.un)) && (!pav || x.pav === pav)).sort((a, b) => M.ordPav(b.pav) - M.ordPav(a.pav) || natural(a.un, b.un)), R = { colar: 'Falta colar', trocar: 'Trocar: a pendurada é antiga', certa: 'Placa certa', tirar: 'Tirar a placa', pronta: 'Já executado' }, imp = l.filter(x => ['colar', 'trocar', 'certa'].includes(placaDe(x)));
    if (!imp.length && !(pav && l.length)) return Casca.aviso(pav ? 'O ' + pav + ' não tem modificação aprovada.' : 'Nenhum apartamento com modificação aprovada para imprimir.');
    const tirar = so ? [] : l.filter(x => placaDe(x) === 'tirar');
    const f = Casca.folha({ titulo: so ? 'Placa do ' + so[0] : pav ? 'Placas do ' + pav : 'Placas dos modificados', html: `<p class="fraco">Quatro por folha A4. Plastifique, fure no círculo e pendure.</p>${tirar.length ? `<p class="pare"><b>Tirar a placa:</b> ${esc(junta(tirar.map(x => x.un)))}, sem modificação valendo.</p>` : ''}
      <ul class="pls">${imp.map(x => `<li><label><input type="checkbox" value="${esc(x.un)}" ${so || placaDe(x) !== 'certa' ? 'checked' : ''}><b class="ap">${esc(x.un)}</b><span>${R[placaDe(x)]}, versão ${x.versao}</span></label></li>`).join('')}</ul>
      <div class="fld" style="margin-top:16px"><span class="l">Papel</span><div class="opts"><button type="button" class="opt" data-cor="" aria-pressed="true">Preto no branco</button><button type="button" class="opt" data-cor="1" aria-pressed="false">Amarelo</button></div></div>
      <div class="acts pe-fixo"><button type="button" class="bt principal" id="plI">${IC('imprimir')}Imprimir</button><button type="button" class="bt" id="plC">Já colei</button>${pav ? '<button type="button" class="bt" id="plR">Resumo do andar</button>' : ''}</div>` });
    if (pav) f.el.querySelector('#plR').onclick = () => resumo(pav);
    const r = f.el, sel = () => [...r.querySelectorAll('.pls input:checked')].map(i => APTOS.get(i.value)); let cor = '';
    r.querySelectorAll('[data-cor]').forEach(b => b.onclick = () => { cor = b.dataset.cor; r.querySelectorAll('[data-cor]').forEach(z => z.setAttribute('aria-pressed', z === b)); });
    r.querySelector('#plI').onclick = async ev => { const xs = sel(), b = ev.currentTarget; if (!xs.length) return Casca.aviso('Marque ao menos um apartamento.'); b.disabled = true; try { await Casca.imprimir(await folhasPlacas(xs, cor), { folha: 'A4', margem: '0', nome: 'Placas_modificados' }); } catch (e) { console.error(e); Casca.aviso('Não deu para montar as placas. O código QR precisa de internet na primeira vez.', { erro: true }); } b.disabled = false; };
    r.querySelector('#plC').onclick = async ev => { const xs = sel(), b = ev.currentTarget; if (!xs.length) return Casca.aviso('Marque ao menos um apartamento.'); b.disabled = true; let n = 0; for (const x of xs) { if (!await chama('pers_placa', { p_obra: C.obra.id, p_unidade: x.un, p_versao: x.versao })) break; n++; } if (n) Casca.aviso(pl(n, 'placa registrada', 'placas registradas') + '.'); f.fechar(true); await M.recarregar(); };
  }

  /* ---------------- resumo do andar ---------------- */
  async function resumo(pav) {
    const xs = [...APTOS.values()].filter(x => x.pav === pav && x.sv.length).sort((a, b) => natural(a.un, b.un)), mod = xs.map(x => [x, x.sv.filter(s => s.situacao === 'valendo')]).filter(z => z[1].length), esp = xs.filter(x => x.sv.some(s => s.situacao === 'a_aprovar')), com = new Set([...mod.map(z => z[0].un), ...esp.map(x => x.un)]), orig = M.unidadesDe(pav).map(String).filter(u => !com.has(u)).sort(natural);
    let svg = ''; try { svg = await Casca.qr(Casca.endereco('andar.html' + obraQ() + '&pav=' + encodeURIComponent(pav)), '26mm'); } catch (e) { console.warn(e); }
    await Casca.imprimir(`<div class="rsm"><header><div><p>${esc(M.OBRA_NOME)}</p><h1>${esc(pav)}</h1><p>${mod.length ? `<b>${pl(mod.length, 'apartamento modificado', 'apartamentos modificados')}.</b> Nestes, não siga o projeto original.` : MODS.certo ? 'Nenhuma modificação valendo.' : 'Não sei se há modificação.'}</p></div>${svg ? `<div style="display:grid;grid-template-columns:auto 26mm;gap:4mm;align-items:end"><p style="font-size:10pt;text-align:right;white-space:nowrap">Impresso em ${new Date().toLocaleDateString('pt-BR')}.<br>Aponte a câmera para<br>ver como está hoje.</p>${svg}</div>` : ''}</header>
      ${mod.map(([x, l]) => `<div class="l"><div class="n">${esc(x.un)}</div><div>${l.map(s => `<p><b>${esc(s.servico || 'Modificado')}.</b> ${esc(s.texto)}</p>`).join('')}</div></div>`).join('')}
      ${esp.length ? `<p class="orig"><b>Ainda não comece</b><br>${esc(junta(esp.map(x => x.un)))}: modificação esperando aprovação. Pergunte à Engenharia.</p>` : ''}${orig.length ? `<p class="orig"><b>${MODS.certo ? 'Seguem o projeto original' : 'Não sei se foram modificados. Não comece: pergunte à Engenharia'}</b><br>${esc(junta(orig))}</p>` : ''}</div>`, { folha: 'A4', margem: '14mm', nome: 'Resumo_' + pav.replace(/[^\wÀ-ú]+/g, '_') });
  }

  /* ---------------- aviso ao empreiteiro ---------------- */
  async function empreiteiro(sv, pav) {
    const { data: a, error } = await C.sb.rpc('frente_aviso', { p_obra: C.obra.id, p_servico: sv, p_pavimento: pav }); if (error) return erro(error);
    const t = textoAviso(a, M.OBRA_NOME, Casca.endereco('andar.html' + obraQ() + '&pav=' + encodeURIComponent(pav)), APTOS), n = (x, c, um, mais) => x.length ? `<b class="${c}">${x.length}</b> ${x.length === 1 ? um : mais}` : '';
    const f = Casca.folha({ titulo: 'Aviso ao empreiteiro', larga: true, html: `<p><b>${esc(sv)}, ${esc(pav)}.</b> ${[n(a.liberados, 'certo', 'liberado', 'liberados') || 'Nenhum liberado', n(a.bloqueados, 'pare', 'fica de fora', 'ficam de fora'), n([...new Set(a.modificados.map(m => m.unidade))], '', 'modificado', 'modificados')].filter(Boolean).join(', ')}.</p>${a.liberada ? '' : '<p class="aviso" style="margin-top:10px">A frente ainda não foi liberada. Isto é só a prévia.</p>'}
      <div class="fld" style="margin-top:14px"><label for="emT">Mensagem, dá para mudar antes de mandar</label><textarea class="msgtxt" id="emT" rows="${Math.min(16, t.split('\n').length + 2)}">${esc(t)}</textarea></div>${a.avisado ? `<p class="fraco">Último aviso pelo site: ${fmtDH(a.avisado.em)}, por ${esc(nomeDe(a.avisado.por))}.</p>` : ''}
      <div class="acts" style="margin-top:14px">${M.edita() && a.liberada ? `<button type="button" class="bt principal" id="emA">${IC('avisar')}Avisar ${esc(equipe(a.oficio))} pelo site</button>` : ''}<button type="button" class="bt" id="emW">${IC('enviar')}Mandar por mensagem</button><button type="button" class="bt" id="emC">${IC('copiar')}Copiar</button></div>` }), r = f.el, txt = () => r.querySelector('#emT').value;
    const copiar = async () => { try { await navigator.clipboard.writeText(txt()); Casca.aviso('Mensagem copiada.'); } catch (e) { r.querySelector('#emT').select(); Casca.aviso('Selecione e copie o texto.'); } };
    r.querySelector('#emC').onclick = copiar; r.querySelector('#emW').onclick = async () => { if (!navigator.share) return void window.open('https://wa.me/?text=' + encodeURIComponent(txt()), '_blank', 'noopener'); try { await navigator.share({ text: txt() }); } catch (e) { if (e.name !== 'AbortError') copiar(); } };
    if (r.querySelector('#emA')) r.querySelector('#emA').onclick = async ev => { ev.currentTarget.disabled = true; if (await chama('frente_avisar', { p_obra: C.obra.id, p_servico: sv, p_pavimento: pav }, 'Aviso enviado a quem da equipe usa o site.')) f.fechar(true); else if (r.querySelector('#emA')) r.querySelector('#emA').disabled = false; };
  }

  /* ---------------- abertura ---------------- */
  const render = () => { if (!C) return; if (AP) telaApto(); else { topoLista(); telaLista(); } Casca.contar('personalizacao', produz() ? new Set(paraAvisar([...APTOS.values()], hoje()).flatMap(e => e.aptos.map(a => a.un))).size + conta.aprovar() : 0); };   // o número do menu: apartamentos para avisar e modificações para aprovar, como no Início
  const peloEndereco = () => { const q = new URLSearchParams(location.search), h = location.hash.slice(1); AP = q.get('ap') || null; if (['sv', 'aprovar', 'feitas', 'canceladas'].includes(h)) F.aba = h; };
  (async function iniciar() {
    C = await Casca.pronta; if (!C) return; M.ligar(C.nv, C.obra.id); PendFila.ligar(C.nv, true); Casca.lerAcessos().then(() => { if (APTOS.size) render(); }).catch(e => console.warn(e)); await lerFC().catch(() => {}); document.addEventListener('pend-fila', async () => { const n = FC.length; await lerFC(); if (FC.length === n || !APTOS.size) return; if (SEM) render(); else M.recarregar(); }); Casca.topo({ titulo: 'Modificações' }); pg.innerHTML = '<p class="fraco">Abrindo…</p>';
    const q = new URLSearchParams(location.search); peloEndereco();
    if (q.get('aba') === 'frentes') return location.replace(Casca.link('planejamento.html' + obraQ() + '&aba=frentes'));
    if (q.get('ver') === 'aprovar') F.aba = 'aprovar'; if (q.get('ver') === 'avisar') F.falta = true;
    try { if (!navigator.onLine) throw Error('sem sinal'); await M.carregar(); }
    catch (e) { console.warn(e); MODS = await Casca.modificados(C.obra.id); APTOS = aptos(MODS, []); SEM = true; try { M.CFG.pavimentos = JSON.parse(localStorage.getItem('mod_cfg_' + C.obra.id)) || []; } catch (e2) {}
      if (!APTOS.size) { pg.innerHTML = `<div class="vazio"><h2>Não deu para carregar</h2><p>${esc(M.erroMsg(e).replace(/^./, c => c.toUpperCase()))}</p><button type="button" class="bt" onclick="location.reload()">Tentar de novo</button></div>`; addEventListener('online', () => location.reload(), { once: true }); return; } }
    if (q.get('p')) { const p = regDe(q.get('p')), de = p ? String(p.unidade) : ([...APTOS.values()].find(x => x.sv.some(s => s.id === q.get('p'))) || {}).un; if (de) AP = de; else { Casca.aviso('Esta modificação foi excluída ou juntada a outra do mesmo apartamento.'); await tirar(FC.filter(o => o.id === q.get('p') && o.erro)); } }
    history.replaceState(AP ? { ap: AP } : {}, '', AP ? link(AP) : obraQ() + (F.aba === 'ap' ? '' : '#' + F.aba)); if (AP) await extras().catch(() => {});
    render(); M.assinar(); if (q.get('ver') === 'placas' && produz() && !SEM) folhaPlacas(null, q.get('pav')); addEventListener('popstate', () => { const o = $('ovl'); if (!o.hidden && !o.dataset.form) M.closeSheet(); peloEndereco(); if (!location.hash) F.aba = 'ap'; render(); });
    if (SEM) addEventListener('online', () => location.reload(), { once: true });
    let SAI = false; const escrevendo = () => !$('ovl').hidden && !!$('ovl').dataset.form; addEventListener('beforeunload', e => { if (escrevendo() && !SAI) { e.preventDefault(); e.returnValue = ''; } });
    Casca.guardar(async () => M.enviando ? false : !escrevendo() ? true : SAI = await Casca.pergunta({ titulo: 'Sair sem salvar?', texto: 'O que você escreveu nesta modificação ainda não foi salvo.', sim: 'Sair sem salvar', nao: 'Continuar escrevendo', perigo: true }));
  })();
  return { render, carregou, fechou() {}, ficha(id) { const p = regDe(id), o = $('ovl'); delete o.dataset.form; M.closeSheet(); if (p && AP !== String(p.unidade)) abrir(p.unidade); },
    frente(sv, pav, lib) { if (!lib) return; const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ghost'; b.textContent = 'Aviso ao empreiteiro'; b.onclick = () => { M.closeSheet(); empreiteiro(sv, pav); }; $('ovlF').prepend(b); } };
};
})();
