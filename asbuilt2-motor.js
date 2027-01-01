/* =====================================================================
   Motor do As-built, um só para as duas versões do site: asbuilt2.html (clássica) e novo/asbuilt2.html (que só troca a
   barra, a volta, as cores e os ícones). Ele acha as peças da página pelo id. A aparência comum está em asbuilt2.css.
   ===================================================================== */
{
'use strict';
const $ = id => document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (t, ms) => { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, ms || 3800); };
const pl = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
// janela com botões [[valor, texto]…], o último em destaque. Devolve o valor escolhido; '' = cancelou
const perguntar = (titulo, texto, ops) => new Promise(ok => { const dl = document.createElement('dialog'); dl.className = 'dlg'; dl.innerHTML = `<form method="dialog"><h3>${esc(titulo)}</h3><p style="white-space:pre-line">${esc(texto)}</p>
  <div class="row" style="justify-content:flex-end"><button class="opt" value="">Cancelar</button>${ops.map(([v, r], i) => `<button class="${i === ops.length - 1 ? 'btn' : 'opt'}" value="${v}">${esc(r)}</button>`).join('')}</div></form>`;
  document.body.appendChild(dl); dl.onclose = () => { dl.remove(); ok(dl.returnValue); }; dl.showModal(); });
const tok = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const B = window.AB2Base, PR = window.AB2Prancha, ED_ = window.AB2Editor, CT_ = window.AB2Cotas, DI_ = window.AB2Disc, AP_ = window.AsBuiltPrancha, PA_ = window.AB2Painel;
// leitores de DXF e IFC: só quem importa arquivos (Engenharia, no computador) precisa; o celular não baixa nem interpreta esse código
let X_ = null; const RAIZ = new URL('.', document.currentScript.src).href;   // a versão nova (novo/) usa este mesmo arquivo
const leitores = () => Promise.all([AppObra.lib(RAIZ + 'dxf-leitor.js'), AppObra.lib(RAIZ + 'ifc-leitor.js').then(() => AppObra.lib(RAIZ + 'asbuilt-extrator.js'))]).then(() => { X_ = window.AsBuiltExtrator; });

/* armazenamento neste navegador (IndexedDB); sem ele, só na memória desta aba */
let DBNOME = 'asbuilt2';   // com o banco online: uma cópia por obra ('asbuilt3:<obra>')
const DB = (() => { let p = null; const mem = new Map();
  const abrir = () => p || (p = new Promise((ok, er) => { try { const r = indexedDB.open(DBNOME, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => er(r.error); } catch (e) { er(e); } }));
  // o iPhone derruba a conexão com a página em segundo plano (a câmera aberta, por exemplo): abre outra e tenta de novo
  const usar = async f => { try { return await f(await abrir()); } catch (e) { p = null; return f(await abrir()); } };
  return {
    fechar() { if (p) p.then(d => d.close(), () => {}); p = null; mem.clear(); },
    async ler(k) { try { return await usar(d => new Promise((ok, er) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => ok(q.result); q.onerror = () => er(q.error); })); } catch (e) { return mem.get(k); } },
    async gravar(k, v) { mem.set(k, v); try { await usar(d => new Promise((ok, er) => { const t = d.transaction('kv', 'readwrite'); if (v === undefined) t.objectStore('kv').delete(k); else t.objectStore('kv').put(v, k); t.oncomplete = ok; t.onerror = t.onabort = () => er(t.error); })); } catch (e) { toast('Não foi possível salvar neste navegador; os dados ficam só nesta aba.'); } }
  }; })();

const S = { aba: 'base', tipo: null, modelo: {}, sel: null, verTodo: false, editar: false, view: null, unis: {}, apto: null, cotaSel: null, camada: 'cotas', pr: { pav: null, apto: '', disc: '', escala: 0 } };
const salvarTipo = async () => { mostrarPasso(); marcar('tipo'); await DB.gravar('tipoA', S.tipo); };   // a marca do que falta subir vem antes: sem ela, a resposta do banco passa por cima do que acabou de ser digitado
// modelo da obra (selo, folha e notas): sobem só os campos mexidos neste aparelho; sem dizer quais, todos
const salvarModelo = async (...ks) => { if (!podeEditar()) return; mostrarPasso(); for (const k of ks.length ? ks : Object.keys(S.modelo)) NV.pend.campos[k] = 1; marcar('modelo'); await DB.gravar('modelo', S.modelo); };
// o que veio do banco (com os campos noutra ordem); diz se algo mudou aqui
const receberModelo = (r = {}) => { if (NV.pend.modelo || Object.keys({ ...r, ...S.modelo }).every(k => r[k] === S.modelo[k])) return false; S.modelo = r; DB.gravar('modelo', r); return true; };

/* banco online (nuvem.js, painel "asbuilt:<obra>"): a planta do tipo vai como arquivo (gzip) no Storage
   e o endereço em registros ab2/tipoA; o modelo em ab2/modelo; as medições, uma linha por apartamento, em ab2u/<apto>.
   O IndexedDB fica como cópia para trabalhar sem sinal; o que ainda não subiu fica em "pend" e sobe quando a internet voltar.
   Duas pessoas ao mesmo tempo: nas medições vale, item por item, a mais nova (AB2Cotas.juntar); na planta, cada final e cada
   disciplina à parte (AB2Base.juntarPlantas). O banco recusa gravar por cima de uma versão que este aparelho não viu (set com base). */
const NV = { n: null, pend: { tipo: 0, modelo: 0, campos: {}, unis: {}, itens: {} }, ref: null, t: null, subindo: false, semRede: false, guardar: false };
const gz = s => new Response(new Blob([s]).stream().pipeThrough(new CompressionStream('gzip'))).blob();
const gunzip = b => new Response(b.stream().pipeThrough(new DecompressionStream('gzip'))).text();
const podeEditar = () => !NV.n || NV.n.papel === 'editor';   // Administrador e Engenharia; Consulta só vê
const quem = () => (NV.n && NV.n.usuario && NV.n.usuario.email) || '', nomeDe = e => NV.n && NV.n.pessoas && NV.n.pessoas.nome ? NV.n.pessoas.nome(e) : e;
const dataHora = iso => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
// estado do salvamento, curto (cabe numa linha no celular); a explicação vai no title
const SINC = { 'salvando…': 'Enviando as alterações para o banco', 'salvo ✓': 'Tudo salvo no banco da obra', 'sem internet, guardado no aparelho': 'Sem conexão: guardado neste aparelho, sobe quando a internet voltar', 'só neste navegador': 'Sem banco: os dados ficam só neste navegador', 'conectado': 'Conectado ao banco da obra', 'sem permissão': 'Sem permissão para salvar no banco' };
const sinc = t => { const e = $('sinc'); if (e) { e.textContent = t || ''; e.title = SINC[t] || ''; } estadoMedir(); };
const falta = () => NV.pend.tipo || NV.pend.modelo || Object.keys(NV.pend.unis).length || fotosAqui().length;
function marcar(k, aptos) { if (!NV.n) return; sinc('salvando…'); if (k) NV.pend[k] = (NV.pend[k] || 0) + 1; for (const a of aptos || []) if (a) NV.pend.unis[a] = (NV.pend.unis[a] || 0) + 1;
  DB.gravar('pend', NV.pend); clearTimeout(NV.t); NV.t = setTimeout(subir, k === 'tipo' ? 4000 : 1200); }
async function subir() {
  const n = NV.n, P = NV.pend; if (!n || NV.subindo) return; NV.subindo = true; clearTimeout(NV.t); let espera = 1200;
  try {
    if (!podeEditar()) { P.tipo = P.modelo = 0; P.campos = {}; P.unis = {}; P.itens = {}; return; }
    for (const [a, v] of Object.entries(P.unis)) { await subirUni(a); if (P.unis[a] === v) { delete P.unis[a]; delete P.itens[a]; } }
    // shortcut: duas pessoas salvando o modelo no mesmo segundo, fica a última; gravar com base (como nas medições) se acontecer
    if (P.modelo) { const v = P.modelo, doc = n.db.doc('ab2/modelo'), r = { ...(await doc.get()).data() }, ks = Object.keys(P.campos);
      for (const k of ks.length ? ks : Object.keys(S.modelo)) if (S.modelo[k] === undefined) delete r[k]; else r[k] = S.modelo[k];
      await doc.set(r); if (P.modelo === v) { P.modelo = 0; P.campos = {}; if (receberModelo(r)) refazer(); } }
    if (P.tipo) { const v = P.tipo; if (S.tipo) await umPorVez(subirTipo); if (P.tipo === v) P.tipo = 0; }
    await subirFotos();
    NV.semRede = false; sinc(falta() ? 'salvando…' : 'salvo ✓');
  } catch (e) { console.warn('Falha ao subir', e); const neg = e.code === 'permission_denied'; espera = neg ? 300000 : 30000; sinc(neg ? 'sem permissão' : 'sem internet, guardado no aparelho');
    if (neg) toast('Sem permissão para salvar no banco.'); else if (!NV.semRede) toast('Sem conexão com o banco: fica guardado neste aparelho e sobe quando a internet voltar.'); NV.semRede = !neg;
  } finally { NV.subindo = false; DB.gravar('pend', P); if (falta()) NV.t = setTimeout(subir, espera); }   // o que mudou enquanto subia, ou não subiu, vai na próxima
}
/* medições */
async function subirUni(a) { const doc = NV.n.db.doc('ab2u/' + a); let r = (await doc.get()).data();
  for (let k = 0; ; k++) {
    if (r && receber(a, r)) { if (r.por && r.por !== quem()) toast(nomeDe(r.por) + ' também mexeu no apto ' + a + ' agora há pouco: as medições das duas pessoas foram juntadas.', 7000); refazer(); }
    try { return await doc.set(Object.assign({}, S.unis[a], { por: quem(), atualizado: new Date().toISOString() }), { base: r ? r.atualizado : null }); }
    catch (e) { if (e.code !== 'conflito' || k > 4) throw e; r = e.atual; } }   // outra pessoa gravou neste instante: junta com a dela e tenta de novo
}
// junta o que veio do banco com o que está neste aparelho; diz se algo mudou aqui
function receber(a, r) { const l = S.unis[a], u = l ? CT_.juntar(r, l) : Object.assign({}, r); if (l && CT_.mesmas(u, l)) return false; S.unis[a] = u; DB.gravar('unidadesA', S.unis); return true; }
function juntarUnis(docs) { const mud = [], volta = [];
  for (const d of docs) { const r = d.data(); if (!r) continue; if (receber(d.id, r)) mud.push(d.id); if (podeEditar() && !NV.pend.unis[d.id] && !CT_.mesmas(S.unis[d.id], r)) volta.push(d.id); }
  if (volta.length) marcar(null, volta); return mud; }   // falta no banco algo que este aparelho tem: sobe de novo
/* planta */
let filaTipo = Promise.resolve(); const umPorVez = f => (filaTipo = filaTipo.then(f, f));   // ler e gravar a planta nunca ao mesmo tempo
// troca a planta em uso: alturas no contrapiso, um final escolhido que exista e os recortes refeitos
const acertar = t => { DI_.acertarAlturas(t); DI_.acertarGas(t); };
function usarTipo(t) { S.tipo = t; RECS.clear(); DPAV.clear(); if (!t) return; acertar(t); if (!(t.finais || []).some(f => f.final === S.sel)) S.sel = t.finais[0] && t.finais[0].final; }
const baixarTipo = async ref => { const t = JSON.parse(await gunzip(await (await fetch(await NV.n.blobUrl(ref.asset))).blob())); acertar(t); return t; };
/* planta nova no banco: entram só as partes que a outra pessoa mudou, e o que está sendo editado aqui fica. Devolve false (nada
   novo), true (veio inteira) ou a lista das partes trocadas. shortcut: os dois no mesmo final: fica o deste aparelho e a do outro
   vai para as versões anteriores; juntar linha por linha se isso virar rotina. */
async function lerTipo(ref) { if (!ref || !ref.asset || (S.tipo && NV.ref && NV.ref.asset === ref.asset)) return false;
  const t = await baixarTipo(ref), s0 = NV.ref && NV.ref.somas; let mudou = true;
  if (S.tipo && podeEditar() && (s0 || NV.pend.tipo)) { const j = B.juntarPlantas(S.tipo, t, s0), nomes = j.dois.filter(k => k !== 't|vis' && s0).map(k => k[0] === 'f' ? 'o final ' + k.slice(2) : k[0] === 'd' ? DI_.NOMES[k.slice(2)] || k.slice(2) : 'a planta de fundo'); mudou = j.mudou;
    if (j.dois.length) NV.guardar = true;
    if (nomes.length) toast(nomeDe(ref.por || 'Outra pessoa') + ' também mudou ' + [...new Set(nomes)].join(', ') + ': ficou como está neste aparelho. A outra versão está em Versões anteriores, na engrenagem.', 12000); usarTipo(S.tipo); }
  else { S.view = null; usarTipo(t); }
  NV.ref = Object.assign({}, ref, { somas: B.somas(t) }); await DB.gravar('tipoA', S.tipo); await DB.gravar('ref', NV.ref); return mudou; }
const puxarTipo = ref => umPorVez(() => lerTipo(ref));
async function subirTipo() { const n = NV.n, doc = n.db.doc('ab2/tipoA'); let r = (await doc.get()).data();
  for (let k = 0; ; k++) {
    if (r) await lerTipo(r);
    S.tipo.finais.forEach(cotasDe); await DB.gravar('tipoA', S.tipo);   // as cotas vão junto: todos medem nas mesmas (mesmos ids)
    const texto = JSON.stringify(S.tipo), somas = B.somas(S.tipo), em = new Date().toISOString(), up = await n.assets.upload(new File([await gz(texto)], 'tipoA.json.gz', { type: 'application/gzip' }));
    // a versão que sai fica guardada (as 5 últimas, com pelo menos uma hora entre elas: cada ajuste no desenho grava)
    const vs = (r && r.versoes) || [], sai = r && r.asset ? { asset: r.asset, em: r.em || em, por: r.por || '' } : null, fica = sai && (NV.guardar || !vs.length || Date.parse(sai.em) - Date.parse(vs[0].em) > 36e5), lista = fica ? [sai, ...vs] : vs;
    const nova = { asset: up.id, em, por: quem(), atualizado: em, versoes: lista.slice(0, 5) };
    try { await doc.set(nova, { base: r ? r.atualizado : null }); }
    catch (e) { if (e.code !== 'conflito') throw e; n.assets.delete(up.id).catch(() => {}); if (k > 2) throw e; r = e.atual; continue; }   // outra falha pode ter gravado sem a resposta chegar: o arquivo fica
    NV.ref = Object.assign({ somas }, nova); NV.guardar = false; DB.gravar('ref', NV.ref); for (const v of lista.slice(5).concat(sai && !fica ? [sai] : [])) n.assets.delete(v.asset).catch(() => {}); return; }
}
async function puxar() { const n = NV.n;
  const [rt, rm, ru] = await Promise.all([n.db.doc('ab2/tipoA').get(), n.db.doc('ab2/modelo').get(), n.db.collection('ab2u').get()]);
  let mud = await puxarTipo(rt.exists && rt.data()) !== false;
  if (rm.exists && receberModelo(rm.data())) mud = true;
  if (juntarUnis(ru.docs).length) mud = true;
  return mud; }
// recarrega a tela com o que chegou do banco; no meio de uma digitação ou de um traço, espera terminar. Na Base, o zoom fica
const ocupado = () => { const a = document.activeElement; return (a && /INPUT|TEXTAREA/.test(a.tagName) && a.value !== a.defaultValue && $('corpo').contains(a)) || (S.aba === 'campo' && S.dedo) || (S.aba === 'base' && (ED.arr || ED.pts.length)); };
function refazer() { clearTimeout(refazer.t); if (ocupado()) { refazer.t = setTimeout(refazer, 2000); return; } const v = S.view; tela(); if (v && S.aba === 'base' && S.tipo) { S.view = v; desenharEd(); } }
const finalSel = () => S.tipo && S.tipo.finais.find(f => f.final === S.sel);
const faixa = f => f.pavs.length ? f.pavs[0] + f.final + (f.pavs.length > 1 ? ' a ' + f.pavs[f.pavs.length - 1] + f.final : '') : f.final;
const pavsTexto = f => f.pavs.length ? f.pavs[0] + 'º' + (f.pavs.length > 1 ? ' ao ' + f.pavs[f.pavs.length - 1] + 'º' : '') : '—';
// recorte de cada final, refeito só quando o contorno muda
const RECS = new Map();
// corte no contorno: exato (em cima das faces) ou, nos contornos feitos antes, com 8 cm de folga
const cortaDe = f => f.exato ? (a, b, P) => B.cortarSeg(a, b, P, null, 0.01) : B.cortarSeg;
// desenho do final num pavimento: o de todos, com os pilares daquele pavimento (IFC da estrutura) e o ajuste feito só para ele. null: igual ao de todos
const comPilares = (f, pav) => { const l = (S.tipo.pilares || {})[pav], d = f.desenho || ED_.congelar(recorte(f)); return l ? ED_.trocarPilares(d, l, q => B.pilarNoContorno(q, f.poly, f.exato)) : d; };
const DPAV = new Map();   // só as abas Medições e Prancha leem daqui (o desenho não muda nelas); limpa a cada troca de tela
function desenhoPav(f, pav) { if (!pav || (!(S.tipo.pilares || {})[pav] && !(f.pav || {})[pav])) return null; const k = f.final + '|' + pav; if (!DPAV.has(k)) DPAV.set(k, ED_.comAjuste(comPilares(f, pav), (f.pav || {})[pav])); return DPAV.get(k); }
const recorte = (f, pav) => { const d = desenhoPav(f, pav) || f.desenho; if (d) return ED_.recortarDesenho(d, f.poly, cortaDe(f), B.dentro);   // congelado: o contorno diz a área que aparece
  const k = JSON.stringify(f.poly), c = RECS.get(f.final); if (c && c.k === k) return c.r; const r = B.recorteFinal(S.tipo.base, f.poly, f.exato); RECS.set(f.final, { k, r }); return r; };

function abas() { document.querySelectorAll('[data-aba]').forEach(b => { b.setAttribute('aria-pressed', b.dataset.aba === S.aba); b.onclick = () => { if (S.aba === 'base' || b.dataset.aba === 'base') S.view = null; S.aba = b.dataset.aba; S.editar = false; abas(); tela(); }; }); }
/* próximo passo de uma planta nova, no cabeçalho: some quando está tudo feito */
function mostrarPasso() { const d = $('passos'), D = $('passosD'), l = S.tipo && podeEditar() ? PA_.passos(S.tipo, S.modelo, S.unis, DI_.NOMES) : [], p = l.find(x => !x.feito); d.hidden = !p; $('bQuadro').hidden = !S.tipo; if (!p) { D.open = false; return; }
  $('passoT').innerHTML = `<span>Próximo passo:</span> ${esc(p.acao || p.nome)}`; $('passoT').title = p.acao ? 'Abre a janela para escolher o arquivo' : 'Ir para o próximo passo'; $('passoT').onclick = () => { D.open = false; irPasso(p.k); };
  $('passosL').innerHTML = l.map((x, i) => `<button data-passo="${x.k}" ${x === p ? 'aria-current="step"' : ''}><span class="n ${x.feito ? 'ok' : ''}">${x.feito ? '✓' : i + 1}</span><span>${esc(x.nome)}<small>${esc(x.nota)}</small></span></button>`).join('');
  document.querySelectorAll('[data-passo]').forEach(b => b.onclick = () => { D.open = false; irPasso(b.dataset.passo); }); }
function irAba(a) { if (S.aba === a) return; S.aba = a; S.view = null; abas(); tela(); }
function irPasso(k) { const t = S.tipo;
  if (k === 'dxf') return MENU['Trocar a planta (DXF)…'](); if (k === 'cotas') { irAba('base'); return pedirCotas(); }
  if (k === 'selo') { irAba('modelo'); const i = ['empreendimento', 'responsavel', 'registro'].map(c => $('m_' + c)).find(e => !e.value.trim()); return i && i.focus(); }
  if (k === 'pavs') return pedirPavs(); if (k === 'contorno') return verContornos();
  irAba('base');
  if (document.querySelector('.edcorpo.sem')) { S.lado = true; telaEditor(); } document.querySelector('.disc').open = true;
  if (k === 'ref') return $('fRef').click();
  if (!t.ref) return toast('Importe antes a estrutura: é ela que dá a posição das instalações.'); const i = document.querySelector('[data-dfile]:not(.tem)'); if (i) { toast('Escolha o IFC de ' + DI_.NOMES[i.dataset.dfile] + '. Se a obra não tem, siga em Conferir os contornos, na lista do Próximo passo.', 9000); i.click(); } else toast('Todas as instalações já estão importadas.'); }
document.addEventListener('click', e => { if (!e.target.closest('#passos')) $('passosD').open = false; });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('passosD').open) { $('passosD').open = false; $('passoT').focus(); } });
// contorno conferido: na planta nova, as cotas do final saem já com o contorno certo
const marcarCt = f => { f.ctOk = 1; if (!f.cotas || S.tipo.mao && !f.cotaTirada) f.cotas = proporCotas(f); };
async function conferirContorno() { const f = finalSel(); marcarCt(f); const falta = S.tipo.finais.some(g => !PA_.conferido(g, S.unis)); await salvarTipo(); telaBase(); if (falta) verContornos(); else toast('Todos os contornos estão conferidos.'); }
// todos os contornos numa visão só: clicar num abre o editor dele; o botão confirma de uma vez os que faltam
function verContornos() { const t = S.tipo, dl = document.createElement('dialog'), fs = t.finais.filter(f => f.poly.length), falta = fs.filter(f => !PA_.conferido(f, S.unis)); dl.className = 'dlg quad ctos';
  dl.innerHTML = `<div class="qcab"><h3>Contornos</h3><span class="muted">O tracejado é o que sai na prancha. Clique no apartamento que precisar de ajuste.</span>${falta.length ? `<button class="btn" id="ctTodos">${falta.length === fs.length ? 'Estão todos certos' : falta.length > 1 ? 'Os ' + falta.length + ' que faltam estão certos' : 'O ' + falta[0].final + ' também está certo'}</button>` : ''}<button class="opt" id="ctFecha">Fechar</button></div>
    <div class="ctg">${fs.map(f => `<button data-ct="${esc(f.final)}" class="${falta.includes(f) ? 'nc' : ''}"><canvas></canvas><span><b>${esc(f.final)}</b> ${falta.includes(f) ? f.exato ? '' : '<small class="warn">confira de perto: a planta não fecha aqui</small>' : '<small class="ok">✓ conferido</small>'}</span></button>`).join('')}</div>`;
  document.body.appendChild(dl); dl.showModal(); dl.onclose = () => dl.remove(); $('ctFecha').onclick = () => dl.close();
  if ($('ctTodos')) $('ctTodos').onclick = async () => { $('ctTodos').disabled = true; $('ctTodos').textContent = 'Propondo as cotas…'; await new Promise(r => setTimeout(r, 30)); falta.forEach(marcarCt); await salvarTipo(); dl.close(); if (S.aba === 'base') telaBase(); toast('Contornos conferidos e cotas propostas.'); };
  dl.querySelectorAll('[data-ct]').forEach(b => { const f = fs.find(f => f.final === b.dataset.ct); desenharMini(b.firstChild, f); b.onclick = () => { dl.close(); irAba('base'); S.sel = f.final; S.view = null; ED.ferr = 'sel'; telaBase(); ferramenta('contorno'); }; }); }
function desenharMini(cv, f) { const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1, c = cv.getContext('2d'), xs = f.poly.map(p => p[0]), ys = f.poly.map(p => p[1]), x0 = Math.min(...xs) - 1, x1 = Math.max(...xs) + 1, y0 = Math.min(...ys) - 1, y1 = Math.max(...ys) + 1;
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); const s = Math.min(r.width / (x1 - x0), r.height / (y1 - y0)), X = x => r.width / 2 + (x - (x0 + x1) / 2) * s, Y = y => r.height / 2 - (y - (y0 + y1) / 2) * s; c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const risca = (ls, cor, larg) => { c.strokeStyle = tok(cor); c.lineWidth = larg; c.beginPath(); ls.forEach(p => p.forEach((q, i) => i ? c.lineTo(X(q[0]), Y(q[1])) : c.moveTo(X(q[0]), Y(q[1])))); c.stroke(); };
  risca(S.tipo.base.linhas.filter(l => l.pts.some(q => q[0] > x0 && q[0] < x1 && q[1] > y0 && q[1] < y1)).map(l => l.pts), '--peca', 0.6);
  const dentro = recorte(f).linhas, seg = l => l.segs.map(g => [[g[0], g[1]], [g[2], g[3]]]); risca(dentro.filter(l => l.cat !== 'parede' && l.cat !== 'pilar').flatMap(seg), '--ink', 0.6); risca(dentro.filter(l => l.cat === 'parede' || l.cat === 'pilar').flatMap(seg), '--ink', 1.5);
  c.setLineDash([5, 3]); risca([[...f.poly, f.poly[0]]], '--sel', 1.5); c.setLineDash([]); }
// pavimentos de cada final, já preenchidos com os dos títulos da planta: o que se digita vale também para os finais de baixo que tinham o mesmo valor
function pedirPavs() { const t = S.tipo, dl = document.createElement('dialog'), L = t.finais.map(f => [f.pavs[0] || '', f.pavs[f.pavs.length - 1] || '']), antes = JSON.parse(JSON.stringify(L)); dl.className = 'dlg pavs';
  dl.innerHTML = `<form method="dialog"><h3>Pavimentos de cada final</h3><p class="muted">Vieram dos títulos da planta. Complete com os outros pavimentos em que o apartamento existe. O que mudar num final vale também para os seguintes que estavam iguais a ele.</p>
    <div class="pvg" style="grid-template-rows:repeat(${Math.ceil(t.finais.length / 2)},auto)">${t.finais.map((f, i) => `<div><label for="pv${i}_0"><b>${esc(f.final)}</b></label><span>do</span><input id="pv${i}_0" inputmode="numeric" maxlength="2" data-pv="${i},0" aria-label="Final ${esc(f.final)}, primeiro pavimento"><span>ao</span><input id="pv${i}_1" inputmode="numeric" maxlength="2" data-pv="${i},1" aria-label="Final ${esc(f.final)}, último pavimento"></div>`).join('')}</div>
    <span class="msg err" id="pvErro" role="alert"></span><div class="row"><button class="btn" id="pvSalva">Está certo</button><button class="opt" value="nao" formnovalidate>Cancelar</button></div></form>`;
  const cs = [...dl.querySelectorAll('[data-pv]')], ij = c => c.dataset.pv.split(',').map(Number), mostra = menos => cs.forEach(c => { if (c !== menos) { const [i, j] = ij(c); c.value = L[i][j]; } });
  cs.forEach(c => { c.onfocus = () => c.select(); c.onchange = () => { const [i, j] = ij(c), v = parseInt(c.value, 10); PA_.descer(L, i, j, v >= 1 ? v : ''); mostra(); }; }); mostra();
  document.body.appendChild(dl); dl.onclose = () => dl.remove();
  $('pvSalva').onclick = async e => { e.preventDefault(); if (document.activeElement && document.activeElement.dataset.pv) document.activeElement.onchange(); const ruim = t.finais.find((f, i) => !(L[i][0] >= 1 && L[i][1] >= L[i][0])); if (ruim) { $('pvErro').textContent = 'No ' + ruim.final + ', escreva o primeiro e o último pavimento (ex.: 3 ao 7).'; return; }
    // só muda quem foi mexido: um final com falha no meio (2, 4) continua como estava
    const novos = t.finais.map((f, i) => [f, L[i]]).filter((x, i) => L[i].join() !== antes[i].join()).map(([f, [a, b]]) => [f, Array.from({ length: b - a + 1 }, (_, k) => a + k)]);
    if (!await gravarPavs(t, novos)) return; dl.close(); };
  dl.showModal(); }
/* quadro do que já foi medido: a contagem é a mesma do aviso da Prancha (semMedida) */
$('bQuadro').onclick = () => { const cams = ['cotas', ...Object.keys(DI_.NOMES)].filter(k => k === 'cotas' || (S.tipo.disc || {})[k]), nome = k => k === 'cotas' ? 'Cotas' : DI_.NOMES[k];
  const q = PA_.quadro(S.tipo.finais.filter(f => f.poly.length), S.unis, f => ['cotas', ...discDe(f)], (ap, f, k) => semMedida(ap, f, k)), aberto = q.find(p => p.feitos && p.feitos < p.tot), dl = document.createElement('dialog'); dl.className = 'dlg quad';
  const cel = (a, k) => { const c = a.cams[k]; return c && c[1] ? `<button class="lnk ${c[0] === c[1] ? 'tudo' : c[0] ? '' : 'nada'}" data-ir="campo" data-ap="${a.ap}" data-cam="${k}" title="Medir ${nome(k)} no ${a.ap}">${c[0]} de ${c[1]}</button>` : ''; };
  dl.innerHTML = `<div class="qcab"><h3>O que já foi medido</h3><button class="opt" id="qFecha">Fechar</button></div>${q.map(p => { const n = p.aptos.filter(a => a.feitos).length; return `<details ${p === aberto ? 'open' : ''}><summary><span>${p.pav}º pavimento</span><span class="barra"><i style="width:${p.tot ? 100 * p.feitos / p.tot : 0}%"></i></span><span class="muted">${p.feitos} de ${pl(p.tot, 'item', 'itens')}${n ? ', ' + n + ' de ' + p.aptos.length + ' apartamentos começados' : ''}</span></summary>
    <table><thead><tr><th>Apto</th>${cams.map(k => `<th>${nome(k)}</th>`).join('')}<th>Última medida</th><th></th></tr></thead><tbody>${p.aptos.map(a => `<tr><td><b>${a.ap}</b></td>${cams.map(k => `<td>${cel(a, k)}</td>`).join('')}<td>${a.ult ? dataHora(a.ult[0]) + (a.ult[1] ? ' <small class="muted">' + esc(nomeDe(a.ult[1])) + '</small>' : '') : ''}</td><td><button class="lnk" data-ir="prancha" data-ap="${a.ap}">Prancha</button></td></tr>`).join('')}</tbody></table></details>`; }).join('')}`;
  document.body.appendChild(dl); dl.onclose = () => dl.remove(); dl.onclick = e => { if (e.target === dl || e.target.id === 'qFecha') return dl.close(); const b = e.target.closest('[data-ir]'); if (!b) return; dl.close();
    const f = S.tipo.finais.find(f => aptosDe(f).includes(b.dataset.ap)); S.sel = f.final; S.view = null; S.pr.pav = +b.dataset.ap.slice(0, -f.final.length); S.apto = S.pr.apto = b.dataset.ap; S.cotaSel = null; if (b.dataset.cam) S.camada = b.dataset.cam; S.aba = b.dataset.ir; abas(); tela(); };
  dl.showModal(); };
function tela() { document.documentElement.classList.remove('medindo'); DPAV.clear(); ({ base: telaBase, campo: telaCampo, prancha: telaPrancha, modelo: telaModelo })[S.aba](); }

/* ======================= base do tipo ======================= */
async function carregarDxf(arq, manter) {
  const msg = $('mDxf'); if (msg) { msg.className = 'msg'; msg.textContent = 'Lendo ' + arq.name + '…'; }
  try {
    const errado = PA_.arquivoErrado(arq.name, 'dxf'); if (errado) throw new Error(errado);
    await leitores(); const dxf = DXFLeitor.lerDXF(await arq.arrayBuffer()), base = B.montarBase(dxf);
    if (!base.linhas.some(l => l.cat === 'parede')) throw new Error('nenhuma camada com "parede" no nome. Confira se é a planta de arquitetura, com as paredes em camada própria, e salve de novo em DXF.');
    const finais = B.proporFinais(base).map(f => ({ final: f.final, pavs: f.pavs, poly: f.poly, exato: f.exato }));
    const fam = {}; base.pecas.forEach(p => { fam[p.fam] = B.FAMS_FIXAS.includes(p.fam); });   // mobília e eletrodomésticos: no desenho, mas ocultos (liga-se em O que aparece)
    // trocar a planta (revisão do projeto): só o fundo muda; contornos, desenhos, cotas, disciplinas e medições ficam; finais novos entram
    if (manter && S.tipo) { const t = S.tipo, novos = finais.filter(f => !t.finais.some(g => g.final === f.final));
      t.base = base; t.arquivo = arq.name; t.vis.fam = Object.assign(fam, t.vis.fam); t.finais.push(...novos); t.finais.sort((a, b) => a.final.localeCompare(b.final));
      RECS.clear(); RASTER = null; SEGS = null; await salvarTipo(); tela();
      return toast('Planta trocada por ' + arq.name + '. Os desenhos e as medições ficaram' + (novos.length ? '; finais novos: ' + novos.map(f => f.final).join(', ') : '') + '.'); }
    S.tipo = { nome: 'Tipo A', mao: 1, arquivo: arq.name, base, finais, vis: { cat: Object.assign({}, PR.VIS_PADRAO.cat), fam, txt: Object.assign({}, PR.VIS_PADRAO.txt) } };
    S.sel = finais[0] ? finais[0].final : null; S.view = null; RECS.clear(); await salvarTipo();
    toast(finais.length ? finais.length + ' finais encontrados. O próximo passo está no alto da tela.' : 'A planta não tem os títulos dos apartamentos ("APTOS 402 a 702"). Acrescente os finais pela engrenagem.', 7000);
    tela();
  } catch (e) { console.error(e); const tx = 'A planta não entrou: ' + (e.message || e); if (msg) { msg.className = 'msg err'; msg.textContent = tx; } else toast(tx, 9000); }
}
// grupos do painel "O que aparece": linhas da arquitetura, peças por uso, textos
const GRUPO_FAM = { 'Vaso sanitário': 'Louças e metais', 'Pia e cuba': 'Louças e metais', 'Tanque': 'Louças e metais', 'Chuveiro': 'Louças e metais',
  'Fogão': 'Eletrodomésticos', 'Geladeira': 'Eletrodomésticos', 'Máquina de lavar': 'Eletrodomésticos', 'TV': 'Eletrodomésticos', 'Equipamentos (outros)': 'Eletrodomésticos' };
