/* =====================================================================
   Editor da placa da área: as partes em lista, a placa à vista mudando junto.
   Tudo por toque, sem arrastar. O que se edita aqui fica em area.placa (formato em
   risco-placa.js); quem abre é o risco.js, que passa o mapa, a pessoa e a lista da Segurança.
   ===================================================================== */
(function () {
'use strict';
const D = document, { esc, icone } = Casca, Z_MIN = .7;   // .7: a menor letra da placa fica com 9 pt e as instruções com 13,5 pt

/* ---------------- imagens ---------------- */
const PRONTAS = new Map();   // arquivo + cor -> imagem já no tom do papel
async function abrirImagem(u) { const im = new Image(); im.src = u; await im.decode(); return im; }
function tela(im, max) { const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = D.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k)); const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); return [c, x]; }
async function reduzir(arq) { const u = URL.createObjectURL(arq); try { const [c] = tela(await abrirImagem(u), 1600), b = await new Promise(r => c.toBlob(r, 'image/jpeg', .8)); if (!b) throw Error('imagem'); return b; } finally { URL.revokeObjectURL(u); } }
// em preto, a foto escura viraria um borrão: vira cinza e o tom mais escuro e o mais claro vão até as pontas
async function noTom(u, cor) {
  const [c, x] = tela(await abrirImagem(u), 1200); if (cor) return c.toDataURL('image/jpeg', .85);
  const d = x.getImageData(0, 0, c.width, c.height), p = d.data, h = new Uint32Array(256), n = p.length / 4; for (let i = 0; i < p.length; i += 4) h[p[i] = Math.round(p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11)]++;
  let a = 0, b = 255, s = 0; while (a < 254 && (s += h[a]) < n * .02) a++; s = 0; while (b > a + 1 && (s += h[b]) < n * .02) b--;
  // foto que continua escura no meio clareia um pouco: tinta preta em papel comum fecha os cinzas
  let meio = 0, m = 0; while (m < 255 && (meio += h[m]) < n / 2) m++; const g = Math.min(1, Math.max(.55, Math.log(.5) / Math.log(Math.min(.95, Math.max(.05, (m - a) / (b - a))))));
  for (let i = 0; i < p.length; i += 4) p[i] = p[i + 1] = p[i + 2] = 255 * Math.pow(Math.min(1, Math.max(0, (p[i] - a) / (b - a))), g);
  x.putImageData(d, 0, 0); return c.toDataURL('image/jpeg', .85);
}
async function imagens(blocos, cor, soltas) {
  const m = new Map(); await Promise.all(blocos.filter(b => b.k === 'img' && !b.fora && b.asset).map(async b => { const k = (cor ? 'c' : 'p') + b.asset;
    try { if (!PRONTAS.has(k)) { const so = soltas && soltas.get(b.asset), u = so ? URL.createObjectURL(so) : await Nuvem.blobUrl(b.asset); PRONTAS.set(k, await noTom(u, cor)); if (so) URL.revokeObjectURL(u); } m.set(b.asset, PRONTAS.get(k)); } catch (e) { console.warn('imagem da placa', e); } }));
  return m;
}

/* ---------------- a folha ---------------- */
const NOME = { cab: 'Título', riscos: 'Riscos', sim: 'Proteções e símbolos', passos: 'O que fazer', livre: 'Texto', img: 'Foto ou imagem', rod: 'Rodapé' };
const curto = t => { t = String(t || '').trim(); return t.length > 34 ? t.slice(0, 32).trim() + '…' : t; };
function dizParte(blocos, p, d) { const [n, i] = String(p).split('.'), b = blocos[n], x = i != null && b.itens[i];
  if (x) return b.k === 'riscos' ? 'o risco "' + curto(Placa.textoRisco(x, d.GBY).nome) + '"' : b.k === 'sim' ? 'o símbolo "' + curto(Placa.nomeSim(x)) + '"' : 'a instrução "' + curto(x.t) + '"';
  return b.k === 'img' ? 'a imagem' + (b.leg ? ' "' + curto(b.leg) + '"' : '') : b.k === 'livre' ? 'o texto "' + curto(b.t || b.texto) + '"' : 'a parte "' + (b.t || NOME[b.k]) + '"'; }
