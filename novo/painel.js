/* =====================================================================
   Painel da obra (engenharia à vista): na página, na TV (#tv) e no papel.
   A TV atualiza sozinha a cada minuto, não deixa a tela apagar e, sem sinal, mantém o que tinha e diz a hora.
   ===================================================================== */
(function () {
'use strict';
const PS = typeof window !== 'undefined' ? window.PlanoSemana : require('../plan-semana.js'), PP = typeof window !== 'undefined' ? window.PlanoPDF : require('../plan-pdf.js');
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'], MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const dt = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const uteis = (de, ate, fer) => { let n = 0; for (let d = PS.somaDias(de, 1); d <= ate && n < 400; d = PS.somaDias(d, 1)) { const s = dt(d).getDay(); if (s && s < 6 && !(fer || []).includes(d)) n++; } return n; };
const pl = (n, a, b) => n + ' ' + (n === 1 ? a : b);
const curto = n => { const m = /(\d+)\s*º/.exec(n); return m ? m[1].replace(/^0+(?=\d)/, '') + 'º' : n; };
const quem = p => p.responsavel_nome || (p.disciplina && p.disciplina !== 'A definir' ? p.disciplina : 'Sem responsável');
const andamento = p => ['aberta', 'em_correcao'].includes(p.status), vencida = (p, hj) => andamento(p) && p.prazo && p.prazo < hj;

/* Do que veio do banco para o que aparece. d: { pavs, atv, pend, mods [[unidade, dados]], pcp, marcas, feriados }, hj: 'aaaa-mm-dd' */
function montar(d, hj) {
  const M = new Map(d.mods || []), ap = {}; for (const p of d.pend) if (p.unidade && vencida(p, hj)) ap[String(p.unidade).trim()] = 1;
  const modif = u => { const m = M.get(String(u)); return !!m && m.situacao !== 'original' && m.situacao !== 'a_aprovar'; };
  const trava = (a, pav) => { const s = d.pend.filter(p => p.status !== 'avaliacao' && p.pavimento === pav && (p.bloqueios || []).some(b => a.servico && b.servico === a.servico)); return s; };
  const andares = [];
  for (const pv of d.pavs) {
    const n = pv.nome, uns = (pv.unidades || []).map(String), aqui = d.atv.filter(a => (a.pavimentos || []).includes(n));
    const andando = aqui.filter(a => !a.concluida && a.inicio && a.inicio <= PS.somaDias(PS.segunda(hj), 6)).map(a => { const t = trava(a, n), atraso = a.termino && a.termino < hj ? uteis(a.termino, hj, d.feriados) : 0;
      return { a, peso: (t.length ? 1e6 : 0) + atraso, sit: t.length ? ['Travada n' + (t[0].local_tipo === 'Apartamento' && t[0].unidade ? 'o ' + t[0].unidade : 'o andar') + (t.length > 1 ? ' e mais ' + (t.length - 1) : ''), 'pare'] : atraso ? [pl(atraso, 'dia atrasado', 'dias atrasado'), 'atencao'] : a.inicio > hj ? ['Começa ' + (DIAS[dt(a.inicio).getDay()] || ''), ''] : ['No prazo', ''] }; }).sort((x, y) => (x.a.inicio > hj) - (y.a.inicio > hj) || Math.abs(dt(x.a.inicio) - dt(hj)) - Math.abs(dt(y.a.inicio) - dt(hj)) || x.a.atividade.localeCompare(y.a.atividade));   // a mesma ordem do Início (inicio() no banco)
    const fim = aqui.filter(a => a.concluida && a.concluida_em && a.concluida_em.slice(0, 10) >= PS.somaDias(hj, -7)).sort((x, y) => y.concluida_em.localeCompare(x.concluida_em))[0];
    if (!uns.length && !andando.length) continue;   // térreo, cobertura…: só quando há serviço
    const t = andando[0], x = { nome: n, curto: curto(n), unidades: uns.map(u => ({ u, rot: u.length > 2 && uns.every(v => v.length > 2) ? u.slice(-2) : u, m: modif(u), v: !!ap[u] })), servicos: andando.map(o => o.a) };
    if (t) Object.assign(x, { servico: t.a.atividade, equipe: (t.a.equipe || t.a.grupo || '') + (andando.length > 1 ? (t.a.equipe || t.a.grupo ? ', e mais ' : 'E mais ') + pl(andando.length - 1, 'serviço', 'serviços') + (andando.slice(1).some(o => o.peso >= 1e6) ? ', com pendência travando' : '') : ''), sit: t.sit });
    else if (fim) Object.assign(x, { servico: fim.atividade, equipe: fim.equipe || '', sit: ['Terminou ' + (fim.concluida_em.slice(0, 10) === hj ? 'hoje' : DIAS[dt(fim.concluida_em).getDay()]), 'certo'] });
    else Object.assign(x, { servico: 'Nenhum serviço', equipe: '', sit: ['', ''] });
    andares.push(x);
  }
  andares.reverse();
  // modificados onde o serviço está acontecendo; primeiro o do próprio serviço
  const naoSiga = []; for (const x of andares) for (const c of x.unidades) if (c.m) { const m = M.get(c.u), sv = (m.servicos || []).filter(s => s.situacao !== 'pronta' && s.situacao !== 'a_aprovar'), agora = sv.filter(s => x.servicos.some(a => a.servico && a.servico === s.servico));
    const s = agora[0] || (x.servicos.length ? sv[0] : null); if (s) naoSiga.push({ u: c.u, k: agora.length ? 0 : 1, texto: (s.servico ? s.servico + ': ' : '') + String(s.frase || s.texto || s.titulo || 'ver o projeto do apartamento').trim().replace(/\.$/, '') + (agora.length > 1 ? '. E mais ' + pl(agora.length - 1, 'serviço', 'serviços') : '') }); }
  naoSiga.sort((a, b) => a.k - b.k);
  const ab = d.pend.filter(p => p.status !== 'avaliacao'), g = new Map(); for (const p of ab) { const k = quem(p), o = g.get(k) || { quem: k, n: 0, v: 0 }; o.n++; if (vencida(p, hj)) o.v++; g.set(k, o); }
  const por = [...g.values()].sort((a, b) => b.n - a.n || a.quem.localeCompare(b.quem));
  // semana fechada
  let semana = null; if (d.pcp && d.pcp.length) { const f = d.pcp.map(i => PS.fechar(i, d.marcas || [])), ok = f.filter(x => x.ok === 'OK').length, mt = new Map();
    for (const x of f) if (/^N/.test(x.ok)) for (const c of String(x.motivo || '').match(/\b\d\.\d\b/g) || ['']) mt.set(c, (mt.get(c) || 0) + 1);
    if (f.some(x => x.ok)) semana = { ok, n: f.length, faltou: [...mt].sort((a, b) => b[1] - a[1]).map(([c, n]) => [(PP.MOTIVOS[c] || 'sem motivo').toLowerCase(), n]) }; }
  // só na página: o que pede ação (M4)
  const volta = p => (p.pendencia_eventos || []).filter(e => e.acao === 'reinspecao' && e.para === 'continua' || e.acao === 'status' && e.para === 'aberta' && ['corrigida', 'fechada'].includes(e.de)).length;
  const reinsp = [...new Set([...d.pavs.map(x => x.nome), ...ab.map(p => p.pavimento)])].map(n => { const ps = ab.filter(p => p.pavimento === n), c = ps.filter(p => p.status === 'corrigida').length; return { pav: n, c, n: ps.length }; }).filter(x => x.c).sort((a, b) => b.c - a.c);
  return { andares, nMax: Math.max(1, ...andares.map(x => x.unidades.length)), naoSiga, abertas: ab.length, vencidas: ab.filter(p => vencida(p, hj)).length, por, semana, reinsp,
    velhas: ab.filter(p => vencida(p, hj)).sort((a, b) => a.prazo.localeCompare(b.prazo)).map(p => ({ p, dias: Math.round((dt(hj) - dt(p.prazo)) / 864e5) })), voltaram: ab.map(p => ({ p, n: volta(p) })).filter(x => x.n > 1).sort((a, b) => b.n - a.n),
    travam: ab.filter(p => (p.bloqueios || []).length).flatMap(p => p.bloqueios.map(b => { const a = d.atv.find(a => !a.concluida && a.servico && a.servico === b.servico && (a.pavimentos || []).includes(p.pavimento) && a.inicio && a.inicio <= PS.somaDias(hj, 6)); return a && { p, s: b.servico, inicio: a.inicio }; })).filter(Boolean).sort((a, b) => a.inicio.localeCompare(b.inicio)) };
}
if (typeof module !== 'undefined' && module.exports) { module.exports = { montar }; return; }

window.TUTORIAL = [
  { alvo: '.esq', titulo: 'O prédio hoje', texto: 'O serviço de cada andar e se está no prazo. Amarelo é apartamento modificado. Risco vermelho é pendência vencida.' },
  { alvo: '.al', titulo: 'Não siga o projeto original', texto: 'O que muda nos apartamentos em que a equipe está trabalhando agora.' },
  { alvo: '.br', titulo: 'Pendências de cada um', texto: 'Quantas cada responsável tem abertas. Em vermelho, as vencidas.' },
  { alvo: '[data-acao=tv]', titulo: 'Na TV', texto: 'Abre só o painel, na tela inteira. Atualiza sozinho e a tela não apaga.' },
  { alvo: '[data-acao=papel]', titulo: 'No papel', texto: 'O mesmo painel em A3 ou A4, para o mural.' }
];
let EU, D = null, EM = 0, RED = false, trava = null, tM; const $ = id => document.getElementById(id), esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const hoje = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date()), TV = () => location.hash === '#tv', dm = s => String(s).slice(8, 10) + '/' + String(s).slice(5, 7);
const agora = t => { const x = new Date(t || Date.now()); return x.getHours() + 'h' + String(x.getMinutes()).padStart(2, '0'); };
async function buscar() {
  const sb = EU.sb, O = EU.obra.id, hj = hoje(), nao = r => { if (r.error) throw r.error; return r.data || []; }, talvez = r => (r.error ? [] : r.data || []);   // sem acesso ao planejamento: o painel mostra o resto
  const [cfg, atv, pend, mods, ver, fer] = await Promise.all([sb.from('pend_config').select('pavimentos').eq('obra', O).maybeSingle(), EU.nv.todas(() => sb.from('plan_atividades').select('id,atividade,grupo,equipe,servico,pavimentos,inicio,termino,concluida,concluida_em').eq('obra', O).eq('ativa', true).order('id')),
    EU.nv.todas(() => sb.from('pendencias').select('id,numero,status,pavimento,local_tipo,unidade,comodo,descricao,tipo,disciplina,responsavel_nome,prazo,bloqueios,pendencia_eventos(acao,de,para)').eq('obra', O).neq('status', 'fechada').order('id')),
    Casca.modificados(O), sb.from('plan_versoes').select('id,referencia').eq('obra', O).eq('tipo', 'pcp').lt('referencia', PS.segunda(hj)).order('referencia', { ascending: false }).order('criado_em', { ascending: false }).limit(1), sb.from('feriados').select('data')]);
  const v = talvez(ver)[0]; let pcp = [], marcas = [];
  if (v) [pcp, marcas] = (await Promise.all([EU.nv.todas(() => sb.from('plan_pcp').select('id,frente,empresa,texto,dias,ok,motivo').eq('versao', v.id).order('id')), EU.nv.todas(() => sb.from('plan_dia').select('id,chave,dia,estado,motivo,confirmado_em').eq('obra', O).eq('semana', PS.segunda(v.referencia)).order('id'))])).map(talvez);
  D = { pavs: (nao(cfg) || {}).pavimentos || [], atv: talvez(atv), pend: nao(pend), mods: [...mods], certo: mods.certo, em: mods.em, pcp, semanaDe: v && v.referencia, marcas, feriados: talvez(fer).map(f => f.data) }; EM = Date.now();
  try { localStorage.setItem('painel_' + O, JSON.stringify({ D, EM })); } catch (e) {}
}
async function atualizar() {
  if (RED) return; RED = true;
  try { if (navigator.onLine) await buscar(); } catch (e) { console.warn('painel', e); if (!D) { RED = false; $('pagina').innerHTML = '<div class="vazio"><h2>O painel não abriu</h2><p>Verifique a conexão. Ele tenta de novo sozinho.</p></div>'; return; } }
  RED = false; desenhar();
}
const velho = () => Date.now() - EM > 5 * 6e4, quando = () => { const x = new Date(); return DIAS[x.getDay()].replace(/^./, c => c.toUpperCase()) + ', ' + x.getDate() + ' de ' + MESES[x.getMonth()] + ', ' + agora(); };
// a Segurança só recebe as de segurança: o número diz isso, para ninguém achar que a obra está zerada
const dela = () => EU.perfil === 'seguranca' ? ' de segurança' : '';
function quadroHtml(v, cabe, papel) {
  const h = Math.min(papel ? 112 : 90, Math.max(44, Math.floor((papel ? 1130 : 860) / Math.max(1, v.andares.length)))), rot = p => p.length > 26 ? p.slice(0, 25) + '…' : p, max = Math.max(1, ...v.por.map(x => x.n));
  // na TV e no papel: três alertas quando há semana e pendências, para tudo caber
  const alertas = v.naoSiga.slice(0, cabe || 6), nomes = v.por.slice(0, cabe ? 5 : 8), resto = v.por.slice(nomes.length).reduce((s, x) => s + x.n, 0), mot = v.semana ? v.semana.faltou.slice(0, cabe ? 3 : 6) : [];
  const duvida = velho() || !D.certo;
  return `<div class="quadro" style="--h:${h};--n:${v.nMax};--w:${v.nMax > 10 ? 40 : 44}"><header><h1>${esc(EU.obra.nome)}</h1><p>${velho() ? `<span class="pare">Sem atualizar desde ${agora(EM)}</span>` : esc(quando())}</p></header>
    <section class="esq"><div class="tt"><h2>O prédio hoje</h2><span><i class="m">05</i> modificado</span><span><i class="v">03</i> pendência vencida</span></div>
      <ul>${v.andares.map(x => `<li><b class="p${x.curto.length > 4 ? ' longo' : ''}">${esc(x.curto)}</b><div><b>${esc(x.servico)}</b>${x.equipe && h > 56 ? `<span>${esc(x.equipe)}</span>` : ''}</div><em ${x.sit[1] ? `class="${x.sit[1]}"` : ''}>${esc(x.sit[0])}</em><div class="c">${x.unidades.map(c => `<i class="${c.m ? 'm' : ''} ${c.v ? 'v' : ''}" title="${esc(c.u)}${c.m ? ', modificado' : ''}${c.v ? ', pendência vencida' : ''}">${esc(c.rot)}</i>`).join('')}</div></li>`).join('')}</ul></section>
    <aside><section><h2>Não siga o projeto original</h2>${alertas.length ? `<ul class="al">${alertas.map(x => `<li><b class="pl">${esc(x.u)}</b><span>${esc(x.texto.length > 88 ? x.texto.slice(0, 85).replace(/\s+\S*$/, '') + '…' : x.texto)}</span></li>`).join('')}</ul>${v.naoSiga.length > alertas.length ? `<p>E mais ${v.naoSiga.length - alertas.length} em Modificações.</p>` : ''}` : duvida ? '' : '<p>Nenhum apartamento modificado nos serviços de hoje.</p>'}${duvida ? `<p><b class="ve">Não sei se há ${v.naoSiga.length ? 'mais ' : ''}modificados${D.em ? '. Lista de ' + dm(new Date(D.em).toLocaleDateString('sv-SE')) + ', ' + agora(D.em) : ''}. Pergunte à Engenharia.</b></p>` : ''}</section>
      <section><h2>${pl(v.abertas, 'pendência' + dela() + ' aberta', 'pendências' + dela() + ' abertas')}${v.vencidas ? `, <b class="ve">${pl(v.vencidas, 'vencida', 'vencidas')}</b>` : ''}</h2>${nomes.length ? `<ul class="br">${nomes.map(x => `<li><span>${esc(x.quem)}</span><div role="img" aria-label="${x.n} abertas, ${x.v} vencidas">${x.v ? `<i class="vv" style="flex:${x.v}"></i>` : ''}${x.n > x.v ? `<i style="flex:${x.n - x.v}"></i>` : ''}<u style="flex:${max - x.n}"></u></div><b>${x.n}</b></li>`).join('')}</ul>${resto ? `<p>Outros: ${resto}</p>` : ''}` : `<p>Nada${dela()} em aberto.</p>`}</section>
      ${v.semana ? `<section><h2>Semana ${D.semanaDe && PS.segunda(D.semanaDe) === PS.somaDias(PS.segunda(hoje()), -7) ? 'passada' : 'de ' + dm(D.semanaDe)}: ${v.semana.ok} de ${v.semana.n} feitos</h2><div class="sm" aria-hidden="true"><i style="flex:${v.semana.ok}"></i>${v.semana.n > v.semana.ok ? `<i class="n" style="flex:${v.semana.n - v.semana.ok}"></i>` : ''}</div>${mot.length ? `<p>Faltou: ${esc(mot.map(([m, n]) => m + ' ' + n).join(', '))}</p>` : ''}</section>` : ''}</aside></div>`;
}
function desenhar() {
  if (!D) return; const hj = hoje(), v = montar(D, hj), tv = TV(), obraQ = '?obra=' + encodeURIComponent(EU.obra.id), P = h => Casca.link('pendencias.html' + obraQ + h), lug = p => p.unidade && p.local_tipo === 'Apartamento' ? Casca.selo(String(p.unidade)) : esc(p.local_tipo === 'Outro' && p.unidade || p.local_tipo || '');
  const li = (x, dir) => `<li><span style="min-width:62px">${lug(x)}</span><span class="corpo"><a href="${P('&p=' + encodeURIComponent(x.id))}">${esc(String(x.descricao || x.tipo || '').split('\n')[0].slice(0, 90))}</a><br><span class="fraco">${esc(quem(x))}</span></span>${dir}</li>`;
  const cx = (t, l) => l.length ? `<section class="secao"><header><h2>${t}</h2></header><ul>${l.slice(0, 8).join('')}</ul>${l.length > 8 ? `<p class="fraco" style="padding-top:8px">E mais ${l.length - 8}.</p>` : ''}</section>` : '';
  document.body.classList.toggle('tv', tv); const semPlano = !D.atv.length;
  $('pagina').innerHTML = `<nav class="abas" aria-label="Vistas"><a href="${P('')}">Lista</a><a href="${P('#pavimentos')}">Por pavimento</a><a href="#" aria-current="true" onclick="return false">Painel da obra</a><a href="${P('#fechadas')}">Fechadas</a></nav>${velho() ? `<p id="velho" class="aviso">Sem atualizar desde ${dm(new Date(EM).toLocaleDateString('sv-SE'))}, ${agora(EM)}.</p>` : ''}${semPlano ? '<p id="velho" class="fraco">Sem planejamento importado: os serviços de cada andar aparecem quando o PDF do médio prazo entrar em Planejamento.</p>' : ''}${quadroHtml(v, tv ? 3 : 0)}
    <div class="mais4">${cx('Andares para reinspecionar', v.reinsp.map(x => `<li><span class="corpo"><b>${esc(x.pav)}</b><br><span class="fraco">Dizem que corrigiram ${x.c} de ${x.n}</span></span><a class="bt" href="${P('&pav=' + encodeURIComponent(x.pav) + '#pavimentos')}">Abrir</a></li>`))}${cx('Vencidas há mais tempo', v.velhas.map(x => li(x.p, `<b class="pare">há ${pl(x.dias, 'dia', 'dias')}</b>`)))}${cx('Voltaram mais de uma vez', v.voltaram.map(x => li(x.p, `<b class="pare">${x.n} vezes</b>`)))}${cx('Travam serviço desta semana', v.travam.map(x => li(x.p, `<b class="pare">${esc(x.s)}</b>`)))}</div>`;
}
/* ---------------- TV ---------------- */
async function acordada() { try { if (TV() && document.visibilityState === 'visible' && navigator.wakeLock && (!trava || trava.released)) trava = await navigator.wakeLock.request('screen'); if (!TV() && trava) { await trava.release(); trava = null; } } catch (e) { console.warn('tela acesa', e.message); } }
const tela = async liga => { try { if (liga && document.documentElement.requestFullscreen) await document.documentElement.requestFullscreen(); else if (!liga && document.fullscreenElement) await document.exitFullscreen(); } catch (e) {} };
const sairTv = () => { tela(false); history.replaceState(null, '', location.pathname + location.search); desenhar(); acordada(); };
async function papel() {
  const f = Casca.folha({ titulo: 'Imprimir o painel', html: '<p>O painel como está agora, com data e hora.</p><div class="pes"><button type="button" class="bt" data-f="A4">A4</button><button type="button" class="bt principal" data-f="A3">A3</button></div>' });
  f.el.querySelectorAll('[data-f]').forEach(b => b.onclick = async () => { f.fechar(true); await Casca.imprimir(`<div style="--up:calc(${b.dataset.f === 'A3' ? 420 : 297}mm/1920)">${quadroHtml(montar(D, hoje()), 4, true)}</div>`, { folha: b.dataset.f, deitada: true, margem: '0', nome: 'Painel ' + EU.obra.nome + ' ' + hoje() }); });
}
(async () => {
  EU = await Casca.pronta;
  Casca.topo({ titulo: 'Pendências', acoes: [{ id: 'tv', texto: 'Abrir na TV', icone: 'telacheia', principal: true, onclick: () => { tela(true); location.hash = '#tv'; } }, { id: 'papel', texto: 'Imprimir', icone: 'imprimir', onclick: papel }] });
  try { const c = JSON.parse(localStorage.getItem('painel_' + EU.obra.id)); if (c && c.D) { D = c.D; EM = c.EM; desenhar(); } } catch (e) {}
  if (!D && !navigator.onLine) $('pagina').innerHTML = '<div class="vazio"><h2>Sem sinal</h2><p>Este aparelho ainda não tem o painel guardado. Ele abre quando o sinal voltar.</p></div>';
  await atualizar(); acordada();
  addEventListener('hashchange', () => { desenhar(); acordada(); }); $('sairTv').onclick = sairTv; addEventListener('keydown', e => { if (e.key === 'Escape' && TV() && !document.querySelector('dialog[open]')) sairTv(); });
  addEventListener('mousemove', () => { document.body.classList.add('mexeu'); clearTimeout(tM); tM = setTimeout(() => document.body.classList.remove('mexeu'), 3000); });
  document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && TV()) sairTv(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { atualizar(); acordada(); } }); addEventListener('online', atualizar);
  setInterval(() => { if (!document.hidden && !document.querySelector('dialog[open]')) atualizar(); }, 60000);
})().catch(e => console.warn(e));
})();
