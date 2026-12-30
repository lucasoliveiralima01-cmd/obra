/* =====================================================================
   Duas versões do site, com os mesmos dados: a clássica (esta pasta) e a nova (pasta novo/).
   A escolha fica no aparelho: localStorage['obra-versao'] = 'nova' ou 'classica' (sem escolha: clássica).
   Avisos, placas e QR Codes apontam sempre para cá; quem escolheu a nova é levado para a mesma página dela.
   Só há desvio daqui para novo/, nunca o contrário: não existe vai e volta.
   Fica no <head> de cada página da clássica, antes de tudo.
   ===================================================================== */
(function () {
  'use strict';
  // páginas que já existem em novo/ (testes/versao.test.js confere com a pasta). Uma por linha: cada um acrescenta a sua.
  const NOVAS = [
    'index',
    'apartamento',
    'andar',
    'almoxarifado',
    'ceramicas',
    'pendencias',
    'painel',
    'personalizacoes',
    'listas',
    'planejamento',
    'admin',
    'risco',
    'concretagem',
    'fachadas',
    'conferencia',
    'asbuilt2',
  ];
  // páginas que só existem na nova: qual abre no lugar, na clássica
  const SO_NOVA = { apartamento: 'personalizacoes', andar: 'personalizacoes', painel: 'pendencias' };
  const CH = 'obra-versao', raiz = new URL('.', document.currentScript.src).pathname;
  const resto = location.pathname.slice(raiz.length), nova = resto.startsWith('novo/');
  const pagina = resto.replace(/^novo\//, '').replace(/\.html$/, '') || 'index';
  const tem = p => NOVAS.includes(String(p).replace(/\.html.*$/, ''));
  // ?versao=classica: só desta vez, abre a clássica (página da nova que não veio); sai do endereço logo
  const estaVez = new URLSearchParams(location.search).get('versao') === 'classica';
  if (estaVez) { const u = new URL(location.href); u.searchParams.delete('versao'); history.replaceState(null, '', u.pathname + u.search + u.hash); }
  const escolha = () => { try { return localStorage.getItem(CH); } catch (e) { return null; } };
  const obra = () => new URLSearchParams(location.search).get('obra');
  // endereço da mesma página, na mesma obra e no mesmo item, na outra versão
  function outra() {
    const q = new URLSearchParams(location.search);
    try { const it = window.itemAberto && window.itemAberto(); if (it) q.set('p', it); } catch (e) {}
    const fim = (String(q) ? '?' + q : '') + location.hash;
    if (nova) return raiz + (SO_NOVA[pagina] || pagina) + '.html' + fim;
    return tem(pagina) ? raiz + 'novo/' + pagina + '.html' + fim : raiz + 'novo/index.html' + (obra() ? '?obra=' + encodeURIComponent(obra()) : '');
  }
  // troca de versão; o que estiver aberto e não salvo é perguntado antes (na nova, a casca cuida disso)
  function trocar() {
    const a = window.AppObra;
    if (!nova && a && a.emUso && a.emUso() && !confirm('Há algo aberto nesta tela. O que ainda não foi salvo pode se perder.\n\nTrocar de versão mesmo assim?')) return;
    const para = outra();
    try { localStorage.setItem(CH, nova ? 'classica' : 'nova'); } catch (e) {}
    location.replace(para);
  }
  window.Versao = { raiz, nova, pagina, tem, escolha, outra, trocar,
    // endereço de uma página do site a partir da nova: a nova se já existir, senão a clássica
    link: h => { const p = h.split(/[?#]/)[0].replace(/\.html$/, ''); return raiz + (tem(p) ? 'novo/' : '') + h; } };
  if (nova || estaVez || escolha() !== 'nova' || !tem(pagina)) return;
  window.stop();   // a clássica nem começa a carregar
  location.replace(raiz + 'novo/' + pagina + '.html' + location.search + location.hash);
})();
