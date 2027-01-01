/* A prancha do As-built sai igual nas duas versões: os mesmos dados viram os mesmos PDFs, comparados ponto a ponto como imagem.
   Rodar depois do painel2-ui (usa testes/arquivos/ab2-dados.json): node testes/prancha-igual-ui.js
   AB2_ANTES=<asbuilt2.html antiga, com o código dentro>: compara também com ela. Precisa do pdftoppm (poppler-utils). */
'use strict';
const fs = require('fs'), path = require('path'), http = require('http'), { execFileSync } = require('child_process');
const SITE = path.join(__dirname, 'site'), SAI = path.join(__dirname, 'arquivos'), T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };
process.argv[1] = 'prancha'; require('./ab2-nova.js'); const { chromium } = require('playwright');
const srv = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]), f = u === '/antes.html' ? process.env.AB2_ANTES : path.join(SITE, u); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); r.end(e ? '' : d); }); });
srv.listen(0, async () => {
  const nav = await chromium.launch(), U = 'http://localhost:' + srv.address().port, falha = m => { console.error('FALHOU:', m); process.exitCode = 1; };
  const gera = async (nome, url, op) => {
    const c = await nav.newContext({ acceptDownloads: true, viewport: { width: 1280, height: 860 }, locale: 'pt-BR', ...op }), p = await c.newPage(), pdf = {}; p.on('pageerror', e => falha(nome + ': ' + e.message)); p.on('dialog', d => d.accept());
    if (op && op.isMobile) await p.setViewportSize({ width: 1280, height: 860 });   // no celular não se importa: entra em tela de computador e a folha sai em tela de celular
    await p.goto(url); await p.waitForSelector('#fDxf', { state: 'attached' }); await p.click('#bMais'); const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.getByRole('button', { name: 'Importar dados (arquivo)' }).click()]); await fc.setFiles(path.join(SAI, 'ab2-dados.json'));
    await p.waitForSelector('[data-fin]'); if (op && op.isMobile) await p.setViewportSize(op.viewport); await p.click('[data-aba=prancha]'); await p.waitForSelector('#pCv');
    const baixa = async (k, b) => { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click(b)]); pdf[k] = path.join(SAI, 'igual-' + nome + '-' + k + '.pdf'); await d.saveAs(pdf[k]); };
    for (const ap of await p.$$eval('#pApt option', o => o.map(x => x.value))) { await p.selectOption('#pApt', ap); await baixa(ap, '#pPdf'); }
    await baixa('caderno', '#pCad'); await baixa('pavimento', '#pCadP'); await c.close();
    return Object.fromEntries(Object.entries(pdf).map(([k, f]) => { const base = f.slice(0, -4); execFileSync('pdftoppm', ['-r', '110', f, base]); return [k, fs.readdirSync(SAI).filter(x => x.startsWith(path.basename(base) + '-') && x.endsWith('.ppm')).sort().map(x => { const a = path.join(SAI, x), d = fs.readFileSync(a); fs.unlinkSync(a); return d; })]; })); };
  try {
    // com "#c" o ab2-nova.js não troca o endereço: abre a clássica
    const cel = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }, CLASSICA = '/asbuilt2.html#c', NOVA = '/asbuilt2.html', claro = await gera('base', U + (process.env.AB2_ANTES ? '/antes.html' : CLASSICA));
    for (const [nome, url, op] of [['classica', CLASSICA], ['nova', NOVA], ['nova-escuro', NOVA, { colorScheme: 'dark' }], ['nova-celular', NOVA, cel]]) {
      const x = await gera(nome, U + url, op); let n = 0; for (const k in claro) { if (!x[k] || x[k].length !== claro[k].length) falha(nome + ' ' + k + ': número de folhas'); else claro[k].forEach((d, i) => { n++; if (d.length < 1e6 || !d.equals(x[k][i])) falha(nome + ' ' + k + ' folha ' + (i + 1) + ': imagem diferente'); }); }
      console.log(nome + ': ' + n + ' folhas comparadas'); }
  } catch (e) { falha(e.stack); } await nav.close(); srv.close(); console.log(process.exitCode ? 'Prancha diferente.' : 'Prancha igual nas duas versões: ok'); });
