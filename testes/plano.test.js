/* Leitura do planejamento (plan-pdf.js), com textos inventados. */
const { test } = require('node:test'), assert = require('node:assert/strict'), P = require('../plan-pdf.js');
const PAVS = ['Térreo', ...Array.from({ length: 10 }, (_, i) => (i + 2) + 'º Pavimento'), 'Rooftop'];
const curto = n => n === 'Térreo' ? 'T' : n === 'Rooftop' ? 'R' : parseInt(n, 10);
const le = t => P.pavimentosNoTexto(t, PAVS).map(curto);

test('PCP: pavimentos citados no texto', () => {
  const casos = {
    'LIMPAR O 8º E 9º PAVIMENTOS': [8, 9], 'LIMPAR O 9º E 10º PAVIMENTO': [9, 10], 'LIMPAR O 4º E 6º PAVIMENTOS': [4, 6],
    'TUBO DO 5º AO TÉRREO': ['T', 2, 3, 4, 5], 'TUBO ENTRE O 5º E O TÉRREO': ['T', 2, 3, 4, 5], 'CABO DO 3º PAVIMENTO AO ROOFTOP': [3, 4, 5, 6, 7, 8, 9, 10, 11, 'R'],
    'MASSA NO 5ºPAV': [5], 'MASSA DO 4º AO 6º ANDAR': [4, 5, 6], 'MASSA NO 4º, 5º E 7º PAVIMENTOS': [4, 5, 7], 'MASSA NO 5º PAV E NO TÉRREO': ['T', 5], 'MASSA NO 8 E 9 PAV.': [8, 9],
    'MASSA NOS APTOS 01 A 12 NO 5º PAVIMENTO': [5], 'MASSA NOS APTOS 01 A 12, 5º PAVIMENTO': [5], 'PORTA DO APTO 412 E 512': [4, 5], 'PORTA DO APTO. 1005': [10],
    '2ª DEMÃO NO 6º PAVIMENTO (+3 DIAS)': [6], 'MASSA NO 5º PAVIMENTO E 2 SACADAS': [5], 'ETAPA 3, 5º PAV': [5], 'MASSA NO 5º PAVIMENTO E 6º': [5, 6], 'DE 2ª A 6ª NO TÉRREO': ['T'], 'LIMPEZA GERAL 3 VEZES': [],
    'TROCAR O PISO DO ROOFTOP': ['R'], 'ENTRE O 7º E O 9º PAVIMENTO': [7, 8, 9]
  };
  for (const [t, r] of Object.entries(casos)) assert.deepEqual(le(t), r, t);
});
test('data com ano de 2 ou 4 algarismos', () => {
  assert.equal(P.dataBR('02/11/26'), '2026-11-02'); assert.equal(P.dataBR('02/11/2026'), '2026-11-02'); assert.equal(P.dataBR('31/02/26'), null); assert.equal(P.dataBR('02/11/026'), null);
});
test('"+3 dias" com e sem parênteses; motivo pelo nome', () => {
  assert.equal(P.diasAMais('MASSA NO 5º PAV (+3 DIAS)'), 3); assert.equal(P.diasAMais('MASSA + 1 DIA'), 1); assert.equal(P.diasAMais('MASSA POR 3 DIAS'), 0);
  assert.equal(P.motivoTxt('5.2'), 'Atraso da tarefa antecedente do próprio'); assert.equal(P.motivoTxt('9.9'), '9.9'); assert.equal(P.motivoTxt('CHUVA'), 'CHUVA');
});

// páginas inventadas: cada linha é [y, [x, texto], ...]
const pagina = ls => [{ n: 1, w: 842, h: 595, items: ls.flatMap(([y, ...c]) => c.map(([x, s, h]) => ({ s, x, y, w: s.length * 4, h: h || 8, f: h ? 'T' : 'N' }))) }];
const mp = (cab, linhas) => P.lerMP(pagina([[40, [40, 'Planejamento de Médio Prazo — Obra Modelo', 14]], [55, [40, 'Reunião de 02/11/26 · próxima 09/11/26']], [70, [40, 'PINTURA', 12]], [85, ...cab], ...linhas]));
const CAB = [[40, 'Atividade'], [240, 'Local'], [320, 'Início'], [400, 'Término'], [480, 'Equipe'], [600, 'Situação']];
const lin = (y, a, i, f, s) => [y, [40, a], [240, '2º'], [320, i], [400, f], [480, 'Equipe A'], ...(s ? [[600, s]] : [])];

test('médio prazo: ano curto, situação em branco e trava do PDF mal lido', () => {
  const R = mp(CAB, [lin(100, 'MASSA', '02/11/26', '06/11/26', 'Próximas'), lin(115, 'TINTA', '09/11/26', '13/11/26', '')]);
  const L = R.grupos[0].linhas; assert.equal(L.length, 2); assert.equal(R.reuniao, '2026-11-02'); assert.equal(L[1].termino, '2026-11-13');
  assert.deepEqual(P.conferirMP(R, { n: 2, ref: '2026-10-26' }), { recusa: [], confirma: [] });
  assert.equal(P.conferirMP(R, { n: 80, ref: '2026-11-16' }).confirma.length, 2);
  const troca = CAB.map(c => c[1] === 'Início' ? [320, 'Data início'] : c);
  assert.match(P.conferirMP(mp(troca, [lin(100, 'MASSA', '02/11/26', '06/11/26', 'Próximas')]), null).recusa[0], /coluna Início/);
  assert.match(P.conferirMP(mp(CAB, [lin(100, 'MASSA', 'x', 'y', 'Próximas')]), null).recusa[0], /data de 1 das 1/);
  assert.match(P.conferirMP(mp(CAB, []), null).recusa[0], /nenhuma atividade/);
});

test('PCP: PPC da semana e de cada equipe, OK, motivo e sábado', () => {
  const cab = (y, n) => [y, [40, 'ID'], [70, n], [400, '2ª'], [425, '3ª'], [450, '4ª'], [475, '5ª'], [500, '6ª'], [525, 'Sáb'], [560, 'OK'], [600, 'Motivo'], [700, 'PPC']];
  const R = P.lerPCP(pagina([[40, [40, 'Plano Semanal Modelo'], [500, 'Semana 08/09 a 12/09/26 · PPC da semana: 50% (1/2)']], cab(60, 'PINTURA · Equipe A (2)'),
    [75, [45, '1'], [70, 'MASSA NO 5º PAV'], [400, 'X'], [560, 'OK']], [90, [45, '2'], [70, 'TINTA NO 6º PAV'], [527, 'X'], [560, 'NÃO'], [600, '5.2']], [105, [600, 'PPC da frente'], [700, '50%']]]));
  assert.equal(R.ppc, '50% (1/2)'); assert.deepEqual(R.semana, { ini: '2026-09-08', fim: '2026-09-12' }); assert.equal(R.frentes[0].ppc, '50%');
  const I = R.frentes[0].itens; assert.deepEqual(I[1].dias, [5]); assert.equal(I[1].motivo, '5.2'); assert.equal(I[0].ok, 'OK');
  assert.deepEqual(P.conferirPCP(R, { n: 3 }), { recusa: [], confirma: [] }); assert.equal(P.conferirPCP(R, { n: 40 }).confirma.length, 1);
  assert.equal(P.conferirPCP({ frentes: [] }, null).recusa.length, 1);
});
