/* Teste da ligação do As-built 2 com o banco (Playwright), sem Supabase: um banco falso, na memória deste processo,
   faz o papel do nuvem.js. Duas pessoas da Engenharia (ana e bia) usam a mesma obra, cada uma no seu aparelho:
   a ana carrega a planta, a bia recebe, mede, e a medição chega na ana; depois as duas mexem ao mesmo tempo.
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
// o jsonb do Postgres devolve as chaves noutra ordem (as mais curtas primeiro)
const jsonb = o => Array.isArray(o) ? o.map(jsonb) : o && typeof o === 'object' ? Object.fromEntries(Object.keys(o).filter(k => o[k] !== undefined).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map(k => [k, jsonb(o[k])])) : o;
let intruso = null;   // outra pessoa gravando no instante de uma gravação
const banco = (op, a, b, base) => {
  if (op === 'get') return REG.has(a) ? REG.get(a) : null;
  // como no nuvem.js: com base, só grava se ninguém gravou depois (null = só se ainda não existe)
  if (op === 'set') { if (intruso) intruso(a, b); const at = REG.get(a); if (base !== undefined && (base === null ? at : !at || at.atualizado !== base)) return { conflito: at || null }; REG.set(a, jsonb(b)); return null; }
  if (op === 'list') return [...REG].filter(([k]) => k.startsWith(a + '/')).map(([k, v]) => [k.slice(a.length + 1), v]);
  if (op === 'up') { const id = 'asbuilt/teste/' + (++nArq); ARQ.set(id, b); return id; }
  if (op === 'del') { ARQ.delete(a); return null; }
  if (op === 'blob') return ARQ.get(a);
};
// o que o nuvem.js entrega à página (window.NUVEM_PRONTA), com o perfil de cada aparelho
const falso = (nome, papel) => `(() => {
  const c = (...a) => window.__fora ? Promise.reject(new Error('Failed to fetch')) : window.__banco(...a), docs = l => ({ docs: l.map(([id, d]) => ({ id, data: () => d })) });
  const N = { obraId: 'teste', papel: '${papel}', usuario: { email: '${nome}@teste' }, pessoas: { nome: e => String(e).split('@')[0] },
    db: { doc: p => ({ get: async () => { const d = await c('get', p); return { exists: d != null, data: () => d == null ? undefined : d }; },
            set: async (o, opt) => { const r = await c('set', p, o, opt ? opt.base : undefined); if (r) throw Object.assign(new Error('conflito'), { code: 'conflito', atual: r.conflito }); } }),
          collection: k => ({ get: async () => docs(await c('list', k)), onSnapshot(cb) { const f = async () => { try { cb(docs(await c('list', k))); } catch (e) {} }; f(); setInterval(f, 400); } }) },
    assets: { upload: async f => ({ id: await c('up', null, Array.from(new Uint8Array(await f.arrayBuffer()))) }), delete: id => c('del', id) },
    blobUrl: async id => URL.createObjectURL(new Blob([new Uint8Array(await c('blob', id))])) };
  Object.defineProperty(window, 'NUVEM_PRONTA', { get: () => Promise.resolve(N), set() {} });
})();`;

srv.listen(0, async () => {
  const url = 'http://localhost:' + srv.address().port + '/asbuilt2.html?obra=teste', nav = await chromium.launch(), erros = [];
  const aparelho = async (nome, papel) => { const ctx = await nav.newContext({ viewport: { width: 1280, height: 860 } }); await ctx.exposeFunction('__banco', banco); await ctx.addInitScript(falso(nome, papel));
    const p = await ctx.newPage(); p.on('pageerror', e => erros.push(nome + ': ' + e.message)); p.on('dialog', d => d.accept()); return p; };
  const espera = async (cond, msg, ms = 10000) => { const t = Date.now(); while (!(await cond())) { if (Date.now() - t > ms) return falha(msg); await new Promise(r => setTimeout(r, 200)); } return true; };
  try {
    // ana: carrega a planta; ela sobe como arquivo e o endereço fica em ab2/tipoA
    const ana = await aparelho('ana', 'editor'); await ana.goto(url);
    await ana.setInputFiles('#fDxf', path.join(SITE, 'exemplos', 'exemplo-arq.dxf')); await ana.waitForSelector('[data-fin]');
    if (await espera(() => REG.has('ab2/tipoA'), 'a planta não subiu para o banco')) console.log('planta no banco:', REG.get('ab2/tipoA').asset, (ARQ.get(REG.get('ab2/tipoA').asset).length / 1024).toFixed(0) + ' kB (gzip)');
    const dbAna = await ana.evaluate(() => indexedDB.databases().then(l => l.map(d => d.name)));
    if (!dbAna.includes('asbuilt3:teste')) falha('a cópia deste aparelho não ficou separada por obra: ' + dbAna.join());
    // Consulta: recebe a planta, não vê Base nem Modelo e não grava nada
    const con = await aparelho('consulta', 'leitor'); await con.goto(url); await con.waitForSelector('#cVal', { timeout: 15000 });
    if (await con.isVisible('[data-aba=base]') || await con.isVisible('[data-aba=modelo]')) falha('a Consulta vê a Base ou o Modelo'); await con.context().close();
    // bia: recebe a planta do banco e mede uma cota
    const bia = await aparelho('bia', 'editor'); await bia.goto(url); await bia.waitForSelector('[data-fin]', { timeout: 15000 });
    const medicoes = async p => { await p.getByRole('button', { name: 'Medições' }).click(); await p.waitForSelector('#cVal'); };
    await medicoes(bia); const apto = await bia.inputValue('#cApt'), noBanco = () => REG.get('ab2u/' + apto) || {}, medir = async (p, v) => { await p.fill('#cVal', String(v)); await p.press('#cVal', 'Enter'); };
    await medir(bia, 247);
    if (await espera(() => Object.values(noBanco().medidas || {}).includes(247), 'a medição da bia não subiu')) console.log('medição do apto', apto, 'no banco:', JSON.stringify(noBanco().medidas));
    // a medição chega na ana (sem recarregar)
    await medicoes(ana); await espera(() => ana.textContent('.prog').then(t => /^1 de/.test(t.trim())), 'a medição da bia não apareceu na ana: ' + await ana.textContent('.prog'));
    // a ana corrige a medida da bia: a cópia da bia não desfaz a correção, e as duas telas ficam iguais
    const id1 = Object.keys(noBanco().medidas)[0]; await ana.click('.clst summary'); await ana.click(`[data-ct="${id1}"]`); await medir(ana, 251);
    await espera(() => noBanco().medidas[id1] === 251, 'a correção da ana não subiu'); await medir(bia, 199);
    await espera(() => Object.values(noBanco().medidas).includes(199), 'a segunda medida da bia não subiu');
    if (noBanco().medidas[id1] !== 251 || noBanco().reg['m|' + id1][1] !== 'ana@teste') falha('a correção da ana foi desfeita: ' + JSON.stringify(noBanco())); else console.log('correção mantida, com quem mediu:', noBanco().reg['m|' + id1].join(' '));
    // as duas editam a Base ao mesmo tempo: finais diferentes se somam; no mesmo final, a que ficou de fora vai para as versões anteriores
    const zlib = require('zlib'), tipoBanco = () => JSON.parse(zlib.gunzipSync(Buffer.from(ARQ.get(REG.get('ab2/tipoA').asset)))), rot = f => (tipoBanco().finais.find(g => g.final === f).rotulo || {}).x;
    const titulo = async (p, f, vezes) => { await p.click('[data-aba=base]'); await p.click(`[data-fin="${f}"]`); if (!await p.isVisible('[data-ferr=titulo]')) await p.click('[data-pasta=mais]'); await p.click('[data-ferr=titulo]'); let r; await espera(async () => r = await p.locator('#cv').boundingBox(), 'a planta não apareceu na Base'); await p.mouse.click(r.x + r.width * (0.4 + 0.05 * vezes), r.y + r.height / 2); };   // muda o lugar do título: é de cada final
    await titulo(ana, '01', 1); await titulo(bia, '02', 2);
    if (await espera(() => rot('01') != null && rot('02') != null, 'as edições das duas em finais diferentes não se somaram: ' + rot('01') + ' ' + rot('02'))) console.log('Base: edições das duas no banco');
    await titulo(bia, '01', 3); await titulo(ana, '01', 2);
    const avisos = async () => (await ana.textContent('#toast')) + (await bia.textContent('#toast'));
    if (await espera(async () => /também mudou o final 01/.test(await avisos()), 'sem aviso de que as duas mudaram o mesmo final')) { const v = REG.get('ab2/tipoA').versoes || []; if (!v.length || !ARQ.has(v[0].asset)) falha('a versão que ficou de fora não foi guardada'); else console.log('mesmo final: avisa e guarda a outra versão (' + v.length + ')'); }
    // a ana troca o modelo (logo/textos) e ele sobe
    REG.delete('ab2/modelo'); await ana.getByRole('button', { name: 'Modelo', exact: true }).click(); const campo = ana.locator('#corpo input[data-m]').first(); await campo.fill('Construtora Teste'); await campo.dispatchEvent('change');
    await espera(() => REG.has('ab2/modelo'), 'o modelo não subiu para o banco');
    // digitar com uma pausa no meio (o campo sobe e volta do banco): o resto do texto não se perde
    await ana.click('#m_endereco'); await ana.keyboard.type('Rua Um'); await espera(() => REG.get('ab2/modelo').endereco === 'Rua Um', 'o endereço não subiu'); await ana.waitForTimeout(900);
    await ana.keyboard.type(', 10'); await espera(() => REG.get('ab2/modelo').endereco === 'Rua Um, 10', 'o texto digitado depois da pausa se perdeu: ' + JSON.stringify(REG.get('ab2/modelo')));
    // aparelho lento para gravar: o que é digitado enquanto o salvamento anterior termina não some
    await ana.evaluate(() => { const put = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (v, k) { const r = put.call(this, v, k); if (k === 'modelo' && !window.__rapido) { const fim = performance.now() + 2500, gira = () => { if (performance.now() < fim) this.get('nada').onsuccess = gira; }; gira(); } return r; }; });
    await ana.fill('#m_endereco', 'Rua Um, 1'); await ana.waitForTimeout(3000); await ana.fill('#m_registro', 'CREA 1'); await espera(() => REG.get('ab2/modelo').registro === 'CREA 1', 'o digitado durante o salvamento se perdeu', 9000);
    await ana.evaluate(() => { window.__rapido = true; }); await ana.fill('#m_endereco', 'Rua Um, 10'); await espera(() => REG.get('ab2/modelo').endereco === 'Rua Um, 10', 'o endereço não voltou');
    // a bia, sem internet, mexe em outro campo com uma cópia antiga: o que a ana escreveu nesse meio-tempo fica
    await bia.click('[data-aba=modelo]'); await bia.evaluate(() => { window.__fora = true; }); await bia.fill('#m_revisao', 'R01'); await ana.fill('#m_registro', 'CREA 123'); await espera(() => REG.get('ab2/modelo').registro === 'CREA 123', 'o registro não subiu');
    await bia.evaluate(() => { window.__fora = false; dispatchEvent(new Event('online')); });
    await espera(() => { const m = REG.get('ab2/modelo'); return m.revisao === 'R01' && m.registro === 'CREA 123' && m.endereco === 'Rua Um, 10'; }, 'um campo do modelo apagou o do outro: ' + JSON.stringify(REG.get('ab2/modelo')));
    // engrenagem: sem exportar/importar (tudo já fica no banco); com as versões anteriores da planta
    await ana.click('#bMais'); const menu = await ana.$$eval('.mo-menu button, [role=menu] button', b => b.map(x => x.textContent.trim())); console.log('engrenagem:', menu.join(' | '));
    if (menu.some(t => /arquivo|Refazer o contorno/.test(t)) || !menu.includes('Trocar a planta (DXF)…') || !menu.includes('Versões anteriores da planta…')) falha('itens da engrenagem: ' + menu.join(' | '));
    await espera(() => ana.textContent('#sinc').then(t => /salvo/.test(t)), 'o aviso de salvo no banco não apareceu');
    // voltar a uma versão anterior: a de agora também fica guardada
    const assetV = REG.get('ab2/tipoA').asset, vAnt = REG.get('ab2/tipoA').versoes[0], rAnt = JSON.parse(zlib.gunzipSync(Buffer.from(ARQ.get(vAnt.asset)))).finais[0].rotulo.x;
    await ana.getByRole('button', { name: 'Versões anteriores da planta…' }).click(); await ana.click('.dlg button[value="0"]');
    if (await espera(() => rot('01') === rAnt && REG.get('ab2/tipoA').versoes.some(v => v.asset === assetV), 'voltar à versão anterior não funcionou')) console.log('versão anterior de volta; a de antes ficou guardada');
    // trocar a planta (revisão): contornos, desenhos e cotas ficam; as medições continuam nas mesmas cotas
    const antesT = tipoBanco(), asset0 = REG.get('ab2/tipoA').asset;
    await ana.click('#bMais'); const [fc] = await Promise.all([ana.waitForEvent('filechooser'), ana.getByRole('button', { name: 'Trocar a planta (DXF)…' }).click()]);
    await fc.setFiles(path.join(SITE, 'exemplos', 'exemplo-arq.dxf'));
    await espera(() => REG.get('ab2/tipoA').asset !== asset0, 'a planta trocada não subiu');
    const depoisT = tipoBanco(), ids = t => t.finais.map(f => (f.cotas || []).map(c => c.id).join(',')).join('/');
    const des = t => t.finais.map(f => f.desenho ? f.desenho.linhas.length : 0).join('/');
    if (ids(depoisT) !== ids(antesT) || des(depoisT) !== des(antesT)) falha('trocar a planta perdeu cotas ou desenhos: ' + ids(antesT) + ' → ' + ids(depoisT) + ' | ' + des(antesT) + ' → ' + des(depoisT));
    else console.log('trocar a planta: cotas e desenhos mantidos');
    // sem rede: a medição fica guardada e sobe depois
    await medicoes(bia); const antes = Object.keys(noBanco().medidas).length;
    await bia.context().setOffline(true); await bia.evaluate(() => { window.__banco0 = window.__banco; window.__banco = () => Promise.reject(new TypeError('Failed to fetch')); });
    await bia.click('#cIgual'); await bia.waitForTimeout(1800);
    if (Object.keys(noBanco().medidas).length !== antes || !/sem internet/.test(await bia.textContent('#sinc'))) falha('sem rede: ' + await bia.textContent('#sinc'));
    await bia.evaluate(() => { window.__banco = window.__banco0; }); await bia.context().setOffline(false); await bia.evaluate(() => dispatchEvent(new Event('online')));
    await espera(() => Object.keys(noBanco().medidas).length === antes + 1, 'a medição feita sem rede não subiu quando a rede voltou');
    console.log('sem rede:', antes, '→', Object.keys(noBanco().medidas).length, 'medidas no banco');
    // outra pessoa grava no instante entre a leitura e a gravação: o banco recusa, junta e tenta de novo; as medidas das duas ficam
    intruso = (k, novo) => { if (k !== 'ab2u/' + apto || novo.por !== 'bia@teste' || !Object.values(novo.medidas).includes(252)) return; intruso = null;
      const n = JSON.parse(JSON.stringify(REG.get(k))); n.medidas.outraCota = 199; n.reg['m|outraCota'] = [new Date().toISOString(), 'caio@teste']; n.por = 'caio@teste'; n.atualizado = 'agora'; REG.set(k, n); };
    await medir(bia, 252); await espera(() => { const m = REG.get('ab2u/' + apto).medidas; return m.outraCota === 199 && Object.values(m).includes(252); }, 'a medição de duas pessoas no mesmo instante não foi juntada: ' + JSON.stringify(REG.get('ab2u/' + apto).medidas));
    if (!/juntadas/.test(await bia.textContent('#toast'))) falha('sem aviso de medições juntadas'); else console.log('duas pessoas no mesmo instante:', JSON.stringify(noBanco().medidas));
    if (erros.length) falha('erros na página: ' + erros.join(' | '));
  } catch (e) { falha(e.stack || e.message); }
  await nav.close(); srv.close(); console.log(process.exitCode ? 'Teste com falhas.' : 'Ligação com o banco OK.');
});
