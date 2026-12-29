/* Linhas de "O que resolver hoje" do Início da versão nova */
'use strict';
const test = require('node:test'), assert = require('assert'), I = require('../novo/inicio.js');
const J = { hoje: '2026-01-11', contagens: { avaliar: 1, estoque_baixo: 2 }, avisar: [{ id: 'b', unidade: '805', servico: 'Elétrica', oficio: 'Eletricista', inicio: '2026-01-15', titulo: 'TV' }, { id: 'a', unidade: '905', servico: 'Drywall', oficio: 'Gesseiro', inicio: '2026-01-12', titulo: 'Porta' }],
  vencidas: [{ quem: 'Hidro B', total: 2, desde: '2026-01-07' }, { quem: null, total: 1, desde: '2026-01-09' }], reinspecionar: [{ pavimento: '4º pavimento', total: 8, corrigidas: 5 }, { pavimento: '3º pavimento', total: 2, corrigidas: 0 }], pedidos: [{ unidade: '504', caixas: 2, quem: 'Ana', motivo: 'Quebrou' }] };
test('engenharia: o que começa amanhã vem antes das vencidas', () => { const l = I.itens(J, 'engenharia');
  assert.deepEqual(l.map(x => x.titulo), ['Avisar Gesseiro sobre o 905', 'Cobrar 3 pendências vencidas', 'Reinspecionar o 4º pavimento', 'Avaliar 1 sugestão de pendência', 'Decidir 2 caixas a mais para o 504', 'Avisar Eletricista sobre o 805', '2 materiais abaixo do mínimo']);
  assert.equal(l[0].texto, 'Drywall começa amanhã. Porta'); assert.equal(l[1].texto, 'Hidro B tem 2 e Sem responsável tem 1. A mais antiga venceu em 07/01.'); });
test('campo: só o que é dele', () => assert.deepEqual(I.itens({ hoje: J.hoje, minhas: { abertas: 4, vencidas: 1, cientes: 2 } }, 'campo').map(x => x.titulo), ['Corrigir 4 pendências', 'Ler 2 modificações']));
test('muitos apartamentos para avisar viram uma linha só', () => { const l = I.itens({ hoje: J.hoje, avisar: Array.from({ length: 12 }, (_, k) => ({ id: k, unidade: String(801 + k), servico: 'Reboco', inicio: '2026-01-12' })) }, 'admin'); assert.equal(l.length, 4); assert.equal(l[3].titulo, 'Mais 9 apartamentos modificados para avisar'); });
test('nada a fazer', () => assert.deepEqual(I.itens({}, 'consulta'), []));
test('números curtos do prédio', () => { assert.equal(I.curto('10º pavimento'), '10º'); assert.equal(I.curto('Térreo'), 'Térreo'); assert.equal(I.final('1007', '10º pavimento'), '07'); assert.equal(I.final('Loja 1', 'Térreo'), 'Loja 1'); });
