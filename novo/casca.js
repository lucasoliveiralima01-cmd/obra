/* =====================================================================
   Casca da versão nova: o que é igual em todas as páginas de novo/.
   ---------------------------------------------------------------------
   Modelo de página (nesta ordem):
     <!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
     <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Pendências</title>
     <link rel="stylesheet" href="sistema.css"></head>
     <body data-ferramenta="pendencias"><main id="pagina"></main>
     <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/dist/umd/supabase.js"></script>
     <script src="../versao.js"></script><script src="../config.js"></script><script src="../nuvem.js"></script><script src="../app.js"></script>
     <script src="casca.js"></script><script src="pendencias.js ou <script> da página">
   data-ferramenta é o nome da permissão no nuvem.js: pendencias, personalizacao, planejamento, almox, ceramica, risco,
   concretagem, fachada, asbuilt, conferencia. Sem ele, a página abre para qualquer cargo (Início, apartamento, andar).

   Casca.pronta           promessa → { obra, obras, perfil, cargo, email, ver(ferramenta), edita(ferramenta), nv, sb }
                          (cargo = nome do cargo para mostrar; nv = window.Nuvem; sb = cliente do banco)
   Casca.topo({ titulo, selo, sub, voltar, acoes, baixo })
                          titulo e sub são texto; selo: número do apartamento ao lado do título; voltar: {texto, href | onclick} ou false;
                          acoes: [{ texto, icone, principal, perigo, onclick | href, id }]; no celular as 2 primeiras ficam no alto
                          do conteúdo e o resto em "Outras opções"; baixo: ações que tomam o lugar da barra de baixo no celular
   Casca.icone(nome, 'p'|'g')            svg em texto (icones.svg)
   Casca.aviso(texto, { erro, desfazer })
   await Casca.pergunta({ titulo, texto, sim, nao, perigo })   → true ou false
   Casca.folha({ titulo, html, larga, aoFechar })   → { el, fechar }; aoFechar que devolve false segura a folha aberta;
                          fechar(true) fecha sem chamar aoFechar (depois de salvar)
   await Casca.modificados(obra)         → Map apartamento → { situacao: 'a_aprovar'|'valendo'|'pronta'|'original', versao, pavimento, placa, servicos }
                          (as colunas de modificados(), no CONTRATO, passo 41 C), com .certo e .em: ver nuvem.js
   Casca.naoSei(mapa)                    '' se o banco confirmou; senão "Não sei…". Sem isso, nunca escreva "projeto original"
   Casca.selo(apto)                      número do apartamento, em amarelo quando modificado, com ? quando não dá para saber (html)
   await Casca.imprimir(html, { folha: 'A4'|'A5'|'meia'|'A3', deitada, margem: '10mm' })   várias folhas: <section class="folha-papel">
   await Casca.qr(texto, lado)           svg em texto (precisa do await)
   Casca.link('pendencias.html?obra=x')  endereço dentro do site (abre a clássica enquanto a nova não existir). Use em todo link
   Casca.endereco('apartamento.html?…')  endereço completo da raiz, para QR, placa e mensagem
   Casca.guardar(async () => {…})        chamada antes de trocar de versão ou sair; se devolver false, a pessoa fica na página
   Casca.contar(ferramenta, n)           número ao lado do nome no menu
   window.TUTORIAL = [{ alvo: '#seletor', titulo, texto }]   3 a 6 passos; abre na primeira visita à página
   Testes: localStorage['obra-tutorial'] = 'nao' desliga os tutoriais.
   ===================================================================== */
