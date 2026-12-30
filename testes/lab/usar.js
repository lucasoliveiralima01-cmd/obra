/* Liga o laboratório e entra no site como cada pessoa. const L = await require('./lab/usar.js').ligar(8);  no fim: await L.desligar() */
'use strict';
const { spawn, execFileSync } = require('child_process'), path = require('path'), { chromium, devices } = require('playwright');
exports.ligar = async n => {
  const url = 'http://localhost:44' + n + '0', lab = spawn('node', [path.join(__dirname, 'lab.js'), n, process.env.LAB_SITE || path.join(__dirname, '../..')], { stdio: ['ignore', 'pipe', 'inherit'] }); let dito = '';
  await new Promise((ok, ruim) => { lab.stdout.on('data', d => { dito += d; if (/pronto:/.test(dito)) ok(); }); lab.on('exit', () => ruim(Error('o laboratório não ligou: ' + dito))); });
  const bd = dito.match(/banco: (\S+)/)[1], nav = await chromium.launch(), sessoes = {};
  const sql = q => execFileSync('sudo', ['-u', 'postgres', 'psql', '-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-d', bd], { input: q, encoding: 'utf8' }).trim();
  // o PostgREST sobe em paralelo: espera a primeira resposta
  for (let i = 0; i < 60 && !(await fetch(url + '/rest/v1/banco_versao').then(r => r.status < 500, () => false)); i++) await new Promise(ok => setTimeout(ok, 250));
  // contexto novo com a pessoa já dentro (o login pela tela é feito uma vez por pessoa)
  const contexto = async (quem, celular, semSinal) => {   // semSinal: liga o sw.js, para abrir sem internet
    const base = { ...(celular ? devices['Pixel 7'] : { viewport: { width: 1366, height: 768 } }), locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', serviceWorkers: 'block' };
    const entrar = async () => { const c = await nav.newContext(base), p = await c.newPage(); await p.goto(url + '/index.html'); await digitar(p, quem); await p.waitForFunction(() => window.Nuvem || /ainda não|sem acesso|liberad/i.test(document.body.innerText), null, { timeout: 20000 }); const s = await c.storageState(); await c.close(); return s; };
    const c = await nav.newContext({ ...base, serviceWorkers: semSinal ? 'allow' : 'block', storageState: quem ? await (sessoes[quem] ||= entrar()) : undefined }); c.setDefaultTimeout(10000); return c; };
  const digitar = async (p, quem) => { await p.fill('#lEmail', quem + '@t.com'); await p.fill('#lSenha', 'teste'); await p.click('#lOk'); };
  const desligar = async () => { await nav.close(); lab.removeAllListeners('exit'); await new Promise(ok => { lab.on('exit', ok); lab.kill(); }); };
  const fecharTudo = () => Promise.all(nav.contexts().map(c => c.close()));
  return { url, sql, contexto, digitar, fecharTudo, desligar };
};