function gruposVis(cats, fams, txts) {
  const pecas = ['Louças e metais', 'Eletrodomésticos', 'Mobiliário'].map(g => [g, fams.filter(f => (GRUPO_FAM[f] || 'Mobiliário') === g).map(f => ['fam:' + f, f])]).filter(g => g[1].length);
  return [['Linhas da arquitetura', cats.map(c => ['cat:' + c[0], c[1]])], ...pecas, ['Textos', txts.map(c => ['txt:' + c[0], c[1]])]];
}
const pavRef = () => S.tipo.pavRef || ((S.tipo.finais.find(f => f.pavs.length) || { pavs: [4] }).pavs[0]);   // pavimento de referência: o 1º da planta, mesmo que depois se acrescentem pavimentos aos finais
const visLigado = (vis, k) => { const [g, x] = k.split(/:(.*)/); return g === 'fam' ? vis.fam[x] !== false : vis[g][x] !== undefined ? !!vis[g][x] : !!PR.VIS_PADRAO[g][x]; };
/* ações pouco usadas: no menu da engrenagem (app.js) */
const naBase = () => { if (!S.tipo) { toast('Carregue a planta do tipo primeiro.'); return false; } return true; };
const MENU = {
  'Trocar a planta (DXF)…': () => { if (!naBase()) return; const i = document.createElement('input'); i.type = 'file'; i.accept = '.dxf'; i.onchange = () => { const f = i.files[0];
    if (f && confirm('Trocar a planta de fundo por ' + f.name + '?\n\nOs contornos, os desenhos já editados, as cotas, as disciplinas e as medições ficam como estão. A planta nova vale para o fundo (Trazer do DXF), para os finais ainda não abertos e para "Refazer recorte".')) carregarDxf(f, true); }; i.click(); },
  'Acrescentar um final': () => { if (!naBase()) return; const t = S.tipo, base = t.base, dl = document.createElement('dialog'); dl.className = 'dlg';
    dl.innerHTML = `<form method="dialog"><h3>Acrescentar um final</h3><p class="muted">Para um apartamento que não foi achado na planta. Ele entra com um contorno quadrado no meio da tela; arraste os cantos até o lugar.</p>
      <label class="fld">Número do final<input id="nFin" inputmode="numeric" maxlength="3" autocomplete="off" placeholder="13"></label><p class="msg err" id="nFinM" role="alert"></p>
      <div class="row" style="justify-content:flex-end"><button class="opt" value="">Cancelar</button><button class="btn" value="ok">Acrescentar</button></div></form>`;
    document.body.appendChild(dl); const form = dl.querySelector('form'), inp = dl.querySelector('#nFin'), msg = dl.querySelector('#nFinM');
    form.onsubmit = e => { if (!e.submitter || e.submitter.value !== 'ok') return; const v = inp.value.trim(), fin = String(+v || v).padStart(2, '0');
      const erro = !/^\d{1,3}$/.test(v) ? 'Digite só o número (ex.: 13).' : t.finais.some(f => f.final === fin) ? 'O final ' + fin + ' já existe.' : '';
      if (erro) { e.preventDefault(); msg.textContent = erro; inp.focus(); } };
    dl.onclose = async () => { const ok = dl.returnValue === 'ok', fin = String(+inp.value.trim() || inp.value.trim()).padStart(2, '0'); dl.remove(); if (!ok) return;
      const v = S.view || { cx: (base.bb[0] + base.bb[2]) / 2, cy: (base.bb[1] + base.bb[3]) / 2 };
      t.finais.push({ final: fin, pavs: (t.finais[0] || { pavs: [] }).pavs.slice(), poly: [[v.cx - 2, v.cy - 2], [v.cx + 2, v.cy - 2], [v.cx + 2, v.cy + 2], [v.cx - 2, v.cy + 2]] }); t.finais.sort((a, b) => a.final.localeCompare(b.final));
      S.sel = fin; S.aba = 'base'; S.view = null; await salvarTipo(); abas(); tela(); ferramenta('contorno'); toast('Final ' + fin + ' criado: ajuste o contorno arrastando os cantos.'); };
    dl.showModal(); inp.focus(); },
  'Versões anteriores da planta…': async () => { let vs; try { vs = ((await NV.n.db.doc('ab2/tipoA').get()).data() || {}).versoes || []; } catch (e) { return toast('Sem conexão com o banco: tente de novo quando a internet voltar.'); }
    if (!vs.length) return toast('Ainda não há versão anterior guardada desta planta.');
    const dl = document.createElement('dialog'); dl.className = 'dlg'; dl.innerHTML = `<form method="dialog"><h3>Versões anteriores da planta</h3><p class="muted">Voltar traz os desenhos, as cotas e as disciplinas daquele momento. A planta de agora também fica guardada aqui, e as medições não mudam.</p>
      ${vs.map((v, i) => `<div class="dlin"><span>${dataHora(v.em)} <small class="muted">${esc(nomeDe(v.por))}</small></span><button class="opt" value="${i}">Voltar</button></div>`).join('')}
      <div class="row" style="justify-content:flex-end"><button class="opt" value="">Fechar</button></div></form>`;
    document.body.appendChild(dl); dl.onclose = async () => { const v = dl.returnValue !== '' && vs[dl.returnValue]; dl.remove(); if (!v) return;
      try { toast('Abrindo a versão de ' + dataHora(v.em) + '…'); const t = await baixarTipo(v); NV.guardar = true; S.view = null; usarTipo(t); await salvarTipo(); tela(); toast('Planta de ' + dataHora(v.em) + ' de volta.'); }
      catch (e) { console.warn(e); toast('Não foi possível abrir essa versão: ' + (e.message || e)); } };
    dl.showModal(); },
  // levar os dados de um aparelho para outro: só no modo sem banco (com o banco, tudo já fica na obra)
  'Exportar dados (arquivo)': async () => { if (!naBase()) return; const d = { app: 'asbuilt2', versao: 1, em: new Date().toISOString(), tipoA: S.tipo, modelo: S.modelo, unidadesA: S.unis };
    const n = Object.keys(S.unis).filter(k => { const u = S.unis[k]; return Object.keys(u.medidas || {}).length || Object.keys(u.alturas || {}).length || u.ed; }).length;
    await baixar('asbuilt-' + hoje().split('/').reverse().join('-') + '.json', new Blob([JSON.stringify(d)], { type: 'application/json' })); toast('Arquivo baixado: planta, disciplinas, modelo e ' + pl(n, 'apartamento', 'apartamentos') + ' com medição.'); },
  'Importar dados (arquivo)': () => { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,application/json'; i.onchange = async () => { const f = i.files[0]; if (!f) return;
    let d; try { d = JSON.parse(await f.text()); } catch (e) { return toast('Arquivo inválido: não é um arquivo exportado do As-built.'); }
    if (!d || d.app !== 'asbuilt2' || !d.tipoA || !Array.isArray(d.tipoA.finais)) return toast('Arquivo inválido: não é um arquivo exportado do As-built.');
    if (S.tipo && !confirm('Importar ' + f.name + '? A planta, as disciplinas e o modelo deste aparelho serão trocados pelos do arquivo. As medições se juntam (de cada medida, vale a mais recente).')) return;
    let n = 0; for (const [k, u] of Object.entries(d.unidadesA || {})) if (receber(k, u)) n++;
    S.modelo = d.modelo || S.modelo; S.view = null; usarTipo(d.tipoA);
    await salvarTipo(); await salvarModelo(); await salvarUnis(Object.keys(S.unis)); tela(); toast('Dados importados: ' + pl(S.tipo.finais.length, 'final', 'finais') + ' e as medições de ' + pl(n, 'apartamento', 'apartamentos') + '.'); };
    i.click(); }
};
function telaBase() {
  const C = $('corpo');
  if (!S.tipo && soVer()) { C.innerHTML = '<div class="card"><h2>A planta ainda não foi carregada</h2><p class="muted">A Engenharia carrega os arquivos pelo computador. Depois a planta aparece aqui.</p></div>'; return; }
  if (!S.tipo) { C.innerHTML = `<div class="card"><h2>Planta do pavimento tipo</h2><label class="vazio sobre">
      <span class="btn sobre">Escolher a planta (DXF)</span><span class="muted">ou arraste o arquivo para cá. No AutoCAD: Salvar como, tipo DXF.</span>
      <input type="file" id="fDxf" accept=".dxf" aria-label="Planta de arquitetura em DXF"><span class="msg" id="mDxf" role="status"></span></label>
      <ol class="etapas"><li>Planta de arquitetura (DXF): os finais saem dos títulos escritos nela ("APTOS 402 a 702")</li><li>Estrutura (IFC): dá a posição das instalações</li><li>Instalações (IFC): elétrica, hidráulica, gás e climatização</li><li>Conferir o contorno de cada apartamento</li><li>Propor as cotas</li><li>Preencher o selo</li></ol></div>`;
    $('fDxf').onchange = () => $('fDxf').files[0] && carregarDxf($('fDxf').files[0]); return; }
  const t = S.tipo; if (!finalSel() && t.finais.length) S.sel = t.finais[0].final; const f = finalSel();
  if (!f) { C.innerHTML = `<div class="card"><p class="muted">Nenhum final na planta. Acrescente um pela engrenagem (Acrescentar um final).</p></div>`; return; }
  // o desenho do final se prepara sozinho na primeira vez (recorte do DXF pelo contorno); daí em diante tudo é editável
  // base salva antes da correção: tira as folhas de porta atravessadas no vão (uma vez) e guarda onde estavam, para limpar os desenhos já feitos
  if (!S.tipo.folhasFora) { const fs = B.folhasFalsas(S.tipo.base.linhas); S.tipo.folhasFora = fs.map(l => l.pts); S.tipo.base.linhas = S.tipo.base.linhas.filter(l => !fs.includes(l)); RECS.clear(); RASTER = null; SEGS = null; salvarTipo(); }
  if (prepararDesenho(f)) salvarTipo();
  else if ((f.foraOk || 0) < 2) { const n = completarFora(f); f.foraOk = 2; salvarTipo(); if (n) toast(pl(n, 'trecho que faltava entrou', 'trechos que faltavam entraram') + ' no desenho do final ' + f.final + ' (arco de porta, laje técnica ou sacada).'); }
  // limpeza (uma vez por final) dos desenhos feitos antes: linhas repetidas umas sobre as outras viram uma só
  // reparo (uma vez por final): pilar que passava um pouco do contorno saía cortado e sem o preenchimento; entra inteiro e cheio
  // (2) pilar dividido com o vizinho (o centro do outro lado): o pedaço de dentro do contorno entra cheio
  if (f.desenho && (f.pilOk || 0) < 2) { const d = f.desenho; d.cheios = d.cheios || []; let n = 0;
    for (const l of S.tipo.base.linhas) { if (l.cat !== 'pilar' || !l.fechado) continue;
      const q = B.dentro(...B.centroPil(l.pts), f.poly) ? l.pts : B.pedacoPilar(l.pts, f.poly); if (!q || d.cheios.some(c => B.dentro(...B.centroPil(q), c.pts))) continue;
      d.cheios.push({ id: 'c' + Date.now().toString(36) + n, pts: q.map(v => v.slice()) }); for (let i = 0; i + 1 < q.length; i++) ED_.linha(d, q[i], q[i + 1], 'pilar'); n++; }
    f.pilOk = 2; if (n) { f.limpo = 0; } salvarTipo(); }
  // reparo (uma vez por final): a folha de porta atravessada no vão (parecia porta de correr) sai do desenho já feito
  if (f.desenho && !f.folhaOk) { const fs = S.tipo.folhasFora || [], sobre = (q, r) => { const xs = r.map(v => v[0]), ys = r.map(v => v[1]); return q[0] >= Math.min(...xs) - 0.01 && q[0] <= Math.max(...xs) + 0.01 && q[1] >= Math.min(...ys) - 0.01 && q[1] <= Math.max(...ys) + 0.01; };
    const n0 = f.desenho.linhas.length; f.desenho.linhas = f.desenho.linhas.filter(l => l.cat !== 'esquadria' || !fs.some(r => sobre(l.a, r) && sobre(l.b, r)));
    f.folhaOk = 1; salvarTipo(); if (f.desenho.linhas.length < n0) toast('Saiu do final ' + f.final + ' uma folha de porta que atravessava o vão.'); }
  if (f.desenho && !f.limpo) { const n = ED_.juntarSobrepostas(f.desenho); f.limpo = 1; salvarTipo(); if (n) toast(pl(n, 'linha repetida saiu', 'linhas repetidas saíram') + ' do desenho do final ' + f.final + '.'); }
  soVer() ? telaVer(f) : telaEditor();
}
/* reparo (uma vez por final): desenhos preparados antes da correção do recorte não tinham trechos inteiros que o filtro do
   vizinho tirava (arcos de porta, laje técnica, sacada). Entram as que faltam, dentro do contorno; o resto do desenho editado fica como está. */
function prepararDesenho(f) { if (f.desenho) return false; f.desenho = ED_.congelar(recorte(f)); ED_.juntarSobrepostas(f.desenho); f.desenho.areas = [f.poly.map(v => v.slice())]; f.foraOk = 2; f.limpo = 1; return true; }
function completarFora(f) { const d = f.desenho, r = B.recorteFinal(S.tipo.base, f.poly), tem = (a, b) => d.linhas.some(l => (Math.hypot(l.a[0] - a[0], l.a[1] - a[1]) < 0.002 && Math.hypot(l.b[0] - b[0], l.b[1] - b[1]) < 0.002) || (Math.hypot(l.a[0] - b[0], l.a[1] - b[1]) < 0.002 && Math.hypot(l.b[0] - a[0], l.b[1] - a[1]) < 0.002));
  let n = 0; for (const { cat, seg } of r.extFora || []) { const a = [seg[0], seg[1]], b = [seg[2], seg[3]]; if (!tem(a, b)) { ED_.linha(d, a, b, cat); n++; } } return n; }
// painel ao lado do desenho: o que aparece, disciplinas e a planta de localização
const CATS_VIS = [['parede', 'Paredes'], ['pilar', 'Pilares'], ['esquadria', 'Portas e janelas'], ['forro', 'Forro e sanca'], ['hachura', 'Hachuras'], ['cota', 'Cotas do projeto'], ['outro', 'Outras linhas']];
const TXTS_VIS = [['nome', 'Nomes dos cômodos'], ['etiqueta', 'Etiquetas das esquadrias'], ['nota', 'Notas do projeto'], ['apto', 'Títulos dos apartamentos']];
const famsDe = t => [...new Set(t.base.pecas.map(p => p.fam))].sort((a, b) => a.localeCompare(b, 'pt'));
function ladoBase(t) {
  const ck = (k, rot, v) => `<label class="chk"><input type="checkbox" data-vis="${k}" ${v ? 'checked' : ''}>${esc(rot)}</label>`;
  // botões compactos (ícone + IFC/DXF): o nome da disciplina, a caixinha e a contagem cabem na linha
  const imp = (attr, off, nome) => `<label class="ibtn imp sobre ${off ? 'off' : ''}" title="${off ? 'Importe antes a estrutura: ela dá a posição' : 'Importar o IFC' + (nome ? ' de ' + nome : '')}"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V4m-4 4 4-4 4 4M5 15v4h14v-4"/></svg>IFC<input type="file" ${attr} accept=".ifc" aria-label="Importar o IFC de ${nome}" ${off ? 'disabled' : ''}></label>`;
  return `<details open class="disc"><summary>Disciplinas</summary>
      <div class="dlin"><span>Estrutura ${t.ref ? '<small class="ok" title="Encaixada pelos pilares: ' + t.ref.ok + ' de ' + t.ref.total + '">✓ ' + t.ref.ok + '/' + t.ref.total + ' pilares</small>' : '<small class="muted">falta importar</small>'}</span>${imp('id="fRef"', false, 'Estrutura')}</div>
      ${t.ref && !t.pilares ? '<p class="muted">Importe a estrutura de novo para a prancha usar o pilar de cada pavimento.</p>' : ''}
      ${Object.keys(DI_.NOMES).map(k => { const d = (t.disc || {})[k]; return `<div class="dlin"><label class="chk" title="${d ? 'Mostrar ou ocultar ' + DI_.NOMES[k] : 'Importe o IFC para ver'}"><input type="checkbox" data-dvis="${k}" ${d && (t.vis.disc || {})[k] ? 'checked' : ''} ${d ? '' : 'disabled'}><span>${DI_.NOMES[k]}${d ? ` <small class="ok">✓ ${pl(DI_.pontosDisc(t, k).length, 'ponto', 'pontos')}</small>` : ` <small class="muted">falta importar</small>`}</span></label><span class="dbts">${imp(`data-dfile="${k}"`, !t.ref, DI_.NOMES[k])}</span></div>${k === 'clima' && d ? `<div class="dlin"><label class="chk"><input type="checkbox" id="fCliTudo" ${t.vis.climaTudo ? 'checked' : ''}><span><small>Também caixa polar, dreno, exaustão e alçapão</small></span></label></div>` : ''}`; }).join('')}
      ${Object.keys(t.disc || {}).length ? `<details class="alt"><summary>Alturas até o contrapiso</summary>
        <div class="dlin"><label for="espC">Contrapiso (cm)</label><input id="espC" data-esp="contra" inputmode="decimal" value="${CT_.fmt(t.esp.contra)}"></div>
        <div class="dlin"><label for="espA">Revestimento do piso (cm)</label><input id="espA" data-esp="acab" inputmode="decimal" value="${CT_.fmt(t.esp.acab)}"></div>
        ${Object.keys(t.disc).filter(k => t.disc[k].pontos.some(p => p.hp != null)).map(k => `<div class="dlin"><label for="piso_${k}">${DI_.NOMES[k]} conta do</label><select id="piso_${k}" data-piso="${k}">${Object.entries(DI_.PISOS).map(([v, r]) => `<option value="${v}" ${t.disc[k].piso === v ? 'selected' : ''}>${r}</option>`).join('')}</select></div>`).join('')}</details>` : ''}
      <span class="msg" id="mDisc" role="status"></span></details>
    ${ladoPavs(t)}
    <details open><summary>Localização</summary><canvas class="folha kp" id="kpCv" aria-label="Planta de localização"></canvas></details>
    <details><summary>O que aparece</summary>
      ${gruposVis(CATS_VIS, famsDe(t), TXTS_VIS).map(([nome, itens], i) => `<div class="gv"><input type="checkbox" data-gvis="${i}" aria-label="Ligar ou desligar: ${esc(nome)}"><details><summary>${esc(nome)} <small class="muted" data-gn="${i}"></small></summary>
        <div class="chks">${itens.map(([k, rot]) => ck(k, rot, visLigado(t.vis, k))).join('')}</div></details></div>`).join('')}</details>
`;
}
// em que pavimentos existe cada final (a torre muda de tamanho): uma planta só, e cada final diz onde existe
const listaPt = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1] : l[0] || '';
function ladoPavs(t) { const g = new Map(); for (const f of t.finais) { const k = pavsTexto(f); (g.get(k) || g.set(k, []).get(k)).push(f.final); }
  const ops = s => t.finais.map((f, i) => `<option ${i === s ? 'selected' : ''}>${esc(f.final)}</option>`).join(''), num = id => `<input id="${id}" inputmode="numeric" maxlength="2" style="width:52px">`;
  return `<details id="dPavs"><summary>Pavimentos de cada final</summary>${[...g].map(([k, fs]) => `<div class="dlin"><span>${fs.length > 1 ? 'Finais' : 'Final'} ${esc(listaPt(fs))}</span><b>${k}</b></div>`).join('')}
      <div class="row"><label class="fld in">Do final<select id="pvF0">${ops(0)}</select></label><label class="fld in">ao final<select id="pvF1">${ops(t.finais.length - 1)}</select></label></div>
      <div class="row"><label class="fld in">do pavimento${num('pvP0')}</label><label class="fld in">ao${num('pvP1')}</label><button class="opt" id="pvOk">Aplicar</button></div></details>`; }
async function aplicarPavs(t) { const i = $('pvF0').selectedIndex, j = $('pvF1').selectedIndex, a = +$('pvP0').value, b = +$('pvP1').value || a; if (!(Number.isInteger(a) && Number.isInteger(b) && a >= 1 && b >= a && b <= 99)) return toast('Escreva o primeiro e o último pavimento (ex.: 3 ao 7).');
  const fs = t.finais.slice(Math.min(i, j), Math.max(i, j) + 1), pavs = Array.from({ length: b - a + 1 }, (_, k) => a + k);
  if (!await gravarPavs(t, fs.map(f => [f, pavs.slice()]))) return; $('dPavs').open = true; toast((fs.length > 1 ? 'Finais ' + fs[0].final + ' a ' + fs[fs.length - 1].final : 'Final ' + fs[0].final) + ': ' + pavsTexto(fs[0]) + '.'); }
// lista: [[final, pavimentos], …]; false = a pessoa desistiu (há medição fora dos pavimentos novos)
async function gravarPavs(t, lista) { const some = lista.flatMap(([f, pavs]) => f.pavs.filter(p => !pavs.includes(p)).map(p => p + f.final)).filter(id => { const u = S.unis[id]; return u && (Object.keys(u.medidas || {}).length || Object.keys(u.alturas || {}).length || u.ed); });
  if (some.length && !confirm('Já há medições em ' + listaPt(some) + ', fora desses pavimentos. As medições ficam guardadas e voltam se o pavimento voltar. Continuar?')) return false;
  if (lista.length) t.pavRef = pavRef(); t.pavsOk = 1; for (const [f, pavs] of lista) f.pavs = pavs; await salvarTipo(); tela(); return true; }
// planta de localização de um pavimento (sem pavimento: a planta toda)
const chaveDe = (sel, pav) => Object.assign(PR.chavePav(segsBase(), S.tipo.finais, pav, B.dentro), { sel, tam: S.tipo.rotTam });
// planta de localização no painel (a mesma da prancha), com o final escolhido em destaque
function previaLocal() { const cv = $('kpCv'); if (!cv || !S.tipo) return; const W = 120, H = 46, w = cv.clientWidth || 260, s = w / W, dpr = window.devicePixelRatio || 1;
  cv.style.height = (H * s) + 'px'; cv.width = Math.round(w * dpr); cv.height = Math.round(H * s * dpr); const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = '#fff'; c.fillRect(0, 0, w, H * s);
  PR.localizacao(PR.telaPdf(c, s), [0.5, 0.5, W - 1, H - 1], chaveDe(S.sel, S.pavEd), false); }
function ligarLado(C, t) {
  const base = t.base, redesenha = () => { ED.sel.clear(); infoEd(); desenharEd(); previaLocal(); };
  // grupo: marcado (todos), vazio (nenhum) ou traço (alguns)
  const grupos = gruposVis(CATS_VIS, famsDe(t), TXTS_VIS), marcarGrupos = () => grupos.forEach(([, itens], i) => { const n = itens.filter(([k]) => visLigado(t.vis, k)).length, g = C.querySelector(`[data-gvis="${i}"]`);
    g.checked = n === itens.length; g.indeterminate = n > 0 && n < itens.length; C.querySelector(`[data-gn="${i}"]`).textContent = n + '/' + itens.length; });
  const ligar = (k, v) => { const [g, x] = k.split(/:(.*)/); t.vis[g][x] = v; const c = C.querySelector(`[data-vis="${CSS.escape(k)}"]`); if (c) c.checked = v; };
  C.querySelectorAll('[data-vis]').forEach(c => c.onchange = async () => { ligar(c.dataset.vis, c.checked); marcarGrupos(); await salvarTipo(); redesenha(); });
  C.querySelectorAll('[data-gvis]').forEach(c => c.onchange = async () => { for (const [k] of grupos[+c.dataset.gvis][1]) ligar(k, c.checked); marcarGrupos(); await salvarTipo(); redesenha(); });
  marcarGrupos();
  // disciplinas: posição pelos pilares e os IFC
  const mD = (t2, erro) => { const m = $('mDisc'); m.className = 'msg' + (erro ? ' err' : ''); m.textContent = t2 + (erro && imp ? ' Confira se é o IFC de ' + imp + ' desta obra e se ele tem o ' + pavRef() + 'º pavimento.' : ''); m.scrollIntoView({ block: 'nearest' }); };
  // o aviso aparece embaixo da linha do arquivo escolhido; arquivo de outro tipo nem é lido
  let imp = ''; C.querySelector('.disc').addEventListener('change', e => { const i = e.target; if (i.type !== 'file' || !i.files[0]) return; imp = ''; i.closest('.dlin').after($('mDisc')); const er = PA_.arquivoErrado(i.files[0].name, i.accept.slice(1)); if (er) { e.stopPropagation(); i.value = ''; return mD(er, true); }
    imp = i.id === 'fCliDxf' ? '' : i.dataset.dfile ? DI_.NOMES[i.dataset.dfile] : 'Estrutura'; }, true);
  C.querySelectorAll('.imp.off').forEach(l => l.onclick = () => toast('Importe antes a estrutura: é ela que dá a posição das instalações.')); C.querySelectorAll('[data-dfile]').forEach(i => i.classList.toggle('tem', !!(t.disc || {})[i.dataset.dfile]));
  $('fRef').onchange = async e => { const arq = e.target.files[0]; if (!arq) return; e.target.value = ''; mD('Lendo ' + arq.name + '…');
    try { await leitores(); const ifc = await IFCReader.readIFC(await arq.text(), { keep: x => /^IFCCOLUMN/.test(x), mesh: () => false }), num = String(pavRef()), niv = X_.niveis(ifc).find(l => l.num === num);
      if (!niv) throw new Error('não achei o ' + num + 'º pavimento no IFC.'); const enc = DI_.encaixar(base, ifc, niv, DXFLeitor); if (enc.erro) throw new Error(enc.erro);
      t.ref = { M: enc.M, ok: enc.ok, total: enc.total, arquivo: arq.name }; t.pilares = DI_.pilaresPorPav(ifc, X_.niveis(ifc), num, enc.M, base); ED.dp = null; await salvarTipo(); toast('Posição encaixada: ' + enc.ok + ' de ' + enc.total + ' pilares.'); telaBase();
    } catch (er) { console.error(er); mD('Não foi possível: ' + (er.message || er), true); } };
  C.querySelectorAll('[data-dfile]').forEach(inp => inp.onchange = async () => { let k = inp.dataset.dfile; const arq = inp.files[0]; if (!arq) return; inp.value = ''; /* o mesmo arquivo pode ser escolhido de novo */ mD('Lendo ' + arq.name + '… (arquivos grandes levam alguns segundos)');
    try { await leitores(); const num = String(pavRef()), txt = await arq.text(), de = DI_.disciplinaDe(txt, k); let x;
      if (de === 'obra') throw new Error('este arquivo parece ser de arquitetura ou de estrutura, não de ' + DI_.NOMES[k] + '. Nada foi trocado.');
      if (de && de !== k) { if (!confirm('Este arquivo parece ser de ' + DI_.NOMES[de] + ', não de ' + DI_.NOMES[k] + '.\n\nImportar em ' + DI_.NOMES[de] + '?' + ((t.disc || {})[de] ? ' Ele entra no lugar do que já está lá.' : '') + ' (Cancelar: nada muda)')) { return mD('Nada foi trocado. O arquivo ' + arq.name + ' parece ser de ' + DI_.NOMES[de] + '.'); } k = de; }
      if (k === 'clima') {   // climatização: as peças e os tubos de cobre (o modelo traz suportes, furações e conexões aos milhares)
        const dis = await IFCReader.readIFC(txt, { keep: (t, n) => /^IFCFLOWTERMINAL|^IFCBUILDINGELEMENTPROXY$|^IFCFLOWCONTROLLER/.test(t) || t === 'IFCFLOWSEGMENT' && /cobre/i.test(n || ''), mesh: () => false });
        x = DI_.climaDoNivel(dis, X_.niveis(dis), num); if (!x || !x.pontos.length) throw new Error('nenhuma peça de climatização no ' + num + 'º pavimento.');
        Object.assign(x, DI_.tubosClima(dis, x));
      } else { const dis = await IFCReader.readIFC(txt, { mesh: () => false }), r = await X_.lerDisciplina(dis, X_.niveis(dis), k, { nome: arq.name });
        x = r.por.get(num) || (r.por.size === 1 ? [...r.por.values()][0] : null);
        if (!x) throw new Error(r.por.size ? 'nenhum ponto no ' + num + 'º pavimento, o arquivo só tem pontos em: ' + [...r.por.keys()].join(', ') + '.' : 'nenhum ponto de ' + DI_.NOMES[k] + ' no arquivo.'); if (k === 'gas') Object.assign(x, DI_.tubosGas(dis, x)); if (k === 'hidraulica') Object.assign(x, DI_.tubosHid(dis, x, t.ref.M, t.finais, B.cortarSeg, t.disc && t.disc.clima && t.disc.clima.pontos.filter(q => q.k === 'evaporadora'))); }
      const pontos = DI_.importar(x, t.ref.M, base, raster(), t.finais, B.dentro), vem = new Set(pontos.map(p => p.id));
      if (!perderMedida((((t.disc || {})[k] || {}).pontos || []).filter(p => !vem.has(p.id)).map(p => p.id), 'Eles não existem no arquivo novo. Trocar mesmo assim?')) return mD('Nada mudou: ficou o arquivo de antes.');
      const piso = ((t.disc || (t.disc = {}))[k] || {}).piso; t.disc[k] = { arquivo: arq.name, nivel: x.nivel, piso, pontos, ...(x.drenos ? { drenos: x.drenos } : {}) }; acertar(t);
      t.vis.disc = Object.assign(t.vis.disc || {}, { [k]: true }); await salvarTipo(); await igualarComuns();
      const fora = t.disc[k].pontos.filter(p => !p.final).length, avisos = [DI_.pontosDisc(t, k).length + ' pontos de ' + DI_.NOMES[k] + ' importados' + (fora ? ' (' + fora + ' fora dos apartamentos)' : '') + '.'];
      if (x.tubos) { let r = DI_.porTubos(t, k, x, t.ref.M);   // o que já foi desenhado ou ajustado à mão só sai se o usuário quiser
        if (r.mantidos.length && confirm('A tubulação de ' + DI_.NOMES[k] + ' já foi desenhada ou ajustada à mão nos finais ' + r.mantidos.join(', ') + '.\n\nTrocar pela do projeto? (Cancelar: fica a sua)')) r = DI_.porTubos(t, k, x, t.ref.M, true);
        avisos.push(r.postos + ' trechos de tubulação postos.'); if (x.sem.length) avisos.push('Sem caminho certo no projeto, desenhe à mão: ' + x.sem.map(q => { const p = t.disc[k].pontos.find(z => z.id === q.id) || q; return (p.nome || 'ponto') + (p.final ? ' do final ' + p.final : ''); }).join(', ') + '.'); await salvarTipo(); }
      if (k === 'clima') {   // a hidráulica já estava aqui: cada dreno vai para o apartamento da evaporadora dele
        const pts = y => DI_.importar(y, t.ref.M, base, raster(), t.finais, B.dentro); let r = DI_.drenosDe(t, B.cortarSeg, pts);
        if (r && r.mantidos.length && confirm('Os drenos foram ajustados à mão nos finais ' + r.mantidos.join(', ') + '.\n\nTrocar pelos do projeto? (Cancelar: ficam os seus)')) r = DI_.drenosDe(t, B.cortarSeg, pts, true); if (r) { acertar(t); await salvarTipo(); } }
      toast(avisos.join(' '), avisos.length > 1 ? 9000 : undefined); telaBase();
    } catch (er) { console.error(er); mD('Não foi possível ler: ' + (er.message || er), true); } });
  if ($('fCliTudo')) $('fCliTudo').onchange = async e => { t.vis.climaTudo = e.target.checked; await salvarTipo(); telaBase(); };
  const alturas = async () => { DI_.acertarAlturas(t); await salvarTipo(); redesenha(); };
  C.querySelectorAll('[data-piso]').forEach(e => e.onchange = () => { t.disc[e.dataset.piso].piso = e.value; alturas(); });
  C.querySelectorAll('[data-esp]').forEach(e => e.onchange = () => { const v = +e.value.trim().replace(',', '.'); if (!(v >= 0 && v <= 50)) { e.value = CT_.fmt(t.esp[e.dataset.esp]); return toast('Espessura em cm, de 0 a 50.'); } t.esp[e.dataset.esp] = v; alturas(); });
  C.querySelectorAll('[data-dvis]').forEach(c => c.onchange = async () => { t.vis.disc = Object.assign(t.vis.disc || {}, { [c.dataset.dvis]: c.checked }); await salvarTipo(); redesenha(); });
  $('pvOk').onclick = () => aplicarPavs(t);
  previaLocal();
}
/* ---------------- planta (canvas) ---------------- */
let CV = null;
const SX = x => CV.clientWidth / 2 + (x - S.view.cx) * S.view.s, SY = y => CV.clientHeight / 2 - (y - S.view.cy) * S.view.s;
const WX = px => S.view.cx + (px - CV.clientWidth / 2) / S.view.s, WY = py => S.view.cy - (py - CV.clientHeight / 2) / S.view.s;
function enquadrar(bb) { const r = CV.getBoundingClientRect(); S.view = { s: Math.min((r.width - 40) / (bb[2] - bb[0] || 1), (r.height - 40) / (bb[3] - bb[1] || 1)), cx: (bb[0] + bb[2]) / 2, cy: (bb[1] + bb[3]) / 2 }; }
// nomes dos cômodos fora de cima dos pontos, em Medições: conta feita uma vez por apartamento, disciplina e lugar dos pontos, na escala da vista inteira
let NOMES_T = { k: '' };
function nomesLivres(f, rec, r) { const d = S.camada, pts = pontosDe(d, f, uniSel()), tubos = DI_.tubosDe(f, d), k = JSON.stringify([S.apto, d, r.width, r.height, rec.bb, rec.linhas.length, S.tipo.vis, rec.textos.map(t => [t.t, t.x, t.y, t.rot, t.h]), pts.map(p => [p.x, p.y, p.dir]), tubos.map(t => t.pts)]); if (NOMES_T.k === k) return new Map(rec.textos.flatMap((t, i) => NOMES_T.l[i] ? [[t, NOMES_T.l[i]]] : []));
  const b = rec.bb, s = Math.min((r.width - 40) / (b[2] - b[0] || 1), (r.height - 40) / (b[3] - b[1] || 1)), c = CV.getContext('2d'), R = raster(), l = q => { const n = R.cel(...q); return n < 0 ? -1 : R.lab[n]; };
  const kk = Math.max(0.7, Math.min(6, s * 0.05)), uni = uniSel(), nums = [], mudo = Object.assign(Object.fromEntries(Object.keys(PR.telaPdf(c, 1)).map(q => [q, () => {}])), { getTextWidth: t => t.length * kk * 1.25, text: (t, x, y) => { const w = String(t).length * kk * 1.25 / 2; nums.push([x - w, y - 2 * kk, x + w, y + 0.4 * kk]); } });
  DI_.desenharPontos(mudo, x => x * s, y => -y * s, pts, uni, AP_, kk, mm => mm, [0, 0, 0]);   // sem desenhar: só o lugar dos números, que na tela não desviam dos nomes
  const m = PR.nomesNaTela(rec, S.tipo.vis, s, (t, px) => { c.font = '700 ' + px + 'px ' + tok('--f-body'); return c.measureText(t).width; }, (X, Y, g) => ({ segs: segsTubos(tubos).map(q => [X(q[0]), Y(q[1]), X(q[2]), Y(q[3])]), caixas: DI_.filas(X, Y, pts, AP_, kk * g).concat(nums.map(b => [X(b[0] / s), Y(b[1] / -s), X(b[2] / s), Y(b[3] / -s)])) }), (p, q) => l(p) === l(q));
  NOMES_T = { k, l: rec.textos.map(t => m.get(t)) }; return m; }
