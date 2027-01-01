/* =====================================================================
   Abertura rápida e funcionamento sem sinal.
   - Páginas, scripts, ícones e bibliotecas: abre na hora com a cópia guardada no
     aparelho e, ao mesmo tempo, confere a versão publicada para a próxima abertura.
     Se o conteúdo publicado mudou, baixa tudo de novo e só troca a cópia quando tudo chegou
     (com sinal ruim fica a versão anterior inteira, nunca metade de cada uma);
     aí avisa a página, que se atualiza sozinha (app.js).
   - Sem cópia guardada (primeira vez): vai à internet normalmente.
   Os dados (Supabase) não passam por aqui.
   ===================================================================== */
// Só troque o número se mudar a lista BASICO (o que é guardado já na instalação).
const CACHE = 'obra-v38';
const BASICO = ['./', 'index.html', 'pendencias.html', 'personalizacoes.html', 'ceramicas.html', 'almoxarifado.html', 'planejamento.html', 'conferencia.html', 'risco.html', 'concretagem.html', 'fachadas.html',
  'estilo.css', 'listas-comum.js', 'plan-pdf.js', 'fvq-voz.js', 'fvq-modelos.js', 'relatorio-pdf.js', 'ifc-leitor.js', 'asbuilt2.html', 'dxf-leitor.js', 'ab2-base.js', 'ab2-prancha.js', 'ab2-editor.js', 'ab2-cotas.js', 'ab2-disc.js', 'ab2-campo.js', 'ab2-painel.js', 'asbuilt-extrator.js', 'asbuilt-prancha.js', 'foto-geo.js', 'nuvem.js', 'config.js', 'app.js', 'manifest.webmanifest', 'icone-192.png', 'icones/aviso.png',
  'icones/principal.svg', 'icones/pendencias.svg', 'icones/risco.svg', 'icones/concretagem.svg', 'icones/fachadas.svg', 'icones/personalizacoes.svg', 'icones/ceramicas.svg', 'icones/almoxarifado.svg', 'icones/planejamento.svg', 'icones/conferencia.svg', 'icones/asbuilt.svg',
  // motores usados pelas duas versões e as páginas da versão nova (o que ainda não existir fica de fora sozinho)
  'versao.js', 'pendencias-fila.js', 'pendencias-motor.js', 'personalizacoes-motor.js', 'listas-motor.js', 'almoxarifado-motor.js', 'ceramicas-motor.js', 'planejamento-motor.js', 'risco-motor.js', 'concretagem-dados.js', 'concretagem-motor.js', 'fachadas-motor.js', 'material-contas.js', 'plan-semana.js', 'apartamento.html', 'andar.html',
  'novo/mapas.js', 'novo/mapas.css', 'novo/papel-mapas.css', 'novo/risco.html', 'novo/risco.js', 'novo/risco-placa.js', 'novo/risco-editor.js', 'novo/concretagem.html', 'novo/concretagem.js', 'novo/concretagem-fim.js', 'novo/fachadas.html', 'novo/fachadas.js',
  'novo/sistema.css', 'novo/formas.css', 'novo/icones.svg', 'novo/casca.js', 'novo/marcas.js', 'novo/index.html', 'novo/apartamento.html', 'novo/andar.html', 'novo/pendencias.html', 'novo/pendencias.js', 'novo/painel.html', 'novo/painel.js', 'novo/personalizacoes.html', 'novo/personalizacoes.js', 'novo/listas.html',
  'novo/inicio.js', 'novo/ficha.js', 'novo/ficha.css', 'novo/almoxarifado.html', 'novo/almoxarifado.js', 'novo/ceramicas.html', 'novo/planejamento.html', 'novo/planejamento.css', 'novo/planejamento.js', 'novo/material.js', 'novo/material.css', 'novo/admin.html', 'conferencia-motor.js', 'asbuilt2-motor.js', 'asbuilt2.css', 'novo/asbuilt2.html', 'novo/asbuilt2.js', 'novo/asbuilt2.css', 'novo/conferencia.html', 'novo/conferencia.js',
  'https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.118.0/dist/umd/supabase.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'];

