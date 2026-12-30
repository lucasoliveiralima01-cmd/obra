/* Motor do Mapa de Fachadas: vistas, camadas, aplicações, cura e exportação.
   Usado por fachadas.html e por novo/fachadas.html: o mesmo código para as duas versões, que acham na tela os mesmos ids. */

(function () {
'use strict';
/* ======================= utilidades ======================= */
const $ = id => document.getElementById(id);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pad = n => String(n).padStart(2, '0');
const iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const parseD = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const today = () => iso(new Date());
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return iso(d); };
const fmtD = s => { if (!s) return '—'; const [y, m, d] = s.split('-'); return d + '/' + m + '/' + y; };
const fmtDs = s => { if (!s) return '—'; const [, m, d] = s.split('-'); return d + '/' + m; };
const dias = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
const f1 = v => v == null || isNaN(v) ? '—' : (+v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const f0 = v => v == null || isNaN(v) ? '—' : Math.round(+v).toLocaleString('pt-BR');
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const clone = o => JSON.parse(JSON.stringify(o));
const nDias = n => n + (Math.abs(n) === 1 ? ' dia' : ' dias');
const quem = e => !e ? '' : (window.Nuvem && Nuvem.pessoas ? Nuvem.pessoas.nome(e) : String(e).split('@')[0]);
function toast(t, ms) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, ms || 3800); }
function openSheet(title, body, foot, larga) { $('ovl').querySelector('.sheet').classList.toggle('larga', !!larga); $('ovlT').textContent = title; $('ovlB').innerHTML = body; $('ovlF').innerHTML = foot; $('ovl').hidden = false;
  setTimeout(() => { const f = $('ovlB').querySelector('input:not([type=color]):not([type=checkbox]),select,textarea'); if (f && window.innerWidth > 700) f.focus(); }, 30); }
function closeSheet() { if ($('ovl').dataset.ocupado) return; $('ovl').hidden = true; $('ovlB').innerHTML = ''; $('ovlF').innerHTML = ''; }
$('ovl').addEventListener('click', ev => { if (ev.target === $('ovl')) closeSheet(); });
function confirmSheet(title, text, okTxt, fn) { openSheet(title, `<p style="margin:0">${esc(text)}</p>`, `<button class="btn ghost" id="cNo">Cancelar</button><button class="btn danger" id="cOk">${esc(okTxt)}</button>`); $('cNo').onclick = closeSheet; $('cOk').onclick = async () => { closeSheet(); await fn(); }; }
function setLoading(on, name, stage, p) { const L = $('loading'); L.hidden = !on; if (!on) return; if (name) $('ldName').textContent = name; if (stage != null) $('ldStage').textContent = stage; if (p != null) $('ldBar').style.width = Math.round(p * 100) + '%'; }
function abrirImagem(src) { return new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('imagem não abriu')); im.src = src; }); }
function carregarScript(src) { return new Promise((res, rej) => { if (document.querySelector('script[data-src="' + src + '"]')) return res(); const s = document.createElement('script'); s.src = src; s.dataset.src = src; s.onload = res; s.onerror = () => rej(new Error('não carregou ' + src)); document.head.appendChild(s); }); }
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

/* ---------- geometria 2D (u, z em metros) ---------- */
function polyArea(p) { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return Math.abs(a / 2); }
function bbox(p) { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const q of p) { if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; } return [x0, y0, x1, y1]; }
const bbOver = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
function inPoly(p, x, y) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if (((a[1] > y) !== (b[1] > y)) && (x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0])) c = !c; } return c; }
const fecha = p => { const r = p.map(q => [q[0], q[1]]); const a = r[0], b = r[r.length - 1]; if (a[0] !== b[0] || a[1] !== b[1]) r.push([a[0], a[1]]); return r; };
const PC = () => window.polygonClipping;
// multipolígono (formato polygon-clipping) -> área
function mpArea(mp) { let s = 0; for (const pg of mp || []) { pg.forEach((r, i) => { s += (i ? -1 : 1) * polyArea(r); }); } return s; }
function interArea(a, b) { try { return mpArea(PC().intersection([fecha(a)], [fecha(b)])); } catch (e) { return 0; } }
// todos os anéis de um multipolígono (para regra par-ímpar)
const aneis = mp => [].concat(...(mp || []).map(pg => pg));

/* ======================= estado ======================= */
const S = { obra: null, fach: [], cam: [], apl: [], fid: null, modo: 'sit', ref: today(), sel: null, draw: null, ro: false, niv: true };
const IMG = new Map();   // fachada -> {img, cls, W, H, areaParede}
let NV = null;
const fachAtual = () => S.fach.find(f => f.id === S.fid) || null;
const camById = id => S.cam.find(c => c.id === id) || null;
const aplById = id => S.apl.find(a => a.id === id) || null;
const camsOrd = () => S.cam.slice().sort((a, b) => (a.ordem || 0) - (b.ordem || 0));
const proxima = c => { const L = camsOrd(); const i = L.findIndex(x => x.id === c.id); return i >= 0 ? L[i + 1] || null : null; };
const curaDe = c => Math.max(0, +((c && c.cura) || 0));
// a cura que valia quando a aplicação foi registrada: mudar o prazo da camada vale para as próximas (camada.curas guarda os prazos antigos e até quando valeram)
function curaApl(a) { const c = camById(a.camada), h = ((c && c.curas) || []).find(x => x.ate > (a.criado || '')); return h ? Math.max(0, +h.cura || 0) : curaDe(c); }
const libera = a => addDays(a.data, curaApl(a));
function estado(a, ref) {
  ref = ref || S.ref; const lib = libera(a);
  if (a.data > ref) return { st: 'fut', lib };
  if (ref >= lib) return { st: 'lib', lib };
  return { st: 'cura', lib, faltam: dias(ref, lib) };
}
const corCam = c => (c && c.cor) || '#888888';
// cores da fachada: 'camada' (cor da camada), 'data' (cada aplicação de um dia tem uma cor, como os caminhões
// na Concretagem) ou 'cura' (verde = liberada, vermelho = ainda em cura)
let CORES = (() => { try { return localStorage.getItem('fach_cores') || 'data'; } catch (e) { return 'data'; } })();
// paleta das datas: cores bem diferentes entre si (sem verde e vermelho puros, que são do modo cura e da quebra)
const PAL_DATA = ['#1f77b4', '#ff7f0e', '#8e44ad', '#17becf', '#e377c2', '#bcbd22', '#8c564b', '#283593', '#f2c200', '#00897b', '#c2185b', '#7cb342', '#5d4037'];
const COR_LIB = '#2e9e57', COR_CURA = '#d93a2b', COR_QUEBRA = '#7b1fa2';
// distância entre cores como o olho vê (CIE Lab)
function lab(h) { const v = [1, 3, 5].map(i => { const c = parseInt(h.substr(i, 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); });
  const X = (v[0] * .4124 + v[1] * .3576 + v[2] * .1805) / .95047, Y = v[0] * .2126 + v[1] * .7152 + v[2] * .0722, Z = (v[0] * .0193 + v[1] * .1192 + v[2] * .9505) / 1.08883;
  const f = t => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116; return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))]; }
const LAB_DATA = PAL_DATA.map(lab);
const dCor = (i, j) => Math.hypot(LAB_DATA[i][0] - LAB_DATA[j][0], LAB_DATA[i][1] - LAB_DATA[j][1], LAB_DATA[i][2] - LAB_DATA[j][2]);
// duas aplicações se encostam (ou se sobrepõem) na mesma fachada? folga de 0,5 m
function segDist(p, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy; let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); }
function encostam(A, B, tol) {
  if (inPoly(A, B[0][0], B[0][1]) || inPoly(B, A[0][0], A[0][1])) return true;
  for (const P of [[A, B], [B, A]]) { const [X, Y] = P; for (const p of X) for (let i = 0, j = Y.length - 1; i < Y.length; j = i++) if (segDist(p, Y[i], Y[j]) <= tol) return true; }
  for (let i = 0, j = A.length - 1; i < A.length; j = i++) for (let k = 0, l = B.length - 1; k < B.length; l = k++) {   // arestas que se cruzam
    const a = A[j], b = A[i], c = B[l], d = B[k]; const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
    if (o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b)) return true; }
  return false;
}
// cada "camada + dia" tem uma cor fixa na obra inteira (a mesma em todas as fachadas). A cor sai da data
// (em ordem), mas foge das cores das áreas vizinhas (que se encostam na mesma fachada) e das datas logo antes.
let CDATA = null, CDATA_K = -1;
function corData(a) {
  if (!CDATA || CDATA_K !== VER) { CDATA_K = VER; CDATA = coresDasDatas(); }
  return CDATA.get(a.camada + '|' + a.data) || '#888888';
}
function coresDasDatas() {
  const L = S.apl.filter(x => camById(x.camada) && Array.isArray(x.pts) && x.pts.length >= 3);
  const k = x => x.camada + '|' + x.data;
  const ks = [...new Set(L.slice().sort((x, y) => x.data < y.data ? -1 : x.data > y.data ? 1 : ((camById(x.camada).ordem || 0) - (camById(y.camada).ordem || 0))).map(k))];
  // vizinhos no desenho
  const viz = new Map(ks.map(q => [q, new Set()]));
  const porF = new Map(); for (const x of L) { if (!porF.has(x.fachada)) porF.set(x.fachada, []); porF.get(x.fachada).push({ x, b: bbox(x.pts), k: k(x) }); }
  const tol = 0.5;
  for (const G of porF.values()) for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) {
    const A = G[i], B = G[j]; if (A.k === B.k || viz.get(A.k).has(B.k)) continue;
    if (A.b[0] > B.b[2] + tol || B.b[0] > A.b[2] + tol || A.b[1] > B.b[3] + tol || B.b[1] > A.b[3] + tol) continue;
    if (encostam(A.x.pts, B.x.pts, tol)) { viz.get(A.k).add(B.k); viz.get(B.k).add(A.k); } }
  const cor = new Map(), uso = PAL_DATA.map(() => 0);
  ks.forEach((q, n) => {
    const vs = [...viz.get(q)].filter(v => cor.has(v)).map(v => cor.get(v));
    const ant = ks.slice(Math.max(0, n - 3), n).map(v => cor.get(v));
    let best = 0, bs = -1e9;
    for (let c = 0; c < PAL_DATA.length; c++) {
      const sp = vs.length ? Math.min(...vs.map(v => dCor(c, v))) : 150;   // vizinhos no desenho: o que mais pesa
      const tp = ant.length ? Math.min(...ant.map(v => dCor(c, v))) : 150; // datas logo antes
      const sc = Math.min(sp, tp + 25) - uso[c] * 1.5;
      if (sc > bs + 1e-9) { bs = sc; best = c; }
    }
    cor.set(q, best); uso[best]++;
  });
  return new Map([...cor].map(([q, c]) => [q, PAL_DATA[c]]));
}
const corDe = a => CORES === 'data' ? corData(a) : CORES === 'cura' ? (estado(a).st === 'lib' ? COR_LIB : COR_CURA) : corCam(camById(a.camada));
const visiveis = fid => S.apl.filter(a => a.fachada === fid && a.data <= S.ref && camById(a.camada));

/* ======================= dados (nuvem) ======================= */
let VER = 0; let CACHE = {};
function mudou() { VER++; CACHE = {}; }
// leitura que falhou na abertura: só para ver, com aviso. Gravar por cima do que não foi lido apagaria os dados
const FALTA = new Set();
function travar() {
  const f = FALTA.size > 0; if (f === !!S.semLer) return; if (f) S.leitor = S.ro; S.semLer = f; S.ro = f || S.leitor;
  let b = $('semLer'); if (!b) { b = document.createElement('div'); b.id = 'semLer'; b.setAttribute('role', 'alert'); b.style.cssText = 'position:sticky;top:0;z-index:40;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:center;padding:9px 12px;background:var(--warn-soft,#fdf3dc);border-bottom:2px solid var(--warn,#b7791f);color:var(--ink);font-size:.92rem;text-align:center'; document.body.prepend(b);
    const em=window.Nuvem&&Nuvem.copiaEm; b.innerHTML = '<span>'+(em?'<b>Sem sinal.</b> Este é o mapa guardado neste aparelho em '+new Date(em).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})+'. Dá para consultar. Para alterar, espere o sinal voltar.':'<b>Os dados desta obra não carregaram por completo.</b> Não dá para editar até eles abrirem.')+'</span><button class="btn sm" type="button">Tentar de novo</button>'; b.querySelector('button').onclick = () => location.reload(); }
  b.style.display = f ? 'flex' : 'none'; aplicarRO();
}
function ouvir(col, fn) {
  return new Promise(res => { let first = true;
    FALTA.add(col);
    NV.db.collection(col).onSnapshot(snap => { fn(snap.docs.map(d => d.data())); mudou(); if (!snap.copia && FALTA.delete(col) && S.semLer) travar(); if (first) { first = false; res(); } else depoisDados(); },
      () => { if (first) { first = false; res(); } });
    setTimeout(() => { if (first) { first = false; res(); } }, 8000); });
}
function erroGravar(e) {
  const c = e && e.code;
  if (c === 'permission_denied') { S.ro = true; aplicarRO(); toast('Você só tem acesso de leitura a este painel.'); }
  else toast('Não foi possível salvar agora. Confira a conexão e tente de novo.');
  console.warn(e);
}
// grava conferindo se outra pessoa salvou o mesmo item depois que ele foi aberto aqui (obj.atualizado é a versão aberta)
async function gravar(path, obj, forcar) {
  const [col, id] = path.split('/'); const existe = col === 'config' ? S.cfgAt !== null : (col === 'camadas' ? S.cam : S.apl).some(x => x.id === id);
  const base = obj.atualizado || (existe ? undefined : null);
  obj = clone(obj); obj.atualizado = new Date().toISOString(); if (NV.usuario) obj.por = NV.usuario.email;
  try { await NV.db.doc(path).set(obj, forcar ? { forcar: true } : { base }); return obj; }
  catch (e) { if (e && e.code === 'conflito') conflito(path, obj, e); else erroGravar(e); return null; }
}
// põe na tela a versão que está no banco (ou tira, se foi excluída)
function trocarLocal(path, o) {
  const [col, id] = path.split('/');
  if (col === 'config') { S.fach = (o && o.fachadas) || []; S.cfgAt = o ? o.atualizado : null; }
  else { const l = col === 'camadas' ? S.cam : S.apl, i = l.findIndex(x => x.id === id); if (i >= 0) l.splice(i, 1); if (o) l.push(clone(o)); }
  mudou();
}
function conflito(path, minha, e) {
  const col = path.split('/')[0], n = e.por ? quem(e.por) : 'outra pessoa', hora = e.em ? new Date(e.em).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  trocarLocal(path, e.atual); delete $('ovl').dataset.ocupado; if (S.draw && S.draw.aplId) encerrarDesenho(); depoisDados();
  // a lista de fachadas é uma só: gravar a minha por cima tiraria da obra a fachada que a outra pessoa criou
  const so = col === 'config';
  openSheet('Alteração ao mesmo tempo', `<p style="margin-top:0">${{ aplicacoes: 'Esta aplicação', camadas: 'A camada ' + esc(minha.nome || ''), config: 'A lista de fachadas' }[col]} foi ${e.atual ? 'alterada' : 'excluída'} por <b>${esc(n)}</b>${hora ? ' às ' + hora : ''}, enquanto você editava.</p>
    <p class="muted">A tela já mostra a versão de ${esc(n)}. ${so ? 'Confira e faça a sua mudança de novo.' : 'Você pode manter essa versão ou gravar a sua por cima dela.'}</p>`,
    (so ? '' : '<button class="btn ghost" id="cfMinha">Gravar a minha por cima</button>') + `<button class="btn" id="cfDele">Manter a de ${esc(n)}</button>`);
  $('cfDele').onclick = closeSheet;
  if (!so) $('cfMinha').onclick = async () => { $('cfMinha').disabled = true; const s = await gravar(path, minha, true); if (!s) { const b = $('cfMinha'); if (b) b.disabled = false; return; }
    closeSheet(); trocarLocal(path, s); depoisDados(); toast('Sua versão foi gravada.'); };
}
async function apagar(path) { try { await NV.db.doc(path).delete(); return true; } catch (e) { erroGravar(e); return false; } }
async function salvarConfig(lista) { const s = await gravar('config/fachadas', { fachadas: lista, atualizado: S.cfgAt || undefined }); if (s) { S.fach = lista; S.cfgAt = s.atualizado; } return s; }

