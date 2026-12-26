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
    // a Base abre direto no editor do final (sem Pavimento, Contorno, Desenho nem Voltar)
    await p.waitForSelector('#edCmd'); for (const id of ['#bEdit', '#bDes', '#bTodo', '#edSair']) if (await p.$(id)) falha('sobrou o botão antigo ' + id);
    // desligar o vaso; grupo: desligar e religar as linhas da arquitetura de uma vez
    await p.click('details:has(> summary:text("O que aparece")) > summary'); await p.click('.gv:has([data-vis="fam:Vaso sanitário"]) summary'); await p.uncheck('[data-vis="fam:Vaso sanitário"]');
    const g0 = p.locator('[data-gvis="0"]'); await g0.uncheck();
    if (await p.$eval('.gv details', d => d.open)) falha('marcar o grupo abriu a lista');
    await g0.check(); if (!(await p.$eval('[data-vis="cat:parede"]', c => c.checked))) falha('o grupo não religou as paredes');
    // editor: congelar, desenhar uma linha de 150 cm pelo teclado (L, clique, 150 Enter), desfazer, refazer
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
    // Alinhar: linha inclinada (@100;50), Orto alinhado a ela, nova linha de 150 cm sai paralela
    const ler01 = () => p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tipoA'); g.onsuccess = () => ok(g.result.finais[0].desenho.linhas); }; }));
    const telaEd = async (x, y) => { const v = (await p.$eval('#cv', c => c.dataset.vista)).split(',').map(Number), bx = await (await p.$('#cv')).boundingBox(); return [bx.x + bx.width / 2 + (x - v[0]) * v[2], bx.y + bx.height / 2 - (y - v[1]) * v[2]]; };
    const antesA = (await ler01()).length; await p.click('[data-ferr="linha"]'); const [ix, iy] = await telaEd(1.2, 4.2); await p.mouse.click(ix, iy); await p.fill('#edVal', '@100;50'); await p.press('#edVal', 'Enter'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    const inc = (await ler01()).slice(antesA)[0]; if (!inc) falha('linha inclinada não criada');
    else { const [mx, my] = await telaEd((inc.a[0] + inc.b[0]) / 2, (inc.a[1] + inc.b[1]) / 2); await p.click('#edAlin'); await p.mouse.click(mx, my); await p.waitForTimeout(200);
      console.log('alinhado a:', await p.textContent('#edAng'));
      const [sx2, sy2] = await telaEd(1.5, 5.0); await p.mouse.click(sx2, sy2); const [cx2, cy2] = await telaEd(1.5 + 0.8, 5.0 + 0.45); await p.mouse.move(cx2, cy2); await p.fill('#edVal', '150'); await p.press('#edVal', 'Enter'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
      const par = (await ler01()).slice(antesA + 1)[0], ang = l => Math.atan2(l.b[1] - l.a[1], l.b[0] - l.a[0]);
      if (!par) falha('linha paralela não criada'); else { const L = Math.hypot(par.b[0] - par.a[0], par.b[1] - par.a[1]); console.log('paralela:', (L * 100).toFixed(1), 'cm, ângulos', (ang(inc) * 180 / Math.PI).toFixed(2), (ang(par) * 180 / Math.PI).toFixed(2));
        if (Math.abs(L - 1.5) > 1e-3 || Math.abs(Math.sin(ang(par) - ang(inc))) > 1e-6) falha('a linha nova devia sair paralela à inclinada, com 150 cm'); }
      await p.click('#edAlin'); const [vx0, vy0] = await telaEd(0.5, 0.5); await p.mouse.click(vx0, vy0); }
    await p.click('#edUndo'); await p.click('#edUndo'); await p.waitForTimeout(300); await p.click('[data-ferr="sel"]'); if ((await ler01()).length !== antesA) falha('desfazer não tirou as duas linhas do teste do Alinhar');
    // título do final para a localização: ferramenta Título, clique na planta, A+ duas vezes
    await p.click('[data-pasta=mais]'); await p.click('[data-ferr="titulo"]'); const cvT = await (await p.$('#cv')).boundingBox(); await p.mouse.click(cvT.x + cvT.width / 2 - 30, cvT.y + cvT.height / 2 + 10);
    await p.click('#edTmais'); await p.click('#edTmais'); await p.waitForTimeout(400);
    const rot = await p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tipoA'); g.onsuccess = () => ok([g.result.finais[0].rotulo, g.result.rotTam]); }; }));
    console.log('título do 01:', JSON.stringify(rot)); if (!rot[0] || !(rot[1] > 1.4)) falha('o lugar do título e o tamanho (o mesmo de todos os finais) não ficaram salvos');
    await p.click('#edUndo'); await p.waitForTimeout(300); await p.click('[data-ferr="sel"]');
    // contorno com o desenho congelado (era o botão "sem efeito"): ferramenta Contorno, arrastar o 1º canto 40 px
    await p.click('[data-ferr="contorno"]');
    const lerTudo = () => p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tipoA'); g.onsuccess = () => ok(g.result.finais[0]); }; }));
    const F0 = await lerTudo(), pts = F0.desenho.linhas.flatMap(l => [l.a, l.b]).concat(F0.desenho.pecas.flatMap(q => q.linhas.flat()));
    const bx = [Math.min(...pts.map(q => q[0])) - 0.8, Math.min(...pts.map(q => q[1])) - 0.8, Math.max(...pts.map(q => q[0])) + 0.8, Math.max(...pts.map(q => q[1])) + 0.8];
    const [vx, vy] = await telaEd(F0.poly[0][0], F0.poly[0][1]);
    await p.mouse.move(vx, vy); await p.mouse.down(); await p.mouse.move(vx, vy + 20, { steps: 4 }); await p.mouse.move(vx, vy + 40, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(500);
    const F1 = await lerTudo(); console.log('contorno (congelado):', JSON.stringify(F0.poly[0]), '→', JSON.stringify(F1.poly[0]));
    if (!(F1.poly[0][1] < F0.poly[0][1] - 0.2)) falha('o canto do contorno não andou com o desenho congelado');
    // apagar cantos: clicar e Delete; botão direito; Limpar contorno
    const posV = async (P, i) => telaEd(P[i][0], P[i][1]);
    let F2 = await lerTudo(), n0 = F2.poly.length, [ax, ay] = await posV(F2.poly, 1);
    await p.mouse.click(ax, ay); await p.keyboard.press('Delete'); await p.waitForTimeout(500); F2 = await lerTudo();
    if (F2.poly.length !== n0 - 1) falha('clicar no canto e Delete não apagou (' + n0 + ' → ' + F2.poly.length + ')');
    [ax, ay] = await posV(F2.poly, 1); await p.mouse.click(ax, ay, { button: 'right' }); await p.waitForTimeout(500); const F3 = await lerTudo();
    if (F3.poly.length !== n0 - 2) falha('botão direito no canto não apagou');
    if (await p.$('#edLimpar') || await p.$('#edVDel')) falha('Limpar cantos e Apagar canto deviam ter saído da barra');
    await tela('2b-editor');
    // refazer o recorte: volta o contorno reto e fechado, guarda as cotas; Desfazer traz o de antes
    const F4 = await lerTudo(); p.once('dialog', d => d.accept()); if (!await p.isVisible('#edRefaz')) await p.click('[data-pasta=mais]'); await p.click('#edRefaz'); await p.waitForTimeout(500); const F5 = await lerTudo();
    if (F5.poly.length !== F0.poly.length || !F5.exato || JSON.stringify(F5.cotas) !== JSON.stringify(F4.cotas)) falha('refazer o recorte: contorno ou cotas');
    await p.click('#edUndo'); await p.waitForTimeout(500); const F6 = await lerTudo(); if (JSON.stringify([F6.poly, F6.desenho]) !== JSON.stringify([F4.poly, F4.desenho])) falha('desfazer não trouxe o recorte de antes');
    await p.click('#edRedo'); await p.waitForTimeout(500);
    // parede de divisa: a face de dentro (x 4,92) puxada 5 cm no 01 anda também no 02, e desfazer volta nos dois
    const todosF = () => p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tipoA'); g.onsuccess = () => ok(g.result.finais); }; }));
    const face = f => (f.desenho || { linhas: [] }).linhas.filter(l => l.cat === 'parede' && Math.abs(l.a[0] - l.b[0]) < 1e-6 && Math.abs(l.a[1] - l.b[1]) > 1 && l.a[0] > 4.8 && l.a[0] < 5).map(l => l.a[0]);
    const cotasD = await todosF(); const [dx0, dy0] = await telaEd(4.92, 4.3); await p.click('[data-ferr="sel"]'); await p.mouse.click(dx0, dy0); await p.click('[data-ferr="mover"]'); const [mx1, my1] = await telaEd(2, 4.6), [mx2, my2] = await telaEd(1, 4.6); await p.mouse.click(mx1, my1); await p.mouse.move(mx2, my2); await p.fill('#edVal', '@-5;0'); await p.press('#edVal', 'Enter'); await p.waitForTimeout(600);
    const ctD = l => l.map(f => (f.cotas || []).map(c => [c.id, Math.round(Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]) * 1000) / 10]));
    let fsD = await todosF(); console.log('divisa puxada 5 cm: 01', face(fsD[0]), '02', face(fsD[1])); if (![0, 1].every(i => face(fsD[i]).some(x => Math.abs(x - 4.87) < 0.003))) falha('a divisa não andou nos dois finais');
    { const x0 = ctD(cotasD), x1 = ctD(fsD), dif = [0, 1].map(i => x1[i].filter((c, k) => c[0] === x0[i][k][0] && Math.abs(Math.abs(c[1] - x0[i][k][1]) - 5) < 0.2).length); console.log('cotas que foram com a divisa:', dif.join(' e ')); if (!dif[0] || x1.flat().length !== x0.flat().length || x1[0].some((c, k) => c[0] !== x0[0][k][0])) falha('as cotas não acompanharam a parede movida: ' + JSON.stringify([x0, x1])); }
    await p.click('#edUndo'); await p.waitForTimeout(600); fsD = await todosF(); if (![0, 1].every(i => face(fsD[i]).every(x => Math.abs(x - 4.92) < 0.003))) falha('desfazer não voltou a divisa nos dois finais'); if (JSON.stringify(ctD(fsD)) !== JSON.stringify(ctD(cotasD))) falha('desfazer não voltou as cotas com a parede');
    // ajuste só do 2º pavimento: uma linha a mais só nele; o desenho de todos não muda
    const antesP = JSON.stringify((await todosF())[0].desenho); await p.selectOption('#edPav', '2'); await p.click('[data-ferr="linha"]'); const [lx, ly] = await telaEd(1.2, 4.6); await p.mouse.click(lx, ly); await p.fill('#edVal', '@50;0'); await p.press('#edVal', 'Enter'); await p.keyboard.press('Escape'); await p.waitForTimeout(500);
    let f1 = (await todosF())[0]; if (JSON.stringify(f1.desenho) !== antesP) falha('o ajuste do 2º pavimento mudou o desenho de todos'); if (!f1.pav || !f1.pav[2] || f1.pav[2].poe.linhas.length !== 1 || f1.pav[1]) falha('o ajuste do 2º não ficou guardado só nele: ' + JSON.stringify(f1.pav));
    await p.click('#edUndo'); await p.waitForTimeout(500); f1 = (await todosF())[0]; if (f1.pav) falha('desfazer não tirou o ajuste do pavimento'); await p.selectOption('#edPav', '');
    // nome do cômodo
    if (!await p.isVisible('[data-ferr="nome"]')) await p.click('[data-pasta=mais]'); p.once('dialog', d => d.accept('Copa')); await p.click('[data-ferr="nome"]'); const [cnx, cny] = await telaEd(1, 5.2); await p.mouse.click(cnx, cny); await p.waitForTimeout(500); if (!(await todosF())[0].desenho.textos.some(t => t.t === 'COPA' && t.mao)) falha('o nome do cômodo não entrou');
    // pavimentos: o 02 só no 1º e no 2º
    await p.click('#dPavs > summary'); await p.selectOption('#pvF0', { index: 1 }); await p.selectOption('#pvF1', { index: 1 }); await p.fill('#pvP0', '1'); await p.fill('#pvP1', '2'); await p.click('#pvOk'); await p.waitForTimeout(400); if (JSON.stringify((await todosF()).map(f => f.pavs)) !== '[[1,2,3],[1,2]]') falha('pavimentos do 02'); await p.click('[data-ferr="sel"]');
    // desfazer não passa de um final para outro: abrir o 02 e dar Ctrl+Z não pode mudar o 02
    await p.click('[data-fin="02"]'); await p.waitForSelector('#edCmd'); await p.waitForTimeout(400);
    const ler02 = () => p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tipoA'); g.onsuccess = () => ok(JSON.stringify(g.result.finais[1].desenho)); }; }));
    const d02 = await ler02(); await p.keyboard.press('Control+z'); await p.waitForTimeout(500);
    if (await ler02() !== d02) falha('Ctrl+Z no final 02 trocou o desenho dele (histórico do 01)');
    await p.click('[data-fin="01"]');
    // tubo de gás: três cliques e Enter fazem um trecho; selecionar e Delete apaga; Ctrl+Z volta
    { const lerG = () => p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tipoA'); g.onsuccess = () => ok(g.result.finais[0].gas || []); }; }));
      if (await p.isVisible('[data-ferr="tubo"]')) falha('a pasta Tubos devia começar fechada'); await p.click('[data-pasta="inst"]');
      await p.click('[data-ferr="tubo"]'); for (const [x, y] of [[1.2, 3.8], [1.2, 4.8], [2.4, 4.8]]) { const [sx, sy] = await telaEd(x, y); await p.mouse.click(sx, sy); }
      await p.keyboard.press('Enter'); await p.waitForTimeout(600); let G = await lerG(); console.log('tubo de gás:', JSON.stringify(G));
      if (G.length !== 1 || G[0].pts.length !== 3) falha('o tubo de gás não foi desenhado com 3 pontos');
      await p.keyboard.press('Escape'); await p.click('[data-ferr="sel"]'); const q0 = G[0].pts[0], q1 = G[0].pts[1], [mx, my] = await telaEd((q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2); await p.mouse.click(mx, my); await p.waitForTimeout(200);
      // tubo selecionado: arrastar a ponta inicial move o ponto; arrastar o começo da curva dá raio próprio àquela quina
      { const [sx, sy] = await telaEd(q0[0], q0[1]); await p.mouse.move(sx, sy); await p.mouse.down(); await p.mouse.move(sx + 15, sy + 4, { steps: 3 }); await p.mouse.move(sx + 30, sy + 8, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(500);
        const G2 = await lerG(); console.log('ponta do tubo arrastada:', JSON.stringify(G[0].pts[0]), '→', JSON.stringify(G2[0].pts[0])); if (JSON.stringify(G2[0].pts[0]) === JSON.stringify(G[0].pts[0])) falha('arrastar a ponta do tubo não moveu');
        const A = G2[0].pts[0], Bv = G2[0].pts[1], L = Math.hypot(Bv[0] - A[0], Bv[1] - A[1]);   // o começo da curva fica até 30 cm antes da quina
        const lerRs = async () => (await lerG())[0].rs;
        const [qx, qy] = await telaEd(...(() => { const u = [(Bv[0] - A[0]) / L, (Bv[1] - A[1]) / L], C = G2[0].pts[2], L2 = Math.hypot(C[0] - Bv[0], C[1] - Bv[1]), u2 = [(C[0] - Bv[0]) / L2, (C[1] - Bv[1]) / L2], th = Math.acos(u[0] * u2[0] + u[1] * u2[1]), t = Math.min(0.3 * Math.tan(th / 2), Math.min(L, L2) / 2); return [Bv[0] - u[0] * t, Bv[1] - u[1] * t]; })());
        await p.mouse.move(qx, qy); await p.mouse.down(); const [bx, by] = await telaEd(Bv[0], Bv[1]); await p.mouse.move((qx * 2 + bx) / 3, (qy * 2 + by) / 3, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(500);
        const rs = await lerRs(); console.log('raio próprio da quina:', JSON.stringify(rs)); if (!rs || !(rs[1] >= 0)) falha('arrastar o começo da curva não mudou o raio daquela quina'); }
      // arrastar o meio de um trecho: o trecho vai inteiro para o lado, com a mesma direção
      { const G3 = await lerG(), P1 = G3[0].pts[1], P2 = G3[0].pts[2], [cx, cy] = await telaEd((P1[0] + P2[0]) / 2, (P1[1] + P2[1]) / 2);
        await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx, cy - 15, { steps: 3 }); await p.mouse.move(cx, cy - 30, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(500);
        const G4 = await lerG(), Q1 = G4[0].pts[1], Q2 = G4[0].pts[2], d1 = [Q1[0] - P1[0], Q1[1] - P1[1]], d2 = [Q2[0] - P2[0], Q2[1] - P2[1]], dir = (A, B) => Math.atan2(B[1] - A[1], B[0] - A[0]);
        console.log('trecho arrastado:', JSON.stringify([P1, P2]), '→', JSON.stringify([Q1, Q2]));
        if (Math.hypot(d1[0], d1[1]) < 0.05 || Math.abs(d1[0] - d2[0]) > 1e-3 || Math.abs(d1[1] - d2[1]) > 1e-3 || Math.abs(dir(Q1, Q2) - dir(P1, P2)) > 1e-3) falha('arrastar o trecho devia levá-lo inteiro para o lado, alinhado');
        // Mover: o tubo inteiro anda o mesmo
        await p.click('[data-ferr="mover"]'); const [m1x, m1y] = await telaEd(Q1[0], Q1[1]); await p.mouse.click(m1x, m1y); await p.mouse.click(m1x + 40, m1y); await p.waitForTimeout(500);
        const G5 = await lerG(), dv = G5[0].pts.map((q, i) => [+(q[0] - G4[0].pts[i][0]).toFixed(4), +(q[1] - G4[0].pts[i][1]).toFixed(4)]);
        console.log('tubo movido:', JSON.stringify(dv)); if (!(dv[0][0] > 0.05) || dv.some(v => Math.abs(v[0] - dv[0][0]) > 1e-3 || Math.abs(v[1] - dv[0][1]) > 1e-3)) falha('Mover devia levar o tubo inteiro');
        await p.click('[data-ferr="sel"]'); const [sx2, sy2] = await telaEd((G5[0].pts[1][0] + G5[0].pts[2][0]) / 2, (G5[0].pts[1][1] + G5[0].pts[2][1]) / 2); await p.mouse.click(sx2, sy2); await p.waitForTimeout(200); }
      await p.keyboard.press('Delete'); await p.waitForTimeout(600);
      if ((await lerG()).length) falha('Delete não apagou o tubo selecionado');
      await p.keyboard.press('Control+z'); await p.waitForTimeout(600); if ((await lerG()).length !== 1) falha('Ctrl+Z não voltou o tubo');
      await p.keyboard.press('Escape');
      // cota do tubo: entra nas cotas do final marcada como do gás (medida em cada apartamento nas Medições)
      await p.click('[data-ferr="cotag"]'); for (const [x, y] of [[1.2, 4.2], [0.3, 4.2], [0.8, 3.6]]) { const [sx, sy] = await telaEd(x, y); await p.mouse.click(sx, sy); await p.waitForTimeout(100); }
      await p.keyboard.press('Escape'); await p.waitForTimeout(600);
      const cg = await p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tipoA'); g.onsuccess = () => ok((g.result.finais[0].cotas || []).filter(c => c.disc === 'gas')); }; }));
      console.log('cota do tubo:', cg.length); if (cg.length !== 1) falha('a cota do tubo não entrou como cota do gás'); }
    // arrastar uma cota: vai inteira para o lado (perpendicular a ela), mesma medida e mesmo id; Ctrl+Z volta
    { await p.keyboard.press('Escape'); await p.click('[data-ferr="sel"]');
      const lerC = () => p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tipoA'); g.onsuccess = () => ok(g.result.finais[0].cotas); }; }));
      await p.waitForTimeout(500); const c0 = (await lerC())[0], m = [(c0.a[0] + c0.b[0]) / 2, (c0.a[1] + c0.b[1]) / 2], [cx, cy] = await telaEd(m[0], m[1]);
      const hor = Math.abs(c0.b[0] - c0.a[0]) > Math.abs(c0.b[1] - c0.a[1]);
      await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + (hor ? 0 : 20), cy + (hor ? 20 : 0), { steps: 3 }); await p.mouse.move(cx + (hor ? 10 : 40), cy + (hor ? 40 : 10), { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(600);
      const c1 = (await lerC()).find(c => c.id === c0.id), L = c => Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]);
      const mov = hor ? [c1.a[0] - c0.a[0], c1.a[1] - c0.a[1]] : [c1.a[0] - c0.a[0], c1.a[1] - c0.a[1]];
      console.log('cota arrastada:', JSON.stringify(c0.a), '→', JSON.stringify(c1.a));
      if (!c1 || Math.abs(L(c1) - L(c0)) > 1e-6 || (hor ? Math.abs(mov[0]) > 1e-6 || !(Math.abs(mov[1]) > 0.05) : Math.abs(mov[1]) > 1e-6 || !(Math.abs(mov[0]) > 0.05))) falha('arrastar a cota: devia ir só para o lado, com a mesma medida');
      await p.keyboard.press('Control+z'); await p.waitForTimeout(600); const c2 = (await lerC()).find(c => c.id === c0.id); if (JSON.stringify(c2.a) !== JSON.stringify(c0.a)) falha('Ctrl+Z não voltou a cota');
      // Propor cotas: só acrescenta. A cota apagada volta, as outras ficam com o mesmo id (é o que guarda as medidas)
      const [cx2, cy2] = await telaEd(m[0], m[1]); await p.mouse.click(cx2, cy2); await p.keyboard.press('Delete'); await p.waitForTimeout(600); const c3 = await lerC(); await p.click('#edPropor'); await p.click('.dlg button[value=um]'); await p.waitForTimeout(700); const c4 = await lerC();
      console.log('propor cotas:', c2 && c3.length, '→', c4.length); if (c3.some(c => c.id === c0.id) || !(c4.length > c3.length) || !c4.some(c => Math.abs(L(c) - L(c0)) < 0.02) || !c3.every(c => c4.some(k => k.id === c.id))) falha('Propor cotas devia só acrescentar a que falta'); }
    // Arrumar cotas: a que foi arrastada fica marcada e não sai do lugar; as outras podem mudar; Ctrl+Z volta tudo
    { const lerF = () => p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tipoA'); g.onsuccess = () => ok(g.result.finais[0].cotas); }; }));
      const c0 = (await lerF()).find(c => !c.disc && !c.mao && !c.off), hor = Math.abs(c0.b[0] - c0.a[0]) > Math.abs(c0.b[1] - c0.a[1]), [cx, cy] = await telaEd(c0.a[0] * 0.7 + c0.b[0] * 0.3, c0.a[1] * 0.7 + c0.b[1] * 0.3);
      await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.move(cx + (hor ? 0 : 9), cy + (hor ? 9 : 0), { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(500);
      const c1 = await lerF(), arr = c1.find(c => c.mao); if (!arr) falha('a cota arrastada não ficou marcada'); await p.click('#edArrumar'); const txt = await p.textContent('.dlg'); if (/Atenção/.test(txt)) falha('planta nova não tem cota sem marca: o aviso não cabe'); await p.click('.dlg button[value=ok]'); await p.waitForTimeout(500);
      const c2 = (await lerF()).find(c => arr && c.id === arr.id); console.log('arrumar:', await p.textContent('#toast')); if (arr && JSON.stringify(c2) !== JSON.stringify(arr)) falha('Arrumar moveu a cota arrastada: ' + JSON.stringify([arr, c2]));
      await p.keyboard.press('Control+z'); await p.waitForTimeout(500); if (JSON.stringify(await lerF()) !== JSON.stringify(c1)) falha('Ctrl+Z não voltou as cotas de antes do Arrumar'); await p.keyboard.press('Control+z'); await p.waitForTimeout(500); }
    // medições: o apto 101 abre na primeira cota. 5 cm ou mais do projeto pede confirmação (Cancelar não grava); metro no lugar de cm é corrigido
    await p.getByRole('button', { name: 'Medições' }).click(); await p.waitForSelector('#cVal');
    const prog = await p.textContent('.prog'), nC = +(prog.match(/de (\d+) medidas/) || [])[1]; console.log('medições:', prog); if (!(nC >= 2)) falha('poucas cotas propostas: ' + prog);
    // planta pequena (celular): nenhum número de cota em cima de outro, e o da cota escolhida aparece sempre
    await p.evaluate(() => { const P = CanvasRenderingContext2D.prototype, ft = P.fillText, fr = P.fillRect; P.fillRect = function (x, y, w) { if (this.canvas.id === 'cv' && w === this.canvas.clientWidth) window.__nums = []; return fr.apply(this, arguments); };
      P.fillText = function (t, x, y) { if (this.canvas.id === 'cv' && /^\d+$/.test(t)) { const m = this.getTransform(), w = this.measureText(t).width / 2 - 1; window.__nums.push([t, m.e + m.c * (y - 5), m.f + m.d * (y - 5), Math.abs(m.a) * w + Math.abs(m.b) * 4, Math.abs(m.b) * w + Math.abs(m.a) * 4]); } return ft.apply(this, arguments); }; });
    { const b = await p.locator('#cv').boundingBox(); await p.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await p.mouse.wheel(0, 1100); await p.waitForTimeout(150); const o = await p.evaluate(() => window.__nums), sel = await p.getAttribute('#cVal', 'placeholder');
      console.log('números na planta pequena:', o.length, 'de', nC); if (!(o.length < nC) || o[0][0] !== sel || o.some((a, i) => o.some((c, j) => j > i && Math.abs(a[1] - c[1]) < a[3] + c[3] && Math.abs(a[2] - c[2]) < a[4] + c[4]))) falha('números das cotas na planta pequena: ' + JSON.stringify(o) + ' escolhida: ' + sel); await p.click('#bFit'); }
    const pede = async (v, ok) => { let m = ''; p.once('dialog', d => { m = d.message(); return ok ? d.accept() : d.dismiss(); }); await p.fill('#cVal', v); await p.press('#cVal', 'Enter'); await p.waitForTimeout(150); return m; };
    const m1 = await pede('247', false); if (!/cm a (mais|menos) que o projeto/.test(m1) || !/^0 de/.test((await p.textContent('.prog')).trim())) falha('5 cm de diferença: devia perguntar e não gravar ao cancelar: ' + m1); await pede('247', true);
    const pj = +(await p.getAttribute('#cVal', 'placeholder')), m2 = await pede((pj / 100).toFixed(2).replace('.', ','), true); if (!m2.includes('gravar ' + pj + ' cm')) falha('medida em metros: ' + m2 + ' (projeto ' + pj + ')'); await p.waitForTimeout(400);
    const uni = await p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('unidadesA'); g.onsuccess = () => ok(g.result); }; }));
    const med = Object.values((uni && uni[await p.inputValue('#cApt')] || {}).medidas || {}); console.log('medidas salvas:', JSON.stringify(med));
    if (med.length !== 2 || !med.includes(247) || !med.includes(pj)) falha('medidas não ficaram salvas');
    if (!/2 de/.test(await p.textContent('.prog'))) falha('progresso não contou as medidas');
    await tela('2c-medicoes');
    // disciplinas: posição pelos pilares (estrutura deslocada 30 m / -4 m) e a elétrica; 4 tomadas no 01, 2 no 02
    await p.getByRole('button', { name: 'Base', exact: true }).click(); await p.waitForSelector('#fRef', { state: 'attached' });
    await p.setInputFiles('#fRef', path.join(SITE, 'exemplos', 'ab2-est.ifc')); await p.waitForSelector('.dlin .ok[title*="5 de 5"]', { state: 'attached', timeout: 20000 });
    await p.setInputFiles('[data-dfile="eletrica"]', path.join(SITE, 'exemplos', 'ab2-ele.ifc')); await p.waitForSelector('[data-dvis="eletrica"]:not([disabled])', { state: 'attached', timeout: 20000 }); if (!/Elétrica ✓ 6 pontos/.test(await p.textContent('.base'))) falha('contagem da elétrica');
    const pE = await p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tipoA'); g.onsuccess = () => ok(g.result.disc.eletrica.pontos); }; }));
    console.log('elétrica:', pE.map(q => q.final + '@' + q.x + ',' + q.y + ' h' + q.h).join(' '));
    if (pE.filter(q => q.final === '01').length !== 4 || !pE.some(q => q.x === 1.5 && q.y === 5.85 && q.hp === 30 && q.h === 31)) falha('pontos da elétrica fora do lugar');
    await tela('2d-disciplinas');
    // altura medida no campo (camada Elétrica)
    await p.getByRole('button', { name: 'Medições' }).click(); await p.selectOption('#cCam', 'eletrica'); await p.waitForSelector('#cVal');
    if (!/0 de 4 alturas/.test(await p.textContent('.prog'))) falha('alturas do 01: ' + await p.textContent('.prog'));
    await p.fill('#cVal', '33'); await p.press('#cVal', 'Enter'); await p.waitForTimeout(300); if (!/1 de 4 alturas/.test(await p.textContent('.prog'))) falha('altura não contou');
    // modo restrito: deslocar 20 cm pelo número, arrastar outro ponto, apagar um e acrescentar uma tomada
    const lerUni = () => p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('unidadesA'); g.onsuccess = () => ok(g.result['101']); }; }));
    const tela2 = async (x, y) => { await p.$eval('#cv', c => c.scrollIntoView({ block: 'center' })); const v = (await p.$eval('#cv', c => c.dataset.vista)).split(',').map(Number), b = await (await p.$('#cv')).boundingBox(); return [b.x + b.width / 2 + (x - v[0]) * v[2], b.y + b.height / 2 - (y - v[1]) * v[2]]; };
    await p.click('#cEdit'); await p.click('.clst > summary'); await p.waitForSelector('[data-ct]');
    const ids = await p.$$eval('[data-ct]', b => b.map(x => x.dataset.ct)), pid = id => pE.find(q => q.id === id);
    const i15 = ids.find(id => pid(id) && pid(id).x === 1.5), i25 = ids.find(id => pid(id) && pid(id).x === 2.5), i35 = ids.find(id => pid(id) && pid(id).x === 3.5);
    await p.click(`[data-ct="${i15}"]`); await p.fill('#cDesl', '20'); await p.click('#cDeslOk'); await p.waitForTimeout(300);
    let U = await lerUni(); console.log('deslocado:', JSON.stringify(U.ed.eletrica.mov[i15])); if (!U.ed.eletrica.mov[i15] || Math.abs(U.ed.eletrica.mov[i15][0] - 1.7) > 1e-6 || U.ed.eletrica.mov[i15][1] !== 5.85) falha('deslocar 20 cm ao longo da parede');
    const [qx, qy] = await tela2(2.5, 5.85); await p.mouse.move(qx, qy); await p.mouse.down(); await p.mouse.move(qx + 20, qy + 15, { steps: 4 }); await p.mouse.move(qx + 40, qy + 30, { steps: 4 }); await p.mouse.up(); await p.waitForTimeout(300);
    U = await lerUni(); const m25 = U.ed.eletrica.mov[i25]; console.log('arrastado:', JSON.stringify(m25)); if (!m25 || !(m25[0] > 2.6) || m25[1] !== 5.85) falha('arrastar: o ponto devia correr só ao longo da parede');
    await p.click(`[data-ct="${i35}"]`); await p.click('#cApag'); await p.waitForTimeout(300); U = await lerUni(); if (!U.ed.eletrica.apag[i35] || !(await p.$('[data-rest]'))) falha('apagar ponto');
    await p.click('#cMais'); await p.selectOption('#cTipo', 'tomada'); await p.fill('#cAlt', '30'); await p.click('#cAdd'); await p.click('#bFit'); const [nx, ny] = await tela2(2.0, 5.55); await p.mouse.click(nx, ny); await p.waitForTimeout(400);
    U = await lerUni(); const nv = U.ed.eletrica.novos[0]; console.log('novo:', JSON.stringify(nv)); if (!nv || Math.abs(nv.y - 5.85) > 0.01 || nv.dir[1] !== -1 || nv.h !== 30) falha('o ponto novo devia encostar na parede norte e abrir para o cômodo');
    await p.click('#cComp'); await tela('2e-editar-pontos'); await p.click('#cComp'); await p.click('#cEdit');
    await p.selectOption('#cCam', 'cotas');
    // prancha
    await p.getByRole('button', { name: 'Prancha', exact: true }).click(); await p.waitForSelector('#pCv');
    const esc = await p.textContent('#pMsg'); if (!/1:20$/.test(esc)) falha('escala na A3: ' + esc);
    await p.selectOption('#pFmt', 'a4'); await p.selectOption('#pOri', 'retrato'); const esc4 = await p.textContent('#pMsg'); console.log('escalas automáticas: A3', esc, '· A4 retrato', esc4); if (!/1:35$/.test(esc4)) falha('escala na A4 retrato: ' + esc4);
    await p.selectOption('#pFmt', 'a3'); await p.selectOption('#pOri', 'paisagem'); await tela('3-prancha');
    // falta medir: a tela diz quanto e o PDF só sai se a pessoa confirmar
    const falta = await p.textContent('#pFalta'); if (!/^\d+ de \d+ itens sem medida/.test(falta)) falha('aviso do que falta medir: ' + falta);
    const pdfDe = async ok => { let q = ''; p.once('dialog', d => { q = d.message(); return ok ? d.accept() : d.dismiss(); }); const [d] = await Promise.all([ok ? p.waitForEvent('download', { timeout: 60000 }) : null, p.click('#pPdf')]); if (!/itens sem medida no \d{3}/.test(q)) falha('o PDF saiu sem perguntar: ' + q); return d; };
    await pdfDe(false); if (/baixado|Gerando/.test(await p.textContent('#pMsg'))) falha('cancelar devia parar o PDF');
    const dl = await pdfDe(true);
    if (dl.suggestedFilename() !== 'AsBuilt_ARQ_apto101_A3.pdf') falha('a prancha abre no primeiro apto do final: ' + dl.suggestedFilename()); await dl.saveAs(path.join(SAIDA, 'ab2-apto101.pdf'));
    const pdf = path.join(SAIDA, 'ab2-final01.pdf'); await dl.saveAs(pdf); const tam = fs.statSync(pdf).size; console.log('prancha:', tam, 'bytes'); if (tam < 3000) falha('PDF pequeno demais');
    // prancha do tipo (cotas de projeto) e escala livre
    // outro pavimento: o mesmo final (101 → 201); escala livre; o título é o conteúdo do selo
    await p.selectOption('#pPav', '2'); if (await p.inputValue('#pApt') !== '201') falha('trocar o pavimento devia manter o final: ' + await p.inputValue('#pApt'));
    const opts = await p.$$eval('#pApt option', o => o.map(x => x.value)); if (opts.join() !== '201,202') falha('apartamentos do 2º: ' + opts.join());
    await p.selectOption('#pEsc', '35'); if (!/1:35/.test(await p.textContent('#pMsg'))) falha('escala 1:35 não aplicada'); await tela('3b-prancha-201');
    if (await p.$('#pTit')) falha('o campo de título devia ter saído');
    const dl2 = await pdfDe(true); console.log('prancha do 201:', dl2.suggestedFilename());
    if (dl2.suggestedFilename() !== 'AsBuilt_ARQ_apto201_A3.pdf') falha('nome do PDF do 201: ' + dl2.suggestedFilename()); await p.selectOption('#pEsc', '0'); await p.selectOption('#pPav', '1');
    // prancha da elétrica do apto medido
    await p.selectOption('#pApt', '101'); await p.selectOption('#pDis', 'eletrica'); await tela('3c-prancha-ele');
    const dl3 = await pdfDe(true); console.log('prancha elétrica:', dl3.suggestedFilename());
    if (!/^AsBuilt_ELE_apto101_A3\.pdf$/.test(dl3.suggestedFilename())) falha('nome do PDF da elétrica: ' + dl3.suggestedFilename()); await dl3.saveAs(path.join(SAIDA, 'ab2-ele101.pdf'));
    // caderno: um PDF com todas as folhas do apartamento, ou do pavimento; número do desenho e revisões por folha
    await p.fill('#pNum', 'X-77'); await p.fill('.prev:nth-of-type(1) [data-rev="2"]', 'Primeira emissão'); await p.fill('.prev:last-of-type [data-rev="0"]', 'R01'); await p.selectOption('#pDis', ''); if (await p.inputValue('#pNum') !== '') falha('o número é de cada folha'); await p.selectOption('#pDis', 'eletrica');
    if (await p.inputValue('#pNum') !== 'X-77' || await p.$$eval('.prev', l => l.length) !== 3) falha('número ou revisões da folha não ficaram');
    for (const [b, nomeArq] of [['#pCad', 'AsBuilt_caderno_apto101_A3.pdf'], ['#pCadP', 'AsBuilt_caderno_pavimento1_A3.pdf']]) { let q = ''; p.once('dialog', d => { q = d.message(); d.accept(); }); const n = +(await p.textContent(b)).match(/(\d+) folha/)?.[1] || 0, [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click(b)]), arq = path.join(SAIDA, d.suggestedFilename()); await d.saveAs(arq);
      const pg = (fs.readFileSync(arq, 'latin1').match(/\/Type \/Page\b(?!s)/g) || []).length; console.log('caderno:', d.suggestedFilename(), pg, 'folhas'); if (d.suggestedFilename() !== nomeArq || pg < 2 || (n && pg !== n) || !/faltam \d+/.test(q)) falha('caderno: ' + [d.suggestedFilename(), pg, n, q]); }
    await p.fill('#pNum', '');
    // modelo de exportação: preencher e conferir que ficou salvo depois de recarregar
    await p.getByRole('button', { name: 'Modelo', exact: true }).click(); await p.fill('#m_empreendimento', 'Edifício Teste'); await p.waitForTimeout(600);
    // logotipo no modelo: a pré-visualização da prancha desenha uma vez e para (antes recarregava a imagem sem fim e travava a aba)
    await p.evaluate(() => new Promise(ok => { const c = document.createElement('canvas'); c.width = 40; c.height = 20; c.getContext('2d').fillRect(0, 0, 40, 20); c.toBlob(b => { const f = new File([b], 'logo.png', { type: 'image/png' }), i = document.querySelector('[data-logo=logoEmpresa]'), dt = new DataTransfer(); dt.items.add(f); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); setTimeout(ok, 800); }); }));
    await p.getByRole('button', { name: 'Prancha', exact: true }).click(); await p.waitForSelector('#pCv');
    const redes = await p.evaluate(() => new Promise(ok => { let n = 0; const c = document.getElementById('pCv'), mo = new MutationObserver(() => n++); mo.observe(c, { attributes: true }); setTimeout(() => ok(n), 1500); }));
    console.log('redesenhos da prancha parada:', redes); if (redes > 2) falha('a pré-visualização não para de redesenhar (' + redes + ' em 1,5 s)');
    await p.selectOption('#pFmt', 'a4'); await p.fill('#pNot', 'Medidas em centímetros.\nNota de teste.');
    await p.getByRole('button', { name: 'Modelo', exact: true }).click(); await p.fill('#m_art', '12345678');
    // assinatura: desenhada na tela (vazia não entra) ou de uma imagem; o papel some e fica só a tinta
    const tinta = () => p.evaluate(async () => { const im = document.querySelector('[data-tira=assinatura]').previousElementSibling; await im.decode(); const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const x = c.getContext('2d'); x.drawImage(im, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let t = 0, cheio = 0; for (let i = 3; i < d.length; i += 4) { if (d[i] < 20) t++; else if (d[i] > 200) cheio++; } return { w: c.width, h: c.height, limpo: t / (d.length / 4), tinta: cheio }; });
    await p.click('#mAss'); await p.click('.dlg button[value=ok]'); if (!/Assine/.test(await p.textContent('.dlg .msg'))) falha('assinatura vazia foi aceita');
    const q = await (await p.$('.quadro')).boundingBox(); await p.mouse.move(q.x + 60, q.y + 120); await p.mouse.down(); await p.mouse.move(q.x + 200, q.y + 60, { steps: 8 }); await p.mouse.move(q.x + 330, q.y + 140, { steps: 8 }); await p.mouse.up(); await tela('3d-assinar');
    await p.click('.dlg button[value=ok]'); await p.waitForSelector('[data-tira=assinatura]'); const a1 = await tinta(); console.log('assinatura desenhada:', JSON.stringify(a1)); if (await p.$('.dlg') || a1.w < 400 || a1.w > 700 || a1.limpo < 0.8 || a1.tinta < 500) falha('assinatura desenhada: ' + JSON.stringify(a1));
    await tela('3e-modelo');
    const foto = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 500; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 800, 0); g.addColorStop(0, '#d8d5cc'); g.addColorStop(1, '#bfbcb4'); x.fillStyle = g; x.fillRect(0, 0, 800, 500); x.strokeStyle = '#1b2f7a'; x.lineWidth = 6; x.beginPath(); x.moveTo(250, 300); x.bezierCurveTo(300, 100, 420, 420, 550, 220); x.stroke(); return c.toDataURL('image/jpeg', 0.9).split(',')[1]; });
    await p.setInputFiles('[data-logo=assinatura]', { name: 'foto.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(foto, 'base64') }); await p.waitForFunction(w => { const b = document.querySelector('[data-tira=assinatura]'); return b && b.previousElementSibling.naturalWidth && b.previousElementSibling.naturalWidth !== w; }, a1.w);
    const a2 = await tinta(); console.log('assinatura de foto:', JSON.stringify(a2)); if (Math.abs(a2.w - 306) > 12 || a2.limpo < 0.7) falha('a foto da assinatura devia ficar só com a tinta: ' + JSON.stringify(a2));
    await p.waitForTimeout(200); await p.reload(); await p.getByRole('button', { name: 'Modelo', exact: true }).click();
    if (await p.inputValue('#m_empreendimento') !== 'Edifício Teste' || await p.inputValue('#m_art') !== '12345678' || !(await p.$('[data-tira=assinatura]'))) falha('modelo de exportação não ficou salvo');
    await p.getByRole('button', { name: 'Prancha', exact: true }).click(); if (await p.inputValue('#pFmt') !== 'a4' || !/Nota de teste/.test(await p.inputValue('#pNot'))) falha('a folha e as notas não ficaram guardadas'); await tela('3f-prancha-assinada');
    await p.getByRole('button', { name: 'Base', exact: true }).click(); await p.waitForSelector('[data-fin]');
    if (await p.isChecked('[data-vis="fam:Vaso sanitário"]')) falha('visibilidade do vaso não ficou salva');
    await tela('4-recarregado');
    // próximo passo: contorno (um clique por final), depois o selo, e some; arquivo de outro tipo diz o que fazer
    { const passo = () => p.evaluate(() => document.getElementById('passos').hidden ? '' : document.getElementById('passoT').textContent.trim()); console.log(await passo());
      const pavs = () => p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tipoA'); g.onsuccess = () => ok(g.result.finais.map(f => f.pavs.join())); }; })), pv0 = await pavs();
      { await p.click('#passosD summary'); await p.click('[data-passo=pavs]'); await p.fill('#pv0_1', '0'); await p.click('#pvSalva'); if (!/último pavimento/.test(await p.textContent('#pvErro'))) falha('pavimento errado devia avisar'); await p.fill('#pv0_1', String(+pv0[0].split(',').pop() + 1)); await p.click('#pvSalva'); await p.waitForSelector('.pavs', { state: 'detached' }); await p.waitForTimeout(500); const pv1 = await pavs(); console.log('pavimentos:', pv0.join(' | '), '→', pv1.join(' | ')); if (pv1[0] !== pv0[0] + ',' + (+pv0[0].split(',').pop() + 1)) falha('o passo dos pavimentos não gravou'); }
      await p.setInputFiles('[data-dfile="gas"]', { name: 'gas.rvt', mimeType: 'x', buffer: Buffer.from('x') }); if (!/RVT.*IFC/.test(await p.textContent('#mDisc'))) falha('arquivo de outro tipo: ' + await p.textContent('#mDisc'));
      await p.click('#passosD summary'); if ((await p.$$('[data-passo]')).length !== 7) falha('a lista devia ter os 7 passos'); await p.click('[data-passo=contorno]'); await p.click('.ctos [data-ct].nc'); await p.waitForSelector('.ctos', { state: 'detached', timeout: 5000 }).catch(() => {}); if (await p.$('.ctos') || await p.getAttribute('[data-ferr=contorno]', 'aria-pressed') !== 'true') falha('clicar num contorno devia abrir o editor dele'); await p.click('[data-ferr=sel]');
      // a cota que a pessoa apagou não volta ao conferir o contorno
      const doFinal = x => p.evaluate(x => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('tipoA'); g.onsuccess = () => ok(g.result.finais.find(f => f.final === x).cotas); }; }), x), fin = await p.$eval('[data-fin][aria-pressed=true]', b => b.dataset.fin), nC = (await doFinal(fin)).length; let nD = nC;
      for (const c of await doFinal(fin)) { const d = [c.b[0] - c.a[0], c.b[1] - c.a[1]], l = Math.hypot(...d), q = await telaEd((c.a[0] + c.b[0]) / 2 - d[1] / l * c.off, (c.a[1] + c.b[1]) / 2 + d[0] / l * c.off); await p.mouse.click(...q); await p.keyboard.press('Delete'); await p.waitForTimeout(500); nD = (await doFinal(fin)).length; if (nD < nC) break; }
      await p.click('#edConf'); await p.waitForTimeout(500); const nE = (await doFinal(fin)).length; console.log('conferir contorno, cotas:', nC, nD, nE); if (nD >= nC || nE !== nD) falha('conferir o contorno trouxe de volta a cota apagada');
      // todos de uma vez, no botão do próximo passo (a planta volta a não ter nenhum conferido)
      await p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const t = q.result.transaction('kv', 'readwrite'), o = t.objectStore('kv'), g = o.get('tipoA'); g.onsuccess = () => { for (const f of g.result.finais) { delete f.ctOk; if (f.desenho) f.desenho.areas = f.desenho.areas.slice(0, 1); } o.put(g.result, 'tipoA'); }; t.oncomplete = ok; }; })); await p.reload(); await p.waitForSelector('#edCmd');
      const nc = (await p.$$('.fin.nc')).length;
      // faltam instalações: o botão diz qual IFC, abre a janela de arquivo e repete o nome; quem não tem segue pela lista
      const qual = (/IFC de (.+)$/.exec(await passo()) || [])[1]; { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('#passoT')]); if (!qual || !fc || !(await p.textContent('#toast')).includes('IFC de ' + qual)) falha('o passo das instalações devia dizer qual: ' + await passo()); }
      await p.click('#passosD summary'); await p.click('[data-passo=contorno]'); if (nc < 1 || (await p.$$('.ctos .nc')).length !== nc) falha('a visão devia mostrar os ' + nc + ' por conferir'); await p.click('#ctTodos'); await p.waitForSelector('.ctos', { state: 'detached' }); await p.waitForTimeout(300); if (await p.$('.fin.nc') || !/selo/.test(await passo())) falha('depois dos contornos vem o selo: ' + await passo());
      await p.click('#passoT'); if (await p.evaluate(() => document.activeElement.id) !== 'm_responsavel') falha('o passo do selo devia ir ao primeiro campo vazio');
      await p.keyboard.type('Fulano'); await p.click('[data-aba=base]'); await p.click('[data-aba=modelo]'); if (await p.inputValue('#m_responsavel') !== 'Fulano') falha('o campo do selo se perdeu ao trocar de aba');
      await p.fill('#m_registro', 'CREA 1'); await p.waitForTimeout(300); await p.reload(); await p.waitForSelector('#edCmd'); if (await passo() !== '') falha('com tudo feito o próximo passo some: ' + await passo()); await p.click('[data-aba=modelo]'); if (await p.inputValue('#m_registro') !== 'CREA 1') falha('o campo digitado logo antes de recarregar se perdeu'); }
    // quadro do que já foi medido: mesma conta da Prancha; clicar abre as Medições ou a Prancha daquele apartamento
    { await p.click('#bQuadro'); const l = await p.$$eval('.quad details[open] tbody tr', t => t.map(r => r.innerText.replace(/\s+/g, ' ').trim())); console.log('quadro:', l.join(' | ')); const n = +(await p.textContent('.quad [data-ap="101"][data-cam="cotas"]')).split(' ')[0]; if (n !== 2 || !(await p.$('.quad [data-ap="201"]'))) falha('quadro: ' + l.join(' | '));
      await p.click('.quad [data-ap="101"][data-cam="eletrica"]'); await p.waitForSelector('.quad', { state: 'detached', timeout: 5000 }).catch(() => {}); if (await p.inputValue('#cApt') !== '101' || await p.inputValue('#cCam') !== 'eletrica' || await p.$('.quad')) falha('o quadro não abriu as Medições do 101');
      await p.click('#bQuadro'); await p.click('.quad [data-ap="102"][data-ir="prancha"]'); await p.waitForSelector('.quad', { state: 'detached', timeout: 5000 }).catch(() => {}); if (await p.inputValue('#pApt') !== '102') falha('o quadro não abriu a Prancha do 102'); await p.click('[data-aba=base]'); }
    // engrenagem: as ações pouco usadas da base
    await p.click('#bMais'); const menu = await p.textContent('.mo-painel'); if (!/Trocar a planta \(DXF\)/.test(menu) || !/Acrescentar um final/.test(menu) || /Refazer o contorno/.test(menu)) falha('menu da engrenagem: ' + menu); await p.keyboard.press('Escape');
    // acrescentar um final: janela própria (sem a caixinha do navegador); número repetido avisa
    await p.click('#bMais'); await p.getByRole('button', { name: 'Acrescentar um final' }).click(); await p.fill('#nFin', '1'); await p.click('.dlg button[value=ok]');
    if (!/já existe/.test(await p.textContent('#nFinM'))) falha('final repetido não avisou'); await p.fill('#nFin', '13'); await p.click('.dlg button[value=ok]');
    await p.waitForSelector('[data-fin="13"]'); if (await p.$('.dlg')) falha('a janela do final novo não fechou');
    // levar os dados para outro aparelho: exportar, apagar tudo deste navegador, importar o arquivo
    await p.click('#bMais'); const [dlx] = await Promise.all([p.waitForEvent('download'), p.getByRole('button', { name: 'Exportar dados (arquivo)' }).click()]); const arqx = path.join(SAIDA, 'ab2-dados.json'); await dlx.saveAs(arqx);
    const dx = JSON.parse(fs.readFileSync(arqx, 'utf8')); console.log('exportado:', dx.tipoA.finais.length, 'finais,', Object.keys(dx.unidadesA).length, 'apto(s)'); if (dx.app !== 'asbuilt2' || !Object.keys(dx.unidadesA).length) falha('arquivo exportado sem planta ou medições');
    await p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const t = q.result.transaction('kv', 'readwrite'); t.objectStore('kv').clear(); t.oncomplete = ok; }; }));
    await p.reload(); await p.waitForSelector('#fDxf');
    await p.click('#bMais'); const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Importar dados (arquivo)' }).click()]); await fc.setFiles(arqx);
    await p.waitForSelector('[data-fin]'); const u2 = await p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('unidadesA'); g.onsuccess = () => ok(g.result); }; }));
    if (JSON.stringify(u2) !== JSON.stringify(dx.unidadesA)) falha('as medições não voltaram iguais na importação'); else console.log('importado: medições iguais às exportadas');
    // hidráulica: duas folhas no caderno, cada uma com o seu número; a folha avulsa pode sair com todos os sistemas
    await p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const st = q.result.transaction('kv', 'readwrite').objectStore('kv'), g = st.get('tipoA'); g.onsuccess = () => { const t = g.result, f = t.finais[0], [x, y] = f.poly[0], pt = (id, k, s) => ({ id, k, s, x: x + 0.5, y: y + 0.5, h: 50, hp: 49, final: f.final, dir: [0, 1], nome: '', conteudo: '', circ: '' });
      t.disc = Object.assign({}, t.disc, { hidraulica: { arquivo: 'h', nivel: { elev: 0 }, pontos: [pt('h1', 'agua', 'agua'), pt('h2', 'esgoto', 'esgoto')] } }); st.put(t, 'tipoA').onsuccess = () => ok(); }; }; }));
    await p.reload(); await p.waitForSelector('#edCmd'); await p.getByRole('button', { name: 'Prancha', exact: true }).click(); await p.waitForSelector('#pCv'); await p.selectOption('#pApt', { index: 0 }); const nSem = +(await p.textContent('#pCad')).match(/(\d+) folha/)[1]; await p.selectOption('#pDis', 'hidraulica');
    const fl = []; for (const v of ['agua', 'esgoto', 'todos']) { await p.selectOption('#pSis', v); fl.push([await p.getAttribute('#pNum', 'placeholder'), (await p.textContent('#pFalta')).match(/de (\d+)/)[1]].join(' ')); } console.log('folhas da hidráulica:', fl.join(', '), 'caderno', nSem);
    if (fl.map(v => v.replace(/^\d+-/, '')).join() !== 'HID-01 1,HID-02 1,HID-00 2' || nSem < 3) falha('folhas da hidráulica');
    // regulador de gás comum a dois finais: aparece nos dois, e medir num vale para o outro do mesmo pavimento
    { await p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const st = q.result.transaction('kv', 'readwrite').objectStore('kv'), g = st.get('tipoA'); g.onsuccess = () => { const t = g.result, [a, b] = t.finais, [x, y] = a.poly[0]; b.pavs = a.pavs = [1, 2];
        t.disc.gas = { arquivo: 'g', nivel: { elev: 0 }, pontos: [{ id: 'rg', k: 'regulador', x: x + 0.5, y: y + 0.5, h: 56, hp: 55, final: b.final, com: [a.final], dir: [0, 1], nome: '', conteudo: 'Regulador', circ: '' }] }; st.put(t, 'tipoA').onsuccess = () => ok(); }; }; }));
      const alt = () => p.evaluate(() => new Promise(ok => { const q = indexedDB.open('asbuilt2'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('unidadesA'); g.onsuccess = () => ok(['101', '102', '201', '202'].map(a => ((g.result[a] || {}).alturas || {}).rg ?? '-').join()); }; }));
      const medir = async (ap, v) => { await p.selectOption('#cPav', ap[0]); await p.selectOption('#cApt', ap); await p.selectOption('#cCam', 'gas'); await p.$eval('.clst', d => { d.open = true; }); const era = (await p.textContent('.clst [data-ct=rg]')).replace(/\s+/g, ''); await p.click('.clst [data-ct=rg]'); await p.waitForSelector('#cVal'); await p.fill('#cVal', v); await p.keyboard.press('Enter'); await p.waitForTimeout(400); return era; };
      await p.reload(); await p.waitForSelector('#edCmd'); await p.click('[data-aba=campo]'); await medir('101', '58'); const a1 = await alt(), era = await medir('102', '57'), a2 = await alt(); console.log('regulador comum:', a1, '→', a2);
      if (a1 !== '58,58,-,-' || !/58proj/.test(era) || a2 !== '57,57,-,-') falha('peça comum a dois apartamentos: ' + [a1, era, a2].join(' / ')); }
  } catch (e) { falha(e.message); await tela('erro').catch(() => {}); }
  if (erros.length) falha('erros na página: ' + erros.join(' | '));
  await nav.close(); srv.close(); console.log(process.exitCode ? 'Teste da tela (As-built 2): FALHOU' : 'Teste da tela (As-built 2): ok');
});
