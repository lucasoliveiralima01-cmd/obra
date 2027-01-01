/* =====================================================================
   Pendências, versão nova: lista por pavimento, prédio, registro rápido, conferência do pavimento,
   reinspeção no mapa do andar e os PDFs de cada responsável.
   Regras, fila sem sinal, ficha, formulário completo e PDFs: ../pendencias-motor.js (o mesmo da clássica).
   ===================================================================== */
(function () {
'use strict';
/* ---------------- palpite do registro rápido ----------------
   Pelo texto escrito e pelo que já foi registrado na obra: tipo, ofício, quem corrige, equipe e prioridade.
   A tela mostra o palpite antes de registrar e a pessoa muda o que quiser. */
const semAc = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const raizes = t => [...new Set(semAc(t).split(/[^a-z0-9]+/).filter(w => w.length > 3).map(w => w.slice(0, 5)))];
// tipos: [{valor, extra}]; ps: pendências; func: {id: funcionário ativo}
function palpite(texto, tipos, ps, func, fixo) {
  const r = Object.assign({ tipo: '', disciplina: '', responsavel: '', equipe: '', prioridade: '' }, fixo), q = raizes(texto);
  const ord = ps.filter(p => p.tipo).sort((a, b) => String(b.criado_em || '').localeCompare(String(a.criado_em || '')));
  if (!r.tipo && q.length) {
    const nota = new Map(tipos.map(t => [t.valor, raizes(t.valor).filter(w => q.includes(w)).length * 3]));
    for (const p of ord) if (p.descricao && nota.has(p.tipo)) { const d = raizes(p.descricao), n = d.filter(w => q.includes(w)).length; if (n) nota.set(p.tipo, Math.max(nota.get(p.tipo), n + n / d.length + (n === q.length ? 1.5 : 0))); }
    const m = [...nota].sort((a, b) => b[1] - a[1])[0]; if (m && m[1] > 0) r.tipo = m[0];
  }
  if (!r.tipo) return r;
  const iguais = ord.filter(p => p.tipo === r.tipo);
  if (!r.disciplina) { r.disciplina = ((tipos.find(t => t.valor === r.tipo) || {}).extra || {}).disciplina || ((iguais.find(p => p.disciplina && p.disciplina !== 'A definir') || {}).disciplina) || ''; }
  const doOficio = Object.values(func).filter(f => (f.cargos || []).includes(r.disciplina));
  if (r.disciplina && !r.responsavel) { const u = ord.find(p => p.disciplina === r.disciplina && p.responsavel && func[p.responsavel] && (func[p.responsavel].cargos || []).includes(r.disciplina)); r.responsavel = u ? u.responsavel : doOficio.length === 1 ? doOficio[0].id : ''; }
  if (r.disciplina && !r.equipe) { const f = func[r.responsavel]; r.equipe = f && f.equipe || (ord.find(p => p.disciplina === r.disciplina && p.equipe && (!f || p.responsavel === f.id)) || {}).equipe || ''; }
  if (!r.prioridade) r.prioridade = (iguais[0] || {}).prioridade || 'media';
  return r;
}
// um arquivo para cada responsável; sem pessoa escolhida, pelo ofício
function porResponsavel(ps) {
  const g = new Map(); for (const p of ps) { const k = p.responsavel_nome || (p.disciplina && p.disciplina !== 'A definir' ? p.disciplina : 'Sem responsável'); if (!g.has(k)) g.set(k, []); g.get(k).push(p); }
  return [...g].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
}
if (typeof module !== 'undefined') { module.exports = { palpite, porResponsavel }; return; }

window.TUTORIAL = [
  { alvo: '[data-acao=rap]', titulo: 'Registro rápido', texto: 'Viu um problema? Tire a foto, diga onde e o quê. Registra uma pendência só e você segue o que estava fazendo.' },
  { alvo: '[data-acao=conf]', titulo: 'Conferir andar', texto: 'Para conferir o andar inteiro, uma pendência depois da outra. O andar e o apartamento ficam marcados.' },
  { alvo: '.abas', titulo: 'Lista, prédio e painel', texto: 'Veja em lista, pelo prédio, ou no painel da obra, que também roda na TV.' },
  { alvo: '.conta', titulo: 'O que olhar primeiro', texto: 'Toque em vencidas ou em para reinspecionar para ver só elas.' },
  { alvo: '[data-ri]', titulo: 'Reinspecionar o andar', texto: 'Abre o andar em quadradinhos. Em cada pendência, o antes e o hoje ficam lado a lado.' }
];

window.PEND_NOVA = function (M) {
  const { $, esc, F, hoje, fmtD } = M, IC = (n, k) => Casca.icone(n, k), dm = s => fmtD(s).slice(0, 5);
  const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'], diaTxt = s => { const [y, m, d] = String(s).split('-').map(Number); return DIAS[new Date(y, m - 1, d).getDay()] + ', ' + dm(s); };
  const pl = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
  let EU = null, MODS = new Map(), VISTA = 'lista', PAV = '', ABERTOS = new Set(), N = 60;
  const VISTAS = { '#rapido': 'registro', '#pavimento': 'registro', '#reinspecao': 'reinsp', '#pavimentos': 'pavs', '#fechadas': 'fechadas' };
  let LISTA_I = null, DEPOIS = null;   // onde a lista está no histórico: terminar um registro volta para ela, sem deixar a tela vazia para trás
  const ir = h => { if (location.hash === h || h === '#' && !location.hash) abrirVista(); else if (h === '#' && LISTA_I != null && LISTA_I < Casca.posicao()) Casca.voltarPara(LISTA_I); else location.hash = h; };
  const FK = () => 'pend_f:' + M.OBRA, guardarF = () => { try { sessionStorage.setItem(FK(), JSON.stringify({ ...F, st: [...F.st] })); } catch (e) {} };
  const obraQ = '?obra=' + encodeURIComponent(M.OBRA || new URLSearchParams(location.search).get('obra') || '');
  const topo = (titulo, sub, voltar, acoes) => Casca.topo({ titulo, sub, voltar, acoes: acoes || [] });
  const paraLista = { texto: 'Pendências', onclick: () => ir('#') };

  /* ---------------- pedaços ---------------- */
  const aptoHtml = p => { const n = p.local_tipo === 'Apartamento' && p.unidade; return n ? Casca.selo(String(n).trim()) : `<span class="lugar">${esc(M.lugarDe(p))}</span>`; };
  const tituloDe = p => { const d = String(p.descricao || '').trim().split('\n')[0]; return d ? d.length > 90 ? d.slice(0, 87) + '…' : d : p.tipo; };
  const aberta = p => M.ANDAMENTO.includes(p.status);   // o mesmo 'aberta' de todas as telas: sem as sugestões e as fechadas
  const quemDe = p => p.responsavel_nome || (p.disciplina && p.disciplina !== M.A_DEFINIR ? p.disciplina : 'Sem responsável');
  function situacao(p) {
    if (p._erro) return ['Não foi enviada', 'pare']; if (p._fila) return ['Aguardando envio', 'atencao'];
    if (p.status === 'avaliacao') return [M.avalia(p) ? 'Para avaliar' : 'Espera ' + (p.seguranca ? 'a Segurança' : 'a Engenharia'), 'atencao'];
    if (p.status === 'fechada') return [p.sem_correcao ? 'Fechada sem correção' : 'Fechada', p.sem_correcao ? '' : 'certo'];
    if (p.status === 'corrigida') return ['Diz que corrigiu', ''];
    const b = (p.bloqueios || [])[0]; if (b) return ['Trava ' + b.servico.toLowerCase() + (p.bloqueios.length > 1 ? ' e mais ' + (p.bloqueios.length - 1) : ''), 'pare'];
    const u = M.ultReinsp(p); if (u && u.para === 'continua') return ['Continua, vista em ' + dm(M.diaLocal(u.em)), 'pare'];
    return [p.status === 'em_correcao' ? 'Em correção' : 'Aberta', ''];
  }
  const prazoHtml = p => p.status === 'fechada' ? '' : M.vencida(p) ? `<b class="pare">Venceu ${dm(p.prazo)}</b>` : p.prazo ? dm(p.prazo) : '<span class="fraco">Sem prazo</span>';
  const capa = p => { const f = (p.fotos || []).find(x => x.tipo === 'antes') || (p.fotos || [])[0], n = (p.fotos || []).length; return `<span class="cap"><span class="foto semfoto ph">${IC('imagem')}</span>${f ? `<img class="foto" alt="" hidden data-foto='${esc(JSON.stringify(f))}'>` : ''}${n > 1 ? `<em aria-label="${n} fotos">${n}</em>` : ''}</span>`; };
  function linha(p, comPav) {
    const [s, k] = situacao(p), lo = [comPav ? p.pavimento : '', p.comodo, p.numero ? 'nº ' + p.numero : 'sem número ainda', M.incompleta(p) && p.status !== 'fechada' ? 'sem descrição' : ''].filter(Boolean).join(', ');
    const pri = p.prioridade === 'critica' ? '<b class="sit pare mini">Crítica</b> ' : p.prioridade === 'alta' ? '<b class="sit atencao mini">Alta</b> ' : '';
    return `<li>${capa(p)}<span class="num">${aptoHtml(p)}</span><div class="corpo"><b class="t"><button type="button" class="abre" data-p="${esc(p.id)}">${esc(tituloDe(p))}</button></b><span class="lo">${pri}${esc(lo)}<span class="so-med" style="display:none">, ${esc(quemDe(p))}</span></span><span class="so-cel">${pri}${esc(lo)}. ${esc(quemDe(p))}${p.prazo && p.status !== 'fechada' ? ', ' + prazoHtml(p).replace('Venceu', 'venceu') : ''}</span></div><span class="q"><span class="et">${esc(quemDe(p))}</span></span><span class="z">${prazoHtml(p)}</span><span class="s"><b class="sit ${k}">${esc(s)}</b></span></li>`;
  }
  const ligarLinhas = r => { r.querySelectorAll('[data-p]').forEach(b => b.onclick = () => M.detalhe(b.dataset.p)); M.pintarFotos(r); };
  // registro começado e não terminado: a tela abre normal e avisa; nada se perde
  function faixaRasc() {
    const r = M.rascVer(); if (!r) return ''; const x = r.x, f = x.f || {}, p = x.id && M.itens().find(q => q.id === x.id), n = (x.fotos || []).length;
    const nome = x.cor ? 'uma correção não enviada' : x.id ? 'uma edição não salva' : 'um registro não terminado', onde = p ? M.rotLocal(p) : [f.unidade || f.local_tipo, f.comodo].filter(Boolean).join(', ');
    return `<div class="aviso faixa" id="rasc"><span class="corpo"><b>Você tem ${nome}.</b> ${esc([onde, String(f.descricao || x.com || '').slice(0, 80), n ? pl(n, 'foto', 'fotos') : ''].filter(Boolean).join('. '))}</span><span class="dois"><button type="button" class="bt" id="rasCont">Continuar</button><button type="button" class="bt perigo" id="rasDesc">Descartar</button></span></div>`;
  }
  const avisos = () => `${faixaRasc()}${faixaReinsp()}
    ${M.DUVIDA.length ? `<div class="aviso">Este aparelho guarda ${new Set(M.DUVIDA.map(o => o.id)).size} registro(s) não enviado(s), sem dizer de quem é ou de qual obra. <button type="button" class="lnk" data-duv>Conferir</button></div>` : ''}
    ${M.DE_OUTROS.length ? `<p class="aviso info">Há registros de ${esc([...new Set(M.DE_OUTROS.map(o => M.nomeDe(o.por)))].join(', '))} neste aparelho. Eles são enviados quando essa pessoa entrar aqui.</p>` : ''}`;
  // só o que é dela: a Segurança vê as de segurança; diga isso onde o número é só dela
  const DELA = () => M.perfil() === 'seguranca' ? ' de segurança' : '';
  // reinspeção começada e não terminada: fica guardada no aparelho e avisa, sem tomar a tela
  function faixaReinsp() {
    const s = M.riLer(); if (!s) return ''; const n = Object.keys(s.feitos || {}).length, r = Object.values(s.rascs || {}).concat(s.rasc || []).some(x => x && (x.res || (x.fotos || []).length));
    if (s.pav ? n >= s.ids.length : !r) return '';
    return `<div class="aviso faixa" id="riFica">${IC('mapa')}<span class="corpo"><b>Reinspeção${s.pav ? ' do ' + esc(s.pav) : ''} não terminada.</b>${s.pav ? ` ${n} de ${s.ids.length} feitas.` : ''}</span><button type="button" class="bt" id="bCont">Continuar</button></div>`;
  }
  const ABAS = () => `<nav class="abas" aria-label="Vistas">${[['#', 'Lista', 'lista'], ['#pavimentos', 'Por pavimento', 'pavs'], [Casca.link('painel.html' + obraQ), 'Painel da obra', ''], ['#fechadas', 'Fechadas', 'fechadas']].map(([h, r, v]) => `<a href="${h}" ${v && v === VISTA ? 'aria-current="true"' : ''}>${r}</a>`).join('')}</nav>`;
  const ligarTopo = () => { const m = $('main'); m.querySelectorAll('[data-duv]').forEach(b => b.onclick = M.formDuvida); if ($('rasCont')) $('rasCont').onclick = () => M.voltarRasc().then(ok => { if (!ok) render(); });
    if ($('rasDesc')) $('rasDesc').onclick = async () => { if (!await Casca.pergunta({ titulo: 'Descartar o que não foi terminado?', texto: 'O texto e as fotos guardados neste aparelho serão apagados.', sim: 'Descartar', nao: 'Voltar', perigo: true })) return; const r = M.rascVer(); if (r) { M.rascLargar(r.k, []); (r.x.fotos || []).forEach(x => M.idbDel('blobs', x.fid).catch(() => {})); if (r.k === 'nova') R = null; } render(); };
    if ($('bCont')) $('bCont').onclick = () => { const s = M.riLer(); if (s) reinspecionar(s.pav, s.pav ? undefined : s.ids[0]); }; };
  function topoLista() {
    topo('Pendências', M.OBRA_NOME, null, [
      M.podeCriar() && { id: 'rap', texto: M.sugere() ? 'Sugerir pendência' : 'Registro rápido', icone: 'camera', principal: true, onclick: () => ir('#rapido') },
      M.podeCriar() && { id: 'conf', texto: 'Conferir andar', icone: 'andar', onclick: () => ir('#pavimento') },
      { id: 'pdf', texto: 'Exportar PDF', icone: 'exportar', onclick: M.formRelatorio },
      M.NV.admin && { texto: 'Listas e regras', icone: 'editar', href: Casca.link('listas.html' + obraQ) }].filter(Boolean));
  }

  /* ---------------- lista ---------------- */
  const deCima = () => M.CFG.pavimentos.slice().reverse();   // andar em lista: sempre de cima para baixo, em todas as telas
  const pavsCom = its => { const tem = new Set(its.map(p => p.pavimento)), cfg = deCima().map(x => x.nome); return cfg.filter(n => tem.has(n)).concat([...tem].filter(n => !cfg.includes(n))); };
  const ultInsp = ps => ps.reduce((m, p) => (p.eventos || []).reduce((n, e) => e.acao === 'reinspecao' && String(e.em) > n ? String(e.em) : n, m), '');
  function render() {
    if (EU) Casca.sinal(); if (!EU || VISTA === 'registro' || VISTA === 'reinsp') { if (VISTA === 'registro') depoisDaJanela(); if (FIM) FIM(); return; }
    const foco = document.activeElement && document.activeElement.id === 'fQ' ? $('fQ').selectionStart : null, rol = scrollY;
    if (VISTA === 'pavs') telaPavs(); else telaLista();
    if (foco != null && $('fQ')) { $('fQ').focus(); $('fQ').setSelectionRange(foco, foco); }
    if (scrollY !== rol) scrollTo(0, rol);
  }
  function telaLista() { if (VISTA === 'lista') guardarF();
    const its = M.itens(), fech = VISTA === 'fechadas', pediuFech = fech || F.st.has('fechada');
    if (pediuFech && !M.FECH_OK && !M.FECH_FALHOU && !M.buscandoFech) M.pedirFech().then(render);
    const st0 = F.st; if (fech) F.st = new Set(['fechada']);
    const vis = M.filtrar(its), dePadrao = o => { const g = { venc: F.venc, segur: F.segur }; Object.assign(F, { venc: false, segur: false }, o); const st = F.st; if (o.st) F.st = o.st; else F.st = new Set(M.ANDAMENTO); const n = M.filtrar(its).length; F.st = st; Object.assign(F, g); return n; };
    const so = [...F.st].join(), corr = so === 'corrigida', aberto = !F.venc && !F.segur && F.st.size === M.ANDAMENTO.length && !F.st.has('fechada');
    const contas = fech ? '' : `<div class="conta" role="group" aria-label="Mostrar">${[['', DELA() ? DELA().trim() + ' abertas' : 'abertas', dePadrao({}), aberto, ''], ['venc', 'vencidas', dePadrao({ venc: true }), F.venc, 'pare'], ['corr', 'para reinspecionar', dePadrao({ st: new Set(['corrigida']) }), corr && !F.venc && !F.segur, ''], ['segur', 'de segurança', dePadrao({ segur: true }), F.segur, ''], ...(its.some(p => p.status === 'avaliacao' && (!F.meu || M.doMeu(p))) || so === 'avaliacao' ? [['aval', its.some(p => p.status === 'avaliacao' && M.avalia(p)) ? 'para avaliar' : 'em avaliação', dePadrao({ st: new Set(['avaliacao']) }), so === 'avaliacao', '']] : [])].map(([k, t, n, on, cor]) => `<button type="button" data-conta="${k}" aria-pressed="${!!on}"><b class="${n && cor}">${n}</b>${t}</button>`).join('')}</div>`;
    F.st = st0;
    const resp = [...new Set(its.map(p => p.responsavel_nome).filter(Boolean))].sort(), outros = M.filtrosAtivos().filter(([k]) => !['resp', 'venc', 'segur'].includes(k) && !(k === 'st' && (corr || fech || so === 'avaliacao'))).length;
    const lin = F.ord === 'pri' && !fech;
    // muitas: mostra aos poucos, para o aparelho simples não travar
    const grupos = lin ? pavsCom(vis).map(n => [n, vis.filter(p => p.pavimento === n)]) : [['', vis]], porVez = F.pav || F.q || grupos.length < 3 ? N : 5;
    $('main').innerHTML = `${avisos()}${ABAS()}
      <div class="filtros">${contas}<label class="entra busca">${IC('buscar')}<input id="fQ" type="search" placeholder="Buscar" aria-label="Buscar por apartamento, número ou problema" value="${esc(F.q)}" style="border:0;background:none;flex:1;min-width:0;outline:0;min-height:40px"></label>
        <select class="entra so-pc" id="fResp" aria-label="Responsável"><option value="">Todos os responsáveis</option>${resp.map(v => `<option ${v === F.resp ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
        <button type="button" class="bt" id="bFil">${IC('filtro')}Mais filtros${outros ? ' (' + outros + ')' : ''}</button></div>
      ${outros || F.resp ? `<p style="padding-top:10px"><button type="button" class="lnk" data-limpar>Limpar os filtros</button></p>` : ''}
      ${pediuFech ? M.avisoFech() : ''}
      ${grupos.map(([n, ps]) => { const todas = n ? its.filter(p => p.pavimento === n && aberta(p)) : [], cor = todas.filter(p => p.status === 'corrigida').length, u = n ? ultInsp(its.filter(p => p.pavimento === n)) : '', tudo = ABERTOS.has(n), mostra = ps.slice(0, tudo ? Math.max(N, porVez) : porVez), rei = todas.some(M.podeReinsp);
        if (!ps.length) return '';
        return `<section class="secao" data-pav="${esc(n)}"><header><h2>${n ? esc(n) : pl(vis.length, 'pendência', 'pendências')}</h2>${n ? `<span class="fraco">${u ? 'Reinspecionado em ' + dm(M.diaLocal(u)) + '. ' : ''}${cor ? todas.length + ' abertas, ' + cor + ' corrigidas segundo os responsáveis.' : pl(ps.length, 'pendência', 'pendências') + '.'}</span>` : ''}
          ${n && todas.length ? `<div class="bts"><button type="button" class="bt so-pc" data-cada="${esc(n)}">PDF de cada responsável</button>${rei ? `<button type="button" class="bt" data-ri="${esc(n)}">${IC('mapa')}Reinspecionar o andar</button>` : ''}</div>` : ''}</header>
          <ul class="lista pd">${mostra.map(p => linha(p, !n)).join('')}</ul>${ps.length > mostra.length ? `<button type="button" class="bt limpo" data-mais="${esc(n)}">Mostrar ${porVez === 5 && !tudo ? 'as outras ' + (ps.length - mostra.length) + ' do andar' : 'mais (' + mostra.length + ' de ' + ps.length + ')'}</button>` : ''}</section>`; }).join('')}
      ${vis.length || (pediuFech && !M.FECH_OK) ? '' : `<div class="vazio"><h3>${its.length || M.nFechadas(its) ? 'Nada com estes filtros' : 'Nenhuma pendência registrada'}</h3><p class="fraco">${its.length || M.nFechadas(its) ? 'Mude ou limpe os filtros.' : M.podeCriar() ? 'Toque em Registro rápido para registrar a primeira.' : 'Quando houver pendências para você, elas aparecem aqui.'}</p>${F.q.trim() && !fech ? '<button type="button" class="bt" id="bNasFech">Procurar também nas fechadas</button>' : ''}</div>`}`;
    const m = $('main'); ligarTopo(); ligarLinhas(m);
    m.querySelectorAll('[data-conta]').forEach(b => b.onclick = () => { const k = b.dataset.conta; F.venc = k === 'venc'; F.segur = k === 'segur'; F.st = new Set(k === 'corr' ? ['corrigida'] : k === 'aval' ? ['avaliacao'] : M.ANDAMENTO); zera(); });
    $('fQ').oninput = e => { F.q = e.target.value; clearTimeout(telaLista.t); telaLista.t = setTimeout(zera, 250); };
    $('fResp').onchange = e => { F.resp = e.target.value; zera(); }; $('bFil').onclick = M.abrirFiltros; 
    m.querySelectorAll('[data-limpar]').forEach(b => b.onclick = () => { Object.assign(F, M.F_PADRAO(), { q: '' }); zera(); });
    m.querySelectorAll('[data-mais]').forEach(b => b.onclick = () => { if (ABERTOS.has(b.dataset.mais) || porVez !== 5) N += 60; ABERTOS.add(b.dataset.mais); render(); });
    m.querySelectorAll('[data-ri]').forEach(b => b.onclick = () => reinspecionar(b.dataset.ri)); m.querySelectorAll('[data-cada]').forEach(b => b.onclick = () => cadaDoAndar(b.dataset.cada));
    if ($('bNasFech')) $('bNasFech').onclick = () => { F.st = new Set(M.ST_ORD); zera(); };
    // fechadas chegam sem foto nem histórico: completa só as que estão na tela
    const ids = new Set([...m.querySelectorAll('[data-p]')].map(b => b.dataset.p)), falta = its.filter(p => p._leve && ids.has(p.id) && !COMPL.has(p.id));
    if (falta.length && navigator.onLine) { falta.forEach(p => COMPL.add(p.id)); M.completar(falta).then(render).catch(e => { console.warn(e); falta.forEach(p => COMPL.delete(p.id)); }); }
  }
  const COMPL = new Set(), zera = () => { N = 60; ABERTOS.clear(); render(); };
  const cadaDoAndar = pav => { const ps = M.itens().filter(p => p.pavimento === pav && ['aberta', 'em_correcao'].includes(p.status) && (!F.meu || M.doMeu(p))); if (!ps.length) return M.toast('Nada em aberto neste andar para mandar corrigir.'); pdfsDeCada(ps, 'aberto', { pav }); };

  /* ---------------- por pavimento: o prédio, o andar e os números ---------------- */
  const aptosDe = pav => ((M.CFG.pavimentos.find(x => x.nome === pav) || {}).unidades || []).map(String);
  // quadradinhos do andar: apartamentos e, com pendência, os outros lugares
  function lugaresDe(pav, ps) { const aps = aptosDe(pav), m = new Map(aps.map(a => ['Apto ' + a, { rot: a, apto: a, ps: [] }])); for (const p of ps) { const k = M.lugarDe(p); if (!m.has(k)) m.set(k, { rot: p.local_tipo === 'Apartamento' && p.unidade ? p.unidade : k, apto: p.local_tipo === 'Apartamento' ? p.unidade : '', ps: [] }); m.get(k).ps.push(p); } return [...m]; }
  const curtoPav = n => { const d = /\d+/.exec(n); return d ? +d[0] + 'º' : n; };
  function telaPavs() {
    const its = M.itens(), ab = its.filter(p => aberta(p) && (!F.meu || M.doMeu(p))), cfg = M.CFG.pavimentos.map(x => x.nome), pavs = cfg.concat([...new Set(ab.map(p => p.pavimento))].filter(n => !cfg.includes(n)));
    if (!pavs.includes(PAV)) PAV = pavs.find(n => ab.some(p => p.pavimento === n)) || pavs[0];
    if (!M.FECH_OK && !M.FECH_FALHOU && !M.buscandoFech) M.pedirFech().then(render);
    const nMax = Math.max(1, ...pavs.map(n => aptosDe(n).length)), ps = ab.filter(p => p.pavimento === PAV), aval = its.filter(p => p.status === 'avaliacao' && (!F.meu || M.doMeu(p))), avA = aval.filter(p => p.pavimento === PAV).length, lug = lugaresDe(PAV, ps), KEY = M.plantaDe(PAV), noPl = ps.filter(p => p.ponto && KEY && p.ponto.pav === KEY), semPl = ps.filter(p => !noPl.includes(p));
    const blq = []; for (const p of ab) for (const b of p.bloqueios || []) blq.push({ p, b }); blq.sort((a, b) => M.vencida(b.p) - M.vencida(a.p) || String(a.b.servico).localeCompare(String(b.b.servico)));
    const volt = ab.map(p => [p, (p.eventos || []).filter(e => e.acao === 'reinspecao' && e.para === 'continua' || e.acao === 'status' && e.para === 'aberta' && ['corrigida', 'fechada'].includes(e.de)).length]).filter(x => x[1] > 1).sort((a, b) => b[1] - a[1]);
    const conta = (arr, k) => { const m = new Map(); for (const p of arr) { if (!m.has(p[k])) m.set(p[k], []); m.get(p[k]).push(p); } return m; };
    const porO = conta(its, 'disciplina'), porP = conta(its, 'pavimento'), n = (a, f) => a.filter(f).length || '', cab = ['Abertas', 'Vencidas', 'Em correção', 'Dizem que corrigiram', 'Para avaliar', 'Fechadas'];
    const tab = (m, ord, t) => `<div class="rolar"><table class="tab"><thead><tr><th>${t}</th>${cab.map(c => `<th class="n">${c}</th>`).join('')}</tr></thead><tbody>${ord.filter(k => m.has(k)).map(k => { const a = m.get(k), v = n(a, M.vencida); return `<tr><td>${esc(k)}</td><td class="n"><b>${n(a, aberta)}</b></td><td class="n">${v ? `<b class="pare">${v}</b>` : ''}</td>${['em_correcao', 'corrigida', 'avaliacao', 'fechada'].map(s => `<td class="n">${n(a, p => p.status === s)}</td>`).join('')}</tr>`; }).join('')}</tbody></table></div>`;
    const NUM = [['', ab.length, DELA() ? DELA().trim() + ' abertas' : 'abertas'], ['venc', ab.filter(M.vencida).length, 'vencidas', 'pare'], ...[['em_correcao', 'em correção'], ['corrigida', 'dizem que corrigiram']].map(([s, t]) => ['st:' + s, ab.filter(p => p.status === s).length, t]), ['st:avaliacao', aval.length, 'para avaliar'], ['st:fechada', M.nFechadas(its), 'fechadas'], ['inc', ab.filter(M.incompleta).length, 'sem descrição'], ['blq', blq.length, 'frentes travadas', 'pare']];
    const vagos = pavs.slice().reverse().filter(nm => nm !== PAV && !aptosDe(nm).length && !ab.some(p => p.pavimento === nm));   // Coroa, Deck…: juntos numa linha
    $('main').innerHTML = `${avisos()}${ABAS()}${M.FECH_OK ? '' : M.avisoFech()}
      <div class="nums caixa">${NUM.filter(([k, v]) => v || !k || k === 'venc').map(([k, v, t, c]) => `<button type="button" data-num="${k}"><b class="${v && c || ''}">${v}</b><span>${t}</span></button>`).join('')}</div>
      <div class="pav2"><section class="secao"><header><h2>O prédio</h2><span class="leg2"><span><i></i>com pendência</span><span><i class="venc"></i>alguma vencida</span></span></header>
        <div class="predio p12" style="--n:${nMax};--rot:${pavs.some(n => curtoPav(n).length > 3) ? 108 : 44}px">${vagos.length > 1 ? `<p class="fraco" style="padding:4px 0 8px">${esc(vagos.map(curtoPav).join(', '))}: sem pendência</p>` : ''}${pavs.slice().reverse().filter(nm => vagos.length < 2 || !vagos.includes(nm)).map(nm => { const aps = aptosDe(nm), do_ = ab.filter(p => p.pavimento === nm); return `<button type="button" data-pav="${esc(nm)}" aria-pressed="${nm === PAV}" aria-label="${esc(nm)}: ${pl(do_.length, 'aberta', 'abertas')}, ${pl(do_.filter(M.vencida).length, 'vencida', 'vencidas')}"><b>${esc(curtoPav(nm))}</b>${aps.map(a => { const q = do_.filter(p => p.local_tipo === 'Apartamento' && String(p.unidade).trim() === a); return `<i class="${!q.length ? 'zero' : q.some(M.vencida) ? 'venc' : ''}" title="${esc(a)}"><small>${esc(a.length > 2 ? a.slice(-2) : a)}</small>${q.length || ''}</i>`; }).join('')}${aps.length ? '' : `<span style="grid-column:2/-1;text-align:left" class="fraco">${do_.length ? pl(do_.length, 'aberta', 'abertas') : 'sem pendência'}</span>`}</button>`; }).join('')}</div></section>
        <section class="secao" data-pav="${esc(PAV)}"><header><h2>${esc(PAV)}</h2><p class="fraco" style="margin:0">${ps.length ? pl(ps.length, 'aberta', 'abertas') + ', ' + pl(ps.filter(M.vencida).length, 'vencida', 'vencidas') + '. ' : 'Nenhuma pendência' + DELA() + ' aberta. '}${avA ? 'Mais ' + pl(avA, 'sugestão', 'sugestões') + ' para avaliar. ' : ''}${(u => u ? 'Reinspecionado em ' + dm(M.diaLocal(u)) + '.' : 'Ainda não foi reinspecionado.')(ultInsp(its.filter(p => p.pavimento === PAV)))}</p></header>
          <div class="acts" style="margin-block:12px">${ps.some(M.podeReinsp) ? `<button type="button" class="bt principal" id="pRi">${IC('mapa')}Reinspecionar o andar</button>` : ''}${ps.length ? '<button type="button" class="bt" id="pCada">PDF de cada responsável</button>' : ''}${M.podeCriar() ? `<button type="button" class="bt" id="pConf">Conferir este andar</button>` : ''}</div>
          ${KEY ? `<div style="margin-bottom:14px">${M.plantaBox(KEY, noPl.map(p => ({ u: p.ponto.u, v: p.ponto.v, cor: M.COR_ST[M.stK(p)], id: p.id, rot: p.numero ? String(p.numero) : '?', tit: tituloDe(p) + ', ' + M.rotLocal(p) })), false)}<p class="legenda">${M.ANDAMENTO.map(s => `<span><i style="background:${M.COR_ST[s]}"></i>${M.ST[s]}</span>`).join('')}</p>${semPl.length ? `<p class="fraco">${pl(semPl.length, 'pendência sem', 'pendências sem')} lugar marcado na planta: veja na lista abaixo.</p>` : ''}</div>` : ''}
          <ul class="lista">${lug.filter(([, l]) => l.ps.length).map(([, l]) => `<li style="align-items:start"><span style="min-width:74px">${aptoHtml(l.ps[0])}</span><div class="corpo">${l.ps.map(p => `<button type="button" class="pdl" data-p="${esc(p.id)}"><b>${esc(tituloDe(p))}</b><span class="et">${esc(quemDe(p))}</span>${prazoHtml(p)}</button>`).join('')}</div></li>`).join('')}</ul></section></div>
      ${blq.length ? `<section class="secao"><header><h2>Travam serviço</h2><span class="fraco">${pl(blq.length, 'frente parada', 'frentes paradas')} por pendência aberta</span></header><ul class="lista">${(ABERTOS.has('blq') ? blq : blq.slice(0, 10)).map(({ p, b }) => `<li><div class="corpo"><b class="t">${esc(b.servico)}</b><span>${esc(b.local || M.rotLocal(p))}. </span><button type="button" class="lnk" data-p="${esc(p.id)}">${esc(tituloDe(p))}</button></div><span>${esc(quemDe(p))}</span><span>${prazoHtml(p)}</span></li>`).join('')}</ul>${blq.length > 10 && !ABERTOS.has('blq') ? `<button type="button" class="bt limpo" id="bBlq">Mostrar as outras ${blq.length - 10}</button>` : ''}</section>` : ''}
      ${volt.length ? `<section class="secao"><header><h2>Voltaram mais de uma vez</h2></header><ul class="lista">${volt.slice(0, 20).map(([p, k]) => `<li><span style="min-width:74px">${aptoHtml(p)}</span><div class="corpo"><button type="button" class="lnk" data-p="${esc(p.id)}">${esc(tituloDe(p))}</button></div><span>${esc(quemDe(p))}</span><b class="pare">${k} vezes</b></li>`).join('')}</ul></section>` : ''}
      <section class="secao"><header><h2>Por pavimento</h2></header>${tab(porP, pavsCom(its), 'Pavimento')}</section>
      <section class="secao"><header><h2>Por ofício</h2></header>${tab(porO, [...porO.keys()].sort(), 'Ofício')}</section>`;
    const m = $('main'); ligarTopo(); ligarLinhas(m); M.pintarPlantas(m);
    m.querySelectorAll('.predio [data-pav]').forEach(b => b.onclick = () => { PAV = b.dataset.pav; render(); if (innerWidth < 1100) m.querySelector('section[data-pav]').scrollIntoView({ behavior: 'smooth' }); });
    m.querySelectorAll('[data-pin]').forEach(x => { x.onclick = () => M.detalhe(x.dataset.pin); x.onkeydown = e => { if (e.key === 'Enter') M.detalhe(x.dataset.pin); }; });
    m.querySelectorAll('[data-num]').forEach(b => b.onclick = () => { const k = b.dataset.num, meu = F.meu; Object.assign(F, M.F_PADRAO(), { q: '', meu }); if (k === 'st:fechada') return ir('#fechadas'); if (k.startsWith('st:')) F.st = new Set([k.slice(3)]); else if (k) F[k] = true; ir('#'); });
    if ($('bBlq')) $('bBlq').onclick = () => { ABERTOS.add('blq'); render(); };
    if ($('pRi')) $('pRi').onclick = () => reinspecionar(PAV); if ($('pCada')) $('pCada').onclick = () => cadaDoAndar(PAV); if ($('pConf')) $('pConf').onclick = () => { gravaConf({ pav: PAV, feitas: [] }); ir('#pavimento'); };
  }

  /* ---------------- registro rápido e conferência do pavimento ----------------
     A mesma tela. Rápido: uma pendência e pronto. Conferência: o andar fica marcado e vem uma atrás da outra. */
  let R = null, FIM = null, APTO = '';   // FIM: tela de encerramento aberta (redesenha quando o que foi registrado volta do banco)
  const CK = () => 'conf:' + M.OBRA + ':' + M.euEmail(), PK = () => 'pend_pav:' + M.OBRA;
  const lerConf = () => { try { const x = JSON.parse(localStorage.getItem(CK()) || 'null'); return x && Date.now() - x.em < 864e5 ? x : null; } catch (e) { return null; } };
  const gravaConf = x => { try { if (x) localStorage.setItem(CK(), JSON.stringify(Object.assign(x, { em: Date.now() }))); else localStorage.removeItem(CK()); } catch (e) {} };
  const vazia = () => ({ pavimento: '', local_tipo: 'Apartamento', unidade: '', comodo: '', tipo: '', disciplina: '', responsavel: '', equipe: '', prioridade: '', descricao: '', causador: '', bloqueios: [], prazo: '', observacoes: '', ponto: null, seg: false });
  const tiposOk = () => { const t = M.LO.ativos(M.L.problema), s = t.filter(x => M.ehSegTipo(x.valor)); return M.perfil() === 'seguranca' && s.length ? s : t; };
  const funcAt = () => Object.fromEntries(M.FUNC.filter(f => f.ativo !== false).map(f => [f.id, f]));
  function novoReg(conf, antes) {
    const f = vazia(), its = M.itens(); let u = null; try { u = localStorage.getItem(PK()); } catch (e) {}
    const minhas = its.filter(M.minha).sort((a, b) => String(b.criado_em).localeCompare(String(a.criado_em)));
    const pavs = M.CFG.pavimentos.map(x => x.nome); f.pavimento = conf ? conf.pav : [u, (minhas[0] || {}).pavimento, pavs.find(n => aptosDe(n).length)].find(n => n && pavs.includes(n)) || pavs[0] || '';
    if (APTO && !conf) { f.pavimento = pavs.find(n => aptosDe(n).includes(APTO)) || f.pavimento; f.unidade = aptosDe(f.pavimento).includes(APTO) ? APTO : ''; APTO = ''; }   // veio da ficha do apartamento
    if (antes) Object.assign(f, { local_tipo: antes.local_tipo, unidade: antes.unidade, comodo: antes.comodo });
    else if (!M.locaisDe(f.pavimento).includes('Apartamento')) f.local_tipo = '';
    R = { conf, f, novas: [], novoId: M.uuid(), manual: false, fixo: {}, muda: false, foto: 0, ant: antes ? R && R.ult : null };
  }
  function registrar(rasc) {
    if (rasc && rasc.rap) { const c = rasc.rap.conf ? lerConf() || { pav: rasc.f.pavimento, feitas: [] } : null; R = { conf: c, f: Object.assign(vazia(), rasc.f), novas: rasc.novas, novoId: rasc.novoId, manual: rasc.prazoManual, fixo: rasc.rap.fixo || {}, muda: !!rasc.rap.muda, foto: 0 }; ir(c ? '#pavimento' : '#rapido'); return; }
    R = null; ir('#rapido');
  }
  const cheio = () => !!R && !!(R.novas.length || R.f.descricao.trim() || !R.conf && R.f.comodo);   // há o que perder
  const guardarR = () => M.rascGravar('nova', cheio() ? { id: null, enc: false, novoId: R.novoId, orig: null, f: R.f, prazoManual: R.manual, fotos: M.rascFotos(R.novas), rap: { conf: !!R.conf, fixo: R.fixo, muda: R.muda } } : null);
  function adivinhar() {
    const f = R.f, g = palpite(f.descricao, tiposOk(), M.itens(), funcAt(), Object.assign({}, R.fixo)); Object.assign(f, g);
    if (f.disciplina === M.A_DEFINIR) f.disciplina = '';
    if (!('seg' in R.fixo)) f.seg = M.perfil() === 'seguranca' || M.ehSegTipo(f.tipo);
    if (!M.funcsDe(f.disciplina).length) f.responsavel = '';
    if (!R.manual) f.prazo = f.prioridade ? M.somaDias(hoje(), +M.prazoDe(f.prioridade)) : '';
  }
  const seg = (nome, vals, at, k, rot) => `<div class="esc" role="group" aria-label="${esc(nome)}">${vals.map(v => `<button type="button" data-k="${k}" data-v="${esc(v)}" aria-pressed="${String(at) === String(v)}">${esc(rot ? rot(v) : v)}</button>`).join('')}</div>`;
  function escolherAndar(titulo, aoEscolher) {
    const ab = M.itens().filter(aberta), j = Casca.folha({ titulo, html: `<div class="aps">${deCima().map(x => `<button type="button" class="larga" data-a="${esc(x.nome)}"><b>${esc(x.nome)}</b><span>${(n => n ? pl(n, 'aberta', 'abertas') : 'sem pendência')(ab.filter(p => p.pavimento === x.nome).length)}</span></button>`).join('')}</div>` });
    j.el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { j.fechar(true); aoEscolher(b.dataset.a); });
  }
  function telaRegistro() { FIM = null;
    const conf = location.hash === '#pavimento';
    if (conf && !lerConf()) { topo('Conferir andar', 'Escolha o andar', paraLista); const ab = M.itens();
      $('main').innerHTML = `<p style="max-width:62ch;margin-bottom:16px">O andar fica marcado e você registra uma pendência depois da outra.</p><div class="aps" style="max-width:900px">${deCima().map(x => { const ps = ab.filter(p => p.pavimento === x.nome), u = ps.reduce((m, p) => String(p.criado_em) > m ? String(p.criado_em) : m, ''); return `<button type="button" class="larga" data-a="${esc(x.nome)}"><b>${esc(x.nome)}</b><span>${u ? 'último registro ' + dm(M.diaLocal(u)) : 'nada registrado'}</span></button>`; }).join('')}</div>`;
      $('main').querySelectorAll('[data-a]').forEach(b => b.onclick = () => { gravaConf({ pav: b.dataset.a, feitas: [] }); R = null; telaRegistro(); }); return; }
    if (!R || !!R.conf !== conf) novoReg(conf ? lerConf() : null);
    if (window.FotoGeo) FotoGeo.preparar();
    desenharR();
  }
  function desenharR() {
    const f = R.f, conf = R.conf, sug = M.sugere(), m = M.modoPend(f, null, false), locais = M.locaisDe(f.pavimento), aps = aptosDe(f.pavimento), ehAp = f.local_tipo === 'Apartamento', fc = R.novas[R.foto] || R.novas[0];
    topo(conf ? 'Conferir o ' + f.pavimento : sug ? 'Sugerir pendência' : 'Registro rápido', conf ? conf.feitas.length ? pl(conf.feitas.length, 'registrada', 'registradas') + ' agora' : 'Nenhuma registrada ainda' : 'Uma pendência só', paraLista);
    const md0 = ehAp && MODS.get(String(f.unidade).trim()), md = md0 && md0.situacao !== 'original' ? md0 : null, ps = ehAp ? M.persDoApto(f.pavimento, f.unidade) : [], jaN = a => conf ? M.itens().filter(p => conf.feitas.includes(p.id) && p.unidade === a).length : 0;
    const oque = m === 'seg' ? '<b>Vai para a Segurança do Trabalho avaliar</b>' : m === 'sugestao' ? '<b>Vai para a Engenharia avaliar</b>' : f.disciplina ? `<b>Vai para ${esc(f.responsavel && f.responsavel !== '*' ? M.nomeDoFunc(f.responsavel) : f.disciplina)}</b>` : '';
    const vai = !f.tipo ? (f.descricao.trim() ? '<b class="atencao">Diga o tipo de problema</b>' : '<span class="fraco">Escreva o que é e o site sugere para quem vai.</span>') : `${oque || '<b class="atencao">Escolha quem corrige</b>'}${f.prazo ? ', prazo ' + diaTxt(f.prazo) : ''}<br><span class="fraco">${esc(f.tipo)}, prioridade ${esc((M.PRI[f.prioridade] || ['a definir'])[0].toLowerCase())}</span>`;
    $('main').innerHTML = `<div class="rg"><div><div class="ft1">${fc ? `<img alt="Foto do problema" src="${fc.url}" data-zoom data-geo='${esc(JSON.stringify(fc.geo || {}))}'><div class="sobre"><label class="bt arq">${IC('camera')}Trocar<input type="file" accept="image/*" capture="environment" data-ft="trocar"></label><button type="button" class="bt" id="rMarca">${IC('editar')}Marcar</button><label class="bt arq">${IC('mais')}Outra<input type="file" accept="image/*" capture="environment" data-ft="mais"></label></div>`
        : `<div class="tirar"><label class="bt principal arq">${IC('camera')}Tirar foto<input type="file" accept="image/*" capture="environment" data-ft="mais"></label><label class="bt arq">${IC('imagem')}Da galeria<input type="file" accept="image/*" multiple data-ft="galeria"></label></div>`}</div>
        ${R.novas.length ? `<div class="minis">${R.novas.length > 1 ? R.novas.map((x, i) => `<button type="button" data-mini="${i}" aria-pressed="${x === fc}" aria-label="Foto ${i + 1}"><img alt="" src="${x.url}"></button>`).join('') : ''}<button type="button" class="bt limpo" style="width:auto;height:auto;overflow:visible" id="rTira">Apagar foto</button></div>` : ''}</div>
      <div><div class="r"><h2>Onde ${conf ? '' : `<button type="button" class="bt limpo" id="rAndar">Outro andar</button>`}</h2>${conf ? '' : `<p style="margin-top:-8px"><b>${esc(f.pavimento)}</b></p>`}
          ${aps.length && locais.includes('Apartamento') ? `<div class="esc seis" role="group" aria-label="Apartamento">${aps.map(a => `<button type="button" data-ap="${esc(a)}" aria-pressed="${ehAp && f.unidade === a}">${esc(a)}${(n => n ? `<em aria-label="${pl(n, 'registrada', 'registradas')}">${n}</em>` : '')(jaN(a))}</button>`).join('')}<button type="button" id="rOutro" aria-pressed="${!ehAp}">Outro lugar</button></div>` : ''}
          ${!ehAp || !aps.length ? seg('Lugar', locais.filter(l => l !== 'Apartamento' || !aps.length), f.local_tipo, 'local_tipo') : ''}
          ${ehAp && !aps.length ? `<label class="campo"><span>Apartamento</span><input class="entra" id="rUn" value="${esc(f.unidade)}"></label>` : ''}
          ${!ehAp && f.local_tipo ? M.opcoesDo(f.local_tipo).length ? seg(f.local_tipo, M.opcoesDo(f.local_tipo), f.unidade, 'unidade') : `<label class="campo"><span>${f.local_tipo === 'Outro' ? 'Qual lugar?' : 'Detalhe (se precisar)'}</span><input class="entra" id="rUn" value="${esc(f.unidade)}" placeholder="Ex.: perto do elevador"></label>` : ''}
          ${ehAp && (f.unidade || !aps.length) ? `<div class="esc mini" role="group" aria-label="Cômodo">${M.comodosDe(f.unidade).map(c => `<button type="button" data-k="comodo" data-v="${esc(c)}" aria-pressed="${f.comodo === c}">${esc(c)}</button>`).join('')}</div>` : ''}</div>
        <div class="r" style="margin-bottom:12px"><h2>O quê ${conf && R.ant ? '<button type="button" class="bt limpo" id="rIgual">Igual à anterior</button>' : ''}</h2><div class="fala"><textarea class="entra" id="rTxt" aria-label="O que está errado" placeholder="Ex.: vazamento na conexão">${esc(f.descricao)}</textarea>${window.SpeechRecognition || window.webkitSpeechRecognition ? `<button type="button" class="bt limpo" id="rFala" aria-pressed="false" aria-label="Falar em vez de digitar">${IC('microfone')}</button>` : ''}</div></div>
        ${md || ps.length ? `<p style="margin-bottom:12px"><span class="modif">${esc(f.unidade)} é modificado</span> ${esc(md && md.servicos.length ? md.servicos.slice(0, 2).map(s => s.texto || s.servico).join('; ') : ps.map(x => x.titulo).join('; '))} <a href="${Casca.link('apartamento.html' + obraQ + '&ap=' + encodeURIComponent(f.unidade))}">Ver</a></p>` : ''}
        ${ehAp && f.unidade && !md && !ps.length && Casca.naoSei() ? `<p class="pare" style="margin-bottom:12px"><b>${esc(Casca.naoSei())}</b></p>` : ''}
        <div class="vai2"><div id="rVai">${vai}</div><button type="button" class="bt limpo" id="rMuda" aria-expanded="${R.muda}">${R.muda ? 'Recolher' : 'Mudar'}</button></div>
        ${R.muda ? mudarHtml(m) : ''}
        <div class="rod fixo"><span class="msg" id="rMsg" role="alert"></span><button type="button" class="bt perigo" id="rDesc">Descartar</button>${conf ? '<button type="button" class="bt" id="rFim">Terminar</button>' : ''}<button type="button" class="bt principal" id="rOk">${m === 'sugestao' ? 'Enviar sugestão' : m === 'seg' ? 'Mandar para a Segurança' : 'Registrar'}</button></div>
        ${conf && conf.feitas.length ? `<section class="secao"><header><h2>Registradas agora</h2></header><ul class="lista">${M.itens().filter(p => conf.feitas.includes(p.id)).reverse().map(p => `<li>${capa(p)}<span>${aptoHtml(p)}</span><div class="corpo"><button type="button" class="lnk" style="text-align:left" data-p="${esc(p.id)}">${esc(tituloDe(p))}</button><br><span class="fraco">${esc([p.comodo, quemDe(p)].filter(Boolean).join(', '))}</span></div></li>`).join('')}</ul></section>` : ''}</div></div>`;
    ligarR();
  }
  const mudarHtml = m => { const f = R.f, fs = M.funcsDe(f.disciplina), sel = (id, rot, at, ops, vazio) => `<label class="campo"><span>${rot}</span><select class="entra" id="${id}"><option value="">${vazio}</option>${ops.map(([v, t]) => `<option value="${esc(v)}" ${v === at ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
    return `<div class="mudar">${sel('mTipo', 'Tipo de problema', f.tipo, tiposOk().map(t => [t.valor, t.valor]), 'Escolha')}
      ${m === 'seg' ? '' : sel('mDisc', 'Ofício de quem corrige', f.disciplina, M.ativos('disciplina').map(v => [v, v]), 'Escolha')}
      ${m || !f.disciplina || !fs.length ? '' : sel('mResp', 'Quem corrige', f.responsavel, fs.map(x => [x.id, x.nome]).concat([['*', 'Todos de ' + f.disciplina]]), 'Escolha')}
      <label class="campo"><span>Prazo</span><input type="date" class="entra" id="mPrazo" value="${esc(f.prazo || '')}"></label>
      <div class="campo"><span>Prioridade</span>${seg('Prioridade', M.PRI_ORD, f.prioridade, 'prioridade', v => M.PRI[v][0])}</div>
      ${m || !f.disciplina || (funcAt()[f.responsavel] || {}).equipe ? '' : `<div class="campo"><span>Equipe</span>${seg('Equipe', ['proprio', 'terceiro'], f.equipe, 'equipe', v => M.EQUIPE[v])}</div>`}
      ${M.registraObra() ? `<label class="chk"><input type="checkbox" id="mSeg" ${f.seg ? 'checked' : ''}> É de segurança do trabalho</label>` : ''}
      <button type="button" class="bt" id="mTudo" title="Planta, serviço travado e observações">Mais campos</button></div>`; };
  const soVai = () => { const t = $('rTxt'), a = t.selectionStart, foco = document.activeElement === t; desenharR(); if (foco) { $('rTxt').focus(); $('rTxt').setSelectionRange(a, a); } };
  function ligarR() {
    const m = $('main'), f = R.f, re = () => { guardarR(); desenharR(); Casca.camadas(); }, q = (id, fn) => { if ($(id)) $(id).onclick = fn; };
    M.pintarFotos(m); m.querySelectorAll('[data-p]').forEach(b => b.onclick = () => M.detalhe(b.dataset.p));
    m.querySelectorAll('[data-ft]').forEach(i => i.onchange = e => { const arq = [...e.target.files], como = i.dataset.ft; if (!arq.length) return; M.toast('Preparando a foto…', 4000);
      const alvo = R; M.preparar((async () => { for (const a of arq) try { const { blob, geo } = await M.fotoNova(a, como === 'galeria' ? 'galeria' : 'camera'), x = { fid: M.uuid(), blob, url: URL.createObjectURL(blob), geo }; await M.idbPut('blobs', x.fid, blob);
          if (como === 'trocar' && alvo.novas[alvo.foto]) { const v = alvo.novas[alvo.foto]; alvo.novas[alvo.foto] = x; URL.revokeObjectURL(v.url); M.idbDel('blobs', v.fid).catch(() => {}); } else { alvo.novas.push(x); alvo.foto = alvo.novas.length - 1; } } catch (x) { console.warn(x); M.toast('Não foi possível ler a foto.'); }
        M.fimPreparo(); if (R === alvo && VISTA === 'registro') { lerTxt(); re(); } })()); });
    q('rMarca', async () => { const x = R.novas[R.foto] || R.novas[0]; lerTxt(); if (await M.editarFoto(x)) { await M.idbPut('blobs', x.fid, x.blob); re(); } });
    q('rTira', async () => { if (!await Casca.pergunta({ titulo: 'Apagar esta foto?', sim: 'Apagar', nao: 'Voltar', perigo: true })) return; lerTxt(); const x = R.novas.splice(R.foto, 1)[0]; R.foto = 0; if (x) { URL.revokeObjectURL(x.url); M.idbDel('blobs', x.fid).catch(() => {}); } re(); });
    m.querySelectorAll('[data-mini]').forEach(b => b.onclick = () => { R.foto = +b.dataset.mini; desenharR(); });
    q('rAndar', () => escolherAndar('Qual andar?', n => { if (n !== f.pavimento) { Object.assign(f, { pavimento: n, unidade: '', comodo: '', ponto: null }); if (!M.locaisDe(n).includes(f.local_tipo)) f.local_tipo = M.locaisDe(n).includes('Apartamento') ? 'Apartamento' : ''; } re(); }));
    m.querySelectorAll('[data-ap]').forEach(b => b.onclick = () => { lerTxt(); f.local_tipo = 'Apartamento'; if (f.unidade !== b.dataset.ap) { f.unidade = b.dataset.ap; if (!M.comodosDe(f.unidade).includes(f.comodo)) f.comodo = ''; } re(); });
    q('rOutro', () => { lerTxt(); if (f.local_tipo === 'Apartamento') Object.assign(f, { local_tipo: '', unidade: '', comodo: '' }); re(); });
    m.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { lerTxt(); const k = b.dataset.k, v = b.dataset.v; if (k === 'local_tipo') { f.unidade = ''; f.comodo = ''; } f[k] = v; if (['prioridade', 'equipe'].includes(k)) { R.fixo[k] = v; adivinhar(); } re(); });
    if ($('rUn')) $('rUn').oninput = e => { f.unidade = e.target.value; guardarR(); };
    const lerTxt = () => { if ($('rTxt')) f.descricao = $('rTxt').value; };
    $('rTxt').oninput = () => { lerTxt(); guardarR(); Casca.camadas(); clearTimeout(ligarR.t); ligarR.t = setTimeout(() => { if (VISTA !== 'registro' || !$('rTxt')) return; const a = JSON.stringify([f.tipo, f.disciplina, f.responsavel, f.prazo]); adivinhar(); if (a !== JSON.stringify([f.tipo, f.disciplina, f.responsavel, f.prazo]) || !f.tipo) { guardarR(); soVai(); } }, 450); };
    q('rFala', () => falar($('rFala'), $('rTxt')));
    q('rIgual', () => { const a = R.ant; Object.assign(f, { descricao: a.descricao, tipo: a.tipo }); R.fixo = Object.assign({}, a.fixo, { tipo: a.tipo, disciplina: a.disciplina, responsavel: a.responsavel, equipe: a.equipe, prioridade: a.prioridade }); adivinhar(); re(); });
    q('rMuda', () => { lerTxt(); adivinhar(); R.muda = !R.muda; re(); });
    const muda = (id, k, apaga) => { if ($(id)) $(id).onchange = e => { lerTxt(); if (e.target.value) R.fixo[k] = e.target.value; else delete R.fixo[k]; (apaga || []).forEach(x => delete R.fixo[x]); Object.assign(f, { [k]: e.target.value }); adivinhar(); re(); }; };
    muda('mTipo', 'tipo', ['disciplina', 'responsavel', 'equipe']); muda('mDisc', 'disciplina', ['responsavel', 'equipe']); muda('mResp', 'responsavel', ['equipe']);
    if ($('mPrazo')) $('mPrazo').onchange = e => { lerTxt(); f.prazo = e.target.value; R.manual = true; re(); };
    if ($('mSeg')) $('mSeg').onchange = e => { lerTxt(); R.fixo.seg = f.seg = e.target.checked; re(); };
    q('mTudo', () => { lerTxt(); adivinhar(); guardarR(); R.completo = true; M.formPend(null, false, { f: R.f, novas: R.novas, novoId: R.novoId, prazoManual: R.manual, orig: null }); });
    q('rFim', async () => { lerTxt(); if ((R.novas.length || f.descricao.trim()) && !await Casca.pergunta({ titulo: 'Terminar a conferência?', texto: 'A pendência que está na tela ainda não foi registrada e será descartada.', sim: 'Terminar', nao: 'Voltar', perigo: true })) return; largarR(); telaFimConf(); });
    q('rDesc', async () => { lerTxt(); if ((R.novas.length || f.descricao.trim()) && !await Casca.pergunta({ titulo: 'Descartar este registro?', texto: 'O texto e as fotos desta tela serão apagados.', sim: 'Descartar', nao: 'Voltar', perigo: true })) return; clearTimeout(ligarR.t); largarR(); const c = R.conf; R = null; if (c) { telaRegistro(); scrollTo(0, 0); } else ir('#'); });
    q('rOk', () => salvarR(lerTxt));
  }
  const largarR = () => { M.rascGravar('nova', null); (R ? R.novas : []).forEach(x => { URL.revokeObjectURL(x.url); M.idbDel('blobs', x.fid).catch(() => {}); }); };
  let fala = null;
  function falar(b, t) {
    if (fala) { fala.stop(); return; }
    const S = window.SpeechRecognition || window.webkitSpeechRecognition, antes = t.value ? t.value.trim() + ' ' : ''; fala = new S(); fala.lang = 'pt-BR'; fala.interimResults = true;
    b.setAttribute('aria-pressed', 'true'); fala.onresult = e => { const x = $('rTxt'); if (!x) return; x.value = antes + [...e.results].map(r => r[0].transcript).join(''); };
    fala.onerror = e => { if (e.error !== 'aborted' && e.error !== 'no-speech') M.toast(e.error === 'not-allowed' ? 'O microfone está bloqueado neste aparelho.' : 'Não deu para ouvir. Digite o texto.'); };
    fala.onend = () => { fala = null; const x = $('rTxt'); if (x) { x.value = x.value.replace(/^./, c => c.toUpperCase()); x.dispatchEvent(new Event('input')); } if ($('rFala')) $('rFala').setAttribute('aria-pressed', 'false'); }; fala.start();
  }
  let salvando = false;
  async function salvarR(lerTxt) {
    if (salvando) return; salvando = true; const alvo = R, diz = (t, c) => { if ($('rMsg')) { $('rMsg').className = 'msg ' + (c || ''); $('rMsg').textContent = t; } };
    try {
      lerTxt(); $('rOk').disabled = true; await M.esperarFotos($('rMsg')); if (R !== alvo) return;
      adivinhar(); const f = R.f, m = M.modoPend(f, null, false), falta = M.faltaPend(f, null, m, R.novas.length).map(x => x === 'foto do antes' ? 'a foto' : x);
      if (!String(f.descricao).trim()) falta.push('dizer o que é');
      if (falta.length) { if (!R.muda && falta.some(x => /tipo|ofício|corrigir|equipe|prioridade|prazo/.test(x))) R.muda = true; if (falta.some(x => /planta|observações|travado/.test(x))) falta.push('(em Mais campos)'); guardarR(); desenharR(); diz('Falta: ' + falta.join(', ') + '.', 'err');
        // leva até o primeiro que falta
        const on = [[/foto/, '.ft1'], [/apartamento|local|lugar|pavimento/, '[aria-label=Apartamento]'], [/cômodo/, '[aria-label="Cômodo"]'], [/dizer o que/, '#rTxt'], [/tipo/, '#mTipo'], [/ofício/, '#mDisc'], [/corrigir|corrige|responsável/, '#mResp'], [/prazo/, '#mPrazo'], [/prioridade/, '[aria-label=Prioridade]'], [/equipe/, '[aria-label=Equipe]']].find(([x, s]) => falta.some(t => x.test(t)) && $('main').querySelector(s));
        if (on) { const e = $('main').querySelector(on[1]), c = e.closest('.campo') || e; c.classList.add('falta1'); c.scrollIntoView({ block: 'center', behavior: 'smooth' }); } return; }
      const row = M.linhaPend(f, null, m, null), fotos = R.novas.map(x => Object.assign({ fid: x.fid, tipo: 'antes' }, M.geoDe(x))); R.novas.forEach(x => M.URLS.set(x.fid, x.url));
      await M.enfileirar({ op: 'criar', k: 'criar:' + R.novoId, id: R.novoId, row, fotos }); M.rascGravar('nova', null);
      concluiu(R.novoId);
    } catch (e) { console.error(e); diz('Não foi possível registrar: ' + PendFila.emPortugues(e) + '. Tente de novo.', 'err'); }
    finally { salvando = false; if ($('rOk')) $('rOk').disabled = false; }
  }
  function concluiu(id) {
    const f = R.f; try { localStorage.setItem(PK(), f.pavimento); } catch (e) {}
    const ult = { descricao: f.descricao, tipo: f.tipo, disciplina: f.disciplina, responsavel: f.responsavel, equipe: f.equipe, prioridade: f.prioridade, fixo: R.fixo };
    if (R.conf) { const c = R.conf; c.feitas.push(id); gravaConf(c); novoReg(c, f); R.ant = ult; desenharR(); scrollTo(0, 0); M.toast('Registrada no ' + (f.unidade || f.local_tipo) + '. ' + pl(c.feitas.length, 'pendência', 'pendências') + ' neste andar.', 3500); }
    else { R = null; const mostra = () => { const p = M.itens().find(x => x.id === id); if (p) { telaPronta(p); FIM = () => { const x = M.itens().find(z => z.id === id); if (x && $('pQuem')) $('pQuem').textContent = quemTxt(x); }; } return !!p; }; if (!mostra()) FIM = mostra; }
  }
  // o formulário completo foi salvo ou fechado: volta para a sequência
  function depoisDaJanela() {
    if (!R || !R.completo || !$('ovl').hidden) return; R.completo = false;
    if (M.itens().some(p => p.id === R.novoId)) return concluiu(R.novoId);
    let tem = null; try { tem = localStorage.getItem(M.rascK('nova')); } catch (e) {} if (!tem) R.novas = [];   // descartou lá: as fotos foram junto
    desenharR();
  }
  // só o que é verdade: na fila ainda não saiu; no banco, só recebe pelo site quem tem acesso
  const entrega = p => p._fila ? navigator.onLine && !PendFila.parada ? 'Enviando para o sistema. Não precisa esperar.' : 'Vai para o sistema quando o sinal voltar.' : 'Está no sistema, com ' + quemDe(p) + '. Quem não usa o site recebe pelo PDF.';
  const quemTxt = p => p.status === 'avaliacao' ? (p.seguranca ? 'A Segurança do Trabalho vai avaliar.' : 'A Engenharia vai avaliar.') : entrega(p) + (p.prazo ? ' Prazo ' + diaTxt(p.prazo) + '.' : '');
  function telaPronta(p) {
    topo('Registro rápido', 'Uma pendência só', paraLista); const sv = M.editor(p) && p.status === 'aberta' && !(p.bloqueios || []).length ? M.LO.ativos(M.L.servico).filter(s => (s.extra || {}).oficio === p.disciplina).map(s => s.valor) : [], lug = p.unidade || M.lugarDe(p);
    const quem = quemTxt(p);
    $('main').innerHTML = `<div class="fim" data-pronta="${esc(p.id)}"><span class="certo">${IC('ok', 'g')}</span><h1 tabindex="-1">${navigator.onLine ? p.status === 'avaliacao' ? 'Enviada' : 'Registrada' : 'Guardada neste aparelho'}</h1><p style="font-size:calc(19px*var(--letra))" id="pQuem" role="status">${esc(quem)}</p>
      <ul class="lista" style="margin-top:22px;border-top:2px solid"><li>${capa(p)}<div class="corpo">${aptoHtml(p)}<b class="t" style="margin-top:6px">${esc(tituloDe(p))}</b><span class="fraco">${esc([p.comodo, p.pavimento].filter(Boolean).join(', '))}</span></div><button type="button" class="bt limpo" data-p="${esc(p.id)}">Abrir</button></li></ul>
      ${sv.length ? `<div id="trava"><p class="aviso" style="margin-top:20px">Esta pendência trava ${sv.length === 1 ? `<b>${esc(sv[0].toLowerCase())}</b>` : 'algum serviço'} no ${esc(lug)}?</p><div class="esc" style="margin-top:12px">${sv.map(s => `<button type="button" data-tv="${esc(s)}">${sv.length === 1 ? 'Trava' : esc(s)}</button>`).join('')}<button type="button" data-tv="">Não trava</button></div></div>` : ''}
      <div class="rod fixo"><button type="button" class="bt" id="rOutra">${IC('camera')}Outra</button><button type="button" class="bt principal" id="rPronto">Pronto</button></div></div>`;
    const m = $('main'); ligarLinhas(m); m.querySelector('h1').focus({ preventScroll: true }); scrollTo(0, 0); $('rOutra').onclick = () => { R = null; telaRegistro(); scrollTo(0, 0); }; $('rPronto').onclick = () => ir('#');
    m.querySelectorAll('[data-tv]').forEach(b => b.onclick = async () => { if (b.dataset.tv) await M.enfileirar({ op: 'editar', id: p.id, campos: { bloqueios: [{ servico: b.dataset.tv, local: p.local_tipo === 'Apartamento' ? 'Apto ' + p.unidade : M.lugarDe(p) }] }, base: { bloqueios: [] } });
      if ($('trava')) $('trava').innerHTML = `<p style="margin-top:20px" class="fraco">${b.dataset.tv ? 'Marcado: trava ' + esc(b.dataset.tv.toLowerCase()) + '. Ao liberar a frente, o site pede uma justificativa.' : 'Certo, não trava nenhum serviço.'}</p>`; });
  }
  function telaFimConf() {
    const c = lerConf(); gravaConf(null); R = null; if (!c || !c.feitas.length) return ir('#'); FIM = () => desenharFim(c); FIM();
  }
  function desenharFim(c) {
    const naFila = M.itens().filter(p => c.feitas.includes(p.id) && p._fila).length, ps = M.itens().filter(p => c.feitas.includes(p.id));
    topo('Conferência do ' + c.pav, 'Terminada', paraLista); const quem = porResponsavel(ps);
    $('main').innerHTML = `<div class="fim" style="max-width:820px"><span class="certo">${IC('ok', 'g')}</span><h1>${pl(c.feitas.length, 'pendência registrada', 'pendências registradas')}</h1><p style="font-size:calc(19px*var(--letra))">Em ${pl(new Set(ps.map(M.lugarDe)).size, 'lugar', 'lugares')} do ${esc(c.pav)}. ${naFila ? pl(naFila, 'ainda está', 'ainda estão') + ' neste aparelho e ' + (naFila === 1 ? 'vai sozinha' : 'vão sozinhas') + ' quando houver sinal.' : 'Já estão no sistema. Quem não usa o site recebe pelo PDF.'}</p>
      <section class="secao"><header><h2>Por responsável</h2></header><ul class="lista">${quem.map(([q, a]) => `<li><div class="corpo"><b class="t">${esc(q)}</b><span class="fraco">${esc([...new Set(a.map(p => p.unidade || M.lugarDe(p)))].join(', '))}</span></div><b>${a.length}</b></li>`).join('')}</ul></section>
      <div class="rod"><button type="button" class="bt principal" id="cCada">PDF de cada responsável</button><button type="button" class="bt" id="cFim">Voltar para a lista</button></div></div>`;
    $('cCada').onclick = () => pdfsDeCada(ps.filter(p => p.status !== 'avaliacao'), 'aberto', { pav: c.pav }); $('cFim').onclick = () => ir('#');
  }

  /* ---------------- reinspeção no mapa do andar ----------------
     O andamento usa a mesma gravação da clássica ('reinsp:<obra>'): dá para trocar de versão no meio.
     feitos {id: resultado} e rascs {id: rascunho com as fotos}; ids em ordem, os feitos primeiro. */
  let S = null, LUG = '', FOTOS = new Map(); const VISTO = new Map();   // VISTO: id -> último registro do histórico quando a pessoa abriu, para saber se outra reinspecionou depois
    // FOTOS: id -> fotos novas ainda não salvas
  async function reinspecionar(pav, id) {
    let ses = M.riLer(); const its = M.itens();
    if (!pav && id) { S = { pav: null, ids: [id], feitos: {}, rascs: ses && ses.rasc && ses.rasc.id === id ? { [id]: ses.rasc } : {} }; }
    else {
      if (ses && ses.pav && ses.pav !== pav && Object.values(ses.rascs || {}).concat(ses.rasc || []).some(r => r && (r.fotos || []).length) && !await Casca.pergunta({ titulo: 'Começar o ' + pav + '?', texto: 'A reinspeção do ' + ses.pav + ' tem fotos ainda não salvas. Elas serão descartadas.', sim: 'Começar', nao: 'Voltar', perigo: true })) return;
      if (ses && ses.pav !== pav) { for (const r of Object.values(ses.rascs || {}).concat(ses.rasc || [])) for (const x of (r && r.fotos) || []) M.idbDel('blobs', x.fid).catch(() => {}); ses = null; }
      const todas = its.filter(p => p.pavimento === pav && M.podeReinsp(p)).sort(M.ordReinsp).map(p => p.id), feitos = Object.assign({}, ses && ses.feitos);
      const ids = [...new Set((ses ? ses.ids.filter(i => feitos[i] || todas.includes(i)) : []).concat(todas))];
      if (!ids.length) return M.toast('Nada para reinspecionar neste andar.');
      S = { pav, ids, feitos, rascs: Object.assign({}, ses && ses.rasc && ses.rasc.id ? { [ses.rasc.id]: ses.rasc } : {}, ses && ses.rascs) };
      for (const k in S.rascs) if (!S.rascs[k]) delete S.rascs[k];
    }
    FOTOS = new Map(); for (const [k, r] of Object.entries(S.rascs)) { const a = []; for (const x of r.fotos || []) { const b = await M.idbGet('blobs', x.fid).catch(() => null); if (b) a.push({ fid: x.fid, blob: b, url: URL.createObjectURL(b), geo: x.geo || null }); } FOTOS.set(k, a); }
    const alvo = id || S.ids.find(i => !S.feitos[i]) || S.ids[0], p0 = its.find(p => p.id === alvo); LUG = p0 ? M.lugarDe(p0) : ''; gravarS();
    if (location.hash === '#reinspecao') { VISTA = 'reinsp'; telaReinsp(); } else location.hash = '#reinspecao';
    scrollTo(0, 0);
  }
  function gravarS() {
    if (!S) return; const f = S.ids.filter(i => S.feitos[i]), n = S.ids.filter(i => !S.feitos[i]); S.ids = f.concat(n);
    for (const i of S.ids) { const r = S.rascs[i]; if (r) r.fotos = (FOTOS.get(i) || []).map(x => ({ fid: x.fid, geo: x.geo })); }
    M.riGravar({ pav: S.pav, ids: S.ids, i: f.length, feitos: S.feitos, rasc: S.rascs[n[0]] || null, rascs: S.rascs });
  }
  const rascDe = id => S.rascs[id] || (S.rascs[id] = { id, visto: VISTO.get(id), res: '', prazo: 'manter', data: '', com: '', fotos: [] });
  function telaReinsp() {
    if (!S) { const ses = M.riLer(); if (!ses) return ir('#'); return void reinspecionar(ses.pav, ses.pav ? undefined : ses.ids[0]); }
    const its = M.itens(), ps = S.ids.map(i => its.find(p => p.id === i)).filter(Boolean), so = !S.pav, lug = so ? [] : lugaresDe(S.pav, ps), feitos = ps.filter(p => S.feitos[p.id]).length;
    if (!so && !lug.some(([k, l]) => k === LUG && l.ps.length)) LUG = (lug.find(([, l]) => l.ps.some(p => !S.feitos[p.id])) || lug.find(([, l]) => l.ps.length) || [''])[0];
    topo(so ? 'Reinspeção' : 'Reinspeção do ' + S.pav, so ? '' : feitos + ' de ' + ps.length + ' feitas', paraLista, []);
    const aqui = so ? ps : ps.filter(p => M.lugarDe(p) === LUG).sort((a, b) => !!S.feitos[a.id] - !!S.feitos[b.id] || M.ordReinsp(a, b)), KEY = S.pav && M.plantaDe(S.pav), pins = KEY ? ps.filter(p => p.ponto && p.ponto.pav === KEY) : [];
    $('main').innerHTML = `<div class="${so ? '' : 'ri2'}">${so ? '' : `<aside><p><b>${feitos} de ${ps.length}</b> reinspecionadas. Toque no apartamento.</p>
        <div class="aps">${lug.map(([k, l]) => { const falta = l.ps.filter(p => !S.feitos[p.id]).length; return `<button type="button" class="${!l.ps.length ? 'nada' : falta ? '' : 'pronto'} ${l.apto ? '' : 'larga'}" data-l="${esc(k)}" aria-pressed="${k === LUG}" ${l.ps.length ? '' : 'disabled'}>${l.apto ? Casca.selo(l.apto).replace(/^<b class="ap ?/, '<b class="') : `<b>${esc(l.rot)}</b>`}<span>${!l.ps.length ? 'nada' : falta ? 'faltam ' + falta : 'feito'}</span></button>`; }).join('')}</div>
        ${pins.length ? `<details class="mais"><summary>Ver na planta</summary>${M.plantaBox(KEY, pins.map(p => ({ u: p.ponto.u, v: p.ponto.v, cor: S.feitos[p.id] ? '#17663a' : '#ad1f17', id: p.id, rot: p.unidade || '', tit: tituloDe(p) })), false)}</details>` : ''}
        <button type="button" class="bt ${feitos === ps.length ? 'principal' : ''}" id="sFim">Terminar</button></aside>`}
      <div>${so ? '' : `<h2 style="margin-bottom:14px">${esc(LUG)}</h2>`}${aqui.map(inspHtml).join('')}</div></div>`;
    const m = $('main'); M.pintarFotos(m); M.pintarPlantas(m); ligarReinsp(m);
  }
  const RES = { resolvida: 'Resolvida', continua: 'Continua', sem_correcao: 'Aceita sem correção' }, ROT = { ...RES, pulada: 'Pulada' };
  function inspHtml(p) {
    if (!VISTO.has(p.id)) VISTO.set(p.id, Math.max(0, ...(p.eventos || []).map(e => +e.id || 0)));
    const feito = S.feitos[p.id], r = S.rascs[p.id] || { res: '', prazo: 'manter', com: '', data: '' }, novas = FOTOS.get(p.id) || [], ur = M.ultReinsp(p), dt = f => f && (f.tirada_em || f.em) ? dm(M.diaLocal(f.tirada_em || f.em)) : '';
    const antes = p.fotos.filter(x => x.tipo === 'antes'), ri = p.fotos.filter(x => x.tipo === 'reinspecao'), dep = p.fotos.filter(x => x.tipo === 'depois'), img = f => `<span class="ph">carregando</span><img data-zoom alt="Foto" data-foto='${esc(JSON.stringify(f))}' hidden>`;
    const outras = antes.slice(1).concat(ri, dep), cab = `<div><h3>${esc(tituloDe(p))}</h3><p>${esc([p.comodo, quemDe(p), p.numero ? 'nº ' + p.numero : ''].filter(Boolean).join(', '))}. ${p.status === 'corrigida' ? 'Diz que corrigiu.' : M.vencida(p) ? '<b class="pare">Venceu ' + dm(p.prazo) + '.</b>' : p.prazo && p.status !== 'fechada' ? 'Prazo ' + dm(p.prazo) + '.' : ''}</p>${ur && !feito ? `<p class="${M.diaLocal(ur.em) === hoje() ? 'atencao' : 'fraco'}">${M.diaLocal(ur.em) === hoje() ? 'Já reinspecionada hoje' : 'Reinspecionada em ' + dm(M.diaLocal(ur.em))}: ${ur.para === 'continua' ? 'continua' : esc(RES[ur.para] || ur.para)}${ur.comentario ? '. ' + esc(ur.comentario) : ''}</p>` : ''}</div>`;
    if (feito) return `<article class="insp" data-i="${esc(p.id)}">${cab}<p><b class="${feito === 'continua' ? 'pare' : feito === 'pulada' ? 'fraco' : 'certo'}">${ROT[feito] || feito}</b>${feito === 'continua' && p.prazo ? ', prazo ' + dm(p.prazo) : ''} ${feito === 'pulada' ? '<button type="button" class="bt" data-vejo>Ver agora</button>' : ''}<button type="button" class="lnk" data-p="${esc(p.id)}">Abrir</button></p></article>`;
    const f1 = novas[0];
    return `<article class="insp" data-i="${esc(p.id)}">${cab}<div class="par"><figure><figcaption>Antes <span class="fraco">${dt(antes[0])}</span></figcaption><div class="q1">${antes[0] ? img(antes[0]) : 'Sem foto do antes'}</div></figure>
      <figure><figcaption>Hoje <span class="fraco">${f1 ? dm(hoje()) : ''}</span></figcaption>${f1 ? `<div class="q1"><img data-zoom alt="Foto de hoje" src="${f1.url}" data-geo='${esc(JSON.stringify(f1.geo || {}))}'><button type="button" class="bt trocar" data-tira="${f1.fid}">Tirar</button></div>` : `<div class="q1 falta"><label class="bt principal arq">${IC('camera')}Foto<input type="file" accept="image/*" capture="environment" data-ft="camera"></label><label class="bt limpo arq">Da galeria<input type="file" accept="image/*" multiple data-ft="galeria"></label></div>`}</figure></div>
      ${outras.length || novas.length ? `<div class="fotos">${outras.map(f => `<span class="ft" style="width:92px;height:76px">${img(f)}<span class="ft-dt">${dt(f)}</span></span>`).join('')}${novas.slice(1).map(x => `<span class="ft" style="width:92px;height:76px"><img data-zoom alt="Foto de hoje" src="${x.url}"><button type="button" data-tira="${x.fid}" aria-label="Tirar esta foto">×</button></span>`).join('')}${novas.length ? `<label class="bt limpo arq">${IC('mais')}Mais uma foto<input type="file" accept="image/*" capture="environment" data-ft="camera"></label><button type="button" class="bt limpo" data-marca>${IC('editar')}Marcar na foto</button>` : ''}</div>` : ''}
      <div class="esc res" role="group" aria-label="Como está hoje">${Object.entries(RES).map(([k, t]) => `<button type="button" data-r="${k}" aria-pressed="${r.res === k}">${t}</button>`).join('')}</div>
      ${r.res === 'continua' ? `<div class="campo"><span>Prazo</span><div class="esc">${[['manter', 'Manter' + (p.prazo ? ' ' + dm(p.prazo) : '')], ['2', '+2 dias'], ['7', '+7 dias'], ['data', 'Outra data']].map(([k, t]) => `<button type="button" data-pz="${k}" aria-pressed="${r.prazo === k}">${t}</button>`).join('')}</div>${r.prazo === 'data' ? `<input type="date" class="entra" data-data value="${esc(r.data)}" min="${hoje()}" style="max-width:220px" aria-label="Data do prazo">` : ''}</div>` : ''}
      ${r.res ? `<label class="campo"><span>${r.res === 'sem_correcao' ? 'Por que fica assim?' : 'Comentário (se precisar)'}</span><input class="entra" data-com value="${esc(r.com)}" placeholder="${r.res === 'continua' ? 'Ex.: fizeram só metade' : r.res === 'sem_correcao' ? 'Ex.: dentro da tolerância' : ''}"></label><div class="rod"><button type="button" class="bt principal" data-ok>Salvar</button><span class="msg" role="alert"></span></div>` : S.pav && !novas.length ? '<button type="button" class="bt limpo" data-pula>Pular esta</button>' : ''}</article>`;
  }
  function ligarReinsp(m) {
    m.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { LUG = b.dataset.l; telaReinsp(); if (innerWidth <= 760) m.querySelector('.ri2>div').scrollIntoView({ behavior: 'smooth' }); });
    m.querySelectorAll('[data-pin]').forEach(x => x.onclick = () => { const p = M.itens().find(q => q.id === x.dataset.pin); if (p) { LUG = M.lugarDe(p); telaReinsp(); } });
    m.querySelectorAll('[data-p]').forEach(b => b.onclick = () => M.detalhe(b.dataset.p));
    if ($('sFim')) $('sFim').onclick = async () => { const n = S.ids.filter(i => !S.feitos[i]).length, fr = S.ids.some(i => !S.feitos[i] && (FOTOS.get(i) || []).length); if (n && !await Casca.pergunta({ titulo: 'Terminar a reinspeção?', texto: (n === 1 ? 'Falta ver 1 pendência.' : 'Faltam ver ' + n + ' pendências.') + (fr ? ' As fotos que você não salvou serão descartadas.' : ''), sim: 'Terminar', nao: 'Voltar', perigo: true })) return; fimReinsp(n); };
    m.querySelectorAll('[data-i]').forEach(el => { const id = el.dataset.i, re = () => { gravarS(); const y = scrollY; telaReinsp(); scrollTo(0, y); };
      el.querySelectorAll('[data-ft]').forEach(i => i.onchange = e => { const arq = [...e.target.files]; if (!arq.length) return; M.toast('Preparando a foto…', 4000); const sessao = S; rascDe(id);
        M.preparar((async () => { for (const a of arq) try { const { blob, geo } = await M.fotoNova(a, i.dataset.ft), x = { fid: M.uuid(), blob, url: URL.createObjectURL(blob), geo }; await M.idbPut('blobs', x.fid, blob); if (!FOTOS.has(id)) FOTOS.set(id, []); FOTOS.get(id).push(x); } catch (x) { console.warn(x); M.toast('Não foi possível ler a foto.'); }
          M.fimPreparo(); if (S === sessao && VISTA === 'reinsp') re(); })()); });
      el.querySelectorAll('[data-tira]').forEach(b => b.onclick = () => { const a = FOTOS.get(id), x = a.splice(a.findIndex(y => y.fid === b.dataset.tira), 1)[0]; URL.revokeObjectURL(x.url); M.idbDel('blobs', x.fid).catch(() => {}); re(); });
      const mk = el.querySelector('[data-marca]'); if (mk) mk.onclick = async () => { const x = FOTOS.get(id)[0]; if (await M.editarFoto(x)) { await M.idbPut('blobs', x.fid, x.blob); re(); } };
      el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { rascDe(id).res = b.dataset.r; re(); }); el.querySelectorAll('[data-pz]').forEach(b => b.onclick = () => { rascDe(id).prazo = b.dataset.pz; re(); });
      const c = el.querySelector('[data-com]'); if (c) c.oninput = () => { rascDe(id).com = c.value; gravarS(); }; const d = el.querySelector('[data-data]'); if (d) d.onchange = () => { rascDe(id).data = d.value; gravarS(); };
      const pu = el.querySelector('[data-pula]'), ve = el.querySelector('[data-vejo]'); if (pu) pu.onclick = () => feita(id, 'pulada'); if (ve) ve.onclick = () => { delete S.feitos[id]; re(); };
      const ok = el.querySelector('button[data-ok]'); if (ok) ok.onclick = () => salvarInsp(id, el, ok); });
  }
  async function salvarInsp(id, el, bt) {
    const msg = el.querySelector('.msg'), erro = t => { msg.className = 'msg err'; msg.textContent = t; bt.disabled = false; }, r = rascDe(id); bt.disabled = true; await M.esperarFotos(msg);
    const novas = FOTOS.get(id) || [], com = String(r.com || '').trim();
    if (!novas.length) return erro(r.res === 'resolvida' ? 'Tire a foto: ela é a prova de que ficou pronto.' : r.res === 'sem_correcao' ? 'Tire a foto de como vai ficar.' : 'Tire a foto de como está hoje.');
    if (r.res === 'sem_correcao' && !com) return erro('Escreva por que fica assim.'); if (r.res === 'continua' && r.prazo === 'data' && !r.data) return erro('Escolha a data do prazo.');
    const prazo = r.res !== 'continua' || r.prazo === 'manter' ? null : r.prazo === 'data' ? r.data : M.somaDias(hoje(), +r.prazo);
    const visto = r.visto ?? VISTO.get(id) ?? 0, outra = navigator.onLine ? await PendFila.comPrazo(PendFila.outraReinsp(id, visto), 6000, 'conferir').catch(() => null) : null;   // sem resposta: o envio confere de novo
    if (outra && !await Casca.pergunta({ titulo: M.nomeDe(outra.por) + ' já marcou ' + (PendFila.RESULTADO[outra.para] || outra.para), texto: 'Foi em ' + M.fmtDH(outra.em) + ', depois que você abriu esta pendência. Gravar "' + RES[r.res] + '" mesmo assim?', sim: 'Gravar a minha', nao: 'Deixar como está' })) {
      for (const x of novas) M.idbDel('blobs', x.fid).catch(() => {}); return feita(id, outra.para === 'fechada' ? 'resolvida' : outra.para); }
    try { for (const x of novas) M.URLS.set(x.fid, x.url);
      await M.enfileirar({ op: 'reinspecao', id, visto, forcar: !!outra, resultado: r.res, comentario: com || null, prazo, fotos: novas.map(x => Object.assign({ fid: x.fid, tipo: r.res === 'resolvida' ? 'depois' : 'reinspecao' }, M.geoDe(x))) }); }
    catch (e) { return erro('Não foi possível salvar: ' + PendFila.emPortugues(e)); }
    feita(id, r.res);
  }
  function feita(id, res) {
    VISTO.delete(id); S.feitos[id] = res; delete S.rascs[id]; FOTOS.delete(id);
    if (!S.pav) { S = null; M.riGravar(null); DEPOIS = () => M.detalhe(id); ir('#'); return M.toast('Reinspeção salva.'); }
    gravarS(); const its = M.itens(), falta = S.ids.filter(i => !S.feitos[i]).map(i => its.find(p => p.id === i)).filter(Boolean);
    M.toast((ROT[res] || '') + '. ' + (falta.length ? pl(falta.length, 'falta', 'faltam') + ' neste andar.' : 'Andar completo.'), 3000);
    if (!falta.length) return fimReinsp(0);
    if (!falta.some(p => M.lugarDe(p) === LUG)) { LUG = M.lugarDe(falta[0]); telaReinsp(); if (innerWidth <= 760) $('main').querySelector('.ri2>div').scrollIntoView(); else scrollTo(0, 0); } else telaReinsp();
  }
  function fimReinsp(nFalta) {
    const ses = S, its = M.itens(), f = ses.feitos, n = k => Object.values(f).filter(x => x === k).length, vistas = its.filter(p => RES[f[p.id]]), faltam = ses.ids.filter(i => !f[i]);
    for (const i of faltam) for (const x of FOTOS.get(i) || []) M.idbDel('blobs', x.fid).catch(() => {}); S = null; FOTOS = new Map(); M.riGravar(null); VISTA = 'reinsp';
    if (!vistas.length) return ir('#');
    topo('Reinspeção do ' + ses.pav, 'Terminada', paraLista); const continuam = its.filter(p => p.pavimento === ses.pav && ['aberta', 'em_correcao'].includes(p.status));
    $('main').innerHTML = `<div class="fim" style="max-width:820px"><span class="certo">${IC('ok', 'g')}</span><h1>${pl(vistas.length, 'pendência reinspecionada', 'pendências reinspecionadas')}</h1>
      <p style="font-size:calc(19px*var(--letra))">${[n('resolvida') && pl(n('resolvida'), 'resolvida', 'resolvidas'), n('continua') && pl(n('continua'), 'continua', 'continuam'), n('sem_correcao') && pl(n('sem_correcao'), 'aceita sem correção', 'aceitas sem correção'), n('pulada') && pl(n('pulada'), 'pulada', 'puladas'), nFalta && pl(nFalta, 'ficou sem ver', 'ficaram sem ver')].filter(Boolean).join(', ')}.</p>
      <section class="secao"><header><h2>O que ainda falta corrigir</h2></header>${continuam.length ? `<ul class="lista">${porResponsavel(continuam).map(([q, a]) => `<li><div class="corpo"><b class="t">${esc(q)}</b><span class="fraco">${esc([...new Set(a.map(p => p.unidade || M.lugarDe(p)))].join(', '))}</span></div><b>${a.length}</b></li>`).join('')}</ul>` : '<p style="padding-top:12px">Nada em aberto neste andar.</p>'}</section>
      <div class="rod"><button type="button" class="bt principal" id="zRi">${IC('exportar')}PDF da reinspeção</button>${continuam.length ? '<button type="button" class="bt" id="zCada">PDF de cada responsável</button>' : ''}<button type="button" class="bt" id="zFim">Voltar para a lista</button></div></div>`;
    $('zRi').onclick = () => pdfReinsp(ses.pav, hoje(), vistas.map(p => p.id)); if ($('zCada')) $('zCada').onclick = () => pdfsDeCada(M.itens().filter(p => p.pavimento === ses.pav && ['aberta', 'em_correcao'].includes(p.status)), 'aberto', { pav: ses.pav }); $('zFim').onclick = () => ir('#'); scrollTo(0, 0);
  }

  /* ---------------- PDFs ---------------- */
  const limpaNome = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[ºª°]/g, '').replace(/[^\w]+/g, '_').replace(/^_|_$/g, '');
  const base = o => Object.assign({ endereco: M.lsLer('pend_end_' + M.OBRA), empresa: M.lsLer('pend_empresa') || 'PAVEI Empreendimentos', logo: M.lsLer('pend_logo'), soArquivo: true }, o);
  const pdfPronto = async () => { if (!window.jspdf) { try { await AppObra.lib('jspdf'); } catch (e) {} } if (!window.jspdf) M.toast('A biblioteca de PDF não carregou. Verifique a conexão.'); return !!window.jspdf; };
  const baixar = x => { const u = URL.createObjectURL(x.blob), a = document.createElement('a'); a.href = u; a.download = x.nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 8000); };
  // gera os arquivos um por um e mostra a lista: baixar, enviar ou baixar todos
  async function gerarArquivos(titulo, pedidos) {
    if (!await pdfPronto()) return; const feitos = [];
    M.openSheet(titulo, `<p id="arqP" role="status"></p><div class="prog"><i id="arqB"></i></div><ul class="lista" id="arqL"></ul>`, `<button type="button" class="btn ghost" id="arqC">Fechar</button><button type="button" class="btn" id="arqT" hidden>Baixar todos</button>`);
    $('arqC').onclick = M.closeSheet; const vivo = () => $('arqL') && !$('ovl').hidden;
    for (let i = 0; i < pedidos.length; i++) { const q = pedidos[i]; if (!vivo()) return; $('arqP').textContent = 'Fazendo ' + (i + 1) + ' de ' + pedidos.length + ': ' + q.quem;
      try { const arr = await M.completar(q.ps), r = await M.gerarRelPadrao(q.modelo, arr, base(q.o), (t, f) => { if ($('arqB')) $('arqB').style.width = Math.round((i + f) / pedidos.length * 100) + '%'; });
        feitos.push(Object.assign(r, { quem: q.quem, n: arr.length })); if (!vivo()) return; const x = r, li = document.createElement('li'), arq = new File([x.blob], x.nome, { type: 'application/pdf' }), pode = navigator.canShare && navigator.canShare({ files: [arq] });
        li.innerHTML = `<div class="corpo"><b class="t">${esc(q.quem)}</b><span class="fraco">${pl(arr.length, 'pendência', 'pendências')}${x.falhas ? ', <b class="pare">' + pl(x.falhas, 'imagem não carregou', 'imagens não carregaram') + '</b>' : ''}</span></div><button type="button" class="bt" data-b>${IC('exportar')}Baixar</button>${pode ? `<button type="button" class="bt" data-e>${IC('enviar')}Enviar</button>` : ''}`;
        li.querySelector('[data-b]').onclick = () => baixar(x); if (pode) li.querySelector('[data-e]').onclick = () => navigator.share({ files: [arq], title: x.nome }).catch(() => {}); $('arqL').appendChild(li);
      } catch (e) { console.error(e); if (vivo()) $('arqL').insertAdjacentHTML('beforeend', `<li><div class="corpo"><b class="t">${esc(q.quem)}</b><span class="pare">Não foi possível gerar: ${esc(PendFila.emPortugues(e))}</span></div></li>`); } }
    if (!vivo()) return; $('arqP').textContent = pl(feitos.length, 'arquivo pronto.', 'arquivos prontos, um para cada.'); $('arqB').style.width = '100%';
    if (feitos.length > 1) { $('arqT').hidden = false; $('arqT').onclick = async () => { for (const x of feitos) { baixar(x); await new Promise(r => setTimeout(r, 400)); } }; }   // espaço entre um e outro: o navegador bloqueia vários de uma vez
  }
  function pdfsDeCada(ps, modelo, o) {
    if (!ps.length) return M.toast('Nada em aberto para mandar corrigir.'); const g = porResponsavel(ps), onde = o.pav ? limpaNome(o.pav) + '_' : '';
    return gerarArquivos('PDF de cada responsável', g.map(([q, a]) => ({ quem: q, ps: a, modelo, o: Object.assign({}, o, { arquivo: 'Pendencias_' + onde + limpaNome(q) + '_' + hoje().replace(/-/g, '') + '.pdf', resumo: [o.pav, q].filter(Boolean).join(', ') }) })));
  }
  async function pdfReinsp(pav, dia, ids) {
    let ps = M.itens().filter(p => ids.includes(p.id)); const tem = new Set(ps.map(p => p.id)); if (ids.some(i => !tem.has(i))) { await M.buscarPor(ids.filter(i => !tem.has(i))).catch(() => {}); ps = M.itens().filter(p => ids.includes(p.id)); }
    ps = await M.completar(ps); const doDia = p => (p.eventos || []).filter(e => e.acao === 'reinspecao' && M.diaLocal(e.em) === dia).sort((a, b) => String(a.em).localeCompare(String(b.em))).pop();
    ps = ps.filter(doDia).sort((a, b) => ({ continua: 0, resolvida: 1 }[doDia(a).para] ?? 2) - ({ continua: 0, resolvida: 1 }[doDia(b).para] ?? 2) || M.ordReinsp(a, b)); if (!ps.length) return M.toast('Não achei a reinspeção desse dia.');
    const n = k => ps.filter(p => doDia(p).para === k).length, quem = [...new Set(ps.map(p => M.nomeDe(doDia(p).por)))].join(', ');
    const reinsp = { titulo: pav, sub: 'Reinspecionado em ' + fmtD(dia) + ' por ' + quem + '.', numeros: [[n('continua'), 'continuam', n('continua') ? 'nao' : ''], [n('resolvida'), 'resolvidas', 'ok'], ...(n('sem_correcao') ? [[n('sem_correcao'), 'aceitas sem correção', '']] : [])],
      linhas: ps.map(p => { const e = doDia(p); return [p.unidade || M.lugarDe(p), tituloDe(p), quemDe(p), e.para === 'continua' ? 'Continua' : e.para === 'resolvida' ? 'Resolvida' : 'Aceita assim', e.para === 'continua' && p.prazo ? dm(p.prazo) : '', e.para === 'continua' ? 'nao' : e.para === 'resolvida' ? 'ok' : '']; }) };
    return gerarArquivos('PDF da reinspeção', [{ quem: pav + ', ' + fmtD(dia), ps, modelo: 'reinspecao', o: { reinsp, arquivo: 'Reinspecao_' + limpaNome(pav) + '_' + dia.replace(/-/g, '') + '.pdf', resumo: pav + ', ' + fmtD(dia) } }]);
  }
  async function escolherReinsp() {
    const g = new Map(), por = (pav, em, id) => { const k = pav + '|' + M.diaLocal(em); if (!g.has(k)) g.set(k, new Set()); g.get(k).add(id); };
    for (const p of M.itens()) for (const e of p.eventos || []) if (e.acao === 'reinspecao') por(p.pavimento, e.em, p.id);
    if (navigator.onLine) try { const r = await M.NV.todas(() => M.sb.from('pendencia_eventos').select('id,em,pendencia,pendencias!inner(obra,pavimento)').eq('acao', 'reinspecao').eq('pendencias.obra', M.OBRA).gte('em', M.somaDias(hoje(), -180)).order('id')); if (r.error) throw r.error; for (const e of r.data) por(e.pendencias.pavimento, e.em, e.pendencia); } catch (e) { console.warn(e); }
    const l = [...g].map(([k, s]) => [...k.split('|'), [...s]]).sort((a, b) => b[1].localeCompare(a[1]) || M.iPav(a[0]) - M.iPav(b[0]));
    M.openSheet('Qual reinspeção?', l.length ? `<ul class="lista">${l.map(([p, d, s], i) => `<li><div class="corpo"><b class="t">${esc(p)}</b><span class="fraco">${diaTxt(d)}, ${pl(s.length, 'pendência', 'pendências')}</span></div><button type="button" class="bt" data-q="${i}">Gerar PDF</button></li>`).join('')}</ul>` : '<p>Nenhuma reinspeção nos últimos 6 meses. Ela aparece aqui depois de Reinspecionar o andar.</p>', '');
    $('ovlB').querySelectorAll('[data-q]').forEach(b => b.onclick = () => { const x = l[+b.dataset.q]; pdfReinsp(x[0], x[1], x[2]); });
  }

  /* ---------------- vistas pelo endereço ---------------- */
  function abrirVista() {
    const v = VISTAS[location.hash] || 'lista'; if (v !== 'registro' && VISTA === 'registro' && R && R.novas.length) guardarR();
    if (v === 'registro' && !M.podeCriar()) return void (location.hash = '#');
    if (v !== VISTA) scrollTo(0, 0); VISTA = v; FIM = null; if (v === 'lista') LISTA_I = Casca.posicao(); if (!$('ovl').hidden && !$('ovl').dataset.form) M.closeSheet();
    if (v === 'registro') { if (R && !R.conf !== (location.hash === '#rapido')) { if (R.novas.length || R.f.descricao) guardarR(); R = null; } if (!R && (M.rascVer() || {}).k === 'nova') M.voltarRasc().then(tem => { if (!tem) telaRegistro(); }); else telaRegistro(); } else if (v === 'reinsp') telaReinsp(); else { topoLista(); render(); }
    if (DEPOIS) { const d = DEPOIS; DEPOIS = null; d(); } Casca.camadas();
  }
  async function pronta() {
    EU = await Casca.pronta || {}; if (location.hash === '#painel') return location.replace(Casca.link('painel.html' + obraQ));
    // o Início manda já filtrado (?ver=) ou com o andar da conferência (?pav=)
    try { const g = JSON.parse(sessionStorage.getItem(FK())); if (g && !location.search.match(/[?&](ver|ap)=/)) Object.assign(F, g, { st: new Set(g.st) }); } catch (e) {}
    const q = new URLSearchParams(location.search), ver = q.get('ver'), pav = q.get('pav'), ap = q.get('ap');
    if (ver === 'vencidas') F.venc = true; if (ver === 'avaliar') F.st = new Set(['avaliacao']); if (ver === 'minhas') F.meu = true;
    if (pav && M.CFG.pavimentos.some(x => x.nome === pav)) { PAV = pav; if (location.hash === '#pavimento' && (lerConf() || {}).pav !== pav) gravaConf({ pav, feitas: [] }); }
    if (pav && M.CFG.pavimentos.some(x => x.nome === pav) && location.hash === '#rapido') { try { localStorage.setItem(PK(), pav); } catch (e) {} }
    if (ap) { if (location.hash === '#rapido') APTO = ap; else F.q = ap; }
    if (ver || pav || ap) { q.delete('ap'); q.delete('ver'); q.delete('pav'); history.replaceState(null, '', location.pathname + '?' + q + location.hash); }
    VISTA = VISTAS[location.hash] || 'lista'; if (VISTA === 'lista') LISTA_I = Casca.posicao(); if (!['registro', 'reinsp'].includes(VISTA)) topoLista();
    if (ver === 'reinspecionar' && PAV) setTimeout(() => reinspecionar(PAV), 0);
    // voltar do celular: registro com algo escrito pergunta antes; o formulário fecha guardando o rascunho
    Casca.camada({ aberta: () => VISTA === 'registro' && cheio(), fechar: async () => { if ($('rTxt')) R.f.descricao = $('rTxt').value; guardarR(); if (await Casca.pergunta({ titulo: 'Sair do registro?', texto: 'O que você preencheu fica guardado para continuar depois.', sim: 'Sair', nao: 'Continuar aqui' })) Casca.voltarTela(() => ir('#')); } });
    Casca.camada({ sobre: true, aberta: () => !!$('ovl').dataset.form, fechar: async () => { if (!$('ovl').dataset.mexeu || await Casca.pergunta({ titulo: 'Sair do formulário?', texto: M.rascVer() ? 'O que você preencheu fica guardado para continuar depois.' : 'O que você preencheu será perdido.', sim: 'Sair', nao: 'Continuar aqui' })) M.closeSheet(); } });
    Casca.modificados(M.OBRA).then(m => { MODS = m || MODS; if (VISTA === 'registro' && R) { if ($('rTxt')) soVai(); } else if (VISTA === 'reinsp' && S) telaReinsp(); else render(); }).catch(e => console.warn(e));
    addEventListener('hashchange', abrirVista); window.itemAberto = () => $('ovl').hidden ? '' : $('ovl').dataset.det || '';
    Casca.guardar(async () => { await M.esperarFotos(); if (R && VISTA === 'registro') { if ($('rTxt')) R.f.descricao = $('rTxt').value; guardarR(); } gravarS(); });
  }
  return { render, registrar, reinspecionar, pronta, escolherReinsp, pdfsDeCada, ocupada: () => VISTA === 'registro' && !!R && !!(R.novas.length || R.f.descricao) || VISTA === 'reinsp' && !!S,
    // chamado no fim da abertura; diz se a tela pedida pelo endereço já é um formulário
    abriu: () => { if (VISTA === 'registro') { if (!M.podeCriar()) { ir('#'); return true; } M.voltarRasc().then(tem => { if (!tem) telaRegistro(); }); return true; } if (VISTA === 'reinsp') { telaReinsp(); return true; } return false; } };
};
})();
