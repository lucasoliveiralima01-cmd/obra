/* Todas as páginas da versão nova com a mesma interface: barra da esquerda, alto da página, engrenagem e nada estourando a largura.
   E o registro rápido não terminado: não abre sozinho, avisa na lista e pode ser descartado.   Rodar: node testes/padrao-ui.js */
'use strict';
process.env.LAB_GRANDE = '1';
const assert = require('assert');
const PAGS = ['index', 'index&mais=1', 'pendencias', 'pendencias#pavimentos', 'pendencias#fechadas', 'pendencias#rapido', 'painel', 'personalizacoes', 'personalizacoes#sv', 'personalizacoes#aprovar', 'planejamento', 'planejamento&aba=semana', 'planejamento&aba=mp', 'planejamento&aba=frentes',
  'almoxarifado', 'almoxarifado&aba=estoque', 'almoxarifado&aba=ceramicas', 'almoxarifado&aba=relatorios', 'risco', 'concretagem', 'fachadas', 'asbuilt2', 'conferencia', 'admin', 'listas'];
(async () => {
  const L = await require('./lab/usar.js').ligar(+process.env.LAB_N || 9), falhas = [];
  const preparar = async cel => { const c = await L.contexto('admin', cel); await c.addInitScript(() => { localStorage['obra-tutorial'] = 'nao'; localStorage['obra-versao'] = 'nova'; }); return c; };
  const end = x => { const [a, h] = x.split('#'), [pg, q] = a.split('&'); return L.url + '/novo/' + pg + '.html?obra=grande' + (q ? '&' + q : '') + (h ? '#' + h : ''); };
  await Promise.all([false, true].map(async cel => {
    const c = await preparar(cel); let padrao = null;
    for (const x of PAGS) { const p = await c.newPage(), erros = []; p.on('pageerror', e => erros.push(e.message));
      try {
        await p.goto(end(x)); await p.waitForSelector(cel ? '.cel-topo [data-sobra]' : '.topo .engrenagem'); await p.waitForTimeout(700);
        const m = await p.evaluate(cel => { const r = s => { const b = document.querySelector(s).getBoundingClientRect(); return [b.left, b.top, b.height].map(Math.round); };
          return { padrao: cel ? { topo: r('.cel-topo') } : { lado: r('.lado').concat(Math.round(document.querySelector('.lado').getBoundingClientRect().width)), topo: r('.topo'), titulo: r('.topo h1'), apoio: r('.topo p') }, sobra: document.documentElement.scrollWidth - innerWidth }; }, cel);
        padrao = padrao || m.padrao; assert.deepEqual(m.padrao, padrao, 'alto ou barra diferente das outras'); assert(m.sobra <= 0, 'passa ' + m.sobra + ' px da largura'); assert.deepEqual(erros, []);
        // celular: letra menor, campo de digitar nunca abaixo de 16 (o iPhone dá zoom) e botões do alto numa linha só
        const l = await p.evaluate(() => { const px = e => parseFloat(getComputedStyle(e).fontSize), ve = e => e.getClientRects().length; return { corpo: px(document.body), campos: [...document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file]),select,textarea')].filter(e => ve(e) && px(e) < 16).length, quebra: [...document.querySelectorAll('.acoes-cel .bt')].filter(ve).filter(b => { const g = document.createRange(); g.selectNodeContents(b); return g.getClientRects().length && Math.max(...[...g.getClientRects()].map(q => q.bottom)) - Math.min(...[...g.getClientRects()].map(q => q.top)) > 34; }).map(b => b.innerText) }; });
        assert.equal(l.corpo, cel ? 15 : 16, 'tamanho da letra'); if (cel) { assert.equal(l.campos, 0, 'campo com letra abaixo de 16'); assert.deepEqual(l.quebra, [], 'botão em duas linhas'); }
        await p.click(cel ? '.cel-topo [data-sobra]' : '.topo .engrenagem'); await p.waitForSelector('dialog[open] [data-o=sair]');
        console.log('ok', cel ? 'celular' : 'computador', x);
      } catch (e) { falhas.push([cel ? 'celular' : 'computador', x, e.message]); console.log('FALHOU', x, e.message); }
      await p.close(); }
    await c.close();
  }));
  try {
    const c = await preparar(true), p = await c.newPage(); await p.goto(end('pendencias#rapido')); await p.fill('#rTxt', 'Torneira solta'); await p.waitForTimeout(900);
    await p.goto(end('index')); await p.goto(end('pendencias')); await p.waitForSelector('#rasc'); assert.equal(await p.locator('#rTxt').count(), 0, 'o registro abriu sozinho');
    await p.click('#rasCont'); await p.waitForSelector('#rTxt'); assert.equal(await p.inputValue('#rTxt'), 'Torneira solta');
    await p.goto(end('index')); await p.goto(end('pendencias')); await p.click('#rasDesc'); await p.click('dialog[open] [data-s]'); await p.waitForSelector('#rasc', { state: 'detached' });
    await p.reload(); await p.waitForSelector('.pd'); assert.equal(await p.locator('#rasc').count(), 0, 'o descartado voltou'); console.log('ok registro não terminado');
  } catch (e) { falhas.push(['registro', e.message]); console.log('FALHOU registro', e.message); }
  await L.desligar(); console.log(falhas.length ? falhas.length + ' falhas' : 'tudo certo'); process.exit(falhas.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
