/* Testes das telas de Pendências, Listas e Conferência: pedaços da própria página, sem navegador. Rodar: node --test testes/*.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const ler = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const trecho = (f, de, ate) => { const s = ler(f), i = s.indexOf(de), j = s.indexOf(ate, i); assert.ok(i >= 0 && j > i, 'não achei "' + de + '" em ' + f); return s.slice(i, j); };

test('conferência por voz: elogio com defeito não vira conforme; defeito negado não atrapalha', () => {
  const f = new Function('V', trecho('conferencia.html', 'const DEFEITO', '// resposta ao item atual') + 'return contraditoria;')(require('../fvq-voz.js'));
  for (const t of ['ficou bom mas tem uma trinca', 'tá ok, só que falta limpar', 'tudo certo, só uma rachadura no canto', 'está bom com uma trinca', 'bom, mas tá torto', 'noventa, mas tem trinca']) assert.ok(f(t), t);
  for (const t of ['conforme', 'tá bom', 'tudo certo', 'bom, sem trinca', 'sim, não tem problema', 'não, tá certo', 'não não, pode passar', 'não conforme', 'tá torto', 'tem uma trinca', 'noventa', 'não falta nada, tá ok']) assert.ok(!f(t), t);
});

test('listas: grava antes de apagar o que saiu', async () => {
  const s = trecho('listas.html', '// grava primeiro', '\n  }'); assert.ok(s.indexOf('upsert(') < s.indexOf('.delete()'));
});

test('nenhum registro de pendência é apagado pela tela', () => assert.ok(!/from\('pendencias'\)\s*\.delete/.test(ler('pendencias.html'))));
