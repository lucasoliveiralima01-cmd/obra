/* =====================================================================
   Mapa de concretagem, versão nova. O desenho, os caminhões, os corpos de prova, as
   revisões e a exportação são o concretagem-motor.js, o mesmo da clássica. Aqui ficam a
   tela em volta e o encerramento: o que falta, que concreto está em cada peça e a pasta.
   ===================================================================== */
(function () {
'use strict';
const D = document, $ = id => D.getElementById(id), { esc, icone } = Casca, clicar = id => () => $(id).click();
let M, C, S, antes = '', fim = false, PECAS = null, LISTA = [];

window.TUTORIAL = [
  { alvo: '.vai', titulo: 'Escolha o pavimento', texto: 'As setas sobem e descem um pavimento. Toque no nome para ver a lista inteira.' },
  { alvo: '#views', titulo: 'O mapa', texto: 'Cada cor é um caminhão. Toque em uma área para ver a nota, o volume e os corpos de prova.' },
  { alvo: '#mvFiltros', titulo: 'Filtros', texto: 'Troque a cor para data ou resultado, e veja a estrutura como estava em um dia.' },
  { alvo: '#painel', titulo: 'Concretagens', texto: 'A lista das concretagens com os caminhões, os pavimentos e as revisões. O que venceu e não foi lançado aparece no alto.' }];

Mapas.montar({
  titulo: 'Mapa de concretagem', vistas: true,
  nivel: { id: 'selPav', nome: 'Pavimento', menos: 'Pavimento de baixo', mais: 'Pavimento de cima', inverso: true },
  filtros: { nome: 'Filtros', html: `<div class="fgrp"><span class="lbl">Cor dos caminhões</span><div class="conta" role="group" aria-label="Cor dos caminhões"><button type="button" data-c="truck" aria-pressed="true">Caminhão</button><button type="button" data-c="date" aria-pressed="false">Data</button><button type="button" data-c="res" aria-pressed="false">Resultado</button></div></div>
    <div class="tl"><label class="lbl" for="tl">Mostrar até <output id="tlOut">hoje</output></label><input type="range" id="tl" min="0" max="0" value="0"></div>` },
  nova: { curto: 'Nova', onclick: clicar('bNewC'), pode: () => !!S && !S.readOnly && !S.rev && !fim },
  telas: `<canvas id="c3d" aria-label="Estrutura em 3D"></canvas><canvas id="cplan" aria-label="Planta do pavimento" hidden></canvas>
    <div class="ov vbtns" id="vb3d"><button type="button" class="ibtn" id="bFit">Enquadrar</button><button type="button" class="ibtn" id="bCut" aria-pressed="true" title="Esconde os pavimentos de cima">Cortar acima</button></div>
    <div class="ov vbtns" id="vbPlan" hidden><button type="button" class="ibtn" id="bPFit">Enquadrar</button><button type="button" class="ibtn" id="bBg" title="Põe a foto do mapeamento em papel por baixo da planta">Mapa em papel</button></div>`,
  vazio: '<h3>Nenhum modelo carregado</h3><span class="muted">Importe o arquivo IFC da estrutura para começar.</span><div class="acts"><button type="button" class="btn" id="eIfc">Importar IFC</button><button type="button" class="btn ghost" id="eDemoM">Abrir modelo de exemplo</button></div>',
  antes: '<div class="card pend" id="pendCard" hidden><h2><span>Resultados que faltam</span><span id="pendN"></span></h2><div id="pendList"></div></div>',
  abas: [{ id: 'conc', nome: 'Concretagens', html: '<div id="concCard"><div class="clist" id="clist"></div></div>' },
    { id: 'pavs', nome: 'Pavimentos', html: '<div id="towerCard"><div class="tower" id="tower"></div></div>' },
    { id: 'revs', nome: 'Revisões', html: '<div id="revCard"><h2 hidden><span id="revTtl"></span></h2><div class="rvlist" id="revList"></div><div class="acts"><button type="button" class="btn sm" id="bRev">Emitir revisão</button></div></div>' }],
  guardados: '<button id="obraNome"></button><button id="hPend"><b id="hPendN"></b></button><span id="modeChip"></span><a id="bObras"></a><button id="bIfc"></button><input type="file" id="fIfc" accept=".ifc"><button id="bPdf"></button><button id="bImg"></button><button id="bExp"></button><button id="bReset"></button><button id="bNewC"></button>',
  puxa: () => { const n = S && S.pav ? S.conc.filter(c => M.tocaPav(c, S.pav)).length : 0; return n ? `${n} ${n === 1 ? 'concretagem' : 'concretagens'} neste pavimento` : 'Concretagens, pavimentos e revisões'; },
  trocou(col, id, o) { const k = { concretagens: 'conc', revisoes: 'revs' }[col], l = S[k].filter(x => x.id !== id); if (o) l.push(o); S[k] = l; if (!o && S.sel && S.sel.cid === id) S.sel = null; M.invalidateVol(); M.afterDataChange(true); },
  mudou
});
window.MAPA_FICHA = ficha;

async function comecar() { M = window.Mapa; S = M.S; C = await Casca.pronta; mudou(); if (new URLSearchParams(location.search).get('ver') === 'encerrar') espera(); }
// o encerramento por endereço espera os dados chegarem
function espera(n = 0) { if (M.Store.pronto && $('loading').hidden) return abrirFim(); if (n < 200) setTimeout(() => espera(n + 1), 150); }
const edita = () => !!C && !S.readOnly && !S.semLer, engenharia = () => ['admin', 'engenharia'].includes(C.perfil);
function mudou() { if (!C) return; const k = [S.readOnly, S.semLer, !!S.res, S.rev, S.pav, !!S.enc, S.conc.length > 0, fim, fim && S.conc.map(c => c.atualizado).join()].join(); if (k !== antes) { antes = k; topo(); if (fim) telaFim(); } if (S.res && S.pav) Mapas.endereco({ pav: S.pav, ver: fim ? 'encerrar' : null }); }
function topo() {
  if (fim) { Casca.topo({ titulo: 'Encerrar a concretagem', voltar: { texto: 'Mapa', onclick: fecharFim } }); return; }
  const ed = edita() && !S.rev, r = !!S.res, tem = S.conc.length > 0;
  Casca.topo({ titulo: 'Concretagem', acoes: [
    ...(ed ? [{ id: 'nova', texto: 'Nova concretagem', icone: 'mais', principal: true, onclick: clicar('bNewC') }] : []),
    ...(tem && !S.semLer ? [{ id: 'encerrar', texto: S.enc ? 'Pasta e encerramento' : 'Encerrar', icone: 'ok', onclick: abrirFim }] : []),
    ...(r ? [{ id: 'pdf', texto: 'Exportar o mapa', icone: 'exportar', onclick: clicar('bPdf') }, { id: 'imagem', texto: 'Baixar o mapa em imagem', icone: 'imagem', onclick: clicar('bImg') }] : []),
    { id: 'excel', texto: 'Planilha de rastreio (Excel)', icone: 'exportar', onclick: clicar('bExp') },
    ...(ed ? [{ id: 'ifc', texto: 'Modelo da estrutura (IFC)', icone: 'projeto', onclick: clicar('bIfc') }] : []),
    { id: 'cheia', soCel: true, texto: 'Tela cheia', icone: 'telacheia', onclick: Mapas.cheia },
    ...(ed ? [{ id: 'desfazer', soCel: true, texto: 'Desfazer a última mudança', icone: 'desfazer', onclick: Mapas.desfazer }] : []),
    ...(ed && C.nv.admin ? [{ id: 'reset', texto: 'Apagar todo o mapa', icone: 'excluir', perigo: true, onclick: clicar('bReset') }] : [])] });
}

/* ---------------- ficha do caminhão: a decisão escrita ---------------- */
function ficha(d, s) {
  if (s.k !== 't') return; const c = M.concById(s.cid), t = c && M.truckById(c, s.tid); if (!t) return;
  if (t.decisao && t.decisao.texto) { const p = D.createElement('p'); p.className = 'decisao'; p.innerHTML = `<b>Decisão escrita</b> ${esc(t.decisao.texto)} <small>${esc(Nuvem.pessoas.nome(t.decisao.por))}, ${Fim.dBR(t.decisao.em)}</small>`; const a = d.querySelector('.acts'); a ? a.before(p) : d.append(p); }
  if (M.truckStatus(c, t).st === 'bad' && edita() && engenharia()) { const b = D.createElement('button'); b.type = 'button'; b.className = 'btn sm ghost'; b.textContent = t.decisao ? 'Mudar a decisão' : 'Escrever decisão'; b.onclick = () => decidir(c.id, t.id); d.querySelector('.acts').append(b); }
}
function decidir(cid, tid) {
  const c = M.concById(cid), t = M.truckById(c, tid);
  const f = Casca.folha({ titulo: 'Decisão sobre o ' + Fim.nome(t), html: `<p>${esc(Fim.faltas([c], M.truckStatus).filter(x => x.t === t && x.tipo === 'fck').map(x => 'Projeto pede ' + x.texto).join('') || 'Resultado abaixo do fck de projeto')}. Escreva o que foi decidido e por quem: sai no relatório da pasta.</p>
    <div class="fld"><label for="dcT">Decisão</label><textarea id="dcT" rows="5">${esc(t.decisao && t.decisao.texto)}</textarea></div><p class="msg err" id="dcM" role="alert"></p><div class="pes"><button type="button" class="bt" data-n>Cancelar</button><button type="button" class="bt principal" data-ok>Salvar a decisão</button></div>` });
  const q = s => f.el.querySelector(s); q('[data-n]').onclick = () => f.fechar();
  q('[data-ok]').onclick = async () => { const x = q('#dcT').value.trim(); if (!x) { q('#dcM').textContent = 'Escreva a decisão.'; return; }
    q('[data-ok]').disabled = true; const nc = M.clone(M.concById(cid)); M.truckById(nc, tid).decisao = { texto: x, por: C.email, em: new Date().toISOString() }; const ok = await M.Store.saveConc(nc);
    if (ok === false) { q('#dcM').textContent = 'Não foi salvo. Confira a internet e tente de novo.'; q('[data-ok]').disabled = false; return; }
    f.fechar(true); if (ok) { M.afterDataChange(true); if (fim) telaFim(); Casca.aviso('Decisão salva.'); } };
}

/* ---------------- encerrar ---------------- */
let el;
function abrirFim() { if (S.rev) M.toast('Feche a revisão antes: o encerramento usa o mapa atual.'); else { fim = true; el = $('encerrar'); if (!el) { el = D.createElement('div'); el.id = 'encerrar'; $('pagina').append(el); } el.hidden = false; $('mapaCx').hidden = true; PECAS = null; mudou(); } }
function fecharFim() { fim = false; el.hidden = true; $('mapaCx').hidden = false; dispatchEvent(new Event('resize')); mudou(); Mapas.marcar(); }
const VERBO = { fck: 'Escrever decisão', resultado: 'Lançar resultado', semcp: 'Lançar resultado', mapa: 'Desenhar a área', nota: 'Corrigir a nota' };
const nf = (n, um, v) => n + ' ' + (n === 1 ? um : v);
const GRUPOS = [['fck', n => nf(n, 'caminhão abaixo do fck, sem decisão escrita', 'caminhões abaixo do fck, sem decisão escrita')], ['resultado', n => nf(n, 'resultado não lançado', 'resultados não lançados')], ['semcp', n => nf(n, 'caminhão sem corpo de prova', 'caminhões sem corpo de prova')], ['mapa', n => nf(n, 'caminhão sem área no mapa', 'caminhões sem área no mapa')], ['peca', n => nf(n, 'peça sem concreto registrado por inteiro', 'peças sem concreto registrado por inteiro')], ['nota', n => nf(n, 'nota para conferir', 'notas para conferir')], ['espera', n => nf(n, 'resultado que ainda não venceu', 'resultados que ainda não venceram')]];
const quantas = l => l.reduce((s, f) => s + (f.n || 1), 0), contadas = () => PECAS && PECAS.chave === chavePecas() ? PECAS.pc : null;
const m3 = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
function telaFim() {
  if (S.res && !contadas()) pecas().then(() => { if (fim) telaFim(); }).catch(e => console.warn('peças', e));   // a conta demora: a tela aparece antes e se completa
  const pc = contadas(), fs = Fim.faltas(S.conc, M.truckStatus, pc), r = Fim.resumo(S.conc, M.truckStatus), pv = Fim.porPavimento(S.conc, M.truckStatus, (S.storeys || []).map(s => s.name), pc), acertos = fs.filter(f => f.tipo !== 'espera').length, ed = edita(), enc = S.enc, busca = $('encBusca') && $('encBusca').value, pavS = $('encPav') && $('encPav').value, y = el.scrollTop, aberto = new Set([...el.querySelectorAll('details[open]')].map(x => x.dataset.t));
  const nMapas = pv.filter(p => S.stByName && S.stByName.get(p.pav)).length;
  el.innerHTML = `<p class="${enc ? 'certo' : ''}" style="font-size:calc(18px*var(--letra))">${enc ? `Encerrada em ${Fim.dBR(enc.em)}, por ${esc(Nuvem.pessoas.nome(enc.por))}. O mapa está só para consulta.` : !acertos && !fs.length ? 'Nada falta. Pode encerrar.' : `${acertos ? `Falta${acertos > 1 ? 'm' : ''} ${nf(acertos, 'acerto', 'acertos')}` : 'Só falta esperar a idade dos corpos de prova'}. Dá para encerrar antes: as faltas saem escritas no relatório.`}</p>
  <dl class="enc-nums"><div><dt>Concretagens</dt><dd>${r.concretagens}</dd></div><div><dt>Caminhões</dt><dd>${r.caminhoes}</dd></div><div><dt>Somados das notas</dt><dd>${m3(r.volume)} m³</dd></div><div><dt>Com resultado aprovado</dt><dd>${r.aprovados} de ${r.caminhoes}</dd></div></dl>
  <div class="enc-dois"><div>
    <section class="secao"><header><h2>O que falta</h2></header>${S.res && !pc ? '<p class="fraco" role="status">Contando as peças sem caminhão registrado…</p>' : ''}${GRUPOS.map(([k, t]) => { const l = fs.filter(f => f.tipo === k); return l.length ? `<details data-t="${k}"${l.length <= 6 || aberto.has(k) ? ' open' : ''}><summary class="${k === 'fck' ? 'pare' : k === 'espera' ? '' : 'atencao'}">${t(quantas(l))}</summary>${l.map(f => `<div class="enc-l"><span><b>${esc(f.onde)}</b><small>${esc(f.texto)}</small></span>${ed && VERBO[k] && (k !== 'fck' || engenharia()) ? `<button type="button" class="bt" data-faz="${k}|${esc(f.c.id)}|${esc(f.t.id)}">${VERBO[k]}</button>` : ''}</div>`).join('')}</details>` : ''; }).join('')}
      ${!fs.some(f => f.tipo === 'nota') ? `<p class="certo enc-ok">Notas e volumes conferidos: ${nf(r.caminhoes, 'nota', 'notas')}, nenhuma repetida e nenhuma sem volume.</p>` : ''}</section>
    <section class="secao"><header><h2>Por pavimento</h2></header><div class="enc-rola"><table class="tab"><thead><tr><th>Pavimento</th><th class="n">Concretagens</th><th class="n">Caminhões</th><th class="n">Volume</th><th>Mapa</th><th>Resultados</th></tr></thead><tbody>${pv.map(p => `<tr><th scope="row">${esc(p.pav)}</th><td class="n">${p.concretagens}</td><td class="n">${p.caminhoes}</td><td class="n">${m3(p.volume)} m³</td><td class="${p.mapaOk ? 'certo' : 'atencao'}">${esc(p.mapa)}</td><td class="${p.resOk ? 'certo' : p.grave ? 'pare' : 'atencao'}">${esc(p.resultados)}</td></tr>`).join('')}</tbody></table></div></section></div>
  <div><section class="secao"><header><h2>Que concreto está nesta peça?</h2></header><div class="fld"><label for="encPav">Pavimento</label><select id="encPav"><option value="">Todos</option>${(S.storeys || []).slice().reverse().map(s => `<option>${esc(s.name)}</option>`).join('')}</select></div>
      <div class="fld"><label for="encBusca">Peça, número da nota ou data</label><input id="encBusca" type="search" placeholder="Ex.: P12, 10422 ou 08/04" autocomplete="off"></div><div id="encAchou"></div></section>
    <section class="secao"><header><h2>Pasta para arquivar</h2></header><ul class="enc-lista"><li>Relatório em PDF: resumo, o que falta, decisões e o quadro de caminhões e corpos de prova</li><li>Mapa de cada pavimento, em PDF (${nf(nMapas, 'folha', 'folhas')})</li><li>Lista por peça: pilar, viga e laje, com o caminhão e a nota</li><li>A mesma lista em Excel</li></ul>
      <p class="fraco">${enc ? 'Um administrador pode reabrir o mapa.' : 'Ao encerrar, o mapa fica só para consulta. Só o administrador reabre.'}</p><p class="msg err" id="encMsg" role="alert"></p><p id="encAnda" role="status"></p><button type="button" class="bt" id="encPara" hidden>Parar</button>
      <div class="enc-bts"><button type="button" class="bt${enc ? ' principal' : ''}" id="encPrev">${enc ? 'Baixar a pasta' : 'Baixar prévia'}</button>${!enc && ed && engenharia() ? '<button type="button" class="bt principal" id="encOk">Encerrar e gerar a pasta</button>' : ''}${enc && C.nv.admin && !S.semLer ? '<button type="button" class="bt" id="encVolta">Reabrir o mapa</button>' : ''}</div></section></div></div>`;
  el.scrollTop = y;
  el.querySelectorAll('[data-faz]').forEach(b => b.onclick = () => { const [k, cid, tid] = b.dataset.faz.split('|'); if (k === 'fck') decidir(cid, tid); else if (k === 'mapa') { const c = M.concById(cid); fecharFim(); if (S.stByName && S.stByName.get(c.pav)) M.mudarPav(c.pav); M.startDraw(cid, tid); } else M.truckForm(cid, tid, k !== 'nota'); });
  $('encPav').value = pavS || ''; $('encBusca').value = busca || ''; $('encPav').onchange = $('encBusca').oninput = procurar; if (busca || pavS) procurar();
  $('encPrev').onclick = () => gerar(false); if ($('encOk')) $('encOk').onclick = () => gerar(true, acertos); if ($('encVolta')) $('encVolta').onclick = reabrir;
}

/* que concreto está em cada peça: conta pesada, feita uma vez e em pedaços para a tela não travar */
const chavePecas = () => S.conc.map(c => c.id + (c.atualizado || '')).join() + '|' + S.modelName;
let conta = null;   // quem pedir no meio espera a mesma conta
function pecas(anda) { const chave = chavePecas(); if (PECAS && PECAS.chave === chave) return Promise.resolve(PECAS.l); if (conta && conta.chave === chave) return conta.p;
  const c = conta = { chave, p: contarPecas(chave, anda).finally(() => { if (conta === c) conta = null; }) }; return c.p; }
async function contarPecas(chave, anda) {
  const l = [], els = S.res ? S.els.filter(e => e.st) : []; let t0 = performance.now();
  for (let i = 0; i < els.length; i++) { const e = els[i]; let cam = [];
    M.semFiltro(() => { if (e.per) { const o = M.colOwner(e); if (o) cam = [{ c: o.c, t: o.t, pct: 100 }]; } else { const v = M.coverage(e); cam = v.list.map(x => ({ c: x.c, t: x.t, pct: Math.round(x.n / v.tot * 100) })).filter(x => x.pct > 0); } });
    l.push({ e, pav: e.st.name, tipo: M.tname(e.type), nome: e.label, vol: M.elVolume(e), cam }); if (performance.now() - t0 > 60) { if (anda) anda(Math.round(i / els.length * 100)); await new Promise(r => setTimeout(r)); t0 = performance.now(); } }
  PECAS = { chave, l, pc: Fim.porPeca(l) }; return l;
}
const sa = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), linhaCam = x => `C${x.t.ordem || '?'}, ${x.t.nf ? 'NF ' + x.t.nf : 'sem nota'}`;
const res28 = x => { const a = M.truckStatus(x.c, x.t).ages.filter(a => a.r.length).pop(); return a ? `${a.a} dias: ${a.r.map(Fim.mpa).join(' e ')} MPa` : 'Sem resultado lançado'; };
let vezB = 0;
async function procurar() {
  const n = ++vezB, cx = $('encAchou'), pav = $('encPav').value, q = sa($('encBusca').value.trim()); if (!q && !pav) { cx.innerHTML = ''; return; }
  await new Promise(r => setTimeout(r, 200)); if (n !== vezB) return; if (!S.res) { cx.innerHTML = '<p class="fraco">Importe o modelo da estrutura para procurar por peça.</p>'; return; }
  if (!PECAS) cx.innerHTML = '<p class="fraco">Procurando…</p>'; const l = await pecas(); if (n !== vezB) return;
  // número da nota ou data acham as peças daquele caminhão; o resto acha pelo nome da peça
  LISTA = l.filter(p => (!pav || p.pav === pav) && (!q || sa(p.nome).includes(q) || sa(p.tipo + ' ' + p.nome).includes(q) || p.cam.some(x => sa(x.t.nf) === q || (/\d\/\d/.test(q) && Fim.dBR(x.c.data).startsWith(q)))));
  const certo = p => sa(p.nome) === q ? 0 : 1; if (q) LISTA.sort((a, b) => certo(a) - certo(b));
  cx.innerHTML = !LISTA.length ? '<p class="fraco">Nada encontrado. Confira o nome da peça ou o número da nota.</p>' : `<p class="fraco">${nf(LISTA.length, 'peça', 'peças')}${LISTA.length > 30 ? ', mostrando 30' : ''}</p>` + LISTA.slice(0, 30).map((p, i) => `<div class="enc-p"><header><b>${esc(p.tipo)} ${esc(p.nome)}</b><span class="fraco">${esc(p.pav)}</span><button type="button" class="bt limpo" data-mapa="${i}">Ver no mapa</button></header>${p.cam.map(x => { const s = M.truckStatus(x.c, x.t).st; return `<p><span>${esc(linhaCam(x))}, ${Fim.dBR(x.c.data)}, fck ${esc(x.t.fck || '?')}<small class="${s === 'bad' ? 'pare' : s === 'ok' ? 'certo' : ''}">${esc(res28(x))}</small></span><b>${x.pct}%</b></p>`; }).join('') || '<p class="fraco">Nenhum caminhão registrado nesta peça.</p>'}</div>`).join('');
  cx.querySelectorAll('[data-mapa]').forEach(b => b.onclick = () => { const p = LISTA[b.dataset.mapa]; fecharFim(); M.mudarPav(p.pav); M.setView('plan'); M.select({ k: 'e', el: p.e }); });
}

/* ---------------- a pasta ---------------- */
const LIB = { pdf: 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js', zip: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js', xls: 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js' };
// PDF de texto com tabela que quebra de folha e repete o cabeçalho
function documento(titulo, sub) {
  const p = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true }), L = 15, W = 180, FIM = 279; let y = 0;
  const alto = () => { p.setFont('helvetica', 'bold').setFontSize(11).text(titulo, L, 13); p.setFont('helvetica', 'normal').setFontSize(9).text(sub, L, 17.5); p.setLineWidth(.5).line(L, 20, L + W, 20); y = 28; }; alto();
  const cabe = h => { if (y + h > FIM) { p.addPage(); alto(); } };
  // a letra padrão do PDF só tem os sinais do português; o resto vira ponto de interrogação em vez de sumir
  const txt = s => String(s == null ? '' : s).replace(/[–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[^\n\x20-\xff]/g, '?');
  const d = { h(t) { cabe(22); y += 3; p.setFont('helvetica', 'bold').setFontSize(13).text(txt(t), L, y); y += 6; },
    p(t, neg) { p.setFont('helvetica', neg ? 'bold' : 'normal').setFontSize(10); for (const l of p.splitTextToSize(txt(t), W)) { cabe(5); p.text(l, L, y); y += 4.8; } y += 1.4; },
    tab(cols, linhas) { const fa = W / cols.reduce((s, c) => s + c[1], 0), xs = []; cols.reduce((x, c) => (xs.push(x), x + c[1] * fa), L);
      const cab = () => { p.setFont('helvetica', 'bold').setFontSize(8.5); cols.forEach((c, i) => p.text(txt(c[0]), xs[i], y)); y += 1.6; p.setLineWidth(.35).line(L, y, L + W, y); y += 4; }; cabe(16); cab();
      for (const l of linhas) { p.setFont('helvetica', 'normal').setFontSize(8.5); const cel = l.map((v, i) => p.splitTextToSize(txt(v), cols[i][1] * fa - 2)), h = Math.max(...cel.map(c => c.length)) * 3.6 + 1.8; if (y + h > FIM) { p.addPage(); alto(); cab(); p.setFont('helvetica', 'normal').setFontSize(8.5); } cel.forEach((c, i) => p.text(c, xs[i], y, { lineHeightFactor: 1.2 })); y += h - 1.6; p.setLineWidth(.1).line(L, y - 2, L + W, y - 2); y += 1.6; } y += 3; },
    carimbo(cr, linha) { cabe(42); y += 4; p.setLineWidth(.4).rect(L, y, W, 34); const cs = [['Obra', C.obra.nome], ['Endereço', cr.endereco], ['Execução', cr.execucao], ['Projetista', cr.projetista]].filter(x => x[1]); cs.forEach((c, i) => { const x = L + 3 + W / cs.length * i; p.setFont('helvetica', 'normal').setFontSize(7.5).text(c[0], x, y + 4.5); p.setFont('helvetica', 'bold').setFontSize(9).text(p.splitTextToSize(txt(c[1]), W / cs.length - 5).slice(0, 2), x, y + 9); });
      p.setLineWidth(.2).line(L, y + 15, L + W, y + 15); p.setFont('helvetica', 'normal').setFontSize(8.5).text(txt(linha), L + 3, y + 19.5); p.line(L + 95, y + 29, L + W - 5, y + 29); p.text('Assinatura do responsável', L + 118, y + 32.5); y += 38; },
    blob() { const n = p.getNumberOfPages(); for (let i = 1; i <= n; i++) { p.setPage(i); p.setFont('helvetica', 'normal').setFontSize(8.5).text(`Folha ${i} de ${n}`, L + W, 290, { align: 'right' }); } return p.output('blob'); } };
  return d;
}
async function montarPasta(enc, anda) {
  await Promise.all(Object.values(LIB).map(u => AppObra.lib(u))); await M.fontsReady();
  const st = M.truckStatus; if (S.res) await pecas(n => anda(`Cruzando as peças, ${n}%…`)); const pc = contadas(), fs = Fim.faltas(S.conc, st, pc), r = Fim.resumo(S.conc, st), ordem = S.storeys ? S.storeys.map(s => s.name) : [], pv = Fim.porPavimento(S.conc, st, ordem, pc), cams = Fim.caminhoes(S.conc), hoje = new Date().toLocaleDateString('pt-BR'), estado = enc ? `Encerrada em ${Fim.dBR(enc.em)}, por ${Nuvem.pessoas.nome(enc.por)}` : `Prévia de ${hoje}, concretagem ainda não encerrada`, cr = S.cfg.carimbo || {};
  anda('Escrevendo o relatório…'); const a = documento('Relatório da concretagem, ' + C.obra.nome, estado);
  a.h('Resumo'); a.p(`${nf(r.concretagens, 'concretagem', 'concretagens')}, ${nf(r.caminhoes, 'caminhão', 'caminhões')}, ${m3(r.volume)} m³ somados das notas. ${r.aprovados} de ${r.caminhoes} com resultado aprovado.`);
  a.tab([['Pavimento', 40], ['Concretagens', 22], ['Caminhões', 20], ['Volume (m³)', 22], ['Mapa', 30], ['Resultados', 46]], pv.map(p => [p.pav, p.concretagens, p.caminhoes, m3(p.volume), p.mapa, p.resultados]));
  a.h('O que falta'); if (!fs.length) a.p('Nada falta.'); for (const [k, t] of GRUPOS) { const l = fs.filter(f => f.tipo === k); if (l.length) { a.p(t(quantas(l)).replace(/^./, x => x.toUpperCase()), true); a.tab([[k === 'peca' ? 'Pavimento' : 'Caminhão', 80], ['Data', 22], ['Situação', 78]], l.map(f => [f.onde, f.c ? Fim.dBR(f.c.data) : '', f.texto])); } }
  const dec = cams.filter(x => x.t.decisao && x.t.decisao.texto); a.h('Decisões'); if (dec.length) a.tab([['Caminhão', 48], ['Resultado', 40], ['Decisão', 66], ['Quem e quando', 34]], dec.map(x => [`${linhaCam(x)}, ${x.c.pav || ''}`, `fck ${x.t.fck}. ${res28(x)}`, x.t.decisao.texto, `${Nuvem.pessoas.nome(x.t.decisao.por)}, ${Fim.dBR(x.t.decisao.em)}`])); else a.p('Nenhuma decisão escrita.');
  a.h('Caminhões e corpos de prova (MPa)'); const idade = (x, i) => { const s = M.ageState(x.c, x.t, i); return !s ? '-' : s.r.length ? s.r.map(Fim.mpa).join(' / ') : s.st === 'pend' ? 'falta' : 'em ' + Fim.dBR(s.due); };
  a.tab([['Data', 19], ['Pavimento', 30], ['Cam.', 11], ['Nota', 18], ['m³', 11], ['fck', 10], ['7 dias', 24], ['28 dias', 24], ['63 dias', 24], ['Situação', 25]], cams.map(x => [Fim.dBR(x.c.data), x.c.pav, 'C' + (x.t.ordem || '?'), x.t.nf || 'falta', x.t.vol ? m3(+x.t.vol) : 'falta', x.t.fck || '?', idade(x, '7'), idade(x, '28'), idade(x, '63'), st(x.c, x.t).label.replace(/ · /g, ', ').replace(/ d\b/, ' dias')]));
  a.carimbo(cr, estado);
  const z = new JSZip(), nome = 'Concretagem ' + C.obra.nome.replace(/[\\/:*?"<>|]/g, '-') + (enc ? '' : ' (previa)'), pasta = z.folder(nome); pasta.file('1 Relatorio.pdf', a.blob());
  const sts = pv.map(p => S.stByName && S.stByName.get(p.pav)).filter(Boolean); let mp = null;
  for (let i = 0; i < sts.length; i++) { anda(`Desenhando os mapas, ${i + 1} de ${sts.length}…`); await new Promise(r => setTimeout(r, 20)); const s = sts[i];
    // o motor desenha com a cor e a data que estão na tela: a pasta sai sempre completa e com a cor do caminhão
    const cv = M.semFiltro(() => { const o = Object.assign(M.sheetDefaults(s), { fmt: 'A3', esc: 'fit', quadro: false, bg: false, legend: M.legendItems(s.name), legTitle: 'Caminhões:', revRows: M.revsOf(s.name).map(r => ({ rev: r.rev, data: r.data, desc: r.desc })), data: iso(new Date()), revisao: (M.lastRev(s.name) || {}).rev || '00' }); return M.buildSheet(s, o, 170 / 25.4).cv; });
    if (!mp) mp = new window.jspdf.jsPDF({ orientation: 'landscape', unit: 'mm', format: [420, 297], compress: true }); else mp.addPage([420, 297], 'landscape'); mp.addImage(cv.toDataURL('image/jpeg', .9), 'JPEG', 0, 0, 420, 297); cv.width = 1; }
  if (mp) pasta.file('2 Mapa de cada pavimento.pdf', mp.output('blob'));
  if (S.res) { const l = (await pecas(n => anda(`Cruzando as peças, ${n}%…`))).filter(p => sts.includes(p.e.st) || p.cam.length); anda('Escrevendo a lista por peça…');
    const pos = new Map(ordem.map((n, i) => [n, i])); l.sort((x, y) => pos.get(x.pav) - pos.get(y.pav) || x.tipo.localeCompare(y.tipo) || String(x.nome).localeCompare(String(y.nome), 'pt-BR', { numeric: true }));
    const b = documento('Que concreto está em cada peça, ' + C.obra.nome, estado); for (const s of sts) { const li = l.filter(p => p.pav === s.name); if (!li.length) continue; b.h(s.name); b.tab([['Peça', 46], ['Volume (m³)', 20], ['Caminhões e parte da peça', 74], ['Resultado', 44]], li.map(p => [p.tipo + ' ' + p.nome, p.vol.toLocaleString('pt-BR', { maximumFractionDigits: 2 }), p.cam.map(x => `${linhaCam(x)}, ${Fim.dBR(x.c.data)}, ${x.pct}%`).join('\n') || 'sem caminhão registrado', p.cam.map(res28).join('\n')])); }
    b.p('O volume e a parte de cada caminhão são estimados pelo modelo e pelas áreas desenhadas.'); b.carimbo(cr, estado); pasta.file('3 Lista por peca.pdf', b.blob());
    const X = window.XLSX, ws = X.utils.aoa_to_sheet([['Pavimento', 'Tipo', 'Peça', 'Volume (m³)', 'Data', 'Caminhão', 'Nota', 'fck (MPa)', 'Parte da peça (%)', 'Resultado', 'Situação'], ...l.flatMap(p => (p.cam.length ? p.cam : [null]).map(x => [p.pav, p.tipo, p.nome, +p.vol.toFixed(2), ...(x ? [Fim.dBR(x.c.data), 'C' + (x.t.ordem || '?'), String(x.t.nf || ''), +x.t.fck || '', x.pct, res28(x), st(x.c, x.t).label.replace(/ · /g, ', ').replace(/ d\b/, ' dias')] : ['', '', '', '', '', '', 'Sem caminhão registrado'])]))]);
    ws['!cols'] = [22, 12, 16, 12, 12, 10, 12, 10, 16, 30, 26].map(w => ({ wch: w })); ws['!autofilter'] = { ref: ws['!ref'] }; const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, ws, 'Peças'); pasta.file('3 Lista por peca.xlsx', X.write(wb, { bookType: 'xlsx', type: 'array' })); }
  anda('Fechando a pasta…'); return { blob: await z.generateAsync({ type: 'blob' }), nome: nome + '.zip' };
}
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
async function gerar(fechar, acertos) {
  if (fechar) { if (S.res && !contadas()) { $('encOk').disabled = true; $('encAnda').textContent = 'Contando as peças…'; try { await pecas(); } catch (e) { console.warn(e); } if (!fim) return; telaFim(); }
    const fs = Fim.faltas(S.conc, M.truckStatus, contadas()), de = k => quantas(fs.filter(f => f.tipo === k)), venc = de('resultado'), esp = de('espera'), l = [venc + esp && `${nf(venc + esp, 'resultado', 'resultados')} de corpo de prova (${[venc && nf(venc, 'vencido', 'vencidos'), esp && nf(esp, 'ainda na idade de espera', 'ainda na idade de espera')].filter(Boolean).join(' e ')})`, de('fck') && nf(de('fck'), 'decisão de fck baixo', 'decisões de fck baixo'), de('peca') && `caminhão em ${nf(de('peca'), 'peça', 'peças')}`, de('mapa') + de('semcp') + de('nota') && nf(de('mapa') + de('semcp') + de('nota'), 'acerto em caminhão ou nota', 'acertos em caminhões ou notas')].filter(Boolean);
    acertos = fs.length - fs.filter(f => f.tipo === 'espera').length;
    if (!await Casca.pergunta({ titulo: 'Encerrar a concretagem?', texto: `${l.length ? `Falta${l.length > 1 || !/^1 |^caminhão/.test(l[0]) ? 'm' : ''}: ${l.join('; ')}. Tudo isso sai escrito no relatório. ` : 'Nada falta. '}O mapa fica só para consulta para todos, nas duas versões do site. Só o administrador reabre.`, sim: 'Encerrar' })) return; }
  const bts = [...el.querySelectorAll('.enc-bts button')], anda = t => { if (parou) throw Object.assign(Error('cancelada'), { code: 'parou' }); const e = $('encAnda'); if (e) e.textContent = t; }, para = $('encPara'); let parou = false; if (para) { para.hidden = false; para.onclick = () => { parou = true; $('encAnda').textContent = 'Parando…'; }; } bts.forEach(b => b.disabled = true); $('encMsg').textContent = '';
  let gravou = false;
  try { const enc = fechar ? { em: new Date().toISOString(), por: C.email } : S.enc, p = await montarPasta(enc, anda); anda('');
    // encerra só depois que a pasta ficou pronta: se faltar internet ou memória, nada trava
    if (fechar) { await Nuvem.db.doc('config/encerramento').set(Object.assign({ faltas: acertos, atualizado: enc.em }, enc), { base: S.encDoc ? S.encDoc.atualizado : null }); gravou = true; M.encerrou(Object.assign({ faltas: acertos, atualizado: enc.em }, enc)); mudou(); }
    const u = URL.createObjectURL(p.blob), a = D.createElement('a'); a.href = u; a.download = p.nome; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); Casca.aviso(fechar ? 'Concretagem encerrada. A pasta foi baixada.' : 'Pasta baixada.');
  } catch (e) { if (e.code !== 'parou') console.error(e); if ($('encMsg')) $('encMsg').textContent = e.code === 'parou' ? 'Você parou antes do fim. Nada foi ' + (fechar ? 'encerrado.' : 'baixado.') : e.code === 'conflito' ? 'Outra pessoa encerrou ou reabriu agora. Confira a tela.' : gravou ? 'Foi encerrada, mas a pasta não baixou. Toque em Baixar a pasta.' : 'A pasta não foi gerada' + (fechar ? ' e nada foi encerrado' : '') + '. Confira a internet e tente de novo.'; }
  if ($('encAnda')) $('encAnda').textContent = ''; if ($('encPara')) $('encPara').hidden = true; el.querySelectorAll('.enc-bts button').forEach(b => b.disabled = false);
}
async function reabrir() {
  if (!await Casca.pergunta({ titulo: 'Reabrir a concretagem?', texto: 'O mapa volta a aceitar mudanças. A pasta já baixada continua como está; gere outra ao encerrar de novo.', sim: 'Reabrir' })) return; const d = S.encDoc, em = new Date().toISOString();
  try { await Nuvem.db.doc('config/encerramento').set(Object.assign({}, d, { reaberta: em, reaberta_por: C.email, atualizado: em }), { base: d.atualizado }); M.encerrou(Object.assign({}, d, { reaberta: em, reaberta_por: C.email, atualizado: em })); mudou(); Casca.aviso('Mapa reaberto.'); } catch (e) { $('encMsg').textContent = 'Não foi reaberto. Confira a internet e tente de novo.'; }
}
window.ConcretagemNova = { comecar, montarPasta };
})();
