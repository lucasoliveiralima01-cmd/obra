/* Casos em que um registro poderia se perder, repetir ou ir para o lugar errado, pela tela, no laboratório (testes/lab): duas pessoas na mesma
   modificação, resposta perdida no caminho, fila sem sinal com troca de obra e de pessoa, queda no meio de salvar as listas, foto da conferência que falha e saldo com mais de
   1.000 movimentos. Rodar: node testes/perda-ui.js   (só alguns: node testes/perda-ui.js listas) */
'use strict';
const fs = require('fs'), path = require('path'), MOD = '11111111-1111-4111-8111-111111111111';
const FOTO = { name: 'foto.png', mimeType: 'image/png', buffer: fs.readFileSync(path.join(__dirname, '../icone-512.png')) };
const espera = async (f, ms = 8000) => { for (const fim = Date.now() + ms; ;) { const r = await f(); if (r || Date.now() > fim) return r; await new Promise(ok => setTimeout(ok, 150)); } };
const exige = (certo, texto) => { if (!certo) throw Error(texto); };
let L;
const abrir = async (c, u) => { const p = c.pages()[0] || await c.newPage(); await p.goto(L.url + u); await p.waitForFunction(() => window.Nuvem && !/Carregando/.test((document.querySelector('#main') || {}).innerText || ''), null, { timeout: 15000 }); return p; };
// a gravação chega ao servidor, mas a resposta se perde (só na primeira vez)
const perderResposta = async (c, alvo) => { let n = 0; await c.route(alvo, async r => { if (r.request().method() === 'POST' && !n++) { await r.fetch(); await r.abort(); } else await r.continue(); }); return () => n; };
const semEnvio = c => c.route('**/rest/v1/pendencia*', r => /POST|PATCH/.test(r.request().method()) ? r.abort() : r.continue());
const novaPendencia = async (p, ap, desc) => {
  const op = (k, v) => p.locator(`#ovlB [data-f="${k}"]` + (v ? `[data-v="${v}"]` : '')).first(), se = async l => { if (await l.count()) await l.click(); };
  await p.click('#fab'); await p.setInputFiles('#fCam', FOTO); await p.waitForSelector('#ovlB [data-ed]'); await op('pavimento', '6º pavimento').click(); await op('local_tipo', 'Apartamento').click(); await op('unidade', ap).click(); await se(op('comodo'));
  await p.selectOption('#fTipo2', { index: 1 }); await p.fill('#fDesc', desc); await se(op('disciplina', 'Pedreiro')); await se(op('responsavel')); await se(op('equipe', 'proprio')); await op('prioridade', 'alta').click();
  await p.click('#pOk'); if (!await espera(() => p.evaluate(() => document.getElementById('ovl').hidden))) throw Error('o formulário não fechou: ' + await p.innerText('#pMsg')); };
const pend = desc => L.sql(`select coalesce(string_agg(obra || ' por ' || criado_por, ', '), 'nada') from public.pendencias where descricao = '${desc}'`);

