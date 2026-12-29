/* =====================================================================
   Mapa de riscos, versão nova. O desenho, as áreas, os símbolos, as revisões e a
   exportação são o risco-motor.js, o mesmo da clássica. Aqui ficam: a tela em volta,
   a placa da área, o cartaz do andar, as proteções e a pendência a partir do ponto.
   ===================================================================== */
(function () {
'use strict';
const D = document, $ = id => D.getElementById(id), { esc, icone } = Casca, clicar = id => () => $(id).click();
let M, C, S, PROT = null, LIG = [], topoAntes = '';

window.TUTORIAL = [
  { alvo: '.vai', titulo: 'Escolha o andar', texto: 'As setas sobem e descem um andar. Toque no nome para ver a lista inteira.' },
  { alvo: '#views', titulo: 'O mapa', texto: 'Toque em uma área para ver os riscos dela. O tamanho do círculo mostra se o risco é pequeno, médio ou grande.' },
  { alvo: '#mvFiltros', titulo: 'Filtros', texto: 'Esconda um tipo de risco para enxergar melhor os outros.' },
  { alvo: '#painel', titulo: 'Áreas do andar', texto: 'A lista das áreas, os andares e as revisões. Na ficha da área ficam a placa para imprimir e as pendências de segurança.' }];

Mapas.montar({
  titulo: 'Mapa de riscos', vistas: true,
  nivel: { id: 'selPav', nome: 'Andar', menos: 'Andar de baixo', mais: 'Andar de cima', inverso: true },
  filtros: { nome: 'Filtros', html: `<div class="fgrp"><span class="lbl">Mostrar os riscos</span><div class="gchips" id="gchips" role="group" aria-label="Tipos de risco"></div></div><button type="button" class="bt" id="bSimb">Tamanho dos círculos e símbolos</button>` },
  nova: { curto: 'Área', onclick: clicar('bNew'), pode: () => !!S && !S.readOnly && !!S.res && !S.rev },
  telas: `<canvas id="c3d" aria-label="Modelo em 3D" hidden></canvas><canvas id="cplan" aria-label="Planta do andar"></canvas>
    <div class="ov vbtns" id="vb3d" hidden><button type="button" class="ibtn" id="bFit">Enquadrar</button><button type="button" class="ibtn" id="bCut" aria-pressed="true" title="Esconde os andares de cima">Cortar acima</button></div>
    <div class="ov vbtns" id="vbPlan"><button type="button" class="ibtn" id="bPFit">Enquadrar</button><button type="button" class="ibtn" id="bSym" title="Extintor, quadro elétrico, saída de emergência, setas e outros">Símbolo</button></div>`,
  vazio: '<h3>Nenhum modelo carregado</h3><span class="muted">Importe o arquivo IFC da obra (arquitetura ou estrutura) para começar.</span><div class="acts"><button type="button" class="btn" id="eIfc">Importar IFC</button><button type="button" class="btn ghost" id="eDemoM">Abrir modelo de exemplo</button></div>',
  abas: [{ id: 'areas', nome: 'Áreas', html: '<div id="areaCard"><h2 hidden><span id="areaTtl"></span></h2><div class="alist" id="alist"></div></div>' },
    { id: 'andares', nome: 'Andares', html: '<div id="towerCard"><div class="tower" id="tower"></div></div>' },
    { id: 'revs', nome: 'Revisões', html: '<div id="revCard"><h2 hidden><span id="revTtl"></span></h2><div class="alist" id="revList"></div><div class="acts"><button type="button" class="btn sm" id="bRev">Emitir revisão</button></div></div>' }],
  guardados: '<button id="obraNome"></button><span id="modeChip"></span><a id="bObras"></a><button id="bIfc"></button><input type="file" id="fIfc" accept=".ifc"><button id="bPdf"></button><button id="bImg"></button><button id="bBgM"></button><button id="bBg"></button><button id="bReset"></button><button id="bNew"></button><button id="bNewP"></button><button id="bSug"></button><button id="bVerLista"></button><datalist id="dlTit"></datalist>',
  puxa: () => { const n = S && S.pav ? M.areasOfPav(S.pav).length : 0; return n ? n + (n === 1 ? ' área neste andar' : ' áreas neste andar') : 'Áreas, andares e revisões'; },
  trocou(col, id, o) { const k = { areas: 'areas', simbolos: 'syms', revisoes: 'revs' }[col], l = S[k].filter(x => x.id !== id); if (o) l.push(o); S[k] = l; if (!o && S.sel && S.sel.id === id) S.sel = null; M.afterDataChange(); },
  mudou
});
window.MAPA_FICHA = ficha; window.MAPA_MIN = 24;

async function comecar() {
  M = window.Mapa; S = M.S; C = await Casca.pronta; topo(); lerProt(); ouvirPend();
  Nuvem.db.collection('config').onSnapshot(s => { const d = s.docs.find(x => x.id === 'protecoes'); PROT = d ? d.data() : null; }, () => {});
}
const edita = () => !!C && !S.readOnly && !S.semLer;
function mudou() { if (!C) return; const k = [S.readOnly, S.semLer, !!S.res, S.rev, S.pav && M.areasOfPav(S.pav).length > 0].join(); if (k !== topoAntes) { topoAntes = k; topo(); } if (S.res && S.pav) Mapas.endereco({ pav: S.pav, area: S.sel && S.sel.k === 'a' ? S.sel.id : null }); }
function topo() {
  const e = edita(), ed = e && !S.rev, r = !!S.res;
  Casca.topo({ titulo: 'Riscos', acoes: [
    ...(ed && r ? [{ id: 'nova', texto: 'Nova área', icone: 'area', principal: true, onclick: clicar('bNew') }] : []),
    ...(r ? [{ id: 'cartaz', texto: 'Cartaz do andar', icone: 'imprimir', onclick: cartaz }, { id: 'pdf', texto: 'Exportar o mapa', icone: 'exportar', onclick: clicar('bPdf') }] : []),
    ...(r ? [{ id: 'imagem', texto: 'Baixar o mapa em imagem', icone: 'imagem', onclick: clicar('bImg') }] : []),
    ...(ed ? [{ id: 'protecoes', texto: 'Proteções por tipo de risco', icone: 'riscos', onclick: editarLista }] : []),
    ...(ed && r ? [{ id: 'sugerir', texto: 'Sugerir áreas de queda pelo modelo', icone: 'alerta', onclick: clicar('bSug') }, { id: 'fundo', texto: 'Imagem por baixo da planta', icone: 'mapa', onclick: clicar('bBgM') }] : []),
    ...(ed ? [{ id: 'ifc', texto: 'Modelo da obra (IFC)', icone: 'projeto', onclick: clicar('bIfc') }] : []),
    { id: 'cheia', texto: 'Tela cheia', icone: 'telacheia', onclick: Mapas.cheia },
    ...(ed ? [{ id: 'desfazer', texto: 'Desfazer a última mudança', icone: 'desfazer', onclick: Mapas.desfazer }] : []),
    ...(ed && C.nv.admin ? [{ id: 'reset', texto: 'Apagar todo o mapa', icone: 'excluir', perigo: true, onclick: clicar('bReset') }] : [])] });
  if ($('bSym')) $('bSym').hidden = !ed;
}

/* ---------------- ficha da área ---------------- */
function ficha(d, s) {
  if (s.k !== 'a') return; const a = M.areaById(s.id); if (!a) return;
  // quem só olha não vê botão que não funciona
  if (!edita()) { const x = d.querySelector('.acts'); if (x) { if (x.previousElementSibling && x.previousElementSibling.matches('p.muted')) x.previousElementSibling.remove(); x.remove(); } }
  let ac = d.querySelector('.acts'); if (!ac) { ac = D.createElement('div'); ac.className = 'acts'; d.append(ac); }
  const bt = (t, ic, f, c) => { const b = D.createElement('button'); b.type = 'button'; b.className = 'btn sm ' + (c || ''); b.innerHTML = icone(ic, 'p') + esc(t); b.onclick = f; return b; };
  // o mais usado primeiro; copiar, centralizar e excluir ficam juntos embaixo
  const mais = ['dLbl', 'dCopy', 'dDel'].map($).filter(Boolean); ac.prepend(bt('Imprimir a placa', 'imprimir', () => dialogoPlaca(a.id), 'primeiro'));
  if (mais.length) { const x = D.createElement('details'); x.innerHTML = '<summary>Mais opções da área</summary><div class="acts"></div>'; x.lastElementChild.append(...mais); ac.append(x); }
  const l = LIG.filter(p => p.risco_ponto === a.id), abre = podeAbrir() && !S.rev;
  if (l.length || abre) { const x = D.createElement('section'); x.className = 'ligadas'; x.innerHTML = `<h2 style="margin-top:22px">Pendências deste ponto</h2>${l.length ? `<div class="linhas">${l.map(p => `<a href="${esc(Casca.link('pendencias.html?obra=' + encodeURIComponent(C.obra.id) + '&p=' + encodeURIComponent(p.id)))}"><span>${p.numero ? '#' + p.numero + ' ' : ''}${esc(p.descricao || p.tipo)}<small>${esc(SIT[p.status] || p.status)}${p.prazo ? ', prazo ' + dBR(p.prazo) : ''}</small></span>${icone('avancar', 'p')}</a>`).join('')}</div>` : '<p class="fraco">Nenhuma pendência aberta aqui.</p>'}<div class="acts"></div>`;
    if (abre) x.querySelector('.acts').append(bt('Abrir pendência aqui', 'mais', () => novaPend(a))); ac.after(x); }
}
const SIT = { avaliacao: 'Em avaliação', aberta: 'Aberta', em_correcao: 'Em correção', corrigida: 'Corrigida, falta conferir', sem_correcao: 'Sem correção', fechada: 'Fechada' };
const dBR = s => String(s).slice(0, 10).split('-').reverse().slice(0, 2).join('/');

/* ---------------- pendência a partir do ponto (risco_ponto, passo 41) ---------------- */
const podeAbrir = () => !!C && navigator.onLine && ['admin', 'engenharia', 'producao', 'seguranca', 'campo'].includes(C.perfil) && C.ver('pendencias');
async function lerPend() {
  if (!C || !C.ver('pendencias')) return;
  try { const r = await C.nv.todas(() => C.sb.from('pendencias').select('id,numero,status,tipo,descricao,prazo,risco_ponto').eq('obra', C.obra.id).not('risco_ponto', 'is', null).neq('status', 'fechada').is('excluida_em', null).order('id')); if (r.error) throw r.error; LIG = r.data || []; if (S.sel && S.sel.k === 'a') M.select(S.sel); }
  catch (e) { console.warn('pendências ligadas', e); }
}
function ouvirPend() { lerPend(); try { C.sb.channel('risco-pend-' + C.obra.id).on('postgres_changes', { event: '*', schema: 'public', table: 'pendencias', filter: 'obra=eq.' + C.obra.id }, () => { clearTimeout(ouvirPend.t); ouvirPend.t = setTimeout(() => { lerPend(); M.carregarSegPend(); }, 800); }).subscribe(); } catch (e) {} D.addEventListener('visibilitychange', () => { if (!D.hidden) lerPend(); }); }
async function novaPend(a) {
  const LO = window.ListasObra, sb = C.sb, r = await Promise.all([sb.from('pend_listas').select('tipo,valor,ordem,extra').eq('tipo', 'problema').order('ordem'), sb.from('pend_config').select('pavimentos,regras').eq('obra', C.obra.id).maybeSingle()]);
  if (r[0].error || r[1].error) { Casca.aviso('Não deu para abrir o registro. Confira a internet e tente de novo.', { erro: true }); return; }
  const tipos = LO.ativos((r[0].data || []).map(x => Object.assign({ ativo: (x.extra || {}).ativo }, x))), ehSeg = t => { const e = t.extra || {}; return e.seguranca === true || e.disciplina === 'Segurança'; };
  const segs = tipos.filter(ehSeg), risco = Placa.ordenados(a)[0], lista = [...(segs.length ? segs.map(t => t.valor) : ['Segurança: ' + (risco ? M.GBY[risco.g].n.toLowerCase() : 'risco na área')]), ...tipos.filter(t => !ehSeg(t)).map(t => t.valor)], prazos = Object.assign({}, LO.PRAZOS, ((r[1].data || {}).regras || {}).prazos);
  const cfg = (r[1].data || {}).pavimentos || [], lig = LO.mapaPlantas(cfg, S.storeys.map(s => ({ pavimento: s.name, elevacao: s.elev }))), pavs = cfg.map(p => p.nome), pav = pavs.find(n => lig[n] === a.pav) || '', id = crypto.randomUUID(), fid = crypto.randomUUID();
  let foto = null, url = '', feita = false, prio = 'alta', temTexto = false;
  const f = Casca.folha({ titulo: 'Pendência em ' + (a.titulo || 'área sem título'), aoFechar: () => url && URL.revokeObjectURL(url), html: `
    <label class="bt largo" style="min-height:56px"><input type="file" id="npFoto" accept="image/*" capture="environment" class="so-leitor">${icone('camera')}<span id="npFotoT">Tirar a foto</span></label><img id="npVer" alt="Foto tirada" hidden style="max-height:180px;border-radius:6px;justify-self:start">
    <div class="fld"><label for="npTxt">O que está errado</label><textarea id="npTxt" rows="3"></textarea></div>
    <div class="fld"><label for="npTipo">Tipo</label><select id="npTipo">${lista.map(t => `<option>${esc(t)}</option>`).join('')}</select></div>
    ${pav ? '' : `<div class="fld"><label for="npPav">Andar nas pendências</label><select id="npPav"><option value="">Escolha</option>${pavs.map(p => `<option>${esc(p)}</option>`).join('') || `<option>${esc(a.pav)}</option>`}</select></div>`}
    <div class="fld"><span class="l">Prioridade</span><div class="conta" role="group" aria-label="Prioridade">${[['media', 'Média'], ['alta', 'Alta'], ['critica', 'Crítica']].map(([k, t]) => `<button type="button" data-p="${k}" aria-pressed="${k === prio}">${t}</button>`).join('')}</div></div>
    <p class="fraco">Andar e local já vão preenchidos: ${esc(pav || a.pav)}, ${esc(a.titulo || 'área sem título')}.${C.perfil === 'producao' ? ' A Segurança avalia e acompanha.' : ''}</p>
    <p class="msg err" id="npMsg" role="alert"></p><div class="pes"><button type="button" class="bt" id="npNao">Cancelar</button><button type="button" class="bt principal" id="npOk">Registrar pendência</button></div>` });
  const q = s => f.el.querySelector(s); q('#npNao').onclick = () => f.fechar(); q('#npTxt').oninput = () => { temTexto = !!q('#npTxt').value.trim(); };
  f.el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { prio = b.dataset.p; f.el.querySelectorAll('[data-p]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
  q('#npFoto').onchange = async e => { const arq = e.target.files[0]; if (!arq) return; q('#npMsg').textContent = ''; try { foto = await menor(arq); if (url) URL.revokeObjectURL(url); url = URL.createObjectURL(foto); q('#npVer').src = url; q('#npVer').hidden = false; q('#npFotoT').textContent = 'Trocar a foto'; } catch (x) { q('#npMsg').textContent = 'Esta foto não abriu. Tire outra.'; } };
  q('#npOk').onclick = async () => {
    const txt = q('#npTxt').value.trim(), pv = pav || q('#npPav').value, falta = [!foto && 'a foto', !txt && 'dizer o que está errado', !pv && 'o andar'].filter(Boolean); if (falta.length) { q('#npMsg').textContent = 'Falta: ' + falta.join(', ') + '.'; return; }
    const ok = q('#npOk'), diz = t => { q('#npMsg').textContent = t; }; ok.disabled = true; ok.textContent = 'Registrando…'; diz('');
    try {
      if (!feita) {
        const it = M.areaItems(a.pav).find(i => i.a.id === a.id), o = S.res.origin, hoje = new Date(), avalia = ['campo', 'producao'].includes(C.perfil); hoje.setDate(hoje.getDate() + (+prazos[prio] || 3));
        const row = { id, obra: C.obra.id, pavimento: pv, local_tipo: 'Outro', unidade: a.titulo || 'Área de risco', tipo: q('#npTipo').value, disciplina: avalia ? 'A definir' : 'Segurança', prioridade: prio, seguranca: true, descricao: txt, risco_ponto: a.id,
          prazo: `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`, ponto: it ? { pav: a.pav, x: +(it.lp[0] + o[0]).toFixed(3), y: +(it.lp[1] + o[1]).toFixed(3) } : null };
        if (avalia) row.status = 'avaliacao';
        const { error } = await sb.from('pendencias').insert(row); if (error && error.code !== '23505') throw error; feita = true; }
      // a pendência já está no banco: se a foto falhar, o mesmo botão manda só a foto
      const cam = `pendencias/${C.obra.id}/${id}/${fid}.jpg`, up = await sb.storage.from((window.MAPA_CONFIG || {}).bucket || 'arquivos').upload(cam, foto, { contentType: 'image/jpeg', upsert: false }); if (up.error && !/exists|duplicate/i.test(up.error.message || '')) throw up.error;
      const fo = await sb.from('pendencia_fotos').insert({ id: fid, pendencia: id, tipo: 'antes', caminho: cam }); if (fo.error && fo.error.code !== '23505') throw fo.error;
      f.fechar(true); Casca.aviso('Pendência registrada em ' + (a.titulo || 'área') + '.'); await lerPend(); M.carregarSegPend();
    } catch (e) { console.error(e); ok.disabled = false; ok.textContent = feita ? 'Enviar a foto de novo' : 'Registrar pendência'; diz(feita ? 'A pendência foi registrada, mas a foto não subiu. Confira a internet e envie de novo.' : 'Não foi registrada. Confira a internet e tente de novo. O que você preencheu continua aqui.'); }
  };
  // fechar no meio perde a foto e o texto: pergunta antes
  f.el.addEventListener('cancel', ev => { if ((foto || temTexto) && !confirm('Fechar sem registrar? A foto e o texto se perdem.')) { ev.preventDefault(); ev.stopImmediatePropagation(); } }, true);
}
async function menor(arq) { const u = URL.createObjectURL(arq), im = new Image(); try { im.src = u; await im.decode(); const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)), c = D.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .75)); if (!b) throw Error('foto'); return b; } finally { URL.revokeObjectURL(u); } }

