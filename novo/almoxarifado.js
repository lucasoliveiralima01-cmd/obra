/* =====================================================================
   Almoxarifado na versão nova: Balcão, Estoque, Cerâmicas e Relatórios.
   As contas, os formulários e a gravação são dos motores da raiz (almoxarifado-motor.js = A, ceramicas-motor.js = K)
   e de material-contas.js (C). Aqui ficam as telas novas:
   - Balcão: escolhe a pessoa, lê os códigos em sequência e entrega tudo com um toque.
   - Entrega de cerâmica: até 1 caixa acima do previsto sai com motivo; o resto vira pedido à Engenharia (cer_pedidos).
   - Quantitativos: por apartamento e área, um a um ou vários juntos, com a conta à vista.
   - Relatórios: por período e categoria, com a planilha de três abas.
   ===================================================================== */
(function () {
'use strict';
const { $, esc, aviso, planilha, abasHtml, irPara } = Material, C = MaterialContas, ic = Casca.icone;
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
const plural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
const nBR = v => (+v || 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const ddmm = s => s.slice(8, 10) + '/' + s.slice(5, 7);
const dia = (d = new Date()) => C.diaDe(d);
const hora = s => new Date(s).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const MOTIVOS = ['Quebra no corte', 'Caixa veio quebrada', 'Medida maior que o projeto', 'Refazer serviço', 'Projeto modificado'];

let A = null, K = null, EU = null, sb = null, OBRA = '', MODS = new Map(), PED = [], APR = [], TEM = {}, pronto = false, pendente = false;
const q0 = new URLSearchParams(location.search);
let ABA = q0.get('aba') === 'movs' ? 'estoque' : q0.get('aba') || '', VER = q0.get('aba') === 'movs' ? 'movs' : q0.get('ver') || '';

/* ---------------- ligação com os motores ---------------- */
const chegou = {}, espera = Promise.all(['A', 'K'].map(k => new Promise(ok => { chegou[k] = ok; })));
const desenho = (el, html) => C.trocar(el, html, Material.varrer);   // redesenha sem tirar o foco nem o toque do lugar
const comum = { arruma: Material.varrer, aviso, perguntar: Material.perguntar, pedir: Material.pedir, render: () => render() };
window.ALM_NOVA = Object.assign({ pronta: m => { chegou.A(m); return espera; }, levar }, comum);
window.CER_NOVA = Object.assign({ pronta: m => { chegou.K(m); return espera; }, entregar, noDestino, ler: () => { ir('balcao'); lerVarios(); } }, comum);

Promise.all([espera, Casca.pronta]).then(async ([[a, k], c]) => {
  if (!c) return; EU = c; A = a; K = k; sb = c.sb; OBRA = c.obra.id;
  const abas = lista(); if (!abas.some(x => x[0] === ABA)) ABA = abas.length ? abas[0][0] : '';
  if (!abas.length) { $('main').innerHTML = '<div class="vazio"><h2>Seu cargo não vê esta parte</h2><p>Peça à Engenharia se você precisa dela.</p></div>'; return; }
  if (A) lembraB(); for (const e of ['online', 'offline']) addEventListener(e, () => { if (ABA === 'balcao') balcao() });
  if (A && VER === 'baixo') { ABA = 'estoque'; VER = 'materiais'; A.F.so = 'baixo'; }   // link do Início
  await extras(); pronto = true; desenhar(); Material.aoVoltar((a, v) => { const l = lista(); ABA = l.some(x => x[0] === a) ? a : l[0][0]; VER = v; desenhar(); });
  if (K && q0.get('ap')) abrirApto(q0.get('ap'));
  if (K) for (const t of ['cer_pedidos', 'cer_estimativas']) try { sb.channel('novo-' + t + '-' + OBRA).on('postgres_changes', { event: '*', schema: 'public', table: t, filter: 'obra=eq.' + OBRA }, () => AppObra.quandoVisivel(async () => { await (t === 'cer_pedidos' ? pedidos() : K.recarregar()); render(); })).subscribe(); } catch (e) {}
}).catch(e => { console.error(e); $('main').innerHTML = `<div class="vazio"><h2>Não foi possível abrir o almoxarifado</h2><p>${esc(e.message || e)}</p><button class="bt principal" type="button" onclick="location.reload()">Tentar de novo</button></div>`; });

// link da ficha do apartamento (&ap=805): uma área abre direto; com mais de uma, a pessoa escolhe
function abrirApto(ap) {
  const u = unidades().find(x => x.un === ap), l = u ? K.ambientesDe(ap) : []; if (!u) return aviso('O apartamento ' + ap + ' não está no cadastro desta obra.');
  if (!l.length) return aviso('O apartamento ' + ap + ' não tem cerâmica prevista.'); if (l.length === 1) return K.fichaDestino(u.pav, ap, l[0].ambiente);
  const f = Casca.folha({ titulo: 'Apartamento ' + ap, html: `<div class="linhas">${l.map((e, i) => `<button type="button" data-i="${i}">${ic('ceramicas')}${esc(e.ambiente)}</button>`).join('')}</div>` });
  f.el.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { f.fechar(true); K.fichaDestino(u.pav, ap, l[+b.dataset.i].ambiente); });
}
// o que só existe no banco novo: sem ele, a tela funciona e só esconde essa parte
async function pedidos() { if (!K) return; const r = await EU.nv.todas(() => sb.from('cer_pedidos').select('*').eq('obra', OBRA).order('em', { ascending: false }).order('id')); TEM.ped = !r.error; PED = r.data || [];
  Casca.contar('almox', K.edita() ? PED.filter(p => p.situacao === 'aberto').length : K.estoque() ? PED.filter(p => p.situacao === 'autorizado').length : 0); }
// a perda se ajusta em número inteiro; se der a mesma, não há o que mudar
const aprende = r => { APR = (r.data || []).map(a => Object.assign(a, { perda_sugerida: Math.round(a.perda_sugerida) })).filter(a => a.perda_sugerida !== +a.perda); };
async function extras() { if (!K) return;
  await Promise.all([pedidos(), Casca.modificados(OBRA).then(m => { MODS = m || new Map(); }).catch(() => {}), K.edita() ? sb.rpc('cer_aprender', { p_obra: OBRA }).then(aprende) : null]); }

/* ---------------- abas ---------------- */
const lista = () => [['balcao', 'Balcão', (A && A.estoque()) || (K && K.estoque())], ['estoque', 'Estoque', !!A], ['ceramicas', 'Cerâmicas', !!K], ['relatorios', 'Relatórios', true]].filter(x => x[2]);
function subs() {
  if (ABA === 'estoque') return [['materiais', 'Materiais'], ['movs', 'Entradas e saídas']];
  if (ABA !== 'ceramicas') return [];
  const ab = PED.filter(p => p.situacao === (K.edita() ? 'aberto' : 'autorizado')).length + (K.edita() ? avisos().length : 0);
  return [['aptos', 'Apartamentos'], ['entregas', 'Entregas'], ['pallets', 'Pallets'], ['quantitativos', 'Quantitativos'], ['pedidos', 'Acima do previsto', ab]];
}
async function ir(aba, ver) { if (!await largar()) return; ABA = aba; VER = ver || ''; desenhar(); window.scrollTo(0, 0); }
// atualização que chega sozinha não apaga o que a pessoa está escrevendo
function render() { if (!pronto) return; const f = document.activeElement; if (f && $('main').contains(f) && /^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName)) { pendente = true; return; } desenhar(); }
$('pagina').addEventListener('focusout', () => setTimeout(() => C.aoSoltar(() => { if (pendente) { pendente = false; render(); } }), 150));
let tela = '';
function desenhar() {
  const s = subs(); if (s.length && VER !== 'medidas' && !s.some(x => x[0] === VER)) VER = s[0][0]; if (!s.length) VER = '';
  irPara({ aba: ABA, ver: VER });
  const quant = VER === 'quantitativos' || VER === 'medidas';
  Casca.topo({ titulo: 'Almoxarifado', voltar: EU.perfil === 'almoxarifado' ? false : undefined, acoes: acoes() });
  if (tela !== ABA + VER && $('tabBody')) $('tabBody').innerHTML = ''; tela = ABA + VER;
  desenho($('main'), abasHtml(lista().map(([k, t]) => [k, t, k === 'ceramicas' ? PED.filter(p => p.situacao === (K.edita() ? 'aberto' : 'autorizado')).length : 0]), ABA, 'Partes do almoxarifado')
    + (s.length ? `<div class="conta sub" role="group" aria-label="Ver">${s.map(([k, t, n]) => `<button type="button" data-ver="${k}" aria-pressed="${VER === k || (quant && k === 'quantitativos')}">${t}${n ? `<b class="num">${n}</b>` : ''}</button>`).join('')}</div>` : '') + '<div id="tabBody" data-fica></div>');
  $('main').querySelectorAll('[data-aba]').forEach(b => b.onclick = ev => { if (ev.ctrlKey || ev.metaKey) return; ev.preventDefault(); ir(b.dataset.aba); });
  $('main').querySelectorAll('[data-ver]').forEach(b => b.onclick = () => ir(ABA, b.dataset.ver));
  const m = $('main').querySelector('.sub [aria-pressed=true]'); if (m) m.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  ({ balcao, relatorios, estoque: () => (VER === 'movs' ? A.renderMovs : A.renderEstoque)(),
    ceramicas: () => ({ aptos: K.renderAptos, entregas: K.renderEntregas, pallets: K.renderEstoque, quantitativos, medidas, pedidos: telaPedidos })[VER]() })[ABA]();
}
function acoes() {
  if (ABA === 'relatorios') return [{ texto: 'Exportar planilha', icone: 'exportar', principal: true, onclick: () => exportarRel() }, { texto: 'Imprimir', icone: 'imprimir', onclick: () => imprimirRel() }];
  if (ABA === 'ceramicas' && (VER === 'quantitativos' || VER === 'medidas')) { const n = Q.mud.size; return [...(K.edita() && VER === 'quantitativos' ? [{ texto: n ? 'Salvar ' + plural(n, 'alteração', 'alterações') : 'Tudo salvo', principal: !!n, id: 'salvar', onclick: () => Q.mud.size ? salvarQuant() : aviso('Não há mudança para salvar.') }] : []), { texto: 'Exportar planilha', icone: 'exportar', onclick: exportarQuant },
    ...(K.edita() ? [{ texto: 'Incluir área', icone: 'mais', onclick: incluirArea }, { texto: 'Produtos', icone: 'ceramicas', onclick: K.listaProdutos }] : [])]; }
  if (ABA === 'ceramicas') return K.estoque() ? [{ texto: 'Entregar cerâmica', icone: 'camera', principal: true, onclick: escolherPallet }, { texto: 'Receber pallet', icone: 'mais', onclick: () => K.formPallet(null, {}) }] : [];
  if (!A || !A.estoque()) return [];
  return [{ texto: 'Receber material', icone: 'mais', principal: ABA === 'estoque', onclick: () => A.formReceber(null, {}) }, ...(ABA === 'balcao' && K ? [{ texto: 'Receber pallet', icone: 'ceramicas', onclick: () => K.formPallet(null, {}) }] : []),
    { texto: 'Imprimir etiquetas', icone: 'imprimir', onclick: () => A.formEtiquetas([]) }, { texto: 'Pessoas e empresas', icone: 'pessoa', onclick: A.listaPessoas }];
}

/* =======================  BALCÃO  ======================= */
const limpoB = () => ({ quem: null, nova: null, qb: '', itens: [], pav: '', local: '', obs: '', mb: '' });
let B = limpoB(), ANT = null, TODOS = false;   // ANT: quem acabou de levar ("Mesma pessoa" com um toque); a pessoa é escolhida a cada entrega
// o que está sendo montado fica neste aparelho até entregar (a página pode fechar sozinha no celular); vale por um dia e só para esta pessoa
const lugarB = () => 'balcao|' + EU.nv.usuario.email.toLowerCase() + '|' + OBRA;
const guardaB = () => { try { if (B.itens.length || nomeQuem()) localStorage.setItem(lugarB(), JSON.stringify({ dia: dia(), B })); else localStorage.removeItem(lugarB()); } catch (e) {} };
const lembraB = () => { try { const x = JSON.parse(localStorage.getItem(lugarB())); if (x && x.dia === dia()) B = Object.assign(limpoB(), x.B, { qb: '', mb: '', editaNova: false }); else localStorage.removeItem(lugarB()); } catch (e) {} };
const semSinal = () => navigator.onLine ? '' : `<div class="aviso pare-f" role="status" style="margin-bottom:18px">${ic('alerta')}<div class="corpo"><b>Sem sinal: agora não dá para entregar.</b> O que você escolher fica guardado aqui. Entregue quando o sinal voltar.</div></div>`;
const nomeQuem = (x = B) => !x ? '' : x.nova ? x.nova.nome : x.quem ? (A.candDe(x.quem) || {}).nome || '' : '';
// quem retirou há pouco vem antes; "Ver todas" abre a lista inteira
function gente() { const q = A.sem(B.qb), todos = A.candidatos(), rec = A.recentes(); if (q) return todos.filter(c => c.busca.includes(q)).slice(0, 40);
  const l = rec.concat(todos.filter(c => !rec.some(r => r.k === c.k)).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))); return TODOS ? l : l.slice(0, 8); }