/* ======================= imagens das fachadas ======================= */
async function carregarImg(f) {
  const ant = IMG.get(f.id); if (ant && ant.src === f.img) return ant;   // (outra imagem = fachada gerada de novo)
  const reg = { src: f.img, img: null, cls: null, dep: null, areaParede: null, pm: new Map(), carregando: true }; IMG.set(f.id, reg);
  try {
    reg.img = await abrirImagem(await NV.blobUrl(f.img));
    if (f.mask) {
      const mi = await abrirImagem(await NV.blobUrl(f.mask));
      const c = document.createElement('canvas'); c.width = f.W; c.height = f.H; const x = c.getContext('2d', { willReadFrequently: true });
      x.drawImage(mi, 0, 0, f.W, f.H); const d = x.getImageData(0, 0, f.W, f.H).data;
      const cls = new Uint8Array(f.W * f.H); const dep = f.prof ? new Uint16Array(f.W * f.H) : null; let n = 0;
      for (let i = 0, k = 0; i < cls.length; i++, k += 4) { const v = d[k + 3] < 128 ? 0 : Math.round(d[k] / 60); cls[i] = v; if (v === 1 || v === 3) n++; if (dep) dep[i] = (d[k + 1] << 8) | d[k + 2]; }
      reg.cls = cls; reg.dep = dep; reg.areaParede = n * f.px * f.px;
      if (dep) rotular(reg, f.W, f.H);
    }
  } catch (e) { console.warn('imagem da fachada', e); reg.erro = true; }
  reg.carregando = false; mudou(); req(); renderSide();
  return reg;
}
/* ---------- panos: cada área fica num pano só ----------
   Pano = parede contínua, sem degrau de profundidade entre pixels vizinhos (o recuo vem do IFC).
   Assim panos em planos paralelos diferentes ficam separados, mesmo que a fachada esteja
   levemente torta em relação à vista. */
const TOLP = 6;                                   // degrau (cm) entre vizinhos que ainda é o mesmo pano
const ehParede = v => v === 1 || v === 3;
const mesmoPlano = (p, q) => p == null || q == null || p === q;
function rotular(I, W, H) {
  const n = W * H, cls = I.cls, dep = I.dep, p = new Int32Array(n);
  for (let i = 0; i < n; i++) p[i] = ehParede(cls[i]) ? i : -1;
  const find = i => { while (p[i] !== i) { p[i] = p[p[i]]; i = p[i]; } return i; };
  const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) { if (a < b) p[b] = a; else p[a] = b; } };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (p[i] < 0) continue;
    if (x + 1 < W && p[i + 1] >= 0 && Math.abs(dep[i] - dep[i + 1]) <= TOLP) uni(i, i + 1);
    if (y + 1 < H && p[i + W] >= 0 && Math.abs(dep[i] - dep[i + W]) <= TOLP) uni(i, i + W); }
  const lab = new Int32Array(n); for (let i = 0; i < n; i++) lab[i] = p[i] < 0 ? -1 : find(i);
  I.lab = lab; I.memo = new Map();
}
// percorre os pixels cujo centro está dentro dos anéis (regra par-ímpar)
function pixDentro(f, rings, fn) {
  const px = f.px, W = f.W, H = f.H;
  let y0 = 1e9, y1 = -1e9; for (const r of rings) for (const q of r) { if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; }
  const r0 = Math.max(0, Math.floor((f.z1 - y1) / px)), r1 = Math.min(H - 1, Math.ceil((f.z1 - y0) / px));
  for (let row = r0; row <= r1; row++) {
    const z = f.z1 - (row + 0.5) * px; const xs = [];
    for (const r of rings) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i], b = r[j]; if ((a[1] > z) !== (b[1] > z)) xs.push(a[0] + (z - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.ceil((xs[k] - f.u0) / px - 0.5)), c1 = Math.min(W - 1, Math.floor((xs[k + 1] - f.u0) / px - 0.5));
      const base = row * W; for (let c = c0; c <= c1; c++) fn(base + c);
    }
  }
}
const fachDe = fid => S.fach.find(x => x.id === fid);
const imgDe = fid => { const I = IMG.get(fid); return I && I.cls ? I : null; };
// pano predominante dentro do desenho: o que tem mais parede
function planoDominante(fid, rings) {
  const f = fachDe(fid); const I = f && imgDe(fid); if (!I || !I.lab) return null;
  const h = new Map(); pixDentro(f, rings, i => { const l = I.lab[i]; if (l >= 0) h.set(l, (h.get(l) || 0) + 1); });
  let best = null, bn = 0; for (const [l, n] of h) if (n > bn) { bn = n; best = l; }
  return best;
}
// área líquida (sem janelas e portas e, se houver pano, só a parede desse pano)
function areaLiq(fid, rings, plano) {
  const f = fachDe(fid); const I = f && imgDe(fid); if (!I) return null;
  const usa = plano != null && I.lab; let n = 0;
  pixDentro(f, rings, i => { if (ehParede(I.cls[i]) && (!usa || I.lab[i] === plano)) n++; });
  return n * f.px * f.px;
}
// pano e área de uma aplicação (calculados da imagem; guardados enquanto o desenho não muda)
function medida(a) {
  const f = fachDe(a.fachada); const I = f && imgDe(a.fachada); if (!I || !I.lab) return null;
  const k = JSON.stringify(a.pts); let m = I.memo.get(k);
  if (!m) { const p = planoDominante(a.fachada, [a.pts]); m = { p, area: areaLiq(a.fachada, [a.pts], p) }; I.memo.set(k, m); }
  return m;
}
const planoDe = a => { const m = medida(a); return m ? m.p : null; };
const areaDe = a => { const m = medida(a); return m && m.area != null ? m.area : a.area != null ? a.area : polyArea(a.pts); };
// área de várias aplicações sem contar duas vezes o mesmo ponto (cada uma no seu pano)
function areaUniao(fid, L) {
  const f = fachDe(fid); const I = f && imgDe(fid); if (!L.length) return 0;
  if (!I) { try { return mpArea(PC().union(...L.map(a => [fecha(a.pts)]))); } catch (e) { return L.reduce((s, a) => s + areaDe(a), 0); } }
  const mk = new Uint8Array(f.W * f.H); let n = 0;
  for (const a of L) { const p = I.lab ? planoDe(a) : null;
    pixDentro(f, [a.pts], i => { if (!mk[i] && ehParede(I.cls[i]) && (p == null || I.lab[i] === p)) { mk[i] = 1; n++; } }); }
  return n * f.px * f.px;
}

/* ======================= regras: cura, quebras, liberações ======================= */
// quebra de cura: camada seguinte aplicada sobre uma anterior antes do fim da cura (ou antes dela)
function quebras() {
  if (CACHE.q) return CACHE.q;
  const out = [];
  for (const f of S.fach) {
    const L = S.apl.filter(a => a.fachada === f.id && camById(a.camada)).map(a => ({ a, c: camById(a.camada), bb: bbox(a.pts) }));
    for (const A of L) for (const B of L) {
      if (A === B || (B.c.ordem || 0) <= (A.c.ordem || 0) || !bbOver(A.bb, B.bb) || !mesmoPlano(planoDe(A.a), planoDe(B.a))) continue;
      const lib = libera(A.a); let tipo = null;
      if (B.a.data < A.a.data) tipo = 'ordem'; else if (B.a.data < lib) tipo = 'cura';
      if (!tipo) continue;
      let inter = null; try { inter = PC().intersection([fecha(A.a.pts)], [fecha(B.a.pts)]); } catch (e) { continue; }
      const ab = mpArea(inter); if (ab < 0.05) continue;
      const al = areaLiq(f.id, aneis(inter), planoDe(A.a)); const ar = al != null ? al : ab; if (ar < 0.05) continue;
      out.push({ A: A.a, B: B.a, cA: A.c, cB: B.c, tipo, area: ar, inter, falta: dias(B.a.data, lib), f });
    }
  }
  return (CACHE.q = out);
}
// áreas liberadas que ainda não receberam a camada seguinte (até a data da situação)
function prontas() {
  if (CACHE.p) return CACHE.p;
  const out = [];
  for (const a of S.apl) {
    const c = camById(a.camada); if (!c || a.data > S.ref) continue; const nx = proxima(c); if (!nx) continue;
    const e = estado(a); if (e.st !== 'lib') continue;
    const depois = S.apl.filter(b => b.fachada === a.fachada && b.data <= S.ref && camById(b.camada) && (camById(b.camada).ordem || 0) > (c.ordem || 0) && mesmoPlano(planoDe(a), planoDe(b)));
    let resto = [[fecha(a.pts)]];
    try { if (depois.length) resto = PC().difference([fecha(a.pts)], ...depois.map(b => [fecha(b.pts)])); } catch (e2) {}
    if (mpArea(resto) < 0.2) continue;
    const al = areaLiq(a.fachada, aneis(resto), planoDe(a)); const ar = al != null ? al : mpArea(resto); if (ar < 0.2) continue;
    out.push({ a, c, nx, area: ar, lib: e.lib });
  }
  return (CACHE.p = out);
}

/* ======================= tela: vista da fachada ======================= */
const cv = $('cv'); const ctx = cv.getContext('2d');
let VW = 0, VH = 0, DPR = 1; const V = { s: 20, cu: 0, cz: 0 }; let fitted = null;
const toS = (u, z) => [(u - V.cu) * V.s + VW / 2, VH / 2 - (z - V.cz) * V.s];
const toM = (x, y) => [(x - VW / 2) / V.s + V.cu, (VH / 2 - y) / V.s + V.cz];
function resize() { const r = $('views').getBoundingClientRect(); DPR = Math.min(2, window.devicePixelRatio || 1); VW = r.width; VH = r.height; cv.width = Math.max(1, Math.round(VW * DPR)); cv.height = Math.max(1, Math.round(VH * DPR)); if (fitted !== S.fid) fit(); req(); }
new ResizeObserver(resize).observe($('views')); window.addEventListener('resize', resize);
function fit() { const f = fachAtual(); if (!f || !VW) return; const w = f.W * f.px, h = f.H * f.px; const m = window.MAPA_MARGEM ? MAPA_MARGEM(f) : { e: 0, d: 0, t: 0, b: 0 };   // versão nova: o que fica por cima do desenho não tapa a fachada
  V.s = Math.min((VW - 30 - m.e - m.d) / w, (VH - 30 - m.t - m.b) / h); V.cu = f.u0 + w / 2 + (m.d - m.e) / 2 / V.s; V.cz = f.z1 - h / 2 + (m.t - m.b) / 2 / V.s; fitted = f.id; FIT = Object.assign({}, V); req(); }
