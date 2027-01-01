/* =====================================================================
   O que os três mapas (Riscos, Concretagem e Fachadas) têm em comum: a barra
   (andar, planta ou 3D, filtros, desfazer, tela cheia), o painel ao lado, que
   no celular vira gaveta, e o desfazer da última gravação.

   O desenho, o modelo IFC, as revisões e a exportação são os motores da raiz
   (risco-motor.js, concretagem-motor.js, fachadas-motor.js), os mesmos da
   versão clássica. Eles acham as peças pelo id: por isso Mapas.montar monta
   tudo ANTES de o motor carregar.
   ===================================================================== */
(function () {
'use strict';
const D = document, $ = id => D.getElementById(id), { icone, esc } = Casca;
let C, cx;

function montar(c) {
  C = c;
  const abas = c.abas.map((a, k) => `<button type="button" role="tab" id="ab-${a.id}" aria-controls="pn-${a.id}" aria-selected="${!k}" tabindex="${k ? -1 : 0}">${esc(a.nome)}</button>`).join('');
  $('pagina').innerHTML = `<div class="mapa-cx" id="mapaCx">
  <div class="barra-mapa sbar" id="barraMapa">
    <div class="vai"><button type="button" id="mvMenos" aria-label="${c.nivel.menos}" title="${c.nivel.menos}">${icone('voltar', 'p')}</button><select id="${c.nivel.id}" aria-label="${c.nivel.nome}"></select><button type="button" id="mvMais" aria-label="${c.nivel.mais}" title="${c.nivel.mais}">${icone('avancar', 'p')}</button></div>
    ${c.vistas ? '<div class="conta" role="group" aria-label="Vista"><button type="button" id="vPlan" aria-pressed="false">Planta</button><button type="button" id="v3d" aria-pressed="false">3D</button></div>' : ''}
    <div class="filtro"><button type="button" class="bt" id="mvFiltros" aria-label="${c.filtros.nome}" aria-expanded="false" aria-controls="filtros">${icone('filtro', 'p')}<span>${c.filtros.nome}</span></button><div class="filtro-cx" id="filtros" hidden>${c.filtros.html}</div></div>
    <span class="so-pc folga"></span>
    <button type="button" class="bt so-pc" id="mvDesfazer" disabled>${icone('desfazer', 'p')}Desfazer</button>
    <button type="button" class="bt so-pc" id="mvCheia" aria-pressed="false">${icone('telacheia', 'p')}<span>Tela cheia</span></button>
    <button type="button" class="bt so-cel" id="mvNova" hidden>${icone('mais', 'p')}${esc(c.nova.curto)}</button>
  </div>
  <div class="quad">
    <section class="cha" aria-label="${esc(c.titulo)}"><div class="views" id="views">${c.telas}
      <button class="ov ibtn demochip" id="demoChip" hidden>Modelo de exemplo</button>
      <div class="ov legend card-ov" id="legend"></div><div class="ov card-ov revbar" id="revbar" hidden></div>
      <div class="ov card-ov center" id="loading" hidden role="status"><b id="ldName">Carregando</b><span class="muted" id="ldStage"></span><div class="bar"><i id="ldBar"></i></div></div>
      <div class="ov card-ov center" id="empty" hidden>${c.vazio}</div>
      <div class="ov card-ov drawbar" id="drawbar" hidden></div><div class="ov tip" id="tip" hidden></div></div></section>
    <aside class="pn" id="painel" aria-label="Lista e ficha"><button type="button" class="puxa so-cel" id="mvPuxa" aria-expanded="false" aria-controls="pnCorpo"><i></i><span></span></button>
      <div class="pn-corpo" id="pnCorpo">${c.antes || ''}<div class="card" id="detail" hidden></div>
        <div class="listas"><div class="abas" role="tablist">${abas}</div>${c.abas.map((a, k) => `<div role="tabpanel" id="pn-${a.id}" aria-labelledby="ab-${a.id}"${k ? ' hidden' : ''}>${a.html}</div>`).join('')}</div></div></aside>
  </div></div>
  <div hidden>${c.guardados}</div>
  <div class="overlay" id="ovl" hidden><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="ovlT"><header><h3 id="ovlT"></h3></header><div class="body" id="ovlB"></div><footer id="ovlF"></footer></div></div>
  <div class="toast" id="toast" hidden role="status"></div>`;
  cx = $('mapaCx'); ligar(); vigiar();
  // no celular a barra é do andar: Planta e 3D vão para dentro dos filtros
  const v = c.vistas && cx.querySelector('.barra-mapa .conta'), cel = matchMedia('(max-width:760px)'), por = () => cel.matches ? $('filtros').prepend(v) : cx.querySelector('.filtro').before(v);
  if (v) { por(); cel.addEventListener('change', por); }
  // celular deitado: o mapa ocupa a tela inteira; em pé, volta ao normal
  const deitado = matchMedia('(max-height:500px) and (orientation:landscape) and (pointer:coarse)'), vira = () => porCheia(deitado.matches); if (deitado.matches) vira(); deitado.addEventListener('change', vira);
  // Cancelar ou tocar fora da janela com algo escrito pergunta antes
  const o = $('ovl'); o.addEventListener('click', async ev => { const b = ev.target === o ? o : ev.target.closest('button'); if (!o.dataset.mexeu || !b || b !== o && b.textContent.trim() !== 'Cancelar') return; ev.stopImmediatePropagation(); ev.preventDefault();
    if (await Casca.pergunta({ titulo: 'Fechar sem salvar?', texto: 'O que você preencheu será perdido.', sim: 'Fechar', nao: 'Continuar aqui', perigo: true })) { delete o.dataset.mexeu; b.click(); } }, true);
}

/* ---------------- barra ---------------- */
const sel = () => $(C.nivel.id);
function andar(n) { const s = sel(), k = s.selectedIndex + n; if (k < 0 || k >= s.options.length) return; s.selectedIndex = k; s.dispatchEvent(new Event('change')); marcar(); }
function ligar() {
  // a lista vem de cima para baixo (cobertura primeiro): "andar de cima" é a opção anterior
  $('mvMenos').onclick = () => andar(C.nivel.inverso ? 1 : -1); $('mvMais').onclick = () => andar(C.nivel.inverso ? -1 : 1);
  const fb = $('mvFiltros'), fx = $('filtros'), abrir = v => { fx.hidden = !v; fb.setAttribute('aria-expanded', v); };
  fb.onclick = () => { abrir(fx.hidden); if (!fx.hidden) { const p = fx.querySelector('button,select,input'); if (p) p.focus({ preventScroll: true }); } };
  D.addEventListener('pointerdown', ev => { if (!fx.hidden && !ev.target.closest('.filtro')) abrir(false); });
  fx.addEventListener('keydown', ev => { if (ev.key === 'Escape') { ev.stopPropagation(); abrir(false); fb.focus(); } });
  $('mvDesfazer').onclick = desfazer; $('mvCheia').onclick = cheia; $('mvNova').onclick = () => C.nova.onclick();
  const tabs = [...cx.querySelectorAll('[role=tab]')], ir = t => tabs.forEach(x => { const e = x === t; x.setAttribute('aria-selected', e); x.tabIndex = e ? 0 : -1; $(x.getAttribute('aria-controls')).hidden = !e; });
  tabs.forEach((t, k) => { t.onclick = () => ir(t); t.onkeydown = ev => { const d = { ArrowRight: 1, ArrowLeft: -1 }[ev.key]; if (d) { const n = tabs[(k + d + tabs.length) % tabs.length]; ir(n); n.focus(); } }; });
  $('mvPuxa').onclick = () => gaveta(!cx.classList.contains('aberta'));
  // arrastar o puxador também abre e fecha
  let y0 = null; $('mvPuxa').addEventListener('pointerdown', ev => { y0 = ev.clientY; $('mvPuxa').setPointerCapture(ev.pointerId); });
  $('mvPuxa').addEventListener('pointerup', ev => { const d = ev.clientY - y0; if (Math.abs(d) > 24) { gaveta(d < 0); $('mvPuxa').addEventListener('click', e => { e.stopImmediatePropagation(); }, { capture: true, once: true }); } });
  D.addEventListener('fullscreenchange', () => { if (!D.fullscreenElement && D.body.classList.contains('cheia')) porCheia(false); });
  D.addEventListener('keydown', ev => { const campo = /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName);
    if ((ev.ctrlKey || ev.metaKey) && !ev.shiftKey && ev.key.toLowerCase() === 'z' && !campo && $('ovl').hidden) { ev.preventDefault(); desfazer(); }
    if (ev.key === 'Escape' && D.body.classList.contains('cheia') && $('ovl').hidden && $('drawbar').hidden) porCheia(false); });
}
function gaveta(v) { cx.classList.toggle('aberta', v); $('mvPuxa').setAttribute('aria-expanded', v); }
function porCheia(v) { D.body.classList.toggle('cheia', v); const b = $('mvCheia'); b.setAttribute('aria-pressed', v); b.lastElementChild.textContent = v ? 'Sair da tela cheia' : 'Tela cheia'; b.classList.toggle('so-pc', !v); }
function cheia() { const v = !D.body.classList.contains('cheia'); porCheia(v);
  if (v && D.documentElement.requestFullscreen) D.documentElement.requestFullscreen().catch(() => {}); else if (!v && D.fullscreenElement) D.exitFullscreen().catch(() => {}); }

/* ---------------- acompanhar o motor ---------------- */
let fichaAntes = false, vez = 0;
function marcar() {
  const s = sel(), k = s.selectedIndex, n = s.options.length, inv = C.nivel.inverso, desenho = !$('drawbar').hidden, ficha = !$('detail').hidden;
  $('mvMenos').disabled = desenho || k < 0 || (inv ? k >= n - 1 : k <= 0); $('mvMais').disabled = desenho || k < 0 || (inv ? k <= 0 : k >= n - 1); s.disabled = desenho || !n;
  cx.classList.toggle('desenhando', desenho); cx.classList.toggle('com-ficha', ficha);
  if (ficha !== fichaAntes) { fichaAntes = ficha; gaveta(ficha); if (ficha) $('pnCorpo').scrollTop = 0; }
  if (desenho) gaveta(false);
  $('mvPuxa').lastElementChild.textContent = ficha ? 'Ficha' : C.puxa(); $('mvNova').hidden = !C.nova.pode() || desenho;
  desfazivel(); if (C.mudou) C.mudou();
}
// no celular a barra de desenho cobria metade da planta: fica uma frase curta e os botões, e o resto abre em "Mais"
const PEQ = matchMedia('(max-width:760px),(max-height:500px) and (pointer:coarse)');
function barra() {
  const b = $('drawbar'); if (b.hidden) { b.classList.remove('mais'); return; } if (!PEQ.matches || b.querySelector('.curta')) return;
  const q = s => b.querySelector(s), t = q('[data-t][aria-pressed=true]'), n = +(/(\d+) ponto/.exec(b.textContent) || [])[1] || 0, salvas = /\d+ áreas? salvas?/.exec(b.textContent), e = D.createElement('b'); e.className = 'curta';
  e.textContent = (salvas ? salvas[0] + '. ' : '') + (q('.sympal') ? 'Escolha o símbolo' : t ? { pano: 'Toque numa parede', ret: 'Arraste de um canto ao outro', pol: 'Toque nos cantos da área' }[t.dataset.t] : q('#dRl') ? 'Toque na planta para colocar' : q('#dClose') ? (n ? n + (n === 1 ? ' ponto' : ' pontos') : 'Toque nos cantos da área') : (q('.who') || b).textContent.split('·')[0].split(',')[0].trim());
  b.prepend(e); const u = q('#dUndo'); if (u) u.textContent = 'Desfazer';
  if (q('#dLen')) { const m = D.createElement('button'); m.type = 'button'; m.className = 'ibtn'; m.textContent = 'Mais'; m.setAttribute('aria-expanded', b.classList.contains('mais')); m.onclick = () => m.setAttribute('aria-expanded', b.classList.toggle('mais')); b.append(m); }
}
// os textos do motor vêm da versão clássica, com pontinho no meio; aqui viram vírgula
function virgulas(raiz) { const w = D.createTreeWalker(raiz, NodeFilter.SHOW_TEXT); for (let t; (t = w.nextNode());) if (/ ?· /.test(t.data)) t.data = t.data.replace(/^ ?· /, ' ').replace(/ ?· /g, ', '); }
function vigiar() {
  const o = new MutationObserver(() => { if (!vez) vez = requestAnimationFrame(() => { vez = 0; olhar(false); virgulas($('painel')); virgulas($('legend')); virgulas($('ovl')); virgulas($('drawbar')); virgulas($('revbar')); barra(); marcar(); olhar(true); }); });
  const olhar = v => { if (!v) return o.disconnect(); for (const e of [$('painel'), $('ovl'), $('drawbar'), $('legend'), $('loading'), $('empty'), $('revbar'), sel()]) o.observe(e, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] }); };
  olhar(true); marcar();
}

