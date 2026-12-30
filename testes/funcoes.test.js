/* Testes das funções do Supabase (avisos e cópia de segurança), com banco, arquivos e envio de mentira. Rodar: node --test testes/*.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), { stripTypeScriptTypes } = require('node:module');
const HOJE = new Date().toISOString().slice(0, 10);

// banco de mentira: como o de verdade, nunca devolve mais de 1.000 linhas por pedido
function consulta(M, t) {
  let ls = (M.tabelas[t] || []).slice(), de = 0, ate = 999, acao = null; const F = f => { ls = ls.filter(f); return q; }, erro = M.quebra === t ? { message: 'tabela fora do ar' } : null;
  const q = { select: () => q, order: () => q, or: () => q, like: (c, v) => F(l => String(l[c]).startsWith(v.replace(/%.*/, ''))), eq: (c, v) => F(l => c.split('.').reduce((o, k) => o[k], l) === v), gte: (c, v) => F(l => l[c] >= v), is: (c, v) => F(l => (l[c] ?? null) === v), in: (c, v) => F(l => v.includes(l[c])),
    not: (c, op, v) => F(l => op === 'in' ? !v.slice(1, -1).split(',').includes(l[c]) : l[c] != null), lt: (c, v) => F(l => l[c] < v), range: (a, b) => { de = a; ate = Math.min(b, a + 999); return q; },
    insert: l => { acao = () => (M.tabelas[t] ||= []).push(l); return q; }, delete: () => { acao = () => { M.tabelas[t] = M.tabelas[t].filter(l => !ls.includes(l)); }; return q; },
    maybeSingle: async () => ({ data: ls[0] || null, error: erro }), then: (ok, f) => Promise.resolve().then(() => { if (acao && !erro) acao(); return { data: erro ? null : ls.slice(de, ate + 1), error: erro }; }).then(ok, f) };
  return q;
}
function ligar(nome, M) {
  M.enviados = []; M.arquivos ||= {}; M.passos = []; M.chamadas = [];
  const pasta = { list: async (px, { offset }) => { const v = new Map(); for (const c in M.arquivos) if (!px || c.startsWith(px + '/')) { const r = px ? c.slice(px.length + 1) : c, i = r.indexOf('/'); v.set(i < 0 ? r : r.slice(0, i), i < 0 ? { name: r, id: c, created_at: (M.datas || {})[c] || '2020-01-01', metadata: { size: 1 } } : { name: r.slice(0, i), id: null }); } return { data: [...v.values()].slice(offset, offset + 1000), error: null }; },
    upload: async (c, b) => { M.passos.push('sobe ' + c); if (M.semEspaco) return { error: new Error('sem espaço') }; M.arquivos[c] = await b.text(); return { error: null }; }, remove: async cs => { M.passos.push('apaga ' + cs.join(' ')); cs.forEach(c => delete M.arquivos[c]); return { error: null }; } };
  const env = { AVISO_SEGREDO: 's', VAPID_PUBLIC: 'x', VAPID_PRIVATE: 'x' }; let atende;
  const src = stripTypeScriptTypes(fs.readFileSync(path.join(__dirname, '../supabase/functions', nome, 'index.ts'), 'utf8')).replace(/^import .*$/gm, '');
  new Function('Deno', 'createClient', 'webpush', 'fetch', 'console', src)({ env: { get: k => env[k] }, serve: f => { atende = f; } }, () => ({ from: t => consulta(M, t), storage: { from: () => pasta }, rpc: async n => ({ data: (M.rpc || {})[n] || [], error: null }) }),
    { setVapidDetails() {}, sendNotification: async (s, t) => { M.enviados.push({ para: s.endpoint, ...JSON.parse(t) }); } }, async (u, o) => { M.chamadas.push([u, o.body && JSON.parse(o.body)]); return { status: M.siteAntigo ? 404 : 200 }; }, { ...console, error() {}, warn() {} });
  return async corpo => { const r = await atende(new Request('http://x', { method: 'POST', headers: { 'x-aviso-segredo': 's' }, body: JSON.stringify(corpo) })); return { status: r.status, ...(await r.json()) }; };
}
const pessoa = (email, perfil, disciplinas = [], obras = ['m']) => ({ email, perfil, disciplinas, obras });
const obra = mais => { const membros = [pessoa('adm', 'admin', [], []), pessoa('eng', 'engenharia'), pessoa('seg', 'seguranca'), pessoa('ped', 'campo', ['Pedreiro']), pessoa('ele', 'campo', ['Eletricista']), pessoa('fora', 'campo', ['Pedreiro'], ['outra'])];
  return { tabelas: { membros, obras: [{ id: 'm', nome: 'Modelo' }], push_inscricoes: membros.map(m => ({ endpoint: m.email, email: m.email })).concat({ endpoint: 'saiu', email: 'saiu' }), pendencias: [], pend_funcionarios: [{ id: 'f1', email: 'saiu' }, { id: 'f2', email: 'ped' }], ...mais } }; };
