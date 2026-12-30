/* "Não sei" nunca pode virar "projeto original", e sinal preso (conecta e não responde) não prende a tela nem a fila.
   O 402 é modificado e o 401 não é. Entre o navegador e o laboratório fica um servidor que segura, demora ou erra as respostas do banco.
   Rodar: LAB_N=6 node testes/modificados-ui.js   (só alguns: node testes/modificados-ui.js preso) */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict'), FOTO = { name: 'foto.png', mimeType: 'image/png', buffer: fs.readFileSync(path.join(__dirname, '../icone-512.png')) };
const N = +process.env.LAB_N || 6, PORTA = 4600 + N, U = 'http://localhost:' + PORTA, Q = '?obra=modelo', ORIGINAL = /segue(m)? o projeto|Nada muda|Nenhum apartamento modificado|Nenhuma modificação valendo/i;
let L, modo = 'bom', cortadas = 0;   // bom | preso | erro | incompleta | gotas
const srv = http.createServer((r, s) => {
  const banco = /^\/(rest|auth|storage)\//.test(r.url), mods = /rpc\/modificados/.test(r.url), p = [];
  r.on('data', d => p.push(d)); r.on('close', () => { if (banco && modo === 'preso' && !s.writableEnded) cortadas++; });
  r.on('end', async () => { try {
    if (r.url.startsWith('/gotas')) { s.writeHead(200, { 'content-type': 'application/octet-stream' }); for (let i = 0; i < 5; i++) { s.write(Buffer.alloc(1000)); await new Promise(ok => setTimeout(ok, 4000)); } return s.end(); }
    if (banco && modo === 'preso') return;   // recebeu e nunca responde
    if (mods && modo === 'erro') { s.writeHead(500, { 'content-type': 'application/json' }); return s.end('{"message":"caiu","code":"XX000"}'); }
    if (mods && modo === 'incompleta') { s.writeHead(200, { 'content-type': 'application/json' }); return s.end('null'); }
    const h = { ...r.headers }; for (const k of ['host', 'connection', 'content-length', 'transfer-encoding', 'accept-encoding']) delete h[k];
    const x = await fetch(L.url + r.url, { method: r.method, headers: h, body: /GET|HEAD/.test(r.method) ? undefined : Buffer.concat(p), redirect: 'manual' }); let b = Buffer.from(await x.arrayBuffer());
    if (r.url.startsWith('/config.js')) b = Buffer.from(b.toString().replaceAll(L.url, U));
    s.writeHead(x.status, Object.fromEntries([...x.headers].filter(([k]) => !/^(content-encoding|transfer-encoding|content-length|connection)$/.test(k)))); s.end(b);
  } catch (e) { s.destroy(); } }); });
const ate = async (f, ms, t) => { for (const fim = Date.now() + ms; ;) { const v = await f(); if (v) return v; if (Date.now() > fim) throw Error('esperou ' + ms / 1000 + ' s: ' + t); await new Promise(ok => setTimeout(ok, 200)); } };
const entrar = async (quem, sw) => { const c = await L.contexto(null, true, sw), p = await c.newPage(); await p.addInitScript(() => localStorage.setItem('obra-tutorial', 'nao')); await p.goto(U + '/index.html'); await L.digitar(p, quem); await p.waitForFunction(() => window.Nuvem); return [c, p]; };
const texto = p => p.evaluate(() => document.querySelector('.miolo, main, body').innerText);
const ap = (p, n, v) => p.goto(U + '/novo/apartamento.html' + Q + '&ap=' + n + (v ? '&v=' + v : ''));
const diz = (p, re, ms, t) => ate(async () => re.test(await texto(p).catch(() => '')), ms, t).catch(async e => { throw Error(e.message + '\n' + (await texto(p)).slice(0, 700)); });
// apaga até ficar apagado: uma resposta que ainda vinha pode gravar a cópia de novo
const esquecer = p => p.evaluate(async () => { for (let i = 0, k = 0; i < 40 && k < 5; i++) { k = localStorage.casca_mod_modelo ? 0 : k + 1; localStorage.removeItem('casca_mod_modelo'); await new Promise(r => setTimeout(r, 100)); } });