let FIT = {};
const reenquadrar = () => { if (V.s === FIT.s && V.cu === FIT.cu && V.cz === FIT.cz) fit(); };   // só se a pessoa ainda não mexeu no zoom
let raf = 0; function req() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; desenhar(ctx, VW, VH, DPR, V, true); }); }
const PATS = new Map();
function hachura(c, cor) { const h = risco(c, cor); h.setTransform(new DOMMatrix().scale(PAPEL ? FS : 1)); return h; }
function risco(c, cor) { const k = cor; if (PATS.has(k)) return PATS.get(k); const p = document.createElement('canvas'); p.width = p.height = 10; const x = p.getContext('2d'); x.strokeStyle = cor; x.globalAlpha = .9; x.lineWidth = 2.2; x.beginPath(); x.moveTo(-2, 12); x.lineTo(12, -2); x.moveTo(-2, 2); x.lineTo(2, -2); x.moveTo(8, 12); x.lineTo(12, 8); x.stroke(); const pt = c.createPattern(p, 'repeat'); PATS.set(k, pt); return pt; }
function caminho(c, T, pts) { pts.forEach((q, i) => { const [x, y] = T(q[0], q[1]); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); }
let ROTS = [];   // etiquetas desenhadas na tela: {id, x, y, w, h} (para arrastar)
function rotulo(c, T, pts, txt, cor, ctr, id) {
  const b = bbox(pts); const [x0, y0] = T(b[0], b[3]); const [x1, y1] = T(b[2], b[1]); if (x1 - x0 < 46 || y1 - y0 < 16) return;
  let cx = (b[0] + b[2]) / 2, cz = (b[1] + b[3]) / 2; if (ctr) { cx = ctr[0]; cz = ctr[1]; } else if (!inPoly(pts, cx, cz)) { const p = pts.reduce((s, q) => [s[0] + q[0] / pts.length, s[1] + q[1] / pts.length], [0, 0]); cx = p[0]; cz = p[1]; }
  const [x, y] = T(cx, cz); c.font = '600 ' + (11 * FS) + 'px "Source Sans 3",sans-serif'; const w = c.measureText(txt).width + 10 * FS;
  if (w > x1 - x0 + 8) return;   // não cabe: só aparece com mais zoom (evita etiquetas umas sobre as outras)
  c.fillStyle = 'rgba(255,255,255,.92)'; c.strokeStyle = cor; c.lineWidth = 1; c.beginPath(); if (c.roundRect) c.roundRect(x - w / 2, y - 9 * FS, w, 18 * FS, 4 * FS); else c.rect(x - w / 2, y - 9 * FS, w, 18 * FS); c.fill(); c.stroke();
  c.fillStyle = '#14222e'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(txt, x, y + 0.5);
  if (id) ROTS.push({ id, x: x - w / 2, y: y - 9 * FS, w, h: 18 * FS });
}
// máscara dos pixels de parede de um pano (para recortar o desenho das áreas)
function mascaraPlano(f, I, p) {
  let m = I.pm.get(p); if (m) return m;
  m = document.createElement('canvas'); m.width = f.W; m.height = f.H; const x = m.getContext('2d'); const im = x.createImageData(f.W, f.H); const D = im.data;
  for (let i = 0; i < I.cls.length; i++) if (I.lab[i] === p) D[i * 4 + 3] = 255;
  x.putImageData(im, 0, 0); I.pm.set(p, m); return m;
}
// desenha os itens agrupados por pano: cada grupo só aparece sobre a parede do seu pano
let CAMADA = null;
function porPlano(c, f, I, T, itens, plOf, fn) {
  const usa = I && I.cls && I.lab; const soltos = [], grupos = [];
  for (const it of itens) {
    const p = usa ? plOf(it) : null; if (p == null) { soltos.push(it); continue; }
    let g = grupos.find(x => x.p === p); if (!g) grupos.push(g = { p, L: [] }); g.L.push(it);
  }
  if (soltos.length) fn(c, soltos);
  if (!grupos.length) return;
  const cw = c.canvas.width, ch = c.canvas.height; const tr = c.getTransform();
  if (!CAMADA) CAMADA = document.createElement('canvas');
  if (CAMADA.width !== cw || CAMADA.height !== ch) { CAMADA.width = cw; CAMADA.height = ch; }
  const L = CAMADA.getContext('2d'); const [ix, iy] = T(f.u0, f.z1); const [ix2, iy2] = T(f.u0 + f.W * f.px, f.z1 - f.H * f.px);
  for (const g of grupos) {
    L.setTransform(1, 0, 0, 1, 0, 0); L.clearRect(0, 0, cw, ch); L.setTransform(tr);
    fn(L, g.L);
    L.globalCompositeOperation = 'destination-in'; L.imageSmoothingEnabled = false; L.drawImage(mascaraPlano(f, I, g.p), ix, iy, ix2 - ix, iy2 - iy);
    L.globalCompositeOperation = 'source-over';
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(CAMADA, 0, 0); c.restore();
  }
}
// ponto para a etiqueta: o lugar "mais por dentro" da parte visível da área (longe das bordas, das janelas
// e de outro pano), dando preferência a faixas largas, onde o texto cabe. Formatos em L, U etc. não
// jogam a etiqueta para fora. Se alguém arrastou a etiqueta, vale a posição escolhida (a.rot).
const PIN = new Map();
function pontoInterno(W, H, dentro) {
  // distância até a borda mais próxima (andar na horizontal custa 1, na vertical 3: o texto é largo)
  const n = W * H, d = new Float32Array(n); const G = 1e9;
  for (let i = 0; i < n; i++) d[i] = dentro[i] ? G : 0;
  const v = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 0 : d[y * W + x];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!d[i]) continue;
    d[i] = Math.min(d[i], v(x - 1, y) + 1, v(x, y - 1) + 3, v(x - 1, y - 1) + 3.2, v(x + 1, y - 1) + 3.2); }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; if (!d[i]) continue;
    d[i] = Math.min(d[i], v(x + 1, y) + 1, v(x, y + 1) + 3, v(x + 1, y + 1) + 3.2, v(x - 1, y + 1) + 3.2); }
  let mx = 0, sx = 0, sy = 0, cnt = 0; for (let i = 0; i < n; i++) { if (d[i] > mx) mx = d[i]; if (dentro[i]) { sx += i % W; sy += (i / W) | 0; cnt++; } }
  if (!mx) return null;
  // entre os pontos quase tão "por dentro" quanto o melhor, o mais perto do meio
  const gx = sx / cnt, gy = sy / cnt; let bi = -1, bd = 1e18;
  for (let i = 0; i < n; i++) if (d[i] >= mx * 0.9) { const e = (i % W - gx) ** 2 + (((i / W) | 0) - gy) ** 2; if (e < bd) { bd = e; bi = i; } }
  return [bi % W, (bi / W) | 0];
}
function centroDe(a) {
  if (Array.isArray(a.rot) && a.rot.length === 2) return a.rot;
  const f = fachDe(a.fachada); const I = IMG.get(a.fachada); const p = I && I.lab ? planoDe(a) : null;
  const key = a.id + '|' + JSON.stringify(a.pts) + '|' + p + '|' + (I && I.lab ? 1 : 0);
  if (PIN.has(key)) return PIN.get(key);
  const b = bbox(a.pts); let r = null;
  if (f && I && I.lab && p != null) {
    // na grade de pixels da imagem (reduzida até ~160 casas no lado maior)
    const c0 = Math.max(0, Math.floor((b[0] - f.u0) / f.px)), c1 = Math.min(f.W - 1, Math.ceil((b[2] - f.u0) / f.px));
    const r0 = Math.max(0, Math.floor((f.z1 - b[3]) / f.px)), r1 = Math.min(f.H - 1, Math.ceil((f.z1 - b[1]) / f.px));
    const k = Math.max(1, Math.ceil(Math.max(c1 - c0 + 1, r1 - r0 + 1) / 160));
    const W = Math.ceil((c1 - c0 + 1) / k), H = Math.ceil((r1 - r0 + 1) / k); const dn = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const cx = Math.min(c1, c0 + x * k + (k >> 1)), cy = Math.min(r1, r0 + y * k + (k >> 1));
      if (I.lab[cy * f.W + cx] === p && inPoly(a.pts, f.u0 + (cx + 0.5) * f.px, f.z1 - (cy + 0.5) * f.px)) dn[y * W + x] = 1; }
    const q = pontoInterno(W, H, dn);
    if (q) r = [f.u0 + (c0 + q[0] * k + Math.min(k, c1 - c0 - q[0] * k + 1) / 2) * f.px, f.z1 - (r0 + q[1] * k + Math.min(k, r1 - r0 - q[1] * k + 1) / 2) * f.px];
  }
  if (!r) {   // sem a imagem dos panos: só o desenho
    const st = Math.max(b[2] - b[0], b[3] - b[1]) / 120 || 1; const W = Math.max(1, Math.ceil((b[2] - b[0]) / st)), H = Math.max(1, Math.ceil((b[3] - b[1]) / st)); const dn = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inPoly(a.pts, b[0] + (x + 0.5) * st, b[3] - (y + 0.5) * st)) dn[y * W + x] = 1;
    const q = pontoInterno(W, H, dn); if (q) r = [b[0] + (q[0] + 0.5) * st, b[3] - (q[1] + 0.5) * st];
  }
  if (PIN.size > 3000) PIN.clear();
  PIN.set(key, r); return r;
}
// desenha a fachada atual num contexto (tela ou exportação); FS = escala das letras (maior na exportação)
let FS = 1, PAPEL = false;   // PAPEL: relatório de fachada, só a camada de cima e sem as etiquetas (as datas vão na tabela)
function rotDe(a, comCamada) {
  const cm = camById(a.camada), e = estado(a), pre = comCamada ? cm.nome + ' · ' : '';
  if (CORES === 'cura') return pre + (e.st === 'lib' ? 'Liberada' : 'Faltam ' + nDias(e.faltam));
  if (CORES === 'data') return pre + fmtDs(a.data) + (e.st === 'cura' ? ' · faltam ' + nDias(e.faltam) : ' ✓');
  return comCamada ? cm.nome + (e.st === 'cura' ? ' · faltam ' + nDias(e.faltam) : ' ✓') : (e.st === 'lib' ? 'Liberada' : 'Faltam ' + nDias(e.faltam));
}
// durante o arrasto, a etiqueta segue o dedo
let ARRASTO = null;   // {id, pos:[u,z]}
const ctrTela = (a, tela) => tela && ARRASTO && ARRASTO.id === a.id ? ARRASTO.pos : centroDe(a);
function desenhar(c, W, H, dpr, v, tela) {
  if (tela) ROTS = [];
  const T = (u, z) => [(u - v.cu) * v.s + W / 2, H / 2 - (z - v.cz) * v.s];
  c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
  const f = fachAtual(); if (!f) return;
  const I = IMG.get(f.id); const [ix, iy] = T(f.u0, f.z1); const iw = f.W * f.px * v.s, ih = f.H * f.px * v.s;
  if (I && I.img) { c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.globalAlpha = S.modo === 'sit' ? 1 : 0.85; c.drawImage(I.img, ix, iy, iw, ih); c.globalAlpha = 1; }
  else { c.fillStyle = 'rgba(127,127,127,.15)'; c.fillRect(ix, iy, iw, ih); }
  // pavimentos
  if (S.niv && (f.niveis || []).length) {
    c.save(); c.setLineDash([6, 5]); c.lineWidth = 1; c.strokeStyle = 'rgba(7,70,105,.55)'; c.font = '600 ' + (10.5 * FS) + 'px "IBM Plex Mono",monospace'; c.textBaseline = 'middle';
    for (const n of f.niveis) { const [, y] = T(0, n.z); if (y < iy - 2 || y > iy + ih + 2) continue; c.beginPath(); c.moveTo(ix, y); c.lineTo(ix + iw, y); c.stroke();
      const t = n.nome; const w = c.measureText(t).width + 8 * FS; const lx = Math.max(4, ix - w - 4); c.fillStyle = 'rgba(7,70,105,.85)'; c.fillRect(lx, y - 8 * FS, w, 16 * FS); c.fillStyle = '#fff'; c.textAlign = 'left'; c.fillText(t, lx + 4 * FS, y + 0.5); }
    c.restore();
  }
  // aplicações
  const vis = visiveis(f.id);
  if (S.modo === 'sit') {
    const ord = vis.slice().sort((a, b) => ((camById(a.camada).ordem || 0) - (camById(b.camada).ordem || 0)) || (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
    porPlano(c, f, I, T, ord, planoDe, (c, L) => { for (const a of L) {
      const e = estado(a); const cor = corDe(a);
      c.beginPath(); caminho(c, T, a.pts); c.globalAlpha = PAPEL ? 0.9 : CORES === 'cura' ? 0.8 : e.st === 'lib' ? 0.62 : 0.4; c.fillStyle = cor; c.fill(); c.globalAlpha = 1;
      if (e.st === 'cura' && CORES !== 'cura') { c.fillStyle = hachura(c, cor); c.fill(); }
      c.lineWidth = 1.6; c.strokeStyle = cor; c.setLineDash(e.st === 'cura' && CORES !== 'cura' ? [5, 3] : []); c.stroke(); c.setLineDash([]);
    } });
    if (!PAPEL) for (const a of ord) rotulo(c, T, a.pts, rotDe(a, true), corDe(a), ctrTela(a, tela), tela && a.id);
  } else {
    const cm = camById(S.modo); if (cm) {
      const seg = vis.filter(a => { const cb = camById(a.camada); return (cb.ordem || 0) > (cm.ordem || 0) && a.camada !== cm.id; });
      porPlano(c, f, I, T, seg, planoDe, (c, L) => { for (const a of L) { c.beginPath(); caminho(c, T, a.pts); c.lineWidth = 1.2; c.strokeStyle = 'rgba(40,50,60,.55)'; c.setLineDash([3, 3]); c.stroke(); c.setLineDash([]); } });
      const da = vis.filter(a => a.camada === cm.id);
      porPlano(c, f, I, T, da, planoDe, (c, L) => { for (const a of L) { const e = estado(a); const cor = corDe(a);
        c.beginPath(); caminho(c, T, a.pts); c.globalAlpha = 0.5; c.fillStyle = cor; c.fill(); c.globalAlpha = 1; if (e.st === 'cura' && CORES !== 'cura') { c.fillStyle = hachura(c, cor); c.fill(); }
        c.lineWidth = 1.8; c.strokeStyle = cor; c.stroke(); } });
      for (const a of da) rotulo(c, T, a.pts, rotDe(a, false), corDe(a), ctrTela(a, tela), tela && a.id);
    }
  }
  // quebras de cura nesta fachada
  const qs = quebras().filter(q => q.f.id === f.id && q.B.data <= S.ref);
  porPlano(c, f, I, T, qs, q => planoDe(q.A), (c, L) => { for (const q of L) for (const pg of q.inter) { const cq = CORES === 'cura' ? COR_QUEBRA : '#c23b2f'; c.beginPath(); for (const r of pg) caminho(c, T, r); c.fillStyle = hachura(c, cq); c.fill('evenodd'); c.lineWidth = 2.2; c.strokeStyle = cq; c.stroke(); } });
  // selecionada (realce na parte que fica no pano + contorno fino do que foi desenhado)
  const sel = S.sel && aplById(S.sel);
  if (sel && sel.fachada === f.id) {
    const ac = css('--accent') || '#074669';
    porPlano(c, f, I, T, [sel], planoDe, (c, L) => { c.beginPath(); caminho(c, T, sel.pts); c.globalAlpha = .18; c.fillStyle = ac; c.fill(); c.globalAlpha = 1; c.lineWidth = 3.2; c.strokeStyle = ac; c.stroke(); c.lineWidth = 1; c.strokeStyle = '#fff'; c.stroke(); });
    c.beginPath(); caminho(c, T, sel.pts); c.lineWidth = 1; c.strokeStyle = ac; c.setLineDash([2, 4]); c.stroke(); c.setLineDash([]);
  }
  if (tela) desenharTraco(c, T);
}

/* ======================= desenho de áreas ======================= */
// S.draw: {tool:'ret'|'pol', pts:[], p0, p1, dados:{camada,data,equipe,obs}, aplId (redesenhar), guia:{u,z}}
const SNAP = 11;
function imas() {
  const f = fachAtual(); const us = [], zs = []; if (!f) return { us, zs, pts: [] };
  us.push(f.u0, f.u0 + f.W * f.px); zs.push(f.z1, f.z1 - f.H * f.px);
  if (S.niv) for (const n of f.niveis || []) zs.push(n.z);
  const pts = [];
  for (const a of S.apl) if (a.fachada === f.id && (!S.draw || a.id !== S.draw.aplId)) for (const q of a.pts) { pts.push(q); us.push(q[0]); zs.push(q[1]); }
  if (S.draw) for (const q of S.draw.pts) { us.push(q[0]); zs.push(q[1]); }
  return { us, zs, pts };
}
// bordas reais da fachada perto do ponto: onde a parede acaba (céu, janela, porta) ou muda de pano.
// Procura na linha (borda vertical → u) e na coluna (borda horizontal → z) do ponto, numa faixa de 3 pixels.
function bordasPerto(u, z, tol) {
  const f = fachAtual(); const I = f && IMG.get(f.id); if (!f || !I || !I.cls) return { u: null, z: null };
  const W = f.W, H = f.H, px = f.px, cls = I.cls, lab = I.lab;
  const cx = Math.floor((u - f.u0) / px), cy = Math.floor((f.z1 - z) / px), r = Math.max(2, Math.ceil(tol / px));
  const muda = (i, j) => { const a = ehParede(cls[i]), b = ehParede(cls[j]); return a !== b || (a && lab && lab[i] !== lab[j]); };
  const R = { u: null, z: null, du: tol, dz: tol };
  const naLinha = ys => { for (const y of ys) if (y >= 0 && y < H) for (let x = Math.max(0, cx - r); x < Math.min(W - 1, cx + r); x++) {
    if (!muda(y * W + x, y * W + x + 1)) continue; const e = f.u0 + (x + 1) * px; const d = Math.abs(e - u); if (d < R.du) { R.du = d; R.u = e; } } };
  const naColuna = xs => { for (const x of xs) if (x >= 0 && x < W) for (let y = Math.max(0, cy - r); y < Math.min(H - 1, cy + r); y++) {
    if (!muda(y * W + x, (y + 1) * W + x)) continue; const e = f.z1 - (y + 1) * px; const d = Math.abs(e - z); if (d < R.dz) { R.dz = d; R.z = e; } } };
  naLinha([cy - 1, cy, cy + 1]); naColuna([cx - 1, cx, cx + 1]);
  // achou só uma borda: procura a outra rente a ela (é o que faz o canto "puxar")
  if (R.u != null && R.z == null) { const ex = Math.round((R.u - f.u0) / px); naColuna([ex - 2, ex - 1, ex, ex + 1]); }
  if (R.z != null && R.u == null) { const ey = Math.round((f.z1 - R.z) / px); naLinha([ey - 2, ey - 1, ey, ey + 1]); }
  // fora da fachada, na diagonal de um canto: parte do pixel de parede mais próximo
  if (R.u == null && R.z == null) {
    let bi = -1, bd = 1e9;
    for (let y = Math.max(0, cy - r); y <= Math.min(H - 1, cy + r); y++) for (let x = Math.max(0, cx - r); x <= Math.min(W - 1, cx + r); x++) {
      if (!ehParede(cls[y * W + x])) continue; const d = (x - cx) * (x - cx) + (y - cy) * (y - cy); if (d < bd) { bd = d; bi = y * W + x; } }
    if (bi >= 0) { const x = bi % W, y = (bi / W) | 0; naLinha([y - 1, y, y + 1]); naColuna([x - 1, x, x + 1]); if (R.u == null || R.z == null) { R.u = R.z = null; } }
  }
  return R;
}
let TOQUE = false;   // último ponteiro foi o dedo: ímã mais forte
function snap(u, z, semIma) {
  const g = { u: null, z: null }; if (semIma) return { u, z, g };
  const tol = (TOQUE ? 20 : SNAP) / V.s; const M = CACHE.imas || (CACHE.imas = imas());
  let bp = null, bd = tol; for (const q of M.pts) { const d = Math.hypot(q[0] - u, q[1] - z); if (d < bd) { bd = d; bp = q; } }
  if (S.draw) for (const q of S.draw.pts) { const d = Math.hypot(q[0] - u, q[1] - z); if (d < bd) { bd = d; bp = q; } }
  if (bp) return { u: bp[0], z: bp[1], g: { u: bp[0], z: bp[1], v: 1 } };
  // 1º as bordas da própria fachada (cantos, janelas, mudança de pano); depois pavimentos e alinhamentos
  const B = bordasPerto(u, z, tol);
  const perto = (L, v) => { let b = null, bd = tol * 0.8; for (const x of L) { const d = Math.abs(x - v); if (d < bd) { bd = d; b = x; } } return { b, bd }; };
  const au = perto(M.us, u), az = perto(M.zs, z);
  // alinhamento (pavimento, outra área) só ganha da borda da parede se estiver bem mais perto
  const bu = B.u != null && !(au.b != null && au.bd < B.du * 0.5) ? B.u : au.b;
  const bz = B.z != null && !(az.b != null && az.bd < B.dz * 0.5) ? B.z : az.b;
  if (bu != null) { u = bu; g.u = bu; } if (bz != null) { z = bz; g.z = bz; }
  if (bu != null && bz != null) g.v = 1;   // canto
  return { u, z, g };
}
const r2 = v => Math.round(v * 100) / 100;
function retPts(p0, p1) { const u0 = Math.min(p0[0], p1[0]), u1 = Math.max(p0[0], p1[0]), z0 = Math.min(p0[1], p1[1]), z1 = Math.max(p0[1], p1[1]); return [[u0, z0], [u1, z0], [u1, z1], [u0, z1]].map(q => [r2(q[0]), r2(q[1])]); }
function desenharTraco(c, T) {
  const d = S.draw; if (!d) return; const cm = camById(d.dados.camada); const cor = corCam(cm);
  let pts = null;
  if (d.tool === 'ret' && d.p0 && d.p1) pts = retPts(d.p0, d.p1);
  if (d.tool === 'pol' && d.pts.length) pts = d.hover ? d.pts.concat([d.hover]) : d.pts;
  if (pts) {
    // parte que vai contar: só a parede do pano predominante (calcula uma vez por desenho)
    const f = fachAtual(); const I = f && IMG.get(f.id); const k = JSON.stringify(pts); let pv = d.pv;
    if (!pv || pv.k !== k) { pv = d.pv = { k, p: null, liq: null };
      if (f && I && I.cls && pts.length > 2) { pv.p = planoDominante(f.id, [pts]); pv.liq = areaLiq(f.id, [pts], pv.p); } }
    const tr = () => { c.beginPath(); pts.forEach((q, i) => { const [x, y] = T(q[0], q[1]); i ? c.lineTo(x, y) : c.moveTo(x, y); }); if (d.tool === 'ret' || pts.length > 2) c.closePath(); };
    if (pv.p != null) porPlano(c, f, I, T, [1], () => pv.p, c => { tr(); c.globalAlpha = .5; c.fillStyle = cor; c.fill(); c.globalAlpha = 1; });
    else { tr(); c.globalAlpha = .35; c.fillStyle = cor; c.fill(); c.globalAlpha = 1; }
    tr(); c.lineWidth = 2.2; c.strokeStyle = cor; c.setLineDash([6, 4]); c.stroke(); c.setLineDash([]);
    if (d.tool === 'pol') for (const [i, q] of d.pts.entries()) { const [x, y] = T(q[0], q[1]); c.beginPath(); c.arc(x, y, i === 0 ? 6 : 4, 0, Math.PI * 2); c.fillStyle = i === 0 ? '#fff' : cor; c.fill(); c.lineWidth = 2; c.strokeStyle = cor; c.stroke(); }
    if (d.tool === 'ret') { const b = bbox(pts); const [x, y] = T(b[2], b[3]); const t = f1(b[2] - b[0]) + ' × ' + f1(b[3] - b[1]) + ' m · ' + f1(pv.liq != null ? pv.liq : polyArea(pts)) + ' m²' + (pv.liq != null ? ' de parede' : ''); c.font = '600 11px "IBM Plex Mono",monospace'; const w = c.measureText(t).width + 10; c.fillStyle = 'rgba(20,34,46,.9)'; c.fillRect(x + 6, y - 22, w, 18); c.fillStyle = '#fff'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(t, x + 11, y - 13); }
  }
  // guias do ímã
  if (d.guia) { c.save(); c.strokeStyle = '#d9701c'; c.lineWidth = 1; c.setLineDash([2, 3]);
    if (d.guia.u != null) { const [x] = T(d.guia.u, 0); c.beginPath(); c.moveTo(x, 0); c.lineTo(x, VH); c.stroke(); }
    if (d.guia.z != null) { const [, y] = T(0, d.guia.z); c.beginPath(); c.moveTo(0, y); c.lineTo(VW, y); c.stroke(); }
    if (d.guia.v) { const [x, y] = T(d.guia.u, d.guia.z); c.setLineDash([]); c.lineWidth = 2; c.beginPath(); c.arc(x, y, 7, 0, Math.PI * 2); c.stroke(); c.fillStyle = '#d9701c'; c.beginPath(); c.arc(x, y, 2.5, 0, Math.PI * 2); c.fill(); }
    c.restore(); }
}
function renderDrawbar() {
  const d = S.draw; const b = $('drawbar'); if (!d) { b.hidden = true; return; }
  const cm = camById(d.dados.camada);
  const info = d.salvas ? `${d.salvas} área${d.salvas > 1 ? 's' : ''} salva${d.salvas > 1 ? 's' : ''}. Desenhe outra com os mesmos dados ou toque em Encerrar.` :
    d.tool === 'pano' ? 'Toque numa parede para marcar o pano inteiro (a parede contínua, sem as aberturas).' :
    d.tool === 'ret' ? 'Arraste de um canto ao outro. O ímã puxa para as bordas da parede, os pavimentos e os cantos de outras áreas. A área fica só no pano onde a maior parte foi desenhada.' : 'Toque nos cantos da área (o ímã puxa para as bordas da parede). Toque no 1º ponto (ou em Concluir) para fechar.';
  b.innerHTML = `<div class="who"><span class="sw" style="background:${esc(corCam(cm))}"></span>${d.aplId ? 'Redesenhando: ' : ''}${esc(cm ? cm.nome : '')} · ${fmtD(d.dados.data)}</div><div class="info">${info}</div>
    <div class="seg" role="group" aria-label="Ferramenta"><button data-t="pano" aria-pressed="${d.tool === 'pano'}" title="Um toque marca a parede inteira">Pano inteiro</button><button data-t="ret" aria-pressed="${d.tool === 'ret'}">Retângulo</button><button data-t="pol" aria-pressed="${d.tool === 'pol'}">Pontos</button></div>
    ${d.tool === 'pol' ? `<button class="btn sm ghost" id="dUndo" ${d.pts.length ? '' : 'disabled'}>Desfazer ponto</button><button class="btn sm" id="dOk" ${d.pts.length >= 3 ? '' : 'disabled'}>Concluir</button>` : ''}
    <button class="btn sm ghost" id="dEnd">${d.salvas ? 'Encerrar' : 'Cancelar'}</button>`;
  b.hidden = false;
  b.querySelectorAll('[data-t]').forEach(x => x.onclick = () => { d.tool = x.dataset.t; d.pts = []; d.p0 = d.p1 = d.hover = null; renderDrawbar(); req(); });
  if ($('dUndo')) $('dUndo').onclick = () => { d.pts.pop(); renderDrawbar(); req(); };
  if ($('dOk')) $('dOk').onclick = () => concluirArea(d.pts.slice());
  $('dEnd').onclick = encerrarDesenho;
}
function iniciarDesenho(dados, aplId) {
  if (!fachAtual()) { toast('Escolha uma fachada primeiro.'); return; }
  // no celular começa no "pano inteiro" (um toque); no computador, no retângulo
  const I = imgDe(fachAtual().id);
  S.draw = { tool: (TOQUE || matchMedia('(pointer:coarse)').matches) && I && I.lab ? 'pano' : 'ret', pts: [], p0: null, p1: null, dados, aplId: aplId || null, salvas: 0 }; CACHE.imas = null;
  renderDrawbar(); req();
  if (window.innerWidth <= 1000) $('views').scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function encerrarDesenho() { S.draw = null; $('drawbar').hidden = true; CACHE.imas = null; req(); }
async function concluirArea(pts) {
  const d = S.draw; if (!d) return;
  pts = pts.map(q => [r2(q[0]), r2(q[1])]);
  const bruta = polyArea(pts); if (bruta < 0.05) { toast('Área muito pequena.'); return; }
  const f = fachAtual(); const plano = planoDominante(f.id, [pts]); const liq = areaLiq(f.id, [pts], plano);
  if (liq != null && liq < 0.05) { toast('A área desenhada ficou fora da parede da fachada (só céu ou aberturas). Desenhe de novo sobre a parede.', 5000); if (d.tool === 'pol') { d.pts = []; renderDrawbar(); } req(); return; }
  const antes = new Set(quebras().map(q => q.A.id + '>' + q.B.id));
  let a;
  if (d.aplId) { const o = aplById(d.aplId); if (!o) { encerrarDesenho(); return; } a = Object.assign(clone(o), { pts, areaBruta: +bruta.toFixed(2), area: +(liq != null ? liq : bruta).toFixed(2) }); }
  else a = { id: uid('a-'), fachada: f.id, camada: d.dados.camada, data: d.dados.data, equipe: d.dados.equipe || '', obs: d.dados.obs || '', pts, areaBruta: +bruta.toFixed(2), area: +(liq != null ? liq : bruta).toFixed(2), criado: new Date().toISOString() };
  delete a.plano; delete a.rot;   // o pano sai da imagem; a etiqueta volta ao lugar automático (parede contínua onde está a maior parte do desenho)
  const salvo = await gravar('aplicacoes/' + a.id, a); if (!salvo) return;
  const i = S.apl.findIndex(x => x.id === a.id); if (i >= 0) S.apl[i] = salvo; else S.apl.push(salvo); mudou();
  S.sel = a.id;
  if (d.aplId) encerrarDesenho(); else { d.salvas++; d.pts = []; d.p0 = d.p1 = d.hover = null; CACHE.imas = null; renderDrawbar(); }
  toast('Área salva: ' + f1(a.area) + ' m²' + (liq != null && Math.abs(liq - bruta) > 0.05 ? ' (só a parede do pano, sem aberturas; desenhada ' + f1(bruta) + ' m²)' : '') + '.');
  depoisDados();
  const novas = quebras().filter(q => !antes.has(q.A.id + '>' + q.B.id) && (q.A.id === a.id || q.B.id === a.id));
  if (novas.length) avisarQuebras(novas);
}

// "pano inteiro": a parede contínua no ponto tocado vira a área (o retângulo que a envolve,
// contando só a parede desse pano, sem as aberturas)
function marcarPano(u, z) {
  const f = fachAtual(); const I = f && imgDe(f.id);
  if (!I || !I.lab) { toast('A imagem desta fachada ainda não tem os panos. Use Retângulo ou Pontos.', 5000); return; }
  const c = Math.floor((u - f.u0) / f.px), r = Math.floor((f.z1 - z) / f.px);
  const l = c >= 0 && r >= 0 && c < f.W && r < f.H ? I.lab[r * f.W + c] : -1;
  if (l < 0) { toast('Toque sobre uma parede (não numa janela, porta ou no céu).'); return; }
  let c0 = 1e9, c1 = -1, r0 = 1e9, r1 = -1;
  for (let y = 0; y < f.H; y++) { const b = y * f.W; for (let x = 0; x < f.W; x++) if (I.lab[b + x] === l) { if (x < c0) c0 = x; if (x > c1) c1 = x; if (y < r0) r0 = y; if (y > r1) r1 = y; } }
  const pts = retPts([f.u0 + c0 * f.px, f.z1 - (r1 + 1) * f.px], [f.u0 + (c1 + 1) * f.px, f.z1 - r0 * f.px]);
  // pano em formato de L em volta de outro maior: o retângulo pegaria o outro
  if (planoDominante(f.id, [pts]) !== l) { toast('Este pano tem um formato que o toque não cobre bem. Desenhe com Retângulo ou Pontos.', 5000); return; }
  concluirArea(pts);
}

/* ---------- ponteiro: arrastar, zoom, desenhar, selecionar ---------- */
const ptrs = new Map(); let gest = null;
function ptrPos(ev) { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; }
cv.addEventListener('pointerdown', ev => {
  try { cv.setPointerCapture(ev.pointerId); } catch (e) {} const p = ptrPos(ev); ptrs.set(ev.pointerId, p); TOQUE = ev.pointerType === 'touch' || ev.pointerType === 'pen';
  if (ptrs.size === 2) { const v = [...ptrs.values()]; gest = { pinch: true, d0: Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]), s0: V.s, c0: toM((v[0][0] + v[1][0]) / 2, (v[0][1] + v[1][1]) / 2) }; if (S.draw) { S.draw.p0 = S.draw.p1 = null; } return; }
  const pan = ev.button === 1 || ev.button === 2 || ev.shiftKey;
  gest = { x0: p[0], y0: p[1], cu: V.cu, cz: V.cz, moved: false, pan, ret: !!(S.draw && S.draw.tool === 'ret' && !pan) };
  // etiqueta da área selecionada: arrastar muda o lugar dela
  const et = !pan && !S.draw && !S.ro && S.sel && etiquetaEm(p, S.sel);
  if (et) { const a = aplById(S.sel); const c0 = centroDe(a); const m = toM(p[0], p[1]); if (c0) gest.rot = { id: a.id, off: [c0[0] - m[0], c0[1] - m[1]] }; }
  if (gest.ret) { const m = toM(p[0], p[1]); const s = snap(m[0], m[1], ev.altKey); S.draw.p0 = [s.u, s.z]; S.draw.p1 = [s.u, s.z]; S.draw.guia = s.g; req(); }
});
cv.addEventListener('pointermove', ev => {
  const p = ptrPos(ev);
  if (ptrs.has(ev.pointerId)) ptrs.set(ev.pointerId, p);
  if (gest && gest.pinch && ptrs.size >= 2) { const v = [...ptrs.values()]; const d = Math.hypot(v[0][0] - v[1][0], v[0][1] - v[1][1]); V.s = Math.max(0.5, Math.min(600, gest.s0 * d / Math.max(1, gest.d0)));
    const cx = (v[0][0] + v[1][0]) / 2, cy = (v[0][1] + v[1][1]) / 2; V.cu = gest.c0[0] - (cx - VW / 2) / V.s; V.cz = gest.c0[1] + (cy - VH / 2) / V.s; req(); return; }
  if (gest && ptrs.size === 1) {
    const dx = p[0] - gest.x0, dy = p[1] - gest.y0; if (Math.hypot(dx, dy) > 5) gest.moved = true;
    if (gest.ret) { const m = toM(p[0], p[1]); const s = snap(m[0], m[1], ev.altKey); S.draw.p1 = [s.u, s.z]; S.draw.guia = s.g; req(); return; }
    if (gest.rot) { if (gest.moved) { const m = toM(p[0], p[1]); ARRASTO = { id: gest.rot.id, pos: [m[0] + gest.rot.off[0], m[1] + gest.rot.off[1]] }; req(); } return; }
    if (gest.moved) { V.cu = gest.cu - dx / V.s; V.cz = gest.cz + dy / V.s; req(); }
    return;
  }
  // passando o mouse
  cv.style.cursor = !S.draw && !S.ro && S.sel && etiquetaEm(p, S.sel) ? 'grab' : '';
  if (S.draw && S.draw.tool === 'pol') { const m = toM(p[0], p[1]); const s = snap(m[0], m[1], ev.altKey); S.draw.hover = [s.u, s.z]; S.draw.guia = s.g; req(); }
  else if (S.draw && S.draw.tool === 'ret' && !S.draw.p0) { const m = toM(p[0], p[1]); const s = snap(m[0], m[1], ev.altKey); S.draw.guia = s.g; req(); }
  dica(p);
});
function fimPtr(ev) {
  const had = ptrs.has(ev.pointerId); ptrs.delete(ev.pointerId); if (!had) return;
  const g = gest;
  if (g && g.pinch) { if (ptrs.size === 0) gest = null; return; }
  gest = null; if (!g) return;
  const p = ptrPos(ev);
  if (g.ret && S.draw) { const d = S.draw; const pts = d.p0 && d.p1 ? retPts(d.p0, d.p1) : null; d.p0 = d.p1 = null; d.guia = null;
    if (pts && polyArea(pts) >= 0.05 && g.moved) concluirArea(pts); else req(); return; }
  if (g.rot) { const A = ARRASTO; if (g.moved && A) { moverEtiqueta(A.id, A.pos); return; } ARRASTO = null; }
  if (g.moved || g.pan) return;
  // toque simples
  const m = toM(p[0], p[1]);
  if (S.draw && S.draw.tool === 'pano') { marcarPano(m[0], m[1]); return; }
  if (S.draw && S.draw.tool === 'pol') {
    const d = S.draw; const s = snap(m[0], m[1], ev.altKey);
    if (d.pts.length >= 3) { const [fx, fy] = toS(d.pts[0][0], d.pts[0][1]); if (Math.hypot(fx - p[0], fy - p[1]) < 14) { concluirArea(d.pts.slice()); return; } }
    d.pts.push([s.u, s.z]); renderDrawbar(); req(); return;
  }
  if (S.draw) return;
  selecionarEm(m[0], m[1]);
}
cv.addEventListener('pointerup', fimPtr); cv.addEventListener('pointercancel', fimPtr);
cv.addEventListener('contextmenu', ev => ev.preventDefault());
cv.addEventListener('wheel', ev => { ev.preventDefault(); const p = ptrPos(ev); const m = toM(p[0], p[1]); const k = Math.exp(-ev.deltaY * (ev.deltaMode === 1 ? 0.05 : 0.0015)); V.s = Math.max(0.5, Math.min(600, V.s * k)); V.cu = m[0] - (p[0] - VW / 2) / V.s; V.cz = m[1] + (p[1] - VH / 2) / V.s; req(); }, { passive: false });
cv.addEventListener('dblclick', ev => { if (S.draw && S.draw.tool === 'pol' && S.draw.pts.length >= 3) { ev.preventDefault(); concluirArea(S.draw.pts.slice()); } });
cv.addEventListener('pointerleave', () => { $('tip').hidden = true; if (S.draw) { S.draw.hover = null; S.draw.guia = null; req(); } });
document.addEventListener('keydown', ev => {
  if (ev.key === 'Escape') { if (!$('ovl').hidden) closeSheet(); else if (S.draw) { if (S.draw.pts.length) { S.draw.pts = []; renderDrawbar(); req(); } else encerrarDesenho(); } else if (S.sel) { S.sel = null; renderSide(); req(); } }
  if (ev.key === 'Enter' && S.draw && S.draw.tool === 'pol' && S.draw.pts.length >= 3 && $('ovl').hidden) concluirArea(S.draw.pts.slice());
  if ((ev.key === 'Backspace' || (ev.key === 'z' && (ev.ctrlKey || ev.metaKey))) && S.draw && S.draw.pts.length && $('ovl').hidden && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { ev.preventDefault(); S.draw.pts.pop(); renderDrawbar(); req(); }
});
function etiquetaEm(p, id) { const r = ROTS.find(x => x.id === id); const m = TOQUE ? 10 : 4; return !!r && p[0] >= r.x - m && p[0] <= r.x + r.w + m && p[1] >= r.y - m && p[1] <= r.y + r.h + m; }
async function moverEtiqueta(id, pos) {
  const a = aplById(id); if (!a) { ARRASTO = null; req(); return; }
  const n = clone(a); if (pos) n.rot = [r2(pos[0]), r2(pos[1])]; else delete n.rot;
  const salvo = await gravar('aplicacoes/' + id, n); ARRASTO = null;
  if (salvo) { const i = S.apl.findIndex(x => x.id === id); if (i >= 0) S.apl[i] = salvo; mudou(); renderSide(); toast(pos ? 'Etiqueta mudada de lugar.' : 'Etiqueta de volta ao lugar automático.'); }
  req();
}
function ordemDesenho(fid) { return visiveis(fid).filter(a => S.modo === 'sit' || a.camada === S.modo).sort((a, b) => ((camById(a.camada).ordem || 0) - (camById(b.camada).ordem || 0)) || (a.data < b.data ? -1 : 1)); }
// o ponto está na parte visível da área? (dentro do desenho e, se ela tem pano, sobre a parede desse pano)
function noPano(a, f, u, z) {
  const I = IMG.get(f.id); const p = planoDe(a); if (p == null || !I || !I.lab) return true;
  const cx = Math.floor((u - f.u0) / f.px), cy = Math.floor((f.z1 - z) / f.px); if (cx < 0 || cy < 0 || cx >= f.W || cy >= f.H) return false;
  const i = cy * f.W + cx; return !ehParede(I.cls[i]) ? true : I.lab[i] === p;
}
function aplEm(u, z) { const f = fachAtual(); if (!f) return null; const L = ordemDesenho(f.id); for (let i = L.length - 1; i >= 0; i--) if (inPoly(L[i].pts, u, z) && noPano(L[i], f, u, z)) return L[i]; return null; }
function selecionarEm(u, z) { const a = aplEm(u, z); S.sel = a ? a.id : null; renderSide(); req(); if (a && window.innerWidth <= 1000) $('detail').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
function dica(p) {
  const t = $('tip'); if (S.draw || !window.matchMedia('(pointer:fine)').matches) { t.hidden = true; return; }
  const m = toM(p[0], p[1]); const a = aplEm(m[0], m[1]); if (!a) { t.hidden = true; return; }
  const cm = camById(a.camada); const e = estado(a);
  t.textContent = cm.nome + ' · ' + fmtDs(a.data) + ' · ' + (e.st === 'lib' ? 'liberada' : 'faltam ' + nDias(e.faltam)); t.style.left = p[0] + 'px'; t.style.top = p[1] + 'px'; t.hidden = false;
}

/* ======================= coluna lateral ======================= */
function pillDe(a) {
  const e = estado(a); const q = quebras().filter(x => x.B.id === a.id);
  if (q.length) return '<span class="pill bad">Quebra de cura</span>';
  if (e.st === 'lib') return '<span class="pill ok">Liberada</span>';
  if (e.st === 'cura') return `<span class="pill pend">Faltam ${nDias(e.faltam)}</span>`;
  return '<span class="pill wait">Futura</span>';
}
function renderSide() { renderAvisos(); renderDetail(); renderLista(); renderResumo(); renderLegenda(); }
function irPara(a) { if (S.fid !== a.fachada) { S.fid = a.fachada; $('selF').value = S.fid; const f = fachAtual(); if (f) carregarImg(f); fit(); } S.sel = a.id; renderSide(); req(); }
function renderAvisos() {
  const Q = quebras().filter(q => q.B.data <= S.ref); const box = $('avCard');
  const hj = S.apl.filter(a => camById(a.camada) && a.data <= S.ref && libera(a) === S.ref && curaApl(a) > 0);
  const prox = S.apl.filter(a => { const e = estado(a); return e.st === 'cura' && e.faltam <= 7; }).sort((a, b) => libera(a) < libera(b) ? -1 : 1);
  const P = prontas();
  $('hQueb').hidden = !Q.length; $('hQueb').textContent = Q.length + ' quebra' + (Q.length > 1 ? 's' : '') + ' de cura';
  if (!Q.length && !hj.length && !prox.length && !P.length) { box.hidden = true; return; }
  box.hidden = false; box.classList.toggle('alerta', !!Q.length);
  const fn = id => (S.fach.find(f => f.id === id) || {}).nome || 'Fachada';
  let h = `<h2><span>${Q.length ? 'Atenção' : 'Avisos de cura'}</span><span class="muted mono">${S.ref === today() ? 'hoje' : fmtD(S.ref)}</span></h2>`;
  if (Q.length) h += `<div class="sub">Quebra de cura</div><div class="al">${Q.slice(0, 12).map((q, i) => `<button class="ai" data-q="${i}"><span class="ic bad">${q.tipo === 'ordem' ? '!' : '−' + q.falta + 'd'}</span><span><b>${esc(q.cB.nome)}</b> sobre <b>${esc(q.cA.nome)}</b> · ${esc(q.f.nome)}<small>${q.tipo === 'ordem' ? esc(q.cB.nome) + ' registrada antes do ' + esc(q.cA.nome) + ' na mesma área' : 'Aplicada em ' + fmtD(q.B.data) + ', ' + nDias(q.falta) + ' antes do fim da cura (' + fmtD(libera(q.A)) + ')'} · ${f1(q.area)} m²</small></span></button>`).join('')}</div>`;
  if (hj.length) h += `<div class="sub">Liberam ${S.ref === today() ? 'hoje' : 'nesta data'}</div><div class="al">${hj.map(a => { const c = camById(a.camada), nx = proxima(c); return `<button class="ai" data-a="${esc(a.id)}"><span class="ic ok">✓</span><span><b>${esc(c.nome)}</b> · ${esc(fn(a.fachada))}<small>${nx ? 'Pode receber ' + esc(nx.nome) : 'Última camada concluída'} · ${f1(areaDe(a))} m²</small></span></button>`; }).join('')}</div>`;
  if (P.length) { const g = new Map(); for (const p of P) { const k = p.a.fachada + '|' + p.nx.id; const o = g.get(k) || { f: p.a.fachada, nx: p.nx, c: p.c, n: 0, area: 0, a: p.a }; o.n++; o.area += p.area; g.set(k, o); }
    h += `<div class="sub">Prontas para a próxima etapa</div><div class="al">${[...g.values()].map(o => `<button class="ai" data-a="${esc(o.a.id)}"><span class="ic ok">${f0(o.area)}</span><span><b>${esc(o.nx.nome)}</b> já pode entrar · ${esc(fn(o.f))}<small>${o.n} área${o.n > 1 ? 's' : ''} de ${esc(o.c.nome)} curada${o.n > 1 ? 's' : ''} · ${f1(o.area)} m²</small></span></button>`).join('')}</div>`; }
  if (prox.length) h += `<div class="sub">Em cura (próximos 7 dias)</div><div class="al">${prox.slice(0, 8).map(a => { const c = camById(a.camada), e = estado(a); return `<button class="ai" data-a="${esc(a.id)}"><span class="ic pend">${e.faltam}d</span><span><b>${esc(c.nome)}</b> · ${esc(fn(a.fachada))}<small>Libera em ${fmtD(e.lib)} · ${f1(areaDe(a))} m²</small></span></button>`; }).join('')}${prox.length > 8 ? `<span class="muted">e mais ${prox.length - 8}…</span>` : ''}</div>`;
  box.innerHTML = h;
  box.querySelectorAll('[data-q]').forEach(b => b.onclick = () => irPara(Q[+b.dataset.q].B));
  box.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { const a = aplById(b.dataset.a); if (a) irPara(a); });
}
function renderDetail() {
  const box = $('detail'); const a = S.sel && aplById(S.sel); if (!a) { box.hidden = true; return; }
  const c = camById(a.camada); if (!c) { box.hidden = true; return; }
  const f = S.fach.find(x => x.id === a.fachada); const e = estado(a); const nx = proxima(c);
  const qs = quebras().filter(q => q.A.id === a.id || q.B.id === a.id);
  let nota = '';
  if (e.st === 'cura') nota = `<div class="nota pend">Em cura: faltam <b>${nDias(e.faltam)}</b>. ${nx ? esc(nx.nome) + ' só a partir de ' : 'Libera em '}<b>${fmtD(e.lib)}</b>.</div>`;
  else if (e.st === 'lib') nota = `<div class="nota ok">Cura concluída em ${fmtD(e.lib)}. ${nx ? 'Liberada para <b>' + esc(nx.nome) + '</b>.' : 'Última camada.'}</div>`;
  else nota = `<div class="nota pend">Aplicação com data depois de ${fmtD(S.ref)}.</div>`;
  for (const q of qs) nota += `<div class="nota bad">${q.B.id === a.id ? (q.tipo === 'ordem' ? 'Registrada antes do <b>' + esc(q.cA.nome) + '</b> nesta área.' : 'Aplicada sobre <b>' + esc(q.cA.nome) + '</b> de ' + fmtD(q.A.data) + ' ' + nDias(q.falta) + ' antes do fim da cura.') : '<b>' + esc(q.cB.nome) + '</b> de ' + fmtD(q.B.data) + ' foi aplicada sobre esta área ' + (q.tipo === 'ordem' ? 'antes dela.' : nDias(q.falta) + ' antes do fim da cura.')} (${f1(q.area)} m²)</div>`;
  const liq = a.area != null && a.areaBruta != null && Math.abs(a.area - a.areaBruta) > 0.05;
  box.hidden = false;
  box.innerHTML = `<div class="fhead"><span class="sw" style="background:${esc(corCam(c))}"></span><div><h3>${esc(c.nome)}</h3><small>${esc(f ? f.nome : '')} · aplicada em ${fmtD(a.data)}</small></div></div>
    <dl class="kv"><dt>Material</dt><dd>${esc(c.material || '—')}</dd><dt>Tempo de cura</dt><dd>${nDias(curaApl(a))}</dd><dt>Liberação</dt><dd>${fmtD(e.lib)} ${pillDe(a)}</dd>
    <dt>Área</dt><dd class="mono">${f1(areaDe(a))} m²${liq ? ` <span class="muted">(desenhada ${f1(a.areaBruta)} m²; conta só a parede do pano, sem as aberturas)</span>` : ''}</dd>
    ${a.equipe ? `<dt>Equipe</dt><dd>${esc(a.equipe)}</dd>` : ''}${a.obs ? `<dt>Observação</dt><dd>${esc(a.obs)}</dd>` : ''}
    <dt>Registro</dt><dd class="muted">${esc(quem(a.por) || '—')}${a.atualizado ? ' · ' + new Date(a.atualizado).toLocaleDateString('pt-BR') : ''}</dd></dl>${nota}
    ${S.ro ? '' : `<p class="muted" style="margin:8px 0 0;font-size:.85rem">Para mudar a etiqueta de lugar, arraste-a no desenho.${a.rot ? ' <button class="lnk" type="button" id="aRot">Voltar ao lugar automático</button>' : ''}</p>`}
    <div class="acts">${S.ro ? '' : '<button class="btn sm" id="aEd">Editar dados</button><button class="btn sm ghost" id="aRed">Redesenhar</button><button class="btn sm danger" id="aDel">Excluir</button>'}<button class="btn sm ghost" id="aX">Fechar</button></div>`;
  if ($('aRot')) $('aRot').onclick = () => moverEtiqueta(a.id, null);
  $('aX').onclick = () => { S.sel = null; renderSide(); req(); };
  if ($('aEd')) $('aEd').onclick = () => formAplicacao(a);
  if ($('aRed')) $('aRed').onclick = () => { if (S.fid !== a.fachada) irPara(a); iniciarDesenho({ camada: a.camada, data: a.data }, a.id); };
  if ($('aDel')) $('aDel').onclick = () => confirmSheet('Excluir esta aplicação?', `${c.nome} de ${fmtD(a.data)} (${f1(areaDe(a))} m²) sai do mapa.`, 'Excluir', async () => {
    if (await apagar('aplicacoes/' + a.id)) { S.apl = S.apl.filter(x => x.id !== a.id); S.sel = null; mudou(); depoisDados(); toast('Aplicação excluída.'); } });
  if (window.MAPA_FICHA) MAPA_FICHA(box, { k: 'a', id: a.id });
}
function renderLista() {
  const f = fachAtual(); const L = $('aplList');
  $('bNova').hidden = S.ro || !f;
  if (!f) { L.innerHTML = '<span class="muted">Nenhuma fachada cadastrada.</span>'; return; }
  let ap = S.apl.filter(a => a.fachada === f.id && camById(a.camada)); if (S.modo !== 'sit') ap = ap.filter(a => a.camada === S.modo);
  ap.sort((a, b) => a.data < b.data ? 1 : a.data > b.data ? -1 : ((camById(b.camada).ordem || 0) - (camById(a.camada).ordem || 0)));
  if (!S.cam.length) { L.innerHTML = `<div class="muted" style="display:grid;gap:8px;justify-items:start">Cadastre as camadas (chapisco, reboco, textura, pintura…) com o tempo de cura de cada uma.${S.ro ? '' : '<button class="btn sm" id="eCam">Cadastrar camadas</button>'}</div>`; if ($('eCam')) $('eCam').onclick = formCamadas; return; }
  if (!ap.length) { L.innerHTML = `<span class="muted">Nenhuma aplicação ${S.modo === 'sit' ? '' : 'de ' + esc(camById(S.modo).nome) + ' '}nesta fachada ainda.${S.ro ? '' : ' Toque em “+ Registrar aplicação” e desenhe a área sobre a fachada.'}</span>`; return; }
  L.innerHTML = ap.slice(0, 200).map(a => { const c = camById(a.camada); return `<button class="ap" data-a="${esc(a.id)}" aria-current="${S.sel === a.id}"><span class="sw" style="background:${esc(corDe(a))}"></span><span class="m"><b>${esc(c.nome)}</b> · ${fmtD(a.data)}<small>${f1(areaDe(a))} m²${a.equipe ? ' · ' + esc(a.equipe) : ''}</small></span>${pillDe(a)}</button>`; }).join('') + (ap.length > 200 ? `<span class="muted">Mostrando as 200 mais recentes.</span>` : '');
  L.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { const a = aplById(b.dataset.a); if (!a) return; S.sel = a.id; renderSide(); req(); });
}
function renderResumo() {
  const f = fachAtual(); const box = $('resumo'); if (!f) { box.innerHTML = ''; $('resCard').hidden = true; return; } $('resCard').hidden = false;
  const k = 'r' + f.id; if (!CACHE[k]) {
    const I = IMG.get(f.id); const tot = I && I.areaParede;
    const linhas = camsOrd().map(c => {
      const L = visiveis(f.id).filter(a => a.camada === c.id); if (!L.length) return { c, apl: 0, lib: 0 };
      const uni = L2 => areaUniao(f.id, L2);
      return { c, apl: uni(L), lib: uni(L.filter(a => estado(a).st === 'lib')) };
    });
    CACHE[k] = { tot, linhas };
  }
  const { tot, linhas } = CACHE[k];
  if (!linhas.length) { box.innerHTML = '<span class="muted">Sem camadas cadastradas.</span>'; return; }
  box.innerHTML = (tot ? `<div class="muted">Parede da fachada (sem aberturas): <b class="mono">${f0(tot)} m²</b></div>` : '') + linhas.map(l => {
    const base = tot || Math.max(1, ...linhas.map(x => x.apl)); const pa = Math.min(100, l.apl / base * 100), pl = Math.min(100, l.lib / base * 100);
    return `<div><div class="l"><b><span class="sw" style="background:${esc(corCam(l.c))}"></span>${esc(l.c.nome)}</b><span>${l.apl ? f0(l.apl) + ' m²' + (tot ? ' · ' + Math.round(pa) + '%' : '') : '—'}${l.apl && l.lib < l.apl - 0.5 ? '<br>' + f0(l.lib) + ' m² liberados' : ''}</span></div>
      <div class="rb" title="Verde: liberado · amarelo: em cura"><i style="width:${pl}%;background:var(--ok)"></i><i style="width:${Math.max(0, pa - pl)}%;background:#e39b1c"></i></div></div>`; }).join('');
}
// o que cada cor quer dizer agora; a mesma lista vai para a tela e para a imagem exportada. tipo: '' cor cheia, 'h' riscado, 't' tracejado
function itensLegenda(todas) {
  const f = fachAtual(), vis = visiveis(f.id).filter(a => S.modo === 'sit' || a.camada === S.modo), qb = [CORES === 'cura' ? COR_QUEBRA : '#c23b2f', 'quebra de cura', 'h'], cu = ['#888888', 'em cura', 'h'];
  if (CORES === 'cura') return [[COR_LIB, 'liberada', ''], [COR_CURA, 'em cura (ainda não liberada)', ''], qb];
  if (CORES === 'data') { const ks = new Map(); vis.slice().sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0).forEach(a => ks.set(a.camada + '|' + a.data, a));
    const it = [...ks.values()], n = todas ? it.length : 16;
    return it.slice(0, n).map(a => [corData(a), (S.modo === 'sit' ? camById(a.camada).nome + ' ' : '') + fmtDs(a.data), '']).concat(it.length > n ? [[null, 'e mais ' + (it.length - n) + '…', '']] : it.length ? [] : [[null, 'Nenhuma aplicação', '']], [cu, qb]); }
  if (S.modo === 'sit') return camsOrd().map(c => [corCam(c), c.nome, '']).concat([cu, qb]);
  const c = camById(S.modo), nx = c && proxima(c); return [[corCam(c), c ? c.nome : '', ''], cu, [null, 'camadas seguintes' + (nx ? ' (' + nx.nome + '…)' : ''), 't'], qb];
}
function renderLegenda() {
  const L = $('legend'); const f = fachAtual(); if (!f || !S.cam.length) { L.hidden = true; return; } L.hidden = false;
  L.innerHTML = itensLegenda().map(([cor, t, tipo]) => `<span>${tipo === 't' ? '<i style="background:none;border:1px dashed #555"></i>' : cor ? `<i ${tipo ? 'class="hach" ' : ''}style="background:${esc(cor)}"></i>` : ''}${esc(t)}</span>`).join('');
}
function renderSelects() {
  const sf = $('selF'); sf.innerHTML = S.fach.map(f => `<option value="${esc(f.id)}">${esc(f.nome)}</option>`).join(''); if (S.fid) sf.value = S.fid;
  const sm = $('selM'); sm.innerHTML = '<option value="sit">Situação geral (camada de cima)</option>' + camsOrd().map(c => `<option value="${esc(c.id)}">Só ${esc(c.nome)}</option>`).join('');
  if (S.modo !== 'sit' && !camById(S.modo)) S.modo = 'sit'; sm.value = S.modo;
}
function renderVazio() {
  const e = $('empty'); if (S.fach.length) { e.hidden = true; return; }
  e.hidden = false;
  e.innerHTML = `<h3>Nenhuma fachada nesta obra</h3><span class="muted">${S.ro ? 'Peça a quem edita o painel para gerar as fachadas.' : 'Gere as vistas das fachadas a partir do IFC da arquitetura (no computador). O arquivo é lido aqui, e só as imagens leves das fachadas vão para a nuvem. Também dá para usar uma imagem da prancha da fachada.'}</span>
    ${S.ro ? '' : '<div class="acts"><button class="btn" id="eGer">Gerar do IFC</button><button class="btn ghost" id="eImg">Usar uma imagem</button></div>'}`;
  if ($('eGer')) $('eGer').onclick = formGerar; if ($('eImg')) $('eImg').onclick = formImagem;
}
function depoisDados() {
  if (S.fid && !S.fach.some(f => f.id === S.fid)) S.fid = null;
  if (!S.fid && S.fach.length) S.fid = S.fach[0].id;
  if (S.sel && !aplById(S.sel)) S.sel = null;
  const f = fachAtual(); if (f && !IMG.has(f.id)) carregarImg(f);
  renderSelects(); renderVazio(); renderSide(); if (f && fitted !== f.id) fit(); req();
}
function aplicarRO() { ['bCam', 'bGerar', 'bImgF', 'bFach', 'bNova'].forEach(id => { const b = $(id); if (b) b.hidden = S.ro; }); if (S.ro) encerrarDesenho(); $('modeChip').textContent = S.semLer ? 'Sem os dados' : 'Online' + (S.ro ? ' · leitura' : ''); renderSide(); }