function desenhar() {
  CV = $('cv'); if (!CV || !S.tipo) return; const c = CV.getContext('2d'), dpr = window.devicePixelRatio || 1, r = CV.getBoundingClientRect();
  CV.width = Math.round(r.width * dpr); CV.height = Math.round(r.height * dpr); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const t = S.tipo, f = finalSel(), todo = S.verTodo || S.editar || !f;
  const rec = todo ? { linhas: t.base.linhas.map(l => ({ cat: l.cat, pts: l.pts, fechado: l.fechado, segs: null })), pecas: t.base.pecas, textos: t.base.textos, bb: t.base.bb } : recorte(f, S.aba === 'campo' && S.apto ? S.apto.slice(0, -f.final.length) : '');
  if (!S.view) enquadrar(S.editar && f ? polyBB(f.poly, 1.5) : rec.bb);
  c.fillStyle = tok('--plan-bg'); c.fillRect(0, 0, r.width, r.height); CV.dataset.vista = [S.view.cx, S.view.cy, S.view.s].join(',');   // para os testes de tela acharem os pontos
  const vis = t.vis, ve = k => vis.cat[k] !== undefined ? vis.cat[k] : PR.VIS_PADRAO.cat[k];
  const cor = { parede: tok('--wall'), pilar: tok('--wall'), esquadria: tok('--fin'), forro: tok('--peca'), hachura: tok('--peca'), cota: tok('--peca'), outro: tok('--peca'), texto: tok('--peca'), etiqueta: tok('--peca') };
  c.fillStyle = tok('--pil');
  for (const l of rec.linhas) if (l.cat === 'pilar' && l.fechado && ve('pilar')) { c.beginPath(); l.pts.forEach((p, i) => i ? c.lineTo(SX(p[0]), SY(p[1])) : c.moveTo(SX(p[0]), SY(p[1]))); c.closePath(); c.fill(); }
  for (const l of rec.linhas) { if (!ve(l.cat)) continue; c.strokeStyle = cor[l.cat] || cor.outro; c.lineWidth = l.cat === 'parede' ? 1.4 : 1; c.beginPath();
    if (l.segs) l.segs.forEach(s => { c.moveTo(SX(s[0]), SY(s[1])); c.lineTo(SX(s[2]), SY(s[3])); }); else l.pts.forEach((p, i) => i ? c.lineTo(SX(p[0]), SY(p[1])) : c.moveTo(SX(p[0]), SY(p[1]))); c.stroke(); }
  c.strokeStyle = tok('--peca'); c.lineWidth = 1; c.beginPath();
  for (const p of rec.pecas) { if (vis.fam[p.fam] === false) continue; for (const q of p.linhas) q.forEach((v, i) => i ? c.lineTo(SX(v[0]), SY(v[1])) : c.moveTo(SX(v[0]), SY(v[1]))); } c.stroke();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const livres = S.aba === 'campo' && f && !todo && camadaOk() !== 'cotas' ? nomesLivres(f, rec, r) : null;
  for (const x0 of rec.textos) { const m = livres && livres.get(x0), x = m ? { k: 'nome', t: m.ls.join('\n'), x: m.x, y: m.y, rot: -m.a, h: x0.h } : x0; if (!(vis.txt[x.k] !== undefined ? vis.txt[x.k] : PR.VIS_PADRAO.txt[x.k])) continue; const px = Math.max(10, Math.min(15, x.h * S.view.s)); if (x.h * S.view.s < 4) continue;
    if (m && m.fio) { c.strokeStyle = tok('--muted'); c.lineWidth = 1; c.beginPath(); c.moveTo(SX(m.fio[0]), SY(m.fio[1])); c.lineTo(SX(m.fio[2]), SY(m.fio[3])); c.stroke(); }
    c.save(); c.translate(SX(x.x), SY(x.y)); c.rotate(-x.rot); c.fillStyle = x.k === 'nome' ? tok('--ink') : tok('--muted'); c.font = (x.k === 'nome' ? '700 ' : '400 ') + px + 'px ' + tok('--f-body');
    const ls = x.t.split('\n'); ls.forEach((s, i) => c.fillText(s, 0, (i - (ls.length - 1) / 2) * px * 1.2)); c.restore(); }
  // contornos dos finais
  const poli = P => { c.beginPath(); P.forEach((p, i) => i ? c.lineTo(SX(p[0]), SY(p[1])) : c.moveTo(SX(p[0]), SY(p[1]))); c.closePath(); };
  if (todo) for (const g of t.finais) { if (!g.poly.length) continue; const s = f && g.final === f.final; poli(g.poly); c.fillStyle = s ? 'rgba(194,65,12,.10)' : 'rgba(43,120,180,.06)'; c.fill(); c.strokeStyle = s ? tok('--sel') : 'rgba(43,120,180,.55)'; c.lineWidth = s ? 2.4 : 1.2; c.stroke();
    const xs = g.poly.map(p => p[0]), ys = g.poly.map(p => p[1]); c.font = '700 13px ' + tok('--f-body'); c.fillStyle = s ? tok('--sel') : 'rgba(43,120,180,.9)'; c.fillText(g.final, SX((Math.min(...xs) + Math.max(...xs)) / 2), SY(Math.max(...ys)) + 12); }
  else if (f) { poli(f.poly); c.setLineDash([6, 5]); c.strokeStyle = tok('--sel'); c.lineWidth = 1; c.stroke(); c.setLineDash([]); }
  if (S.aba === 'campo' && f) { const so = toque() && !S.editPts && S.cotaSel; if (so) c.globalAlpha = camadaOk() === 'cotas' ? 0.5 : 0.85;   // no celular o item da vez fica forte e os outros apagados
    if (camadaOk() === 'cotas') desenharCotasTela(c, cotasQueSaem(f, uniSel()).filter(k => k.id !== so), uniSel(), ct => ct.id === S.cotaSel); else desenharDiscTela(c, f, false, uniSel(), S.cotaSel, S.camada);
    if (!so && S.cotaSel && camadaOk() !== 'cotas') marcarPonto(c, f);
    if (so) { c.globalAlpha = 1; destacar(c, r); } }
  else if (S.aba === 'base') desenharDiscTela(c, f, todo);
  if (S.editar && f) { c.fillStyle = tok('--panel'); c.strokeStyle = tok('--sel'); c.lineWidth = 2;
    f.poly.forEach(p => { c.beginPath(); c.rect(SX(p[0]) - 6, SY(p[1]) - 6, 12, 12); c.fill(); c.stroke(); });
    f.poly.forEach((p, i) => { const q = f.poly[(i + 1) % f.poly.length]; c.beginPath(); c.arc(SX((p[0] + q[0]) / 2), SY((p[1] + q[1]) / 2), 4.5, 0, 7); c.fillStyle = tok('--sel'); c.fill(); });
    if (SNAP) { c.strokeStyle = tok('--accent'); c.beginPath(); c.arc(SX(SNAP[0]), SY(SNAP[1]), 9, 0, 7); c.stroke(); } }
}
// Medições no computador: anel em volta do ponto da vez
// a marca da máquina vai em volta dela, para não cobrir a potência
function emVolta(c, p) { if (!/^(evapora|condensa)dora$/.test(p.k)) return false; const q = DI_.maquina(p).q, xs = q.map(v => SX(v[0])), ys = q.map(v => SY(v[1])), x = Math.min(...xs) - 2, y = Math.min(...ys) - 2; c.rect(x, y, Math.max(...xs) + 2 - x, Math.max(...ys) + 2 - y); return true; }
function marcarPonto(c, f) { const it = itensCampo(f, uniSel()).find(k => k.id === S.cotaSel), p = it && it.ponto; if (!p) return; const d = p.dir || [0, 1]; c.beginPath(); if (!emVolta(c, p)) { c.arc(SX(p.x) + d[0] * 11, SY(p.y) - d[1] * 11, 20, 0, 7); c.lineWidth = 7; c.strokeStyle = tok('--plan-bg'); c.stroke(); } c.lineWidth = 3; c.strokeStyle = tok('--sel'); c.stroke(); }
// pontos das disciplinas na tela, com os símbolos da prancha (telaPdf em px). so: só esta disciplina (Medições)
const COR_DISC = { eletrica: [214, 150, 0], gas: [196, 70, 190], hidraulica: [30, 160, 205], clima: DI_.COR_CLIMA };
// tubulação (f.gas: trechos {pts: [[x, y]…], disc}; sem disc é gás, em amarelo, a cor das tubulações de gás natural: NR 26 / NBR 6493)
const COR_TUBO_PDF = [222, 170, 0], RAIO_TUBO = 0.3;   // raio das curvas do tubo (m), se o trecho não tiver o seu
// no tema escuro as cores de papel somem no fundo: clareia as escuras. telaDisc: a telaPdf da planta, com o fundo dela
const noEscuro = () => parseInt(tok('--plan-bg').slice(1, 3), 16) < 128;
const clarear = c => { const l = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2], k = l < 175 ? (175 - l) / (255 - l) : 0; return c.map(v => Math.round(v + (255 - v) * k)); };
function telaDisc(c) { const p = PR.telaPdf(c, 1, () => {}, tok('--plan-bg')); if (noEscuro()) for (const k of ['setDrawColor', 'setFillColor', 'setTextColor']) { const f = p[k]; p[k] = (...a) => a.length === 3 ? f(...clarear(a)) : f(...a); } return p; }
const rgb = c => 'rgb(' + c.join(',') + ')', discTb = t => t.disc || 'gas', corDisc = k => k === 'gas' ? COR_TUBO_PDF : COR_DISC[k];
// os tubos do desenho que estão à vista na aba Base: os da camada marcada; o gás desenhado sem IFC não tem camada e aparece sempre
const tubosVis = f => ((f && f.gas) || []).filter(t => t.disc ? (S.tipo.vis.disc || {})[t.disc] : !(S.tipo.disc || {}).gas || (S.tipo.vis.disc || {}).gas !== false);
// tubos que podem se ligar em T a este: os da mesma disciplina e do mesmo serviço; na climatização cada caminho é um só
const irmaos = (t, f) => t.disc === 'clima' ? [t] : f.gas.filter(o => discTb(o) === discTb(t) && o.s === t.s);
// raio de cada quina: t.rs é o próprio (arrastando o começo/fim da curva); em cima de um T não há curva
const rsTubo = (t, f) => { const q = ED_.conexoes(irmaos(t, f)).quinas[t.id]; if (!q) return t.rs; const rs = (t.rs || []).slice(); for (const i of q) rs[i] = 0; return rs; };
const ptsTubo = (t, f) => ED_.curvar(t.pts, t.r != null ? t.r : RAIO_TUBO, 10, rsTubo(t, f));
// ponta de tubo num ponto de gás: ali o tubo sobe na parede (joelho)
const joelhos = f => { const g = S.tipo.disc && S.tipo.disc.gas, ps = g ? g.pontos.filter(q => q.final === f.final && q.k === 'gas') : [], o = [];
  for (const t of DI_.tubosDe(f, 'gas')) if (t.pts.length > 1) for (const p of [t.pts[0], t.pts[t.pts.length - 1]]) if (ps.some(q => Math.hypot(q.x - p[0], q.y - p[1]) < 0.05)) o.push(p); return o; };
// os T do gás. A saída do medidor passa por baixo do tubo que chega a ele: em planta parece um T, e não é. shortcut: um T de verdade a menos de 12 cm do medidor também não sai
const tesGas = f => { const ms = pontosTb(f, [{}]).filter(q => q.k === 'medidor'); return ED_.conexoes(DI_.tubosDe(f, 'gas')).tes.filter(k => !ms.some(m => Math.hypot(m.x - k.p[0], m.y - k.p[1]) < 0.12)); };
// peças da tubulação (API do jsPDF; u: tamanho): o T com um braço por direção e a luva na ponta de cada um; o joelho que sobe, círculo com ponto
function desenharT(pdf, x, y, dirs, u) { const ret = (d, a, b, h, st) => { const q = [[a, -h], [b, -h], [b, h], [a, h]].map(([s, l]) => [x + (d[0] * s - d[1] * l) * u, y - (d[1] * s + d[0] * l) * u]); pdf.lines(q.slice(1).map((v, i) => [v[0] - q[i][0], v[1] - q[i][1]]), q[0][0], q[0][1], [1, 1], st, true); };
  pdf.setDrawColor(70, 50, 0); pdf.setFillColor(...COR_TUBO_PDF); pdf.setLineWidth(0.15 * u); for (const d of dirs) ret(d, -0.6, 1.6, 0.6, 'FD'); for (const d of dirs) ret(d, -0.5, 1.6, 0.5, 'F'); for (const d of dirs) ret(d, 1.4, 2.1, 0.9, 'FD'); }
function desenharJoelho(pdf, x, y, u) { pdf.setDrawColor(70, 50, 0); pdf.setFillColor(...COR_TUBO_PDF); pdf.setLineWidth(0.15 * u); pdf.circle(x, y, 0.95 * u, 'FD'); pdf.setFillColor(70, 50, 0); pdf.circle(x, y, 0.3 * u, 'F'); }
// na climatização as pontas são sempre as máquinas
const pontosTb = (f, tubos) => [...new Set(tubos.map(discTb))].flatMap(k => ((S.tipo.disc || {})[k] || { pontos: [] }).pontos.filter(q => DI_.doFinal(q, f.final)));
const foraDe = (f, tubos) => DI_.pontasFora(tubos.filter(t => t.pts.length > 1 && t.disc !== 'clima'), f.poly, pontosTb(f, tubos), S.tipo.finais.flatMap(g => g === f ? [] : (g.gas || []).filter(t => t.disc && t.disc !== 'clima' && t.pts.length > 1)));
// o caminho de cada tubo no desenho: sistemas diferentes lado a lado (d: metros), voltando ao ponto certo nas pontas; parados: os que não andam (selecionados)
const caminhos = (f, tubos, d, parados) => { const l = DI_.ladoALado(tubos, pontosTb(f, tubos), d); return new Map(tubos.map((t, i) => { const m = parados && parados.has(t.id) ? { pts: t.pts } : l[i], q = ptsTubo(Object.assign({}, t, { pts: m.pts }), f); return [t, { v: m.pts, q: [...(m.ini ? [m.ini] : []), ...q, ...(m.fim ? [m.fim] : [])] }]; })); };
// T e joelho do gás; nas outras disciplinas, o símbolo de onde o tubo desce ou sobe na parede
function desenharPecas(pdf, X, Y, f, u, tubos, cam) { for (const [x0, y0, ux, uy, t] of foraDe(f, tubos)) { const v = cam.get(t).v, [x, y] = t.pts[0][0] === x0 && t.pts[0][1] === y0 ? v[0] : v[v.length - 1]; DI_.desenharQuebra(pdf, X(x), Y(y), ux, uy, DI_.corTubo(t), u); }
  if (tubos.some(t => !t.disc)) { for (const k of tesGas(f)) desenharT(pdf, X(k.p[0]), Y(k.p[1]), k.dirs, u); for (const p of joelhos(f)) desenharJoelho(pdf, X(p[0]), Y(p[1]), u); }
  for (const t of tubos) for (const v of t.sobe || []) { const q = DI_.naLinha(cam.get(t).q, v); if (q) DI_.desenharSobe(pdf, X(q[0]), Y(q[1]), DI_.corTubo(t), u); } }
function desenharTubos(c, f, tubos) { tubos = DI_.naOrdem(tubos.filter(t => t.pts.length > 1)).reverse(); if (!tubos.length) return; const cam = caminhos(f, tubos, 4 / S.view.s, S.aba === 'base' ? ED.sel : null), escuro = noEscuro();
  for (const t of tubos) { const sel = S.aba === 'base' && ED.sel.has(t.id);
    c.strokeStyle = sel ? tok('--sel') : rgb(escuro ? clarear(DI_.corTubo(t)) : DI_.corTubo(t)); c.lineWidth = sel ? 4 : t.disc === 'hidraulica' ? 1.8 : 3; c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath(); cam.get(t).q.forEach((q, i) => i ? c.lineTo(SX(q[0]), SY(q[1])) : c.moveTo(SX(q[0]), SY(q[1]))); c.stroke(); }
  c.save(); desenharPecas(telaDisc(c), SX, SY, f, Math.max(3.5, Math.min(9, S.view.s * 0.035)), tubos, cam); c.restore(); }
function desenharTubosPdf(pdf, X, Y, f, tubos) { const cam = caminhos(f, tubos, 1 / Math.abs(X(1) - X(0))); pdf.setLineWidth(0.5); for (const t of DI_.naOrdem(tubos).reverse()) { pdf.setDrawColor(...DI_.corTubo(t)); const q = cam.get(t).q; for (let i = 1; i < q.length; i++) pdf.line(X(q[i - 1][0]), Y(q[i - 1][1]), X(q[i][0]), Y(q[i][1])); } desenharPecas(pdf, X, Y, f, 0.9, tubos, cam); return cam; }
const segsTubos = tubos => tubos.flatMap(t => t.pts.slice(1).map((q, i) => [...t.pts[i], ...q]));
function desenharDiscTela(c, f, todo, uni, selId, so) {
  const t = S.tipo; if (!t || !t.disc) return; const tp = telaDisc(c), kk = Math.max(0.7, Math.min(6, S.view.s * 0.05)), PTt = mm => mm * 1.3 / 0.3528;
  for (const k of Object.keys(t.disc)) { if (so ? so !== k : !(t.vis.disc || {})[k]) continue;
    const orig = DI_.pontosDisc(t, k).filter(p => todo || !f || DI_.doFinal(p, f.final)), ed = uni && uni.ed && uni.ed[k];
    // comparar (só na tela): o projeto transparente por baixo e um tracejado até onde o ponto foi
    if (so && S.comparar && ed) { c.globalAlpha = 0.3; DI_.desenharPontos(tp, SX, SY, orig, null, AP_, kk, PTt, [120, 120, 120]); c.globalAlpha = 1; }
    const pts = DI_.aplicarEdicoes(orig, ed); if (so && f) { desenharTubos(c, f, DI_.tubosDe(f, k)); desenharCotasTela(c, cotasDisc(f, k), uni, ct => ct.id === selId); }
    if (so && S.comparar) { c.setLineDash([4, 3]); c.strokeStyle = 'rgb(200,30,30)'; c.lineWidth = 1.2; c.beginPath(); for (const p of pts) if (p.movido) { c.moveTo(SX(p.x0), SY(p.y0)); c.lineTo(SX(p.x), SY(p.y)); } c.stroke(); c.setLineDash([]); }
    DI_.desenharPontos(tp, SX, SY, k === 'gas' && f ? DI_.ateOTubo(pts, segsTubos(DI_.tubosDe(f, k))) : pts, uni, AP_, kk, PTt, so && toque() && getComputedStyle(document.documentElement).colorScheme === 'light' ? COR_DISC[k].map(v => v * 0.62) : COR_DISC[k], selId); }   // na obra, no claro: cor mais escura, para ler no sol
}
const polyBB = (P, m) => { const xs = P.map(p => p[0]), ys = P.map(p => p[1]); return [Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m]; };
// cantos das paredes, pilares e esquadrias: o contorno encaixa neles ao arrastar
let PONTOS = null, SNAP = null;
const pontosSnap = () => PONTOS && PONTOS.base === S.tipo.base ? PONTOS.p : (PONTOS = { base: S.tipo.base, p: S.tipo.base.linhas.filter(l => l.cat === 'parede' || l.cat === 'pilar' || l.cat === 'esquadria').flatMap(l => l.pts) }).p;
function ligarPlano() {
  const cv = $('cv'), P = new Map(); let arr = null, pan = null, pin = null, polyAntes = null, arrP = null;
  const pos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const alvo = (x, y) => { const f = finalSel(); if (!S.editar || !f) return null;
    for (let i = 0; i < f.poly.length; i++) if (Math.hypot(SX(f.poly[i][0]) - x, SY(f.poly[i][1]) - y) < 14) return i;
    for (let i = 0; i < f.poly.length; i++) { const p = f.poly[i], q = f.poly[(i + 1) % f.poly.length]; if (Math.hypot(SX((p[0] + q[0]) / 2) - x, SY((p[1] + q[1]) / 2) - y) < 12) { f.poly.splice(i + 1, 0, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]); return i + 1; } }
    return null; };
  cv.oncontextmenu = e => e.preventDefault();
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); const [x, y] = pos(e); P.set(e.pointerId, [x, y]);
    if (e.button === 2 && S.editar && finalSel()) { const f = finalSel(), i = f.poly.findIndex(p => Math.hypot(SX(p[0]) - x, SY(p[1]) - y) < 14); P.delete(e.pointerId);
      if (i >= 0 && f.poly.length > 3) { f.poly.splice(i, 1); RECS.delete(S.sel); salvarTipo(); desenhar(); } return; }
    if (P.size === 2) { arr = null; const [a, b] = [...P.values()]; pin = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: S.view.s }; return; }
    // Medições, Editar posições: arrastar um ponto ao longo da parede
    if (S.aba === 'campo' && S.editPts && !S.addPt && camadaOk() !== 'cotas') { const it = acharItem(finalSel(), [WX(x), WY(y)], 16 / S.view.s);
      if (it && it.ponto) { S.cotaSel = it.id; arrP = { it, w: DI_.aoLongo(it.ponto.dir), ini: [WX(x), WY(y)], p0: [it.ponto.x, it.ponto.y] }; painelCota(); desenhar(); return; } }
    const antes = finalSel() ? finalSel().poly.map(v => v.slice()) : null, i = alvo(x, y); if (i != null) { arr = i; polyAntes = antes; return; } pan = { x, y, cx: S.view.cx, cy: S.view.cy }; };
  cv.onpointermove = e => { if (!P.has(e.pointerId)) return; const [x, y] = pos(e); P.set(e.pointerId, [x, y]);
    if (pin && P.size === 2) { const [a, b] = [...P.values()]; S.view.s = Math.max(2, Math.min(2000, pin.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / pin.d)); desenhar(); return; }
    if (arrP) { const t = (WX(x) - arrP.ini[0]) * arrP.w[0] + (WY(y) - arrP.ini[1]) * arrP.w[1]; moverPonto(arrP.it.ponto, arrP.p0[0] + arrP.w[0] * t, arrP.p0[1] + arrP.w[1] * t); desenhar(); return; }
    if (arr != null) { let wx = WX(x), wy = WY(y); SNAP = null; let bd = 12;
      for (const p of pontosSnap()) { const d = Math.hypot(SX(p[0]) - x, SY(p[1]) - y); if (d < bd) { bd = d; SNAP = p; } }
      if (SNAP) { wx = SNAP[0]; wy = SNAP[1]; } finalSel().poly[arr] = [Math.round(wx * 1000) / 1000, Math.round(wy * 1000) / 1000]; desenhar(); return; }
    if (pan) { S.view.cx = pan.cx - (x - pan.x) / S.view.s; S.view.cy = pan.cy + (y - pan.y) / S.view.s; desenhar(); } };
  const fim = async e => { P.delete(e.pointerId); if (P.size < 2) pin = null;
    if (arrP && !P.size) { arrP = null; salvarUnis(); painelCota(); desenhar(); return; }
    // + Ponto: o toque diz onde (encosta na parede mais perto)
    if (S.aba === 'campo' && S.addPt && pan && !P.size) { const [x, y] = pos(e); if (Math.hypot(x - pan.x, y - pan.y) < 6) { pan = null; return acrescentarPonto(WX(x), WY(y)); } }
    if (S.aba === 'campo' && pan && !P.size) { const [x, y] = pos(e); if (Math.hypot(x - pan.x, y - pan.y) < 6) { const ct = acharItem(finalSel(), [WX(x), WY(y)], 16 / S.view.s); if (ct && toque() && !S.editPts) irPara(ct.id); else if (ct) { S.cotaSel = ct.id; painelCota(); desenhar(); } } }
    if (arr != null && !P.size) { const f = finalSel(), i = arr; arr = null; SNAP = null;
      if (f.poly.length > 3 && [f.poly[(i - 1 + f.poly.length) % f.poly.length], f.poly[(i + 1) % f.poly.length]].some(q => Math.hypot(SX(q[0]) - SX(f.poly[i][0]), SY(q[1]) - SY(f.poly[i][1])) < 10)) f.poly.splice(i, 1);   // solto no vizinho: junta
      trazerAreaNova(f, polyAntes); RECS.delete(S.sel); await salvarTipo(); desenhar(); }
    if (!P.size) pan = null; };
  cv.onpointerup = fim; cv.onpointercancel = fim;
  cv.ondblclick = async e => { const f = finalSel(); if (!S.editar || !f || f.poly.length <= 3) return; const [x, y] = pos(e);
    const i = f.poly.findIndex(p => Math.hypot(SX(p[0]) - x, SY(p[1]) - y) < 14); if (i < 0) return; f.poly.splice(i, 1); RECS.delete(S.sel); await salvarTipo(); desenhar(); };
  cv.onwheel = e => { e.preventDefault(); const [x, y] = pos(e), wx = WX(x), wy = WY(y); S.view.s = Math.max(2, Math.min(2000, S.view.s * Math.exp(-e.deltaY * 0.0015))); S.view.cx = wx - (x - CV.clientWidth / 2) / S.view.s; S.view.cy = wy + (y - CV.clientHeight / 2) / S.view.s; desenhar(); };
}
new ResizeObserver(() => { if (S.aba === 'base') { if (S.tipo) { desenharEd(); previaLocal(); } } else if (S.aba === 'campo') desenhar(); else if (S.aba === 'prancha') previa(); }).observe(document.body);