const CASOS = {
  'duas pessoas editando a mesma modificação': async () => {
    const abre = async q => { const p = await abrir(await L.contexto(q), '/personalizacoes.html?obra=modelo&p=' + MOD); await p.click('#dEd'); await p.waitForSelector('#pDesc'); return p; }, eng = await abre('eng'), adm = await abre('admin');
    await adm.fill('[data-ii="0"]', 'NÃO FECHAR'); await adm.click('#pOk'); await espera(() => L.sql(`select itens -> 0 ->> 'instrucao' from public.personalizacoes where id = '${MOD}'`) === 'NÃO FECHAR');
    await eng.fill('#pSol', 'Pedido 12'); await eng.click('#pOk'); await eng.waitForTimeout(2000);
    const [ins, sol] = L.sql(`select itens -> 0 ->> 'instrucao', coalesce(solicitante, '') from public.personalizacoes where id = '${MOD}'`).split('|');
    exige(ins === 'NÃO FECHAR', 'a edição de quem salvou por último apagou a do outro (ficou "' + ins + '")');
    exige(sol === 'Pedido 12' || await eng.locator('#pSol').inputValue().catch(() => '') === 'Pedido 12' || /Pedido 12/.test(await eng.innerText('body')), 'o que a segunda pessoa escreveu sumiu da tela e não foi gravado');
    exige(sol === 'Pedido 12' || /outra pessoa|mudou|alterou|alterada|atualizada|ana admin/i.test(await eng.innerText('body')), 'a segunda pessoa não foi avisada'); },
  'resposta perdida: receber material': async () => {
    const c = await L.contexto('almox', true), p = await abrir(c, '/almoxarifado.html?obra=modelo'), n = await perderResposta(c, '**/rest/v1/alm_movs*');
    await p.click('#bReceber'); await p.click('[data-pick]'); await p.fill('#rQ', '7'); await p.click('#rOk'); await espera(async () => n() && /não foi|sem sinal|de novo/i.test(await p.innerText('#rMsg').catch(() => 'Recebido')) || await p.locator('#okFicha').count());
    if (await p.locator('#rOk').count()) { await p.click('#rOk'); await p.waitForSelector('#okFicha').catch(() => {}); }
    exige(n() > 0, 'o teste não cortou a resposta'); const v = L.sql('select count(*) from public.alm_movs where qtd = 7'); exige(v === '1', 'gravou ' + v + ' vezes'); exige(await p.locator('#okFicha').count(), 'a tela não reconheceu que já estava gravado'); },
  'resposta perdida: modificação nova': async () => {
    const c = await L.contexto('eng'), p = await abrir(c, '/personalizacoes.html?obra=modelo'), n = await perderResposta(c, '**/rest/v1/personalizacoes*');
    await p.click('#fab'); await p.click('[data-f="pavimento"][data-v="5º pavimento"]'); await p.click('[data-f="unidade"][data-v="501"]'); await p.fill('#pTit', 'RESPOSTA PERDIDA'); await p.selectOption('[data-is="0"]', 'Reboco'); await p.selectOption('[data-io="0"]', 'Pedreiro');
    await p.click('#pOk'); await espera(async () => n() && !await p.locator('#pOk:disabled').count()); if (await p.locator('#pTit').count()) { await p.click('#pOk'); await p.waitForSelector('#pTit', { state: 'detached' }).catch(() => {}); }
    exige(n() > 0, 'o teste não cortou a resposta'); const v = L.sql("select count(*) from public.personalizacoes where titulo = 'RESPOSTA PERDIDA'"); exige(v === '1', 'gravou ' + v + ' vezes'); exige(!await p.locator('#pTit').count(), 'a tela não reconheceu que já estava gravada'); },
  'resposta perdida: pendência e comentário': async () => {
    const c = await L.contexto('eng', true); let p = await abrir(c, '/pendencias.html?obra=modelo'); const n = await perderResposta(c, '**/rest/v1/pendencias*'); await novaPendencia(p, '603', 'PERDIDA pendência'); await espera(n); await p.waitForTimeout(500);
    p = await abrir(c, '/pendencias.html?obra=modelo'); await espera(() => +L.sql("select count(*) from public.pendencia_fotos f join public.pendencias p on p.id = f.pendencia where p.descricao = 'PERDIDA pendência'"));
    exige(pend('PERDIDA pendência') === 'modelo por eng@t.com', 'pendência gravada: ' + pend('PERDIDA pendência'));
    const id = L.sql("select id from public.pendencias where descricao = 'PERDIDA pendência'"), m = await perderResposta(c, '**/rest/v1/rpc/pendencia_comentar'); p = await abrir(c, '/pendencias.html?obra=modelo&p=' + id); await p.fill('#dCom', 'PERDIDO comentário'); await p.click('#dComOk'); await espera(m); await p.waitForTimeout(500);
    await abrir(c, '/pendencias.html?obra=modelo'); await espera(() => m() > 1, 5000); await p.waitForTimeout(500); exige(m() > 0, 'o teste não cortou a resposta'); const v = L.sql("select count(*) from public.pendencia_eventos where comentario = 'PERDIDO comentário'"); exige(v === '1', 'comentário gravado ' + v + ' vezes'); },
  'fila sem sinal e troca de obra': async () => {
    const c = await L.contexto('admin', true); let p = await abrir(c, '/pendencias.html?obra=modelo'); await semEnvio(c); await novaPendencia(p, '601', 'FILA obra'); await p.waitForTimeout(500); exige(pend('FILA obra') === 'nada', 'o teste não segurou o envio');
    await c.unroute('**/rest/v1/pendencia*'); p = await abrir(c, '/pendencias.html?obra=outra'); await p.waitForTimeout(2500); const la = pend('FILA obra'); exige(la === 'nada' || la === 'modelo por admin@t.com', 'aberta na outra obra, gravou: ' + la); exige(!/FILA obra/.test(await p.innerText('#main')), 'aparece na lista da outra obra');
    await abrir(c, '/pendencias.html?obra=modelo'); await espera(() => pend('FILA obra') !== 'nada'); exige(pend('FILA obra') === 'modelo por admin@t.com', 'de volta à obra certa: ' + pend('FILA obra')); },
  'fila sem sinal e troca de pessoa': async () => {
    const c = await L.contexto('eng', true); let p = await abrir(c, '/pendencias.html?obra=modelo'); p.on('dialog', d => d.accept()); await semEnvio(c); await novaPendencia(p, '602', 'FILA pessoa'); await p.waitForTimeout(500); exige(pend('FILA pessoa') === 'nada', 'o teste não segurou o envio');
    const trocar = async q => { await p.evaluate(() => { Nuvem.sair(); }); await p.waitForSelector('#lEmail'); await L.digitar(p, q); await p.waitForFunction(() => window.Nuvem); await p.waitForTimeout(2500); };
    await p.evaluate(() => { Nuvem.sair(); }); await p.waitForSelector('#lEmail'); await c.unroute('**/rest/v1/pendencia*'); await L.digitar(p, 'pedreiro'); await p.waitForFunction(() => window.Nuvem); await p.waitForTimeout(2500);
    exige(pend('FILA pessoa') === 'nada', 'enviada com o nome de outra pessoa: ' + pend('FILA pessoa')); exige(!/FILA pessoa/.test(await p.innerText('#main')), 'quem entrou depois vê o registro do outro');
    await trocar('eng'); await espera(() => pend('FILA pessoa') !== 'nada'); exige(pend('FILA pessoa') === 'modelo por eng@t.com', 'quando a dona volta: ' + pend('FILA pessoa')); },
  'serviço do dia sem sinal, resposta perdida e troca de pessoa': async () => {
    // o PCP desta semana na obra modelo, com quatro serviços todos os dias
    L.sql(`set request.jwt.claims = '{"email": "admin@t.com"}'; insert into public.plan_versoes (id, obra, tipo, referencia, titulo, n_linhas) values ('88888888-8888-4888-8888-888888888888', 'modelo', 'pcp', current_date, 'PCP', 4) on conflict do nothing; delete from public.plan_pcp where versao = '88888888-8888-4888-8888-888888888888';
      insert into public.plan_pcp (obra, versao, ordem, frente, texto, dias) select 'modelo', '88888888-8888-4888-8888-888888888888', o, 'EQUIPE ' || o, 'SERVIÇO ' || o || ' 5º PAVIMENTO', '{0,1,2,3,4,5,6}' from generate_series(1, 5) o`);
    const banco = () => L.sql("select coalesce(string_agg(right(split_part(chave, '|', 1), 1) || ' ' || estado || coalesce(' ' || motivo, '') || ' ' || obra || ' ' || split_part(por, '@', 1), ', ' order by chave), 'nada') from public.plan_dia where obra in ('modelo', 'outra')");
    const c = await L.contexto('mestre', true, true), url = '/novo/planejamento.html?obra=modelo&aba=hoje', p = await c.newPage(), li = n => p.locator('.dodia li', { hasText: 'Equipe ' + n }), abre = async () => { await p.goto(L.url + url); await p.waitForSelector('.dodia li'); };
    await c.addInitScript(() => localStorage.setItem('obra-tutorial', '"nao"')); await abre(); await p.evaluate(() => navigator.serviceWorker.ready); await abre(); await p.waitForTimeout(1500);
    await c.setOffline(true); await abre(); exige(/Lista guardada hoje/.test(await p.innerText('.espera')), 'não disse que é a lista guardada');
    await li(1).locator('[data-e=andou]').click(); await li(2).locator('[data-nao]').click(); await p.locator('.motivos [data-k]').first().click(); await li(3).locator('[data-e=terminou]').click(); await espera(async () => await p.locator('.falta').count() === 3);
    if (process.env.PRINTS) await p.screenshot({ path: process.env.PRINTS + '-sem-sinal.png' });
    await abre(); exige(await p.locator('.falta').count() === 3, 'ao abrir de novo sem sinal, ficaram ' + await p.locator('.falta').count() + ' de 3 marcas'); exige(banco() === 'nada', 'o teste não ficou sem sinal: ' + banco());
    // fecha o Planejamento sem sinal e vai para Pendências: as marcas saem de lá
    await p.goto(L.url + '/novo/pendencias.html?obra=modelo'); await p.waitForFunction(() => window.Marcas); await c.setOffline(false); await espera(() => banco().split(',').length === 3, 15000); const tres = banco(); await espera(() => p.evaluate(() => localStorage.getItem('plan-fila') === '{}')); await abre();
    exige(/^1 andou modelo mestre, 2 parou \d\.\d modelo mestre, 3 terminou modelo mestre$/.test(tres), 'com sinal de novo gravou: ' + tres); exige(!await p.locator('.falta').count(), 'continua dizendo que falta enviar');
    // a gravação chega e a resposta se perde: manda de novo e não repete
    const n = await perderResposta(c, '**/rest/v1/plan_dia*'); await li(4).locator('[data-e=andou]').click(); await espera(n); await espera(async () => await li(4).locator('.falta').count()); exige(n() > 0, 'o teste não cortou a resposta'); await p.evaluate(() => dispatchEvent(new Event('online'))); await espera(async () => !await p.locator('.falta').count());
    exige(!await p.locator('.falta').count(), 'resposta perdida: não reconheceu que já estava gravada'); exige(L.sql("select count(*) || ' ' || max(jsonb_array_length(historico)) from public.plan_dia where chave like 'EQUIPE 4%'") === '1 0', 'resposta perdida: gravou mais de uma vez'); await c.unroute('**/rest/v1/plan_dia*');
    // marca guardada pelo mestre; outra pessoa entra no mesmo aparelho; depois a Engenharia marca outra coisa e o mestre volta
    await c.route('**/rest/v1/plan_dia*', r => r.request().method() === 'GET' ? r.continue() : r.abort()); await li(5).locator('[data-e=andou]').click(); await espera(async () => await li(5).locator('.falta').count());
    const trocar = async (q, chegou = '.dodia li') => { p.once('dialog', d => d.accept()); await p.evaluate(() => { Nuvem.sair(); }); await p.waitForSelector('#lEmail'); await L.digitar(p, q); await p.waitForSelector(chegou); await p.waitForTimeout(1500); };
    await trocar('eng'); await c.unroute('**/rest/v1/plan_dia*'); await p.evaluate(() => dispatchEvent(new Event('online'))); await p.waitForTimeout(1500); exige(banco().split(',').length === 4, 'enviada no nome de outra pessoa: ' + banco()); exige(!await p.locator('.falta').count(), 'quem entrou depois vê a marca da outra pessoa');
    await li(5).locator('[data-nao]').click(); await p.locator('.motivos [data-k]').first().click(); await espera(() => /5 parou/.test(banco())); await p.goto(L.url + '/novo/index.html?obra=modelo'); await p.waitForFunction(() => window.Marcas); await trocar('mestre', '.sem-sinal a');
    exige(/precisa da sua resposta/.test(await p.innerText('.sem-sinal')), 'o Início não avisou que a marca espera resposta'); if (process.env.PRINTS) await p.screenshot({ path: process.env.PRINTS + '-inicio-resposta.png' }); await p.click('.sem-sinal a'); await p.waitForSelector('[data-largar]');
    exige(/5 parou \S+ modelo eng/.test(banco()), 'a marca antiga passou por cima da mais nova: ' + banco()); await p.click('[data-largar]'); await espera(async () => !await p.locator('[data-largar]').count()); exige(/Não feito/.test(await li(5).innerText()), 'depois de descartar não mostra a da Engenharia'); },
  'balcão sem sinal não perde o que foi montado': async () => {
    const c = await L.contexto('almox', true); await c.addInitScript(() => localStorage.setItem('obra-tutorial', '"nao"')); const p = await c.newPage(), abre = async () => { await p.goto(L.url + '/novo/almoxarifado.html?obra=modelo'); await p.waitForSelector('#pQuem'); }; await abre();
    await c.setOffline(true); await p.waitForSelector('#tabBody .aviso'); exige(/não dá para entregar/.test(await p.innerText('#tabBody .aviso')), 'não avisou antes de preencher'); await p.click('#bNova'); await p.fill('#nNome', 'Zé Teste'); await p.click('#nOk'); await p.locator('#bMat').fill('cim'); await p.locator('#bAch [data-mat]').first().click(); await p.waitForSelector('[data-q]'); await p.fill('[data-q]', '2'); await p.locator('[data-q]').press('Tab');
    exige(await p.locator('#bOk').isDisabled(), 'deixou entregar sem sinal'); await c.setOffline(false); await abre(); exige(await p.locator('[data-q]').count() === 1 && await p.locator('[data-q]').inputValue() === '2', 'ao abrir de novo, a lista montada sumiu');
    const antes = +L.sql("select count(*) from public.alm_movs where tipo = 'saida'"); await p.click('#bOk'); await espera(() => +L.sql("select count(*) from public.alm_movs where tipo = 'saida'") > antes); exige(+L.sql("select count(*) from public.alm_movs where tipo = 'saida'") === antes + 1, 'a entrega não foi gravada uma vez'); await p.waitForTimeout(800); await abre(); exige(!await p.locator('[data-q]').count(), 'a lista entregue voltou'); },
  'conferência: caiu o sinal, saiu da página e voltou em outra tela': async () => { for (const versao of ['classica', 'nova']) {
    const c = await L.contexto('admin', true), D = 'torto no canto ' + versao, conta = () => L.sql(`select count(*) || '/' || (select count(*) from public.pendencia_fotos f join public.pendencias q on q.id = f.pendencia where q.descricao like '%${D}') from public.pendencias where descricao like '%${D}'`);
    await c.addInitScript(v => { try { localStorage['obra-versao'] = v; localStorage['obra-tutorial'] = 'nao'; localStorage['obra-versao-convite'] = '1'; } catch (e) {} navigator.mediaDevices.getUserMedia = async () => { const t = Object.assign(document.createElement('canvas'), { width: 320, height: 240 }), x = t.getContext('2d'); setInterval(() => { x.fillStyle = '#' + (Date.now() % 900 + 100); x.fillRect(0, 0, 320, 240); }, 100); return t.captureStream(10); }; }, versao);
    const p = await c.newPage(), toca = async f => { await p.click(`[data-f="${f}"]`); await p.waitForTimeout(250); }; await p.goto(L.url + '/conferencia.html?obra=modelo'); await p.waitForSelector('#cTela'); await p.selectOption('#cPav', '6º pavimento'); await p.selectOption('#cUn', '601'); await p.click('#cTela'); await p.waitForTimeout(600);
    // na conferência a pendência chega, mas a resposta se perde e o sinal acaba. Em outra tela, com sinal: a 1ª foto sobe e a 2ª não; depois ela sobe e a resposta se perde; por fim, tudo responde
    let n = 0, sinal = false; const lida = await perderResposta(c, '**/rest/v1/pendencias*'); await c.route('**/storage/v1/object/arquivos/pendencias/**', async r => { if (!sinal) return r.abort(); n++; if (n === 2) return r.abort(); if (n === 3) { await r.fetch(); return r.abort(); } return r.continue(); });
    await p.fill('#dTxt', 'não, tá ' + D); await p.press('#dTxt', 'Enter'); for (const k of [1, 2]) { await p.waitForFunction(() => (document.querySelector('.cam video') || {}).videoWidth); await p.click('[data-f="tira"]'); await p.waitForFunction(k => document.querySelectorAll('.fts img').length === k, k); } await toca('pronto'); await toca('sim');
    await espera(lida); await espera(async () => /guardada neste celular/.test(await p.innerText('#chat'))); exige(/guardada neste celular/.test(await p.innerText('#chat')), versao + ': não disse que ficou guardada'); exige(conta() === '1/0', versao + ', na conferência: ' + conta());
    await p.click('#tFim'); await toca('sim'); exige(await p.locator('#rePend').count() === 1, versao + ': o resumo não mostra que falta enviar'); await p.click('#rePend'); await p.waitForTimeout(800); exige(conta() === '1/0' && await p.isEnabled('#rePend'), versao + ', tentar sem sinal: ' + conta());
    const vi = []; sinal = true; await p.goto(L.url + '/almoxarifado.html?obra=modelo'); exige(versao === 'classica' || /novo/.test(p.url()), 'não abriu a versão ' + versao);
    for (let k = 0; k < 6 && conta() !== '1/2'; k++) { await p.waitForTimeout(1500); await p.evaluate(() => dispatchEvent(new Event('online'))); vi.push(conta()); } await p.waitForTimeout(1500);
    exige(conta() === '1/2', versao + ', pendências/fotos em outra tela: ' + vi + ',' + conta()); exige(await p.evaluate(() => Nuvem.naoEnviadas()) === 0, versao + ': a fila não esvaziou');
    exige(L.sql(`select count(*) from public.fvq_conferencias f, jsonb_array_elements(f.itens) i join public.pendencias q on q.id::text = i ->> 'pend' where q.descricao like '%${D}'`) === '1', versao + ': a ficha não aponta para a pendência'); await c.close(); } },
  'queda ao salvar as listas': async () => {
    const lista = () => L.sql("select string_agg(tipo || ' ' || valor || ' ' || extra, ';' order by tipo, valor) from public.pend_listas where valor <> 'Problema novo'"), antes = lista(), c = await L.contexto('admin'), p = await abrir(c, '/listas.html'); p.on('dialog', d => d.accept());
    // a internet cai na segunda gravação de cada tentativa: o que já foi gravado fica, o resto não chega
    let n = 0; await c.route('**/rest/v1/**', r => r.request().method() !== 'GET' && /pend_listas|\/rpc\//.test(r.request().url()) && ++n > 1 ? r.abort() : r.continue());
    await p.fill('#novo', 'Problema novo'); await p.click('#bAdd'); await p.click('#bSalvar'); await espera(async () => n && !await p.locator('#bSalvar:disabled').count()); exige(n > 0, 'o teste não viu a gravação das listas');
    exige(lista() === antes, 'itens perdidos: havia ' + antes.split(';').length + ', ficaram ' + (lista() ? lista().split(';').length : 0)); await c.unroute('**/rest/v1/**');
    if (await p.locator('#bSalvar:visible').count()) await p.click('#bSalvar'); await espera(() => L.sql("select count(*) from public.pend_listas where valor = 'Problema novo'") === '1'); exige(L.sql("select count(*) from public.pend_listas where valor = 'Problema novo'") === '1', 'com sinal de novo, o item novo não foi gravado'); exige(lista() === antes, 'a segunda gravação mudou as listas'); },
  'saldo com mais de 1.000 movimentos': async () => {
    L.sql(`set request.jwt.claims = '{"email": "admin@t.com"}'; insert into public.alm_materiais (id, obra, nome, unidade) values ('55555555-5555-4555-8555-555555555555', 'modelo', 'Prego', 'kg');
      insert into public.alm_movs (obra, material, tipo, qtd) values ('modelo', '55555555-5555-4555-8555-555555555555', 'entrada', 3000); insert into public.alm_movs (obra, material, tipo, qtd, pessoa_nome) select 'modelo', '55555555-5555-4555-8555-555555555555', 'saida', 1, 'Zé' from generate_series(1, 2300);
      insert into public.cer_pallets (id, obra, produto, serie, lote, caixas) values ('66666666-6666-4666-8666-666666666666', 'modelo', '22222222-2222-4222-8222-222222222222', 'MIL', 'L1', 900); insert into public.cer_movs (obra, pallet, tipo, pecas, funcionario_nome) select 'modelo', '66666666-6666-4666-8666-666666666666', 'entrega', 1, 'Zé' from generate_series(1, 2400)`);
    let p = await abrir(await L.contexto('almox', true), '/almoxarifado.html?obra=modelo'); const a = (await p.innerText('#main')).replace(/\s+/g, ' '); exige(/Prego.{0,60}\b700\b/.test(a), 'almoxarifado: esperado 700 kg de Prego, apareceu ' + (a.match(/Prego.{0,60}/) || ['nada'])[0]);
    await abrir(p.context(), '/ceramicas.html?obra=modelo'); await p.locator('button:visible', { hasText: 'Estoque' }).first().click(); await p.waitForTimeout(300); const s = (await p.innerText('#main')).replace(/\s+/g, ' '); exige(/MIL.{0,80}\b300\b/.test(s), 'cerâmicas: esperadas 300 caixas no pallet MIL, apareceu ' + (s.match(/MIL.{0,80}/) || [s.slice(0, 300)])[0]); }
};
(async () => {
  L = await require('./lab/usar.js').ligar(9); let ruins = 0;
  for (const [nome, caso] of Object.entries(CASOS)) { if (process.argv[2] && !nome.includes(process.argv[2])) continue;
    try { await caso(); console.log('ok      ' + nome); } catch (e) { ruins++; console.log('FALHOU  ' + nome + ': ' + e.message.split('\n')[0]); } finally { await L.fecharTudo(); } }
  await L.desligar(); if (ruins) process.exitCode = 1; else console.log('Perda de dados: nenhum caso falhou.');
})().catch(e => { console.error('FALHOU:', e); process.exit(1); });
