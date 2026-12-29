/* =====================================================================
   Pendências: o motor das duas versões (clássica e nova).
   Regras, fila sem sinal, fotos, envio, ficha, formulários e PDFs ficam só aqui.
   A versão nova (novo/pendencias.js) define window.PEND_NOVA(M): recebe estas
   funções e devolve as telas que ela desenha no lugar das clássicas.
   ===================================================================== */
(function () {
'use strict';
const NOVA = !!window.PEND_NOVA; let TELA = null;
// na nova, o que era separado por ponto vira vírgula e os sinais viram ícones
const SEP = NOVA ? ', ' : ' · ', ic = (n, classico) => NOVA ? window.Casca.icone(n) : classico;
/* ======================= utilidades ======================= */
const $ = id => document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function toast(t, ms) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, ms || 4000); }
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const hoje = () => iso(new Date());
const somaDias = (s, n) => { const [y, m, d] = s.split('-').map(Number); const x = new Date(y, m - 1, d); x.setDate(x.getDate() + n); return iso(x); };
const fmtD = s => { if (!s) return '—'; const [y, m, d] = String(s).slice(0, 10).split('-'); return d + '/' + m + '/' + y; };
const fmtDH = s => { if (!s) return '—'; const d = new Date(s); return d.toLocaleDateString('pt-BR') + ' ' + d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }); };
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
const clone = o => JSON.parse(JSON.stringify(o));
const semRede = e => !navigator.onLine || /Failed to fetch|NetworkError|network|fetch|Load failed|conex/i.test(String((e && (e.message || e.error_description)) || e));

const ST = { avaliacao: 'Em avaliação', aberta: 'Aberta', em_correcao: 'Em correção', corrigida: 'Corrigida', fechada: 'Fechada', sem_correcao: 'Fechada sem correção' };
// "fechada sem correção": status fechada com a marca sem_correcao (não vai ser corrigida, fica assim)
const stK = p => p.status === 'fechada' && p.sem_correcao ? 'sem_correcao' : p.status;
const stTxt = p => ST[stK(p)] || p.status;
const RI_TXT = NOVA ? { resolvida: 'resolvida', continua: 'continua', sem_correcao: 'aceita sem correção' } : { resolvida: '✓ resolvida', continua: '✗ continua', sem_correcao: '⊘ aceita sem correção' };
const ST_ORD = ['avaliacao', 'aberta', 'em_correcao', 'corrigida', 'fechada'];
// sem ofício escolhido (sugestão de quem é de campo ou pendência que a Segurança ainda vai avaliar)
const A_DEFINIR = 'A definir';
const PRI = { critica: ['Crítica', 1], alta: ['Alta', 3], media: ['Média', 7], baixa: ['Baixa', 15] };
const PRI_ORD = ['critica', 'alta', 'media', 'baixa'];
const PAV_PADRAO = ['Térreo', 'Pavimento 02', 'Pavimento 03', 'Pavimento 04', 'Pavimento 05', 'Pavimento 06', 'Pavimento 07', 'Pavimento 08', 'Pavimento 09', 'Pavimento 10', 'Pavimento 11', 'Cobertura'].map(n => ({ nome: n, unidades: [] }));

/* ======================= estado ======================= */
let NV = null, sb = null, OBRA = null, OBRA_NOME = '';
let L = { problema: [], disciplina: [], comodo: [], servico: [], local: [] };   // listas
let CFG = { pavimentos: [] };                                                    // pavimentos e unidades
let PEND = [];        // pendências não fechadas do servidor (com fotos e eventos)
let PLANTAS = {};     // pavimento -> planta (imagem gerada pelo Mapa de Risco a partir do IFC)
let FILA = [];        // o que falta enviar, desta pessoa nesta obra (aparece na tela)
let ENVIAR = [];      // o que falta enviar, desta pessoa em todas as obras
let DUVIDA = [];      // guardado por versão antiga, sem dizer a pessoa ou a obra: só sai quando a pessoa confirmar
let DE_OUTROS = [];   // guardado por outra pessoa neste aparelho: sai quando ela entrar
let FECH = [];        // fechadas já baixadas (a lista completa só vem quando alguém pede)
let FECH_OK = false, FECH_FALHOU = false, FECH_ATE = null, N_FECH = null;
let FUNC = [];        // funcionários da obra (Listas e regras → Funcionários)
let PERSZ = [];       // modificações dos apartamentos (aviso na ficha e no cadastro)
let TAB = 'lista';
const F = { st: new Set(NOVA ? ['aberta', 'em_correcao', 'corrigida'] : ['avaliacao', 'aberta', 'em_correcao', 'corrigida']), pav: '', disc: '', resp: '', tipo: '', pri: '', blq: false, inc: false, venc: false, segur: false, fila: false, minhas: false, paraMim: false, meu: false, ord: 'pri', q: '' };
const euEmail = () => String((NV && NV.usuario && NV.usuario.email) || '').toLowerCase();
const minha = p => String(p.criado_por || '').toLowerCase() === euEmail();
// funcionários que podem corrigir num cargo; e se a pendência foi escolhida para mim
const funcsDe = cargo => FUNC.filter(f => f.ativo !== false && (f.cargos || []).includes(cargo));
const paraMim = p => !!p.responsavel && FUNC.some(f => f.id === p.responsavel && String(f.email || '').toLowerCase() === euEmail());
// quem é de campo: as escolhidas para ele, as do ofício sem ninguém escolhido e as sugestões dele
const doMeu = p => minha(p) || !p.responsavel || paraMim(p);

/* ======================= quem pode o quê (o banco confere de novo) ======================= */
const cargo = () => NV && NV.cargo;
// perfil: admin | engenharia | seguranca | campo | consulta
const perfil = () => !NV ? '' : NV.perfil || ({ engenharia: 'engenharia', seguranca: 'seguranca', encarregado: 'campo' }[NV.cargo]) || (NV.admin ? 'admin' : 'consulta');
const engenharia = () => ['admin', 'engenharia'].includes(perfil());
// quem é de campo registra como sugestão (a Engenharia avalia); Consulta só vê
// Produção (mestre, encarregado): registra direto, avalia sugestão e corrige; quem fecha é a Engenharia
const producao = () => perfil() === 'producao';
const registraObra = () => engenharia() || producao();
const podeCriar = () => ['admin', 'engenharia', 'producao', 'seguranca', 'campo'].includes(perfil());
const sugere = () => perfil() === 'campo';
const quemAvalia = p => p.seguranca ? 'a Segurança do Trabalho' : 'a Engenharia';
const ehSegTipo = t => { const e = (L.problema.find(x => x.valor === t) || {}).extra || {}; return e.seguranca === true || e.disciplina === 'Segurança'; };
// listas e regras: as da obra (ou o padrão da empresa). Itens desativados não aparecem no formulário.
const LO = window.ListasObra;
const ativos = t => LO.ativos(L[t]).map(x => x.valor);
const prazoDe = k => ((CFG.regras || {}).prazos || LO.PRAZOS)[k];
const obrig = k => !!((CFG.regras || {}).obrigatorios || {})[k];
const editor = p => engenharia() || (producao() && !p.seguranca) || (perfil() === 'seguranca' && p.seguranca);
// avalia, fecha e reprova: Segurança nas de segurança, Engenharia nas outras (administrador: todas)
const fecha = p => perfil() === 'admin' || (p.seguranca ? perfil() === 'seguranca' : perfil() === 'engenharia');
const avalia = p => fecha(p) || (producao() && !p.seguranca);
const nomeDe = e => NV && NV.pessoas ? NV.pessoas.nome(e) : String(e || 'alguém').split('@')[0];

/* ======================= IndexedDB: fila, fotos e cópia para usar sem sinal ======================= */
// No iPhone (Safari) o IndexedDB falha de vários jeitos: modo privado, Modo de Bloqueio e, principalmente,
// depois que a câmera abre a página vai para segundo plano e o Safari derruba a conexão; na volta, gravar ou
// abrir de novo pode ficar esperando para sempre. Por isso: cada operação tem prazo, a conexão é refeita
// quando cai e, se mesmo assim não der, os dados ficam na memória desta página (e são enviados com sinal).
// As fotos são guardadas como bytes (ArrayBuffer), que o Safari relê sem problema na hora de enviar.
const comPrazo = (pr, ms, nome) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error((nome || 'operação') + ' demorou demais')), ms))]);
let IDB = null, SEM_IDB = false; const MEM = { fila: new Map(), blobs: new Map(), cache: new Map() };
function idb() {
  if (IDB) return IDB;
  const pr = comPrazo(new Promise((res, rej) => { let r; try { r = indexedDB.open('pendencias_obra', 1); } catch (e) { rej(e); return; }
    r.onupgradeneeded = () => { const d = r.result; for (const s of ['fila', 'blobs', 'cache']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s); };
    r.onsuccess = () => { const d = r.result; d.onclose = () => { if (IDB === pr) IDB = null; }; d.onversionchange = () => { d.close(); if (IDB === pr) IDB = null; }; res(d); };
    r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error('IndexedDB bloqueado')); }), 2000, 'abrir o armazenamento');
  IDB = pr; pr.catch(() => { if (IDB === pr) IDB = null; }); return pr;
}
// roda uma operação; se a conexão caiu ou travou, reabre e tenta mais uma vez; depois desiste (null)
async function noIdb(fn) {
  if (SEM_IDB) return { ok: false };
  for (let i = 0; i < 2; i++) {
    try { const d = await idb(); const v = await comPrazo(new Promise((res, rej) => fn(d, res, rej)), 2000, 'gravar no aparelho'); return { ok: true, v }; }
    catch (e) { console.warn('IndexedDB', e); IDB = null; }
  }
  SEM_IDB = true;   // falhou mesmo reabrindo: nesta página usa só a memória (volta a usar o aparelho ao recarregar)
  return { ok: false };
}
// voltou para a página (ex.: depois da câmera): abre uma conexão nova em vez de reaproveitar a que o Safari pode ter derrubado
document.addEventListener('visibilitychange', () => { if (!document.hidden && IDB) { const velho = IDB; IDB = null; velho.then(d => { try { d.close(); } catch (e) {} }).catch(() => {}); } });
window.addEventListener('pageshow', () => { IDB = null; });
const paraBytes = async b => {
  try { const buf = await comPrazo(b.arrayBuffer ? b.arrayBuffer() : new Response(b).arrayBuffer(), 5000, 'ler a foto'); return { _bytes: buf, type: b.type || 'image/jpeg' }; }
  catch (e) { return await comPrazo(new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res({ _bytes: fr.result, type: b.type || 'image/jpeg' }); fr.onerror = () => rej(fr.error); fr.readAsArrayBuffer(b); }), 5000, 'ler a foto').catch(() => b); }
};
const deBytes = v => v && v._bytes ? new Blob([v._bytes], { type: v.type }) : v;
async function idbPut(st, k, v) {
  if (st === 'blobs' && v instanceof Blob) v = await paraBytes(v);
  MEM[st].set(k, v);   // a memória sempre tem a versão mais nova; o aparelho guarda para depois
  const r = await noIdb((d, res, rej) => { const t = d.transaction(st, 'readwrite'); t.objectStore(st).put(v, k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('gravação cancelada')); });
  if (r.ok && st !== 'fila') MEM[st].delete(k);   // a fila fica também na memória (é pequena)
}
async function idbGet(st, k) {
  let v = MEM[st].has(k) ? MEM[st].get(k) : null;
  if (v == null) { const r = await noIdb((d, res, rej) => { const q = d.transaction(st).objectStore(st).get(k); q.onsuccess = () => res(q.result ?? null); q.onerror = () => rej(q.error); }); if (r.ok) v = r.v; }
  return st === 'blobs' ? deBytes(v) : v;
}
async function idbDel(st, k) { MEM[st].delete(k); await noIdb((d, res, rej) => { const t = d.transaction(st, 'readwrite'); t.objectStore(st).delete(k); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); }
async function idbAll(st, comChave) {
  const m = new Map();
  const r = await noIdb((d, res, rej) => { const o = new Map(); const q = d.transaction(st).objectStore(st).openCursor();
    q.onsuccess = () => { const c = q.result; if (c) { o.set(c.key, c.value); c.continue(); } else res(o); }; q.onerror = () => rej(q.error); });
  if (r.ok) for (const [k, v] of r.v) m.set(k, v);
  for (const [k, v] of MEM[st]) m.set(k, v);   // o que está na memória vale por cima
  return comChave ? [...m.entries()] : [...m.values()];
}

/* ======================= fotos: reduz para 1600 px e JPEG ======================= */
// com data, hora e localização (marca na foto e no arquivo); se algo falhar, entra só reduzida, como antes
async function fotoNova(arq, origem) {
  if (window.FotoGeo) { try { return await FotoGeo.processar(arq, { origem, avisar: t => toast(t, 7000) }); } catch (e) { console.warn('foto-geo', e); } }
  return { blob: await comprimir(arq), geo: null };
}
const geoDe = x => x && x.geo ? x.geo : {};
// fotos ainda sendo preparadas (data e local levam alguns segundos): salvar espera por elas, senão a foto ficava de fora
const PREP = new Set();
const preparar = pr => { PREP.add(pr); pr.finally(() => PREP.delete(pr)).catch(() => {}); return pr; };
async function esperarFotos(msg) { if (!PREP.size) return; if (msg) { msg.className = 'msg'; msg.textContent = 'Aguardando a foto ficar pronta…'; } while (PREP.size) await Promise.allSettled([...PREP]); if (msg) msg.textContent = ''; }
const fimPreparo = () => { const el = $('toast'); if (/^Preparando/.test(el.textContent)) el.hidden = true; };
async function comprimir(arq) {
  const url = URL.createObjectURL(arq); const img = new Image();
  try { await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('não foi possível ler a imagem')); img.src = url; }); }
  finally { setTimeout(() => URL.revokeObjectURL(url), 2000); }
  // o iPhone limita a memória de desenho: libera cada canvas e, se falhar, tenta menor
  for (const lado of [1600, 1200, 900]) {
    const sc = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(img.naturalWidth * sc)); cv.height = Math.max(1, Math.round(img.naturalHeight * sc));
    const ctx = cv.getContext('2d'); if (!ctx) continue;
    ctx.drawImage(img, 0, 0, cv.width, cv.height);
    const b = await new Promise(r => { try { cv.toBlob(r, 'image/jpeg', .75); } catch (e) { r(null); } });
    cv.width = cv.height = 0;
    if (b && b.size) return b;
  }
  // último recurso: a própria foto, se já for JPEG e não for enorme
  if (/jpe?g/i.test(arq.type) && arq.size < 8e6) return arq;
  throw new Error('não foi possível reduzir a foto');
}
// data em que a foto foi tirada (marca na foto) ou enviada
const dataFoto = f => { const d = f && (f.tirada_em || f.em); return d ? fmtD(d).slice(0, 5) : ''; };
const URLS = new Map();   // caminho/fid -> objectURL
async function urlFoto(f) {
  const k = f.fid || f.caminho; if (URLS.has(k)) return URLS.get(k);
  let u = null;
  if (f.fid) { const b = await idbGet('blobs', f.fid); if (b) u = URL.createObjectURL(b); }
  if (!u && f.caminho && navigator.onLine) { try { u = await NV.blobUrl(f.caminho); } catch (e) { u = null; } }
  if (u) URLS.set(k, u); return u;
}
function pintarFotos(raiz) {
  (raiz || document).querySelectorAll('img[data-foto]').forEach(async img => {
    if (img.dataset.ok) return; img.dataset.ok = '1';
    const f = JSON.parse(img.dataset.foto); const u = await urlFoto(f);
    if (u) { img.src = u; img.hidden = false; const ph = img.parentElement.querySelector('.ph'); if (ph) ph.hidden = true; }
  });
}
// foto aberta em tela cheia: pinça amplia, um dedo arrasta a foto ampliada, toque fecha
const VZ = { s: 1, x: 0, y: 0 }; const vzAplica = () => { $('viewerImg').style.transform = `translate(${VZ.x}px,${VZ.y}px) scale(${VZ.s})`; };
document.addEventListener('click', ev => { const img = ev.target.closest('img[data-zoom]'); if (!img || !img.src) return; $('viewerImg').src = img.src; Object.assign(VZ, { s: 1, x: 0, y: 0 }); vzAplica(); $('viewer').hidden = false;
  let g = null; try { g = img.dataset.foto ? JSON.parse(img.dataset.foto) : img.dataset.geo ? JSON.parse(img.dataset.geo) : null; } catch (e) {}
  const vg = $('viewerGeo'); if (g && (g.tirada_em || g.lat != null)) {
    vg.innerHTML = esc([g.tirada_em && window.FotoGeo ? FotoGeo.dataTxt(new Date(g.tirada_em)) : '', g.endereco || (g.lat != null ? g.lat.toFixed(6) + ', ' + g.lng.toFixed(6) : '')].filter(Boolean).join(SEP))
      + (g.lat != null ? `<a href="https://www.google.com/maps?q=${g.lat},${g.lng}" target="_blank" rel="noopener">Ver no mapa</a>` : ''); vg.hidden = false;
    vg.onclick = ev => ev.stopPropagation(); } else vg.hidden = true; });
let vzMexeu = false;
$('viewer').onclick = () => { if (vzMexeu) { vzMexeu = false; return; } $('viewer').hidden = true; };
$('viewerX').onclick = ev => { ev.stopPropagation(); vzMexeu = false; $('viewer').hidden = true; };
if (window.AppObra && AppObra.pinca) AppObra.pinca($('viewer'), k => { VZ.s = Math.max(1, Math.min(6, VZ.s * k)); if (VZ.s === 1) { VZ.x = VZ.y = 0; } vzAplica(); vzMexeu = true; });
{ let p0 = null; $('viewer').addEventListener('touchstart', ev => { p0 = ev.touches.length === 1 && VZ.s > 1 ? [ev.touches[0].clientX - VZ.x, ev.touches[0].clientY - VZ.y] : null; }, { passive: true });
  $('viewer').addEventListener('touchmove', ev => { if (!p0 || ev.touches.length !== 1) return; ev.preventDefault(); VZ.x = ev.touches[0].clientX - p0[0]; VZ.y = ev.touches[0].clientY - p0[1]; vzAplica(); vzMexeu = true; }, { passive: false }); }

/* ======================= marcar na foto: seta, círculo, retângulo, traço e texto ======================= */
// x = foto nova { blob, url, orig?, formas? }; o original fica guardado para poder marcar de novo
const ANOT_CORES = ['#e3241b', '#f5c400', '#1e88e5', '#ffffff', '#111111'];
const ANOT_FERR = [['seta', 'Seta', '<path d="M4 20 19 5M19 5h-8M19 5v8"/>'], ['circ', 'Círculo', '<ellipse cx="12" cy="12" rx="9" ry="7"/>'], ['ret', 'Retângulo', '<rect x="3.5" y="5.5" width="17" height="13" rx="1"/>'],
  ['livre', 'Traço livre', '<path d="M3 17c3-6 6 2 9-4s5-4 9-7"/>'], ['texto', 'Texto', '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>']];
function editarFoto(x) {
  return new Promise(async fim => {
    if (!x.orig) x.orig = x.blob;
    const formas = (x.formas || []).map(f => JSON.parse(JSON.stringify(f)));
    let ferr = 'seta', cor = ANOT_CORES[0], atual = null;
    const box = document.createElement('div'); box.className = 'anot'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Marcar na foto');
    box.innerHTML = `<div class="an-top"><button type="button" class="btn ghost" data-a="cancelar">Cancelar</button><b>Marcar na foto</b><button type="button" class="btn" data-a="ok">Pronto</button></div>
      <div class="an-area"><canvas></canvas></div>
      <div class="an-bar"><div class="an-ferr">${ANOT_FERR.map(([k, r, ic]) => `<button type="button" data-f="${k}" aria-pressed="${k === ferr}" title="${r}"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ic}</svg><span>${r.split(' ')[0]}</span></button>`).join('')}</div>
        <div class="an-cores">${ANOT_CORES.map(c => `<button type="button" data-c="${c}" aria-pressed="${c === cor}" style="--c:${c}" aria-label="Cor"></button>`).join('')}<button type="button" class="an-desf" data-a="desfazer" title="Desfazer">↶ Desfazer</button></div>
        <div class="an-sel" hidden><button type="button" data-s="menor" title="Diminuir">A−</button><button type="button" data-s="maior" title="Aumentar">A+</button><button type="button" data-s="editar">Editar</button><button type="button" data-s="apagar">Apagar</button><button type="button" data-s="ok" class="ok">OK</button></div></div>`;
    document.body.appendChild(box);
    const cv = box.querySelector('canvas'), ctx = cv.getContext('2d');
    const url = URL.createObjectURL(x.orig); const img = new Image();
    try { await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = url; }); }
    catch (e) { box.remove(); URL.revokeObjectURL(url); toast('Não foi possível abrir a foto.'); fim(false); return; }
    cv.width = img.naturalWidth; cv.height = img.naturalHeight;
    const lw = Math.max(4, Math.round(Math.max(cv.width, cv.height) / 140));
    const fonte = Math.max(18, Math.round(Math.max(cv.width, cv.height) / 26));
    const escuro = c => ['#ffffff', '#f5c400'].includes(c);
    const FT0 = Math.max(16, Math.round(Math.max(cv.width, cv.height) / 34));   // tamanho inicial do texto
    // caixa do texto (centro em f.a, tamanho f.k), sempre dentro da foto
    function caixa(f) {
      const fs = Math.round((f.k ? FT0 * f.k : fonte)); ctx.save(); ctx.font = `700 ${fs}px system-ui, -apple-system, sans-serif`;
      const linhas = String(f.s).split('\n'), pad = fs * .35, w = Math.max(...linhas.map(l => ctx.measureText(l).width)) + pad * 2, hh = linhas.length * fs * 1.2 + pad * 1.6; ctx.restore();
      const bx = Math.min(Math.max(0, f.a[0] - w / 2), Math.max(0, cv.width - w)), by = Math.min(Math.max(0, f.a[1] - hh / 2), Math.max(0, cv.height - hh));
      return { fs, linhas, pad, w, hh, bx, by };
    }
    function forma(f) {
      ctx.save(); ctx.strokeStyle = f.c; ctx.fillStyle = f.c; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = lw;
      if (f.t === 'seta') { const [x1, y1] = f.a, [x2, y2] = f.b, ang = Math.atan2(y2 - y1, x2 - x1), comp = Math.hypot(x2 - x1, y2 - y1), h = Math.min(lw * 4.5, comp * .7), ab = .45;
        // a seta inteira num desenho só (haste + ponta), sem emenda nem linha aparecendo na ponta
        const c = Math.cos(ang), sn = Math.sin(ang), nx = -sn * lw / 2, ny = c * lw / 2, base = Math.max(0, comp - h * Math.cos(ab)), bx = x1 + c * base, by = y1 + sn * base;
        ctx.beginPath(); ctx.arc(x1, y1, lw / 2, ang + Math.PI / 2, ang - Math.PI / 2);
        ctx.lineTo(bx - nx, by - ny); ctx.lineTo(x2 - h * Math.cos(ang + ab), y2 - h * Math.sin(ang + ab)); ctx.lineTo(x2, y2);
        ctx.lineTo(x2 - h * Math.cos(ang - ab), y2 - h * Math.sin(ang - ab)); ctx.lineTo(bx + nx, by + ny); ctx.closePath(); ctx.fill(); }
      else if (f.t === 'circ') { ctx.beginPath(); ctx.ellipse((f.a[0] + f.b[0]) / 2, (f.a[1] + f.b[1]) / 2, Math.max(2, Math.abs(f.b[0] - f.a[0]) / 2), Math.max(2, Math.abs(f.b[1] - f.a[1]) / 2), 0, 0, Math.PI * 2); ctx.stroke(); }
      else if (f.t === 'ret') { ctx.strokeRect(Math.min(f.a[0], f.b[0]), Math.min(f.a[1], f.b[1]), Math.abs(f.b[0] - f.a[0]), Math.abs(f.b[1] - f.a[1])); }
      else if (f.t === 'livre') { ctx.beginPath(); f.p.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)); ctx.stroke(); }
      else if (f.t === 'texto') {
        const k = caixa(f); ctx.font = `700 ${k.fs}px system-ui, -apple-system, sans-serif`; ctx.textBaseline = 'top';
        ctx.fillRect(k.bx, k.by, k.w, k.hh); ctx.shadowBlur = 0; ctx.fillStyle = escuro(f.c) ? '#111' : '#fff';
        k.linhas.forEach((l, i) => ctx.fillText(l, k.bx + k.pad, k.by + k.pad * .8 + i * k.fs * 1.2));
      }
      ctx.restore();
    }
    let sel = null, modo = null, toque = null, editando = false;
    const escalaTela = () => { const r = cv.getBoundingClientRect(); return r.width ? cv.width / r.width : 1; };
    // texto selecionado: moldura tracejada e alça no canto (só na tela, não vai para a foto)
    function moldura(f) {
      const k = caixa(f), e = escalaTela(), m = 6 * e, r = 13 * e;
      ctx.save(); ctx.setLineDash([10 * e, 7 * e]); ctx.lineWidth = 3 * e; ctx.strokeStyle = '#62aed3'; ctx.strokeRect(k.bx - m, k.by - m, k.w + m * 2, k.hh + m * 2); ctx.setLineDash([]);
      // a bolinha fica sempre dentro da foto (texto encostado na borda)
      const hx = Math.min(k.bx + k.w + m, cv.width - r - 2 * e), hy = Math.min(k.by + k.hh + m, cv.height - r - 2 * e);
      ctx.fillStyle = '#62aed3'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5 * e; ctx.beginPath(); ctx.arc(hx, hy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.restore(); return { hx, hy, r };
    }
    const pintar = () => { ctx.drawImage(img, 0, 0); formas.forEach(forma); if (atual) forma(atual); if (sel) moldura(sel); barraSel(); };
    // histórico para o Desfazer (inclui mover, mudar o tamanho, editar e apagar textos)
    const hist = []; const marco = () => { hist.push(JSON.stringify(formas)); if (hist.length > 60) hist.shift(); };
    const pos = ev => { const r = cv.getBoundingClientRect(); return [(ev.clientX - r.left) * cv.width / r.width, (ev.clientY - r.top) * cv.height / r.height]; };
    const textoEm = p => { for (let i = formas.length - 1; i >= 0; i--) { const f = formas[i]; if (f.t !== 'texto') continue; const k = caixa(f), m = 8 * escalaTela();
      if (p[0] >= k.bx - m && p[0] <= k.bx + k.w + m && p[1] >= k.by - m && p[1] <= k.by + k.hh + m) return f; } return null; };
    // barra do texto selecionado
    const bs = box.querySelector('.an-sel');
    function barraSel() { bs.hidden = !sel; }
    const tamanho = d => { if (!sel) return; marco(); sel.k = Math.min(4, Math.max(.35, +((sel.k || fonte / FT0) * d).toFixed(3))); pintar(); };
    bs.querySelector('[data-s="menor"]').onclick = () => tamanho(1 / 1.2);
    bs.querySelector('[data-s="maior"]').onclick = () => tamanho(1.2);
    bs.querySelector('[data-s="editar"]').onclick = () => { if (sel) editorTexto(sel.s, s2 => { marco(); sel.s = s2; pintar(); }); };
    bs.querySelector('[data-s="apagar"]').onclick = () => { if (!sel) return; marco(); formas.splice(formas.indexOf(sel), 1); sel = null; pintar(); };
    bs.querySelector('[data-s="ok"]').onclick = () => { sel = null; pintar(); };
    // editor de texto dentro da tela (no lugar da caixa do navegador)
    function editorTexto(ini, ok) {
      editando = true; const ed = document.createElement('div'); ed.className = 'an-txt';
      ed.innerHTML = `<div class="an-txt-c"><label>Texto na foto</label><textarea rows="2" maxlength="140" placeholder="Ex.: falta montante"></textarea>
        <div class="an-txt-b"><button type="button" class="btn ghost" data-t="c">Cancelar</button><button type="button" class="btn" data-t="ok">OK</button></div></div>`;
      box.appendChild(ed); const ta = ed.querySelector('textarea'); ta.value = ini || ''; setTimeout(() => ta.focus(), 50);
      const fecha = v => { ed.remove(); setTimeout(() => { editando = false; }, 250); if (v) ok(v); };
      ed.querySelector('[data-t="c"]').onclick = () => fecha('');
      ed.querySelector('[data-t="ok"]').onclick = () => fecha(ta.value.trim());
      ed.addEventListener('pointerdown', ev => ev.stopPropagation());
    }
    pintar();
    cv.addEventListener('pointerdown', ev => {
      ev.preventDefault(); if (editando) return; const p = pos(ev);
      // texto: tocar nele seleciona; arrastar move; a bolinha do canto muda o tamanho
      if (sel) { const h = moldura(sel); if (Math.hypot(p[0] - h.hx, p[1] - h.hy) <= h.r * 1.8) {
        const k = caixa(sel); marco(); modo = { t: 'escala', cx: k.bx + k.w / 2, cy: k.by + k.hh / 2, d0: Math.max(1, Math.hypot(p[0] - (k.bx + k.w / 2), p[1] - (k.by + k.hh / 2))), k0: sel.k || fonte / FT0 };
        cv.setPointerCapture(ev.pointerId); return; } }
      const t = textoEm(p);
      if (t) { sel = t; const k = caixa(t); marco(); modo = { t: 'mover', dx: p[0] - (k.bx + k.w / 2), dy: p[1] - (k.by + k.hh / 2), mexeu: false }; cv.setPointerCapture(ev.pointerId); pintar(); return; }
      if (sel) { sel = null; pintar(); if (ferr === 'texto') return; }   // com o Texto, tocar fora só tira a seleção
      if (ferr === 'texto') { toque = { p, x: ev.clientX, y: ev.clientY }; return; }   // o texto abre ao soltar (um toque, sem arrastar)
      cv.setPointerCapture(ev.pointerId);
      atual = ferr === 'livre' ? { t: 'livre', p: [p], c: cor } : { t: ferr, a: p, b: p, c: cor };
    });
    cv.addEventListener('pointermove', ev => {
      if (modo && sel) { const p = pos(ev);
        if (modo.t === 'mover') { sel.a = [p[0] - modo.dx, p[1] - modo.dy]; modo.mexeu = true; }
        else { sel.k = Math.min(4, Math.max(.35, modo.k0 * Math.hypot(p[0] - modo.cx, p[1] - modo.cy) / modo.d0)); sel.a = [modo.cx, modo.cy]; }
        pintar(); return; }
      if (!atual) return; const p = pos(ev); if (atual.t === 'livre') atual.p.push(p); else atual.b = p; pintar(); });
    const solta = ev => {
      if (modo) { if (modo.t === 'mover' && !modo.mexeu) hist.pop(); modo = null; pintar(); return; }
      if (toque) { const t0 = toque; toque = null; if (ev.type === 'pointerup' && Math.hypot(ev.clientX - t0.x, ev.clientY - t0.y) < 12 && !editando)
        editorTexto('', s2 => { marco(); const f = { t: 'texto', a: t0.p, s: s2, c: cor, k: 1 }; formas.push(f); sel = f; pintar(); }); return; }
      if (!atual) return; const f = atual; atual = null;
      const util = f.t === 'livre' ? f.p.length > 2 : Math.hypot(f.b[0] - f.a[0], f.b[1] - f.a[1]) > lw * 2;
      if (util) { marco(); formas.push(f); } pintar(); };
    cv.addEventListener('pointerup', solta); cv.addEventListener('pointercancel', solta);
    const sair = ok => { box.remove(); URL.revokeObjectURL(url); cv.width = cv.height = 0; fim(ok); };
    box.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { ferr = b.dataset.f; box.querySelectorAll('[data-f]').forEach(z => z.setAttribute('aria-pressed', String(z === b))); });
    box.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { cor = b.dataset.c; box.querySelectorAll('[data-c]').forEach(z => z.setAttribute('aria-pressed', String(z === b)));
      if (sel && sel.c !== cor) { marco(); sel.c = cor; pintar(); } });
    box.querySelector('[data-a="desfazer"]').onclick = () => { if (!hist.length) return; const v = JSON.parse(hist.pop()); formas.splice(0, formas.length, ...v); sel = null; pintar(); };
    box.querySelector('[data-a="cancelar"]').onclick = () => sair(false);
    box.querySelector('[data-a="ok"]').onclick = async () => {
      if (!formas.length) { x.formas = []; if (x.blob !== x.orig) { URL.revokeObjectURL(x.url); x.blob = x.orig; x.url = URL.createObjectURL(x.orig); } sair(true); return; }
      sel = null; pintar(); const b = await new Promise(r => { try { cv.toBlob(r, 'image/jpeg', .85); } catch (e) { r(null); } });
      if (!b) { toast('Não foi possível salvar a marcação. Tente de novo.'); return; }
      const b2 = x.geo && window.FotoGeo ? await FotoGeo.regravar(b, x.geo) : b; URL.revokeObjectURL(x.url); x.blob = b2; x.url = URL.createObjectURL(b2); x.formas = formas; sair(true);
    };
  });
}

