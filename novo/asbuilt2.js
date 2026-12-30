/* As-built na versão nova: só a casca. O programa é o asbuilt2-motor.js, o mesmo da clássica, e só entra depois da casca montada
   (ele mede a tela para desenhar a planta). Os botões do cabeçalho dele vão para o alto da casca, sem mudar de id. */
Casca.pronta.then(() => {
  'use strict';
  const $ = id => document.getElementById(id), cab = $('cabecalho'), sub = $('sub'), bts = cab.querySelector('.hctl'), topo = document.querySelector('.miolo>.topo'), cel = document.querySelector('.cel-topo'), cx = document.querySelector('.casca');
  Casca.topo({ titulo: 'As-built', sub: ' ', menu: () => AppObra.doMenu().map(b => ({ texto: b.textContent, onclick: () => b.click() })) });   // o que o programa punha na engrenagem dele
  const estreita = matchMedia('(max-width:760px)');
  const arruma = () => { const c = estreita.matches; (c ? cel.querySelector('div>span') : topo.querySelector('p')).replaceChildren(sub); c ? cel.querySelector('[data-sobra]').before(bts) : topo.querySelector('.acoes').prepend(bts); };
  arruma(); estreita.addEventListener('change', arruma); cab.remove();
  // a altura que sobra para a planta (o cabeçalho pode ter uma ou duas linhas)
  const mede = () => { const h = $('pagina').clientHeight; if (h) cx.style.setProperty('--pag', h + 'px'); }; new ResizeObserver(mede).observe($('pagina')); mede();
  return AppObra.lib(Versao.raiz + 'asbuilt2-motor.js');
}).catch(e => { console.error(e); if (document.querySelector('.casca')) Casca.aviso('Não foi possível abrir o As-built. Recarregue a página.', { erro: true }); });
window.TUTORIAL = [
  { alvo: '.tabs', titulo: 'As quatro partes', texto: 'Base é a planta. Medições é o que foi medido na obra. Prancha gera o PDF. Modelo guarda o que sai no selo.' },
  { alvo: '#bQuadro', titulo: 'O que já foi medido', texto: 'Mostra, apartamento por apartamento, o que já foi medido e o que falta.' },
  { alvo: '#corpo', titulo: 'Tudo continua igual', texto: 'A planta, as cotas, as medições e a prancha são as mesmas da versão clássica.' }
];
