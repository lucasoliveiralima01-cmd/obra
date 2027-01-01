/* Peças das páginas novas que usam os motores da raiz (almoxarifado-motor.js, ceramicas-motor.js e planejamento-motor.js):
   as janelas onde os formulários do motor aparecem, as perguntas, os recados e a planilha. Vem depois de casca.js. */
(function () {
'use strict';
const D = document, $ = id => D.getElementById(id), ic = Casca.icone;
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// o motor escreve "texto · texto"; na nova, vírgula
const limpo = t => t.replace(/ · /g, ', ').replace(/^ · | · $/g, ', ').replace(/📷 |⛔/g, '');

D.body.insertAdjacentHTML('beforeend', `
  <dialog id="ovl" class="folha larga motor" aria-labelledby="ovlT" hidden><header><h2 id="ovlT" tabindex="-1" autofocus></h2><button type="button" id="ovlX" aria-label="Fechar">${ic('fechar')}</button></header><div class="dentro" id="ovlB"></div><footer class="pes" id="ovlF"></footer></dialog>
  <dialog id="scan" class="leitor" aria-label="Ler código" hidden><div class="cena"><video id="scanV" playsinline muted autoplay></video><div class="mira" aria-hidden="true"></div><p class="dica" role="status"></p><button type="button" class="vx" id="scanX" aria-label="Fechar o leitor">${ic('fechar')}</button></div>
    <div class="acoes"><span id="scanSt" role="status"></span><label class="bt" tabindex="0">${ic('imagem', 'p')}Tirar foto do código<input type="file" accept="image/*" capture="environment" id="scanF" hidden></label><button class="bt" type="button" id="scanD">Digitar o código</button></div></dialog>
  <dialog id="viewer" class="ampliada" aria-label="Foto ampliada" hidden><button type="button" class="vx" id="viewerX" aria-label="Fechar a foto">${ic('fechar')}</button><img id="viewerImg" alt="Foto ampliada"></dialog>`);

// o motor abre e fecha com "hidden"; aqui vira janela de verdade (foco preso, Esc, por cima de tudo)
for (const [id, sair] of [['ovl', 'ovlX'], ['scan', 'scanX'], ['viewer', 'viewerX']]) { const d = $(id);
  new MutationObserver(() => { if (!d.hidden && !d.open) d.showModal(); else if (d.hidden && d.open) d.close(); }).observe(d, { attributes: true, attributeFilter: ['hidden'] });
  d.addEventListener('cancel', ev => { if (ev.target !== d) return; ev.preventDefault(); $(sair).click(); });
  d.addEventListener('close', () => { if (!d.hidden) d.showModal(); }); }   // o voltar do Android pode fechar sem perguntar: só some quando o motor fecha
D.querySelector('#scan label').addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); $('scanF').click(); } });

function varrer(no) { const w = D.createTreeWalker(no, NodeFilter.SHOW_TEXT); let n;
  while ((n = w.nextNode())) { const p = n.parentNode; if (!p || p.tagName === 'TEXTAREA' || (p.tagName === 'OPTION' && !p.hasAttribute('value'))) continue; const t = limpo(n.data); if (t !== n.data) n.data = t; } }
const olho = new MutationObserver(l => l.forEach(m => m.addedNodes.forEach(n => n.nodeType === 1 ? varrer(n) : n.nodeType === 3 && n.parentNode && varrer(n.parentNode))));
olho.observe($('pagina'), { childList: true, subtree: true }); olho.observe($('ovl'), { childList: true, subtree: true });

function aviso(t, ms) { t = limpo(String(t)); Casca.aviso(t, { erro: /^(Não|Só há|Só |Este |Esta etiqueta|O pallet|O material|Já existe|Sem )/.test(t) || /sem internet|falta atualizar/i.test(t) }); }
function perguntar(t) { const i = t.indexOf('?'), [tit, resto] = i > 0 && i < 90 ? [t.slice(0, i + 1), t.slice(i + 1).trim()] : ['Confirmar', t];
  const verbo = /^(Excluir|Desfazer|Tirar|Fechar)/.exec(tit); return Casca.pergunta({ titulo: limpo(tit), texto: limpo(resto), sim: verbo ? verbo[1] : 'Sim', nao: 'Voltar', perigo: !!verbo }); }
function pedir(t, v) { return new Promise(ok => { let r = null; const f = Casca.folha({ titulo: limpo(t.split('\n')[0]).replace(/:$/, ''), aoFechar: () => { ok(r); },
  html: `<form><label class="campo"><span>${esc(limpo(t.split('\n').slice(1).join(' ')) || 'Código')}</span><input class="entra" value="${esc(v || '')}" autocomplete="off"></label><div class="pes" style="margin-top:16px"><button class="bt principal">Continuar</button></div></form>` });
  const i = f.el.querySelector('input'); i.focus(); i.select(); f.el.querySelector('form').onsubmit = ev => { ev.preventDefault(); r = i.value; f.fechar(); }; }); }
async function planilha(nome, abas) {
  try { await AppObra.lib('https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'); } catch (e) { return Casca.aviso('Sem internet para montar a planilha. Tente de novo.', { erro: true }); }
  const X = window.XLSX, wb = X.utils.book_new();
  for (const a of abas) { const ws = X.utils.aoa_to_sheet(a.linhas, { cellDates: true, dateNF: 'dd/mm/yyyy' }); ws['!cols'] = a.larg.map(wch => ({ wch })); if (a.linhas.length > 1) ws['!autofilter'] = { ref: ws['!ref'] }; X.utils.book_append_sheet(wb, ws, a.nome.slice(0, 31)); }
  const u = URL.createObjectURL(new Blob([X.write(wb, { bookType: 'xlsx', type: 'array', cellDates: true })], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const l = D.createElement('a'); l.href = u; l.download = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\\/:*?"<>|]/g, '-') + '.xlsx'; l.click(); setTimeout(() => URL.revokeObjectURL(u), 60000);
}
// abas da página, com o endereço acompanhando (trocar de versão, voltar e recarregar caem no mesmo lugar)
const abasHtml = (l, atual, nome) => `<nav class="abas" aria-label="${esc(nome)}">${l.map(([k, t, n]) => `<a href="${esc(endereco({ aba: k }))}" data-aba="${k}"${k === atual ? ' aria-current="page"' : ''}>${esc(t)}${n ? `<b class="num">${n}</b>` : ''}</a>`).join('')}</nav>`;
function endereco(o) { const u = new URLSearchParams(location.search), n = new URLSearchParams(); n.set('obra', u.get('obra') || ''); for (const k in o) if (o[k]) n.set(k, o[k]); return location.pathname + '?' + n; }
// trocar de aba entra no histórico, para o voltar do celular cair na aba anterior
const irPara = o => { const u = new URLSearchParams(location.search), outra = u.get('aba') && (u.get('aba') !== o.aba || (u.get('ver') || '') !== (o.ver || '') && u.get('ver')); history[outra ? 'pushState' : 'replaceState'](null, '', endereco(o)); };
const aoVoltar = fn => addEventListener('popstate', () => { const u = new URLSearchParams(location.search); fn(u.get('aba') || '', u.get('ver') || ''); });
window.Material = { varrer, $, esc, limpo, aviso, perguntar, pedir, planilha, abasHtml, endereco, irPara, aoVoltar };
})();