const htmlGente = () => { const n = A.candidatos().length; return gente().map(botaoPessoa).join('') + (!B.qb && n > 8 && !TODOS ? `<button type="button" class="todas" id="bTodas">Ver todas (${n})</button>` : '') || '<p class="fraco">Ninguém com esse nome.</p>'; };
// terminou com a pessoa: a próxima entrega começa sem ninguém escolhido
const soltaPessoa = quem => { ANT = quem; B.quem = B.nova = null; guardaB(); };
const botaoPessoa = c => `<button type="button" data-quem="${esc(c.k)}">${esc(c.nome)}${c.info ? `<small>${esc(c.info)}</small>` : ''}</button>`;
function achados() {
  const q = A ? A.sem(B.mb) : ''; if (!q) return '';
  const m = A.MAT.filter(x => x.ativo !== false && (A.sem(x.nome + ' ' + x.codigo + ' ' + (x.categoria || '')).includes(q) || A.codsDe(x).some(c => c.codigo.includes(B.mb.trim())))).slice(0, 8);
  const p = K ? K.PAL.filter(x => K.saldo(x) > 0 && A.sem([K.prodDe(x.produto).nome, x.serie, x.tonalidade, x.lote].join(' ')).includes(q)).slice(0, 6) : [];
  return m.map(x => `<button type="button" data-mat="${esc(x.id)}">${esc(x.nome)}<small>${esc(A.qt(A.saldo(x), x))} em estoque${x.posicao ? ', prateleira ' + esc(x.posicao) : ''}</small></button>`).join('')
    + p.map(x => `<button type="button" data-pal="${esc(x.id)}">${esc(K.prodDe(x.produto).nome)}<small>${esc(K.plt(x))}, ${esc(K.partidaTxt(x))}, ${esc(K.fmtQ(K.saldo(x), K.pcx(x)))}</small></button>`).join('')
    || '<p class="fraco">Nada com esse nome ou código.</p>';
}
const erroItem = i => { const m = A.matDe(i.mat), s = A.saldo(m), q = A.num(i.qtd); return !q || q <= 0 ? 'Diga a quantidade.' : q > s ? 'Só há ' + A.qt(s, m) + ' em estoque.' : ''; };
const avisoItem = i => { const m = A.matDe(i.mat), s = A.saldo(m) - (A.num(i.qtd) || 0); return m.minimo != null && s >= 0 && s < +m.minimo ? 'Fica abaixo do mínimo: ' + A.qt(s, m) + '.' : ''; };
function balcao() {
  if (!A) { $('tabBody').innerHTML = `<div class="passo">${botaoLer()}</div>`; ligarLer(); return; }
  B.itens = B.itens.filter(i => A.matDe(i.mat));
  const hoje = dia(), saidas = A.MOV.filter(m => m.tipo === 'saida' && dia(m.em) === hoje).map(m => ({ em: m.em, id: m.id, quem: m.pessoa_nome || 'Sem pessoa', oque: A.qt(m.qtd, A.matDe(m.material)) + ' de ' + (A.matDe(m.material) || {}).nome, onde: A.destTxt(m), pode: A.podeApagar(m) }))
    .concat(K ? agrupar(K.MOV.filter(m => m.tipo === 'entrega' && dia(m.em) === hoje)).map(g => ({ em: g.em, cer: g.id, quem: g.quem, oque: g.oque, onde: g.onde, pode: g.pode })) : []).sort((a, b) => new Date(b.em) - new Date(a.em));
  const ok = nomeQuem() && B.itens.length && !B.itens.some(erroItem) && navigator.onLine; guardaB();
  desenho($('tabBody'), `<div class="balcao"><div>${semSinal()}${respostas()}
    <section class="passo" id="pQuem"><h2>Quem vai levar</h2>${nomeQuem() && !B.editaNova ? `<div class="escolhida"><div><b>${esc(nomeQuem())}</b><span>${esc(B.nova ? B.nova.empresa || 'Pessoa nova' : (A.candDe(B.quem) || {}).info || '')}</span></div><button type="button" class="bt" id="bTroca">Trocar</button></div>`
      : B.editaNova ? `<div class="g2"><label class="campo"><span>Nome</span><input class="entra" id="nNome" value="${esc(B.qb)}"></label><label class="campo"><span>Empresa</span><input class="entra" id="nEmp" list="nEmps" value="${esc(B.ne || '')}"><datalist id="nEmps">${[...new Set(A.PES.map(p => p.empresa).filter(Boolean))].map(e => `<option value="${esc(e)}">`).join('')}</datalist></label></div><div class="pes" style="margin-top:12px"><button type="button" class="bt" id="nVolta">Voltar</button><button type="button" class="bt principal" id="nOk">Usar esta pessoa</button></div>`
      : `<label class="entra busca" style="margin:0">${ic('buscar', 'p')}<input type="search" id="bQuem" placeholder="Nome, ofício ou empresa" aria-label="Buscar a pessoa" value="${esc(B.qb)}" autocomplete="off"></label>${nomeQuem(ANT) ? `<button type="button" class="bt" id="bMesma" style="margin-top:10px">Mesma pessoa: ${esc(nomeQuem(ANT))}</button>` : ''}<div class="gente" id="bGente">${htmlGente()}</div><button type="button" class="bt limpo" id="bNova" style="margin-top:8px">${ic('mais', 'p')}Pessoa que não está na lista</button>`}</section>
    <section class="passo" id="pItens"><h2>O que vai levar</h2>
      ${B.itens.length ? `<ul class="levar">${B.itens.map((i, k) => { const m = A.matDe(i.mat), e = erroItem(i), av = avisoItem(i); return `<li><div><b>${esc(m.nome)}</b><span class="fraco">${esc(A.qt(A.saldo(m), m))} em estoque</span></div>
        <div class="qtd"><button type="button" data-menos="${k}" aria-label="Menos ${esc(m.nome)}">−</button><input data-q="${k}" inputmode="decimal" value="${esc(C.noCampo(i.qtd))}" aria-label="Quantidade de ${esc(m.nome)}"><button type="button" data-mais="${k}" aria-label="Mais ${esc(m.nome)}">+</button><span>${esc(m.unidade || 'un')}</span></div>
        <button type="button" class="so-ico" data-tira="${k}" aria-label="Tirar ${esc(m.nome)}">${ic('fechar', 'p')}</button>${C.lido(i.qtd, m.unidade || 'un') ? `<span class="fraco erro">${esc(C.lido(i.qtd, m.unidade || 'un'))}</span>` : ''}${e ? `<b class="pare erro">${esc(e)}</b>` : av ? `<span class="atencao erro">${esc(av)}</span>` : ''}</li>`; }).join('')}</ul>` : ''}
      <div style="margin-top:${B.itens.length ? 14 : 0}px">${botaoLer()}</div>
      <label class="entra busca">${ic('buscar', 'p')}<input type="search" id="bMat" placeholder="Ou busque pelo nome, código ou pallet" aria-label="Buscar o material" value="${esc(B.mb)}" autocomplete="off" enterkeyhint="done"></label><div class="achados" id="bAch">${achados()}</div></section>
    ${B.itens.length ? `<details class="mais passo"${B.pav || B.local || B.obs ? ' open' : ''}><summary>Para onde vai (se quiser)</summary><div class="g2"><label class="campo"><span>Pavimento</span><select class="entra" id="bPav"><option value="">Não dizer</option>${A.PAVS.map(p => `<option${p === B.pav ? ' selected' : ''}>${esc(p)}</option>`).join('')}</select></label>
      <label class="campo"><span>Apartamento, área ou serviço</span><input class="entra" id="bLoc" value="${esc(B.local)}"></label><label class="campo"><span>Observação</span><input class="entra" id="bObs" value="${esc(B.obs)}"></label></div></details>
    <div class="pe-balcao"><button type="button" class="bt principal" id="bOk"${ok ? '' : ' disabled'}>${!navigator.onLine ? 'Sem sinal para entregar' : nomeQuem() ? 'Entregar ' + plural(B.itens.length, 'item', 'itens') + ' para ' + esc(nomeQuem()) : 'Escolha quem vai levar'}</button></div>` : ''}
    </div><aside class="direita"><section class="secao" style="margin-top:0"><header><h2>Entregas de hoje</h2><span class="fraco">${saidas.length || ''}</span></header>
      ${saidas.length ? `<ul class="feitas">${saidas.slice(0, 40).map(s => `<li><div><b>${esc(s.quem)}</b> <span class="fraco">${hora(s.em)}</span><br>${esc(s.oque)}${s.onde ? '<br><span class="fraco">' + esc(s.onde) + '</span>' : ''}</div>${s.pode ? `<button type="button" class="bt limpo" data-desf="${esc(s.id || s.cer)}"${s.cer ? ' data-cer="1"' : ''} aria-label="Desfazer a entrega de ${esc(s.oque + ' para ' + s.quem)}">Desfazer</button>` : ''}</li>`).join('')}</ul>${saidas.length > 40 ? '<p class="fraco">As mais antigas estão em Estoque, Entradas e saídas.</p>' : ''}` : '<p class="fraco" style="padding:14px 0">Nada entregue hoje.</p>'}</section></aside></div>`);
  const T = $('tabBody'), on = (id, ev, f) => { if ($(id)) $(id)[ev] = f; };
  const pessoas = () => { T.querySelectorAll('[data-quem]').forEach(b => b.onclick = () => { B.quem = b.dataset.quem; B.nova = null; B.qb = ''; TODOS = false; balcao(); }); on('bTodas', 'onclick', () => { TODOS = true; balcao(); }); };
  pessoas(); ligarLer();
  on('bTroca', 'onclick', () => { B.quem = B.nova = null; balcao(); $('bQuem').focus(); }); on('nNome', 'oninput', ev => { B.qb = ev.target.value; }); on('nEmp', 'oninput', ev => { B.ne = ev.target.value; });
  on('bQuem', 'oninput', ev => { B.qb = ev.target.value; $('bGente').innerHTML = htmlGente(); pessoas(); });
  on('bMesma', 'onclick', () => { B.quem = ANT.quem; B.nova = ANT.nova; ANT = null; B.qb = ''; balcao(); });
  on('bNova', 'onclick', () => { B.editaNova = true; balcao(); $('nNome').focus(); }); on('nVolta', 'onclick', () => { B.editaNova = false; balcao(); });
  on('nOk', 'onclick', () => { const nome = $('nNome').value.trim(); if (!nome) { aviso('Falta o nome da pessoa.'); $('nNome').focus(); return; } B.nova = { id: uuid(), nome, empresa: $('nEmp').value.trim() }; B.quem = null; B.editaNova = false; B.qb = B.ne = ''; balcao(); });
  const ach = () => T.querySelectorAll('#bAch [data-mat],#bAch [data-pal]').forEach(b => b.onclick = () => { B.mb = ''; if (b.dataset.pal) { balcao(); entregar(b.dataset.pal); } else levar(A.matDe(b.dataset.mat), 1); });
  ach(); on('bMat', 'oninput', ev => { B.mb = ev.target.value; $('bAch').innerHTML = achados(); ach(); });
  // leitor de mão (USB ou sem fio) digita o código e aperta Enter
  on('bMat', 'onkeydown', ev => { if (ev.key !== 'Enter') return; ev.preventDefault(); const t = ev.target.value.trim(); if (!t) return; const p = palLido(t), r = A.resolver(t); if (p || r.m) { B.mb = ''; ev.target.value = ''; tratar(t); } else { const b = T.querySelectorAll('#bAch button'); if (b.length === 1) b[0].click(); } });
  const mexe = (k, d) => { const i = B.itens[k]; i.qtd = Math.max(0, Math.round(((A.num(i.qtd) || 0) + d) * 1000) / 1000); balcao(); const b = $('tabBody').querySelector(`[data-${d < 0 ? 'menos' : 'mais'}="${k}"]`); if (b) b.focus(); };
  T.querySelectorAll('[data-menos]').forEach(b => b.onclick = () => mexe(+b.dataset.menos, -1)); T.querySelectorAll('[data-mais]').forEach(b => b.onclick = () => mexe(+b.dataset.mais, 1));
  T.querySelectorAll('[data-q]').forEach(i => { i.onfocus = () => i.select(); i.oninput = () => { B.itens[+i.dataset.q].qtd = i.value.trim(); balcao(); }; });
  T.querySelectorAll('[data-tira]').forEach(b => b.onclick = () => { B.itens.splice(+b.dataset.tira, 1); balcao(); });
  T.querySelectorAll('[data-desf]').forEach(b => b.onclick = () => (b.dataset.cer ? K : A).desfazer(b.dataset.desf)); ligarRespostas(T);
  on('bPav', 'onchange', ev => { B.pav = ev.target.value; guardaB(); }); on('bLoc', 'oninput', ev => { B.local = ev.target.value; guardaB(); }); on('bObs', 'oninput', ev => { B.obs = ev.target.value; guardaB(); });
  on('bOk', 'onclick', entregarItens);
}
const botaoLer = () => `<button type="button" class="bt ler${B.itens.length ? '' : ' principal'}" id="bLer">${ic('camera')}${B.itens.length ? 'Ler outro código' : 'Ler código'}</button>`;
const ligarLer = () => { if ($('bLer')) $('bLer').onclick = lerVarios; };
// um item a mais na lista do balcão (código lido, busca ou "Entregar" na ficha do material)
function levar(m, qtd) {
  if (!$('ovl').hidden) { $('ovl').hidden = true; delete $('ovl').dataset.form; }
  const i = B.itens.find(x => x.mat === m.id); if (i) i.qtd = (A.num(i.qtd) || 0) + (qtd || 1); else B.itens.push({ id: uuid(), mat: m.id, qtd: qtd || 1 });
  if (ABA !== 'balcao') ir('balcao'); else balcao();
}
const palLido = t => K && (K.PAL.find(p => p.serie === t) || K.PAL.find(p => p.serie && p.serie.length >= 6 && t.includes(p.serie)));
// o que fazer com um código. Devolve o texto para o leitor quando dá para continuar lendo
function tratar(c) {
  const p = palLido(c); if (p) { if (K.saldo(p) <= 0) { aviso(K.plt(p) + ' está vazio.'); K.fichaPallet(p.id); } else entregar(p.id); return null; }
  if (!A) { aviso('O pallet ' + c + ' ainda não foi recebido.'); K.formPallet(null, { serie: c }); return null; }
  const r = A.resolver(c);
  if (r.m && A.saldo(r.m) > 0) { levar(r.m, r.fator); return r.m.nome; }
  A.abrirCodigo(c);
  if (r.desconhecido && K && K.estoque() && $('ncRec')) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn ghost'; b.textContent = 'Receber como pallet'; b.onclick = () => K.formPallet(null, { serie: c }); $('ncRec').before(b); }
  return null;
}
// a câmera volta a abrir depois de cada leitura, até a pessoa fechar
async function lerVarios() {
  const ler = A ? A.lerCodigo : null; if (!ler) { const n = await Material.pedir('Número do pallet'); if (n && n.trim()) tratar(n.trim()); return; }
  let ult = '', quando = 0, dica = 'Aponte para o código da prateleira, da embalagem ou do pallet';
  for (;;) { const c = await ler(dica); if (!c) return;
    if (c === ult && Date.now() - quando < 4000) { quando = Date.now(); continue; }   // ainda é a mesma leitura
    ult = c; quando = Date.now(); const nome = tratar(c); if (!nome) return; quando = Date.now(); dica = 'Entrou: ' + nome + '. Aponte para o próximo ou feche.'; }
}
async function entregarItens() {
  const b = $('bOk'); b.disabled = true; b.textContent = 'Entregando…';
  try {
    const quem = await A.quemDoMov(B), onde = { pavimento: B.pav || null, local: B.local.trim() || null, obs: B.obs.trim() || null };
    const rows = B.itens.map(i => Object.assign({ id: i.id, obra: OBRA, material: i.mat, tipo: 'saida', qtd: A.num(i.qtd), pessoa_nome: null, funcionario: null, pessoa: null, empresa: null }, onde, quem)), ids = rows.map(r => r.id);
    const { error } = await sb.from('alm_movs').insert(rows);
    // a resposta pode ter se perdido no caminho: confere antes de dizer que falhou (os números nasceram com a lista)
    if (error) { const ja = await sb.from('alm_movs').select('id,material,qtd').in('id', ids); if (ja.error || ja.data.length !== rows.length || !rows.every(r => ja.data.some(j => j.id === r.id && +j.qtd === r.qtd))) throw error; }
    const nome = quem.pessoa_nome, foi = B.quem; B = limpoB(); soltaPessoa({ quem: foi }); await A.recarregar(); if (ABA === 'balcao') balcao(); window.scrollTo(0, 0);
    const poucos = rows.map(r => A.matDe(r.material)).filter(m => m && A.baixo(m)).map(m => m.nome);
    Casca.aviso('Entregue: ' + plural(rows.length, 'item', 'itens') + ' para ' + nome + '.' + (poucos.length ? ' Abaixo do mínimo: ' + poucos.join(', ') + '.' : ''), { desfazer: async () => { const r = await sb.from('alm_movs').delete().in('id', ids).select('id'); aviso(r.error ? 'Não foi possível desfazer: ' + A.erroMsg(r.error) : r.data.length < ids.length ? 'Só parte foi desfeita. Confira em Entregas de hoje.' : 'Entrega desfeita.'); await A.recarregar(); if (ABA === 'balcao') balcao(); } });
  } catch (e) { console.error(e); await A.recarregar(); if (ABA === 'balcao') balcao(); aviso('Não foi possível entregar: ' + A.erroMsg(e)); }
}
// linhas da mesma entrega de cerâmica viram uma só
function agrupar(l) { const m = new Map(); for (const x of l) { const k = x.entrega || x.id; if (!m.has(k)) m.set(k, []); m.get(k).push(x); }
  return [...m.values()].map(v => { const p = K.palDe(v[0].pallet) || {}, n = p.id ? K.pcx(p) : 6; return { id: v[0].id, pode: K.podeApagar(v[0]), em: v[0].em, quem: v[0].funcionario_nome || 'Sem pessoa', oque: K.fmtQ(v.reduce((s, x) => s + x.pecas, 0), n) + ' de ' + K.prodDe(p.produto).nome, onde: v.map(x => [x.unidade || x.pavimento, x.ambiente].filter(Boolean).join(' ')).join(', ') }; }); }