/* ---------------- desfazer ----------------
   Toda gravação do motor passa por Nuvem.db.doc: aqui se guarda como estava antes.
   Desfazer grava o que havia, conferindo se ninguém mexeu depois (mesma regra de
   conflito das gravações). Configuração e modelo IFC não entram. */
const PILHA = [], COLS = { areas: 'a área', simbolos: 'o símbolo', revisoes: 'a revisão', concretagens: 'a concretagem', camadas: 'a camada', aplicacoes: 'a aplicação' };
let desfazendo = false;
(window.NUVEM_PRONTA || Promise.resolve(null)).then(nv => {
  if (!nv || !nv.db) return; const doc = nv.db.doc;
  nv.db.doc = function (path, pn) {
    const d = doc.call(nv.db, path, pn), col = path.split('/')[0]; if (pn || !COLS[col]) return d;
    // a cópia de antes vem do banco: é um item só, e a gravação continua valendo mesmo se esta leitura falhar
    const antes = async () => { if (desfazendo) return undefined; try { const a = await d.get(); return a.exists ? a.data() : null; } catch (e) { return undefined; } };
    return Object.assign({}, d, {
      async set(o, opt) { const a = await antes(); await d.set(o, opt); if (a !== undefined) por({ path, col, antes: a, depois: JSON.parse(JSON.stringify(o)) }); },
      async delete() { const a = await antes(); await d.delete(); if (a) por({ path, col, antes: a, depois: null }); }
    });
  };
});
function por(x) { PILHA.push(x); if (PILHA.length > 20) PILHA.shift(); desfazivel(); }
function desfazivel() { const b = $('mvDesfazer'); if (!b) return; const u = !$('drawbar').hidden && $('dUndo'); b.disabled = u ? u.disabled : desfazendo || !PILHA.length || !$('drawbar').hidden; b.title = u ? 'Tirar o último ponto' : PILHA.length ? 'Desfazer a última mudança: ' + COLS[PILHA[PILHA.length - 1].col] : ''; }
async function desfazer() {
  if (!$('drawbar').hidden) { const u = $('dUndo'); if (u && !u.disabled) u.click(); return; }
  if (!PILHA.length || desfazendo) return; const x = PILHA.pop(); desfazendo = true; desfazivel();
  const db = Nuvem.db, feita = x.antes && x.depois ? 'voltou como estava' : x.antes ? 'voltou para o mapa' : 'saiu do mapa', nome = COLS[x.col], N = nome[0].toUpperCase() + nome.slice(1);
  try {
    if (!x.antes) { const a = await db.doc(x.path).get(); if (a.exists && (a.data() || {}).atualizado !== x.depois.atualizado) throw Object.assign(Error('conflito'), { code: 'conflito', por: a.por }); if (a.exists) await db.doc(x.path).delete(); C.trocou(x.col, x.path.split('/')[1], null); }
    else { const o = Object.assign({}, x.antes, { atualizado: new Date().toISOString() }); await db.doc(x.path).set(o, { base: x.depois ? x.depois.atualizado : null }); C.trocou(x.col, o.id, o);
      // a mudança anterior do mesmo item confere contra a versão que acabou de voltar
      for (let k = PILHA.length - 1; k >= 0; k--) if (PILHA[k].path === x.path) { PILHA[k].depois = Object.assign({}, PILHA[k].depois, { atualizado: o.atualizado }); break; } }
    Casca.aviso(N + ' ' + feita + '.');
  } catch (e) {
    if (e.code === 'conflito') Casca.aviso(`${e.por ? Nuvem.pessoas.nome(e.por) : 'Outra pessoa'} mudou ${nome} depois de você. Nada foi desfeito.`, { erro: true });
    else { PILHA.push(x); Casca.aviso(/permission/.test(e.code || '') ? 'Você não pode mais mudar este mapa. Nada foi desfeito.' : 'Não foi possível desfazer. Confira a internet e tente de novo.', { erro: true }); }
  }
  desfazendo = false; desfazivel();
}

