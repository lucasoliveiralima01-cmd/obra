/* As-built 2 · preparo do pavimento no computador: o que falta fazer na planta (passo a passo), o quadro do que já foi medido
   e o aviso de arquivo trocado. Funções puras (sem tela); a contagem dos itens vem da página, a mesma do aviso da Prancha. */
(function (root) {
  'use strict';
  const medido = u => !!u && Object.keys(u.medidas || {}).length + Object.keys(u.alturas || {}).length > 0;
  // contorno conferido: marcado pela pessoa (f.ctOk), já ajustado à mão, ou com o apartamento já medido (plantas de antes da marca)
  const conferido = (f, unis) => !!f.ctOk || ((f.desenho || {}).areas || []).length > 1 || f.pavs.some(p => medido((unis || {})[p + f.final]));
  const SELO = [['empreendimento', 'empreendimento'], ['responsavel', 'responsável técnico'], ['registro', 'registro profissional']];

  const seloVazio = m => SELO.filter(([k]) => !String((m || {})[k] || '').trim()).map(x => x[1]);

  // t: planta (ou null); m: modelo; nomes: { eletrica: 'Elétrica', … }. Na ordem em que se faz
  function passos(t, m, unis, nomes) {
    const fs = (t || {}).finais || [], ks = Object.keys(nomes), tem = ks.filter(k => ((t || {}).disc || {})[k]), sem = ks.filter(k => !tem.includes(k)).map(k => nomes[k]);
    const conf = fs.filter(f => conferido(f, unis)).length, cot = fs.filter(f => f.cotas).length, vazio = seloVazio(m);
    const falta = ks.find(k => !tem.includes(k));   // obra sem uma das disciplinas: conferidos os contornos, o passo não volta
    return [
      { k: 'dxf', nome: 'Planta (DXF)', feito: !!t, nota: t ? fs.length + ' finais' : '' },
      { k: 'pavs', nome: 'Pavimentos de cada final', feito: !!(t || {}).pavsOk || !!(t || {}).pavRef, nota: 'a planta traz só os dos títulos; complete os outros' },
      { k: 'ref', nome: 'Estrutura (IFC)', feito: !!(t || {}).ref, nota: (t || {}).ref ? t.ref.ok + ' de ' + t.ref.total + ' pilares' : 'dá a posição das instalações' },
      { k: 'disc', nome: 'Instalações (IFC)', acao: falta ? 'IFC de ' + nomes[falta] : '', falta, feito: !falta || (tem.length > 0 && fs.length > 0 && conf === fs.length), nota: tem.length + ' de ' + ks.length + (sem.length && tem.length ? ', sem ' + sem.join(', ').replace(/, ([^,]*)$/, ' e $1') : '') },
      { k: 'contorno', nome: 'Conferir os contornos', feito: fs.length > 0 && conf === fs.length, nota: conf + ' de ' + fs.length },
      { k: 'cotas', nome: 'Propor as cotas', feito: fs.length > 0 && cot === fs.length, nota: cot + ' de ' + fs.length + ' finais' },
      { k: 'selo', nome: 'Preencher o selo', feito: !vazio.length, nota: vazio.length ? 'falta ' + vazio.join(', ') : '' }];
  }

  // pavimentos digitados numa linha (final i, do/ao): vale também para os finais de baixo que tinham o mesmo valor. linhas: [[de, ate], …]
  function descer(linhas, i, col, valor) { const era = linhas[i][col]; for (let j = i; j < linhas.length && linhas[j][col] === era; j++) linhas[j][col] = valor; return linhas; }

  // última medida que ainda vale no apartamento: [quando, quem] ou null
  function ultima(u) {
    if (!medido(u)) return null; let m = null;
    for (const [k, r] of Object.entries(u.reg || {})) { const [g, id] = k.split('|'), v = (g === 'm' ? u.medidas : g === 'a' ? u.alturas : null) || {}; if (v[id] != null && (!m || r[0] > m[0])) m = r; }
    return m || (u.em ? [u.em, u.por || ''] : null);
  }
  /* quadro por pavimento: [{ pav, feitos, tot, aptos: [{ ap, final, cams: { cotas: [feitos, tot], … }, feitos, tot, ult }] }]
     camadas(f): o que se mede no final; contar(apto, f, camada): [quantos faltam, total] */
  function quadro(finais, unis, camadas, contar) {
    const pavs = [...new Set(finais.flatMap(f => f.pavs))].sort((a, b) => a - b), soma = l => ({ feitos: l.reduce((s, x) => s + x.feitos, 0), tot: l.reduce((s, x) => s + x.tot, 0) });
    return pavs.map(pav => { const aptos = finais.filter(f => f.pavs.includes(pav)).map(f => { const ap = pav + f.final, cams = {};
      for (const k of camadas(f)) { const [falta, tot] = contar(ap, f, k); cams[k] = [tot - falta, tot]; }
      return Object.assign({ ap, final: f.final, cams, ult: ultima((unis || {})[ap]) }, soma(Object.values(cams).map(([feitos, tot]) => ({ feitos, tot })))); });
      return Object.assign({ pav, aptos }, soma(aptos)); });
  }

  // arquivo de outro tipo: o que fazer. '' = extensão certa
  function arquivoErrado(nome, ext) {
    const e = (String(nome).match(/\.(\w+)$/) || [, ''])[1].toLowerCase(); if (e === ext) return '';
    const veio = e ? 'O arquivo é ' + e.toUpperCase() + '. ' : 'O arquivo não tem extensão. ';
    return veio + (ext === 'dxf' ? 'Abra o projeto no AutoCAD, use Salvar como e escolha DXF.' : 'Peça ao projetista o modelo em IFC, ou exporte em IFC no programa do projeto.');
  }

  root.AB2Painel = { passos, seloVazio, descer, conferido, ultima, quadro, arquivoErrado };
})(typeof window !== 'undefined' ? window : globalThis);