/* ======================= formulários ======================= */
function formAplicacao(a) {
  if (S.ro) return;
  if (!S.cam.length) { formCamadas(); return; }
  const novo = !a; const ult = (() => { try { return JSON.parse(localStorage.getItem('fach_ult') || '{}'); } catch (e) { return {}; } })();
  const d = a ? clone(a) : { camada: (S.modo !== 'sit' ? S.modo : (camById(ult.camada) ? ult.camada : camsOrd()[0].id)), data: today(), equipe: ult.equipe || '', obs: '' };
  const opt = camsOrd().map(c => `<option value="${esc(c.id)}" ${c.id === d.camada ? 'selected' : ''}>${esc(c.nome)}</option>`).join('');
  openSheet(novo ? 'Registrar aplicação' : 'Editar aplicação', `<form id="fA" class="fg" autocomplete="off">
    <div class="fld full"><label for="aCam">Camada</label><select id="aCam">${opt}</select><small id="aCamI"></small></div>
    <div class="fld"><label for="aData">Data da aplicação</label><input type="date" id="aData" value="${esc(d.data)}" max="${addDays(today(), 60)}"></div>
    <div class="fld"><label for="aEq">Equipe / responsável</label><input id="aEq" value="${esc(d.equipe || '')}" placeholder="Ex.: Equipe de reboco"></div>
    <div class="fld full"><label for="aObs">Observação</label><textarea id="aObs" placeholder="Opcional">${esc(d.obs || '')}</textarea></div>
    ${novo ? `<p class="muted full" style="margin:0">Depois de continuar, desenhe a área aplicada sobre a fachada <b>${esc((fachAtual() || {}).nome || '')}</b>. Dá para desenhar várias áreas seguidas com os mesmos dados.</p>` : ''}</form>`,
    `<span class="msg" id="aMsg"></span><button class="btn ghost" id="aCan">Cancelar</button><button class="btn" id="aOk">${novo ? 'Desenhar na fachada' : 'Salvar'}</button>`);
  const info = () => { const c = camById($('aCam').value); const dt = $('aData').value, k = c && curaApl({ camada: c.id, criado: a ? a.criado : new Date().toISOString() }); $('aCamI').textContent = c && dt ? 'Cura de ' + nDias(k) + ': libera em ' + fmtD(addDays(dt, k)) + '.' : ''; };
  $('aCam').onchange = info; $('aData').oninput = info; info();
  $('aCan').onclick = closeSheet;
  $('aOk').onclick = async () => {
    const v = { camada: $('aCam').value, data: $('aData').value, equipe: $('aEq').value.trim(), obs: $('aObs').value.trim() };
    if (!v.data) { $('aMsg').textContent = 'Informe a data.'; $('aMsg').className = 'msg err'; return; }
    try { localStorage.setItem('fach_ult', JSON.stringify({ camada: v.camada, equipe: v.equipe })); } catch (e) {}
    if (novo) { closeSheet(); iniciarDesenho(v); return; }
    const antes = new Set(quebras().map(q => q.A.id + '>' + q.B.id));
    const n = Object.assign(clone(a), v); $('aOk').disabled = true;
    const s = await gravar('aplicacoes/' + n.id, n); if (!s) { const b = $('aOk'); if (b) b.disabled = false; return; }
    const i = S.apl.findIndex(x => x.id === n.id); if (i >= 0) S.apl[i] = s; mudou(); closeSheet(); depoisDados(); toast('Aplicação atualizada.');
    const novas = quebras().filter(q => !antes.has(q.A.id + '>' + q.B.id) && (q.A.id === n.id || q.B.id === n.id)); if (novas.length) avisarQuebras(novas);
  };
}
const SUGESTAO = [
  { nome: 'Chapisco', material: '', cura: 3, cor: '#8a6d4b' },
  { nome: 'Reboco', material: '', cura: 21, cor: '#c9a227' },
  { nome: 'Textura', material: '', cura: 7, cor: '#2f7fb8' },
  { nome: 'Pintura 1ª demão', material: '', cura: 1, cor: '#2f9a59' },
  { nome: 'Pintura 2ª demão', material: '', cura: 1, cor: '#7b52b0' }
];
const PAL = ['#8a6d4b', '#c9a227', '#2f7fb8', '#2f9a59', '#7b52b0', '#d1453b', '#11a3a3', '#e2703a', '#4d6a80', '#b54d86'];
function formCamadas() {
  if (S.ro) { toast('Acesso somente leitura.'); return; }
  let L = S.cam.length ? camsOrd().map(c => clone(c)) : SUGESTAO.map((s, i) => Object.assign({ id: uid('c-'), novo: true }, s));
  const orig = new Map(L.filter(c => !c.novo).map(c => [c.id, clone(c)]));
  const uso = id => S.apl.filter(a => a.camada === id).length;
  const draw = () => {
    $('camT').innerHTML = L.map((c, i) => `<div class="camr" data-i="${i}">
      <input type="color" data-k="cor" value="${esc(c.cor || PAL[i % PAL.length])}" aria-label="Cor da camada ${i + 1}">
      <div class="fld"><label>Camada ${i + 1}</label><input data-k="nome" value="${esc(c.nome || '')}" placeholder="Ex.: Reboco"></div>
      <div class="fld mat"><label>Material</label><input data-k="material" value="${esc(c.material || '')}" placeholder="Ex.: Argamassa ensacada reboco grosso"></div>
      <div class="fld"><label>Cura (dias)</label><input data-k="cura" type="number" min="0" max="365" step="1" inputmode="numeric" value="${esc(c.cura ?? '')}"></div>
      <div class="bt"><button type="button" data-up title="Subir" aria-label="Subir" ${i ? '' : 'disabled'}>↑</button><button type="button" data-dn title="Descer" aria-label="Descer" ${i < L.length - 1 ? '' : 'disabled'}>↓</button><button type="button" data-rm title="Remover" aria-label="Remover">✕</button></div>
      ${uso(c.id) ? `<div class="n">${uso(c.id)} aplicação(ões) registrada(s)</div>` : ''}</div>`).join('');
    $('camT').querySelectorAll('[data-k]').forEach(inp => inp.oninput = () => { const c = L[+inp.closest('.camr').dataset.i]; c[inp.dataset.k] = inp.dataset.k === 'cura' ? (inp.value === '' ? '' : +inp.value) : inp.value; });
    $('camT').querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const i = +b.closest('.camr').dataset.i; [L[i - 1], L[i]] = [L[i], L[i - 1]]; draw(); });
    $('camT').querySelectorAll('[data-dn]').forEach(b => b.onclick = () => { const i = +b.closest('.camr').dataset.i; [L[i + 1], L[i]] = [L[i], L[i + 1]]; draw(); });
    $('camT').querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { const i = +b.closest('.camr').dataset.i; if (uso(L[i].id)) { toast('Esta camada tem aplicações registradas. Exclua as aplicações antes.'); return; } L.splice(i, 1); draw(); });
  };
  openSheet('Camadas da fachada', `<p class="muted" style="margin-top:0">A ordem da lista é a ordem de execução (de baixo para cima). A <b>cura</b> é o tempo mínimo, em dias, até a camada seguinte poder ser aplicada${S.cam.length ? '' : '. Os prazos abaixo são só uma sugestão inicial: confira com a especificação e o fabricante de cada material'}.</p>
    <div class="camt" id="camT"></div><div class="acts"><button class="btn sm ghost" id="camAdd">+ Adicionar camada</button></div>${S.apl.length ? '<p class="muted" style="margin:10px 0 4px">Mudar o tempo de cura vale para as próximas aplicações. O que já foi registrado mantém o prazo do dia.</p><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="camTudo">O prazo antigo estava errado: corrigir também o que já foi registrado</label>' : ''}`,
    `<span class="msg" id="camMsg"></span><button class="btn ghost" id="camCan">Cancelar</button><button class="btn" id="camOk">Salvar camadas</button>`, true);
  draw();
  $('camAdd').onclick = () => { L.push({ id: uid('c-'), novo: true, nome: '', material: '', cura: '', cor: PAL[L.length % PAL.length] }); draw(); const ins = $('camT').querySelectorAll('[data-k="nome"]'); ins[ins.length - 1].focus(); };
  $('camCan').onclick = closeSheet;
  $('camOk').onclick = async () => {
    const msg = t => { $('camMsg').textContent = t; $('camMsg').className = 'msg err'; };
    for (const c of L) { c.nome = String(c.nome || '').trim(); c.material = String(c.material || '').trim(); }
    if (!L.length) return msg('Cadastre pelo menos uma camada.');
    if (L.some(c => !c.nome)) return msg('Dê um nome para todas as camadas.');
    const nomes = L.map(c => c.nome.toLowerCase()); if (new Set(nomes).size !== nomes.length) return msg('Há camadas com o mesmo nome.');
    if (L.some(c => c.cura === '' || c.cura == null || isNaN(c.cura) || c.cura < 0)) return msg('Informe o tempo de cura (em dias) de todas as camadas.');
    $('camOk').disabled = true; $('ovl').dataset.ocupado = '1';
    const antes = new Set(quebras().map(q => q.A.id + '>' + q.B.id));
    let ok = true;
    for (const [i, c] of L.entries()) {
      const o = { id: c.id, nome: c.nome, material: c.material, cura: Math.round(+c.cura), cor: c.cor || PAL[i % PAL.length], ordem: i + 1 };
      const old = orig.get(c.id); if (old && old.nome === o.nome && old.material === o.material && +old.cura === o.cura && old.cor === o.cor && old.ordem === o.ordem) continue;
      if (old) { o.atualizado = old.atualizado; o.curas = old.curas || []; if (+old.cura !== o.cura) o.curas = $('camTudo') && $('camTudo').checked ? [] : o.curas.concat({ ate: new Date().toISOString(), cura: +old.cura || 0 }); }
      const s = await gravar('camadas/' + o.id, o); if (!s) { ok = false; break; }
      orig.set(o.id, clone(s));
      const j = S.cam.findIndex(x => x.id === o.id); if (j >= 0) S.cam[j] = s; else S.cam.push(s);
    }
    if (ok) for (const c of S.cam.slice()) if (orig.has(c.id) && !L.some(x => x.id === c.id)) { if (await apagar('camadas/' + c.id)) S.cam = S.cam.filter(x => x.id !== c.id); }
    delete $('ovl').dataset.ocupado;
    if (!ok) { mudou(); const b = $('camOk'); if (b) b.disabled = false; return; }
    mudou(); closeSheet(); depoisDados(); toast('Camadas salvas.');
    const novas = quebras().filter(q => !antes.has(q.A.id + '>' + q.B.id)); if (novas.length) avisarQuebras(novas);
  };
}
// aviso de quebra de cura: Engenharia avisada + opção de abrir pendência
function avisarQuebras(L) {
  const linhas = L.map(q => `${q.f.nome}: ${q.cB.nome} (${fmtD(q.B.data)}) sobre ${q.cA.nome} (${fmtD(q.A.data)})` + (q.tipo === 'ordem' ? ', registrada antes dela' : ', ' + nDias(q.falta) + ' antes do fim da cura') + ` · ${f1(q.area)} m²`);
  const titulo = 'Quebra de cura na fachada · ' + (S.obra ? S.obra.nome : '');
  if (NV && NV.cliente) NV.cliente.rpc('aviso_fachada', { p_obra: NV.obraId, p_titulo: titulo, p_corpo: linhas.join('\n') }).then(() => {}, () => {});
  openSheet('Quebra de cura', `<p style="margin-top:0">${L.length > 1 ? 'Estas aplicações entraram' : 'Esta aplicação entrou'} antes do fim da cura da camada de baixo:</p>
    <ul style="margin:.2em 0 .8em;padding-left:1.2em;line-height:1.5">${linhas.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
    <p class="muted">A área aparece riscada no mapa${NV && NV.cargo !== 'engenharia' ? ' e a Engenharia foi avisada' : ''}. Se a data estiver errada, edite a aplicação. Quer abrir uma pendência para acompanhar?</p>`,
    `<button class="btn ghost" id="qN">Agora não</button><button class="btn" id="qS">Abrir pendência</button>`);
  $('qN').onclick = closeSheet;
  $('qS').onclick = async () => { $('qS').disabled = true;
    const h = new Date(); const prazo = iso(new Date(h.getFullYear(), h.getMonth(), h.getDate() + 3));
    const row = { id: (crypto.randomUUID ? crypto.randomUUID() : uid('p-')), obra: NV.obraId, pavimento: L[0].f.nome, local_tipo: 'Outro', unidade: 'Fachada',
      tipo: 'Quebra de cura', disciplina: 'Engenharia', prioridade: 'alta', seguranca: false, descricao: linhas.join('; '), prazo, observacoes: 'Aberta pelo Mapa de Fachadas.' };
    const { error } = await NV.cliente.from('pendencias').insert(row);
    closeSheet(); toast(error ? 'Não foi possível abrir a pendência: ' + error.message : 'Pendência aberta em Pendências de obra.', 6000); };
}

