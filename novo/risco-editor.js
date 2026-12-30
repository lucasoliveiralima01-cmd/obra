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
function tela(im, max, fundo = '#fff') { const w = im.naturalWidth || 400, h = im.naturalHeight || 400, k = Math.min(1, max / Math.max(w, h)), c = D.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); const x = c.getContext('2d', { willReadFrequently: true }); if (fundo) { x.fillStyle = fundo; x.fillRect(0, 0, c.width, c.height); } x.drawImage(im, 0, 0, c.width, c.height); return [c, x]; }
// ícone fica em PNG, com o transparente; foto vira JPEG
async function reduzir(arq, icone) { const u = URL.createObjectURL(arq); try { const im = await abrirImagem(u), [c] = icone ? tela(im, 600, '') : tela(im, 1600), b = await new Promise(r => icone ? c.toBlob(r, 'image/png') : c.toBlob(r, 'image/jpeg', .8)); if (!b) throw Error('imagem'); return b; } finally { URL.revokeObjectURL(u); } }
// ícone no papel: em preto vira cinza com o contraste cheio; desenho claro e transparente sumiria no branco, então escurece ou ganha fundo
async function iconeNoTom(u, cor, forma) {
  const [c, x] = tela(await abrirImagem(u), 500, ''), W = c.width, H = c.height, d = x.getImageData(0, 0, W, H), p = d.data; let a = 255, b = 0, soma = 0, n = 0, vaza = 0;
  const luz = i => p[i] * .3 + p[i + 1] * .59 + p[i + 2] * .11; for (let i = 0; i < p.length; i += 4) { if (p[i + 3] < 128) { vaza++; continue; } const l = luz(i); a = Math.min(a, l); b = Math.max(b, l); soma += l; n++; }
  const alfa = vaza > W * H * .02, clara = alfa && n && soma / n > 190, liso = b - a < 40, canto = [[0, 0], [W - 1, 0], [0, H - 1], [W - 1, H - 1]].every(([X, Y]) => { const i = (Y * W + X) * 4; return p[i + 3] < 128 || luz(i) > 235; });
  const cls = clara && forma === 'c' ? 'fundo' : !alfa && !canto ? 'cheia' : '', vira = clara && forma !== 'c';
  if (!cor || vira || cls === 'fundo') { for (let i = 0; i < p.length; i += 4) { let l = alfa && liso ? (cls === 'fundo' ? 255 : 0) : (luz(i) - a) / Math.max(1, b - a) * 255; if (vira && !liso) l = 255 - l; p[i] = p[i + 1] = p[i + 2] = Math.min(255, Math.max(0, l)); } x.putImageData(d, 0, 0); }
  return { src: c.toDataURL('image/png'), cls };
}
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
  const m = new Map(), usa = async (asset, chave, faz) => { const k = (cor ? 'c' : 'p') + chave;
    try { if (!PRONTAS.has(k)) { const so = soltas && soltas.get(asset), u = so ? URL.createObjectURL(so) : await Nuvem.blobUrl(asset); try { PRONTAS.set(k, await faz(u)); } finally { if (so) URL.revokeObjectURL(u); } } m.set(chave, PRONTAS.get(k)); } catch (e) { console.warn('imagem da placa', e); } };
  await Promise.all(blocos.flatMap(b => b.fora ? [] : b.k === 'img' && b.asset ? [usa(b.asset, b.asset, u => noTom(u, cor))] : b.k === 'sim' ? Placa.vivos(b.itens).filter(x => x.s === 'img').map(x => usa(x.asset, Placa.chaveIcone(x), u => iconeNoTom(u, cor, x.forma))) : []));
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
  const d = { obra: C.obra.nome, pav: a.pav, area: a, blocos, GBY: M.GBY, cor: !!papel.cor, folha: papel.folha, deitada: papel.deitada, img, contato: ctx.PROT && ctx.PROT.contato, data: ctx.quando(a), qr: await Casca.qr(ctx.endereco(a)) };
  const m = D.createElement('div'); m.className = 'medir'; m.innerHTML = Placa.placa(d); D.body.append(m); await Promise.all([...m.querySelectorAll('img')].map(i => i.decode().catch(() => {})));
  // texto comprido: diminui até caber na folha, sem passar do mínimo; o resto é dito, nunca cortado
  // mede sempre a A4, que a A3 só amplia. Em pé, o tamanho desenhado é o maior; deitada, cada lado cresce até onde der
  m.firstElementChild.classList.remove('a3'); const cols = [...m.querySelectorAll('.col')], h1 = m.querySelector('h1'), cabe = c => c.scrollHeight <= c.clientHeight + 1, LETRAS = papel.deitada ? 40 : 26; let passou = [];
  if (h1 && h1.textContent.length > LETRAS) h1.style.fontSize = Math.max(24, 40 * LETRAS / h1.textContent.length) + 'pt';
  // palavra nunca parte: o nome do símbolo diminui a letra; nos outros textos a coluna cresce menos. Só parte a que não cabe numa linha inteira
  const parte = e => e.scrollWidth > e.clientWidth + 1, nomes = c => { for (const o of c.querySelectorAll('.ob')) { o.style.removeProperty('--n'); const l = [...o.querySelectorAll('figcaption')]; let n = parseFloat(getComputedStyle(l[0]).fontSize) * .75; while (l.some(parte) && n > 7) { n -= .5; o.style.setProperty('--n', n + 'pt'); } } };
  const ajusta = c => { let z = papel.deitada ? 1.4 : 1; const poe = () => { c.style.setProperty('--z', z); nomes(c); }, menos = min => { z = Math.max(min, +(z - .04).toFixed(2)); poe(); }; c.classList.add('inteira'); poe();
    while (z > 1 && [...c.querySelectorAll('b,h2,li span')].some(parte)) menos(1);
    while (!cabe(c) && z > Z_MIN) menos(Z_MIN); c.classList.remove('inteira'); return cabe(c); };
  // deitada e cheia: a coluna que não coube ganha largura da outra
  const lados = papel.deitada && cols.length === 2 ? [1.42, 1.7, 2, 2.3, 1.2, 1] : [1.42]; let deu = false;
  for (const l of lados) { cols[0].style.setProperty('--lado', l); if (deu = cols.map(ajusta).every(Boolean)) break; } if (!deu && lados.length > 1) { cols[0].style.setProperty('--lado', 1.42); cols.forEach(ajusta); }
  for (const c of cols) {
    if (cabe(c)) continue; const fim = c.getBoundingClientRect().bottom + 1, todas = [...c.querySelectorAll('[data-p]')].filter(e => !e.querySelector('[data-p]')), l = todas.filter(e => e.getBoundingClientRect().bottom > fim); passou.push(...(l.length ? l : todas.slice(-1)).map(e => dizParte(blocos, e.dataset.p, d))); }
  if (papel.folha === 'A3') m.firstElementChild.classList.add('a3');
  const semFoto = blocos.some(b => !b.fora && (b.k === 'img' ? !img.has(b.asset) : b.k === 'sim' && Placa.vivos(b.itens).some(x => x.s === 'img' && !img.has(Placa.chaveIcone(x))))), html = m.innerHTML; m.remove(); return { html, cabe: !passou.length, passou, semFoto, img };
}