/* =======================  ENTREGA DE CERÂMICA  ======================= */
const textoMod = u => { const m = MODS.get(String(u)); if (!m || m.situacao === 'original') return ''; const s = m.servicos || [], d = s.filter(x => /cer[aâ]m|revest|piso|azulej|porcel|assent/i.test([x.servico, x.oficio].join(' '))); return (d.length ? d : s).map(x => x.texto || x.titulo).filter(Boolean).join('. '); };
const selo = u => Casca.selo(u), duvidaMod = u => u && !textoMod(u) ? Casca.naoSei(MODS) : '';
function entregar(palId, pre) {
  const p = K.palDe(palId); if (!p) return; const pr = K.prodDe(p.produto), n = K.pcx(p); pre = pre || {};
  if (K.saldo(p) <= 0) { aviso(K.plt(p) + ' está vazio.'); return; }
  const f = { ent: uuid(), ped: uuid(), ids: [], func: '', nome: '', todos: false, pav: pre.pav || ULT.pav, etapa: pre.sel ? pre.etapa || 'completo' : ULT.etapa, sel: pre.sel || [], cx: pre.cx || null, pc: pre.pc || 0, mao: !!pre.cx, motivo: pre.motivo || '', outro: false, obs: '', exc: '' };
  // pedido liberado: vai no nome de quem pediu, e não de quem estava no Balcão
  if (pre.pedido || pre.func || pre.nome) { f.func = K.FUNC.some(x => x.id === pre.func) ? pre.func : ''; f.nome = f.func ? '' : pre.nome || ''; }
  else if (A && nomeQuem()) { if (B.quem && B.quem[0] === 'f') { f.func = B.quem.slice(2); } else f.nome = nomeQuem(); }
  const assenta = K.FUNC.filter(x => (x.cargos || []).some(c => K.ASSENTA.includes(String(c).toLowerCase()))), Kd = d => K.destK(d.pav, d.un, d.amb);
  const quemF = () => f.func ? { quem: 'f:' + f.func } : f.nome ? { nova: { id: uuid(), nome: f.nome, empresa: '' } } : null;
  const quem = () => f.func ? (K.FUNC.find(x => x.id === f.func) || {}).nome || '' : f.nome;
  const temPrevisto = d => { const x = K.faltas(d.pav, d.un, d.amb, p.produto); return !!(x && x.tot); };
  const temEtapa = d => { const x = K.faltas(d.pav, d.un, d.amb, p.produto); return !!(x && x.et); };
  const precisa = d => { const x = K.faltas(d.pav, d.un, d.amb, p.produto); return !x ? null : f.etapa === 'completo' || !x.et ? x.total : x[f.etapa]; };
  const autorizado = d => PED.filter(x => x.situacao === 'autorizado' && x.produto === p.produto && K.destK(x.pavimento, x.unidade, x.ambiente) === Kd(d)).reduce((s, x) => s + (x.pecas_autorizadas ?? x.pecas), 0);
  let J, salvando = false; const mudou = () => { if (J.el.isConnected) { if (!salvando) { guarda(); re(); } } else ['online', 'offline'].forEach(e => removeEventListener(e, mudou)); }; ['online', 'offline'].forEach(e => addEventListener(e, mudou));
  function conta() {
    const s = K.saldo(p), N = f.sel.reduce((a, d) => a + (precisa(d) || 0), 0), exato = f.etapa !== 'completo' && f.sel.length && f.sel.every(temEtapa);
    // piso e parede saem na conta certa (caixas e peças); completo, em caixa fechada
    if (!f.mao) { f.cx = !f.sel.length ? null : exato ? Math.floor(N / n) : Math.ceil(N / n - 1e-9); f.pc = exato ? N % n : 0; if (f.sel.length === 1 && !N) { f.cx = 1; f.pc = 0; } }
    const q = (f.cx || 0) * n + (f.pc || 0), um = f.sel.length === 1 ? f.sel[0] : null, x = um && K.faltas(um.pav, um.un, um.amb, p.produto);
    const r = um && !x ? { sai: q, pede: 0, acima: 0 } : C.repartir(q, N, n, um ? { livre: K.edita(), autorizado: autorizado(um), resta: C.limCx(x.tot, n) + n - x.d.pecas } : { livre: true });
    let nao = '';
    if (!um && r.acima) nao = 'É mais do que esses locais usam (' + K.fmtQ(C.limCx(N, n), n) + '). Para entregar a mais, marque só o local que precisa.';
    else if (r.sai > s) nao = 'O pallet tem só ' + K.fmtQ(s, n) + '.' + (f.sel.length > 1 ? ' Desmarque algum local.' : '');
    return { s, N, q, um, r, nao, menos: !!f.sel.length && q < N && q > 0, x };
  }
  const outras = pav => K.outrasPartidas(pav, p), livreExc = () => K.edita() && !!f.exc.trim();
  function html() {
    const c = conta(), { r, um, N } = c, o = f.pav ? outras(f.pav) : [], pavs = K.PAVS, cad = pavs.find(x => x.nome === f.pav), uns = (cad && cad.unidades) || [];
    const locais = []; for (const u of uns) for (const e of K.ambientesDe(u, p.produto)) locais.push({ pav: f.pav, un: u, amb: e.ambiente }); if (f.pav) for (const e of K.ambientesDe(null, p.produto)) locais.push({ pav: f.pav, un: '', amb: e.ambiente });
    const etapa = locais.some(temEtapa) || f.sel.some(temEtapa), precisaMotivo = r.acima > 0 || r.pede > 0;
    const tx = q => K.fmtQ(q, n), modsel = [...new Set(f.sel.map(d => d.un))].filter(u => u && textoMod(u));
    const pode = quem() && f.sel.length && c.q > 0 && !c.nao && (!precisaMotivo || f.motivo.trim()) && navigator.onLine;
    return `${semSinal()}<div class="palinfo"><b>${esc(pr.nome)}</b><span>${esc(K.plt(p))}, ${esc(K.partidaTxt(p))}${p.qualidade && p.qualidade !== 'A' ? ', <b class="atencao">qualidade ' + esc(p.qualidade) + '</b>' : ''}</span><span>Tem <b>${tx(c.s)}</b> no pallet</span></div>
      <div class="fld"><span class="l">Quem vai levar</span>${quem() ? `<div class="escolhida"><div><b>${esc(quem())}</b></div><button type="button" class="bt" data-troca>Trocar</button></div>` : `<div class="opts">${(f.todos || !assenta.length ? K.FUNC : assenta).map(y => `<button type="button" class="opt" data-func="${esc(y.id)}">${esc(y.nome)}</button>`).join('')}${!f.todos && assenta.length ? '<button type="button" class="opt" data-todos>Outra pessoa</button>' : ''}</div>${!K.FUNC.length ? '<span class="fraco">Escolha a pessoa no Balcão antes de ler o pallet, ou cadastre em Listas, Funcionários.</span>' : ''}`}</div>
      <div class="fld"><span class="l">Andar</span>${f.pav && !f.abre && matchMedia('(max-width:760px)').matches ? `<div class="escolhida"><div><b>${esc(f.pav)}</b></div><button type="button" class="bt" data-andar>Trocar</button></div>` : `<div class="opts">${pavs.map(y => { const b = outras(y.nome).length, k = f.sel.filter(d => d.pav === y.nome).length; return `<button type="button" class="opt" data-pav="${esc(y.nome)}" aria-pressed="${f.pav === y.nome}">${esc(y.nome)}${k ? ' (' + k + ')' : ''}${b ? '<small class="pare">outra partida</small>' : ''}</button>`; }).join('')}</div>`}</div>
      ${etapa ? `<div class="fld"><span class="l">Etapa</span><div class="opts">${[['piso', 'Piso'], ['parede', 'Parede'], ['completo', 'Tudo junto']].map(([k, t]) => `<button type="button" class="opt" data-etapa="${k}" aria-pressed="${f.etapa === k}">${t}</button>`).join('')}</div></div>` : ''}
      ${o.length ? `<div class="aviso2 bad"><b>${esc(f.pav)} já recebeu outra partida:</b> ${o.map(y => esc(K.partidaTxt(y))).join(' e ')}. Este pallet é ${esc(K.partidaTxt(p))}. ${K.edita() ? `<label class="campo" style="margin-top:8px"><span>Liberar mesmo assim: por quê?</span><input class="entra" data-exc value="${esc(f.exc)}"></label>` : 'Use um pallet da mesma partida ou fale com a Engenharia.'}</div>` : ''}
      ${f.pav ? locais.length ? `<div class="fld"><span class="l">Para onde</span><div class="locais">${locais.map((d, i) => { const on = f.sel.some(y => Kd(y) === Kd(d)), pn = precisa(d), m = d.un && textoMod(d.un); return `<button type="button" data-loc="${i}" aria-pressed="${on}"${!on && o.length && !livreExc() ? ' disabled' : ''}><b${m ? ' class="modif"' : ''}>${esc(d.un || 'Área comum')}</b> ${esc(d.amb)}<br><span class="fraco">${pn ? 'falta ' + tx(pn) : temPrevisto(d) ? 'completo' : 'nada a entregar'}</span></button>`; }).join('')}</div>${!o.length || livreExc() ? '<button type="button" class="bt limpo" data-tudo style="justify-self:start">Marcar todos os que faltam neste andar</button>' : ''}</div>`
        : `<p class="fraco">${uns.length ? 'Este produto não está previsto neste andar.' : 'Este pavimento não tem apartamentos no cadastro.'}</p>` : ''}
      ${f.pav && !pre.pedido ? '<button type="button" class="bt limpo" data-fora style="justify-self:start">Entregar em outro lugar, onde não está previsto</button>' : ''}
      ${uns.some(duvidaMod) ? `<div class="aviso"><div class="corpo"><b>${esc(Casca.naoSei(MODS))}</b></div></div>` : ''}${modsel.map(u => `<div class="aviso">${selo(u)}<div class="corpo">Modificado: ${esc(textoMod(u))}</div></div>`).join('')}
      ${f.sel.length ? `<div class="fld"><span class="l">Quanto</span><div class="qtd"><button type="button" data-menos aria-label="Menos uma caixa">−</button><input data-cx inputmode="numeric" value="${f.cx ?? ''}" aria-label="Caixas"><button type="button" data-mais aria-label="Mais uma caixa">+</button><span>${f.cx === 1 ? 'caixa' : 'caixas'}</span><input data-pc inputmode="numeric" value="${f.pc || ''}" placeholder="0" aria-label="Peças soltas" style="width:66px"><span>peças</span></div>
        <span class="fraco">${N ? `${f.sel.length === 1 ? 'Falta' : 'Faltam'} ${tx(N)} para ${f.sel.length === 1 ? 'completar ' + esc((um.un || um.pav) + ', ' + um.amb) : 'os ' + f.sel.length + ' locais marcados'}` : um && !temPrevisto(um) ? 'Não há nada previsto para este local' : 'O previsto já foi entregue'}. Cada caixa tem ${n} peças.</span></div>` : ''}
      ${c.nao ? `<div class="aviso2 bad">${esc(c.nao)}</div>` : c.menos ? `<div class="aviso2">Ainda vai faltar ${tx(N - c.q)}.</div>` : ''}
      ${!c.nao && precisaMotivo ? `<div class="aviso2" role="status"><b>${r.pede ? (r.sai ? `Saem ${tx(r.sai)} agora. ` : 'Nada sai agora. ') + `${tx(r.pede)} a mais ${r.pede > n ? 'esperam' : 'espera'} a Engenharia liberar.` : `${tx(r.acima)} acima do previsto. A Engenharia fica sabendo.`}</b><div class="fld" style="margin-top:10px"><span class="l">Por que precisa de mais?</span><div class="opts">${MOTIVOS.map(m => `<button type="button" class="opt" data-mot="${esc(m)}" aria-pressed="${f.motivo === m && !f.outro}">${m}</button>`).join('')}<button type="button" class="opt" data-outro aria-pressed="${f.outro}">Outro</button></div>${f.outro ? `<input class="entra" data-mott value="${esc(f.motivo)}" placeholder="Escreva o motivo" aria-label="Motivo">` : ''}</div></div>` : ''}
      ${f.sel.length ? `<label class="campo"><span>Observação (se quiser)</span><input class="entra" data-obs value="${esc(f.obs)}"></label>` : ''}
      <div class="pe-fixo"><button type="button" class="bt principal largo" data-ok${pode ? '' : ' disabled'}>${!navigator.onLine ? 'Sem sinal para entregar' : !quem() ? 'Escolha quem vai levar' : !f.sel.length ? 'Marque para onde vai' : precisaMotivo && !f.motivo.trim() ? 'Diga o motivo' : !c.q ? 'Diga a quantidade' : r.pede ? (r.sai ? 'Entregar ' + tx(r.sai) + ' e pedir ' + tx(r.pede) : 'Pedir ' + tx(r.pede) + ' à Engenharia') : 'Entregar ' + tx(c.q)}</button></div>`;
  }
  const guarda = () => { const b = J.el, v = s => b.querySelector(s); if (v('[data-obs]')) f.obs = v('[data-obs]').value; if (v('[data-exc]')) f.exc = v('[data-exc]').value; if (v('[data-mott]')) f.motivo = v('[data-mott]').value; };
  function re() { const y = J.el.scrollTop, d = J.el.querySelector('.dentro'); desenho(d, html()); J.el.scrollTop = y; liga(d); }
  function liga(d) {
    const cl = (s, fn) => d.querySelectorAll(s).forEach(b => b.onclick = () => { guarda(); fn(b); re(); });
    cl('[data-func]', b => { f.func = b.dataset.func; f.nome = ''; }); cl('[data-troca]', () => { f.func = f.nome = ''; f.todos = false; }); cl('[data-todos]', () => { f.todos = true; });
    cl('[data-pav]', b => { f.pav = b.dataset.pav; f.abre = false; }); cl('[data-andar]', () => { f.abre = true; }); cl('[data-etapa]', b => { f.etapa = b.dataset.etapa; f.mao = false; });
    const cad = K.PAVS.find(x => x.nome === f.pav), locais = []; for (const u of (cad && cad.unidades) || []) for (const e of K.ambientesDe(u, p.produto)) locais.push({ pav: f.pav, un: u, amb: e.ambiente }); if (f.pav) for (const e of K.ambientesDe(null, p.produto)) locais.push({ pav: f.pav, un: '', amb: e.ambiente });
    cl('[data-loc]', b => { const l = locais[+b.dataset.loc], i = f.sel.findIndex(x => Kd(x) === Kd(l)); if (i >= 0) f.sel.splice(i, 1); else f.sel.push(l); f.mao = false; });
    cl('[data-tudo]', () => { for (const l of locais) if (precisa(l) && !f.sel.some(x => Kd(x) === Kd(l))) f.sel.push(l); f.mao = false; });
    cl('[data-menos]', () => { f.cx = Math.max(0, (f.cx || 0) - 1); f.mao = true; }); cl('[data-mais]', () => { f.cx = (f.cx || 0) + 1; f.mao = true; });
    cl('[data-mot]', b => { f.motivo = b.dataset.mot; f.outro = false; }); cl('[data-outro]', () => { f.motivo = ''; f.outro = true; });
    d.querySelectorAll('[data-cx],[data-pc]').forEach(i => { i.onfocus = () => i.select(); i.oninput = () => { const v = s => d.querySelector(s).value.trim(); f.cx = v('[data-cx]') === '' ? null : Math.max(0, parseInt(v('[data-cx]'), 10) || 0); f.pc = Math.max(0, parseInt(v('[data-pc]'), 10) || 0); f.mao = true; guarda(); re(); }; });
    if (d.querySelector('[data-fora]')) d.querySelector('[data-fora]').onclick = () => { J.fechar(true); if (!B.itens.length) soltaPessoa(quemF()); K.formMov(p.id, 'fora', { func: f.func, nome: f.nome, pav: f.pav }); };
    d.querySelectorAll('[data-exc],[data-mott]').forEach(i => i.oninput = () => { guarda(); re(); });
    d.querySelector('[data-ok]').onclick = salvar;
  }
  async function salvar() {
    if (salvando) return; guarda(); const { r, um, q } = conta(), bloq = [...new Set(f.sel.map(d => d.pav))].filter(v => outras(v).length);
    if (bloq.length && !livreExc()) return aviso('Não dá para misturar: outra partida já está em ' + bloq.join(', ') + '.');
    salvando = true; const b = J.el.querySelector('[data-ok]'); b.disabled = true; b.textContent = 'Gravando…';
    const fu = K.FUNC.find(x => x.id === f.func), nome = quem(); let resta = r.sai;
    const rows = f.sel.map((d, i) => { const dar = i === f.sel.length - 1 ? resta : Math.min(precisa(d) || 0, resta); resta -= dar;
      const row = { id: f.ids[i] || (f.ids[i] = uuid()), obra: OBRA, pallet: p.id, tipo: 'entrega', pecas: dar, pavimento: d.pav, unidade: d.un || null, ambiente: d.amb, entrega: f.ent, etapa: f.etapa !== 'completo' && temEtapa(d) ? f.etapa : null, funcionario: fu ? fu.id : null, funcionario_nome: nome, obs: f.obs.trim() || null, excecao: bloq.includes(d.pav) ? f.exc.trim() : null };
      if (r.acima) row.motivo = f.motivo.trim(); if (pre.pedido) row.pedido = pre.pedido; return row; }).filter(x => x.pecas > 0);
    try {
      if (rows.length) { const salvo = await K.gravarUma('cer_movs', rows, 'entrega'), t = l => l.map(x => K.destK(x.pavimento, x.unidade, x.ambiente) + x.pecas).sort().join();
        if (t(salvo) !== t(rows)) { salvando = false; await K.recarregar(); J.fechar(true); return aviso(K.JA_ENTROU + K.fmtQ(salvo.reduce((s, x) => s + x.pecas, 0), n) + K.REFAZ); } }
      if (r.pede) await K.gravarUma('cer_pedidos', { id: f.ped, obra: OBRA, pallet: p.id, produto: p.produto, pavimento: um.pav, unidade: um.un || null, ambiente: um.amb, etapa: f.etapa !== 'completo' && temEtapa(um) ? f.etapa : null, pecas: r.pede, motivo: f.motivo.trim(), funcionario: fu ? fu.id : null, funcionario_nome: nome });
    } catch (e) { salvando = false; console.error(e); await K.recarregar(); re(); return aviso('Não foi possível: ' + K.erroMsg(e)); }
    ULT.pav = f.pav; ULT.etapa = f.etapa; J.fechar(true); if (A && !pre.pedido && !B.itens.length) soltaPessoa(B.nova && B.nova.nome === nome ? { nova: B.nova } : B.quem && nomeQuem() === nome ? { quem: B.quem } : quemF()); await K.recarregar(); if (r.pede || pre.pedido) await pedidos(); desenhar();
    Casca.aviso((r.sai ? 'Entregue: ' + K.fmtQ(r.sai, n) + ' para ' + nome + '.' : '') + (r.pede ? ' Pedido enviado à Engenharia: ' + K.fmtQ(r.pede, n) + '.' : ''), r.sai ? { desfazer: async () => { const d = await sb.from('cer_movs').delete().eq('entrega', f.ent).select('id'); aviso(d.error ? 'Não foi possível desfazer: ' + K.erroMsg(d.error) : 'Entrega desfeita.'); await K.recarregar(); if (pre.pedido) await pedidos(); desenhar(); } } : {});
  }
  if (!$('ovl').hidden) { $('ovl').hidden = true; delete $('ovl').dataset.form; }
  J = Casca.folha({ titulo: 'Entregar cerâmica', larga: true, html: '', aoFechar: () => salvando ? false : !(f.sel.length && !pre.sel) || Casca.pergunta({ titulo: 'Fechar sem entregar?', sim: 'Fechar', nao: 'Continuar', perigo: true }) }); re();
}
const ULT = { pav: '', etapa: 'piso' };
// "Entregar cerâmica": já no primeiro passo, que é dizer qual pallet
const sem = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function escolherPallet() {
  let q = ''; const lista = () => { const l = K.PAL.filter(x => K.saldo(x) > 0 && sem([K.prodDe(x.produto).nome, x.serie, x.tonalidade, x.lote].join(' ')).includes(sem(q))); return l.slice(0, 40).map(x => `<button type="button" data-p="${esc(x.id)}">${esc(K.prodDe(x.produto).nome)}<small>${esc(K.plt(x))}, ${esc(K.partidaTxt(x))}, ${esc(K.fmtQ(K.saldo(x), K.pcx(x)))}</small></button>`).join('') || `<p class="fraco">${q ? 'Nenhum pallet com esse nome ou número.' : 'Nenhum pallet com saldo. Use Receber pallet quando chegar.'}</p>`; };
  const f = Casca.folha({ titulo: 'Qual pallet vai sair?', html: `<button type="button" class="bt principal ler" data-ler>${ic('camera')}Ler código do pallet</button><label class="entra busca">${ic('buscar', 'p')}<input type="search" placeholder="Ou busque pelo produto ou número" aria-label="Buscar o pallet" autocomplete="off"></label><div class="achados"></div>` }), a = f.el.querySelector('.achados');
  const mostra = () => { a.innerHTML = lista(); Material.varrer(a); a.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { f.fechar(true); entregar(b.dataset.p); }); }; mostra();
  f.el.querySelector('input').oninput = ev => { q = ev.target.value; mostra(); }; f.el.querySelector('[data-ler]').onclick = () => { f.fechar(true); lerVarios(); };
}