/* ---------- fachadas: gerar do IFC, imagem, renomear ---------- */
async function enviarArquivo(blob) { const r = await NV.assets.upload(blob); return r.id; }
async function gravarFachadas(novas, apagarAssets) {
  const s = await salvarConfig(S.fach.map(f => novas.find(n => n.id === f.id) || f).concat(novas.filter(n => !S.fach.some(f => f.id === n.id)))); if (!s) return false;
  for (const n of novas) IMG.delete(n.id);
  for (const id of apagarAssets || []) NV.assets.delete(id).catch(() => {});
  mudou(); return true;
}
// fachada já cadastrada com o mesmo rumo (até 3°): gerar de novo mantém as áreas marcadas
const mesmaFachada = az => S.fach.find(f => f.fonte === 'ifc' && f.az != null && Math.abs(((f.az - az) % 360 + 540) % 360 - 180) <= 3);
function formGerar() {
  if (S.ro) return;
  openSheet('Gerar fachadas do IFC', `<p style="margin-top:0">Escolha o <b>IFC da arquitetura</b>. O arquivo é lido aqui neste computador (pode levar 1 a 2 minutos em arquivos grandes) e <b>só as imagens leves das fachadas</b> vão para a nuvem: celulares e tablets não precisam abrir o IFC.</p>
    <p class="muted">Use um computador. As 4 fachadas seguem os eixos das paredes do prédio. Se gerar de novo com uma revisão do mesmo modelo, as áreas já marcadas continuam no lugar.</p>
    <div class="fld"><label for="gF">Arquivo IFC</label><input type="file" id="gF" accept=".ifc"></div>
    <div id="gProg" hidden style="margin-top:12px;display:grid;gap:6px"><span class="muted" id="gSt"></span><div class="bar"><i id="gBar"></i></div></div>
    <div id="gRes" style="margin-top:12px"></div>`,
    `<span class="msg" id="gMsg"></span><button class="btn ghost" id="gCan">Cancelar</button><button class="btn" id="gOk" disabled>Salvar fachadas</button>`, true);
  let R = null, nomeArq = '';
  $('gCan').onclick = () => { delete $('ovl').dataset.ocupado; closeSheet(); };
  $('gF').onchange = async () => {
    const file = $('gF').files[0]; if (!file) return; nomeArq = file.name;
    $('ovl').dataset.ocupado = '1'; $('gProg').hidden = false; $('gRes').innerHTML = ''; $('gOk').disabled = true; $('gF').disabled = true;
    const pr = async (t, p) => { $('gSt').textContent = t; $('gBar').style.width = Math.round(p * 100) + '%'; await sleep(0); };
    try {
      await pr('Preparando…', 0.01);
      await carregarScript('https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js');
      const raiz = window.Versao ? Versao.raiz : ''; await carregarScript(raiz + 'ifc-leitor.js'); await carregarScript(raiz + 'fachada-gerar.js');
      const buf = await file.arrayBuffer(); let text; try { text = new TextDecoder('utf-8').decode(buf); } catch (e) { text = new TextDecoder('latin1').decode(buf); }
      if (!/ISO-10303-21/.test(text.slice(0, 300))) throw new Error('o arquivo não parece ser um IFC');
      const res = await IFCReader.readIFC(text, { onProgress: (t, p) => pr(t + '…', p * 0.45) }); text = null;
      R = await FachadaGerar.gerar(res, { onProgress: (t, p) => pr(t + '…', 0.45 + p * 0.55) });
      await pr('Pronto: confira as fachadas abaixo.', 1);
      $('gRes').innerHTML = `<div class="vg">${R.vistas.map((v, i) => { const ex = mesmaFachada(v.az); return `<div class="vc"><div class="pv" data-pv="${i}"></div>
        <div class="fld"><label>Nome</label><input data-nome="${i}" value="${esc(ex ? ex.nome : v.nome)}"></div>
        <label class="chk"><input type="checkbox" data-inc="${i}" checked> Usar esta fachada</label>
        <span class="muted">${f0(v.W * v.px)} × ${f0(v.H * v.px)} m · parede ${f0(v.areaParede)} m²${ex ? ' · <b>substitui a atual</b>' : ''}</span></div>`; }).join('')}</div>`;
      R.vistas.forEach((v, i) => { const box = $('gRes').querySelector(`[data-pv="${i}"]`); const sc = Math.min(1, 400 / Math.max(v.W, v.H)); const c = document.createElement('canvas'); c.width = Math.round(v.W * sc); c.height = Math.round(v.H * sc); c.getContext('2d').drawImage(v.previa, 0, 0, c.width, c.height); box.appendChild(c); });
      $('gOk').disabled = false;
    } catch (e) { console.error(e); $('gMsg').textContent = 'Não foi possível gerar: ' + (e && e.message || e); $('gMsg').className = 'msg err'; $('gF').disabled = false; }
    delete $('ovl').dataset.ocupado;
  };
  $('gOk').onclick = async () => {
    if (!R) return; const msg = $('gMsg');
    const usar = R.vistas.map((v, i) => ({ v, i })).filter(x => $('gRes').querySelector(`[data-inc="${x.i}"]`).checked);
    if (!usar.length) { msg.textContent = 'Marque pelo menos uma fachada.'; msg.className = 'msg err'; return; }
    $('gOk').disabled = true; $('ovl').dataset.ocupado = '1'; msg.className = 'msg'; msg.textContent = 'Enviando as imagens…';
    try {
      const novas = [], velhos = [];
      for (const { v, i } of usar) {
        const ex = mesmaFachada(v.az); const id = ex ? ex.id : 'f' + v.az;
        const img = await enviarArquivo(v.img), mask = await enviarArquivo(v.mask);
        if (ex) { if (ex.img) velhos.push(ex.img); if (ex.mask) velhos.push(ex.mask); }
        novas.push({ id, nome: $('gRes').querySelector(`[data-nome="${i}"]`).value.trim() || v.nome, fonte: 'ifc', modelo: nomeArq, img, mask, u0: v.u0, z1: v.z1, px: v.px, W: v.W, H: v.H, az: v.az, prof: v.prof || 0, niveis: R.niveis, gerada: new Date().toISOString() });
      }
      if (!await gravarFachadas(novas, velhos)) throw new Error('não foi possível salvar');
      delete $('ovl').dataset.ocupado; closeSheet(); S.fid = novas[0].id; fitted = null; depoisDados(); toast(novas.length + ' fachada(s) salva(s).');
    } catch (e) { console.error(e); delete $('ovl').dataset.ocupado; msg.textContent = 'Erro ao enviar: ' + (e && e.message || e); msg.className = 'msg err'; $('gOk').disabled = false; }
  };
}
function formImagem() {
  if (S.ro) return;
  openSheet('Adicionar fachada por imagem', `<p style="margin-top:0">Use a imagem (PNG ou JPG) da prancha da fachada, sem margens. Para as áreas saírem em m², informe a largura real que a imagem mostra.</p>
    <form class="fg" id="fI" autocomplete="off"><div class="fld full"><label for="iF">Imagem da fachada</label><input type="file" id="iF" accept="image/png,image/jpeg,image/webp"><small>Se tiver só o PDF, exporte a página como imagem antes.</small></div>
    <div class="fld"><label for="iN">Nome</label><input id="iN" placeholder="Ex.: Fachada frontal"></div>
    <div class="fld"><label for="iW">Largura real da imagem (m)</label><input id="iW" type="number" min="1" step="0.01" inputmode="decimal" placeholder="Ex.: 26,80"></div>
    <div class="fld"><label for="iZ">Cota da base da imagem (m)</label><input id="iZ" type="number" step="0.01" inputmode="decimal" value="0"><small>Opcional: altura do pé da imagem.</small></div></form>`,
    `<span class="msg" id="iMsg"></span><button class="btn ghost" id="iCan">Cancelar</button><button class="btn" id="iOk">Salvar</button>`);
  $('iCan').onclick = closeSheet;
  $('iOk').onclick = async () => {
    const msg = t => { $('iMsg').textContent = t; $('iMsg').className = 'msg err'; };
    const file = $('iF').files[0]; const nome = $('iN').value.trim(); const wm = parseFloat(String($('iW').value).replace(',', '.')); const zb = parseFloat(String($('iZ').value || '0').replace(',', '.')) || 0;
    if (!file) return msg('Escolha a imagem.'); if (!nome) return msg('Dê um nome para a fachada.'); if (!(wm > 0)) return msg('Informe a largura real em metros.');
    $('iOk').disabled = true; $('ovl').dataset.ocupado = '1';
    try {
      const im = await abrirImagem(URL.createObjectURL(file));
      const sc = Math.min(1, 3000 / Math.max(im.naturalWidth, im.naturalHeight)); const W = Math.round(im.naturalWidth * sc), H = Math.round(im.naturalHeight * sc);
      let blob = file; if (sc < 1 || file.size > 3e6) { const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').drawImage(im, 0, 0, W, H); blob = await new Promise(r => c.toBlob(r, 'image/webp', 0.88)) || await new Promise(r => c.toBlob(r, 'image/png')); }
      const px = wm / W; const img = await enviarArquivo(blob);
      const f = { id: uid('fi-'), nome, fonte: 'imagem', img, mask: null, u0: 0, z1: +(zb + H * px).toFixed(3), px, W, H, niveis: [], gerada: new Date().toISOString() };
      if (!await gravarFachadas([f])) throw new Error('não foi possível salvar');
      delete $('ovl').dataset.ocupado; closeSheet(); S.fid = f.id; fitted = null; depoisDados(); toast('Fachada adicionada.');
    } catch (e) { console.error(e); delete $('ovl').dataset.ocupado; msg('Erro: ' + (e && e.message || e)); $('iOk').disabled = false; }
  };
}
function formFachadas() {
  if (S.ro) return; if (!S.fach.length) { toast('Nenhuma fachada cadastrada.'); return; }
  const n = id => S.apl.filter(a => a.fachada === id).length;
  const L = S.fach.slice();   // a lista pode mudar com o formulário aberto
  openSheet('Fachadas da obra', `<div class="camt">${L.map((f, i) => `<div class="camr" style="grid-template-columns:minmax(0,1fr) auto"><div class="fld"><label>${f.fonte === 'imagem' ? 'Por imagem' : 'Do IFC' + (f.modelo ? ' · ' + esc(f.modelo) : '')}</label><input data-n="${i}" value="${esc(f.nome)}"></div>
      <div class="bt"><button type="button" data-x="${i}" title="Excluir" aria-label="Excluir ${esc(f.nome)}">✕</button></div><div class="n">${n(f.id)} aplicação(ões) · ${f0(f.W * f.px)} × ${f0(f.H * f.px)} m</div></div>`).join('')}</div>`,
    `<span class="msg" id="fMsg"></span><button class="btn ghost" id="fCan">Cancelar</button><button class="btn" id="fOk">Salvar nomes</button>`);
  $('fCan').onclick = closeSheet;
  $('ovlB').querySelectorAll('[data-x]').forEach(b => b.onclick = () => { const f = L[+b.dataset.x]; const k = n(f.id);
    confirmSheet('Excluir a ' + f.nome + '?', k ? `As ${k} aplicação(ões) desenhadas nesta fachada também serão apagadas.` : 'A imagem da fachada será apagada.', 'Excluir', async () => {
      for (const a of S.apl.filter(x => x.fachada === f.id)) { if (!await apagar('aplicacoes/' + a.id)) { mudou(); depoisDados(); return; } S.apl = S.apl.filter(x => x.id !== a.id); }
      if (!await salvarConfig(S.fach.filter(x => x.id !== f.id))) { mudou(); depoisDados(); return; } { for (const id of [f.img, f.mask]) if (id) NV.assets.delete(id).catch(() => {}); }
      IMG.delete(f.id); mudou(); depoisDados(); toast('Fachada excluída.'); }); });
  $('fOk').onclick = async () => { const nome = new Map(); $('ovlB').querySelectorAll('[data-n]').forEach(inp => { const v = inp.value.trim(); if (v) nome.set(L[+inp.dataset.n].id, v); });
    if (await salvarConfig(S.fach.map(f => Object.assign({}, f, { nome: nome.get(f.id) || f.nome })))) { mudou(); closeSheet(); depoisDados(); toast('Nomes salvos.'); } };
}

/* ---------- exportar ---------- */
async function exportarPng() {
  const f = fachAtual(); if (!f) { toast('Nenhuma fachada.'); return; }
  const I = IMG.get(f.id); if (!I || !I.img) { toast('A imagem da fachada ainda está carregando.'); return; }
  const k = Math.min(2, 3000 / Math.max(f.W, f.H)); const g = Math.max(1, Math.round(f.W * k) / 1200);   // g: escala das letras
  const ml = Math.round(130 * g); const W = Math.round(f.W * k) + ml + 20, Hd = Math.round(f.H * k);
  const itens = itensLegenda(true); const lh = Math.round(24 * g); const legH = Math.round(60 * g) + lh * itens.length + Math.round(30 * g);
  const c = document.createElement('canvas'); c.width = W; c.height = Hd + 40 + legH; const x = c.getContext('2d');
  // imagem a partir de x = ml (espaço para os nomes dos pavimentos) e y = 20
  const s = k / f.px; const v = { s, cu: f.u0 + (W / 2 - ml) / s, cz: f.z1 - (Hd / 2) / s };
  const sel = S.sel; S.sel = null; FS = g; try { desenhar(x, W, Hd + 40, 1, v, false); } finally { FS = 1; S.sel = sel; }
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.globalCompositeOperation = 'source-over';
  let y = Hd + 40 + Math.round(34 * g);
  x.fillStyle = '#14222e'; x.font = '700 ' + Math.round(22 * g) + 'px "Titillium Web",sans-serif'; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
  x.fillText((S.obra ? S.obra.nome + ' · ' : '') + f.nome + ' · ' + (S.modo === 'sit' ? 'situação geral' : camById(S.modo).nome) + ' em ' + fmtD(S.ref), 20, y);
  y += Math.round(30 * g); x.font = '500 ' + Math.round(15 * g) + 'px "Source Sans 3",sans-serif';
  itens.forEach(([cor, t, tipo], i) => { const cy = y + i * lh, q = Math.round(14 * g), y0 = cy - q + 2;
    if (tipo === 't') { x.strokeStyle = '#555'; x.setLineDash([3 * g, 2 * g]); x.strokeRect(20, y0, q, q); x.setLineDash([]); }
    else if (cor) { x.fillStyle = tipo ? hachura(x, cor) : cor; x.fillRect(20, y0, q, q); if (tipo) { x.strokeStyle = cor; x.strokeRect(20, y0, q, q); } }
    x.fillStyle = '#14222e'; x.fillText(t, 20 + q + 8, cy + 1); });
  x.fillStyle = '#5a6b78'; x.font = '400 ' + Math.round(13 * g) + 'px "Source Sans 3",sans-serif'; x.fillText('Gerado em ' + new Date().toLocaleString('pt-BR'), 20, c.height - Math.round(12 * g));
  const b = await new Promise(r => c.toBlob(r, 'image/png')); const u = URL.createObjectURL(b); const a = document.createElement('a'); a.href = u;
  a.download = (f.nome + '_' + S.ref).replace(/[^\wÀ-ú-]+/g, '_') + '.png'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
}
function exportarCsv() {
  const fn = id => (S.fach.find(f => f.id === id) || {}).nome || id;
  const Q = quebras(); const rows = [['Fachada', 'Camada', 'Material', 'Data aplicação', 'Cura (dias)', 'Liberação', 'Situação em ' + fmtD(S.ref), 'Área (m²)', 'Área desenhada (m²)', 'Equipe', 'Observação', 'Quebra de cura', 'Registrado por']];
  for (const a of S.apl.slice().sort((p, q) => (fn(p.fachada) + p.data).localeCompare(fn(q.fachada) + q.data))) { const c = camById(a.camada); if (!c) continue; const e = estado(a);
    const qb = Q.filter(q => q.B.id === a.id).map(q => 'sobre ' + q.cA.nome + ' de ' + fmtD(q.A.data) + (q.tipo === 'ordem' ? ' (antes dela)' : ' (' + q.falta + ' d antes)')).join('; ');
    rows.push([fn(a.fachada), c.nome, c.material || '', fmtD(a.data), curaApl(a), fmtD(e.lib), e.st === 'lib' ? 'Liberada' : e.st === 'cura' ? 'Em cura (faltam ' + e.faltam + ' d)' : 'Futura', f1(areaDe(a)), f1(a.areaBruta != null ? a.areaBruta : areaDe(a)), a.equipe || '', a.obs || '', qb, quem(a.por)]); }
  const csv = '﻿' + rows.map(r => r.map(v => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(';')).join('\r\n');
  const u = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); const l = document.createElement('a'); l.href = u; l.download = 'Fachadas_' + (S.obra ? S.obra.nome.replace(/[^\wÀ-ú]+/g, '_') + '_' : '') + S.ref + '.csv'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
}

/* ======================= ligações ======================= */
$('selF').onchange = () => { S.fid = $('selF').value; S.sel = null; const f = fachAtual(); if (f) carregarImg(f); fitted = null; fit(); CACHE.imas = null; renderSide(); req(); };
$('selM').onchange = () => { S.modo = $('selM').value; renderSide(); req(); };
const marcarCores = () => document.querySelectorAll('[data-cores]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cores === CORES)));
document.querySelectorAll('[data-cores]').forEach(b => b.onclick = () => { CORES = b.dataset.cores; try { localStorage.setItem('fach_cores', CORES); } catch (e) {} marcarCores(); renderSide(); req(); });
marcarCores();
$('dRef').value = S.ref; $('dRef').onchange = () => { S.ref = $('dRef').value || today(); if (!$('dRef').value) $('dRef').value = S.ref; mudou(); renderSide(); req(); };
$('bFit').onclick = fit;
$('bNiv').onclick = () => { S.niv = !S.niv; $('bNiv').setAttribute('aria-pressed', S.niv); CACHE.imas = null; req(); };
$('bNova').onclick = () => formAplicacao(null);
$('bCam').onclick = formCamadas; $('bGerar').onclick = formGerar; $('bImgF').onclick = formImagem; $('bFach').onclick = formFachadas;
$('bPng').onclick = exportarPng; $('bCsv').onclick = exportarCsv;
$('hQueb').onclick = () => { const q = quebras().find(x => x.B.data <= S.ref); if (q) irPara(q.B); $('avCard').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); };

// a página nova (novo/fachadas.js) usa estas partes para o relatório final; a clássica não usa
// a fachada inteira na cor das camadas, para o papel; devolve a tela como estava
function imagemPapel(f, ref) {
  const k = Math.min(2, 2200 / Math.max(f.W, f.H)), nv = f.niveis || [], mm = Math.max(f.H * k / 96, f.W * k / 150);   // pontos do desenho em 1 mm do papel
  const g = Math.max(1, Math.min(mm / 4, f.H * k / (17 * (nv.length || 1)))), ml = Math.round((Math.max(0, ...nv.map(n => n.nome.length)) * 6.4 + 14) * g), W = Math.round(f.W * k) + ml + 20, H = Math.round(f.H * k) + 40;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), s = k / f.px, a = [S.fid, S.sel, S.modo, S.ref, S.niv, CORES];
  S.fid = f.id; S.sel = null; S.modo = 'sit'; S.ref = ref; S.niv = true; CORES = 'camada'; FS = g; PAPEL = true; mudou();
  try { desenhar(x, W, H, 1, { s, cu: f.u0 + (W / 2 - ml) / s, cz: f.z1 - (H / 2 - 20) / s }, false); } finally { FS = 1; PAPEL = false; [S.fid, S.sel, S.modo, S.ref, S.niv, CORES] = a; mudou(); req(); }
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  return c.toDataURL('image/jpeg', .9);
}
window.Mapa = { imagemPapel, reenquadrar, mudou, depoisDados, corCam, curaDe, S, IMG, esc, toast, openSheet, closeSheet, camsOrd, camById, areaDe, areaUniao, quebras, visiveis, estado, libera, curaApl, desenhar, carregarImg, irPara, quem, fmtD, fachAtual, gravar, aplById };