/* ======================= editor de linhas (como num CAD) ======================= */
// ferramentas: sel (selecionar e arrastar pontas), linha, aparar, estender, mover, copiar, trazer (linha do DXF de fundo)
const ED = { ferr: 'sel', sel: new Set(), pts: [], cursor: null, snap: null, orto: true, cat: 'parede', buf: '', hist: [], futuro: [], arr: null, jan: null };
const ICO = {   // ícones 24 x 24, traço com a cor do texto
  sel: '<path d="M5 3l13 8-6 1.5L9 19z"/>', linha: '<path d="M4 20L20 4"/><rect x="2.5" y="18.5" width="3" height="3"/><rect x="18.5" y="2.5" width="3" height="3"/>',
  trazer: '<path d="M12 3v11m-4-4l4 4 4-4"/><path d="M4 15v5h16v-5" stroke-dasharray="2 2"/>', mover: '<path d="M12 3v18M3 12h18M12 3l-3 3m3-3l3 3M12 21l-3-3m3 3l3-3M3 12l3-3m-3 3l3 3M21 12l-3-3m3 3l-3 3"/>',
  copiar: '<rect x="8" y="8" width="12" height="12" rx="1"/><path d="M4 16V5a1 1 0 0 1 1-1h11"/>', aparar: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.5 7.5L20 19M8.5 16.5L20 5"/>',
  estender: '<path d="M3 12h13m-3-3l3 3-3 3"/><path d="M20 4v16"/>', apagar: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', refazRec: '<path d="M4 10V4h16v16h-6" stroke-dasharray="3 2"/><path d="M3 17a5 5 0 0 1 9-2.6M12 11v3.6H8.4M12 18a5 5 0 0 1-9 1"/>', nome: '<path d="M3 18l5-12 5 12M5 14h6"/><circle cx="17.5" cy="15" r="3"/><path d="M20.5 11.5V18"/>', contorno: '<path d="M4 6l7-3 9 5-2 11-12 2z" stroke-dasharray="3 2"/><rect x="2.5" y="4.5" width="3" height="3"/><rect x="18.5" y="6.5" width="3" height="3"/>',
  desfazer: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>', refazer: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>', orto: '<path d="M5 4v15h15"/><path d="M5 19l5-5" opacity=".35"/>',
  pontoX: '<rect x="8" y="8" width="8" height="8"/><path d="M4 4l16 16M20 4L4 20"/>', limpar: '<path d="M4 18l6-12 4 8 3-4 3 8"/><path d="M14 20h7" /><path d="M3 21l4-4" opacity=".5"/>',
  cotag: '<path d="M4 16h16M4 12v8M20 12v8"/><path d="M3 17l2-2M19 17l2-2"/><path d="M8 7h8" stroke-width="3" stroke="#c79200"/>',
  tubo: '<path d="M4 4v7a3 3 0 0 0 3 3h10a3 3 0 0 1 3 3v3"/><path d="M14 14v-5"/><circle cx="14" cy="7" r="2" fill="currentColor"/>',
  cota: '<path d="M4 16h16M4 12v8M20 12v8"/><path d="M3 17l2-2M19 17l2-2"/><path d="M9 9h6" stroke-width="2.4"/>', propor: '<path d="M4 17h16M4 14v6M20 14v6"/><path d="M12 3v8M8 7h8"/>', arrumar: '<path d="M4 6h16M4 3v6M12 3v6M20 3v6"/><path d="M8 20v-7m-2.5 2.5L8 13l2.5 2.5M16 20v-7m-2.5 2.5L16 13l2.5 2.5"/>',
  mais: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  gas: '<path d="M12 3c.8 3.6 5.5 5.8 5.5 11a5.5 5.5 0 0 1-11 0c0-2.3 1.2-3.9 2.3-5 .3 1.5.9 2.3 1.9 2.6C10.2 8.8 10.6 5.6 12 3z"/>',
  titulo: '<path d="M12 21s6.5-5.7 6.5-11a6.5 6.5 0 0 0-13 0c0 5.3 6.5 11 6.5 11z"/><path d="m10.5 8.5 2-1.2V13"/>',
  alinhar: '<path d="M4 18L18 6"/><path d="M8 20L20 10" stroke-dasharray="2.5 2"/><path d="M4 18l3-.4M4 18l.4-3"/>',
  voltar: '<path d="M15 5l-7 7 7 7"/>', enquadrar: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>' };
// o que faz a ferramenta cujo nome sozinho não explica (aparece com o mouse parado no botão)
const DICA = { trazer: 'copia uma linha clara da planta para o desenho', contorno: 'a área que sai na prancha', orto: 'só na horizontal e na vertical', alinhar: 'o Orto segue a direção de uma linha', propor: 'acrescenta as que faltam', arrumar: 'alinha as propostas; as postas à mão ficam', titulo: 'onde fica o número do final na planta de localização', cotag: 'medida do tubo até a parede', aparar: 'tira o trecho entre dois cruzamentos', estender: 'leva a ponta até a próxima linha' };
const ico = k => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICO[k]}</svg>`;
const FERRS = [['sel', 'Selecionar', 'Esc'], ['linha', 'Linha', 'L'], ['aparar', 'Aparar', 'TR'], ['estender', 'Estender', 'EX'], ['mover', 'Mover', 'M'], ['copiar', 'Copiar', 'CO'], ['trazer', 'Trazer do DXF', 'T'], ['contorno', 'Contorno', 'CT'], ['cota', 'Cota', 'DI'], ['titulo', 'Título', 'TI'], ['nome', 'Nome do cômodo', 'NO'], ['alinhar', 'Alinhar', 'AL'], ['tubo', 'Tubo', 'TG'], ['cotag', 'Cota do tubo', 'CG']];
const GRUPOS = [['Desenhar', ['linha', 'trazer']], ['Modificar', ['sel', 'mover', 'copiar', 'aparar', 'estender']], ['Área', ['contorno']], ['Cotas', ['cota']], ['Localização', ['titulo']]];
const ATALHOS = { CG: 'cotag', TG: 'tubo', L: 'linha', TR: 'aparar', EX: 'estender', M: 'mover', CO: 'copiar', T: 'trazer', S: 'sel', CT: 'contorno', DI: 'cota', TI: 'titulo', NO: 'nome', AL: 'alinhar' };
const CATS_LINHA = [['parede', 'Parede'], ['esquadria', 'Porta/janela'], ['pilar', 'Pilar'], ['outro', 'Linha fina'], ['forro', 'Forro'], ['hachura', 'Hachura']];
// desenho em edição: o de todos os pavimentos ou, com um pavimento escolhido (S.pavEd), uma cópia só dele (ED.dp); fecharPav guarda o que difere
const pavEd = () => { const f = finalSel(); if (S.pavEd && !(f && f.pavs.includes(+S.pavEd))) S.pavEd = ''; return S.pavEd || ''; };
const desenhoSel = () => { const f = finalSel(), p = pavEd(); if (!p) return f.desenho; if (!ED.dp || ED.dp.f !== f || ED.dp.p !== p) ED.dp = { f, p, d: ED_.comAjuste(comPilares(f, p), (f.pav || {})[p]) }; return ED.dp.d; };
function fecharPav() { const k = ED.dp; if (!k || !k.f.desenho) return; const dif = ED_.ajusteDe(comPilares(k.f, k.p), k.d); if (dif) (k.f.pav || (k.f.pav = {}))[k.p] = dif; else if (k.f.pav) { delete k.f.pav[k.p]; if (!Object.keys(k.f.pav).length) delete k.f.pav; } }
/* parede de divisa: o que foi ajustado neste final vai para a mesma face no desenho do vizinho (ED.antes0: o retrato da última vez) */
function sincDivisa(f) { const t = S.tipo, r = ED.antes0; if (!f.desenho || !r || r.f !== f || !t.finais.includes(f)) return; ED.antes0 = { f, r: ED_.retratar(f.desenho) }; if (!f.poly.length || r.r.ger !== f.desenho.ger) return;   // recorte refeito (ou desfeito): são outras linhas, nada a repetir
  const cx = P => polyBB(P, 0.5), A = cx(f.poly), foi = [], ficou = [];
  if (!f.desenho.linhas.some(l => { const o = r.r.l.get(l.id); return o && (ED_.dist(o.a, l.a) > 5e-4 || ED_.dist(o.b, l.b) > 5e-4); })) return;
  for (const g of t.finais) { if (g === f || g.poly.length < 3) continue; const q = cx(g.poly); if (q[0] > A[2] || q[2] < A[0] || q[1] > A[3] || q[3] < A[1]) continue; prepararDesenho(g);
    const rg = ED_.retratar(g.desenho), x = ED_.refletir(r.r, f.desenho, g.desenho); if (x.n && g.cotas) CT_.acompanhar(rg, g.desenho, g.cotas); if (x.n) foi.push(g.final); if (x.conflitos) ficou.push(g.final); }
  if (ficou.length) toast('A parede de divisa do final ' + listaPt(ficou) + ' já tinha ajuste feito à mão e ficou como estava: confira lá.', 9000); else if (foi.length) toast('Parede de divisa ajustada também no final ' + listaPt(foi) + '.'); }
// Orto: horizontal/vertical, ou alinhado a uma linha escolhida com Alinhar (a direção dela e a perpendicular)
const ortoED = (de, p) => { const a = ED.refAng || 0; if (!a) return ED_.orto(de, p); const c = Math.cos(a), s = Math.sin(a), dx = p[0] - de[0], dy = p[1] - de[1], u = dx * c + dy * s, v = -dx * s + dy * c;
  return Math.abs(u) >= Math.abs(v) ? [de[0] + u * c, de[1] + u * s] : [de[0] - v * s, de[1] + v * c]; };
const angTxt = a => { let g = a * 180 / Math.PI % 180; if (g < 0) g += 180; return (Math.round(g * 10) / 10).toString().replace('.', ',') + '°'; };
// título do final na planta de localização: onde o usuário pôs, senão no meio do contorno
const rotuloDe = f => { const m = PR.meio(f.poly); return f.rotulo || { x: m[0], y: m[1] }; };
// a cada edição: linhas sobrepostas (repetidas na mesma reta) viram uma só
let tSalvar = null; const salvarLogo = () => { seguirParede(); clearTimeout(tSalvar); tSalvar = setTimeout(() => { tSalvar = null; const f = finalSel(); fecharPav(); if (ED.final && ED.final !== f) sincDivisa(ED.final); if (f && f.desenho) sincDivisa(f); if (f && f.desenho) { const n = ED_.juntarSobrepostas(desenhoSel()); fecharPav(); if (ED.antes0 && ED.antes0.f === f) ED.antes0.r = ED_.retratar(f.desenho); if (n && S.aba === 'base') desenharEd(); } salvarTipo(); }, 300); };
const foto = () => { fecharPav(); return JSON.stringify({ d: finalSel().desenho, e: finalSel().exato, v: finalSel().pav, p: finalSel().poly, c: finalSel().cotas || [], r: finalSel().rotulo || null, g: finalSel().gas || [] }); };
// a parede mudou neste final: a ponta das cotas que estavam nela vai junto (as de um pavimento só: cotasNoPav, na hora de mostrar)
const avisoDuvida = l => { if (l.length) toast(pl(l.length, 'cota pode ter ficado', 'cotas podem ter ficado') + ' fora da parede movida (' + listaPt([...new Set(l.map(c => CT_.valor(c).proj))].map(String)) + '). Confira ou toque em Arrumar cotas.', 9000); };
const lugarCt = c => JSON.stringify([c.a, c.b]), retratoCt = f => ({ f, r: ED_.retratar(f.desenho), c: new Map((f.cotas || []).map(c => [c.id, lugarCt(c)])) });
const seguirParede = () => { const k = ED.antesC, f = finalSel(); if (!k || k.f !== f || !f.desenho || pavEd()) return; if (f.cotas) avisoDuvida(CT_.acompanhar(k.r, f.desenho, f.cotas.filter(c => k.c.get(c.id) === lugarCt(c))).duvida); ED.antesC = retratoCt(f); };   // a cota movida junto com a parede já está no lugar
const guardar = () => { ED.antesC = finalSel().desenho && !pavEd() ? retratoCt(finalSel()) : null; ED.hist.push(foto()); if (ED.hist.length > 60) ED.hist.shift(); ED.futAntes = ED.futuro; ED.futuro = []; };
const descartar = () => { ED.hist.pop(); ED.futuro = ED.futAntes; };   // guardou e nada mudou (um clique sem arrastar): o Refazer continua valendo
function desfazer(volta) { const f = finalSel(), de = volta ? ED.futuro : ED.hist, para = volta ? ED.hist : ED.futuro; if (!de.length) return toast(volta ? 'Nada para refazer.' : 'Nada para desfazer.');
  const o = JSON.parse(de[de.length - 1]), fica = new Set((o.c || []).map(c => c.id)); if (!perderMedida((f.cotas || []).filter(c => !fica.has(c.id)).map(c => c.id), (volta ? 'Refazer' : 'Desfazer') + ' mesmo assim?')) return;
  para.push(foto()); ED.antesC = null; de.pop(); const ct = JSON.stringify(o.p) !== JSON.stringify(f.poly), poe = () => { f.desenho = o.d; f.poly = o.p; ED.dp = null; }; if (ct) semDivisa(f, poe); else poe(); for (const [k, v] of [['exato', o.e], ['pav', o.v]]) if (v) f[k] = v; else delete f[k]; f.cotas = o.c || []; f.gas = o.g || []; ED.tuboId = null; ED.pts = []; if (o.r) f.rotulo = o.r; else delete f.rotulo; previaLocal(); ED.sel.clear(); salvarLogo(); desenharEd(); infoEd(); }
const nomeTubo = () => ({ clima: 'Tubulação da climatização', hidraulica: 'Tubo de ' + (DI_.SERV[ED.serv || 'agua'][0]).toLowerCase() })[ED.discT] || 'Tubo de gás';
const PEDE = { selTubo: 'Tubo: arraste o trecho para levá-lo para o lado (continua alinhado); quadrados movem pontas e quinas; círculos mudam aquela curva; Mover leva o tubo inteiro; Delete apaga.', cotag: () => (ED.pts.length === 0 ? 'Cota do tubo: clique no tubo' : ED.pts.length === 1 ? 'Cota do tubo: clique na parede (ou no ponto) de referência' : 'Cota do tubo: clique onde fica a linha da cota (ou Enter)') + '; cada apartamento mede o seu valor nas Medições.', tubo: () => ED.pts.length ? nomeTubo() + ': próximo ponto (encaixa nos pontos e nos outros tubos); Enter termina o trecho, Esc sai.' : nomeTubo() + (ED.discT === 'clima' ? ': clique na evaporadora e siga até a condensadora.' : ': clique onde a tubulação entra (porta) e siga até cada ponto; para uma derivação, comece em cima de um tubo já desenhado.'), sel: 'Clique numa linha (Shift soma) ou arraste uma janela. Arraste a ponta de uma linha selecionada para mover; arraste uma cota para afastá-la para o lado.', linha: () => ED.pts.length ? 'Próximo ponto: clique, ou digite o comprimento em cm (250, 250<45, @30;-12) e Enter. Esc termina.' : 'Primeiro ponto da linha.',
  aparar: 'Clique no trecho da linha a tirar (entre dois cruzamentos).', estender: 'Clique perto da ponta da linha a estender até a próxima.', mover: () => !ED.sel.size ? 'Clique no que vai mover.' : ED.pts.length ? 'Ponto de destino (ou digite a distância).' : 'Ponto base.',
  copiar: () => !ED.sel.size ? 'Clique no que vai copiar.' : ED.pts.length ? 'Ponto de destino (ou digite a distância).' : 'Ponto base.',
  cota: () => ['Cota: clique a primeira face (encaixa nas linhas).', 'Clique a segunda face.', 'Clique onde fica a linha da cota (ou Enter: na própria medida).'][ED.pts.length] || '',
  alinhar: 'Alinhar: clique numa linha (do desenho ou do fundo) para o Orto seguir a direção dela e a perpendicular. Clique num espaço vazio para voltar ao horizontal/vertical.',
  titulo: 'Título do final na planta de localização: clique onde o número deve ficar. A− e A+ mudam o tamanho de todos.',
  nome: 'Nome do cômodo: clique onde o nome deve ficar, ou em cima de um nome para trocar.',
  contorno: () => ED.vSel != null ? 'Canto selecionado: Delete apaga (ou o botão direito nele). Arraste para mover; solto em cima do vizinho, junta.' : 'Contorno (área que aparece): arraste os cantos; clique no meio de um lado cria um canto; clique num canto e Delete, ou botão direito nele, apaga.', trazer: 'Clique numa linha clara (do DXF) para trazer para o desenho.' };
// fecha o trecho de tubo em andamento (um trecho de um ponto só não fica)
function fecharTubo() { if (!ED.tuboId) return; const f = finalSel(); if (f && f.gas) f.gas = f.gas.filter(t => t.pts.length >= 2); ED.tuboId = null; }
// pastas de ferramentas por disciplina: o usuário abre e fecha; sem escolha, abre quando a camada da disciplina está ligada
const FERR_PASTA = { mais: ['nome', 'titulo'], inst: ['tubo', 'cotag'] }, pastaAberta = k => FERR_PASTA[k].includes(ED.ferr) || !!(ED.pastas && ED.pastas[k]);
const sisTubo = t => [['gas', 'Gás']].concat((t.disc || {}).clima ? [['clima', 'Climatização']] : [], (t.disc || {}).hidraulica ? Object.entries(DI_.SERV).map(([v, q]) => ['hidraulica:' + v, q[0]]) : []);
function mostrarPastas() { document.querySelectorAll('[data-pasta]').forEach(b => { const ab = pastaAberta(b.dataset.pasta); b.setAttribute('aria-expanded', ab); const c = document.querySelector(`[data-pastac="${b.dataset.pasta}"]`); if (c) c.hidden = !ab; }); }
const SO_TODOS = ['contorno', 'cota', 'tubo', 'cotag', 'titulo', 'nome'];   // valem para o final em todos os pavimentos
const pilarDif = (f, p) => { const l = (S.tipo.pilares || {})[p]; return !!l && l.some(x => [x.de, x.para].some(q => q && B.pilarNoContorno([[q[0], q[1]], [q[2], q[1]], [q[2], q[3]], [q[0], q[3]], [q[0], q[1]]], f.poly, f.exato))); };
// contorno e linhas do final de novo, a partir do DXF: cotas, medidas, tubos e título ficam; o Desfazer volta tudo
function refazerRecorte() { const f = finalSel(), p = B.proporFinais(S.tipo.base).find(x => x.final === f.final), tem = p && p.poly.length > 3;   // final sem título na planta: o contorno dele fica, só as linhas saem de novo
  if (!confirm('Refazer o recorte do final ' + f.final + (tem ? '?\n\nO contorno e as linhas saem de novo da planta (DXF), já fechados e com a laje técnica.' : '?\n\nAs linhas saem de novo da planta (DXF); o contorno fica, porque o título deste final não está nela.') + ' O que foi ajustado à mão nas linhas deste final' + (f.pav ? ', inclusive em um só pavimento,' : '') + ' sai. As cotas, as medidas, a tubulação e o título ficam, e o desenho dos vizinhos não muda. Desfazer volta tudo.')) return;
  guardar(); clearTimeout(tSalvar); tSalvar = null; if (tem) { f.poly = p.poly; if (p.exato) f.exato = 1; else delete f.exato; } const mao = (f.desenho ? f.desenho.textos : []).filter(t => t.mao); delete f.desenho; delete f.pav; S.pavEd = ''; ED.dp = null; RECS.delete(f.final); prepararDesenho(f);
  // nome dado à mão volta para o cômodo dele, no lugar do nome automático mais perto
  if (mao.length) { const R = raster(), reg = t => { const c = R.cel(t.x, t.y); return c < 0 ? -1 : R.lab[c]; }; for (const m of mao) { const k = f.desenho.textos.filter(t => t.k === 'nome' && !t.mao && reg(t) >= 0 && reg(t) === reg(m)).sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y))[0]; if (k) f.desenho.textos.splice(f.desenho.textos.indexOf(k), 1); f.desenho.textos.push(m); } }
  nomearFinal(f); renomearCotas(f); f.desenho.ger = Date.now(); f.pilOk = 2; f.folhaOk = 1; ED.antes0 = { f, r: ED_.retratar(f.desenho) }; ED.sel.clear(); S.view = null; salvarTipo(); telaEditor(); const fora = CT_.soltas(f.desenho, f.cotas || []).length; toast('Recorte do final ' + f.final + ' refeito. Confira; se preferir o de antes, use Desfazer.' + (fora ? ' ' + pl(fora, 'cota ficou', 'cotas ficaram') + ' fora da parede: toque em Arrumar cotas.' : '') + avisoNomes(f), 9000); }
function ferramenta(f) { if (pavEd() && SO_TODOS.includes(f)) return toast('Contorno, cotas, tubulação, título e nome do cômodo valem para todos os pavimentos: em "Desenho de", escolha "todos" para mudar.'); fecharTubo(); if (!ED.discT) ED.discT = 'gas'; ['edTmenos', 'edTmais'].forEach(id => { const b = $(id); if (b) b.hidden = f !== 'titulo'; }); if (f === 'alinhar' && ED.ferr !== 'alinhar') ED.antes = ED.ferr === 'sel' ? 'linha' : ED.ferr; ED.ferr = f; ED.vSel = null; ED.pts = []; ED.buf = ''; ED.jan = null; document.querySelectorAll('[data-ferr]').forEach(b => b.setAttribute('aria-pressed', b.dataset.ferr === f)); infoEd(); desenharEd(); }
function infoEd() { const F = finalSel(), D = desenhoSel(), ha = id => [D.linhas, D.pecas, D.textos, D.cheios || [], F.cotas || [], F.gas || []].some(l => l.some(q => q.id === id)); for (const id of ED.sel) if (!ha(id)) ED.sel.delete(id);   // o que o aparar cortou sai da seleção
  const p = ED.ferr === 'sel' && (finalSel().gas || []).some(t => ED.sel.has(t.id)) ? PEDE.selTubo : PEDE[ED.ferr], t = typeof p === 'function' ? p() : p, el = $('edCmd'); if (el) { el.textContent = (ED.buf ? '› ' + ED.buf + '   ' : '') + t; el.title = t; }
  const um = ED.sel.size === 1 && desenhoSel().linhas.find(l => ED.sel.has(l.id)), cp = $('edComp'); if (cp) { cp.hidden = !um; if (um) { $('edCompV').value = Math.round(ED_.dist(um.a, um.b) * 1000) / 10; $('edCompAng').textContent = 'Ângulo ' + angTxt(Math.atan2(um.b[1] - um.a[1], um.b[0] - um.a[0])); } }
  const ga = $('edAng'); if (ga) ga.textContent = ED.refAng ? angTxt(ED.refAng) : '';
  const n = $('edSelN'); if (n) n.textContent = ED.sel.size ? pl(ED.sel.size, 'selecionado', 'selecionados') : '';
  const tS = ED.sel.size === 1 && (finalSel().gas || []).find(t => ED.sel.has(t.id)), rd = $('edRaio'); if (rd) { rd.hidden = !tS; if (tS) $('edRaioV').value = Math.round((tS.r != null ? tS.r : RAIO_TUBO) * 100); }
  const vl = $('edValL'); if (vl) vl.hidden = !['linha', 'mover', 'copiar'].includes(ED.ferr); }   // medida digitada: só nessas (no teclado do computador dá para digitar direto)
// no celular (versão nova) a Base é só consulta: escolher o final, arrastar e aproximar; desenhar e importar arquivos ficam no computador
const soVer = () => !!window.Casca && matchMedia('(max-width:760px),(max-height:500px) and (pointer:coarse)').matches;
function telaVer(f) {
  const C = $('corpo'), t = S.tipo; ED.ferr = 'sel'; ED.sel.clear();
  C.innerHTML = `<div class="ver-base"><div class="fins" role="group" aria-label="Final do apartamento">${t.finais.map(g => `<button class="fin" data-fin="${esc(g.final)}" aria-pressed="${g.final === f.final}">${esc(g.final)}</button>`).join('')}</div>
    <div class="plano ed-plano" id="plano"><canvas id="cv" aria-label="Planta do final ${esc(f.final)}"></canvas><div class="pov"><button class="ibtn" id="bFit" aria-label="Ver o apartamento inteiro">${ico('enquadrar')}</button></div></div><p class="muted">Final ${esc(f.final)}, do ${Math.min(...f.pavs)}º ao ${Math.max(...f.pavs)}º. Para mudar o desenho, use o computador.</p></div>`;
  C.querySelectorAll('[data-fin]').forEach(b => b.onclick = () => { S.sel = b.dataset.fin; S.view = null; telaBase(); }); $('bFit').onclick = () => { S.view = null; desenharEd(); };
  const cv = $('cv'), P = new Map(); let a = null; const meio = () => { const l = [...P.values()], n = l.length; return { x: l.reduce((s, p) => s + p[0], 0) / n, y: l.reduce((s, p) => s + p[1], 0) / n, d: n > 1 ? Math.hypot(l[0][0] - l[1][0], l[0][1] - l[1][1]) : 0 }; };
  const marca = () => { a = P.size ? { ...meio(), v: { ...S.view } } : null; };
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.offsetX, e.offsetY]); marca(); };
  cv.onpointermove = e => { if (!P.has(e.pointerId) || !S.view) return; P.set(e.pointerId, [e.offsetX, e.offsetY]); const m = meio(); if (a.d && m.d) S.view.s = Math.max(2, Math.min(2000, a.v.s * m.d / a.d));
    S.view.cx = a.v.cx - (m.x - a.x) / S.view.s; S.view.cy = a.v.cy + (m.y - a.y) / S.view.s; desenharEd(); };
  cv.onpointerup = cv.onpointercancel = e => { P.delete(e.pointerId); marca(); };
  desenharEd();
}
function telaEditor() {
  const C = $('corpo'), f = finalSel();
  if (ED.final !== f || ED.tipo !== S.tipo) S.view = null;   // o mesmo final (painel Camadas, IFC importado) continua no zoom em que estava
  // o desfazer é de um final só: outro final (ou outro DXF) começa com o histórico e a seleção vazios
  if (ED.final !== f || ED.tipo !== S.tipo) { if (ED.tipo === S.tipo && ED.final && tSalvar) { fecharPav(); sincDivisa(ED.final); } ED.dp = null; ED.antes0 = { f, r: ED_.retratar(f.desenho) }; ED.hist = []; ED.futuro = []; ED.sel.clear(); ED.vSel = null; ED.final = f; ED.tipo = S.tipo; }
  const bt = (id, k, rot, at, extra) => `<button class="tb" ${id} title="${esc(rot + (at ? ' (' + at + ')' : '') + (DICA[k] ? ': ' + DICA[k] : ''))}" ${extra || ''}>${ico(k)}<span>${rot}</span></button>`;
  const t = S.tipo, lado = S.lado != null ? S.lado : !matchMedia('(max-width: 860px)').matches;   // painel ao lado: aberto no computador, fechado no celular
  const fb = k => { const x = FERRS.find(y => y[0] === k); return bt(`data-ferr="${k}" aria-pressed="${ED.ferr === k}"`, k, x[1], x[2]); };
  // Tubo e Cota do tubo, uma vez por disciplina
  const grp = (nome, html) => `<div class="grp"><div class="bts">${html}</div><small>${nome}</small></div>`;
  C.innerHTML = `<div class="ed"><div class="selfin"><b class="selt">Final</b>
      <div class="fins fins-ed" role="group" aria-label="Final do apartamento">${t.finais.map(g => `<button class="fin" data-fin="${esc(g.final)}" aria-pressed="${g.final === f.final}">${esc(g.final)}</button>`).join('')}</div>
      ${f.pavs.length > 1 ? `<label class="fld in">Desenho de<select id="edPav" title="todos: vale para todos os pavimentos; ou o ajuste só de um deles"><option value="">todos</option>${f.pavs.map(p => `<option value="${p}" ${pavEd() === String(p) ? 'selected' : ''}>só o ${p}º${(f.pav || {})[p] ? ' (ajustado)' : pilarDif(f, p) ? ' (pilar diferente)' : ''}</option>`).join('')}</select></label>${pavEd() && (f.pav || {})[pavEd()] ? '<button class="opt" id="edPavVolta">Desfazer o ajuste deste pavimento</button>' : ''}` : ''}
      <span class="muted" id="edSelN"></span><button class="opt" id="edLado" aria-pressed="${lado}">Camadas</button></div>
    <div class="faixa" role="toolbar" aria-label="Ferramentas do desenho">
      ${grp('Histórico', bt('id="edUndo"', 'desfazer', 'Desfazer', 'Ctrl+Z') + bt('id="edRedo"', 'refazer', 'Refazer', 'Ctrl+Y'))}
      ${grp('Desenhar', fb('linha') + fb('trazer') + `<label class="tb tsel" title="Tipo da linha nova"><select id="edCat" aria-label="Tipo da linha nova">${CATS_LINHA.map(c => `<option value="${c[0]}" ${ED.cat === c[0] ? 'selected' : ''}>${c[1]}</option>`).join('')}</select><span>Tipo</span></label>`)}
      ${grp('Modificar', fb('sel') + fb('mover') + fb('copiar') + fb('aparar') + fb('estender') + bt('id="edDel"', 'apagar', 'Apagar', 'Del'))}
      ${grp('Precisão', bt('id="edOrto"', 'orto', 'Orto', 'F8', `aria-pressed="${ED.orto}"`) + fb('alinhar').replace('data-ferr="alinhar"', 'id="edAlin" data-ferr="alinhar"').replace('</span></button>', ' <small id="edAng">' + (ED.refAng ? angTxt(ED.refAng) : '') + '</small></span></button>'))}
      ${grp('Área', fb('contorno'))}
      ${grp('Cotas', fb('cota') + bt('id="edPropor"', 'propor', 'Propor cotas', '') + bt('id="edArrumar"', 'arrumar', 'Arrumar cotas', ''))}
      ${grp('Instalações', `<button class="tb pasta" data-pasta="inst" aria-expanded="${pastaAberta('inst')}" title="Tubulação de gás, água, esgoto, drenos e climatização">${ico('gas')}<span>Tubos ▾</span></button><span class="pastac" data-pastac="inst" ${pastaAberta('inst') ? '' : 'hidden'}>${fb('tubo') + fb('cotag')}<label class="tb tsel" title="De que sistema é o tubo novo"><select id="edServ" aria-label="Sistema do tubo novo">${sisTubo(t).map(([v, q]) => `<option value="${v}" ${v === (ED.discT || 'gas') + (ED.discT === 'hidraulica' ? ':' + (ED.serv || 'agua') : '') ? 'selected' : ''}>${q}</option>`).join('')}</select><span>Sistema</span></label></span>`)}
      ${grp('Mais', `<button class="tb pasta" data-pasta="mais" aria-expanded="${pastaAberta('mais')}" title="Refazer o recorte, nome do cômodo e título na planta de localização">${ico('mais')}<span>Mais ▾</span></button><span class="pastac" data-pastac="mais" ${pastaAberta('mais') ? '' : 'hidden'}>` + bt('id="edRefaz"', 'refazRec', 'Refazer recorte', 'contorno e linhas deste final, de novo, a partir do DXF') + fb('nome') + fb('titulo') + '</span>')}
    </div>
    <div class="edcorpo ${lado ? '' : 'sem'}"><aside class="card base lado">${ladoBase(t)}</aside>
      <div class="plano ed-plano" id="plano"><canvas id="cv" aria-label="Desenho do final ${esc(f.final)}"></canvas><div class="pov"><button class="ibtn" id="bFit" title="Ver o apartamento inteiro" aria-label="Ver o apartamento inteiro">${ico('enquadrar')}</button></div></div></div>
    <div class="row edrod"><span class="cmd" id="edCmd" role="status"></span>
      <button class="opt" id="edTmenos" title="Título menor" ${ED.ferr === 'titulo' ? '' : 'hidden'}>A−</button><button class="opt" id="edTmais" title="Título maior" ${ED.ferr === 'titulo' ? '' : 'hidden'}>A+</button>
      ${PA_.conferido(f, S.unis) ? '' : `<button class="btn" id="edConf" title="Marca como conferido e volta à visão de todos">O contorno do ${esc(f.final)} está certo</button>`}
      <span id="edComp" hidden class="row"><label class="fld in">Comprimento (cm)<input id="edCompV" inputmode="decimal" style="width:90px"></label><button class="opt" id="edCompOk">Aplicar</button><small class="muted" id="edCompAng"></small>
        <label class="fld in">Tipo<select id="edSelCat">${CATS_LINHA.map(c => `<option value="${c[0]}">${c[1]}</option>`).join('')}</select></label></span>
      <span id="edRaio" hidden class="row"><label class="fld in">Raio das curvas (cm)<input id="edRaioV" inputmode="decimal" style="width:70px"></label><button class="opt" id="edRaioOk">Aplicar</button></span><label class="fld in" id="edValL" hidden>Medida <input id="edVal" inputmode="decimal" placeholder="250 ou 250<45" title="250: distância em cm. 250<45: distância e ângulo. @30;-12: para o lado e para cima" style="width:130px"></label></div></div>`;
  document.querySelectorAll('[data-ferr]').forEach(b => b.onclick = () => ferramenta(b.dataset.ferr));
  C.querySelectorAll('[data-fin]').forEach(b => b.onclick = () => { S.sel = b.dataset.fin; ED.sel.clear(); S.view = null; telaBase(); });
  C.querySelectorAll('[data-fin]').forEach(b => { if (!PA_.conferido(t.finais.find(g => g.final === b.dataset.fin), S.unis)) { b.classList.add('nc'); b.title = 'Contorno ainda não conferido'; } });
  if ($('edConf')) $('edConf').onclick = conferirContorno;
  new ResizeObserver(() => { if (S.aba === 'base' && $('cv')) desenharEd(); }).observe($('plano'));   // a barra de ferramentas pode ganhar uma linha: a planta se ajusta
  if ($('edPav')) $('edPav').onchange = () => { fecharPav(); if (tSalvar) sincDivisa(f); ED.dp = null; S.pavEd = $('edPav').value; ED.sel.clear(); if (SO_TODOS.includes(ED.ferr)) ED.ferr = 'sel'; const v = S.view; telaEditor(); S.view = v; desenharEd();
    if (S.pavEd) toast('Daqui em diante, o que mudar nas linhas vale só para o ' + S.pavEd + 'º pavimento.'); };
  if ($('edPavVolta')) $('edPavVolta').onclick = () => { if (!confirm('Voltar o ' + S.pavEd + 'º pavimento ao desenho de todos os pavimentos? O ajuste feito só para ele sai (o Desfazer traz de volta).')) return; guardar(); delete f.pav[S.pavEd]; if (!Object.keys(f.pav).length) delete f.pav; ED.dp = null; ED.sel.clear(); salvarLogo(); telaEditor(); };
  $('edRefaz').onclick = refazerRecorte;
  $('edLado').onclick = () => { S.lado = !lado; telaEditor(); };
  const tam = k => { S.tipo.rotTam = Math.max(0.6, Math.min(2, Math.round((S.tipo.rotTam || 1) * k * 100) / 100)); salvarLogo(); if (ED.ferr !== 'titulo') ferramenta('titulo'); desenharEd(); previaLocal(); };
  $('edTmenos').onclick = () => tam(1 / 1.2); $('edTmais').onclick = () => tam(1.2);
  ligarLado(C, t);
  $('edPropor').onclick = pedirCotas;
  // S.tipo.mao: planta carregada já com a marca de cota posta à mão. Nas de antes não dá para saber quais foram arrastadas
  $('edArrumar').onclick = async () => { if (!await perguntar('Arrumar as cotas do final ' + S.sel, 'As cotas propostas pelo sistema mudam de lugar para ficar alinhadas e com o número livre. As que faltam entram. As de pilar, de trecho de parede e as que ficaram dentro de parede saem, menos as que já têm medida. As que você criou, arrastou ou moveu ficam onde estão, e as medidas também.' + (S.tipo.mao ? '' : '\n\nAtenção: esta planta é de antes de o sistema marcar as cotas arrastadas. As que foram arrastadas naquela época vão voltar para o lugar automático. Para manter uma delas, cancele e arraste-a um pouco: daí em diante ela não sai mais do lugar.') + '\n\nCtrl+Z desfaz.', [['ok', 'Arrumar']])) return;
    guardar(); const f = finalSel(), nomes = nomearFinal(f), onde = c => JSON.stringify([c.a, c.b, c.off]), antes = new Map((f.cotas || []).map(c => [c.id, onde(c)])); f.cotas = proporCotas(f, true); salvarLogo(); desenharEd(); infoEd();
    const n = f.cotas.filter(c => antes.has(c.id) && antes.get(c.id) !== onde(c)).length, fica = f.cotas.filter(c => c.mao).length, novas = f.cotas.filter(c => !antes.has(c.id)).length, sairam = antes.size - (f.cotas.length - novas), feito = [n && pl(n, 'cota mudou', 'cotas mudaram') + ' de lugar', novas && pl(novas, 'entrou', 'entraram'), sairam && pl(sairam, 'saiu', 'saíram')].filter(Boolean); toast((feito.length ? listaPt(feito) : 'As cotas já estavam no lugar') + (fica ? '; ' + pl(fica, 'posta à mão ficou', 'postas à mão ficaram') + ' como ' + (fica > 1 ? 'estavam' : 'estava') : '') + '. Ctrl+Z desfaz.' + nomes, 7000); };
  $('edDel').onclick = apagarSel;
  $('edServ').onchange = () => { fecharTubo(); ED.pts = []; const [k, s] = $('edServ').value.split(':'); ED.discT = k; if (s) ED.serv = s; if ((t.disc || {})[k] && !(t.vis.disc || {})[k]) { const c = C.querySelector(`[data-dvis="${k}"]`); c.checked = true; c.onchange(); } infoEd(); desenharEd(); };   // o que se desenha tem de aparecer
  $('edRaioOk').onclick = () => { const t = (finalSel().gas || []).find(x => ED.sel.has(x.id)), v = +String($('edRaioV').value).replace(',', '.'); if (!t) return; if (!(v >= 0 && v <= 300)) return toast('Raio em cm, de 0 (quina, com joelho) a 300.'); guardar(); t.r = v / 100; delete t.rs; salvarLogo(); desenharEd(); infoEd(); };
  C.querySelectorAll('[data-pasta]').forEach(b => b.onclick = () => { const k = b.dataset.pasta; const abre = !pastaAberta(k); if (!abre && FERR_PASTA[k].includes(ED.ferr)) ferramenta('sel'); ED.pastas = Object.assign(ED.pastas || {}, abre ? Object.fromEntries([...C.querySelectorAll('[data-pasta]')].map(x => [x.dataset.pasta, false])) : {}, { [k]: abre }); mostrarPastas(); });   // uma aberta por vez: a barra continua em uma linha
  $('edUndo').onclick = () => desfazer(false); $('edRedo').onclick = () => desfazer(true);
  $('edOrto').onclick = () => { ED.orto = !ED.orto; $('edOrto').setAttribute('aria-pressed', ED.orto); }; $('edCat').onchange = () => { ED.cat = $('edCat').value; $('edCat').blur(); };   // blur: os atalhos voltam a valer
  $('edCompOk').onclick = () => { const v = +String($('edCompV').value).trim().replace(',', '.'); if (!(v > 0)) return toast('Digite o comprimento em centímetros, maior que zero.');
    guardar(); if (ED_.comprimento(desenhoSel(), [...ED.sel][0], v)) { salvarLogo(); desenharEd(); infoEd(); } else descartar(); };
  $('edCompV').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('edCompOk').click(); } };
  $('edSelCat').onchange = () => { guardar(); desenhoSel().linhas.forEach(l => { if (ED.sel.has(l.id)) l.cat = $('edSelCat').value; }); $('edSelCat').blur(); salvarLogo(); desenharEd(); };
  $('edVal').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); digitado($('edVal').value); $('edVal').value = ''; } };
  $('bFit').onclick = () => { S.view = null; desenharEd(); };
  ligarEditor(); desenharEd(); infoEd(); mostrarPasso();
}
// contorno mudou num desenho editado: o que o DXF tem na área nova entra no desenho (antes, a área que já estava conta como trazida)
// mexer no contorno junta e corta linhas, mas não move parede: a divisa do vizinho não muda por isso
const semDivisa = (f, fn) => { sincDivisa(f); fn(); if (f.desenho && ED.antes0 && ED.antes0.f === f) ED.antes0.r = ED_.retratar(f.desenho); };
function trazerAreaNova(f, polyAntes) { semDivisa(f, () => areaNova(f, polyAntes)); }
function areaNova(f, polyAntes) { const d = f.desenho; if (!d) return; if (!d.areas) d.areas = [polyAntes || f.poly].map(P => P.map(v => v.slice()));
  const n = ED_.incorporar(d, S.tipo.base, f.poly, cortaDe(f), B.dentro); ED_.juntarSobrepostas(d); if (n) toast(pl(n, 'item da planta entrou', 'itens da planta entraram') + ' na área nova do contorno.'); }
function apagarCanto(i) { const P0 = finalSel().poly; if (i == null || i < 0 || i >= P0.length) return toast('Clique num canto do contorno para selecionar (ou use o botão direito nele).'); if (P0.length <= 3) return toast('O contorno precisa de pelo menos 3 cantos.');
  if (ED.ferr !== 'contorno') ferramenta('contorno'); guardar(); P0.splice(i, 1); ED.vSel = null; RECS.delete(S.sel); salvarLogo(); desenharEd(); }
// cotas do final com as propostas que faltam, medidas no desenho atual (editado ou automático); as que já existem ficam
let RASTER = null; const raster = () => RASTER && RASTER.base === S.tipo.base ? RASTER.R : (RASTER = { base: S.tipo.base, R: B.raster(S.tipo.base, 0.05) }).R;
function proporCotas(f, arrumar, classes) { const rec = recorte(f), segs = B.encostar(rec.linhas.filter(l => l.cat === 'parede' || l.cat === 'pilar').flatMap(l => l.segs)), esq = rec.linhas.filter(l => l.cat === 'esquadria').flatMap(l => l.segs), portas = S.tipo.base.linhas.filter(l => l.cat === 'esquadria' && l.pts.length >= 6 && l.pts.some(q => B.dentro(q[0], q[1], f.poly))).map(l => l.pts);   // arcos das portas: do DXF (o desenho editado guarda trechos soltos)
  const medidas = new Set(Object.keys(S.unis).filter(id => id.slice(-f.final.length) === f.final).flatMap(id => Object.keys(S.unis[id].medidas || {}).filter(k => S.unis[id].medidas[k] != null && S.unis[id].medidas[k] !== '')));
  return CT_.propor(raster(), f.poly, segs, textosDe(f), B.dentro, esq, portas, S.tipo.base.pecas, classes ? f.cotas.filter(c => !c.g && !c.mao && !c.disc) : f.cotas, arrumar, { medidas, classes, shafts: B.shaftsDe(rec) }); }
// tipo das cotas gravadas sem marca (g): calculado na leitura, nada é gravado
const CLASSES = new Map(); function classesDe(f) { const v = (f.cotas || []).filter(c => !c.g && !c.mao && !c.disc); if (!v.length) return null; const sig = JSON.stringify([v.map(c => [c.id, c.a, c.b]), f.poly]), k = CLASSES.get(f.final); if (k && k.sig === sig && k.base === S.tipo.base) return k.m;
  const m = proporCotas(f, false, new Map()); CLASSES.set(f.final, { sig, base: S.tipo.base, m }); return m; }
// cotas da arquitetura que saem na prancha, na fila de medir e nas contagens: Principais ou Completa (Prancha, guardado no modelo)
const cotasQueSaem = (f, uni, ap = Object.keys(S.unis).find(k => S.unis[k] === uni)) => { const k = classesDe(f), so = cfgPr('cotas') === 'principais'; return cotasNoPav(f, cotasArq(f).filter(c => CT_.sai(c, so, (uni || {}).medidas, k)), ap ? ap.slice(0, -f.final.length) : ''); };
// pavimento com desenho próprio (Desenho de: só o 2º): cópia das cotas com as pontas nas paredes dele
const cotasNoPav = (f, l, pav) => { if (!pav || !(f.pav || {})[pav] || !f.desenho) return l; const c = l.map(x => Object.assign({}, x)); CT_.acompanhar(ED_.retratar(f.desenho), S.aba === 'base' && ED.dp && ED.dp.f === f && String(ED.dp.p) === String(pav) ? ED.dp.d : desenhoPav(f, pav), c); return c; };
// nomes dos cômodos: os do desenho do final (os mesmos da prancha) e, em volta, os da planta
const textosDe = f => S.tipo.base.textos.filter(t => !B.dentro(t.x, t.y, f.poly)).concat(recorte(f).textos), renomearCotas = f => { if (f.cotas) CT_.renomear(f.cotas, raster(), f.poly, textosDe(f), S.tipo.base.pecas, B.dentro); };
// aplica a regra dos nomes (suíte, banho social…) no desenho do final; devolve o aviso do que mudou, ou ''
function nomearFinal(f) { prepararDesenho(f); const d = f.desenho, antes = JSON.stringify(d.textos), i0 = Date.now().toString(36); d.textos = B.nomear(S.tipo.base, f.poly, d.textos).map((t, i) => t.id ? t : Object.assign({ id: 't' + i0 + i }, t));
  return JSON.stringify(d.textos) === antes ? '' : avisoNomes(f); }
const avisoNomes = f => ' Cômodos do ' + f.final + ': ' + listaPt(f.desenho.textos.filter(t => t.k === 'nome' && !/LAJE/i.test(t.t)).map(t => CA_.nomeBonito(t.t.replace(/\s+/g, ' ')))) + '.';
const cotasDe = f => f.cotas || (f.cotas = proporCotas(f));   // primeira vez: propõe
// Propor cotas: só acrescenta as que faltam, neste final ou em todos
async function pedirCotas() { const fs = S.tipo.finais, q = fs.length < 2 ? 'um' : await perguntar('Propor cotas', 'Entram só as cotas que faltam: comprimento e largura de cada ambiente e os shafts. As que já existem ficam no lugar, com as medidas feitas.', [['um', 'Só no final ' + S.sel], ['todos', 'Nos ' + fs.length + ' finais']]); if (!q) return;
  guardar(); let n = 0, nomes = ''; for (const f of q === 'todos' ? fs : [finalSel()]) { const x = nomearFinal(f), antes = (f.cotas || []).length; f.cotas = proporCotas(f); n += f.cotas.length - antes; if (f === finalSel()) nomes = x; }
  await salvarTipo(); desenharEd(); toast((n ? pl(n, 'cota acrescentada', 'cotas acrescentadas') + '. Confira e apague as que não quiser medir.' : 'Nada a acrescentar: as cotas propostas já estão no desenho.') + nomes, 7000); }
// f.cotas guarda as da arquitetura (sem disc) e as de uma disciplina (disc: 'gas' = cota da tubulação de gás, medida em cada apartamento)
const cotasArq = f => cotasDe(f).filter(c => !c.disc), cotasDisc = (f, k) => (f.cotas || []).filter(c => c.disc === k);
function acharCota(f, w, tol) { let best = null, bd = tol; if (S.aba === 'base' && pavEd()) return null;   // num pavimento só, mudam só as linhas
  for (const c of f.cotas || []) { const { p1, p2 } = CT_.linha(c), dd = ED_.distSeg(w, p1, p2); if (dd < bd) { bd = dd; best = c; } } return best; }
// cotas na tela (px): as linhas com traços e chamadas e, por cima, os números, no mesmo lado da prancha; uni: medidas do apartamento (ou nada: projeto).
// número que cairia em cima de outro só aparece ao aproximar: a vez é da cota escolhida e das maiores
function desenharCotasTela(c2, cotas, uni, ehSel) {
  const nums = [], caixas = [];
  for (const cota of cotas) { const sel = ehSel(cota), { p1, p2 } = CT_.linha(cota), v = CT_.valor(cota, uni), x1 = SX(p1[0]), y1 = SY(p1[1]), x2 = SX(p2[0]), y2 = SY(p2[1]), L = Math.hypot(x2 - x1, y2 - y1) || 1, ux = (x2 - x1) / L, uy = (y2 - y1) / L;
    const cor = sel ? tok('--sel') : cota.disc && !uni ? rgb(corDisc(cota.disc)) : v.mudou ? tok('--bad') : v.real != null ? tok('--ok') : tok('--accent');
    c2.strokeStyle = cor; c2.lineWidth = sel ? 2.4 : 1.4; c2.beginPath(); c2.moveTo(x1, y1); c2.lineTo(x2, y2);
    if (cota.off) { c2.moveTo(SX(cota.a[0]), SY(cota.a[1])); c2.lineTo(x1, y1); c2.moveTo(SX(cota.b[0]), SY(cota.b[1])); c2.lineTo(x2, y2); }
    for (const [x, y] of [[x1, y1], [x2, y2]]) { c2.moveTo(x - (ux - uy) * 6, y - (uy + ux) * 6); c2.lineTo(x + (ux - uy) * 6, y + (uy + ux) * 6); } c2.stroke();
    let a = Math.atan2(uy, ux); if (a >= Math.PI / 2) a -= Math.PI; if (a < -Math.PI / 2) a += Math.PI;
    const f = cota.t || 0.5; nums.push({ x: x1 + (x2 - x1) * f, y: y1 + (y2 - y1) * f, a, cor, txt: v.txt, vez: sel ? 1e9 : v.proj }); }
  c2.save(); c2.font = '700 13px ' + tok('--f-mono'); c2.textAlign = 'center'; c2.textBaseline = 'bottom';
  for (const { x, y, a, cor, txt } of nums.sort((p, q) => q.vez - p.vez)) { const w = c2.measureText(txt).width, sen = Math.abs(Math.sin(a)), cs = Math.abs(Math.cos(a));
    const k = [x + Math.sin(a) * 10, y - Math.cos(a) * 10, cs * w / 2 + sen * 6, sen * w / 2 + cs * 6]; if (caixas.some(o => Math.abs(o[0] - k[0]) < o[2] + k[2] && Math.abs(o[1] - k[1]) < o[3] + k[3])) continue; caixas.push(k);
    c2.save(); c2.translate(x, y); c2.rotate(a); c2.fillStyle = tok('--plan-bg'); c2.globalAlpha *= 0.85; c2.fillRect(-w / 2 - 3, -18, w + 6, 16); c2.globalAlpha /= 0.85; c2.fillStyle = cor; c2.fillText(txt, 0, -4); c2.restore(); }
  c2.restore();
}
// itens (cotas, pontos) que vão sair: em que apartamentos já têm medida, e a pergunta antes de tirar
function perderMedida(ids, fim) { const s = new Set(ids), aps = new Set(), its = new Set();
  for (const [a, u] of Object.entries(S.unis)) for (const g of ['medidas', 'alturas']) for (const [i, v] of Object.entries(u[g] || {})) if (v != null && s.has(i)) { aps.add(a); its.add(i); }
  const n = its.size, ap = [...aps].sort((a, b) => a - b); if (!n) return true;
  return confirm((n > 1 ? n + ' itens que vão sair já têm' : 'Um item que vai sair já tem') + ' medida da obra em ' + (ap.length > 6 ? ap.length + ' apartamentos' : ap.length > 1 ? ap.length + ' apartamentos (' + listaPt(ap) + ')' : '1 apartamento (' + ap[0] + ')') + '.\n\n' + fim); }
function apagarSel() { if (!ED.sel.size) return toast('Nada selecionado.'); if (!perderMedida(ED.sel, 'Apagar mesmo assim? As medidas saem das Medições e da Prancha. O Desfazer traz de volta.')) return; guardar(); ED_.apagar(desenhoSel(), [...ED.sel]); const f = finalSel(); if (f.cotas) { const n = f.cotas.length; f.cotas = f.cotas.filter(c => !ED.sel.has(c.id)); if (f.cotas.length < n) f.cotaTirada = 1; } if (f.gas) f.gas = f.gas.filter(t => !ED.sel.has(t.id)); ED.sel.clear(); salvarLogo(); desenharEd(); infoEd(); }
// valor digitado (teclado ou campo): comando (L, TR…) ou ponto/distância
function digitado(v) {
  v = String(v || '').trim(); if (!v && (ED.ferr === 'cota' || ED.ferr === 'cotag') && ED.pts.length === 2) { const f = finalSel(), nc = CT_.nova(ED.pts[0], ED.pts[1], 0); if (ED.ferr === 'cotag') nc.disc = ED.discT; nc.mao = 1; guardar(); (f.cotas || (f.cotas = [])).push(nc); ED.pts = []; salvarLogo(); desenharEd(); infoEd(); return; }
  if (!v) { if (ED.ferr === 'linha' || ED.ferr === 'mover' || ED.ferr === 'copiar' || ED.ferr === 'tubo') ferramenta(ED.ferr === 'linha' || ED.ferr === 'tubo' ? ED.ferr : 'sel'); return; }
  const cmd = ATALHOS[v.toUpperCase()]; if (cmd) return ferramenta(cmd, cmd === 'tubo' || cmd === 'cotag' ? 'gas' : undefined); if (v.toUpperCase() === 'E') return apagarSel(); if (v.toUpperCase() === 'U') return desfazer(false);
  const de = ED.pts[ED.pts.length - 1]; if (!de) return toast('Clique o primeiro ponto antes de digitar a distância.');
  // a direção do cursor já com o Orto (alinhado a uma linha ou não)
  const p = ED_.pontoDigitado(de, v, ED.cursor && ED.orto ? ortoED(de, ED.cursor) : ED.cursor, false); if (!p) return toast('Valor não entendido: ' + v); clique(p);
}
// um ponto dado (clique com encaixe, ou digitado) para a ferramenta atual
function clique(p) {
  if (ED.ferr === 'titulo') { const f = finalSel(); guardar(); f.rotulo = { x: Math.round(p[0] * 1000) / 1000, y: Math.round(p[1] * 1000) / 1000, s: (f.rotulo || {}).s || 1 }; salvarLogo(); desenharEd(); previaLocal(); return; }
  const d = desenhoSel();
  if (ED.ferr === 'nome') { const t = d.textos.filter(t => t.k === 'nome').sort((a, b) => Math.hypot(a.x - p[0], a.y - p[1]) - Math.hypot(b.x - p[0], b.y - p[1]))[0], perto = t && Math.hypot(t.x - p[0], t.y - p[1]) < 0.5 ? t : null, v = prompt('Nome do cômodo', perto ? perto.t.replace(/\s+/g, ' ') : ''); if (v == null || !v.trim() || (perto && v.trim() === perto.t.replace(/\s+/g, ' '))) return;
    guardar(); const nome = v.trim().toUpperCase().slice(0, 40); if (perto) { perto.t = nome; perto.mao = 1; } else d.textos.push({ mao: 1, id: 't' + Date.now().toString(36), x: r3_(p[0]), y: r3_(p[1]), h: (t || { h: 0.1 }).h, rot: 0, t: nome, k: 'nome' }); renomearCotas(finalSel()); salvarLogo(); desenharEd(); return; }
  if (ED.ferr === 'cota' || ED.ferr === 'cotag') { if (ED.pts.length < 2) { const q = ED.pts.length === 1 && ED.orto ? ortoED(ED.pts[0], p) : p; ED.pts.push(q); }
    else { const f = finalSel(), c = CT_.nova(ED.pts[0], ED.pts[1], 0); c.off = CT_.afastamento(c, p); c.mao = 1; if (ED.ferr === 'cotag') c.disc = ED.discT; guardar(); (f.cotas || (f.cotas = [])).push(c); salvarLogo(); ED.pts = []; }
    desenharEd(); infoEd(); return; }
  if (ED.ferr === 'tubo') { const f = finalSel(), r = v => Math.round(v * 1e4) / 1e4; f.gas = f.gas || []; guardar(); let t = ED.tuboId && f.gas.find(x => x.id === ED.tuboId);
    if (!t) { t = { id: 'g' + Date.now().toString(36), pts: [] }; if (ED.discT !== 'gas') t.disc = ED.discT; if (t.disc === 'hidraulica') t.s = ED.serv || 'agua'; f.gas.push(t); ED.tuboId = t.id; }
    t.pts.push([r(p[0]), r(p[1])]); ED.pts.push(p); salvarLogo(); desenharEd(); infoEd(); return; }
  if (ED.ferr === 'linha') { if (ED.pts.length) { guardar(); const nl = ED_.linha(d, ED.pts[ED.pts.length - 1], p, ED.cat); if (nl) nl.livre = 1; else descartar(); salvarLogo(); } ED.pts.push(p); }
  else if (ED.ferr === 'mover' || ED.ferr === 'copiar') { if (!ED.pts.length) ED.pts.push(p);
    else { guardar(); const b = ED.pts[0], dx = p[0] - b[0], dy = p[1] - b[1], f = finalSel(), novos = ED_.mover(d, [...ED.sel], dx, dy, ED.ferr === 'copiar');
      for (const t of (f.gas || []).slice()) if (ED.sel.has(t.id)) { const n = ED.ferr === 'copiar' ? Object.assign({}, t, { id: 'g' + Date.now().toString(36) + novos.length }) : t; n.pts = t.pts.map(q => [q[0] + dx, q[1] + dy]); if (n !== t) { f.gas.push(n); novos.push(n.id); } }
      for (const c of (f.cotas || []).slice()) if (ED.sel.has(c.id)) { const n = ED.ferr === 'copiar' ? CT_.nova(c.a, c.b, c.off, c.amb) : c; n.a = [c.a[0] + dx, c.a[1] + dy]; n.b = [c.b[0] + dx, c.b[1] + dy]; n.mao = 1; if (n !== c) { f.cotas.push(n); novos.push(n.id); } } if (ED.ferr === 'copiar') ED.sel = new Set(novos); salvarLogo(); ED.pts = []; if (ED.ferr === 'mover') ferramenta('sel'); } }
  desenharEd(); infoEd();
}
function pontoTela(e) { const r = $('cv').getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
// o tubo encaixa nos pontos da disciplina dele (pontas) e nos tubos dela já desenhados (derivação)
function alvosTubo(excl) { const f = finalSel(), o = []; excl = excl || ED.tuboId; const e = excl && (f.gas || []).find(t => t.id === excl), k = e ? discTb(e) : ED.discT || 'gas', g = S.tipo.disc && S.tipo.disc[k];
  if (g) for (const q of DI_.pontosDisc(S.tipo, k)) if (DI_.doFinal(q, f.final)) o.push({ a: [q.x, q.y], b: [q.x, q.y] });
  for (const t of DI_.tubosDe(f, k)) if (t.id !== excl) for (let i = 0; i + 1 < t.pts.length; i++) o.push({ a: t.pts[i], b: t.pts[i + 1] });
  return o; }
// o tubo mais perto do clique (até tol), com a distância
// o que se pode escolher com o clique ou a janela: só o que está ligado em "O que aparece"
const desenhoVisto = () => { const d = desenhoSel(), v = S.tipo.vis; return { linhas: d.linhas.filter(l => visLigado(v, 'cat:' + l.cat)), pecas: d.pecas.filter(p => visLigado(v, 'fam:' + p.fam)), textos: d.textos.filter(t => visLigado(v, 'txt:' + t.k)), cheios: d.cheios }; };
const acharTubo = (f, w, tol) => { let m = null; if (pavEd()) return null; for (const t of tubosVis(f)) for (let i = 1; i < t.pts.length; i++) { const dd = ED_.distSeg(w, t.pts[i - 1], t.pts[i]); if (dd < tol && (!m || dd < m.dd)) m = { id: t.id, dd, t, i }; } return m; };
function pontoMundo(x, y) { let p = [WX(x), WY(y)]; const tol = 12 / S.view.s, de = ED.pts[ED.pts.length - 1];
  const ve = l => S.tipo.vis.cat[l.cat] !== undefined ? S.tipo.vis.cat[l.cat] : PR.VIS_PADRAO.cat[l.cat];   // camada oculta (forro, hachura) não puxa
  const d = desenhoSel(), alvo = Object.assign({}, d, { linhas: d.linhas.filter(l => ve(l) && !(ED.arr && l === ED.arr.l)) });   // arrastando uma ponta: não encaixa na própria linha
  ED.snap = ED.ferr === 'sel' && !ED.arr ? null : ED_.encaixe(alvo, p, tol, de, fundo().filter(sg => ve(sg) && Math.abs(sg.a[0] - p[0]) < 3 && Math.abs(sg.a[1] - p[1]) < 3).concat(ED.ferr === 'tubo' || ED.ferr === 'cotag' ? alvosTubo() : [])); if (ED.snap) return ED.snap.p.slice();   // encaixa também nas linhas claras do fundo
  if (de && ED.orto && (ED.ferr === 'linha' || ED.ferr === 'tubo' || ED.ferr === 'cotag' || ED.ferr === 'mover' || ED.ferr === 'copiar' || ED.arr)) p = ortoED(de, p); return p; }
// linhas do DXF (fundo claro) em segmentos, para "Trazer do DXF"
let FUNDO = null; const fundo = () => FUNDO && FUNDO.base === S.tipo.base ? FUNDO.segs : (FUNDO = { base: S.tipo.base, segs: S.tipo.base.linhas.flatMap(l => l.pts.slice(1).map((q, i) => ({ cat: l.cat, a: l.pts[i], b: q, l }))) }).segs;
function ligarEditor() {
  const cv = $('cv'), P = new Map(); let pan = null, pin = null;
  cv.oncontextmenu = e => e.preventDefault();
  cv.onpointerdown = e => { cv.setPointerCapture(e.pointerId); const [x, y] = pontoTela(e); P.set(e.pointerId, [x, y]);
    if (P.size === 2) { const [a, b] = [...P.values()]; pin = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), s: S.view.s }; ED.jan = null; if (ED.arr) { ED.arr = null; ED.pts = []; salvarLogo(); } return; }
    if (ED.ferr === 'contorno' && e.button === 2) { const i = finalSel().poly.findIndex(q => Math.hypot(SX(q[0]) - x, SY(q[1]) - y) < 14); if (i >= 0) return apagarCanto(i); }
    if (e.button === 1 || e.button === 2) { pan = { x, y, cx: S.view.cx, cy: S.view.cy }; return; }
    const d = desenhoSel(), dv = desenhoVisto(), w = [WX(x), WY(y)], tol = 10 / S.view.s, P1 = finalSel().poly;
    const fora = l => P1 && P1.length > 2 && !cortaDe(finalSel())(l.a, l.b, P1).some(g => ED_.distSeg(w, [g[0], g[1]], [g[2], g[3]]) < tol);   // trecho claro (fora do contorno) no clique
    if (ED.ferr === 'sel') {
      // tubo selecionado: quina/ponta (move o ponto) ou começo/fim de curva (muda o raio daquela curva)
      for (const t of finalSel().gas || []) if (ED.sel.has(t.id)) {
        const i = t.pts.findIndex(v => Math.hypot(SX(v[0]) - x, SY(v[1]) - y) < 10); if (i >= 0) { guardar(); ED.arrT = { t, i }; return; }
        const k = ED_.tangentes(t.pts, t.r != null ? t.r : RAIO_TUBO, rsTubo(t, finalSel())).find(k => [k.T1, k.T2].some(v => Math.hypot(SX(v[0]) - x, SY(v[1]) - y) < 9));
        if (k) { guardar(); ED.arrT = { t, k, lado: Math.hypot(SX(k.T1[0]) - x, SY(k.T1[1]) - y) < 9 ? 1 : 2 }; return; } }
      // ponta de linha selecionada: arrastar
      for (const l of d.linhas) if (ED.sel.has(l.id)) for (const k of ['a', 'b']) if (Math.hypot(SX(l[k][0]) - x, SY(l[k][1]) - y) < 10) { guardar(); ED.arr = { l, k, x, y, moveu: false }; ED.pts = [l[k === 'a' ? 'b' : 'a']]; return; }
      // cota: arrastar leva a cota inteira para o lado (só no sentido perpendicular a ela; a medida não muda), para o número não cair em cima de nada
      const tH = acharTubo(finalSel(), w, tol), hL = tH && ED_.achar(dv, w, tol, fora); if (tH && (!hL || tH.dd <= hL.dd)) {   // tubo por cima das linhas: vence o mais perto do clique
        if (!e.shiftKey) ED.sel.clear(); ED.sel.add(tH.id); if (!e.shiftKey) { guardar(); ED.arrS = { t: tH.t, i: tH.i, w0: w, a0: tH.t.pts[tH.i - 1].slice(), b0: tH.t.pts[tH.i].slice(), moveu: false };
          ED.arrS.presas = irmaos(tH.t, finalSel()).filter(o => o !== tH.t).flatMap(o => [0, o.pts.length - 1].map(j => ({ o, j, p0: o.pts[j].slice() }))).filter(q => ED_.distSeg(q.p0, ED.arrS.a0, ED.arrS.b0) < 0.03); } desenharEd(); infoEd(); return; }
      const cH = !e.shiftKey && acharCota(finalSel(), w, tol); if (cH && !ED_.achar(dv, w, tol * 0.6, fora)) { guardar(); ED.sel.clear(); ED.sel.add(cH.id); ED.arrC = { c: cH, w0: w, a0: cH.a.slice(), b0: cH.b.slice(), moveu: false }; desenharEd(); infoEd(); return; }
      const h = ED_.achar(dv, w, tol, fora) || (c => c && { id: c.id })(acharCota(finalSel(), w, tol)); if (h) { if (!e.shiftKey) ED.sel.clear(); ED.sel.has(h.id) && e.shiftKey ? ED.sel.delete(h.id) : ED.sel.add(h.id); desenharEd(); infoEd(); return; }
      if (!e.shiftKey) ED.sel.clear(); ED.jan = { a: w, b: w, x, y }; desenharEd(); infoEd(); return; }
    if (ED.ferr === 'aparar' || ED.ferr === 'estender') { const h = ED_.achar({ linhas: dv.linhas, pecas: [], textos: [] }, w, tol, fora); if (!h) return toast('Clique numa linha.');
      guardar(); const ok = ED.ferr === 'aparar' ? ED_.aparar(d, h.id, w) : ED_.estender(d, h.id, w); if (!ok) { descartar(); toast(ED.ferr === 'estender' ? 'Nenhuma linha à frente para estender até ela.' : 'Nada a aparar.'); } else salvarLogo(); desenharEd(); return; }
    if (ED.ferr === 'contorno') { const P0 = finalSel().poly;
      for (let i = 0; i < P0.length; i++) if (Math.hypot(SX(P0[i][0]) - x, SY(P0[i][1]) - y) < 14) { guardar(); ED.polyAntes = P0.map(v => v.slice()); ED.arrP = i; ED.arrP0 = [x, y]; ED.vSel = i; desenharEd(); return; }
      ED.vSel = null;
      for (let i = 0; i < P0.length; i++) { const a = P0[i], b2 = P0[(i + 1) % P0.length]; if (Math.hypot(SX((a[0] + b2[0]) / 2) - x, SY((a[1] + b2[1]) / 2) - y) < 12) { guardar(); ED.polyAntes = P0.map(v => v.slice()); P0.splice(i + 1, 0, [(a[0] + b2[0]) / 2, (a[1] + b2[1]) / 2]); ED.arrP = i + 1; ED.arrP0 = null; ED.vSel = i + 1; return; } }
      pan = { x, y, cx: S.view.cx, cy: S.view.cy }; return; }
    if (ED.ferr === 'trazer') { let best = null, bd = tol; for (const sg of fundo()) { const dd = ED_.distSeg(w, sg.a, sg.b); if (dd < bd) { bd = dd; best = sg; } }
      if (!best) return toast('Clique numa linha do fundo (clara).'); guardar(); const pts = best.l.pts; for (let i = 0; i + 1 < pts.length; i++) { const nl = ED_.linha(d, pts[i], pts[i + 1], best.cat); if (nl) nl.livre = 1; } salvarLogo(); desenharEd();   // a linha inteira (um arco de porta vem completo)
      return toast('Linha trazida.'); }
    if (ED.ferr === 'alinhar') { let best = null, bd = tol; for (const sg of desenhoSel().linhas.concat(fundo())) { const dd = ED_.distSeg(w, sg.a, sg.b); if (dd < bd) { bd = dd; best = sg; } }
      ED.refAng = best ? Math.atan2(best.b[1] - best.a[1], best.b[0] - best.a[0]) : 0; ED.orto = true; ferramenta(ED.antes || 'linha'); infoEd();
      return toast(best ? 'Orto alinhado à linha: ' + angTxt(ED.refAng) + ' (e a perpendicular).' : 'Orto de volta ao horizontal/vertical.'); }
    if ((ED.ferr === 'mover' || ED.ferr === 'copiar') && !ED.sel.size) { const h = acharTubo(finalSel(), w, tol) || ED_.achar(dv, w, tol, fora) || acharCota(finalSel(), w, tol); if (!h) return toast('Clique no que vai ' + ED.ferr + '.'); ED.sel.add(h.id); desenharEd(); infoEd(); return; }
    clique(pontoMundo(x, y)); };
  cv.onpointermove = e => { const [x, y] = pontoTela(e); if (P.has(e.pointerId)) P.set(e.pointerId, [x, y]);
    if (pin && P.size === 2) { const [a, b] = [...P.values()]; S.view.s = Math.max(2, Math.min(4000, pin.s * Math.hypot(a[0] - b[0], a[1] - b[1]) / pin.d)); desenharEd(); return; }
    if (pan) { S.view.cx = pan.cx - (x - pan.x) / S.view.s; S.view.cy = pan.cy + (y - pan.y) / S.view.s; desenharEd(); return; }
    if (ED.jan) { ED.jan.b = [WX(x), WY(y)]; desenharEd(); return; }
    // trecho do tubo arrastado: vai inteiro para o lado (perpendicular a ele, continua alinhado); os trechos vizinhos acompanham
    if (ED.arrS) { const k = ED.arrS, dx = k.b0[0] - k.a0[0], dy = k.b0[1] - k.a0[1], L = Math.hypot(dx, dy) || 1, n = [-dy / L, dx / L], dd = (WX(x) - k.w0[0]) * n[0] + (WY(y) - k.w0[1]) * n[1], r = v => Math.round(v * 1e4) / 1e4;
      k.t.pts[k.i - 1] = [r(k.a0[0] + n[0] * dd), r(k.a0[1] + n[1] * dd)]; k.t.pts[k.i] = [r(k.b0[0] + n[0] * dd), r(k.b0[1] + n[1] * dd)]; for (const q of k.presas) q.o.pts[q.j] = [r(q.p0[0] + n[0] * dd), r(q.p0[1] + n[1] * dd)];   // derivações presas no trecho vão junto
      if (Math.abs(dd) > 0.005) k.moveu = true; desenharEd(); return; }
    if (ED.arrT) { const a = ED.arrT, w = [WX(x), WY(y)], r = v => Math.round(v * 1e4) / 1e4;
      if (a.k) { const k = a.k, dd = a.lado === 1 ? (k.B[0] - w[0]) * k.u1[0] + (k.B[1] - w[1]) * k.u1[1] : (w[0] - k.B[0]) * k.u2[0] + (w[1] - k.B[1]) * k.u2[1];   // quanto a curva começa antes da quina
        (a.t.rs || (a.t.rs = []))[k.i] = r(Math.max(0, dd) / Math.tan(k.th / 2)); }
      else { const tol = 12 / S.view.s, sn = ED_.encaixe({ linhas: desenhoSel().linhas, pecas: [], textos: [] }, w, tol, null, alvosTubo(a.t.id)), ant = a.t.pts[a.i - 1] || a.t.pts[a.i + 1];
        let q = sn ? sn.p.slice() : w; if (!sn && ED.orto && ant) q = ortoED(ant, q); ED.snap = sn; a.t.pts[a.i] = [r(q[0]), r(q[1])]; }
      desenharEd(); return; }
    if (ED.arrC) { const k = ED.arrC, dx = k.b0[0] - k.a0[0], dy = k.b0[1] - k.a0[1], L = Math.hypot(dx, dy) || 1, n = [-dy / L, dx / L], dd = (WX(x) - k.w0[0]) * n[0] + (WY(y) - k.w0[1]) * n[1], r = v => Math.round(v * 1e4) / 1e4;
      k.c.a = [r(k.a0[0] + n[0] * dd), r(k.a0[1] + n[1] * dd)]; k.c.b = [r(k.b0[0] + n[0] * dd), r(k.b0[1] + n[1] * dd)]; if (Math.abs(dd) > 0.005) k.moveu = true; desenharEd(); return; }
    if (ED.arr && !ED.arr.moveu && Math.hypot(x - ED.arr.x, y - ED.arr.y) < 4) return;   // tremida no clique: ainda não é arrastar
    if (ED.arr) ED.arr.moveu = true;
    ED.cursor = pontoMundo(x, y); if (ED.arrP != null) { finalSel().poly[ED.arrP] = ED.cursor.map(v => Math.round(v * 1e4) / 1e4); desenharEd(); return; } if (ED.arr) { ED.arr.l[ED.arr.k] = ED.cursor.map(v => Math.round(v * 1e4) / 1e4); ED.arr.l.livre = 1; } desenharEd(); };
  const fim = e => { P.delete(e.pointerId); if (P.size < 2) pin = null; if (!P.size) pan = null;
    if (ED.arr) { const m = ED.arr.moveu; ED.arr = null; ED.pts = []; ED.snap = null; if (m) salvarLogo(); else descartar(); desenharEd(); infoEd(); }
    if (ED.arrT) { ED.arrT = null; ED.snap = null; salvarLogo(); infoEd(); desenharEd(); }
    if (ED.arrS) { const k = ED.arrS; ED.arrS = null; if (k.moveu) salvarLogo(); else descartar(); infoEd(); }
    if (ED.arrC) { const k = ED.arrC; ED.arrC = null; if (k.moveu) { k.c.mao = 1; salvarLogo(); } else descartar(); infoEd(); }   // mao: posta à mão, o Arrumar não mexe
    if (ED.arrP != null) { const P0 = finalSel().poly, i = ED.arrP, [x, y] = pontoTela(e); ED.arrP = null;
      if (ED.arrP0 && Math.hypot(x - ED.arrP0[0], y - ED.arrP0[1]) < 4) { descartar(); desenharEd(); infoEd(); return; }   // só um clique: canto selecionado
      // solto em cima do canto vizinho: junta os dois
      const viz = [P0[(i - 1 + P0.length) % P0.length], P0[(i + 1) % P0.length]]; if (P0.length > 3 && viz.some(q => Math.hypot(SX(q[0]) - SX(P0[i][0]), SY(q[1]) - SY(P0[i][1])) < 10)) { P0.splice(i, 1); ED.vSel = null; toast('Cantos juntados.'); }
      trazerAreaNova(finalSel(), ED.polyAntes); RECS.delete(S.sel); salvarLogo(); desenharEd(); }
    if (ED.jan) { const j = ED.jan; ED.jan = null; if (Math.hypot(j.b[0] - j.a[0], j.b[1] - j.a[1]) * S.view.s > 6) ED_.naJanela(desenhoVisto(), [Math.min(j.a[0], j.b[0]), Math.min(j.a[1], j.b[1]), Math.max(j.a[0], j.b[0]), Math.max(j.a[1], j.b[1])]).forEach(id => ED.sel.add(id)); desenharEd(); infoEd(); } };
  cv.onpointerup = fim; cv.onpointercancel = fim;
  cv.ondblclick = e => { if (ED.ferr !== 'contorno') return; const P0 = finalSel().poly; if (P0.length <= 3) return; const [x, y] = pontoTela(e);
    const i = P0.findIndex(q => Math.hypot(SX(q[0]) - x, SY(q[1]) - y) < 14); if (i < 0) return; guardar(); P0.splice(i, 1); salvarLogo(); desenharEd(); };
  cv.onwheel = e => { e.preventDefault(); const [x, y] = pontoTela(e), wx = WX(x), wy = WY(y); S.view.s = Math.max(2, Math.min(4000, S.view.s * Math.exp(-e.deltaY * (e.deltaMode ? 33 : 1) * 0.0015))); S.view.cx = wx - (x - CV.clientWidth / 2) / S.view.s; S.view.cy = wy + (y - CV.clientHeight / 2) / S.view.s; desenharEd(); };
}
// teclado: atalhos como no AutoCAD (letras + Enter/Espaço), números para distância, Esc, Delete, Ctrl+Z/Y, F8
document.addEventListener('keydown', e => {
  const ae = document.activeElement; if (S.aba !== 'base' || !S.tipo || (ae && (/SELECT|TEXTAREA/.test(ae.tagName) || (ae.tagName === 'INPUT' && !/checkbox|radio|file/.test(ae.type))))) return;   // atalhos não roubam digitação de campos de texto
  if (document.querySelector('dialog[open]') || (/^(Enter| )$/.test(e.key) && !ED.buf && ae && ae !== document.body && ae.matches(':focus-visible'))) return;   // janela aberta, ou botão escolhido com Tab: a tecla é dele
  if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key)) { e.preventDefault(); return desfazer(e.shiftKey || e.key.toLowerCase() === 'y'); }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'F8') { e.preventDefault(); ED.orto = !ED.orto; $('edOrto').setAttribute('aria-pressed', ED.orto); return; }
  if (e.key === 'Escape') { ED.buf = ''; if (ED.pts.length || ED.ferr !== 'sel') ferramenta('sel'); else { ED.sel.clear(); desenharEd(); infoEd(); } return; }
  if (e.key === 'Delete' || (e.key === 'Backspace' && !ED.buf)) { e.preventDefault(); return ED.ferr === 'contorno' && ED.vSel != null ? apagarCanto(ED.vSel) : apagarSel(); }
  if (e.key === 'Backspace') { ED.buf = ED.buf.slice(0, -1); return infoEd(); }
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const v = ED.buf; ED.buf = ''; return digitado(v); }
  if (e.key.length === 1 && /[\w@<;,.\-]/.test(e.key)) { ED.buf += e.key; infoEd(); }
});
function desenharEd() {
  CV = $('cv'); if (!CV || !finalSel() || !finalSel().desenho) return; const c = CV.getContext('2d'), dpr = window.devicePixelRatio || 1, r = CV.getBoundingClientRect();
  CV.width = Math.round(r.width * dpr); CV.height = Math.round(r.height * dpr); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  const d = desenhoSel(), rec = ED_.paraRecorte(d); if (!S.view) enquadrar([rec.bb[0] - 0.8, rec.bb[1] - 0.8, rec.bb[2] + 0.8, rec.bb[3] + 0.8]);
  c.fillStyle = tok('--plan-bg'); c.fillRect(0, 0, r.width, r.height); CV.dataset.vista = [S.view.cx, S.view.cy, S.view.s].join(',');
  // fundo: o DXF inteiro, claro (no "Trazer do DXF", um pouco mais forte)
  c.strokeStyle = tok('--peca'); c.globalAlpha = ED.ferr === 'trazer' ? 0.55 : 0.22; c.lineWidth = 1; c.beginPath();
  const vx0 = WX(0), vx1 = WX(r.width), vy0 = WY(r.height), vy1 = WY(0);
  for (const sg of fundo()) { if (Math.max(sg.a[0], sg.b[0]) < vx0 || Math.min(sg.a[0], sg.b[0]) > vx1 || Math.max(sg.a[1], sg.b[1]) < vy0 || Math.min(sg.a[1], sg.b[1]) > vy1) continue; c.moveTo(SX(sg.a[0]), SY(sg.a[1])); c.lineTo(SX(sg.b[0]), SY(sg.b[1])); }
  c.stroke(); c.globalAlpha = 1;
  // o desenho do final
  const vis = S.tipo.vis, ve = k => vis.cat[k] !== undefined ? vis.cat[k] : PR.VIS_PADRAO.cat[k];
  c.fillStyle = tok('--pil'); for (const q of d.cheios || []) { c.beginPath(); q.pts.forEach((p, i) => i ? c.lineTo(SX(p[0]), SY(p[1])) : c.moveTo(SX(p[0]), SY(p[1]))); c.closePath(); c.fill(); }
  // fora do contorno: claro (não sai na prancha). Desenha tudo claro e, por cima, o recorte pelo contorno
  const P0 = finalSel().poly;
  c.globalAlpha = 0.3; c.strokeStyle = tok('--fin'); c.lineWidth = 1; c.beginPath(); for (const l of d.linhas) { if (!ve(l.cat)) continue; c.moveTo(SX(l.a[0]), SY(l.a[1])); c.lineTo(SX(l.b[0]), SY(l.b[1])); } c.stroke(); c.globalAlpha = 1;
  const vis2 = ED_.recortarDesenho(d, P0, cortaDe(finalSel()), B.dentro);
  for (const l of vis2.linhas) { if (!ve(l.cat) || l.fechado) continue; c.strokeStyle = l.cat === 'parede' || l.cat === 'pilar' ? tok('--wall') : tok('--fin'); c.lineWidth = l.cat === 'parede' ? 1.5 : 1; c.beginPath(); for (const sg of l.segs) { c.moveTo(SX(sg[0]), SY(sg[1])); c.lineTo(SX(sg[2]), SY(sg[3])); } c.stroke(); }
  for (const l of d.linhas) { if (!ED.sel.has(l.id)) continue; const s = true; c.strokeStyle = s ? tok('--sel') : l.cat === 'parede' || l.cat === 'pilar' ? tok('--wall') : tok('--fin'); c.lineWidth = s ? 2.6 : l.cat === 'parede' ? 1.5 : 1;
    c.beginPath(); c.moveTo(SX(l.a[0]), SY(l.a[1])); c.lineTo(SX(l.b[0]), SY(l.b[1])); c.stroke(); }
  for (const q of d.pecas) { if (vis.fam[q.fam] === false && !ED.sel.has(q.id)) continue; c.globalAlpha = B.dentro(q.c[0], q.c[1], P0) || ED.sel.has(q.id) ? 1 : 0.3; c.strokeStyle = ED.sel.has(q.id) ? tok('--sel') : tok('--peca'); c.lineWidth = ED.sel.has(q.id) ? 2 : 1; c.beginPath();
    for (const ln of q.linhas) ln.forEach((v, i) => i ? c.lineTo(SX(v[0]), SY(v[1])) : c.moveTo(SX(v[0]), SY(v[1]))); c.stroke(); } c.globalAlpha = 1;
  c.textAlign = 'center'; c.textBaseline = 'middle';
  for (const t of d.textos) { if (!(vis.txt[t.k] !== undefined ? vis.txt[t.k] : PR.VIS_PADRAO.txt[t.k]) && !ED.sel.has(t.id)) continue; const px = Math.max(10, Math.min(15, t.h * S.view.s));
    c.save(); c.translate(SX(t.x), SY(t.y)); c.rotate(-t.rot); c.fillStyle = ED.sel.has(t.id) ? tok('--sel') : tok('--ink'); c.font = (t.k === 'nome' ? '700 ' : '400 ') + px + 'px ' + tok('--f-body'); t.t.split('\n').forEach((s, i, a) => c.fillText(s, 0, (i - (a.length - 1) / 2) * px * 1.2)); c.restore(); }
  // contorno (área que aparece): tracejado; com a ferramenta Contorno, os cantos e os meios dos lados
  if (P0 && P0.length > 2) { c.beginPath(); P0.forEach((q, i) => i ? c.lineTo(SX(q[0]), SY(q[1])) : c.moveTo(SX(q[0]), SY(q[1]))); c.closePath(); c.setLineDash([7, 5]); c.strokeStyle = tok('--sel'); c.lineWidth = ED.ferr === 'contorno' ? 2 : 1; c.stroke(); c.setLineDash([]);
    if (ED.ferr === 'contorno') { c.fillStyle = tok('--panel'); c.lineWidth = 2; P0.forEach(q => { c.beginPath(); c.rect(SX(q[0]) - 6, SY(q[1]) - 6, 12, 12); c.fill(); c.stroke(); });
      if (ED.vSel != null && P0[ED.vSel]) { c.fillStyle = tok('--sel'); c.beginPath(); c.rect(SX(P0[ED.vSel][0]) - 7, SY(P0[ED.vSel][1]) - 7, 14, 14); c.fill(); }
      c.fillStyle = tok('--sel'); P0.forEach((q, i) => { const r2 = P0[(i + 1) % P0.length]; c.beginPath(); c.arc(SX((q[0] + r2[0]) / 2), SY((q[1] + r2[1]) / 2), 4.5, 0, 7); c.fill(); }); } }
  // tubulação (desenho editável) e os pontos das disciplinas ligadas (para conferir com o desenho)
  desenharTubos(c, finalSel(), tubosVis(finalSel())); desenharDiscTela(c, finalSel(), false);
  // título do final para a planta de localização (com a ferramenta Título)
  if (ED.ferr === 'titulo') { const r = rotuloDe(finalSel()), px = 22 * (S.tipo.rotTam || 1); c.font = '700 ' + px + 'px ' + tok('--f-mono'); c.textAlign = 'center'; c.textBaseline = 'middle';
    const w = c.measureText(finalSel().final).width; c.fillStyle = tok('--sel'); c.globalAlpha = 0.18; c.fillRect(SX(r.x) - w / 2 - 8, SY(r.y) - px / 2 - 6, w + 16, px + 12); c.globalAlpha = 1; c.fillText(finalSel().final, SX(r.x), SY(r.y)); }
  // cotas (valor de projeto)
  desenharCotasTela(c, cotasNoPav(finalSel(), cotasDe(finalSel()), pavEd()), null, ct => ED.sel.has(ct.id));
  if ((ED.ferr === 'cota' || ED.ferr === 'cotag') && ED.pts.length && ED.cursor) { const a = ED.pts[0], b = ED.pts[1] || (ED.orto ? ortoED(a, ED.cursor) : ED.cursor), pre = CT_.nova(a, b, 0); if (ED.pts[1]) pre.off = CT_.afastamento(pre, ED.cursor); c.globalAlpha = 0.7; desenharCotasTela(c, [pre], null, () => false); c.globalAlpha = 1; }
  // pontas das linhas selecionadas (arrastáveis)
  c.fillStyle = tok('--panel'); c.strokeStyle = tok('--sel'); c.lineWidth = 1.5;
  for (const l of d.linhas) if (ED.sel.has(l.id)) for (const v of [l.a, l.b]) { c.beginPath(); c.rect(SX(v[0]) - 5, SY(v[1]) - 5, 10, 10); c.fill(); c.stroke(); }
  // tubo selecionado: quadrado nas pontas e quinas (mover), círculo onde cada curva começa e termina (raio daquela curva)
  for (const t of finalSel().gas || []) if (ED.sel.has(t.id)) { for (const v of t.pts) { c.beginPath(); c.rect(SX(v[0]) - 5, SY(v[1]) - 5, 10, 10); c.fill(); c.stroke(); }
    for (const k of ED_.tangentes(t.pts, t.r != null ? t.r : RAIO_TUBO, rsTubo(t, finalSel()))) for (const v of [k.T1, k.T2]) { c.beginPath(); c.arc(SX(v[0]), SY(v[1]), 4.5, 0, 7); c.fill(); c.stroke(); } }
  // prévia do comando
  const de = ED.pts[ED.pts.length - 1], cu = ED.cursor;
  if (de && cu && (ED.ferr === 'linha' || ED.ferr === 'tubo' || ED.arr)) { c.strokeStyle = tok('--accent'); c.setLineDash([6, 4]); c.lineWidth = 1.5; c.beginPath(); c.moveTo(SX(de[0]), SY(de[1])); c.lineTo(SX(cu[0]), SY(cu[1])); c.stroke(); c.setLineDash([]);
    c.fillStyle = tok('--accent'); c.font = '600 12px ' + tok('--f-mono'); c.fillText(Math.round(ED_.dist(de, cu) * 1000) / 10 + ' cm', (SX(de[0]) + SX(cu[0])) / 2, (SY(de[1]) + SY(cu[1])) / 2 - 10); }
  if (de && cu && (ED.ferr === 'mover' || ED.ferr === 'copiar')) { const dx = cu[0] - de[0], dy = cu[1] - de[1]; c.strokeStyle = tok('--accent'); c.setLineDash([4, 3]); c.beginPath();
    for (const l of d.linhas) if (ED.sel.has(l.id)) { c.moveTo(SX(l.a[0] + dx), SY(l.a[1] + dy)); c.lineTo(SX(l.b[0] + dx), SY(l.b[1] + dy)); } c.stroke(); c.setLineDash([]); }
  if (ED.jan) { const j = ED.jan; c.strokeStyle = tok('--accent'); c.fillStyle = 'rgba(43,120,180,.08)'; c.setLineDash([5, 4]); const x0 = SX(j.a[0]), y0 = SY(j.a[1]), x1 = SX(j.b[0]), y1 = SY(j.b[1]); c.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); c.strokeRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)); c.setLineDash([]); }
  // encaixe
  if (ED.snap) { const [x, y] = [SX(ED.snap.p[0]), SY(ED.snap.p[1])]; c.strokeStyle = '#16a34a'; c.lineWidth = 2; c.beginPath();
    if (ED.snap.tipo === 'ponta') c.rect(x - 6, y - 6, 12, 12); else if (ED.snap.tipo === 'interseção') { c.moveTo(x - 6, y - 6); c.lineTo(x + 6, y + 6); c.moveTo(x + 6, y - 6); c.lineTo(x - 6, y + 6); }
    else if (ED.snap.tipo === 'meio') { c.moveTo(x, y - 7); c.lineTo(x + 7, y + 5); c.lineTo(x - 7, y + 5); c.closePath(); } else if (ED.snap.tipo === 'perpendicular') { c.moveTo(x - 6, y + 6); c.lineTo(x + 6, y + 6); c.moveTo(x - 6, y + 6); c.lineTo(x - 6, y - 6); c.moveTo(x - 6, y); c.lineTo(x, y); c.lineTo(x, y + 6); }
    else { c.moveTo(x - 6, y - 6); c.lineTo(x + 6, y - 6); c.lineTo(x - 6, y + 6); c.lineTo(x + 6, y + 6); c.closePath(); }
    c.stroke(); c.fillStyle = '#16a34a'; c.font = '600 11px ' + tok('--f-body'); c.textAlign = 'left'; c.fillText(ED.snap.tipo, x + 9, y - 9); }
}

/* ======================= medições de campo ======================= */
// apartamento = pavimento + final (402). Mede-se uma camada por vez: as cotas (S.unis[apto].medidas[cotaId], cm) ou as
// alturas dos pontos de uma disciplina (S.unis[apto].alturas[pontoId], cm). O desenho não muda: só o número.
const aptosDe = f => f.pavs.map(p => p + f.final);
const uniSel = () => S.apto ? (S.unis[S.apto] || (S.unis[S.apto] = { medidas: {} })) : null;
const anotarEm = (ap, k, v) => { if (NV.n) (NV.pend.itens[ap] || (NV.pend.itens[ap] = {}))[k] = 1; CT_.gravar(S.unis[ap] || (S.unis[ap] = { medidas: {} }), k, v, quem()); TOCADOS.add(ap); };
// peça comum a dois finais (o regulador de gás): os outros apartamentos dela no pavimento. O que se mede, move ou tira num vale para todos
const TOCADOS = new Set(), comunsDe = (ap, id) => { const f = S.tipo.finais.find(g => aptosDe(g).includes(ap)), p = f && Object.values(S.tipo.disc || {}).flatMap(d => d.pontos).find(q => q.id === id && q.com && q.com.length && DI_.doFinal(q, f.final)); if (!p) return []; const pav = ap.slice(0, -f.final.length);
  return S.tipo.finais.filter(g => g !== f && DI_.doFinal(p, g.final) && aptosDe(g).includes(pav + g.final)).map(g => pav + g.final); };
// planta importada depois de medir: quem ainda não tem a medida da peça comum recebe a do outro; as que já existem ficam como estão
function igualarComuns() { TOCADOS.clear(); for (const [k, d] of Object.entries(S.tipo.disc || {})) for (const p of d.pontos) if (p.com && p.com.length) for (const [ap, u] of Object.entries(S.unis)) { const h = (u.alturas || {})[p.id], e = (u.ed || {})[k] || {}, mov = (e.mov || {})[p.id], apag = (e.apag || {})[p.id];
    for (const o of comunsDe(ap, p.id)) { const w = S.unis[o] || {}, r = w.reg || {}, ka = 'a|' + p.id, ke = 'e|' + k + '|' + p.id; if (h != null && (w.alturas || {})[p.id] == null && !r[ka]) anotarEm(o, ka, h); if ((mov || apag) && !r[ke]) anotarEm(o, ke, mov ? { mov } : { apag: 1 }); } }
  return TOCADOS.size ? salvarUnis([...TOCADOS]) : null; }
const anotar = (k, v) => { anotarEm(S.apto, k, v); if (k[0] !== 'm') for (const ap of comunsDe(S.apto, k.split('|').pop())) anotarEm(ap, k, v); };   // k: 'm|cota', 'a|ponto' ou 'e|disciplina|ponto' (posição)
const salvarUnis = async aptos => { marcar(null, aptos || [...new Set([S.apto, ...TOCADOS])]); TOCADOS.clear(); await DB.gravar('unidadesA', S.unis); };   // primeiro a marca do que falta subir: fechar o aplicativo no meio não a perde
// as disciplinas do final, sempre na mesma ordem (a de importação não conta): com pontos, tubo ou cota dela (o gás só existe em dois apartamentos por andar)
const discDe = f => Object.keys(DI_.NOMES).filter(k => (S.tipo.disc || {})[k]).filter(k => S.tipo.disc[k].pontos.some(p => DI_.doFinal(p, f.final)) || cotasDisc(f, k).length || DI_.tubosDe(f, k).some(t => t.pts.length > 1));
const camadaOk = () => S.camada !== 'cotas' && finalSel() && discDe(finalSel()).includes(S.camada) ? S.camada : (S.camada = 'cotas');
function itensCampo(f, u, cam) {
  cam = cam || camadaOk(); u = u || { medidas: {} }; const fo = cam; cam = discDa(cam);   // 'hidraulica:agua': só os da folha
  const cota = (c, nome) => ({ id: c.id, k: 'm|' + c.id, tipo: 'cota', cota: c, geo: [c.a, c.b], nome, proj: CT_.valor(c).proj, real: (u.medidas || {})[c.id] });
  if (cam === 'cotas') return cotasQueSaem(f, u).map(c => cota(c, c.amb || 'Cota'));
  const cg = cotasDisc(f, cam).filter(c => cotaNaFolha(f, fo, c)).map((c, i) => cota(c, 'Cota da tubulação ' + (i + 1)));
  return cg.concat(pontosDe(cam, f, u).filter(p => (p.h != null || p.medir || S.editPts) && doSis(fo, p)).map(p => ({ id: p.id, geo: [[p.x, p.y]], nome: (p.novo ? 'Novo: ' : '') + (AP_.SIMB[p.k] || AP_.SIMB.terminal)[1] + (p.circ && /^\d/.test(p.circ) ? ', circ. ' + (p.circ.length > 14 ? p.circ.slice(0, 12).replace(/,\s*[^,]*$/, '') + '…' : p.circ) : ''), sub: String(p.conteudo || '').replace(/ · /g, ', '), proj: p.h, real: (u.alturas || {})[p.id] != null ? u.alturas[p.id] : p.novo ? p.h : undefined, k: 'a|' + p.id, ponto: p })));
}
// edições de posição do apartamento (modo restrito): u.ed[disciplina] = {mov, apag, novos}; o projeto não muda
const pontosDe = (k, f, u) => DI_.aplicarEdicoes(DI_.pontosDisc(S.tipo, k).filter(p => DI_.doFinal(p, f.final)), u && u.ed && u.ed[k]);
const r3_ = v => Math.round(v * 1000) / 1000;
function moverPonto(p, x, y) { const k = 'e|' + S.camada + '|' + p.id, q = [r3_(x), r3_(y)]; if (p.pers) q.push(1);
  if (p.novo) { const n = uniSel().ed[S.camada].novos.find(z => z.id === p.id); if (n) anotar(k, { novo: Object.assign({}, n, { x: q[0], y: q[1] }) }); return; }
  const o = S.tipo.disc[S.camada].pontos.find(z => z.id === p.id); anotar(k, Math.hypot(o.x - x, o.y - y) < 0.005 && !p.pers ? undefined : { mov: q }); }
let SEGS = null; const segsBase = () => SEGS && SEGS.base === S.tipo.base ? SEGS.s : (SEGS = { base: S.tipo.base, s: DI_.segsParede(S.tipo.base) }).s;
async function acrescentarPonto(x, y) { const a = S.addPt, q = DI_.naParede(segsBase(), raster(), x, y); if (!q) return toast('Toque mais perto de uma parede (até 60 cm).');
  const id = 'n' + Date.now().toString(36), f = finalSel(), nome = (AP_.SIMB[a.k] || AP_.SIMB.terminal)[1];
  anotar('e|' + S.camada + '|' + id, { novo: { id, k: a.k, x: q.x, y: q.y, dir: q.dir, h: a.h, nome, conteudo: a.conteudo || nome, circ: '', final: f.final, ...(a.pers ? { pers: 1 } : {}) } });
  S.addPt = null; S.cotaSel = id; await salvarUnis(); toast('Ponto acrescentado no apto ' + S.apto + ': ' + nome + '.'); telaCampo(); }
// o que se mede: o que tem valor no projeto e a água da bacia, que o projeto deixa sem altura
const mede = x => x.proj != null || !!(x.ponto && x.ponto.medir);
// falta medir algo que o projeto não dá a altura (a água da bacia): na folha sai só o símbolo
const semValor = (id, f, cam) => itensCampo(f, S.unis[id], cam).some(x => mede(x) && x.proj == null && x.real == null), MENOS = ', menos a água da bacia, que sai sem número';
const semMedida = (id, f, cam) => { const it = itensCampo(f, S.unis[id], cam).filter(mede); return [it.filter(x => x.real == null).length, it.length]; };
function telaCampo() {
  const C = $('corpo'), F = S.tipo ? S.tipo.finais.filter(f => f.pavs.length && f.poly.length) : [];
  if (!F.length) { C.innerHTML = `<div class="card"><p class="muted">Carregue a planta na aba Base primeiro.</p></div>`; return; }
  // pavimento → apto → o que medir (o mesmo caminho da prancha)
  const pavs = [...new Set(F.flatMap(f => f.pavs))].sort((a, b) => a - b), f0 = F.find(g => aptosDe(g).includes(S.apto)) || F[0];
  if (!aptosDe(f0).includes(S.apto)) { S.apto = aptosDe(f0)[0]; S.cotaSel = null; }
  const pav = +S.apto.slice(0, -f0.final.length), f = f0, doPav = F.filter(g => g.pavs.includes(pav)).map(g => pav + g.final);
  if (S.sel !== f.final) { S.sel = f.final; S.view = null; }
  S.pr.apto = S.apto; S.pr.pav = pav;   // a Prancha abre no apartamento em que se está medindo
  const cam = camadaOk(), its = itensCampo(f, uniSel()).filter(mede);
  if (!(toque() && !S.editPts) && !itensCampo(f, uniSel()).some(x => x.id === S.cotaSel)) { const c = its.find(x => x.real == null); S.cotaSel = c ? c.id : null; }   // já abre no primeiro item a medir
  const cams = [['cotas', 'Cotas']].concat(discDe(f).map(k => [k, DI_.NOMES[k]])), op = (v, r, sel) => `<option value="${v}" ${String(v) === String(sel) ? 'selected' : ''}>${r}</option>`;
  document.documentElement.classList.toggle('medindo', toque()); if (toque() && !S.editPts) return telaMedir(C, f, pav, pavs, doPav, cams);
  const cent = ['luz', 'exaustor', 'caixa-piso', 'tomada-piso', 'ralo', 'caixa-sifonada', 'condensadora', 'ventilador', 'alcapao'];
  C.innerHTML = `<div class="lay campo"><aside class="card">
      <div class="topo3"><div class="fld"><label for="cPav">Pavimento</label><select id="cPav">${pavs.map(v => op(v, v + 'º', pav)).join('')}</select></div>
        <div class="fld"><label for="cApt">Apto</label><select id="cApt">${doPav.map(id => op(id, id, S.apto)).join('')}</select></div>
        <div class="fld"><label for="cCam">Medir</label><select id="cCam">${cams.map(([k, r]) => op(k, r, cam)).join('')}</select></div></div>
      ${cam !== 'cotas' ? `<div class="acoes2"><button class="opt" id="cEdit" aria-pressed="${!!S.editPts}">${toque() ? 'Voltar a medir' : 'Editar posições'}</button>${S.editPts ? `<button class="opt" id="cComp" aria-pressed="${!!S.comparar}">Comparar</button><button class="opt" id="cMais" aria-pressed="${!!(S.addForm || S.addPt)}">+ Ponto</button>` : ''}</div>
        ${S.editPts && (S.addForm || S.addPt) ? `<div class="medir"><div class="topo"><div class="fld"><label for="cTipo">Tipo</label><select id="cTipo">${(AP_.TIPOS[cam] || []).map(k => op(k, esc((AP_.SIMB[k] || AP_.SIMB.terminal)[1]), S.addPt ? S.addPt.k : '')).join('')}</select></div>
          <div class="fld"><label for="cAlt">Altura (cm)</label><input id="cAlt" inputmode="decimal" value="${S.addPt && S.addPt.h != null ? S.addPt.h : ''}" placeholder="do contrapiso"></div></div>
          ${chkPers(S.addPt && S.addPt.pers, 'cAddPers')}
          <button class="btn" id="cAdd">${S.addPt ? 'Toque na planta, perto da parede (ou aqui para cancelar)' : 'Colocar na planta'}</button></div>` : ''}` : ''}
      <div id="cCota"></div></aside>
    <div class="plano" id="plano"><canvas id="cv" aria-label="Planta do apartamento ${esc(S.apto)}"></canvas><div class="pov"><button class="ibtn" id="bFit">Enquadrar</button></div></div></div>`;
  $('cPav').onchange = () => { S.apto = $('cPav').value + f.final; if (!F.some(g => aptosDe(g).includes(S.apto))) S.apto = $('cPav').value + F[0].final; S.cotaSel = null; telaCampo(); };   // outro andar, o mesmo final
  $('cApt').onchange = () => { S.apto = $('cApt').value; S.cotaSel = null; telaCampo(); };
  $('cCam').onchange = () => { S.camada = $('cCam').value; S.cotaSel = null; S.addPt = null; S.addForm = false; telaCampo(); aVista(); };
  if ($('cEdit')) $('cEdit').onclick = () => { S.editPts = !S.editPts; S.addPt = null; S.addForm = false; if (!S.editPts) S.comparar = false; telaCampo(); };
  if ($('cComp')) $('cComp').onclick = () => { S.comparar = !S.comparar; telaCampo(); };
  if ($('cMais')) $('cMais').onclick = () => { S.addForm = !(S.addForm || S.addPt); S.addPt = null; telaCampo(); };
  if ($('cAdd')) $('cAdd').onclick = () => { if (S.addPt) { S.addPt = null; return telaCampo(); } const k = $('cTipo').value, t2 = String($('cAlt').value).trim().replace(',', '.'), h = t2 === '' ? null : +t2;
    if (!cent.includes(k) && !(h > 0 && h < 1000)) return toast('Digite a altura do ponto em cm.');
    if (!cent.includes(k) && h !== Math.round(h)) toast('Altura arredondada: ' + Math.round(h) + ' cm.', 6000);
    S.addPt = { k, h: cent.includes(k) ? null : Math.round(h), pers: $('cAddPers').checked }; telaCampo(); };
  $('bFit').onclick = () => { S.view = null; desenhar(); };
  ligarPlano(); desenhar(); painelCota(); if (toque()) desenhar();   // no celular o quadro muda a altura da planta
}
// item mais perto do toque: a linha da cota ou o ponto
function acharItem(f, w, tol) { if (camadaOk() === 'cotas') return acharCota(f, w, tol); let best = null, bd = tol * 1.5;
  for (const it of itensCampo(f, uniSel())) { const d = it.ponto ? Math.hypot(it.ponto.x - w[0], it.ponto.y - w[1]) : ED_.distSeg(w, it.geo[0], it.geo[1]); if (d < bd) { bd = d; best = it; } } return best; }
// 5 cm ou mais de diferença do projeto: confirma antes de gravar (dedo errado, cota errada ou metro no lugar de centímetro)
function conferir(ct, n) { if (ct.proj == null) { const c = Math.round(n * 10) / 10; return (c >= 5 && c <= 100) || confirm(ct.nome + ': ' + CT_.fmt(c) + ' cm. O projeto não traz esta altura para comparar.\n\nA medida está certa?') ? c : null; } const dif = v => Math.round((v - ct.proj) * 10) / 10, c = Math.round(n * 10) / 10, m = Math.round(n * 1000) / 10; if (Math.abs(dif(n)) < 5) { if (c !== n) toast('Gravado com uma casa: ' + CT_.fmt(c) + ' cm.'); return c; }
  if (n < 20 && Math.abs(dif(m)) < 0.3 * ct.proj && confirm('Você digitou ' + String(n).replace('.', ',') + '. A medida é em centímetros: gravar ' + CT_.fmt(m) + ' cm?')) return conferir(ct, m);
  return confirm(ct.nome + ': ' + CT_.fmt(n) + ' cm é ' + CT_.fmt(Math.abs(dif(n))) + ' cm a ' + (dif(n) > 0 ? 'mais' : 'menos') + ' que o projeto (' + ct.proj + ' cm).\n\nA medida está certa?') ? c : null; }
/* um quadro só: o item escolhido (medida e, com Editar posições, a posição), o progresso e a lista */
function painelCota() {
  if (toque() && !S.editPts) return painelMedir();
  const el = $('cCota'), f = finalSel(), u = uniSel(); if (!el || !f || !u) return; const cs = itensCampo(f, u), ct = cs.find(c => c.id === S.cotaSel), med = cs.filter(mede), feitas = med.filter(c => c.real != null).length, cot = camadaOk() === 'cotas';
  const prog = med.length ? `<span class="barra"><i style="width:${Math.round(100 * feitas / med.length)}%"></i></span><span class="muted">${feitas} de ${med.length} ${cot ? 'medidas' : 'alturas'}</span>` : `<span class="muted">${cot ? 'Este final ainda não tem cotas: crie na aba Base (Cota ou Propor cotas).' : 'Nenhum ponto com altura neste final.'}</span>`, nPers = cs.filter(c => c.ponto && c.ponto.pers).length, leg = nPers ? `<p class="chk pers"><i style="background:${rgb(DI_.COR_PERS)}"></i><span>Ponto personalizado (${nPers})</span></p>` : '';
  const st = c => c.real == null ? '' : c.proj == null ? 'ok' : Math.abs(c.real - c.proj) >= 0.5 ? 'dif' : 'ok';
  const lista = `<details class="clst" ${S.lista ? 'open' : ''}><summary>Lista (${cs.length})</summary><div class="clista">${cs.map((c, i) => `<button class="clin ${st(c)}" data-ct="${c.id}" aria-pressed="${c.id === S.cotaSel}"><span>${i + 1}. ${esc(c.nome)}</span><b>${c.real == null ? '—' : CT_.fmt(c.real)}</b><small>${mede(c) ? c.proj == null ? 'sem projeto' : 'proj. ' + c.proj : 'teto/piso'}</small></button>`).join('')}</div></details>${leg}${S.editPts && !cot ? listaApagados(f, u) : ''}`;
  if (!ct) { el.innerHTML = `<div class="prog">${prog}</div>${cs.length ? '<p class="muted">Toque num item na planta ou na lista.</p>' : ''}${lista}`; ligarPosicao(f, u, {}); ligarLista(); return; }
  const im = med.indexOf(ct), cab = `<div class="mtit"><b>${esc(ct.nome)}</b></div>${ct.sub && ct.sub !== ct.nome ? `<small class="muted">${esc(ct.sub)}</small>` : ''}`;
  const pos = S.editPts && ct.ponto ? painelPosicao(ct.ponto) : '';
  if (!mede(ct)) { el.innerHTML = `<div class="prog">${prog}</div><div class="medir">${cab}<small class="muted">Sem altura (teto ou piso).</small>${pos}</div>${lista}`; ligarPosicao(f, u, ct); ligarLista(); return; }
  el.innerHTML = `<div class="prog">${prog}</div><div class="medir">${cab}
      <div class="mproj">${ct.tipo === 'cota' ? 'Projeto' : 'Do contrapiso'} <b>${ct.proj == null ? 'sem altura no projeto' : ct.proj + ' cm'}</b>${ct.ponto && ct.ponto.hp != null && ct.ponto.hp !== ct.proj ? ` <small class="muted">(${CT_.fmt(ct.ponto.hp)} no projeto, do ${DI_.PISOS[S.tipo.disc[S.camada].piso]})</small>` : ''}${ct.real != null ? ' <button class="lnk" id="cLimpa">Limpar medida</button>' : ''}</div>
      <div class="minp"><button class="ibtn" data-pass="-1" aria-label="Menos 1 cm">−1</button><input id="cVal" type="text" inputmode="decimal" autocomplete="off" value="${ct.real == null ? '' : CT_.fmt(ct.real)}" placeholder="${ct.proj ?? ''}" aria-label="Medida da obra em centímetros"><span>cm</span><button class="ibtn" data-pass="1" aria-label="Mais 1 cm">+1</button></div>
      <div class="mdif" id="cDif" aria-live="polite"></div>${ct.real != null && (u.reg || {})[ct.k] ? `<small class="muted">${esc(nomeDe(u.reg[ct.k][1]) || 'Medido')}, ${dataHora(u.reg[ct.k][0])}</small>` : ''}
      ${(() => { const r = med.slice(im + 1).concat(med.slice(0, im)).find(c => c.real == null); return r ? `<small class="muted">Depois: ${esc(r.nome)}</small>` : ''; })()}
      <div class="mbts"><button class="ibtn" id="cAnt" ${im > 0 ? '' : 'disabled'} aria-label="Anterior">◀</button><button class="btn" id="cOk">Salvar ▶</button><button class="ibtn" id="cIgual" ${ct.proj == null ? 'disabled' : ''}>= projeto</button></div>${fotosHtml(ct)}${pos}</div>${lista}`; ligarFotos(el, ct);
  const ler = () => { const t = String($('cVal').value).trim().replace(',', '.'); return t === '' ? null : +t; };
  const dif = () => { const n = ler(), d = $('cDif'); if (n == null) { d.textContent = ''; d.className = 'mdif'; return; } if (!(n > 0 && n < 10000)) { d.textContent = 'Medida inválida'; d.className = 'mdif dif'; return; }
    if (ct.proj == null) { d.textContent = ''; return; } const x = Math.round((n - ct.proj) * 10) / 10; d.textContent = Math.abs(x) < 0.5 ? 'Igual ao projeto' : (x > 0 ? '+' : '−') + CT_.fmt(Math.abs(x)) + ' cm do projeto'; d.className = 'mdif ' + (Math.abs(x) < 0.5 ? 'ok' : 'dif'); };
  const gravar = val => { anotar(ct.k, val); salvarUnis();
    if (val != null) { const novos = itensCampo(f, u).filter(mede), j = novos.findIndex(c => c.id === ct.id), prox = novos.slice(j + 1).concat(novos.slice(0, j)).find(c => c.real == null); if (prox) return irPara(prox.id); S.cotaSel = null; S.view = null; toast('Tudo medido no apto ' + S.apto + '.'); } painelCota(); desenhar(); };
  $('cOk').onclick = () => { const n = ler(); if (n == null) return toast('Digite a medida ou toque em “= projeto”.'); if (!(n > 0 && n < 10000)) return toast('Digite a medida em centímetros.'); const v = conferir(ct, n); if (v != null) gravar(v); else $('cVal').select(); };
  $('cIgual').onclick = () => gravar(ct.proj); if ($('cLimpa')) $('cLimpa').onclick = () => gravar(null);
  $('cAnt').onclick = () => irPara(med[im - 1].id);
  el.querySelectorAll('[data-pass]').forEach(b => b.onclick = () => { const n = ler(); $('cVal').value = CT_.fmt((n == null ? ct.proj || 0 : n) + +b.dataset.pass); dif(); });
  $('cVal').oninput = dif; $('cVal').onkeydown = e => { if (e.key === 'Enter') $('cOk').click(); }; dif(); ligarLista();
  ligarPosicao(f, u, ct);
}
function ligarPosicao(f, u, ct) { const el = $('cCota');
  if ($('cDesl')) { const p = ct.ponto, kE = 'e|' + S.camada + '|' + p.id;
    const mover = async lado => { const v = String($('cDesl').value).trim().replace(',', '.'), n = lado < 0 ? -Math.abs(+v) : +v; if (v === '' || !isFinite(n) || Math.abs(n) > 1000) return toast('Digite quantos centímetros mover.');
      const o = p.novo ? p : S.tipo.disc[S.camada].pontos.find(q => q.id === p.id), w = DI_.aoLongo(p.dir), base = p.novo ? [p.x, p.y] : [o.x, o.y];
      moverPonto(p, base[0] + w[0] * n / 100, base[1] + w[1] * n / 100); await salvarUnis(); painelCota(); desenhar(); };
    $('cDeslOk').onclick = () => mover(1); $('cDeslE').onclick = () => mover(-1);   // um botão para cada lado: o teclado de números do iPhone não tem o sinal de menos
    $('cPers').onchange = async () => { const on = $('cPers').checked; if (p.novo) { const n = Object.assign({}, u.ed[S.camada].novos.find(z => z.id === p.id)); if (on) n.pers = 1; else delete n.pers; anotar(kE, { novo: n }); } else moverPonto(Object.assign({}, p, { pers: on }), p.x, p.y);
      await salvarUnis(); painelCota(); desenhar(); };
    if ($('cVolta')) $('cVolta').onclick = async () => { anotar(kE); await salvarUnis(); painelCota(); desenhar(); };
    $('cApag').onclick = async () => { if (ct.real != null && !confirm('Este ponto já tem altura medida no apto ' + S.apto + ' (' + CT_.fmt(ct.real) + ' cm). Remover o ponto e a medida?')) return; anotar(kE, p.novo ? undefined : { apag: 1 }); anotar('a|' + p.id); S.cotaSel = null; await salvarUnis(); painelCota(); desenhar(); }; }
  el.querySelectorAll('[data-rest]').forEach(b => b.onclick = async () => { anotar('e|' + S.camada + '|' + b.dataset.rest); S.cotaSel = b.dataset.rest; await salvarUnis(); painelCota(); desenhar(); });
  el.querySelectorAll('.clst').forEach(d => d.ontoggle = () => { S.lista = d.open; });
  if ($('cVal') && !matchMedia('(pointer: coarse)').matches) $('cVal').focus({ preventScroll: true });   // no celular o teclado só abre quando tocar no campo
}
// ponto personalizado: o cliente pediu fora do padrão; sai em outra cor na tela e na prancha, com a legenda
const chkPers = (v, id) => `<label class="chk pers"><input type="checkbox" id="${id}" ${v ? 'checked' : ''}><i style="background:${rgb(DI_.COR_PERS)}"></i><span>Personalizado (pedido do cliente)</span></label>`;
// posição do ponto escolhido (Editar posições): deslocamento ao longo da parede, voltar, remover — dentro do quadro da medida
function painelPosicao(p) { const d = Math.round(DI_.deslocamento(p) * 100);
  return `<div class="mpos"><div class="mtit"><b>Posição</b><small class="muted">${p.novo ? 'acrescentado aqui' : p.movido ? Math.abs(d) + ' cm para a ' + (d > 0 ? 'direita' : 'esquerda') : 'como no projeto'}</small></div>
    <small class="muted">De frente para a parede:</small><div class="desl"><input id="cDesl" inputmode="decimal" value="${p.novo ? '' : Math.abs(d) || ''}" placeholder="cm" aria-label="Quanto mover ao longo da parede, em cm"><button class="ibtn" id="cDeslE">Para a esquerda</button><button class="ibtn" id="cDeslOk">Para a direita</button></div>
    ${chkPers(p.pers, 'cPers')}
    <div class="row">${p.movido ? '<button class="lnk" id="cVolta">Voltar ao projeto</button>' : ''}<button class="lnk perigo" id="cApag">Remover ponto</button></div></div>`; }
function listaApagados(f, u) { const ap = Object.keys(((u.ed || {})[S.camada] || {}).apag || {}); if (!ap.length) return '';
  const pts = S.tipo.disc[S.camada].pontos.filter(p => DI_.doFinal(p, f.final) && ap.includes(p.id));
  return `<details class="clst"><summary>Removidos (${pts.length})</summary>${pts.map(p => `<div class="row"><span>${esc((AP_.SIMB[p.k] || AP_.SIMB.terminal)[1])}${p.h != null ? ', ' + p.h + ' cm' : ''}</span><button class="lnk" data-rest="${p.id}">Restaurar</button></div>`).join('')}</details>`; }
function ligarLista() { $('cCota').querySelectorAll('[data-ct]').forEach(b => b.onclick = () => { irPara(b.dataset.ct); }); }
// medir em sequência: a planta vai até o item (aproxima e centraliza, com 1 m de folga em volta) para se saber onde ele fica
function irParaVista(ct) { if (!ct || !ct.geo || !CV) return; const xs = ct.geo.map(q => q[0]), ys = ct.geo.map(q => q[1]), m = toque() ? 1.4 : 1; enquadrar([Math.min(...xs) - m, Math.min(...ys) - m, Math.max(...xs) + m, Math.max(...ys) + m]); }
// o item da vez saiu do quadro (outra disciplina): a planta vai até ele
function aVista() { const ct = CV && S.cotaSel && itensCampo(finalSel(), uniSel()).find(c => c.id === S.cotaSel); if (!ct || !ct.geo) return; const r = CV.getBoundingClientRect(); if (ct.geo.every(q => SX(q[0]) > 20 && SY(q[1]) > 20 && SX(q[0]) < r.width - 20 && SY(q[1]) < r.height - 20)) return; irParaVista(ct); desenhar(); }
function irPara(id) { S.cotaSel = id; S.tudo = false; if (toque() && $('bFit') && !S.editPts) $('bFit').textContent = 'Ver tudo'; painelCota(); irParaVista(id && itensCampo(finalSel(), uniSel()).find(c => c.id === id)); desenhar(); }

/* ======================= medir na obra (celular e tablet) =======================
   Tela inteira com a planta sempre à vista e o teclado de números dentro dela (o do aparelho cobria a planta). Os itens vêm na
   ordem de caminhada (AB2Campo.fila). No computador, e com Editar posições, vale o quadro de painelCota. */
const CA_ = window.AB2Campo, TOQUE = matchMedia('(pointer: coarse)'); function toque() { return TOQUE.matches; }
S.rasc = {}; S.fotos = {};   // rasc: digitado que ainda não teve OK, {'401|m|cota': '30'}
const chMedir = () => 'ab2-medir:' + DBNOME, kRasc = ct => S.apto + '|' + ct.k;
const guardarMedir = () => { try { localStorage.setItem(chMedir(), JSON.stringify({ apto: S.apto, camada: S.camada, item: S.cotaSel, rasc: S.rasc })); } catch (e) {} };
// aplicativo fechado no meio da medição: volta no mesmo apartamento e item, com o que estava digitado
function voltarAMedir() { if (!toque() || !S.tipo) return; try { const g = JSON.parse(localStorage.getItem(chMedir())); if (!g) return; S.aba = 'campo'; S.apto = g.apto; S.camada = g.camada; S.cotaSel = g.item; S.rasc = g.rasc || {}; } catch (e) {} }

// a porta de entrada: o vão de porta mais perto do contorno do apartamento
function entradaDe(f, segs) { const noP = q => Math.min(...f.poly.map((a, i) => ED_.distSeg(q, a, f.poly[(i + 1) % f.poly.length]))); let m = null;
  for (const l of S.tipo.base.linhas) { if (l.cat !== 'esquadria' || l.pts.length < 6 || !(noP(l.pts[0]) < 1.5)) continue;
    for (const s of CT_.vaoDaPorta(l.pts, segs) || []) { const q = [(s[0] + s[2]) / 2, (s[1] + s[3]) / 2], d = noP(q); if (!m || d < m[0]) m = [d, q]; } }
  return m && m[0] < 0.5 ? m[1] : null; }
const FILAS = new Map();
function filaDe(cam) { const f = finalSel(), u = uniSel(); cam = cam || camadaOk(); const its = itensCampo(f, u, cam).filter(mede), k = f.final + '|' + cam, sig = JSON.stringify([its.map(i => [i.id, i.geo]), f.poly, cotasArq(f)]);
  let c = FILAS.get(k); if (!c || c.sig !== sig || c.base !== S.tipo.base) {
    const segs = recorte(f).linhas.filter(l => l.cat === 'parede' || l.cat === 'pilar').flatMap(l => l.segs);
    c = { sig, base: S.tipo.base, l: CA_.fila(its, { R: raster(), segs, cotas: cotasArq(f), entrada: entradaDe(f, segs), linha: CT_.linha }).map(({ id, comodo, com, n, de, par }) => ({ id, comodo, com, n, de, par })) }; FILAS.set(k, c); }
  const por = new Map(its.map(i => [i.id, i])); return c.l.map(o => Object.assign(por.get(o.id), o)); }
const itemMedir = () => filaDe().find(c => c.id === S.cotaSel), faltam = l => l.filter(c => c.real == null).length;
const nomeItem = ct => ct.tipo === 'cota' && camadaOk() === 'cotas' ? (ct.par ? 'Trecho de parede' : 'De parede a parede') : ct.nome;
const iconeT = p => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${p}"/></svg>`;
const IT = { desf: 'M9 5L4 10l5 5M4 10h10a5 5 0 0 1 0 10h-3', menu: 'M4 6h16M4 12h16M4 18h16', ant: 'M15 5l-7 7 7 7', prox: 'M9 5l7 7-7 7', apaga: 'M9 5h11v14H9l-6-7zM12 9.5l5 5M17 9.5l-5 5', foto: 'M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4' };