/* ---------------- proteções: lista da Segurança ----------------
   Documento próprio (config/protecoes): config/obra é regravado inteiro pela clássica aberta e apagaria isto. */
async function lerProt() { try { const d = await Nuvem.db.doc('config/protecoes').get(); PROT = d.exists ? d.data() : null; } catch (e) { console.warn('proteções', e); } }
async function salvarProt(novo) { const base = PROT ? PROT.atualizado : null, o = Object.assign({}, PROT, novo, { atualizado: new Date().toISOString(), por: C.email }); await Nuvem.db.doc('config/protecoes').set(o, { base }); PROT = o; }
const erroProt = e => e.code === 'conflito' ? (PROT = e.atual, `${Nuvem.pessoas.nome(e.por)} mudou a lista enquanto você editava. Feche e abra de novo para ver a versão atual. Copie antes o que você escreveu.`) : 'Não foi salvo. Confira a internet e tente de novo.';
const campoEpi = (n, tem) => `<div class="fld"><span class="l">Só entre usando</span><div class="gchips epis" data-epi="${n}">${Object.entries(Placa.EPI).map(([k, t]) => `<label class="gchip"><input type="checkbox" value="${k}"${tem.includes(k) ? ' checked' : ''}>${t}</label>`).join('')}</div></div>`;
const lerEpi = (el, n) => [...el.querySelectorAll(`[data-epi="${n}"] input:checked`)].map(x => x.value);
function editarLista() {
  const por = (PROT && PROT.porRisco) || {}, ct = (PROT && PROT.contato) || {};
  const f = Casca.folha({ titulo: 'Proteções por tipo de risco', larga: true, html: `<p>Quem escreve é a Segurança da obra. Estes textos saem na placa de toda área que tem o risco. Dá para escrever um texto só para uma área na própria placa dela.</p>
    <div class="fg"><div class="fld"><label for="ctN">Quem responde pela Segurança</label><input id="ctN" value="${esc(ct.nome)}" placeholder="Nome"></div><div class="fld"><label for="ctT">Telefone ou ramal</label><input id="ctT" inputmode="tel" value="${esc(ct.tel)}"></div></div>
    ${M.GR.map(g => { const p = por[g.k]; return `<section data-g="${g.k}" class="secao" style="margin-top:8px"><header><h2><i style="display:inline-block;width:18px;height:18px;border-radius:50%;background:${g.c};margin-right:8px;vertical-align:-2px"></i>${g.n}</h2>${p ? '' : `<button type="button" class="bt limpo" data-sug="${g.k}">Usar uma sugestão</button>`}</header>${campoEpi(g.k, (p && p.epi) || [])}<div class="fld" style="margin-top:12px"><label for="tx_${g.k}">O que fazer, uma instrução por linha</label><textarea id="tx_${g.k}" rows="3">${esc(((p && p.texto) || []).join('\n'))}</textarea></div><p class="atencao" data-aviso hidden style="margin-top:6px"><b>Sugestão. Confira e corrija antes de salvar.</b></p></section>`; }).join('')}
    <p class="msg err" id="prMsg" role="alert"></p><div class="pes"><button type="button" class="bt" data-n>Cancelar</button><button type="button" class="bt principal" data-ok>Salvar</button></div>` });
  const q = s => f.el.querySelector(s); q('[data-n]').onclick = () => f.fechar();
  f.el.querySelectorAll('[data-sug]').forEach(b => b.onclick = () => { const k = b.dataset.sug, s = Placa.SUGESTAO[k], x = q(`[data-g="${k}"]`); x.querySelectorAll('input').forEach(i => { i.checked = s.epi.includes(i.value); }); x.querySelector('textarea').value = s.texto.join('\n'); x.querySelector('[data-aviso]').hidden = false; b.hidden = true; });
  q('[data-ok]').onclick = async () => { const o = {}; for (const g of M.GR) { const epi = lerEpi(f.el, g.k), texto = Placa.linhas(q('#tx_' + g.k).value); if (epi.length || texto.length) o[g.k] = { epi, texto }; }
    q('[data-ok]').disabled = true; try { await salvarProt({ porRisco: o, contato: { nome: q('#ctN').value.trim(), tel: q('#ctT').value.trim() } }); f.fechar(true); Casca.aviso('Proteções salvas. As placas já saem com elas.'); } catch (e) { q('#prMsg').textContent = erroProt(e); q('[data-ok]').disabled = false; } };
}

