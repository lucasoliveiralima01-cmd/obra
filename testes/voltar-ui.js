/* O voltar do celular: fecha só a janela de cima, pergunta antes de perder o que foi escrito e não deixa entrada morta no histórico.
   Rodar: node testes/voltar-ui.js [parte do nome] */
'use strict';
const assert = require('assert'), exige = (c, t) => { if (!c) throw Error(t); }; let L;
const abrir = async (quem, pag) => { const c = await L.contexto(quem, true); await c.addInitScript(() => { localStorage['obra-tutorial'] = '"nao"'; if (!localStorage['obra-versao']) localStorage['obra-versao'] = 'nova'; });
  const p = await c.newPage(); p.erros = []; p.on('pageerror', e => /Transition/.test(e.message) || p.erros.push(e.message)); await p.goto(L.url + '/novo/index.html?obra=modelo'); await p.waitForSelector('.baixo a'); await p.goto(L.url + '/novo/' + pag); await p.waitForSelector('.cel-topo'); await p.waitForTimeout(900); return p; };
const voltar = async p => { await p.evaluate(() => history.back()); await p.waitForTimeout(700); }, onde = p => new URL(p.url()).pathname.split('/').pop() + new URL(p.url()).hash;
const perguntou = (p, t) => p.locator('dialog.folha[open]', { hasText: t }).count();
const CASOS = {
  'pendências: o registro não se perde, e sair guarda o rascunho': async () => {
    const p = await abrir('eng', 'pendencias.html?obra=modelo'); await p.evaluate(() => { location.hash = '#rapido'; }); await p.waitForSelector('#rTxt'); await p.fill('#rTxt', 'Rodapé solto na sala');
    await voltar(p); exige(await perguntou(p, 'Sair do registro'), 'não perguntou'); await p.click('dialog[open] [data-n]'); await p.waitForTimeout(400); exige(await p.inputValue('#rTxt') === 'Rodapé solto na sala', 'perdeu o texto'); exige(onde(p) === 'pendencias.html#rapido', onde(p));
    await voltar(p); exige(await perguntou(p, 'Sair do registro'), 'na segunda vez não perguntou'); await p.click('dialog[open] [data-s]'); await p.waitForSelector('#rasc'); await p.click('#rasCont'); await p.waitForSelector('#rTxt'); exige(await p.inputValue('#rTxt') === 'Rodapé solto na sala', 'o rascunho não voltou');
    await p.fill('#rTxt', ''); await voltar(p); exige(!await p.locator('#rTxt').count(), 'sem nada preenchido devia sair direto'); assert.deepEqual(p.erros, []); },
  'folha: voltar fecha; fechada no X, o voltar seguinte sai da página de uma vez': async () => {
    const p = await abrir('eng', 'pendencias.html?obra=modelo'); const abre = async () => { await p.evaluate(() => { Casca.folha({ titulo: 'Teste', html: '<input id="tt">' }); }); await p.waitForTimeout(200); };
    await abre(); await voltar(p); exige(!await p.locator('dialog[open]').count() && onde(p) === 'pendencias.html', 'não fechou só a folha');
    await abre(); await p.fill('#tt', 'escrito'); await voltar(p); exige(await perguntou(p, 'Fechar sem salvar'), 'não perguntou'); await p.click('dialog[open] [data-n]'); await p.waitForTimeout(300); exige(await p.inputValue('#tt') === 'escrito', 'perdeu'); await p.click('dialog[open] [data-fechar]'); await p.waitForTimeout(300);
    await voltar(p); await p.waitForTimeout(800); exige(onde(p) === 'index.html', 'ficou preso em ' + onde(p)); assert.deepEqual(p.erros, []); },
  'modificações: entre as abas volta para a anterior, e o formulário pergunta': async () => {
    const p = await abrir('eng', 'personalizacoes.html?obra=modelo'); await p.click('[data-aba=sv]'); await p.click('[data-aba=aprovar]'); await voltar(p); exige(await p.getAttribute('[data-aba=sv]', 'aria-current') === 'true', 'não voltou para Por serviço');
    await p.click('[data-acao=nova]:visible, .acoes-cel .bt.principal'); await p.waitForSelector('#pTit'); await p.fill('#pTit', 'Porta de correr'); await voltar(p); await p.waitForTimeout(200); exige(await p.locator('#pTit').count() === 1 && await p.inputValue('#pTit') === 'Porta de correr', 'o formulário sumiu'); assert.deepEqual(p.erros, []); }
};
(async () => { L = await require('./lab/usar.js').ligar(process.env.LAB || process.env.LAB_N || 7); let ruim = 0;
  for (const [n, f] of Object.entries(CASOS)) { if (process.argv[2] && !n.includes(process.argv[2])) continue; try { await f(); console.log('ok    ' + n); } catch (e) { ruim++; console.log('FALHA ' + n + ': ' + e.message.split('\n')[0]); } await L.fecharTudo(); }
  await L.desligar(); process.exit(ruim ? 1 : 0); })();
