const test = require('node:test'), assert = require('node:assert'), S = require('../plan-semana.js');
const it = (frente, texto, dias, x) => Object.assign({ frente, empresa: '', texto, dias, ok: '', motivo: '' }, x);
const marca = (i, dia, estado, x) => Object.assign({ chave: S.chave(i), dia, estado, motivo: null, confirmado_em: null }, x);
const A = it('GESSO', 'ESTRUTURA DRYWALL 9º PAVIMENTO', [0, 1, 2, 3, 4]), B = it('ELETRO', 'ELÉTRICA 8º PAVIMENTO', [0, 1]), C = it('GESSO', 'PLAQUEAMENTO 6º PAVIMENTO (+3 DIAS)', [2, 3, 4]), util = d => { const w = new Date(d + 'T12:00').getDay(); return w > 0 && w < 6; };

test('a chave não muda com o "+3 dias" nem com espaço ou acento', () => assert.equal(S.chave(C), S.chave(it('Gesso', 'Plaqueamento  6º pavimento', []))));
test('serviços do dia: os de hoje, o que atrasou e o que espera confirmação', () => {
  const r = S.doDia([A, B, C], [], '2026-11-18'); assert.deepEqual(r.map(x => [x.item.frente, x.atrasou, x.feito]), [['GESSO', false, false], ['ELETRO', true, false], ['GESSO', false, false]]);
  assert.equal(S.doDia([A, B], [marca(B, '2026-11-17', 'terminou')], '2026-11-18').length, 2);   // falta a Engenharia confirmar
  assert.equal(S.doDia([A, B], [marca(B, '2026-11-17', 'terminou', { confirmado_em: 'x' })], '2026-11-18').length, 1);
  assert.equal(S.doDia([A], [], '2026-11-20')[0].fim, true); assert.equal(S.doDia([C], [], '2026-11-20')[0].fim, false);
});
test('sexta: OK e motivo já preenchidos, e o PDF oficial vale mais', () => {
  assert.equal(S.fechar(A, [marca(A, '2026-11-16', 'andou'), marca(A, '2026-11-17', 'terminou')]).ok, 'OK');
  const p = S.fechar(A, [marca(A, '2026-11-16', 'parou', { motivo: '2.2' }), marca(A, '2026-11-17', 'andou')]); assert.deepEqual([p.ok, p.motivo, p.andando], ['NÃO', '2.2', true]);
  assert.equal(S.fechar(A, []).ok, ''); assert.equal(S.fechar(Object.assign({}, A, { ok: 'NÃO', motivo: '1.1' }), [marca(A, '2026-11-17', 'terminou')]).motivo, '1.1');
  assert.deepEqual(S.ppc([A, B], [marca(B, '2026-11-17', 'terminou')]), { ok: 1, n: 2, pct: 50 });
});
test('lista da reunião: sobrou, continua e começa, sem repetir e na ordem das equipes', () => {
  const atv = [{ id: 'a9', atividade: 'Drywall estrutura', local: '9º', equipe: 'GESSO', i: '2026-11-16', f: '2026-11-27' }, { id: 'n1', atividade: 'Cerâmica', local: '5º', equipe: 'REVEST', i: '2026-11-24', f: '2026-12-01' }, { id: 'n2', atividade: 'Pintura', local: '4º', equipe: 'PINTA', i: '2026-12-07', f: '2026-12-08' }];
  const L = S.montar({ si: '2026-11-23', itens: [A, B, C], marcas: [marca(B, '2026-11-17', 'terminou')], atv, ligar: i => i === A ? 'a9' : null, util });
  assert.deepEqual(L.map(x => [x.origem, x.equipe, x.texto, x.dias.join('')]), [['sobrou', 'GESSO', 'ESTRUTURA DRYWALL 9º PAVIMENTO', '01234'], ['continua', 'GESSO', 'PLAQUEAMENTO 6º PAVIMENTO', '012'], ['comeca', 'REVEST', 'CERÂMICA 5º PAVIMENTO (+2 DIAS)', '1234']]);
});
test('PDF oficial: o combinado que ficou fora, dias diferentes e o que entrou a mais', () => {
  const l = [{ equipe: 'GESSO', texto: 'ESTRUTURA DRYWALL 9º PAVIMENTO', dias: [0, 1] }, { equipe: 'GESSO', texto: 'FITAMENTO 5º PAVIMENTO', dias: [0] }, { equipe: 'ELETRO', texto: 'ELETRICA DRYWALL 8º PAV', dias: [0] }];
  const r = S.comparar(l, [it('GESSO', 'ESTRUTURA DRYWALL 9º PAVIMENTO', [0, 1, 2]), it('ELETRO', 'ELÉTRICA DO DRYWALL 8º PAVIMENTO', [0]), it('GESSO', 'FITAMENTO 4º PAVIMENTO', [0])]);
  assert.deepEqual(r.fora.map(x => x.texto), ['FITAMENTO 5º PAVIMENTO']); assert.equal(r.dias.length, 1); assert.deepEqual(r.novos.map(x => x.texto), ['FITAMENTO 4º PAVIMENTO']); assert.equal(r.iguais, 1);
});
test('PCP fechado × médio prazo', () => {
  const f = Object.assign({}, B, { ok: 'OK' }), n = Object.assign({}, A, { ok: 'NÃO', motivo: '1.7' });
  const r = S.cruzar([{ si: '2026-11-16', itens: [f, n] }, { si: '2026-11-09', itens: [n] }], i => i === f ? { id: 'x' } : null, () => true);
  assert.equal(r.feitoAtrasado.length, 1); assert.deepEqual(r.motivos, [['1.7', 2]]); assert.equal(r.voltou.length, 1); assert.equal(r.voltou[0].semanas.length, 2);
});
test('texto do PCP vira frase, e sigla continua sigla', () => {
  assert.equal(S.frase('INSTALAÇÃO DE ÁGUA FRIA EM PPR NO 9º PAVIMENTO'), 'Instalação de água fria em PPR no 9º pavimento'); assert.equal(S.frase('Já em frase'), 'Já em frase');
});