/* ---------------- placa da área ---------------- */
const lembrar = () => { try { return JSON.parse(localStorage.getItem('risco_placa')) || {}; } catch (e) { return {}; } }, guardar = o => { try { localStorage.setItem('risco_placa', JSON.stringify(o)); } catch (e) {} };
const doPapel = () => { const l = lembrar(); return `<div class="fg"><div class="fld"><span class="l">Tamanho</span><div class="conta" role="group" aria-label="Tamanho" data-op="folha">${['A4', 'A3'].map(t => `<button type="button" data-v="${t}" aria-pressed="${(l.folha || 'A4') === t}">${t}</button>`).join('')}</div></div>
  <div class="fld"><span class="l">Impressão</span><div class="conta" role="group" aria-label="Impressão" data-op="cor">${[['', 'Preto'], ['1', 'Cor']].map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${(l.cor || '') === v}">${t}</button>`).join('')}</div></div></div>`; };
function ligarPapel(el) { el.querySelectorAll('[data-op] button').forEach(b => b.onclick = () => { b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); guardar(lerPapel(el)); }); }
const lerPapel = el => Object.fromEntries([...el.querySelectorAll('[data-op]')].map(d => [d.dataset.op, d.querySelector('[aria-pressed=true]').dataset.v]));
const quando = a => { const r = M.lastRev(a.pav), d = r && !M.changedSince(a.pav) ? r.data : a.atualizado || (r && r.data); return d ? (r && !M.changedSince(a.pav) ? 'Revisado em ' : 'Atualizado em ') + (d.length > 10 ? new Date(d).toLocaleDateString('pt-BR') : d.split('-').reverse().join('/')) : ''; };
async function montarPlaca(a, prot, papel) {
  await M.fontsReady(); const h = Placa.placa({ obra: C.obra.nome, pav: a.pav, area: a, prot, GBY: M.GBY, cor: !!papel.cor, folha: papel.folha, contato: PROT && PROT.contato, data: quando(a), qr: await Casca.qr(Casca.endereco(`risco.html?obra=${encodeURIComponent(C.obra.id)}&pav=${encodeURIComponent(a.pav)}&area=${encodeURIComponent(a.id)}`)) });
  // texto comprido: diminui até caber na folha
  const m = D.createElement('div'); m.className = 'medir'; m.innerHTML = h; D.body.append(m); const c = m.querySelector('.meio'), h1 = m.querySelector('h1'); let z = 1;
  if (h1.textContent.length > 26) h1.style.fontSize = Math.max(24, 40 * 26 / h1.textContent.length) + 'pt';
  while (c.scrollHeight > c.clientHeight + 1 && z > .6) { z = +(z - .04).toFixed(2); c.style.setProperty('--z', z); }
  const cabe = c.scrollHeight <= c.clientHeight + 1, out = m.innerHTML; m.remove(); return { html: out, cabe };
}
function dialogoPlaca(id) {
  const a = M.areaById(id); if (!a) return; const p = Placa.protecoes(a, PROT), ed = edita() && !S.rev, vazia = !p.epi.length && !p.texto.length;
  const f = Casca.folha({ titulo: 'Placa: ' + (a.titulo || 'área sem título'), larga: true, html: `<div class="placa-dlg"><div class="dentro2">${doPapel()}
    ${ed ? `${campoEpi('area', p.epi)}<div class="fld"><label for="plTx">O que fazer, uma instrução por linha</label><textarea id="plTx" rows="6">${esc(p.texto.join('\n'))}</textarea></div>
    <p class="fraco" id="plDe">${p.de === 'area' ? 'Textos escritos só para esta área.' : p.de === 'lista' ? 'Textos da lista por tipo de risco. Se mudar aqui, vale só para esta área.' : 'A Segurança ainda não escreveu as proteções destes riscos.'}</p>
    ${vazia && (a.riscos || []).length ? '<button type="button" class="bt" data-sug>Começar por uma sugestão</button>' : ''}${p.de === 'area' ? '<button type="button" class="bt limpo" data-lista style="justify-self:start">Voltar a usar a lista por tipo de risco</button>' : ''}
    <p class="atencao" data-aviso hidden><b>Sugestão. Confira e corrija: ao imprimir, o texto fica salvo com o seu nome.</b></p>` : vazia ? '<p class="fraco">A Segurança ainda não escreveu as proteções destes riscos. A placa sai com os riscos e os telefones.</p>' : ''}
    <p class="msg err" id="plMsg" role="alert"></p></div><div class="previa" id="plVer" aria-label="Como a placa vai sair"></div></div>
    <div class="pes"><button type="button" class="bt" data-n>Cancelar</button><button type="button" class="bt principal" data-ok>${icone('imprimir', 'p')}Imprimir a placa</button></div>` });
  const q = s => f.el.querySelector(s), ler = () => ed ? { epi: lerEpi(f.el, 'area'), texto: Placa.linhas(q('#plTx').value) } : p, igual = x => JSON.stringify([x.epi, x.texto]) === JSON.stringify([p.epi, p.texto]); let vez = 0, soLista = false;
  const ver = async () => { const n = ++vez, r = await montarPlaca(a, ler(), lerPapel(f.el)); if (n !== vez) return; q('#plVer').innerHTML = r.html; q('#plMsg').textContent = r.cabe ? '' : 'O texto não cabe na folha. Tire alguma instrução.'; q('[data-ok]').disabled = !r.cabe; };
  ligarPapel(f.el); f.el.addEventListener('click', ev => { if (ev.target.closest('[data-op]')) ver(); }); f.el.addEventListener('input', () => { soLista = false; clearTimeout(ver.t); ver.t = setTimeout(ver, 250); }); ver();
  q('[data-n]').onclick = () => f.fechar();
  if (q('[data-sug]')) q('[data-sug]').onclick = () => { const s = Placa.protecoes({ riscos: a.riscos }, { porRisco: Placa.SUGESTAO }); f.el.querySelectorAll('[data-epi] input').forEach(i => { i.checked = s.epi.includes(i.value); }); q('#plTx').value = s.texto.join('\n'); q('[data-aviso]').hidden = false; q('[data-sug]').hidden = true; ver(); };
  if (q('[data-lista]')) q('[data-lista]').onclick = () => { const s = Placa.protecoes({ riscos: a.riscos }, PROT); f.el.querySelectorAll('[data-epi] input').forEach(i => { i.checked = s.epi.includes(i.value); }); q('#plTx').value = s.texto.join('\n'); soLista = true; ver(); };
  q('[data-ok]').onclick = async () => { const novo = ler(), papel = lerPapel(f.el); q('[data-ok]').disabled = true;
    if (ed && (soLista || !igual(novo))) { const na = M.clone(M.areaById(id) || a); if (soLista) delete na.placa; else na.placa = Object.assign(novo, { por: C.email, em: new Date().toISOString() });
      const ok = await M.Store.saveArea(na); if (ok === null) { f.fechar(true); return; } if (!ok) { q('#plMsg').textContent = 'O texto não foi salvo e a placa não foi impressa. Confira a internet e tente de novo.'; q('[data-ok]').disabled = false; return; } M.afterDataChange(); }
    const r = await montarPlaca(M.areaById(id) || a, novo, papel); f.fechar(true); await Casca.imprimir(r.html, { folha: papel.folha, margem: '0', nome: 'Placa de risco, ' + (a.titulo || 'área') }); };
}

/* ---------------- cartaz do andar ---------------- */
function plantaCartaz(st, cor) {   // a mesma estrutura do mapa, com cada área numerada como na lista
  const its = M.areaItems(st.name), [x0, y0, x1, y1] = M.planBB(st), W = 2400, H = 1500, m = 60, s = Math.min((W - 2 * m) / (x1 - x0), (H - 2 * m) / (y1 - y0)), V = { s, D: 1, tx: W / 2 - (x0 + x1) / 2 * s, ty: H / 2 + (y0 + y1) / 2 * s }, c = D.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); M.renderStructure(x, st, V, Object.assign({}, M.PAPER, { lw: 2.5 }), 1);
  x.setTransform(s, 0, 0, -s, V.tx, V.ty); x.lineJoin = 'round'; its.forEach(i => { x.globalAlpha = cor ? .3 : .16; x.fillStyle = cor ? i.color || '#777' : '#000'; x.fill(i.path, 'evenodd'); x.globalAlpha = 1; x.strokeStyle = cor ? i.color || '#000' : '#000'; x.lineWidth = 7 / s; x.stroke(i.path); });
  x.setTransform(1, 0, 0, 1, 0, 0); M.drawSyms(x, st, V, '#000'); x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 62px "Titillium Web",Arial,sans-serif';
  its.forEach((i, k) => { const X = i.lp[0] * s + V.tx, Y = -i.lp[1] * s + V.ty; x.beginPath(); x.arc(X, Y, 48, 0, 7); x.fillStyle = '#fff'; x.fill(); x.lineWidth = 7; x.strokeStyle = '#000'; x.stroke(); x.fillStyle = '#000'; x.fillText(k + 1, X, Y + 4); });
  return { img: c.toDataURL('image/png'), areas: its.map(i => i.a) };
}
async function montarCartaz(papel) {
  await M.fontsReady(); const st = S.stByName.get(S.pav), p = plantaCartaz(st, !!papel.cor), ult = p.areas.map(a => quando(a)).filter(Boolean).sort((a, b) => a.slice(-10).split('/').reverse().join().localeCompare(b.slice(-10).split('/').reverse().join())).pop();
  const d = { obra: C.obra.nome, pav: S.pav, GBY: M.GBY, cor: !!papel.cor, img: p.img, contato: PROT && PROT.contato, data: ult, qr: await Casca.qr(Casca.endereco(`risco.html?obra=${encodeURIComponent(C.obra.id)}&pav=${encodeURIComponent(S.pav)}`)) };
  return Mapas.paginar({ classe: `cartaz ${papel.folha === 'A4' ? 'a4' : ''} ${papel.cor ? 'cor' : ''}`, cab: Placa.cabCartaz(d), rodape: Placa.pe(d), blocos: p.areas.map((a, k) => Placa.blocoCartaz(d, a, k + 1, Placa.protecoes(a, PROT))) });
}
function cartaz() {
  if (!S.pav || !M.areasOfPav(S.pav).length) { Casca.aviso('Este andar ainda não tem área de risco marcada.'); return; }
  const f = Casca.folha({ titulo: 'Cartaz de riscos: ' + S.pav, larga: true, html: `<div class="placa-dlg"><div class="dentro2">${doPapel()}<p>O desenho do andar com as áreas numeradas, e de cada uma os riscos e as proteções. A menor letra tem 4 mm, para ler em pé.</p><p class="fraco" id="ctFolhas"></p>${edita() ? '<button type="button" class="bt" data-prot style="justify-self:start">Editar as proteções e o contato</button>' : ''}</div><div class="previa" id="plVer" aria-label="Como o cartaz vai sair"></div></div>
    <div class="pes"><button type="button" class="bt" data-n>Cancelar</button><button type="button" class="bt principal" data-ok>${icone('imprimir', 'p')}Imprimir o cartaz</button></div>` });
  const q = s => f.el.querySelector(s); let html = '';
  const ver = async () => { q('[data-ok]').disabled = true; html = await montarCartaz(lerPapel(f.el)); q('#plVer').innerHTML = html; const n = q('#plVer').children.length; q('#ctFolhas').textContent = n > 1 ? `Sai em ${n} folhas: são muitas áreas para a letra continuar grande.` : 'Sai em uma folha.'; q('[data-ok]').disabled = false; };
  ligarPapel(f.el); f.el.addEventListener('click', ev => { if (ev.target.closest('[data-op]')) ver(); }); ver(); q('[data-n]').onclick = () => f.fechar(); if (q('[data-prot]')) q('[data-prot]').onclick = () => { f.fechar(true); editarLista(); };
  q('[data-ok]').onclick = async () => { const p = lerPapel(f.el); f.fechar(true); await Casca.imprimir(html, { folha: p.folha, margem: '0', nome: 'Riscos, ' + S.pav }); };
}
window.RiscoNovo = { comecar, montarPlaca, montarCartaz };
})();