(function () {
'use strict';
const V = window.Versao, D = document, corpo = D.body, FERRAMENTA = ({ almoxarifado: 'almox', modificacoes: 'personalizacao', ceramicas: 'ceramica' })[corpo.dataset.ferramenta] || corpo.dataset.ferramenta || '';
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ler = (k, p) => { try { return JSON.parse(localStorage.getItem(k)) ?? p; } catch (e) { return p; } };
const por = (k, v) => { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch (e) {} };
const el = (tag, cls, html) => { const e = D.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const icone = (n, c) => `<svg class="i${c ? ' ' + c : ''}" viewBox="0 0 24 24" aria-hidden="true"><use href="${V.raiz}novo/icones.svg#${esc(n)}"/></svg>`;
const OBRA = new URLSearchParams(location.search).get('obra') || '', INICIO = V.pagina === 'index';
const comObra = p => p + '.html' + (OBRA ? '?obra=' + encodeURIComponent(OBRA) : '');
const link = h => V.link(h);

/* permissão, ícone, nome, página; null = linha de separação */
const MENU = [['pendencias', 'pendencias', 'Pendências', 'pendencias'], ['personalizacao', 'modificacoes', 'Modificações', 'personalizacoes'], ['planejamento', 'planejamento', 'Planejamento', 'planejamento'],
  ['almox', 'almoxarifado', 'Almoxarifado', 'almoxarifado'], ['risco', 'riscos', 'Riscos', 'risco'], null,
  ['concretagem', 'concretagem', 'Concretagem', 'concretagem'], ['fachada', 'fachadas', 'Fachadas', 'fachadas'], ['asbuilt', 'asbuilt', 'As-built', 'asbuilt2'], ['conferencia', 'conferencias', 'Conferências', 'conferencia']];
const NOBAIXO = ['pendencias', 'personalizacao', 'planejamento'], embaixo = () => EU.perfil === 'seguranca' ? ['pendencias', 'planejamento', 'risco'] : NOBAIXO;
const atual = FERRAMENTA === 'ceramica' ? 'almox' : FERRAMENTA;
let NV = null, EU = null;

/* ---------------- cabeçalho da página que falta ---------------- */
function cabeca() {
  const pos = h => D.head.insertAdjacentHTML('beforeend', h), falta = s => !D.head.querySelector(s);
  if (falta('link[href*="fonts.googleapis"]')) pos('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Titillium+Web:wght@400;600;700&family=Source+Sans+3:wght@400;500;600;700&display=swap">');
  if (falta('meta[name="theme-color"]')) pos('<meta name="theme-color" content="#1b364b">');
  if (falta('link[rel="manifest"]')) pos(`<link rel="manifest" href="${V.raiz}manifest.webmanifest"><link rel="apple-touch-icon" href="${V.raiz}icone-apple.png"><meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Obra">`);
  if (falta('link[rel="icon"]')) pos(`<link rel="icon" href="${V.raiz}icones/principal.svg" type="image/svg+xml">`);
  if (!window.AppObra) { const s = el('script'); s.src = V.raiz + 'app.js'; D.head.appendChild(s); }
}

/* ---------------- barras ---------------- */
let quadro = null, ladoEl, celEl, topoEl, baixoEl, acCel, semEl, miolo;
const pagina = D.getElementById('pagina') || corpo.appendChild(Object.assign(el('main'), { id: 'pagina' }));
const visiveis = () => MENU.filter(f => !f || EU.ver(f[0]) || (f[0] === 'almox' && EU.ver('ceramica')));
const soAlmox = () => EU.perfil === 'almoxarifado';
function montar() {
  quadro = el('div', 'casca' + (corpo.classList.contains('mapa') ? ' mapa' : ''));
  ladoEl = el('aside', 'lado'); celEl = el('header', 'cel-topo'); miolo = el('div', 'miolo'); topoEl = el('header', 'topo'); acCel = el('div', 'acoes-cel'); acCel.hidden = true;
  semEl = el('div', 'sem-sinal'); semEl.setAttribute('role', 'status'); semEl.hidden = true; baixoEl = el('nav', 'baixo');
  pagina.replaceWith(quadro); miolo.append(semEl, topoEl, acCel, pagina); quadro.append(ladoEl, celEl, miolo, baixoEl);
  if (!OBRA) { quadro.classList.add('sem-obra'); ladoEl.hidden = baixoEl.hidden = celEl.hidden = topoEl.hidden = true; return; }
  desenharMenu();
}
function desenharMenu() {
  const n = ler('casca_num_' + OBRA, {}), aqui = f => f === atual ? ' aria-current="page"' : '';
  const itens = visiveis().filter((f, i, l) => f || (l[i - 1] && l[i + 1]));   // separador nunca sozinho
  ladoEl.innerHTML = `<a class="obra" href="${link(comObra('index'))}"><b>${esc((EU.obra || {}).nome || 'Obra')}</b><span>${esc(EU.nome)}, ${esc(EU.cargo)}</span></a>
    <nav aria-label="Ferramentas">${soAlmox() ? '' : `<a href="${link(comObra('index'))}"${INICIO && !MAIS() ? ' aria-current="page"' : ''}>${icone('inicio')}Início</a><hr>`}${itens.map(f => f ? `<a href="${link(comObra(f[3]))}" data-ferr="${f[0]}"${aqui(f[0])}>${icone(f[1])}${f[2]}${n[f[0]] ? `<em aria-label="${n[f[0]]} para resolver">${n[f[0]]}</em>` : ''}</a>` : '<hr>').join('')}</nav>
    <div class="pe"><button type="button" data-versao>${icone('desfazer')}Versão clássica</button>${soAlmox() ? `<button type="button" data-opcoes>${icone('tudo')}Mais</button>` : `<a href="${link('index.html?obra=' + encodeURIComponent(OBRA) + '&mais=1')}"${MAIS() ? ' aria-current="page"' : ''}>${icone('tudo')}Mais</a>`}</div>`;
  if (soAlmox()) baixoEl.innerHTML = `<a style="flex:1" href="${link(comObra('almoxarifado'))}"${aqui('almox')}>${icone('almoxarifado')}Almoxarifado</a>`;
  else { const outro = !INICIO && !embaixo().includes(atual) && V.pagina !== 'apartamento' && V.pagina !== 'andar';
    baixoEl.innerHTML = `<a href="${link(comObra('index'))}"${INICIO && !MAIS() ? ' aria-current="page"' : ''}>${icone('inicio')}Início</a>` + MENU.filter(f => f && embaixo().includes(f[0]) && EU.ver(f[0])).map(f => `<a href="${link(comObra(f[3]))}" data-ferr="${f[0]}"${aqui(f[0])}>${icone(f[1])}${f[2]}</a>`).join('')
      + `<a href="${link('index.html?obra=' + encodeURIComponent(OBRA) + '&mais=1')}" data-mais${outro || MAIS() ? ' aria-current="page"' : ''}>${icone('tudo')}Mais</a>`; }
  baixoEl.setAttribute('aria-label', 'Principal');
  ladoEl.querySelector('[data-versao]').onclick = trocarVersao;
  const o = ladoEl.querySelector('[data-opcoes]'); if (o) o.onclick = opcoes;
}
const MAIS = () => INICIO && new URLSearchParams(location.search).has('mais');
function contar(f, n) { const x = ler('casca_num_' + OBRA, {}); if (x[f] === n) return; x[f] = n; por('casca_num_' + OBRA, x); if (quadro && OBRA) desenharMenu(); }

/* ---------------- alto da página ---------------- */
const botao = (a, k) => a.href ? `<a class="bt${a.principal ? ' principal' : ''}${a.perigo ? ' perigo' : ''}" href="${esc(a.href)}" data-ac="${k}"${a.id ? ` data-acao="${esc(a.id)}"` : ''}>${a.icone ? icone(a.icone, 'p') : ''}${esc(a.texto)}</a>`
  : `<button type="button" class="bt${a.principal ? ' principal' : ''}${a.perigo ? ' perigo' : ''}" data-ac="${k}"${a.id ? ` data-acao="${esc(a.id)}"` : ''}>${a.icone ? icone(a.icone, 'p') : ''}${esc(a.texto)}</button>`;
const ligar = (caixa, lista, antes) => caixa.querySelectorAll('[data-ac]').forEach(b => { const a = lista[+b.dataset.ac]; b.addEventListener('click', ev => { if (antes) antes(); if (a.onclick) a.onclick(ev); }); });
function topo(o) {
  o = o || {}; const ac = o.acoes || [], bx = o.baixo || [], todas = [...ac, ...bx];
  const volta = o.voltar === false ? null : o.voltar || (INICIO && !MAIS() ? null : { texto: 'Início', href: link(comObra('index')) }), padrao = !o.voltar;
  D.title = o.titulo + (o.selo ? ' ' + o.selo : '') + (EU && EU.obra ? ', ' + EU.obra.nome : '');
  const tit = esc(o.titulo) + (o.selo ? ' ' + selo(o.selo, 'style="font-size:inherit"') : '');
  // computador: até três botões, o principal por último; o resto e o que é de todas as páginas ficam na engrenagem, sempre no mesmo canto
  const noPc = ac.filter(a => !a.soCel), pc = noPc.filter(a => !a.menu && !a.perigo).slice(0, 3), sobraPc = noPc.filter(a => !pc.includes(a));   // menu: true = só na engrenagem; o que apaga também
  const ordem = [...pc, ...bx].sort((a, b) => !!a.principal - !!b.principal);
  topoEl.innerHTML = `<div>${volta ? (volta.href ? `<a class="volta" href="${esc(volta.href)}">` : '<button type="button" class="volta bt limpo">') + icone('voltar') + esc(volta.texto) + (volta.href ? '</a>' : '</button>') : `<span class="onde">${esc(o.onde || '')}</span>`}<h1>${tit}</h1><p>${esc(o.sub || (EU.obra || {}).nome || '')}</p></div>
    <div class="acoes">${ordem.map(a => botao(a, todas.indexOf(a))).join('')}<button type="button" class="bt engrenagem" data-sobra aria-label="Outras opções" title="Outras opções">${icone('engrenagem')}</button></div>`;
  ligar(topoEl, todas); topoEl.querySelector('[data-sobra]').onclick = () => opcoes(ordem.filter(a => { const b = topoEl.querySelector(`[data-ac="${todas.indexOf(a)}"]`); return b && !b.offsetWidth; }).concat(sobraPc, o.menu ? o.menu() : []));
  // celular
  // nos mapas o principal já está na barra do mapa: o resto vai para "Outras opções" e o desenho fica com a tela
  const noMapa = corpo.classList.contains('mapa'), cel = noMapa ? [] : ac.filter(a => !a.menu).slice(0, 2), sobra = ac.filter(a => noMapa ? !a.principal : !cel.includes(a));
  celEl.innerHTML = `${volta && !padrao ? (volta.href ? `<a href="${esc(volta.href)}" aria-label="Voltar para ${esc(volta.texto)}">` : `<button type="button" data-volta aria-label="Voltar para ${esc(volta.texto)}">`) + icone('voltar') + (volta.href ? '</a>' : '</button>') : ''}<div><b role="heading" aria-level="1">${o.cel ? esc(o.cel) : tit}</b><span>${esc(o.sub || (EU.obra || {}).nome || '')}</span></div>${o.sino ? `<button type="button" data-sino aria-label="Avisos">${icone('sino')}</button>` : ''}<button type="button" data-sobra aria-label="Outras opções">${icone('engrenagem')}</button>`;
  if (volta && volta.onclick) D.querySelectorAll('button.volta,[data-volta]').forEach(b => b.onclick = volta.onclick);
  const q = s => celEl.querySelector(s); q('[data-sobra]').onclick = () => opcoes(sobra.concat(o.menu ? o.menu() : [])); if (q('[data-sino]')) q('[data-sino]').onclick = avisos;
  acCel.hidden = !cel.length; acCel.innerHTML = cel.map(a => botao(a.curto ? { ...a, texto: a.curto } : a, ac.indexOf(a))).join(''); ligar(acCel, ac);
  let ab = quadro.querySelector('.acoes-baixo'); if (ab) ab.remove();
  baixoEl.hidden = !!bx.length; if (bx.length) { ab = el('div', 'acoes-baixo', bx.map((a, k) => botao(a, k)).join('')); ligar(ab, bx); quadro.append(ab); }
}
const linhasDe = l => l.map((a, k) => (a.href ? `<a href="${esc(a.href)}"` : '<button type="button"') + ` data-ac="${k}" class="${a.perigo ? 'perigo' : ''}">${icone(a.icone || 'avancar')}${esc(a.texto)}` + (a.href ? '</a>' : '</button>')).join('');
// engrenagem: primeiro o que é da página, depois o que é de todas
function opcoes(daPagina) {
  const l = Array.isArray(daPagina) ? daPagina : [], plan = EU.ver('planejamento'), f = folha({ titulo: 'Outras opções', html: `${l.length ? `<div class="linhas">${linhasDe(l)}</div>` : ''}<p class="fraco">${esc(EU.nome)}, ${esc(EU.cargo)}</p><div class="linhas">${plan ? `<a class="so-cel" href="${link(comObra('planejamento'))}">${icone('planejamento')}Planejamento</a>` : ''}<button type="button" data-o="avisos">${icone('sino')}Avisos</button><button type="button" data-o="tutorial">${icone('projeto')}Ver tutorial</button><button type="button" data-o="versao">${icone('desfazer')}Versão clássica</button><a href="${link('index.html?obras=1')}">${icone('obra')}Todas as obras</a><button type="button" data-o="sair">${icone('sair')}Sair</button></div>` });
  const F = { avisos, tutorial: () => tutorial(true), versao: trocarVersao, sair }; ligar(f.el, l, () => f.fechar(true)); f.el.querySelectorAll('[data-o]').forEach(b => b.onclick = () => { f.fechar(true); F[b.dataset.o](); });
}

/* ---------------- voltar do celular ----------------
   Cada janela aberta (folha, ficha, foto, desenho no mapa) vale uma entrada no histórico: voltar fecha só ela, perguntando se há algo
   escrito, e nunca sai da página com o preenchimento. Fechada pelo botão, a entrada fica sobrando e o próximo voltar passa direto por ela.
   Estado: i = posição, c = quantas janelas. A página pode registrar a dela: Casca.camada({ aberta(), fechar(), sobre }). */
const CAMADAS = [], empurra = history.pushState.bind(history), troca = history.replaceState.bind(history), posDe = s => ({ i: (s && s.i) || 0, c: (s && s.c) || 0 });
let pos = posDe(history.state), saindo = false; troca({ ...history.state, ...pos }, '');
history.pushState = (s, t, u) => { pos = { i: pos.i + 1, c: 0 }; empurra({ ...s, ...pos }, t, u); };
history.replaceState = (s, t, u) => troca({ ...s, ...pos }, t, u);
const vis = id => { const e = D.getElementById(id); return e && !e.hidden && e.tagName !== 'DIALOG' ? e : null; }, esc27 = () => D.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
const sairSemSalvar = (titulo, texto) => pergunta({ titulo: titulo || 'Fechar sem salvar?', texto: texto || 'O que você preencheu será perdido.', sim: 'Fechar', nao: 'Continuar aqui', perigo: true });
function janelas() {   // de baixo para cima
  const l = CAMADAS.filter(x => !x.sobre && x.aberta()).map(x => x.fechar), b = vis('drawbar'), o = vis('ovl'), v = vis('viewer'), a = D.querySelector('.anot');
  if (b) l.push(async () => { if (await sairSemSalvar('Parar de desenhar?', 'Os pontos que ainda não foram fechados serão perdidos.')) for (let k = 0; k < 4 && vis('drawbar'); k++) esc27(); });
  if (o) l.push(async () => { const s = CAMADAS.find(x => x.sobre && x.aberta()); if (s) return s.fechar(); const x = D.getElementById('ovlX'); if (x) return x.click(); if (!o.dataset.mexeu || await sairSemSalvar()) esc27(); });
  if (v) l.push(() => { const x = D.getElementById('viewerX'); if (x) x.click(); else v.hidden = true; });
  if (a) l.push(async () => { if (await sairSemSalvar('Sair sem guardar as marcas?', 'O que você desenhou na foto será perdido.')) a.querySelector('[data-a=cancelar]').click(); });
  for (const d of D.querySelectorAll('dialog[open]')) l.push(async () => { if (d.dataset.mexeu && !d.dataset.guarda && !await sairSemSalvar()) return; if (d.dispatchEvent(new Event('cancel', { cancelable: true }))) d.close(); });
  return l;
}
function camadas() { for (const n = janelas().length; pos.c < n;) { pos = { i: pos.i + 1, c: pos.c + 1 }; empurra({ ...history.state, ...pos }, ''); } }
// sai desta tela para a anterior, sem parar nas entradas das janelas; sem anterior, faz o que a página mandar
function voltarTela(senao) { saindo = true; history.go(-(pos.c + 1)); setTimeout(() => { if (saindo) { saindo = false; if (senao) senao(); } }, 400); }
const voltarPara = i => { if (i < pos.i) { saindo = true; history.go(i - pos.i); setTimeout(() => { saindo = false; }, 400); } };
addEventListener('popstate', ev => {
  const de = pos, novo = !ev.state || ev.state.i == null; pos = novo ? { i: de.i + 1, c: 0 } : posDe(ev.state);
  if (novo) return troca({ ...ev.state, ...pos }, ''); if (saindo) { saindo = false; return; } if (pos.i >= de.i) return;
  const l = janelas();
  if (l.length && de.c) { ev.stopImmediatePropagation(); Promise.resolve(l.pop()()).catch(e => console.error(e)).then(() => setTimeout(camadas, 60)); }
  else if (de.c && pos.i === de.i - 1) { ev.stopImmediatePropagation(); saindo = true; history.go(-(pos.c + 1)); setTimeout(() => { saindo = false; }, 400); }
});
addEventListener('DOMContentLoaded', () => { const o = new MutationObserver(camadas); o.observe(corpo, { subtree: true, attributes: true, attributeFilter: ['open', 'hidden'] }); o.observe(corpo, { childList: true }); camadas(); });
D.addEventListener('input', ev => { const j = ev.target.type !== 'search' && ev.target.closest('dialog,#ovl'); if (j) j.dataset.mexeu = '1'; }, true);
new MutationObserver(l => l.forEach(m => { if (m.target.id === 'ovl' && m.target.hidden) delete m.target.dataset.mexeu; })).observe(D.documentElement, { subtree: true, attributes: true, attributeFilter: ['hidden'] });

// abas que não cabem: a marcada sempre à vista, e a borda esmaecida onde há mais para o lado
const abasFim = n => { n.toggleAttribute('data-tem-mais', n.scrollLeft + n.clientWidth < n.scrollWidth - 4); n.toggleAttribute('data-tem-antes', n.scrollLeft > 4); };
let tAbas; const abasVer = () => { clearTimeout(tAbas); tAbas = setTimeout(() => D.querySelectorAll('.abas,.sub').forEach(n => { const a = n.querySelector('[aria-current],[aria-selected=true],[aria-pressed=true]'); if (n._a !== a) { n._a = a; if (a && n.scrollWidth > n.clientWidth) n.scrollLeft = a.offsetLeft - n.offsetLeft - (n.clientWidth - a.offsetWidth) / 2; } if (!n._r) { n._r = 1; n.addEventListener('scroll', () => abasFim(n), { passive: true }); } abasFim(n); }), 30); };
addEventListener('DOMContentLoaded', () => { new MutationObserver(abasVer).observe(corpo, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-current', 'aria-selected', 'aria-pressed'] }); addEventListener('resize', abasVer); abasVer(); });

/* ---------------- recado, pergunta e folha ---------------- */
let rec = null, tRec;
const camada = () => [...D.querySelectorAll('dialog[open]')].pop() || corpo;   // por cima da janela que estiver aberta
function aviso(texto, o) {
  o = o || {}; clearTimeout(tRec); if (rec) rec.remove();
  rec = el('div', 'recado' + (o.erro ? ' erro' : ''), `<span>${esc(texto)}</span>${o.desfazer ? '<button type="button" data-d>Desfazer</button>' : ''}${o.erro ? `<button type="button" data-x aria-label="Fechar">${icone('fechar')}</button>` : ''}`);
  rec.setAttribute('role', o.erro ? 'alert' : 'status'); camada().append(rec); const eu = rec;
  if (o.desfazer) rec.querySelector('[data-d]').onclick = () => { eu.remove(); o.desfazer(); };
  if (o.erro) rec.querySelector('[data-x]').onclick = () => eu.remove();
  tRec = setTimeout(() => eu.remove(), o.erro ? 15000 : o.desfazer ? 8000 : 4500);
}
function folha({ titulo, html, aoFechar, larga, classe }) {
  const d = el('dialog', 'folha' + (larga ? ' larga' : '') + (classe ? ' ' + classe : ''), `<header><h2 tabindex="-1" autofocus>${esc(titulo)}</h2><button type="button" data-fechar aria-label="Fechar">${icone('fechar')}</button></header><div class="dentro">${html || ''}</div>`);
  d.setAttribute('aria-label', titulo); if (aoFechar) d.dataset.guarda = '1'; corpo.append(d); let fechada = false, indo = false;
  const fechar = async certo => { if (fechada || indo) return; indo = true;
    if (certo !== true && aoFechar) { try { if (await aoFechar() === false) { indo = false; return; } } catch (e) { console.error(e); indo = false; return; } }
    fechada = true; if (rec && d.contains(rec)) corpo.append(rec); d.close(); d.remove(); };
  d.addEventListener('cancel', ev => { if (ev.target !== d) return; ev.preventDefault(); fechar(); });
  d.addEventListener('close', () => { if (fechada) return; fechada = true; if (rec && d.contains(rec)) corpo.append(rec); d.remove(); if (aoFechar) aoFechar(); });   // o voltar do Android fecha sozinho na segunda vez
  d.querySelector('[data-fechar]').onclick = () => fechar();
  d.addEventListener('mousedown', ev => { if (ev.target === d && !d.querySelector('input,textarea,select')) { const r = d.getBoundingClientRect(); if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) fechar(); } });
  d.showModal(); return { el: d, fechar };
}
const pergunta = o => new Promise(ok => { let r = false; const fim = () => { ok(r); };
  const f = folha({ titulo: o.titulo, html: `${o.texto ? `<p>${esc(o.texto).replace(/\n/g, '<br>')}</p>` : ''}<div class="pes"><button type="button" class="bt" data-n>${esc(o.nao || 'Cancelar')}</button><button type="button" class="bt ${o.perigo ? 'perigo' : 'principal'}" data-s>${esc(o.sim || 'Sim')}</button></div>`, aoFechar: fim });
  f.el.querySelector('[data-n]').onclick = () => f.fechar(); f.el.querySelector('[data-s]').onclick = () => { r = true; f.fechar(); }; });

/* ---------------- trabalho aberto, troca de versão e saída ---------------- */
const guardas = []; let mexeu = false;
D.addEventListener('input', ev => { if (!(ev.target.type === 'search')) mexeu = true; }, true);
const guardar = fn => { guardas.push(fn); return () => { const i = guardas.indexOf(fn); if (i >= 0) guardas.splice(i, 1); }; };
// tudo guardado (ou nada aberto)? Folha aberta com algo escrito e sem ninguém para guardar: pergunta
async function largar(texto) {
  for (const g of [...guardas]) { try { if (await g() === false) return false; } catch (e) { console.error(e); aviso('Não deu para guardar o que está aberto. Salve antes de continuar.', { erro: true }); return false; } }
  if (!guardas.length && mexeu && D.querySelector('dialog.folha[open]')) return pergunta({ titulo: 'Há algo aberto nesta tela', texto: 'O que ainda não foi salvo pode se perder.', sim: texto, nao: 'Continuar aqui' });
  return true;
}
async function trocarVersao() { if (await largar('Trocar assim mesmo')) V.trocar(); }
async function sair() { if (await largar('Sair assim mesmo')) NV.sair(); }

/* ---------------- sem sinal ---------------- */
let conferiu = false; const semApto = () => ['risco', 'concretagem', 'fachada', 'asbuilt'].includes(FERRAMENTA);
async function sinal() {
  if (!semEl || !NV) return; const fora = !navigator.onLine, n = NV.naoEnviadas ? await NV.naoEnviadas() : 0;
  
  // onde se fala de apartamento, a faixa diz quando não dá para saber quem foi modificado
  const M = OBRA && !semApto() && sabe(), duvida = M && !M.certo && (fora || conferiu) ? (M.em ? ` Modificados como estavam em ${NV.horaDe(M.em)}.` : ' Este aparelho não tem a lista dos modificados.') + ' Antes de começar um serviço, pergunte à Engenharia.' : '';
  semEl.hidden = !fora && !n && !duvida; if (semEl.hidden) return;
  const m = window.Marcas ? Marcas.minhas() : [], pede = m.filter(o => o.erro), so = m.length === n;
  // a marca recusada espera a pessoa: o aviso leva à obra e ao dia dela
  if (pede.length && !fora) { semEl.innerHTML = icone('alerta', 'p') + `<span>${pede.length === 1 ? 'Um serviço do dia precisa' : pede.length + ' serviços do dia precisam'} da sua resposta. <a href="${esc(link('planejamento.html?obra=' + encodeURIComponent(pede[0].obra) + '&aba=hoje&dia=' + pede[0].row.dia))}">Abrir Serviços do dia</a></span>`; return; }
  // alteração que o banco recusou não sai sozinha: o aviso leva direto a ela
  const rec = !fora && window.PendFila ? (await PendFila.minhas()).filter(o => o.erro) : [];
  if (rec.length) { const o = rec[0], k = new Set(rec.map(x => x.id)).size; semEl.innerHTML = icone('alerta', 'p') + `<span>${k === 1 ? '1 alteração não foi aceita.' : k + ' alterações não foram aceitas.'} <a href="${esc(link((o.op === 'ciente' ? 'personalizacoes' : 'pendencias') + '.html?obra=' + encodeURIComponent(o.obra) + '&p=' + encodeURIComponent(o.id)))}">Ver</a></span>`; return; }
  const parada = window.PendFila && PendFila.parada, reg = n === 1 ? '1 registro' : n + ' registros';
  semEl.innerHTML = icone(fora ? 'alerta' : 'enviar', 'p') + `<span>${fora ? 'Sem sinal.' + (n ? ` ${reg} neste aparelho, ${n === 1 ? 'vai' : 'vão'} sozinho${n === 1 ? '' : 's'} quando o sinal voltar.` : '') : !n ? 'O banco não respondeu.' : `${reg} esperando para ir. ${so || FERRAMENTA === 'pendencias' ? parada ? 'Esperando sinal.' : 'Enviando…' : 'Abra Pendências para enviar.'}`}${duvida}</span>`;
}

/* ---------------- quem tem acesso ----------------
   Só o administrador lê a lista de pessoas; para os outros não dá para saber, e as telas não afirmam que o aviso chegou. */
let COM_ACESSO = null;
async function lerAcessos() {
  if (!NV || !NV.admin || !OBRA) return; const { data, error } = await NV.todas(() => NV.cliente.from('membros').select('email,perfil,disciplinas,obras').in('perfil', ['campo', 'seguranca']).order('email')); if (error) return console.warn('acessos', error);
  COM_ACESSO = new Set(data.filter(m => (m.obras || []).includes(OBRA)).flatMap(m => m.disciplinas || [])); }
const semLogin = oficio => !!oficio && !!COM_ACESSO && !COM_ACESSO.has(oficio);   // true só quando é certo

/* ---------------- apartamentos modificados ---------------- */
// a lista, a cópia do aparelho e o "não sei" são do nuvem.js, iguais nas duas versões
const modificados = obra => NV.modificados(obra || OBRA), sabe = () => NV ? NV.modsAgora(OBRA) : Object.assign(new Map(), { certo: false });
const naoSei = m => NV.naoSei(m || sabe());
const PROVA = (q => +q.get('v') ? q.get('ap') : null)(new URLSearchParams(location.search));   // veio do QR da placa: só apartamento modificado tem placa
const seloDentro = apto => { const m = sabe(), x0 = m.get(String(apto)), x = x0 && x0.situacao !== 'original' || !m.certo && String(apto) === PROVA, nao = !x && !m.certo; return [x ? 'ap mod' : nao ? 'ap nsei' : 'ap', esc(apto) + (x ? '<span class="so-leitor">, modificado</span>' : nao ? '<span aria-hidden="true">?</span><span class="so-leitor">, não sei se é modificado</span>' : '')]; };
function selo(apto, attr) { const [c, t] = seloDentro(apto); return `<b class="${c}" data-selo="${esc(apto)}" ${attr || ''}>${t}</b>`; }
// a resposta chegou depois do desenho: acerta os números que já estão na tela
D.addEventListener('obra-mods', ev => { if (ev.detail !== OBRA) return; D.querySelectorAll('[data-selo]').forEach(b => { const [c, t] = seloDentro(b.dataset.selo); if (b.classList.contains('mod') !== / mod/.test(c) || b.classList.contains('nsei') !== / nsei/.test(c)) { b.classList.toggle('mod', / mod/.test(c)); b.classList.toggle('nsei', / nsei/.test(c)); b.innerHTML = t; } }); sinal(); });

/* ---------------- papel e QR ---------------- */
const FOLHAS = { A4: '210mm 297mm', A3: '297mm 420mm', A5: '148mm 210mm', meia: '210mm 148mm' };
async function imprimir(html, o) {
  o = o || {}; let t = (FOLHAS[o.folha] || FOLHAS.A4); if (o.deitada) t = t.split(' ').reverse().join(' ');
  D.getElementById('impresso')?.remove(); const d = el('div', '', html + (OBRA && !semApto() && !sabe().certo ? `<p class="nsei-papel">Impresso sem confirmar os modificados${sabe().em ? ', como estavam em ' + NV.horaDe(sabe().em) : ''}. Antes de começar, pergunte à Engenharia.</p>` : '')), st = el('style'); d.id = 'impresso'; st.textContent = `@page{size:${t};margin:${o.margem || '10mm'}}`; d.append(st); corpo.append(d);
  await Promise.all([...d.querySelectorAll('img')].map(i => i.decode().catch(() => {}))); if (D.fonts) await D.fonts.ready;
  corpo.classList.add('imprimindo'); const titulo = D.title; if (o.nome) D.title = o.nome;
  await new Promise(ok => { const fim = () => { corpo.classList.remove('imprimindo'); D.title = titulo; ok(); }; window.addEventListener('afterprint', fim, { once: true }); window.print(); });
}
async function qr(texto, lado) {
  if (!window.qrcode) await (window.AppObra ? AppObra.lib('https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js') : Promise.reject(Error('sem app.js')));
  const q = window.qrcode(0, 'M'); q.addData(texto); q.make(); const s = q.createSvgTag({ cellSize: 1, margin: 0, scalable: true });
  return s.replace('<svg ', `<svg role="img" aria-label="Código QR" shape-rendering="crispEdges" ${lado ? `style="width:${esc(lado)};height:${esc(lado)}" ` : ''}`);
}

/* ---------------- tutorial ---------------- */
const TUT = 'obra-tutorial', vistos = () => localStorage.getItem(TUT) === 'nao' ? 'nao' : ler(TUT, {}), chaveTut = () => V.pagina + (MAIS() ? '-mais' : INICIO && !OBRA ? '-obras' : '');
const alvoDe = s => [...D.querySelectorAll(s)].find(e => { const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(e).visibility !== 'hidden'; });
function tutorial(pedido) {
  const passos = (window.TUTORIAL || []).filter(p => !p.alvo || alvoDe(p.alvo)); if (!passos.length) { if (pedido) aviso('Esta tela não tem tutorial.'); return; }
  let n = 0; const d = el('dialog', 'tutorial', '<div class="tut-luz"></div><section class="tut-fala" aria-live="polite"></section>'), luz = d.firstChild, fala = d.lastChild; d.setAttribute('aria-label', 'Tutorial');
  const fim = pulou => { window.removeEventListener('resize', lugar); const v = vistos(); if (pulou) localStorage.setItem(TUT, 'nao'); else if (v !== 'nao') { v[chaveTut()] = 1; por(TUT, v); } d.close(); d.remove(); };
  const lugar = () => { const a = passos[n].alvo && alvoDe(passos[n].alvo), W = innerWidth, H = innerHeight, h = fala.offsetHeight, w = fala.offsetWidth; luz.classList.toggle('sem', !a);
    if (!a) { Object.assign(luz.style, { left: W / 2 + 'px', top: H / 2 + 'px', width: 0, height: 0 }); Object.assign(fala.style, { left: (W - w) / 2 + 'px', top: Math.max(12, (H - h) / 2) + 'px' }); return; }
    const r = a.getBoundingClientRect(), f = 6, L = Math.max(5, r.left - f), T = Math.max(5, r.top - f), R = Math.min(W - 5, r.right + f), B = Math.min(H - 5, r.bottom + f);
    Object.assign(luz.style, { left: L + 'px', top: T + 'px', width: R - L + 'px', height: B - T + 'px' });
    // embaixo, em cima, ao lado; se não couber em nenhum, no pé da tela
    let x = Math.min(Math.max(12, L), W - w - 12), y; if (B + 14 + h < H - 8) y = B + 14; else if (T - 14 - h > 8) y = T - 14 - h; else { y = Math.max(8, Math.min(T, H - h - 12)); if (R + 14 + w < W) x = R + 14; else if (L - 14 - w > 0) x = L - 14 - w; else y = H - h - 12; }
    Object.assign(fala.style, { left: x + 'px', top: y + 'px' }); };
  const ir = k => { if (k < 0) return; if (k >= passos.length) return fim(); n = k; const p = passos[n], a = p.alvo && alvoDe(p.alvo), ult = n === passos.length - 1;
    if (a && getComputedStyle(a).position !== 'fixed' && !a.closest('.lado,.baixo,.cel-topo')) a.scrollIntoView({ block: 'center' });
    fala.innerHTML = `<h2 tabindex="-1">${esc(p.titulo)}</h2><p>${esc(p.texto)}</p><div class="tut-pontos" role="img" aria-label="Passo ${n + 1} de ${passos.length}">${passos.map((_, i) => `<i class="${i === n ? 'e' : i < n ? 'foi' : ''}"></i>`).join('')}</div>
      <div class="pes">${ult ? '' : '<button type="button" class="bt limpo" data-t="p">Pular tutorial</button>'}${n ? '<button type="button" class="bt" data-t="v">Voltar</button>' : ''}<button type="button" class="bt principal" data-t="a">${ult ? 'Pronto' : 'Avançar'}</button></div>`;
    fala.querySelectorAll('[data-t]').forEach(b => b.onclick = () => b.dataset.t === 'p' ? fim(true) : ir(n + (b.dataset.t === 'v' ? -1 : 1)));
    lugar(); requestAnimationFrame(lugar); fala.querySelector('h2').focus({ preventScroll: true }); };
  d.addEventListener('cancel', ev => { ev.preventDefault(); fim(true); });   // pular vale para todas as telas; "Ver tutorial", em Mais, liga de novo
  d.addEventListener('keydown', ev => { if (ev.key === 'ArrowRight' || (ev.key === 'Enter' && !ev.target.closest('button'))) { ev.preventDefault(); ir(n + 1); } else if (ev.key === 'ArrowLeft') ir(n - 1); });
  window.addEventListener('resize', lugar); corpo.append(d); d.showModal(); ir(0);
}
// na primeira visita: espera a página desenhar o primeiro alvo e nada estar aberto por cima
async function primeiraVisita() {
  if (D.readyState === 'loading') await new Promise(ok => D.addEventListener('DOMContentLoaded', ok, { once: true }));   // a página define TUTORIAL depois deste arquivo
  const pedido = new URLSearchParams(location.search).has('tutorial'), v = vistos(); if (!window.TUTORIAL || (!pedido && (v === 'nao' || v[chaveTut()]))) return;
  if (pedido) { const u = new URL(location.href); u.searchParams.delete('tutorial'); history.replaceState(null, '', u); }
  for (let i = 0; i < 40; i++) { const a = TUTORIAL.find(p => p.alvo); if ((!a || alvoDe(a.alvo)) && !D.querySelector('dialog[open]')) { await new Promise(r => setTimeout(r, 350)); if (!D.querySelector('dialog[open]')) tutorial(); return; } await new Promise(r => setTimeout(r, 250)); }
}
const verTutoriais = () => { por(TUT, {}); location.href = link('index.html?obra=' + encodeURIComponent(OBRA) + '&tutorial=1'); };

/* ---------------- avisos neste aparelho (Web Push) ---------------- */
const VAPID = (window.MAPA_CONFIG || {}).vapidPublica || '';
const b64u8 = s => Uint8Array.from(atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function estadoAvisos() {
  if (!VAPID || !('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) return { st: 'sem' };
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(r, 4000))]); if (!reg) return { st: 'sem' };
  const sub = await reg.pushManager.getSubscription().catch(() => null); return { st: sub ? 'ativo' : Notification.permission === 'denied' ? 'negado' : 'inativo', reg, sub };
}
const OQUE = { campo: 'Pendência nova ou reprovada do seu ofício, a resposta às suas sugestões e um aviso por dia com as vencidas.', engenharia: 'Sugestão para avaliar, pendência marcada como corrigida e um resumo às 8h, com as vencidas.', seguranca: 'Pendência de segurança para avaliar, as marcadas como corrigidas e um aviso por dia com as vencidas.' };
OQUE.admin = OQUE.engenharia;
async function avisos() {
  const f = folha({ titulo: 'Avisos', html: '<p class="fraco">Verificando…</p>' }), d = f.el.querySelector('.dentro'), e = await estadoAvisos(), A = window.AppObra || {}, ios = A.ehIOS && !A.instalado();
  const txt = ios ? 'No iPhone, abra pelo Safari, toque em Compartilhar e em Adicionar à Tela de Início. Depois entre pelo ícone novo e volte aqui.' : e.st === 'sem' ? 'Este navegador não recebe avisos. Use o Chrome ou o Edge.' : e.st === 'negado' ? 'Os avisos estão bloqueados. Toque no cadeado ao lado do endereço, em Notificações, e permita.' : e.st === 'ativo' ? 'Ligados neste aparelho.' : 'Desligados neste aparelho.';
  d.innerHTML = `<p><b class="${e.st === 'ativo' ? 'certo' : ''}">${txt}</b></p><p class="fraco">${OQUE[EU.perfil] || 'O que muda no seu trabalho.'}</p><p class="pare" role="alert" hidden></p><div class="pes">${ios || e.st === 'sem' || e.st === 'negado' ? '' : e.st === 'ativo' ? '<button type="button" class="bt" data-off>Desligar</button><button type="button" class="bt principal" data-teste>Enviar teste</button>' : '<button type="button" class="bt principal" data-on>Ligar avisos</button>'}</div>`;
  const falha = t => { const p = d.querySelector('[role=alert]'); p.hidden = false; p.textContent = t; }, liga = (s, fn) => { const b = d.querySelector(s); if (b) b.onclick = async () => { b.disabled = true; try { await fn(); } catch (x) { falha('Não deu certo: ' + (x.message || x)); } b.disabled = false; }; }, sb = NV.cliente;
  liga('[data-on]', async () => { if (await Notification.requestPermission() !== 'granted') return falha('A permissão não foi dada.');
    const sub = await e.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u8(VAPID) }), j = sub.toJSON(), { error } = await sb.rpc('push_registrar', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_ua: navigator.userAgent });
    if (error) { await sub.unsubscribe().catch(() => {}); throw error; } f.fechar(true); aviso('Avisos ligados neste aparelho.'); });
  liga('[data-off]', async () => { const { error } = await sb.rpc('push_remover', { p_endpoint: e.sub.endpoint }); if (error) throw error; await e.sub.unsubscribe(); f.fechar(true); aviso('Avisos desligados neste aparelho.'); });
  liga('[data-teste]', async () => { const { data, error } = await sb.functions.invoke('notificar', { body: { tipo: 'teste', site: location.origin + V.raiz + comObra('pendencias') } }); if (error) throw error; if (!data || !data.enviados) throw Error('nenhum aparelho seu está inscrito.'); aviso('Teste enviado. Chega em alguns segundos.'); });
}

/* ---------------- início ---------------- */
const pronta = (async () => {
  cabeca(); if (!pagina.innerHTML.trim()) pagina.innerHTML = '<p class="carregando">Carregando…</p>';
  NV = await (window.NUVEM_PRONTA || Promise.resolve(null)); if (!NV) { pagina.innerHTML = '<div class="vazio"><h2>Sem conexão com o banco</h2><p>Recarregue a página.</p></div>'; throw Error('sem banco'); }
  const email = String(NV.usuario.email || '').toLowerCase();
  EU = { obra: null, obras: [], perfil: NV.perfil, cargo: NV.perfilNome, email, nome: NV.pessoas.nome(email), ver: NV.podeVer, edita: NV.podeEditar, nv: NV, sb: NV.cliente };
  if (!OBRA && !INICIO) { location.replace(link('index.html')); return new Promise(() => {}); }
  // obras: a cópia do aparelho abre na hora; a lista de verdade chega por trás
  const guard = ler('casca_obras_' + email, null), rede = NV.obras.listar().then(l => { por('casca_obras_' + email, l); return l; });
  let l = guard; if (!l || (OBRA && !l.some(o => o.id === OBRA))) l = await rede.catch(e => { console.warn(e); return guard; });
  else rede.then(n => { EU.obras = n; const o = n.find(x => x.id === OBRA); if (o && EU.obra && o.nome !== EU.obra.nome) { Object.assign(EU.obra, o); desenharMenu(); } }).catch(() => {});
  EU.falhou = !l; EU.obras = l || []; EU.obra = EU.obras.find(o => o.id === OBRA) || (OBRA && !l ? { id: OBRA, nome: OBRA } : null); EU.obrasRede = rede;
  montar(); if (OBRA && EU.obra) { por('obra-ultima', OBRA); topo({ titulo: (MENU.find(f => f && f[0] === atual) || {})[2] || 'Início' }); }
  if (OBRA && !EU.obra) { quadro.querySelectorAll('.topo,.baixo').forEach(x => x.hidden = true); pagina.innerHTML = `<div class="vazio"><h2>Obra não encontrada</h2><p>Ela não existe mais ou não está liberada para você.</p><a class="bt principal" href="${link('index.html?obras=1')}">Ver as obras</a></div>`; return new Promise(() => {}); }
  if (!window.Marcas) { const m = el('script'); m.src = 'marcas.js'; m.onload = sinal; D.head.append(m); }   // manda de qualquer página as marcas do serviço do dia que esperavam sinal
  sinal(); addEventListener('online', sinal); addEventListener('offline', sinal); D.addEventListener('visibilitychange', () => { if (!D.hidden) sinal(); });
  if (OBRA) NV.modificados(OBRA).then(() => { conferiu = true; sinal(); });
  setTimeout(primeiraVisita, 0); return EU;
})();
pronta.catch(e => console.warn('casca:', e.message));

window.Casca = { camada: x => CAMADAS.push(x), camadas, voltarTela, voltarPara, posicao: () => pos.i, pronta, lerAcessos, semLogin, topo, icone, aviso, pergunta, folha, modificados, naoSei, selo, imprimir, qr, guardar, link, endereco: h => location.origin + V.raiz + h, contar, avisos, sair, trocarVersao, tutorial: () => tutorial(true), verTutoriais, sinal, esc, MENU };
})();
