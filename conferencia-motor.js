/* =====================================================================
   Conferência de serviços (FVQ) por voz, sem IA e sem custo
   - O celular lê cada item em voz alta (voz do próprio aparelho) e escuta a
     resposta (reconhecimento de voz do navegador). Tudo também funciona
     tocando nos botões ou digitando.
   - Entende sim/não de vários jeitos, medidas faladas ("noventa e dois",
     "3 milímetros"), várias respostas numa frase ("sim, e o alçapão também"),
     e comandos: pula, volta, repete, não se aplica, quanto falta, pausa,
     "o resto tá tudo ok", encerrar.
   - Não conforme: pergunta o que está errado, abre a câmera ("tira" fotografa)
     e abre a pendência já preenchida.
   Fichas: fvq-modelos.js. Entendedor: fvq-voz.js. Banco: passo 25.
   Um motor só para as duas versões. A nova (novo/conferencia.js) define window.CONF_NOVA(M) e devolve só o
   desenho das telas (HTML com os mesmos ids), o recado e a janela; as regras, a voz e o banco ficam aqui.
   ===================================================================== */
(function () {
'use strict';
const $ = id => document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function toast(t, ms) { if (TELA) return TELA.recado(t, ms); const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, ms || 4000); }
const fmtDH = s => { if (!s) return '—'; const d = new Date(s); return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const V = window.FVQVoz, MODELOS = window.FVQ_MODELOS || [], LO = window.ListasObra;
const fala = V.sorteio();
const num = v => String(Math.round(v * 10) / 10).replace('.', ',');
const PAV_PADRAO = ['Térreo', 'Pavimento 02', 'Pavimento 03', 'Pavimento 04', 'Pavimento 05', 'Pavimento 06', 'Cobertura'].map(n => ({ nome: n, unidades: [] }));
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

let TELA = null;   // só na versão nova
let NV = null, sb = null, OBRA = null, OBRA_NOME = '';
let CFG = { pavimentos: [] }, L = { comodo: [] }, HIST = [];
const edita = () => NV && ['admin', 'engenharia'].includes(NV.perfil);
const SEL = { modelo: MODELOS[0] ? MODELOS[0].id : null, pav: '', un: '', comodo: '' };

const emPt = e => { const t = PendFila.emPortugues(e); return t.charAt(0).toUpperCase() + t.slice(1); };   // nada em inglês na tela

/* ======================= dados ======================= */
const eu = () => String(NV.usuario.email).toLowerCase();
async function carregar() {
  const k = 'conf:' + OBRA + ':' + eu(); let d;
  try { if (!navigator.onLine) throw new Error('Failed to fetch'); d = await PendFila.comPrazo(ler(), 12000, 'network'); PendFila.idbPut('cache', k, d); }
  catch (e) { if (!PendFila.semRede(e)) throw e; d = Object.assign({ copia: true }, await PendFila.idbGet('cache', k)); if (!d.c) throw Object.assign(new Error('Sem sinal, e esta obra ainda não foi aberta em Conferências neste aparelho. Abra uma vez com sinal para poder usar sem ele.'), { dito: true }); }
  L = LO.efetivas(LO.deTabela(d.listas), d.c.listas || null);
  CFG = { pavimentos: (d.c.pavimentos && d.c.pavimentos.length) ? d.c.pavimentos : PAV_PADRAO };
  OBRA_NOME = d.nome; HIST = d.hist; if (!HIST) return;
  // a cópia do aparelho vale mais que a do banco, a não ser que a conferência tenha continuado em outro lugar
  const m = new Map(HIST.map(h => [h.id, h]));
  for (const f of await PendFila.fichas(OBRA)) { const h = m.get(f.id);
    if (f.enviada && h && !d.copia && (h.status === 'concluida' || h.atualizado_em !== f.base)) { await PendFila.soltarFicha(f.id); continue; }
    m.set(f.id, Object.assign({ por: f.por }, h, f.row, { estado: f.estado, aqui: !f.enviada })); }
  HIST = [...m.values()].sort((a, b) => String(b.inicio).localeCompare(String(a.inicio)));
}
async function ler() {
  const [lp, lc, lo, lh, la] = await Promise.all([
    sb.from('pend_listas').select('tipo,valor,ordem,extra').order('ordem'),
    sb.from('pend_config').select('pavimentos,listas').eq('obra', OBRA).maybeSingle(),
    NV.obras.obter(OBRA),
    sb.from('fvq_conferencias').select('*').eq('obra', OBRA).order('inicio', { ascending: false }).limit(40),
    sb.from('fvq_conferencias').select('*').eq('obra', OBRA).eq('status', 'andamento').eq('por', eu()).order('inicio', { ascending: false }).limit(20)
  ]);
  // qualquer falha conta como falta de rede (usa a cópia do aparelho); só a tabela que ainda não existe é o banco por preparar
  for (const r of [lp, lc, lh, la]) if (r.error && !/^(42P01|PGRST205)$/.test(r.error.code || '')) throw new Error('network: ' + r.error.message);
  if (!lo) { const e = new Error('obra não encontrada'); e.naoTem = true; throw e; }
  return { listas: lp.data || [], c: lc.data || {}, nome: lo.nome, hist: lh.error ? null : [...new Map(lh.data.concat(la.data || []).map(h => [h.id, h])).values()] };
}
const comodos = () => LO.ativos(L.comodo || []).map(x => x.valor);

/* ======================= tela inicial ======================= */
function inicio() {
  pararTudo();
  const m = $('main'), pav = CFG.pavimentos.find(p => p.nome === SEL.pav), uns = pav ? (pav.unidades || []) : [];
  m.innerHTML = TELA ? TELA.inicio(pav, uns) : `<nav class="crumbs" aria-label="Caminho"><a href="index.html">Obras</a><span>›</span><a href="index.html?obra=${encodeURIComponent(OBRA)}">${esc(OBRA_NOME)}</a><span>›</span><span>Conferências</span></nav>
    ${porTerminar().length ? `<section class="secao" style="display:grid;gap:8px"><h3 style="margin:0;font:700 1.05rem var(--f-disp)">Conferências por terminar</h3><div class="hist">${porTerminar().slice(0, 5).map(h => { const r = h.resumo || {}; return `<button type="button" class="hi" data-cont="${esc(h.id)}"><span class="h"><b>Continuar: ${esc(h.modelo_nome)}, ${esc([h.pavimento, h.unidade ? 'Apto ' + h.unidade : '', h.comodo].filter(Boolean).join(', '))}</b><span class="muted">${fmtDH(h.inicio)}</span></span><span class="muted">${[r.vz ? r.vz + ' sem resposta' : '', r.foto ? r.foto + ' sem foto' : '', r.dif ? r.dif + ' com resposta diferente em dois aparelhos' : '', h.aqui ? 'guardada neste celular' : ''].filter(Boolean).join(', ')}</span></button>`; }).join('')}</div></section>` : ''}
    ${edita() ? `<section class="secao" style="display:grid;gap:10px"><h3 style="margin:0;font:700 1.05rem var(--f-disp)">Nova conferência</h3>
      <div class="mods">${MODELOS.map(md => `<button type="button" class="mod" data-m="${esc(md.id)}" aria-pressed="${SEL.modelo === md.id}"><b>${esc(md.nome)}</b><small>${md.itens.length} itens · ${esc(md.oficio)}</small></button>`).join('')}</div>
      <div class="cfg"><div class="row">
        <div class="fld"><label for="cPav">Pavimento</label><select id="cPav"><option value="">Escolha…</option>${CFG.pavimentos.map(p => `<option ${p.nome === SEL.pav ? 'selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></div>
        <div class="fld"><label for="cUn">Apartamento</label><select id="cUn"><option value="">Área comum / todo o pavimento</option>${uns.map(u => `<option ${u === SEL.un ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select></div>
        <div class="fld"><label for="cCo">Cômodo (opcional)</label><select id="cCo"><option value="">Todos</option>${comodos().map(x => `<option ${x === SEL.comodo ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></div>
      </div>
      <div class="go"><button class="btn" type="button" id="cVoz">🎙 Começar por voz</button><button class="btn ghost" type="button" id="cTela">Conferir na tela</button></div>
      ${SR ? '' : '<div class="dica">Este navegador não reconhece voz. A conferência funciona tocando nos botões; para falar, use o Chrome no Android ou o Safari no iPhone.</div>'}
      <details class="cfg" id="cVozCfg"><summary style="cursor:pointer;font-weight:700">🔊 Voz do assistente</summary>
        <div class="row" style="margin-top:8px">
          <div class="fld"><label for="vVoz">Voz</label><select id="vVoz"></select></div>
          <div class="fld"><label for="vVel">Velocidade: <span id="vVelT">${String(PREF.vel).replace('.', ',')}×</span></label><input type="range" id="vVel" min="0.9" max="1.7" step="0.05" value="${PREF.vel}"></div>
        </div>
        <label class="chk"><input type="checkbox" id="vBip" ${PREF.bip ? 'checked' : ''}> Confirmar com um bip (mais rápido: não fala “Beleza, próximo”)</label>
        <button class="btn ghost" type="button" id="vTeste">▶ Ouvir esta voz</button>
        <span class="muted">As vozes são as instaladas no celular. No Android dá para baixar outras em Configurações → Idiomas → Saída de texto para fala (Google).</span></details>
      <div class="dica"><b>Dicas para falar:</b> responda do seu jeito (“tá ok”, “tá torto”, “deu 3 milímetros”). Dá para responder vários itens de uma vez (“esperas ok e o alçapão também”) e usar: <i>pula</i>, <i>volta</i>, <i>repete</i>, <i>não se aplica</i>, <i>quanto falta</i>, <i>pausa</i>, <i>o resto tá tudo ok</i>, <i>encerrar</i>. No não conforme, diga o que está errado e <i>tira</i> para fotografar. Com fone com microfone funciona melhor no barulho.</div></div></section>` : ''}
    <section class="secao" style="display:grid;gap:8px"><h3 style="margin:0;font:700 1.05rem var(--f-disp)">Conferências feitas</h3>
      ${HIST === null ? '<div class="dica">Falta preparar o banco para guardar as conferências: rode o <b>banco.sql</b> no Supabase. Dá para testar mesmo assim (as pendências são criadas normalmente).</div>'
        : HIST.length ? `<div class="hist">${HIST.map(h => { const r = h.resumo || {}; return `<button type="button" class="hi" data-h="${esc(h.id)}"><span class="h"><b>${esc(h.modelo_nome)} · ${esc([h.pavimento, h.unidade ? 'Apto ' + h.unidade : '', h.comodo].filter(Boolean).join(' · '))}</b><span class="muted">${fmtDH(h.inicio)}</span></span><span class="muted">${r.ok || 0} conformes · ${r.nc || 0} não conformes · ${r.na || 0} não se aplica${r.vz ? ' · ' + r.vz + ' sem resposta' : ''}${r.foto ? ' · ' + r.foto + ' sem foto' : ''}${r.dif ? ', ' + r.dif + ' com resposta diferente em dois aparelhos' : ''}${h.status === 'andamento' ? ' · em andamento' : ''} · ${esc(nomeDe(h.por))}</span></button>`; }).join('')}</div>`
        : '<p class="muted" style="margin:0">Nenhuma ainda.</p>'}</section>`;
  m.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { SEL.modelo = b.dataset.m; inicio(); });
  if ($('cPav')) $('cPav').onchange = e => { SEL.pav = e.target.value; SEL.un = ''; inicio(); };
  if ($('cUn')) $('cUn').onchange = e => { SEL.un = e.target.value; if (TELA) TELA.escolheu(); };
  if ($('cCo')) $('cCo').onchange = e => { SEL.comodo = e.target.value; };
  const comecar = voz => { if (!SEL.pav) { toast('Escolha o pavimento.'); return; } iniciarConferencia(voz); };
  if ($('cVoz')) $('cVoz').onclick = () => comecar(true);
  ajustesVoz();
  if ($('cTela')) $('cTela').onclick = () => comecar(false);
  m.querySelectorAll('[data-cont]').forEach(b => b.onclick = () => continuar(b.dataset.cont));
  m.querySelectorAll('[data-h]').forEach(b => b.onclick = () => verHist(b.dataset.h));
}
function ajustesVoz() {
  const sel = $('vVoz'); if (!sel) return;
  const encher = () => { const L2 = vozesPt(), at = vozPt();
    sel.innerHTML = L2.length ? L2.map(v => `<option value="${esc(v.voiceURI || v.name)}" ${at && (v.voiceURI || v.name) === (at.voiceURI || at.name) ? 'selected' : ''}>${esc(v.name.replace(/^Google\s*/i, 'Google · '))}${/pt[-_]PT/i.test(v.lang) ? ' (Portugal)' : ''}${v.localService ? '' : ' · online'}</option>`).join('') : '<option>Voz padrão do aparelho</option>'; };
  encher(); if ('speechSynthesis' in window) speechSynthesis.addEventListener('voiceschanged', encher);
  sel.onchange = () => { PREF.voz = sel.value; guardarPref(); testar(); };
  $('vVel').oninput = e => { PREF.vel = +e.target.value; $('vVelT').textContent = String(PREF.vel).replace('.', ',') + '×'; };
  $('vVel').onchange = () => { guardarPref(); testar(); };
  $('vBip').onchange = e => { PREF.bip = e.target.checked; guardarPref(); if (PREF.bip) bip(); };
  const testar = () => { try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance('Os montantes e as guias estão inteiros?'); u.lang = 'pt-BR'; const v = vozPt(); if (v) u.voice = v; u.rate = PREF.vel; speechSynthesis.speak(u); } catch (e) {} };
  $('vTeste').onclick = testar;
}
const nomeDe = e => NV && NV.pessoas ? NV.pessoas.nome(e) : String(e || '').split('@')[0];

/* ======================= a conferência ======================= */
let C = null;          // conferência em andamento
window.paginaOcupada = () => !!C && MODO !== 'fim';
let MODO = 'pergunta'; // pergunta | descricao | foto | confirmaPend | confirmaResto | confirmaEncerrar | medidaExata | foraTol | pausa | fim
let NC = null;         // não conforme em registro: {item, desc, fotos:[{blob,url}], valor}
let ERROS = 0;         // respostas que não entendi seguidas
const VOZ = { falar: true, ouvir: true };
// voz escolhida, velocidade e "confirmar com bip" (ficam neste aparelho)
const PREF = (() => { const d = { voz: '', vel: 1.2, bip: true }; try { return Object.assign(d, JSON.parse(localStorage.getItem('conf_voz') || '{}')); } catch (e) { return d; } })();
const guardarPref = () => { try { localStorage.setItem('conf_voz', JSON.stringify(PREF)); } catch (e) {} };
// bip curto de "anotado" (no lugar de falar "Beleza. Próximo:")
let AUDIO = null;
function bip(tipo) {
  try {
    if (!AUDIO) AUDIO = new (window.AudioContext || window.webkitAudioContext)();
    const t0 = AUDIO.currentTime, g = AUDIO.createGain(); g.connect(AUDIO.destination);
    const notas = tipo === 'nc' ? [523, 392] : [880, 1320];
    notas.forEach((f, i) => { const o = AUDIO.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(g); o.start(t0 + i * 0.09); o.stop(t0 + i * 0.09 + 0.08); });
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.2);
  } catch (e) {}
}

function localTxt(c) {
  const u = c.unidade ? (c.comodo ? 'da ' + c.comodo.toLowerCase() + ' do ' + c.unidade : 'do ' + c.unidade) : (c.comodo ? 'da ' + c.comodo.toLowerCase() + ', ' + c.pavimento : 'do ' + c.pavimento);
  return u;
}
function iniciarConferencia(voz) {
  const md = MODELOS.find(x => x.id === SEL.modelo); if (!md) return;
  C = { id: uuid(), modelo: md, pavimento: SEL.pav, unidade: SEL.un || null, comodo: SEL.comodo || null, res: {}, pulados: [], cursor: 0, inicio: new Date().toISOString(), hist: [] };
  VOZ.falar = voz; VOZ.ouvir = voz && !!SR; MODO = 'pergunta'; NC = null; ERROS = 0;
  telaConversa();
  pedirTelaLigada();
  const intro = md.intro[Math.floor(Math.random() * md.intro.length)].replace('{local}', localTxt(C));
  const h = new Date().getHours(); const saud = h < 12 ? 'Bom dia!' : h < 18 ? 'Boa tarde!' : 'Boa noite!';
  if (PREF.bip) bip();   // libera o som no celular (precisa de um toque, que é o "Começar")
  dizer(saud + ' ' + intro + ' ' + md.itens.length + ' itens.' + (TELA ? TELA.falaModificado() : ''), () => perguntar());
  salvar();
}
const itens = () => C.modelo.itens;
const resp = it => C.res[it.id];
const respondido = it => !!(resp(it) && resp(it).st);
const atual = () => itens()[C.cursor];
function proximo() {
  // próximo sem resposta a partir do cursor; depois os pulados
  const L2 = itens();
  for (let k = C.cursor; k < L2.length; k++) if (!respondido(L2[k]) && !C.pulados.includes(L2[k].id)) return k;
  for (let k = 0; k < L2.length; k++) if (!respondido(L2[k]) && !C.pulados.includes(L2[k].id)) return k;
  return -1;
}
function contagem() { const r = { ok: 0, nc: 0, na: 0, vz: 0 }; itens().forEach(it => { const x = resp(it); r[x && x.st ? x.st : 'vz']++; }); return r; }

// texto da pergunta do item, variando
function perguntaDe(it, outra) {
  const ps = it.perguntas && it.perguntas.length ? it.perguntas : [it.txt + '?'];
  let i = Math.floor(Math.random() * ps.length); if (outra && ps.length > 1 && i === it._ult) i = (i + 1) % ps.length; it._ult = i;
  return ps[i];
}
function perguntar(prefixo) {
  let k = proximo();
  if (k < 0 && C.pulados.length) {   // só sobraram os pulados
    const pend = itens().filter(it => !respondido(it) && C.pulados.includes(it.id));
    C.pulados = [];
    if (pend.length) { dizer((prefixo || '') + 'Ficaram ' + (pend.length === 1 ? 'um item pulado' : pend.length + ' itens pulados') + '. Vamos neles.', () => perguntar()); return; }
    k = proximo();
  }
  if (k < 0) { finalizar(prefixo); return; }
  C.cursor = k; MODO = 'pergunta'; ERROS = 0;
  const it = atual(), c = contagem(), feitos = c.ok + c.nc + c.na, falta = itens().length - feitos;
  let pre = prefixo || '';
  const TRANS = /\s*(Agora: |Próximo: |E |Seguindo: |Vamos lá: )\s*$/;
  const extra = (it.secao && C.modelo.secoes && it.secao !== C.secao) || falta === 1 || (feitos === Math.ceil(itens().length / 2) && !C.disseMetade);
  if (extra) pre = pre.replace(TRANS, ' ');
  if (it.secao && C.modelo.secoes && it.secao !== C.secao) { const ss = C.modelo.secoes[it.secao]; C.secao = it.secao; if (ss && ss.length) pre += ss[Math.floor(Math.random() * ss.length)] + ' '; }
  if (falta === 1) pre += fala('ultimo');
  else if (feitos === Math.ceil(itens().length / 2) && !C.disseMetade) { C.disseMetade = true; pre += fala('metade'); }
  if (pre && !/[:.!?] ?$/.test(pre)) pre += ' ';
  let q = perguntaDe(it);
  if (PREF.bip && VOZ.falar) {   // "Beleza. Próximo:" vira um bip; o que informa (etapa, pulado, pendência…) continua falado
    const curto = new RegExp('^\\s*(' + V.FALAS.ok.concat(V.FALAS.transicao.filter(Boolean)).map(x => x.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\s*', 'g');
    let ant; do { ant = pre; pre = pre.replace(curto, ''); } while (pre !== ant);
    if (prefixo && pre.length < prefixo.length) bip();
  }
  if (/(^|\s)E\s*$/.test(pre)) q = q.charAt(0).toLowerCase() + q.slice(1);
  dizer(pre + q, ouvir);
}

/* ---------- entender a resposta ---------- */
function processar(txt, origem) {
  txt = String(txt || '').trim(); if (!txt || !C || MODO === 'fim') return;
  VEZ++; pararOuvir();
  balao('u', txt);
  const e = V.entender(txt, { it: atual(), itens: itens() });
  if (!['pergunta', 'medidaExata', 'confirmaResto'].includes(MODO)) e.pol = e.livre;   // "sim, pode abrir": a lista fechada é só para marcar conforme
  // comandos que valem em qualquer momento
  if (MODO === 'pausa') { if (e.cmds.includes('continuar') || e.pol === 'sim') { dizer(fala('voltei'), () => repetirAtual()); } else ouvir(); return; }
  if (e.cmds.includes('encerrar') && MODO !== 'confirmaEncerrar') { const c = contagem(); C.antes = MODO; MODO = 'confirmaEncerrar'; dizer('Quer encerrar agora?' + (c.vz ? ' ' + (c.vz === 1 ? 'Um item fica' : c.vz + ' itens ficam') + ' sem resposta.' : '') + (NC && NC.fotos.length ? ' A pendência com a foto fica aberta.' : ''), ouvir); return; }
  if (e.cmds.includes('pausa') && MODO !== 'descricao') { MODO = 'pausa'; dizer(fala('pausa'), ouvir); return; }
  if (e.cmds.includes('status') && MODO !== 'descricao') { const c = contagem(); dizer('Já foram ' + (c.ok + c.nc + c.na) + ' de ' + itens().length + '. ' + c.ok + ' conforme' + (c.ok === 1 ? '' : 's') + (c.nc ? ', ' + c.nc + ' não conforme' + (c.nc > 1 ? 's' : '') : '') + '.', () => repetirAtual()); return; }
  if (e.cmds.includes('repetir') && !['descricao'].includes(MODO)) { repetirAtual(true); return; }
  if (e.cmds.includes('voltar') && ['pergunta', 'medidaExata'].includes(MODO)) { voltar(); return; }
  if (['pergunta', 'medidaExata'].includes(MODO) && e.conflito && !e.cmds.some(k => ['na', 'pular', 'camera', 'foto'].includes(k))) { dizer('Você disse que está bom, mas citou um problema. Diga só "conforme" ou "não conforme".', ouvir); return; }
  ({ pergunta: emPergunta, medidaExata: emMedidaExata, foraTol: emForaTol, descricao: emDescricao, foto: emFoto, confirmaPend: emConfirmaPend, confirmaResto: emConfirmaResto, confirmaEncerrar: emConfirmaEncerrar }[MODO] || emPergunta)(e, txt);
}
function repetirAtual(outra) {
  if (MODO === 'foraTol') { dizer(NC.desc + '. Marco como não conforme?', ouvir); return; }
  if (MODO === 'pausa') MODO = 'pergunta';
  const it = atual();
  if (MODO === 'pergunta' || !it) { if (!it) { perguntar(); return; } dizer(perguntaDe(it, outra), ouvir); }
  else if (MODO === 'descricao') dizer(fala('oQueErrado'), ouvir);
  else if (MODO === 'foto') dizer('Diga "tira" para fotografar, ou "pronto".', ouvir);
  else if (MODO === 'confirmaPend') perguntarPendencia();
  else if (MODO === 'medidaExata') dizer(fala('pedeNumero'), ouvir);
  else dizer(perguntaDe(it, outra), ouvir);
}
function voltar() {
  // volta ao último item respondido (desfaz a resposta)
  const L2 = C.hist.slice(); const ult = L2.pop();
  if (!ult) { dizer('Ainda não tem nada pra voltar.', ouvir); return; }
  C.hist = L2; ((C.res[ult] || {}).fotos || []).forEach(f => PendFila.idbDel('blobs', f.fid)); delete C.res[ult]; C.cursor = itens().findIndex(x => x.id === ult); MODO = 'pergunta'; desenharAtual();
  dizer('Ok, voltando. ' + perguntaDe(atual(), true), ouvir);
}
function marcar(it, st, extra) {
  C.res[it.id] = Object.assign({ st, em: new Date().toISOString() }, extra || {});
  C.pulados = C.pulados.filter(x => x !== it.id);
  C.hist = C.hist.filter(x => x !== it.id).concat(it.id);
  desenharAtual();
}
function naoEntendi() {
  ERROS++;
  if (ERROS >= 3) { ERROS = 0; dizer('Tá difícil de ouvir aqui. Pode tocar nos botões da tela, ou tentar de novo.', ouvir); return; }
  dizer(MODO === 'pergunta' && atual().tipo === 'medida' ? 'Não peguei a medida. ' + fala('pedeNumero') : fala('naoEntendi'), ouvir);
}

// resposta ao item atual (e a outros citados na mesma frase)
function emPergunta(e, txt) {
  const it = atual();
  if (e.cmds.includes('na')) { marcar(it, 'na'); perguntar(fala('na') + ' '); return; }
  if (e.cmds.includes('pular')) { C.pulados.push(it.id); C.cursor = Math.min(C.cursor + 1, itens().length); perguntar(fala('pulei') + ' '); return; }
  if (e.cmds.includes('semfoto') && !e.pol) { repetirAtual(); return; }   // era da foto anterior, dito tarde
  if (e.cmds.includes('restotudo') && e.pol !== 'nao') { pedirResto(it, e); return; }
  if ((e.cmds.includes('camera') || e.cmds.includes('foto')) && e.pol !== 'sim') { iniciarNC(it, ''); return; }
  // outros itens citados (respondidos junto, ou "vamos pro nível")
  const extras = []; let doAtual = null;
  for (const p of V.pedacos(txt)) {
    const ep = V.entender(p, { it, itens: itens() });
    const doItem = V.itensCitados(p, [it]).length > 0;
    const cit = doItem ? [] : V.itensCitados(p, itens()).filter(x => x !== it);
    if (!cit.length) { if (ep.pol || ep.num) doAtual = doAtual || ep; continue; }
    for (const x of cit) {
      if (respondido(x)) continue;
      const pol = e.pol === 'sim' && (ep.pol || /\btambem\b/.test(p)) ? ep.pol || 'sim' : null;   // a frase inteira tem de ser clara, não só o pedaço
      if (x.tipo === 'medida' && ep.num && !ep.num.vago) { const v = V.converte(ep.num.valor, ep.num.unidade || x.unidade, x.unidade); if (dentro(x, v)) { marcar(x, 'ok', { valor: v }); extras.push(x.txt.split(/[(,]/)[0].trim() + ' ' + num(v) + ' ' + x.unidade); } }
      else if (x.tipo !== 'medida' && pol === 'sim') { marcar(x, 'ok'); extras.push(x.txt.split(/[(,]/)[0].trim()); }
    }
  }
  const resto = extras.length ? ' ' + (extras.length === 1 ? 'Também marquei: ' : 'Também marquei: ') + extras.join(', ') + '.' : '';
  // "sim, tá espirrando água": o pedaço diz sim, a frase inteira não. Vale a frase
  const e2 = doAtual && (doAtual.pol !== 'sim' || e.pol === 'sim') ? doAtual : e;
  // só citou outro item, sem responder: pula para ele
  if (!e2.pol && !e2.num && !extras.length) {
    const cit = V.itensCitados(txt, itens()).filter(x => x !== it && !respondido(x));
    if (cit.length) { C.cursor = itens().indexOf(cit[0]); dizer('Ok, vamos ' + (cit[0].txt.split(/[(,]/)[0].trim().toLowerCase().startsWith('a') ? 'à ' : 'ao ') + cit[0].txt.split(/[(,]/)[0].trim().toLowerCase() + '. ' + perguntaDe(cit[0]), ouvir); return; }
    if (extras.length === 0) { naoEntendi(); return; }
  }
  if (it.tipo === 'medida') {
    if (e2.num) { tratarMedida(it, e2.num, resto, e.sobra); return; }
    if (e2.pol === 'nao') { iniciarNC(it, txt, resto); return; }
    if (e2.pol === 'sim' && it.aceitaSim) { marcar(it, 'ok', { semMedida: true }); perguntar(fala('ok') + resto + ' ' + fala('transicao')); return; }
    if (e2.pol === 'sim' || extras.length) { MODO = 'medidaExata'; dizer((resto ? resto.trim() + ' ' : '') + (e2.pol === 'sim' ? 'Beleza, mas preciso do número. ' : '') + fala('pedeNumero'), ouvir); return; }
    naoEntendi(); return;
  }
  if (e2.pol === 'sim') { marcar(it, 'ok'); perguntar(fala('ok') + resto + ' ' + fala('transicao')); return; }
  if (e2.pol === 'nao') { iniciarNC(it, txt, resto); return; }
  if (extras.length) { dizer(resto.trim() + ' E ' + perguntaDe(it, true).replace(/^[A-Z]/, c => c.toLowerCase()), ouvir); return; }
  naoEntendi();
}
const dentro = (it, v) => (it.min == null || v >= it.min - 1e-9) && (it.max == null || v <= it.max + 1e-9);
const limitesTxt = it => it.min != null && it.max != null ? 'entre ' + num(it.min) + ' e ' + num(it.max) + ' ' + it.unidade : it.max != null ? 'máximo ' + num(it.max) + ' ' + it.unidade : 'mínimo ' + num(it.min) + ' ' + it.unidade;
function tratarMedida(it, n, resto, sobra) {
  if (n.vago) { MODO = 'medidaExata'; dizer((resto || '').trim() + ' ' + (n.valor ? 'Uns ' + num(n.valor) + '? ' : '') + fala('pedeNumero'), ouvir); return; }
  let v = V.converte(n.valor, n.unidade || it.unidade, it.unidade);
  // "noventa" para uma medida em cm com limite de 90: ok; "900" mm digitado em cm etc. ficam como estão
  if (dentro(it, v) && sobra) { MODO = 'medidaExata'; dizer((resto || '').trim() + ' ' + num(v) + '? Diga só o número, para eu ter certeza.', ouvir); return; }
  if (dentro(it, v)) { marcar(it, 'ok', { valor: v }); perguntar(fala('okMedida', { v: num(v) + ' ' + nomeUn(it.unidade) }) + (resto || '') + ' ' + fala('transicao')); return; }
  NC = { item: it, valor: v, desc: it.txt.split('(')[0].trim() + ': ' + num(v) + ' ' + it.unidade + ' (' + limitesTxt(it) + ')', fotos: [] };
  MODO = 'foraTol'; dizer((resto || '').trim() + ' Deu ' + num(v) + ' ' + nomeUn(it.unidade) + ', fora do limite: ' + limitesTxt(it).replace(/ mm\b/, ' milímetros').replace(/ cm\b/, ' centímetros') + '. Marco como não conforme?', ouvir);
}
const nomeUn = u => ({ mm: 'milímetros', cm: 'centímetros', m: 'metros' }[u] || u);
function emMedidaExata(e, txt) {
  const it = atual();
  if (e.num) { tratarMedida(it, Object.assign({}, e.num, { vago: false }), '', e.sobra); return; }
  if (e.cmds.includes('na')) { marcar(it, 'na'); perguntar(fala('na') + ' '); return; }
  if (e.cmds.includes('pular')) { C.pulados.push(it.id); perguntar(fala('pulei') + ' '); return; }
  if (e.pol === 'nao') { iniciarNC(it, txt); return; }
  naoEntendi();
}
function emForaTol(e, txt) {
  if (e.pol === 'sim') { abrirFoto(NC.desc); return; }
  if (e.num) { MODO = 'pergunta'; tratarMedida(atual(), e.num, '', e.sobra); return; }
  if (e.pol === 'nao') { MODO = 'medidaExata'; dizer('Ok. Então qual é a medida certa?', ouvir); return; }
  naoEntendi();
}
function pedirResto(it, e) {
  const falta = itens().filter(x => !respondido(x));
  const precisa = x => x.critico || (x.tipo === 'medida' && !x.aceitaSim);
  const crit = falta.filter(precisa), simples = falta.filter(x => !precisa(x));
  if (!simples.length) { dizer('Os que faltam precisam de resposta um por um, porque são críticos ou têm medida. ' + perguntaDe(it), ouvir); return; }
  C.resto = simples.map(x => x.id); MODO = 'confirmaResto';
  dizer('Marco ' + (simples.length === 1 ? 'o item que falta' : 'os ' + simples.length + ' itens simples que faltam') + ' como conforme?' + (crit.length ? ' ' + (crit.length === 1 ? 'Um item crítico eu ainda vou perguntar.' : crit.length + ' itens críticos eu ainda vou perguntar.') : ''), ouvir);
}
function emConfirmaResto(e) {
  if (e.pol === 'sim') { (C.resto || []).forEach(id => { const it = itens().find(x => x.id === id); if (it && !respondido(it)) marcar(it, 'ok', { lote: true }); }); perguntar('Marquei. '); return; }
  if (e.pol === 'nao') { perguntar('Ok, vamos um por um. '); return; }
  naoEntendi();
}
async function emConfirmaEncerrar(e) {
  if (e.pol === 'sim') { if (NC && NC.indo) return; if (C.antes === 'foraTol' && NC) marcarNC(); if (NC && NC.fotos.length) await pendenciaNaFila(NC, { desc: NC.desc, valor: NC.valor }); NC = null; finalizar(''); return; }
  if (e.pol === 'nao' || e.cmds.includes('continuar')) { MODO = C.antes; dizer(fala('voltei'), () => repetirAtual()); return; }
  naoEntendi();
}

/* ---------- não conforme: descrição, foto e pendência ---------- */
const PALAVRAS_SO_NAO = /^(nao|nao conforme|nao esta conforme|nao ta|negativo|tem problema|nao confere|errado|ta errado|nao esta|reprovado)$/;
function descricaoDe(txt) {
  let t = String(txt || '').trim();
  const n = V.norm(t);
  if (!n || PALAVRAS_SO_NAO.test(n.replace(/[.,]/g, '').trim())) return '';
  // o "não" só sai quando é a resposta ("não, tá torto"); em "não fecha a porta" ele faz parte do problema
  t = t.replace(/^\s*(n[aã]o( est[aá]| t[aá])? conforme\b|negativo\b|n[aã]o(?=\s*[,.:;-]|\s+n[aã]o\s|\s+((t[aá]|est[aá]|ficou|tem)\s+)?(uma?\s+)?(tort|errad|quebrad|solt|trinc|rachad|manchad|empenad|amassad|desnivelad|desalinhad|faltando|falta\s|danificad|suj|frou|ruim)))[\s,.:;-]*/i, '').replace(/\b(abre|abrir) a c[aâ]mera\b.*$/i, '').trim();
  return t.split(/\s+/).length >= 2 ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}
// fica guardado assim que a pessoa diz que não está certo; a foto e a pendência vêm depois
const marcarNC = () => marcar(NC.item, 'nc', { desc: NC.desc, valor: NC.valor, semFoto: true });
function iniciarNC(it, txt, resto) {
  NC = { item: it, desc: descricaoDe(txt), fotos: [] }; marcarNC();
  if (!NC.desc) { MODO = 'descricao'; dizer(((resto || '') + ' ' + fala('nc') + ' ' + fala('oQueErrado')).trim(), ouvir); return; }
  abrirFoto(((resto || '') + ' ' + fala('nc')).trim());
}
function emDescricao(e, txt) {
  if (NC.reDesc && e.cmds.includes('pular')) { NC.reDesc = false; perguntarPendencia(); return; }
  if (e.cmds.includes('pular') || (e.pol === 'sim' && V.norm(txt).split(' ').length <= 2)) { if (!NC.desc) { delete C.res[NC.item.id]; C.hist = C.hist.filter(x => x !== NC.item.id); C.pulados.push(NC.item.id); } NC = null; MODO = 'pergunta'; perguntar('Ok, deixei sem marcar. '); return; }
  // o "x" segura o "não" do começo ("não fecha a porta") e sai depois
  const d = (descricaoDe('x ' + txt) || 'x ' + txt).slice(2); NC.desc = d.charAt(0).toUpperCase() + d.slice(1);
  if (!NC.fotos.length) marcarNC();
  if (NC.reDesc) { NC.reDesc = false; perguntarPendencia(); return; }
  abrirFoto('Anotado.');
}
async function abrirFoto(pre) {
  MODO = 'foto'; if (!NC.fotos.length) marcarNC(); else desenharAtual();
  const ok = await ligarCamera();
  dizer(pre + ' ' + (ok ? 'Câmera aberta. Diga "tira" para fotografar, ou "depois".' : 'Não consegui abrir a câmera. Toque em "Tirar foto" ou "Galeria", ou diga "depois".'), ouvir);
}
function emFoto(e) {
  if (e.cmds.includes('foto')) { tirarFoto(); return; }
  if (!NC.fotos.length && (e.cmds.includes('semfoto') || e.pol || e.cmds.includes('pular') || e.cmds.includes('continuar') || /\b(depois|pronto|chega)\b/.test(e.t))) { desligarCamera(); NC = null; perguntar('Guardei como não conforme, faltando a foto. No final eu cobro. '); return; }
  if (e.cmds.includes('semfoto') || e.pol === 'sim' || e.cmds.includes('continuar') || /\b(pronto|so isso|chega|ja foi|tirei)\b/.test(e.t)) { desligarCamera(); perguntarPendencia(); return; }
  if (e.pol === 'nao') { desligarCamera(); perguntarPendencia(); return; }
  dizer('Diga "tira" para fotografar, ou "pronto".', ouvir);
}
// foto da câmera do celular ou da galeria, para quando a câmera não abre dentro da página
const ESCOLHE = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/*', id: 'fFoto', hidden: true });
document.body.append(ESCOLHE);
function escolherFoto(camera) { if (camera) ESCOLHE.setAttribute('capture', 'environment'); else ESCOLHE.removeAttribute('capture'); ESCOLHE.value = ''; ESCOLHE.click(); }
ESCOLHE.onchange = async () => {
  const arq = ESCOLHE.files[0], nc = NC; if (!arq || !nc) return; let blob = null, geo = null;
  try { ({ blob, geo } = await FotoGeo.processar(arq, { origem: ESCOLHE.hasAttribute('capture') ? 'camera' : 'galeria', avisar: t => TELA ? nc.semLocal = true : toast(t, 7000) })); } catch (e) { console.warn('foto-geo', e); }
  await entrouFoto(nc, blob || arq, geo);
};
async function entrouFoto(nc, blob, geo) {
  const fid = uuid(); await PendFila.idbPut('blobs', fid, blob); if (NC !== nc) return;
  nc.fotos.push({ fid, blob, url: URL.createObjectURL(blob), geo }); if (MODO !== 'foto') { salvar(); return; } desenharAtual();
  dizer(nc.fotos.length === 1 ? 'Foto tirada. Mais uma, ou pronto?' : 'Mais uma tirada. Mais alguma, ou pronto?', ouvir);
}
async function tirarFoto(toque) {
  const nc = NC;
  const v = document.querySelector('.cam video');
  if (!v || !v.videoWidth) { if (toque) escolherFoto(true); else dizer('A câmera ainda não está pronta. Toque em "Tirar foto".', ouvir); return; }
  // com data, hora e localização (marca na foto e no arquivo); se falhar, a foto entra sem elas
  let blob = null, geo = null;
  if (window.FotoGeo) { try { const quando = new Date(); const cv0 = document.createElement('canvas'); cv0.width = v.videoWidth; cv0.height = v.videoHeight; cv0.getContext('2d').drawImage(v, 0, 0);
    ({ blob, geo } = await FotoGeo.processar(null, { origem: 'camera', imagem: cv0, quando, qualidade: 0.82, avisar: t => TELA ? nc.semLocal = true : toast(t, 7000) })); cv0.width = cv0.height = 0; } catch (e) { console.warn('foto-geo', e); } }
  if (!blob) { const k = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight)); const cv = document.createElement('canvas');
    cv.width = Math.round(v.videoWidth * k); cv.height = Math.round(v.videoHeight * k); cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
    blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.82)); }
  await entrouFoto(nc, blob, geo);
}
function perguntarPendencia() {
  MODO = 'confirmaPend'; desenharAtual();
  const loc = [C.unidade ? 'apartamento ' + C.unidade : C.pavimento, comodoDe(NC.desc) || C.comodo].filter(Boolean).join(', ');
  dizer('Abro a pendência: ' + NC.desc + ', no ' + loc + ', para ' + C.modelo.oficio.toLowerCase() + '?' + ' Diga sim, "só anota", ou "muda a descrição".', ouvir);
}
function emConfirmaPend(e, txt) {
  const t = e.t;
  if (/\b(muda|mudar|corrige|corrigir|troca|trocar|altera|outra descricao|descricao)\b/.test(t)) { MODO = 'descricao'; NC.reDesc = true; dizer('Ok, me diz a descrição de novo.', ouvir); return; }
  if (/\b(so anota|apenas anota|so marca|sem pendencia|nao precisa)\b/.test(t) || e.pol === 'nao') { fecharNC(false); return; }
  if (e.pol === 'sim') { fecharNC(true); return; }
  naoEntendi();
}
const comodoDe = d => { const n = V.norm(d); return comodos().find(c => n.includes(V.norm(c))) || null; };
async function pendenciaNaFila(nc, x) { nc.indo = true; nc.pid = nc.pid || uuid(); await salvando; await criarPendencia(nc.item, nc); NC = null; if (C) marcar(nc.item, 'nc', Object.assign(x, { pend: nc.pid, naFila: true })); }
async function fecharNC(abrir) {
  const nc = NC, it = nc.item, x = { desc: nc.desc, valor: nc.valor }, nfotos = nc.fotos.length; if (nc.indo) return;
  // sem pendência, a foto fica na própria ficha: o arquivo já está no aparelho e sobe junto com ela (enviarFichas)
  if (!abrir) { NC = null; if (nfotos) x.fotos = nc.fotos.map(f => Object.assign({ fid: f.fid, caminho: 'obras/' + OBRA + '/conferencias/' + C.id + '/' + f.fid + '.jpg' }, f.geo || {})); marcar(it, 'nc', x); perguntar('Fica só anotado na ficha' + (nfotos ? ', com a foto. ' : '. ') + fala('transicao')); return; }
  // primeiro a pendência entra na fila, depois o item muda: se a página cair no meio, nada se perde nem repete (nc.pid)
  dizer('Registrando a pendência…'); await pendenciaNaFila(nc, x); if (!C) return; const r = C.res[it.id];
  await Promise.race([PendFila.enviar(), new Promise(ok => setTimeout(ok, 20000))]); await conferirFila(); if (!C) return; desenharAtual();   // sinal fraco: a conversa segue e o envio continua
  perguntar((r.naFila ? (r.pendErro ? 'O banco não aceitou a pendência (' + r.pendErro + '). Ela ficou guardada neste celular. ' : 'Sem sinal agora. A pendência ficou guardada neste celular e vai sozinha quando o sinal voltar. ')
    : 'Pendência ' + (r.pnum ? 'número ' + r.pnum + ' ' : '') + 'registrada' + (nfotos ? ' com ' + (nfotos === 1 ? 'a foto' : nfotos + ' fotos') : '') + '. ') + fala('transicao'));
}
// entra na mesma fila de Pendências: a pendência e as fotos ficam no aparelho até chegarem, mesmo saindo desta página
async function criarPendencia(it, nc) {
  const id = nc.pid, fotos = nc.fotos.map(f => Object.assign({ fid: f.fid, tipo: 'antes' }, f.geo || {}));
  await PendFila.enfileirar(OBRA, { op: 'criar', k: 'criar:' + id, id, fotos,
    row: { pavimento: C.pavimento, local_tipo: C.unidade ? 'Apartamento' : 'Outro', unidade: C.unidade, comodo: C.unidade ? (comodoDe(nc.desc) || C.comodo) : null,
      tipo: C.modelo.tipo, disciplina: C.modelo.oficio, prioridade: 'media', seguranca: false, bloqueios: [],
      descricao: it.txt + ': ' + nc.desc, observacoes: 'Registrada na conferência por voz (' + C.modelo.nome + ').' } });
}
// as que já chegaram ganham o número; as outras continuam na fila
async function conferirFila() {
  const c = C; if (!c) return; const espera = new Map((await PendFila.minhas()).map(o => [o.id, o])); let mudou = false;
  for (const it of itens()) { const x = c.res[it.id]; if (!x || !x.naFila) continue; const o = espera.get(x.pend);
    if (o) { x.pendErro = o.erro ? emPt(o.erro) : ''; continue; }
    mudou = true; delete x.naFila; delete x.pendErro; const { data } = await sb.from('pendencias').select('numero').eq('id', x.pend).maybeSingle(); if (data) x.pnum = data.numero; }
  if (mudou && C === c) salvar(MODO === 'fim');
}
document.addEventListener('pend-fila', async () => { if (C && MODO === 'fim') { await conferirFila(); if (C && MODO === 'fim') resumo(); } });

/* ---------- fim ---------- */
function finalizar(pre) {
  MODO = 'fim'; pararOuvir(); desligarCamera(); const ff = semFoto().length;
  C.fim = new Date().toISOString(); salvar(true);
  const c = contagem(), np = itens().filter(it => resp(it) && resp(it).pend).length;
  dizer((pre || '') + 'Fechou! ' + c.ok + ' conforme' + (c.ok === 1 ? '' : 's') + (c.nc ? ', ' + c.nc + ' não conforme' + (c.nc > 1 ? 's' : '') : '') + (c.na ? ', ' + c.na + ' não se aplica' : '') + (c.vz ? ' e ' + c.vz + ' sem resposta' : '') + '.' + (np ? ' ' + (np === 1 ? 'Uma pendência aberta.' : np + ' pendências abertas.') : '') + (ff ? ' Falta a foto de ' + (ff === 1 ? 'um item' : ff + ' itens') + '. Coloque agora, ou depois em Conferências por terminar.' : ' Bom trabalho.'));
  liberarTela();
  resumo();
}
function resumo() {
  const c = contagem();
  $('main').innerHTML = TELA ? TELA.resumo(c) : `<nav class="crumbs"><a href="index.html">Obras</a><span>›</span><a href="index.html?obra=${encodeURIComponent(OBRA)}">${esc(OBRA_NOME)}</a><span>›</span><a href="#" id="voltaIni">Conferências</a><span>›</span><span>Resumo</span></nav>
    <div class="barra"><div class="t"><b>${esc(C.modelo.nome)} · ${esc([C.pavimento, C.unidade ? 'Apto ' + C.unidade : '', C.comodo].filter(Boolean).join(' · '))}</b><span class="muted">${fmtDH(C.inicio)}</span></div>${barraProg()}
      <span class="muted">${c.ok} conforme${c.ok === 1 ? '' : 's'} · ${c.nc} não conforme${c.nc === 1 ? '' : 's'} · ${c.na} não se aplica${c.vz ? ' · ' + c.vz + ' sem resposta' : ''}</span></div>
    <div class="res">${itens().map(itemRes).join('')}</div>
    ${itens().some(it => resp(it) && resp(it).naFila) ? '<p class="muted" style="margin:0">Há pendência guardada neste celular. Ela vai sozinha quando o sinal voltar, mesmo com esta página fechada, na próxima vez que o site for aberto.</p><button class="btn" type="button" id="rePend">Enviar agora</button>' : ''}
    <div class="go"><button class="btn" type="button" id="nova">Nova conferência</button>${itens().some(it => !respondido(it)) && edita() ? '<button class="btn ghost" type="button" id="cont">Responder os que faltam</button>' : ''}</div>`;
  verFotos($('main')); $('main').querySelectorAll('[data-foto]').forEach(b => b.onclick = () => colocarFoto(b.dataset.foto));
  if ($('voltaIni')) $('voltaIni').onclick = ev => { ev.preventDefault(); recarregarInicio(); };
  $('nova').onclick = () => recarregarInicio();
  if ($('cont')) $('cont').onclick = () => { MODO = 'pergunta'; C.fim = null; telaConversa(); perguntar('Vamos nos que faltam. '); };
  if ($('rePend')) $('rePend').onclick = async () => { $('rePend').disabled = true; await PendFila.enviar(); if ($('rePend')) $('rePend').disabled = false; };
}
function itemRes(it) {
  const x = resp(it) || {}; const st = x.st || 'vz'; const ic = { ok: '✓', nc: '✗', na: '—', vz: '?' }[st];
  return `<div class="ri ${st}"><span class="ic">${ic}</span><span>${it.id.includes('.') ? '<b>' + esc(it.id) + '</b> ' : ''}${esc(it.txt)}</span>
    <small>${st === 'ok' ? (x.valor != null ? num(x.valor) + ' ' + it.unidade + ' · ' : '') + (x.lote ? 'conforme (no “resto tudo ok”)' : x.semMedida ? 'conforme, dentro da tolerância' : 'conforme') : st === 'na' ? 'não se aplica' : st === 'nc' ? esc(x.desc || 'não conforme') + (x.semFoto ? ' <b style="color:var(--bad)">Falta a foto.</b> <button class="btn" type="button" data-foto="' + esc(it.id) + '">Colocar foto</button>' : x.pnum ? ' · <a href="pendencias.html?obra=' + encodeURIComponent(OBRA) + '">pendência #' + x.pnum + '</a>' : x.naFila ? ' · <b style="color:var(--bad)">pendência ainda não enviada' + (x.pendErro ? ': ' + esc(x.pendErro) : '') + '</b>' : x.pend ? ' · pendência aberta' : ' · só anotado' + fotosHtml(x)) + difHtml(x) : 'sem resposta'}</small></div>`;
}
// fotos do que ficou só anotado: deste aparelho, se ainda não subiram, ou do sistema
const difHtml = x => x.dif ? `<br><b style="color:var(--${TELA ? 'pare' : 'bad'})">Em outro aparelho este item foi marcado ${x.dif.st === 'ok' ? 'conforme' : 'não se aplica'}. Ficou não conforme: confira de novo.</b>` : '';
const fotosHtml = x => !(x.fotos || []).length ? '' : `<span class="fts">${x.fotos.map((f, i) => `<button type="button" data-cam="${esc(f.caminho)}" data-fid="${esc(f.fid)}" aria-pressed="false" aria-label="Ampliar a foto ${i + 1}"><img alt=""></button>`).join('')}</span>`;
function verFotos(el) { el.querySelectorAll('[data-cam]').forEach(async b => { b.onclick = () => b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true');
  try { const local = await PendFila.idbGet('blobs', b.dataset.fid); b.firstChild.src = local ? URL.createObjectURL(local) : await NV.blobUrl(b.dataset.cam); }
  catch (e) { b.outerHTML = navigator.onLine ? '<span>A foto ainda não chegou do aparelho de quem conferiu.</span>' : '<span>Sem sinal para abrir a foto.</span>'; } }); }
async function recarregarInicio() { C = null; try { await carregar(); } catch (e) {} inicio(); }

/* ---------- guardar no banco ---------- */
let salvando = null;
// cada resposta fica no aparelho na hora; o envio é da fila (pendencias-fila.js), que tenta de novo de qualquer página
function salvar(agora) {
  if (!C || HIST === null) return;
  const nd = itens().filter(it => (resp(it) || {}).dif).length, faltaFoto = semFoto().length, fim = MODO === 'fim' && !faltaFoto ? C.fim : null;
  const row = { id: C.id, obra: OBRA, modelo: C.modelo.id, modelo_nome: C.modelo.nome, pavimento: C.pavimento, unidade: C.unidade, comodo: C.comodo,
    itens: itens().map(it => { const x = resp(it) || {}; return Object.assign({ id: it.id, txt: it.txt, st: x.st || null, valor: x.valor ?? null, unidade: it.unidade || null, desc: x.desc || null, pend: x.pend || null, pnum: x.pnum || null, lote: !!x.lote, em: x.em || null }, x.semFoto ? { semFoto: true } : {}, x.fotos ? { fotos: x.fotos } : {}, x.dif ? { dif: x.dif } : {}); }),
    resumo: Object.assign(contagem(), faltaFoto ? { foto: faltaFoto } : {}, nd ? { dif: nd } : {}), status: fim ? 'concluida' : 'andamento', inicio: C.inicio, fim, modo: VOZ.ouvir ? 'voz' : 'tela' };
  salvando = PendFila.guardarFicha({ id: C.id, obra: OBRA, row, base: C.base, sabido: C.sabido, estado: JSON.parse(JSON.stringify({ res: C.res, pulados: C.pulados, cursor: C.cursor, hist: C.hist, modo: MODO === 'confirmaEncerrar' ? C.antes : MODO, falar: VOZ.falar,
    nc: NC && { item: NC.item.id, desc: NC.desc, valor: NC.valor, pid: NC.pid, fotos: NC.fotos.map(f => ({ fid: f.fid, geo: f.geo })) } })) });
  clearTimeout(salvar.t); const envia = () => salvando.then(() => PendFila.enviar()); if (agora) envia(); else salvar.t = setTimeout(envia, 800);
}
document.addEventListener('ficha-juntou', ev => { if (!C || C.id !== ev.detail.id) return; for (const x of ev.detail.itens) C.res[x.id] = doBanco(x); const d = ev.detail.itens.filter(x => x.dif); if (d.length) toast('Este item foi respondido diferente em dois aparelhos e ficou como não conforme: ' + d.map(x => x.txt).join('; ') + '. Confira de novo.', 12000); if (MODO === 'fim') resumo(); else desenharAtual(); });
const doBanco = x => { const r = { st: x.st, em: x.em }; for (const k of ['valor', 'desc', 'pend', 'pnum', 'lote', 'semFoto', 'fotos', 'dif']) if (x[k] != null && x[k] !== false) r[k] = x[k]; return r; };
const semFoto = () => itens().filter(it => (resp(it) || {}).semFoto);
// as que esta pessoa começou e não terminou: neste aparelho ou em outro, hoje ou em outro dia
const porTerminar = () => edita() ? (HIST || []).filter(h => h.status === 'andamento' && String(h.por).toLowerCase() === eu()) : [];
async function continuar(id) {
  const h = HIST.find(x => x.id === id), md = h && MODELOS.find(x => x.id === h.modelo); if (!md) { toast('A ficha desta conferência não existe mais.'); return; }
  const e = h.estado || {}, res = Object.fromEntries((h.itens || []).filter(x => x.st).map(x => [x.id, ((e.res || {})[x.id] || {}).em === x.em ? e.res[x.id] : doBanco(x)]));   // outra página pode ter juntado respostas de outro aparelho
  C = { id: h.id, modelo: md, pavimento: h.pavimento, unidade: h.unidade, comodo: h.comodo, res, pulados: e.pulados || [], cursor: e.cursor || 0, inicio: h.inicio, hist: e.hist || Object.keys(res), base: h.atualizado_em, sabido: PendFila.sabidos(h.itens) };
  VOZ.falar = e.falar ?? h.modo === 'voz'; VOZ.ouvir = h.modo === 'voz' && !!SR; MODO = 'pergunta'; NC = null; ERROS = 0;
  const n = e.nc, it = n && itens().find(x => x.id === n.item);
  if (it) { NC = { item: it, desc: n.desc, valor: n.valor, pid: n.pid, fotos: [] }; C.cursor = itens().indexOf(it);
    for (const f of n.fotos) { const b = await PendFila.idbGet('blobs', f.fid); if (b) NC.fotos.push({ fid: f.fid, geo: f.geo, blob: b, url: URL.createObjectURL(b) }); } }
  telaConversa(); pedirTelaLigada(); if (PREF.bip) bip();
  if (!NC) { perguntar('Continuando de onde parou. '); return; }
  if (e.modo === 'foraTol') { MODO = 'foraTol'; dizer('Continuando. ' + NC.desc + '. Marco como não conforme?', ouvir); } else if (!NC.desc) { MODO = 'descricao'; dizer('Continuando. ' + fala('oQueErrado'), ouvir); }
  else if (e.modo === 'confirmaPend' && NC.fotos.length) perguntarPendencia(); else abrirFoto('Continuando.');
}
function colocarFoto(id) {
  const it = itens().find(x => x.id === id), x = resp(it); NC = { item: it, desc: x.desc || '', valor: x.valor, fotos: [] }; C.cursor = itens().indexOf(it); C.fim = null; MODO = 'foto'; telaConversa();
  if (NC.desc) abrirFoto(''); else { MODO = 'descricao'; dizer(fala('oQueErrado'), ouvir); }
}

/* ======================= tela da conversa ======================= */
function barraProg() {
  const c = contagem(), n = itens().length;
  return `<div class="prog" aria-hidden="true"><i class="ok" style="width:${c.ok / n * 100}%"></i><i class="nc" style="width:${c.nc / n * 100}%"></i><i class="na" style="width:${c.na / n * 100}%"></i></div>`;
}
function telaConversa() {
  $('main').innerHTML = TELA ? TELA.conversa() : `<div class="conv">
    <div class="barra"><div class="t"><b>${esc(C.modelo.nome)} · ${esc([C.pavimento, C.unidade ? 'Apto ' + C.unidade : '', C.comodo].filter(Boolean).join(' · '))}</b>
      <span class="ctl"><button type="button" id="tFalar" aria-pressed="${VOZ.falar}" title="Voz do assistente">🔊 Voz</button>${SR ? `<button type="button" id="tOuvir" aria-pressed="${VOZ.ouvir}" title="Microfone">🎙 Microfone</button>` : ''}<button type="button" id="tFim">Encerrar</button></span></div>
      <div id="prog">${barraProg()}</div><span class="mic" id="mic"><span class="d"></span><span id="micT">${VOZ.ouvir ? 'Microfone pronto' : 'Microfone desligado: responda pelos botões'}</span></span></div>
    <div class="chat" id="chat" aria-live="polite"></div>
    <div class="atual" id="atual"></div></div>`;
  $('tFalar').onclick = () => { VOZ.falar = !VOZ.falar; if (!VOZ.falar) speechSynthesis.cancel(); $('tFalar').setAttribute('aria-pressed', VOZ.falar); };
  if ($('tOuvir')) $('tOuvir').onclick = () => { VOZ.ouvir = !VOZ.ouvir; $('tOuvir').setAttribute('aria-pressed', VOZ.ouvir); if (VOZ.ouvir) ouvir(); else { pararOuvir(); micTxt('Microfone desligado'); } };
  $('tFim').onclick = () => processar('encerrar');
  desenharAtual();
}
function balao(quem, txt, interino) {
  const ch = $('chat'); if (!ch) return;
  let b = ch.querySelector('.bal.int');
  if (b && quem === 'u') { b.remove(); b = null; }
  b = document.createElement('div'); b.className = 'bal ' + quem + (interino ? ' int' : ''); b.textContent = txt; ch.appendChild(b); ch.scrollTop = ch.scrollHeight;
}
function interino(txt) { const ch = $('chat'); if (!ch) return; let b = ch.querySelector('.bal.int'); if (!b) { b = document.createElement('div'); b.className = 'bal u int'; ch.appendChild(b); } b.textContent = txt; ch.scrollTop = ch.scrollHeight; }
function desenharAtual() {
  if (C && MODO !== 'fim') salvar();
  const el = $('atual'); if (!el || !C) return; $('prog').innerHTML = barraProg();
  const it = atual(); const c = contagem();
  const NOMESEC = { inicio: 'Condições de início', execucao: 'Execução do serviço', pos: 'Pós-execução' };
  const cab = it ? `<span class="meta">${it.secao ? esc(NOMESEC[it.secao] || it.secao) + ' · ' : ''}${esc(it.id.includes('.') ? it.id : 'Item ' + (itens().indexOf(it) + 1))} · ${c.ok + c.nc + c.na} de ${itens().length} respondidos</span><span class="q">${esc(it.txt)}</span>` : '';
  const b = (cls, txt, fala2) => `<button type="button" class="${cls}" data-f="${esc(fala2)}">${txt}</button>`;
  let h = '';
  if (MODO === 'foto') h = `<span class="q">Não conforme: ${esc(NC ? NC.desc : '')}</span><div class="cam"><video playsinline muted autoplay></video></div>
      <div class="fts">${(NC ? NC.fotos : []).map(f => `<img src="${f.url}" alt="Foto">`).join('')}</div><div class="bts">${b('b-pri', '📷 Tirar foto', 'tira')}${b('', 'Galeria', 'galeria')}${NC && NC.fotos.length ? b('', 'Pronto', 'pronto') : b('', 'Colocar depois', 'sem foto')}</div>`;
  else if (MODO === 'descricao') h = `${cab}<div class="digitar"><input id="dDesc" placeholder="O que está errado?" autocomplete="off"><button class="btn" type="button" id="dOk">OK</button></div><div class="bts">${b('', 'Pular', 'pula')}</div>`;
  else if (MODO === 'confirmaPend') h = `<span class="q">Abrir pendência: ${esc(NC ? NC.desc : '')}</span><span class="meta">${esc([C.unidade ? 'Apto ' + C.unidade : C.pavimento, NC && comodoDe(NC.desc) || C.comodo].filter(Boolean).join(' · '))} · ${esc(C.modelo.oficio)} · ${NC ? NC.fotos.length : 0} foto(s)</span><div class="bts">${b('b-pri', 'Abrir pendência', 'sim')}${b('', 'Só anotar', 'só anota')}${b('', 'Mudar descrição', 'muda a descrição')}</div>`;
  else if (['confirmaResto', 'confirmaEncerrar', 'foraTol'].includes(MODO)) h = `${cab}<div class="bts">${b('b-ok', 'Sim', 'sim')}${b('', 'Não', 'não')}</div>`;
  else if (MODO === 'pausa') h = `<span class="q">Pausado</span><div class="bts">${b('b-pri', 'Continuar', 'continuar')}</div>`;
  else if (it) h = `${cab}${it.tipo === 'medida' ? `<div class="num"><input id="nVal" type="number" inputmode="decimal" step="any" placeholder="Medida em ${esc(it.unidade)} (${esc(limitesTxt(it))})"><button class="btn" type="button" id="nOk">OK</button></div>` : ''}
      <div class="bts">${it.tipo === 'medida' && !it.aceitaSim ? '' : b('b-ok', '✓ Conforme', 'sim')}${b('b-nc', '✗ Não conforme', 'não conforme')}${b('', 'Não se aplica', 'não se aplica')}${b('', 'Pular', 'pula')}</div>`;
  h += `<div class="digitar"><input id="dTxt" placeholder="Ou digite como falaria…" autocomplete="off" aria-label="Digitar resposta"><button class="btn ghost" type="button" id="dEnv">Enviar</button></div>`;
  el.innerHTML = TELA ? TELA.atual(it, c) : h;
  el.querySelectorAll('[data-f]').forEach(x => x.onclick = () => { if (x.dataset.f === 'galeria') { pararOuvir(); escolherFoto(false); return; } if (x.dataset.f === 'tira' && MODO === 'foto') { pararOuvir(); balao('u', TELA ? 'Foto' : '📷'); tirarFoto(true); return; } processar(x.dataset.f, 'botao'); });
  if ($('nOk')) $('nOk').onclick = () => { const v = $('nVal').value; if (v) processar(v + ' ' + atual().unidade, 'botao'); };
  if ($('dOk')) $('dOk').onclick = () => { const v = $('dDesc').value.trim(); if (v) processar(v, 'botao'); };
  const env = () => { const v = $('dTxt').value.trim(); if (v) { $('dTxt').value = ''; processar(v, 'digitado'); } };
  $('dEnv').onclick = env; $('dTxt').onkeydown = ev => { if (ev.key === 'Enter') env(); };
  if (MODO === 'foto' && STREAM) { const v = el.querySelector('video'); if (v) { v.srcObject = STREAM; v.play().catch(() => {}); } }
  if (TELA) $('chat').scrollTop = $('chat').scrollHeight;   // na nova a conversa cede altura à pergunta: a última fala continua à vista
}

/* ======================= voz: falar e ouvir ======================= */
let VOZES = null, FALANDO = false, VEZ = 0;
function vozesPt() {
  if (!('speechSynthesis' in window)) return [];
  if (!VOZES || !VOZES.length) VOZES = speechSynthesis.getVoices();
  const pt = VOZES.filter(v => /^pt[-_]BR/i.test(v.lang)); return pt.length ? pt.concat(VOZES.filter(v => /^pt[-_]PT/i.test(v.lang))) : VOZES.filter(v => /^pt/i.test(v.lang));
}
function vozPt() {
  const L2 = vozesPt(); if (!L2.length) return null;
  return L2.find(v => v.voiceURI === PREF.voz || v.name === PREF.voz) || L2.find(v => /google|luciana|francisca|natural|online/i.test(v.name)) || L2[0];
}
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => { VOZES = speechSynthesis.getVoices(); };
// fala o texto (e escreve no chat); depois chama "depois"
function dizer(txt, depois) {
  txt = String(txt || '').replace(/\s+/g, ' ').trim(); if (!txt) { if (depois) depois(); return; }
  const vez = ++VEZ; pararOuvir(); balao('a', txt); desenharAtual();
  const fim = () => { FALANDO = false; micEstado(); if (depois) setTimeout(() => { if (vez === VEZ) depois(); }, 120); };   // quem respondeu antes do fim da fala já mudou o rumo da conversa
  if (!VOZ.falar || !('speechSynthesis' in window)) { fim(); return; }
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(txt.replace(/\bmm\b/g, 'milímetros').replace(/\bcm\b/g, 'centímetros').replace(/#/g, 'número '));
    u.lang = 'pt-BR'; const v = vozPt(); if (v) u.voice = v; u.rate = PREF.vel || 1.2; u.pitch = 1;
    let feito = false; const ok = () => { if (feito) return; feito = true; clearTimeout(t); fim(); };
    u.onend = ok; u.onerror = ok;
    const t = setTimeout(ok, 2500 + txt.length * 85 / (PREF.vel || 1));   // alguns aparelhos não avisam o fim da fala
    FALANDO = true; micEstado(); speechSynthesis.speak(u);
  } catch (e) { fim(); }
}
let REC = null, OUVINDO = false, TENTATIVAS = 0;
function ouvir() {
  if (!C || MODO === 'fim' || !VOZ.ouvir || !SR || FALANDO) { micEstado(); return; }
  pararOuvir();
  try {
    const r = new SR(); REC = r; r.lang = 'pt-BR'; r.interimResults = true; r.maxAlternatives = 3; r.continuous = false;
    let final = false, ultimoInterino = '', tCurto = null;
    const usar = txt => { if (final || REC !== r) return; final = true; TENTATIVAS = 0; clearTimeout(tCurto); REC = null; OUVINDO = false; try { r.abort(); } catch (e) {} processar(txt, 'voz'); };
    r.onresult = ev => {
      let txt = '', fin = false; const alts = [];
      for (let i = 0; i < ev.results.length; i++) { txt += ev.results[i][0].transcript; if (ev.results[i].isFinal) { fin = true; for (let k = 0; k < ev.results[i].length; k++) alts.push(ev.results[i][k].transcript); } }
      if (!fin) {
        interino(txt); ultimoInterino = txt;
        // resposta curta e clara ("sim", "ok", "conforme", "pula"): segue sem esperar o celular fechar a frase
        clearTimeout(tCurto);
        if (respostaCurta(txt)) tCurto = setTimeout(() => usar(ultimoInterino), 450);
        return;
      }
      // entre as alternativas, a primeira que faz sentido para o momento
      usar(alts.find(a => { const e = V.entender(a, { it: atual(), itens: itens() }); return (e.livre && (e.livre !== 'sim' || a === alts[0])) || e.cmds.length || e.num; }) || alts[0] || txt);   // conforme, só se foi o que o celular mais ouviu
    };
    r.onerror = ev => { if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') { VOZ.ouvir = false; micTxt('Microfone bloqueado: libere nas permissões do navegador, ou use os botões'); const b = $('tOuvir'); if (b) b.setAttribute('aria-pressed', 'false'); } };
    r.onend = () => { if (REC !== r) return;
      // no Android, resposta curta às vezes termina sem o resultado "final": usa o que já tinha ouvido
      if (!final && ultimoInterino.trim()) { usar(ultimoInterino); return; }
      REC = null; OUVINDO = false; micEstado();
      // não ouviu nada: volta a escutar (com limite, para não gastar bateria à toa)
      if (!final && C && MODO !== 'fim' && VOZ.ouvir && !FALANDO) { TENTATIVAS++; if (TENTATIVAS <= 6) setTimeout(ouvir, 250); else { TENTATIVAS = 0; micTxt(TELA ? 'Desligue e ligue o microfone para voltar a ouvir' : 'Toque em 🎙 Microfone para voltar a ouvir'); } } };
    r.start(); OUVINDO = true; micEstado();
  } catch (e) { OUVINDO = false; micEstado(); }
}
// só uma ou duas palavras, com sentido claro e sem número (número e descrição esperam a frase inteira)
function respostaCurta(txt) {
  const n = V.norm(txt); if (!n || n.split(' ').length > 2 || /\d/.test(n)) return false;
  if (MODO === 'descricao' || (MODO === 'pergunta' && atual() && atual().tipo === 'medida' && !atual().aceitaSim)) return false;
  const e = V.entender(n);
  return (e.pol === 'sim' && /^(sim|ok|okay|conforme|certo|beleza|blz|positivo|isso|correto|perfeito|show|pronto|tranquilo|confere|aham|uhum|ta ok|ta certo|ta bom|tudo certo|tudo ok|pode passar|esta conforme|ta conforme)$/.test(n))
    || (e.cmds.length === 1 && ['pular', 'repetir', 'voltar', 'foto', 'semfoto', 'continuar'].includes(e.cmds[0]) && /^(pula|pular|repete|volta|tira|bate|sem foto|continua|continuar)$/.test(n));
}
function pararOuvir() { const r = REC; REC = null; OUVINDO = false; if (r) { try { r.abort(); } catch (e) {} } }
function micTxt(t) { const el = $('micT'); if (el) el.textContent = t; }
function micEstado() { const m = $('mic'); if (!m) return; m.className = 'mic' + (OUVINDO ? ' ouv' : FALANDO ? ' fal' : '');
  micTxt(FALANDO ? 'Falando…' : OUVINDO ? 'Ouvindo… pode falar' : VOZ.ouvir ? 'Microfone pronto' : 'Microfone desligado: responda pelos botões'); }
function pararTudo() { pararOuvir(); try { speechSynthesis.cancel(); } catch (e) {} desligarCamera(); liberarTela(); }

/* ---------- câmera (foto por voz: não precisa tocar) ---------- */
let STREAM = null;
async function ligarCamera() {
  if (STREAM) return true;
  if (window.FotoGeo) FotoGeo.preparar();
  try { STREAM = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false }); desenharAtual(); return true; }
  catch (e) { STREAM = null; return false; }
}
function desligarCamera() { if (STREAM) { STREAM.getTracks().forEach(t => t.stop()); STREAM = null; } }
// tela sempre ligada durante a conferência
let TRAVA = null;
async function pedirTelaLigada() { try { if (navigator.wakeLock) TRAVA = await navigator.wakeLock.request('screen'); } catch (e) {} }
function liberarTela() { try { if (TRAVA) TRAVA.release(); } catch (e) {} TRAVA = null; }
document.addEventListener('visibilitychange', () => { if (!document.hidden && C && MODO !== 'fim') pedirTelaLigada(); });

/* ---------- conferência guardada ---------- */
function verHist(id) {
  const h = (HIST || []).find(x => x.id === id); if (!h) return;
  if (TELA) return TELA.guardada(h);
  openSheet(h.modelo_nome, `<p class="muted" style="margin:0">${esc([h.pavimento, h.unidade ? 'Apto ' + h.unidade : '', h.comodo].filter(Boolean).join(' · '))} · ${fmtDH(h.inicio)} · ${esc(nomeDe(h.por))} · ${h.modo === 'voz' ? 'por voz' : 'na tela'}</p>
    <div class="res">${(h.itens || []).map(x => { const st = x.st || 'vz'; return `<div class="ri ${st}"><span class="ic">${{ ok: '✓', nc: '✗', na: '—', vz: '?' }[st]}</span><span>${esc(x.txt)}</span><small>${st === 'ok' ? (x.valor != null ? num(x.valor) + ' ' + (x.unidade || '') + ' · ' : '') + 'conforme' + (x.lote ? ' (no “resto tudo ok”)' : '') : st === 'na' ? 'não se aplica' : st === 'nc' ? esc(x.desc || '') + (x.semFoto ? ' · falta a foto' : x.pnum ? ' · pendência #' + x.pnum : x.pend ? ' · pendência aberta' : ' · só anotado' + fotosHtml(x)) + difHtml(x) : 'sem resposta'}</small></div>`; }).join('')}</div>`); verFotos($('ovlB'));
}
function openSheet(t, body, foot) { const o = $('ovl'); $('ovlT').textContent = t; $('ovlB').innerHTML = body; $('ovlF').innerHTML = foot || ''; o.hidden = false; }
function closeSheet() { $('ovl').hidden = true; $('ovlB').innerHTML = ''; }
if ($('ovl')) $('ovl').addEventListener('click', ev => { if (ev.target === $('ovl')) closeSheet(); });
if ($('ovlX')) $('ovlX').onclick = closeSheet;
window.addEventListener('beforeunload', ev => { if (C && MODO !== 'fim') { salvar(true); } });

/* ======================= início ======================= */
(async function iniciar() {
  if (window.CONF_NOVA) TELA = window.CONF_NOVA({ esc, num, SR, MODELOS, SEL, VOZ, PREF, nomeDe, edita, comodos, comodoDe, limitesTxt, barraProg, contagem, itens, resp, respondido, recarregarInicio, fotosHtml, difHtml, verFotos,
    get C() { return C; }, get NC() { return NC; }, get MODO() { return MODO; }, get HIST() { return HIST; }, porTerminar, get CFG() { return CFG; }, salvar: () => { if (C && MODO !== 'fim') { salvar(); return salvando; } } });
  NV = await (window.NUVEM_PRONTA || Promise.resolve(null));
  if (!NV) { $('main').innerHTML = '<div class="vazio"><h3>Precisa do banco online</h3></div>'; return; }
  sb = NV.cliente; OBRA = NV.obraId; PendFila.ligar(NV, true);
  try { await carregar(); }
  catch (e) {
    if (e.naoTem) { $('main').innerHTML = '<div class="vazio"><h3>Obra não encontrada</h3><a class="btn" href="index.html" style="text-decoration:none">Ver as obras</a></div>'; return; }
    $('main').innerHTML = `<div class="vazio"><h3>Não foi possível carregar</h3><p class="muted" style="margin:0">${esc(e.dito ? e.message : emPt(e) + '.')}</p><button class="btn" onclick="location.reload()">Recarregar</button></div>`; return;
  }
  if (TELA) await TELA.pronta(); else { $('obraNome').textContent = OBRA_NOME; document.title = OBRA_NOME + ' · Conferências'; }
  inicio();
  window.__CONF = { processar, estado: () => ({ MODO, C, NC }) };   // para testes
})();
})();
