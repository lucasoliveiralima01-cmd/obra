/* Abre todas as páginas com cada cargo, no celular e no computador, no laboratório (testes/lab). Falha com: erro na página ou no servidor,
   "Carregando" que não sai, rolagem para o lado, página que devia abrir e não abre, ou página que devia ser barrada e abre.
   Rodar: node testes/telas-ui.js   (só algumas: node testes/telas-ui.js pendencias eng) */
'use strict';
const PESSOAS = ['', 'semacesso', 'admin', 'eng', 'seg', 'pedreiro', 'consulta', 'almox'], TODOS = PESSOAS.slice(2), VER = ['admin', 'eng', 'consulta'];
const PAGINAS = { index: TODOS, pendencias: ['admin', 'eng', 'seg', 'pedreiro', 'consulta'], personalizacoes: [...VER, 'pedreiro'], planejamento: TODOS, ceramicas: [...VER, 'almox'], almoxarifado: [...VER, 'almox'],
  risco: [...VER, 'seg'], concretagem: VER, fachadas: VER, asbuilt2: VER, conferencia: ['admin'], listas: ['admin'], admin: ['admin'] };
const quais = process.argv.slice(2), so = (l, x) => !quais.some(q => l.includes(q)) || quais.includes(x);
(async () => {
  const L = await require('./lab/usar.js').ligar(8), falhas = [], fila = []; let abertas = 0;
  for (const [pg, pode] of Object.entries(PAGINAS)) for (const q of PESSOAS) for (const cel of [true, false]) if (so(Object.keys(PAGINAS), pg) && so(PESSOAS, q)) fila.push([pg, q, cel, pode.includes(q)]);
  const abrir = async ([pg, q, cel, pode]) => {
    const c = await L.contexto(q, cel), p = await c.newPage(), ruins = [];
    p.on('pageerror', e => ruins.push('erro na página: ' + e.message));
    p.on('console', m => m.type() === 'error' && !/WebSocket|Failed to load resource/.test(m.text()) && ruins.push('erro na página: ' + m.text().slice(0, 200)));
    p.on('response', r => r.status() >= 400 && r.url().startsWith(L.url) && !/\/realtime\//.test(r.url()) && ruins.push('servidor respondeu ' + r.status() + ' em ' + r.url().slice(L.url.length, 140)));
    p.on('dialog', d => { ruins.push('caixa de aviso: ' + d.message()); d.dismiss(); });
    try {
      await p.goto(L.url + '/' + pg + '.html?obra=modelo');
      const estado = () => p.evaluate(() => { const v = e => e.offsetParent !== null || getComputedStyle(e).position === 'fixed'; const t = document.body.innerText;
        return { preso: [...document.querySelectorAll('body *')].filter(e => !e.children.length && /^\s*(Carregando|Verificando)/.test(e.textContent) && v(e) && e.getClientRects().length).map(e => e.textContent.trim())[0],
          login: !!document.querySelector('#lEmail'), semLiberacao: /ainda não (foi liberad|tem acesso)|não foi liberad|aguarde.{0,40}liberar/i.test(t), barrada: /Sem acesso a esta (ferramenta|obra)|Só administradores/.test(t), dentro: !!window.Nuvem, texto: t.replace(/\s+/g, ' ').slice(0, 160) }; });
      let e; for (let i = 0; i < 60; i++) { e = await estado().catch(() => ({ preso: 'página recarregando' })); if (e.login || e.semLiberacao || e.barrada) e.preso = null; else if (e.preso || !e.dentro) { await p.waitForTimeout(200); continue; } break; }
      if (pode) await p.waitForTimeout(400), e = await estado();   // o que aparece depois da primeira leitura
      if (e.preso) ruins.push('ficou em "' + e.preso + '"');
      const certo = !q ? e.login : q === 'semacesso' ? e.semLiberacao : pode ? e.dentro && !e.barrada && !e.login : e.barrada && !e.login;
      if (!certo) ruins.push((pode ? 'devia abrir' : 'devia ser barrada com a mensagem certa') + ' e apareceu: ' + e.texto);
      const sobra = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (sobra > 1) ruins.push('rola ' + sobra + ' px para o lado');
      if (ruins.length && process.env.FOTOS) await p.screenshot({ path: process.env.FOTOS + '/' + pg + '-' + (q || 'semlogin') + (cel ? '-cel' : '-pc') + '.png' });
    } catch (e) { ruins.push(e.message.split('\n')[0]); }
    await c.close(); abertas++; for (const r of new Set(ruins)) falhas.push(pg + ', ' + (q || 'sem login') + ', ' + (cel ? 'celular' : 'computador') + ': ' + r);
  };
  await Promise.all([1, 2, 3].map(async () => { for (let x; (x = fila.shift());) await abrir(x); }));
  await L.desligar();
  if (falhas.length) { console.error('FALHOU:\n' + falhas.sort().join('\n')); process.exitCode = 1; } else console.log('Telas: ' + abertas + ' aberturas (páginas x cargos x celular e computador) sem erro.');
})().catch(e => { console.error('FALHOU:', e); process.exit(1); });
