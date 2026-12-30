/* Roda os testes de tela do As-built na versão nova, sem mudar uma linha deles:
     node -r ./testes/ab2-nova.js testes/painel2-ui.js      (também nuvem2-ui, medir-ui, sinal-ui e versao-ui)
   Troca o endereço da página e, onde o teste não usa o nuvem.js de verdade, dá à casca uma pessoa e uma obra de mentira.
   O motor continua vendo exatamente o que o teste deu (sem banco, no painel2-ui). */
'use strict';
const { chromium } = require('playwright'), abrir = chromium.launch.bind(chromium), TESTE = process.argv[1];
const nova = u => u.replace(/\/asbuilt2\.html(\?|$)/, (t, q) => '/novo/asbuilt2.html' + (q || '?obra=teste'));
const NUVEM = `(() => { const MODS = Object.assign(new Map(), { certo: true }), nada = new Proxy(function () {}, { get: (o, k) => k === 'then' ? ok => ok({ data: [], error: null }) : nada, apply: () => nada });
  const casca = { usuario: { email: 'ana@teste' }, perfil: 'engenharia', perfilNome: 'Engenharia', podeVer: () => true, podeEditar: () => true, cliente: nada, naoEnviadas: async () => 0, todas: async () => ({ data: [] }), pessoas: { nome: e => String(e).split('@')[0] }, modificados: async () => MODS, modsAgora: () => MODS, naoSei: () => '', horaDe: () => '' };
  const obras = { listar: async () => [{ id: 'teste', nome: 'Obra de teste' }], obter: async () => null };
  if (!location.pathname.includes('/novo/')) return void (window.NUVEM_PRONTA = window.NUVEM_PRONTA || Promise.resolve(null));
  if (window.NUVEM_PRONTA) return void window.NUVEM_PRONTA.then(N => { for (const k in casca) if (!(k in N)) N[k] = casca[k]; if (N.papel !== 'editor') N.perfil = 'consulta'; N.obras = Object.assign({}, obras, N.obras); });
  const N = Object.assign({ obras }, casca); Object.defineProperty(window, 'NUVEM_PRONTA', { get: () => Promise.resolve(/asbuilt2-motor/.test(new Error().stack) ? null : N), set() {} }); })();`;
chromium.launch = async o => { const nav = await abrir(o), ctxNovo = nav.newContext.bind(nav);
  nav.newContext = async op => { const v = (op || {}).viewport; if (v && v.width >= 1200) op = { ...op, viewport: { ...v, width: v.width + 232 } };   // a barra da casca ocupa 232 px: a planta fica do tamanho que o teste espera
    const c = await ctxNovo(op); await c.addInitScript(() => { try { localStorage['obra-tutorial'] = 'nao'; } catch (e) {} });
    // no versao-ui os arquivos vêm do aparelho (sw.js): ali a pessoa de mentira entra antes da página
    if (/versao-ui/.test(TESTE)) await c.addInitScript(NUVEM); else if (!/sinal-ui/.test(TESTE)) await c.route('**/nuvem.js', r => r.fulfill({ contentType: 'text/javascript', body: NUVEM }));
    c.on('page', p => { const ir = p.goto.bind(p); p.goto = (u, x) => ir(nova(u), x);
      const ve = p.isVisible.bind(p), clica = p.click.bind(p), texto = p.textContent.bind(p), todos = p.$$eval.bind(p); p.click = (s, x) => clica(s === '#bMais' && /\/novo\//.test(p.url()) ? '[data-sobra]:visible' : s, x); p.textContent = (s, x) => texto(s === '.mo-painel' ? 'dialog[open]' : s, x);   // uma engrenagem só, a da casca
      p.$$eval = (s, ...a) => todos(s.replace('.mo-menu button', 'dialog.folha .linhas button'), ...a);
      p.isVisible = (s, x) => ve(s === '.brand' ? '.miolo>.topo:visible,.cel-topo:visible' : s, x); });   // o alto da página, na casca
    return c; };
  return nav; };
