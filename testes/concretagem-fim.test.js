const t = require('node:test'), A = require('node:assert'), F = require('../novo/concretagem-fim.js');
// regra do motor em miniatura: bad quando o de 28 dias fica abaixo do fck, pend sem resultado
const st = (c, x) => { if (!x.cp) return { st: 'none', ages: [] }; const s = x.r == null ? (x.cedo ? 'wait' : 'pend') : x.r >= x.fck ? 'ok' : 'bad'; return { st: s, ages: [{ a: '28', due: '2026-02-01', st: s, mx: x.r }] }; };
const conc = [{ id: 'c1', data: '2026-01-04', pav: '2º', caminhoes: [
  { id: 'a', ordem: 1, nf: '10', vol: 8, fck: 30, cp: 1, r: 35, areas: [1] }, { id: 'b', ordem: 2, nf: '11', vol: 8, fck: 30, cp: 1, r: 27.4, pilares: [1] },
  { id: 'd', ordem: 3, nf: '11', vol: 0, fck: 30, cp: 1, areas: [] }] }, { id: 'c2', data: '2026-01-02', pav: 'Térreo', caminhoes: [{ id: 'e', ordem: 1, nf: '9', vol: 7.5, areas: [1] }] }];
t('o que falta para encerrar: cada falta aparece uma vez, na ordem da obra', () => {
  A.deepEqual(F.faltas(conc, st).map(f => f.t.id + ' ' + f.tipo), ['e semcp', 'b fck', 'b nota', 'd resultado', 'd mapa', 'd nota']);
  A.match(F.faltas(conc, st).find(f => f.tipo === 'fck').texto, /fck 30, resultado de 28 dias 27,4 MPa/); A.match(F.faltas(conc, st).at(-1).texto, /Nota repetida, sem volume/);
});
t('decisão escrita tira o caminhão da lista e o resultado que ainda não venceu não é atraso', () => {
  const c = JSON.parse(JSON.stringify(conc)); c[0].caminhoes[1].decisao = { texto: 'Aceito pelo projetista' }; c[0].caminhoes[2].cedo = 1; const f = F.faltas(c, st).map(x => x.tipo);
  A.ok(!f.includes('fck') && f.includes('espera') && !f.includes('resultado')); A.equal(F.porPavimento(c, st, ['2º', 'Térreo'])[0].resultados, 'Aguardando a idade');
});
t('resumo e tabela por pavimento somam as notas e seguem a ordem do modelo', () => {
  A.deepEqual(F.resumo(conc, st), { concretagens: 2, caminhoes: 4, volume: 23.5, aprovados: 1 });
  const p = F.porPavimento(conc, st, ['2º', 'Térreo']); A.deepEqual(p.map(x => [x.pav, x.volume, x.mapa, x.resultados]), [['2º', 16, 'Falta C3', 'C2 abaixo do fck'], ['Térreo', 7.5, 'Caminhões desenhados', '1 sem corpo de prova']]);
});
t('peças sem caminhão registrado entram na conta: um caminhão em parte da laje não é mapa completo', () => {
  const l = [{ pav: 'Térreo', cam: [{ pct: 9 }] }, { pav: 'Térreo', cam: [] }, { pav: 'Térreo', cam: [] }, { pav: '2º', cam: [{ pct: 60 }, { pct: 38 }] }, { pav: '5º', cam: [] }], pc = F.porPeca(l), p = F.porPavimento(conc, st, ['Térreo', '2º'], pc);
  A.deepEqual(p.map(x => [x.mapa, x.mapaOk]), [['2 de 3 peças sem caminhão registrado, 1 coberta só em parte', false], ['Falta C3', false]]);
  const f = F.faltas(conc, st, pc).filter(x => x.tipo === 'peca'); A.deepEqual(f.map(x => [x.onde, x.n]), [['Térreo', 3]], 'andar sem concretagem não é falta');
  A.equal(F.porPavimento([conc[1]], st, [], F.porPeca([{ pav: 'Térreo', cam: [{ pct: 100 }] }]))[0].mapa, 'Completo');
});