(async function boot() {
  setLoading(true, 'Abrindo o painel', 'Conectando aos dados…', 0.05);
  NV = await (window.NUVEM_PRONTA || Promise.resolve(null));
  if (!NV) { setLoading(false); openSheet('Somente online', '<p style="margin-top:0">O Mapa de Fachadas funciona com o banco online. Confira o config.js.</p>', '<a class="btn" href="index.html">Início</a>'); return; }
  try { S.obra = await NV.obras.obter(NV.obraId); } catch (e) { S.obra = undefined; }
  if (!S.obra) { setLoading(false); openSheet(S.obra === null ? 'Obra não encontrada' : 'Não foi possível abrir a obra', '<p style="margin-top:0">Volte para a lista e escolha a obra de novo.</p>', '<button class="btn ghost" onclick="location.reload()">Recarregar</button><a class="btn" href="index.html?ferramenta=fachada">Ver as obras</a>'); return; }
  document.title = S.obra.nome + ' · Mapa de Fachadas'; $('obraNome').textContent = S.obra.nome;
  S.ro = NV.papel === 'leitor';
  setLoading(true, 'Abrindo o painel', 'Lendo fachadas e aplicações…', 0.4);
  await Promise.all([
    ouvir('config', docs => { const d = docs.find(x => x && Array.isArray(x.fachadas)); S.fach = d ? d.fachadas : []; S.cfgAt = d ? d.atualizado : null; for (const k of [...IMG.keys()]) if (!S.fach.some(f => f.id === k)) IMG.delete(k); }),
    ouvir('camadas', docs => { S.cam = docs.filter(d => d && d.id); }),
    ouvir('aplicacoes', docs => { S.apl = docs.filter(d => d && d.id && Array.isArray(d.pts) && d.pts.length >= 3); })
  ]);
  { const q = new URLSearchParams(location.search).get('fachada'); if (q && S.fach.some(f => f.id === q)) S.fid = q; }
  setLoading(false); travar(); aplicarRO(); resize(); depoisDados();
  // as outras fachadas já vêm em seguida (para as áreas sem aberturas e o andamento)
  for (const f of S.fach) carregarImg(f);
})();
})();