/* ---------------- acima do previsto: pedidos e avisos ---------------- */
const avisos = () => K.MOV.filter(m => m.situacao === 'aviso');
const ondeP = p => (p.unidade || p.pavimento) + ', ' + p.ambiente + (p.etapa ? ', ' + K.ETAPAS[p.etapa].toLowerCase() : '');
const liberadas = p => p.pecas_autorizadas ?? p.pecas;
// o previsto e o que já saiu da mesma etapa e do mesmo produto do pedido, na mesma unidade
function previstoDe(p) {
  const x = K.faltas(p.pavimento, p.unidade, p.ambiente, p.produto); if (!x) return ''; const et = x.et && p.etapa, n = K.pcx(p);
  const saiu = x.d.movs.filter(m => (K.palDe(m.pallet) || {}).produto === p.produto && (!et || m.etapa === et || (!m.etapa && et === 'piso'))).reduce((s, m) => s + (m.tipo === 'entrega' ? m.pecas : -m.pecas), 0);
  return 'Previsto ' + K.fmtQ(et ? x.et[et] : x.tot, n) + ', já saíram ' + K.fmtQ(saiu, n) + '. ';
}
function telaPedidos() {
  const T = $('tabBody'), ab = PED.filter(p => p.situacao === 'aberto'), au = PED.filter(p => p.situacao === 'autorizado'), res = PED.filter(p => ['negado', 'entregue'].includes(p.situacao)).slice(0, 30), av = K.edita() ? avisos() : [];
  const onde = p => (p.unidade ? selo(p.unidade) : `<b class="ap">${esc(p.pavimento)}</b>`), qtd = v => p => K.fmtQ(v(p), K.pcx(p)), pediu = qtd(p => p.pecas), lib = qtd(liberadas);
  const lin = (p, bts) => `<li class="pedido">${onde(p)}<div><b>${esc(p.ambiente + (p.etapa ? ', ' + K.ETAPAS[p.etapa].toLowerCase() : ''))}: ${p.situacao === 'autorizado' || p.situacao === 'entregue' ? `liberado ${esc(lib(p))}${liberadas(p) !== p.pecas ? ' <span class="fraco">(pediram ' + esc(pediu(p)) + ')</span>' : ''}` : 'mais ' + esc(pediu(p))}</b><br>${esc(K.prodDe(p.produto).nome)}<br>${esc(p.motivo || 'Sem motivo')}${p.funcionario_nome ? '. Para ' + esc(p.funcionario_nome) : ''}<br><span class="fraco">${esc(previstoDe(p))}Pedido por ${esc(K.nomeDe(p.por))} em ${ddmm(dia(p.em))}${p.resposta ? '. Resposta: ' + esc(p.resposta) : ''}</span></div><div class="bts">${bts}</div></li>`;
  const bot = (a, p, t, cor) => `<button type="button" class="bt${cor ? ' principal' : ''}" data-${a}="${p.id}" aria-label="${t}: ${esc(ondeP(p))}">${t}</button>`;
  T.innerHTML = !TEM.ped ? '<div class="vazio"><h2>Falta atualizar o banco</h2><p>Os pedidos acima do previsto precisam do banco.sql mais novo.</p></div>' : !ab.length && !au.length && !av.length && !res.length ? '<div class="vazio"><h2>Nada acima do previsto</h2><p>Até 1 caixa a mais sai na hora, com motivo. Acima disso, o pedido aparece aqui para a Engenharia liberar.</p></div>'
    : `${ab.length ? `<section class="grupo"><h2>Esperando a Engenharia</h2><ul>${ab.map(p => lin(p, K.edita() ? bot('nega', p, 'Não liberar') + bot('libera', p, 'Liberar', 1) : '<span class="sit atencao">Esperando</span>')).join('')}</ul></section>` : ''}
    ${au.length ? `<section class="grupo"><h2>Liberados, falta entregar</h2><ul>${au.map(p => lin(p, (K.edita() ? bot('desfaz', p, 'Desfazer') + bot('libera', p, 'Corrigir') : '') + (K.estoque() ? bot('ent', p, 'Entregar', 1) : '<span class="sit certo">Liberado</span>'))).join('')}</ul></section>` : ''}
    ${av.length ? `<section class="grupo"><h2>Saíram acima ou fora do previsto, com motivo</h2><ul>${av.map(m => { const p = K.palDe(m.pallet) || {}; return `<li class="pedido">${onde(m)}<div><b>${esc(m.ambiente || '')}: ${esc(K.fmtQ(m.pecas, K.pcx(p)))}</b><br>${esc(K.prodDe(p.produto).nome)}<br>${esc(m.motivo || 'Sem motivo')}<br><span class="fraco">${ddmm(dia(m.em))}, para ${esc(m.funcionario_nome || 'sem pessoa')}, por ${esc(K.nomeDe(m.por))}</span></div><div class="bts"><button type="button" class="bt" data-ciente="${m.id}">Conferido</button></div></li>`; }).join('')}</ul></section>` : ''}
    ${res.length ? `<details class="mais"><summary>Respondidos (${res.length})</summary><ul>${res.map(p => lin(p, `<span class="sit">${p.situacao === 'negado' ? 'Não liberado' : 'Entregue'}</span>${p.situacao === 'negado' && K.edita() ? bot('desfaz', p, 'Rever') : ''}`)).join('')}</ul></details>` : ''}`;
  const cada = (a, fn) => T.querySelectorAll(`[data-${a}]`).forEach(b => b.onclick = () => fn(b.dataset[a], b)), ped = id => PED.find(p => p.id === id);
  cada('libera', id => responder(ped(id), true)); cada('nega', id => responder(ped(id), false)); cada('desfaz', (id, b) => { b.disabled = true; voltarPedido(ped(id)); }); cada('ent', id => entregarPedido(ped(id)));
  cada('ciente', async (id, b) => { b.disabled = true; const { error } = await sb.from('cer_movs').update({ situacao: 'conferida' }).eq('id', id); if (error) aviso('Não foi possível: ' + K.erroMsg(error)); await K.recarregar(); });
}
function entregarPedido(p) {
  const pal = [K.palDe(p.pallet), ...K.PAL.filter(x => x.produto === p.produto)].find(x => x && K.saldo(x) > 0); if (!pal) return aviso('Não há pallet com saldo deste produto.'); const n = K.pcx(pal), t = liberadas(p);
  entregar(pal.id, { pedido: p.id, func: p.funcionario, nome: p.funcionario_nome, etapa: p.etapa, pav: p.pavimento, sel: [{ pav: p.pavimento, un: p.unidade || '', amb: p.ambiente }], cx: Math.floor(t / n), pc: t % n, motivo: p.motivo });
}
// a resposta volta para "esperando" enquanto o material não saiu
async function voltarPedido(p) {
  const { data, error } = await sb.from('cer_pedidos').update({ situacao: 'aberto', resposta: null, pecas_autorizadas: null }).eq('id', p.id).eq('situacao', p.situacao).select('id');
  await pedidos(); if (ABA === 'ceramicas' || ABA === 'balcao') desenhar(); aviso(error ? 'Não foi possível: ' + K.erroMsg(error) : data.length ? 'O pedido voltou a esperar a Engenharia.' : 'Não deu: este pedido já foi entregue ou respondido de novo.');
}
function responder(p, sim) {
  const n = K.pcx(p), corrige = p.situacao === 'autorizado', t0 = liberadas(p); let ocupado = false, cx = Math.floor(t0 / n), pc = t0 % n;
  const f = Casca.folha({ titulo: !sim ? 'Não liberar' : corrige ? 'Corrigir o que foi liberado' : 'Liberar mais cerâmica', html: `<p><b>${esc(ondeP(p))}</b><br>${esc(K.prodDe(p.produto).nome)}<br>Pediram <b>${esc(K.fmtQ(p.pecas, n))}</b> (${plural(p.pecas, 'peça', 'peças')}). ${esc(previstoDe(p))}<br>Motivo: ${esc(p.motivo || 'sem motivo')}.</p>
    ${sim ? `<div class="fld"><span class="l">Quanto liberar</span><div class="qtd"><button type="button" data-d="-1" aria-label="Menos uma caixa">−</button><input data-cx inputmode="numeric" aria-label="Caixas" value="${cx}"><button type="button" data-d="1" aria-label="Mais uma caixa">+</button><span>caixas</span><input data-pc inputmode="numeric" aria-label="Peças soltas" placeholder="0" style="width:66px" value="${pc || ''}"><span>peças</span></div><div data-t role="status"></div></div>` : ''}<label class="campo"><span>${sim ? 'Recado (se quiser)' : 'Por quê?'}</span><input class="entra" data-r value="${esc(corrige && p.resposta || '')}"></label><div class="pes"><button type="button" class="bt principal" data-ok>Não liberar</button></div>`, aoFechar: () => !ocupado });
  const q = s => f.el.querySelector(s), tot = () => cx * n + pc;
  if (sim) { const conta = () => { const t = tot(); q('[data-t]').innerHTML = `<span class="fraco">${plural(t, 'peça', 'peças')}. Cada caixa tem ${n}.</span>${t > p.pecas ? `<div class="aviso2 bad" style="margin-top:8px"><b>É mais do que pediram:</b> ${esc(K.fmtQ(t - p.pecas, n))} acima.</div>` : ''}`; q('[data-ok]').textContent = !t ? 'Diga quanto' : 'Liberar ' + K.fmtQ(t, n) + (t > p.pecas ? ', acima do pedido' : ''); q('[data-ok]').disabled = !t; }; conta();
    q('[data-cx]').oninput = q('[data-pc]').oninput = () => { cx = Math.max(0, parseInt(q('[data-cx]').value, 10) || 0); pc = Math.max(0, parseInt(q('[data-pc]').value, 10) || 0); conta(); };
    f.el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { cx = Math.max(0, cx + +b.dataset.d); q('[data-cx]').value = cx; conta(); }); }
  q('[data-ok]').onclick = async ev => { const r = q('[data-r]').value.trim(), t = sim ? tot() : null; if (!sim && !r) return aviso('Falta dizer o motivo.');
    ev.target.disabled = ocupado = true; const { data, error } = await sb.from('cer_pedidos').update({ situacao: sim ? 'autorizado' : 'negado', resposta: r || null, pecas_autorizadas: t }).eq('id', p.id).eq('situacao', p.situacao).select('id'); ocupado = false; ev.target.disabled = false;
    if (error) return aviso('Não foi possível: ' + K.erroMsg(error)); f.fechar(true); await pedidos(); desenhar(); if (!data.length) return aviso('Não deu: outra pessoa já respondeu este pedido, ou o material já saiu.');
    Casca.aviso(sim ? 'Liberado: ' + K.fmtQ(t, n) + '. O almoxarifado já pode entregar.' : 'Respondido: não liberado.', { desfazer: () => { const at = PED.find(x => x.id === p.id); if (at) return voltarPedido(at); } }); };
}
/* a resposta da Engenharia chega ao Balcão: o liberado fica até entregar; o não liberado, até a pessoa dizer que viu (ou 7 dias) */
const lugarV = () => 'cer-visto|' + EU.nv.usuario.email.toLowerCase() + '|' + OBRA, vistos = () => { try { return JSON.parse(localStorage.getItem(lugarV())) || []; } catch (e) { return []; } };
function respostas() {
  if (!K || K.edita() || !K.estoque()) return ''; const v = vistos();
  return PED.filter(p => p.situacao === 'autorizado' || (p.situacao === 'negado' && !v.includes(p.id) && Date.now() - new Date(p.respondido_em) < 7 * 864e5)).map(p => { const s = p.situacao === 'autorizado', t = `<b>${s ? 'A Engenharia liberou ' + esc(K.fmtQ(liberadas(p), K.pcx(p))) : 'A Engenharia não liberou ' + esc(K.fmtQ(p.pecas, K.pcx(p)))}</b> para ${esc(ondeP(p))}${p.funcionario_nome ? ', ' + esc(p.funcionario_nome) : ''}.${p.resposta ? ' ' + esc(p.resposta) : ''}`;
    return `<div class="aviso ${s ? 'certo-f' : 'pare-f'}" style="margin-bottom:12px"><div class="corpo">${t}</div><button type="button" class="bt" data-${s ? 'pent' : 'pviu'}="${esc(p.id)}" aria-label="${s ? 'Entregar' : 'Entendi'}: ${esc(ondeP(p))}">${s ? 'Entregar' : 'Entendi'}</button></div>`; }).join('');
}
function ligarRespostas(T) {
  T.querySelectorAll('[data-pent]').forEach(b => b.onclick = () => entregarPedido(PED.find(p => p.id === b.dataset.pent)));
  T.querySelectorAll('[data-pviu]').forEach(b => b.onclick = () => { try { localStorage.setItem(lugarV(), JSON.stringify(vistos().concat(b.dataset.pviu).slice(-100))); } catch (e) {} balcao(); });
}
// na ficha de um local: o texto da modificação, o pedido em aberto e "assentamento pronto" (a estimativa aprende com os prontos)
async function noDestino(pav, un, amb) {
  const b = $('ovlB'), t = un && textoMod(un), nao = duvidaMod(un); if (nao) b.insertAdjacentHTML('afterbegin', `<div class="aviso">${selo(un)}<div class="corpo"><b>${esc(nao)}</b></div></div>`); if (t) b.insertAdjacentHTML('afterbegin', `<div class="aviso">${selo(un)}<div class="corpo">Modificado: ${esc(t)}</div></div>`);
  if (!un || !K.estoque()) return; const r = await sb.from('cer_prontos').select('em,por').eq('obra', OBRA).eq('unidade', un).eq('ambiente', amb).maybeSingle(); if (r.error || !$('ovlB').firstChild) return;
  b.insertAdjacentHTML('beforeend', `<label class="chk"><input type="checkbox" id="dPronto"${r.data ? ' checked' : ''}> <span>Assentamento pronto<br><span class="fraco">Com 3 apartamentos prontos, a perda prevista se ajusta ao que foi usado.</span></span></label>`);
  $('dPronto').onchange = async ev => { const i = ev.target; i.disabled = true; const { error } = i.checked ? await sb.from('cer_prontos').insert({ obra: OBRA, unidade: un, ambiente: amb }) : await sb.from('cer_prontos').delete().eq('obra', OBRA).eq('unidade', un).eq('ambiente', amb); i.disabled = false;
    if (error) { i.checked = !i.checked; return aviso('Não foi possível: ' + K.erroMsg(error)); } await K.recarregar(); if (K.edita()) sb.rpc('cer_aprender', { p_obra: OBRA }).then(aprende); };
}

