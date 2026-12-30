/* Contas do encerramento da concretagem: o que falta, o resumo por pavimento e a lista por peça.
   Não toca na tela: quem chama passa as regras do motor (truckStatus, coverage…). */
(function (R) {
'use strict';
const num = v => Number(v) || 0, dBR = s => String(s || '').slice(0, 10).split('-').reverse().join('/'), mpa = v => num(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const temMapa = t => !!((t.areas || []).length || (t.pilares || []).length), nome = t => `C${t.ordem || '?'}${t.nf ? ', NF ' + t.nf : ', sem nota'}`;
function caminhoes(conc) { return conc.slice().sort((a, b) => a.data < b.data ? -1 : a.data > b.data ? 1 : 0).flatMap(c => (c.caminhoes || []).slice().sort((a, b) => num(a.ordem) - num(b.ordem)).map(t => ({ c, t }))); }
/* Peças do modelo nos pavimentos concretados. l: [{ pav, cam: [{ pct }] }], a mesma lista que vai para a pasta.
   sem = nenhum caminhão registrado; parte = menos de 90% da peça coberta pelo desenho */
function porPeca(l) { const m = new Map(); for (const p of l) { const o = m.get(p.pav) || { n: 0, sem: 0, parte: 0 }; o.n++; if (!p.cam.length) o.sem++; else if (p.cam.reduce((s, x) => s + x.pct, 0) < 90) o.parte++; m.set(p.pav, o); } return m; }
const dizPeca = o => [o.sem && `${o.sem} de ${o.n} ${o.n === 1 ? 'peça' : 'peças'} sem caminhão registrado`, o.parte && `${o.parte} coberta${o.parte > 1 ? 's' : ''} só em parte`].filter(Boolean).join(', ');
// pc (de porPeca) entra quando o modelo já foi contado
// tipos: peca (sem caminhão registrado, uma linha por pavimento), fck (abaixo sem decisão), resultado (venceu e não foi lançado), espera (ainda não venceu), semcp, mapa, nota
function faltas(conc, status, pc) {
  const out = [], l = caminhoes(conc), notas = new Map(); for (const { t } of l) if (t.nf) notas.set(String(t.nf).trim(), (notas.get(String(t.nf).trim()) || 0) + 1);
  for (const { c, t } of l) {
    const s = status(c, t), onde = `${nome(t)}, ${c.pav || 'sem pavimento'}`, por = (tipo, texto, extra) => out.push(Object.assign({ tipo, c, t, onde, texto }, extra));
    if (s.st === 'bad' && !(t.decisao && t.decisao.texto)) { const r = s.ages.filter(a => a.st === 'bad').pop(); por('fck', `fck ${t.fck}, resultado de ${r.a} dias ${mpa(r.mx)} MPa`); }
    if (!s.ages.length) por('semcp', 'Sem corpo de prova marcado');
    for (const a of s.ages) if (a.st === 'pend') por('resultado', `${a.a} dias, venceu em ${dBR(a.due)}`, { idade: a.a }); else if (a.st === 'semfck') por('resultado', 'Falta o fck de projeto', { idade: a.a }); else if (a.st === 'wait') por('espera', `${a.a} dias, rompe em ${dBR(a.due)}`, { idade: a.a });
    if (!temMapa(t)) por('mapa', 'Sem o desenho não dá para saber em que peça ele entrou');
    const n = [!t.nf && 'sem número da nota', t.nf && notas.get(String(t.nf).trim()) > 1 && 'nota repetida', !(num(t.vol) > 0) && 'sem volume'].filter(Boolean); if (n.length) por('nota', n.join(', ').replace(/^./, x => x.toUpperCase()));
  }
  if (pc) for (const pav of new Set(conc.map(c => c.pav))) { const o = pc.get(pav); if (o && o.sem + o.parte) out.push({ tipo: 'peca', n: o.sem + o.parte, onde: pav, texto: dizPeca(o) }); }
  return out;
}
function resumo(conc, status) { const l = caminhoes(conc); return { concretagens: conc.length, caminhoes: l.length, volume: l.reduce((s, x) => s + num(x.t.vol), 0), aprovados: l.filter(x => status(x.c, x.t).st === 'ok').length }; }
function porPavimento(conc, status, ordem, pc) {
  const m = new Map(); for (const c of conc) { const k = c.pav || 'Sem pavimento'; if (!m.has(k)) m.set(k, []); m.get(k).push(c); }
  const pos = k => { const i = ordem.indexOf(k); return i < 0 ? ordem.length : i; };
  return [...m].sort((a, b) => pos(a[0]) - pos(b[0]) || a[0].localeCompare(b[0], 'pt-BR', { numeric: true })).map(([pav, cs]) => { const l = caminhoes(cs), sem = l.filter(x => !temMapa(x.t)), ruim = l.filter(x => status(x.c, x.t).st === 'bad'), dec = ruim.filter(x => x.t.decisao && x.t.decisao.texto), f = faltas(cs, status).filter(x => x.tipo === 'resultado').length, esp = faltas(cs, status).filter(x => x.tipo === 'espera').length, semcp = l.filter(x => !status(x.c, x.t).ages.length).length, nm = a => a.map(x => 'C' + (x.t.ordem || '?')).join(', '), o = pc && pc.get(pav), falta = o ? dizPeca(o) : '';
    return { pav, concretagens: cs.length, caminhoes: l.length, volume: l.reduce((s, x) => s + num(x.t.vol), 0), mapa: sem.length ? 'Falta ' + nm(sem) + (falta ? '. ' + falta : '') : falta || (o ? 'Completo' : 'Caminhões desenhados'), mapaOk: !sem.length && !!o && !falta,
      resultados: ruim.length > dec.length ? nm(ruim.filter(x => !dec.includes(x))) + ' abaixo do fck' : f ? `Falta${f > 1 ? 'm' : ''} ${f} resultado${f > 1 ? 's' : ''}` : semcp ? `${semcp} sem corpo de prova` : esp ? 'Aguardando a idade' : dec.length ? 'Com decisão escrita' : 'Aprovado', resOk: !(ruim.length - dec.length || f || semcp || esp), grave: ruim.length > dec.length }; });
}
const R1 = { caminhoes, faltas, resumo, porPavimento, porPeca, temMapa, nome, dBR, mpa }; if (typeof module !== 'undefined') module.exports = R1; else R.Fim = R1;
})(this);
