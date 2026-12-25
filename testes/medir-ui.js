/* Teste de medir na obra pelo celular (Playwright, toque emulado), com um banco falso na memória deste processo.
   A ana prepara a planta no computador; a bia mede no celular: fila, teclado próprio, conferência de 5 cm, metro no lugar de
   centímetro, igual ao projeto com desfazer, sem sinal, aplicativo fechado no meio, foto da parede e duas pessoas juntas.
   Rodar: testes/montar-teste.sh && node testes/medir-ui.js */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const SITE = path.join(__dirname, 'site'), tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const falha = m => { console.error('FALHOU:', m); process.exitCode = 1; };
const srv = http.createServer((q, r) => { const f = path.join(SITE, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': tipos[path.extname(f)] || 'application/octet-stream' }); r.end(e ? '' : d); }); });
const REG = new Map(), ARQ = new Map(), copia = o => JSON.parse(JSON.stringify(o)); let nArq = 0, rede = true, falhaFoto = 0;
const banco = (op, a, b, base) => { if (!rede) throw new Error('Failed to fetch');
  if (op === 'get') return REG.has(a) ? REG.get(a) : null;
  if (op === 'set') { if (/^ab2f/.test(a) && falhaFoto) { falhaFoto--; throw new Error('Failed to fetch'); } const at = REG.get(a); if (base !== undefined && (base === null ? at : !at || at.atualizado !== base)) return { conflito: at || null }; REG.set(a, copia(b)); return null; }
  if (op === 'list') return [...REG].filter(([k]) => k.startsWith(a + '/')).map(([k, v]) => [k.slice(a.length + 1), v]);
  if (op === 'up') { const id = 'asbuilt/teste/' + (++nArq); ARQ.set(id, b); return id; }
  if (op === 'del') return ARQ.delete(a), null; if (op === 'apaga') return REG.delete(a), null; if (op === 'blob') return ARQ.get(a); };
const falso = nome => `(() => { const c = (...a) => window.__banco(...a), docs = l => ({ docs: l.map(([id, d]) => ({ id, data: () => d })) });
  const N = { obraId: 'teste', papel: 'editor', usuario: { email: '${nome}@teste' }, pessoas: { nome: e => String(e).split('@')[0] },
    db: { doc: p => ({ get: async () => { const d = await c('get', p); return { exists: d != null, data: () => d == null ? undefined : d }; }, delete: () => c('apaga', p),
            set: async (o, opt) => { const r = await c('set', p, o, opt ? opt.base : undefined); if (r) throw Object.assign(new Error('conflito'), { code: 'conflito', atual: r.conflito }); } }),
          collection: k => ({ get: async () => docs(await c('list', k)), onSnapshot(cb) { const f = async () => { try { cb(docs(await c('list', k))); } catch (e) {} }; f(); setInterval(f, 400); } }) },
    assets: { upload: async f => ({ id: await c('up', null, Array.from(new Uint8Array(await f.arrayBuffer()))) }), delete: id => c('del', id) },
    blobUrl: async id => URL.createObjectURL(new Blob([new Uint8Array(await c('blob', id))])) };
  Object.defineProperty(window, 'NUVEM_PRONTA', { get: () => Promise.resolve(N), set() {} }); })();`;

srv.listen(0, async () => {
  const url = 'http://localhost:' + srv.address().port + '/asbuilt2.html?obra=teste', nav = await chromium.launch(), erros = [];
  const espera = async (cond, msg, ms = 10000) => { const t = Date.now(); while (!(await cond())) { if (Date.now() - t > ms) return falha(msg); await new Promise(r => setTimeout(r, 150)); } return true; };
  let resp = true, perg = '', respAna = true, pergAna = ''; const aparelho = async (nome, op) => { const ctx = await nav.newContext(op); await ctx.exposeFunction('__banco', banco); await ctx.addInitScript(falso(nome)); const p = await ctx.newPage();
    p.on('pageerror', e => erros.push(nome + ': ' + e.message)); p.on('dialog', d => { if (nome === 'ana') { pergAna = d.message(); return respAna ? d.accept() : d.dismiss(); } perg = d.message(); return resp ? d.accept() : d.dismiss(); }); return p; };
  try {
    const ana = await aparelho('ana', { viewport: { width: 1280, height: 860 } }); await ana.goto(url); await ana.setInputFiles('#fDxf', path.join(SITE, 'exemplos', 'exemplo-arq.dxf')); await ana.waitForSelector('[data-fin]'); await espera(() => REG.has('ab2/tipoA'), 'a planta não subiu');
    const cel = { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true }, bia = await aparelho('bia', cel); await bia.goto(url); await bia.waitForSelector('[data-fin]'); await bia.tap('[data-aba=campo]'); await bia.waitForSelector('.tc #cVal');
    const p = bia, dig = async t => { for (const c of t) await p.tap(`[data-t="${c}"]`); }, ok = async (t, sim = true) => { resp = sim; perg = ''; await dig(t); await p.tap('#cOk'); }, proj = async () => +(await p.textContent('.tc-proj b')), feitas = async () => +(await p.textContent('[data-cam=cotas] small')).split(' ')[0];
    const uni = () => REG.get('ab2u/101') || {}, titulo = () => p.textContent('.tc-item > div'), item = () => p.evaluate(() => JSON.parse(localStorage.getItem('ab2-medir:asbuilt2:teste')).item);
    // a tela cabe inteira, a planta fica à vista e todo toque tem 44 px
    const m = await p.evaluate(() => ({ planta: document.querySelector('#plano').getBoundingClientRect().height, ok: document.querySelector('#cOk').getBoundingClientRect().bottom, larg: document.documentElement.scrollWidth, peq: [...document.querySelectorAll('.tc button:not([hidden])')].filter(b => { const r = b.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).map(b => b.id || b.textContent) }));
    console.log('360x640:', JSON.stringify(m)); if (m.planta < 180 || m.ok > 640 || m.larg > 360 || m.peq.length) falha('tela de medir fora do tamanho');
    // OK grava e vai ao próximo; 5 cm ou mais pergunta (não: não grava e o próximo número começa de novo); metro vira cm
    const i1 = await item(), p1 = await proj(); await ok(String(p1 + 9), false); if (!/cm a mais que o projeto/.test(perg) || await feitas() || await item() !== i1) falha('5 cm de diferença: ' + perg);
    await ok(String(p1 - 2)); if (perg || await feitas() !== 1 || await item() === i1) falha('OK devia gravar e ir ao próximo: ' + perg); await espera(() => (uni().medidas || {})[i1] === p1 - 2, 'a medida não subiu');
    const p2 = await proj(), i2 = await item(); await ok((p2 / 100).toFixed(2).replace('.', ',')); if (!perg.includes('gravar ' + p2 + ' cm')) falha('metro no lugar de centímetro: ' + perg);
    // voltar e corrigir: mostra quem mediu; o primeiro número troca o gravado
    await p.tap('#cAnt'); await p.tap('#cAnt').catch(() => {}); if (await item() !== i1 || !/Medido por bia/.test(await p.textContent('#cDif'))) falha('voltar: ' + await p.textContent('#cDif')); await ok(String(p1 - 1)); await espera(() => uni().medidas[i1] === p1 - 1 && uni().medidas[i2] === p2, 'a correção não subiu'); console.log('medidas:', JSON.stringify(uni().medidas));
    // pular leva o digitado sem OK como anotação, sem gravar
    const i3 = await item(); await dig('88'); await p.tap('#tProx'); if (await item() === i3 || !/88 ficou anotado/.test(await p.textContent('#toast')) || await feitas() !== 2) falha('pular com número digitado'); await p.tap('#cAnt'); if (await p.inputValue('#cVal') !== '88') falha('o número anotado sumiu');
    // aplicativo fechado e aberto sem sinal: mesmo item, com o digitado; o que se mede fica no aparelho e aparece quanto
    rede = false; await p.reload(); await p.waitForSelector('.tc #cVal'); if (await item() !== i3 || await p.inputValue('#cVal') !== '88') falha('reabrir não voltou ao item com o digitado: ' + await p.inputValue('#cVal'));
    await dig('xx'); await p.tap('#cIgual'); if (await feitas() !== 3) falha('igual ao projeto'); await p.waitForTimeout(450); await espera(async () => /1 medida só aqui/.test(await p.textContent('#tEst')), 'não diz o que está só no aparelho: ' + await p.textContent('#tEst'));
    // foto sem sinal: reduzida, guardada no aparelho, junto do item
    const png = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 4000; c.height = 3000; const x = c.getContext('2d'); for (let i = 0; i < 4000; i++) { x.fillStyle = `hsl(${i * 37 % 360} 70% ${i % 90}%)`; x.fillRect(i * 53 % 4000, i * 97 % 3000, 200, 150); } return c.toDataURL('image/jpeg', .95).split(',')[1]; }), arq = { name: 'IMG_1.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(png, 'base64') };
    const i4 = await item(); { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.tap('#tFoto')]);
      // versão nova do site esperando: voltar da câmera não pode recarregar a tela (a foto se perderia)
      await p.evaluate(() => { window.marca = 1; navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { tipo: 'versao-nova' } })); document.dispatchEvent(new Event('visibilitychange')); }); await p.waitForTimeout(600); if (!await p.evaluate(() => window.marca).catch(() => 0)) falha('recarregou com a câmera aberta');
      await fc.setFiles(arq); } await p.waitForSelector('.tfoto img[src]'); await espera(async () => /1 medida e 1 foto só aqui/.test(await p.textContent('#tEst')), 'foto: ' + await p.textContent('#tEst'));
    await p.waitForTimeout(1500); await p.reload(); await p.waitForSelector('.tfoto img[src]'); if (REG.size && [...REG.keys()].some(k => /^ab2f/.test(k))) falha('foto subiu sem rede?');
    // o sinal volta (e cai de novo bem no meio da foto): sobe uma vez só
    rede = true; falhaFoto = 1; const nA = nArq; await p.evaluate(() => dispatchEvent(new Event('online'))); await espera(() => !falhaFoto, 'a foto não tentou subir'); await p.waitForTimeout(300); await p.evaluate(() => dispatchEvent(new Event('online')));
    await espera(() => [...REG.keys()].some(k => /^ab2f/.test(k)), 'a foto não subiu quando o sinal voltou'); await espera(async () => /tudo salvo/.test(await p.textContent('#tEst')), 'não disse tudo salvo: ' + await p.textContent('#tEst'));
    const ft = [...REG].find(([k]) => /^ab2f/.test(k))[1], bytes = ARQ.get(ft.asset); console.log('foto:', (arq.buffer.length / 1024).toFixed(0) + ' kB →', (bytes.length / 1024).toFixed(0) + ' kB,', JSON.stringify([ft.apto, ft.comodo, ft.por]));
    if (nArq - nA !== 1 || ft.item !== i4 || ft.apto !== '101' || ft.por !== 'bia@teste' || ft.so || bytes.length > arq.buffer.length / 2) falha('foto no banco: ' + JSON.stringify(ft));
    if (Object.keys(uni().medidas).length !== 3) falha('a medida feita sem sinal não subiu');
    // a ana vê a foto no computador, no mesmo item, sem a tela do celular
    await ana.click('[data-aba=campo]'); await ana.click('.clst summary'); await ana.click(`[data-ct="${i4}"]`); await ana.waitForSelector('.tfoto img[src]'); if (await ana.$('.tc') || await ana.isVisible('.tc-tec') || !(await ana.isVisible('.brand'))) falha('a tela do celular apareceu no computador');
    // cômodo inteiro igual ao projeto: pergunta, grava só o que falta, desfaz tudo (menos o que outra pessoa mediu depois)
    const antes = copia(uni().medidas); await p.tap('#tLista'); const nIg = +((await p.textContent('[data-ig="0"]')).match(/\d+/) || [1])[0]; resp = false; await p.tap('[data-ig="0"]'); if (!/medida do projeto/.test(perg) || await feitas() !== 3) falha('igual ao projeto devia perguntar'); resp = true; await p.tap('[data-ig="0"]');
    await espera(() => Object.keys(uni().medidas).length === 3 + nIg, 'cômodo igual ao projeto: ' + Object.keys(uni().medidas).length); if (Object.keys(antes).some(k => uni().medidas[k] !== antes[k])) falha('igual ao projeto mudou o que já estava medido');
    const novo = Object.keys(uni().medidas).find(k => !(k in antes)); if (uni().reg['m|' + novo][1] !== 'bia@teste' || !uni().reg['m|' + novo][0]) falha('sem autor e hora');
    const o = copia(uni()); o.medidas[novo] = 77; o.reg['m|' + novo] = [new Date(Date.now() + 1000).toISOString(), 'ana@teste']; o.atualizado = 'x'; REG.set('ab2u/101', o); await p.waitForTimeout(1000); if (!(await p.isVisible('#toast button'))) falha('sem o botão Desfazer'); await p.tap('#toast button');
    await espera(() => Object.keys(uni().medidas).length === 4, 'desfazer: ' + JSON.stringify(uni().medidas)); if (uni().medidas[novo] !== 77) falha('desfazer apagou a medida da outra pessoa'); console.log('igual ao projeto:', nIg, 'itens, desfeito; o da outra pessoa ficou');
    // número pela metade não se perde quando chega algo da outra pessoa
    await dig('4'); const o2 = copia(uni()); o2.medidas.outra = 5; o2.reg['m|outra'] = [new Date().toISOString(), 'ana@teste']; o2.atualizado = 'y'; REG.set('ab2u/101', o2); await p.waitForTimeout(1000); if (await p.inputValue('#cVal') !== '4') falha('o digitado se perdeu quando chegou medida de fora: ' + await p.inputValue('#cVal')); await dig('x');
    // tocar no item na planta
    await p.tap('#bFit'); const alvo = await p.evaluate(() => { const c = document.querySelector('#cv'), r = c.getBoundingClientRect(); return [r.x, r.y, r.width, r.height, ...c.dataset.vista.split(',').map(Number)]; }), t = await ana.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2:teste'); q.onsuccess = () => { q.result.transaction('kv').objectStore('kv').get('tipoA').onsuccess = e => ok(e.target.result.finais[0].cotas); }; }));
    const c = t.find(c => !c.off && c.id !== i1) || t[0], dl = (q, k) => { const v = [k.b[0] - k.a[0], k.b[1] - k.a[1]], s = Math.max(0, Math.min(1, ((q[0] - k.a[0]) * v[0] + (q[1] - k.a[1]) * v[1]) / (v[0] ** 2 + v[1] ** 2 || 1))); return Math.hypot(q[0] - k.a[0] - s * v[0], q[1] - k.a[1] - s * v[1]); },
      livre = f => { const q = [c.a[0] + (c.b[0] - c.a[0]) * f, c.a[1] + (c.b[1] - c.a[1]) * f]; return [Math.min(9, ...t.filter(k => k !== c && !k.off).map(k => dl(q, k))), q]; }, [folga, a] = [.2, .3, .4, .5, .6, .7, .8].map(livre).sort((x, y) => y[0] - x[0])[0];   // o ponto da cota mais longe das outras (no cruzamento, a escolha é ambígua)
    if (process.env.VER) console.log('no ponto antigo, distância até outra cota:', livre(.3)[0].toFixed(2), 'm; agora:', folga.toFixed(2)); await p.touchscreen.tap(alvo[0] + alvo[2] / 2 + (a[0] - alvo[4]) * alvo[6], alvo[1] + alvo[3] / 2 - (a[1] - alvo[5]) * alvo[6]); await p.waitForTimeout(200); if (await item() !== c.id) falha('tocar na planta não escolheu a cota');
    // toque duplo grava um só; o Desfazer fica na tela
    { await p.tap('#tLista'); await p.locator('[data-ir]', { hasText: 'falta' }).first().tap(); const id = await item(), n = await feitas(); await p.evaluate(() => { for (let i = 0; i < 2; i++) document.querySelector('#cIgual').click(); }); if (await feitas() !== n + 1) falha('toque duplo gravou ' + (await feitas() - n)); await p.waitForTimeout(450);
      const v = String(await proj()); await dig(v); await p.evaluate(() => { for (let i = 0; i < 2; i++) document.querySelector('#cOk').click(); }); if (await feitas() !== n + 2) falha('toque duplo no OK gravou ' + (await feitas() - n - 1)); if (/Digite a medida/.test(await p.textContent('#toast'))) falha('o segundo toque reclamou');
      const i2 = await item(); await p.tap('#tDesf'); if (await feitas() !== n + 1 || await item() === i2 || await item() === id) falha('Desfazer na tela'); }
    // apagar na Base uma cota já medida pergunta (não: fica); o item aberto que sumiu é avisado no celular
    { const cotas = () => ana.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2:teste'); q.onsuccess = () => { q.result.transaction('kv').objectStore('kv').get('tipoA').onsuccess = e => ok(e.target.result.finais[0].cotas); }; }));
      await ana.click('[data-aba=base]'); await ana.click('[data-fin="01"]'); await ana.waitForTimeout(500); const v = await ana.evaluate(() => { const c = document.querySelector('#cv'), r = c.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, ...c.dataset.vista.split(',').map(Number)]; });
      // a que dá para acertar no clique: puxada para fora das paredes
      const med = uni().medidas, alvo = (await cotas()).filter(c => c.off && med[c.id] != null)[0]; if (!alvo) throw new Error('nenhuma cota medida afastada da parede');
      const L = Math.hypot(alvo.b[0] - alvo.a[0], alvo.b[1] - alvo.a[1]), pt = [0, 1].map(i => alvo.a[i] + (alvo.b[i] - alvo.a[i]) * .4 + alvo.off * [-(alvo.b[1] - alvo.a[1]), alvo.b[0] - alvo.a[0]][i] / L), noPc = [v[0] + (pt[0] - v[2]) * v[4], v[1] - (pt[1] - v[3]) * v[4]];
      await p.tap('#tLista'); await p.tap(`[data-ir="${alvo.id}"]`); await dig('12'); const tem = async () => (await cotas()).some(c => c.id === alvo.id);
      await ana.mouse.click(...noPc); respAna = false; pergAna = ''; await ana.keyboard.press('Delete'); await ana.waitForTimeout(600); if (!/já tem medida da obra em .*101/.test(pergAna) || !await tem()) falha('apagar cota medida: ' + pergAna);
      respAna = true; await ana.keyboard.press('Delete'); await espera(async () => !await tem(), 'a cota não saiu'); console.log('apagar cota medida:', pergAna.split('\n')[0]);
      await espera(async () => /foi apagado no computador.*12 que você digitou/.test(await p.textContent('#toast')), 'o celular não avisou do item apagado: ' + await p.textContent('#toast'));
      await ana.click('#edUndo'); await espera(tem, 'o Desfazer não trouxe a cota'); await ana.waitForTimeout(500);
      // o que está oculto não se escolhe nem se apaga, nem com a janela na planta toda
      const quantos = () => ana.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2:teste'); q.onsuccess = () => { q.result.transaction('kv').objectStore('kv').get('tipoA').onsuccess = e => { const d = e.target.result.finais[0].desenho; ok([d.linhas.length, d.pecas.length, d.textos.length].join()); }; }; })), q0 = await quantos();
      await ana.evaluate(() => document.querySelectorAll('[data-vis]').forEach(c => { if (c.checked) c.click(); })); await ana.waitForTimeout(600); const cx = await ana.locator('#cv').boundingBox();
      await ana.mouse.move(cx.x + 8, cx.y + 8); await ana.mouse.down(); await ana.mouse.move(cx.x + cx.width - 8, cx.y + cx.height - 8, { steps: 4 }); await ana.mouse.up(); await ana.keyboard.press('Delete'); await ana.waitForTimeout(900); if (await quantos() !== q0) falha('apagou o que estava oculto: ' + q0 + ' → ' + await quantos()); }
    // até o fim: tudo medido, sem voltar ao mesmo item
    for (let i = 0; i < 40 && await p.$('#cIgual'); i++) { await p.tap('#cIgual'); await p.waitForTimeout(420); } if (!/Tudo medido/.test(await p.textContent('.tc-p'))) falha('não chegou ao fim: ' + await p.textContent('.tc-p')); await p.tap('#tMenu'); await p.tap('[data-tela=prancha]'); await p.waitForSelector('#pCv'); if (await p.inputValue('#pApt') !== '101') falha('a Prancha abriu noutro apartamento'); if (!(await p.isVisible('.brand'))) falha('o topo não voltou fora da medição');
    if (erros.length) falha('erros na página: ' + erros.join(' | '));
  } catch (e) { falha(e.stack || e.message); }
  await nav.close(); srv.close(); console.log(process.exitCode ? 'Teste com falhas.' : 'Medir no celular: ok');
});