// ctx: { M, C, PROT, quando, pavLink }. Devolve a folha, se coube e o que passou do fim
async function montarPlaca(ctx, a, blocos, papel, soltas) {
  const { M, C } = ctx; await M.fontsReady(); const img = await imagens(blocos, !!papel.cor, soltas);
  const d = { obra: C.obra.nome, pav: a.pav, area: a, blocos, GBY: M.GBY, cor: !!papel.cor, folha: papel.folha, img, contato: ctx.PROT && ctx.PROT.contato, data: ctx.quando(a), qr: await Casca.qr(ctx.endereco(a)) };
  const m = D.createElement('div'); m.className = 'medir'; m.innerHTML = Placa.placa(d); D.body.append(m); await Promise.all([...m.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
  // texto comprido: diminui até caber na folha, sem passar do mínimo; o resto é dito, nunca cortado
  const c = m.querySelector('.meio'), h1 = m.querySelector('h1'), cabe = () => c.scrollHeight <= c.clientHeight + 1; let z = 1;
  if (h1 && h1.textContent.length > 26) h1.style.fontSize = Math.max(24, 40 * 26 / h1.textContent.length) + 'pt';
  while (!cabe() && z > Z_MIN) { z = Math.max(Z_MIN, +(z - .04).toFixed(2)); c.style.setProperty('--z', z); }
  let passou = []; if (!cabe()) { const fim = c.getBoundingClientRect().bottom + 1; passou = [...c.querySelectorAll('[data-p]')].filter(e => e.getBoundingClientRect().bottom > fim && ![...e.querySelectorAll('[data-p]')].length).map(e => dizParte(blocos, e.dataset.p, d)); if (!passou.length) { const u = [...c.querySelectorAll('[data-p]')].pop(); passou = [u ? dizParte(blocos, u.dataset.p, d) : 'o fim da placa']; } }
  const semFoto = blocos.some(b => b.k === 'img' && !b.fora && !img.has(b.asset)), html = m.innerHTML; m.remove(); return { html, cabe: !passou.length, passou, semFoto };
}

/* ---------------- a janela ---------------- */
function abrir(ctx, id) {
  const { M, C } = ctx, a = JSON.parse(JSON.stringify(M.areaById(id) || null)); if (!a) return;
  const ed = ctx.edita, at = Placa.atual(a, ctx.PROT), abertura = JSON.stringify(a.placa || null), soltas = new Map(), limpo = b => JSON.stringify(Placa.gravavel(a, b)), eraAssim = limpo(at.blocos);
  let E = { blocos: at.blocos, lista: false, sug: false }, aberto = '', vez = 0, coube = false; const antes = [];
  const novaSug = !a.placa && !Placa.protecoes(a, ctx.PROT).de && Placa.ordenados(a).length;   // a Segurança ainda não escreveu nada destes riscos
  const mudou = () => limpo(E.blocos) !== eraAssim || E.lista && !!a.placa;
  const f = Casca.folha({ titulo: 'Placa: ' + (a.titulo || 'área sem título'), larga: true, classe: 'ed-placa', aoFechar: async () => !(ed && mudou()) || Casca.pergunta({ titulo: 'Fechar sem salvar?', texto: 'O que você mudou nesta placa se perde.', sim: 'Fechar sem salvar', nao: 'Continuar editando', perigo: true }), html: `
    ${at.mudou.length ? `<div class="pe-aviso" role="status"><b>O mapa mudou depois desta placa</b><ul>${at.mudou.map(t => `<li>${esc(t)}</li>`).join('')}</ul><p>${ed ? 'O que estava escrito continua. Confira e salve.' : 'Peça para a Segurança conferir a placa.'}</p></div>` : ''}
    <div class="placa-dlg"><div class="pe-ver"><p class="msg err" id="plMsg" role="alert"></p><div class="previa" id="plVer" aria-label="Como a placa vai sair"></div><button type="button" class="bt limpo" data-grande aria-pressed="false">Ver maior</button></div>
    <div class="dentro2">${ed ? `<div class="pe-barra"><button type="button" class="bt" data-desf disabled>${icone('desfazer', 'p')}Desfazer</button><button type="button" class="bt" data-sug>${novaSug ? 'Começar por uma sugestão' : 'Voltar à sugestão'}</button></div>
      <p class="atencao" data-aviso hidden><b>Sugestão. Confira e corrija: ao salvar ou imprimir, a placa fica com o seu nome.</b></p><ol class="pe-l" id="plL"></ol>
      <div class="fld"><span class="l">Acrescentar</span><div class="pe-mais"><button type="button" class="bt" data-m="sim">Proteção ou símbolo</button><button type="button" class="bt" data-m="passo">Instrução</button><button type="button" class="bt" data-m="livre">Texto livre</button><button type="button" class="bt" data-m="foto">Foto da câmera</button><button type="button" class="bt" data-m="img">Imagem da galeria</button></div></div>
      <input type="file" id="plFoto" accept="image/*" capture="environment" hidden><input type="file" id="plImg" accept="image/*" hidden>` : '<p class="fraco">Quem muda a placa é a Segurança ou a Engenharia.</p>'}
      ${ctx.doPapel}</div></div>
    <div class="pes"><button type="button" class="bt" data-n>Cancelar</button>${ed ? '<button type="button" class="bt" data-salvar>Salvar</button>' : ''}<button type="button" class="bt principal" data-ok>${icone('imprimir', 'p')}Imprimir a placa</button></div>` });
  const q = s => f.el.querySelector(s), papel = () => ctx.lerPapel(f.el), dado = { GBY: M.GBY, obra: C.obra.nome, pav: a.pav, area: a, contato: ctx.PROT && ctx.PROT.contato };

  /* a placa à vista */
  async function ver() { const n = ++vez, r = await montarPlaca(ctx, a, E.blocos, papel(), soltas); if (n !== vez || !f.el.isConnected) return; const rola = q('#plVer').scrollTop; q('#plVer').innerHTML = r.html; q('#plVer').scrollTop = rola; marcar(); coube = r.cabe && !r.semFoto;
    q('#plMsg').textContent = r.passou.length ? `Não coube na folha: ${r.passou.join(', ')}. Encurte ou tire alguma parte${E.blocos.some(b => b.k === 'img' && !b.fora) ? ', ou diminua a imagem' : ''}.` : r.semFoto ? 'A imagem não carregou. Confira a internet e abra a placa de novo.' : ''; botoes(); }
  const verJa = () => { clearTimeout(ver.t); ver.t = setTimeout(() => ver().catch(e => console.error('placa', e)), 180); };
  function botoes() { q('[data-ok]').disabled = !coube; if (!ed) return; q('[data-salvar]').disabled = !(mudou() || at.mudou.length); q('[data-desf]').disabled = !antes.length; q('[data-aviso]').hidden = !E.sug; }
  function marcar() { f.el.querySelectorAll('.previa .aqui').forEach(e => e.classList.remove('aqui')); const e = aberto && q(`.previa [data-p="${aberto}"]`); if (!e) return; e.classList.add('aqui');
    const v = q('#plVer'), r = e.getBoundingClientRect(), k = v.getBoundingClientRect(); if (r.top < k.top || r.bottom > k.bottom) v.scrollTop += r.top - k.top - Math.max(0, (k.height - r.height) / 2); }   // a prévia pequena acompanha a parte aberta

  /* mudar: guarda como estava, para o Desfazer */
  const lembra = () => { antes.push(JSON.stringify([E, aberto])); if (antes.length > 60) antes.shift(); };
  function mexe(fn) { lembra(); fn(); E.lista = false; lista(); verJa(); }

  /* a lista das partes */
  const campo = (id, nome, v, o = {}) => `<div class="fld"><label for="pe_${id}">${nome}</label>${o.longo ? `<textarea id="pe_${id}" data-c="${id}" rows="3">${esc(v)}</textarea>` : `<input id="pe_${id}" data-c="${id}" value="${esc(v)}"${o.auto != null ? ` placeholder="${esc(o.auto)}"` : ''}>`}</div>`;
  const mover = (p, sobe, desce, tira = 'Tirar da placa') => `<div class="pe-b">${sobe ? `<button type="button" class="bt" data-sobe="${p}">Subir</button>` : ''}${desce ? `<button type="button" class="bt" data-desce="${p}">Descer</button>` : ''}<button type="button" class="bt perigo" data-tira="${p}">${tira}</button></div>`;
  const volta = p => `<button type="button" class="bt" data-volta="${p}">Pôr de volta</button>`;
  const quantos = (b, um, varios) => { const n = Placa.vivos(b.itens).length; return n ? n + ' ' + (n === 1 ? um : varios) : ''; };
  const resumo = b => b.k === 'cab' ? Placa.textoCab(b, dado).titulo : b.k === 'riscos' ? quantos(b, 'risco', 'riscos') : b.k === 'sim' ? Placa.vivos(b.itens).map(Placa.nomeSim).join(', ') : b.k === 'passos' ? quantos(b, 'instrução', 'instruções') : b.k === 'livre' ? b.t || b.texto : b.k === 'img' ? b.leg || 'Sem legenda' : 'Telefones e QR';
  const nomeItem = (b, x) => b.k === 'riscos' ? Placa.textoRisco(x, M.GBY).nome : b.k === 'sim' ? Placa.nomeSim(x) : b.k === 'passos' ? x.t || 'Instrução em branco' : Placa.textoRod(x, dado).r || 'Linha nova';
  const vizinho = (l, i, s) => { for (let j = i + s; j >= 0 && j < l.length; j += s) if (!l[j].fora) return j; return -1; };
  const meioDe = () => E.blocos.map((b, i) => i).filter(i => !['cab', 'rod'].includes(E.blocos[i].k));   // o título fica em cima e o rodapé embaixo
  const vizBloco = (n, s) => { const l = meioDe().filter(i => i === n || !E.blocos[i].fora), i = l.indexOf(n) + s; return ['cab', 'rod'].includes(E.blocos[n].k) || i < 0 || i >= l.length ? -1 : l[i]; };
  function formItem(b, x, p) {
    if (b.k === 'riscos') { const g = Placa.vivos(b.itens)[0] === x, t = Placa.textoRisco(x, M.GBY, g), au = Placa.textoRisco({ g: x.g, ag: x.ag, i: x.i }, M.GBY, g); return campo('nome', 'Nome do risco na placa', t.nome, { auto: au.nome }) + campo('det', 'Detalhe', t.det, { auto: au.det }); }
    if (b.k === 'sim') return `<div class="pe-s">${Placa.desenhoEpi(x.s)}<button type="button" class="bt" data-troca="${p}">Trocar o símbolo</button></div>` + campo('nome', 'Nome embaixo do símbolo', Placa.nomeSim(x), { auto: Placa.nomeSim({ s: x.s }) });
    if (b.k === 'passos') return campo('t', 'Instrução', x.t, { longo: true });
    const t = Placa.textoRod(x, dado); return campo('r', 'O que é', t.r) + campo('v', 'Nome ou telefone', t.v);
  }
  function formBloco(b, n) { const l = b.itens || [];
    return (b.k === 'cab' ? campo('titulo', 'Título', Placa.textoCab(b, dado).titulo, { auto: a.titulo || 'Área de risco' }) + campo('sub', 'Linha de baixo', Placa.textoCab(b, dado).sub, { auto: C.obra.nome + ', ' + a.pav }) : '')
      + (['sim', 'passos', 'livre'].includes(b.k) ? campo('t', b.k === 'livre' ? 'Título, se quiser' : 'Título desta parte, se quiser', b.t || '') : '') + (b.k === 'livre' ? campo('texto', 'Texto', b.texto || '', { longo: true }) : '')
      + (b.k === 'img' ? `<div class="fld"><span class="l">Tamanho</span><div class="conta" role="group" aria-label="Tamanho da imagem">${[['p', 'Pequena'], ['m', 'Média'], ['g', 'Grande']].map(([v, t]) => `<button type="button" data-tam="${v}" aria-pressed="${(b.tam || 'm') === v}">${t}</button>`).join('')}</div></div>` + campo('leg', 'Legenda', b.leg || '') + '<div class="pe-b"><button type="button" class="bt" data-outra="foto">Trocar pela câmera</button><button type="button" class="bt" data-outra="img">Trocar pela galeria</button></div>' : '')
      + (l.length ? `<ol class="pe-i">${l.map((x, i) => { const p = n + '.' + i, on = aberto === p; return `<li class="${x.fora ? 'fora' : ''}${on ? ' on' : ''}"><div class="pe-c"><button type="button" class="pe-n" data-abre="${p}" aria-expanded="${on}">${b.k === 'sim' ? Placa.desenhoEpi(x.s) : ''}<span>${esc(nomeItem(b, x))}${x.novo ? '<small class="atencao">Risco novo no mapa</small>' : x.saiu ? '<small class="atencao">Saiu do mapa</small>' : ''}${x.fora ? '<small>Fora da placa</small>' : ''}</span></button>${x.fora ? volta(p) : ''}</div>${on && !x.fora ? `<div class="pe-f">${formItem(b, x, p)}${mover(p, vizinho(l, i, -1) >= 0, vizinho(l, i, 1) >= 0)}</div>` : ''}</li>`; }).join('')}</ol>` : '')
      + (b.k === 'rod' ? '<button type="button" class="bt" data-linha>Acrescentar telefone ou contato</button>' : '') + mover(n, vizBloco(n, -1) >= 0, vizBloco(n, 1) >= 0, 'Tirar esta parte inteira'); }
  function lista(foco) { if (!ed) return; const onde = aberto.split('.')[0];
    q('#plL').innerHTML = E.blocos.map((b, n) => { const on = onde === String(n); return `<li class="${b.fora ? 'fora' : ''}${on ? ' on' : ''}" data-b="${n}"><div class="pe-c"><button type="button" class="pe-n" data-abre="${n}" aria-expanded="${on && !b.fora}"><span><b>${esc(NOME[b.k])}</b><small>${b.fora ? 'Fora da placa' : esc(curto(resumo(b)) || 'Nada ainda')}</small></span></button>${b.fora ? volta(n) : ''}</div>${on && !b.fora ? `<div class="pe-f">${formBloco(b, n)}</div>` : ''}</li>`; }).join(''); botoes(); marcar();
    if (foco) { const e = q('#plL .pe-i .on .pe-f') || q('#plL .on'); if (e) { e.scrollIntoView({ block: 'nearest' }); const c = foco === 'texto' && e.querySelector('input,textarea'); if (c) c.focus(); } } }
  const pega = p => { const [n, i] = String(p).split('.'), b = E.blocos[n]; return { n: +n, i: i == null ? -1 : +i, b, x: i == null ? b : b.itens[i] }; };
  const antesDoRod = () => { const r = E.blocos.findIndex(b => b.k === 'rod'); return r < 0 ? E.blocos.length : r; };
  const bota = b => { const n = antesDoRod(); E.blocos.splice(n, 0, b); return n; };

  /* escolher símbolo */
  const escolher = so => new Promise(ok => { let r = null; const g = Casca.folha({ titulo: 'Escolha o símbolo', larga: true, aoFechar: () => ok(r), html: Placa.GRUPOS.map(([k, t]) => `<section><h3>${t}</h3><div class="pe-g">${Placa.simbolos(k).map(s => `<button type="button" data-s="${s}">${Placa.desenhoEpi(s)}<span>${esc(s === 'geral' ? 'Outra proteção, você dá o nome' : Placa.nomeSim({ s }))}</span></button>`).join('')}</div></section>`).join('') }); g.el.classList.add('so-sim'); g.el.addEventListener('click', ev => { const b = ev.target.closest('[data-s]'); if (b) { r = b.dataset.s; g.fechar(); } }); });
  async function acrescentar(m) {
    if (m === 'sim') { const s = await escolher(); if (!s) return; const obr = Placa.ehObr(s);
      mexe(() => { let n = E.blocos.findIndex(b => b.k === 'sim' && !b.fora && (b.itens.length ? Placa.ehObr(b.itens[0].s) : !!b.t) === obr); if (n < 0) { const depois = E.blocos.reduce((u, b, i) => b.k === 'sim' || b.k === 'riscos' ? i : u, 0); n = depois + 1; E.blocos.splice(n, 0, { k: 'sim', t: obr ? 'Só entre usando' : '', itens: [] }); }
        const l = E.blocos[n].itens, ja = s === 'geral' ? -1 : l.findIndex(x => x.s === s); if (ja >= 0) delete l[ja].fora; else l.push(s === 'geral' ? { s, nome: 'Outra proteção' } : { s }); aberto = n + '.' + (ja >= 0 ? ja : l.length - 1); }); lista('texto'); }
    else if (m === 'passo') { mexe(() => { let n = E.blocos.findIndex(b => b.k === 'passos' && !b.fora); if (n < 0) n = bota({ k: 'passos', itens: [] }); E.blocos[n].itens.push({ t: '' }); aberto = n + '.' + (E.blocos[n].itens.length - 1); }); lista('texto'); }
    else if (m === 'livre') { mexe(() => { aberto = '' + bota({ k: 'livre', t: '', texto: '' }); }); lista('texto'); }
    else { trocaImg = -1; q(m === 'foto' ? '#plFoto' : '#plImg').click(); }
  }
  let trocaImg = -1;
  async function veioImagem(ev) { const arq = ev.target.files[0], n = trocaImg; ev.target.value = ''; if (!arq) return; q('#plMsg').textContent = 'Preparando a imagem…';
    try { const b = await reduzir(arq), k = 'nova:' + crypto.randomUUID(); soltas.set(k, b); mexe(() => { if (n >= 0) E.blocos[n].asset = k; else aberto = '' + bota({ k: 'img', asset: k, leg: '', tam: 'm' }); }); lista('texto'); } catch (e) { console.warn(e); q('#plMsg').textContent = 'Esta imagem não abriu. Escolha outra.'; } }

  if (ed) {
    q('#plFoto').onchange = q('#plImg').onchange = veioImagem;
    let escrevendo = '';   // um passo do Desfazer por campo, não por letra
    f.el.addEventListener('focusout', () => { escrevendo = ''; });
    q('#plL').addEventListener('input', ev => { const c = ev.target.dataset.c; if (!c) return; const { b, x } = pega(aberto), v = ev.target.value; if (escrevendo !== aberto + c) { lembra(); escrevendo = aberto + c; }
      // igual ao que o mapa diz: não guarda, para continuar acompanhando o mapa
      const auto = ev.target.placeholder; if (auto && (v === auto || !v.trim())) delete x[c]; else x[c] = v; E.lista = false; const no = ev.target.closest('li').querySelector('.pe-n span'), t = no && no.firstChild; if (t && x !== b && ['nome', 't', 'r'].includes(c)) t.textContent = nomeItem(b, x); botoes(); verJa(); });
    // campo vazio volta a mostrar o que vem do mapa
    q('#plL').addEventListener('change', ev => { if (ev.target.placeholder && !ev.target.value.trim()) ev.target.value = ev.target.placeholder; });
    q('#plL').addEventListener('click', async ev => { const t = ev.target.closest('button'); if (!t) return; const d = t.dataset;
      if (d.abre != null) { const p = d.abre, x = pega(p); if (x.x.fora) return; aberto = aberto === p ? (x.i >= 0 ? '' + x.n : '') : p; if (x.i < 0 && aberto === '' + x.n && t.getAttribute('aria-expanded') === 'true') aberto = ''; lista(1); }
      else if (d.tira != null) mexe(() => { const o = pega(d.tira); if (o.b.k === 'passos' && o.i >= 0 && !String(o.x.t).trim()) o.b.itens.splice(o.i, 1); else o.x.fora = true; aberto = o.i >= 0 ? '' + o.n : ''; });
      else if (d.volta != null) mexe(() => { const o = pega(d.volta); delete o.x.fora; aberto = '' + d.volta; });
      else if (d.sobe != null || d.desce != null) { mexe(() => { const s = d.sobe != null ? -1 : 1, o = pega(s < 0 ? d.sobe : d.desce), l = o.i >= 0 ? o.b.itens : E.blocos, i = o.i >= 0 ? o.i : o.n, j = o.i >= 0 ? vizinho(l, i, s) : vizBloco(i, s); if (j < 0) return; const [x] = l.splice(i, 1); l.splice(j, 0, x); aberto = o.i >= 0 ? o.n + '.' + j : '' + j; }); lista(1); const n = q(`[data-${d.sobe != null ? 'sobe' : 'desce'}="${aberto}"]`) || q(`[data-abre="${aberto}"]`); if (n) n.focus(); }
      else if (d.tam) mexe(() => { pega(aberto).b.tam = d.tam; });
      else if (d.outra) { trocaImg = pega(aberto).n; q(d.outra === 'foto' ? '#plFoto' : '#plImg').click(); }
      else if (d.linha != null) { mexe(() => { const o = pega(aberto); o.b.itens.push({ r: '', v: '' }); aberto = o.n + '.' + (o.b.itens.length - 1); }); lista('texto'); }
      else if (d.troca != null) { const s = await escolher(); if (s) mexe(() => { pega(d.troca).x.s = s; }); } });
    f.el.querySelectorAll('[data-m]').forEach(b => b.onclick = () => acrescentar(b.dataset.m));
    q('[data-desf]').onclick = () => { if (!antes.length) return; [E, aberto] = JSON.parse(antes.pop()); lista(1); verJa(); };
    q('[data-sug]').onclick = async () => { const s = Placa.sugestao(a, ctx.PROT); if ((a.placa || mudou()) && !await Casca.pergunta({ titulo: 'Voltar à sugestão?', texto: `A placa volta a ser montada com ${s.daLista ? 'a lista da Segurança' : 'os textos de sugestão'}. Textos, símbolos e imagens que você pôs saem. Dá para desfazer antes de fechar.`, sim: 'Voltar à sugestão' })) return; mexe(() => { E.blocos = s.blocos; E.sug = !s.daLista; aberto = ''; }); E.lista = s.daLista; q('[data-sug]').textContent = 'Voltar à sugestão'; botoes(); };
  }
  // tocar na placa abre a parte na lista
  q('#plVer').addEventListener('click', ev => { const e = ev.target.closest('[data-p]'); if (!ed || !e) return; aberto = e.dataset.p; lista(1); });
  q('[data-grande]').onclick = ev => { const g = f.el.classList.toggle('grande'); ev.currentTarget.setAttribute('aria-pressed', g); ev.currentTarget.textContent = g ? 'Ver menor' : 'Ver maior'; };
  ctx.ligarPapel(f.el); f.el.addEventListener('click', ev => { if (ev.target.closest('[data-op]')) verJa(); });

  // true: salvou ou não havia o que salvar; false: não salvou e tudo continua aqui; null: outra pessoa mudou, a pergunta já abriu
  async function salvar() {
    if (!ed || !mudou() && !at.mudou.length) return true; const agora = M.areaById(id); if (!agora) { q('#plMsg').textContent = 'Outra pessoa excluiu esta área. Copie o que precisar antes de fechar.'; return false; }
    try { for (const b of E.blocos) if (b.k === 'img' && soltas.has(b.asset)) { const r = await M.Store.assets.upload(soltas.get(b.asset)); soltas.delete(b.asset); b.asset = r.id; } } catch (e) { console.warn(e); q('#plMsg').textContent = 'A imagem não subiu e a placa não foi salva. Confira a internet e tente de novo. Tudo o que você fez continua aqui.'; return false; }
    // shortcut: imagem tirada da placa continua guardada, porque revisões e cópias da área podem usar a mesma; sai ao apagar todo o mapa
    const na = M.clone(agora); if (E.lista) delete na.placa; else na.placa = Object.assign(Placa.gravavel(a, E.blocos), { por: C.email, em: new Date().toISOString() });
    if (JSON.stringify(agora.placa || null) !== abertura) na.atualizado = a.atualizado || '-';   // a placa mudou enquanto esta estava aberta: o salvar pergunta
    const ok = await M.Store.saveArea(na); if (ok === false) q('#plMsg').textContent = 'A placa não foi salva. Confira a internet e tente de novo. Tudo o que você fez continua aqui.'; if (ok) M.afterDataChange(); return ok;
  }
  const trava = v => f.el.querySelectorAll('.pes .bt').forEach(b => { b.disabled = v; });
  if (ed) q('[data-salvar]').onclick = async () => { trava(true); const ok = await salvar(); if (ok === false) { trava(false); return; } f.fechar(true); if (ok) { M.select({ k: 'a', id }); Casca.aviso('Placa salva.'); } };
  q('[data-ok]').onclick = async () => { const p = papel(); trava(true); const ok = await salvar(); if (ok === false) { trava(false); return; } if (ok === null) { f.fechar(true); return; }
    const x = M.areaById(id) || a, r = await montarPlaca(ctx, x, ed ? E.blocos : at.blocos, p, soltas); f.fechar(true); if (ed) M.select({ k: 'a', id }); await Casca.imprimir(r.html, { folha: p.folha, margem: '0', nome: 'Placa de risco, ' + (a.titulo || 'área') }); };
  q('[data-n]').onclick = () => f.fechar(); lista(); botoes(); ver();
}
window.EditorPlaca = { abrir, montarPlaca };
})();
