/* Teste da abertura sem sinal (nuvem.js, vale para todas as páginas), com o Supabase trocado por um de mentira que não responde.
   Quem já entrou no aparelho abre sem senha; sessão negada pelo servidor (sai do aparelho) e aparelho novo pedem a senha.
   Rodar: testes/montar-teste.sh && node testes/sinal-ui.js */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), { chromium } = require('playwright');
const SITE = path.join(__dirname, 'site'), tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const srv = http.createServer((q, r) => { const f = path.join(SITE, q.url.split('?')[0]); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': tipos[path.extname(f)] || 'application/octet-stream' }); r.end(e ? '' : d); }); });
// getSession demora 8 s (o de verdade, uns 25) e volta sem sessão; negada: volta logo e apaga a sessão, como o Supabase faz
const falso = negada => `window.supabase = { createClient: () => { const nada = new Proxy(function () {}, { get: (o, k) => k === 'then' ? ok => ok({ data: null, error: { message: 'Failed to fetch' } }) : nada, apply: () => nada });
  return new Proxy({ auth: { storageKey: 'sessao', onAuthStateChange() {}, getSession: () => new Promise(ok => setTimeout(() => { ${negada ? "localStorage.removeItem('sessao');" : ''} ok({ data: { session: null } }); }, ${negada ? 200 : 8000})) } }, { get: (o, k) => k in o ? o[k] : nada }); } };`;
srv.listen(0, async () => {
  const nav = await chromium.launch();
  const caso = async (nome, guardar, negada, senha) => {
    const p = await (await nav.newContext()).newPage(); await p.route(/supabase\.js$/, r => r.fulfill({ contentType: 'text/javascript', body: falso(negada) }));
    await p.route(/\/config\.js$/, r => r.fulfill({ contentType: 'text/javascript', body: "window.MAPA_CONFIG = { supabaseUrl: 'https://x.invalid', supabaseAnonKey: 'x' };" }));
    await p.addInitScript(g => { for (const [k, v] of g) localStorage.setItem(k, v); }, guardar);
    const t = Date.now(); await p.goto('http://localhost:' + srv.address().port + '/asbuilt2.html?obra=teste');
    const viu = await Promise.race([p.waitForSelector('#fDxf', { timeout: 15000 }).then(() => 'abriu'), p.waitForSelector('input[type=password]', { timeout: 15000 }).then(() => 'pede a senha')]).catch(() => 'nada'), s = (Date.now() - t) / 1000;
    const ok = viu === (senha ? 'pede a senha' : 'abriu') && (senha || s < 6); if (ok && !senha) { await p.waitForTimeout(8500 - s * 1000); if (await p.isVisible('input[type=password]')) { console.error('FALHOU:', nome, 'pediu a senha depois de abrir'); process.exitCode = 1; } }
    if (!ok) process.exitCode = 1; console.log((ok ? '' : 'FALHOU: ') + nome + ':', viu, 'em', s.toFixed(1), 's'); };
  const sessao = ['sessao', JSON.stringify({ refresh_token: 'r', user: { email: 'ana@teste' } })], acesso = ['mr_acesso_ana@teste', JSON.stringify({ perfil: 'engenharia', oficios: [], obras: ['teste'] })];
  await Promise.all([caso('sinal ruim, já entrou neste aparelho', [sessao, acesso]), caso('sessão negada pelo servidor', [sessao, acesso], true, true), caso('aparelho novo', [], false, true)]);
  await nav.close(); srv.close(); console.log(process.exitCode ? 'Abertura sem sinal: FALHOU' : 'Abertura sem sinal: ok');
});
