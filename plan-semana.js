/* Semana do planejamento (versão nova): lista da reunião de sexta, serviços do dia, fechamento da semana e o
   cruzamento do PCP com o médio prazo. Sem tela e sem banco: navegador (window.PlanoSemana) e Node, para os testes. */
(function (root) {
  'use strict';
  const PP = root.PlanoPDF || (typeof require === 'function' ? require('./plan-pdf.js') : null), norm = PP.norm;
  const pad = n => String(n).padStart(2, '0'), iso = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const dt = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const somaDias = (s, n) => { const x = dt(s); x.setDate(x.getDate() + n); return iso(x); };
  const segunda = s => somaDias(s, -((dt(s).getDay() + 6) % 7));
  const equipeDe = i => [i.frente || i.equipe, i.empresa && i.empresa !== (i.frente || i.equipe) ? i.empresa : ''].filter(Boolean).join(', ') || 'Sem equipe';
  const semMais = t => String(t || '').replace(/\s*\(?\+\s*\d{1,2}\s*DIAS?\)?/gi, '').replace(/\s+/g, ' ').trim();
  // o mesmo serviço continua o mesmo se o PDF for importado de novo ou se mudar só o "+3 dias"
  const chave = i => norm(i.frente || i.equipe) + '|' + norm(semMais(i.texto));

  // o PCP vem todo em maiúsculas: na tela do celular vira frase (a lista para digitar continua como no sistema)
  const LIGA = /^(e|de|do|da|dos|das|no|na|nos|nas|ao|aos|a|o|os|as|em|com|sem|por|para|até|entre|sob|sobre|nº)$/i;
  const frase = t => { t = String(t || '').trim(); if (t !== t.toUpperCase()) return t; const r = t.split(' ').map(w => LIGA.test(w) || (/[AEIOUÀ-Ý]/.test(w) && w.replace(/[^A-ZÀ-Ý]/g, '').length > 3) ? w.toLowerCase() : w).join(' '); return r.charAt(0).toUpperCase() + r.slice(1); };

  /* ---------- fechamento: o que o PCP desta semana já tem marcado ----------
     marcas: linhas de plan_dia da semana. PDF fechado (OK/motivo) vale mais que o marcado aqui */
  function fechar(item, marcas) {
    const m = marcas.filter(x => x.chave === chave(item)).sort((a, b) => a.dia.localeCompare(b.dia)), ult = m[m.length - 1] || null, fim = m.filter(x => x.estado === 'terminou').pop() || null, parou = m.filter(x => x.estado === 'parou' && x.motivo).pop() || null;
    if (item.ok) { const nao = /^N/i.test(item.ok); return { ok: nao ? 'NÃO' : 'OK', motivo: nao ? item.motivo || '' : '', oficial: true, ult, fim }; }
    if (fim && ult.estado === 'terminou') return { ok: 'OK', motivo: '', confirmar: !fim.confirmado_em, ult, fim };
    if (ult) return { ok: 'NÃO', motivo: parou ? parou.motivo : '', andando: ult.estado === 'andou', ult, fim: null };
    return { ok: '', motivo: '', ult: null, fim: null };
  }
  /* serviços de um dia: os marcados para o dia, mais os que já deviam ter terminado nesta semana.
     k: 0 = segunda ... 5 = sábado */
  function doDia(itens, marcas, dia) {
    const si = segunda(dia), k = Math.round((dt(dia) - dt(si)) / 864e5), out = [];
    for (const i of itens) { const ds = i.dias || [], f = fechar(i, marcas), hoje = marcas.find(x => x.chave === chave(i) && x.dia === dia) || null, ultimo = Math.max(-1, ...ds);
      const antes = f.fim && f.fim.dia < dia;
      if (antes && !(f.confirmar)) continue;                                   // terminou e a Engenharia já confirmou
      if (!ds.includes(k) && !(ultimo < k && ultimo >= 0 && f.ok !== 'OK') && !f.confirmar && !hoje) continue;
      out.push({ item: i, hoje, f, ultimo, fim: ultimo <= k && !PP.diasAMais(i.texto), atrasou: ultimo >= 0 && ultimo < k, feito: !!hoje || !!antes }); }
    return out;
  }

  /* ---------- a lista da reunião de sexta ----------
     ctx: { si (segunda da semana que vem), itens (PCP desta semana), marcas, atv (médio prazo aberto: { id, atividade, local, grupo, equipe, i, f }),
            ligar(item) → id da atividade, util(dia) → bool, antes: itens dos PCPs mais velhos (só para saber quem faz o quê) }
     sobrou: não terminou; continua: "+3 dias" ou o médio prazo já começou; começa: começa na semana que vem */
  function montar(ctx) {
    const { si, itens, marcas, atv, ligar, util } = ctx, dias = [0, 1, 2, 3, 4].filter(k => util(somaDias(si, k))), out = [], usadas = new Set(), vistos = new Set();
    const por = (o) => { if (vistos.has(o.ref)) return; vistos.add(o.ref); out.push(o); }, noSab = i => (i.dias || []).includes(5), comSab = sim => sim ? [...dias, 5] : dias;
    for (const i of itens) { const a = ligar(i), mais = PP.diasAMais(i.texto), f = fechar(i, marcas); if (a) usadas.add(a);
      if (!mais && f.ok === 'OK') continue;
      if (f.ok === 'OK' && f.fim) continue;                                    // era para continuar, mas terminou antes
      const ds = comSab(noSab(i)), n = mais || Math.max(1, (i.dias || []).length - marcas.filter(x => x.chave === chave(i) && x.estado === 'andou').length);
      por({ origem: mais ? 'continua' : 'sobrou', equipe: i.frente || '', empresa: i.empresa || '', texto: semMais(i.texto) + (n > ds.length && ds.length ? ' (+' + (n - ds.length) + ' DIAS)' : ''), dias: ds.slice(0, n), ref: chave(i), atividade: a || null, motivo: f.motivo || '' }); }
    const sf = somaDias(si, 4), sab = somaDias(si, 5), hist = itens.concat(ctx.antes || []);
    for (const a of atv) { if (usadas.has(a.id) || !a.i || a.i > sf || !a.f || a.f < si) continue; const comeca = a.i >= si;
      // sábado só entra se o médio prazo termina nele, ou se a equipe já trabalha aos sábados e o serviço passa da semana
      const q = quemFaz(a, hist), e = q.item, ate = a.termino && a.termino > a.f ? a.termino : a.f;
      const ds = comSab(ate === sab || (ate > sab && e && itens.some(i => i.frente === e.frente && noSab(i)))).filter(k => { const d = somaDias(si, k); return d >= a.i && d <= ate; }); if (!ds.length) continue;
      let extra = 0; for (let d = sab; d <= a.f && extra < 99; d = somaDias(d, 1)) if (util(d)) extra++;
      const loc = String(a.local || '').trim();
      por({ origem: comeca ? 'comeca' : 'continua', equipe: e ? e.frente : a.equipe || a.grupo || '', empresa: e ? e.empresa || '' : '', texto: (a.atividade + ' ' + (/^\d+\s*[º°]?$/.test(loc) ? loc.replace(/\s*[º°]?$/, '') + 'º PAVIMENTO' : loc)).toUpperCase().replace(/\s+/g, ' ').trim() + (extra ? ' (+' + extra + (extra === 1 ? ' DIA)' : ' DIAS)') : ''), dias: ds, ref: 'mp|' + a.id, atividade: a.id, motivo: '', duvida: q.duvida }); }
    return ordenar(out, itens);
  }
  /* A equipe do PCP que faz uma atividade do médio prazo, que só diz a empresa. Uma equipe: é ela. Mais de uma: a que já fez o mesmo serviço
     (ou tem o nome dele). Empate ou nada parecido: duvida = as equipes entre as quais a pessoa escolhe. */
  function quemFaz(a, itens) {
    const alvo = norm(a.equipe), mapa = new Map(), entra = campo => itens.forEach(i => { if (alvo && norm(i[campo]) === alvo) { const k = norm(i.frente); if (!mapa.has(k)) mapa.set(k, []); mapa.get(k).push(i); } });
    entra('frente'); if (!mapa.size) entra('empresa'); const eqs = [...mapa.values()]; if (eqs.length < 2) return { item: eqs.length ? eqs[0][0] : null, duvida: null };
    const so = t => [...palavras(t)].filter(w => !/^\d/.test(w)), nota = (t, eq) => { const x = so(t), y = so(eq[0].frente); if (!x.length) return 0; if (y.length && y.every(w => x.includes(w))) return 1;
      return Math.max(...eq.map(i => { const z = so(i.texto); return x.filter(w => z.includes(w)).length / Math.max(x.length, 1); })); };
    const ns = eqs.map(eq => [Math.max(nota(a.atividade, eq), nota(a.servico, eq)), eq[0]]).sort((x, y) => y[0] - x[0]);
    return ns[0][0] >= 0.6 && ns[0][0] > ns[1][0] ? { item: ns[0][1], duvida: null } : { item: null, duvida: eqs.map(eq => ({ frente: eq[0].frente, empresa: eq[0].empresa || '' })) };
  }
  // na ordem das equipes do último PCP; equipe nova vai para o fim
  function ordenar(lista, itens) {
    const ord = new Map(); itens.forEach(i => { const e = norm(i.frente || i.equipe); if (!ord.has(e)) ord.set(e, ord.size); }); const P = { sobrou: 0, continua: 1, comeca: 2, mao: 3 };
    const q = x => ord.has(norm(x.equipe)) ? ord.get(norm(x.equipe)) : 900;
    return lista.map((x, i) => [x, i]).sort(([a, i], [b, j]) => q(a) - q(b) || norm(a.equipe).localeCompare(norm(b.equipe)) || (a.ordem != null && b.ordem != null ? a.ordem - b.ordem : P[a.origem] - P[b.origem]) || i - j).map(x => x[0]);
  }

  /* ---------- PDF oficial × o que foi combinado ---------- */
  const STOP = new Set(['PARA', 'COM', 'DOS', 'DAS', 'NOS', 'NAS', 'PAVIMENTO', 'PAVIMENTOS', 'ANDAR', 'PAV', 'DIAS', 'DIA', 'EQUIPE']);
  const palavras = s => new Set(norm(semMais(s)).replace(/[^A-Z0-9 ]/g, ' ').split(' ').filter(w => (w.length >= 3 && !STOP.has(w)) || /^\d+$/.test(w)).map(w => w.replace(/(COES|CAO|MENTO|S)$/, '')));
  function parecido(a, b) { const x = palavras(a), y = palavras(b), nx = [...x].filter(w => /^\d/.test(w)).join(), ny = [...y].filter(w => /^\d/.test(w)).join(); if (nx !== ny) return 0;
    let c = 0; x.forEach(w => { if (y.has(w)) c++; }); return c / Math.max(1, Math.max(x.size, y.size)); }
  function comparar(lista, itens) {
    const livres = new Set(itens), fora = [], dias = [];
    const pares = lista.flatMap(l => itens.map(i => [l, i, norm(l.texto) === norm(i.texto) ? 2 : parecido(l.texto, i.texto) + (norm(l.equipe) === norm(i.frente) ? 0.2 : 0)])).filter(x => x[2] >= 0.6).sort((a, b) => b[2] - a[2]);
    const par = new Map(); for (const [l, i] of pares) if (!par.has(l) && livres.has(i)) { par.set(l, i); livres.delete(i); }
    for (const l of lista) { const i = par.get(l); if (!i) fora.push(l); else if ((l.dias || []).slice().sort().join() !== (i.dias || []).slice().sort().join()) dias.push({ l, i }); }
    return { fora, dias, novos: [...livres], iguais: lista.length - fora.length - dias.length };
  }

  /* ---------- PCP fechado × médio prazo (M28) ----------
     semanas: [{ si, itens }] da mais nova para a mais antiga; ligar(item) → atividade; atrasada(atividade) → bool */
  function cruzar(semanas, ligar, atrasada) {
    const mot = new Map(), volta = new Map(), feitoAtrasado = new Map();
    semanas.forEach(({ si, itens }) => itens.forEach(i => { const nao = /^N/i.test(i.ok || '');
      if (nao) (String(i.motivo || '').match(/\b\d\.\d\b/g) || (i.motivo ? [i.motivo] : ['sem motivo'])).forEach(c => mot.set(c, (mot.get(c) || 0) + 1));
      const k = chave(i); if (!volta.has(k)) volta.set(k, { texto: semMais(i.texto), equipe: equipeDe(i), semanas: [] }); volta.get(k).semanas.push({ si, ok: i.ok, motivo: i.motivo });
      if (i.ok && !nao && !PP.diasAMais(i.texto)) { const a = ligar(i); if (a && atrasada(a) && !feitoAtrasado.has(a.id)) feitoAtrasado.set(a.id, { a, i, si }); } }));
    return { feitoAtrasado: [...feitoAtrasado.values()], motivos: [...mot].sort((a, b) => b[1] - a[1]), voltou: [...volta.values()].filter(x => x.semanas.length > 1).sort((a, b) => b.semanas.length - a.semanas.length) };
  }
  // PPC da semana pelo que está marcado: feitos ÷ combinados
  const ppc = (itens, marcas) => { const n = itens.length, ok = itens.filter(i => fechar(i, marcas).ok === 'OK').length; return { ok, n, pct: n ? Math.round(ok / n * 100) : 0 }; };

  // "2º ao 5º", "7º e 8º", "2º ao 4º e 7º"; o que não tem número vai pelo nome
  function faixa(ps) {
    const num = p => { const m = /^(\d+)º$/.exec(p); return m ? +m[1] : null; }, us = [...new Set(ps)], com = us.filter(p => num(p) != null).sort((a, b) => num(a) - num(b)), g = [];
    com.forEach(p => { const u = g[g.length - 1]; if (u && num(p) === num(u[u.length - 1]) + 1) u.push(p); else g.push([p]); });
    const l = [...us.filter(p => num(p) == null), ...g.flatMap(u => u.length > 2 ? [u[0] + ' ao ' + u[u.length - 1]] : u)];
    return l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1] : l[0] || '';
  }
  // serviços que não se cruzam nos dias dividem a mesma linha da folha: [[item, item], [item]]
  function raias(itens) {
    const rs = []; itens.map((i, n) => ({ i, n, a: Math.min(...i.dias), b: Math.max(...i.dias) })).sort((x, y) => x.a - y.a || x.n - y.n)
      .forEach(x => { const r = rs.find(r => r[r.length - 1].b < x.a); if (r) r.push(x); else rs.push([x]); });
    return rs.sort((x, y) => x[0].n - y[0].n).map(r => r.map(x => x.i));
  }

  const API = { faixa, raias, chave, equipeDe, semMais, frase, fechar, doDia, montar, ordenar, comparar, cruzar, ppc, segunda, somaDias };
  if (typeof module !== 'undefined' && module.exports) module.exports = API; else root.PlanoSemana = API;
})(typeof window !== 'undefined' ? window : globalThis);