/* ======================= dados: servidor + fila local ======================= */
/* ---------------- preenchimento condicionado (regras da obra, editáveis em Listas) ---------------- */
const pavCfg = pav => CFG.pavimentos.find(x => x.nome === pav) || {};
// locais do pavimento; sem regra: todos (e "Apartamento" só onde há apartamentos cadastrados)
function locaisDe(pav) {
  const c = pavCfg(pav); if (c.locais && c.locais.length) return c.locais.slice();
  const todos = ativos('local');
  return (c.unidades || []).length ? todos : todos.filter(v => v !== 'Apartamento');
}
// tipologia do apartamento: exceção da unidade ou pelo final (dois últimos dígitos: 601 → 01)
const regraComodos = u => u ? LO.tipologiaDe(CFG.regras || {}, u) : null;
// cômodos do apartamento escolhido; sem tipologia (ex.: Zelador): a lista geral
const comodosDe = u => { const r = regraComodos(u); return r ? r.comodos.slice() : ativos('comodo'); };
// mantém o valor já gravado visível, mesmo que a regra tenha mudado depois
const comAtual = (arr, cur) => cur && !arr.includes(cur) ? arr.concat(cur) : arr;
// aviso de modificação do apartamento (modificação pedida pelo comprador)
const persDoApto = (pav, un) => un ? PERSZ.filter(x => x.pavimento === pav && String(x.unidade).trim() === String(un).trim()) : [];
const avisoPers = (pav, un) => { const ps = persDoApto(pav, un); if (!ps.length) return '';
  return `<div class="aviso"><b>Apartamento com modificação:</b> ${ps.map(x => `<a href="personalizacoes.html?obra=${encodeURIComponent(OBRA)}&p=${encodeURIComponent(x.id)}" target="_blank" rel="noopener">#${x.numero} ${esc(x.titulo)}${x.comodo ? ' (' + esc(x.comodo) + ')' : ''}</a>`).join(SEP)}. Confira antes de corrigir.</div>`; };

// planta do IFC de cada pavimento (nomes diferentes são ligados pela ordem de altura; ver ListasObra.mapaPlantas)
let MAPA_PL = {};
function ligarPlantas() { MAPA_PL = LO.mapaPlantas(CFG.pavimentos, Object.values(PLANTAS)); }
const plantaDe = pav => MAPA_PL[pav] || (PLANTAS[pav] ? pav : null);
// o que perguntar depois do local: apartamentos, opções do local (Elevador: Esquerda/Direita) ou nada
const opcoesDo = local => ((L.local.find(x => x.valor === local) || {}).extra || {}).opcoes || [];
const EQUIPE = { proprio: 'Próprio', terceiro: 'Terceiro' };
const rotResp = p => p.disciplina + (p.responsavel_nome ? ' → ' + p.responsavel_nome + (p.equipe ? ' (' + EQUIPE[p.equipe] + ')' : '') : p.equipe ? ' → ' + EQUIPE[p.equipe] : '');
const rotLocal = p => [p.pavimento, p.local_tipo === 'Apartamento' ? (p.unidade ? 'Apto ' + p.unidade : 'Apartamento') : [p.local_tipo, p.unidade].filter(Boolean).join(' '), p.comodo].filter(Boolean).join(SEP);
const TUDO = '*, pendencia_fotos(*), pendencia_eventos(*)';
const incompleta = p => !String(p.descricao || '').trim();
const vencida = p => !!p.prazo && (p.status === 'aberta' || p.status === 'em_correcao') && p.prazo < hoje();
// junta o que veio do servidor com o que ainda está na fila deste aparelho
function itens() {
  const m = new Map(), abertas = new Set(PEND.map(p => p.id));
  for (const p of PEND.concat(FECH.filter(x => !abertas.has(x.id)))) m.set(p.id, Object.assign({}, p, { fotos: (p.pendencia_fotos || []).map(f => ({ id: f.id, tipo: f.tipo, caminho: f.caminho, em: f.criado_em, tirada_em: f.tirada_em || null, endereco: f.endereco || null, lat: f.lat ?? null, lng: f.lng ?? null })), eventos: (p.pendencia_eventos || []).slice() }));
  for (const op of FILA) {
    let p = m.get(op.id);
    if (op.op === 'criar' && !p) { const st = op.row.status === 'avaliacao' ? 'avaliacao' : 'aberta'; p = Object.assign(clone(op.row), { id: op.id, numero: null, status: st, criado_por: NV.usuario.email, criado_em: op.em, fotos: [], eventos: [{ em: op.em, por: NV.usuario.email, acao: 'criada', para: st }] }); m.set(op.id, p); }
    if (!p) continue;
    p._fila = true; if (op.erro) p._erro = op.erro;
    if (op.op === 'editar') Object.assign(p, op.campos);
    if (op.op === 'criar' || op.op === 'fotos' || op.op === 'reinspecao') for (const f of op.fotos || []) p.fotos.push({ fid: f.fid, tipo: f.tipo, local: true, em: op.em, tirada_em: f.tirada_em || op.em });
    if (op.op === 'reinspecao') { p.eventos.push({ em: op.em, por: NV.usuario.email, acao: 'reinspecao', de: p.status, para: op.resultado, comentario: op.comentario, local: true });
      p.status = op.resultado === 'resolvida' || op.resultado === 'sem_correcao' ? 'fechada' : p.status === 'corrigida' ? 'aberta' : p.status; p.sem_correcao = op.resultado === 'sem_correcao'; if (op.resultado === 'continua' && op.prazo) p.prazo = op.prazo; }
    if (op.op === 'status' && op.para === 'recusada') { m.delete(op.id); continue; }
    if (op.op === 'status') { p.eventos.push({ em: op.em, por: NV.usuario.email, acao: 'status', de: p.status, para: op.para, comentario: op.comentario, local: true }); p.status = op.para; }
    if (op.op === 'semcorrecao') { p.eventos.push({ em: op.em, por: NV.usuario.email, acao: 'status', de: p.status, para: 'sem_correcao', comentario: op.comentario, local: true }); p.status = 'fechada'; p.sem_correcao = true; }
    if (op.op === 'status') p.sem_correcao = false;
    if (op.op === 'tirarseg') p.seguranca = false;
    if (op.op === 'comentario') p.eventos.push({ em: op.em, por: NV.usuario.email, acao: 'comentario', comentario: op.texto, local: true });
    if (op.op === 'excluir') m.delete(op.id);
  }
  return [...m.values()];
}
// cada item da fila diz de quem é e de qual obra. Os guardados por versões antigas não dizem: completa só o que é certeza
async function identificar(ops) {
  const copias = (await idbAll('cache', true)).filter(([, c]) => c && c.PEND);
  const contas = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('mr_acesso_')) contas.push(k.slice(10)); } } catch (e) {}
  for (const o of ops) {
    if (!o.obra) { const irma = ops.find(x => x.id === o.id && x.obra), com = o.op === 'criar' ? (o.row.responsavel ? copias.filter(([, c]) => (c.FUNC || []).some(x => x.id === o.row.responsavel)) : copias) : copias.filter(([, c]) => c.PEND.some(p => p.id === o.id));
      if (irma) o.obra = irma.obra; else if (com.length === 1) o.obra = com[0][0]; }
    if (!o.por && contas.length === 1 && contas[0] === euEmail()) o.por = contas[0];
    await idbPut('fila', o.k, o);
  }
}
const SAIU = new Set();   // já enviados nesta página (uma leitura da fila feita antes não traz de volta)
async function carregarFila() {
  const todas = (await idbAll('fila')).filter(o => !SAIU.has(o.k)).sort((a, b) => a.seq - b.seq), eu = euEmail(), sem = todas.filter(o => !o.obra || !o.por);
  if (sem.length) await identificar(sem);
  ENVIAR = todas.filter(o => o.obra && o.por === eu); FILA = ENVIAR.filter(o => o.obra === OBRA);
  DUVIDA = todas.filter(o => (!o.obra || !o.por) && !(o.naoE || []).includes(eu)); DE_OUTROS = todas.filter(o => o.por && o.por !== eu);
}
let SEQ = Date.now();
async function enfileirar(op) { op.k = op.k || uuid(); op.obra = OBRA; op.por = euEmail(); op.seq = ++SEQ; op.em = op.em || new Date().toISOString(); await idbPut('fila', op.k, op); await carregarFila(); render(); sincronizar(); }

async function carregarServidor() {
  const [lp, lc, lo, lpend, lpl, lfu, lnf] = await Promise.all([
    sb.from('pend_listas').select('tipo,valor,ordem,extra').order('ordem'),
    sb.from('pend_config').select('pavimentos,regras,listas').eq('obra', OBRA).maybeSingle(),
    NV.obras.obter(OBRA),
    NV.todas(() => sb.from('pendencias').select(TUDO).eq('obra', OBRA).neq('status', 'fechada').order('numero', { ascending: false }).order('id')),
    sb.from('pend_plantas').select('pavimento,caminho,bb,w,h,modelo,elevacao').eq('obra', OBRA),
    sb.from('pend_funcionarios').select('id,nome,cargos,equipe,email,ativo').eq('obra', OBRA).order('nome'),
    sb.from('pendencias').select('id', { count: 'exact', head: true }).eq('obra', OBRA).eq('status', 'fechada')
  ]);
  FUNC = lfu.error ? [] : (lfu.data || []);   // sem a tabela ainda: sem lista de funcionários
  // modificações do apartamento (quem pode ver; banco sem a tabela: nenhuma)
  try { const r = await sb.from('personalizacoes').select('id,numero,pavimento,unidade,comodo,titulo,status').eq('obra', OBRA).in('status', ['solicitada', 'aprovada', 'executada', 'conferida']); PERSZ = r.error ? [] : (r.data || []); } catch (e) { PERSZ = []; }
  // banco sem a altura das plantas: lê sem ela
  let pls = lpl; if (pls.error) pls = await sb.from('pend_plantas').select('pavimento,caminho,bb,w,h,modelo').eq('obra', OBRA);
  // banco sem as colunas novas (regras/listas): lê só os pavimentos
  let cfg = lc;
  if (cfg.error) { cfg = await sb.from('pend_config').select('pavimentos').eq('obra', OBRA).maybeSingle(); }
  for (const r of [lp, cfg, lpend]) if (r.error) throw r.error;
  PLANTAS = {}; if (!pls.error) for (const x of pls.data || []) PLANTAS[x.pavimento] = x;
  if (!lo) { const e = new Error('obra não encontrada'); e.naoTem = true; throw e; }
  const c = cfg.data || {};
  L = LO.efetivas(LO.deTabela(lp.data), c.listas || null);
  CFG = { pavimentos: (c.pavimentos && c.pavimentos.length) ? c.pavimentos : PAV_PADRAO, regras: LO.normRegras(c.regras) };
  OBRA_NOME = lo.nome; PEND = lpend.data || []; N_FECH = lnf.error ? null : lnf.count; FECH_FALHOU = false; ligarPlantas();
  const abertas = new Set(PEND.map(p => p.id)); FECH = FECH.filter(p => !abertas.has(p.id));
  // a que está aberta na tela, as da reinspeção em andamento e as que este aparelho acabou de mudar podem ter sido fechadas
  const ses = riLer(), ver = [...new Set([$('ovl').dataset.det, ...((ses && ses.ids) || []), ...TOCADAS])].filter(id => id && !abertas.has(id));
  if (ver.length) await buscarPor(ver); TOCADAS.clear();
  if (FECH_OK) await atualizarFech();
  await idbPut('cache', OBRA, { L, CFG, PEND, N_FECH, PLANTAS, FUNC, PERSZ, OBRA_NOME, em: new Date().toISOString() });
}
/* fechadas: são quase todas com o tempo, então só vêm quando alguém pede (filtro, resumo, PDF, ficha) */
const TOCADAS = new Set();
async function buscarPor(ids) {
  for (let i = 0; i < ids.length; i += 100) {
    const parte = ids.slice(i, i + 100), { data, error } = await sb.from('pendencias').select(TUDO).eq('obra', OBRA).in('id', parte); if (error) throw error;
    FECH = FECH.filter(p => !parte.includes(p.id)).concat(data);
  }
}
// lista das fechadas sem fotos nem histórico (_leve); depois da primeira vez, só as que mudaram
async function atualizarFech() {
  const ate = FECH_ATE, r = await NV.todas(() => { const q = sb.from('pendencias').select('*').eq('obra', OBRA).eq('status', 'fechada'); return (ate ? q.gt('atualizado_em', ate) : q).order('id'); });
  if (r.error) throw r.error;
  const novas = new Set(r.data.map(p => p.id));
  FECH = FECH.filter(p => !novas.has(p.id) && (ate || p.status !== 'fechada')).concat(r.data.map(p => Object.assign(p, { _leve: true })));
  for (const p of r.data) if (!FECH_ATE || p.atualizado_em > FECH_ATE) FECH_ATE = p.atualizado_em;
  // alguma saiu da lista (lixeira, mudou o acesso): lê todas de novo
  if (ate && N_FECH != null && FECH.filter(p => p.status === 'fechada').length !== N_FECH) { FECH_ATE = null; return atualizarFech(); }
  if (r.data.length || !ate) await idbPut('cache', 'fech:' + OBRA, { FECH, FECH_ATE });
}
let buscandoFech = null;
function pedirFech() {
  if (FECH_OK) return Promise.resolve(true);
  return buscandoFech || (buscandoFech = (async () => {
    const c = await idbGet('cache', 'fech:' + OBRA), tem = new Set(PEND.concat(FECH).map(p => p.id));
    if (c) { FECH = FECH.concat(c.FECH.filter(p => !tem.has(p.id))); FECH_ATE = c.FECH_ATE; }
    try { if (!navigator.onLine) throw new Error('sem sinal'); await atualizarFech(); FECH_OK = true; }
    catch (e) { console.warn(e); FECH_OK = !!c; FECH_FALHOU = !c; }
    return FECH_OK;
  })().finally(() => { buscandoFech = null; }));
}
// traz fotos e histórico das que vieram só na lista, e devolve as mesmas já completas
async function completar(arr) {
  const f = arr.filter(p => p._leve).map(p => p.id); if (!f.length) return arr;
  await buscarPor(f); const ids = new Set(arr.map(p => p.id)); return itens().filter(p => ids.has(p.id));
}
const nFechadas = its => { const v = its.filter(p => p.status === 'fechada'); return FECH_OK || N_FECH == null ? v.length : N_FECH + v.filter(p => PEND.some(x => x.id === p.id)).length; };
const avisoFech = () => FECH_OK ? '' : FECH_FALHOU ? '<div class="aviso">Não deu para buscar as fechadas agora. Elas aparecem aqui quando o sinal voltar.</div>' : '<p class="muted" style="margin:0">Buscando as fechadas…</p>';
async function carregarCache() {
  const c = await idbGet('cache', OBRA); if (!c) return false;
  L = LO.normListas(c.L); CFG = c.CFG; CFG.regras = LO.normRegras(CFG.regras); PEND = c.PEND; PLANTAS = c.PLANTAS || {}; FUNC = c.FUNC || []; PERSZ = c.PERSZ || []; OBRA_NOME = c.OBRA_NOME; ligarPlantas();
  // cópia de versão antiga: as fechadas vinham juntas
  const fe = PEND.filter(p => p.status === 'fechada'); N_FECH = c.N_FECH ?? null;
  if (!('N_FECH' in c)) { PEND = PEND.filter(p => p.status !== 'fechada'); FECH = fe; FECH_ATE = fe.map(p => p.atualizado_em || '').sort().pop() || null; FECH_OK = true; }
  return c.em;
}
// imagem da planta: baixa uma vez e guarda no aparelho (funciona sem sinal)
async function urlPlanta(pl) {
  if (!pl) return null; const k = 'planta:' + pl.caminho;
  if (URLS.has(k)) return URLS.get(k);
  let b = await idbGet('blobs', k);
  if (!b && navigator.onLine) { try { const { data, error } = await sb.storage.from('arquivos').download(pl.caminho); if (!error && data) { b = data; await idbPut('blobs', k, b); } } catch (e) {} }
  if (!b) return null; const u = URL.createObjectURL(b); URLS.set(k, u); return u;
}

/* ======================= envio da fila ======================= */
let sincronizando = false;
const jaExiste = e => e && (String(e.code) === '23505' || String(e.statusCode) === '409' || /already exists|duplicate/i.test(e.message || ''));
async function enviarFotos(op) {
  for (const f of op.fotos || []) {
    if (f.ok) continue;
    const b = await idbGet('blobs', f.fid); const caminho = 'pendencias/' + op.obra + '/' + op.id + '/' + f.fid + '.jpg';
    if (!b) throw new Error('uma foto não está mais neste aparelho. Descarte esta alteração e registre de novo com a foto.');
    { const { error } = await sb.storage.from((window.MAPA_CONFIG || {}).bucket || 'arquivos').upload(caminho, b, { contentType: 'image/jpeg', upsert: false }); if (error && !jaExiste(error)) throw error; }
    const row = { id: f.fid, pendencia: op.id, tipo: f.tipo, caminho };
    if (f.tirada_em) Object.assign(row, { tirada_em: f.tirada_em, lat: f.lat, lng: f.lng, precisao: f.precisao, endereco: f.endereco });
    let { error: e2 } = await sb.from('pendencia_fotos').insert(row);
    if (e2 && row.tirada_em && /tirada_em|lat|lng|precisao|endereco|column/i.test(e2.message || '')) { ['tirada_em', 'lat', 'lng', 'precisao', 'endereco'].forEach(k => delete row[k]); ({ error: e2 } = await sb.from('pendencia_fotos').insert(row)); }
    if (e2 && !jaExiste(e2)) throw e2;
    f.ok = true; await idbPut('fila', op.k, op);
    { const u = URLS.get(f.fid); URLS.delete(f.fid); if (u) URLS.set(caminho, u); await idbDel('blobs', f.fid); }
  }
}
// banco ainda sem as colunas novas (falta rodar banco.sql): envia sem elas
const semEquipe = e => /equipe|responsavel/i.test((e && e.message) || '');
const tiraNovas = (r, e) => { const m = (e && e.message) || ''; if (/responsavel/i.test(m)) { delete r.responsavel; delete r.responsavel_nome; } if (/equipe/i.test(m)) delete r.equipe; };
// a resposta do envio anterior pode ter se perdido: antes de repetir, confere no histórico se já entrou
async function jaEntrou(op, acao, para, texto) {
  const q = () => sb.from('pendencia_eventos').select('id,por,acao,para,comentario').eq('pendencia', op.id).order('id', { ascending: false });
  if (op.antes == null) { const { data, error } = await q().limit(1); if (error) throw error; op.antes = data.length ? data[0].id : 0; await idbPut('fila', op.k, op); return false; }
  const { data, error } = await q().gt('id', op.antes); if (error) throw error;
  return data.some(e => e.acao === acao && (!para || e.para === para) && String(e.por).toLowerCase() === op.por && String(e.comentario || '') === String(texto || '').trim());
}
// compara valores vindos do banco e da tela (ordem das chaves e vazio não contam)
const canon = v => v == null || v === '' || (Array.isArray(v) && !v.length) ? '' : Array.isArray(v) ? '[' + v.map(canon).join('|') + ']' : typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => k + ':' + canon(v[k])).join('|') + '}' : String(v);
const CAMPO = { pavimento: 'o pavimento', local_tipo: 'o local', unidade: 'o local', comodo: 'o cômodo', ponto: 'o ponto na planta', tipo: 'o tipo de problema', disciplina: 'o ofício', equipe: 'a equipe', responsavel: 'quem corrige', responsavel_nome: 'quem corrige', prioridade: 'a prioridade', seguranca: 'a marca de segurança', descricao: 'a descrição', bloqueios: 'os serviços travados', prazo: 'o prazo', observacoes: 'as observações' };
// campos que só fazem sentido juntos: mexeu em um, confere todos
const JUNTOS = [['disciplina', 'responsavel', 'responsavel_nome', 'equipe'], ['pavimento', 'local_tipo', 'unidade', 'comodo', 'ponto']];
async function enviarEdicao(op) {
  if (!op.forcar) {
    const { data: at, error } = await sb.from('pendencias').select('*').eq('id', op.id).maybeSingle(); if (error) throw error;
    if (!at) throw new Error('esta pendência não está mais disponível para você.');
    const mud = op.base ? Object.keys(op.base).filter(k => k in at && canon(at[k]) !== canon(op.base[k]) && canon(at[k]) !== canon(k in op.campos ? op.campos[k] : op.base[k]))
      : Date.parse(at.atualizado_em) > Date.parse(op.em) && at.atualizado_por !== op.por ? Object.keys(op.campos).filter(k => k in at && canon(at[k]) !== canon(op.campos[k])) : [];
    if (mud.length) { op.conflito = true; throw new Error(nomeDe(at.atualizado_por) + ' mudou ' + [...new Set(mud.map(k => CAMPO[k] || k))].join(', ') + ' enquanto você editava.'); }
  }
  const c = Object.assign({}, op.campos), gravar = () => sb.from('pendencias').update(c).eq('id', op.id).select('id');
  let { data, error } = await gravar();
  for (let k = 0; k < 2 && error && semEquipe(error); k++) { tiraNovas(c, error); ({ data, error } = await gravar()); }
  if (error) throw error;
  if (!data.length) throw new Error('você não pode mais mudar esta pendência.');
}
// o código faz o banco ignorar a repetição quando só a resposta se perdeu
async function comCodigo(op, fn, dados) {
  const r = await sb.rpc(fn, Object.assign({ p_codigo: op.k }, dados));
  return r.error && r.error.code === 'PGRST202' ? sb.rpc(fn, dados) : r;   // banco ainda sem o código
}
async function executar(op) {
  if (op.op === 'criar') {
    if (!op.criada) { const row = Object.assign({ id: op.id, obra: op.obra, criado_em: op.em }, op.row);
      let { error } = await sb.from('pendencias').insert(row);
      for (let k = 0; k < 2 && error && semEquipe(error); k++) { tiraNovas(row, error); ({ error } = await sb.from('pendencias').insert(row)); }
      if (error && !jaExiste(error)) throw error; op.criada = true; await idbPut('fila', op.k, op); }
    await enviarFotos(op);
  } else if (op.op === 'fotos') await enviarFotos(op);
  else if (op.op === 'editar') await enviarEdicao(op);
  else if (op.op === 'reinspecao') { await enviarFotos(op); if (await jaEntrou(op, 'reinspecao', op.resultado, op.comentario)) return;
    const pr = { p_id: op.id, p_resultado: op.resultado, p_comentario: op.comentario || null, p_prazo: op.prazo || null };
    const { error } = await comCodigo(op, 'pendencia_reinspecionar', pr);
    if (error) { if (/pendencia_reinspecionar|reinspecao|schema cache/i.test(error.message || '')) error.message = 'Falta atualizar o banco (rode o banco.sql no Supabase) para registrar reinspeções.'; throw error; } }
  else if (op.op === 'status') { const { error } = await sb.rpc('pendencia_mudar', { p_id: op.id, p_para: op.para, p_comentario: op.comentario || null }); if (error) throw error; }
  else if (op.op === 'semcorrecao') { if (await jaEntrou(op, 'status', 'sem_correcao', op.comentario)) return; const { error } = await sb.rpc('pendencia_fechar_sem_correcao', { p_id: op.id, p_motivo: op.comentario });
    if (error) { if (/pendencia_fechar_sem_correcao|schema cache/i.test(error.message || '')) error.message = 'Falta atualizar o banco (rode o banco.sql no Supabase) para fechar sem correção.'; throw error; } }
  else if (op.op === 'tirarseg') { const { error } = await sb.rpc('pendencia_tirar_seguranca', { p_id: op.id, p_motivo: op.comentario }); if (error) { if (error.code === 'PGRST202') error.message = 'Falta atualizar o banco (rode o banco.sql no Supabase) para tirar a marca de segurança.'; throw error; } }
  else if (op.op === 'comentario') { if (await jaEntrou(op, 'comentario', null, op.texto)) return; const { error } = await comCodigo(op, 'pendencia_comentar', { p_id: op.id, p_texto: op.texto }); if (error) throw error; }
  else if (op.op === 'excluir') { const { error } = await sb.rpc('pendencia_excluir', { p_id: op.id }); if (error) throw error; }   // vai para a lixeira (30 dias)
}
async function sincronizar() {
  if (sincronizando || !navigator.onLine || !ENVIAR.length) { status(); return; }
  sincronizando = true; status();
  let mudou = false; const travadas = new Set();
  const enviar = async () => {
    // outra pessoa entrou por outra aba: o envio sairia no nome dela
    const { data } = await comPrazo(sb.auth.getSession(), 15000, 'conferir quem está usando');
    if (!data.session || String(data.session.user.email).toLowerCase() !== euEmail()) return;
    // uma operação com erro segura as seguintes da mesma pendência; o que entrar na fila durante o envio sai na mesma volta
    for (let op; (op = ENVIAR.find(o => !SAIU.has(o.k) && !travadas.has(o.id)));) {
      try {
        const g = await noIdb((d, res, rej) => { const q = d.transaction('fila').objectStore('fila').getKey(op.k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
        if (!g.ok || g.v != null) { delete op.erro; delete op.conflito; await executar(op); }   // sem a chave: outra aba já enviou
        SAIU.add(op.k); TOCADAS.add(op.id); await idbDel('fila', op.k); mudou = true;
      } catch (e) {
        if (semRede(e)) break;
        op.erro = (e && e.message) || 'erro'; await idbPut('fila', op.k, op); travadas.add(op.id); console.warn('envio', op, e);
        if (op.conflito) toast('Sua alteração não foi salva: ' + op.erro + ' Abra a pendência para decidir.', 9000);
      }
    }
  };
  // uma aba envia por vez, senão o mesmo item sairia duas vezes
  try { if (navigator.locks) await navigator.locks.request('pend-envio', { ifAvailable: true }, l => l ? enviar() : null); else await enviar(); }
  catch (e) { console.warn(e); } finally { sincronizando = false; }
  await carregarFila();
  if (mudou) { try { await carregarServidor(); } catch (e) { console.warn(e); } }
  render(); reabrirDetalhe();
}
// a ficha aberta acompanha o que chegou do servidor
function reabrirDetalhe() { const o = $('ovl'); if (o.hidden || !o.dataset.det || o.dataset.form) return; const c = $('dCom'), t = c && c.value, foco = c && document.activeElement === c; detalhe(o.dataset.det, true); if (t && $('dCom')) { $('dCom').value = t; if (foco) $('dCom').focus(); } }
function status() {
  const n = ENVIAR.length, err = ENVIAR.filter(o => o.erro).length, ch = $('modeChip');
  ch.classList.toggle('off', !navigator.onLine);
  // só aparece quando importa: sem sinal, enviando, ou com algo na fila
  ch.hidden = navigator.onLine && !n && !sincronizando;
  ch.textContent = (navigator.onLine ? (sincronizando ? 'Enviando…' : 'Online') : 'Sem sinal') + (n ? ', ' + n + ' aguardando envio' : '') + (err ? ', ' + err + ' com erro' : '');
}
window.addEventListener('online', () => { status(); sincronizar(); recarregar(); });
window.addEventListener('offline', status);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { sincronizar(); recarregar(); } });
let rt = null;
function recarregar() { clearTimeout(rt); rt = setTimeout(() => AppObra.quandoVisivel(recarregarJa), 400); }
async function recarregarJa() {
  if (!navigator.onLine || sincronizando || (!$('ovl').hidden && $('ovl').dataset.form)) return;
  try { await carregarServidor(); render(); reabrirDetalhe(); } catch (e) { console.warn(e); }
}

/* ======================= telas ======================= */
function render() {
  status(); if (TELA) return TELA.render();
  const m = $('main');
  const its = itens();
  const nf = its.filter(p => p._fila).length;
  const temPlantas = Object.keys(PLANTAS).length > 0; if (TAB === 'planta' && !temPlantas) TAB = 'lista';
  const muitas = NV && NV.podeVer && ['risco', 'concretagem', 'fachada'].some(f => NV.podeVer(f));
  m.innerHTML = `<nav class="crumbs" aria-label="Caminho"><a href="index.html">Obras</a><span>›</span>${muitas ? `<a href="index.html?obra=${encodeURIComponent(OBRA)}">${esc(OBRA_NOME)}</a>` : `<span>${esc(OBRA_NOME)}</span>`}<span>›</span><span>Pendências</span><button type="button" class="pdfb so-cel" id="bPdf2"><svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M5 2.5h6.5L15 6v11.5H5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M11.5 2.5V6H15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M10 8.5v6m-2.6-2.6L10 14.5l2.6-2.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>Exportar PDF</button></nav>
    <div class="tabs"><div class="seg">${[['lista', 'Lista'], temPlantas ? ['planta', 'Planta'] : null, ['resumo', 'Resumo']].filter(Boolean).map(([k, r]) => `<button type="button" class="tab" data-tab="${k}" aria-pressed="${TAB === k}">${r}</button>`).join('')}</div><span class="sp"></span><button type="button" class="pdfb" id="bPdf"><svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M5 2.5h6.5L15 6v11.5H5z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M11.5 2.5V6H15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M10 8.5v6m-2.6-2.6L10 14.5l2.6-2.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>Exportar PDF</button></div>
    ${!navigator.onLine ? '<div class="aviso">Sem sinal: o que você registrar fica guardado neste aparelho e é enviado quando a conexão voltar.</div>' : ''}
    ${FILA.some(o => o.erro) ? `<div class="aviso">Algumas alterações não foram aceitas pelo banco. Abra a pendência marcada com “erro ao enviar” para ver o motivo.</div>` : ''}
    ${DUVIDA.length ? `<div class="aviso">Este aparelho guarda ${new Set(DUVIDA.map(o => o.id)).size} registro(s) ainda não enviado(s), sem dizer de quem é ou de qual obra. <button type="button" class="btn sm" id="bDuv">Conferir</button></div>` : ''}
    ${DE_OUTROS.length ? `<div class="aviso info">Há registros de ${esc([...new Set(DE_OUTROS.map(o => nomeDe(o.por)))].join(', '))} guardados neste aparelho. Eles são enviados quando essa pessoa entrar aqui com a conta dela.</div>` : ''}
    <div id="tabBody"></div>`;
  if ($('bDuv')) $('bDuv').onclick = formDuvida;
  // resumo e filtros com fechadas: busca na hora
  if ((TAB === 'resumo' || F.st.has('fechada')) && !FECH_OK && !FECH_FALHOU && !buscandoFech) pedirFech().then(render);
  m.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { TAB = b.dataset.tab; render(); });
  $('bPdf').onclick = $('bPdf2').onclick = formRelatorio;
  if (TAB === 'resumo') renderResumo(its); else if (TAB === 'planta') renderPlanta(its); else renderLista(its);
  $('fab').hidden = !podeCriar();
}