/* ---------------- a janela ---------------- */
function abrir(ctx, id) {
  const { M, C } = ctx, a = JSON.parse(JSON.stringify(M.areaById(id) || null)); if (!a) return;
  const ed = ctx.edita, at = Placa.atual(a, ctx.PROT), abertura = JSON.stringify(a.placa || null), soltas = new Map(), limpo = b => JSON.stringify(Placa.gravavel(a, b)), eraAssim = limpo(at.blocos);
  const deitava = !!(a.placa || {}).deitada, feita = !!(a.placa && (a.placa.blocos || a.placa.epi || a.placa.texto));   // a placa pode ter só a escolha da folha
  let E = { blocos: at.blocos, lista: false, sug: false, deitada: deitava }, aberto = '', vez = 0, coube = false, IMG = new Map(); const antes = [];
  const novaSug = !feita && !Placa.protecoes(a, ctx.PROT).de && Placa.ordenados(a).length;   // a Segurança ainda não escreveu nada destes riscos
  const textos = () => limpo(E.blocos) !== eraAssim, mudou = () => textos() || E.lista && feita || E.deitada !== deitava;
  const f = Casca.folha({ titulo: 'Placa: ' + (a.titulo || 'área sem título'), larga: true, classe: 'ed-placa', aoFechar: async () => !(ed && mudou()) || Casca.pergunta({ titulo: 'Fechar sem salvar?', texto: 'O que você mudou nesta placa se perde.', sim: 'Fechar sem salvar', nao: 'Continuar editando', perigo: true }), html: `
    ${at.mudou.length ? `<div class="pe-aviso" role="status"><b>O mapa mudou depois desta placa</b><ul>${at.mudou.map(t => `<li>${esc(t)}</li>`).join('')}</ul><p>${ed ? 'O que estava escrito continua. Confira e salve.' : 'Peça para a Segurança conferir a placa.'}</p></div>` : ''}
    <div class="placa-dlg"><div class="pe-ver"><p class="msg err" id="plMsg" role="alert"></p><div class="previa" id="plVer" aria-label="Como a placa vai sair"></div><button type="button" class="bt limpo" data-grande aria-pressed="false">Ver maior</button></div>
    <div class="dentro2">${ctx.doPapel(`<div class="fld"><span class="l">Folha</span><div class="conta" role="group" aria-label="Folha">${[['', 'Retrato'], ['1', 'Paisagem']].map(([v, t]) => `<button type="button" data-deit="${v}">${t}</button>`).join('')}</div></div>`)}${ed ? `<div class="pe-barra"><button type="button" class="bt" data-desf disabled>${icone('desfazer', 'p')}Desfazer</button><button type="button" class="bt" data-sug>${novaSug ? 'Começar por uma sugestão' : 'Voltar à sugestão'}</button></div>
      <p class="atencao" data-aviso hidden><b>Sugestão. Confira e corrija: ao salvar ou imprimir, a placa fica com o seu nome.</b></p><ol class="pe-l" id="plL"></ol>
      <div class="fld"><span class="l">Acrescentar</span><div class="pe-mais"><button type="button" class="bt" data-m="sim">Proteção ou símbolo</button><button type="button" class="bt" data-m="passo">Instrução</button><button type="button" class="bt" data-m="livre">Texto livre</button><details><summary>Imagem maior, com legenda</summary><div><button type="button" class="bt" data-m="foto">Foto da câmera</button><button type="button" class="bt" data-m="img">Imagem da galeria</button></div></details></div></div>
      <input type="file" id="plFoto" accept="image/*" capture="environment" hidden><input type="file" id="plImg" accept="image/*" hidden><input type="file" id="plIc" accept="image/*" hidden>` : '<p class="fraco">Quem muda a placa é a Segurança ou a Engenharia.</p>'}
      </div></div>
    <div class="pes"><button type="button" class="bt" data-n>Cancelar</button>${ed ? '<button type="button" class="bt" data-salvar>Salvar</button>' : ''}<button type="button" class="bt principal" data-ok>${icone('imprimir', 'p')}Imprimir a placa</button></div>` });
  const q = s => f.el.querySelector(s), papel = () => Object.assign(ctx.lerPapel(f.el), { deitada: E.deitada }), dado = { GBY: M.GBY, obra: C.obra.nome, pav: a.pav, area: a, contato: ctx.PROT && ctx.PROT.contato };

  /* a placa à vista */
  async function ver() { const n = ++vez, r = await montarPlaca(ctx, a, E.blocos, papel(), soltas), outra = r.passou.length && (await montarPlaca(ctx, a, E.blocos, Object.assign(papel(), { deitada: !E.deitada }), soltas)).cabe; if (n !== vez || !f.el.isConnected) return; const rola = q('#plVer').scrollTop; q('#plVer').innerHTML = r.html; q('#plVer').scrollTop = rola; IMG = r.img; icones(); marcar(); coube = r.cabe && !r.semFoto;
    q('#plMsg').textContent = r.passou.length ? `Não coube na folha: ${r.passou.join(', ')}. ${outra ? `Em ${E.deitada ? 'retrato' : 'paisagem'} cabe. Ou encurte` : 'Encurte'} ou tire alguma parte${E.blocos.some(b => b.k === 'img' && !b.fora) ? ', ou diminua a imagem' : ''}.` : r.semFoto ? 'A imagem não carregou. Confira a internet e abra a placa de novo.' : ''; botoes(); }
  const verJa = () => { clearTimeout(ver.t); ver.t = setTimeout(() => ver().catch(e => console.error('placa', e)), 180); };
  const icones = () => f.el.querySelectorAll('#plL [data-ic]').forEach(e => { const u = IMG.get(e.dataset.ic); if (u && !e.firstChild) { e.innerHTML = `<img src="${u.src}" alt="">`; if (u.cls) e.classList.add(u.cls); } });
  function botoes() { f.el.classList.toggle('deitada', E.deitada); f.el.querySelectorAll('[data-deit]').forEach(b => b.setAttribute('aria-pressed', !!b.dataset.deit === E.deitada)); q('[data-ok]').disabled = !coube; if (!ed) return; q('[data-salvar]').disabled = !(mudou() || at.mudou.length); q('[data-desf]').disabled = !antes.length; q('[data-aviso]').hidden = !E.sug; }
  function marcar() { f.el.querySelectorAll('.previa .aqui').forEach(e => e.classList.remove('aqui')); const e = aberto && q(`.previa [data-p="${aberto}"]`); if (!e) return; e.classList.add('aqui');
    const v = q('#plVer'), r = e.getBoundingClientRect(), k = v.getBoundingClientRect(); if (r.top < k.top || r.bottom > k.bottom) v.scrollTop += r.top - k.top - Math.max(0, (k.height - r.height) / 2); }   // a prévia pequena acompanha a parte aberta

  /* mudar: guarda como estava, para o Desfazer */
  const lembra = () => { antes.push(JSON.stringify([E, aberto])); if (antes.length > 60) antes.shift(); };
  function mexe(fn) { lembra(); fn(); E.lista = false; lista(); verJa(); }

  /* a lista das partes */
  const campo = (id, nome, v, o = {}) => `<div class="fld"><label for="${o.id || 'pe_' + id}">${nome}</label>${o.longo ? `<textarea id="pe_${id}" data-c="${id}" rows="3">${esc(v)}</textarea>` : `<input id="${o.id || 'pe_' + id}" data-c="${id}" value="${esc(v)}"${o.auto != null ? ` placeholder="${esc(o.auto)}"` : ''}>`}</div>`;
  const mover = (p, sobe, desce, nome, tira = 'Tirar da placa') => `<div class="pe-b">${sobe ? `<button type="button" class="bt" data-sobe="${p}" aria-label="Subir: ${esc(nome)}">Subir</button>` : ''}${desce ? `<button type="button" class="bt" data-desce="${p}" aria-label="Descer: ${esc(nome)}">Descer</button>` : ''}<button type="button" class="bt perigo" data-tira="${p}" aria-label="${tira}: ${esc(nome)}">${tira}</button></div>`;
  const volta = p => `<button type="button" class="bt" data-volta="${p}">Pôr de volta</button>`;
  const quantos = (b, um, varios) => { const n = Placa.vivos(b.itens).length, fora = b.itens.length - n; return n ? n + ' ' + (n === 1 ? um : varios) + (fora ? ', ' + fora + ' fora da placa' : '') : ''; };
  const resumo = b => b.k === 'cab' ? Placa.textoCab(b, dado).titulo : b.k === 'riscos' ? quantos(b, 'risco', 'riscos') : b.k === 'sim' ? Placa.vivos(b.itens).map(x => nomeItem(b, x)).join(', ') : b.k === 'passos' ? quantos(b, 'instrução', 'instruções') : b.k === 'livre' ? b.t || b.texto : b.k === 'img' ? b.leg || 'Sem legenda' : 'Telefones e QR';
  const nomeItem = (b, x) => b.k === 'riscos' ? Placa.textoRisco(x, M.GBY).nome : b.k === 'sim' ? Placa.nomeSim(x) || 'Imagem sem nome' : b.k === 'passos' ? x.t || 'Instrução em branco' : Placa.textoRod(x, dado).r || 'Linha nova';
  const vizinho = (l, i, s) => { for (let j = i + s; j >= 0 && j < l.length; j += s) if (!l[j].fora) return j; return -1; };
  const meioDe = () => E.blocos.map((b, i) => i).filter(i => !['cab', 'rod'].includes(E.blocos[i].k));   // o título fica em cima e o rodapé embaixo
  const vizBloco = (n, s) => { const l = meioDe().filter(i => i === n || !E.blocos[i].fora), i = l.indexOf(n) + s; return ['cab', 'rod'].includes(E.blocos[n].k) || i < 0 || i >= l.length ? -1 : l[i]; };
  function formItem(b, x, p) {
    if (b.k === 'riscos') { const g = Placa.vivos(b.itens)[0] === x, t = Placa.textoRisco(x, M.GBY, g), au = Placa.textoRisco({ g: x.g, ag: x.ag, i: x.i }, M.GBY, g); return campo('nome', 'Nome do risco na placa', t.nome, { auto: au.nome }) + campo('det', 'Detalhe', t.det, { auto: au.det }); }
    if (b.k === 'sim') return `<div class="pe-s">${Placa.desenho(x, IMG)}<button type="button" class="bt" data-troca="${p}">Trocar o símbolo</button></div>${x.s === 'img' ? `<div class="fld"><span class="l">Como aparece</span><div class="conta" role="group" aria-label="Como aparece">${[['c', 'Em círculo'], ['', 'Como veio']].map(([v, t]) => `<button type="button" data-forma="${v}" aria-pressed="${(x.forma || '') === v}">${t}</button>`).join('')}</div></div>` : ''}` + campo('nome', 'Nome embaixo do símbolo', Placa.nomeSim(x), { auto: Placa.nomeSim({ s: x.s }) });
    if (b.k === 'passos') return campo('t', 'Instrução', x.t, { longo: true });
    const t = Placa.textoRod(x, dado); return campo('r', 'O que é', t.r) + campo('v', 'Nome ou telefone', t.v);
  }
  function formBloco(b, n) { const l = b.itens || [];
    return (b.k === 'cab' ? campo('titulo', 'Título', Placa.textoCab(b, dado).titulo, { auto: a.titulo || 'Área de risco' }) + campo('sub', 'Linha de baixo', Placa.textoCab(b, dado).sub, { auto: C.obra.nome + ', ' + a.pav }) : '')
      + (['sim', 'passos', 'livre'].includes(b.k) ? campo('t', b.k === 'livre' ? 'Título, se quiser' : 'Título desta parte, se quiser', b.t || '', { id: 'peb_t' }) : '') + (b.k === 'livre' ? campo('texto', 'Texto', b.texto || '', { longo: true }) : '')
      + (b.k === 'img' ? `<div class="fld"><span class="l">Tamanho</span><div class="conta" role="group" aria-label="Tamanho da imagem">${[['p', 'Pequena'], ['m', 'Média'], ['g', 'Grande']].map(([v, t]) => `<button type="button" data-tam="${v}" aria-pressed="${(b.tam || 'm') === v}">${t}</button>`).join('')}</div></div>` + campo('leg', 'Legenda', b.leg || '') + '<div class="pe-b"><button type="button" class="bt" data-outra="foto">Trocar pela câmera</button><button type="button" class="bt" data-outra="img">Trocar pela galeria</button></div>' : '')
      + (l.length ? `<ol class="pe-i">${l.map((x, i) => { const p = n + '.' + i, on = aberto === p; return `<li class="${x.fora ? 'fora' : ''}${on ? ' on' : ''}"><div class="pe-c"><button type="button" class="pe-n" data-abre="${p}" aria-expanded="${on}">${b.k === 'sim' ? Placa.desenho(x, IMG) : ''}<span>${esc(nomeItem(b, x))}${x.novo ? '<small class="atencao">Risco novo no mapa</small>' : x.saiu ? '<small class="atencao">Saiu do mapa</small>' : ''}${x.fora ? '<small>Fora da placa</small>' : ''}</span></button>${x.fora ? volta(p) : ''}</div>${on && !x.fora ? `<div class="pe-f">${formItem(b, x, p)}${mover(p, vizinho(l, i, -1) >= 0, vizinho(l, i, 1) >= 0, nomeItem(b, x))}</div>` : ''}</li>`; }).join('')}</ol>` : '')
      + (b.k === 'rod' ? '<button type="button" class="bt" data-linha>Acrescentar telefone ou contato</button>' : '') + mover(n, vizBloco(n, -1) >= 0, vizBloco(n, 1) >= 0, NOME[b.k], 'Tirar esta parte inteira'); }
  function lista(foco) { if (!ed) return; const onde = aberto.split('.')[0], at = D.activeElement, k = q('#plL').contains(at) && [...at.attributes].find(x => x.name.startsWith('data-'));
    q('#plL').innerHTML = E.blocos.map((b, n) => { const on = onde === String(n); return `<li class="${b.fora ? 'fora' : ''}${on ? ' on' : ''}" data-b="${n}"><div class="pe-c"><button type="button" class="pe-n" data-abre="${n}" aria-expanded="${on && !b.fora}"><span><b>${esc(NOME[b.k])}</b><small>${b.fora ? 'Fora da placa' : esc(curto(resumo(b)) || 'Nada ainda')}</small></span></button>${b.fora ? volta(n) : ''}</div>${on && !b.fora ? `<div class="pe-f">${formBloco(b, n)}</div>` : ''}</li>`; }).join(''); botoes(); marcar();
    if (foco) { const e = q('#plL .pe-i .on .pe-f') || q('#plL .on'); if (e) { e.scrollIntoView({ block: 'nearest' }); const c = foco === 'texto' && e.querySelector('input,textarea'); if (c) c.focus(); } }
    // a lista é refeita a cada mudança: quem usa teclado continua no mesmo botão, ou no da parte aberta
    if (k && !q('#plL').contains(D.activeElement)) { const e = q(`#plL [${k.name}="${k.value}"]`) || q(`#plL [data-volta="${k.value}"]`) || q(`#plL [data-abre="${aberto}"]`); if (e) e.focus({ preventScroll: true }); } }
  const pega = p => { const [n, i] = String(p).split('.'), b = E.blocos[n]; return { n: +n, i: i == null ? -1 : +i, b, x: i == null ? b : b.itens[i] }; };
  const antesDoRod = () => { const r = E.blocos.findIndex(b => b.k === 'rod'); return r < 0 ? E.blocos.length : r; };
  const bota = b => { const n = antesDoRod(); E.blocos.splice(n, 0, b); return n; };

  /* escolher símbolo */
  const escolher = so => new Promise(ok => { let r = null; const g = Casca.folha({ titulo: 'Escolha o símbolo', larga: true, aoFechar: () => ok(r), html: Placa.GRUPOS.map(([k, t]) => `<section><h3>${t}</h3><div class="pe-g">${Placa.simbolos(k).map(s => `<button type="button" data-s="${s}">${Placa.desenhoEpi(s)}<span>${esc(s === 'geral' ? 'Outra proteção, você dá o nome' : Placa.nomeSim({ s }))}</span></button>`).join('')}</div></section>`).join('') + '<section><h3>Não achou o símbolo?</h3><button type="button" class="bt" data-s="img">Usar uma imagem minha</button></section>' }); g.el.classList.add('so-sim'); g.el.addEventListener('click', ev => { const b = ev.target.closest('[data-s]'); if (b) { r = b.dataset.s; g.fechar(); } }); });
  // na mesma fileira das proteções
  function botaSim(x) {
    mexe(() => { let n = E.blocos.findIndex(b => b.k === 'sim' && !b.fora); if (n < 0) { n = E.blocos.reduce((u, b, i) => b.k === 'riscos' ? i : u, 0) + 1; E.blocos.splice(n, 0, { k: 'sim', t: Placa.SO, itens: [] }); }
      const l = E.blocos[n].itens, ja = x.nome != null || x.asset ? -1 : l.findIndex(y => y.s === x.s); if (ja >= 0) delete l[ja].fora; else l.push(x); aberto = n + '.' + (ja >= 0 ? ja : l.length - 1); }); lista('texto');
  }
  async function acrescentar(m) {
    if (m === 'sim') { const s = await escolher(); if (s === 'img') { trocaImg = ''; q('#plIc').click(); } else if (s) botaSim(s === 'geral' ? { s, nome: 'Outra proteção' } : { s }); }
    else if (m === 'passo') { mexe(() => { let n = E.blocos.findIndex(b => b.k === 'passos' && !b.fora); if (n < 0) n = bota({ k: 'passos', itens: [] }); E.blocos[n].itens.push({ t: '' }); aberto = n + '.' + (E.blocos[n].itens.length - 1); }); lista('texto'); }
    else if (m === 'livre') { mexe(() => { aberto = '' + bota({ k: 'livre', t: '', texto: '' }); }); lista('texto'); }
    else { trocaImg = -1; q(m === 'foto' ? '#plFoto' : '#plImg').click(); }
  }
  let trocaImg = -1;
  async function veioImagem(ev) { const arq = ev.target.files[0], n = trocaImg; ev.target.value = ''; if (!arq) return; q('#plMsg').textContent = 'Preparando a imagem…';
    try { const b = await reduzir(arq), k = 'nova:' + crypto.randomUUID(); soltas.set(k, b); mexe(() => { if (n >= 0) E.blocos[n].asset = k; else aberto = '' + bota({ k: 'img', asset: k, leg: '', tam: 'm' }); }); lista('texto'); } catch (e) { console.warn(e); q('#plMsg').textContent = 'Esta imagem não abriu. Escolha outra.'; } }

  // o ícone que o sistema não tem: trocaImg vazio é um novo; com lugar, troca o desenho e guarda o nome
  async function veioIcone(ev) { const arq = ev.target.files[0], p = trocaImg; ev.target.value = ''; if (!arq) return;
    try { const b = await reduzir(arq, true), k = 'nova:' + crypto.randomUUID(); soltas.set(k, b); if (p) mexe(() => { Object.assign(pega(p).x, { s: 'img', asset: k, forma: 'c' }); }); else botaSim({ s: 'img', asset: k, forma: 'c' }); } catch (e) { console.warn(e); q('#plMsg').textContent = 'Esta imagem não abriu. Escolha outra.'; } }

  if (ed) {
    q('#plIc').onchange = veioIcone;
    q('#plFoto').onchange = q('#plImg').onchange = veioImagem;
    let escrevendo = '';   // um passo do Desfazer por campo, não por letra
    f.el.addEventListener('focusout', () => { escrevendo = ''; });
    q('#plL').addEventListener('input', ev => { const c = ev.target.dataset.c; if (!c) return; const { b, x } = pega(aberto), v = ev.target.value; if (escrevendo !== aberto + c) { lembra(); escrevendo = aberto + c; }
      // igual ao que o mapa diz: não guarda, para continuar acompanhando o mapa
      const auto = ev.target.placeholder; if (auto && (v === auto || !v.trim())) delete x[c]; else x[c] = v; E.lista = false; const no = ev.target.closest('li').querySelector('.pe-n span:not(.ic)'), t = no && no.firstChild; if (t && x !== b && ['nome', 't', 'r'].includes(c)) t.textContent = nomeItem(b, x); botoes(); verJa(); });
    // campo vazio volta a mostrar o que vem do mapa
    q('#plL').addEventListener('change', ev => { if (ev.target.placeholder && !ev.target.value.trim()) ev.target.value = ev.target.placeholder; });
    q('#plL').addEventListener('click', async ev => { const t = ev.target.closest('button'); if (!t) return; const d = t.dataset;
      if (d.abre != null) { const p = d.abre, x = pega(p); if (x.x.fora) return; aberto = aberto === p ? (x.i >= 0 ? '' + x.n : '') : p; if (x.i < 0 && aberto === '' + x.n && t.getAttribute('aria-expanded') === 'true') aberto = ''; lista(1); }
      else if (d.tira != null) mexe(() => { const o = pega(d.tira); if (o.b.k === 'passos' && o.i >= 0 && !String(o.x.t).trim()) o.b.itens.splice(o.i, 1); else o.x.fora = true; aberto = o.i >= 0 ? '' + o.n : ''; });
      else if (d.volta != null) mexe(() => { const o = pega(d.volta); delete o.x.fora; aberto = '' + d.volta; });
      else if (d.sobe != null || d.desce != null) { mexe(() => { const s = d.sobe != null ? -1 : 1, o = pega(s < 0 ? d.sobe : d.desce), l = o.i >= 0 ? o.b.itens : E.blocos, i = o.i >= 0 ? o.i : o.n, j = o.i >= 0 ? vizinho(l, i, s) : vizBloco(i, s); if (j < 0) return; const [x] = l.splice(i, 1); l.splice(j, 0, x); aberto = o.i >= 0 ? o.n + '.' + j : '' + j; }); lista(1); const n = q(`[data-${d.sobe != null ? 'sobe' : 'desce'}="${aberto}"]`) || q(`[data-abre="${aberto}"]`); if (n) n.focus(); }
      else if (d.tam) mexe(() => { pega(aberto).b.tam = d.tam; });
      else if (d.forma != null) mexe(() => { pega(aberto).x.forma = d.forma; });
      else if (d.outra) { trocaImg = pega(aberto).n; q(d.outra === 'foto' ? '#plFoto' : '#plImg').click(); }
      else if (d.linha != null) { mexe(() => { const o = pega(aberto); o.b.itens.push({ r: '', v: '' }); aberto = o.n + '.' + (o.b.itens.length - 1); }); lista('texto'); }
      else if (d.troca != null) { const s = await escolher(); if (s === 'img') { trocaImg = d.troca; q('#plIc').click(); } else if (s) mexe(() => { const x = pega(d.troca).x; x.s = s; delete x.asset; delete x.forma; }); } });
    f.el.querySelectorAll('[data-m]').forEach(b => b.onclick = () => acrescentar(b.dataset.m));
    q('[data-desf]').onclick = () => { if (!antes.length) return; [E, aberto] = JSON.parse(antes.pop()); lista(1); verJa(); };
    q('[data-sug]').onclick = async () => { const s = Placa.sugestao(a, ctx.PROT); if ((feita || textos()) && !await Casca.pergunta({ titulo: 'Voltar à sugestão?', texto: `A placa volta a ser montada com ${s.daLista ? 'a lista da Segurança' : 'os textos de sugestão'}. Textos, símbolos e imagens que você pôs saem. Dá para desfazer antes de fechar.`, sim: 'Voltar à sugestão' })) return; mexe(() => { E.blocos = s.blocos; E.sug = !s.daLista; aberto = ''; }); E.lista = s.daLista; q('[data-sug]').textContent = 'Voltar à sugestão'; botoes(); };
  }
  // tocar na placa abre a parte na lista
  q('#plVer').addEventListener('click', ev => { const e = ev.target.closest('[data-p]'); if (!ed || !e) return; aberto = e.dataset.p; lista(1); });
  q('[data-grande]').onclick = ev => { const g = f.el.classList.toggle('grande'); ev.currentTarget.setAttribute('aria-pressed', g); ev.currentTarget.textContent = g ? 'Ver menor' : 'Ver maior'; };
  f.el.querySelectorAll('[data-deit]').forEach(b => b.onclick = () => { if (E.deitada === !!b.dataset.deit) return; lembra(); E.deitada = !!b.dataset.deit; botoes(); verJa(); });   // quem só imprime muda só a impressão dele
  ctx.ligarPapel(f.el); f.el.addEventListener('click', ev => { if (ev.target.closest('[data-op]')) verJa(); });

  // true: salvou ou não havia o que salvar; false: não salvou e tudo continua aqui; null: outra pessoa mudou, a pergunta já abriu
  async function salvar() {
    if (!ed || !mudou() && !at.mudou.length) return true; const agora = M.areaById(id); if (!agora) { q('#plMsg').textContent = 'Outra pessoa excluiu esta área. Copie o que precisar antes de fechar.'; return false; }
    try { for (const o of E.blocos.flatMap(b => [b, ...(b.itens || [])])) if (soltas.has(o.asset)) { const r = await M.Store.assets.upload(soltas.get(o.asset)); o.asset = r.id; } } catch (e) { console.warn(e); q('#plMsg').textContent = 'A imagem não subiu e a placa não foi salva. Confira a internet e tente de novo. Tudo o que você fez continua aqui.'; return false; }
    // shortcut: imagem tirada da placa continua guardada, porque revisões e cópias da área podem usar a mesma; sai ao apagar todo o mapa
    const na = M.clone(agora), quem = { por: C.email, em: new Date().toISOString() };
    if (E.lista || !feita && !textos()) { if (E.deitada) na.placa = Object.assign({ deitada: true }, quem); else delete na.placa; } else na.placa = Object.assign(Placa.gravavel(a, E.blocos), quem, E.deitada ? { deitada: true } : {});
    if (JSON.stringify(agora.placa || null) !== abertura) na.atualizado = a.atualizado || '-';   // a placa mudou enquanto esta estava aberta: o salvar pergunta
    const ok = await M.Store.saveArea(na); if (ok === false) q('#plMsg').textContent = 'A placa não foi salva. Confira a internet e tente de novo. Tudo o que você fez continua aqui.'; if (ok) M.afterDataChange(); return ok;
  }
  const trava = v => f.el.querySelectorAll('.pes .bt').forEach(b => { b.disabled = v; });
  if (ed) q('[data-salvar]').onclick = async () => { trava(true); const ok = await salvar(); if (ok === false) { trava(false); return; } f.fechar(true); if (ok) { M.select({ k: 'a', id }); Casca.aviso('Placa salva.'); } };
  q('[data-ok]').onclick = async () => { const p = papel(); trava(true); const ok = await salvar(); if (ok === false) { trava(false); return; } if (ok === null) { f.fechar(true); return; }
    const x = M.areaById(id) || a, r = await montarPlaca(ctx, x, ed ? E.blocos : at.blocos, p, soltas); f.fechar(true); if (ed) M.select({ k: 'a', id }); await Casca.imprimir(r.html, { folha: p.folha, deitada: p.deitada, margem: '0', nome: 'Placa de risco, ' + (a.titulo || 'área') }); };
  q('[data-n]').onclick = () => f.fechar(); lista(); botoes(); ver();
}
window.EditorPlaca = { abrir, montarPlaca };
})();
