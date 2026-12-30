/* Pendências nova: o palpite do registro rápido e a divisão dos PDFs por responsável. */
'use strict';
const test = require('node:test'), assert = require('assert'), { palpite, porResponsavel } = require('../novo/pendencias.js');
const TIPOS = [{ valor: 'Alvenaria', extra: { disciplina: 'Pedreiro' } }, { valor: 'Água fria', extra: { disciplina: 'Encanador' } }, { valor: 'Pintura', extra: { disciplina: 'Pintor' } }, { valor: 'Fissura', extra: {} }];
const F = { h: { id: 'h', nome: 'Hidro', cargos: ['Encanador'], equipe: 'terceiro' }, a: { id: 'a', nome: 'A', cargos: ['Pintor'] }, b: { id: 'b', nome: 'B', cargos: ['Pintor'] } };
const PS = [{ tipo: 'Água fria', disciplina: 'Encanador', descricao: 'Vazamento na conexão da pia', criado_em: '2026-01-02', prioridade: 'alta' }, { tipo: 'Alvenaria', disciplina: 'Pedreiro', descricao: 'Parede torta onde havia um vazamento antigo no meio do corredor da entrada', criado_em: '2026-01-09' }, { tipo: 'Pintura', disciplina: 'Pintor', responsavel: 'b', equipe: 'proprio', criado_em: '2026-01-03', descricao: 'Mancha' }];
test('pelo que já foi registrado: tipo, ofício, quem corrige, equipe e prioridade', () => assert.deepEqual(palpite('vazamento no ralo', TIPOS, PS, F), { tipo: 'Água fria', disciplina: 'Encanador', responsavel: 'h', equipe: 'terceiro', prioridade: 'alta' }));
test('pelo nome do tipo; quem corrigiu por último no ofício', () => { const r = palpite('refazer a PINTURA', TIPOS, PS, F); assert.equal(r.tipo, 'Pintura'); assert.equal(r.responsavel, 'b'); });
test('sem pista não inventa', () => assert.deepEqual(palpite('xyz qualquer', TIPOS, PS, F), { tipo: '', disciplina: '', responsavel: '', equipe: '', prioridade: '' }));
test('o que a pessoa escolheu não muda', () => { const r = palpite('vazamento', TIPOS, PS, F, { tipo: 'Pintura', responsavel: 'a' }); assert.equal(r.tipo, 'Pintura'); assert.equal(r.responsavel, 'a'); });
test('funcionário inativo não é sugerido', () => assert.equal(palpite('pintura', TIPOS, PS, { a: F.a }).responsavel, 'a'));
test('um grupo por responsável, senão pelo ofício', () => assert.deepEqual(porResponsavel([{ responsavel_nome: 'B' }, { disciplina: 'Pintor' }, { responsavel_nome: 'B' }, { disciplina: 'A definir' }]).map(([k, l]) => [k, l.length]), [['B', 2], ['Pintor', 1], ['Sem responsável', 1]]));
