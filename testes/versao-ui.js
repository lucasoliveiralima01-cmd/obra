/* Teste da troca de versão do site (sw.js de verdade, num navegador): com o sinal caindo no meio do download, o aparelho
   continua com a versão anterior inteira; com sinal, troca tudo de uma vez; arquivo que não existe não trava.
   Rodar: testes/montar-teste.sh && node testes/versao-ui.js */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const SITE = path.join(__dirname, 'site'), tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
const falha = m => { console.error('FALHOU:', m); process.exitCode = 1; };
const V = { site: 'A', cache: 'teste-1', cai: null };   // cai: arquivos cuja conexão cai no meio
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'), sw = u === '/sw.js';
  fs.readFile(sw ? path.join(__dirname, '..', 'sw.js') : path.join(SITE, u), (e, d) => { if (e) { r.writeHead(404); return r.end(); }
    if (sw) d = d.toString().replace(/const CACHE = '[^']+'/, `const CACHE = '${V.cache}'`).replace(/'https:[^']+'/g, "'nao-existe.js'");   // sem internet no teste
    else if (/\.(html|js)$/.test(u)) d = d + (/html$/.test(u) ? `<!--v${V.site}-->` : `\n//v${V.site}`); d = Buffer.from(d);
    r.writeHead(200, { 'content-type': tipos[path.extname(u)] || 'application/octet-stream', 'content-length': d.length, etag: '"' + d.length + V.site + '"', 'cache-control': 'max-age=0' });
    if (V.cai && V.cai.test(u)) { r.write(d.subarray(0, 50)); return setTimeout(() => r.destroy(), 50); } r.end(d); }); });
srv.listen(0, async () => { const nav = await chromium.launch();
  try { const ctx = await nav.newContext(), url = 'http://localhost:' + srv.address().port + '/asbuilt2.html?obra=teste';
    const abrir = async () => { const p = await ctx.newPage(); await p.goto(url); return p; };
    // o que está guardado: { cache: { versão: quantos arquivos } }
    const copia = p => p.evaluate(async () => { const o = {}; for (const k of await caches.keys()) { const c = await caches.open(k), n = o[k] = {}; for (const r of await c.keys()) { if (/teste-ambiente/.test(r.url)) continue; const m = (await (await c.match(r)).text()).match(/(?:<!--|\n\/\/)v(\w)(?:-->)?$/); if (m) n[m[1]] = (n[m[1]] || 0) + 1; } } return JSON.stringify(o); });
    const espera = async (p, quer, msg) => { let v; for (let i = 0; i < 80; i++) { v = await copia(p).catch(() => ''); if (v === quer) return true; await new Promise(r => setTimeout(r, 150)); } falha(msg + ': ' + v + ', devia ser ' + quer); };
    let p = await abrir(); await p.waitForFunction(() => navigator.serviceWorker.controller); const n = JSON.parse(await copia(p))['teste-1'].A; if (!(n > 25)) falha('a instalação guardou só ' + n); await p.close();
    const tudo = (c, v) => JSON.stringify({ [c]: { [v]: n } });
    // 1) versão com número novo, dois arquivos caem no meio: nada muda e a página abre sem sinal
    const cai = /ab2-cotas\.js|asbuilt-prancha\.js/; Object.assign(V, { site: 'B', cache: 'teste-2', cai }); p = await abrir(); await p.waitForTimeout(3000); await espera(p, tudo('teste-1', 'A'), 'sinal ruim, número novo');
    await ctx.setOffline(true); await p.reload(); await p.waitForFunction(() => window.AB2Campo && window.AB2Prancha && window.AB2Cotas); if (/Carregando/.test(await p.innerText('#corpo'))) falha('parou em Carregando…'); await ctx.setOffline(false); await p.close();
    // 2) o sinal volta: troca inteira, e a página aberta fica sabendo
    V.cai = null; p = await abrir(); await espera(p, tudo('teste-2', 'B'), 'sinal bom, número novo'); await p.waitForTimeout(2000); if (!/vB-->\s*$/.test(await p.evaluate(() => fetch('asbuilt2.html').then(r => r.text())))) falha('não serve a versão nova'); await p.close();
    // 3) mudou o site sem mudar o número: também é tudo ou nada
    Object.assign(V, { site: 'C', cai }); p = await abrir(); await p.waitForTimeout(3000); await espera(p, tudo('teste-2', 'B'), 'sinal ruim, mesmo número'); await p.close();
    V.cai = null; p = await abrir(); await espera(p, tudo('teste-2', 'C'), 'sinal bom, mesmo número'); await p.close(); console.log(n + ' arquivos por versão');
  } catch (e) { falha(e.stack || e.message); }
  await nav.close(); srv.closeAllConnections(); srv.close(); console.log(process.exitCode ? 'Teste com falhas.' : 'Troca de versão: ok'); });
