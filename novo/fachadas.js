/* =====================================================================
   Mapa de fachadas, versão nova. O desenho, as camadas, a cura e a exportação são o
   fachadas-motor.js, o mesmo da clássica. Aqui ficam a tela em volta, a explicação da
   aplicação antes da cura e o relatório final de cada fachada.
   ===================================================================== */
(function () {
'use strict';
const D = document, $ = id => D.getElementById(id), { esc, icone } = Casca, clicar = id => () => $(id).click();
let M, C, S, antes = '', desenhando = false;

window.TUTORIAL = [
  { alvo: '.vai', titulo: 'Escolha a fachada', texto: 'As setas passam para a fachada seguinte. Toque no nome para ver todas.' },
  { alvo: '#views', titulo: 'A fachada', texto: 'Cada cor é uma camada: chapisco, reboco, textura, pintura. Toque em uma parte pintada para ver a data, a equipe e a cura.' },
  { alvo: '#mvFiltros', titulo: 'Filtros', texto: 'Mostre uma camada só, troque a cor para data ou cura e veja como estava em um dia.' },
  { alvo: '#painel', titulo: 'Aplicações', texto: 'A lista do que já foi aplicado e o andamento em metros quadrados.' }];

Mapas.montar({
  titulo: 'Mapa de fachadas', vistas: false,
  nivel: { id: 'selF', nome: 'Fachada', menos: 'Fachada anterior', mais: 'Próxima fachada' },
  filtros: { nome: 'Filtros', html: `<div class="fld"><label for="selM">Mostrar</label><select id="selM"></select></div>
    <div class="fgrp"><span class="lbl">Cores</span><div class="conta" id="segCores" role="group" aria-label="Cores"><button type="button" data-cores="camada">Camada</button><button type="button" data-cores="data">Data</button><button type="button" data-cores="cura">Cura</button></div></div>
    <div class="fld"><label for="dRef">Como estava em</label><input type="date" id="dRef"></div>` },
  nova: { curto: 'Nova', onclick: clicar('bNova'), pode: () => pode() && !!S.fach.length },
  telas: `<canvas id="cv" aria-label="Vista da fachada"></canvas><div class="ov vbtns"><button type="button" class="ibtn" id="bFit">Enquadrar</button><button type="button" class="ibtn" id="bNiv" aria-pressed="true" title="Linhas e nomes dos pavimentos">Pavimentos</button></div>`,
  vazio: '',
  antes: '<div class="card" id="avCard" hidden></div>',
  abas: [{ id: 'apl', nome: 'Aplicações', html: '<div id="aplCard"><div id="aplList"></div></div>' }, { id: 'and', nome: 'Andamento', html: '<div id="resCard"><div id="resumo" class="rs"></div></div>' }],
  guardados: '<button id="obraNome"></button><button id="hQueb"></button><span id="modeChip"></span><a id="bObras"></a><button id="bCam"></button><button id="bGerar"></button><button id="bImgF"></button><button id="bFach"></button><button id="bPng"></button><button id="bCsv"></button><button id="bNova"></button>',
  puxa: () => { const n = S && S.fid ? S.apl.filter(a => a.fachada === S.fid).length : 0; return n ? `${n} ${n === 1 ? 'aplicação' : 'aplicações'} nesta fachada` : 'Aplicações e andamento'; },
  trocou(col, id, o) { const k = col === 'camadas' ? 'cam' : 'apl', l = S[k].filter(x => x.id !== id); if (o) l.push(o); S[k] = l; M.mudou(); M.depoisDados(); },
  mudou
});
window.MAPA_FICHA = ficha;
const cel = matchMedia('(max-width:760px)');
const alto = id => $(id).hidden ? 0 : $(id).offsetHeight;
window.MAPA_MARGEM = f => ({ e: window.Mapa.S.niv && (f.niveis || []).length ? 88 : 0, d: cel.matches ? 0 : 112, t: cel.matches ? 50 : 0, b: Math.max(alto('legend'), alto('drawbar')) });
new MutationObserver(() => { const n = !$('drawbar').hidden; if (n !== desenhando) { desenhando = n; requestAnimationFrame(() => window.Mapa.reenquadrar()); } }).observe($('drawbar'), { attributes: true, attributeFilter: ['hidden'] });
async function comecar() { M = window.Mapa; S = M.S; C = await Casca.pronta; mudou(); }
function pode() { return !!C && !S.ro && !S.semLer; }
function mudou() { if (!C) return; const k = [pode(), S.fach.length, S.apl.length > 0].join(); if (k !== antes) { antes = k; topo(); } if (S.fid) Mapas.endereco({ fachada: S.fid }); }
function topo() {
  const ed = pode(), f = S.fach.length;
  Casca.topo({ titulo: 'Fachadas', acoes: [
    ...(ed && f ? [{ id: 'nova', texto: 'Registrar aplicação', icone: 'mais', principal: true, onclick: clicar('bNova') }] : []),
    ...(S.apl.length ? [{ id: 'relatorio', texto: 'Relatório final', icone: 'imprimir', onclick: relatorio }] : []),
    ...(ed ? [{ id: 'camadas', texto: 'Camadas', icone: 'fachadas', onclick: clicar('bCam') }] : []),
    ...(f ? [{ id: 'imagem', texto: 'Baixar a fachada em imagem', icone: 'imagem', onclick: clicar('bPng') }, { id: 'planilha', texto: 'Baixar a planilha', icone: 'exportar', onclick: clicar('bCsv') }] : []),
    ...(ed ? [{ id: 'gerar', texto: 'Gerar as fachadas do projeto (IFC)', icone: 'projeto', onclick: clicar('bGerar') }, { id: 'img', texto: 'Nova fachada por imagem', icone: 'camera', onclick: clicar('bImgF') }] : []),
    ...(ed && f ? [{ id: 'nomes', texto: 'Mudar o nome ou excluir fachadas', icone: 'editar', onclick: clicar('bFach') }] : []),
    { id: 'cheia', soCel: true, texto: 'Tela cheia', icone: 'telacheia', onclick: Mapas.cheia },
    ...(ed ? [{ id: 'desfazer', soCel: true, texto: 'Desfazer a última mudança', icone: 'desfazer', onclick: Mapas.desfazer }] : [])] });
}

/* ---------------- aplicação antes da cura: a explicação ---------------- */
const falta = q => q.tipo === 'ordem' ? `${q.cB.nome} registrado antes do ${q.cA.nome} de ${M.fmtD(q.A.data)}` : `${q.cB.nome} sobre ${q.cA.nome} de ${M.fmtD(q.A.data)}, ${q.falta} ${q.falta === 1 ? 'dia' : 'dias'} antes do fim da cura`;
function ficha(d, s) {
  const a = M.aplById(s.id); if (!a) return; const q = M.quebras().filter(x => x.B.id === a.id), e = a.explicacao; if (!q.length && !e) return;
  const x = D.createElement('div'); x.className = 'decisao'; x.innerHTML = e ? `<b>Por que foi feito assim</b>${esc(e.texto)}<small>${esc(M.quem(e.por))}, ${new Date(e.em).toLocaleDateString('pt-BR')}</small>` : '<b>Falta a explicação</b>Ela sai no relatório final da fachada.';
  const ac = d.querySelector('.acts'); ac.before(x); if (!pode()) return;
  const b = D.createElement('button'); b.type = 'button'; b.className = 'btn sm ghost'; b.textContent = e ? 'Mudar a explicação' : 'Escrever a explicação'; b.onclick = () => explicar(a.id, q); ac.prepend(b);
}
function explicar(id, q) {
  const a = M.aplById(id), f = Casca.folha({ titulo: 'Explicação da aplicação', html: `${q.map(x => `<p>${esc(falta(x))}.</p>`).join('')}<div class="fld"><label for="exT">Por que foi feito assim</label><textarea id="exT" rows="4">${esc(a.explicacao && a.explicacao.texto)}</textarea></div><p class="msg err" id="exM" role="alert"></p><div class="pes"><button type="button" class="bt" data-n>Cancelar</button><button type="button" class="bt principal" data-ok>Salvar</button></div>` });
  const s = x => f.el.querySelector(x); s('[data-n]').onclick = () => f.fechar();
  s('[data-ok]').onclick = async () => { const t = s('#exT').value.trim(); if (!t) { s('#exM').textContent = 'Escreva a explicação.'; return; } s('[data-ok]').disabled = true;
    const n = Object.assign(JSON.parse(JSON.stringify(M.aplById(id) || a)), { explicacao: { texto: t, por: C.email, em: new Date().toISOString() } }), g = await M.gravar('aplicacoes/' + id, n);
    if (!g) { s('#exM').textContent = 'Não foi salvo. Confira a internet e tente de novo.'; s('[data-ok]').disabled = false; return; }
    f.fechar(true); S.apl = S.apl.map(y => y.id === id ? g : y); M.mudou(); M.depoisDados(); Casca.aviso('Explicação salva.'); };
}

/* ---------------- relatório final ---------------- */
const dias = l => l.join(' e ') + (l.length === 1 && l[0] === 1 ? ' dia' : ' dias');
const m2 = v => v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
function folhaDe(f, ref, cr) {
  const I = M.IMG.get(f.id), tot = I && I.areaParede, L = S.apl.filter(a => a.fachada === f.id && a.data <= ref && M.camById(a.camada)).sort((a, b) => (M.camById(a.camada).ordem || 0) - (M.camById(b.camada).ordem || 0) || (a.data < b.data ? -1 : 1)), Q = M.quebras().filter(q => q.f.id === f.id && q.B.data <= ref), sq = c => `<i class="amostra" style="background:${esc(c)}"></i>`;
  const cams = M.camsOrd().map(c => { const l = L.filter(a => a.camada === c.id), ds = l.map(a => a.data).sort(); return { c, cura: [...new Set(l.length ? l.map(M.curaApl) : [M.curaDe(c)])], n: l.length, area: l.length ? M.areaUniao(f.id, l) : 0, de: ds[0], ate: ds.at(-1), eq: [...new Set(l.map(a => a.equipe).filter(Boolean))].join(', ') }; });
  return `<section class="folha-papel arquivo fach"><h1>${esc(f.nome)}</h1><p>${esc(C.obra.nome)}. Relatório da fachada em ${M.fmtD(ref)}.</p>
    <div class="nums">${tot ? `<div><b>${m2(tot)} m²</b>de parede, sem as aberturas</div>` : ''}<div><b>${L.length}</b>${L.length === 1 ? 'aplicação' : 'aplicações'}</div>${L.length ? `<div><b>${M.fmtD(L.map(a => a.data).sort()[0])}</b>primeira aplicação</div><div><b>${M.fmtD(L.map(a => a.data).sort().at(-1))}</b>última aplicação</div>` : ''}</div>
    ${I && I.img ? `<img class="desenho" alt="${esc(f.nome)} com as camadas aplicadas" src="${M.imagemPapel(f, ref)}"><p class="n1">A cor é a da camada mais de cima, como na tabela.${Q.length ? ' Riscado de vermelho: aplicado antes do fim da cura.' : ''}</p>` : '<p>A imagem desta fachada não carregou.</p>'}
    <h2>Por camada</h2><table><thead><tr><th>Camada</th><th>Material</th><th class="n">Cura</th><th class="n">m²</th>${tot ? '<th class="n">Parede</th>' : ''}<th>De</th><th>Até</th><th>Equipe</th></tr></thead><tbody>${cams.map(x => `<tr><td>${sq(M.corCam(x.c))}${esc(x.c.nome)}</td><td>${esc(x.c.material || 'não informado')}</td><td class="n">${dias(x.cura)}</td><td class="n">${x.n ? m2(x.area) : '0'}</td>${tot ? `<td class="n">${Math.min(100, Math.round(x.area / tot * 100))}%</td>` : ''}<td>${x.n ? M.fmtD(x.de) : 'não aplicada'}</td><td>${x.n ? M.fmtD(x.ate) : ''}</td><td>${x.n ? esc(x.eq || 'não informada') : ''}</td></tr>`).join('')}</tbody></table>
    ${L.length ? `<h2>Aplicações</h2><table><thead><tr><th>Data</th><th>Camada</th><th class="n">m²</th><th>Equipe</th><th>Cura até</th><th>Observação</th><th>Registrado por</th></tr></thead><tbody>${L.map(a => `<tr><td>${M.fmtD(a.data)}</td><td>${esc(M.camById(a.camada).nome)}</td><td class="n">${m2(M.areaDe(a))}</td><td>${esc(a.equipe)}</td><td>${M.fmtD(M.libera(a))}</td><td>${esc(a.obs)}</td><td>${esc(M.quem(a.por))}</td></tr>`).join('')}</tbody></table>` : ''}
    <div style="break-inside:avoid"><h2>Antes do fim da cura</h2>${Q.length ? `<table><thead><tr><th>O que aconteceu</th><th class="n">m²</th><th>Explicação</th></tr></thead><tbody>${Q.map(q => `<tr><td>${esc(falta(q))}</td><td class="n">${m2(q.area)}</td><td>${q.B.explicacao ? esc(q.B.explicacao.texto) : '<b>sem explicação</b>'}</td></tr>`).join('')}</tbody></table>` : '<p>Nenhuma camada foi aplicada antes da hora.</p>'}</div>
    <div class="carimbo"><div><span>Obra</span><b>${esc(C.obra.nome)}</b></div><div><span>Endereço</span><b>${esc(cr.endereco)}</b></div><div><span>Execução</span><b>${esc(cr.execucao)}</b></div><div><span>Data</span><b>${M.fmtD(ref)}</b></div><div class="ass"><p>${cr.responsavel ? esc(cr.responsavel) + '<br>' : ''}Responsável técnico, Engenharia</p><p>Fiscalização</p></div></div></section>`;
}
// o carimbo fica em documento próprio: config/fachadas é regravado inteiro pela clássica aberta e o apagaria
async function relatorio() {
  let cr = {}; try { const d = await Nuvem.db.doc('config/carimbo').get(); if (d.exists) cr = d.data(); } catch (e) { console.warn('carimbo', e); }
  const com = S.fach.filter(f => S.apl.some(a => a.fachada === f.id)), ref0 = S.ref, base = cr.atualizado || null;
  const f = Casca.folha({ titulo: 'Relatório final de fachada', larga: true, html: `<div class="placa-dlg"><div class="dentro2"><p>Cada fachada sai em sua folha, com os metros quadrados de cada camada, as datas, a equipe, o material e o carimbo. Na impressão dá para salvar em PDF.</p>
    <div class="fld"><span class="l">Fachadas</span><div class="gchips epis">${S.fach.map(x => `<label class="gchip"><input type="checkbox" value="${esc(x.id)}"${com.includes(x) ? ' checked' : ''}>${esc(x.nome)}</label>`).join('')}</div></div>
    <div class="fld"><label for="rfD">Situação em</label><input type="date" id="rfD" value="${esc(ref0)}"></div>
    ${[['endereco', 'Endereço da obra'], ['execucao', 'Execução'], ['responsavel', 'Responsável técnico']].map(([k, t]) => `<div class="fld"><label for="rf_${k}">${t}</label><input id="rf_${k}" value="${esc(cr[k])}"></div>`).join('')}<p class="msg err" id="rfM" role="alert"></p></div><div class="previa" id="rfV" aria-label="Como o relatório vai sair"></div></div>
    <div class="pes"><button type="button" class="bt" data-n>Cancelar</button><button type="button" class="bt principal" data-ok>${icone('imprimir', 'p')}Imprimir ou salvar em PDF</button></div>` });
  const q = s => f.el.querySelector(s); let html = '', vez = 0;
  const ler = () => ({ endereco: q('#rf_endereco').value.trim(), execucao: q('#rf_execucao').value.trim(), responsavel: q('#rf_responsavel').value.trim() });
  const ver = async () => { const n = ++vez, l = S.fach.filter(x => q(`.epis input[value="${CSS.escape(x.id)}"]`).checked); q('[data-ok]').disabled = true; for (const x of l) for (let i = 0; i < 100 && (!M.IMG.get(x.id) || M.IMG.get(x.id).carregando); i++) { M.carregarImg(x); await new Promise(r => setTimeout(r, 200)); } if (n !== vez) return;
    html = l.map(x => folhaDe(x, q('#rfD').value || ref0, ler())).join(''); q('#rfV').innerHTML = html || '<p class="fraco">Escolha uma fachada.</p>'; q('[data-ok]').disabled = !l.length;
    const sem = M.quebras().filter(x => l.includes(x.f) && !x.B.explicacao).length; q('#rfM').textContent = sem ? `${sem} ${sem === 1 ? 'aplicação antes da cura está' : 'aplicações antes da cura estão'} sem explicação. Dá para imprimir assim mesmo.` : ''; };
  f.el.addEventListener('input', () => { clearTimeout(ver.t); ver.t = setTimeout(ver, 300); }); ver(); q('[data-n]').onclick = () => f.fechar();
  q('[data-ok]').onclick = async () => { clearTimeout(ver.t); await ver(); const n = ler(), l = html;
    if (pode() && ['endereco', 'execucao', 'responsavel'].some(k => (cr[k] || '') !== n[k])) { try { await Nuvem.db.doc('config/carimbo').set(Object.assign(n, { atualizado: new Date().toISOString() }), { base }); } catch (e) { console.warn('carimbo', e); Casca.aviso('O carimbo não ficou guardado para a próxima vez.', { erro: true }); } }
    f.fechar(true); await Casca.imprimir(l, { folha: 'A4', margem: '12mm', nome: 'Relatório de fachada, ' + C.obra.nome }); };
}
window.FachadasNova = { comecar, folhaDe };
})();