/* =======================  QUANTITATIVOS  ======================= */
const Q = { mud: new Map(), so: '', pav: null, busca: '', fin: new Set(), de: 0, ate: -1, amb: '', campo: 'perda', valor: '', abertas: new Set() };
const unidades = () => K.PAVS.flatMap(p => (p.unidades || []).map(u => ({ pav: p.nome, un: String(u) })));
const espec = (un, e) => Object.assign({ produto: e.produto, perda: +e.perda || 0, partes: e.partes || [] }, Q.mud.get(un + '|' + e.ambiente));
const linhaDe = (un, amb) => K.ambientesDe(un).find(e => e.ambiente === amb);
const num = v => K.num(String(v).replace('%', '').trim());
function mudar(un, amb, o) { const e = linhaDe(un, amb); if (!e) return; const s = Object.assign(espec(un, e), o), k = un + '|' + amb;
  if (C.specK(s) === C.specK(e)) Q.mud.delete(k); else Q.mud.set(k, s); }
const comMedida = (s, i, v) => s.partes.map((p, k) => k === i ? Object.assign({}, p, { medida: v, pecas: null }) : p);   // medida nova: o ajuste à mão das peças cai
function situ(pav, un, e) { const s = espec(un, e), pr = K.prodDe(s.produto), n = C.pcx(pr), tot = C.totalEst(s, pr), prev = Math.ceil(tot / n - 1e-9), d = K.noDestino(pav, un, e.ambiente), a = d.pecas - prev * n;
  return { s, pr, n, prev, ent: d.pecas, mais: a > 0 ? Math.ceil(a / n) : 0, txt: a > 0 ? Math.ceil(a / n) + ' a mais' + (d.movs.some(m => m.motivo) ? ', com motivo' : '') : !tot ? 'Nada a entregar' : d.pecas >= tot ? 'Completo' : d.pecas > 0 ? 'Falta ' + K.fmtQ(tot - d.pecas, n) : 'Falta entregar' }; }
