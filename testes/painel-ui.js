/* Teste da tela do as-built num navegador de verdade (Chromium, sem janela), no site de teste em modo local.
   Faz o caminho de quem usa: Preparar (IFCs de exemplo) → Salvar → Campo → apto 01 → toca na parede de divisa,
   informa a medida real → a parede se move → gera a prancha PDF.
   Uso: testes/montar-teste.sh && node testes/painel-ui.js   (grava as telas em testes/arquivos/) */
'use strict';
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const SITE = path.join(__dirname, 'site'), SAIDA = path.join(__dirname, 'arquivos');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.ifc': 'text/plain', '.webmanifest': 'application/json' };

function servidor() {
  return new Promise(ok => { const s = http.createServer((req, res) => { const f = path.join(SITE, decodeURIComponent(req.url.split('?')[0])); if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }); s.listen(0, () => ok(s)); });
}
// área desenhada do apartamento (GEO.bb da tela), calculada aqui com os mesmos módulos e os mesmos IFCs
async function enquadramento(pos) {
  require('../ifc-leitor.js'); require('../asbuilt-extrator.js'); require('../asbuilt-prancha.js'); const X = globalThis.AsBuiltExtrator, AP = globalThis.AsBuiltPrancha;
  const ler = f => globalThis.IFCReader.readIFC(fs.readFileSync(path.join(SITE, 'exemplos', f), 'utf8'), {});
  const arq = await ler('exemplo-arq.ifc'), ele = await ler('exemplo-ele.ifc'); const L = X.niveis(arq);
  const m = X.montarPavimento(X.planta(arq, L[0], {}), [], (await X.lerDisciplina(ele, L, 'eletrica', {})).por.get(L[0].num), {});
  return AP.montarApto(Object.assign({}, m.base, { pontos: m.pontos.eletrica, niveis: [{ id: 'dis', elev: 0 }] }), pos, null, {}).bb;
}
const falha = m => { console.error('FALHOU: ' + m); process.exitCode = 1; };

(async () => {
  if (!fs.existsSync(path.join(SITE, 'asbuilt.html'))) throw new Error('Rode antes: testes/montar-teste.sh');
  fs.mkdirSync(SAIDA, { recursive: true });
  const srv = await servidor(), url = 'http://localhost:' + srv.address().port + '/';
  const nav = await chromium.launch(), p = await nav.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const erros = []; p.on('pageerror', e => erros.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/sw\.js|404/.test(m.text())) erros.push(m.text()); });
  const tela = n => p.screenshot({ path: path.join(SAIDA, n + '.png') });
  try {
    await p.goto(url + 'asbuilt.html'); await p.getByRole('button', { name: 'Preparar' }).click();
    // 1. preparar: os dois IFCs de exemplo
    await p.setInputFiles('#iArqs', ['exemplo-arq.ifc', 'exemplo-ele.ifc'].map(f => path.join(SITE, 'exemplos', f)));
    const cats = { 'exemplo-arq.ifc': 'arq', 'exemplo-ele.ifc': 'eletrica' };
    for (const [i, nome] of Object.keys(cats).entries()) await p.selectOption(`[data-cat="${i}"]`, cats[nome]);
    await p.click('#iExt'); await p.waitForSelector('#iSalvar', { timeout: 60000 }); await tela('1-preparar');
    await p.click('#iSalvar'); await p.waitForFunction(() => /salvos/.test(document.getElementById('toast').textContent), null, { timeout: 30000 });
    // 2. campo: apartamento 01
    await p.getByRole('button', { name: 'Campo' }).click();
    const aps = await p.$$eval('[data-pos]', b => b.map(x => x.dataset.pos)); if (aps.join() !== '01,02,03,04') falha('apartamentos: ' + aps.join());
    await p.click('[data-pos="01"]'); await p.waitForSelector('#cv'); await tela('2-campo-apto01');
    // 3. toca na parede de divisa (x = 5,0 m; y = 2,2 m, longe das tomadas). A vista enquadra o desenho (bb do apartamento).
    const cv = await p.$('#cv'), r = await cv.boundingBox();
    const bbApto = await enquadramento('01');   // o mesmo cálculo da tela (o desenho é enquadrado no apartamento)
    const s = Math.min((r.width - 40) / (bbApto[2] - bbApto[0]), (r.height - 40) / (bbApto[3] - bbApto[1])), cx = (bbApto[0] + bbApto[2]) / 2, cy = (bbApto[1] + bbApto[3]) / 2;
    await p.mouse.click(r.x + r.width / 2 + (5.0 - cx) * s, r.y + r.height / 2 - (2.2 - cy) * s);
    await p.waitForSelector('#wMed', { timeout: 5000 }).catch(() => falha('o toque na divisa não abriu a ficha da parede'));
    const proj = await p.$eval('[data-lado][aria-pressed="true"]', b => b.textContent); console.log('medida de projeto:', proj);
    if (!/468/.test(proj)) falha('medida interna de projeto esperada 468 cm (face da divisa à face da parede oeste, com revestimento): ' + proj);
    await p.fill('#wMed', '465'); const des = await p.inputValue('#wDes'); if (des !== '3') falha('deslocamento calculado ' + des + ' (esperado 3)');
    await tela('3-ficha-parede'); await p.click('#wOk');
    await p.waitForFunction(() => /Parede deslocada 3 cm/.test(document.getElementById('toast').textContent), null, { timeout: 5000 }).catch(() => falha('não salvou a parede'));
    await tela('4-parede-movida');
    // 4. prancha
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#cPdf')]);
    const pdf = path.join(SAIDA, 'prancha-01.pdf'); await dl.saveAs(pdf); const tam = fs.statSync(pdf).size; console.log('prancha:', tam, 'bytes'); if (tam < 5000) falha('prancha muito pequena');
    // 5. prancha arquitetônica: a parede movida muda a medida do cômodo
    await p.getByRole('button', { name: 'Pranchas' }).click(); await p.waitForSelector('#pArq');
    const [dl2] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), p.click('#pArq')]);
    const pdf2 = path.join(SAIDA, 'arquitetonico-01.pdf'); await dl2.saveAs(pdf2);
    const msgA = await p.textContent('#pMsg'); console.log('arquitetônico:', msgA);
    if (!/[1-9]\d* medida\(s\) diferente/.test(msgA)) falha('a parede movida devia mudar uma medida do cômodo: ' + msgA);
  } catch (e) { falha(e.message); await tela('erro').catch(() => {}); }
  if (erros.length) falha('erros na página: ' + erros.join(' | '));
  await nav.close(); srv.close();
  console.log(process.exitCode ? 'Teste da tela: FALHOU' : 'Teste da tela: ok (telas em ' + SAIDA + ')');
})();
