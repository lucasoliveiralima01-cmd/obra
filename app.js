/* =====================================================================
   Peças comuns a todas as páginas
   - App instalável: registra o sw.js e mostra o botão "Instalar app".
   - Tema: automático (segue o aparelho), claro ou escuro.
   - Menu da engrenagem (configurações) no topo: junta as ações secundárias (botões com data-menu).
   - Nas ferramentas: abas para trocar de ferramenta na mesma obra e o
     nome da obra vira um seletor para trocar de obra.
   ===================================================================== */
(function () {
  'use strict';
  const RAIZ = new URL('.', document.currentScript.src).pathname;   // pasta do site (novo/ usa este mesmo arquivo)
  const ehIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const instalado = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const FERR = [
    { id: 'risco', nome: 'Riscos', pag: 'risco.html', ic: 'risco' },
    { id: 'concretagem', nome: 'Concretagens', pag: 'concretagem.html', ic: 'concretagem' },
    { id: 'fachada', nome: 'Fachadas', pag: 'fachadas.html', ic: 'fachadas' },
    { id: 'pendencias', nome: 'Pendências', pag: 'pendencias.html', ic: 'pendencias' },
    { id: 'personalizacao', nome: 'Modificações', pag: 'personalizacoes.html', ic: 'personalizacoes' },
    { id: 'ceramica', nome: 'Cerâmicas', pag: 'ceramicas.html', ic: 'ceramicas' },
    { id: 'almox', nome: 'Almoxarifado', pag: 'almoxarifado.html', ic: 'almoxarifado' },
    { id: 'planejamento', nome: 'Planejamento', pag: 'planejamento.html', ic: 'planejamento' },
    { id: 'conferencia', nome: 'Conferências', pag: 'conferencia.html', ic: 'conferencia' },
    { id: 'asbuilt', nome: 'As-built', pag: 'asbuilt2.html', ic: 'asbuilt' }
  ];

  /* ---------------- tema ---------------- */
  const lerTema = () => { try { return localStorage.getItem('obra_tema') || ''; } catch (e) { return ''; } };
  function aplicarTema(t) {
    if (t === 'light' || t === 'dark') document.documentElement.setAttribute('data-theme', t);
    else document.documentElement.removeAttribute('data-theme');
    try { localStorage.setItem('obra_tema', t || ''); } catch (e) {}
    const m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = '#22425c';
    document.querySelectorAll('[data-tema]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tema === (t || ''))));
  }
  aplicarTema(lerTema());

  /* ---------------- sem zoom de pinça na página ----------------
     A página inteira não amplia com dois dedos nem com toque duplo. Onde ampliar faz sentido
     (mapas de desenho, planta da pendência, foto aberta) a própria tela faz o zoom:
     os canvas dos mapas já tratam a pinça; outras áreas usam o atributo data-pinca. */
  document.documentElement.style.touchAction = 'pan-x pan-y';
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(t => document.addEventListener(t, ev => ev.preventDefault(), { passive: false }));
  document.addEventListener('touchmove', ev => { if (ev.touches.length > 1 && !(ev.target.closest && ev.target.closest('canvas,[data-pinca]'))) ev.preventDefault(); }, { passive: false });
  // pinça numa área: chama mudar(fator, x, y) a cada movimento (x, y = ponto entre os dedos)
  function pinca(el, mudar) {
    let d0 = 0; el.setAttribute('data-pinca', '');
    const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    el.addEventListener('touchstart', ev => { if (ev.touches.length === 2) d0 = dist(ev.touches); }, { passive: true });
    el.addEventListener('touchmove', ev => { if (ev.touches.length !== 2 || !d0) return; ev.preventDefault(); const d = dist(ev.touches);
      mudar(d / d0, (ev.touches[0].clientX + ev.touches[1].clientX) / 2, (ev.touches[0].clientY + ev.touches[1].clientY) / 2); d0 = d; }, { passive: false });
    el.addEventListener('touchend', ev => { if (ev.touches.length < 2) d0 = 0; }, { passive: true });
  }

  /* ---------------- estilos das peças ---------------- */
  const css = `
  .mo-btn{display:inline-grid!important;place-items:center;width:36px;height:36px;padding:0!important;line-height:1}.mo-btn svg{display:block}
  .mo-painel{position:fixed;z-index:60;min-width:230px;max-width:calc(100vw - 16px);max-height:calc(100dvh - 80px);overflow:auto;background:var(--panel,#fff);color:var(--ink,#14222e);
    border:1px solid var(--line,#d3dce3);border-radius:10px;box-shadow:0 14px 40px rgba(0,0,0,.28);padding:6px;display:grid;gap:2px}
  .mo-painel .hbtn,.mo-painel a.hbtn{all:unset;box-sizing:border-box;display:flex;gap:8px;align-items:center;width:100%;padding:9px 10px;border-radius:7px;cursor:pointer;
    font:600 .9rem var(--f-body,system-ui,sans-serif);color:var(--ink,#14222e)}
  .mo-painel .hbtn:hover,.mo-painel .hbtn:focus-visible{background:var(--accent-soft,#dcebf2)}
  .mo-painel .hbtn[hidden]{display:none!important}
  .mo-painel .mo-est{margin-left:auto;padding-left:14px;font:600 .8rem var(--f-body,sans-serif);color:var(--accent,#074669)}
  .mo-painel .mo-est.off{color:var(--muted,#5a6b78)}
  .hctl>.hbtn .mo-est{margin-left:6px;opacity:.8}
  .mo-painel .mo-sep{height:1px;background:var(--line,#d3dce3);margin:4px 2px}
  .mo-painel .mo-tit{font:600 .68rem var(--f-disp,sans-serif);letter-spacing:.1em;text-transform:uppercase;color:var(--muted,#5a6b78);padding:4px 10px 2px}
  .mo-tema{display:flex;gap:4px;padding:2px 6px 4px}
  .mo-tema button{flex:1;background:var(--bg,#eef2f5);border:1px solid var(--line,#d3dce3);border-radius:7px;padding:6px 4px;font:600 .8rem var(--f-body,sans-serif);color:var(--muted,#5a6b78);cursor:pointer}
  .mo-tema button[aria-pressed="true"]{background:var(--accent,#074669);border-color:var(--accent,#074669);color:var(--accent-ink,#fff)}
  /* troca de ferramenta: uma fileira de ícones pequenos (o nome aparece ao parar o mouse em cima) */
  .mo-abas{display:inline-flex;gap:4px;align-items:center}
  .mo-abas a{display:block;padding:3px;border-radius:10px;border:2px solid transparent;line-height:0;opacity:.72;transition:opacity .15s,transform .15s}
  .mo-abas a img{width:34px;height:34px;display:block}
  .mo-abas a:hover,.mo-abas a:focus-visible{opacity:1}
  .mo-abas a[aria-current="page"]{opacity:1;border-color:#fff;background:rgba(255,255,255,.14)}
  .mo-abas a:active{transform:scale(.92)}
  #obraNome.mo-trocar{cursor:pointer;background:none;border:0;padding:0;color:#d4e4ee;font:inherit;font-size:.82rem;text-align:left}
  #obraNome.mo-trocar::after{content:"";display:inline-block;width:.38em;height:.38em;margin:0 0 .2em .45em;border:solid currentColor;border-width:0 1.8px 1.8px 0;transform:rotate(45deg);opacity:.8}
  #obraNome.mo-trocar:hover{color:#fff}
  .mo-obras{display:grid;gap:2px;max-height:52dvh;overflow:auto}
  .mo-obras a{display:flex;justify-content:space-between;gap:8px;padding:9px 10px;border-radius:7px;color:var(--ink,#14222e);text-decoration:none;font:600 .92rem var(--f-body,sans-serif)}
  .mo-obras a:hover{background:var(--accent-soft,#dcebf2)}
  .mo-obras a[aria-current="true"]{background:var(--accent-soft,#dcebf2)}
  .mo-obras a[aria-current="true"]::after{content:"atual";font:500 .72rem var(--f-mono,monospace);color:var(--muted,#5a6b78)}
  .mo-busca{background:var(--bg,#eef2f5);border:1px solid var(--line,#d3dce3);border-radius:7px;padding:8px 10px;margin:2px 4px 6px;color:var(--ink,#14222e);font:inherit}
  .mo-trilha{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:space-between;padding:8px max(12px,env(safe-area-inset-right,0px)) 0 max(12px,env(safe-area-inset-left,0px))}
  .mo-crumbs{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font:.86rem var(--f-body,sans-serif);color:var(--muted,#5a6b78)}
  .mo-crumbs a{font-weight:600;text-decoration:none;color:var(--accent,#074669)} .mo-crumbs a:hover{text-decoration:underline}
  .mo-acoes{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  .mo-acoes:empty{display:none}
  .mo-trilha .hbtn{background:var(--panel,#fff);color:var(--ink,#14222e);border:1px solid var(--line,#d3dce3);border-radius:8px;padding:6px 14px;font:600 .86rem var(--f-body,sans-serif);display:inline-flex;gap:6px;align-items:center;white-space:nowrap;cursor:pointer}
  .mo-trilha .hbtn:hover{border-color:var(--accent,#074669);background:var(--panel,#fff)}
  .mo-trilha .hbtn[hidden]{display:none}
  .mo-trilha .hbtn.pendchip{background:var(--warn-soft,#fbecd2);color:var(--warn,#b86e00);border-color:var(--warn,#b86e00)}
  .mo-trilha .hbtn.alerta{background:var(--bad-soft,#f8e0dc);color:var(--bad,#c23b2f);border-color:var(--bad,#c23b2f)}
  .mo-convite{display:flex;flex-wrap:wrap;gap:4px 16px;align-items:center;padding:6px 16px;background:var(--accent-soft,#dcebf2);color:var(--ink,#14222e);font:500 .95rem var(--f-body,sans-serif)}
  .mo-convite span{flex:1 1 260px}
  .mo-convite button{min-height:44px;background:none;border:0;padding:0 4px;color:var(--accent,#074669);font:700 .95rem var(--f-body,sans-serif);text-decoration:underline;text-underline-offset:3px;cursor:pointer}
  @media (max-width:640px){.mo-abas{width:100%;justify-content:space-between;gap:2px;order:3}.mo-abas a{padding:2px}.mo-abas a img{width:31px;height:31px}
    .brand .hctl{width:auto;margin-left:auto;order:2}
    .brand .ttl{width:auto;flex:1 1 0;min-width:0}
    .brand #bQuem{display:none}
    .mo-trilha .hbtn{padding:5px 10px;font-size:.8rem}}
  `;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  /* ---------------- janelinha flutuante (menu e lista de obras) ---------------- */
  let aberto = null;
  // os botões do menu ficam guardados (escondidos) na página: assim continuam
  // achados pelo id e com as ações de sempre
  let guarda = null;
  const guardar = b => { if (!guarda) { guarda = document.createElement('div'); guarda.id = 'moGuarda'; guarda.hidden = true; document.body.appendChild(guarda); } guarda.appendChild(b); };
  function fechar() { if (aberto) { aberto.querySelectorAll('.hbtn[data-guardado]').forEach(guardar); aberto.remove(); aberto = null; } }
  function abrirPainel(ancora, conteudo) {
    fechar();
    const p = document.createElement('div'); p.className = 'mo-painel'; p.setAttribute('role', 'menu');
    if (typeof conteudo === 'string') p.innerHTML = conteudo; else p.appendChild(conteudo);
    document.body.appendChild(p); aberto = p;
    const r = ancora.getBoundingClientRect(); const w = p.offsetWidth;
    p.style.top = Math.round(r.bottom + 6) + 'px';
    p.style.left = Math.round(Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w))) + 'px';
    if (r.left + w < window.innerWidth - 8 && ancora.id === 'obraNome') p.style.left = Math.round(Math.max(8, r.left)) + 'px';
    return p;
  }
  document.addEventListener('click', ev => { if (aberto && !aberto.contains(ev.target) && !ev.target.closest('.mo-btn,#obraNome')) fechar(); });
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') fechar(); });
  window.addEventListener('resize', fechar);

  /* ---------------- menu "⋯" ---------------- */
  const itens = [];   // botões guardados no menu (mantêm as ações originais)
  const extras = [];  // itens criados aqui (ex.: dados da obra)
  function paraMenu(b) { if (!b || itens.includes(b)) return; itens.push(b); b.dataset.guardado = '1'; guardar(b); garantirBotao(); }
  function itemMenu(rotulo, acao) { const b = document.createElement('button'); b.type = 'button'; b.className = 'hbtn'; b.textContent = rotulo; b.onclick = acao; b.dataset.guardado = '1'; extras.push(b); guardar(b); garantirBotao(); return b; }
  function garantirBotao() {
    if (document.getElementById('bMais')) return;
    const h = document.querySelector('.hctl'); if (!h) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'hbtn mo-btn'; b.id = 'bMais';
    b.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" d="M10.09 4.54 L10.37 2.23 L13.63 2.23 L13.91 4.54 A7.7 7.7 0 0 1 15.92 5.37 L17.76 3.95 L20.05 6.24 L18.63 8.08 A7.7 7.7 0 0 1 19.46 10.09 L21.77 10.37 L21.77 13.63 L19.46 13.91 A7.7 7.7 0 0 1 18.63 15.92 L20.05 17.76 L17.76 20.05 L15.92 18.63 A7.7 7.7 0 0 1 13.91 19.46 L13.63 21.77 L10.37 21.77 L10.09 19.46 A7.7 7.7 0 0 1 8.08 18.63 L6.24 20.05 L3.95 17.76 L5.37 15.92 A7.7 7.7 0 0 1 4.54 13.91 L2.23 13.63 L2.23 10.37 L4.54 10.09 A7.7 7.7 0 0 1 5.37 8.08 L3.95 6.24 L6.24 3.95 L8.08 5.37 A7.7 7.7 0 0 1 10.09 4.54Z"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
    b.title = 'Configurações'; b.setAttribute('aria-label', 'Configurações'); b.setAttribute('aria-haspopup', 'menu');
    b.onclick = ev => {
      ev.stopPropagation(); if (aberto && aberto.dataset.menu) { fechar(); return; }
      const box = document.createElement('div'); box.style.display = 'contents';
      // "Sair" sempre por último
      const vis = itens.concat(extras).filter(x => !x.hidden).sort((a, b) => (a.id === 'bSair') - (b.id === 'bSair'));
      vis.forEach(x => { box.appendChild(x); x.addEventListener('click', fechar, { once: true }); });
      if (vis.length) { const s = document.createElement('div'); s.className = 'mo-sep'; box.appendChild(s); }
      const t = document.createElement('div'); t.innerHTML = '<div class="mo-tit">Tema</div><div class="mo-tema"><button type="button" data-tema="">Automático</button><button type="button" data-tema="light">Claro</button><button type="button" data-tema="dark">Escuro</button></div>';
      box.appendChild(t);
      const p = abrirPainel(b, box); p.dataset.menu = '1';
      p.querySelectorAll('[data-tema]').forEach(x => x.onclick = () => aplicarTema(x.dataset.tema));
      aplicarTema(lerTema());
    };
    // fica antes do nome e do "Sair"
    const quem = document.getElementById('bQuem'); if (quem) h.insertBefore(b, quem); else h.appendChild(b);
  }
  function montarMenu() {
    document.querySelectorAll('.hctl [data-menu]').forEach(paraMenu);
    garantirBotao();
  }

  /* ---------------- caminho e ações principais (nos mapas) ---------------- */
  function montarTrilha(id, atual, temObra) {
    const topo = document.querySelector('header.brand'); if (!topo || document.querySelector('.mo-trilha')) return;
    const bo = document.getElementById('bObras'); if (bo) bo.hidden = true;
    const nomeF = (FERR.find(f => f.id === atual) || {}).nome || '';
    const t = document.createElement('div'); t.className = 'mo-trilha';
    t.innerHTML = `<nav class="mo-crumbs" aria-label="Caminho"><a href="index.html">Obras</a><span>›</span>${temObra ? `<a href="index.html?obra=${encodeURIComponent(id)}" class="mo-cobra"></a>` : '<span class="mo-cobra"></span>'}<span>›</span><span>${esc(nomeF)}</span></nav><div class="mo-acoes"></div>`;
    const ac = t.querySelector('.mo-acoes');
    document.querySelectorAll('.hctl [data-barra]').forEach(b => ac.appendChild(b));
    topo.after(t);
    const pai = t.parentElement; if (pai && pai.classList.contains('app')) pai.style.gridTemplateRows = 'auto auto 1fr';
    // nome da obra: o cadastrado no banco; enquanto não chega, o do topo
    const on = document.getElementById('obraNome'), cob = t.querySelector('.mo-cobra');
    const provis = x => !x || /^(Carregando|Definir nome|Obra$)/.test(x);
    let real = '';
    const copia = () => {
      const topoTxt = on ? on.textContent.trim() : '';
      cob.textContent = real || (provis(topoTxt) ? 'Obra' : topoTxt);
      // o topo também mostra o nome cadastrado quando a página não tem um
      if (on && real && provis(topoTxt)) on.textContent = real;
    };
    copia(); if (on) new MutationObserver(copia).observe(on, { childList: true, characterData: true, subtree: true });
    Promise.resolve(window.NUVEM_PRONTA).then(nv => nv && nv.obras ? nv.obras.listar() : []).then(l => { const o = (l || []).find(x => x.id === id); if (o) { real = o.nome; copia(); } }).catch(() => {});
  }

  /* ---------------- abas e troca de obra (nas ferramentas) ---------------- */
  async function montarTroca(nv) {
    if (!nv || !nv.obraId || !nv.ferramenta) return;
    const id = nv.obraId, atual = nv.ferramenta;
    // só as ferramentas do perfil (Segurança: Risco e Pendências; Campo: só Pendências)
    const visiveis = FERR.filter(f => (nv.podeVer ? nv.podeVer(f.id) : !(nv.cargo === 'encarregado' && f.id !== 'pendencias')));
    // caminho "Obras › Obra › Ferramenta" logo abaixo do topo, com as ações principais da página (botões com data-barra)
    if (!['pendencias', 'personalizacao', 'ceramica', 'almox', 'planejamento', 'conferencia'].includes(atual) && !document.querySelector('.crumbs')) montarTrilha(id, atual, visiveis.length > 1);
    // abas das ferramentas da mesma obra
    const ttl = document.querySelector('.brand .ttl');
    if (ttl && visiveis.length > 1 && !document.querySelector('.mo-abas')) {
      const n = document.createElement('nav'); n.className = 'mo-abas'; n.setAttribute('aria-label', 'Ferramentas desta obra');
      n.innerHTML = visiveis.map(f => `<a href="${f.pag}?obra=${encodeURIComponent(id)}" title="${esc(f.nome)}" aria-label="${esc(f.nome)}" ${f.id === atual ? 'aria-current="page"' : ''}><img src="icones/${f.ic}.svg" alt="" width="34" height="34"></a>`).join('');
      ttl.after(n);
    }
    // nome da obra vira o seletor de obra; o que ele fazia antes vai para o menu
    const on = document.getElementById('obraNome'); if (!on) return;
    const antigo = on.onclick;
    if (antigo) itemMenu(atual === 'concretagem' ? 'Obra e concreteira padrão…' : 'Renomear a obra…', antigo);
    on.onclick = null; on.classList.add('mo-trocar'); on.setAttribute('role', 'button'); on.tabIndex = 0;
    on.title = 'Trocar de obra';
    let obras = null;
    const abrir = async ev => {
      if (ev) ev.stopPropagation();
      if (aberto && aberto.dataset.obras) { fechar(); return; }
      const box = document.createElement('div'); box.style.display = 'contents';
      box.innerHTML = '<div class="mo-tit">Trocar de obra</div><input class="mo-busca" type="search" placeholder="Buscar obra…" aria-label="Buscar obra"><div class="mo-obras"><span class="mo-tit" style="text-transform:none;letter-spacing:0">Carregando…</span></div><div class="mo-sep"></div><a class="hbtn" href="index.html">Ver todas as obras</a>';
      const p = abrirPainel(on, box); p.dataset.obras = '1';
      const pag = (FERR.find(f => f.id === atual) || {}).pag || 'index.html';
      const lista = p.querySelector('.mo-obras'), busca = p.querySelector('.mo-busca');
      const desenhar = () => { const q = busca.value.trim().toLowerCase(); const vis = (obras || []).filter(o => !q || o.nome.toLowerCase().includes(q));
        lista.innerHTML = vis.length ? vis.map(o => `<a href="${pag}?obra=${encodeURIComponent(o.id)}" aria-current="${o.id === id}">${esc(o.nome)}</a>`).join('') : '<span class="mo-tit" style="text-transform:none;letter-spacing:0">Nenhuma obra encontrada.</span>'; };
      busca.oninput = desenhar;
      try { if (!obras) obras = await nv.obras.listar(); desenhar(); }
      catch (e) { lista.innerHTML = '<span class="mo-tit" style="text-transform:none;letter-spacing:0">Sem conexão para listar as obras.</span>'; }
      if (window.matchMedia('(pointer:fine)').matches) busca.focus();
    };
    on.addEventListener('click', abrir);
    on.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); abrir(ev); } });
  }

  /* ---------------- instalar como app ---------------- */
  let pedido = null;
  async function instalar() { const p = pedido, b = document.getElementById('bInstalar'); if (!p) return; pedido = null; if (b) b.remove(); try { p.prompt(); await p.userChoice; } catch (e) {} }
  function botaoInstalar() {
    if (!pedido || instalado() || document.getElementById('bInstalar')) return;
    const h = document.querySelector('.hctl'); if (!h) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'hbtn'; b.id = 'bInstalar';
    b.textContent = '⬇ Instalar app'; b.title = 'Instala o painel como um aplicativo neste aparelho';
    b.onclick = instalar;
    h.insertBefore(b, h.firstChild);
  }
  window.addEventListener('beforeinstallprompt', ev => { ev.preventDefault(); pedido = ev; botaoInstalar(); });
  window.addEventListener('appinstalled', () => { pedido = null; const b = document.getElementById('bInstalar'); if (b) b.remove(); });

  /* ---------------- versão nova publicada: atualiza sozinho ---------------- */
  // As páginas abrem com a cópia guardada no aparelho (rápido) e o sw.js já baixa a versão nova.
  // A tela recarrega sozinha só quando não atrapalha: logo ao abrir (antes de mexer em algo) ou
  // ao voltar para o app. Se a pessoa começou a preencher algo, tirar foto ou conferir,
  // não recarrega: a versão nova entra ao abrir a próxima tela.
  const abriuEm = Date.now(); let temNova = false, mexeu = false, tocou = false;
  const campo = el => el && el.closest && el.closest('input,textarea,select,label,[contenteditable="true"]');   // label: "Tirar foto" abre a câmera
  document.addEventListener('focusin', ev => { if (campo(ev.target)) mexeu = true; }, true);
  document.addEventListener('input', () => { mexeu = true; }, true);
  document.addEventListener('click', ev => { if (ev.target.type === 'file') mexeu = true; }, true);   // botão que abre a câmera por um campo escondido
  document.addEventListener('pointerdown', ev => { tocou = true; if (campo(ev.target)) mexeu = true; }, true);
  // janela aberta (formulário, reinspeção, ficha…) ou conferência em andamento
  function emUso() {
    const ovl = document.getElementById('ovl'); if (ovl && !ovl.hidden) return true;
    if (document.querySelector('.anot, dialog[open]')) return true;
    try { return typeof window.paginaOcupada === 'function' && !!window.paginaOcupada(); } catch (e) { return true; }
  }
  function podeRecarregar() {
    if (mexeu || document.visibilityState !== 'visible' || emUso()) return false;   // não recarrega por cima do que a pessoa está fazendo
    try { const k = 'app_recarga', u = +sessionStorage.getItem(k) || 0; if (Date.now() - u < 60000) return false; sessionStorage.setItem(k, String(Date.now())); } catch (e) {}
    return true;
  }
  function versaoNova() {
    temNova = true;
    if (!tocou && Date.now() - abriuEm < 15000 && podeRecarregar()) location.reload();
  }
  document.addEventListener('visibilitychange', () => { if (temNova && podeRecarregar()) location.reload(); });
  if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', ev => { if (ev.data && ev.data.tipo === 'versao-nova') versaoNova(); });

  // bibliotecas pesadas (PDF, Excel…): baixadas só quando usadas
  const LIBS = { jspdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js' }, carregando = {};
  function lib(nome) {
    const src = LIBS[nome] || nome;
    return carregando[src] || (carregando[src] = new Promise((ok, erro) => {
      const s = document.createElement('script'); s.src = src; s.onload = ok;
      s.onerror = () => { delete carregando[src]; erro(new Error('não carregou ' + src)); };
      document.head.appendChild(s);
    }));
  }

  // recarregar dados com a tela escondida é desperdício: guarda para quando ela voltar
  const naVolta = new Set();
  function quandoVisivel(fn) { if (!document.hidden) return fn(); naVolta.add(fn); }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !naVolta.size) return;
    const l = [...naVolta]; naVolta.clear(); l.forEach(f => { try { f(); } catch (e) { console.warn(e); } });
  });

  window.AppObra = { ehIOS, instalado, registro: null, paraMenu, itemMenu, doMenu: () => itens.concat(extras).filter(b => !b.hidden && b.id !== 'bSair'), aplicarTema, pinca, lib, quandoVisivel, emUso, instalar, podeInstalar: () => !!pedido && !instalado() };
  if ('serviceWorker' in navigator) window.AppObra.registro = navigator.serviceWorker.register(RAIZ + 'sw.js', { scope: RAIZ }).catch(e => { console.warn('sw', e); return null; });

  /* ---------------- versão nova do site (versao.js) ---------------- */
  function montarVersao(nv) {
    const V = window.Versao; if (!V || V.nova || !nv) return;
    const usa = V.escolha() === 'nova'; itemMenu(usa ? 'Voltar para a versão nova' : 'Ver a versão nova', V.trocar);
    if (usa) itemMenu('Usar sempre a versão clássica', () => { try { localStorage.setItem('obra-versao', 'classica'); } catch (e) {} location.reload(); });
    // convite: só no início, só para quem ainda não escolheu nem dispensou
    let visto = 1; try { visto = localStorage.getItem('obra-versao-convite'); } catch (e) {}
    const topo = document.querySelector('header.brand'); if (V.pagina !== 'index' || V.escolha() || visto || !topo) return;
    const c = document.createElement('div'); c.className = 'mo-convite'; c.innerHTML = '<span>O site tem uma versão nova, com os mesmos dados. Dá para voltar quando quiser.</span><button type="button" data-ver>Ver a versão nova</button><button type="button" data-nao>Agora não</button>';
    c.querySelector('[data-ver]').onclick = V.trocar; c.querySelector('[data-nao]').onclick = () => { try { localStorage.setItem('obra-versao-convite', '1'); } catch (e) {} c.remove(); };
    topo.after(c);
  }

  function iniciar() {
    montarMenu(); botaoInstalar();
    Promise.resolve(window.NUVEM_PRONTA).then(nv => { montarTroca(nv); garantirBotao(); montarVersao(nv); }).catch(() => {});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