function telaMedir(C, f, pav, pavs, doPav, cams) {
  const cam = camadaOk(), l = filaDe(); if (!l.some(x => x.id === S.cotaSel)) { avisarApagado(f); const c = l.find(x => x.real == null); S.cotaSel = c ? c.id : null; }
  const conta = k => { const [n, t] = semMedida(S.apto, f, k); return t ? n ? (t - n) + ' de ' + t : 'pronto' : 'nada'; };
  C.innerHTML = `<div class="tc"><div class="tc-topo"><button class="ibtn" id="tMenu" aria-label="Apartamento ${esc(S.apto)}: trocar, ou ir para outra tela">${iconeT(IT.menu)}<b>Apto ${esc(S.apto)}</b></button><span id="tEst" role="status"></span><button class="ibtn" id="tDesf" aria-label="Desfazer a última medida" hidden>${iconeT(IT.desf)}</button><button class="ibtn" id="tLista">Lista</button></div>
    <div class="tc-cams" role="group" aria-label="O que medir">${cams.map(([k, r]) => `<button data-cam="${k}" aria-pressed="${k === cam}" ${k === 'clima' ? `aria-label="${esc(r)}"` : ''}><b>${k === 'cotas' ? 'Arquitetura' : k === 'clima' ? 'Clima' : esc(r)}</b><small>${conta(k)}</small></button>`).join('')}</div>
    <div class="plano" id="plano"><canvas id="cv" aria-label="Planta do apartamento ${esc(S.apto)}"></canvas><div class="pov">${cam !== 'cotas' && podeEditar() ? '<button class="ibtn" id="tMover">Mover ponto</button>' : ''}<button class="ibtn" id="bFit">${S.tudo ? 'Ver o item' : 'Ver tudo'}</button></div></div>
    <div class="tc-p" id="cCota"></div></div>`;
  $('tMenu').onclick = () => menuMedir(f, pav, pavs, doPav); $('tLista').onclick = listaMedir; $('tDesf').onclick = desfazerMedida;
  C.querySelectorAll('[data-cam]').forEach(b => b.onclick = () => { largar(); S.camada = b.dataset.cam; S.cotaSel = null; S.view = null; telaCampo(); });
  if ($('tMover')) $('tMover').onclick = () => { largar(); S.editPts = true; telaCampo(); irPara(S.cotaSel); };
  $('bFit').onclick = () => { S.tudo = !S.tudo; $('bFit').textContent = S.tudo ? 'Ver o item' : 'Ver tudo'; if (S.tudo) { S.view = null; desenhar(); } else irPara(S.cotaSel); };
  const tc = C.querySelector('.tc'); tc.onpointerdown = () => { S.dedo = 1; }; tc.onpointerup = tc.onpointercancel = () => { S.dedo = 0; };
  ligarPlano(); estadoMedir(); CV = $('cv'); if (S.tudo || !S.cotaSel) { S.view = null; painelMedir(); desenhar(); } else irPara(S.cotaSel);
}
// o item aberto não existe mais (alguém apagou na Base): diz, em vez de pular calado. O número sem OK dele não serve a outro
function avisarApagado(f) { const id = S.cotaSel, ks = ['m|', 'a|'].map(p => S.apto + '|' + p + id), r = ks.map(k => S.rasc[k]).find(Boolean); if (!id || (f.cotas || []).some(c => c.id === id) || itensCampo(f, uniSel()).some(c => c.id === id)) return; ks.forEach(k => delete S.rasc[k]);
  toast('O item que estava aberto' + (S.aberto && S.aberto[0] === id ? ' (' + S.aberto[1] + ')' : '') + ' foi apagado no computador.' + (r ? ' O ' + r + ' que você digitou não foi gravado.' : ''), 8000); }
