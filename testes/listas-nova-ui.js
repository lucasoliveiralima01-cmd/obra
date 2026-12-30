/* Listas e regras nova no laboratório: renomear leva as pendências junto, sair sem salvar pergunta, e só o administrador entra.
   Rodar: node testes/listas-nova-ui.js */
'use strict';
const assert = require('assert'), { ligar } = require('./lab/usar.js');
(async () => {
  const L = await ligar(+(process.env.LAB || 9)); let ruim = 0;
  const abrir = async (quem, u = '') => { const c = await L.contexto(quem, true); await c.addInitScript(() => { localStorage['obra-tutorial'] = '"nao"'; localStorage['obra-versao'] = 'nova'; }); const p = await c.newPage(); p.erros = []; p.on('pageerror', e => /Transition/.test(e.message) || p.erros.push(e.message)); await p.goto(L.url + '/novo/listas.html?obra=modelo' + u); await p.waitForSelector('#main .escopo, #main .aviso'); return p; };
  const caso = async (n, f) => { try { await f(); console.log('ok   ' + n); } catch (e) { ruim++; console.log('FALHA ' + n + '\n     ' + e.message.split('\n').slice(0, 4).join('\n     ')); } };
  await caso('renomear um ofício leva todas as pendências', async () => {
    const of = L.sql("select disciplina from pendencias where disciplina is not null group by 1 order by count(*) desc limit 1").trim(), n = +L.sql(`select count(*) from pendencias where disciplina='${of}'`), tot = +L.sql('select count(*) from pendencias');
    const p = await abrir('admin', '&aba=disciplina'), i = await p.$$eval('.nm', (l, v) => l.findIndex(x => x.value === v), of); await p.locator('.nm').nth(i).fill('Ofício trocado'); await p.locator('.nm').nth(i).press('Tab');
    p.on('dialog', d => d.accept()); await p.click('#bSalvar'); await p.waitForFunction(() => document.getElementById('barra').hidden);
    assert.equal(+L.sql("select count(*) from pendencias where disciplina='Ofício trocado'"), n); assert.equal(+L.sql('select count(*) from pendencias'), tot); assert.deepEqual(p.erros, []);
  });
  await caso('sair com mudança sem salvar pergunta, e ficar mantém a mudança', async () => {
    const p = await abrir('admin', '&aba=comodo'); await p.fill('#novo', 'Cômodo de teste'); await p.click('#bAdd');
    await p.evaluate(() => { document.querySelector('[data-versao]').click(); }); await p.waitForSelector('dialog >> text=Voltar para salvar'); await p.click('dialog >> text=Voltar para salvar');
    assert.equal(await p.locator('.nm').last().inputValue(), 'Cômodo de teste'); assert.match(p.url(), /novo\/listas/);
    let nativo = 0; p.on('dialog', d => { nativo++; d.accept(); }); await p.evaluate(() => { document.querySelector('[data-versao]').click(); }); await p.click('dialog >> text="Sair sem salvar"'); await p.waitForURL(u => !/novo/.test(u.pathname)); assert.equal(nativo, 0);
  });
  for (const q of ['eng', 'mestre', 'pedreiro']) await caso(q + ' não edita as listas', async () => { const p = await abrir(q); assert.equal(await p.locator('.nm').count(), 0); assert.deepEqual(p.erros, []); });
  await L.fecharTudo(); await L.desligar(); process.exit(ruim ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