// baixa todos por completo ou falha: devolve [[endereço, resposta]…]. Arquivo que não existe no site (404) fica de fora
// e não trava a atualização. Bibliotecas de fora têm versão fixa no endereço: serve a cópia que já está no aparelho.
const baixar = us => Promise.all(us.map(async u => {
  const fora = /^https:/.test(u) && !u.startsWith(self.location.origin), tem = fora && await caches.match(u); if (tem) return [u, tem];
  const r = await fetch(u, { cache: 'no-cache', credentials: 'same-origin' }); if (r.status === 404 || r.status === 410) return null;
  if (!r.ok) throw new Error(u + ': ' + r.status);
  return [u, new Response(await r.arrayBuffer(), { headers: r.headers })];   // até o último byte, antes de gravar qualquer um
})).then(l => l.filter(Boolean));
const gravarTodos = async (c, l) => { await Promise.all(l.map(([u, r]) => c.put(u, r))); };

// falhou no meio: a instalação é descartada, a versão anterior continua com a cópia dela e o navegador tenta de novo na próxima abertura
self.addEventListener('install', ev => {
  ev.waitUntil(baixar(BASICO).then(async l => gravarTodos(await caches.open(CACHE), l)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', ev => {
  ev.waitUntil(caches.keys().then(async ks => { const velhos = ks.filter(k => k !== CACHE && k !== 'obra-arquivos');   // 'obra-arquivos': cópias dos arquivos do banco (nuvem.js), ficam entre as versões do site
    await Promise.all(velhos.map(k => caches.delete(k))); await self.clients.claim(); if (velhos.length) await avisarNovidade(); }));
});

/* ---------------- avisos (Web Push) ---------------- */
self.addEventListener('push', ev => {
  let d = {}; try { d = ev.data ? ev.data.json() : {}; } catch (e) { d = { title: 'Pendências de obra', body: ev.data ? ev.data.text() : '' }; }
  ev.waitUntil(self.registration.showNotification(d.title || 'Pendências de obra', {
    body: d.body || '', icon: 'icone-192.png', badge: 'icones/aviso.png', tag: d.tag || undefined, renotify: !!d.tag,
    data: { ...d, url: d.url || './index.html' }, actions: d.lembrar ? [{ action: 'lembrar', title: 'Lembrar às 14h' }] : []
  }));
});
// "Lembrar às 14h": guarda o pedido no banco sem abrir o site; se não der, o aviso volta dizendo isso
async function lembrar(n) {
  try {
    const txt = await ((await caches.match(new URL('config.js', self.registration.scope).href)) || await fetch('config.js')).text().then(t => t.split('MAPA_CONFIG =').pop()), de = k => txt.match(new RegExp(k + ":\\s*['\"]([^'\"]+)"))[1];
    const s = await self.registration.pushManager.getSubscription();
    const r = await fetch(de('supabaseUrl') + '/rest/v1/rpc/push_lembrar', { method: 'POST', headers: { apikey: de('supabaseAnonKey'), 'content-type': 'application/json' }, body: JSON.stringify({ p_endpoint: s.endpoint, p_obra: n.data.lembrar }) });
    if (r.ok && await r.json() === true) return;
  } catch (e) {}
  return self.registration.showNotification(n.title, { body: n.body + '\nO lembrete das 14h não foi guardado. Toque para abrir.', icon: 'icone-192.png', badge: 'icones/aviso.png', tag: n.tag || undefined, data: { url: n.data.url } });
}
self.addEventListener('notificationclick', ev => {
  ev.notification.close();
  if (ev.action === 'lembrar') return ev.waitUntil(lembrar(ev.notification));
  const url = new URL((ev.notification.data && ev.notification.data.url) || './index.html', self.registration.scope).href;
  ev.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    // a página já aberta serve, na versão (clássica ou nova) em que estiver
    const pag = x => x.split(/[?#]/)[0].replace('/novo/', '/');
    for (const c of cs) if (pag(c.url) === pag(url) && 'focus' in c) { c.navigate(c.url.includes('/novo/') ? url.replace(/([^/]*)$/, 'novo/$1') : url).catch(() => {}); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});

const guardar = u => /\.(html|js|css|png|svg|webmanifest|woff2?)(\?|$)/.test(u.pathname) || u.pathname.endsWith('/') ||
  /^(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|unpkg\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)$/.test(u.hostname);

// do próprio site, a cópia é guardada sem o "?obra=…" (a página é a mesma para todas as obras)
// página da nova que não existe ou não está no aparelho: abre a mesma na clássica, só desta vez (versao.js)
const classica = u => { const c = new URL(u); c.pathname = c.pathname.replace('/novo/', '/'); c.searchParams.set('versao', 'classica'); return Response.redirect(c.href, 302); };
const chave = u => u.origin === location.origin ? new Request(u.origin + u.pathname) : null;
// versão publicada mudou? (ETag/Last-Modified do GitHub Pages; sem eles, o tamanho)
const marca = r => r ? (r.headers.get('etag') || '') + '|' + (r.headers.get('last-modified') || '') + '|' + (r.headers.get('content-length') || '') : '';
// junta as mudanças de vários arquivos (página + scripts) num aviso só, depois de todos gravados
let espera = null;
function avisarNovidade() {
  if (espera) clearTimeout(espera.t); else { let ok; espera = { p: new Promise(r => ok = r) }; espera.ok = ok; }
  const e = espera;
  e.t = setTimeout(() => { espera = null; self.clients.matchAll({ type: 'window' }).then(cs => cs.forEach(c => c.postMessage({ tipo: 'versao-nova' }))).finally(e.ok); }, 1500);
  return e.p;
}
// mesmo conteúdo? (o cabeçalho pode mudar sem o arquivo mudar)
async function igual(a, b) {
  try {
    const [x, y] = await Promise.all([a.arrayBuffer(), b.clone().arrayBuffer()]);
    if (x.byteLength !== y.byteLength) return false;
    const p = new Uint8Array(x), q = new Uint8Array(y);
    for (let i = 0; i < p.length; i++) if (p[i] !== q[i]) return false;
    return true;
  } catch (e) { return true; }
}

// algum arquivo do site mudou: renova a cópia inteira de uma vez
let renovando = null;
const renovar = () => renovando || (renovando = (async () => {
  const reg = await self.registration.update().catch(() => null); if (!reg || self.registration.installing || self.registration.waiting) return;   // sem sinal, ou a versão nova traz outra lista: a instalação dela cuida
  const c = await caches.open(CACHE), ks = (await c.keys()).map(k => k.url).filter(u => u.startsWith(self.location.origin)), l = await baixar(ks), novos = [];
  for (const [u, r] of l) { const v = await c.match(u); if (!v || !await igual(v, r)) novos.push(u); }
  await gravarTodos(c, l); if (novos.some(u => /\.(html|js|css)$|\/$/.test(u))) await avisarNovidade();
})().finally(() => { renovando = null; }));

self.addEventListener('fetch', ev => {
  const r = ev.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (/supabase\.co$/.test(u.hostname)) return;          // dados e arquivos: direto, sem cópia
  if (!guardar(u)) return;
  const meu = u.origin === location.origin;
  const k = chave(u) || r;
  ev.respondWith(caches.open(CACHE).then(async c => {
    const velho = await c.match(k);
    const copia = meu && velho ? velho.clone() : null;   // para comparar o conteúdo depois (o original vai para a página)
    // do próprio site: confere a versão publicada (304 é rápido); bibliotecas: têm versão fixa no endereço
    let depois = Promise.resolve();
    const rede = (meu ? fetch(u.origin + u.pathname + u.search, { cache: 'no-cache', credentials: 'same-origin' }) : fetch(r)).then(res => {
      if (res && (res.ok || res.type === 'opaque')) {
        if (!copia) depois = c.put(k, res.clone()).catch(() => {});
        else if (marca(copia) !== marca(res)) { const nova = res.clone(); depois = igual(copia, res).then(ig => ig ? c.put(k, nova) : renovar()); }
      }
      return res;
    });
    if (velho) { ev.waitUntil(rede.then(() => depois).catch(() => {})); return velho; }
    if (meu && r.mode === 'navigate' && u.pathname.includes('/novo/')) return rede.then(res => res.status === 404 ? classica(u) : res, () => classica(u));
    return rede.catch(() => (r.mode === 'navigate' ? c.match(new Request(location.origin + new URL('pendencias.html', self.registration.scope).pathname)) : undefined).then(m => m || Response.error()));
  }));
});