// o que está só neste aparelho: medidas e fotos que ainda não subiram
function estadoMedir() { const e = $('tEst'); if (!e) return; const n = Object.values(NV.pend.itens).reduce((s, o) => s + Object.keys(o).length, 0), t = fotosAqui().length, tudo = !falta();
  e.textContent = !NV.n ? 'só neste aparelho' : tudo ? 'tudo salvo' : [n && n + (n > 1 ? ' medidas' : ' medida'), t && t + (t > 1 ? ' fotos' : ' foto')].filter(Boolean).join(' e ') + (n || t ? ' só aqui' : 'enviando'); e.className = tudo ? '' : 'so';
  e.title = tudo ? '' : 'Guardado neste aparelho; sobe sozinho quando houver internet'; }

function painelMedir() { const el = $('cCota'), u = uniSel(); if (!el || !u) return; const l = filaDe(), ct = l.find(c => c.id === S.cotaSel), b = $('tLista'), n = faltam(l); guardarMedir(); if ($('tDesf')) $('tDesf').hidden = !(S.desf && S.desf.apto === S.apto);
  if (b) { b.textContent = 'Lista'; const c = document.querySelector(`[data-cam="${camadaOk()}"] small`); if (c) c.textContent = !l.length ? 'nada' : n ? (l.length - n) + ' de ' + l.length : 'pronto'; }
  if (!ct) { const f = finalSel(), outra = n ? null : ['cotas'].concat(discDe(f)).find(k => semMedida(S.apto, f, k)[0]);
    el.innerHTML = `<div class="tc-fim"><b>${!l.length ? 'Nada para medir aqui.' : n ? 'Faltam ' + n + ' neste apartamento.' : 'Tudo medido no apto ' + esc(S.apto) + ' em ' + (camadaOk() === 'cotas' ? 'Arquitetura' : DI_.NOMES[S.camada]) + '.'}</b>${n ? '<button class="btn" id="tCont">Continuar a medir</button>' : outra ? `<button class="btn" id="tCont">Medir ${outra === 'cotas' ? 'Arquitetura' : DI_.NOMES[outra]}, faltam ${semMedida(S.apto, f, outra)[0]}</button>` : ''}<small class="muted">Para conferir ou corrigir, toque num item na planta ou abra a lista.</small></div>`;
    if ($('tCont')) $('tCont').onclick = () => { if (n) return irPara(l.find(c => c.real == null).id); S.camada = outra; S.view = null; telaCampo(); }; return; }
  const r = S.rasc[kRasc(ct)], i = l.indexOf(ct), novoCom = S.comAnt && S.comAnt !== S.apto + ct.com; S.comAnt = S.apto + ct.com; S.aberto = [ct.id, ct.comodo + ', ' + nomeItem(ct).toLowerCase()];
  const tecla = (k, t, c, a) => `<button type="button" class="tk ${c || ''}" data-t="${k}" ${a ? `aria-label="${a}"` : ''}>${t}</button>`, edita = podeEditar();
  el.innerHTML = `<div class="tc-inf"><div class="tc-item"><button class="ibtn" id="cAnt" ${i > 0 ? '' : 'disabled'} aria-label="Item anterior">${iconeT(IT.ant)}</button>
      <div class="${novoCom ? 'mudou' : ''}"><b>${esc(ct.comodo)}<span>${ct.n} de ${ct.de}</span></b><small>${esc(nomeItem(ct))}</small></div><button class="ibtn" id="tProx" aria-label="Pular para o próximo sem medida">${iconeT(IT.prox)}</button></div>
    <div class="tc-val"><div class="tc-proj"><small>${ct.tipo === 'cota' ? 'Projeto' : 'Do contrapiso'}</small><b>${ct.proj ?? '?'}</b></div>
      <label><input id="cVal" type="text" inputmode="none" autocomplete="off" ${edita ? '' : 'readonly'} value="${esc(r != null ? r : ct.real != null ? CT_.fmt(ct.real) : '')}" placeholder="medida" aria-label="Medida da obra em centímetros"><span>cm</span></label>${fotosHtml(ct)}</div>
    <div class="mdif" id="cDif" aria-live="polite"></div></div>
    ${edita ? `<div class="tc-tec">${[1, 2, 3].map(n => tecla(n, n)).join('')}<button type="button" class="tk ac" id="tFoto">${iconeT(IT.foto)}<small>Foto</small></button>${[4, 5, 6].map(n => tecla(n, n)).join('')}<button type="button" class="tk ac" id="cIgual" ${ct.proj == null ? 'disabled' : ''}><small>Igual ao projeto</small></button>${[7, 8, 9].map(n => tecla(n, n)).join('')}<button type="button" class="tk okk" id="cOk">OK</button>${tecla(',', ',', '', 'vírgula')}${tecla(0, 0)}${tecla('x', iconeT(IT.apaga), '', 'apagar')}</div>` : ''}`;
  const cv = $('cVal'); let novo = r == null && ct.real != null;   // o valor na tela é o gravado: o primeiro número começa outro
  const ler = () => { const t = cv.value.trim().replace(',', '.'); return t === '' ? null : +t; };
  const dif = () => { const n = ler(), d = $('cDif'), reg = (u.reg || {})[ct.k]; d.className = 'mdif';
    if (novo && reg) { d.textContent = 'Medido por ' + (nomeDe(reg[1]) || 'alguém') + ', ' + dataHora(reg[0]).replace(', ', ' ') + (NV.n && (NV.pend.itens[S.apto] || {})[ct.k] ? ', só neste aparelho' : ''); return; }
    if (n == null) { d.textContent = ct.sub && ct.sub !== ct.nome && ct.tipo !== 'cota' ? ct.sub : ''; return; } if (!(n > 0 && n < 10000)) { d.textContent = 'Medida inválida'; d.className = 'mdif dif'; return; }
    if (ct.proj == null) { d.textContent = ''; return; } const x = Math.round((n - ct.proj) * 10) / 10; d.textContent = Math.abs(x) < 0.5 ? 'Igual ao projeto' : CT_.fmt(Math.abs(x)) + ' cm a ' + (x > 0 ? 'mais' : 'menos') + ' que o projeto'; d.className = 'mdif ' + (Math.abs(x) < 0.5 ? 'ok' : Math.abs(x) < 5 ? '' : 'dif'); };
  const mudou = () => { novo = false; if (cv.value === (ct.real != null ? CT_.fmt(ct.real) : '')) delete S.rasc[kRasc(ct)]; else S.rasc[kRasc(ct)] = cv.value; guardarMedir(); dif(); };
  const digitar = k => { S.gravou = 0; cv.value = CA_.tecla(cv.value, k, novo); mudou(); };
  // o número entra ao encostar o dedo (sem esperar soltar); pelo teclado do aparelho ou leitor de tela, no clique
  el.querySelectorAll('[data-t]').forEach(b => { b.onpointerdown = e => { if (e.button) return; e.preventDefault(); digitar(b.dataset.t); }; b.onclick = e => { if (!e.detail) digitar(b.dataset.t); }; });
  cv.oninput = mudou; cv.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('cOk').click(); } }; dif();
  $('cAnt').onclick = () => { largar(); irPara(l[i - 1].id); };
  $('tProx').onclick = () => { const p = l.slice(i + 1).concat(l.slice(0, i)).find(c => c.real == null); if (!p) return toast(ct.real == null ? 'É o último que falta.' : 'Não falta nenhum.'); largar(); irPara(p.id); };
  ligarFotos(el, ct); if (!edita) return;
  const cedo = () => performance.now() - (S.gravou || -400) < 400;   // toque duplo: o segundo cairia no item seguinte
  $('cOk').onclick = () => { if (cedo()) return; const n = ler(); if (n == null) { if (ct.real == null) return toast('Digite a medida ou toque em “Igual ao projeto”.'); if (confirm('Apagar a medida deste item?')) gravarMedidas([[ct, null]]); return; }
    if (!(n > 0 && n < 10000)) return toast('Digite a medida em centímetros.'); const v = conferir(ct, n); if (v != null) gravarMedidas([[ct, v]]); else novo = true; };
  $('cIgual').onclick = () => { if (!cedo()) gravarMedidas([[ct, ct.proj]]); }; $('tFoto').onclick = () => tirarFoto(ct);
}
// saiu do item com um número digitado sem OK: fica anotado nele
function largar() { const ct = itemMedir(), k = ct && kRasc(ct), t = k && S.rasc[k]; if (t === '') delete S.rasc[k]; else if (t) toast('Faltou o OK: ' + t + ' ficou anotado nesse item, sem gravar.', 4500); }
// grava [[item, valor]…] e vai ao próximo que falta. S.desf: o que desfazer
function gravarMedidas(pares, onde) { const u = uniSel(), ult = pares[pares.length - 1];
  S.desf = { apto: S.apto, cam: S.camada, id: pares[0][0].id, txt: onde || pares[0][0].comodo + ', ' + nomeItem(pares[0][0]), its: pares.map(([c, v]) => { const antes = c.real; anotar(c.k, v); delete S.rasc[kRasc(c)]; return [c.k, antes, u.reg[c.k][0]]; }) };
  S.gravou = performance.now(); salvarUnis(); const l = filaDe(), j = l.findIndex(c => c.id === ult[0].id), prox = ult[1] == null ? l[j] : l.slice(j + 1).concat(l.slice(0, j)).find(c => c.real == null);
  if (onde) { toast(pares.length + (pares.length > 1 ? ' itens iguais' : ' item igual') + ' ao projeto: ' + onde, 9000); const b = document.createElement('button'); b.textContent = 'Desfazer'; b.onclick = desfazerMedida; $('toast').append(b); }
  if (prox) return irPara(prox.id); S.cotaSel = null; S.view = null; painelMedir(); desenhar(); }