const pend = o => ({ id: 'p', obra: 'm', numero: 7, status: 'aberta', disciplina: 'Pedreiro', prioridade: 'media', tipo: 'Fissura', criado_por: 'eng', seguranca: false, excluida_em: null, ...o });
const foi = M => [...new Set(M.enviados.map(e => e.para))].sort().join(' ');

test('aviso de pendência: só para quem pode ver, e o de quem saiu vai para o ofício e a Engenharia', async () => {
  const caso = async (p, ev, para, texto) => { const M = obra({ pendencias: [pend(p)] }); await ligar('notificar', M)({ tipo: 'evento', evento: { pendencia: 'p', ...ev } }); assert.strictEqual(foi(M), para); if (texto) assert.match(M.enviados[0].title + M.enviados[0].body, texto); };
  const nova = { acao: 'criada', para: 'aberta', por: 'x' };
  await caso({}, nova, 'ped'); await caso({ responsavel: 'f2' }, nova, 'ped'); await caso({ responsavel: 'f1', responsavel_nome: 'Zé' }, nova, 'adm eng ped', /Zé não tem mais acesso/);
  await caso({ responsavel: 'f2', disciplina: 'Eletricista' }, nova, 'adm ele eng', /não tem mais acesso/); await caso({ criado_por: 'saiu' }, { acao: 'status', de: 'avaliacao', para: 'recusada', por: 'eng' }, '');
  await caso({ seguranca: true, status: 'avaliacao' }, { acao: 'status', de: 'aberta', para: 'avaliacao', por: 'eng' }, 'seg', /segurança para avaliar #7/);
});
test('reinspeção “continua”: um aviso por andar e pessoa no dia, com quem ainda não foi avisado', async () => {
  const E = (id, p) => ({ id, pendencia: p.id, acao: 'reinspecao', para: 'continua', por: 'eng', em: new Date().toISOString(), pendencias: p });
  const a = pend({ id: 'a', pavimento: '3º' }), b = pend({ id: 'b', pavimento: '3º' }), c = pend({ id: 'c', pavimento: '3º', disciplina: 'Eletricista' }), d = pend({ id: 'd', pavimento: '4º' }), evs = [E(1, a), E(2, b), E(3, c), E(4, d)];
  const M = obra({ pendencias: [a, b, c, d], pendencia_eventos: evs }), f = ligar('notificar', M), quem = [];
  for (const evento of evs) { M.enviados.length = 0; await f({ tipo: 'evento', evento }); quem.push(foi(M)); } assert.deepStrictEqual(quem, ['ped', '', 'ele', 'ped']);
  M.enviados.length = 0; await f({ tipo: 'evento', evento: { pendencia: 'a', acao: 'status', de: 'corrigida', para: 'aberta', comentario: 'Continua pendente na reinspeção', por: 'eng' } }); assert.strictEqual(foi(M), '', 'sem o segundo aviso, de reprovada');
});
test('modificação: alterada avisa só o serviço que mudou; cancelada avisa as equipes e quem leu', async () => {
  const p = { id: 'a', obra: 'm', unidade: '301', titulo: 'Porta', status: 'aprovada', itens: [{ servico: 'Reboco', oficio: 'Pedreiro' }, { servico: 'Luz', oficio: 'Eletricista' }] }; let M = obra(), f = ligar('notificar', M);
  await f({ tipo: 'personalizacao', p }); assert.strictEqual(foi(M), 'ele ped');
  M.enviados.length = 0; await f({ tipo: 'personalizacao', p, mudou: [{ servico: 'Luz', oficio: 'Eletricista', instrucao: 'x' }] }); assert.strictEqual(foi(M), 'ele'); assert.match(M.enviados[0].body, /de novo/);
  M.enviados.length = 0; await f({ tipo: 'pers_cancelada', p: { ...p, itens: p.itens.slice(1) }, leitores: ['ped', 'saiu'] }); assert.strictEqual(foi(M), 'ele ped'); assert.match(M.enviados[0].title, /cancelada/);
});
test('Produção recebe a sugestão comum para avaliar, mas não a de segurança nem a corrigida', async () => {
  const caso = async (p, ev, para) => { const M = obra({ pendencias: [pend(p)] }); M.tabelas.membros.push(pessoa('mes', 'producao')); M.tabelas.push_inscricoes.push({ endpoint: 'mes', email: 'mes' }); await ligar('notificar', M)({ tipo: 'evento', evento: { pendencia: 'p', por: 'ped', ...ev } }); assert.strictEqual(foi(M), para); };
  await caso({ status: 'avaliacao' }, { acao: 'criada', para: 'avaliacao' }, 'adm eng mes'); await caso({ status: 'avaliacao', seguranca: true }, { acao: 'criada', para: 'avaliacao' }, 'seg'); await caso({ status: 'corrigida' }, { acao: 'status', de: 'aberta', para: 'corrigida' }, 'adm eng');
});
test('frente, cerâmica, quem assume e serviços do dia: cada aviso para a pessoa certa', async () => {
  const caso = async (corpo, para, texto, mais) => { const M = obra(); M.tabelas.membros.push(pessoa('mes', 'producao'), pessoa('alm', 'almoxarifado')); M.tabelas.push_inscricoes.push({ endpoint: 'mes', email: 'mes' }, { endpoint: 'alm', email: 'alm' }); M.rpc = mais;
    const r = await ligar('notificar', M)({ obra: 'm', site: 'http://s/', ...corpo }); assert.strictEqual(r.status, 200); assert.strictEqual(foi(M), para); if (para) { const e = M.enviados[0]; assert.match([e.title, e.body, e.url].join('|'), texto); } };
  await caso({ tipo: 'assumiu', para: 'ped', numeros: [3, 9] }, 'ped', /2 pendências passaram para você.*#3, #9/s); await caso({ tipo: 'assumiu', para: 'fora', numeros: [3] }, '');
  await caso({ tipo: 'frente', aviso: { servico: 'Elétrica', pavimento: '9º pavimento', oficio: 'Eletricista', bloqueados: [{ unidade: '905' }], modificados: [{ unidade: '903' }] } }, 'ele', /Liberado: Elétrica, 9º pavimento.*NÃO entrar ainda: 905\nCom modificação: 903/s);
  const p = { id: 'x', unidade: '504', ambiente: 'Banheiro', motivo: 'Recorte', por: 'alm', situacao: 'aberto' };
  await caso({ tipo: 'cer_pedido', p, caixas: 2 }, 'adm eng', /2 caixas a mais.*Apto 504, Banheiro\nRecorte\|http:\/\/s\/almoxarifado\.html\?aba=ceramicas&ver=pedidos&obra=m/s); await caso({ tipo: 'cer_pedido', p: { ...p, situacao: 'autorizado' }, caixas: 1 }, 'alm', /autorizada: 1 caixa\|/);
  await caso({ tipo: 'cer_excesso', por: 'eng', locais: [{ local: '504', ambiente: 'Banheiro', motivo: 'Recorte' }] }, 'adm', /504, Banheiro: Recorte/);
  await caso({ tipo: 'servicos_dia' }, 'adm eng mes', /Faltam 3: 9º, 8º e 7º pavimento\.\|.*aba=hoje/, { plan_dia_faltam: [{ obra: 'm', faltam: 3, pavimentos: ['9º pavimento', '8º pavimento', '7º pavimento'] }, { obra: 'outra', faltam: 0, pavimentos: [] }] });
  { const M = obra(); M.siteAntigo = true; M.rpc = { plan_dia_faltam: [{ obra: 'm', faltam: 3, pavimentos: [] }] }; await ligar('notificar', M)({ tipo: 'servicos_dia', site: 'http://s/' }); assert.strictEqual(foi(M), '', 'cobrou serviço do dia com o site antigo no ar'); }
  // 14h: só quem pediu hoje, nesta obra, ainda com acesso, e só se faltar serviço
  const HJ = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()), lembra = async (pede, faltam) => { const M = obra(); M.tabelas.membros.push(pessoa('mes', 'producao')); M.tabelas.push_inscricoes = Object.entries({ mes: {}, eng: {}, ped: {}, saiu: {}, ...pede }).map(([email, o]) => ({ endpoint: email, email, ...o })); M.rpc = { plan_dia_faltam: [{ obra: 'm', faltam, pavimentos: [] }] };
    await ligar('notificar', M)({ tipo: 'servicos_lembrar' }); assert.ok(M.enviados.every(e => !e.lembrar)); return foi(M); }, quer = (lembrar_dia, ...lembrar_obras) => ({ lembrar_dia, lembrar_obras });
  assert.strictEqual(await lembra({ mes: quer(HJ, 'm'), saiu: quer(HJ, 'm'), ped: quer(HJ, 'm') }, 2), 'mes'); assert.strictEqual(await lembra({ mes: quer(HJ, 'm') }, 0), ''); assert.strictEqual(await lembra({ mes: quer('2020-01-01', 'm'), eng: quer(HJ, 'outra') }, 2), ''); assert.strictEqual(await lembra({}, 2), '');
});
test('resumo do dia: conta acima de 1.000, sem as fechadas, e quem saiu não recebe a vencida dele', async () => {
  const M = obra({ pendencias: [...Array(1500)].map((_, i) => pend({ id: i, numero: i, status: 'fechada' })).concat([...Array(1200)].map((_, i) => pend({ id: 'a' + i, numero: 5000 + i })), pend({ id: 'v', numero: 9001, prazo: '2020-01-01', responsavel: 'f1' }), pend({ id: 's', numero: 9002, seguranca: true, status: 'avaliacao' })) });
  assert.strictEqual((await ligar('notificar', M)({ tipo: 'diario' })).status, 200);
  const de = q => M.enviados.filter(e => e.para === q).map(e => e.title + ' ' + e.body).join(' | ');
  assert.match(de('eng'), /1201 aberta\(s\)/); assert.match(de('eng'), /sem acesso, escolha outro: #9001/); assert.match(de('ped'), /vencida.*#9001/); assert.match(de('seg'), /1 pendência\(s\) de segurança para avaliar/); assert.strictEqual(de('saiu'), '');
});
test('cópia de segurança: inteira, sem as chaves dos avisos, e a anterior só sai depois que a nova subiu', async () => {
  const M = { tabelas: { pendencias: [...Array(2300)].map((_, id) => ({ id })), push_config: [{ id: 1, segredo: 'SEGREDO', funcao_url: 'http://f/notificar', site_url: 'http://s/' }], push_inscricoes: [{ auth: 'SEGREDO' }] }, arquivos: { 'risco/m/a.png': 'x' } }, nova = 'backups/' + HOJE + '.json';
  for (let i = 1; i <= 8; i++) M.arquivos['backups/2020-01-0' + i + '.json'] = 'velha'; M.arquivos[nova] = 'de hoje cedo';
  const f = ligar('usuarios', M); assert.strictEqual((await f({ acao: 'backup' })).ok, true); const c = JSON.parse(M.arquivos[nova]);
  assert.strictEqual(c.tabelas.pendencias.length, 2300); assert.ok(!('push_config' in c.tabelas) && !('push_inscricoes' in c.tabelas) && !/SEGREDO/.test(M.arquivos[nova])); assert.deepStrictEqual(c.arquivos.map(a => a.name), ['risco/m/a.png']);
  assert.match(M.passos[0], /^sobe/, 'nada é apagado antes de subir'); assert.strictEqual(Object.keys(M.arquivos).filter(a => /^backups/.test(a)).length, 8);
  const antes = JSON.stringify(M.arquivos);
  for (const falha of [{ quebra: 'frentes' }, { quebra: null, semEspaco: true }]) { Object.assign(M, falha); M.passos.length = M.chamadas.length = 0; assert.strictEqual((await f({ acao: 'backup' })).status, 500);
    assert.strictEqual(JSON.stringify(M.arquivos), antes, 'as cópias guardadas continuam'); assert.ok(!M.passos.some(p => /^apaga/.test(p))); assert.match(M.tabelas.admin_log.at(-1).detalhe, falha.quebra ? /FALHOU.*frentes/ : /FALHOU.*espaço/); assert.strictEqual(M.chamadas[0][1].tipo, 'backup_falhou'); }
  const A = obra(); await ligar('notificar', A)(M.chamadas[0][1]); assert.strictEqual(foi(A), 'adm');
});
test('limpeza da lixeira: se não der para ler o mapa atual, não apaga imagem que pode estar em uso', async () => {
  const M = { tabelas: { lixeira_paineis: [{ id: 1, painel: 'risco:m', excluida_em: '2020-01-01', registros: [{ a: 'risco/m/uso.png', b: 'risco/m/velha.png' }] }], registros: [...Array(1100)].map((_, i) => ({ painel: 'risco:m', id: i, dados: i === 1050 ? { a: 'risco/m/uso.png' } : {} })) }, arquivos: { 'risco/m/uso.png': 'x', 'risco/m/velha.png': 'x' }, quebra: 'registros' };
  const f = ligar('usuarios', M); assert.strictEqual((await f({ acao: 'limpeza' })).status, 500); assert.strictEqual(Object.keys(M.arquivos).length, 2);
  M.quebra = null; assert.strictEqual((await f({ acao: 'limpeza' })).mapas, 1); assert.deepStrictEqual(Object.keys(M.arquivos), ['risco/m/uso.png']);
});
test('foto de conferência: vai na lista da cópia; a limpeza só tira a que nenhuma ficha usa há mais de 30 dias', async () => {
  const c = n => 'obras/m/conferencias/f/' + n + '.jpg', M = { tabelas: { obras: [{ id: 'm' }], fvq_conferencias: [{ id: 'f', obra: 'm', itens: [{ fotos: [{ caminho: c('uso') }] }] }] }, arquivos: { [c('uso')]: 'x', [c('solta')]: 'x', [c('nova')]: 'x', 'obras/m/modelo.ifc': 'x' }, datas: { [c('nova')]: new Date().toISOString() }, quebra: 'fvq_conferencias' };
  const f = ligar('usuarios', M); assert.strictEqual((await f({ acao: 'limpeza' })).status, 500); assert.strictEqual(Object.keys(M.arquivos).length, 4, 'sem ler as fichas, não apaga nada');
  M.quebra = null; await f({ acao: 'backup' }); const b = JSON.parse(M.arquivos['backups/' + HOJE + '.json']); assert.ok(b.arquivos.some(a => a.name === c('uso'))); assert.strictEqual(b.tabelas.fvq_conferencias[0].itens[0].fotos[0].caminho, c('uso'));
  assert.strictEqual((await f({ acao: 'limpeza' })).status, 200); assert.deepStrictEqual(Object.keys(M.arquivos).filter(a => /^obras/.test(a)), [c('uso'), c('nova'), 'obras/m/modelo.ifc']);
});
test('Lembrar às 14h: o sw.js acha o endereço e a chave no config.js publicado', () => {
  const ler = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), linha = ler('sw.js').match(/const txt = .*?, de = (k => .*);/)[1], w = {}; new Function('window', ler('config.js'))(w);
  const de = new Function('txt', 'return ' + linha)(ler('config.js').split('MAPA_CONFIG =').pop()); for (const k of ['supabaseUrl', 'supabaseAnonKey']) assert.strictEqual(de(k), w.MAPA_CONFIG[k]);
});
