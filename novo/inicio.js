/* "O que resolver hoje": transforma a resposta de inicio(p_obra) (banco, passo 41 H) nas linhas da tela, da mais urgente para a menos.
   Sem página: testado em testes/inicio.test.js */
(function (f) { if (typeof module === 'object') module.exports = f(); else window.Inicio = f(); })(function () {
  'use strict';
  const plural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
  const junta = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1];
  const dia = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) : '';
  const dif = (a, b) => Math.round((Date.parse(a.slice(0, 10) + 'T12:00:00Z') - Date.parse(b.slice(0, 10) + 'T12:00:00Z')) / 864e5);
  const quando = (d, hoje, lib) => { if (lib) return 'já começou'; if (!d) return 'está para começar'; const n = dif(d, hoje); return n < 0 ? 'devia ter começado em ' + dia(d) : n === 0 ? 'começa hoje' : n === 1 ? 'começa amanhã' : 'começa em ' + dia(d); };
  const andar = p => /pavimento/i.test(p) ? 'o ' + p : p;
  // artigo antes do ofício ('o gesseiro'); nome de pessoa ou de empresa fica como foi escrito
  const comArtigo = (nome, oficios) => !(oficios || []).includes(nome) ? nome : (/^\S*(eza|ança|ura|ção|aria|agem|ica)(\s|$)/i.test(nome) ? 'a ' : 'o ') + nome[0].toLowerCase() + nome.slice(1);
  const maius = t => t[0].toUpperCase() + t.slice(1);
  // fora: { oficios: [nomes], equipes: [{pavimento, servico, equipe}], romper: [{hoje, pendentes}], cura: [{hoje, breve, prox}], liberar: pessoas sem cargo }
  function itens(j, perfil, fora) {
    j = j || {}; fora = fora || {}; const c = j.contagens || {}, hoje = j.hoje || new Date().toISOString().slice(0, 10), out = [], campo = perfil === 'campo';
    const mais = (ordem, icone, titulo, texto, botao, href) => out.push({ ordem, icone, titulo, texto, botao, href });
    // avisos de modificação, por apartamento
    const por = new Map(); const jaFoi = campo ? [] : (j.avisar || []).filter(a => a.avisado), avisados = [...new Set(jaFoi.map(a => a.unidade))], fora0 = [...new Set(jaFoi.map(a => a.oficio))].filter(o => (fora.semLogin || []).includes(o));
    for (const a of (j.avisar || []).filter(a => campo || !a.avisado)) { const k = a.unidade; if (!por.has(k)) por.set(k, []); por.get(k).push(a); }
    const aptos = [...por.values()].map(l => l.sort((a, b) => (b.liberada ? 1 : 0) - (a.liberada ? 1 : 0) || String(a.inicio || '9').localeCompare(String(b.inicio || '9')))).sort((a, b) => (b[0].liberada ? 1 : 0) - (a[0].liberada ? 1 : 0) || String(a[0].inicio || '9').localeCompare(String(b[0].inicio || '9')));
    aptos.slice(0, aptos.length > 4 ? 3 : 4).forEach((l, k) => { const a = l[0], perto = a.liberada || (a.inicio && dif(a.inicio, hoje) <= 1), of = junta([...new Set(l.map(x => { const e = (fora.equipes || []).find(q => q.servico === x.servico && q.pavimento === x.pavimento && q.equipe); return e ? e.equipe : x.oficio ? comArtigo(x.oficio, fora.oficios) : 'a equipe de ' + x.servico; }))]);
      mais((perto ? 0 : 4) + k / 10, 'modificacoes', campo ? 'Ler o que muda no ' + a.unidade : 'Avisar ' + of + ' sobre o ' + a.unidade, a.servico + ' ' + quando(a.inicio, hoje, a.liberada) + '. ' + (a.titulo || ''), campo ? 'Ler' : 'Ver e avisar', 'personalizacoes.html?p=' + a.id); });
    if (aptos.length > 4) mais(4.9, 'modificacoes', 'Mais ' + (aptos.length - 3) + ' apartamentos modificados para avisar', junta(aptos.slice(3, 9).map(l => l[0].unidade)) + (aptos.length > 9 ? ' e outros' : '') + '.', 'Ver', 'personalizacoes.html?ver=avisar');
    if (avisados.length) mais(4.95, 'modificacoes', 'Falta a equipe confirmar a leitura ' + (avisados.length === 1 ? 'no ' + avisados[0] : 'em ' + avisados.length + ' apartamentos'), (fora0.length ? 'Ninguém destas equipes usa o site: ' + junta(fora0) + '. Avise e registre quem foi avisado. ' : 'Quem não usa o site não recebe o aviso: avise e registre. ') + (avisados.length > 1 ? junta(avisados.slice(0, 6)) + (avisados.length > 6 ? ' e outros' : '') + '.' : ''), 'Ver', avisados.length === 1 ? 'personalizacoes.html?p=' + j.avisar.find(a => a.unidade === avisados[0]).id : 'personalizacoes.html');
    const m = j.minhas || {};
    if (campo) { if (m.abertas) mais(m.vencidas ? 1 : 2, 'pendencias', 'Corrigir ' + plural(m.abertas, 'pendência', 'pendências'), m.vencidas ? plural(m.vencidas, 'já venceu', 'já venceram') + '.' : 'Nenhuma vencida.', 'Abrir', 'pendencias.html?ver=minhas');
      if (m.cientes && !aptos.length) mais(1.5, 'modificacoes', 'Ler ' + plural(m.cientes, 'modificação', 'modificações'), 'Falta a sua confirmação de leitura.', 'Ler', 'personalizacoes.html'); }
    else {
      const v = j.vencidas || [], tv = v.length ? c.vencidas || v.reduce((s, x) => s + x.total, 0) : 0;   // sem nomes, não é quem cobra; o banco manda só os 6 primeiros nomes; o total vem à parte
      if (tv) { const desde = v.map(x => x.desde).filter(Boolean).sort()[0]; mais(1, 'pendencias', 'Cobrar ' + plural(tv, 'pendência vencida', 'pendências vencidas'), maius(junta(v.slice(0, 3).map(x => (x.quem ? comArtigo(x.quem, fora.oficios) + ' tem ' + x.total : x.total + ' sem responsável')))) + (v.length > 3 ? ', e outros' : '') + '.' + (desde ? ' A mais antiga venceu em ' + dia(desde) + '.' : ''), 'Ver', 'pendencias.html?ver=vencidas'); }
      const r = (j.reinspecionar || []).filter(x => x.corrigidas).sort((a, b) => b.corrigidas - a.corrigidas);
      r.slice(0, 2).forEach((x, k) => mais(2 + k / 10, 'andar', 'Reinspecionar ' + andar(x.pavimento), plural(x.total, 'pendência', 'pendências') + '. ' + (x.corrigidas === x.total ? (x.total === 1 ? 'Já foi corrigida, segundo quem fez.' : 'Todas já corrigidas, segundo quem fez.') : x.corrigidas + (x.corrigidas === 1 ? ' já corrigida, segundo quem fez.' : ' já corrigidas, segundo quem fez.')), 'Reinspecionar', 'pendencias.html?pav=' + encodeURIComponent(x.pavimento) + '&ver=reinspecionar'));
    }
    if (c.avaliar) mais(3, 'pendencias', 'Avaliar ' + plural(c.avaliar, 'sugestão de pendência', 'sugestões de pendência'), 'Escolher quem corrige e até quando.', 'Avaliar', 'pendencias.html?ver=avaliar');
    if (c.servicos_faltam) mais(3.2, 'planejamento', 'Atualizar ' + plural(c.servicos_faltam, 'serviço de hoje', 'serviços de hoje'), 'Andou, terminou ou parou.', 'Atualizar', 'planejamento.html?aba=hoje');
    const f = j.confirmar || []; if (f.length) mais(3.3, 'planejamento', f.length === 1 ? 'Confirmar 1 serviço dado por terminado' : 'Confirmar ' + f.length + ' serviços dados por terminados', junta(f.slice(0, 2).map(x => x.texto)) + (f.length > 2 ? ' e outros' : '') + '.', 'Conferir', 'planejamento.html?aba=hoje');
    const p = j.pedidos || []; if (p.length) mais(3.4, 'ceramicas', p.length === 1 ? 'Decidir ' + plural(+p[0].caixas || p[0].pecas, +p[0].caixas ? 'caixa a mais' : 'peça a mais', +p[0].caixas ? 'caixas a mais' : 'peças a mais') + ' para o ' + p[0].unidade : 'Decidir ' + p.length + ' pedidos de cerâmica', p.length === 1 ? (p[0].quem || 'Pedido') + ': ' + (p[0].motivo || 'sem motivo escrito') + '.' : 'Para ' + junta(p.slice(0, 5).map(x => 'o ' + x.unidade)) + '.', 'Decidir', 'almoxarifado.html?aba=ceramicas&ver=pedidos');
    if (c.aprovar && ['admin', 'engenharia'].includes(perfil)) mais(3.6, 'modificacoes', 'Aprovar ' + plural(c.aprovar, 'modificação', 'modificações'), 'Enquanto não aprova, o apartamento fica fora da liberação.', 'Ver', 'personalizacoes.html?ver=aprovar');
    const rp = (fora.romper || []).reduce((s, x) => ({ hoje: s.hoje + (+x.hoje || 0), pend: s.pend + (+x.pendentes || 0) }), { hoje: 0, pend: 0 });
    if (rp.hoje || rp.pend) mais(rp.hoje ? 1.2 : 3.7, 'concretagem', rp.hoje ? plural(rp.hoje, 'corpo de prova rompe', 'corpos de prova rompem') + ' hoje' : 'Lançar ' + plural(rp.pend, 'resultado', 'resultados') + ' de corpo de prova', rp.hoje && rp.pend ? 'E ' + plural(rp.pend, 'está', 'estão') + ' sem resultado.' : 'Concretagem.', 'Ver', 'concretagem.html');
    const cu = (fora.cura || [])[0]; if (cu) mais(cu.hoje ? 3.8 : 6, 'fachadas', cu.hoje ? plural(cu.hoje, 'área da fachada liberada', 'áreas da fachada liberadas') + ' hoje' : plural(cu.breve, 'área da fachada libera', 'áreas da fachada liberam') + ' em até 3 dias', cu.hoje && cu.prox ? 'Pode começar ' + cu.prox + '.' : 'Fim da cura.', 'Ver', 'fachadas.html');
    if (c.estoque_baixo) mais(5, 'almoxarifado', plural(c.estoque_baixo, 'material abaixo do mínimo', 'materiais abaixo do mínimo'), 'Conferir e comprar.', 'Ver', 'almoxarifado.html?ver=baixo');
    if (fora.liberar) mais(5.5, 'pessoa', 'Liberar ' + plural(fora.liberar, 'pessoa', 'pessoas'), 'Criaram conta e estão sem cargo.', 'Abrir', 'admin.html?filtro=aguardando');
    return out.sort((a, b) => a.ordem - b.ordem);
  }
  // '8º pavimento' → '8º'; '801' no 8º → '01'
  const curto = p => { const m = /^(\d+)\s*[ºªo°]/.exec(p); return m ? m[1] + 'º' : String(p || ''); };
  const final = (u, pav) => { const m = /^(\d+)/.exec(pav || ''); return m && String(u).startsWith(m[1]) && String(u).length > m[1].length ? String(u).slice(m[1].length) : String(u); };
  return { itens, curto, final, quando };
});