function desfazerMedida() { const d = S.desf; if (!d) return; S.desf = null; $('toast').hidden = true; if (S.apto !== d.apto || S.camada !== d.cam) { S.apto = d.apto; S.camada = d.cam; S.cotaSel = d.id; telaCampo(); }
  let nao = 0; for (const [k, antes, em] of d.its) if (((uniSel().reg || {})[k] || [])[0] === em) anotar(k, antes == null ? null : antes); else nao++;   // outra pessoa já mudou: fica a dela
  salvarUnis(); irPara(d.id); toast(nao ? nao + ' não voltaram: outra pessoa mediu depois.' : 'Desfeito.'); }

// folha por cima da tela (lista, apartamento, fotos)
function folhaMedir(titulo, html) { const d = document.createElement('dialog'); d.className = 'dlg tfol'; d.innerHTML = `<div class="tf-cab"><h3>${titulo}</h3><button class="ibtn" data-fecha>Fechar</button></div><div class="tf-corpo">${html}</div>`; document.body.append(d);
  d.onclick = e => { if (e.target === d || e.target.closest('[data-fecha]')) d.close(); }; d.onclose = () => d.remove(); d.showModal(); return d; }
function listaMedir() { const l = filaDe(), at = l.find(c => c.id === S.cotaSel), coms = [...new Set(l.map(c => c.com))], ed = podeEditar(), fts = l.map(c => fotosDe(c, true).length), par = at && at.par ? l.filter(c => c.com === at.com && CA_.mesmaParede(c.par, at.par) && c.real == null && c.proj != null) : [];
  const igual = (r, n) => `<button class="btn ghost" data-ig="${r}">Igual ao projeto: ${n > 1 ? 'os ' + n + ' que faltam' : 'o que falta'}</button>`;
  const d = folhaMedir('Apto ' + esc(S.apto) + ', ' + (S.camada === 'cotas' ? 'Arquitetura' : DI_.NOMES[S.camada]) + ': ' + (l.length - faltam(l)) + ' de ' + l.length,
    (S.desf && S.desf.apto === S.apto ? `<button class="btn ghost" data-desf>Desfazer: ${esc(S.desf.txt)}</button>` : '')
    + coms.map((k, i) => { const its = l.filter(c => c.com === k), n = faltam(its), ni = faltam(its.filter(c => c.proj != null)); return `<section><div class="tf-com"><b>${esc(its[0].comodo)}</b><span>${its.length - n} de ${its.length}</span>${ed && ni ? igual(i, ni) : ''}</div>`
      + its.map(c => { const r = S.rasc[kRasc(c)], dif = c.real != null && c.proj != null && Math.abs(c.real - c.proj) >= 0.5; return `<button class="clin ${c.real == null ? '' : dif ? 'dif' : 'ok'}" data-ir="${c.id}" aria-pressed="${c.id === S.cotaSel}"><span>${c.n}. ${esc(nomeItem(c))}${fts[l.indexOf(c)] ? ', com foto' : ''}${NV.n && (NV.pend.itens[S.apto] || {})[c.k] ? '<i>só neste aparelho</i>' : ''}${r ? `<i>digitado ${esc(r)}, falta o OK</i>` : ''}</span><b>${c.real == null ? 'falta' : CT_.fmt(c.real)}</b><small>${c.proj == null ? 'sem altura no projeto' : 'projeto ' + c.proj}</small></button>${ed && c === at && par.length > 1 ? `<div class="tf-com"><b>Só esta parede</b>${igual('par', par.length)}</div>` : ''}`; }).join('') + '</section>'; }).join(''));
  d.querySelectorAll('[data-ir]').forEach(b => b.onclick = () => { d.close(); largar(); irPara(b.dataset.ir); }); const s = d.querySelector('[aria-pressed=true]'); if (s) s.scrollIntoView({ block: 'center' });
  d.querySelectorAll('[data-ig]').forEach(b => b.onclick = () => { const p = b.dataset.ig === 'par', its = p ? par : l.filter(c => c.com === coms[+b.dataset.ig] && c.real == null && c.proj != null), onde = (p ? 'uma parede, ' : '') + its[0].comodo;
    if (!confirm('Gravar ' + (its.length > 1 ? its.length + ' itens' : '1 item') + ' com a medida do projeto (' + onde + ')?\n\nSó use se conferiu na obra. O que já foi medido não muda.')) return; d.close(); gravarMedidas(its.map(c => [c, c.proj]), onde); });
  const x = d.querySelector('[data-desf]'); if (x) x.onclick = () => { d.close(); desfazerMedida(); }; }
function menuMedir(f, pav, pavs, doPav) { const bt = (a, v, t, s, on) => `<button class="opt" data-${a}="${v}" aria-pressed="${on}">${t}${s ? `<small>${s}</small>` : ''}</button>`;
  const falta1 = id => { const g = S.tipo.finais.find(g => id === pav + g.final), [n, t] = semMedida(id, g, 'cotas'), o = discDe(g).map(k => semMedida(id, g, k)), a = n + o.reduce((s, q) => s + q[0], 0), b = t + o.reduce((s, q) => s + q[1], 0); return b ? (b - a) + ' de ' + b : ''; };
  const telas = [...document.querySelectorAll('[data-aba]')].filter(b => !b.hidden && b.dataset.aba !== 'campo');
  const d = folhaMedir('Onde medir', `<div class="fld"><span class="l">Pavimento</span><div class="tf-g">${pavs.map(v => bt('pv', v, v + 'º', '', v === pav)).join('')}</div></div>
    <div class="fld"><span class="l">Apartamento (medidos)</span><div class="tf-g">${doPav.map(id => bt('ap', id, id, falta1(id), id === S.apto)).join('')}</div></div>
    <div class="fld"><span class="l">Outras telas</span><div class="tf-g">${telas.map(b => bt('tela', b.dataset.aba, esc(b.textContent.trim()), '', false)).join('')}<a class="opt" href="index.html">Início</a></div></div>`);
  const ir = a => { d.close(); largar(); S.apto = a; S.cotaSel = null; S.view = null; S.comAnt = null; telaCampo(); };
  d.querySelectorAll('[data-pv]').forEach(b => b.onclick = () => { const a = b.dataset.pv + f.final; ir(S.tipo.finais.some(g => aptosDe(g).includes(a)) ? a : b.dataset.pv + S.tipo.finais.find(g => g.pavs.includes(+b.dataset.pv)).final); });
  d.querySelectorAll('[data-ap]').forEach(b => b.onclick = () => ir(b.dataset.ap));
  d.querySelectorAll('[data-tela]').forEach(b => b.onclick = () => { d.close(); largar(); document.querySelector(`[data-aba="${b.dataset.tela}"]`).click(); }); }

// o item da vez na planta: laranja forte com o valor de projeto do lado
function destacar(c, r) { const ct = itemMedir(); if (!ct) return; const cor = tok('--sel'), fundo = tok('--plan-bg'), traco = (l, k) => { c.lineWidth = l; c.strokeStyle = k; c.stroke(); }; let x, y, dx = 0, dy = -1; c.save(); c.lineCap = 'round';
  if (ct.cota) { const { p1, p2 } = CT_.linha(ct.cota), A = [SX(p1[0]), SY(p1[1])], Z = [SX(p2[0]), SY(p2[1])], L = Math.hypot(Z[0] - A[0], Z[1] - A[1]) || 1;
    c.beginPath(); for (const [q, w] of [[ct.cota.a, A], [ct.cota.b, Z]]) { c.moveTo(SX(q[0]), SY(q[1])); c.lineTo(...w); } traco(2, cor); c.beginPath(); c.moveTo(...A); c.lineTo(...Z); traco(10, fundo); traco(5, cor);
    c.fillStyle = cor; for (const q of [A, Z]) { c.beginPath(); c.arc(q[0], q[1], 7, 0, 7); c.fill(); traco(2, fundo); }
    x = (A[0] + Z[0]) / 2; y = (A[1] + Z[1]) / 2; dx = -(Z[1] - A[1]) / L; dy = (Z[0] - A[0]) / L; if (dy > 0.01 || (Math.abs(dy) <= 0.01 && dx < 0)) { dx = -dx; dy = -dy; } }
  else { const p = ct.ponto, d = p.dir || [0, 1]; DI_.desenharPontos(telaDisc(c), SX, SY, [p], null, AP_, Math.max(1.6, Math.min(6, S.view.s * 0.05)), () => 0.01, COR_DISC[S.camada], p.id);
    x = SX(p.x) + d[0] * 11; y = SY(p.y) - d[1] * 11; c.beginPath(); if (!emVolta(c, p)) c.arc(x, y, 24, 0, 7); traco(8, fundo); traco(4, cor); dx = d[0]; dy = -d[1]; }
  c.font = '700 18px ' + tok('--f-mono'); const t = String(ct.proj ?? '?'), w = c.measureText(t).width + 16, h = 28, af = (ct.cota ? 10 : 30) + Math.abs(dx) * w / 2 + Math.abs(dy) * h / 2;
  const cx = Math.max(w / 2 + 4, Math.min(r.width - w / 2 - 4, x + dx * af)), cy = Math.max(h / 2 + 4, Math.min(r.height - h / 2 - 4, y + dy * af));
  c.fillStyle = cor; c.beginPath(); c.rect(cx - w / 2, cy - h / 2, w, h); c.fill(); traco(2, fundo); c.fillStyle = fundo; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, cx, cy + 1); c.restore(); }

/* fotos da parede aberta: uma linha por foto no banco (ab2f/<id>, mesmas permissões das medições) e a imagem reduzida na pasta de
   arquivos do as-built. Tirada sem sinal, a imagem fica no aparelho ('foto|<id>', com so: 1) e sobe com as medições. */
const SEMB = new Set(), URLF = new Map(), POE = document.createElement('input'); Object.assign(POE, { type: 'file', accept: 'image/*', hidden: true }); POE.setAttribute('capture', 'environment'); document.body.append(POE);
function fotosAqui() { return NV.n ? Object.keys(S.fotos || {}).filter(id => S.fotos[id].so && !SEMB.has(id)) : []; }
// as do item; e, sem "so", também as da mesma parede (qualquer disciplina: a parede aberta mostra todas)
function fotosDe(ct, so) { return Object.keys(S.fotos).filter(id => { const m = S.fotos[id]; return m.apto === S.apto && (m.item === ct.id || (!so && ct.par && CA_.mesmaParede(m.par, ct.par) && (m.comodo === ct.comodo || (filaDe(m.cam).find(c => c.id === m.item) || {}).comodo === ct.comodo))); }).sort((a, b) => S.fotos[a].em < S.fotos[b].em ? 1 : -1); }
async function urlFoto(id) { if (URLF.has(id)) return URLF.get(id); const m = S.fotos[id], b = await DB.ler('foto|' + id); const u = b ? URL.createObjectURL(new Blob([b], { type: 'image/jpeg' })) : m.asset && NV.n ? await NV.n.blobUrl(m.asset) : ''; if (u) URLF.set(id, u); return u; }
function fotosHtml(ct) { const l = ct.id ? fotosDe(ct) : []; return l.length ? `<button type="button" class="tfoto" data-fotos aria-label="Ver ${l.length} foto${l.length > 1 ? 's' : ''} desta parede"><img alt="" data-foto="${l[0]}"><span>${l.length}</span></button>` : ''; }
function ligarFotos(el, ct) { porFotos(el); const b = el.querySelector('[data-fotos]'); if (b) b.onclick = () => verFotos(ct); }
function porFotos(el) { el.querySelectorAll('[data-foto]').forEach(i => urlFoto(i.dataset.foto).then(u => { if (u) i.src = u; else throw 0; }).catch(() => { i.replaceWith(Object.assign(document.createElement('em'), { textContent: 'Foto só com internet' })); })); }
function tirarFoto(ct) { const m = { apto: S.apto, cam: S.camada, item: ct.id, comodo: ct.comodo || '', par: ct.par || null }; POE.value = ''; POE.onchange = () => { if (POE.files[0]) guardarFoto(POE.files[0], m); }; POE.click(); }
async function guardarFoto(arq, m) { toast('Guardando a foto…', 20000);
  try { const cv = await reduzirImg(arq, 1600), b = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.75)); cv.width = cv.height = 0; if (!b) throw new Error('imagem');
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 7); await DB.gravar('foto|' + id, await b.arrayBuffer()); S.fotos[id] = Object.assign(m, { em: new Date().toISOString(), por: quem(), so: 1 }); await DB.gravar('fotos', S.fotos);
    toast('Foto guardada: ' + (m.comodo || 'apto ' + m.apto)); if (S.aba === 'campo') painelCota(); if (NV.n) { sinc('salvando…'); clearTimeout(NV.t); NV.t = setTimeout(subir, 1200); } }
  catch (e) { console.warn(e); toast('Não foi possível guardar a foto. Tire outra.', 7000); } }
async function subirFotos() { for (const id of fotosAqui()) { const m = S.fotos[id], n = NV.n; if (Object.keys(NV.pend.unis).length) return;   // medida nova passa na frente das fotos
    if (!m.asset) { const b = await DB.ler('foto|' + id); if (!b) { SEMB.add(id); toast('Uma foto deste aparelho não pôde ser lida e não subiu.'); continue; } m.asset = (await n.assets.upload(new File([b], id + '.jpg', { type: 'image/jpeg' }))).id; await DB.gravar('fotos', S.fotos); }
    const r = Object.assign({}, m, { atualizado: new Date().toISOString() }); delete r.so; await n.db.doc('ab2f/' + id).set(r); await urlFoto(id).catch(() => {}); S.fotos[id] = r; await DB.gravar('fotos', S.fotos); DB.gravar('foto|' + id); estadoMedir(); } }
function receberFotos(docs) { const o = {}; for (const [id, m] of Object.entries(S.fotos)) if (m.so) o[id] = m; for (const d of docs) if (!o[d.id]) o[d.id] = d.data(); const s = x => JSON.stringify(Object.keys(x).sort()); if (s(o) === s(S.fotos)) return false; S.fotos = o; DB.gravar('fotos', o); return true; }
function verFotos(ct) { const l = fotosDe(ct), d = folhaMedir('Fotos: ' + esc(ct.comodo || S.fotos[l[0]].comodo || 'apto ' + S.apto), l.map(id => { const m = S.fotos[id]; return `<figure><img data-foto="${id}" alt="Foto da parede"><figcaption><span>${esc(nomeDe(m.por) || 'Sem nome')}, ${dataHora(m.em).replace(', ', ' ')}${m.so ? ', só neste aparelho' : ''}</span>${podeEditar() ? `<button class="lnk perigo" data-apf="${id}">Apagar</button>` : ''}</figcaption></figure>`; }).join('')); porFotos(d);
  d.querySelectorAll('[data-apf]').forEach(b => b.onclick = async () => { const id = b.dataset.apf, m = S.fotos[id]; if (!confirm('Apagar esta foto?')) return;
    try { if (!m.so) await NV.n.db.doc('ab2f/' + id).delete(); if (m.asset) NV.n.assets.delete(m.asset).catch(() => {}); } catch (e) { return toast('Sem conexão: a foto só pode ser apagada com internet.'); }
    delete S.fotos[id]; await DB.gravar('fotos', S.fotos); DB.gravar('foto|' + id); d.close(); painelCota(); }); }

// teclado do aparelho aberto (posição e altura do ponto novo): a tela ocupa só o que sobrou, sem pular; girou o aparelho: o item continua no meio
{ const ve = window.visualViewport, st = document.documentElement.style, aj = () => { const kb = ve && innerHeight - ve.height > 120 && ve.scale < 1.05; st.setProperty('--vh', kb ? ve.height + 'px' : ''); st.setProperty('--vt', kb ? ve.offsetTop + 'px' : '');
    const ae = document.activeElement; if (S.aba !== 'campo' || !toque() || !$('cv')) return; if (kb && ae) (ae.closest('.desl') || ae).scrollIntoView({ block: 'nearest' }); if (S.cotaSel && !S.tudo && !S.addPt) { const v = finalSel() && itensCampo(finalSel(), uniSel()).find(c => c.id === S.cotaSel); if (v) { irParaVista(v); return desenhar(); } } S.view = S.tudo ? null : S.view; desenhar(); };
  addEventListener('resize', aj); if (ve) { ve.addEventListener('resize', aj); ve.addEventListener('scroll', aj); } }

