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
    // desligar o vaso; grupo: desligar e religar as linhas da arquitetura de uma vez
    await p.click('.gv:has([data-vis="fam:Vaso sanitário"]) summary'); await p.uncheck('[data-vis="fam:Vaso sanitário"]');
    const g0 = p.locator('[data-gvis="0"]'); await g0.uncheck();
    if (await p.$eval('.gv details', d => d.open)) falha('marcar o grupo abriu a lista');
    await g0.check(); if (!(await p.$eval('[data-vis="cat:parede"]', c => c.checked))) falha('o grupo não religou as paredes');
    // editor: congelar, desenhar uma linha de 150 cm pelo teclado (L, clique, 150 Enter), desfazer, refazer
    await p.click('#bDes'); await p.waitForSelector('#edCmd');
    const lerDes = () => p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tipoA'); g.onsuccess = () => ok(g.result.finais[0].desenho); }; }));
    await p.waitForTimeout(400); const d0 = await lerDes(); if (!d0 || !d0.linhas.length) falha('desenho não foi congelado');
    const cv2 = await (await p.$('#cv')).boundingBox();
    await p.keyboard.type('L'); await p.keyboard.press('Enter');
    await p.mouse.click(cv2.x + cv2.width / 2 + 13, cv2.y + cv2.height / 2 + 17); await p.mouse.move(cv2.x + cv2.width / 2 + 200, cv2.y + cv2.height / 2 + 19);
    await p.keyboard.type('150'); await p.keyboard.press('Enter'); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    const d1 = await lerDes(), nova = d1.linhas.find(l => !d0.linhas.some(o => o.id === l.id));
    if (!nova) falha('a linha não foi criada'); else { const L = Math.hypot(nova.b[0] - nova.a[0], nova.b[1] - nova.a[1]); console.log('linha nova:', (L * 100).toFixed(1), 'cm'); if (Math.abs(L - 1.5) > 1e-6 || Math.abs(nova.a[1] - nova.b[1]) > 1e-9) falha('linha com orto de 150 cm esperada'); }
    await p.keyboard.press('Control+z'); await p.waitForTimeout(500); if ((await lerDes()).linhas.length !== d0.linhas.length) falha('desfazer não tirou a linha');
    await p.keyboard.press('Control+y'); await p.waitForTimeout(500); if ((await lerDes()).linhas.length !== d0.linhas.length + 1) falha('refazer não voltou a linha');
    // contorno com o desenho congelado (era o botão "sem efeito"): ferramenta Contorno, arrastar o 1º canto 40 px
    await p.click('[data-ferr="contorno"]');
    const lerTudo = () => p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tipoA'); g.onsuccess = () => ok(g.result.finais[0]); }; }));
    const F0 = await lerTudo(), pts = F0.desenho.linhas.flatMap(l => [l.a, l.b]).concat(F0.desenho.pecas.flatMap(q => q.linhas.flat()));
    const bx = [Math.min(...pts.map(q => q[0])) - 0.8, Math.min(...pts.map(q => q[1])) - 0.8, Math.max(...pts.map(q => q[0])) + 0.8, Math.max(...pts.map(q => q[1])) + 0.8];
    const sE = Math.min((cv2.width - 40) / (bx[2] - bx[0]), (cv2.height - 40) / (bx[3] - bx[1])), vx = cv2.x + cv2.width / 2 + (F0.poly[0][0] - (bx[0] + bx[2]) / 2) * sE, vy = cv2.y + cv2.height / 2 - (F0.poly[0][1] - (bx[1] + bx[3]) / 2) * sE;
    await p.mouse.move(vx, vy); await p.mouse.down(); await p.mouse.move(vx, vy + 20, { steps: 4 }); await p.mouse.move(vx, vy + 40, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(500);
    const F1 = await lerTudo(); console.log('contorno (congelado):', JSON.stringify(F0.poly[0]), '→', JSON.stringify(F1.poly[0]));
    if (!(F1.poly[0][1] < F0.poly[0][1] - 0.2)) falha('o canto do contorno não andou com o desenho congelado');
    // apagar cantos: clicar e Delete; botão direito; Limpar contorno
    const posV = (P, i) => [cv2.x + cv2.width / 2 + (P[i][0] - (bx[0] + bx[2]) / 2) * sE, cv2.y + cv2.height / 2 - (P[i][1] - (bx[1] + bx[3]) / 2) * sE];
    let F2 = await lerTudo(), n0 = F2.poly.length, [ax, ay] = posV(F2.poly, 1);
    await p.mouse.click(ax, ay); await p.keyboard.press('Delete'); await p.waitForTimeout(500); F2 = await lerTudo();
    if (F2.poly.length !== n0 - 1) falha('clicar no canto e Delete não apagou (' + n0 + ' → ' + F2.poly.length + ')');
    [ax, ay] = posV(F2.poly, 1); await p.mouse.click(ax, ay, { button: 'right' }); await p.waitForTimeout(500); const F3 = await lerTudo();
    if (F3.poly.length !== n0 - 2) falha('botão direito no canto não apagou');
    await p.click('#edLimpar'); await p.waitForTimeout(500); const F4 = await lerTudo(); console.log('cantos do contorno:', n0, '→', F3.poly.length, '→ limpo', F4.poly.length);
    if (F4.poly.length > F3.poly.length) falha('limpar contorno aumentou os cantos');
    await tela('2b-editor');
    await p.click('#edSair');
    // desfazer não passa de um final para outro: abrir o 02 e dar Ctrl+Z não pode mudar o 02
    await p.click('[data-fin="02"]'); await p.click('#bDes'); await p.waitForSelector('#edCmd'); await p.waitForTimeout(400);
    const ler02 = () => p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tipoA'); g.onsuccess = () => ok(JSON.stringify(g.result.finais[1].desenho)); }; }));
    const d02 = await ler02(); await p.keyboard.press('Control+z'); await p.waitForTimeout(500);
    if (await ler02() !== d02) falha('Ctrl+Z no final 02 trocou o desenho dele (histórico do 01)');
    await p.click('#edSair'); await p.click('[data-fin="01"]');
    // medições: o apto 401 abre na primeira cota; medir uma (247) e marcar outra como igual ao projeto
    await p.getByRole('button', { name: 'Medições' }).click(); await p.waitForSelector('#cVal');
    const prog = await p.textContent('#cProg'), nC = +(prog.match(/de (\d+) medidas/) || [])[1]; console.log('medições:', prog); if (!(nC >= 2)) falha('poucas cotas propostas: ' + prog);
    await p.fill('#cVal', '247'); await p.press('#cVal', 'Enter'); await p.click('#cIgual'); await p.waitForTimeout(400);
    const uni = await p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('unidadesA'); g.onsuccess = () => ok(g.result); }; }));
    const med = Object.values((uni && uni[await p.inputValue('#cApt')] || {}).medidas || {}); console.log('medidas salvas:', JSON.stringify(med));
    if (med.length !== 2 || !med.includes(247)) falha('medidas não ficaram salvas');
    if (!/^2 de/.test(await p.textContent('#cProg'))) falha('progresso não contou as medidas');
    await tela('2c-medicoes');
    // disciplinas: posição pelos pilares (estrutura deslocada 30 m / -4 m) e a elétrica; 4 tomadas no 01, 2 no 02
    await p.getByRole('button', { name: 'Base', exact: true }).click(); await p.waitForSelector('#fRef', { state: 'attached' });
    await p.setInputFiles('#fRef', path.join(SITE, 'exemplos', 'ab2-est.ifc')); await p.waitForSelector('.dlin .ok[title*="5 de 5"]', { timeout: 20000 });
    await p.setInputFiles('[data-dfile="eletrica"]', path.join(SITE, 'exemplos', 'ab2-ele.ifc')); await p.waitForSelector('[data-dvis="eletrica"]:not([disabled])', { timeout: 20000 }); if (!/Elétrica 6/.test(await p.textContent('.base'))) falha('contagem da elétrica');
    const pE = await p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tipoA'); g.onsuccess = () => ok(g.result.disc.eletrica.pontos); }; }));
    console.log('elétrica:', pE.map(q => q.final + '@' + q.x + ',' + q.y + ' h' + q.h).join(' '));
    if (pE.filter(q => q.final === '01').length !== 4 || !pE.some(q => q.x === 1.5 && q.y === 5.83 && q.h === 30)) falha('pontos da elétrica fora do lugar');
    await tela('2d-disciplinas');
    // altura medida no campo (camada Elétrica)
    await p.getByRole('button', { name: 'Medições' }).click(); await p.selectOption('#cCam', 'eletrica'); await p.waitForSelector('#cVal');
    if (!/0 de 4 alturas/.test(await p.textContent('#cProg'))) falha('alturas do 01: ' + await p.textContent('#cProg'));
    await p.fill('#cVal', '33'); await p.press('#cVal', 'Enter'); await p.waitForTimeout(300); if (!/1 de 4 alturas/.test(await p.textContent('#cProg'))) falha('altura não contou');
    // modo restrito: deslocar 20 cm pelo número, arrastar outro ponto, apagar um e acrescentar uma tomada
    const lerUni = () => p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('unidadesA'); g.onsuccess = () => ok(g.result['101']); }; }));
    const tela2 = async (x, y) => { await p.$eval('#cv', c => c.scrollIntoView({ block: 'center' })); const v = (await p.$eval('#cv', c => c.dataset.vista)).split(',').map(Number), b = await (await p.$('#cv')).boundingBox(); return [b.x + b.width / 2 + (x - v[0]) * v[2], b.y + b.height / 2 - (y - v[1]) * v[2]]; };
    await p.click('#cEdit'); await p.click('.clst > summary'); await p.waitForSelector('[data-ct]');
    const ids = await p.$$eval('[data-ct]', b => b.map(x => x.dataset.ct)), pid = id => pE.find(q => q.id === id);
    const i15 = ids.find(id => pid(id) && pid(id).x === 1.5), i25 = ids.find(id => pid(id) && pid(id).x === 2.5), i35 = ids.find(id => pid(id) && pid(id).x === 3.5);
    await p.click(`[data-ct="${i15}"]`); await p.fill('#cDesl', '20'); await p.click('#cDeslOk'); await p.waitForTimeout(300);
    let U = await lerUni(); console.log('deslocado:', JSON.stringify(U.ed.eletrica.mov[i15])); if (!U.ed.eletrica.mov[i15] || Math.abs(U.ed.eletrica.mov[i15][0] - 1.7) > 1e-6 || U.ed.eletrica.mov[i15][1] !== 5.83) falha('deslocar 20 cm ao longo da parede');
    const [qx, qy] = await tela2(2.5, 5.83); await p.mouse.move(qx, qy); await p.mouse.down(); await p.mouse.move(qx + 20, qy + 15, { steps: 4 }); await p.mouse.move(qx + 40, qy + 30, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(300);
    U = await lerUni(); const m25 = U.ed.eletrica.mov[i25]; console.log('arrastado:', JSON.stringify(m25)); if (!m25 || !(m25[0] > 2.6) || m25[1] !== 5.83) falha('arrastar: o ponto devia correr só ao longo da parede');
    await p.click(`[data-ct="${i35}"]`); await p.click('#cApag'); await p.waitForTimeout(300); U = await lerUni(); if (!U.ed.eletrica.apag[i35] || !(await p.$('[data-rest]'))) falha('apagar ponto');
    await p.selectOption('#cTipo', 'tomada'); await p.fill('#cAlt', '30'); await p.click('#cAdd'); const [nx, ny] = await tela2(2.0, 5.55); await p.mouse.click(nx, ny); await p.waitForTimeout(400);
    U = await lerUni(); const nv = U.ed.eletrica.novos[0]; console.log('novo:', JSON.stringify(nv)); if (!nv || Math.abs(nv.y - 5.85) > 0.01 || nv.dir[1] !== -1 || nv.h !== 30) falha('o ponto novo devia encostar na parede norte e abrir para o cômodo');
    await p.click('#cComp'); await tela('2e-editar-pontos'); await p.click('#cComp'); await p.click('#cEdit');
    await p.selectOption('#cCam', 'cotas');
    // prancha
    await p.getByRole('button', { name: 'Prancha' }).click(); await p.waitForSelector('#pCv');
    const esc = await p.textContent('#pMsg'); if (!/1:25/.test(esc)) falha('escala na A3: ' + esc);
    await p.selectOption('#pFmt', 'a4'); await p.selectOption('#pOri', 'retrato'); const esc4 = await p.textContent('#pMsg'); if (!/1:50/.test(esc4)) falha('escala na A4 retrato: ' + esc4);
    await p.selectOption('#pFmt', 'a3'); await p.selectOption('#pOri', 'paisagem'); await tela('3-prancha');
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#pPdf')]);
    if (dl.suggestedFilename() !== 'AsBuilt_ARQ_apto101_A3.pdf') falha('a prancha abre no primeiro apto do final: ' + dl.suggestedFilename());
    const pdf = path.join(SAIDA, 'ab2-final01.pdf'); await dl.saveAs(pdf); const tam = fs.statSync(pdf).size; console.log('prancha:', tam, 'bytes'); if (tam < 3000) falha('PDF pequeno demais');
    // prancha do tipo (cotas de projeto) e escala livre
    // outro pavimento: o mesmo final (101 → 201); escala livre; o título é o conteúdo do selo
    await p.selectOption('#pPav', '2'); if (await p.inputValue('#pApt') !== '201') falha('trocar o pavimento devia manter o final: ' + await p.inputValue('#pApt'));
    const opts = await p.$$eval('#pApt option', o => o.map(x => x.value)); if (opts.join() !== '201,202') falha('apartamentos do 2º: ' + opts.join());
    await p.selectOption('#pEsc', '35'); if (!/1:35/.test(await p.textContent('#pMsg'))) falha('escala 1:35 não aplicada'); await tela('3b-prancha-201');
    if (await p.$('#pTit')) falha('o campo de título devia ter saído');
    const [dl2] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#pPdf')]); console.log('prancha do 201:', dl2.suggestedFilename());
    if (dl2.suggestedFilename() !== 'AsBuilt_ARQ_apto201_A3.pdf') falha('nome do PDF do 201: ' + dl2.suggestedFilename()); await p.selectOption('#pEsc', '0'); await p.selectOption('#pPav', '1');
    // prancha da elétrica do apto medido
    await p.selectOption('#pApt', '101'); await p.selectOption('#pDis', 'eletrica'); await tela('3c-prancha-ele');
    const [dl3] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#pPdf')]); console.log('prancha elétrica:', dl3.suggestedFilename());
    if (!/^AsBuilt_ELE_apto101_A3\.pdf$/.test(dl3.suggestedFilename())) falha('nome do PDF da elétrica: ' + dl3.suggestedFilename()); await dl3.saveAs(path.join(SAIDA, 'ab2-ele101.pdf'));
    // modelo de exportação: preencher e conferir que ficou salvo depois de recarregar
    await p.getByRole('button', { name: 'Modelo', exact: true }).click(); await p.fill('#m_empreendimento', 'Edifício Teste'); await p.waitForTimeout(600);
    // logotipo no modelo: a pré-visualização da prancha desenha uma vez e para (antes recarregava a imagem sem fim e travava a aba)
    await p.evaluate(() => new Promise(ok => { const c = document.createElement('canvas'); c.width = 40; c.height = 20; c.getContext('2d').fillRect(0, 0, 40, 20); c.toBlob(b => { const f = new File([b], 'logo.png', { type: 'image/png' }), i = document.querySelector('[data-logo]'), dt = new DataTransfer(); dt.items.add(f); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); setTimeout(ok, 800); }); }));
    await p.getByRole('button', { name: 'Prancha' }).click(); await p.waitForSelector('#pCv');
    const redes = await p.evaluate(() => new Promise(ok => { let n = 0; const c = document.getElementById('pCv'), mo = new MutationObserver(() => n++); mo.observe(c, { attributes: true }); setTimeout(() => ok(n), 1500); }));
    console.log('redesenhos da prancha parada:', redes); if (redes > 2) falha('a pré-visualização não para de redesenhar (' + redes + ' em 1,5 s)');
    await p.getByRole('button', { name: 'Modelo', exact: true }).click();
    await p.reload(); await p.getByRole('button', { name: 'Modelo', exact: true }).click();
    if (await p.inputValue('#m_empreendimento') !== 'Edifício Teste') falha('modelo de exportação não ficou salvo');
    await p.getByRole('button', { name: 'Base', exact: true }).click(); await p.waitForSelector('[data-fin]');
    if (await p.isChecked('[data-vis="fam:Vaso sanitário"]')) falha('visibilidade do vaso não ficou salva');
    await tela('4-recarregado');
    // engrenagem: as ações pouco usadas da base
    await p.click('#bMais'); const menu = await p.textContent('.mo-painel'); if (!/Trocar a planta \(DXF\)/.test(menu) || !/Novo final/.test(menu)) falha('menu da engrenagem: ' + menu); await p.keyboard.press('Escape');
  } catch (e) { falha(e.message); await tela('erro').catch(() => {}); }
  if (erros.length) falha('erros na página: ' + erros.join(' | '));
  await nav.close(); srv.close(); console.log(process.exitCode ? 'Teste da tela (As-built 2): FALHOU' : 'Teste da tela (As-built 2): ok');
});