const pavCurto = n => (/(\d+)/.exec(n) || [])[1] ? (/(\d+)/.exec(n))[1].replace(/^0/, '') + 'º' : n;
function linhasQ() { const q = Q.busca.trim(), us = unidades();
  return us.filter(x => (q ? x.un.includes(q) : !Q.pav || x.pav === Q.pav) && (Q.so !== 'coz' || K.ambientesDe(x.un).some(e => /cozinha/i.test(e.ambiente))) && (Q.so !== 'mais' || K.ambientesDe(x.un).some(e => situ(x.pav, x.un, e).mais))); }
function quantitativos() {
  const T = $('tabBody'), us = unidades(), ed = K.edita(), pavs = K.PAVS.filter(p => (p.unidades || []).length);
  if (!us.length) { T.innerHTML = '<div class="vazio"><h2>Nenhum apartamento no cadastro</h2><p>Os apartamentos de cada pavimento ficam em Listas, Pavimentos.</p></div>'; return; }
  if (Q.pav === null) Q.pav = pavs[0].nome; if (Q.ate < 0) Q.ate = pavs.length - 1;
  const coz = us.filter(x => K.ambientesDe(x.un).some(e => /cozinha/i.test(e.ambiente))), mais = us.filter(x => K.ambientesDe(x.un).some(e => situ(x.pav, x.un, e).mais)), fcoz = [...new Set(coz.map(x => K.finalDe(x.un)))].sort();
  const l = linhasQ(), apr = K.EST.filter(e => e.aprendido && +e.aprendido.para === +e.perda && Date.now() - new Date(e.aprendido.em) < 30 * 864e5);
  T.innerHTML = `<p>${plural(us.length, 'apartamento', 'apartamentos')}.${coz.length ? ` ${fcoz.length > 1 ? 'Os finais ' + fcoz.slice(0, -1).join(', ') + ' e ' + fcoz.slice(-1) + ' têm' : 'O final ' + fcoz[0] + ' tem'} também a cozinha revestida: ${coz.length > 1 ? 'são ' + coz.length : 'é 1'}.` : ''}</p>
    ${ed ? [...APR.map(a => `<div class="aviso"><div class="corpo"><b>Final ${esc(a.final)}, ${esc(a.ambiente)}:</b> ${a.aptos} apartamentos prontos usaram ${nBR(a.usado)} peças em média; o previsto é ${nBR(a.previsto)}. A perda é ${nBR(a.perda)}%.</div><button type="button" class="bt" data-apr="${esc(a.estimativa)}" data-v="${a.perda_sugerida}">Mudar para ${nBR(a.perda_sugerida)}%</button></div>`),
      ...apr.map(e => `<div class="aviso certo-f"><div class="corpo"><b>Final ${esc(e.final)}, ${esc(e.ambiente)}:</b> a perda passou sozinha de ${nBR(e.aprendido.de)}% para ${nBR(e.aprendido.para)}%, pelo que ${nBR(e.aprendido.aptos)} apartamentos prontos usaram.</div><button type="button" class="bt" data-apr="${esc(e.id)}" data-v="${e.aprendido.de}">Voltar para ${nBR(e.aprendido.de)}%</button></div>`)].join('') : ''}
    <div class="filtros"><div class="conta" role="group" aria-label="Mostrar">${[['', us.length, 'todos'], ...(coz.length ? [['coz', coz.length, 'com cozinha']] : []), ['mais', mais.length, 'gastaram mais que o previsto']].map(([k, n, t]) => `<button type="button" data-so="${k}" aria-pressed="${Q.so === k}"><b${k === 'mais' && n ? ' class="atencao"' : ''}>${n}</b>${t}</button>`).join('')}</div>
      <select class="entra" id="qPav" aria-label="Pavimento"><option value="">Pavimentos</option>${pavs.map(p => `<option value="${esc(p.nome)}"${p.nome === Q.pav ? ' selected' : ''}>${esc(p.nome)}</option>`).join('')}</select><label class="entra busca" style="min-width:160px">${ic('buscar', 'p')}<input type="search" id="qBusca" inputmode="numeric" placeholder="Apartamento" aria-label="Apartamento" value="${esc(Q.busca)}"></label></div>
    ${ed ? '<div id="qLotes">' + lote(pavs) + '</div>' : ''}
    ${l.length ? `<table class="tab q"><thead><tr><th style="width:74px">Apto</th><th>Área</th><th>Material</th><th class="n">m² do projeto</th><th class="n">Perda</th><th class="n">Caixas previstas</th><th class="n">Caixas entregues</th><th>Situação</th></tr></thead><tbody>${l.map(x => linhasApto(x, ed)).join('')}</tbody></table>` : '<div class="vazio"><h2>Nenhum apartamento com este filtro</h2></div>'}
    <p class="fraco">Caixas previstas: m² do projeto dividido pelos m² da peça, mais a perda, em caixas fechadas. Toque no número para ver a conta.${ed ? ' Contorno azul: mudou e ainda não foi salvo.' : ''}</p>
    <button type="button" class="bt" id="qMed" style="justify-self:start">Áreas comuns e medidas por final</button>`;
  T.querySelectorAll('[data-so]').forEach(b => b.onclick = () => { Q.so = b.dataset.so; if (Q.so) Q.pav = ''; quantitativos(); });
  $('qPav').onchange = ev => { Q.pav = ev.target.value; quantitativos(); };
  $('qBusca').oninput = ev => { Q.busca = ev.target.value; const p = ev.target.selectionStart; quantitativos(); $('qBusca').focus(); try { $('qBusca').setSelectionRange(p, p); } catch (e) {} };
  $('qMed').onclick = () => ir('ceramicas', 'medidas');
  T.querySelectorAll('[data-apr]').forEach(b => b.onclick = () => { const e = K.EST.find(x => x.id === b.dataset.apr); if (!e) return; for (const x of unidades()) if (K.finalDe(x.un) === e.final && linhaDe(x.un, e.ambiente) === e) mudar(x.un, e.ambiente, { perda: +b.dataset.v }); APR = APR.filter(a => a.estimativa !== e.id); depois(); aviso('Falta salvar: a perda nova já está na tabela.'); });
  if (ed) ligarLote(pavs);
  ligarLinhas(T);
}
const depois = () => { quantitativos(); botaoSalvar(); };
function botaoSalvar() { Casca.topo({ titulo: 'Almoxarifado', voltar: EU.perfil === 'almoxarifado' ? false : undefined, acoes: acoes() }); }
const op = (l, v) => l.map(([k, t]) => `<option value="${esc(k)}"${String(k) === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('');
const prods = () => K.PROD.map(p => [p.id, p.nome]);
function linhasApto({ pav, un }, ed) {
  const es = K.ambientesDe(un), t = textoMod(un), nl = es.reduce((s, e) => s + 1 + (Q.abertas.has(un + '|' + e.ambiente) ? 1 : 0), 0) || 1, cab = `<td class="ape" rowspan="${nl + (t ? 1 : 0)}">${selo(un)}</td>`;
  const mod = t ? `<tr class="gr">${cab}<td colspan="7" class="modt">Modificado: ${esc(t)}</td></tr>` : '';
  if (!es.length) return mod || `<tr class="gr">${cab}<td colspan="7" class="fraco">Sem área prevista</td></tr>`;
  return mod + es.map((e, i) => { const k = un + '|' + e.ambiente, x = situ(pav, un, e), s = x.s, m = c => Q.mud.has(k) && c ? 'mu' : '', uma = s.partes.length === 1;
    const med = s.partes.map((p, j) => { const o = (e.partes || [])[j] || {}, novo = +o.medida !== +p.medida, nome = `${p.parte}, ${un}, ${e.ambiente}`;
      return `<label class="pt">${uma ? '' : `<span>${esc(p.parte)}${p.tipo === 'linear' ? ' (m)' : ''}</span>`}${ed ? `<input inputmode="decimal" data-med="${esc(k)}" data-i="${j}" class="${m(novo)}" aria-label="Medida: ${esc(nome)}" value="${nBR(p.medida)}">` : nBR(p.medida)}</label>`; }).join('');
    return `<tr class="${i || t ? '' : 'gr'}" data-k="${esc(k)}">${i || t ? '' : cab}<td class="area"><b>${esc(e.ambiente)}</b></td><td class="mate" data-l="Material">${ed ? `<select data-prod="${esc(k)}" class="${m(s.produto !== e.produto)}" aria-label="Material: ${esc(un + ', ' + e.ambiente)}">${op(prods(), s.produto)}</select>` : esc(x.pr.nome)}</td>
      <td class="n" data-l="m² do projeto">${med}</td><td class="n" data-l="Perda">${ed ? `<input class="c ${m(+s.perda !== (+e.perda || 0))}" data-perda="${esc(k)}" inputmode="decimal" aria-label="Perda: ${esc(un + ', ' + e.ambiente)}" value="${nBR(s.perda)}%">` : nBR(s.perda) + '%'}</td>
      <td class="n" data-l="Caixas previstas"><button type="button" class="cxs" data-conta="${esc(k)}" aria-expanded="${Q.abertas.has(k)}" title="Ver a conta">${x.prev}</button></td><td class="n" data-l="Caixas entregues">${nBR(Math.round(x.ent / x.n * 10) / 10)}</td><td class="sitq">${x.mais ? `<b class="atencao">${x.txt}</b>` : `<span class="fraco">${x.txt}</span>`}</td></tr>`
      + (Q.abertas.has(k) ? `<tr class="contas"><td colspan="7">${C.contaTxt(s, x.pr).map(esc).join('<br>')}</td></tr>` : ''); }).join('');
}
function ligarLinhas(T) {
  const chave = k => { const i = k.indexOf('|'); return [k.slice(0, i), k.slice(i + 1)]; };
  // troca só o apartamento mexido: a tabela inteira perderia o lugar do teclado
  const refaz = (un, foco) => { const x = unidades().find(y => y.un === un), t = document.createElement('tbody'); t.innerHTML = linhasApto(x, K.edita()); const velhas = [...T.querySelectorAll('.q tbody tr')], ini = velhas.findIndex(r => r.querySelector('.ape .ap') && r.querySelector('.ape .ap').firstChild.data === un); if (ini < 0) return depois();
    let fim = ini + 1; while (fim < velhas.length && !velhas[fim].querySelector('.ape')) fim++; const antes = velhas[ini]; [...t.children].forEach(r => antes.before(r)); velhas.slice(ini, fim).forEach(r => r.remove()); ligarLinhas(T); botaoSalvar(); if (foco) { const f = T.querySelector(foco); if (f) f.focus(); } };
  const sel = () => { const a = document.activeElement, d = a && a.dataset; if (!d) return ''; for (const c of ['med', 'perda', 'prod', 'conta']) if (d[c]) return `[data-${c}="${CSS.escape(d[c])}"]` + (d.i ? `[data-i="${d.i}"]` : ''); return ''; };
  const troca = (el, f) => { el.onchange = () => { if (f() === false) return; C.aoSoltar(() => refaz(chave(el.dataset.med || el.dataset.perda || el.dataset.prod)[0], sel())); }; if (el.tagName === 'INPUT') el.onfocus = () => el.select(); };
  T.querySelectorAll('[data-med]').forEach(i => troca(i, () => { const [un, amb] = chave(i.dataset.med), v = K.num(i.value); if (v == null || v < 0) { aviso('Falta a medida. Se o cliente fornece, ponha 0.'); return; } mudar(un, amb, { partes: comMedida(espec(un, linhaDe(un, amb)), +i.dataset.i, v) }); }));
  T.querySelectorAll('[data-perda]').forEach(i => troca(i, () => { const [un, amb] = chave(i.dataset.perda), v = num(i.value); if (v == null || v < 0 || v >= 100) { aviso('Falta uma perda entre 0 e 99.'); return; } mudar(un, amb, { perda: v }); }));
  T.querySelectorAll('[data-prod]').forEach(i => troca(i, () => { const [un, amb] = chave(i.dataset.prod); mudar(un, amb, { produto: i.value }); }));
  T.querySelectorAll('[data-conta]').forEach(b => b.onclick = () => { const k = b.dataset.conta; if (Q.abertas.has(k)) Q.abertas.delete(k); else Q.abertas.add(k); refaz(chave(k)[0], `[data-conta="${CSS.escape(k)}"]`); });
}
/* ---------- mudar vários juntos ---------- */
const alvosLote = pavs => { const s = new Set(pavs.slice(Math.min(Q.de, Q.ate), Math.max(Q.de, Q.ate) + 1).map(p => p.nome)); return unidades().filter(x => s.has(x.pav) && (!Q.fin.size || Q.fin.has(K.finalDe(x.un))) && linhaDe(x.un, Q.amb)); };
function lote(pavs) {
  const fins = [...new Set(unidades().map(x => K.finalDe(x.un)).filter(Boolean))].sort(), ambs = [...new Set(unidades().filter(x => !Q.fin.size || Q.fin.has(K.finalDe(x.un))).flatMap(x => K.ambientesDe(x.un).map(e => e.ambiente)))]; if (!ambs.length) return ''; if (!ambs.includes(Q.amb)) Q.amb = ambs[0];
  const al = alvosLote(pavs), partes = [...new Set(al.flatMap(x => (linhaDe(x.un, Q.amb).partes || []).map(p => p.parte)))], campos = [['perda', 'Perda (%)'], ['produto', 'Material'], ...partes.map(p => ['m:' + p, 'Medida: ' + p])]; if (!campos.some(c => c[0] === Q.campo)) Q.campo = 'perda';
  const pv = pavs.map((p, i) => [i, p.nome]);
  return `<div class="lote" id="qLote"><h2>Mudar vários juntos</h2><div class="campo inteiro"><span>Finais${Q.fin.size ? '' : ' (todos)'}</span><div class="esc">${fins.map(f => `<button type="button" data-fin="${f}" aria-pressed="${Q.fin.has(f)}">${f}</button>`).join('')}</div></div>
    <label class="campo"><span>Do</span><select class="entra" id="lDe">${op(pv, Q.de)}</select></label><label class="campo"><span>ao</span><select class="entra" id="lAte">${op(pv, Q.ate)}</select></label><label class="campo"><span>Área</span><select class="entra" id="lAmb">${op(ambs.map(a => [a, a]), Q.amb)}</select></label>
    <label class="campo"><span>Mudar</span><select class="entra" id="lCampo">${op(campos, Q.campo)}</select></label><label class="campo"><span>Para</span>${Q.campo === 'produto' ? `<select class="entra" id="lVal">${op(prods(), Q.valor)}</select>` : `<input class="entra" id="lVal" inputmode="decimal" style="width:110px" value="${esc(Q.valor)}">`}</label><button type="button" class="bt" id="lOk"${al.length ? '' : ' disabled'}>Aplicar em ${al.length}</button></div>`;
}
function ligarLote(pavs) {
  if (!$('qLote')) return; const re = () => { desenho($('qLotes'), lote(pavs)); ligarLote(pavs); };
  $('qLote').querySelectorAll('[data-fin]').forEach(b => b.onclick = () => { const f = b.dataset.fin; if (Q.fin.has(f)) Q.fin.delete(f); else Q.fin.add(f); re(); });
  $('lDe').onchange = ev => { Q.de = +ev.target.value; re(); }; $('lAte').onchange = ev => { Q.ate = +ev.target.value; re(); }; $('lAmb').onchange = ev => { Q.amb = ev.target.value; re(); }; $('lCampo').onchange = ev => { Q.campo = ev.target.value; Q.valor = ''; re(); $('lVal').focus(); }; $('lVal').oninput = ev => { Q.valor = ev.target.value; };
  $('lOk').onclick = () => { const v0 = $('lVal').value, v = Q.campo === 'produto' ? v0 : num(v0); if (Q.campo !== 'produto' && (v == null || v < 0 || (Q.campo === 'perda' && v >= 100))) { aviso('Falta o valor novo.'); $('lVal').focus(); return; }
    const al = alvosLote(pavs), antes = new Map(Q.mud); for (const x of al) { const s = espec(x.un, linhaDe(x.un, Q.amb)); mudar(x.un, Q.amb, Q.campo === 'perda' ? { perda: v } : Q.campo === 'produto' ? { produto: v } : { partes: s.partes.reduce((ps, p, i) => p.parte === Q.campo.slice(2) ? comMedida({ partes: ps }, i, v) : ps, s.partes) }); }
    depois(); Casca.aviso('Mudou em ' + plural(al.length, 'apartamento', 'apartamentos') + '. Falta salvar.', { desfazer: () => { Q.mud = antes; if (ABA === 'ceramicas') desenhar(); } }); };
}
let gravando = false;
async function salvarQuant() {
  if (!Q.mud.size || gravando) return true; gravando = true;
  try {
    const { grava, apaga } = C.aplicarMudancas(K.EST, unidades().map(x => x.un), Q.mud, K.finalDe, uuid);
    // outra pessoa mudou as mesmas linhas depois que esta tela abriu? Então não passa por cima
    const vel = K.EST.filter(e => apaga.includes(e.id) || grava.some(g => g.id === e.id)); const at = vel.length ? await sb.from('cer_estimativas').select('id,atualizado_em').in('id', vel.map(e => e.id)) : { data: [] }; if (at.error) throw at.error;
    if (vel.some(e => { const a = at.data.find(x => x.id === e.id); return !a || a.atualizado_em !== e.atualizado_em; })) { await K.recarregar(); aviso('Não salvei: outra pessoa mudou estas medidas agora. A tela já mostra as novas; confira o contorno azul e salve de novo.'); return false; }
    const limpa = g => { const o = Object.assign({}, g); delete o.atualizado_em; delete o.aprendido; return o; };
    if (grava.length) { const { error } = await sb.from('cer_estimativas').upsert(grava.map(limpa)); if (error) throw error; }
    if (apaga.length) { const { error } = await sb.from('cer_estimativas').delete().in('id', apaga); if (error) throw error; }
    const n = Q.mud.size; Q.mud = new Map(); await K.recarregar(); desenhar(); Casca.aviso(plural(n, 'alteração salva.', 'alterações salvas.')); return true;
  } catch (e) { console.error(e); aviso('Não foi possível salvar: ' + K.erroMsg(e)); return false; } finally { gravando = false; }
}
async function largar() { if (!Q.mud.size) return true; if (await Casca.pergunta({ titulo: 'Salvar os quantitativos?', texto: plural(Q.mud.size, 'mudança ainda não foi salva.', 'mudanças ainda não foram salvas.'), sim: 'Salvar', nao: 'Continuar aqui' })) return salvarQuant(); return false; }
Casca.guardar(largar);
window.addEventListener('beforeunload', ev => { if (Q.mud.size) ev.preventDefault(); });
function incluirArea() {
  const fins = [...new Set(unidades().map(x => K.finalDe(x.un)).filter(Boolean))].sort(), sel = new Set(), id = {}; if (!K.PROD.length) { aviso('Falta cadastrar o produto. Toque em Produtos.'); return; }
  const f = Casca.folha({ titulo: 'Incluir área', html: `<p class="fraco">Quando o piso e a parede usam peças diferentes, inclua um de cada vez: Cozinha, piso e depois Cozinha, parede.</p><label class="campo"><span>Área</span><input class="entra" data-n list="areasL" placeholder="Cozinha, piso"><datalist id="areasL">${['Cozinha, piso', 'Cozinha, parede', 'Banheiro, piso', 'Banheiro, parede', 'Sacada, piso', 'Lavanderia, piso', 'Lavanderia, parede'].map(x => `<option value="${x}">`).join('')}</datalist></label>
    <div class="campo"><span>Finais que têm esta área</span><div class="esc">${fins.map(x => `<button type="button" data-f="${x}" aria-pressed="false">${x}</button>`).join('')}</div></div><label class="campo"><span>Material</span><select class="entra" data-p>${op(prods())}</select></label><div class="g2"><label class="campo"><span>m² do projeto</span><input class="entra" data-m inputmode="decimal"></label><label class="campo"><span>Perda (%)</span><input class="entra" data-v inputmode="decimal" value="10"></label></div><div class="pes"><button type="button" class="bt principal" data-ok>Incluir</button></div>` });
  f.el.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { const x = b.dataset.f; if (sel.has(x)) sel.delete(x); else sel.add(x); b.setAttribute('aria-pressed', sel.has(x)); });
  f.el.querySelector('[data-ok]').onclick = async ev => { const v = s => f.el.querySelector(s).value.trim(), nome = v('[data-n]'), m = K.num(v('[data-m]')), pd = num(v('[data-v]')); if (!nome || !sel.size || !(m > 0) || pd == null || pd < 0 || pd >= 100) return aviso('Falta preencher a área, os finais, os m² e a perda.');
    const ja = [...sel].filter(x => K.EST.some(e => e.local === 'apto' && e.final === x && e.ambiente.toLowerCase() === nome.toLowerCase())); if (ja.length) return aviso('Este nome de área já existe no final ' + ja.join(', ') + '.');
    ev.target.disabled = true; let o = K.EST.reduce((a, e) => Math.max(a, e.ordem || 0), 0);
    const { error } = await sb.from('cer_estimativas').upsert([...sel].map(x => ({ id: id[x] || (id[x] = uuid()), obra: OBRA, grupo: nome.split(',')[0].trim(), local: 'apto', final: x, ambiente: nome, qtd: unidades().filter(u => K.finalDe(u.un) === x).length, perda: pd, produto: f.el.querySelector('[data-p]').value, partes: [{ parte: /parede/i.test(nome) ? 'Parede' : 'Piso', tipo: 'area', medida: m }], ordem: ++o }))); ev.target.disabled = false;
    if (error) return aviso('Não foi possível: ' + K.erroMsg(error)); f.fechar(true); await K.recarregar(); desenhar(); Casca.aviso(nome + ' incluída nos finais ' + [...sel].sort().join(', ') + '.'); };
}
function medidas() { K.renderEstimativa(); $('tabBody').insertAdjacentHTML('afterbegin', `<button type="button" class="bt" id="qVolta" style="justify-self:start">${ic('voltar', 'p')}Ver por apartamento</button>`); $('qVolta').onclick = () => ir('ceramicas', 'quantitativos'); }
function exportarQuant() {
  const l = [['Apartamento', 'Pavimento', 'Área', 'Material', 'Parte', 'Medida do projeto', 'Unidade', 'Perda %', 'Caixas previstas', 'Caixas entregues', 'Situação', 'Modificação']];
  for (const { pav, un } of unidades()) for (const e of K.ambientesDe(un)) { const x = situ(pav, un, e); (x.s.partes.length ? x.s.partes : [{ parte: '', medida: 0 }]).forEach((p, i) => l.push([un, pav, e.ambiente, x.pr.nome, p.parte, +p.medida || 0, p.tipo === 'linear' ? 'm' : 'm²', x.s.perda, i ? null : x.prev, i ? null : Math.round(x.ent / x.n * 100) / 100, i ? '' : x.txt, i ? '' : textoMod(un)])); }
  // soma por material: o que a obra precisa comprar
  const r = new Map(); for (const e of K.EST) { const p = K.prodDe(e.produto), y = r.get(p.id) || { p, pc: 0 }; y.pc += K.totalEst(e) * (+e.qtd || 0); r.set(p.id, y); }
  planilha('Quantitativos de cerâmica ' + EU.obra.nome, [{ nome: 'Por apartamento', larg: [12, 16, 22, 34, 12, 16, 8, 8, 14, 14, 20, 50], linhas: l }, { nome: 'Por material', larg: [36, 10, 10, 10, 10], linhas: [['Material', 'Peças', 'm²', 'Caixas', 'Pallets'], ...[...r.values()].filter(y => y.p.id).map(y => { const cx = Math.ceil(y.pc / C.pcx(y.p)); return [y.p.nome, y.pc, Math.round(y.pc * C.m2Peca(y.p) * 100) / 100, cx, Math.round(cx / (+y.p.cx_pallet || 40) * 10) / 10]; })] }]);
}

/* =======================  RELATÓRIOS  ======================= */
const R = { per: '30', de: '', ate: '', cat: null };
const somaDias = n => { const d = new Date(); d.setDate(d.getDate() + n); return dia(d); };
const periodo = () => R.per === 'mes' ? [dia().slice(0, 8) + '01', dia()] : R.per === 'datas' ? [R.de || dia(), R.ate || dia()].sort() : [somaDias(1 - +R.per), dia()];
const dadosRel = () => { const [de, ate] = periodo(); return Object.assign(C.relatorio({ MAT: A ? A.MAT : [], MOV: A ? A.MOV : [], empresaDe: A ? m => A.empresaRel({ empresa: m.empresa, funcionario: m.funcionario, pessoa: m.pessoa, nome: m.pessoa_nome }) : () => '', PROD: K ? K.PROD : [], PAL: K ? K.PAL : [], CMOV: K ? K.MOV : [], empresaCer: m => A ? A.empresaRel({ funcionario: m.funcionario, nome: m.funcionario_nome }) : '' }, de, ate, R.cat), { de, ate }); };
// saco não se soma com parafuso: a quantidade só aparece quando a unidade é a mesma
const somaUn = (l, q) => { const us = [...new Set(l.map(x => x.un))]; return us.length === 1 ? nBR(Math.round(l.reduce((s, x) => s + q(x), 0) * 1000) / 1000) + ' ' + us[0] : ''; };
const tituloRel = r => { const l = r.itens.filter(x => x.liquido > 0), t = somaUn(l, x => x.liquido);
  return (!l.length ? 'Não saiu material' : l.length === 1 ? 'Saiu 1 material' : 'Saíram ' + l.length + ' materiais') + (R.cat ? ' de ' + (R.cat === R.cat.toUpperCase() ? R.cat : R.cat.toLowerCase()) : '') + (r.de === r.ate ? ' em ' + ddmm(r.de) : ' de ' + ddmm(r.de) + ' a ' + ddmm(r.ate)) + (t ? ': ' + t : ''); };
const levou = e => { const l = e.itens.filter(x => x.retirou || x.devolveu); return somaUn(l, x => x.retirou - x.devolveu) || plural(l.length, 'material', 'materiais'); };
const cats = () => [...new Set([...(A ? A.MAT.map(m => m.categoria || C.SEM_CAT) : []), ...(K && K.PAL.length ? [C.CERAMICA] : [])])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
function relatorios() {
  const cs = cats(); if (R.cat === null || (R.cat && !cs.includes(R.cat))) R.cat = '';
  const r = dadosRel(), max = Math.max(1, ...r.itens.map(x => x.liquido)), T = $('tabBody');
  desenho(T, `<div class="ft2" style="padding-top:0"><b>Período</b><div class="esc">${[['7', '7 dias'], ['30', '30 dias'], ['mes', 'Este mês'], ['datas', 'Escolher datas']].map(([k, t]) => `<button type="button" data-per="${k}" aria-pressed="${R.per === k}">${t}</button>`).join('')}</div>
    <b>Categoria</b><div class="esc">${[['', 'Todas'], ...cs.map(c => [c, c])].map(([k, t]) => `<button type="button" data-cat="${esc(k)}" aria-pressed="${R.cat === k}">${esc(t)}</button>`).join('')}</div></div>
    ${R.per === 'datas' ? `<div class="datas"><label class="campo"><span>De</span><input class="entra" type="date" id="rDe" value="${r.de}" max="${dia()}"></label><label class="campo"><span>até</span><input class="entra" type="date" id="rAte" value="${r.ate}" max="${dia()}"></label></div>` : ''}
    <p class="titulao" role="status">${esc(tituloRel(r))}</p>
    ${r.itens.length ? `<div class="colunas rel-c"><div><table class="tab rel"><thead><tr><th>Item</th><th>Saiu</th><th class="n">Entrou</th><th class="n">Em estoque</th><th></th></tr></thead><tbody>${r.itens.map(x => `<tr><td><b>${esc(x.nome)}</b> <span class="fraco">${esc(x.un)}</span></td><td><div class="bar"><b>${nBR(x.liquido)}</b><i style="width:${Math.max(0, x.liquido) / max * 100}%"></i></div></td><td class="n">${nBR(x.entrou)}</td><td class="n">${nBR(x.estoque)}</td><td>${x.estoque <= 0 && x.liquido > 0 ? '<b class="pare">Acabou</b>' : x.acaba != null ? `<b class="pare">Acaba em ${plural(x.acaba, 'dia', 'dias')}</b>` : ''}${x.perda ? `<span class="fraco"> Perda ${nBR(x.perda)}</span>` : ''}</td></tr>`).join('')}</tbody></table></div>
      <aside class="secao" style="margin-top:0"><header><h2>Quem retirou</h2></header>${r.empresas.length ? `<table class="tab">${r.empresas.map(e => `<tr><td>${esc(e.nome)}</td><td class="n"><b>${esc(levou(e))}</b></td></tr>`).join('')}</table>` : '<p class="fraco" style="padding:12px 0">Ninguém neste período.</p>'}<p class="fraco" style="margin-top:14px">A planilha sai com três abas: por item, por empresa e cada retirada.</p></aside></div>` : '<div class="vazio"><h2>Nada neste período</h2><p>Escolha outro período ou outra categoria.</p></div>'}`);
  T.querySelectorAll('[data-per]').forEach(b => b.onclick = () => { if (b.dataset.per === 'datas') [R.de, R.ate] = periodo(); R.per = b.dataset.per; relatorios(); });
  T.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { R.cat = b.dataset.cat; relatorios(); });
  if ($('rDe')) $('rDe').onchange = ev => { if (ev.target.value) R.de = ev.target.value; relatorios(); }; if ($('rAte')) $('rAte').onchange = ev => { if (ev.target.value) R.ate = ev.target.value; relatorios(); };
}
function exportarRel() { const r = dadosRel(); return planilha('Almoxarifado ' + EU.obra.nome + ' ' + (R.cat || 'tudo') + ' ' + r.de + ' a ' + r.ate, C.abas(r, e => (A || K).nomeDe(e))); }
function imprimirRel() { const r = dadosRel(), l = r.itens.filter(x => x.entrou || x.saiu || x.devolvido || x.perda || x.ajuste), parados = r.itens.length - l.length; return Casca.imprimir(`<h1>${esc(EU.obra.nome)}</h1><p class="titulao">${esc(tituloRel(r))}</p>${l.length ? `<table class="tab"><thead><tr><th>Item</th><th class="n">Saiu</th><th class="n">Entrou</th><th class="n">Perda</th><th class="n">Em estoque</th></tr></thead><tbody>${l.map(x => `<tr><td>${esc(x.nome)}, ${esc(x.un)}</td><td class="n"><b>${nBR(x.liquido)}</b></td><td class="n">${nBR(x.entrou)}</td><td class="n">${x.perda ? nBR(x.perda) : ''}</td><td class="n">${nBR(x.estoque)}</td></tr>`).join('')}</tbody></table>` : ''}${parados ? `<p style="margin-top:3mm">${plural(parados, 'material', 'materiais')} sem movimento.</p>` : ''}
  ${r.empresas.length ? `<h2 style="margin-top:8mm">Quem retirou</h2><table class="tab"><tbody>${r.empresas.map(e => `<tr><td>${esc(e.nome)}</td><td class="n"><b>${esc(levou(e))}</b></td></tr>`).join('')}</tbody></table>` : ''}`, { folha: 'A4', nome: 'Almoxarifado ' + r.de + ' a ' + r.ate }); }

window.TUTORIAL = [
  { alvo: '.abas', titulo: 'Tudo do almoxarifado aqui', texto: 'Balcão para entregar, Estoque para conferir, Cerâmicas e Relatórios.' },
  { alvo: '#pQuem', titulo: 'Escolha quem vai levar', texto: 'Quem retirou há pouco já aparece. Quem não está na lista entra com nome e empresa.' },
  { alvo: '#bLer', titulo: 'Leia os códigos', texto: 'A câmera volta sozinha depois de cada leitura. Leia todos os itens e feche. Pallet de cerâmica também vale.' },
  { alvo: '.direita', titulo: 'Entregas de hoje', texto: 'Errou? Desfaça por aqui e o saldo volta como estava.' }
];
})();