// registros guardados por versões antigas: a pessoa diz se são dela e de qual obra
async function formDuvida() {
  const obras = (await idbAll('cache', true)).filter(([, c]) => c && c.PEND).map(([k, c]) => [k, c.OBRA_NOME || k]);
  const ids = [...new Set(DUVIDA.map(o => o.id))], OPS = { fotos: 'Fotos', editar: 'Edição', status: 'Mudança de situação', reinspecao: 'Reinspeção', comentario: 'Comentário', semcorrecao: 'Fechada sem correção', excluir: 'Exclusão' };
  if (!ids.length) { closeSheet(); return; }
  openSheet('Registros guardados neste aparelho', ids.map(id => { const os = DUVIDA.filter(o => o.id === id), c = os.find(o => o.op === 'criar'), o = os.find(x => x.obra), fs = os.flatMap(x => x.fotos || []);
    return `<div class="box" data-duv="${esc(id)}"><b>${esc(c ? c.row.descricao || c.row.tipo : os.map(x => OPS[x.op] || x.op).join(', '))}</b><span class="muted">${esc(c ? rotLocal(c.row) : '')} ${fmtDH(os[0].em)}</span>
      ${fs.length ? `<div class="fotos">${fs.map(f => `<span class="ft"><img data-zoom alt="Foto" hidden data-foto='${esc(JSON.stringify({ fid: f.fid, local: true }))}'></span>`).join('')}</div>` : ''}
      <label class="fld"><span class="l">Obra</span><select>${o ? '' : '<option value="">Escolha…</option>'}${obras.filter(([k]) => !o || k === o.obra).map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('') || `<option value="${esc(o ? o.obra : OBRA)}">${esc(o ? o.obra : OBRA_NOME)}</option>`}</select></label>
      <div class="acts"><button type="button" class="btn sm" data-meu>É meu, enviar</button><button type="button" class="btn sm ghost" data-nao>Não é meu</button></div></div>`; }).join(''), '');
  pintarFotos($('ovlB'));
  $('ovlB').querySelectorAll('[data-duv]').forEach(b => { const os = DUVIDA.filter(o => o.id === b.dataset.duv);
    const fim = async () => { for (const o of os) await idbPut('fila', o.k, o); await carregarFila(); render(); sincronizar(); formDuvida(); };
    b.querySelector('[data-meu]').onclick = () => { const v = b.querySelector('select').value; if (!v) { toast('Escolha a obra.'); return; } os.forEach(o => { o.obra = v; o.por = euEmail(); }); fim(); };
    b.querySelector('[data-nao]').onclick = () => { os.forEach(o => { o.naoE = (o.naoE || []).concat(euEmail()); }); fim(); }; });
}

// situação: um grupo por vez ("Em andamento" = tudo que não foi fechado)
// na nova, sugestão para avaliar não conta como aberta
const ANDAMENTO = NOVA ? ['aberta', 'em_correcao', 'corrigida'] : ['avaliacao', 'aberta', 'em_correcao', 'corrigida'];
const SIT = [['andamento', NOVA ? 'Abertas' : 'Em andamento', ANDAMENTO], ['aberta', NOVA ? 'Não começadas' : 'Abertas', ['aberta']], ['em_correcao', 'Em correção', ['em_correcao']], ['avaliacao', 'Em avaliação', ['avaliacao']], ['corrigida', 'Corrigidas', ['corrigida']], ['fechada', 'Fechadas', ['fechada']], ['todas', 'Todas', ST_ORD]];
const SIT_TXT = { andamento: 'em andamento', aberta: 'abertas', em_correcao: 'em correção', avaliacao: 'em avaliação', corrigida: 'corrigidas', fechada: 'fechadas', todas: '' };
const sitAtual = () => { const k = SIT.find(s => s[2].length === F.st.size && s[2].every(x => F.st.has(x))); return k ? k[0] : ''; };
const ORDENS = { pri: 'Prioridade', prazo: 'Prazo', recentes: 'Recentes', apto: 'Apartamento' };
// apartamento 712 -> final 12, andar 7; o que não é apartamento numerado vai para o fim
const iPav = n => { const i = ((CFG && CFG.pavimentos) || []).findIndex(x => x.nome === n); return i < 0 ? 999 : i; };
const aptoNum = p => { const m = /(\d{3,4})\s*$/.exec(String(p.unidade || '').trim()); return m ? +m[1] : null; };
const ORDEM = {
  pri: (a, b) => (+vencida(b) - +vencida(a)) || PRI_ORD.indexOf(a.prioridade) - PRI_ORD.indexOf(b.prioridade) || String(a.prazo || '9').localeCompare(String(b.prazo || '9')) || (b.numero || 1e9) - (a.numero || 1e9),
  prazo: (a, b) => String(a.prazo || '9').localeCompare(String(b.prazo || '9')) || PRI_ORD.indexOf(a.prioridade) - PRI_ORD.indexOf(b.prioridade),
  recentes: (a, b) => String(b.criado_em || '').localeCompare(String(a.criado_em || '')),
  // finais 01, 02… 12; dentro do mesmo final, do andar mais baixo para o mais alto
  apto: (a, b) => { const x = aptoNum(a), y = aptoNum(b);
    if (x == null || y == null) return (x == null) - (y == null) || iPav(a.pavimento) - iPav(b.pavimento) || (a.numero || 1e9) - (b.numero || 1e9);
    return x % 100 - y % 100 || Math.floor(x / 100) - Math.floor(y / 100) || (a.numero || 1e9) - (b.numero || 1e9); }
};
const semAc = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function filtrar(its) {
  const q = semAc(F.q).split(/\s+/).filter(Boolean), texto = p => semAc([p.numero ? '#' + p.numero : '', p.descricao, p.local_tipo === 'Apartamento' ? 'apto' : '', p.unidade, p.comodo, p.tipo, p.disciplina, p.responsavel_nome, EQUIPE[p.equipe] || '', p.local_tipo, p.pavimento, p.observacoes].join(' '));
  // quem sugeriu acha a própria sugestão, mesmo fora das abertas
  const mostraSug = (F.fila || F.minhas) && sitAtual() === 'andamento';
  return its.filter(p => (F.st.has(p.status) || mostraSug && p.status === 'avaliacao') && (!F.pav || p.pavimento === F.pav) && (!F.disc || p.disciplina === F.disc) && (!F.resp || (F.resp === '-' ? !p.responsavel_nome : p.responsavel_nome === F.resp)) && (!F.paraMim || paraMim(p)) && (!F.meu || doMeu(p)) && (!F.tipo || p.tipo === F.tipo) && (!F.pri || p.prioridade === F.pri)
    && (!F.blq || (p.bloqueios || []).length) && (!F.inc || incompleta(p)) && (!F.venc || vencida(p)) && (!F.segur || p.seguranca) && (!F.fila || p._fila) && (!F.minhas || minha(p))
    && (!q.length || (t => q.every(x => t.includes(x)))(texto(p))))
    .sort(ORDEM[F.ord] || ORDEM.pri);
}
function opcoes(vals, sel, todos) { return `<option value="">${todos}</option>` + vals.map(v => `<option ${v === sel ? 'selected' : ''}>${esc(v)}</option>`).join(''); }
const F_PADRAO = () => ({ st: new Set(ANDAMENTO), pav: '', disc: '', resp: '', tipo: '', pri: '', blq: false, inc: false, venc: false, segur: false, fila: false, minhas: false, paraMim: false, meu: sugere(), ord: 'pri' });
// o que está diferente do padrão (para "Limpar filtros" e "Filtros selecionados")
function filtrosAtivos() {
  const a = [], sel = (k, rot) => { if (F[k]) a.push([k, rot + F[k]]); };
  if (sitAtual() !== 'andamento') a.push(['st', (SIT.find(s => s[0] === sitAtual()) || [0, 'Situação'])[1]]);
  for (const [k, rot] of RAPIDOS) if (F[k] && !(k === 'meu' && sugere())) a.push([k, rot]);
  if (!F.meu && sugere()) a.push(['meu', 'Todas da obra']);
  sel('pav', ''); sel('disc', ''); if (F.resp) a.push(['resp', F.resp === '-' ? 'Sem funcionário' : F.resp]); sel('tipo', ''); if (F.pri) a.push(['pri', PRI[F.pri][0]]);
  return a;
}
const RAPIDOS = [['venc', 'Em atraso'], ['segur', 'De segurança'], ['blq', 'Com bloqueios'], ['minhas', 'Registradas por mim'], ['inc', 'Incompletas'], ['meu', 'Só as minhas'], ['paraMim', 'Escolhidas para mim'], ['fila', 'Aguardando envio']];
// os botões de filtro rápido (com a contagem)
function rapidosHtml(its, so) {
  const n = f => its.filter(p => (ANDAMENTO.includes(p.status) || f === minha && p.status === 'avaliacao') && f(p)).length;
  const r = [];
  r.push(['venc', 'Em atraso', its.filter(vencida).length]);
  r.push(['blq', 'Com bloqueios', n(p => (p.bloqueios || []).length)]);
  if (sugere()) r.push(['meu', 'Só as minhas', n(doMeu)]);
  if (podeCriar()) r.push(['minhas', sugere() ? 'Sugeridas por mim' : 'Registradas por mim', n(minha)]);
  if (its.some(paraMim)) r.push(['paraMim', 'Escolhidas para mim', n(paraMim)]);
  r.push(['inc', 'Incompletas', n(incompleta)]);
  if (FILA.length) r.push(['fila', 'Aguardando envio', its.filter(p => p._fila).length]);
  return r.filter(([k]) => !so || so.includes(k) || F[k]).map(([k, rot, c]) => `<button type="button" class="chip" data-tg="${k}" aria-pressed="${!!F[k]}">${rot}${c ? ' <b>' + c + '</b>' : ''}</button>`).join('');
}
function selectsHtml(its, pre, so) {
  const usados = k => [...new Set(its.map(p => p[k]).filter(Boolean))];
  const pavs = CFG.pavimentos.map(x => x.nome).filter(n => usados('pavimento').includes(n)).concat(usados('pavimento').filter(n => !CFG.pavimentos.some(x => x.nome === n)));
  const resp = usados('responsavel_nome').sort();
  const s = (id, rot, html) => so && !so.includes(id) ? '' : `<label class="fs"><span>${rot}</span><select class="fsel${F[id] ? ' on' : ''}" data-f="${id}" aria-label="${rot}">${html}</select></label>`;
  return s('pav', 'Pavimento', opcoes(pavs, F.pav, pre ? 'Pavimento' : 'Todos'))
    + s('disc', 'Ofício', opcoes(usados('disciplina').sort(), F.disc, pre ? 'Ofício' : 'Todos'))
    + s('resp', 'Responsável', `<option value="">${pre ? 'Responsável' : 'Todos'}</option>${resp.map(v => `<option ${v === F.resp ? 'selected' : ''}>${esc(v)}</option>`).join('')}<option value="-" ${F.resp === '-' ? 'selected' : ''}>Sem funcionário escolhido</option>`)
    + s('tipo', 'Tipo', opcoes(usados('tipo').sort(), F.tipo, pre ? 'Tipo' : 'Todos'))
    + s('pri', 'Prioridade', `<option value="">${pre ? 'Prioridade' : 'Todas'}</option>${PRI_ORD.map(k => `<option value="${k}" ${F.pri === k ? 'selected' : ''}>${PRI[k][0]}</option>`).join('')}`);
}
const ordemHtml = () => Object.entries(ORDENS).map(([k, v]) => `<option value="${k}" ${F.ord === k ? 'selected' : ''}>${v}</option>`).join('');
// liga os controles de filtro de uma caixa (lista ou janela de filtros)
function ligarFiltros(box, depois) {
  box.querySelectorAll('[data-sit]').forEach(x => x.onclick = () => { F.st = new Set(SIT.find(s => s[0] === x.dataset.sit)[2]); depois(); });
  box.querySelectorAll('select[data-sitsel]').forEach(x => x.onchange = () => { F.st = new Set(SIT.find(s => s[0] === x.value)[2]); depois(); });
  box.querySelectorAll('[data-tg]').forEach(x => x.onclick = () => { F[x.dataset.tg] = !F[x.dataset.tg]; depois(); });
  box.querySelectorAll('select[data-f]').forEach(x => x.onchange = () => { F[x.dataset.f] = x.value; depois(); });
  box.querySelectorAll('select[data-ord]').forEach(x => x.onchange = () => { F.ord = x.value; depois(); });
  box.querySelectorAll('[data-limpar]').forEach(x => x.onclick = () => { Object.assign(F, F_PADRAO()); depois(); });
  box.querySelectorAll('[data-tira]').forEach(x => x.onclick = () => { const k = x.dataset.tira; if (k === 'st') F.st = new Set(ANDAMENTO); else if (k === 'meu') F.meu = !F.meu; else F[k] = typeof F[k] === 'boolean' ? false : ''; depois(); });
}
const COMPLETANDO = new Set();
function renderLista(its) {
  const vis = filtrar(its), sit = sitAtual(), ativos = filtrosAtivos();
  const cnt = s => its.filter(p => p.status !== 'fechada' && s[2].includes(p.status)).length + (s[2].includes('fechada') ? nFechadas(its) : 0);
  // aparelho simples: mostra aos poucos (mudou o filtro, volta ao começo)
  const chave = JSON.stringify([F, [...F.st]]); if (renderLista.k !== chave) { renderLista.k = chave; renderLista.n = 60; } const tela = vis.slice(0, renderLista.n);
  const sitChips = SIT.filter(s => s[0] !== 'todas').map(s => `<button type="button" class="chip" data-sit="${s[0]}" aria-pressed="${sit === s[0]}">${s[1]} <b>${cnt(s)}</b></button>`).join('');
  // filtros que só estão na janela "Mais filtros" (contam no selo do botão)
  const escondidos = ativos.filter(([k]) => !['st', 'pav', 'disc', 'pri', 'venc'].includes(k)).length;
  const titulo = `${vis.length} ${vis.length === 1 ? 'pendência' : 'pendências'}${SIT_TXT[sit] ? ' ' + (vis.length === 1 ? SIT_TXT[sit].replace(/s$/, '').replace('abertas', 'aberta') : SIT_TXT[sit]) : ''}`;
  $('tabBody').innerHTML = `<div class="filtros">
      <div class="frow f1"><label class="busca"><svg viewBox="0 0 20 20" width="17" height="17" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M13 13l4.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg><input id="fQ" type="search" placeholder="Buscar por nº, apto ou descrição" value="${esc(F.q)}" aria-label="Buscar"></label>
        <select class="fsel so-pc${sit !== 'andamento' ? ' on' : ''}" data-sitsel aria-label="Situação">${SIT.map(x => `<option value="${x[0]}" ${sit === x[0] ? 'selected' : ''}>${x[1]} (${cnt(x)})</option>`).join('')}${sit ? '' : '<option selected disabled>Situação personalizada</option>'}</select>
        <span class="frow so-pc fsels">${selectsHtml(its, true, ['pav', 'disc', 'pri'])}</span>
        ${rapidosHtml(its, ['venc']).replace(/class="chip"/g, 'class="chip so-pc"')}
        <button type="button" class="btn ghost so-pc bFil" id="bFilPc">Mais filtros${escondidos ? ' <b>' + escondidos + '</b>' : ''}</button>
        <button type="button" class="btn ghost so-cel bFil" id="bFil">Filtros${ativos.length ? ' <b>' + ativos.length + '</b>' : ''}</button>
</div>
      <div class="frow so-cel rol">${sit !== 'andamento' ? `<button type="button" class="chip" data-tira="st" aria-pressed="true">${(SIT.find(s => s[0] === sit) || [0, 'Situação'])[1]} ✕</button>` : '<span class="chip" aria-pressed="true">Em andamento</span>'}${rapidosHtml(its, ['venc', 'blq', 'meu'])}</div>
    </div>
    <div class="lhead"><h2>${titulo}</h2><span class="lh-d so-pc">${ativos.length ? '<button type="button" class="lnk" data-limpar>Limpar filtros</button>' : ''}<select class="fsel ford" data-ord aria-label="Ordenar">${Object.entries(ORDENS).map(([k, v]) => `<option value="${k}" ${F.ord === k ? 'selected' : ''}>${v}</option>`).join('')}</select></span><button type="button" class="lnk so-cel" id="bOrd">${ORDENS[F.ord]}</button></div>
    ${(() => { const ses = riLer(); if (ses && ses.pav && ses.i < ses.ids.length) { const q = its.find(x => x.id === ses.ids[ses.i]);
        return `<div class="ri-bar and"><span>Reinspeção do <b>${esc(ses.pav)}</b> em andamento${SEP}parou em <b>${esc(q ? lugarDe(q) : '—')}</b> (${ses.i + 1} de ${ses.ids.length})</span><span style="display:flex;gap:6px"><button type="button" class="btn ghost" id="bReinspFim">Encerrar</button><button type="button" class="btn" id="bReinspCont">Continuar</button></span></div>`; }
      if (!F.pav) return ''; const rs = its.filter(x => x.pavimento === F.pav && podeReinsp(x)), hj = rs.filter(reinspHoje).length;
      return rs.length ? `<div class="ri-bar"><span><b>${rs.length}</b> pendência(s) para reinspecionar no ${esc(F.pav)}${hj ? SEP + '<b>' + hj + '</b> já reinspecionada(s) hoje' : ''}</span><button type="button" class="btn" id="bReinsp">Reinspecionar o andar</button></div>` : ''; })()}
    ${F.st.has('fechada') ? avisoFech() : ''}
    ${vis.length ? `<div class="lista">${tela.map(cardHtml).join('')}</div>${vis.length > tela.length ? `<button type="button" class="btn ghost" id="bMais">Mostrar mais (${tela.length} de ${vis.length})</button>` : ''}` : F.st.has('fechada') && !FECH_OK ? '' : `<div class="vazio"><h3>${its.length || N_FECH ? 'Nenhuma pendência com estes filtros' : 'Nenhuma pendência registrada'}</h3><p class="muted" style="margin:0">${its.length || N_FECH ? 'Mude ou limpe os filtros.' : podeCriar() ? 'Toque em “+ Nova pendência” para registrar a primeira.' : 'Quando houver pendências do seu ofício, elas aparecem aqui.'}</p>${ativos.length ? '<button type="button" class="btn ghost" data-limpar>Limpar filtros</button>' : ''}${F.q.trim() && !F.st.has('fechada') ? '<button type="button" class="btn ghost" data-sit="todas">Procurar também nas fechadas</button>' : ''}</div>`}`;
  const b = $('tabBody');
  if ($('bMais')) $('bMais').onclick = () => { renderLista.n += 60; render(); };
  // fechadas na tela ainda sem foto nem histórico: completa só estas
  const faltam = tela.filter(p => p._leve && !COMPLETANDO.has(p.id));
  if (faltam.length && navigator.onLine) { faltam.forEach(p => COMPLETANDO.add(p.id)); completar(faltam).then(() => { if (TAB === 'lista') render(); }).catch(e => console.warn(e)).finally(() => faltam.forEach(p => COMPLETANDO.delete(p.id))); }
  ligarFiltros(b, render);
  $('bFil').onclick = $('bFilPc').onclick = abrirFiltros; $('bOrd').onclick = abrirFiltros;
  $('fQ').oninput = e => { F.q = e.target.value; clearTimeout(renderLista.t); renderLista.t = setTimeout(() => { render(); const q = $('fQ'); if (q) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }, 250); };
  b.querySelectorAll('[data-p]').forEach(x => x.onclick = () => detalhe(x.dataset.p));
  if ($('bReinsp')) $('bReinsp').onclick = () => iniciarAndar(F.pav);
  if ($('bReinspCont')) $('bReinspCont').onclick = () => { const ses = riLer(); if (ses) formReinsp(ses.ids, ses.i); };
  if ($('bReinspFim')) $('bReinspFim').onclick = () => { if (confirm('Encerrar a reinspeção do andar? O que já foi salvo continua salvo.')) { const ses = riLer(); if (ses && ses.rasc) (ses.rasc.fotos || []).forEach(x => idbDel('blobs', x.fid).catch(() => {})); riGravar(null); render(); } };
  pintarFotos(b);
}
// celular: todos os filtros numa janela; cada mudança já vale para a lista atrás
function abrirFiltros() {
  const desenhar = () => {
    const its = itens(), sit = sitAtual(), ativos = filtrosAtivos(), n = filtrar(its).length;
    $('ovlB').innerHTML = `<div class="fld"><label for="fSit">Situação</label><select id="fSit" data-sitsel>${SIT.map(s => `<option value="${s[0]}" ${sit === s[0] ? 'selected' : ''}>${s[1]}</option>`).join('')}${sit ? '' : '<option selected disabled>Personalizada</option>'}</select></div>
      <div class="fld"><span class="l">Filtros rápidos</span><div class="frow">${rapidosHtml(its)}</div></div>
      <div class="fgrid">${selectsHtml(its, false).replace(/<label class="fs"><span>/g, '<label class="fld fs"><span class="l">')}<label class="fld fs"><span class="l">Ordenar por</span><select class="fsel" data-ord>${ordemHtml()}</select></label></div>
      ${ativos.length ? `<div class="fld"><span class="l">Filtros selecionados</span><div class="frow">${ativos.map(([k, r]) => `<button type="button" class="chip" aria-pressed="true" data-tira="${k}" aria-label="Tirar o filtro ${esc(r)}">${esc(r)} ✕</button>`).join('')}</div></div>` : ''}`;
    $('ovlF').innerHTML = `<button type="button" class="btn ghost" data-limpar>Limpar</button><button type="button" class="btn grande" id="fVer">Ver ${n} resultado${n === 1 ? '' : 's'}</button>`;
    ligarFiltros($('ovl'), () => { render(); desenhar(); });
    $('fVer').onclick = closeSheet;
  };
  openSheet('Filtros', '', ''); $('ovl').classList.add('filtros-ovl'); desenhar();
}
// quem corrige: funcionário (e se é de terceiro) ou só a equipe
const rotQuemCorrige = p => p.responsavel_nome ? p.responsavel_nome + (p.equipe === 'terceiro' ? ' (terceiro)' : '') : p.equipe === 'proprio' ? 'Equipe própria' : p.equipe === 'terceiro' ? 'Terceiro' : '';
function cardHtml(p) {
  const ft = (p.fotos || []).find(f => f.tipo === 'antes'), nb = (p.bloqueios || []).length;
  const quemC = [p.disciplina && p.disciplina !== A_DEFINIR ? p.disciplina : '', rotQuemCorrige(p)].filter(Boolean).join(SEP) || 'Ofício a definir';
  const prazo = p.status === 'fechada' ? '<span class="ok">Fechada</span>' : vencida(p) ? `<b class="ruim">Venceu em ${fmtD(p.prazo)}</b>` : p.prazo ? `Prazo ${fmtD(p.prazo)}` : '<span class="muted">Sem prazo</span>';
  return `<button class="card pri-${p.prioridade}" data-p="${esc(p.id)}">
    <span class="th"><span class="ph">sem foto</span>${ft ? `<img alt="" hidden data-foto='${esc(JSON.stringify(ft))}'>` : ''}${(p.fotos || []).length > 1 ? `<span class="n">${p.fotos.length}</span>` : ''}</span>
    <span class="cb">
      <span class="l0"><span class="num">${p.numero ? '#' + p.numero : 'nº pendente'}</span><span class="dot">·</span><span class="stt st-${stK(p)}">${stTxt(p)}</span>${incompleta(p) && p.status !== 'fechada' ? '<span class="dot">·</span><span class="inc">Incompleta</span>' : ''}</span>
      <span class="loc">${esc(rotLocal(p))}</span>
      <span class="sub">${esc(p.tipo)}</span>
      <span class="sub">${esc(quemC)}</span>
      ${(() => { const r = (p.eventos || p.pendencia_eventos || []).filter(e => e.acao === 'reinspecao').sort((a, c) => String(c.em).localeCompare(String(a.em)))[0];
        return r ? `<span class="sub ri-${r.para}">${r.para === 'resolvida' ? '✓ Resolvida' : r.para === 'sem_correcao' ? '⊘ Aceita sem correção' : '✗ Continua'} na reinspeção ${diaLocal(r.em) === hoje() ? 'de hoje' : 'de ' + fmtD(r.em).slice(0, 5)}${r.local ? SEP + 'aguardando envio' : ''}</span>` : ''; })()}
    </span>
    <span class="cr"><span class="prib pri-${p.prioridade}">${PRI[p.prioridade][0]}</span><span class="chev" aria-hidden="true">›</span></span>
    <span class="cft"><span>${prazo}${p._erro ? ' <span class="tag err">erro ao enviar</span>' : p._fila ? ' <span class="tag fila">aguardando envio</span>' : ''}</span>${nb ? `<span class="muted">Bloqueia ${nb} serviço${nb > 1 ? 's' : ''}</span>` : ''}</span>
  </button>`;
}

