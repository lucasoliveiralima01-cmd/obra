/* Teste de tela do As-built 2 (Playwright): carrega o DXF de exemplo, confere os finais, ajusta um contorno,
   desliga uma peça, gera a prancha A3 e confere o modelo de exportação. Rodar: testes/montar-teste.sh && node testes/painel2-ui.js */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const SITE = path.join(__dirname, 'site'), SAIDA = path.join(__dirname, 'arquivos');
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.dxf': 'application/octet-stream' };
const falha = m => { console.error('FALHOU:', m); process.exitCode = 1; };
const srv = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split('?')[0]); if (u === '/') u = '/asbuilt2.html'; const f = path.join(SITE, u);
  fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': tipos[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); });
srv.listen(0, async () => {
  const nav = await chromium.launch(), ctx = await nav.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 860 } }), p = await ctx.newPage(), erros = [];
  p.on('pageerror', e => erros.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/favicon|404|ERR_|jsdelivr|fonts/.test(m.text())) erros.push(m.text()); });
  const tela = n => p.screenshot({ path: path.join(SAIDA, 'ab2-' + n + '.png') });
  try {
    await p.goto('http://localhost:' + srv.address().port + '/asbuilt2.html');
    await p.setInputFiles('#fDxf', path.join(SITE, 'exemplos', 'exemplo-arq.dxf'));
    await p.waitForSelector('[data-fin]'); const fins = await p.$$eval('[data-fin]', b => b.map(x => x.dataset.fin)); if (fins.join() !== '01,02') falha('finais: ' + fins.join());
    await tela('1-final01');
    // ajustar o contorno: arrastar o 1º canto 40 px para a direita (a vista enquadra o contorno com 1,5 m de folga)
    await p.click('#bEdit'); const cv = await p.$('#cv'), r = await cv.boundingBox();
    const lerPoly = () => p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tipoA'); g.onsuccess = () => ok(g.result.finais[0].poly); }; }));
    const P0 = await lerPoly(), xs = P0.map(q => q[0]), ys = P0.map(q => q[1]), bb = [Math.min(...xs) - 1.5, Math.min(...ys) - 1.5, Math.max(...xs) + 1.5, Math.max(...ys) + 1.5];
    const s = Math.min((r.width - 40) / (bb[2] - bb[0]), (r.height - 40) / (bb[3] - bb[1])), sx = r.x + r.width / 2 + (P0[0][0] - (bb[0] + bb[2]) / 2) * s, sy = r.y + r.height / 2 - (P0[0][1] - (bb[1] + bb[3]) / 2) * s;
    await p.mouse.move(sx, sy); await p.mouse.down(); await p.mouse.move(sx + 20, sy, { steps: 4 }); await p.mouse.move(sx + 40, sy, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(300);
    const P1 = await lerPoly(); console.log('canto 1:', JSON.stringify(P0[0]), '→', JSON.stringify(P1[0]));
    if (!(P1[0][0] > P0[0][0] + 0.2)) falha('o canto não andou ou não ficou salvo');
    await tela('2-ajustar');
    await p.click('#bEdit');
    // desligar o vaso
    await p.uncheck('[data-vis="fam:Vaso sanitário"]');
    // prancha
    await p.getByRole('button', { name: 'Prancha' }).click(); await p.waitForSelector('#pCv');
    const esc = await p.textContent('#pMsg'); if (!/1:25/.test(esc)) falha('escala na A3: ' + esc);
    await p.selectOption('#pFmt', 'a4'); await p.selectOption('#pOri', 'retrato'); const esc4 = await p.textContent('#pMsg'); if (!/1:50/.test(esc4)) falha('escala na A4 retrato: ' + esc4);
    await p.selectOption('#pFmt', 'a3'); await p.selectOption('#pOri', 'paisagem'); await tela('3-prancha');
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#pPdf')]);
    const pdf = path.join(SAIDA, 'ab2-final01.pdf'); await dl.saveAs(pdf); const tam = fs.statSync(pdf).size; console.log('prancha:', tam, 'bytes'); if (tam < 3000) falha('PDF pequeno demais');
    // modelo de exportação: preencher e conferir que ficou salvo depois de recarregar
    await p.getByRole('button', { name: 'Modelo de exportação' }).click(); await p.fill('#m_empreendimento', 'Edifício Teste'); await p.waitForTimeout(600);
    await p.reload(); await p.getByRole('button', { name: 'Modelo de exportação' }).click();
    if (await p.inputValue('#m_empreendimento') !== 'Edifício Teste') falha('modelo de exportação não ficou salvo');
    await p.getByRole('button', { name: 'Base do tipo' }).click(); await p.waitForSelector('[data-fin]');
    if (await p.isChecked('[data-vis="fam:Vaso sanitário"]')) falha('visibilidade do vaso não ficou salva');
    await tela('4-recarregado');
  } catch (e) { falha(e.message); await tela('erro').catch(() => {}); }
  if (erros.length) falha('erros na página: ' + erros.join(' | '));
  await nav.close(); srv.close(); console.log(process.exitCode ? 'Teste da tela (As-built 2): FALHOU' : 'Teste da tela (As-built 2): ok');
});
