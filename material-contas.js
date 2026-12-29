/* Contas do Almoxarifado e das Cerâmicas (versão nova): caixas previstas, quantitativos por apartamento,
   acima do previsto e o relatório por período. Sem tela e sem banco: funciona no navegador
   (window.MaterialContas) e no Node, para os testes. */
(function (root) {
  'use strict';
  const PROD0 = { nome: '?', larg_cm: 60, comp_cm: 60, pecas_cx: 6, cx_pallet: 40 };
  const pcx = pr => +(pr || PROD0).pecas_cx || 6;
  const m2Peca = pr => (+pr.larg_cm || 60) * (+pr.comp_cm || 60) / 10000;
  // rodapé: a peça é cortada em tiras da altura dele
  const rendRodape = (pr, h) => { const a = +pr.larg_cm || 60, b = +pr.comp_cm || 60; return Math.max(1, Math.floor(Math.min(a, b) / (+h || 10))) * Math.max(a, b) / 100; };
  function pecasCalc(pt, pr) { const m = +pt.medida || 0; return !m ? 0 : Math.ceil(m / (pt.tipo === 'linear' ? rendRodape(pr, pt.altura_cm) : m2Peca(pr)) - 1e-9); }
  const pecasParte = (pt, pr) => pt.pecas != null && pt.pecas !== '' ? +pt.pecas : pecasCalc(pt, pr);
  const baseEst = (e, pr) => (e.partes || []).reduce((s, pt) => s + pecasParte(pt, pr), 0);
  const comPerda = (n, perda) => Math.ceil(n * (1 + (+perda || 0) / 100) - 1e-9);
  const totalEst = (e, pr) => comPerda(baseEst(e, pr), e.perda);
  const limCx = (pecas, n) => Math.ceil(pecas / n - 1e-9) * n;
  // piso com a perda dele; o resto do total (parede, rodapé e a perda deles) é da parede. O total é o mesmo de sempre
  function etapasDe(e, pr) {
    const pt = (e.partes || []).find(x => /^piso$/i.test(String(x.parte || '').trim())), tot = totalEst(e, pr);
    const piso = pt ? Math.min(tot, comPerda(pecasParte(pt, pr), e.perda)) : 0;
    return piso > 0 && piso < tot ? { tot, piso, parede: tot - piso } : null;
  }
  // "14,40 m² em peças de 0,36 m²" ...: a conta escrita, para conferir
  function contaTxt(e, pr) {
    const n = pcx(pr), f = v => (+v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 }), t = totalEst(e, pr), b = baseEst(e, pr);
    const l = (e.partes || []).map(pt => { const p = pecasParte(pt, pr), man = pt.pecas != null && pt.pecas !== '';
      return pt.parte + ': ' + f(pt.medida) + (pt.tipo === 'linear' ? ' m, cada peça rende ' + f(rendRodape(pr, pt.altura_cm)) + ' m' : ' m², cada peça tem ' + f(m2Peca(pr)) + ' m²') + ' = ' + p + ' peças' + (man ? ' (ajustado à mão)' : ''); });
    l.push(b + ' peças com ' + f(e.perda) + '% de perda = ' + t + ' peças'); l.push(t + ' peças em caixas de ' + n + ' = ' + Math.ceil(t / n - 1e-9) + ' caixas');
    return l;
  }

  /* ---------- quantitativos: a medida vale para o final; 'unidade' é a exceção de um apartamento ---------- */
  function ambientesDe(EST, un, finalDe) {
    const porOrdem = l => l.sort((x, y) => (x.ordem || 0) - (y.ordem || 0));
    if (!un) return porOrdem(EST.filter(e => e.local === 'pavimento'));
    const so = EST.filter(e => e.local === 'unidade' && e.final === String(un)), nomes = new Set(so.map(e => e.ambiente));
    return porOrdem(EST.filter(e => e.local === 'apto' && e.final === finalDe(un) && !nomes.has(e.ambiente)).concat(so));
  }
  const partesK = ps => (ps || []).map(p => [p.parte, p.tipo === 'linear' ? 'linear' : 'area', +p.medida || 0, p.tipo === 'linear' ? +p.altura_cm || 10 : null, p.pecas == null || p.pecas === '' ? null : +p.pecas]);
  const specK = s => JSON.stringify([s.produto || null, +s.perda || 0, partesK(s.partes)]);
  /* mud: Map "apto|ambiente" → { produto, perda, partes } já como deve ficar. Devolve o que gravar:
     o valor mais comum do final fica na linha do final; só o apartamento diferente ganha linha própria. */
  function aplicarMudancas(EST, unidades, mud, finalDe, uuid) {
    const grava = [], apaga = [], feitos = new Set();
    for (const k of mud.keys()) {
      const i = k.indexOf('|'), un = k.slice(0, i), amb = k.slice(i + 1), fin = finalDe(un), g = fin + '|' + amb; if (feitos.has(g)) continue; feitos.add(g);
      const base = EST.find(e => e.local === 'apto' && e.final === fin && e.ambiente === amb), uns = unidades.filter(u => finalDe(u) === fin);
      const linha = u => EST.find(e => e.local === 'unidade' && e.final === u && e.ambiente === amb) || base;
      const spec = new Map(), conta = new Map();
      for (const u of uns) { const e = linha(u); if (!e) continue; const s = Object.assign({ produto: e.produto, perda: +e.perda || 0, partes: e.partes }, mud.get(u + '|' + amb)); spec.set(u, s); conta.set(specK(s), (conta.get(specK(s)) || 0) + 1); }
      if (!spec.size) continue;
      const kBase = base && specK(base), max = Math.max(...conta.values());
      const novo = base ? (conta.get(kBase) === max ? kBase : [...conta].find(x => x[1] === max)[0]) : null;
      const antes = EST.filter(e => e.local === 'unidade' && e.ambiente === amb && finalDe(e.final) === fin);
      let fora = 0; const mod = base || antes[0];
      for (const [u, s] of spec) { const velho = antes.find(e => e.final === u);
        if (specK(s) === novo) { if (velho) apaga.push(velho.id); continue; }
        fora++; if (velho && specK(velho) === specK(s)) continue;
        grava.push(Object.assign({}, mod, velho || { id: uuid() }, s, { local: 'unidade', final: u, qtd: 1 })); }
      if (base) { const s = [...spec.values()].find(x => specK(x) === novo), qtd = Math.max(0, (+base.qtd || 0) + antes.length - fora);
        if (novo !== kBase || qtd !== +base.qtd) grava.push(Object.assign({}, base, { produto: s.produto, perda: s.perda, partes: s.partes, qtd })); }
    }
    return { grava, apaga };
  }

  /* ---------- acima do previsto: 1 caixa a mais sai com motivo; o resto vira pedido à Engenharia ---------- */
  // falta: peças que a etapa ainda precisa. resta: quanto o local inteiro ainda aceita (previsto + 1 caixa − entregue).
  // autorizado: peças que a Engenharia já liberou. livre: é a Engenharia
  function repartir(quer, falta, n, { livre, autorizado, resta = Infinity } = {}) {
    const normal = limCx(Math.max(0, falta), n), teto = livre ? Infinity : Math.max(0, Math.min(normal + n, resta), autorizado || 0);
    const sai = Math.min(quer, teto); return { sai, pede: quer - sai, acima: Math.max(0, sai - normal) };
  }

  /* ---------- relatório por período ---------- */
  const pad = n => String(n).padStart(2, '0');
  const diaDe = s => { const d = new Date(s); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const r3 = v => Math.round(v * 1000) / 1000, CERAMICA = 'Cerâmica', SEM_CAT = 'Sem categoria', SEM_EMP = 'Sem empresa';
  const ENTRA = t => t === 'entrada' || t === 'devolucao' || t === 'ajuste';
  /* D: { MAT, MOV, empresaDe, PROD, PAL, CMOV, empresaCer, nomeDe }. de e ate: 'aaaa-mm-dd', os dois dentro */
  function relatorio(D, de, ate, cat) {
    const dias = Math.max(1, Math.round((new Date(ate + 'T12:00') - new Date(de + 'T12:00')) / 864e5) + 1), dentro = s => { const d = diaDe(s); return d >= de && d <= ate; };
    const item = new Map(), emp = new Map(), linhas = [], quer = c => !cat || c === cat;
    const it = (k, x) => { if (!item.has(k)) item.set(k, Object.assign({ entrou: 0, saiu: 0, devolvido: 0, perda: 0, ajuste: 0, estoque: 0 }, x)); return item.get(k); };
    const naEmpresa = (nome, k, x, q, dev) => { nome = nome || SEM_EMP; if (!emp.has(nome)) emp.set(nome, new Map()); const m = emp.get(nome); if (!m.has(k)) m.set(k, { nome: x.nome, un: x.un, retirou: 0, devolveu: 0 }); m.get(k)[dev ? 'devolveu' : 'retirou'] += q; };
    const mats = new Map((D.MAT || []).map(m => [m.id, m]));
    for (const m of D.MOV || []) { const mt = mats.get(m.material); if (!mt || !quer(mt.categoria || SEM_CAT)) continue; const q = +m.qtd || 0;
      const x = it('m' + mt.id, { nome: mt.nome, codigo: mt.codigo, un: mt.unidade || 'un', cat: mt.categoria || SEM_CAT, usado: mt.ativo !== false });
      x.estoque += ENTRA(m.tipo) ? q : -q; if (!dentro(m.em)) continue;
      if (m.tipo === 'entrada') x.entrou += q; else if (m.tipo === 'saida') x.saiu += q; else if (m.tipo === 'devolucao') x.devolvido += q; else if (m.tipo === 'perda') x.perda += q; else x.ajuste += q;
      const e = D.empresaDe(m); if (m.tipo === 'saida' || m.tipo === 'devolucao') naEmpresa(e, 'm' + mt.id, x, q, m.tipo === 'devolucao');
      if (m.tipo === 'saida' || m.tipo === 'devolucao') linhas.push({ em: m.em, tipo: m.tipo === 'saida' ? 'Retirada' : 'Devolução', nome: mt.nome, codigo: mt.codigo, cat: x.cat, qtd: q, un: x.un, pessoa: m.pessoa_nome || '', empresa: e, onde: [m.pavimento, m.local].filter(Boolean).join(', '), motivo: '', obs: m.obs || '', por: m.por }); }
    if (quer(CERAMICA)) {
      const prods = new Map((D.PROD || []).map(p => [p.id, p])), pals = new Map((D.PAL || []).map(p => [p.id, p]));
      const xc = pr => it('c' + pr.id, { nome: pr.nome, codigo: pr.codigo || '', un: 'cx', cat: CERAMICA, usado: true });
      for (const p of D.PAL || []) { const pr = prods.get(p.produto); if (!pr) continue; const x = xc(pr); x.estoque += p.caixas; if (dentro(p.recebido_em)) x.entrou += p.caixas; }
      for (const m of D.CMOV || []) { const p = pals.get(m.pallet), pr = p && prods.get(p.produto); if (!pr) continue; const q = m.pecas / pcx(pr), x = xc(pr), sai = m.tipo === 'entrega' || m.tipo === 'quebra';
        x.estoque += sai ? -q : q; if (!dentro(m.em)) continue;
        x[{ entrega: 'saiu', devolucao: 'devolvido', quebra: 'perda', ajuste: 'ajuste' }[m.tipo]] += q;
        if (m.tipo !== 'entrega' && m.tipo !== 'devolucao') continue; const e = D.empresaCer(m); naEmpresa(e, 'c' + pr.id, x, q, m.tipo === 'devolucao');
        linhas.push({ em: m.em, tipo: m.tipo === 'entrega' ? 'Retirada' : 'Devolução', nome: pr.nome, codigo: p.serie || '', cat: CERAMICA, qtd: r3(q), un: 'cx', pessoa: m.funcionario_nome || '', empresa: e, onde: [m.pavimento, m.unidade, m.ambiente, m.etapa === 'piso' ? 'piso' : m.etapa === 'parede' ? 'parede' : ''].filter(Boolean).join(', '), motivo: m.motivo || '', obs: m.obs || '', por: m.por }); }
    }
    const itens = [...item.values()].map(x => { for (const k of ['entrou', 'saiu', 'devolvido', 'perda', 'ajuste', 'estoque']) x[k] = r3(x[k]);
      x.liquido = r3(x.saiu - x.devolvido); const porDia = x.liquido / dias; x.acaba = x.liquido > 0 && x.estoque / porDia <= 10 ? Math.max(0, Math.floor(x.estoque / porDia)) : null; return x; })
      .filter(x => x.entrou || x.saiu || x.devolvido || x.perda || x.ajuste || (x.usado && x.estoque > 0)).sort((a, b) => b.liquido - a.liquido || a.nome.localeCompare(b.nome, 'pt-BR'));
    const empresas = [...emp].map(([nome, m]) => ({ nome, itens: [...m.values()], qtd: r3([...m.values()].reduce((s, x) => s + x.retirou - x.devolveu, 0)) })).sort((a, b) => b.qtd - a.qtd);
    linhas.sort((a, b) => new Date(b.em) - new Date(a.em));
    return { itens, empresas, linhas, total: r3(itens.reduce((s, x) => s + x.liquido, 0)), dias };
  }
  // as três abas da planilha
  function abas(R, nomeDe) {
    const hora = s => { const d = new Date(s); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }, data = s => { const d = new Date(s); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12); };
    return [
      { nome: 'Por item', larg: [34, 12, 20, 9, 10, 10, 11, 10, 12, 12], linhas: [['Item', 'Código', 'Categoria', 'Unidade', 'Entrou', 'Saiu', 'Devolvido', 'Perda', 'Contagem', 'Em estoque']].concat(R.itens.map(x => [x.nome, x.codigo, x.cat, x.un, x.entrou, x.saiu, x.devolvido, x.perda, x.ajuste, x.estoque])) },
      { nome: 'Por empresa', larg: [26, 34, 9, 10, 10, 12], linhas: [['Empresa', 'Item', 'Unidade', 'Retirou', 'Devolveu', 'Ficou com']].concat(R.empresas.flatMap(e => e.itens.slice().sort((a, b) => b.retirou - a.retirou).map(x => [e.nome, x.nome, x.un, r3(x.retirou), r3(x.devolveu), r3(x.retirou - x.devolveu)]))) },
      { nome: 'Cada retirada', larg: [11, 7, 11, 34, 14, 20, 10, 9, 24, 24, 30, 26, 30, 18], linhas: [['Data', 'Hora', 'Movimento', 'Item', 'Código', 'Categoria', 'Quantidade', 'Unidade', 'Quem', 'Empresa', 'Para onde', 'Motivo do excesso', 'Observação', 'Registrou']].concat(R.linhas.map(l => [data(l.em), hora(l.em), l.tipo, l.nome, l.codigo, l.cat, l.qtd, l.un, l.pessoa, l.empresa || SEM_EMP, l.onde, l.motivo, l.obs, nomeDe(l.por)])) }
    ];
  }
  const API = { PROD0, CERAMICA, SEM_CAT, pcx, m2Peca, rendRodape, pecasCalc, pecasParte, baseEst, totalEst, limCx, etapasDe, contaTxt, ambientesDe, aplicarMudancas, specK, repartir, relatorio, abas, diaDe };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.MaterialContas = API;
})(typeof window !== 'undefined' ? window : globalThis);