// as pendências de um pavimento sobre a planta (com os mesmos filtros de status da lista)
let PAV_PLANTA = '';
function renderPlanta(its) {
  const ligadas = new Set(CFG.pavimentos.map(x => plantaDe(x.nome)).filter(Boolean));
  const pavs = CFG.pavimentos.map(x => x.nome).filter(n => plantaDe(n)).concat(Object.keys(PLANTAS).filter(n => !ligadas.has(n) && !CFG.pavimentos.some(x => x.nome === n)));
  const cont = n => its.filter(p => p.pavimento === n && F.st.has(p.status)).length;
  if (!PAV_PLANTA || !plantaDe(PAV_PLANTA)) PAV_PLANTA = F.pav && plantaDe(F.pav) ? F.pav : (pavs.find(n => cont(n)) || pavs[0]);
  const KEY = plantaDe(PAV_PLANTA);
  const f0 = F.pav; F.pav = ''; const doPav = filtrar(its).filter(p => p.pavimento === PAV_PLANTA); F.pav = f0;
  const com = doPav.filter(p => p.ponto && p.ponto.pav === KEY), sem = doPav.filter(p => !(p.ponto && p.ponto.pav === KEY));
  $('tabBody').innerHTML = `<div class="filtros"><div class="frow">
      <select class="fsel" id="plPav" aria-label="Pavimento">${pavs.map(n => `<option ${n === PAV_PLANTA ? 'selected' : ''} value="${esc(n)}">${esc(n)} (${cont(n)})</option>`).join('')}</select>
      ${ST_ORD.map(s => `<button class="chip" data-st="${s}" aria-pressed="${F.st.has(s)}">${ST[s]}</button>`).join('')}</div>
      <div class="legst">${ST_ORD.map(s => `<span><i style="background:${COR_ST[s]}"></i>${ST[s]}</span>`).join('')}</div>${F.st.has('fechada') ? avisoFech() : ''}</div>
    <div class="box">${plantaBox(KEY, com.map(p => ({ u: p.ponto.u, v: p.ponto.v, cor: COR_ST[stK(p)], id: p.id, rot: p.numero ? String(p.numero) : '?', tit: (p.numero ? '#' + p.numero + SEP : '') + p.tipo + SEP + rotLocal(p) })), false)}
      ${sem.length ? `<p class="muted" style="margin:0">${sem.length} pendência(s) deste pavimento sem local marcado: ${sem.map(p => `<a href="#" data-p="${esc(p.id)}">${p.numero ? '#' + p.numero : 'nova'}</a>`).join(', ')}.</p>` : ''}</div>`;
  const b = $('tabBody');
  $('plPav').onchange = e => { PAV_PLANTA = e.target.value; render(); };
  b.querySelectorAll('[data-st]').forEach(x => x.onclick = () => { const s = x.dataset.st; F.st.has(s) ? F.st.delete(s) : F.st.add(s); render(); });
  b.querySelectorAll('[data-pin]').forEach(x => { x.onclick = ev => { ev.stopPropagation(); detalhe(x.dataset.pin); }; x.onkeydown = ev => { if (ev.key === 'Enter') detalhe(x.dataset.pin); }; });
  b.querySelectorAll('a[data-p]').forEach(x => x.onclick = ev => { ev.preventDefault(); detalhe(x.dataset.p); });
  pintarPlantas(b);
}

function renderResumo(its) {
  const ab = its.filter(p => p.status !== 'fechada');
  const cont = (arr, k) => { const m = new Map(); for (const p of arr) { const o = m.get(p[k]) || { avaliacao: 0, aberta: 0, em_correcao: 0, corrigida: 0, fechada: 0, venc: 0 }; o[p.status]++; if (vencida(p)) o.venc++; m.set(p[k], o); } return m; };
  const tabela = (m, ordem, titulo) => `<table class="t"><thead><tr><th>${titulo}</th>${ST_ORD.map(s => `<th>${ST[s]}</th>`).join('')}<th>Em atraso</th></tr></thead><tbody>${ordem.filter(k => m.has(k)).map(k => { const o = m.get(k); return `<tr><td>${esc(k)}</td>${ST_ORD.map(s => `<td>${o[s] || '·'}</td>`).join('')}<td>${o.venc ? `<b style="color:var(--bad)">${o.venc}</b>` : '·'}</td></tr>`; }).join('') || `<tr><td colspan="6" class="muted">Nada ainda.</td></tr>`}</tbody></table>`;
  const mD = cont(its, 'disciplina'), mP = cont(its, 'pavimento');
  const ordP = CFG.pavimentos.map(x => x.nome).concat([...mP.keys()].filter(k => !CFG.pavimentos.some(x => x.nome === k)));
  const blq = []; for (const p of ab) for (const b of p.bloqueios || []) blq.push({ p, b });
  const tile = (n, t, act) => `<button class="tile" ${act ? `data-res="${act}"` : 'disabled'}><b>${n}</b><span>${t}</span></button>`;
  $('tabBody').innerHTML = `${avisoFech()}<div class="tiles">
      ${ST_ORD.map(s => tile(s === 'fechada' ? nFechadas(its) : its.filter(p => p.status === s).length, ST[s], 'st:' + s)).join('')}
      ${tile(its.filter(vencida).length, 'Em atraso', 'venc')}${tile(ab.filter(incompleta).length, 'Incompletas', 'inc')}${tile(blq.length, 'Frentes bloqueadas', 'blq')}
    </div>
    <div class="cols"><div class="box"><h3>Por ofício de quem corrige</h3>${tabela(mD, [...mD.keys()].sort(), 'Ofício')}</div><div class="box"><h3>Por pavimento</h3>${tabela(mP, ordP, 'Pavimento')}</div></div>

    <div class="box"><h3>Frentes bloqueadas (pendências não fechadas)</h3>${blq.length ? `<div class="bl">${blq.sort((a, b) => String(a.b.servico).localeCompare(String(b.b.servico))).map(({ p, b }) => `<button data-p="${esc(p.id)}"><b>${esc(b.servico)}</b><span>${esc(b.local || rotLocal(p))}</span><small>${p.numero ? '#' + p.numero : 'nº pendente'}${SEP}${esc(p.tipo)}${SEP}${esc(rotResp(p))}${SEP}${stTxt(p)}${vencida(p) ? SEP + 'em atraso' : ''}</small></button>`).join('')}</div>` : '<p class="muted" style="margin:0">Nenhum serviço travado por pendência.</p>'}</div>`;
  $('tabBody').querySelectorAll('[data-p]').forEach(x => x.onclick = () => detalhe(x.dataset.p));
  $('tabBody').querySelectorAll('[data-res]').forEach(x => x.onclick = () => {
    const r = x.dataset.res; Object.assign(F, { blq: false, inc: false, venc: false, segur: false, fila: false, minhas: false, paraMim: false, meu: false, resp: '', pav: '', disc: '', tipo: '', pri: '', q: '' });
    if (r.startsWith('st:')) F.st = new Set([r.slice(3)]); else { F.st = new Set(['avaliacao', 'aberta', 'em_correcao', 'corrigida']); F[r] = true; }
    TAB = 'lista'; render();
  });
}

/* ======================= planta: marcar e mostrar o local ======================= */
const COR_ST = { avaliacao: '#6a5acd', aberta: '#c23b2f', em_correcao: '#b86e00', corrigida: '#2f6fb0', fechada: '#23804a', sem_correcao: '#6b7785' };
// pins: [{u, v, cor, id, rot}] com u, v de 0 a 1 sobre a imagem
// pav: nome da planta do IFC (plantaDe(pavimento))
function plantaBox(pav, pins, marcavel) {
  const pl = PLANTAS[pav]; if (!pl) return '';
  // marcavel: true = toque marca o local; 'ficha' = só mostra, já aproximado no alfinete
  const ficha = marcavel === 'ficha'; if (ficha) marcavel = false;
  return `<div class="pl" data-pav="${esc(pav)}"><div class="pl-sc"><div class="pl-in${marcavel ? ' marca' : ''}${ficha ? ' ficha' : ''}" style="width:100%">
      <img alt="Planta" data-planta="${esc(pav)}" draggable="false">
      ${pins.map(p => `<span class="pin" style="left:${(p.u * 100).toFixed(3)}%;top:${(p.v * 100).toFixed(3)}%;--c:${p.cor}" ${p.id ? `data-pin="${esc(p.id)}" role="button" tabindex="0"` : ''} title="${esc(p.tit || p.rot || '')}">${p.rot ? `<b>${esc(p.rot)}</b>` : ''}</span>`).join('')}
    </div></div>
    <div class="pl-bar"><button type="button" class="btn sm ghost" data-z="-" aria-label="Diminuir">−</button><button type="button" class="btn sm ghost" data-z="+" aria-label="Aumentar">+</button>${marcavel ? '<span class="muted">Toque na planta para marcar o local.</span>' : ''}</div></div>`;
}
async function pintarPlantas(raiz) {
  for (const img of raiz.querySelectorAll('img[data-planta]')) {
    const u = await urlPlanta(PLANTAS[img.dataset.planta]);
    if (u) img.src = u; else { const pl = img.closest('.pl'); if (pl) pl.innerHTML = '<p class="muted" style="margin:0">Planta indisponível sem sinal (abra com internet uma vez).</p>'; }
  }
  raiz.querySelectorAll('.pl').forEach(pl => { const inn = pl.querySelector('.pl-in'); if (!inn) return;
    // pinça: amplia a planta em volta do ponto entre os dedos
    const scx = pl.querySelector('.pl-sc');
    if (window.AppObra && AppObra.pinca && scx && !scx.dataset.pincaOk) { scx.dataset.pincaOk = '1'; AppObra.pinca(scx, (k, x, y) => {
      const w = parseFloat(inn.style.width) || 100, nw = Math.max(100, Math.min(500, w * k)); if (nw === w) return;
      const r = scx.getBoundingClientRect(), px = x - r.left, py = y - r.top, fx = (scx.scrollLeft + px) / scx.scrollWidth, fy = (scx.scrollTop + py) / scx.scrollHeight;
      inn.style.width = nw + '%'; scx.scrollLeft = fx * scx.scrollWidth - px; scx.scrollTop = fy * scx.scrollHeight - py; }); }
    pl.querySelectorAll('[data-z]').forEach(b => b.onclick = () => { const w = parseFloat(inn.style.width) || 100; const sc = pl.querySelector('.pl-sc'); const cx = (sc.scrollLeft + sc.clientWidth / 2) / sc.scrollWidth, cy = (sc.scrollTop + sc.clientHeight / 2) / sc.scrollHeight;
      inn.style.width = Math.max(100, Math.min(500, w * (b.dataset.z === '+' ? 1.6 : 1 / 1.6))) + '%';
      requestAnimationFrame(() => { sc.scrollLeft = cx * sc.scrollWidth - sc.clientWidth / 2; sc.scrollTop = cy * sc.scrollHeight - sc.clientHeight / 2; }); });
    // abre já aproximado no alfinete (ficha)
    const pin = inn.querySelector('.pin'); if (pin && inn.classList.contains('ficha')) {
      inn.style.width = '220%'; const img = inn.querySelector('img');
      const centra = () => { const sc = pl.querySelector('.pl-sc'); sc.scrollLeft = pin.offsetLeft - sc.clientWidth / 2; sc.scrollTop = pin.offsetTop - sc.clientHeight / 2; };
      if (img.complete) requestAnimationFrame(centra); else img.addEventListener('load', centra, { once: true }); }
  });
}
const uvParaXY = (pl, u, v) => [+(pl.bb[0] + u * (pl.bb[2] - pl.bb[0])).toFixed(3), +(pl.bb[3] - v * (pl.bb[3] - pl.bb[1])).toFixed(3)];

/* ======================= janelas ======================= */
function limparTopo() { $('ovl').classList.remove('filtros-ovl', 'ficha-ovl'); $('ovl').querySelectorAll('.ovl-extra').forEach(x => x.remove()); }
document.addEventListener('click', ev => { if (!ev.target.closest('.fi-mais')) document.querySelectorAll('.fi-menu').forEach(m => { m.hidden = true; }); });
let AO_LARGAR = null;   // o que apagar se a pessoa desistir do formulário aberto
function openSheet(t, body, foot, form) { AO_LARGAR = null; $('ovlB').oninput = null; delete $('ovl').dataset.det; limparTopo(); $('ovlT').textContent = t; $('ovlB').innerHTML = body; $('ovlF').innerHTML = foot || ''; $('ovl').hidden = false; if (form) $('ovl').dataset.form = '1'; else delete $('ovl').dataset.form; $('ovlB').scrollTop = 0; }
function closeSheet() { AO_LARGAR = null; $('ovlB').oninput = null; $('ovl').hidden = true; limparTopo(); $('ovlB').innerHTML = ''; $('ovlF').innerHTML = ''; delete $('ovl').dataset.form; delete $('ovl').dataset.det; render(); }
$('ovl').addEventListener('click', ev => { if (ev.target === $('ovl') && !$('ovl').dataset.form && !$('ovl').dataset.ocupado) closeSheet(); });
$('ovlX').onclick = () => { if ($('ovl').dataset.form && !confirm('Fechar sem salvar?')) return; if (AO_LARGAR) AO_LARGAR(); closeSheet(); };
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') { if (document.querySelector('.anot')) return; if (!$('viewer').hidden) { $('viewer').hidden = true; return; } if (!$('ovl').hidden && !$('ovl').dataset.form) closeSheet(); } });

/* ---------------- rascunho do formulário aberto ----------------
   O celular pode recarregar a página (a câmera faz isso): o que foi escrito e as fotos ficam no aparelho até salvar ou cancelar. */
const rascK = k => 'pend_rasc:' + OBRA + ':' + euEmail() + ':' + k;
const rascGravar = (k, x) => { try { if (x) localStorage.setItem(rascK(k), JSON.stringify(x)); else localStorage.removeItem(rascK(k)); } catch (e) {} };
const rascFotos = novas => novas.map(x => ({ fid: x.fid, geo: x.geo || null }));
const rascLargar = (k, novas) => { rascGravar(k, null); novas.forEach(x => { URL.revokeObjectURL(x.url); idbDel('blobs', x.fid).catch(() => {}); }); };
// volta ao formulário que ficou aberto; devolve se abriu algum
async function voltarRasc() {
  let k = null, x = null; const pre = rascK('');
  try { for (let i = 0; i < localStorage.length; i++) { const c = localStorage.key(i); if (c.startsWith(pre)) { k = c.slice(pre.length); x = JSON.parse(localStorage.getItem(c)); break; } } } catch (e) {}
  if (!x) return false;
  const novas = []; for (const f of x.fotos || []) { const b = await idbGet('blobs', f.fid).catch(() => null); if (b) novas.push({ fid: f.fid, blob: b, url: URL.createObjectURL(b), geo: f.geo }); }
  const p = x.id ? itens().find(q => q.id === x.id) : null;
  // já registrada, fechada ou sem acesso: o rascunho não serve mais
  if (x.id ? !p || (x.cor ? !['aberta', 'em_correcao'].includes(p.status) : !editor(p) || p.status === 'fechada') : !podeCriar() || itens().some(q => q.id === x.novoId)) { rascLargar(k, novas); return false; }
  toast('Voltando ao registro que estava aberto…', 4000);
  if (TELA && x.rap) TELA.registrar(Object.assign(x, { novas }));
  else if (x.cor) formCorrigida(p, Object.assign(x, { novas })); else formPend(x.id, x.enc, Object.assign(x, { novas }));
  return true;
}

