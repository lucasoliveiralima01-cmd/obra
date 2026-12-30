/* Conferência por voz: frases de obra (inventadas) e o que cada uma tem de virar. O erro grave é defeito virar conforme:
   ouviu diferente do que está aqui? Acrescente a frase. Rodar: node --test testes/*.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), V = require('../fvq-voz.js');
const w = global.window = {}; require('../fvq-modelos.js'); delete global.window;
const porta = w.FVQ_MODELOS.find(m => m.id === 'porta-madeira').itens, shaft = w.FVQ_MODELOS[0].itens;
const FRASES = {
  // certo, com sinal claro
  sim: ['sim|tá ok|tá certo|está certo|tudo certo|tudo ok|conforme|tá conforme|está conforme|ok|beleza|tá beleza|tá bom|ficou bom|tá muito bom|ficou muito bem|tá tudo certinho|tá tranquilo',
    'tá de boa|show de bola|pode passar|sem problema|sem problema nenhum|não tem problema|não tem nenhum problema|nenhum problema|não tem nada errado|sim, não tem problema|não, tá certo',
    'não tem trinca|sem trinca|não tem nenhuma rachadura|não vaza|sem trinca nem mancha|não tem trinca nem fissura|não tem fresta|não tem folga nenhuma|não está solto não',
    'não tá solto não|não tá ruim|não tá raspando|não está raspando no piso|não raspa|não tá torto|não tem defeito|sem defeito nenhum|não falta nada',
    'não tá faltando nada|falta nada|não tem nada solto|nada solto|tá firme|tá bem firme|tá no prumo|está no esquadro|ficou no nível|tá no lugar|tá tudo no lugar|foi feito|foi executado',
    'já tá pronto|tá limpinho|tá tudo limpo|tá inteiro|tá alinhado e nivelado|tá funcionando|tá abrindo e fechando direitinho|tá tudo parafusado certinho|cem por cento|tá 100%|positivo',
    'isso|aham|tá sim|tem sim|tá joia|tá perfeito|perfeito|impecável|tá redondinho|ficou caprichado|tá na régua|não vi problema nenhum|não achei defeito|não precisa arrumar nada',
    'sim senhor|tá bem fixado|tá tudo bem fixado|não tem mancha nem trinca, tá bom|tá dentro do padrão|sem fresta e sem folga|não está descolando',
    'não tem vazamento nenhum|rapaz tá bom|bom, sem trinca|não falta nada, tá ok|não quebrou nada|sem trinca, sem mancha e sem fissura|tá certo agora',
    'não tem trinca e nem mancha'].join('|'),
  // defeito, ou falta
  nao: ['não|não conforme|não tá conforme|tá raspando|está raspando|tarraspando|tá pegando no piso|pega no piso|está descolando|descolou|tá descolado|tá torto|tá meio torto',
    'tá um pouco torto|tatorto|tá ruim|tá feio|tá solto|tá tudo solto|tá frouxo|tá bambo|tá balançando|tá mole|não tá firme|não está fixado|não ficou bom|não tá bom não|não tá muito bom',
    'não tá certo|não tá 100%|não pode passar|tem uma trinca|tem trinca|tá trincado|trincou aqui|rachou|rachadura na parede|tem vazamento|tá vazando|tá pingando|não fecha a porta',
    'não fecha direito|não abre|não funciona|não foi feito|ainda não foi feito|não fizeram|nem fizeram|falta uma placa|tá faltando parafuso|faltou fita|sem parafuso|sem massa',
    'tá sem fita|não tem fita|não tem parafuso|não tem furo|tem um buraco|tá empenado|tá desnivelado|tá fora do prumo|tá fora do esquadro|tá fora de nível|tá manchado|tá sujo',
    'tá com mancha|tá com folga|tem folga|tem fresta|tá com barriga|tá estufado|tá oco|som oco|tá mal acabado|mal feito|tá uma porcaria|tá zoado|meia boca|feito nas coxas',
    'precisa refazer|tem que arrumar|tem que trocar|vai ter que refazer|tá emperrado|tá agarrando|tá arrastando no chão|tá rangendo|tá quebrado|tá amassado|tá lascado|tem rebarba',
    'tá riscado|tá furado|soltando tudo|não tem trinca, tá torto|não, tá torto|errado|tá errado|reprovado|negativo|de jeito nenhum|não não|nada certo|nem tá pronto|nunca ficou bom',
    'tá aberto|tem ferrugem|tá infiltrando|tá úmido|não encostou|não tá fixado direito|não tá nada bom|não tem trinca mas falta pintar|não tem trinca e tá solto|sem trinca mas solto'].join('|'),
  // na dúvida, pergunta de novo
  nada: ['tá|está|tudo|tá mais ou menos|mais ou menos|sim, tem folga|sim mas tem trinca|ficou bom mas tem uma trinca|tá ok, só que falta limpar|tudo certo, só uma rachadura no canto|tá quase',
    'quase pronto|acho que sim|acho que tá certo|talvez|não sei|sei lá|não dá pra ver|não consegui ver|não olhei|depende|tá razoável|parece que sim|tá espirrando|sim, tá espirrando',
    'tá esquisito|tá estranho|tá solto não|tá certo não|não está sem trinca|não tá tão ruim|não tá muito torto|a maioria tá certa|metade tá pronta|ficou|tem|bom, mas',
    'tá bom, mas o rapaz volta amanhã|bom só que riscou|está bom com uma trinca|tá certo menos o canto|era pra tá certo e tá torto|fala aí|hum|o pedreiro já foi embora|não tem nada',
    'sim tá torto|noventa, mas tem trinca|sem trinca, mancha ou fissura|tá certo mas falta pintar|sem trinca com mancha|sem trinca e torto|tá certo e torto'].join('|')
};
const virou = (f, ctx) => { const e = V.entender(f, ctx); return !e.conflito && e.pol || 'nada'; };
for (const k in FRASES) test('voz: ' + k, () => { const l = FRASES[k].split('|'); assert.ok(l.length >= 50); assert.deepStrictEqual(l.map(f => [f, virou(f, { itens: porta })]), l.map(f => [f, k])); });
test('voz: qualquer elogio com defeito junto nunca vira conforme', () => {
  const bom = ['sim', 'tá bom', 'tá certo', 'tudo ok', 'beleza', 'ficou perfeito'], ruim = ['tá raspando', 'tem trinca', 'tá solto', 'falta uma placa', 'não fecha', 'tá pegando', 'descolou', 'tem folga', 'tá meio torto'];
  for (const b of bom) for (const r of ruim) for (const f of [b + ' ' + r, b + ', ' + r, b + ' mas ' + r, r + ' ' + b, r + ' mas ' + b]) assert.notStrictEqual(virou(f, { itens: porta }), 'sim', f);
});
test('voz: folga e fresta que a ficha pede não são defeito nem acerto', () => {
  const v = (f, id) => virou(f, { it: shaft.find(x => x.id === id), itens: shaft });
  for (const [f, id, q] of [['não tem folga', '2.4', 'nada'], ['a folga tá certa', '2.4', 'sim'], ['não tem fresta', '2.11', 'nada'], ['sim, os furos tão no lugar certo', '1.5', 'sim'], ['os furos tão fora do lugar', '1.5', 'nao'], ['sim, tem fita em todas as juntas', '2.9', 'sim'], ['não tem protótipo', '1.4', 'nao']]) assert.strictEqual(v(f, id), q, f);
});
// lista fechada: sobrou palavra que não se conhece, ou não é agora, não é conforme
test('voz: ressalva, parte, passado, futuro e condição perguntam de novo', () => {
  const l = ['sim, com esforço|sim, forçando|sim com dificuldade|sim, na marra|ok, um lado|conforme com ressalvas|aprovado com restrição|vai ficar bom|se lixar fica ok|ontem tava ok|sim, apertada|ok com ressalva|sim, por enquanto|devia estar ok|ninguém conferiu, mas ok',
    'demorou mas ficou bom|estava ok|era ok|vai estar certo|quando secar fica bom|tá ok por ora|pode ser|sim, pode ser|deveria estar ok|achei que tava certo|ok, meio|tá ok em cima|só o batente tá ok|a de cima tá ok|ok no canto|sim, 2 de 3|ok, duas|tá certo ou não|sim, segundo o pedreiro|ok, precisa pintar|ainda tá bom|pronto|seria conforme|sim, empurrando'].join('|').split('|');
  for (const itens of [porta, shaft]) for (const it of itens) assert.deepStrictEqual(l.filter(f => virou(f, { it, itens }) === 'sim' && !(it.tipo === 'medida' && f === 'ok, duas')), [], it.id);   // em medida, "duas" é a medida
  assert.strictEqual(V.entender('sim, com esforço', {}).livre, 'sim');
});
test('voz: palavra do próprio item, ou do outro que foi citado, é conhecida', () => {
  const forro = w.FVQ_MODELOS[1].itens, v = (f, l, id) => virou(f, { it: l.find(x => x.id === id), itens: l });
  for (const [f, l, id] of [['não pega no piso', porta, 'folha'], ['a porta tá abrindo e fechando', porta, 'folha'], ['o batente tá bem fixado na parede', porta, 'batente'], ['dobradiça e fechadura ok', porta, 'ferragens'], ['sim, mas o nível deu 3', forro, 'juntas'], ['sim, e o alçapão também', forro, 'juntas'], ['as frestas foram preenchidas com massa de gesso', shaft, '2.11']]) assert.strictEqual(v(f, l, id), 'sim', f);
});
test('voz: "sem foto" dito tarde não responde o item seguinte', () => {
  for (const f of ['sem foto', 'não precisa de foto', 'depois eu coloco a foto', 'deixa a foto pra depois', 'pula a foto']) { const e = V.entender(f, { it: porta[2], itens: porta }); assert.deepStrictEqual([e.pol, e.conflito, e.cmds], [null, false, ['semfoto']], f); }
});
test('voz: medida e comando continuam', () => {
  assert.strictEqual(V.entender('noventa, mas tem trinca').num.valor, 90); assert.strictEqual(V.entender('dois e meio, tá bom').num.valor, 2.5); assert.strictEqual(V.entender('deu 3,5 milímetros').num.valor, 3.5);
  assert.ok(V.entender('não se aplica').cmds.includes('na')); for (const f of ['não existe folga', 'não precisa arrumar nada']) assert.ok(!V.entender(f).cmds.includes('na'), f);
});
