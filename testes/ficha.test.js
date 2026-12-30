/* Contas da ficha do apartamento e do andar (versão nova) */
'use strict';
const test = require('node:test'), assert = require('assert'), F = require('../novo/ficha.js'), MC = require('../material-contas.js');
const H = '2026-01-11';
test('serviço do andar: atividade e frente são uma linha só, e o impedimento é o do apartamento', () => {
  const at = [{ atividade: 'Reboco interno', equipe: 'A', servico: 'Reboco', inicio: '2026-01-09', termino: '2026-01-20' }], fr = [{ servico: 'Reboco', previsto: '2026-01-09' }, { servico: 'Pintura', previsto: '2026-02-01' }], im = [{ servico: 'Reboco', tipo: 'pendencia', titulo: 'Fissura', unidade: '402' }];
  const l = F.servicos(at, fr, im, H, '402'); assert.deepEqual(l.map(x => [x.nome, x.situacao, x.porque]), [['Reboco interno', 'Não liberar', 'Uma pendência trava: Fissura.'], ['Pintura', 'Começa em 01/02', '']]);
  assert.equal(F.servicos(at, fr, im, H, '403')[0].situacao, 'Em andamento'); assert.equal(F.servicos(at, fr, im, H)[0].porque, 'Uma pendência trava: Fissura no 402.'); });
test('apartamento de fora da liberação', () => { const f = [{ servico: 'Reboco', previsto: H, liberada_em: H, fora: [{ unidade: '402', motivo: 'ciencia' }] }]; assert.equal(F.servicos([], f, [], H, '402')[0].situacao, 'Ficou de fora da liberação'); assert.equal(F.servicos([], f, [], H, '401')[0].situacao, 'Em andamento'); assert.equal(F.servicos([], f, [], H)[0].porque, 'Liberado sem 402.'); });
test('situações', () => { assert.equal(F.situacao({ servico: 'Reboco', situacao: 'valendo', mudou: true })[2], 'Mudou, avisar de novo'); assert.equal(F.situacao({ servico: 'Reboco', situacao: 'valendo' })[0], 'pare'); assert.equal(F.situacao({ servico: null, situacao: 'valendo' })[2], 'Sem serviço marcado'); assert.equal(F.pendencia({ status: 'aberta', prazo: '2026-01-10' }, H)[1], 'Venceu em 10/01'); assert.equal(F.pendencia({ status: 'aberta', prazo: H }, H)[0], 'fraco'); });
test('cerâmica: previsto do final, entregue menos devolvido, cliente fornece', () => {
  const pr = { nome: 'P', larg_cm: 100, comp_cm: 100, pecas_cx: 4 }, est = [{ local: 'apto', final: '02', ambiente: 'Banheiro', perda: 0, partes: [{ parte: 'Piso', tipo: 'area', medida: 10 }], cer_produtos: pr }, { local: 'unidade', final: '402', ambiente: 'Sala', partes: [], cer_produtos: pr }], pal = { tonalidade: '5007', lote: 'L1', cer_produtos: pr };
  const l = F.ceramica([{ tipo: 'entrega', pecas: 8, ambiente: 'Banheiro', em: '1', cer_pallets: pal }, { tipo: 'devolucao', pecas: 2, ambiente: 'Banheiro', em: '2', cer_pallets: pal }], est, '402', MC, u => u.slice(-2));
  assert.equal(l[0].previsto, 3); assert.equal(l[0].entregue, 1.5); assert.deepEqual(l[0].lotes, ['tonalidade 5007, lote L1']); assert.equal(l[1].cliente, true); });
