/* Testes das telas de Pendências, Listas e Conferência: pedaços da própria página, sem navegador. Rodar: node --test testes/*.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const ler = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const trecho = (f, de, ate) => { const s = ler(f), i = s.indexOf(de), j = s.indexOf(ate, i); assert.ok(i >= 0 && j > i, 'não achei "' + de + '" em ' + f); return s.slice(i, j); };

test('conferência por voz: elogio com defeito não vira conforme; defeito negado não atrapalha', () => {
  const f = t => require('../fvq-voz.js').entender(t).conflito;
  for (const t of ['ficou bom mas tem uma trinca', 'tá ok, só que falta limpar', 'tudo certo, só uma rachadura no canto', 'está bom com uma trinca', 'bom, mas tá torto', 'noventa, mas tem trinca', 'bom só que riscou']) assert.ok(f(t), t);
  for (const t of ['conforme', 'tá bom', 'tudo certo', 'bom, sem trinca', 'sim, não tem problema', 'não, tá certo', 'não não, pode passar', 'não conforme', 'tá torto', 'tem uma trinca', 'noventa', 'não falta nada, tá ok', 'não tem trinca', 'não fecha a porta']) assert.ok(!f(t), t);
});

test('conferência por voz: o problema falado não vira o contrário', () => {
  const V = require('../fvq-voz.js');
  const d = new Function('V', trecho('conferencia-motor.js', 'const PALAVRAS_SO_NAO', 'function iniciarNC') + 'return descricaoDe;')(V);
  for (const [fala, texto] of [['não fecha a porta', 'Não fecha a porta'], ['não está nivelado', 'Não está nivelado'], ['não, tá torto', 'Tá torto'], ['não tá torto', 'Tá torto'], ['não conforme, falta uma placa', 'Falta uma placa'], ['não não fecha direito', 'Não fecha direito'], ['não', ''], ['não conforme', '']]) assert.strictEqual(d(fala), texto, fala);
  for (const t of ['não tem trinca', 'sem trinca', 'não tem nenhuma rachadura', 'não vaza']) assert.strictEqual(V.entender(t).pol, 'sim', t);
  for (const t of ['tem uma trinca', 'rachadura na parede', 'tem vazamento', 'não fecha a porta', 'não tem furo', 'não tem trinca, tá torto']) assert.strictEqual(V.entender(t).pol, 'nao', t);
});

test('listas: grava antes de apagar o que saiu', async () => {
  const s = trecho('listas-motor.js', '// grava primeiro', '\n  }'); assert.ok(s.indexOf('upsert(') < s.indexOf('.delete()'));
});

test('nenhum registro de pendência é apagado pela tela', () => assert.ok(!/from\('pendencias'\)\s*\.delete/.test(ler('pendencias-motor.js'))));

test('conferência em dois aparelhos: o não conforme fica com a foto e a outra resposta vira aviso; correção de quem já tinha visto vale', () => {
  const g = { window: {}, document: { addEventListener() {} } }; g.window.addEventListener = () => {}; const window = g.window; new Function('window', 'document', 'addEventListener', 'indexedDB', fs.readFileSync(path.join(__dirname, '../pendencias-fila.js'), 'utf8'))(window, g.document, () => {}, null);
  const J = window.PendFila.juntarItem, nc = { id: 'a', st: 'nc', em: '1', desc: 'torto', fotos: [{ fid: 'f1' }] }, ok = { id: 'a', st: 'ok', em: '2', valor: 3 }, dif = { st: 'ok', valor: 3, em: '2' };
  for (const [x, o] of [[nc, ok], [ok, nc]]) assert.deepStrictEqual(J(x, o, null), { ...nc, dif });   // tanto faz quem chega por último
  assert.strictEqual(J(nc, ok, '1'), ok); assert.strictEqual(J(ok, nc, '1'), ok);   // já estava no banco, e depois foi corrigido de propósito
  assert.strictEqual(J({ id: 'a', st: null, em: null }, ok, null), ok); assert.strictEqual(J({ id: 'a', st: 'na', em: '1' }, ok, null), ok);
  const dois = J({ ...nc, semFoto: true, fotos: undefined }, { id: 'a', st: 'nc', em: '3', desc: 'solto', fotos: [{ fid: 'f2' }] }, null); assert.deepStrictEqual([dois.desc, dois.fotos.length, 'semFoto' in dois], ['solto / torto', 1, false]);
});