/* ---------------- registro rápido / edição ---------------- */
// encaminhar: quem avalia abre a pendência "em avaliação" para escolher quem corrige e encaminhar
const modoPend = (f, ed, encaminhar) => encaminhar ? 'enc' : !ed && sugere() ? 'sugestao' : !ed && registraObra() && f.seg ? 'seg' : ed && ed.status === 'avaliacao' ? 'aval' : '';
const nomeDoFunc = (id, ed) => (FUNC.find(x => x.id === id) || {}).nome || (ed && ed.responsavel === id ? ed.responsavel_nome : '') || 'funcionário';
// o que falta para registrar (a mesma regra na janela completa e no registro rápido)
function faltaPend(f, ed, m, nFotos) {
  const falta = [];
  if (!ed && !nFotos) falta.push('foto do antes');
  if (!f.pavimento) falta.push('pavimento'); if (!f.local_tipo) falta.push('local');
  if (f.local_tipo === 'Apartamento' && !String(f.unidade || '').trim()) falta.push('apartamento');
  if (f.local_tipo === 'Apartamento' && !f.comodo) falta.push('cômodo');
  if (opcoesDo(f.local_tipo).length && !f.unidade) falta.push(f.local_tipo.toLowerCase() + ' (qual)');
  if (f.local_tipo === 'Outro' && !String(f.unidade || '').trim()) falta.push('qual local');
  if (!f.tipo) falta.push('tipo de problema');
  // sugestão, encaminhada para a Segurança e edição de uma em avaliação: o ofício pode ficar para depois
  if (!['sugestao', 'seg', 'aval'].includes(m)) { if (!f.disciplina) falta.push('ofício de quem corrige'); else if (!f.responsavel && funcsDe(f.disciplina).length) falta.push('quem vai corrigir'); else if (!f.equipe) falta.push('equipe (próprio ou terceiro)'); }
  if (!f.prioridade) falta.push('prioridade');
  // campos que esta obra exige (Listas e regras → Regras); na sugestão de quem é de campo, não
  if (m !== 'sugestao') {
  if (obrig('descricao') && !String(f.descricao || '').trim()) falta.push('descrição');
  if (obrig('prazo') && !f.prazo) falta.push('prazo'); if (obrig('observacoes') && !String(f.observacoes || '').trim()) falta.push('observações');
  if (obrig('ponto') && plantaDe(f.pavimento) && !(f.ponto && f.ponto.pav === plantaDe(f.pavimento))) falta.push('local na planta');
  if (obrig('bloqueios') && !(f.bloqueios || []).some(b => b.servico)) falta.push('serviço travado');
  }
  return falta;
}
// a linha que vai para o banco
function linhaPend(f, ed, m, orig) {
  const row = { pavimento: f.pavimento, local_tipo: f.local_tipo, unidade: String(f.unidade || '').trim() || null, comodo: f.local_tipo === 'Apartamento' ? f.comodo : null,
    // de segurança: tipo de problema de segurança, ou registrada/editada pela Segurança
    tipo: f.tipo, disciplina: m === 'seg' || !f.disciplina ? A_DEFINIR : f.disciplina, equipe: m === 'seg' || m === 'sugestao' ? null : f.equipe || null, prioridade: f.prioridade,
    responsavel: m !== 'seg' && m !== 'sugestao' && f.responsavel && f.responsavel !== '*' ? f.responsavel : null, responsavel_nome: m !== 'seg' && m !== 'sugestao' && f.responsavel && f.responsavel !== '*' ? nomeDoFunc(f.responsavel, ed) : null,
    seguranca: perfil() === 'seguranca' ? true : registraObra() ? !!f.seg : ehSegTipo(f.tipo),
    descricao: String(f.descricao || '').trim() || null, causador: String(f.causador || '').trim() || null,
    bloqueios: (f.bloqueios || []).filter(b => b.servico).map(b => ({ servico: b.servico, local: String(b.local || '').trim() })),
    prazo: f.prazo || null, observacoes: String(f.observacoes || '').trim() || null,
    ponto: f.ponto && (f.ponto.pav === plantaDe(f.pavimento) || orig && f.pavimento === orig.pavimento && canon(f.ponto) === canon(orig.ponto)) ? f.ponto : null };
  // sugestão de quem é de campo e pendência mandada para a Segurança nascem "em avaliação"
  if (!ed && (m === 'sugestao' || m === 'seg')) row.status = 'avaliacao';
  return row;
}
function formPend(id, encaminhar, rasc) {
  if (TELA && !id && !rasc) return TELA.registrar();
  if (window.FotoGeo) FotoGeo.preparar();   // já pede a localização (a foto sai com o local)
  const ed = id ? itens().find(p => p.id === id) : null;
  if (ed && !editor(ed)) return;
  // a Segurança vê os tipos de segurança (se a lista tiver algum); os outros perfis veem todos
  const segTipos = LO.ativos(L.problema).filter(t => ehSegTipo(t.valor));
  const tiposOk = perfil() === 'seguranca' && segTipos.length ? segTipos : LO.ativos(L.problema);
  const f = ed ? clone(ed) : { pavimento: '', local_tipo: '', unidade: '', comodo: '', tipo: tiposOk.length === 1 ? tiposOk[0].valor : '', disciplina: '', equipe: '', prioridade: '', descricao: '', causador: '', bloqueios: [], prazo: '', observacoes: '' };
  if (!ed && f.tipo) f.disciplina = ((L.problema.find(x => x.valor === f.tipo) || {}).extra || {}).disciplina || '';
  if (f.disciplina === A_DEFINIR) f.disciplina = '';
  // de segurança do trabalho? (a Segurança registra sempre como de segurança)
  f.seg = ed ? !!ed.seguranca : perfil() === 'seguranca' || ehSegTipo(f.tipo);
  // como o formulário funciona:
  //   'sugestao': quem é de campo sugere (a Engenharia avalia; ofício opcional)
  //   'seg': a Engenharia registra uma de segurança e manda para a Segurança avaliar (sem ofício)
  //   'enc': quem avalia escolhe quem corrige e encaminha; 'aval': edição de uma em avaliação; '': normal
  const modo = () => modoPend(f, ed, encaminhar);
  const BOTAO = { sugestao: 'Enviar sugestão', seg: 'Encaminhar para a Segurança', enc: 'Encaminhar para correção' };
  // quem vai corrigir: '' = não escolhido, '*' = todos do cargo, ou o id do funcionário
  f.responsavel = ed ? (ed.responsavel || '*') : '';
  // trocou o cargo: a pessoa escolhida precisa ter o novo cargo
  const confereResp = () => { if (f.responsavel && f.responsavel !== '*' && !funcsDe(f.disciplina).some(x => x.id === f.responsavel) && !(ed && ed.responsavel === f.responsavel && ed.disciplina === f.disciplina)) f.responsavel = ''; };
  const nomeFunc = id => nomeDoFunc(id, ed);
  // equipe já cadastrada no funcionário escolhido: não precisa perguntar
  const equipeDoFunc = () => { if (!f.responsavel || f.responsavel === '*') return ''; const fu = FUNC.find(x => x.id === f.responsavel); return fu && fu.equipe ? fu.equipe : ''; };
  if (equipeDoFunc()) f.equipe = equipeDoFunc();
  let prazoManual = !!ed;
  const novas = rasc ? rasc.novas : [];   // fotos novas {fid, url}
  if (rasc) { Object.assign(f, rasc.f); prazoManual = rasc.prazoManual; }
  // número criado ao abrir: salvar duas vezes não cria duas
  const novoId = rasc && rasc.novoId || uuid(), RK = ed ? ed.id : 'nova';
  // como estava ao abrir: só vai o que a pessoa mudou, e dá para saber se outra mudou o mesmo campo
  const orig = rasc && rasc.orig || (ed ? Object.fromEntries(Object.keys(CAMPO).map(k => [k, ed[k] ?? null])) : null);
  const guardar = () => rascGravar(RK, { id: ed ? ed.id : null, enc: encaminhar || false, novoId, orig, f, prazoManual, fotos: rascFotos(novas) });
  const segTravada = !!ed && perfil() === 'engenharia' && !!(ed.seguranca || orig.seguranca);
  const unidadesDe = pav => ((CFG.pavimentos.find(x => x.nome === pav) || {}).unidades) || [];
  const grupo = (nome, lista, val, attr, extra) => `<div class="opts ${extra || ''}" role="group" aria-label="${nome}">${lista.map(v => `<button type="button" class="opt ${attr === 'prioridade' ? 'pri-' + v : ''}" data-f="${attr}" data-v="${esc(v)}" aria-pressed="${val === v}">${esc(attr === 'prioridade' ? PRI[v][0] : attr === 'equipe' ? EQUIPE[v] : v)}</button>`).join('')}</div>`;
  const desenhar = () => {
    const ehApto = f.local_tipo === 'Apartamento';
    const uns = unidadesDe(f.pavimento);
    $('ovlB').innerHTML = `
      <div class="fld"><span class="l">Fotos do antes ${ed ? '' : '<span class="req">*</span>'}</span>
        <div class="fotos">${(ed ? ed.fotos.filter(x => x.tipo === 'antes') : []).map(x => `<span class="ft"><img data-zoom alt="Foto" data-foto='${esc(JSON.stringify(x))}' hidden></span>`).join('')}${novas.map((x, i) => `<span class="ft"><img data-zoom alt="Foto nova" src="${x.url}" data-geo='${esc(JSON.stringify(x.geo || {}))}'><button type="button" data-rm="${i}" aria-label="Remover foto">×</button><button type="button" class="ft-ed" data-ed="${i}">${ic('editar', '✏️')} Marcar</button></span>`).join('')}</div>${novas.length ? '<p class="muted" style="margin:0">Toque em <b>Marcar</b> para circular, apontar com seta ou escrever na foto.</p>' : ''}
        <div class="addft"><label>${ic('camera', '📷')} Tirar foto<input type="file" accept="image/*" capture="environment" id="fCam"></label><label>${ic('imagem', '🖼')} Da galeria<input type="file" accept="image/*" multiple id="fGal"></label></div></div>
      <div class="fld"><span class="l">Pavimento <span class="req">*</span></span>${grupo('Pavimento', CFG.pavimentos.map(x => x.nome), f.pavimento, 'pavimento', 'small')}</div>
      ${f.pavimento && plantaDe(f.pavimento) ? `<div class="fld" id="plBox"><span class="l">Local na planta ${obrig('ponto') ? '<span class="req">*</span>' : '(opcional)'}</span>${plantaBox(plantaDe(f.pavimento), f.ponto && f.ponto.pav === plantaDe(f.pavimento) ? [{ u: f.ponto.u, v: f.ponto.v, cor: '#c23b2f' }] : [], true)}
        ${f.ponto ? '<button type="button" class="btn sm ghost" id="plLimpa" style="justify-self:start">Tirar a marcação</button>' : ''}</div>`
        : (f.pavimento && !Object.keys(PLANTAS).length && navigator.onLine ? '<p class="muted" style="margin:0">Para marcar o local na planta: alguém com acesso de edição abre o <b>Mapa de Risco</b> desta obra uma vez (as plantas são geradas a partir do modelo IFC).</p>' : '')}
      <div class="fld"><span class="l">Local <span class="req">*</span></span>${f.pavimento ? grupo('Local', comAtual(locaisDe(f.pavimento), f.local_tipo), f.local_tipo, 'local_tipo', 'small') : '<span class="muted">Escolha o pavimento primeiro.</span>'}</div>
      ${ehApto ? `<div class="fld"><span class="l">Apartamento <span class="req">*</span></span>${uns.length ? grupo('Apartamento', uns, f.unidade, 'unidade', 'small') : '<input id="fUn" placeholder="Número do apartamento" value="' + esc(f.unidade || '') + '">'}</div>
        ${avisoPers(f.pavimento, f.unidade)}
        <div class="fld"><span class="l">Cômodo <span class="req">*</span>${f.unidade && regraComodos(f.unidade) ? ' <span class="muted" style="text-transform:none;letter-spacing:0">(' + esc(regraComodos(f.unidade).nome) + ')</span>' : ''}</span>${String(f.unidade || '').trim() || !uns.length ? grupo('Cômodo', comAtual(comodosDe(f.unidade), f.comodo), f.comodo, 'comodo', 'small') : '<span class="muted">Escolha o apartamento para ver os cômodos dele.</span>'}</div>`
        : opcoesDo(f.local_tipo).length ? `<div class="fld"><span class="l">${esc(f.local_tipo)} <span class="req">*</span></span>${grupo(f.local_tipo, comAtual(opcoesDo(f.local_tipo), f.unidade), f.unidade, 'unidade', 'small')}</div>`
        : f.local_tipo === 'Outro' ? `<div class="fld"><label for="fUn2">Qual local? <span class="req">*</span></label><input id="fUn2" placeholder="Ex.: casa de máquinas, guarita" value="${esc(f.unidade || '')}"></div>`
        : (f.local_tipo ? `<div class="fld"><label for="fUn2">Detalhe do local (opcional)</label><input id="fUn2" placeholder="Ex.: perto do elevador, shaft 3" value="${esc(f.unidade || '')}"></div>` : '')}
      <div class="fld"><label for="fTipo2">Tipo de problema <span class="req">*</span></label><select id="fTipo2"><option value="">Escolha…</option>${tiposOk.map(t => `<option ${t.valor === f.tipo ? 'selected' : ''}>${esc(t.valor)}</option>`).join('')}</select></div>
      <div class="fld"><label for="fDesc">Descrição${obrig('descricao') ? ' <span class="req">*</span>' : ' <span class="muted" style="text-transform:none;letter-spacing:0">(sem ela a pendência fica incompleta)</span>'}</label><textarea id="fDesc" placeholder="O que está errado e o que precisa ser feito">${esc(f.descricao || '')}</textarea></div>
      ${registraObra() ? `<label class="chk"><input type="checkbox" id="fSeg" ${f.seg ? 'checked' : ''} ${segTravada ? 'disabled' : ''}> É de segurança do trabalho</label>
        ${f.seg ? `<p class="muted" style="margin:-6px 0 0">${segTravada ? 'Só a Segurança do Trabalho pode tirar esta marca.' : !ed || !orig.seguranca && ['engenharia', 'producao'].includes(perfil()) ? 'Vai para a <b>Segurança do Trabalho</b> avaliar e escolher quem corrige.' : 'Quem avalia e dá a baixa final é a Segurança do Trabalho.'}</p>` : ''}` : ''}
      ${modo() === 'sugestao' ? '<p class="muted" style="margin:0">Sua sugestão vai para a <b>Engenharia</b> avaliar. Se ela aprovar, a pendência é aberta e encaminhada para quem corrige.</p>' : ''}
      ${modo() === 'seg' ? '' : `<div class="fld"><span class="l">Ofício de quem corrige ${['sugestao', 'aval'].includes(modo()) ? '<span class="muted" style="text-transform:none;letter-spacing:0">(se souber)</span>' : '<span class="req">*</span>'}</span>${grupo('Ofício', comAtual(ativos('disciplina'), f.disciplina), f.disciplina, 'disciplina', 'small')}</div>`}
      ${f.disciplina && modo() !== 'seg' && modo() !== 'sugestao' ? (() => { const fs = funcsDe(f.disciplina).map(x => x.id); if (f.responsavel && f.responsavel !== '*' && !fs.includes(f.responsavel)) fs.push(f.responsavel);
        return fs.length ? `<div class="fld"><span class="l">Quem vai corrigir <span class="req">*</span> <span class="muted" style="text-transform:none;letter-spacing:0">(o aviso vai só para quem você escolher)</span></span>
          <div class="opts small" role="group" aria-label="Quem vai corrigir">${fs.map(id => { const fu = FUNC.find(x => x.id === id) || {}; return `<button type="button" class="opt" data-f="responsavel" data-v="${esc(id)}" aria-pressed="${f.responsavel === id}">${esc(nomeFunc(id))}</button>`; }).join('')}
            <button type="button" class="opt" data-f="responsavel" data-v="*" aria-pressed="${f.responsavel === '*'}">Todos de ${esc(f.disciplina)}</button></div></div>`
          : `<p class="muted" style="margin:0">Ninguém de <b>${esc(f.disciplina)}</b> cadastrado nesta obra: o aviso vai para todos desse ofício no sistema.${NV && NV.admin ? ' Cadastre em <b>Administração</b> (quem usa o sistema) ou em <b>Listas e regras → Funcionários</b> (quem não usa).' : ''}</p>`; })() : ''}
      ${f.disciplina && modo() !== 'seg' && modo() !== 'sugestao' && !equipeDoFunc() ? `<div class="fld"><span class="l">${esc(f.disciplina)}${f.responsavel && f.responsavel !== '*' ? ' (' + esc(nomeFunc(f.responsavel)) + ')' : ''} → equipe <span class="req">*</span></span>${grupo('Equipe', ['proprio', 'terceiro'], f.equipe, 'equipe')}</div>` : ''}
      <div class="pri-prazo"><div class="fld"><span class="l">Prioridade <span class="req">*</span></span>${grupo('Prioridade', PRI_ORD, f.prioridade, 'prioridade')}</div>
        <div class="fld"><label for="fPrazo">Prazo${obrig('prazo') ? ' <span class="req">*</span>' : ''} ${f.prioridade && !prazoManual ? '<span class="muted" style="text-transform:none;letter-spacing:0">(sugerido: ' + prazoDe(f.prioridade) + ' dia' + (prazoDe(f.prioridade) == 1 ? '' : 's') + ')</span>' : ''}</label><input type="date" id="fPrazo" value="${esc(f.prazo || '')}"></div></div>
      <div class="fld"><span class="l">Serviços que esta pendência trava${obrig('bloqueios') ? ' <span class="req">*</span>' : ''}</span>
        <div id="blqBox" style="display:grid;gap:6px">${(f.bloqueios || []).map((b, i) => `<div class="blq"><select data-bs="${i}"><option value="">Serviço…</option>${comAtual(ativos('servico'), b.servico).map(s => `<option ${s === b.servico ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select><input data-bl="${i}" placeholder="Local (ex.: apto 403)" value="${esc(b.local || '')}"><button type="button" class="btn sm ghost" data-brm="${i}" aria-label="Remover">×</button></div>`).join('')}</div>
        <button type="button" class="btn sm ghost" id="blqAdd" style="justify-self:start">+ Serviço travado</button></div>
      <details class="mais" ${(ed && ed.observacoes) || obrig('observacoes') ? 'open' : ''}><summary>Observações${obrig('observacoes') ? ' (esta obra exige)' : ' (opcional)'}</summary>
        <div class="fld"><label for="fObs">Observações</label><textarea id="fObs">${esc(f.observacoes || '')}</textarea></div>
      </details>`;
    const B = $('ovlB');
    const lerTextos = () => { const g = id => $(id) ? $(id).value : null;
      if (g('fDesc') != null) f.descricao = g('fDesc'); if (g('fPrazo') != null) f.prazo = g('fPrazo'); if (g('fObs') != null) f.observacoes = g('fObs');
      if (g('fUn') != null) f.unidade = g('fUn'); if (g('fUn2') != null) f.unidade = g('fUn2');
      B.querySelectorAll('[data-bs]').forEach(s => { f.bloqueios[+s.dataset.bs].servico = s.value; }); B.querySelectorAll('[data-bl]').forEach(s => { f.bloqueios[+s.dataset.bl].local = s.value; }); };
    desenhar.ler = lerTextos; B.oninput = () => { lerTextos(); guardar(); };
    if (desenhar.ja) guardar(); desenhar.ja = true;   // só depois de mexer em algo
    B.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { lerTextos(); const k = b.dataset.f, v = b.dataset.v;
      // trocou o pavimento: o local precisa existir nele; trocou o apartamento: o cômodo precisa existir nele
      if (k === 'pavimento' && f.pavimento !== v) { f.unidade = ''; if (f.ponto && f.ponto.pav !== plantaDe(v)) f.ponto = null; if (f.local_tipo && !locaisDe(v).includes(f.local_tipo)) { f.local_tipo = ''; f.comodo = ''; } else if (f.local_tipo === 'Apartamento') f.comodo = ''; }
      if (k === 'unidade' && f.unidade !== v && f.comodo && !comodosDe(v).includes(f.comodo)) f.comodo = '';
      if (k === 'local_tipo' && f.local_tipo !== v) { f.unidade = ''; f.comodo = ''; }
      f[k] = f[k] === v && k !== 'prioridade' ? '' : v;
      if (k === 'prioridade' && !prazoManual) f.prazo = somaDias(hoje(), prazoDe(v));
      if (k === 'disciplina') confereResp();
      // a equipe vem do cadastro do funcionário (dá para trocar)
      if (k === 'responsavel') { if (equipeDoFunc()) f.equipe = equipeDoFunc(); else if (f.responsavel === '*' || !f.responsavel) f.equipe = ed && ed.equipe && !ed.responsavel ? ed.equipe : ''; }
      const open = B.querySelector('details.mais').open; desenhar(); B.querySelector('details.mais').open = open; });
    $('fTipo2').onchange = e => { lerTextos(); f.tipo = e.target.value; const s = ((L.problema.find(x => x.valor === f.tipo) || {}).extra || {}).disciplina; if (s) { f.disciplina = s; confereResp(); }
      if (!ed && registraObra()) f.seg = ehSegTipo(f.tipo);
      const open = B.querySelector('details.mais').open; desenhar(); B.querySelector('details.mais').open = open; };
    if ($('fSeg')) $('fSeg').onchange = e => { lerTextos(); f.seg = e.target.checked; const open = B.querySelector('details.mais').open; desenhar(); B.querySelector('details.mais').open = open; };
    if ($('pOk')) $('pOk').textContent = BOTAO[modo()] || (ed ? 'Salvar' : 'Registrar');
    $('fPrazo').oninput = () => { prazoManual = true; };
    $('blqAdd').onclick = () => { lerTextos(); f.bloqueios.push({ servico: '', local: f.local_tipo === 'Apartamento' && f.unidade ? 'Apto ' + f.unidade : '' }); desenhar(); };
    B.querySelectorAll('[data-brm]').forEach(b => b.onclick = () => { lerTextos(); f.bloqueios.splice(+b.dataset.brm, 1); desenhar(); });
    B.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { lerTextos(); const x = novas.splice(+b.dataset.rm, 1)[0]; URL.revokeObjectURL(x.url); idbDel('blobs', x.fid).catch(() => {}); desenhar(); });
    B.querySelectorAll('[data-ed]').forEach(b => b.onclick = async () => { lerTextos(); const open = B.querySelector('details.mais') && B.querySelector('details.mais').open; const rol = B.scrollTop;
      const nf = novas[+b.dataset.ed]; if (await editarFoto(nf)) { await idbPut('blobs', nf.fid, nf.blob); desenhar(); if (B.querySelector('details.mais')) B.querySelector('details.mais').open = open; B.scrollTop = rol; } });
    const addFotos = (files, origem) => preparar((async () => { lerTextos(); if (files.length) toast(origem === 'camera' ? 'Preparando a foto (data e local)…' : 'Preparando as fotos…', 4000); for (const arq of files) { try { const { blob, geo } = await fotoNova(arq, origem), x = { fid: uuid(), blob, url: URL.createObjectURL(blob), geo }; await idbPut('blobs', x.fid, blob); novas.push(x); } catch (e) { toast('Não foi possível ler a foto.'); } } fimPreparo(); desenhar(); })());
    $('fCam').onchange = e => addFotos([...e.target.files], 'camera'); $('fGal').onchange = e => addFotos([...e.target.files], 'galeria');
    pintarFotos(B);
    // planta: toque marca o local (só troca o alfinete, sem redesenhar o formulário)
    const inn = B.querySelector('#plBox .pl-in');
    if (inn) {
      pintarPlantas(B.querySelector('#plBox'));
      inn.onclick = ev => { const r = inn.getBoundingClientRect(); const u = (ev.clientX - r.left) / r.width, v = (ev.clientY - r.top) / r.height; if (u < 0 || u > 1 || v < 0 || v > 1) return;
        const pl = PLANTAS[plantaDe(f.pavimento)]; const [x, y] = uvParaXY(pl, u, v); f.ponto = { pav: plantaDe(f.pavimento), u: +u.toFixed(4), v: +v.toFixed(4), x, y };
        let pin = inn.querySelector('.pin'); if (!pin) { pin = document.createElement('span'); pin.className = 'pin'; pin.style.setProperty('--c', '#c23b2f'); inn.appendChild(pin); }
        pin.style.left = (u * 100) + '%'; pin.style.top = (v * 100) + '%';
        if (!$('plLimpa')) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn sm ghost'; b.id = 'plLimpa'; b.style.justifySelf = 'start'; b.textContent = 'Tirar a marcação'; B.querySelector('#plBox').appendChild(b); b.onclick = limpar; } };
    }
    const limpar = () => { lerTextos(); f.ponto = null; const open = B.querySelector('details.mais').open; desenhar(); B.querySelector('details.mais').open = open; };
    if ($('plLimpa')) $('plLimpa').onclick = limpar;
  };
  const titulo = encaminhar ? 'Encaminhar ' + (ed.numero ? '#' + ed.numero : 'pendência') + ' para correção' : ed ? 'Editar pendência ' + (ed.numero ? '#' + ed.numero : '') : sugere() ? 'Sugerir pendência' : 'Nova pendência';
  openSheet(titulo, '', `<span class="msg" id="pMsg"></span><button class="btn ghost" id="pC" type="button">Cancelar</button><button class="btn" id="pOk" type="button">${BOTAO[modo()] || (ed ? 'Salvar' : 'Registrar')}</button>`, true);
  desenhar(); AO_LARGAR = () => rascLargar(RK, novas);
  $('pC').onclick = () => { if (novas.length && !confirm('Descartar as fotos tiradas?')) return; AO_LARGAR(); closeSheet(); };
  $('pOk').onclick = async () => { $('pOk').disabled = true; await esperarFotos($('pMsg')); $('pOk').disabled = false;
    desenhar.ler();
    const m = modo(), falta = faltaPend(f, ed, m, novas.length);
    if (falta.length) { if ($('ovlB').querySelector('details.mais')) $('ovlB').querySelector('details.mais').open = true; $('pMsg').className = 'msg err'; $('pMsg').textContent = 'Falta: ' + falta.join(', ') + '.'; return; }
    const row = linhaPend(f, ed, m, orig);
    $('pOk').disabled = true; $('pMsg').className = 'msg'; $('pMsg').textContent = 'Registrando…';
    try {
    const fotos = novas.map(x => Object.assign({ fid: x.fid, tipo: 'antes' }, geoDe(x)));
    novas.forEach(x => URLS.set(x.fid, x.url));
    if (ed) {
      const campos = {}, base = {}; for (const k in row) if (canon(row[k]) !== canon(orig[k])) campos[k] = row[k];
      for (const k in campos) for (const j of JUNTOS.find(g => g.includes(k)) || [k]) base[j] = orig[j];
      if (Object.keys(campos).length) await enfileirar({ op: 'editar', id: ed.id, campos, base }); if (fotos.length) await enfileirar({ op: 'fotos', id: ed.id, fotos }); if (m === 'enc') await enfileirar({ op: 'status', id: ed.id, para: 'aberta' }); }
    else await enfileirar({ op: 'criar', k: 'criar:' + novoId, id: novoId, row, fotos });
    rascGravar(RK, null);
    } catch (e) { console.error(e); $('pOk').disabled = false; $('pMsg').className = 'msg err'; $('pMsg').textContent = 'Não foi possível registrar: ' + ((e && e.message) || e) + '. Tente de novo.'; return; }
    delete $('ovl').dataset.form; closeSheet();
    const off = navigator.onLine ? '' : ' Fica guardada neste aparelho e é enviada quando o sinal voltar.';
    toast(m === 'enc' ? 'Encaminhada para correção.' : ed ? 'Alterações salvas.' : m === 'sugestao' ? 'Sugestão enviada. A Engenharia vai avaliar.' + off
      : m === 'seg' ? 'Encaminhada para a Segurança do Trabalho avaliar.' + off : navigator.onLine ? 'Pendência registrada.' : 'Pendência guardada neste aparelho. Ela é enviada quando o sinal voltar.', 5000);
  };
}

/* ---------------- detalhe ---------------- */
let CORRIGIR = null;   // pendência com o modo de correção do histórico aberto (só administrador)
const ehAdmin = () => !!(NV && (NV.admin || perfil() === 'admin'));
function fotosDasReinsp(p, reinsp) {
  const ms = x => Date.parse(x) || 0, out = reinsp.map(() => []);
  for (const f of p.fotos) {
    if (f.tipo !== 'reinspecao' && f.tipo !== 'depois') continue;
    let i;
    if (f.local) i = reinsp.findIndex(e => e.local && e.em === f.em);
    else { const t = ms(f.em); i = reinsp.findIndex(e => !e.local && ms(e.em) >= t - 60000);
      // "depois" só entra se subiu junto com uma reinspeção que resolveu (poucos minutos antes)
      if (f.tipo === 'depois' && (i < 0 || reinsp[i].para !== 'resolvida' || ms(reinsp[i].em) - t > 5 * 60000)) i = -1; }
    if (i < 0 && f.tipo === 'reinspecao' && reinsp.length) { const dia = String(f.tirada_em || f.em || '').slice(0, 10); i = reinsp.findIndex(e => String(e.em).slice(0, 10) === dia); if (i < 0) i = reinsp.length - 1; }
    if (i >= 0) out[i].push(f);
  }
  return out;
}
// modo de correção: apagar fotos e registros lançados por engano (RPCs do passo 34 do banco.sql)
function ligarCorrecao(p, reinsp, daReinsp) {
  const box = $('ovlB'), falta = e => /pendencia_apagar|pendencia_editar|schema cache|function/i.test((e && e.message) || '');
  const erro = e => { toast(falta(e) ? 'Falta atualizar o banco: rode o banco.sql no Supabase.' : 'Não foi possível: ' + ((e && e.message) || e), 6000); };
  const apagarFoto = async fid => { const { data, error } = await sb.rpc('pendencia_apagar_foto', { p_foto: fid }); if (error) throw error;
    if (data) sb.storage.from((window.MAPA_CONFIG || {}).bucket || 'arquivos').remove([data]).catch(() => {}); };
  const statusDepois = e => { // para onde a situação volta se este registro sair (só se nada depois dele mexeu no status)
    const t0 = Date.parse(e.em) + (e.acao === 'reinspecao' ? 10000 : 0);
    if (p.eventos.some(x => x !== e && (x.acao === 'reinspecao' || (x.acao === 'status' && !(e.acao === 'reinspecao' && /reinspeção/i.test(x.comentario || '') && Date.parse(x.em) <= t0))) && Date.parse(x.em) > Date.parse(e.em))) return null;
    const pk = x => x === 'sem_correcao' ? 'fechada' : x;
    if (e.acao === 'status') return p.status === pk(e.para) ? e.de : null;
    if (e.acao === 'reinspecao') { const t = Date.parse(e.em); const st = p.eventos.find(x => x.acao === 'status' && /reinspeção/i.test(x.comentario || '') && Date.parse(x.em) >= t && Date.parse(x.em) - t <= 10000);
      return st && p.status === pk(st.para) ? st.de : null; }
    return null; };
  const apagarEv = async (e, fotosJunto) => {
    const volta = statusDepois(e);
    let rev = false;
    if (volta && volta !== p.status) rev = confirm('A situação agora é “' + (ST[p.status] || p.status) + '”, resultado deste registro.\n\nVoltar para “' + (ST[volta] || volta) + '”, como estava antes dele?\n\nOK = voltar · Cancelar = manter “' + (ST[p.status] || p.status) + '”');
    try {
      for (const f of fotosJunto || []) await apagarFoto(f.id);
      const { error } = await sb.rpc('pendencia_apagar_evento', { p_evento: Number(e.id), p_reverter: rev }); if (error) throw error;
      toast('Registro apagado do histórico.'); await carregarServidor(); detalhe(p.id, true);
    } catch (x) { erro(x); }
  };
  box.querySelectorAll('[data-apfoto]').forEach(b => b.onclick = async ev => { ev.stopPropagation();
    if (!confirm('Apagar esta foto da pendência? Não dá para desfazer.')) return;
    b.disabled = true; try { await apagarFoto(b.dataset.apfoto); toast('Foto apagada.'); await carregarServidor(); detalhe(p.id, true); } catch (x) { b.disabled = false; erro(x); } });
  box.querySelectorAll('[data-apev]').forEach(b => b.onclick = async () => { const e = p.eventos.find(x => String(x.id) === b.dataset.apev); if (!e) return;
    if (!confirm('Apagar este registro do histórico?\n\n' + nomeDe(e.por) + SEP + fmtDH(e.em) + (e.comentario ? '\n“' + e.comentario + '”' : ''))) return;
    b.disabled = true; await apagarEv(e); });
  box.querySelectorAll('[data-edev]').forEach(b => b.onclick = async () => { const e = p.eventos.find(x => String(x.id) === b.dataset.edev); if (!e) return;
    const t = prompt('Texto deste registro (deixe vazio para tirar o texto):', e.comentario || ''); if (t === null || t.trim() === (e.comentario || '').trim()) return;
    b.disabled = true;
    try { const { error } = await sb.rpc('pendencia_editar_evento', { p_evento: Number(e.id), p_comentario: t.trim() }); if (error) throw error;
      toast('Texto alterado.'); await carregarServidor(); detalhe(p.id, true); } catch (x) { b.disabled = false; erro(x); } });
  if ($('dAddDep')) $('dAddDep').onclick = () => { const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true;
    inp.onchange = () => preparar((async () => { const fs = [...inp.files]; if (!fs.length) return; toast('Preparando a foto…', 4000); const out = [];
      for (const a of fs) { try { const { blob, geo } = await fotoNova(a, 'galeria'); const fid = uuid(); await idbPut('blobs', fid, blob); URLS.set(fid, URL.createObjectURL(blob)); out.push(Object.assign({ fid, tipo: 'depois' }, geo || {})); } catch (x) { toast('Não foi possível ler a foto.'); } }
      fimPreparo(); if (out.length) { await enfileirar({ op: 'fotos', id: p.id, fotos: out }); toast('Foto adicionada.'); detalhe(p.id, true); } })());
    inp.click(); };
  box.querySelectorAll('[data-apri]').forEach(b => b.onclick = async () => { const i = +b.dataset.apri, e = reinsp[i], fs = (daReinsp[i] || []).filter(f => f.id && !f.local);
    if (!confirm('Apagar a ' + (i + 1) + 'ª reinspeção (' + fmtD(e.em) + ', ' + (RI_TXT[e.para] || e.para).replace(/^[✓✗⊘] /, '') + ')' + (fs.length ? ' e a(s) ' + fs.length + ' foto(s) dela' : '') + '?\n\nNão dá para desfazer.')) return;
    b.disabled = true; await apagarEv(e, fs); });
}
function detalhe(id, mantemRolagem) {
  const p = itens().find(x => x.id === id); if (!p) { closeSheet(); return; }
  // fechada: fotos e histórico podem não ter vindo, ou ter mudado
  if (!mantemRolagem && p.status === 'fechada' && !p._fila && navigator.onLine) buscarPor([id]).then(reabrirDetalhe).catch(e => console.warn(e));
  const rol = mantemRolagem ? $('ovlB').scrollTop : 0;
  const op = FILA.find(o => o.id === id && o.erro);
  const fotos = t => p.fotos.filter(x => x.tipo === t);
  const corr = CORRIGIR === id && ehAdmin();
  const galeria = arr => arr.length ? `<div class="fotos">${arr.map(x => `<span class="ft">${corr && x.id && !x.local ? `<button type="button" class="ft-x" data-apfoto="${esc(x.id)}" aria-label="Apagar esta foto">✕</button>` : ''}<span class="ph muted" style="display:grid;place-items:center;height:100%;font-size:.7rem">${x.local ? 'no aparelho' : 'carregando'}</span>${dataFoto(x) ? `<span class="ft-dt">${dataFoto(x)}</span>` : ''}<img data-zoom alt="Foto" data-foto='${esc(JSON.stringify(x))}' hidden style="position:absolute;inset:0"></span>`).join('')}</div>` : '<span class="muted">Nenhuma.</span>';
  const evTxt = e => e.acao === 'criada' ? (e.para === 'avaliacao' ? (p.seguranca ? 'registrou e mandou para a Segurança avaliar' : 'sugeriu a pendência') : 'registrou a pendência')
    : e.acao === 'status' && e.de === 'avaliacao' && e.para === 'aberta' ? 'aprovou e encaminhou para correção'
    : e.acao === 'status' && e.para === 'recusada' ? 'não aprovou' : e.acao === 'editada' ? 'editou os dados' : e.acao === 'foto' ? (e.para === 'reinspecao' ? 'anexou foto da reinspeção' : 'anexou foto do ' + e.para)
    : e.acao === 'reinspecao' ? (e.para === 'resolvida' ? 'reinspecionou: resolvida' : e.para === 'sem_correcao' ? 'reinspecionou: aceita sem correção' : 'reinspecionou: continua pendente')
    : e.acao === 'status' && e.para === 'sem_correcao' ? (/reinspeção/i.test(e.comentario || '') ? 'mudou para “Fechada sem correção”' : 'fechou sem correção')
    : e.acao === 'status' && /reinspeção/i.test(e.comentario || '') ? 'mudou para “' + (ST[e.para] || e.para) + '”'
    : e.acao === 'ajuste' ? 'corrigiu o histórico' : e.acao === 'comentario' ? 'comentou' : e.acao === 'excluida' ? (/restaurada/.test(e.comentario || '') ? 'restaurou da lixeira' : 'mandou para a lixeira')
    : (e.para === 'aberta' && (e.de === 'corrigida' || e.de === 'fechada')) ? (e.de === 'fechada' ? 'reabriu' : 'reprovou a correção') : 'mudou para “' + (ST[e.para] || e.para) + '”';
  const evs = p.eventos.filter(e => corr || e.acao !== 'ajuste').sort((a, b) => String(b.em).localeCompare(String(a.em)));
  const tem = podeCriar();   // todos menos Consulta
  const aval = p.status === 'avaliacao';
  const pode = { iniciar: tem && p.status === 'aberta', corrigir: tem && (p.status === 'aberta' || p.status === 'em_correcao'), fechar: p.status === 'corrigida' && fecha(p), reprovar: p.status === 'corrigida' && fecha(p), reabrir: p.status === 'fechada' && fecha(p),
    encaminhar: aval && avalia(p), recusar: aval && avalia(p), editar: editor(p) && p.status !== 'fechada' && !(aval && avalia(p)), excluir: editor(p) && !producao() && !aval && !(p.seguranca && perfil() === 'engenharia'),
    tirarSeg: p.seguranca && !p._fila && ['admin', 'seguranca'].includes(perfil()) };
  // ações: as do status ficam no rodapé; Editar vai junto quando cabe; o resto vai para o "⋯"
  pode.reinsp = ['aberta', 'em_correcao', 'corrigida'].includes(p.status) && fecha(p);
  const BT = { reinsp: ['dRei', 'ghost', 'Reinspecionar'], iniciar: ['dIni', 'ghost', 'Iniciar correção'], corrigir: ['dCor', '', 'Marcar como corrigida'], reprovar: ['dRep', 'danger', 'Reprovar'], fechar: ['dFec', 'ok', 'Aprovar e fechar'],
    reabrir: ['dReab', 'ghost', 'Reabrir'], recusar: ['dRec', 'danger', 'Não aprovar'], encaminhar: ['dEnc', 'ok', 'Encaminhar para correção'] };
  const doStatus = Object.keys(BT).filter(k => pode[k]);
  const editarNoRodape = pode.editar && doStatus.length < 2;
  const menu = [pode.editar && !editarNoRodape ? '<button type="button" role="menuitem" id="dEd">Editar</button>' : '', pode.reinsp ? '<button type="button" role="menuitem" id="dSemCor">Fechar sem correção</button>' : '', pode.tirarSeg ? '<button type="button" role="menuitem" id="dTSeg">Não é de segurança</button>' : '', '<button type="button" role="menuitem" id="dPdf">Exportar PDF (individual)</button>', ehAdmin() && !p._fila ? `<button type="button" role="menuitem" id="dCorr">${corr ? 'Sair da correção do histórico' : 'Corrigir histórico e fotos'}</button>` : '', pode.excluir ? '<button type="button" role="menuitem" class="ruim" id="dDel">Excluir</button>' : ''].filter(Boolean);
  // título: a descrição curta; sem descrição (ou muito longa), o tipo do problema
  const desc = String(p.descricao || '').trim(), descTitulo = desc && desc.length <= 90 && !desc.includes('\n');
  const prazoTxt = p.status === 'fechada' ? '' : vencida(p) ? `<b class="ruim">Venceu em ${fmtD(p.prazo)}</b>` : p.prazo ? `<span>Prazo ${fmtD(p.prazo)}</span>` : '<span class="muted">Sem prazo</span>';
  const caixaFotos = (t, rot, botao, lista) => { const arr = lista || fotos(t); return `<div class="fi-fb"><span class="fi-fl">${rot}</span>${arr.length ? galeria(arr) : `<span class="muted fi-sem">Sem foto do ${t}</span>`}${botao || ''}</div>`; };
  // reinspeções: uma caixa para cada, com o resultado e as fotos tiradas nela. As fotos sobem logo antes
  // do registro da reinspeção: cada uma vai para a primeira reinspeção registrada depois dela
  // (a foto de "resolvida" é do tipo "depois" e entra na caixa da reinspeção que a fechou)
  const reinsp = p.eventos.filter(e => e.acao === 'reinspecao').sort((a, b) => String(a.em).localeCompare(String(b.em)));
  const daReinsp = fotosDasReinsp(p, reinsp);
  // a reinspeção que fechou a pendência (a última, se resolvida) é o "Depois": uma caixa só, com as fotos dela e as do depois
  const ultRes = reinsp.length && reinsp[reinsp.length - 1].para === 'resolvida' && p.status === 'fechada' ? reinsp.length - 1 : -1;
  const botoesRi = e => corr && e.id && !e.local ? `<span class="acts" style="justify-self:start"><button type="button" class="btn sm ghost" data-edev="${esc(String(e.id))}">Editar texto</button><button type="button" class="btn sm danger" data-apri="${reinsp.indexOf(e)}">Apagar esta reinspeção</button></span>` : '';
  const caixasReinsp = reinsp.map((e, i) => { if (i === ultRes) return ''; const arr = daReinsp[i];
    return `<div class="fi-fb ri ${e.para}"><span class="fi-fl">${i + 1}ª reinspeção${SEP}${fmtD(e.em)}${SEP}<b>${RI_TXT[e.para] || e.para}</b></span>${arr.length ? galeria(arr) : '<span class="muted fi-sem">Sem foto</span>'}${e.comentario ? `<span class="muted" style="justify-self:start">${esc(e.comentario)}</span>` : ''}${botoesRi(e)}</div>`; }).join('');
  const depoisSoltas = fotos('depois').filter(f => !daReinsp.some((a, i) => i !== ultRes && a.includes(f)));
  const addDepois = pode.corrigir ? '<button type="button" class="btn ghost fi-add" id="dCor2">+ Adicionar foto</button>' : corr && !p._fila ? '<button type="button" class="btn ghost fi-add" id="dAddDep">+ Adicionar foto do depois</button>' : '';
  const caixaDepois = ultRes < 0 && stK(p) === 'sem_correcao' && !depoisSoltas.length && !addDepois ? '' : ultRes < 0 ? caixaFotos('depois', 'Depois', addDepois, depoisSoltas) : (() => { const e = reinsp[ultRes];
    return `<div class="fi-fb ri resolvida"><span class="fi-fl">Depois${SEP}${ultRes + 1}ª reinspeção${SEP}${fmtD(e.em)}${SEP}<b>${RI_TXT.resolvida}</b></span>${depoisSoltas.length ? galeria(depoisSoltas) : '<span class="muted fi-sem">Sem foto do depois</span>'}${e.comentario ? `<span class="muted" style="justify-self:start">${esc(e.comentario)}</span>` : ''}${addDepois}${botoesRi(e)}</div>`; })();
  const insp = fotos('antes')[0], dIns = insp ? fmtD(insp.tirada_em || insp.em || p.criado_em) : fmtD(p.criado_em);
  const kv = [
    ['Bloqueia', (p.bloqueios || []).length ? p.bloqueios.map(b => b.servico + (b.local ? ' (' + b.local + ')' : '')).join('; ') : ''],
    ['Observações', p.observacoes], ['Registrada', fmtDH(p.criado_em) + ' por ' + nomeDe(p.criado_por)]
  ].filter(x => x[1]);
  const temPlanta = p.ponto && PLANTAS[p.ponto.pav];
  openSheet((p.numero ? 'Pendência #' + p.numero : 'Pendência (nº pendente)'), `<div class="fi">
    <div class="fi-top">
      <h2 class="fi-tit">${esc(descTitulo ? desc : p.tipo)}</h2>
      <p class="fi-loc">${esc(rotLocal(p))}</p>
      <div class="fi-pills"><span class="fi-pr pri-${p.prioridade}">${PRI[p.prioridade][0]}</span><span class="fi-st st-${stK(p)}">${stTxt(p)}</span>${p.seguranca ? '<span class="fi-st">Segurança do trabalho</span>' : ''}${prazoTxt}${incompleta(p) && p.status !== 'fechada' ? '<span class="inc">Incompleta</span>' : ''}${p._fila ? '<span class="tag fila">aguardando envio</span>' : ''}</div>
      ${descTitulo ? `<p class="fi-tipo">${esc(p.tipo)}</p>` : desc ? `<p class="fi-desc">${esc(desc)}</p>` : ''}
      <div class="fi-resp"><span class="fi-l">Responsável pela correção</span><b>${esc([p.disciplina && p.disciplina !== A_DEFINIR ? p.disciplina : 'Ofício a definir', rotQuemCorrige(p)].filter(Boolean).join(SEP))}</b></div>
      ${kv.length ? `<dl class="fi-kv">${kv.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}
    </div>
    ${avisoPers(p.pavimento, p.unidade)}
    ${aval ? `<div class="aviso info">${avalia(p) ? (p.seguranca ? 'Pendência de segurança para você avaliar.' : 'Sugestão para você avaliar.') + ' Escolha quem corrige e encaminhe, ou não aprove.' : 'Aguardando ' + quemAvalia(p) + ' avaliar.'}</div>` : ''}
    ${op ? `<div class="aviso">Não foi enviado: ${esc(op.erro)}<div class="acts" style="margin-top:6px"><button class="btn sm" id="dRetry" type="button">${op.conflito ? 'Salvar a minha mesmo assim' : 'Tentar de novo'}</button><button class="btn sm danger" id="dDescartar" type="button">${op.conflito ? 'Ficar com a da outra pessoa' : 'Descartar esta alteração'}</button></div></div>` : ''}
    <div class="fi-meio${temPlanta ? '' : ' so'}">
      <section><h3>Fotos</h3><div class="fi-fotos">${caixaFotos('antes', reinsp.length ? 'Inspeção' + SEP + dIns : 'Antes')}${caixasReinsp}${caixaDepois}</div></section>
      ${temPlanta ? `<section><h3>Local na planta</h3><p class="muted fi-sub">${esc(rotLocal(p))}</p><div class="fi-pl">${plantaBox(p.ponto.pav, [{ u: p.ponto.u, v: p.ponto.v, cor: COR_ST[stK(p)] }], 'ficha')}<button type="button" class="btn sm fi-amp" id="dAmp">Ampliar planta</button></div></section>` : ''}
    </div>
    <section class="fi-at"><h3>Atividade</h3>
      ${tem ? `<div class="com"><textarea id="dCom" rows="1" maxlength="2000" placeholder="Adicionar comentário" aria-label="Comentário (não muda o status)"></textarea><button class="btn ghost" id="dComOk" type="button">Enviar</button></div>` : ''}
      ${corr ? '<div class="aviso info">Modo de correção: toque em ✕ para apagar uma foto ou um registro lançado por engano. Cada correção fica anotada no histórico (só aparece aqui).</div>' : ''}
      <div class="fi-hist">${evs.map(e => `<div${e.acao === 'ajuste' ? ' class="aj"' : ''}>${corr && e.id && !e.local && e.acao !== 'criada' && e.acao !== 'ajuste' ? `<button type="button" class="ev-x" data-apev="${esc(String(e.id))}" aria-label="Apagar este registro">✕</button>${['comentario', 'status', 'reinspecao'].includes(e.acao) ? `<button type="button" class="ev-x ed" data-edev="${esc(String(e.id))}" aria-label="Editar o texto">${ic('editar', '✏️')}</button>` : ''}` : ''}<b>${esc(nomeDe(e.por))}</b> ${esc(evTxt(e))}<small>${fmtDH(e.em)}${e.local ? SEP + 'aguardando envio' : ''}</small>${e.comentario ? `<span class="cm">${esc(e.comentario)}</span>` : ''}</div>`).join('')}</div>
    </section></div>`,
    `<span class="msg" id="dMsg"></span>
     ${editarNoRodape ? '<button class="btn ghost" id="dEd" type="button">Editar</button>' : ''}
     ${doStatus.map(k => `<button class="btn ${BT[k][1]}" id="${BT[k][0]}" type="button">${BT[k][2]}</button>`).join('')}`);
  // topo da ficha: "⋯" com as outras ações e, no celular, voltar
  $('ovl').classList.add('ficha-ovl');
  const hd = $('ovl').querySelector('.sheet>header');
  hd.insertAdjacentHTML('afterbegin', '<button type="button" class="x ovl-extra fi-volta" aria-label="Voltar para a lista">‹</button>');
  if (menu.length) { $('ovlX').insertAdjacentHTML('beforebegin', `<div class="ovl-extra fi-mais"><button type="button" class="x fi-mb" aria-haspopup="menu" aria-expanded="false" aria-label="Mais ações">⋯</button><div class="fi-menu" role="menu" hidden>${menu.join('')}</div></div>`);
    const mb = hd.querySelector('.fi-mb'), mm = hd.querySelector('.fi-menu');
    mb.onclick = ev => { ev.stopPropagation(); mm.hidden = !mm.hidden; mb.setAttribute('aria-expanded', String(!mm.hidden)); };
    mm.addEventListener('click', () => { mm.hidden = true; }); }
  hd.querySelector('.fi-volta').onclick = closeSheet;
  if ($('dCor2')) $('dCor2').onclick = () => formCorrigida(p);
  if ($('dAmp')) $('dAmp').onclick = () => { const b = $('ovlB').querySelector('.fi-meio'); const g = b.classList.toggle('pl-grande'); $('dAmp').textContent = g ? 'Reduzir planta' : 'Ampliar planta'; };
  if ($('dCom')) $('dCom').oninput = e => { e.target.style.height = 'auto'; e.target.style.height = Math.min(e.target.scrollHeight, 160) + 'px'; };
  $('ovl').dataset.det = id; if (rol) $('ovlB').scrollTop = rol;
  pintarFotos($('ovlB')); pintarPlantas($('ovlB'));
  if ($('dComOk')) $('dComOk').onclick = async () => { const t = $('dCom').value.trim(); if (!t) { $('dCom').focus(); return; }
    $('dComOk').disabled = true; await enfileirar({ op: 'comentario', id, texto: t }); toast('Comentário enviado.'); detalhe(id, true); };
  const B = id2 => $(id2);
  if (op) { B('dRetry').onclick = async () => { if (op.conflito) op.forcar = true; delete op.erro; await idbPut('fila', op.k, op); await carregarFila(); sincronizar(); closeSheet(); };
    B('dDescartar').onclick = async () => { if (!confirm('Descartar esta alteração? Ela não será enviada.')) return; const ops = FILA.filter(o => o.id === id && o.seq >= op.seq); for (const o of ops) { for (const f of o.fotos || []) await idbDel('blobs', f.fid); await idbDel('fila', o.k); } await carregarFila(); closeSheet(); }; }
  if (B('dEd')) B('dEd').onclick = () => formPend(id);
  if (B('dRei')) B('dRei').onclick = () => formReinsp([p.id], 0);
  if (B('dPdf')) B('dPdf').onclick = () => exportarIndividual(p);
  if (B('dSemCor')) B('dSemCor').onclick = () => { riGravar({ pav: null, ids: [p.id], i: 0, feitos: {}, rasc: { id: p.id, res: 'sem_correcao', prazo: 'manter', data: '', com: '', fotos: [] } }); formReinsp([p.id], 0); };
  if (B('dCorr')) B('dCorr').onclick = () => { CORRIGIR = corr ? null : id; detalhe(id, true); };
  if (corr) ligarCorrecao(p, reinsp, daReinsp);
  if (B('dIni')) B('dIni').onclick = async () => { await enfileirar({ op: 'status', id, para: 'em_correcao' }); toast('Correção iniciada.'); detalhe(id); };
  if (B('dCor')) B('dCor').onclick = () => formCorrigida(p);
  if (B('dFec')) B('dFec').onclick = async () => { await enfileirar({ op: 'status', id, para: 'fechada' }); toast('Pendência aprovada e fechada.'); detalhe(id); };
  if (B('dRep')) B('dRep').onclick = () => formComentario(p, 'Reprovar a correção', 'O que ainda está errado? (obrigatório; o encarregado vê este comentário)', 'Reprovar');
  if (B('dReab')) B('dReab').onclick = () => formComentario(p, 'Reabrir a pendência', 'Por que está sendo reaberta? (obrigatório)', 'Reabrir');
  if (B('dEnc')) B('dEnc').onclick = () => formPend(id, true);
  if (B('dRec')) B('dRec').onclick = () => formComentario(p, 'Não aprovar', 'Por que não vai virar pendência? (obrigatório; quem registrou vê este motivo)', 'Não aprovar', 'recusada');
  if (B('dTSeg')) B('dTSeg').onclick = () => formComentario(p, 'Não é de segurança', 'Por que não é de segurança? (obrigatório; a Engenharia passa a cuidar dela e vê este motivo)', 'Tirar a marca', 'tirar_seg');
  if (B('dDel')) B('dDel').onclick = async () => { if (!confirm('Excluir a pendência ' + (p.numero ? '#' + p.numero : '') + '?\n\nEla vai para a lixeira e some de vez em 30 dias. Até lá, o administrador pode restaurar.')) return;
    // ainda não foi enviada: basta descartar do aparelho
    const cr = FILA.find(o => o.id === id && o.op === 'criar' && !o.criada);
    if (cr) { for (const o of FILA.filter(o => o.id === id)) { for (const f of o.fotos || []) await idbDel('blobs', f.fid); await idbDel('fila', o.k); } await carregarFila(); }
    else await enfileirar({ op: 'excluir', id });
    closeSheet(); toast('Pendência excluída.'); };
}
function formCorrigida(p, rasc) {
  const novas = rasc ? rasc.novas : [], RK = p.id + ':cor';
  const guardar = () => rascGravar(RK, { id: p.id, cor: true, com: desenhar.c || '', fotos: rascFotos(novas) });
  const desenhar = () => {
    if (desenhar.ja) guardar(); desenhar.ja = true;
    $('ovlB').innerHTML = `<p style="margin:0"><b>${p.numero ? '#' + p.numero : 'Pendência'}</b>${SEP}${esc(rotLocal(p))}${SEP}${esc(p.tipo)}</p>
      <div class="fld"><span class="l">Foto do depois <span class="req">*</span></span><div class="fotos">${novas.map((x, i) => `<span class="ft"><img data-zoom alt="Foto" src="${x.url}" data-geo='${esc(JSON.stringify(x.geo || {}))}'><button type="button" data-rm="${i}" aria-label="Remover">×</button><button type="button" class="ft-ed" data-ed="${i}">${ic('editar', '✏️')} Marcar</button></span>`).join('')}</div>
        <div class="addft"><label>${ic('camera', '📷')} Tirar foto<input type="file" accept="image/*" capture="environment" id="cCam"></label><label>${ic('imagem', '🖼')} Da galeria<input type="file" accept="image/*" multiple id="cGal"></label></div></div>
      <div class="fld"><label for="cCom">Comentário (opcional)</label><textarea id="cCom" placeholder="O que foi feito">${esc(desenhar.c || '')}</textarea></div>
      <p class="muted" style="margin:0">${p.seguranca ? 'A Segurança' : 'A Engenharia'} confere e dá a baixa final.</p>`;
    $('cCom').oninput = e => { desenhar.c = e.target.value; guardar(); };
    const add = (files, origem) => preparar((async () => { if (files.length) toast('Preparando a foto (data e local)…', 4000); for (const a of files) { try { const { blob, geo } = await fotoNova(a, origem), x = { fid: uuid(), blob, url: URL.createObjectURL(blob), geo }; await idbPut('blobs', x.fid, blob); novas.push(x); } catch (e) { toast('Não foi possível ler a foto.'); } } fimPreparo(); desenhar(); })());
    $('cCam').onchange = e => add([...e.target.files], 'camera'); $('cGal').onchange = e => add([...e.target.files], 'galeria');
    $('ovlB').querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { const x = novas.splice(+b.dataset.rm, 1)[0]; URL.revokeObjectURL(x.url); idbDel('blobs', x.fid).catch(() => {}); desenhar(); });
    $('ovlB').querySelectorAll('[data-ed]').forEach(b => b.onclick = async () => { const nf = novas[+b.dataset.ed]; if (await editarFoto(nf)) { await idbPut('blobs', nf.fid, nf.blob); desenhar(); } });
  };
  openSheet('Marcar como corrigida', '', '<span class="msg" id="cMsg"></span><button class="btn ghost" id="cC" type="button">Voltar</button><button class="btn" id="cOk" type="button">Marcar como corrigida</button>', true);
  if (rasc) desenhar.c = rasc.com; desenhar(); AO_LARGAR = () => rascLargar(RK, novas);
  $('cC').onclick = () => { AO_LARGAR(); delete $('ovl').dataset.form; detalhe(p.id); };
  $('cOk').onclick = async () => { $('cOk').disabled = true; await esperarFotos($('cMsg')); $('cOk').disabled = false;
    if (!novas.length) { $('cMsg').className = 'msg err'; $('cMsg').textContent = 'Tire ao menos uma foto do depois.'; return; }
    $('cOk').disabled = true;
    try {
    for (const x of novas) URLS.set(x.fid, x.url);
    rascGravar(RK, null);
    await enfileirar({ op: 'fotos', id: p.id, fotos: novas.map(x => Object.assign({ fid: x.fid, tipo: 'depois' }, geoDe(x))) });
    await enfileirar({ op: 'status', id: p.id, para: 'corrigida', comentario: String(desenhar.c || '').trim() || null });
    } catch (e) { console.error(e); $('cOk').disabled = false; $('cMsg').className = 'msg err'; $('cMsg').textContent = 'Não foi possível salvar: ' + ((e && e.message) || e) + '. Tente de novo.'; return; }
    delete $('ovl').dataset.form; toast('Marcada como corrigida. ' + (p.seguranca ? 'A Segurança' : 'A Engenharia') + ' vai conferir.', 5000); detalhe(p.id);
  };
}
/* ---------------- Reinspeção ----------------
   Voltar ao local e dizer, para cada pendência: continua (com foto do dia e, se quiser, prazo novo)
   ou resolvida (fecha). No andar inteiro, uma pendência depois da outra. */
