/* Partes comuns da ficha do apartamento e da ficha do andar. As contas são testadas em testes/ficha.test.js */
(function (f) { if (typeof module === 'object') module.exports = f(); else window.Ficha = f(); })(function () {
  'use strict';
  const dia = s => s ? String(s).slice(8, 10) + '/' + String(s).slice(5, 7) : '';
  const local = s => { const d = new Date(s); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const junta = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1];
  // situação de um serviço modificado: [classe, ícone, texto]
  function situacao(s) {
    if (s.situacao === 'a_aprovar') return ['atencao', 'relogio', 'Falta aprovar'];
    if (s.situacao === 'pronta' || s.conferido_em) return ['certo', 'ok', 'Feito e conferido'];
    if (!s.servico) return ['atencao', '', 'Sem serviço marcado'];
    if (s.ciente) return ['fraco', '', 'Equipe avisada' + (s.ciente_em ? ' em ' + dia(local(s.ciente_em)) : '')];
    if (s.avisado_em) return typeof Casca !== 'undefined' && Casca.semLogin(s.oficio) ? ['atencao', 'avisar', 'Ninguém desta equipe usa o site. Avise e registre'] : ['atencao', '', 'A equipe ainda não confirmou'];
    return ['pare', 'avisar', s.mudou ? 'Mudou, avisar de novo' : 'Falta avisar a equipe'];
  }
  // situação de uma pendência
  function pendencia(p, hoje) {
    if (p.status === 'avaliacao') return ['atencao', 'Em avaliação']; if (p.status === 'corrigida') return ['atencao', 'Corrigida, falta conferir'];
    if (p.prazo && p.prazo < hoje) return ['pare', 'Venceu em ' + dia(p.prazo)]; return ['fraco', p.prazo ? 'Prazo ' + dia(p.prazo) : 'Sem prazo'];
  }
  /* serviços do andar: as atividades do médio prazo que estão valendo e as frentes, juntas pelo serviço das Listas.
     unidade: só os impedimentos dela. Devolve [{ nome, equipe, inicio, termino, classe, situacao, porque }] */
  function servicos(ativ, frentes, imp, hoje, unidade) {
    const usadas = new Set(), out = [], doApto = (imp || []).filter(i => !unidade || !i.unidade || String(i.unidade) === String(unidade));
    const linha = (nome, equipe, inicio, termino, serv) => { const f = frentes.find(x => x.servico === serv), im = doApto.filter(i => i.servico === serv), fora = f && f.liberada_em ? (f.fora || []).filter(x => !unidade || String(x.unidade) === String(unidade)) : [];
      let classe = 'fraco', situacao = !inicio ? 'Sem data' : inicio > hoje ? 'Começa em ' + dia(inicio) : termino && termino < hoje ? 'Devia ter acabado em ' + dia(termino) : 'Em andamento'; if (situacao[0] === 'D') classe = 'atencao'; if (situacao === 'Em andamento') classe = '';
      const pend = im.filter(i => i.tipo === 'pendencia'), porque = [];
      if (fora.length) { if (unidade) classe = 'pare', situacao = 'Ficou de fora da liberação'; porque.push(unidade ? (fora[0].motivo === 'aprovacao' ? 'A modificação ainda não foi aprovada.' : 'A equipe ainda não foi avisada da modificação.') : 'Liberado sem ' + junta(fora.map(x => x.unidade)) + '.'); }
      else if (im.length && !(f && f.liberada_em)) { if (unidade) classe = 'pare', situacao = 'Não liberar'; }
      if (pend.length) porque.push((pend.length === 1 ? 'Uma pendência trava: ' : pend.length + ' pendências travam: ') + junta([...new Set(pend.map(i => i.titulo + (unidade || !i.unidade ? '' : ' no ' + i.unidade)))].slice(0, 4)) + '.');
      out.push({ nome, equipe, inicio, termino, classe, situacao, liberada: !!(f && f.liberada_em), porque: porque.join(' ') }); if (serv) usadas.add(serv); };
    for (const a of ativ) linha(a.atividade, a.equipe, a.inicio, a.termino, a.servico);
    for (const f of frentes) if (!usadas.has(f.servico) && (f.previsto || doApto.some(i => i.servico === f.servico))) linha(f.servico, '', f.previsto, null, f.servico);
    return out.sort((a, b) => String(a.inicio || '9').localeCompare(String(b.inicio || '9')));
  }
  // cerâmica por ambiente: { ambiente, previsto, entregue (caixas), lotes, cliente }
  function ceramica(movs, ests, un, MC, finalDe) {
    const m = new Map(), pega = a => { if (!m.has(a)) m.set(a, { ambiente: a, previsto: null, entregue: 0, lotes: new Set(), ultima: '' }); return m.get(a); };
    for (const e of MC.ambientesDe(ests, un, finalDe)) { const x = pega(e.ambiente), pr = e.cer_produtos || null; if (!(e.partes || []).length) x.cliente = true; else x.previsto = Math.ceil(MC.totalEst(e, pr || { pecas_cx: 6 }) / ((pr && pr.pecas_cx) || 6)); x.produto = pr && pr.nome; }
    for (const v of movs) { const x = pega(v.ambiente || 'Sem ambiente'), p = v.cer_pallets || {}, n = (p.cer_produtos && p.cer_produtos.pecas_cx) || 6; x.entregue += (v.tipo === 'entrega' ? 1 : v.tipo === 'devolucao' ? -1 : 0) * v.pecas / n; if (v.tipo === 'entrega') { if (p.lote || p.tonalidade) x.lotes.add([p.tonalidade && 'tonalidade ' + p.tonalidade, p.lote && 'lote ' + p.lote].filter(Boolean).join(', ')); if (v.em > x.ultima) x.ultima = v.em; } }
    return [...m.values()].map(x => { x.entregue = Math.round(x.entregue * 10) / 10; x.lotes = [...x.lotes]; return x; });
  }
  return { dia, local, junta, situacao, pendencia, servicos, ceramica };
});
