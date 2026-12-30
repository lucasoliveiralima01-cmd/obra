/* Conferências nas duas versões, no laboratório: a mesma conversa (voz, digitado, toque, foto e pendência) tem de dar a mesma fala,
   as mesmas respostas e os mesmos registros. Rodar: node testes/conferencia-ui.js [laboratório]
   CONF_ANTES=<conferencia.html antiga>: compara também com a página de antes do motor único, inclusive o desenho da tela. */
'use strict';
const assert = require('assert'), fs = require('fs');
// aparelho de mentira: voz que termina na hora, microfone que "ouve" o que o teste diz, câmera de desenho e sorteio igual nas duas
const APARELHO = () => {
  try { localStorage['obra-tutorial'] = 'nao'; localStorage['obra-versao-convite'] = '1'; } catch (e) { return; }
  let s = 7; Math.random = () => (s = s * 16807 % 2147483647) / 2147483647; window.FALAS = [];
  Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [], cancel() {}, addEventListener() {}, speak(u) { window.FALAS.push(u.text); setTimeout(() => u.onend && u.onend(), 5); } } });
  window.SpeechRecognition = window.webkitSpeechRecognition = class { start() { window.MIC = this; } abort() { if (window.MIC === this) window.MIC = null; } };
  window.dizer = t => { const m = window.MIC; m.onresult({ results: [Object.assign([{ transcript: t }], { isFinal: true })] }); };
  navigator.mediaDevices.getUserMedia = async () => { const c = Object.assign(document.createElement('canvas'), { width: 640, height: 480 }), x = c.getContext('2d'); setInterval(() => { x.fillStyle = '#' + (Date.now() % 900 + 100); x.fillRect(0, 0, 640, 480); }, 100); return c.captureStream(10); };
};
(async () => {
  const L = await require('./lab/usar.js').ligar(+process.argv[2] || 7), antes = process.env.CONF_ANTES && fs.readFileSync(process.env.CONF_ANTES, 'utf8');
  const limpa = t => t.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'ID').replace(/blob:[^"]+/g, 'FOTO').replace(/\d\d\/\d\d\/\d{4},? (às )?\d\d:\d\d/g, 'DATA').replace(/número \d+|#\d+|Pendência \d+/g, 'NUMERO');
  async function roteiro(versao, html) {
    L.sql(`delete from public.fvq_conferencias; delete from public.pendencias where observacoes like 'Registrada na conferência%'`);
    const c = await L.contexto('admin', true); await c.addInitScript(APARELHO); await c.addInitScript(v => { try { localStorage['obra-versao'] = v; } catch (e) {} }, versao);
    if (html) await c.route('**/conferencia.html*', r => r.fulfill({ contentType: 'text/html', body: html }));
    const p = await c.newPage(), erros = [], telas = [], tela = async () => telas.push(limpa(await p.innerHTML('#main'))); p.on('pageerror', e => erros.push(e.message));
    await p.goto(L.url + '/conferencia.html?obra=modelo'); await p.waitForSelector('#cVoz'); assert.equal(p.url().includes('/novo/'), versao === 'nova');
    await tela(); await p.click('#cTela'); assert(!await p.$('#chat'), 'começou sem pavimento');
    await p.click('[data-m="forro-drywall"]'); await p.selectOption('#cPav', '4º pavimento'); await p.selectOption('#cUn', '402'); await tela();
    if (versao === 'nova') { const t = await p.innerText('#cMod'); assert(/402 é modificado/.test(t) && /Fechar com bloco/.test(t), 'sem aviso de modificado: ' + t); await p.selectOption('#cUn', '403'); assert.equal((await p.innerText('#cMod')).trim(), ''); await p.selectOption('#cUn', ''); assert(/1 apartamento modificado/.test(await p.innerText('#cMod'))); await p.selectOption('#cUn', '402'); }
    const modo = m => p.waitForFunction(m => window.__CONF.estado().MODO === m, m), estado = () => p.evaluate(() => { const { C } = window.__CONF.estado(); return Object.fromEntries(Object.entries(C.res).map(([k, x]) => [k, x.st + (x.valor != null ? ' ' + x.valor : '') + (x.desc ? ' ' + x.desc : '')])); });
    const voz = async t => { await p.waitForFunction(() => window.MIC); await p.evaluate(t => window.dizer(t), t); await p.waitForTimeout(60); await tela(); }, digita = async t => { await p.waitForFunction(() => window.MIC); await p.fill('#dTxt', t); await p.press('#dTxt', 'Enter'); await p.waitForTimeout(60); }, toca = async f => { await p.waitForFunction(() => window.MIC); await p.click(`[data-f="${f}"]`); await p.waitForTimeout(60); };
    await p.click('#cVoz'); await p.waitForSelector('#atual'); await tela();
    await voz('ficou bom mas tem uma trinca'); assert.deepEqual(await estado(), {}, 'elogio com defeito virou resposta');
    await voz('sim, não tem problema'); assert.equal((await estado()).esperas, 'ok');
    await digita('tá certo'); await voz('oito milímetros'); await modo('foraTol'); await voz('sim'); await modo('foto'); await p.waitForFunction(() => (document.querySelector('.cam video') || {}).videoWidth);
    await voz('tira'); await p.waitForSelector('.fts img'); await voz('pronto'); await modo('confirmaPend'); await toca('sim'); await p.waitForFunction(() => window.__CONF.estado().C.res.nivel?.pend); await modo('pergunta');
    await voz('não fecha a emenda do canto'); await modo('foto'); await toca('sem foto'); await modo('pergunta'); assert.equal((await estado()).juntas, 'nc Não fecha a emenda do canto');
    await toca('não se aplica'); await toca('pula'); await voz('volta'); await digita('quanto falta'); await voz('pausa'); await modo('pausa'); await toca('continuar'); await modo('pergunta'); await voz('repete');
    await voz('o resto tá tudo ok'); await modo('confirmaResto'); await voz('sim'); await modo('fim'); await p.waitForSelector('#nova'); await p.waitForTimeout(1200); await tela();
    // sem foto não termina: cobra no resumo, e com a foto (aqui da galeria) a conferência fecha
    const st = () => L.sql(`select status || ' ' || coalesce(resumo ->> 'foto', '0') from public.fvq_conferencias`); assert.equal(st(), 'andamento 1'); assert(/Falta a foto/.test(await p.innerText('#main')));
    await p.click('[data-foto]'); await modo('foto'); const [esc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-f="galeria"]')]); await esc.setFiles(__dirname + '/../icone-512.png'); await p.waitForSelector('.fts img'); await toca('pronto'); await modo('confirmaPend'); await voz('só anota'); await modo('fim'); await p.waitForTimeout(1500); assert.equal(st(), 'concluida 0'); await tela();
    const r = { falas: await p.evaluate(() => window.FALAS.map(x => x.replace(/número \d+/, 'NUMERO'))), estado: await estado(), erros,
      ficha: JSON.parse(L.sql(`select jsonb_build_object('itens', (select jsonb_agg(i - 'em' - 'pend' - 'pnum' - 'fotos' || jsonb_build_object('nfotos', jsonb_array_length(coalesce(i -> 'fotos', '[]')))) from jsonb_array_elements(itens) i), 'resumo', resumo, 'st', status, 'un', unidade, 'pav', pavimento, 'modo', modo) from public.fvq_conferencias`)),
      pend: L.sql(`select descricao, unidade, comodo, disciplina, tipo, prioridade, observacoes, (select count(*) from public.pendencia_fotos f where f.pendencia = p.id) from public.pendencias p where observacoes like 'Registrada na conferência%'`), telas };
    await p.click('#nova'); await p.click('[data-h]'); await p.waitForTimeout(400); r.guardada = limpa(await p.innerText(versao === 'nova' ? 'dialog' : '#ovl')); telas.push(limpa(await p.innerHTML('body'))); assert(/emenda do canto/.test(r.guardada)); await c.close(); assert.deepEqual(erros, []); return r;
  }
  try {
    const cl = await roteiro('classica'), nv = await roteiro('nova'); const AVISO = ' Atenção: este apartamento é modificado. Confira pela modificação, não pela planta padrão.';
    assert(nv.falas[0].endsWith(AVISO), 'não falou do modificado: ' + nv.falas[0]); nv.falas[0] = nv.falas[0].slice(0, -AVISO.length);
    for (const k of ['falas', 'estado', 'ficha', 'pend']) assert.deepEqual(nv[k], cl[k], k + ' diferente entre as versões'); assert.equal(cl.pend.split('\n').length, 1); assert(/\|1$/.test(cl.pend), 'pendência sem foto: ' + cl.pend);
    console.log('ok  mesma conversa nas duas versões: ' + cl.falas.length + ' falas, ' + cl.ficha.itens.length + ' itens, 1 pendência com foto, aviso de modificado só na nova');
    if (antes) { const an = await roteiro('classica', antes); an.telas[an.telas.length - 1] = an.telas.at(-1).replace(/<script>[^]*?<\/script>/g, ''); cl.telas[cl.telas.length - 1] = cl.telas.at(-1).replace(/<script[^]*?<\/script>/g, ''); an.telas[an.telas.length - 1] = an.telas.at(-1).replace(/<script[^]*?<\/script>/g, '');
      for (const t of [cl.telas, an.telas]) t[t.length - 1] = t.at(-1).trim(); assert.deepEqual(cl, an); console.log('ok  clássica igual à de antes: ' + an.telas.length + ' telas, letra por letra'); }
  } catch (e) { console.error('FALHOU:', e.message.slice(0, 3000)); process.exitCode = 1; } finally { await L.desligar(); }
})();