const podeReinsp = p => ['aberta', 'em_correcao', 'corrigida'].includes(p.status) && fecha(p);
// andamento salvo no aparelho: se o navegador recarregar (ou fechar a aba), a reinspeção continua de onde parou
const RI_K = () => 'reinsp:' + OBRA;
function riLer() { try { const x = JSON.parse(localStorage.getItem(RI_K()) || 'null'); return x && x.ids && Date.now() - x.em < 864e5 ? x : null; } catch (e) { return null; } }
function riGravar(x) { try { if (x) { x.em = Date.now(); localStorage.setItem(RI_K(), JSON.stringify(x)); } else localStorage.removeItem(RI_K()); } catch (e) {} }
const diaLocal = s2 => { const d = new Date(s2); return isNaN(d) ? '' : iso(d); };
const ultReinsp = p => (p.eventos || []).filter(e => e.acao === 'reinspecao').sort((a, c) => String(a.em).localeCompare(String(c.em))).pop() || null;
const reinspHoje = p => { const r = ultReinsp(p); return !!r && diaLocal(r.em) === hoje(); };
const lugarDe = x => x.local_tipo === 'Apartamento' && x.unidade ? 'Apto ' + x.unidade : [x.local_tipo, x.unidade].filter(Boolean).join(' ') || x.pavimento;
const aptoN = x => { const m = /(\d+)/.exec(String(x.unidade || '')); return m ? +m[1] : 1e9; };
const ordReinsp = (a, c) => aptoN(a) - aptoN(c) || String(a.comodo || '').localeCompare(String(c.comodo || '')) || (a.numero || 1e9) - (c.numero || 1e9);
// "Reinspecionar o andar": continua a que parou, ou escolhe entre só as que faltam hoje e todas
function iniciarAndar(pav) {
  if (TELA) return TELA.reinspecionar(pav);
  const ses = riLer();
  const comecar = ids => { if (!ids.length) { toast('Nada para reinspecionar.'); return; } riGravar({ pav, ids, i: 0, feitos: {} }); formReinsp(ids, 0); };
  const escolher = () => {
    const todas = itens().filter(x => x.pavimento === pav && podeReinsp(x)).sort(ordReinsp), feitas = todas.filter(reinspHoje), faltam = todas.filter(x => !reinspHoje(x));
    if (!feitas.length) return comecar(todas.map(x => x.id));
    openSheet('Reinspecionar o ' + pav, `<div style="display:grid;gap:10px"><p style="margin:0"><b>${feitas.length} de ${todas.length}</b> pendências deste andar já foram reinspecionadas hoje.</p>
      <p class="muted" style="margin:0">${feitas.map(x => (x.numero ? '#' + x.numero : '') + ' ' + esc(lugarDe(x))).join(SEP)}</p></div>`,
      `${faltam.length ? `<button class="btn" id="aFal" type="button">Só as ${faltam.length} que faltam</button>` : ''}<button class="btn ghost" id="aTod" type="button">Todas as ${todas.length}</button>`);
    if ($('aFal')) $('aFal').onclick = () => comecar(faltam.map(x => x.id)); $('aTod').onclick = () => comecar(todas.map(x => x.id));
  };
  if (ses && ses.pav === pav && ses.i < ses.ids.length) {
    const p = itens().find(x => x.id === ses.ids[ses.i]);
    openSheet('Reinspecionar o ' + pav, `<p style="margin:0">Há uma reinspeção deste andar em andamento: parou em <b>${esc(p ? lugarDe(p) : '—')}</b> (pendência ${ses.i + 1} de ${ses.ids.length}).</p>`,
      `<button class="btn ghost" id="aNova" type="button">Começar de novo</button><button class="btn" id="aCont" type="button">Continuar de onde parei</button>`);
    $('aCont').onclick = () => formReinsp(ses.ids, ses.i); $('aNova').onclick = () => { riGravar(null); escolher(); };
  } else escolher();
}
async function formReinsp(ids, i) {
  if (TELA) return TELA.reinspecionar((riLer() || {}).pav, ids[i]);
  const seq = ids.length > 1, ses = riLer() || {};
  const p = itens().find(x => x.id === ids[i]);
  if (!p || !podeReinsp(p) && !(ses.feitos || {})[ids[i]]) { if (i + 1 < ids.length) return formReinsp(ids, i + 1); fimAndar(); return; }
  // guarda onde está (e o rascunho desta pendência, com as fotos já no aparelho)
  const sv = { pav: seq ? (ses.pav || p.pavimento) : null, ids, i, feitos: ses.feitos || {}, rascs: ses.rascs, rasc: ses.rasc && ses.rasc.id === p.id ? ses.rasc : (ses.rascs || {})[p.id] || null };   // rascs: rascunhos da versão nova, uma por pendência
  riGravar(sv);
  const r0 = sv.rasc, f = r0 ? { res: r0.res || '', prazo: r0.prazo || 'manter', data: r0.data || '', com: r0.com || '' } : { res: '', prazo: 'manter', data: '', com: '' };
  const novas = [];
  if (r0 && r0.fotos) for (const x of r0.fotos) { const b = await idbGet('blobs', x.fid).catch(() => null); if (b) novas.push({ fid: x.fid, blob: b, url: URL.createObjectURL(b), geo: x.geo || null }); }
  const rascunho = () => { sv.rasc = { id: p.id, res: f.res, prazo: f.prazo, data: f.data, com: f.com, fotos: novas.map(x => ({ fid: x.fid, geo: x.geo })) }; riGravar(sv); };
  const ult = (() => { const ri = p.fotos.filter(x => x.tipo === 'reinspecao'); return (ri.length ? ri.slice(-3) : p.fotos.filter(x => x.tipo === 'antes').slice(0, 3)); })();
  const evR = (p.eventos || []).filter(e => e.acao === 'reinspecao').sort((a, c) => String(a.em).localeCompare(String(c.em))), ur = evR[evR.length - 1];
  const todos = seq ? ids.map(id => itens().find(x => x.id === id)).filter(Boolean) : [], doLugar = todos.filter(x => lugarDe(x) === lugarDe(p));
  const lugares = [...new Set(todos.map(lugarDe))], nLugar = lugares.indexOf(lugarDe(p)) + 1, kLugar = doLugar.findIndex(x => x.id === p.id) + 1;
  const desenhar = () => {
    $('ovlB').innerHTML = `<div style="display:grid;gap:12px">
      ${seq ? `<div class="ri-prog"><span>${esc(p.pavimento)}: local <b>${nLugar} de ${lugares.length}</b>${SEP}pendência <b>${i + 1} de ${ids.length}</b></span><span class="ri-trilha">${lugares.map((l, k) => `<i class="${k + 1 < nLugar ? 'feito' : k + 1 === nLugar ? 'aqui' : ''}" title="${esc(l)}"></i>`).join('')}</span></div>` : ''}
      <div class="ri-top"><b>${p.numero ? '#' + p.numero : 'Pendência'} · ${esc(String(p.descricao || '').trim() || p.tipo)}</b><span class="muted">${esc(rotLocal(p))} · ${esc(p.disciplina || '')}</span>
        <span class="muted">Inspecionada em ${fmtD(p.criado_em)} · ${stTxt(p)}${p.prazo ? SEP + 'prazo ' + fmtD(p.prazo) : ''}</span>
        ${ur ? `<div class="ri-ja${diaLocal(ur.em) === hoje() ? ' hoje' : ''}">${diaLocal(ur.em) === hoje() ? '<b>Já reinspecionada hoje</b>' : 'Última reinspeção em <b>' + fmtD(ur.em) + '</b>'} às ${new Date(ur.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}${SEP}${RI_TXT[ur.para] || ur.para}${evR.length > 1 ? SEP + evR.length + ' reinspeções' : ''}${ur.local ? SEP + '<i>aguardando envio</i>' : ''}${ur.comentario ? '<br><span class="muted">“' + esc(ur.comentario) + '”</span>' : ''}</div>` : ''}</div>
      <div class="ri-res"><button type="button" class="ri-b nao" data-res="continua" aria-pressed="${f.res === 'continua'}">✗ Continua pendente</button><button type="button" class="ri-b sim" data-res="resolvida" aria-pressed="${f.res === 'resolvida'}">✓ Resolvida</button><button type="button" class="ri-b assim" data-res="sem_correcao" aria-pressed="${f.res === 'sem_correcao'}">⊘ Aceita sem correção</button></div>
      <div class="ri-par"><div class="fld"><span class="l">Antes</span>${ult.length ? `<div class="fotos">${ult.map(x => `<span class="ft"><span class="ph muted" style="display:grid;place-items:center;height:100%;font-size:.7rem">…</span>${dataFoto(x) ? `<span class="ft-dt">${dataFoto(x)}</span>` : ''}<img data-zoom alt="Foto" data-foto='${esc(JSON.stringify(x))}' hidden></span>`).join('')}</div>` : '<span class="muted">Sem foto.</span>'}</div>
      <div class="fld"><span class="l">Hoje <span class="req">*</span></span><div class="fotos">${novas.map((x, k) => `<span class="ft"><img data-zoom alt="Foto" src="${x.url}" data-geo='${esc(JSON.stringify(x.geo || {}))}'><button type="button" data-rm="${k}" aria-label="Remover">×</button></span>`).join('')}</div>
        <div class="addft"><label>${ic('camera', '📷')} Tirar foto<input type="file" accept="image/*" capture="environment" id="riCam"></label><label>${ic('imagem', '🖼')} Da galeria<input type="file" accept="image/*" multiple id="riGal"></label></div></div></div>
      ${f.res === 'continua' ? `<div class="fld"><span class="l">Prazo</span><div class="opts">
        <button type="button" class="opt" data-pz="manter" aria-pressed="${f.prazo === 'manter'}">Manter${p.prazo ? ' (' + fmtD(p.prazo).slice(0, 5) + ')' : ''}</button>
        ${[2, 7].map(n => `<button type="button" class="opt" data-pz="${n}" aria-pressed="${f.prazo === String(n)}">+${n} dias (${fmtD(somaDias(hoje(), n)).slice(0, 5)})</button>`).join('')}
        <button type="button" class="opt" data-pz="data" aria-pressed="${f.prazo === 'data'}">Outra data</button></div>
        ${f.prazo === 'data' ? `<input type="date" id="riData" value="${esc(f.data)}" min="${hoje()}" style="max-width:200px">` : ''}</div>` : ''}
      ${f.res ? `<div class="fld"><label for="riCom">${f.res === 'sem_correcao' ? 'Justificativa da aceitação <span class="req">*</span>' : 'Comentário (opcional)'}</label><input id="riCom" value="${esc(f.com)}" placeholder="${f.res === 'continua' ? 'Ex.: fizeram só metade' : f.res === 'sem_correcao' ? 'Ex.: desvio de esquadro dentro da tolerância' : 'Ex.: conferido com o mestre'}"></div>${f.res === 'sem_correcao' ? '<p class="muted" style="margin:0">A pendência fecha como “Fechada sem correção”.</p>' : ''}` : ''}
    </div>`;
    const B = $('ovlB');
    pintarFotos(B);
    const ler = () => { if ($('riCom')) f.com = $('riCom').value; if ($('riData')) f.data = $('riData').value; };
    if ($('riCom')) $('riCom').oninput = () => { ler(); rascunho(); }; if ($('riData')) $('riData').onchange = () => { ler(); rascunho(); };
    B.querySelectorAll('[data-res]').forEach(b => b.onclick = () => { ler(); f.res = b.dataset.res; rascunho(); desenhar(); });
    B.querySelectorAll('[data-pz]').forEach(b => b.onclick = () => { ler(); f.prazo = b.dataset.pz; rascunho(); desenhar(); });
    // a foto vai para o aparelho na hora (não se perde se o navegador recarregar)
    const add = (files, origem) => preparar((async () => { ler(); if (files.length) toast('Preparando a foto (data e local)…', 4000);
      for (const a of files) { try { const { blob, geo } = await fotoNova(a, origem); const x = { fid: uuid(), blob, url: URL.createObjectURL(blob), geo }; await idbPut('blobs', x.fid, blob); novas.push(x); } catch (e) { toast('Não foi possível ler a foto.'); } }
      fimPreparo(); rascunho(); desenhar(); if ($('riMsg')) $('riMsg').textContent = ''; })());
    $('riCam').onchange = e => add([...e.target.files], 'camera'); $('riGal').onchange = e => add([...e.target.files], 'galeria');
    B.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { ler(); const x = novas.splice(+b.dataset.rm, 1)[0]; URL.revokeObjectURL(x.url); idbDel('blobs', x.fid).catch(() => {}); rascunho(); desenhar(); });
  };
  const largar = () => { novas.forEach(x => URL.revokeObjectURL(x.url)); delete $('ovl').dataset.form; };
  openSheet(seq ? 'Reinspeção' + SEP + lugarDe(p) + SEP + kLugar + ' de ' + doLugar.length : 'Reinspeção', '',
    `<span class="msg" id="riMsg"></span>${seq ? `<button class="btn ghost" id="riPula" type="button">${i + 1 < ids.length ? 'Pular' : 'Terminar'}</button>` : '<button class="btn ghost" id="riC" type="button">Voltar</button>'}<button class="btn" id="riOk" type="button">${seq && i + 1 < ids.length ? 'Salvar e próxima' : 'Salvar'}</button>`, true);
  desenhar();
  const proxima = () => { const prox = itens().find(x => x.id === ids[i + 1]); if (prox && lugarDe(prox) !== lugarDe(p)) setTimeout(() => toast(lugarDe(p) + ' concluído. Agora: ' + lugarDe(prox) + '.', 3000), 50); formReinsp(ids, i + 1); };
  if ($('riC')) $('riC').onclick = () => { for (const x of novas) idbDel('blobs', x.fid).catch(() => {}); riGravar(null); largar(); detalhe(p.id); };
  if ($('riPula')) $('riPula').onclick = () => { for (const x of novas) idbDel('blobs', x.fid).catch(() => {}); largar(); sv.feitos[p.id] = 'pulada'; sv.rasc = null; sv.i = i + 1; riGravar(sv);
    if (i + 1 < ids.length) proxima(); else fimAndar(); };
  $('riOk').onclick = async () => {
    $('riOk').disabled = true; await esperarFotos($('riMsg')); $('riOk').disabled = false;
    if ($('riCom')) f.com = $('riCom').value; if ($('riData')) f.data = $('riData').value;
    const erro = t => { $('riMsg').className = 'msg err'; $('riMsg').textContent = t; };
    if (!f.res) return erro('Escolha: continua pendente ou resolvida.');
    if (f.res === 'sem_correcao' && !f.com.trim()) return erro('Escreva a justificativa da aceitação.');
    if (!novas.length) return erro(f.res === 'sem_correcao' ? 'Tire a foto da condição aceita: ela é o registro do que foi aceito.' : f.res === 'resolvida' ? 'Tire a foto do resolvido: ela fica como a foto do depois.' : 'Tire a foto de como está hoje: ela é o comprovante da reinspeção.');
    const prazo = f.res !== 'continua' || f.prazo === 'manter' ? null : f.prazo === 'data' ? f.data : somaDias(hoje(), +f.prazo);
    if (f.res === 'continua' && f.prazo === 'data' && !f.data) return erro('Escolha a data do prazo.');
    $('riOk').disabled = true;
    try {
      for (const x of novas) URLS.set(x.fid, x.url);
      await enfileirar({ op: 'reinspecao', id: p.id, resultado: f.res, comentario: f.com.trim() || null, prazo,
        fotos: novas.map(x => Object.assign({ fid: x.fid, tipo: f.res === 'resolvida' ? 'depois' : 'reinspecao' }, geoDe(x))) });
    } catch (e) { $('riOk').disabled = false; return erro('Não foi possível salvar: ' + ((e && e.message) || e)); }
    delete $('ovl').dataset.form;
    sv.feitos[p.id] = f.res; sv.rasc = null; sv.i = i + 1; riGravar(seq ? sv : null);
    toast((p.numero ? '#' + p.numero + ': ' : '') + (f.res === 'resolvida' ? 'resolvida e fechada.' : f.res === 'sem_correcao' ? 'fechada sem correção.' : 'continua pendente' + (prazo ? ', prazo ' + fmtD(prazo).slice(0, 5) : '') + '.'), 3500);
    if (seq && i + 1 < ids.length) proxima(); else if (seq) fimAndar(); else detalhe(p.id);
  };
}
// fim do andar: resumo do que foi feito
function fimAndar() {
  const ses = riLer(); riGravar(null); closeSheet();
  const v = Object.values((ses && ses.feitos) || {}), n = k => v.filter(x => x === k).length;
  toast('Reinspeção do andar terminada: ' + n('continua') + ' continuam, ' + n('resolvida') + ' resolvida(s)' + (n('sem_correcao') ? ', ' + n('sem_correcao') + ' fechada(s) sem correção' : '') + (n('pulada') ? ', ' + n('pulada') + ' pulada(s)' : '') + '.', 6000);
}
function formComentario(p, titulo, rotulo, botao, para) {
  openSheet(titulo, `<p style="margin:0"><b>${p.numero ? '#' + p.numero : 'Pendência'}</b>${SEP}${esc(rotLocal(p))}</p><div class="fld"><label for="rCom">${esc(rotulo)}</label><textarea id="rCom"></textarea></div>`,
    `<span class="msg" id="rMsg"></span><button class="btn ghost" id="rC" type="button">Voltar</button><button class="btn danger" id="rOk" type="button">${esc(botao)}</button>`, true);
  $('rCom').focus();
  $('rC').onclick = () => { delete $('ovl').dataset.form; detalhe(p.id); };
  $('rOk').onclick = async () => { const c = $('rCom').value.trim(); if (!c) { $('rMsg').className = 'msg err'; $('rMsg').textContent = 'Escreva o motivo.'; return; }
    if (para === 'sem_correcao') { await enfileirar({ op: 'semcorrecao', id: p.id, comentario: c }); delete $('ovl').dataset.form; toast('Fechada sem correção.', 4000); detalhe(p.id); return; }
    if (para === 'tirar_seg') { await enfileirar({ op: 'tirarseg', id: p.id, comentario: c }); delete $('ovl').dataset.form; toast('A pendência passou para a Engenharia.', 5000); closeSheet(); return; }
    await enfileirar({ op: 'status', id: p.id, para: para || 'aberta', comentario: c }); delete $('ovl').dataset.form;
    if (para === 'recusada') { toast('Não aprovada. Ela sai da lista e fica 30 dias na lixeira.', 5000); closeSheet(); return; }
    toast(botao === 'Reprovar' ? 'Correção reprovada. A pendência voltou para “aberta”.' : 'Pendência reaberta.', 5000); detalhe(p.id); };
}

