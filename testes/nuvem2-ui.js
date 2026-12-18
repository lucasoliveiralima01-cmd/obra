/* Teste da ligação do As-built 2 com o banco (Playwright), sem Supabase: um banco falso, na memória deste processo,
   faz o papel do nuvem.js. Dois aparelhos (Engenharia e Campo) usam a mesma obra:
   a Engenharia carrega a planta, o Campo recebe a planta, mede, e a medição chega na Engenharia.
   Rodar: testes/montar-teste.sh && node testes/nuvem2-ui.js */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const SITE = path.join(__dirname, 'site');
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const falha = m => { console.error('FALHOU:', m); process.exitCode = 1; };
const srv = http.createServer((q, r) => { const f = path.join(SITE, decodeURIComponent(q.url.split('?')[0]));
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': tipos[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });

// banco falso: registros (coleção/id -> dados) e arquivos (id -> bytes)
const REG = new Map(), ARQ = new Map(); let nArq = 0;
const banco = (op, a, b) => {
  if (op === 'get') return REG.has(a) ? REG.get(a) : null;
  if (op === 'set') { REG.set(a, JSON.parse(JSON.stringify(b))); return null; }
  if (op === 'list') return [...REG].filter(([k]) => k.startsWith(a + '/')).map(([k, v]) => [k.slice(a.length + 1), v]);
  if (op === 'up') { const id = 'asbuilt/teste/' + (++nArq); ARQ.set(id, b); return id; }
  if (op === 'del') { ARQ.delete(a); return null; }
  if (op === 'blob') return ARQ.get(a);
};
// o que o nuvem.js entrega à página (window.NUVEM_PRONTA), com o perfil de cada aparelho
const falso = (perfil, papel) => `(() => {
  const c = (...a) => window.__banco(...a), docs = l => ({ docs: l.map(([id, d]) => ({ id, data: () => d })) });
  const N = { obraId: 'teste', perfil: '${perfil}', papel: '${papel}', usuario: { email: '${perfil}@teste' },
    db: { doc: p => ({ get: async () => { const d = await c('get', p); return { exists: d != null, data: () => d }; }, set: o => c('set', p, o) }),
          collection: k => ({ get: async () => docs(await c('list', k)), onSnapshot(cb) { const f = async () => { try { cb(docs(await c('list', k))); } catch (e) {} }; f(); setInterval(f, 400); } }) },
    assets: { upload: async f => ({ id: await c('up', null, Array.from(new Uint8Array(await f.arrayBuffer()))) }), delete: id => c('del', id) },
    blobUrl: async id => URL.createObjectURL(new Blob([new Uint8Array(await c('blob', id))])) };
  Object.defineProperty(window, 'NUVEM_PRONTA', { get: () => Promise.resolve(N), set() {} });
})();`;

srv.listen(0, async () => {
  const url = 'http://localhost:' + srv.address().port + '/asbuilt2.html?obra=teste', nav = await chromium.launch(), erros = [];
  const aparelho = async (perfil, papel) => { const ctx = await nav.newContext({ viewport: { width: 1280, height: 860 } }); await ctx.exposeFunction('__banco', banco); await ctx.addInitScript(falso(perfil, papel));
    const p = await ctx.newPage(); p.on('pageerror', e => erros.push(perfil + ': ' + e.message)); p.on('dialog', d => d.accept()); return p; };
  const espera = async (cond, msg, ms = 10000) => { const t = Date.now(); while (!(await cond())) { if (Date.now() - t > ms) return falha(msg); await new Promise(r => setTimeout(r, 200)); } return true; };
  try {
    // Engenharia: carrega a planta; ela sobe como arquivo e o endereço fica em ab2/tipoA
    const eng = await aparelho('engenharia', 'editor'); await eng.goto(url);
    await eng.setInputFiles('#fDxf', path.join(SITE, 'exemplos', 'exemplo-arq.dxf')); await eng.waitForSelector('[data-fin]');
    if (await espera(() => REG.has('ab2/tipoA'), 'a planta não subiu para o banco')) console.log('planta no banco:', REG.get('ab2/tipoA').asset, (ARQ.get(REG.get('ab2/tipoA').asset).length / 1024).toFixed(0) + ' kB (gzip)');
    const dbEng = await eng.evaluate(() => indexedDB.databases().then(l => l.map(d => d.name)));
    if (!dbEng.includes('asbuilt2:teste')) falha('a cópia deste aparelho não ficou separada por obra: ' + dbEng.join());
    // Campo: recebe a planta do banco; não vê Base nem Modelo; abre nas Medições e mede uma cota
    const cam = await aparelho('campo', 'editor'); await cam.goto(url);
    await cam.waitForSelector('#cVal', { timeout: 15000 });
    if (await cam.isVisible('[data-aba=base]') || await cam.isVisible('[data-aba=modelo]')) falha('o Campo vê a Base ou o Modelo');
    const apto = await cam.inputValue('#cApt'); await cam.fill('#cVal', '247'); await cam.press('#cVal', 'Enter');
    if (await espera(() => Object.values((REG.get('ab2u/' + apto) || {}).medidas || {}).includes(247), 'a medição do Campo não subiu')) console.log('medição do apto', apto, 'no banco:', JSON.stringify(REG.get('ab2u/' + apto).medidas));
    // a medição chega na Engenharia (sem recarregar)
    await eng.getByRole('button', { name: 'Medições' }).click(); await eng.waitForSelector('#cVal');
    await espera(() => eng.textContent('.prog').then(t => /^1 de/.test(t.trim())), 'a medição do Campo não apareceu na Engenharia: ' + await eng.textContent('.prog'));
    // a Engenharia troca o modelo (logo/textos) e o Campo recebe
    REG.delete('ab2/modelo'); await eng.getByRole('button', { name: 'Modelo', exact: true }).click(); const campo = eng.locator('#corpo input[data-m]').first(); await campo.fill('Construtora Teste'); await campo.dispatchEvent('change');
    await espera(() => REG.has('ab2/modelo'), 'o modelo não subiu para o banco');
    // engrenagem: a Engenharia não tem exportar/importar (tudo já fica no banco); o Campo não tem itens da base
    const menu = async p => { await p.click('#bMais'); const r = await p.$$eval('.mo-menu button, [role=menu] button', b => b.map(x => x.textContent.trim())); await p.keyboard.press('Escape'); return r; };
    const mEng = await menu(eng), mCam = await menu(cam); console.log('engrenagem da Engenharia:', mEng.join(' | '));
    if (mEng.some(t => /arquivo|Refazer o contorno/.test(t)) || !mEng.includes('Trocar a planta (DXF)…')) falha('itens da engrenagem da Engenharia: ' + mEng.join(' | '));
    if (mCam.some(t => /planta|final/i.test(t))) falha('o Campo vê itens da base: ' + mCam.join(' | '));
    if (!/salvo no banco/.test(await eng.textContent('#sinc'))) falha('o aviso de salvo no banco não apareceu: ' + await eng.textContent('#sinc'));
    // trocar a planta (revisão): contornos, desenhos e cotas ficam; a medição do Campo continua na mesma cota
    const zlib = require('zlib'), tipoBanco = () => JSON.parse(zlib.gunzipSync(Buffer.from(ARQ.get(REG.get('ab2/tipoA').asset))));
    const antesT = tipoBanco(), asset0 = REG.get('ab2/tipoA').asset;
    await eng.click('#bMais'); const [fc] = await Promise.all([eng.waitForEvent('filechooser'), eng.getByRole('button', { name: 'Trocar a planta (DXF)…' }).click()]);
    await fc.setFiles(path.join(SITE, 'exemplos', 'exemplo-arq.dxf'));
    await espera(() => REG.get('ab2/tipoA').asset !== asset0, 'a planta trocada não subiu');
    const depoisT = tipoBanco(), ids = t => t.finais.map(f => (f.cotas || []).map(c => c.id).join(',')).join('/');
    const des = t => t.finais.map(f => f.desenho ? f.desenho.linhas.length : 0).join('/');
    if (ids(depoisT) !== ids(antesT) || des(depoisT) !== des(antesT)) falha('trocar a planta perdeu cotas ou desenhos: ' + ids(antesT) + ' → ' + ids(depoisT) + ' | ' + des(antesT) + ' → ' + des(depoisT));
    else console.log('trocar a planta: cotas e desenhos mantidos');
    // sem rede: a medição fica guardada e sobe depois
    await cam.context().setOffline(true); await cam.evaluate(() => { window.__banco0 = window.__banco; window.__banco = () => Promise.reject(new TypeError('Failed to fetch')); });
    await cam.click('#cIgual'); await cam.waitForTimeout(1800);
    const antes = Object.keys(REG.get('ab2u/' + apto).medidas).length;
    await cam.evaluate(() => { window.__banco = window.__banco0; }); await cam.context().setOffline(false); await cam.evaluate(() => dispatchEvent(new Event('online')));
    await espera(() => Object.keys(REG.get('ab2u/' + apto).medidas).length === antes + 1, 'a medição feita sem rede não subiu quando a rede voltou');
    console.log('sem rede:', antes, '→', Object.keys(REG.get('ab2u/' + apto).medidas).length, 'medidas no banco');
    // duas pessoas no mesmo apartamento: outra pessoa grava no meio da medição; as medições das duas ficam
    const atualU = REG.get('ab2u/' + apto); await cam.fill('#cVal', '251'); await cam.press('#cVal', 'Enter');
    REG.set('ab2u/' + apto, Object.assign({}, atualU, { medidas: Object.assign({}, atualU.medidas, { outraCota: 199 }), em: '2999-01-01T00:00:00Z', por: 'outro@teste' }));
    await espera(() => { const m = REG.get('ab2u/' + apto).medidas; return m.outraCota === 199 && Object.values(m).includes(251); }, 'a medição de duas pessoas não foi juntada: ' + JSON.stringify(REG.get('ab2u/' + apto).medidas));
    if (!/juntadas/.test(await cam.textContent('#toast'))) falha('sem aviso de medições juntadas');
    else console.log('duas pessoas no apto', apto + ':', JSON.stringify(REG.get('ab2u/' + apto).medidas));
    if (erros.length) falha('erros na página: ' + erros.join(' | '));
  } catch (e) { falha(e.stack || e.message); }
  await nav.close(); srv.close(); console.log(process.exitCode ? 'Teste com falhas.' : 'Ligação com o banco OK.');
});