/* ======================= prancha ======================= */
const hoje = quando => { const d = quando ? new Date(quando) : new Date(); return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear(); };
// apartamento da prancha: o escolhido; sem escolha, o primeiro do final; '' = o tipo
// prancha: sempre de um apartamento (pavimento + final); o final escolhido acompanha o apartamento
const pavsTipo = () => [...new Set(S.tipo.finais.flatMap(f => f.pavs))].sort((a, b) => a - b);
const aptoPr = f => aptosDe(f).includes(S.pr.apto) ? S.pr.apto : aptosDe(f)[0] || '';
const conteudoPr = dk => dk ? 'Planta baixa ' + (ADJ_DISC[discDa(dk)] || [DI_.NOMES[dk] || dk])[0] + (sisDe(dk) ? ': ' + sisDe(dk)[0].toLowerCase() : '') : 'Planta baixa arquitetônica';
const siglaDisc = dk => dk ? (ADJ_DISC[discDa(dk)] || [, , dk.slice(0, 3).toUpperCase()])[2] : 'ARQ', nomeDisc = dk => dk ? (DI_.NOMES[discDa(dk)] || dk) + (sisDe(dk) ? ' (' + sisDe(dk)[0].toLowerCase() + ')' : '') : 'Arquitetura';
// a hidráulica sai em duas folhas (água; esgoto), cada uma com o seu número; na folha avulsa dá para tirar tudo junto ('hidraulica')
const SIS_HID = { agua: ['Água fria e quente', 'AGUA', /^agua/], esgoto: ['Esgoto, ventilação e drenos', 'ESG', /^(esgoto|gordura|ventilacao|dreno)$/] };
const discDa = dk => dk.split(':')[0], sisDe = dk => SIS_HID[dk.split(':')[1]], doSis = (dk, v) => !sisDe(dk) || sisDe(dk)[2].test(DI_.sistema(v) || 'agua');
// a cota de tubo é da folha do tubo mais perto do primeiro ponto dela
const cotaNaFolha = (f, dk, c) => { if (!sisDe(dk)) return true; let m = null, md = 1e9; for (const t of DI_.tubosDe(f, discDa(dk))) for (let i = 1; i < t.pts.length; i++) { const d = ED_.distSeg(c.a, t.pts[i - 1], t.pts[i]); if (d < md) { md = d; m = t; } } return doSis(dk, m || {}); };
const temSis = (f, dk) => DI_.pontosDisc(S.tipo, 'hidraulica').some(p => p.final === f.final && doSis(dk, p)) || DI_.tubosDe(f, 'hidraulica').some(t => t.pts.length > 1 && doSis(dk, t));
// as folhas de um apartamento: a arquitetura e as disciplinas que ele tem
const folhasDe = f => ['', ...discDe(f).flatMap(k => { const l = k === 'hidraulica' ? Object.keys(SIS_HID).map(v => k + ':' + v).filter(dk => temSis(f, dk)) : []; return l.length ? l : [k]; })];
const contaFolha = (f, dk) => { const l = folhasDe(f), i = l.indexOf(dk); return i >= 0 ? (i + 1) + '/' + l.length : (l.findIndex(k => discDa(k) === dk) + 1) + '/' + (l.length - l.filter(k => discDa(k) === dk).length + 1); };   // hidráulica inteira: conta como uma
// número do desenho (401-ARQ-01) e revisões "número|data|descrição", uma por linha: do apartamento e da folha, no modelo da obra
const desPr = (f, ap, dk) => (ap || f.final) + '-' + siglaDisc(dk) + (dk === 'hidraulica' ? '-00' : dk === 'hidraulica:esgoto' ? '-02' : ''), numPadrao = d => /-0\d$/.test(d) ? d : d + '-01', numeroPr = d => S.modelo['num_' + d] || numPadrao(d);
const revsPr = (d, data) => { const r = (S.modelo['rev_' + d] || '').split('\n').filter(Boolean).map(l => l.split('|')), n = S.modelo.revisao || 'R00'; return r.length ? r : [[n, data, n === 'R00' ? 'Emissão inicial' : '']]; };
// data da folha: a da medida mais recente do apartamento nessa disciplina; '' = ainda sem medida
const dataMedida = (f, ap, dk) => { const u = S.unis[ap]; if (!u) return ''; const ks = itensCampo(f, u, dk || 'cotas').filter(x => x.real != null || x.ponto && (x.ponto.movido || x.ponto.novo)).flatMap(x => [x.k, 'e|' + discDa(dk) + '|' + x.id]), ds = ks.map(k => ((u.reg || {})[k] || [])[0]).filter(Boolean).sort(); return ds.pop() || (ks.length ? u.em || '' : ''); };
const ADJ_DISC = { eletrica: ['elétrica', 'ELÉTRICA', 'ELE'], gas: ['de gás', 'DE GÁS', 'GAS'], hidraulica: ['hidráulica', 'HIDRÁULICA', 'HID'], clima: ['de climatização', 'DE CLIMATIZAÇÃO', 'CLI'] };
const discPr = () => discDe(finalSel()).includes(S.pr.disc) ? S.pr.disc : '';   // '' = arquitetura
const folhaPr = () => { const k = discPr(); if (k !== 'hidraulica' || S.pr.sis === 'todos') return k; const l = folhasDe(finalSel()), q = k + ':' + (S.pr.sis || 'agua'); return l.includes(q) ? q : l.find(v => discDa(v) === k); };
// folha, orientação e notas ficam no modelo da obra: as mesmas para todos e na próxima vez que abrir. A escala não: cada apartamento tem a sua
const PR_PADRAO = { cotas: 'completa', formato: 'a3', orient: 'auto', notas: 'Medidas em centímetros.', norte: '90' /* nesta obra o norte é o lado do final 12 (direita da planta) */ }, cfgPr = k => S.modelo[k] ?? PR_PADRAO[k];
const doSelo = () => { const m = S.modelo; return { empresa: m.empresa, empreendimento: m.empreendimento, endereco: m.endereco, proprietario: m.proprietario, responsavel: m.responsavel, registro: m.registro, art: m.art, assinatura: m.assinatura, logoEmpresa: m.logoEmpresa, logoEmpreendimento: m.logoEmpreendimento }; };
const itensFolha = (f, ap, uni, dk) => { const k0 = discDa(dk); return { pts: (ap ? pontosDe(k0, f, uni) : DI_.pontosDisc(S.tipo, k0).filter(q => DI_.doFinal(q, f.final))).filter(q => doSis(dk, q)), tubos: DI_.tubosDe(f, k0).filter(t => t.pts.length > 1 && doSis(dk, t)) }; };
/* até onde vai o desenho de uma folha: b é a planta. Na arquitetura, a cota puxada para fora do contorno também conta (senão cai em cima do selo).
   Nas instalações, a condensadora na laje técnica e o medidor no armário do corredor (a máquina com a medida dela; o símbolo com 25 cm de folga) e os tubos */
function caixaFolha(f, ap, uni, dk, cs, b) { const it = dk && itensFolha(f, ap, uni, dk), xy = !dk ? cs.flatMap(c => { const l = CT_.linha(c); return [l.p1, l.p2]; }).flatMap(v => [[v[0] - 0.05, v[1] - 0.05], [v[0] + 0.05, v[1] + 0.05]])
    : it.pts.flatMap(q => /^(evapora|condensa)dora$/.test(q.k) ? DI_.maquina(q).q : [[q.x - 0.25, q.y - 0.25], [q.x + 0.25, q.y + 0.25]]).concat(it.tubos.flatMap(t => t.pts));
  return [Math.min(b[0], ...xy.map(v => v[0])), Math.min(b[1], ...xy.map(v => v[1])), Math.max(b[2], ...xy.map(v => v[0])), Math.max(b[3], ...xy.map(v => v[1]))]; }
function paramsPrancha(f = finalSel(), ap = aptoPr(f), dk = folhaPr()) {
  const p = S.pr, uni = ap ? S.unis[ap] || { medidas: {} } : null, cs = cotasQueSaem(f, uni, ap), des = desPr(f, ap, dk), med = dataMedida(f, ap, dk), data = hoje(med), revs = revsPr(des, data);
  const notas = cfgPr('notas').split('\n').map(s => s.trim()).filter(Boolean);
  const pav = ap ? ap.slice(0, -f.final.length) : '';
  const rec0 = recorte(f, pav); let rec = Object.assign({}, rec0, { bb: caixaFolha(f, ap, uni, dk, cs, rec0.bb) }), camada = { obstaculos: (X, Y, k, paredes) => ({ tubos: false, numeros: CT_.lugaresNum(X, Y, cs, uni, paredes), segs: cs.flatMap(c => { const { p1, p2 } = CT_.linha(c); return [[p1, p2], [c.a, p1], [c.b, p2]].filter(([a, b]) => ED_.dist(a, b) > 0.01).map(([a, b]) => [X(a[0]), Y(a[1]), X(b[0]), Y(b[1])]); }) }),   // o nome do cômodo desvia das linhas de cota
    desenhar: (pdf, X, Y, k, m) => CT_.desenharPdf(pdf, X, Y, cs, uni, PR.PT, m) };
  // orientação automática: uma só para todas as folhas do apartamento
  const orAuto = () => PR.orientar(cfgPr('formato'), [...new Set([...folhasDe(f), dk || ''])].map(d => { const b = caixaFolha(f, ap, uni, d, cs, rec0.bb); return [b[2] - b[0], b[3] - b[1], !!d]; }));
  const ori = () => cfgPr('orient') === 'auto' ? orAuto() : cfgPr('orient');
  if (dk) { const k0 = discDa(dk), { pts, tubos } = itensFolha(f, ap, uni, dk), parS = rec.linhas.filter(l => l.cat === 'parede' || l.cat === 'pilar').flatMap(l => l.segs || []);
    const tamS = k => Math.max(dk === 'gas' ? 1 : 0.55, Math.min(1.1, k / 22)), linhas = DI_.legendaTubos(tubos, pts), folhaOri = ori();
    if (dk === 'gas' && tubos.length) { if (tesGas(f).length) linhas.push({ nome: 'Conexão em T', desenho: (d, a, b) => desenharT(d, a + 4, b - 0.6, [[1, 0], [-1, 0], [0, -1]], 0.75) }); if (joelhos(f).length) linhas.push({ nome: 'Joelho (o tubo sobe na parede)', desenho: (d, a, b) => desenharJoelho(d, a + 4, b, 0.9) }); }
    const fora = foraDe(f, tubos); if (fora.length) linhas.push({ nome: 'O tubo segue para fora do apartamento', desenho: (d, a, b) => { d.setDrawColor(...DI_.corTubo(fora[0][4])); d.setLineWidth(0.5); d.line(a, b, a + 6, b); DI_.desenharQuebra(d, a + 6, b, 1, 0, DI_.corTubo(fora[0][4]), 0.9); } });
    const obstaculos = (X, Y, k) => ({ segs: segsTubos(tubos).map(q => [X(q[0]), Y(q[1]), X(q[2]), Y(q[3])]), caixas: DI_.filas(X, Y, pts, AP_, tamS(k)) });   // tubos e símbolos na folha: o nome do cômodo desvia deles
    camada = { opacidadeBase: 0.4, obstaculos, desenhar: (pdf, X, Y, k, m) => { const cam = desenharTubosPdf(pdf, X, Y, f, tubos), evitar = [...cam.values()].flatMap(v => v.q.slice(1).map((q, i) => [...v.q[i], ...q])).concat(parS), F = PR.folha(cfgPr('formato'), folhaOri), leg = F.area[0] + F.area[2] - 60; CT_.desenharPdf(pdf, X, Y, cotasDisc(f, k0).filter(c => cotaNaFolha(f, dk, c)), uni, PR.PT, m); DI_.desenharPontos(pdf, X, Y, DI_.ateOTubo(pts, segsTubos(tubos)), uni, AP_, tamS(k), PR.PT, null, null, evitar, [[leg, 0, leg + 99, 999]].concat(((m && m.caixas) || []).map(q => { const a = Math.abs(q.u[0]) * q.hw + Math.abs(q.u[1]) * q.hh, b = Math.abs(q.u[1]) * q.hw + Math.abs(q.u[0]) * q.hh; return [q.c[0] - a, q.c[1] - b, q.c[0] + a, q.c[1] + b]; }))); }, legenda: (pdf, x, y, w, h, k) => DI_.desenharLegenda(pdf, x, y, w, pts, AP_, PR.PT, '', h, linhas, k && tamS(k)) }; }
  return Object.assign({ formato: cfgPr('formato'), orient: ori(), escala: +p.escala || 0, recorte: rec, vis: S.tipo.vis, chave: chaveDe(f.final, pav),
    mesmoComodo: (a, b) => { const R = raster(), l = q => { const c = R.cel(...q); return c < 0 ? -1 : R.lab[c]; }; return l(a) === l(b); },
    notas, revisoes: revs, norte: cfgPr('norte'),
    d: { ...doSelo(), conteudo: conteudoPr(dk), unidade: ap || faixa(f), pavimentos: ap ? ap.slice(0, -f.final.length) + 'º' : pavsTexto(f), rotuloData: med ? 'Data da medição' : 'Data', data,
      revisao: revs[revs.length - 1][0], numero: numeroPr(des), folha: contaFolha(f, dk) } }, camada);
}
function telaPrancha() {
  const C = $('corpo'); if (!S.tipo || !S.tipo.finais.length) { C.innerHTML = `<div class="card"><p class="muted">Carregue a planta na aba Base primeiro.</p></div>`; return; }
  if (!finalSel()) S.sel = S.tipo.finais[0].final; const p = S.pr;
  const sel = (id, v, ops) => `<select id="${id}">${ops.map(o => `<option value="${o[0]}" ${String(v) === String(o[0]) ? 'selected' : ''}>${o[1]}</option>`).join('')}</select>`;
  const pavs = pavsTipo(); if (!pavs.includes(+p.pav)) p.pav = pavs[0];
  const doPav = S.tipo.finais.filter(f => f.pavs.includes(+p.pav)).map(f => [p.pav + f.final, p.pav + f.final]);
  if (!doPav.some(o => o[0] === p.apto)) p.apto = (doPav[0] || [''])[0];
  const fa = S.tipo.finais.find(f => p.pav + f.final === p.apto); if (fa) S.sel = fa.final;
  const f0 = finalSel(), [falta, tot] = semMedida(p.apto, f0, folhaPr() || 'cotas'), des = desPr(f0, p.apto, folhaPr()), med = dataMedida(f0, p.apto, folhaPr()), revs = revsPr(des, hoje(med)), nPav = doPav.length;
  C.innerHTML = `<div class="lay"><aside class="card"><h2>Prancha</h2>
      <div class="topo"><div class="fld"><label for="pPav">Pavimento</label>${sel('pPav', p.pav, pavs.map(v => [v, v + 'º']))}</div>
        <div class="fld"><label for="pApt">Apartamento</label>${sel('pApt', p.apto, doPav)}</div></div>
      ${Object.keys(S.tipo.disc || {}).length ? `<div class="fld"><label for="pDis">Disciplina</label>${sel('pDis', discPr(), [['', 'Arquitetura']].concat(discDe(finalSel()).map(k => [k, DI_.NOMES[k]])))}</div>` : ''}
      ${discPr() === 'hidraulica' ? `<div class="fld"><label for="pSis">Sistemas na folha</label>${sel('pSis', p.sis === 'todos' ? 'todos' : folhaPr().split(':')[1] || '', folhasDe(f0).filter(sisDe).map(k => [k.split(':')[1], sisDe(k)[0]]).concat([['todos', 'Todos']]))}${cfgPr('formato') === 'a4' && p.sis === 'todos' ? '<p class="msg">Em A4 fica apertado com todos: tire uma folha da água e outra do esgoto.</p>' : ''}</div>` : ''}
      <details class="pmais"${S.prMais || !matchMedia('(max-width:860px)').matches ? ' open' : ''}><summary>Folha, escala, notas e revisões</summary>
      <div class="topo"><div class="fld"><label for="pFmt">Folha</label>${sel('pFmt', cfgPr('formato'), [['a4', 'A4'], ['a3', 'A3']])}</div>
        <div class="fld"><label for="pOri">Orientação</label>${sel('pOri', cfgPr('orient'), [['auto', 'Automática'], ['paisagem', 'Paisagem'], ['retrato', 'Retrato']])}</div></div>
      <div class="fld"><label for="pCot">Cotas</label>${sel('pCot', cfgPr('cotas'), [['completa', 'Completa: ambientes e shafts'], ['principais', 'Principais: só os ambientes']])}</div>
      <div class="fld"><label for="pEsc">Escala</label>${sel('pEsc', p.escala, [[0, 'A maior que cabe']].concat([20, 25, 30, 35, 40, 45, 50, 60, 75, 100, 125].map(e => [e, '1:' + e])))}</div>
      <div class="fld"><label for="pNot">Notas (uma por linha)</label><textarea id="pNot" rows="3">${esc(cfgPr('notas'))}</textarea></div>
      <div class="topo"><div class="fld"><label for="pNum">Número do desenho</label><input id="pNum" value="${esc(S.modelo['num_' + des] || '')}" placeholder="${esc(numPadrao(des))}"></div>
        <div class="fld"><label for="pNor">Norte (graus)</label><input id="pNor" inputmode="decimal" value="${esc(cfgPr('norte'))}" placeholder="vazio: não sai"></div></div>
      <div class="fld"><span class="l">Revisões desta folha</span>${revs.concat([['', '', '']]).map(r => `<div class="prev">${['Número', 'Data', 'Descrição'].map((n, i) => `<input data-rev="${i}" value="${esc(r[i] || '')}" placeholder="${n}" aria-label="${n} da revisão">`).join('')}</div>`).join('')}<small>A última linha preenchida é a revisão do selo. Linha apagada sai do quadro.</small></div></details>
      <p class="msg">${med ? 'Última medida desta folha: ' + hoje(med) + '.' : 'Nenhuma medida nesta folha ainda: a data do selo é a de hoje.'}</p>
      <p class="msg" id="pFalta">${falta ? `<b>${falta} de ${tot} itens sem medida.</b> Na folha eles saem com o valor do projeto${semValor(p.apto, f0, folhaPr() || 'cotas') ? MENOS : ''}.` : tot ? `Tudo medido (${pl(tot, 'item', 'itens')}).` : ''}</p>
      <div class="row"><button class="btn" id="pPdf">Baixar PDF</button><span class="msg" id="pMsg" role="status"></span></div>
      <div class="fld"><span class="l">Caderno (um PDF só)</span><div class="row"><button class="btn ghost" id="pCad">${esc(p.apto)}: ${pl(folhasDe(f0).length, 'folha', 'folhas')}</button><button class="btn ghost" id="pCadP">${esc(p.pav)}º pavimento: ${pl(nPav, 'apartamento', 'apartamentos')}</button></div></div>
</aside>
    <div class="card"><canvas class="folha" id="pCv" aria-label="Pré-visualização da prancha"></canvas></div></div>`;
  C.querySelector('.pmais').ontoggle = e => { S.prMais = e.target.open; };
  $('pPav').onchange = () => { const fin = p.apto.slice(String(p.pav).length); p.pav = +$('pPav').value; p.apto = p.pav + fin; telaPrancha(); };   // troca o andar, fica o mesmo final
  $('pApt').onchange = () => { p.apto = $('pApt').value; telaPrancha(); }; if ($('pDis')) $('pDis').onchange = () => { p.disc = $('pDis').value; telaPrancha(); };
  if ($('pSis')) $('pSis').onchange = () => { p.sis = $('pSis').value; telaPrancha(); };
  for (const [id, k, ev] of [['pFmt', 'formato', 'onchange'], ['pOri', 'orient', 'onchange'], ['pCot', 'cotas', 'onchange'], ['pNot', 'notas', 'oninput']]) $(id)[ev] = () => { S.modelo[k] = $(id).value; salvarModelo(k); if (id === 'pCot' || id === 'pFmt' && discPr() === 'hidraulica') telaPrancha(); else previa(); };
  $('pEsc').onchange = () => { p.escala = +$('pEsc').value; previa(); };
  $('pNum').oninput = () => { S.modelo['num_' + des] = $('pNum').value.trim(); salvarModelo('num_' + des); previa(); };
  $('pNor').oninput = () => { S.modelo.norte = $('pNor').value.trim().replace(',', '.'); salvarModelo('norte'); previa(); };
  C.querySelectorAll('[data-rev]').forEach(i => { i.oninput = () => { S.modelo['rev_' + des] = [...C.querySelectorAll('.prev')].map(l => [...l.children].map(e => e.value.replace(/[|\n]/g, ' ').trim())).filter(l => l.some(Boolean)).map(l => l.join('|')).join('\n'); salvarModelo('rev_' + des); previa(); };
    i.onchange = () => { if (C.querySelector('.prev:last-of-type input[data-rev="0"]').value) setTimeout(() => { if (!C.contains(document.activeElement) || !document.activeElement.dataset.rev) telaPrancha(); }, 0); }; });
  $('pPdf').onclick = () => baixarPdf([[f0, p.apto, folhaPr()]]);
  $('pCad').onclick = () => baixarPdf(folhasDe(f0).map(k => [f0, p.apto, k]), 'apto' + p.apto);
  $('pCadP').onclick = () => baixarPdf(S.tipo.finais.filter(f => f.pavs.includes(+p.pav)).flatMap(f => folhasDe(f).map(k => [f, p.pav + f.final, k])), 'pavimento' + p.pav);
  previa();
}
function previa() {
  const cv = $('pCv'); if (!cv || !finalSel()) return; const prm = paramsPrancha(), F = PR.folha(prm.formato, prm.orient), w = cv.clientWidth, s = w / F.W, dpr = window.devicePixelRatio || 1;
  cv.style.height = (F.H * s) + 'px'; cv.width = Math.round(w * dpr); cv.height = Math.round(F.H * s * dpr); const c = cv.getContext('2d'); c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.fillStyle = '#fff'; c.fillRect(0, 0, w, F.H * s);
  try { const r = PR.prancha(PR.telaPdf(c, s, () => previa()), prm); const m = $('pMsg'); if (m) { m.className = 'msg'; m.textContent = 'Escala 1:' + r.escala + (r.naoCabe ? ' (1:' + S.pr.escala + ' não cabe nesta folha)' : '') + (r.coube ? '' : '. As notas ou as revisões não couberam todas.') + (r.escala < 75 ? '' : '. Desenho pequeno, difícil de ler: ' + (cfgPr('formato') === 'a4' ? 'use a folha A3' + (cfgPr('orient') === 'auto' ? '' : ' ou a orientação Automática') : 'escolha “A maior que cabe” na escala') + '.') + (r.corta.length ? '. No selo, não coube inteiro: ' + listaPt(r.corta) + ' (aba Modelo).' : ''); } } catch (e) { console.error(e); }
}
function carregarJsPdf() { return window.jspdf ? Promise.resolve() : (window.AppObra && AppObra.lib ? AppObra.lib('jspdf') : new Promise((ok, er) => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'; s.onload = ok; s.onerror = er; document.head.appendChild(s); })); }
async function baixar(nome, blob) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); }
// folhas: [[final, apartamento, disciplina]]. Várias viram um PDF só (o caderno: "nome" entra no nome do arquivo)
async function baixarPdf(folhas, nome) {
  const m = $('pMsg'), fmt = cfgPr('formato'), faltas = folhas.map(([f, ap, dk]) => [ap || 'final ' + f.final, nomeDisc(dk), ...semMedida(ap, f, dk || 'cotas')]).filter(x => x[2]), so = !nome;
  // por apartamento no pavimento inteiro; por folha no resto
  const porApto = new Map(); for (const [ap, , falta, tot] of faltas) { const v = porApto.get(ap) || [0, 0]; porApto.set(ap, [v[0] + falta, v[1] + tot]); }
  const lista = porApto.size > 1 ? [...porApto].map(([ap, v]) => ap + ': faltam ' + v[0]) : faltas.map(x => x[1] + ': faltam ' + x[2] + ' de ' + x[3]);
  const branco = PA_.seloVazio(S.modelo), selo = branco.length ? 'O selo sai sem ' + listaPt(branco) + ' (preencha na aba Modelo).' : '';
  if (!faltas.length && selo && !confirm(selo + '\n\nBaixar assim mesmo?')) return;
  if (faltas.length && !confirm((selo ? selo + '\n\n' : '') + (so ? faltas[0][2] + ' de ' + faltas[0][3] + ' itens sem medida no ' + faltas[0][0] + ' (' + faltas[0][1] + ').' : 'Itens sem medida' + (porApto.size > 1 ? ' em ' + porApto.size + ' apartamentos' : ' no ' + faltas[0][0]) + ':\n' + lista.join('\n')) + '\n\nNa folha, o que falta sai com o valor do projeto' + (folhas.some(([f, ap, dk]) => semValor(ap, f, dk || 'cotas')) ? MENOS : '') + ', sem nada que avise. Baixar assim mesmo?')) return;
  const bts = ['pPdf', 'pCad', 'pCadP'].map(k => $(k)); bts.forEach(b => b.disabled = true); m.className = 'msg'; m.textContent = 'Gerando…';
  try { await carregarJsPdf(); const or = q => q.orient === 'retrato' ? 'portrait' : 'landscape'; let pdf = null, r = null;
    for (const [i, [f, ap, dk]] of folhas.entries()) { const prm = paramsPrancha(f, ap, dk); if (i) { pdf.addPage(fmt, or(prm)); m.textContent = 'Gerando ' + (i + 1) + ' de ' + folhas.length + '…'; await new Promise(ok => setTimeout(ok)); }
      if (!i) (pdf = PR.centrarGirado(new window.jspdf.jsPDF({ orientation: or(prm), unit: 'mm', format: fmt, compress: true }))).setProperties({ title: so ? prm.d.conteudo + ' ' + prm.d.numero : 'As built ' + nome, creator: 'As-built' }); r = PR.prancha(pdf, prm); }
    const [f, ap, dk] = folhas[0]; await baixar('AsBuilt_' + (so ? siglaDisc(dk) + (sisDe(dk) ? '_' + sisDe(dk)[1] : '') + '_' + (ap ? 'apto' + ap : 'final' + f.final) : 'caderno_' + nome) + '_' + fmt.toUpperCase() + '.pdf', pdf.output('blob')); m.textContent = so ? 'PDF baixado (escala 1:' + r.escala + ').' : 'Caderno baixado: ' + folhas.length + ' folhas.'; }
  catch (e) { console.error(e); m.className = 'msg err'; m.textContent = 'Não foi possível gerar: ' + (e.message || e); }
  bts.forEach(b => b.disabled = false);
}

/* ======================= modelo de exportação ======================= */
// a imagem do arquivo num canvas de até "lado" pixels, com fundo branco se pedido
async function reduzirImg(arq, lado, branco) { const u = URL.createObjectURL(arq), im = new Image(); await new Promise((ok, er) => { im.onload = ok; im.onerror = er; im.src = u; });
  const k = Math.min(1, lado / Math.max(im.naturalWidth, im.naturalHeight)), cv = document.createElement('canvas'); cv.width = Math.round(im.naturalWidth * k); cv.height = Math.round(im.naturalHeight * k);
  const c = cv.getContext('2d'); if (branco) { c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); } c.drawImage(im, 0, 0, cv.width, cv.height); URL.revokeObjectURL(u); return cv; }
// só a tinta da assinatura: o papel (desenho na tela, imagem ou foto) fica transparente e a sobra em volta sai. null: não há traço
function soTinta(cv) {
  const c = cv.getContext('2d'), W = cv.width, im = c.getImageData(0, 0, W, cv.height), d = im.data, luz = i => (d[i] * 3 + d[i + 1] * 6 + d[i + 2]) / 10 | 0, n = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) n[luz(i)]++;
  let papel = 255; for (let t = n[255]; papel > 60 && t < d.length / 16;) t += n[--papel];   // o tom do papel: o do quarto mais claro da imagem
  let x0 = W, y0 = cv.height, x1 = -1, y1 = -1;
  for (let i = 0; i < d.length; i += 4) { const a = Math.max(0, Math.min(1, (papel * 0.8 - luz(i)) / (papel * 0.3))); d[i + 3] = a * 255; if (a < 0.3) continue;
    const x = i / 4 % W, y = i / 4 / W | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (x1 < 0) return null; const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1; o.getContext('2d').putImageData(im, -x0, -y0); return o.toDataURL('image/png');
}
// assinar com o dedo, a caneta do tablet ou o mouse
function assinar() {
  const dl = document.createElement('dialog'); dl.className = 'dlg larga'; dl.innerHTML = `<form method="dialog"><h3>Assinar na tela</h3><p class="muted">Com o dedo, a caneta do tablet ou o mouse.</p>
    <canvas class="quadro" width="1200" height="480" aria-label="Quadro para assinar"></canvas><p class="msg err" role="alert"></p>
    <div class="row" style="justify-content:flex-end"><button class="opt" type="button">Limpar</button><button class="opt" value="">Cancelar</button><button class="btn" value="ok">Usar assinatura</button></div></form>`;
  document.body.appendChild(dl); const cv = dl.querySelector('canvas'), c = cv.getContext('2d', { willReadFrequently: true }), msg = dl.querySelector('.msg'); let id = null, de = null, png = null;
  const limpar = () => { c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); msg.textContent = ''; }, pt = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
  const risca = e => { const p = pt(e); c.beginPath(); c.moveTo(...(de || p)); c.lineTo(...p); c.stroke(); de = p; };
  limpar(); c.strokeStyle = '#111'; c.lineWidth = 8; c.lineCap = c.lineJoin = 'round'; dl.querySelector('[type=button]').onclick = limpar;
  // um ponteiro por vez: a palma da mão encostada não risca
  cv.onpointerdown = e => { if (id != null) return; e.preventDefault(); id = e.pointerId; cv.setPointerCapture(id); de = null; msg.textContent = ''; risca(e); };
  cv.onpointermove = e => { if (e.pointerId === id) for (const q of (e.getCoalescedEvents ? e.getCoalescedEvents() : []).concat(e)) risca(q); };
  cv.onpointerup = cv.onpointercancel = e => { if (e.pointerId === id) id = null; };
  dl.querySelector('form').onsubmit = e => { if (!e.submitter || e.submitter.value !== 'ok') return; png = soTinta(cv); if (!png) { e.preventDefault(); msg.textContent = 'Assine no quadro primeiro.'; } };
  dl.onclose = async () => { dl.remove(); if (!png) return; S.modelo.assinatura = png; await salvarModelo('assinatura'); telaModelo(); };
  dl.showModal();
}
function telaModelo() {
  const C = $('corpo'), m = S.modelo, campo = (k, rot, dica) => `<div class="fld"><label for="m_${k}">${rot}</label><input id="m_${k}" data-m="${k}" value="${esc(m[k] || '')}" placeholder="${esc(dica || '')}"></div>`;
  const logo = (k, rot, mais = '') => `<div class="fld"><span class="l">${rot}</span><div class="logo">${m[k] ? `<img src="${m[k]}" alt="${esc(rot)}"><button class="lnk" data-tira="${k}">Tirar</button>` : `${mais ? '<span class="muted">Nenhuma</span>' : ''}`}${mais}<label class="btn ghost sobre">Escolher imagem<input type="file" accept="image/png,image/jpeg,image/webp" data-logo="${k}" aria-label="${esc(rot)}: escolher imagem"></label></div></div>`;
  C.innerHTML = `<div class="lay mod"><aside class="card"><h2>Obra</h2>
      ${campo('empreendimento', 'Empreendimento', 'Edifício Residencial …')}${campo('endereco', 'Endereço', 'Av. …, nº …')}<div class="topo">${campo('empresa', 'Empresa', 'Construtora …')}${campo('proprietario', 'Proprietário', '')}</div>
      <h2>Responsável técnico</h2>
      ${campo('responsavel', 'Nome', '')}<div class="topo">${campo('registro', 'Registro profissional', 'CREA ou CAU')}${campo('art', 'Número da ART ou RRT', '')}</div>
      ${logo('assinatura', 'Assinatura (sai em todas as pranchas)', '<button class="btn ghost" id="mAss">Assinar na tela</button>')}
      <h2>Revisão e logotipos</h2>
      <div class="tres">${campo('revisao', 'Revisão inicial', 'R00')}${logo('logoEmpresa', 'Empresa (à esquerda)')}${logo('logoEmpreendimento', 'Empreendimento (à direita)')}</div>
</aside>
    <div class="card"><h2>Como sai o selo</h2><canvas class="folha" id="mCv" aria-label="Pré-visualização do selo"></canvas><p class="msg err" id="mCabe" role="status"></p></div></div>`;
  const prev = () => { const cv = $('mCv'), w = cv.clientWidth, s = w / 180, dpr = window.devicePixelRatio || 1, c = cv.getContext('2d');
    let d = null; try { if (S.tipo && S.tipo.finais.length) { if (!pavsTipo().includes(+S.pr.pav)) S.pr.pav = pavsTipo()[0]; if (!finalSel()) S.sel = S.tipo.finais[0].final; const f = finalSel(); if (!aptosDe(f).includes(S.pr.apto)) S.pr.apto = aptosDe(f)[0]; d = paramsPrancha().d; } } catch (e) { console.error(e); }
    // o mesmo selo da prancha (apartamento escolhido na aba Prancha); sem planta carregada, um exemplo
    d = Object.assign({}, d || { conteudo: 'Planta baixa arquitetônica', unidade: '401', pavimentos: '4º', data: hoje(), revisao: S.modelo.revisao || 'R00', numero: '401-ARQ-01', folha: '1/1' }, doSelo(), { escala: '1:50' }); const pdf = PR.telaPdf(c, s, prev), h = PR.alturaSelo(pdf, d);
    cv.style.height = ((h + 4) * s) + 'px'; cv.width = Math.round(w * dpr); cv.height = Math.round((h + 4) * s * dpr); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.fillStyle = '#fff'; c.fillRect(0, 0, w, (h + 4) * s);
    const { corta } = PR.selo(pdf, [1, 2, 178, h], d); $('mCabe').textContent = corta.length ? 'Não coube inteiro, nem em duas linhas: ' + listaPt(corta) + '. Abrevie.' : ''; };
  // sempre em S.modelo, nunca numa cópia: o que chega do banco troca o objeto no meio da digitação
  C.querySelectorAll('[data-m]').forEach(i => i.oninput = () => { S.modelo[i.dataset.m] = i.value; salvarModelo(i.dataset.m); prev(); });
  C.querySelectorAll('[data-logo]').forEach(i => i.onchange = async () => { if (!i.files[0]) return; const k = i.dataset.logo, ass = k === 'assinatura';
    try { const cv = await reduzirImg(i.files[0], ass ? 1200 : 600, ass), png = ass ? soTinta(cv) : cv.toDataURL('image/png'); if (!png) return toast('Não achei traço nessa imagem.'); S.modelo[k] = png; await salvarModelo(k); telaModelo(); } catch (e) { toast('Não foi possível ler a imagem.'); } });
  C.querySelectorAll('[data-tira]').forEach(b => b.onclick = async () => { delete S.modelo[b.dataset.tira]; await salvarModelo(b.dataset.tira); telaModelo(); });
  $('mAss').onclick = assinar;
  prev();
}

(async () => {
  NV.n = window.NUVEM_PRONTA ? await window.NUVEM_PRONTA : null;   // null: sem banco (config.js vazio), tudo neste navegador
  if (NV.n) { DBNOME = 'asbuilt3:' + NV.n.obraId;
    // o as-built recomeçou do zero em 26/12/2026 (Passo 39 do banco): a cópia antiga deste aparelho sai, senão voltaria ao banco
    for (const d of ['asbuilt2', 'asbuilt2:' + NV.n.obraId]) { try { indexedDB.deleteDatabase(d); localStorage.removeItem('ab2-medir:' + d); } catch (e) {} }
    NV.pend = Object.assign(NV.pend, await DB.ler('pend')); NV.ref = await DB.ler('ref') || null;
    if (!podeEditar()) { document.querySelectorAll('[data-aba=base],[data-aba=modelo]').forEach(b => b.hidden = true); S.aba = 'campo'; } }
  // engrenagem: só para quem edita; arquivo (exportar/importar) só sem banco, versões anteriores só com ele
  if (window.AppObra && AppObra.itemMenu && podeEditar() && !soVer()) for (const [r, f] of Object.entries(MENU)) if (NV.n ? !/\(arquivo\)/.test(r) : !/^Versões/.test(r)) AppObra.itemMenu(r, f);
  S.modelo = await DB.ler('modelo') || {}; S.unis = await DB.ler('unidadesA') || {}; S.fotos = await DB.ler('fotos') || {}; usarTipo(await DB.ler('tipoA') || null); voltarAMedir(); abas(); tela();
  if (!NV.n) return sinc('só neste navegador');
  sinc('conectado'); if (NV.n.obras && NV.n.obras.obter) NV.n.obras.obter(NV.n.obraId).then(o => { if (o && o.nome) $('subObra').textContent = o.nome; }).catch(() => {});
  try { if (await puxar()) refazer(); } catch (e) { console.warn(e); toast('Sem conexão com o banco: mostrando a cópia deste aparelho.'); }
  subir(); addEventListener('online', subir);
  NV.n.db.collection('ab2u').onSnapshot(sn => { if (juntarUnis(sn.docs).length) refazer(); });
  NV.n.db.collection('ab2f').onSnapshot(sn => { if (receberFotos(sn.docs)) refazer(); });
  NV.n.db.collection('ab2').onSnapshot(async sn => { const t = sn.docs.find(d => d.id === 'tipoA'), m = sn.docs.find(d => d.id === 'modelo'); let mud = false;
    try { mud = await puxarTipo(t && t.data()); } catch (e) { console.warn(e); }
    if (m && receberModelo(m.data())) mud = true;
    if (mud) refazer(); });
})();
}