/* ---------------- relatório em PDF ---------------- */
const GRUPOS = { disciplina: 'Ofício de quem corrige', tipo: 'Tipo de problema', pavimento: 'Pavimento' };
const FSTATUS_N = NOVA ? { abertas: 'Falta corrigir', naberto: 'Falta corrigir e para avaliar' } : {};
const FSTATUS = { naberto: [FSTATUS_N.naberto || 'Abertas, em correção e em avaliação', p => ['aberta', 'em_correcao', 'avaliacao'].includes(p.status)], corfec: ['Corrigidas e fechadas', p => p.status === 'corrigida' || p.status === 'fechada'], nfechadas: [NOVA ? 'Abertas' : 'Não fechadas', p => ANDAMENTO.includes(p.status)], avaliacao: ['Em avaliação', p => p.status === 'avaliacao'], abertas: [FSTATUS_N.abertas || 'Abertas e em correção', p => p.status === 'aberta' || p.status === 'em_correcao'], corrigidas: ['Corrigidas (aguardando aprovação)', p => p.status === 'corrigida'], fechadas: ['Fechadas', p => p.status === 'fechada'], semcor: ['Fechadas sem correção', p => p.status === 'fechada' && p.sem_correcao], todas: ['Todas', () => true] };
// opções do relatório fotográfico guardadas neste aparelho (logo da empresa e endereço de cada obra)
const lsLer = k => { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } };
const lsGravar = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); return true; } catch (e) { return false; } };
// reduz o logo (até 600 px) e mantém a transparência
async function lerLogo(arq) {
  const u = URL.createObjectURL(arq); const img = new Image();
  try { await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = u; }); } finally { setTimeout(() => URL.revokeObjectURL(u), 2000); }
  const sc = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight)); const cv = document.createElement('canvas');
  cv.width = Math.round(img.naturalWidth * sc); cv.height = Math.round(img.naturalHeight * sc); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
  return cv.toDataURL('image/png');
}
async function formRelatorio() {
  if (!window.jspdf) { try { await AppObra.lib('jspdf'); } catch (e) {} }
  if (!window.jspdf) { toast('A biblioteca de PDF não carregou. Verifique a conexão.'); return; }
  let logo = lsLer('pend_logo');
  openSheet('Relatório em PDF', `<div class="fld"><span class="l">Modelo</span><div class="opts small" id="rgMod"><button type="button" class="opt" data-mod="consolidado">Consolidado (2 por página)</button><button type="button" class="opt" data-mod="individual">Individual (1 por página)</button><button type="button" class="opt" data-mod="foto">Fotográfico</button><button type="button" class="opt" data-mod="lista">Lista detalhada</button>${TELA ? '<button type="button" class="opt" data-mod="reinspecao">Resultado da reinspeção</button>' : ''}</div><div class="relmod"><span id="rgModV"></span><p id="rgModD"></p></div></div>
    <div class="fld" id="rgVer"><span class="l">Versão</span><div class="opts small"><button type="button" class="opt" data-ver="aberto">Em aberto (antes)</button><button type="button" class="opt" data-ver="pos">Pós-correção (antes e depois)</button></div></div>
    ${TELA ? `<div class="fld" id="rgSep"><span class="l">Arquivos</span><div class="opts small"><button type="button" class="opt" data-arq="um" aria-pressed="true">Um arquivo só</button><button type="button" class="opt" data-arq="cada" aria-pressed="false">Um para cada responsável</button></div></div>` : ''}
    <div class="fld" id="rgSt"><label for="rgS">Status</label><select id="rgS">${Object.entries(FSTATUS).map(([k, v]) => `<option value="${k}">${v[0]}</option>`).join('')}</select></div>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="rgL" checked> Usar também os filtros da lista (pavimento, ofício, tipo, prioridade, busca)</label>
    <div id="rgPav" style="display:grid;gap:12px">
      <div class="fld"><label for="rgEmp">Empresa (aparece no rodapé)</label><input id="rgEmp" value="${esc(lsLer('pend_empresa') || 'PAVEI Empreendimentos')}"></div>
      <div class="fld"><label for="rgEnd2">Endereço da obra</label><input id="rgEnd2" value="${esc(lsLer('pend_end_' + OBRA))}" placeholder="Ex.: Av. Osvaldo Aranha, 576 – Bom Fim – Porto Alegre/RS"></div>
    </div>
    <div id="rgFoto" style="display:grid;gap:12px">
      <div class="fld"><label for="rgTit">Título</label><input id="rgTit" value="${esc(lsLer('pend_rel_tit') || 'RELATÓRIO DE NÃO CONFORMIDADE')}"></div>
      <div class="fld"><label for="rgEnd">Endereço da obra</label><input id="rgEnd" value="${esc(lsLer('pend_end_' + OBRA))}" placeholder="Ex.: Av. Osvaldo Aranha, 576 – Bom Fim – Porto Alegre/RS"></div>
      <div class="fld"><label for="rgObj">Objeto</label><textarea id="rgObj" rows="2" placeholder="Ex.: Identificação de vazios de concretagem entre o Térreo e o 3º pavimento"></textarea></div>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="rgDep" checked> Incluir as fotos do depois (quando houver)</label>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="rgPl"> Incluir o local marcado na planta</label>
    </div>
    <div id="rgLogoBox">
      <div class="fld"><span class="l">Logo da empresa (aparece no topo de cada página)</span><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><img id="rgLogoV" alt="Logo" style="max-height:44px;max-width:180px;${logo ? '' : 'display:none'}" ${logo ? `src="${logo}"` : ''}>
        <label class="btn sm ghost" style="cursor:pointer">${logo ? 'Trocar logo' : 'Escolher imagem'}<input type="file" accept="image/*" id="rgLogo" hidden></label><button type="button" class="btn sm ghost" id="rgLogoX" ${logo ? '' : 'hidden'}>Tirar</button></div></div>
    </div>
    <div id="rgLista" hidden style="display:grid;gap:12px">
      <div class="fld"><label for="rgG">Agrupar por</label><select id="rgG">${Object.entries(GRUPOS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div>
      <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="rgF" checked> Incluir as fotos (antes e depois)</label>
    </div>
    <div id="rgP" hidden><div class="muted" id="rgPT"></div><div class="prog"><i id="rgPB"></i></div></div>`,
    '<span class="msg" id="rgM"></span><button class="btn ghost" id="rgC" type="button">Fechar</button><button class="btn" id="rgOk" type="button">Gerar PDF</button>');
  let mod = lsLer('pend_rel_mod2') || 'consolidado';
  let ver = lsLer('pend_rel_ver') || 'aberto';
  // status de cada versão do consolidado
  const SV = { aberto: [['abertas', FSTATUS.abertas[0]], ['avaliacao', 'Em avaliação'], ['naberto', FSTATUS.naberto[0]]], pos: [['corfec', 'Corrigidas e fechadas'], ['corrigidas', 'Só corrigidas (aguardando aprovação)'], ['fechadas', 'Só fechadas'], ['semcor', 'Só fechadas sem correção']] };
  const encherStatus = () => { const sel = $('rgS'), at = sel.value;
    const L3 = mod === 'consolidado' ? SV[ver] : Object.entries(FSTATUS).filter(([k]) => !['naberto', 'corfec'].includes(k)).map(([k, v]) => [k, v[0]]);
    sel.innerHTML = L3.map(([k, n]) => `<option value="${k}">${n}</option>`).join(''); if (L3.some(x => x[0] === at)) sel.value = at; };
  const DESC = { aberto: '2 por página: dados da pendência e fotos do antes.', pos: '2 por página: antes e depois, a correção e quem registrou, corrigiu e fechou.',
    individual: '1 por página: todos os dados, antes e depois, planta e linha do tempo.', foto: 'Só as fotos, separadas por pendência e numeradas.', lista: 'Lista agrupada com os dados e fotos pequenas.', reinspecao: 'O que a volta ao andar encontrou: resumo por responsável, o que ficou resolvido e o que continua, com antes e hoje.' };
  // miniatura de como fica a página de cada modelo
  const MINI = (() => {
    const pg = c => `<svg viewBox="0 0 62 86" aria-hidden="true"><rect x="4" y="4" width="14" height="4" rx="1" fill="#1d4e78"/><rect x="34" y="4" width="24" height="2.5" rx="1" fill="#24313d"/><rect x="42" y="7.5" width="16" height="1.6" rx=".8" fill="#9aa9b6"/><rect x="4" y="11" width="54" height=".8" fill="#103454"/>${c}<rect x="4" y="81" width="54" height=".5" fill="#cfd8e0"/></svg>`;
    const card = (y, h) => `<rect x="4" y="${y}" width="54" height="${h}" rx="1.5" fill="#fff" stroke="#cfd8e0" stroke-width=".5"/><rect x="4" y="${y}" width="54" height="1.6" rx=".8" fill="#103454"/><rect x="7" y="${y + 3.5}" width="13" height="2" rx=".6" fill="#1d4e78"/><rect x="7" y="${y + 6.5}" width="26" height="2" rx=".6" fill="#24313d"/>`;
    const foto = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx=".8" fill="${c || '#8fa7b8'}"/>`;
    const faixa = (y, h) => `<rect x="7" y="${y}" width="48" height="${h}" rx=".8" fill="#e6ecf1"/>`;
    const chips = y => `<rect x="20" y="${y}" width="10" height="5" rx="1" fill="#d6e4f3"/><rect x="32" y="${y}" width="10" height="5" rx="1" fill="#f9e3c4"/><rect x="44" y="${y}" width="10" height="5" rx="1" fill="#d5efdb"/><rect x="7" y="${y + 1}" width="10" height="1.4" fill="#1d4e78"/>`;
    const pill = (y, c) => `<rect x="45" y="${y + 3}" width="10" height="3" rx="1.5" fill="${c}"/>`;
    return {
      aberto: pg([14, 48].map(y => card(y, 31) + pill(y, '#f6ddb5') + faixa(y + 10, 5) + [0, 1, 2, 3].map(i => foto(7 + i * 12.3, y + 17, 11, 11)).join('')).join('')),
      pos: pg([14, 48].map(y => card(y, 31) + pill(y, '#cfe9d6') + foto(7, y + 10, 23, 9) + foto(32, y + 10, 23, 9, '#a9bccb') + faixa(y + 20.5, 3) + chips(y + 25)).join('')),
      individual: pg(card(14, 65) + pill(14, '#cfe9d6') + faixa(24, 6) + foto(7, 32, 23, 22) + foto(32, 32, 23, 22, '#a9bccb') + `<rect x="7" y="56" width="48" height="11" rx=".8" fill="#eef2f5"/><rect x="25" y="57.5" width="12" height="8" fill="#c9d4dd"/>` + chips(70)),
      foto: pg(card(14, 30) + foto(7, 24, 23, 17) + foto(32, 24, 23, 17) + card(47, 32) + foto(7, 57, 23, 17) + foto(32, 57, 23, 17, '#a9bccb')
        + [[8, 25], [33, 25], [8, 58], [33, 58]].map(([x, y]) => `<rect x="${x}" y="${y}" width="6" height="2.6" rx=".6" fill="#103454"/>`).join('')),
      lista: pg([15, 25, 35, 45, 55, 65].map(y => `<rect x="4" y="${y}" width="7" height="7" rx=".6" fill="#8fa7b8"/><rect x="13" y="${y + .5}" width="30" height="1.8" rx=".6" fill="#24313d"/><rect x="13" y="${y + 3.6}" width="40" height="1.4" rx=".6" fill="#9aa9b6"/>`).join(''))
    };
  })();
  const descAtual = () => { const k = mod === 'consolidado' ? ver : mod; $('rgModD').textContent = DESC[k] || ''; $('rgModV').innerHTML = MINI[k] || ''; };
  const vis = (id, on) => { $(id).hidden = !on; $(id).style.display = on ? 'grid' : 'none'; };
  const marcaMod = () => { $('rgMod').querySelectorAll('[data-mod]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mod === mod))); descAtual();
    vis('rgVer', mod === 'consolidado'); encherStatus();
    vis('rgFoto', mod === 'foto'); vis('rgLista', mod === 'lista'); vis('rgPav', mod === 'consolidado' || mod === 'individual'); vis('rgLogoBox', mod !== 'lista'); if (TELA) { vis('rgSep', ['consolidado', 'individual', 'foto'].includes(mod)); vis('rgSt', mod !== 'reinspecao'); } };
  $('rgMod').querySelectorAll('[data-mod]').forEach(b => b.onclick = () => { mod = b.dataset.mod; marcaMod(); });
  const marcaVer = () => $('rgVer').querySelectorAll('[data-ver]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ver === ver)));
  $('rgVer').querySelectorAll('[data-ver]').forEach(b => b.onclick = () => { ver = b.dataset.ver; marcaVer(); encherStatus(); descAtual(); });
  let cada = false;
  if (TELA) $('rgSep').querySelectorAll('[data-arq]').forEach(b => b.onclick = () => { cada = b.dataset.arq === 'cada'; $('rgSep').querySelectorAll('[data-arq]').forEach(x => x.setAttribute('aria-pressed', String((x.dataset.arq === 'cada') === cada))); });
  marcaVer(); marcaMod();
  $('rgLogo').onchange = async e => { const a = e.target.files[0]; if (!a) return; try { logo = await lerLogo(a); if (!lsGravar('pend_logo', logo)) toast('O logo vale só para este relatório (o aparelho não deixou guardar).'); $('rgLogoV').src = logo; $('rgLogoV').style.display = ''; $('rgLogoX').hidden = false; } catch (er) { toast('Não foi possível ler a imagem.'); } };
  $('rgLogoX').onclick = () => { logo = ''; lsGravar('pend_logo', ''); $('rgLogoV').style.display = 'none'; $('rgLogoX').hidden = true; };
  $('rgC').onclick = closeSheet;
  $('rgOk').onclick = async () => {
    const s = $('rgS').value; if (TELA && mod === 'reinspecao') return TELA.escolherReinsp();
    if (['corfec', 'fechadas', 'semcor', 'todas'].includes(s) && !FECH_OK) {
      $('rgOk').disabled = true; $('rgM').className = 'msg'; $('rgM').textContent = 'Buscando as fechadas…'; const ok = await pedirFech(); if (!$('rgOk')) return; $('rgOk').disabled = false; $('rgM').textContent = '';
      if (!ok) { FECH_FALHOU = false; $('rgM').className = 'msg err'; $('rgM').textContent = 'Não deu para buscar as fechadas agora. Confira o sinal e tente de novo.'; return; } }
    let arr = itens().filter(FSTATUS[s][1]);
    if ($('rgL').checked) { const st0 = F.st; F.st = new Set(ST_ORD); arr = filtrar(arr); F.st = st0; }
    if (!arr.length) { $('rgM').className = 'msg err'; $('rgM').textContent = 'Nenhuma pendência com essas opções.'; return; }
    lsGravar('pend_rel_mod2', mod);
    $('rgOk').disabled = true; $('rgP').hidden = false;
    const prog = (t, f) => { $('rgPT').textContent = t; $('rgPB').style.width = Math.round(f * 100) + '%'; };
    try {
      arr = await completar(arr);
      if (TELA && cada && mod !== 'lista') { if ($('rgLogo') && mod !== 'foto') { lsGravar('pend_end_' + OBRA, $('rgEnd2').value.trim()); lsGravar('pend_empresa', $('rgEmp').value.trim()); }
        return TELA.pdfsDeCada(arr, mod === 'consolidado' ? ver : mod === 'foto' ? 'fotografico' : mod, mod === 'foto' ? { titulo: $('rgTit').value.trim(), objeto: $('rgObj').value.trim(), depois: $('rgDep').checked, planta: $('rgPl').checked } : {}); }
      if (mod === 'consolidado' || mod === 'individual') {
        const end = $('rgEnd2').value.trim(), emp = $('rgEmp').value.trim(); lsGravar('pend_end_' + OBRA, end); lsGravar('pend_empresa', emp);
        if (mod === 'consolidado') lsGravar('pend_rel_ver', ver);
        const r = await gerarRelPadrao(mod === 'consolidado' ? ver : mod, arr, { endereco: end, empresa: emp, logo, resumo: FSTATUS[s][0] + ($('rgL').checked ? SEP + 'com os filtros da lista' : '') }, prog);
        if (r.falhas) { $('rgM').className = 'msg err'; $('rgM').textContent = 'PDF gerado, mas ' + r.falhas + ' imagem(ns) não carregaram (aparecem como "Foto não carregada"). Confira a conexão e gere de novo.'; $('rgOk').disabled = false; return; }
      } else if (mod === 'foto') {
        const end = $('rgEnd').value.trim(), tit = $('rgTit').value.trim() || 'RELATÓRIO DE NÃO CONFORMIDADE';
        lsGravar('pend_end_' + OBRA, end); lsGravar('pend_rel_tit', tit === 'RELATÓRIO DE NÃO CONFORMIDADE' ? '' : tit);
        const r = await gerarRelFoto(arr, { tit, end, obj: $('rgObj').value.trim(), logo, depois: $('rgDep').checked, planta: $('rgPl').checked }, prog);
        if (r && r.falhas) { $('rgM').className = 'msg err'; $('rgM').textContent = 'PDF gerado, mas ' + r.falhas + ' imagem(ns) não carregaram (aparecem como "Foto não carregada"). Confira a conexão e gere de novo.'; $('rgOk').disabled = false; return; }
      } else await gerarPdf(arr, $('rgG').value, FSTATUS[s][0], $('rgF').checked, prog);
      $('rgM').className = 'msg ok'; $('rgM').textContent = 'PDF gerado.';
    } catch (e) { console.error(e); $('rgM').className = 'msg err'; $('rgM').textContent = 'Não foi possível gerar: ' + (e.message || e); }
    $('rgOk').disabled = false;
  };
}
// relatório fotográfico (modelo de não conformidade): logo, faixa azul, cabeçalho da obra
// e as fotos em duas colunas com a legenda numerada de cada pendência
async function gerarRelFoto(arr, o, prog) {
  return gerarRelPadrao('fotografico', arr, { endereco: o.end, empresa: lsLer('pend_empresa') || 'PAVEI Empreendimentos', logo: o.logo, titulo: o.tit, objeto: o.obj, depois: o.depois, planta: o.planta }, prog);
}
/* ---------------- relatórios Individual e Consolidado (desenho em relatorio-pdf.js) ---------------- */
// planta inteira do pavimento, com o alfinete no local (para o relatório individual)
async function plantaInteira(p) {
  const pl = p.ponto && PLANTAS[p.ponto.pav]; if (!pl) return null;
  const u = await urlPlanta(pl); if (!u) return { erro: true };
  const img = new Image(); await new Promise(r => { img.onload = r; img.onerror = r; img.src = u; }); if (!img.naturalWidth) return { erro: true };
  const sc = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight)); const cv = document.createElement('canvas');
  cv.width = Math.round(img.naturalWidth * sc); cv.height = Math.round(img.naturalHeight * sc); const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height);
  const px = p.ponto.u * cv.width, py = p.ponto.v * cv.height, rr = Math.max(9, cv.width / 70);
  g.fillStyle = COR_ST[stK(p)] || '#c23b2f'; g.strokeStyle = '#fff'; g.lineWidth = rr / 3.5;
  g.beginPath(); g.arc(px, py - rr * 1.35, rr, 0, Math.PI * 2); g.moveTo(px - rr * .75, py - rr * .7); g.lineTo(px, py); g.lineTo(px + rr * .75, py - rr * .7); g.fill(); g.stroke();
  const d = cv.toDataURL('image/jpeg', .85), w = cv.width, h = cv.height; cv.width = cv.height = 0; return { d, w, h };
}
// junta tudo o que o relatório precisa de uma pendência, com as imagens já carregadas
async function prepararPend(p, comPlanta, contar) {
  const ord = (a, b) => String(a.em || '').localeCompare(String(b.em || ''));
  const carregar = async f => { const im = await fotoParaPdf(f, 1200).catch(() => null); if (!im) { contar(); return { erro: true }; } return im; };
  const antes = p.fotos.filter(f => f.tipo === 'antes').sort(ord), depois = p.fotos.filter(f => f.tipo === 'depois').sort(ord);
  // reinspeção: as fotos da mais recente (o mesmo dia), que mostram como está hoje
  const quando = f => f.tirada_em || f.em || '', dia = f => String(quando(f)).slice(0, 10);
  const ri = p.fotos.filter(f => f.tipo === 'reinspecao').sort((a, b) => String(quando(a)).localeCompare(String(quando(b))));
  const diaR = ri.length ? dia(ri[ri.length - 1]) : '', riUlt = ri.filter(f => dia(f) === diaR);
  // o que vale é o que aconteceu depois da última reabertura ou reprovação
  const evs = (p.eventos || []).slice().sort(ord); let ini = 0;
  evs.forEach((e, i) => { if (e.acao === 'status' && e.para === 'aberta' && (e.de === 'corrigida' || e.de === 'fechada')) ini = i + 1; });
  const depoisDe = evs.slice(ini);
  const cor = depoisDe.filter(e => e.para === 'corrigida').pop(), fec = depoisDe.filter(e => e.para === 'fechada' || e.para === 'sem_correcao').pop();
  const ur = ultReinsp(p), quem = e => ({ por: nomeDe(e.por), em: fmtDH(e.em), texto: String(e.comentario || '').trim() }), aceite = stK(p) === 'sem_correcao' && (ur && ur.para === 'sem_correcao' ? ur : fec);
  const nReinsp = Math.max(1, evs.filter(e => e.acao === 'reinspecao' && (!diaR || String(e.em).slice(0, 10) <= diaR)).length);   // a das fotos mostradas
  const desc = String(p.descricao || '').trim(), descTitulo = desc && desc.length <= 90 && !desc.includes('\n');
  const planta = comPlanta ? await plantaInteira(p).catch(() => ({ erro: true })) : null; if (planta && planta.erro) contar();
  return {
    numeroTxt: p.numero ? '#' + p.numero : '(nº pendente)', titulo: descTitulo ? desc : p.tipo, descricao: desc,
    localTxt: [p.pavimento, p.local_tipo === 'Apartamento' && p.unidade ? 'Apto ' + p.unidade : [p.local_tipo, p.unidade].filter(Boolean).join(' '), p.comodo].filter(Boolean).join('  /  '),
    status: stK(p), statusTxt: stTxt(p), prioridade: p.prioridade, prioridadeTxt: (PRI[p.prioridade] || ['—'])[0],
    servico: p.tipo, responsavel: [p.disciplina && p.disciplina !== A_DEFINIR ? p.disciplina : '', p.responsavel_nome || (p.equipe ? EQUIPE[p.equipe] : '')].filter(Boolean).join(' · ') || 'A definir',
    bloqueia: (p.bloqueios || []).map(b => b.servico + (b.local ? ' (' + b.local + ')' : '')).join('; '),
    registrada: fmtDH(p.criado_em) + SEP + nomeDe(p.criado_por), regEm: fmtDH(p.criado_em), regPor: nomeDe(p.criado_por),
    prazoTxt: p.prazo ? 'Prazo ' + fmtD(p.prazo).slice(0, 5) : '',
    respOficio: p.disciplina && p.disciplina !== A_DEFINIR ? p.disciplina : 'A definir', respNome: p.responsavel_nome || (p.equipe ? EQUIPE[p.equipe] : ''),
    atrasada: !!(p.prazo && p.status !== 'fechada' && p.status !== 'corrigida' && p.prazo < hoje()),
    fotos: { antes: await Promise.all(antes.map(carregar)), depois: await Promise.all(depois.map(carregar)), reinsp: await Promise.all(riUlt.map(carregar)) },
    dataAntes: antes.length && quando(antes[0]) ? fmtD(quando(antes[0])) : '', dataReinsp: diaR ? fmtD(diaR) : '', nReinsp, dataDepois: depois.length && depois[0].em ? fmtD(depois[0].em) : '',
    planta, plantaMsg: p.ponto ? 'Planta indisponível' : 'Local não marcado na planta',
    correcao: cor ? { texto: String(cor.comentario || '').trim(), por: nomeDe(cor.por), em: fmtDH(cor.em) } : null,
    fechamento: fec ? { por: nomeDe(fec.por), em: fmtDH(fec.em) } : null,
    aceite: aceite ? quem(aceite) : null, conferida: p.status === 'fechada' && ur && ur.para === 'resolvida' ? quem(ur) : null, ultReinsp: p.status !== 'fechada' && ur && ur.para === 'continua' ? quem(ur) : null
  };
}
async function gerarRelPadrao(modelo, arr, o, prog) {
  if (!window.RelatorioPDF) throw new Error('o módulo de relatório não carregou; recarregue a página');
  const ordPav = n => { const i = CFG.pavimentos.findIndex(x => x.nome === n); return i < 0 ? 999 : i; };
  arr = arr.slice().sort((a, b) => ordPav(a.pavimento) - ordPav(b.pavimento) || (a.numero || 1e9) - (b.numero || 1e9));
  let falhas = 0; const dados = [];
  for (let i = 0; i < arr.length; i++) { prog('Carregando fotos ' + (i + 1) + ' de ' + arr.length + '…', i / arr.length * .9); dados.push(await prepararPend(arr[i], modelo === 'individual' || (modelo === 'fotografico' && !!o.planta), () => falhas++)); }
  let logo = null; if (o.logo) { const im = new Image(); await new Promise(r => { im.onload = r; im.onerror = r; im.src = o.logo; }); if (im.naturalWidth) logo = { d: o.logo, r: im.naturalWidth / im.naturalHeight, tipo: /^data:image\/jpe?g/.test(o.logo) ? 'JPEG' : 'PNG' }; }
  prog('Montando o PDF…', .95);
  const { pdf, layout } = RelatorioPDF.gerar(modelo, dados, { obra: OBRA_NOME, endereco: o.endereco, empresa: o.empresa, logo, emissao: fmtD(hoje()), resumo: o.resumo, titulo: o.titulo, objeto: o.objeto, depois: o.depois, planta: o.planta, reinsp: o.reinsp });
  const nome = o.arquivo || 'Pendencias_' + ({ individual: 'individual', aberto: 'em_aberto', pos: 'pos_correcao', fotografico: 'fotografico', reinspecao: 'reinspecao' }[modelo] || 'consolidado') + '_' + String(OBRA_NOME).replace(/[^\wÀ-ú]+/g, '_') + (arr.length === 1 && arr[0].numero ? '_' + arr[0].numero : '') + '_' + hoje().replace(/-/g, '') + '.pdf';
  const b = pdf.output('blob'); if (o.soArquivo) return { falhas, layout, nome, blob: b };
  const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
  window.__ultimoRelatorio = { modelo, layout, paginas: pdf.getNumberOfPages() };   // para conferir as posições nos testes
  return { falhas, layout };
}
// ficha: exportar só esta pendência (relatório individual)
async function exportarIndividual(p) {
  if (!window.jspdf) { try { await AppObra.lib('jspdf'); } catch (e) {} }
  if (!window.jspdf) { toast('A biblioteca de PDF não carregou. Verifique a conexão.'); return; }
  toast('Gerando o PDF…', 15000);
  try { if (p._leve) p = (await completar([p]))[0] || p; const r = await gerarRelPadrao('individual', [p], { endereco: lsLer('pend_end_' + OBRA), empresa: lsLer('pend_empresa') || 'PAVEI Empreendimentos', logo: lsLer('pend_logo') }, () => {});
    toast(r.falhas ? 'PDF gerado, mas ' + r.falhas + ' imagem(ns) não carregaram. Confira a conexão.' : 'PDF gerado.', 6000); }
  catch (e) { console.error(e); toast('Não foi possível gerar: ' + (e.message || e), 7000); }
}
async function fotoParaPdf(f, lado) {
  const u = await urlFoto(f); if (!u) return null;
  const img = new Image(); await new Promise(r => { img.onload = r; img.onerror = r; img.src = u; }); if (!img.naturalWidth) return null;
  const sc = Math.min(1, (lado || 700) / Math.max(img.naturalWidth, img.naturalHeight)); const cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * sc); cv.height = Math.round(img.naturalHeight * sc);
  cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); const d = cv.toDataURL('image/jpeg', .8); cv.width = cv.height = 0; return { d, w: Math.round(img.naturalWidth * sc), h: Math.round(img.naturalHeight * sc) };
}
// recorte da planta em volta do local marcado, com o alfinete
async function plantaParaPdf(p) {
  const pl = p.ponto && PLANTAS[p.ponto.pav]; if (!pl) return null;
  const u = await urlPlanta(pl); if (!u) return null;
  const img = new Image(); await new Promise(r => { img.onload = r; img.onerror = r; img.src = u; }); if (!img.naturalWidth) return null;
  const W = img.naturalWidth, H = img.naturalHeight, lado = Math.max(260, Math.min(W, H) * .45);
  const cx = p.ponto.u * W, cy = p.ponto.v * H; const x0 = Math.max(0, Math.min(W - lado, cx - lado / 2)), y0 = Math.max(0, Math.min(H - lado * .7, cy - lado * .35));
  const cw = Math.min(lado, W), ch = Math.min(lado * .7, H);
  const cv = document.createElement('canvas'); cv.width = 600; cv.height = Math.round(600 * ch / cw); const g = cv.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, x0, y0, cw, ch, 0, 0, cv.width, cv.height);
  const px = (cx - x0) / cw * cv.width, py = (cy - y0) / ch * cv.height;
  g.fillStyle = COR_ST[stK(p)] || '#c23b2f'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.beginPath(); g.arc(px, py - 16, 12, 0, Math.PI * 2); g.moveTo(px - 9, py - 8); g.lineTo(px, py); g.lineTo(px + 9, py - 8); g.fill(); g.stroke();
  g.strokeStyle = '#8a949c'; g.lineWidth = 2; g.strokeRect(1, 1, cv.width - 2, cv.height - 2);
  return { d: cv.toDataURL('image/jpeg', .85), w: cv.width, h: cv.height, tipo: 'planta' };
}
async function gerarPdf(arr, g, stNome, comFotos, prog) {
  const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true }); const W = 210, H = 297, M = 14;
  const quem = nomeDe(NV.usuario.email), quando = fmtDH(new Date().toISOString());
  let y = 0, pag = 0;
  const cab = () => { pag++; pdf.setFillColor(34, 66, 92); pdf.rect(0, 0, W, 16, 'F'); pdf.setTextColor(255); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(12); pdf.text('Pendências de obra · ' + OBRA_NOME, M, 10.5);
    pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8); pdf.text('Gerado em ' + quando + ' por ' + quem + ' · página ' + pag, W - M, 10.5, { align: 'right' }); pdf.setTextColor(20, 34, 46); y = 24; };
  const precisa = h => { if (y + h > H - 12) { pdf.addPage(); cab(); } };
  const linhas = (t, w, sz) => { pdf.setFontSize(sz); return pdf.splitTextToSize(String(t || ''), w); };
  cab();
  pdf.setFont('helvetica', 'bold'); pdf.setFontSize(15); pdf.text('Relatório de pendências', M, y); y += 6;
  pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9.5); pdf.setTextColor(90, 107, 120);
  pdf.text('Status: ' + stNome + ' · agrupado por ' + GRUPOS[g].toLowerCase() + ' · ' + arr.length + ' pendência' + (arr.length > 1 ? 's' : '') + ' · ' + arr.filter(vencida).length + ' vencida(s)', M, y); y += 8; pdf.setTextColor(20, 34, 46);
  const grupos = new Map(); for (const p of arr) { const k = p[g] || '—'; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(p); }
  const ordemG = g === 'pavimento' ? CFG.pavimentos.map(x => x.nome).filter(n => grupos.has(n)).concat([...grupos.keys()].filter(k => !CFG.pavimentos.some(x => x.nome === k))) : [...grupos.keys()].sort();
  let n = 0;
  for (const k of ordemG) {
    const lst = grupos.get(k).sort((a, b) => ST_ORD.indexOf(a.status) - ST_ORD.indexOf(b.status) || PRI_ORD.indexOf(a.prioridade) - PRI_ORD.indexOf(b.prioridade) || (a.numero || 0) - (b.numero || 0));
    precisa(14); pdf.setFillColor(220, 235, 242); pdf.rect(M, y - 5, W - 2 * M, 8, 'F'); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11.5); pdf.text(k + ' (' + lst.length + ')', M + 2, y + 0.5); y += 8;
    for (const p of lst) {
      n++; prog('Montando ' + n + ' de ' + arr.length + '…', n / arr.length);
      const info = [['Local', rotLocal(p)], ['Tipo', p.tipo], ['Corrige', rotResp(p)], ['Prioridade', PRI[p.prioridade][0] + (p.prazo ? SEP + 'prazo ' + fmtD(p.prazo) + (vencida(p) ? ' (VENCIDA)' : '') : '')],
        ['Descrição', p.descricao || '—'], ['Trava', (p.bloqueios || []).map(b => b.servico + (b.local ? ' (' + b.local + ')' : '')).join('; ') || '—'], ['Observações', p.observacoes || ''], ['Reinspeção', (u => u ? fmtD(u.em) + ' por ' + nomeDe(u.por) + ', ' + (RI_TXT[u.para] || u.para).replace(/^[✓✗⊘] /, '') + (u.comentario ? '. ' + u.comentario : '') : '')(ultReinsp(p))]].filter(x => x[1]);
      const ls = info.map(([a, b]) => linhas(b, W - 2 * M - 30, 9));
      let fimgs = [];
      { const pl = await plantaParaPdf(p).catch(() => null); if (pl) fimgs.push(pl); }
      if (comFotos) { const dep = p.fotos.filter(f => f.tipo === 'depois'), sel = p.fotos.filter(f => f.tipo === 'antes').slice(0, dep.length ? 3 : 2).concat(dep.length ? dep.slice(0, 3) : p.fotos.filter(f => f.tipo === 'reinspecao').slice(-1));
        for (const f of sel) { const im = await fotoParaPdf(f).catch(() => null); if (im) fimgs.push(Object.assign(im, { tipo: f.tipo })); } }
      const hTxt = 7 + ls.reduce((s, l) => s + l.length * 4, 0); const hFt = fimgs.length ? 46 : 0;
      precisa(Math.min(hTxt + hFt + 4, H - 40));
      pdf.setFont('helvetica', 'bold'); pdf.setFontSize(11); pdf.text((p.numero ? '#' + p.numero : 'nº pendente') + '  ·  ' + stTxt(p), M, y);
      pdf.setFont('helvetica', 'normal'); pdf.setFontSize(8.5); pdf.setTextColor(90, 107, 120); pdf.text('Registrada em ' + fmtDH(p.criado_em) + ' por ' + nomeDe(p.criado_por), W - M, y, { align: 'right' }); pdf.setTextColor(20, 34, 46); y += 5.5;
      info.forEach(([a], i) => { precisa(ls[i].length * 4 + 1); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9); pdf.text(a + ':', M, y); pdf.setFont('helvetica', 'normal'); pdf.text(ls[i], M + 30, y); y += ls[i].length * 4; });
      if (fimgs.length) { precisa(46); let x = M; const hh = 40;
        for (const im of fimgs) { const r = im.w / im.h; let w = hh * r, h = hh; if (w > 54) { w = 54; h = 54 / r; } if (x + w > W - M) break; pdf.addImage(im.d, 'JPEG', x, y + 1, w, h); pdf.setFontSize(7.5); pdf.setTextColor(90, 107, 120); pdf.text(im.tipo === 'antes' ? 'Antes' : im.tipo === 'planta' ? 'Local (' + p.ponto.pav + ')' : im.tipo === 'reinspecao' ? 'Reinspeção' : 'Depois', x, y + hh + 4); pdf.setTextColor(20, 34, 46); x += w + 3; }
        y += hh + 6; }
      pdf.setDrawColor(211, 220, 227); pdf.line(M, y, W - M, y); y += 5;
    }
  }
  const nome = 'Pendencias_' + String(OBRA_NOME).replace(/[^\wÀ-ú]+/g, '_') + '_' + hoje().replace(/-/g, '') + '.pdf';
  const b = pdf.output('blob'); const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u; a.download = nome; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
}

/* ---------------- avisos (notificações neste aparelho) ---------------- */
const VAPID = (window.MAPA_CONFIG || {}).vapidPublica || '';
const b64u8 = s => { const p = '='.repeat((4 - s.length % 4) % 4); const b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); };
async function registroSW() { if (!('serviceWorker' in navigator)) return null; try { return await Promise.race([navigator.serviceWorker.ready, new Promise(r => setTimeout(() => r(null), 4000))]); } catch (e) { return null; } }
async function estadoAvisos() {
  if (!VAPID || !('Notification' in window) || !('PushManager' in window)) return { st: 'sem', reg: null };
  const reg = await registroSW(); if (!reg) return { st: 'sem', reg: null };
  const sub = await reg.pushManager.getSubscription().catch(() => null);
  return { st: sub ? 'ativo' : Notification.permission === 'denied' ? 'negado' : 'inativo', reg, sub };
}
async function marcarAvisos() { const e = await estadoAvisos(); $('bAvisos').innerHTML = 'Notificações' + (e.st === 'ativo' ? '<span class="mo-est">Ligadas</span>' : e.st === 'sem' ? '' : '<span class="mo-est off">Desligadas</span>'); }
async function formAvisos() {
  const ios = window.AppObra && AppObra.ehIOS, inst = window.AppObra && AppObra.instalado();
  openSheet('Avisos neste aparelho', '<p class="muted" style="margin:0">Verificando…</p>', '<button class="btn ghost" id="avC" type="button">Fechar</button>');
  $('avC').onclick = closeSheet;
  const e = await estadoAvisos();
  const pf = perfil();
  const oque = pf === 'campo' ? 'quando houver pendência nova ou reprovada nos seus ofícios, quando a Engenharia avaliar a sua sugestão, e um aviso diário das vencidas.'
    : pf === 'engenharia' || pf === 'admin' ? 'quando chegar uma sugestão para avaliar, quando uma pendência for marcada como corrigida, e um resumo diário (com as vencidas) às 8h.'
    : pf === 'producao' ? 'quando chegar uma sugestão para avaliar e, às 13h15, quando faltar marcar os serviços do dia.'
    : pf === 'seguranca' ? 'quando a Engenharia mandar uma pendência de segurança para você avaliar, quando uma de segurança for marcada como corrigida, e um aviso diário das vencidas de segurança.'
    : 'de pendências só nos perfis que trabalham nelas (o seu perfil é Consulta).';
  let corpo = `<p style="margin:0">Você recebe um aviso ${oque}</p>`;
  if (ios && !inst) corpo += `<div class="aviso">No iPhone, os avisos só funcionam com o app na Tela de Início: no Safari, toque em <b>Compartilhar</b> (o quadrado com a seta) → <b>Adicionar à Tela de Início</b>. Depois abra o painel pelo ícone novo e ative os avisos aqui.</div>`;
  else if (e.st === 'sem') corpo += '<div class="aviso">Este navegador não aceita avisos. No Android e no computador, use o Chrome ou o Edge.</div>';
  else if (e.st === 'negado') corpo += '<div class="aviso">Os avisos estão bloqueados para este site. Libere nas configurações do navegador (ícone de cadeado ao lado do endereço → Notificações → Permitir) e volte aqui.</div>';
  else corpo += `<p style="margin:0"><b>Situação:</b> ${e.st === 'ativo' ? '<span class="pill st-fechada">ligados neste aparelho</span>' : '<span class="pill st-aberta">desligados neste aparelho</span>'}</p>`;
  if (!inst && !ios) corpo += '<p class="muted" style="margin:0">Dica: instale o painel como app (botão “Instalar app” no topo, ou menu do navegador → Instalar) para abrir direto pelo ícone.</p>';
  $('ovlB').innerHTML = corpo;
  const pode = e.st === 'ativo' || e.st === 'inativo';
  $('ovlF').innerHTML = `<span class="msg" id="avMsg"></span><button class="btn ghost" id="avC" type="button">Fechar</button>${pode && e.st === 'ativo' ? '<button class="btn ghost" id="avOff" type="button">Desligar</button><button class="btn" id="avTeste" type="button">Enviar teste</button>' : ''}${pode && e.st === 'inativo' ? '<button class="btn" id="avOn" type="button">Ligar avisos</button>' : ''}`;
  $('avC').onclick = closeSheet;
  const msg = (t, ok) => { $('avMsg').className = 'msg ' + (ok ? 'ok' : 'err'); $('avMsg').textContent = t; };
  if ($('avOn')) $('avOn').onclick = async () => {
    $('avOn').disabled = true;
    try {
      const perm = await Notification.requestPermission(); if (perm !== 'granted') { msg('Permissão não concedida.'); $('avOn').disabled = false; return; }
      const sub = await e.reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u8(VAPID) });
      const j = sub.toJSON();
      const { error } = await sb.rpc('push_registrar', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_ua: navigator.userAgent });
      if (error) { await sub.unsubscribe().catch(() => {}); throw error; }
      await marcarAvisos(); formAvisos(); toast('Avisos ligados neste aparelho.');
    } catch (err) { msg('Não foi possível ligar: ' + (err.message || err)); $('avOn').disabled = false; }
  };
  if ($('avOff')) $('avOff').onclick = async () => {
    try { if (e.sub) { await sb.rpc('push_remover', { p_endpoint: e.sub.endpoint }); await e.sub.unsubscribe(); } await marcarAvisos(); formAvisos(); toast('Avisos desligados neste aparelho.'); }
    catch (err) { msg('Não foi possível desligar: ' + (err.message || err)); }
  };
  if ($('avTeste')) $('avTeste').onclick = async () => {
    $('avTeste').disabled = true; msg('Enviando…', true);
    try {
      const { data: { session } } = await sb.auth.getSession();
      const C = window.MAPA_CONFIG || {}; const base = String(C.supabaseUrl || '').replace(/\/+$/, '').replace(/\/(rest|auth|storage)\/v1$/i, '');
      const r = await fetch(base + '/functions/v1/notificar', { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: C.supabaseAnonKey, Authorization: 'Bearer ' + (session && session.access_token) },
        body: JSON.stringify({ tipo: 'teste', site: location.href.replace(/[^/]*$/, '') + 'pendencias.html?obra=' + encodeURIComponent(OBRA) }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.erro || ('a função respondeu ' + r.status + (r.status === 404 ? ' (a Edge Function "notificar" ainda não foi criada)' : '')));
      msg(j.enviados ? 'Teste enviado. O aviso deve chegar em alguns segundos.' : 'A função respondeu, mas nenhum aparelho seu está inscrito.', !!j.enviados);
    } catch (err) { msg(/Failed to fetch|NetworkError|Load failed/i.test(String(err.message || err)) && navigator.onLine
        ? 'A função "notificar" não respondeu: ela pode estar com erro ao iniciar. Veja os segredos e os Logs da função no Supabase.'
        : 'Falhou: ' + (err.message || err)); }
    $('avTeste').disabled = false;
  };
}

/* ======================= o que a versão nova usa ======================= */
if (NOVA) TELA = window.PEND_NOVA({
  // estado que muda: sempre lido na hora
  get NV() { return NV; }, get sb() { return sb; }, get OBRA() { return OBRA; }, get OBRA_NOME() { return OBRA_NOME; }, get L() { return L; }, get CFG() { return CFG; }, get PLANTAS() { return PLANTAS; }, get FUNC() { return FUNC; }, get PERSZ() { return PERSZ; },
  get FILA() { return FILA; }, get ENVIAR() { return ENVIAR; }, get DUVIDA() { return DUVIDA; }, get DE_OUTROS() { return DE_OUTROS; }, get FECH_OK() { return FECH_OK; }, get FECH_FALHOU() { return FECH_FALHOU; }, get buscandoFech() { return buscandoFech; }, set FECH_FALHOU(v) { FECH_FALHOU = v; },
  F, F_PADRAO, SIT, ANDAMENTO, ST, ST_ORD, PRI, PRI_ORD, A_DEFINIR, EQUIPE, COR_ST, FSTATUS, ORDENS, $, esc, toast, hoje, iso, somaDias, fmtD, fmtDH, uuid, semAc, euEmail, perfil, engenharia, registraObra, podeCriar, sugere, editor, avalia, fecha, producao, minha, doMeu, paraMim, nomeDe, funcsDe, obrig, prazoDe, ehSegTipo, ativos,
  itens, completar, pedirFech, buscarPor, nFechadas, avisoFech, enfileirar, sincronizar, idbPut, idbGet, idbDel, URLS, urlFoto, pintarFotos, fotoNova, geoDe, preparar, esperarFotos, fimPreparo, editarFoto,
  vencida, incompleta, stK, stTxt, rotLocal, rotQuemCorrige, rotResp, lugarDe, ordReinsp, ultReinsp, reinspHoje, podeReinsp, diaLocal, riLer, riGravar, iPav, aptoNum, locaisDe, comodosDe, opcoesDo, plantaDe, persDoApto, plantaBox, pintarPlantas,
  filtrar, filtrosAtivos, sitAtual, abrirFiltros, ligarFiltros, rapidosHtml, selectsHtml, ordemHtml, renderPlanta, renderResumo, openSheet, closeSheet, detalhe, formPend, formRelatorio, formDuvida, formAvisos, modoPend, faltaPend, linhaPend, nomeDoFunc, rascGravar, rascK, rascFotos, voltarRasc, LO, gerarRelPadrao, lsLer, reabrirDetalhe
});

/* ======================= início ======================= */
(async function () {
  NV = await (window.NUVEM_PRONTA || Promise.resolve(null));
  if (!NV) { $('main').innerHTML = '<div class="vazio"><h3>Precisa do banco online</h3><p class="muted" style="margin:0">As pendências são compartilhadas pela equipe e precisam do Supabase configurado no config.js.</p></div>'; $('modeChip').textContent = 'Modo local'; return; }
  sb = NV.cliente; OBRA = NV.obraId;
  await carregarFila();
  window.addEventListener('beforeunload', ev => { if (SEM_IDB && ENVIAR.length) ev.preventDefault(); });   // só na memória: fechar perderia
  let ok = false;
  if (navigator.onLine && !NV.offline) {
    try { await carregarServidor(); ok = true; }
    catch (e) {
      if (e.naoTem) { $('main').innerHTML = '<div class="vazio"><h3>Obra não encontrada</h3><p class="muted" style="margin:0">Esta obra não existe ou foi excluída.</p><a class="btn" href="index.html?ferramenta=pendencias" style="text-decoration:none">Ver as obras</a></div>'; return; }
      if (/pend_listas|pendencias|relation|schema cache/i.test(e.message || '')) { $('main').innerHTML = '<div class="vazio"><h3>Falta preparar o banco</h3><p class="muted" style="margin:0">Rode o arquivo <b>banco.sql</b> no Supabase (SQL Editor) e recarregue a página.</p></div>'; return; }
      console.warn(e);
    }
  }
  if (!ok) { const em = await carregarCache(); if (!em) { $('main').innerHTML = '<div class="vazio"><h3>Sem sinal e sem cópia neste aparelho</h3><p class="muted" style="margin:0">Abra esta obra uma vez com internet para poder usar sem sinal depois.</p></div>'; status(); return; }
    toast('Sem sinal: mostrando a cópia de ' + fmtDH(em) + '. O que você registrar será enviado depois.', 6000); }
  $('obraNome').textContent = OBRA_NOME; document.title = OBRA_NOME + ' · Pendências';
  if (TELA) await TELA.pronta();
  if (NV.admin) { $('bListas').hidden = false; $('bListas').textContent = 'Listas e regras'; $('bListas').onclick = () => { location.href = 'listas.html?obra=' + encodeURIComponent(OBRA); }; }
  $('bAvisos').onclick = formAvisos; marcarAvisos();
  $('fab').onclick = async () => { if (!await voltarRasc()) formPend(null); };
  // quem é de campo começa vendo só as suas
  if (sugere()) F.meu = true;
  $('fab').textContent = sugere() ? '+ Sugerir pendência' : '+ Nova pendência';
  render();
  sincronizar();
  // a página recarregou no meio de uma reinspeção: volta para ela
  if (TELA && TELA.abriu()) ;   // veio de um botão (#rapido, #pavimento, #reinspecao): a tela já está aberta
  else { const ses = TELA && new URLSearchParams(location.search).get('p') ? null : riLer(); if (ses && ses.i < ses.ids.length && (ses.pav || Date.now() - ses.em < 18e5) && itens().some(x => x.id === ses.ids[ses.i])) { toast('Voltando à reinspeção de onde parou…', 3000); formReinsp(ses.ids, ses.i); }
    else if (!new URLSearchParams(location.search).get('p')) await voltarRasc(); }
  // atualização do app não recarrega a tela com uma janela aberta (reinspeção, formulário…)
  window.paginaOcupada = () => TELA && TELA.ocupada() || !$('ovl').hidden || !!document.querySelector('.anot');
  // veio de um aviso: abre a pendência direto
  const pAviso = new URLSearchParams(location.search).get('p');
  if (pAviso) { if (navigator.onLine && !itens().some(x => x.id === pAviso)) await buscarPor([pAviso]).catch(e => console.warn(e));   // pode já estar fechada
    if (itens().some(x => x.id === pAviso)) detalhe(pAviso); else toast('Esta pendência não está mais disponível para você.'); history.replaceState(null, '', location.pathname + '?obra=' + encodeURIComponent(OBRA)); }
  // ao vivo: quando alguém muda uma pendência, a lista atualiza
  // (fotos e histórico chegam de todas as obras que a pessoa vê: só recarrega se for desta)
  const desta = ev => { const r = (ev && (ev.new && ev.new.pendencia ? ev.new : ev.old)) || {}; if (FECH.some(x => x.id === r.pendencia)) TOCADAS.add(r.pendencia); if (!r.pendencia || PEND.concat(FECH).some(x => x.id === r.pendencia)) recarregar(); };
  try { sb.channel('pend-' + OBRA)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'pendencias', filter: 'obra=eq.' + OBRA }, recarregar)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'pendencia_eventos' }, desta)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'pendencia_fotos' }, desta).subscribe(); } catch (e) {}
  setInterval(() => { if (navigator.onLine) sincronizar(); }, 30000);
})();
})();