const CASOS = {
  // o celular só abriu Pendências, na clássica: a lista já foi guardada
  'guarda ao entrar': async () => { const [c, p] = await entrar('eletricista', true); await p.goto(U + '/pendencias.html' + Q); await ate(() => p.evaluate(() => localStorage.getItem('casca_mod_modelo')), 8000, 'lista guardada');
    await p.waitForFunction(async () => navigator.serviceWorker.controller?.state === 'activated' && await caches.match('/novo/apartamento.html'), null, { timeout: 30000 }); await p.reload(); await p.waitForTimeout(1500); await c.setOffline(true);
    await ap(p, 402, 1); await diz(p, /Reboco/, 8000, 'o que muda no 402'); await diz(p, /cópia de \d/, 3000, 'hora da cópia');
    await ap(p, 401); await diz(p, /Não sei, sem sinal\. Não comece: pergunte à Engenharia\. Na cópia deste aparelho, de \d/, 8000, '401 com cópia'); assert.doesNotMatch(await texto(p), ORIGINAL);
    await esquecer(p); await ap(p, 402, 1); await diz(p, /foi modificado: a placa da porta prova/, 8000, 'QR sem cópia'); assert.doesNotMatch(await texto(p), ORIGINAL);
    await ap(p, 402); await diz(p, /Não sei, sem sinal\. Não comece: pergunte à Engenharia\. Este aparelho ainda não tem/, 8000, 'sem cópia'); assert.match(await p.innerText('.miolo .sem-sinal, .sem-sinal'), /não tem a lista dos modificados/);
    await esquecer(p); await p.goto(U + '/personalizacoes.html' + Q + '&ap=402&v=1'); await diz(p, /foi modificado: a placa da porta prova/, 9000, 'QR na clássica'); await ap(p, 402);
    await c.setOffline(false); await diz(p, /Reboco/, 12000, 'o sinal voltou e a ficha se acertou sozinha'); },
  'erro e resposta incompleta': async () => { const [, p] = await entrar('eng');
    for (const m of ['erro', 'incompleta']) { modo = m; await esquecer(p); await ap(p, 402, 1); await diz(p, /a placa da porta prova/, 9000, m); await ap(p, 401); await diz(p, /Não sei, o banco não respondeu/, 9000, m); assert.doesNotMatch(await texto(p), ORIGINAL); }
    modo = 'bom'; await ap(p, 401); await diz(p, /Nada\. Este apartamento segue o projeto original/, 9000, 'confirmado'); },
  // nenhuma tela com apartamento afirma "original" sem a lista confirmada
  'todas as telas': async () => { const [, p] = await entrar('admin'); await p.goto(U + '/novo/index.html' + Q); await p.waitForTimeout(1500);
    for (const pg of ['andar.html' + Q + '&pav=' + encodeURIComponent('4º pavimento'), 'index.html' + Q, 'painel.html' + Q, 'conferencia.html' + Q, 'pendencias.html' + Q, 'planejamento.html' + Q, 'almoxarifado.html' + Q, 'personalizacoes.html' + Q, 'personalizacoes.html' + Q + '&ap=402']) {
      modo = 'erro'; await p.goto(U + '/novo/' + pg); await esquecer(p); await p.reload(); await ate(() => p.evaluate(() => { const f = document.querySelector('.sem-sinal'); return f && !f.hidden && /pergunte à Engenharia/.test(f.innerText); }), 9000, 'faixa em ' + pg); await p.waitForTimeout(400); assert.doesNotMatch(await texto(p), ORIGINAL, pg); }
    modo = 'bom'; await p.goto(U + '/pendencias.html' + Q); modo = 'erro'; await esquecer(p); await p.reload(); await p.waitForSelector('#fab:visible'); await p.click('#fab'); const op = (k, v) => p.locator(`#ovlB [data-f="${k}"][data-v="${v}"]`).first();
    await op('pavimento', '4º pavimento').click(); await op('local_tipo', 'Apartamento').click(); await op('unidade', '401').click(); await diz(p, /Este apartamento é modificado\?/, 5000, 'clássica'); modo = 'bom'; },
  'preso': async () => { const [, p] = await entrar('eng'); await p.goto(U + '/novo/andar.html' + Q + '&pav=' + encodeURIComponent('4º pavimento')); await p.waitForTimeout(1500); await ap(p, 402); await ate(() => p.evaluate(() => Object.keys(localStorage).some(k => /^casca_ap_modelo_402/.test(k))), 9000, 'ficha guardada'); await p.goto(U + '/novo/pendencias.html' + Q); await p.waitForTimeout(2500); await p.goto(U + '/pendencias.html' + Q); await p.waitForTimeout(1500);
    modo = 'preso'; let t = Date.now(); await ap(p, 402); await diz(p, /Reboco/, 6000, 'a ficha abre com a cópia sem esperar'); await diz(p, /Como estava em/, 16000, 'diz que é cópia'); await ap(p, 401); await diz(p, /Não sei, o banco não respondeu/, 16000, '401 preso');
    for (const pg of ['/novo/pendencias.html', '/pendencias.html']) { t = Date.now(); await p.goto(U + pg + Q); await ate(() => p.evaluate(() => { const m = document.getElementById('main'); return m && !/Carregando|Abrindo/.test(m.innerText) && m.innerText.length > 80; }), 25000, pg); console.log('  ' + pg, Math.round((Date.now() - t) / 1000) + ' s'); }
    // a fila: registra com o sinal preso, o sinal volta e o registro vai sozinho, uma vez só
    await p.click('#fab'); await p.setInputFiles('#fCam', FOTO); await p.waitForSelector('#ovlB [data-ed]'); const op = (k, v) => p.locator(`#ovlB [data-f="${k}"]` + (v ? `[data-v="${v}"]` : '')).first(), se = async l => { if (await l.count()) await l.click(); };
    await op('pavimento', '6º pavimento').click(); await op('local_tipo', 'Apartamento').click(); await op('unidade', '601').click(); await se(op('comodo')); await p.selectOption('#fTipo2', { index: 1 }); await p.fill('#fDesc', 'SINAL PRESO'); await se(op('disciplina', 'Pedreiro')); await se(op('responsavel')); await se(op('equipe', 'proprio')); await op('prioridade', 'alta').click(); await p.click('#pOk');
    const n = () => L.sql("select count(*) from public.pendencias where descricao = 'SINAL PRESO'"), a = cortadas; assert.equal(n(), '0'); await ate(() => cortadas > a, 45000, 'o envio preso é cortado'); modo = 'bom'; t = Date.now(); await ate(() => n() === '1', 75000, 'a fila vai sozinha'); console.log('  fila', Math.round((Date.now() - t) / 1000) + ' s');
    await ate(() => L.sql("select count(*) from public.pendencia_fotos f join public.pendencias x on x.id = f.pendencia where x.descricao = 'SINAL PRESO'") === '1', 30000, 'com a foto'); await p.waitForTimeout(1000); assert.equal(n(), '1'); },
  // download grande e lento, com pedaços chegando, não é cortado (20 s)
  'arquivo lento': async () => { const [, p] = await entrar('eng'); await p.route('**/storage/v1/object/**', r => r.continue({ url: U + '/gotas' })); const r = await p.evaluate(async () => { const x = await Nuvem.cliente.storage.from('arquivos').download('x/modelo.ifc'); return x.error ? String(x.error) : x.data.size; }); assert.equal(r, 5000); }
};
(async () => { L = await require('./lab/usar.js').ligar(N); await new Promise(ok => srv.listen(PORTA, ok)); let ruins = 0; const so = process.argv.slice(2);
  for (const [n, f] of Object.entries(CASOS)) { if (so.length && !so.some(x => n.includes(x))) continue; modo = 'bom'; try { await f(); console.log('ok   ' + n); } catch (e) { ruins++; console.log('RUIM ' + n + ': ' + e.message.slice(0, 1200)); } await L.fecharTudo(); }
  await L.desligar(); srv.closeAllConnections(); srv.close(); process.exit(ruins ? 1 : 0); })();