/* ---------------- folhas de papel ----------------
   Divide uma lista de blocos em folhas de tamanho fixo, medindo na tela. cab(n) é o alto de cada folha. */
function paginar({ classe, blocos, cab, rodape }) {
  const m = D.createElement('div'); m.className = 'medir'; m.setAttribute('aria-hidden', 'true'); D.body.append(m); const folhas = [];
  const nova = () => { const f = D.createElement('section'); f.className = 'folha-papel ' + classe; f.innerHTML = cab(folhas.length) + '<div class="corpo"></div>' + (rodape || ''); m.append(f); folhas.push(f); return f.querySelector('.corpo'); };
  let c = nova();
  for (const b of blocos) { c.insertAdjacentHTML('beforeend', b); if (c.scrollHeight > c.clientHeight + 1 && c.children.length > 1) { const e = c.lastElementChild; e.remove(); c = nova(); c.append(e); } }
  folhas.forEach((f, k) => f.querySelectorAll('[data-folha]').forEach(e => { e.textContent = folhas.length > 1 ? `Folha ${k + 1} de ${folhas.length}` : ''; }));
  const h = folhas.map(f => f.outerHTML).join(''); m.remove(); return h;
}
// o endereço acompanha o andar: recarregar, mandar o link ou trocar de versão abre no mesmo lugar
function endereco(o) { const u = new URL(location.href); for (const [k, v] of Object.entries(o)) v ? u.searchParams.set(k, v) : u.searchParams.delete(k); if (u.href !== location.href) history.replaceState(history.state, '', u); }

window.paginaOcupada = () => { const b = $('drawbar'); return !!b && !b.hidden; };
window.Mapas = { montar, marcar, gaveta, cheia, desfazer, paginar, endereco, virgulas, podeDesfazer: () => PILHA.length > 0 };
})();