test('faixa de pavimentos se lê de uma vez', () => {
  const f = (...l) => S.faixa(l); assert.equal(f('5º'), '5º'); assert.equal(f('8º', '7º'), '7º e 8º'); assert.equal(f('2º', '3º', '4º', '5º'), '2º ao 5º'); assert.equal(f('2º', '3º', '4º', '7º'), '2º ao 4º e 7º'); assert.equal(f('Térreo', '2º'), 'Térreo e 2º'); assert.equal(f(), '');
});
test('na folha, só divide a linha quem não se cruza nos dias', () => {
  const i = (n, ...dias) => ({ n, dias }), r = S.raias([i(1, 0, 1), i(2, 1, 2), i(3, 2, 3), i(4, 4), i(5, 0, 1, 2, 3, 4)]).map(l => l.map(x => x.n));
  assert.deepEqual(r, [[1, 3, 4], [2], [5]]);
});
test('reunião: empresa com mais de uma equipe, casa pelo serviço e na dúvida pergunta', () => {
  const i = (frente, texto, dias = [0, 1, 2]) => ({ frente, empresa: 'GESSO SUL', texto, dias, ok: 'OK' }), itens = [i('MARCAÇÃO', 'MARCAÇÃO DAS PAREDES 9º PAVIMENTO'), i('CHAPAS', 'PLAQUEAMENTO DRYWALL 7º PAVIMENTO', [0, 1, 2, 3, 4, 5])];
  const a = (id, atividade, mais) => Object.assign({ id, atividade, local: '8º', equipe: 'Gesso Sul', i: '2026-11-23', f: '2026-11-25' }, mais), atv = [a('p', 'Plaqueamento drywall'), a('m', 'Marcação das paredes'), a('x', 'Forro'), a('s', 'Plaqueamento do forro', { equipe: 'chapas', f: '2026-11-27', termino: '2026-11-28' }), a('h', 'Fitamento')];
  const L = S.montar({ si: '2026-11-23', itens, marcas: [], atv, ligar: () => null, util, antes: [i('ACABAMENTO', 'FITAMENTO 3º PAVIMENTO')] }), de = id => L.find(x => x.ref === 'mp|' + id);
  assert.equal(de('p').equipe, 'CHAPAS'); assert.equal(de('m').equipe, 'MARCAÇÃO'); assert.equal(de('h').equipe, 'ACABAMENTO'); assert.equal(de('p').empresa, 'GESSO SUL');
  assert.equal(de('x').equipe, 'Gesso Sul'); assert.deepEqual(de('x').duvida.map(e => e.frente), ['MARCAÇÃO', 'CHAPAS', 'ACABAMENTO']); assert.equal(de('p').duvida, null);
  assert.deepEqual(de('s').dias, [0, 1, 2, 3, 4, 5]);                                                                   // o médio prazo termina no sábado
  const c = i('CHAPAS', 'FORRO 2º PAVIMENTO (+6 DIAS)', [0, 1, 2, 3, 4, 5]); assert.deepEqual(S.montar({ si: '2026-11-23', itens: [c], marcas: [], atv: [], ligar: () => null, util })[0].dias, [0, 1, 2, 3, 4, 5]);
});
