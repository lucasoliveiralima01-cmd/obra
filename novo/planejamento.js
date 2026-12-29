/* =====================================================================
   Planejamento na versão nova.
   As telas do médio prazo, das frentes, a leitura do PDF e a gravação são do motor da raiz (planejamento-motor.js = M);
   a conta da semana é de plan-semana.js (S). Aqui ficam as telas novas:
   - Hoje: os serviços do PCP deste dia, para marcar no celular até 13h15.
   - Semana: o PCP por equipe, com o que já andou, e as folhas para imprimir.
   - Reunião de sexta: fechar a semana, montar a próxima, passar para o sistema da empresa e conferir o PDF que voltou.
   - PCP e médio prazo: o que já foi feito e continua atrasado no médio prazo.
   O PCP oficial é o do sistema da empresa: daqui sai a lista para digitar lá, e o PDF dele volta para cá.
   ===================================================================== */
(function () {
'use strict';
const { $, esc, aviso, abasHtml, irPara } = Material, S = PlanoSemana, PP = PlanoPDF, ic = Casca.icone;
const uuid = () => crypto.randomUUID ? crypto.randomUUID() : ([1e7] + -1e3 + -4e3 + -8e3 + -1e11).replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
const plural = (n, um, varios) => n + ' ' + (n === 1 ? um : varios), DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'], DIAG = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
const data = s => new Date(s + 'T12:00:00'), mes = s => data(s).toLocaleDateString('pt-BR', { month: 'long' }), kDe = s => (data(s).getDay() + 6) % 7;
const maiusc = t => t.charAt(0).toUpperCase() + t.slice(1), hora = s => { const d = new Date(s); return d.getHours() + 'h' + String(d.getMinutes()).padStart(2, '0'); };
const juntar = l => { l = [...new Set(l)]; return l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1] : l[0] || ''; };
const semanaTxt = si => { const sf = S.somaDias(si, 4); return +si.slice(8) + (mes(si) === mes(sf) ? '' : ' de ' + mes(si)) + ' a ' + +sf.slice(8) + ' de ' + mes(sf); };

let M = null, EU = null, sb = null, OBRA = '', MARCAS = [], LISTA = [], COPIA = '', FALHOU = '', pronto = false, pendente = false, tabMotor = '';
const q0 = new URLSearchParams(location.search), DO_MOTOR = { semana: ['semana', 'dias'], quadro: ['semana', 'quadro'], mp: ['mp', 'atividades'], frentes: ['frentes', ''], revisar: ['mp', 'revisar'], hist: ['mp', 'historico'] };
let [ABA, VER] = !q0.get('ver') && q0.get('aba') !== 'semana' && DO_MOTOR[q0.get('aba')] || [q0.get('aba') || 'hoje', q0.get('ver') || ''];   // os links da clássica também servem
let DIA = null, SI = null, SR = null, EQ = q0.get('eq') || '';
const enge = () => M.edita(), marca = () => M.edita() || EU.perfil === 'producao';

/* ---------------- ligação com o motor ---------------- */
let chegou; const espera = new Promise(ok => { chegou = ok; });
window.PLAN_NOVA = { aviso: (t, ms, acao) => acao ? Casca.aviso(Material.limpo(String(t)), { desfazer: acao[1] }) : aviso(t, ms), perguntar: Material.perguntar, render: () => render(), carregou: () => { COPIA = ''; return extras(); }, copia: lerCopia, pronta: m => { M = m; chegou(m); return Casca.pronta; } };
Promise.all([espera, Casca.pronta]).then(async ([m, c]) => { if (!c || !m) return; EU = c; sb = c.sb; OBRA = c.obra.id;
  DIA = M.hoje(); SI = S.segunda(DIA); SR = S.somaDias(SI, 7); tabMotor = M.TAB;
  await extras(); pronto = true; desenhar(); sincronizar();
  // sem sinal fraco não chega o aviso de "voltou": enquanto houver o que enviar, tenta de novo
  addEventListener('online', voltou); addEventListener('offline', () => render()); document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); }); setInterval(sincronizar, 20000);
  for (const t of ['plan_dia', 'plan_lista']) try { sb.channel('novo-' + t + '-' + OBRA).on('postgres_changes', { event: '*', schema: 'public', table: t, filter: 'obra=eq.' + OBRA }, () => { clearTimeout(extras.t); extras.t = setTimeout(() => AppObra.quandoVisivel(async () => { await extras(); render(); }), 600); }).subscribe(); } catch (e) {}
}).catch(e => { console.error(e); $('main').innerHTML = `<div class="vazio"><h2>Não foi possível abrir o planejamento</h2><p>${esc(e.message || e)}</p><button class="bt principal" type="button" onclick="location.reload()">Tentar de novo</button></div>`; });
// as marcas do dia e a lista da reunião das últimas semanas (o motor chama de novo sempre que recarrega)
async function extras() { if (!sb) return; const de = S.somaDias(S.segunda(M.hoje()), -63), ler = t => EU.nv.todas(() => sb.from(t).select('*').eq('obra', OBRA).gte('semana', de).order('semana').order('id'));
  const [a, b] = COPIA && !navigator.onLine ? [{ error: Error('fetch') }, { error: Error('fetch') }] : await Promise.all([ler('plan_dia'), ler('plan_lista')]), e = a.error || b.error;
  FALHOU = e && !(COPIA && semRede(e)) ? M.erroMsg(e) : ''; if (!a.error) MARCAS = a.data; if (!b.error) LISTA = b.data;
  if (!e && !COPIA) guardarCopia(); }

/* ---------------- sem sinal: a última lista e as marcas que faltam enviar ---------------- */
const semRede = e => !navigator.onLine || /fetch|network|load failed|demorou/i.test(String((e && e.message) || e));
const comPrazo = (pr, ms) => Promise.race([pr, new Promise((_, no) => setTimeout(() => no(Error('demorou demais')), ms))]);
// a última lista desta pessoa nesta obra fica junto das cópias de arquivos (nuvem.js apaga ao sair)
const lugarCopia = (nv, obra) => location.origin + '/__planejamento/' + encodeURIComponent(nv.usuario.email.toLowerCase() + '/' + obra);
async function guardarCopia() { try { const d = JSON.stringify({ em: new Date().toISOString(), motor: M.copia, MARCAS, LISTA }); await (await caches.open('obra-arquivos')).put(lugarCopia(EU.nv, OBRA), new Response(d)); } catch (e) { console.warn('cópia', e); } }
async function lerCopia(nv) { try { const r = await (await caches.open('obra-arquivos')).match(lugarCopia(nv, nv.obraId)); if (!r) return null; const c = await r.json(); COPIA = c.em; MARCAS = c.MARCAS; LISTA = c.LISTA; return c.motor; } catch (e) { console.warn('cópia', e); return null; } }
async function voltou() { await sincronizar(); await M.recarregar(); }

// A fila guarda uma marca por serviço e dia, com a obra e a pessoa. É a última que vale, então mandar duas vezes não repete nada.
const FILA = 'plan-fila', eu = () => EU.nv.usuario.email.toLowerCase(), chaveFila = (c, dia) => [eu(), OBRA, c, dia].join('|');
const lerFila = () => { try { return JSON.parse(localStorage.getItem(FILA)) || {}; } catch (e) { return {}; } };
const gravarFila = f => { try { localStorage.setItem(FILA, JSON.stringify(f)); return true; } catch (e) { return false; } };
const minhaFila = () => Object.values(lerFila()).filter(o => o.por === eu() && o.obra === OBRA);
// o que veio do banco com o que ainda está neste aparelho por cima
function marcas() { const f = minhaFila(); if (!f.length) return MARCAS;
  const m = new Map(MARCAS.map(x => [x.chave + '|' + x.dia, x]));
  for (const o of f) { const k = o.row.chave + '|' + o.row.dia, ja = m.get(k), igual = ja && ja.estado === o.row.estado && (ja.motivo || '') === (o.row.motivo || ''); if (o.apagar) m.delete(k); else m.set(k, Object.assign({}, ja, o.row, { confirmado: o.row.estado === 'terminou' && (enge() || !!(igual && ja.confirmado)), por: igual ? ja.por : o.por, em: igual ? ja.em : o.em })); }
  return [...m.values()]; }
let envio = null;   // um envio por vez; quem marca durante um envio espera o mesmo
const sincronizar = () => envio = envio || enviar().finally(() => { envio = null; });
async function enviar() {
  if (!navigator.onLine || !minhaFila().some(o => !o.erro)) return; let mudou = false;
  const tudo = async () => { const { data } = await comPrazo(sb.auth.getSession(), 15000); if (!data.session || data.session.user.email.toLowerCase() !== eu()) return;   // outra pessoa entrou por outra aba
    for (const feito = new Set(); ;) { const o = minhaFila().find(x => !x.erro && !feito.has(x.k + x.seq)); if (!o) break; feito.add(o.k + o.seq); let erro = '';
      try { const r = await comPrazo(o.apagar ? enviarApagar(o) : enviarMarca(o), 20000); MARCAS = MARCAS.filter(m => !(m.chave === o.row.chave && m.dia === o.row.dia)).concat(r || []); mudou = true; }
      catch (e) { if (semRede(e)) { const f = lerFila(); if (f[o.k]) { f[o.k].tentou = true; gravarFila(f); } break; } erro = M.erroMsg(e); mudou = true; }
      const f = lerFila(); if (f[o.k] && f[o.k].seq === o.seq) { if (erro) f[o.k].erro = erro; else delete f[o.k]; gravarFila(f); } } };   // marcada de novo durante o envio: a mais nova continua na fila
  try { if (navigator.locks) await navigator.locks.request('plan-envio', { ifAvailable: true }, l => l && tudo()); else await tudo(); } catch (e) { console.warn('envio', e); }
  if (mudou && COPIA === '') guardarCopia(); render();
}
const linhaNoBanco = async o => { const { data, error } = await sb.from('plan_dia').select('*').eq('obra', o.obra).eq('chave', o.row.chave).eq('dia', o.row.dia).maybeSingle(); if (error) throw error; return data; };
async function enviarMarca(o) {
  // ficou esperando: se outra pessoa marcou diferente depois, quem decide é quem está olhando
  if (o.tentou && !o.forcar) { const at = await linhaNoBanco(o); if (at && at.por !== o.por && Date.parse(at.em) > Date.parse(o.em) && (at.estado !== o.row.estado || (at.motivo || '') !== (o.row.motivo || ''))) throw Error(M.nomeDe(at.por) + ' marcou "' + DITO[at.estado] + '" depois de você.'); }
  const { data, error } = await sb.from('plan_dia').upsert(Object.assign({ em: o.em }, o.row), { onConflict: 'obra,semana,chave,dia' }).select(); if (error) throw error;
  return data[0] || await linhaNoBanco(o);
}
async function enviarApagar(o) {
  const { data, error } = await sb.from('plan_dia').delete().eq('obra', o.obra).eq('chave', o.row.chave).eq('dia', o.row.dia).select('id'); if (error) throw error;
  if (!data.length && await linhaNoBanco(o)) throw Error('Não dá mais para desfazer. Peça à Engenharia.'); return null;
}

/* ---------------- abas ---------------- */
const abas = () => [['hoje', 'Hoje'], ['semana', 'Semana'], ...(marca() ? [['reuniao', 'Reunião de sexta']] : []), ['mp', 'Médio prazo'], ['frentes', 'Frentes']];
const erros = () => M.avisosAtuais().filter(x => x.nivel !== 'ajuste').length;
const subs = () => ({ semana: [['equipes', 'Por equipe'], ['dias', 'Dia a dia'], ['quadro', 'Quadro']], reuniao: enge() ? [['fechar', '1. Fechar a semana'], ['lista', '2. Semana que vem'], ['passar', '3. Passar para o sistema'], ['conferir', '4. Conferir o PDF']] : [['lista', 'Semana que vem']],
  mp: [['atividades', 'Atividades'], ['cruzar', 'Comparar com o PCP'], ['revisar', 'Revisar', erros()], ['historico', 'PDFs importados']] })[ABA] || [];
function ir(aba, ver) { ABA = aba; VER = ver || ''; desenhar(); window.scrollTo(0, 0); }
function render() { if (!pronto) return;
  if (M.TAB !== tabMotor) { tabMotor = M.TAB;   // acabou de importar um PDF: abre onde ele interessa
    if (tabMotor === 'semana') { SI = M.SEM; if (SI > M.hoje() && LISTA.some(x => x.semana === SI)) { SR = SI; ABA = 'reuniao'; VER = 'conferir'; } else { ABA = 'semana'; VER = 'equipes'; } } else [ABA, VER] = DO_MOTOR[tabMotor] || [ABA, VER]; }
  const f = document.activeElement; if (f && $('main').contains(f) && /^(INPUT|SELECT|TEXTAREA)$/.test(f.tagName) && f.type !== 'checkbox') { pendente = true; return; } desenhar(); }
$('pagina').addEventListener('focusout', () => setTimeout(() => { if (pendente) { pendente = false; render(); } }, 150));
function desenhar() {
  const as = abas(); if (!as.some(x => x[0] === ABA)) ABA = 'hoje'; const s = subs(); if (!s.some(x => x[0] === VER)) VER = s.length ? s[0][0] : '';
  irPara({ aba: ABA, ver: VER, eq: ABA === 'hoje' ? EQ : '' });
  Casca.topo(Object.assign(ABA === 'hoje' ? { titulo: 'Serviços do dia', sub: maiusc(DIAG[kDe(DIA)]) + (kDe(DIA) < 5 ? '-feira' : '') + ', ' + +DIA.slice(8) + ' de ' + mes(DIA) } : { titulo: 'Planejamento', sub: M.ultimaMP() ? 'Médio prazo da reunião de ' + M.fmtD(M.ultimaMP().referencia) : '' }, { acoes: acoes() }));
  $('main').innerHTML = abasHtml(as, ABA, 'Partes do planejamento')
    + (s.length > 1 ? `<div class="conta sub" role="group" aria-label="Ver">${s.map(([k, t, n]) => `<button type="button" data-ver="${k}" aria-pressed="${VER === k}">${t}${n ? `<b class="num">${n}</b>` : ''}</button>`).join('')}</div>` : '')
    + (FALHOU ? `<div class="aviso pare-f" style="margin-top:16px">${ic('alerta')}<div class="corpo"><b>Não deu para ler as marcas dos serviços.</b> ${esc(FALHOU)}</div></div>` : '')
    + (M.AVISO_LEITURA.length ? `<div class="aviso pare-f" style="margin-top:16px">${ic('alerta')}<div class="corpo"><b>Não deu para ler ${esc(juntar(M.AVISO_LEITURA))}.</b> Recarregue antes de liberar qualquer frente.</div></div>` : '') + '<div id="tabBody" class="plano"></div>';
  $('main').querySelectorAll('[data-aba]').forEach(b => b.onclick = ev => { if (ev.ctrlKey || ev.metaKey) return; ev.preventDefault(); ir(b.dataset.aba); });
  $('main').querySelectorAll('.sub [data-ver]').forEach(b => b.onclick = () => ir(ABA, b.dataset.ver));
  for (const q of ['.sub [aria-pressed=true]', '.abas [aria-current]']) { const m = $('main').querySelector(q); if (m && m.parentNode.scrollWidth > m.parentNode.clientWidth) m.parentNode.scrollLeft = m.offsetLeft - 16; }
  if (!M.VERS.length && ABA !== 'frentes') return vazio('Nenhum planejamento importado', enge() ? 'Importe o PDF do médio prazo e o do PCP da semana. O site lê as atividades e as datas, mostra os erros e liga tudo às frentes e às modificações.' : 'Quando a Engenharia importar o planejamento, ele aparece aqui.', enge());
  ({ hoje, semana: () => ({ equipes, dias: M.renderSemana, quadro: M.renderQuadro })[VER](), reuniao: () => ({ fechar, lista, passar, conferir })[VER](), frentes: M.renderFrentes,
    mp: () => ({ atividades: M.renderMP, cruzar, revisar: M.renderRevisar, historico: M.renderHist })[VER]() })[ABA]();
}
function vazio(t, p, importar) { $('tabBody').innerHTML = `<div class="vazio"><h2>${esc(t)}</h2><p>${esc(p)}</p>${importar ? `<button class="bt principal" type="button" id="vImp">${ic('enviar', 'p')}Importar PDF</button>` : ''}</div>`; if ($('vImp')) $('vImp').onclick = importa; }
const importa = () => $('arqPdf').click();
function acoes() {
  const imp = { texto: 'Importar PDF', icone: 'enviar', onclick: importa }, l = [];
  if (ABA === 'semana' && VER === 'equipes' && itensDa(SI).length) l.push({ texto: 'Folha da semana', icone: 'imprimir', principal: true, onclick: () => folhaSemana(SI) }, { texto: 'Folha por empreiteiro', icone: 'imprimir', onclick: () => escolherEmpresas(SI) });
  if (enge() && !['hoje', 'frentes'].includes(ABA)) l.push(imp);
  if (ABA === 'mp' && VER !== 'historico' && enge()) l.push({ texto: 'Ligar serviços e locais', icone: 'editar', onclick: () => M.ATV.length ? M.ligacoes() : aviso('Importe um médio prazo primeiro.') });
  if (ABA === 'mp' && VER === 'historico' && enge()) l.push({ texto: 'Desfazer a última importação', icone: 'desfazer', onclick: () => M.desfazerImportacao() }, { texto: 'Zerar o planejamento', icone: 'excluir', perigo: true, onclick: () => M.zerar() });
  return l;
}

/* ---------------- o serviço do PCP: pavimento, modificados e bloqueados ---------------- */
const itensDa = si => M.PCP.filter(i => i.v && S.segunda(i.v.referencia) === si), marcasDa = si => marcas().filter(m => m.semana === si);
// nome da equipe como se escreve; a chave e o que vai para o sistema da empresa continuam como no PCP
const eqTxt = e => e.split(' ').map(w => w !== w.toUpperCase() || !/[AEIOUÀ-Ý]/.test(w) || w.length < 3 ? /^(DE|DO|DA|E)$/.test(w) ? w.toLowerCase() : w : w.charAt(0) + w.slice(1).toLowerCase()).join(' ');
const curto = p => p.replace(/\s*(º|°)?\s*pavimento\s*/i, (x, o) => o ? 'º' : ' ').trim(), nPav = p => { const n = /\d+/.exec(p); return n ? +n[0] : 99; };
const semPav = i => S.semMais(i.texto).replace(/[\s,-]+(?:[ND]?[OA]\s+)?\d{1,2}\s*[º°]?\s*(?:PAVIMENTO|PAV\.?)\s*$/i, '').replace(/^\d{1,2}\s*[º°]?\s*(?:PAVIMENTO|PAV\.?)\s*[-–:]\s*/i, '') || i.texto;
const palavras = t => PP.norm(t).replace(/[^A-Z0-9 ]/g, ' ').split(' ').filter(w => w.length > 2 && !/^(DAS|DOS|COM|NAS|NOS|AOS|POR)$/.test(w)).map(w => w.replace(/S$/, ''));
// item sem atividade ligada: vale a atividade cujo nome está inteiro no texto ("CERÂMICA DOS BANHEIROS" tem "CERÂMICA"), a mais comprida;
// senão a única que contém o texto ("FITAMENTO" em "DRYWALL FITAMENTO"); senão o serviço da obra que aparece inteiro no texto
function servicoDoTexto(i) { const w = palavras(semPav(i)), at = M.ATV.filter(a => a.servico).map(a => [palavras(a.atividade), a.servico]).filter(x => x[0].length);
  const dentro = at.filter(x => x[0].every(y => w.includes(y))).sort((a, b) => b[0].length - a[0].length)[0]; if (dentro) return dentro[1];
  const contem = [...new Set(at.filter(x => w.length && w.every(y => x[0].includes(y))).map(x => x[1]))]; if (contem.length === 1) return contem[0];
  return M.servicos.filter(s => { const q = palavras(s); return q.length && q.every(x => w.includes(x)); }).sort((x, y) => y.length - x.length)[0] || ''; }
// a ligação sugerida só vale para concluir ou bloquear quando o nome da atividade está inteiro no texto do PCP; a escolhida à mão vale sempre
function ligada(i, atrasadas) { const l = M.ligacaoPCP(i, atrasadas); if (!l || !l.auto) return l ? l.a : null; const w = palavras(S.semMais(i.texto)); return palavras(l.a.atividade).every(x => w.includes(x)) ? l.a : null; }
// o mesmo cálculo da tela de Frentes: quem não pode entrar (pendência que trava, falta "Estou ciente", em aprovação) e quem é modificado
function trecho(i, atividade) {
  const l = atividade || ligada(i), sv = l ? l.servico : servicoDoTexto(i), txt = PP.pavimentosNoTexto(i.texto, M.PAVS), pavs = txt.length ? txt : (l && l.pavimentos) || [], mods = [], bloq = [], juntos = new Map();
  if (sv) for (const p of pavs) { const e = M.estadoFrente(sv, p), vistos = new Set();
    for (const x of [...e.pend, ...e.cien, ...e.apr, ...e.fora]) { const t = x.tipo === 'pendencia' ? 'Pendência ' + x.numero + (x.titulo ? ': ' + x.titulo : '') : x.tipo === 'aprovacao' ? 'Modificação ainda em aprovação' : 'O projeto mudou. Esperar a Engenharia explicar', k = (x.unidade || '') + p;
      if (juntos.has(k + t)) continue; juntos.set(k + t, 1); vistos.add(x.unidade); bloq.push({ pav: p, unidade: x.unidade || '', texto: t.replace(/\.$/, '') + '.' }); }
    for (const m of e.ps) if (!vistos.has(m.unidade)) mods.push({ pav: p, unidade: m.unidade, texto: ((m.itens || []).find(y => y.servico === sv) || {}).instrucao || m.titulo || '' }); }
  // serviço que o site não reconheceu: mostra todo apartamento modificado do andar, porque não dá para saber se muda algo ali
  if (!sv) for (const p of pavs) for (const m of M.PERS) if (m.pavimento === p && m.unidade && !mods.some(x => x.unidade === m.unidade) && !['arquivada', 'cancelada', 'original', 'rejeitada'].includes(m.status)) mods.push({ pav: p, unidade: m.unidade, texto: 'Conferir no celular antes de começar' });
  return { pavs, sv, mods, bloq };
}
// "ESTRUTURA DRYWALL 9º PAVIMENTO": o pavimento já aparece grande ao lado
const nomeServ = (i, pavs) => S.frase(pavs.length === 1 ? semPav(i) : pavs.length ? S.semMais(i.texto).replace(/[\s,-]+\d{1,2}\s*[º°]?(?:\s*(?:AO?|À|E|,|-)\s*\d{1,2}\s*[º°]?)+\s*(?:PAVIMENTOS?|PAV\.?)?\s*$/i, '') || i.texto : S.semMais(i.texto));
const andares = ps => S.faixa(ps.map(curto)), rotPav = ps => ps.length > 1 ? `<span class="fx">${esc(andares(ps))}</span>` : esc(andares(ps));
const cabeca = (i, t, extra) => `<div class="cab"><b class="p">${rotPav(t.pavs) || ic('obra')}</b><div><b class="t">${esc(nomeServ(i, t.pavs))}</b><span class="fraco">${esc(eqTxt(S.equipeDe(i)))}${extra ? ', ' + esc(extra) : ''}</span></div></div>`;
const recados = t => [...t.bloq.map(b => `<p class="md"><b class="nao">${esc(b.unidade || curto(b.pav))}</b> <b>Não entrar.</b> ${esc(b.texto)}</p>`), ...t.mods.map(m => `<p class="md"><span class="modif">${esc(m.unidade)}</span> Modificado: ${esc(m.texto.charAt(0).toLowerCase() + m.texto.slice(1))}</p>`)].join('');
const ate = (i, dia) => { const u = Math.max(-1, ...(i.dias || [])), k = kDe(dia); return PP.diasAMais(i.texto) ? 'continua na outra semana' : u < 0 ? '' : u < k ? 'era até ' + DIAG[u] : u === k ? 'termina hoje' : 'até ' + DIAG[u]; };

/* =======================  HOJE  ======================= */
let SEQ = Date.now();
// guarda no aparelho, mostra na hora e envia; devolve { antes, agora, fila: ainda não foi }, ou false se foi recusada
async function guardarMarca(i, dia, mud) {
  if (sessionStorage.getItem('obra-ver-como')) { aviso('Vendo como outra pessoa: nada é gravado.'); return false; }
  const c = S.chave(i), k = chaveFila(c, dia), ja = marcas().find(m => m.chave === c && m.dia === dia), f = lerFila(), seq = ++SEQ;
  f[k] = Object.assign({ k, seq, obra: OBRA, por: eu(), em: new Date().toISOString() }, mud, { row: Object.assign({ id: ja ? ja.id : uuid(), obra: OBRA, semana: S.segunda(dia), chave: c, equipe: i.frente || '', texto: i.texto, dia }, mud.row) }); if (!navigator.onLine) f[k].tentou = true;
  if (!gravarFila(f)) { Casca.aviso('Este aparelho não deixou guardar. Libere espaço e tente de novo.', { erro: true }); return false; }
  desenhar(); await Promise.race([sincronizar().then(() => (lerFila()[k] || {}).seq === seq && !lerFila()[k].tentou ? sincronizar() : 0), new Promise(ok => setTimeout(ok, 5000))]);
  const o = lerFila()[k];
  if (o && o.seq === seq && o.erro) { soltar(k); Casca.aviso(o.erro, { erro: true }); await extras(); desenhar(); return false; }   // recusada na hora: a pessoa está vendo
  if (o && o.seq === seq) { const g = lerFila(); g[k].tentou = true; gravarFila(g); desenhar(); }
  return { antes: ja ? Object.assign({}, ja) : null, agora: marcas().find(m => m.chave === c && m.dia === dia), fila: !!o };
}
const soltar = k => { const f = lerFila(); delete f[k]; gravarFila(f); };
const gravarMarca = (i, dia, estado, mais) => guardarMarca(i, dia, { row: Object.assign({ estado, motivo: null, obs: null }, mais) });
const desfazerMarca = (i, dia, antes) => antes ? gravarMarca(i, dia, antes.estado, { motivo: antes.motivo, obs: antes.obs, confirmado: antes.confirmado }) : guardarMarca(i, dia, { apagar: true, row: {} });
const DITO = { andou: 'Feito', terminou: 'Terminado', parou: 'Não feito' }, GUARDADO = 'Guardado neste aparelho, vai quando o sinal voltar.';
async function marcar(i, dia, estado, mais) { const r = await gravarMarca(i, dia, estado, mais); if (!r) return false;
  Casca.aviso(r.fila ? DITO[estado] + '. ' + GUARDADO : estado === 'terminou' && !enge() ? 'Marcado que terminou. A Engenharia confirma.' : DITO[estado] + '. Salvo.', { desfazer: () => desfazerMarca(i, dia, r.antes) });
  if (estado === 'terminou' && enge() && !r.fila) await oferecerConcluir(i); return true; }
// a Engenharia confirmou no PCP: a atividade do médio prazo também pode fechar
async function oferecerConcluir(i) { const a = ligada(i, true); if (!a || a.concluida || PP.diasAMais(i.texto)) return;
  if (await Casca.pergunta({ titulo: 'Concluir também no médio prazo?', texto: M.rotAtv(a).replace(' · ', ', ') + ', ' + M.datas(a).split(' · ')[0] + '.', sim: 'Concluir', nao: 'Só no PCP' })) await M.concluir(a.id, true); }
function hoje() {
  const h = M.hoje(), itens = itensDa(S.segunda(DIA)), todos = S.doDia(itens, marcasDa(S.segunda(DIA)), DIA), eqs = [...new Set(todos.map(x => S.equipeDe(x.item)))]; if (EQ && !eqs.includes(EQ)) EQ = '';
  const L = todos.filter(x => !EQ || S.equipeDe(x.item) === EQ).map(x => Object.assign(x, { t: trecho(x.item) })).sort((a, b) => Math.max(0, ...b.t.pavs.map(nPav)) - Math.max(0, ...a.t.pavs.map(nPav)) || a.item.ordem - b.item.ordem);
  const D = L.filter(x => !x.atrasou), falta = D.filter(x => !x.hoje && !x.f.oficial && !(x.f.fim && x.f.fim.dia < DIA)).length, conf = L.filter(x => x.f.confirmar).length, T = $('tabBody');
  const passo = `<div class="passa"><button type="button" class="bt" id="dAnt" aria-label="Dia anterior">${ic('voltar', 'p')}</button>${DIA !== h ? '<button type="button" class="bt" id="dHoje">Hoje</button>' : ''}<button type="button" class="bt" id="dSeg" aria-label="Dia seguinte" ${DIA >= h ? 'disabled' : ''}>${ic('avancar', 'p')}</button></div>`;
  const alto = `<div class="prz"><b role="status">${!L.length ? 'Nenhum serviço' : falta ? 'Faltam ' + falta + ' de ' + D.length : conf && enge() ? plural(conf, 'serviço para confirmar', 'serviços para confirmar') : 'Tudo marcado'}</b>${DIA === h && falta ? '<span>Atualizar até 13h15</span>' : ''}${passo}</div>
    ${eqs.length > 1 ? `<label class="campo eqs"><span class="so-leitor">Equipe</span><select class="entra" id="dEq"><option value="">Todas as equipes</option>${eqs.sort((a, b) => a.localeCompare(b, 'pt-BR')).map(e => `<option${e === EQ ? ' selected' : ''} value="${esc(e)}">${esc(eqTxt(e))}</option>`).join('')}</select></label>` : ''}`;
  const espera = minhaFila().filter(o => o.tentou || o.erro).length;
  const nota = [COPIA ? `Lista guardada ${iso10(COPIA) === h ? 'hoje' : 'em ' + ddmm(COPIA)} às ${hora(COPIA)}.` : '', espera ? (espera === 1 ? '1 marca falta enviar.' : espera + ' marcas faltam enviar.') + (navigator.onLine ? '' : espera === 1 ? ' Vai quando o sinal voltar.' : ' Vão quando o sinal voltar.') : ''].filter(Boolean).join(' ');
  T.innerHTML = alto + (nota ? `<p class="espera" role="status">${ic(espera ? 'enviar' : 'alerta', 'p')}<span>${nota}</span></p>` : '') + (L.length ? [D, L.filter(x => x.atrasou)].map((l, k) => l.length ? (k ? `<h2 class="antes">Era para antes<small>${plural(l.length, 'serviço', 'serviços')}</small></h2>` : '') + `<ul class="dodia">${l.map(x => linhaDia(x, L.indexOf(x))).join('')}</ul>` : '').join('') : `<div class="vazio"><h2>${!itens.length ? 'Sem PCP desta semana' : !M.util(DIA) ? 'Dia sem trabalho' : 'Nada marcado para este dia'}</h2><p>${!itens.length ? (enge() ? 'Importe o PDF do PCP que saiu do sistema da empresa. Os serviços de cada dia aparecem aqui.' : 'Quando a Engenharia importar o PCP da semana, os serviços de hoje aparecem aqui.') : 'Veja a semana inteira na aba Semana.'}</p></div>`);
  $('dAnt').onclick = () => { do DIA = S.somaDias(DIA, -1); while (kDe(DIA) === 6); desenhar(); }; $('dSeg').onclick = () => { do DIA = S.somaDias(DIA, 1); while (kDe(DIA) === 6 && DIA < h); desenhar(); };
  if ($('dHoje')) $('dHoje').onclick = () => { DIA = h; desenhar(); }; if ($('dEq')) $('dEq').onchange = ev => { EQ = ev.target.value; ev.target.blur(); desenhar(); };
  const liga = (s, fn) => T.querySelectorAll(s).forEach(b => b.onclick = async () => { b.disabled = true; await fn(L[+b.closest('li').dataset.n], b); if (b.isConnected) b.disabled = false; });
  liga('[data-e]', (x, b) => marcar(x.item, DIA, b.dataset.e)); liga('[data-nao]', x => porQue(x.item, DIA)); liga('[data-de]', x => desfazerMarca(x.item, DIA, null)); liga('[data-item]', x => M.fichaPCP(x.item.id));
  const naFila = (x, fn) => { const k = T_FILA(x); const f = lerFila(); if (f[k]) { fn(f, k); gravarFila(f); } };
  liga('[data-mandar]', async x => { naFila(x, (f, k) => { delete f[k].erro; f[k].forcar = true; }); await sincronizar(); desenhar(); }); liga('[data-largar]', async x => { naFila(x, (f, k) => { delete f[k]; }); await extras(); desenhar(); });
  liga('[data-conf]', async x => { const m = x.f.fim, r = await gravarMarca(x.item, m.dia, 'terminou', { confirmado: true, obs: m.obs }); if (r) { Casca.aviso(r.fila ? 'Confirmado. ' + GUARDADO : 'Confirmado. Serviço concluído.'); if (!r.fila) await oferecerConcluir(x.item); } });
  liga('[data-ainda]', async x => { const m = x.f.fim, r = await gravarMarca(x.item, m.dia, 'andou', {}); if (r) Casca.aviso('O serviço continua aberto.'); });
}
const iso10 = s => { const d = new Date(s); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); }, ddmm = s => iso10(s).split('-').reverse().slice(0, 2).join('/');
// a marca deste serviço que está na fila: a de hoje, ou a do dia em que terminou
const T_FILA = x => { const f = lerFila(), c = S.chave(x.item); return [DIA, x.f.fim && x.f.fim.dia].filter(Boolean).map(d => chaveFila(c, d)).find(k => f[k]) || ''; };
function linhaDia(x, n) {
  const o = lerFila()[T_FILA(x)], vai = !o ? '' : o.erro ? `<p class="md"><b class="pare">Não foi enviado.</b> ${esc(o.erro)}</p><div class="par"><button type="button" class="bt" data-mandar>Enviar assim mesmo</button><button type="button" class="bt" data-largar>Descartar a minha</button></div>` : o.tentou || !navigator.onLine ? `<p class="md falta">${ic('enviar', 'p')}Falta enviar</p>` : '';
  const i = x.item, m = x.hoje, pode = marca() && DIA <= M.hoje(), fim = x.f.fim; let corpo;
  if (x.f.confirmar) corpo = `<p class="md">${esc(M.nomeDe(fim.por))} marcou que terminou${fim.dia === DIA ? '' : ' na ' + DIAG[kDe(fim.dia)]}.</p>${enge() ? '<div class="par"><button type="button" class="bt principal" data-conf>Confirmar</button><button type="button" class="bt" data-ainda>Ainda não</button></div>' : `<div class="res2"><span class="fraco">Falta a Engenharia confirmar.</span>${m ? '<button type="button" class="bt limpo" data-de>Desfazer</button>' : ''}</div>`}`;
  else if (m) corpo = `<div class="res2"><span><b class="${m.estado === 'parou' ? 'pare' : 'certo'}">${DITO[m.estado]}</b> às ${hora(m.em)}, ${esc(M.nomeDe(m.por))}${m.motivo ? `<span class="mt">${esc(m.motivo + ' ' + PP.motivoTxt(m.motivo))}</span>` : ''}</span>${pode ? `<span>${m.estado === 'parou' ? '<button type="button" class="bt limpo" data-nao>Mudar o motivo</button>' : ''}<button type="button" class="bt limpo" data-de>Desfazer</button></span>` : ''}</div>`;
  else if (x.f.oficial) corpo = `<p class="md">No PCP fechado: ${estado(x.f).replace('</b><span class="fraco">', ',</b> <span class="fraco">')}</p>`;
  else corpo = !pode ? '<p class="md fraco">Ainda não foi marcado.</p>' : x.fim ? `<div class="par"><button type="button" class="bt" data-e="terminou">${ic('ok', 'p')}Terminou</button><button type="button" class="bt" data-nao>Não terminou</button></div>`
    : `<div class="par"><button type="button" class="bt" data-e="andou">${ic('ok', 'p')}Feito</button><button type="button" class="bt" data-nao>Não feito</button></div><button type="button" class="bt limpo ja" data-e="terminou">O serviço já terminou</button>`;
  return `<li data-n="${n}"${m || (fim && !x.f.confirmar) ? ' class="ok"' : ''}><button type="button" class="ab" data-item aria-label="Ver o serviço">${cabeca(i, x.t, ate(i, DIA))}</button>${recados(x.t)}${corpo}${vai}</li>`;
}
const GRUPOS = { 1: 'Mão de obra', 2: 'Materiais', 3: 'Equipamentos', 4: 'Projeto', 5: 'Planejamento', 6: 'Segurança', 7: 'Inspeção, tempo e liberações' };
// os motivos mais usados nesta obra, no PCP fechado e nas marcas do dia
function maisUsados(n) { const c = new Map(); [...M.PCP.map(i => i.motivo), ...marcas().map(m => m.motivo)].forEach(t => (String(t || '').match(/\b\d\.\d\b/g) || []).forEach(k => PP.MOTIVOS[k] && c.set(k, (c.get(k) || 0) + 1)));
  return [...new Set([...[...c].sort((a, b) => b[1] - a[1]).map(x => x[0]), '1.1', '2.2', '5.3', '7.2', '1.7', '2.4'])].filter(k => PP.MOTIVOS[k]).slice(0, n); }
// um toque salva; devolve o código escolhido (ou grava a marca do dia, se veio o dia)
function porQue(i, dia, usar) { return new Promise(ok => { let feito = null, abre = null; const t = trecho(i), us = maisUsados(4);
  const f = Casca.folha({ titulo: 'Por que não foi feito?', html: '<div class="motivos"></div>', aoFechar: () => { ok(feito); } }), D = f.el.querySelector('.motivos'), lin = k => `<button type="button" data-k="${k}"><span>${esc(PP.MOTIVOS[k])}</span><em>${k}</em></button>`;
  const pinta = () => { D.innerHTML = `<p class="fraco">${esc([nomeServ(i, t.pavs), t.pavs.length === 1 ? t.pavs[0] : '', eqTxt(S.equipeDe(i))].filter(Boolean).join(', '))}</p><p>Um toque já salva. Dá para mudar depois.</p><h3>Mais usados nesta obra</h3>${us.map(lin).join('')}<h3>Outros motivos</h3>
      ${Object.entries(GRUPOS).map(([g, n]) => { const ks = Object.keys(PP.MOTIVOS).filter(k => k[0] === g); return ks.length ? `<button type="button" data-g="${g}" aria-expanded="${abre === g}"><span>${n}</span>${ic(abre === g ? 'baixo' : 'avancar', 'p')}</button>${abre === g ? `<div class="dentro-g">${ks.map(lin).join('')}</div>` : ''}` : ''; }).join('')}`;
    D.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { abre = abre === b.dataset.g ? null : b.dataset.g; pinta(); const x = D.querySelector(`[data-g="${b.dataset.g}"]`); x.focus(); });
    D.querySelectorAll('[data-k]').forEach(b => b.onclick = async () => { const k = b.dataset.k; if (usar) { feito = k; f.fechar(); return; } D.querySelectorAll('button').forEach(y => y.disabled = true); if (await marcar(i, dia, 'parou', { motivo: k })) { feito = k; f.fechar(); } else D.querySelectorAll('button').forEach(y => y.disabled = false); }); };
  pinta(); }); }

/* =======================  SEMANA POR EQUIPE  ======================= */
const porEquipe = l => { const g = new Map(); l.forEach(i => { const e = S.equipeDe(i); if (!g.has(e)) g.set(e, []); g.get(e).push(i); }); return [...g]; };
const navSemana = (si, id) => `<div class="semnav"><button type="button" class="bt" data-sem="${S.somaDias(si, -7)}" aria-label="Semana anterior">${ic('voltar', 'p')}</button><h2>${semanaTxt(si)}</h2><button type="button" class="bt" data-sem="${S.somaDias(si, 7)}" aria-label="Semana seguinte">${ic('avancar', 'p')}</button></div>`;
const ligaNav = fn => $('tabBody').querySelectorAll('[data-sem]').forEach(b => b.onclick = () => { fn(b.dataset.sem); desenhar(); });
const quadrinhos = (i, si, ms) => `<span class="qds">${[0, 1, 2, 3, 4, ...((i.dias || []).includes(5) ? [5] : [])].map(k => { const m = ms.find(x => x.chave === S.chave(i) && x.dia === S.somaDias(si, k)), on = (i.dias || []).includes(k); return `<i class="${on ? 'on' : ''}${m ? ' ' + m.estado : ''}" title="${DIAS[k]}${m ? ': ' + DITO[m.estado].toLowerCase() : on ? ': combinado' : ''}">${'STQQSS'[k]}</i>`; }).join('')}</span>`;
const estado = f => f.ok === 'OK' ? (f.confirmar ? '<b class="atencao">Falta confirmar</b>' : '<b class="certo">Feito</b>') : f.ok ? f.andando && !f.motivo ? '<b>Em andamento</b>' : `<b class="pare">Não feito</b>${f.motivo ? '<span class="fraco">' + esc(PP.motivoTxt(f.motivo)) + '</span>' : ''}` : '<span class="fraco">Sem marca</span>';
function equipes() {
  const its = itensDa(SI), ms = marcasDa(SI), T = $('tabBody'), v = its[0] && its[0].v, ofic = v && ((v.resumo || {}).ppc || {}), c = S.ppc(its, ms), tr = new Map(its.map(i => [i, trecho(i)]));
  T.innerHTML = navSemana(SI) + (its.length ? `<div class="resumo"><span class="kpi"><b>${c.ok} de ${c.n}</b>serviços feitos</span>${ofic.semana ? `<span class="kpi"><b>${esc(String(ofic.semana).split(' ')[0])}</b>PPC no PDF fechado</span>` : `<span class="kpi"><b>${c.pct}%</b>PPC até agora</span>`}</div>
      <p class="legq"><span><i class="on">S</i>combinado</span><span><i class="on andou">S</i>andou</span><span><i class="on terminou">S</i>terminou</span><span><i class="on parou">S</i>não andou</span></p>
      ${porEquipe(its).map(([e, l]) => `<section class="grupo"><h2>${esc(eqTxt(e))}${ofic.equipes && Object.entries(ofic.equipes).find(([k]) => k.replace(' · ', ', ') === e) ? `<small>PPC ${esc(ofic.equipes[Object.keys(ofic.equipes).find(k => k.replace(' · ', ', ') === e)])}</small>` : ''}</h2>${l.map(i => { const t = tr.get(i); return `<button type="button" class="serv" data-i="${esc(i.id)}"><b class="p">${rotPav(t.pavs)}</b><span class="t"><b>${esc(nomeServ(i, t.pavs))}</b>${PP.diasAMais(i.texto) ? '<span class="fraco">continua na outra semana</span>' : ''}${t.bloq.length ? `<span><b class="pare">Não entrar: ${esc(juntar(t.bloq.map(b => b.unidade || curto(b.pav))))}</b></span>` : ''}${t.mods.length ? `<span>${t.mods.map(m => `<span class="modif">${esc(m.unidade)}</span>`).join(' ')}</span>` : ''}</span>${quadrinhos(i, SI, ms)}<span class="e">${estado(S.fechar(i, ms))}</span></button>`; }).join('')}</section>`).join('')}`
    : `<div class="vazio"><h2>Sem PCP desta semana</h2><p>${enge() ? 'Importe o PDF que saiu do sistema da empresa.' : 'A Engenharia ainda não importou o PCP desta semana.'} O médio prazo desta semana está em Dia a dia.</p>${enge() ? `<button class="bt principal" type="button" id="vImp">${ic('enviar', 'p')}Importar PDF</button>` : ''}</div>`);
  ligaNav(s => { SI = s; }); if ($('vImp')) $('vImp').onclick = importa; T.querySelectorAll('[data-i]').forEach(b => b.onclick = () => M.fichaPCP(b.dataset.i));
}

/* =======================  REUNIÃO DE SEXTA  ======================= */
const CH_PASSEI = si => 'plan_passei_' + OBRA + '_' + si, passei = si => { try { return new Set(JSON.parse(localStorage.getItem(CH_PASSEI(si)) || '[]')); } catch (e) { return new Set(); } };
/* ---- 1. fechar a semana: OK e motivo já vêm do que foi marcado durante a semana ---- */
function fechar() {
  const si = S.somaDias(SR, -7), its = itensDa(si), ms = marcasDa(si), T = $('tabBody'), ps = passei(si), F = its.map(i => ({ i, f: S.fechar(i, ms), t: trecho(i) })), falta = F.filter(x => !x.f.ok || (x.f.ok === 'NÃO' && !x.f.motivo) || x.f.confirmar).length, oficial = F.some(x => x.f.oficial);
  T.innerHTML = navSemana(si) + (!its.length ? `<div class="vazio"><h2>Sem PCP desta semana</h2><p>Importe o PDF do PCP desta semana para fechar os serviços aqui.</p></div>`
    : `<div class="prz"><b role="status">${oficial ? 'Semana já fechada no sistema da empresa' : falta ? 'Falta decidir ' + falta + ' de ' + its.length : 'Tudo decidido. Passe para o sistema da empresa.'}</b><span>${S.ppc(its, ms).pct}% feito</span></div>
      <p class="fraco">Na ordem do PCP. ${oficial ? 'OK e motivo vieram do PDF fechado.' : 'OK e motivo já vêm do que foi marcado durante a semana. Toque para mudar e use a caixa para saber o que já digitou no sistema.'}</p>
      ${porEquipe(its).map(([e, l]) => `<section class="grupo"><h2>${esc(eqTxt(e))}</h2>${l.map(i => { const x = F.find(y => y.i === i), n = F.indexOf(x), f = x.f, sem = f.ok === 'NÃO' && !f.motivo; return `<div class="fecha${ps.has(S.chave(i)) ? ' passou' : ''}" data-n="${n}"><label class="cx"><input type="checkbox" ${ps.has(S.chave(i)) ? 'checked' : ''} aria-label="Já digitei no sistema"></label><div class="t"><b>${esc(i.texto)}</b>${f.confirmar ? `<span class="atencao">${esc(M.nomeDe(f.fim.por))} marcou que terminou</span>` : sem ? `<span class="pare">${f.andando ? 'Andou, mas não terminou. ' : ''}Falta o motivo</span>` : f.motivo ? `<span class="fraco">${esc(PP.motivoTxt(f.motivo))}</span>` : ''}</div>
        <div class="esc okn"><button type="button" data-ok aria-pressed="${f.ok === 'OK'}" ${f.oficial ? 'disabled' : ''}>OK</button><button type="button" data-no aria-pressed="${f.ok === 'NÃO'}" ${f.oficial ? 'disabled' : ''}>NÃO${f.motivo ? ' ' + esc(f.motivo) : ''}</button></div></div>`; }).join('')}</section>`).join('')}`);
  ligaNav(s => { SR = S.somaDias(s, 7); });
  // o dia da marca: o último dia útil da semana, sem passar de hoje
  let dia = S.somaDias(si, 4); while (!M.util(dia) && dia > si) dia = S.somaDias(dia, -1); if (dia > M.hoje()) dia = M.hoje() < si ? si : M.hoje();
  T.querySelectorAll('.fecha').forEach(d => { const x = F[+d.dataset.n];
    d.querySelector('input').onchange = ev => { ev.target.checked ? ps.add(S.chave(x.i)) : ps.delete(S.chave(x.i)); try { localStorage.setItem(CH_PASSEI(si), JSON.stringify([...ps])); } catch (e) {} d.classList.toggle('passou', ev.target.checked); };
    d.querySelector('[data-ok]').onclick = async () => { if (x.f.confirmar) { const r = await gravarMarca(x.i, x.f.fim.dia, 'terminou', { confirmado: true }); if (r && !r.fila) await oferecerConcluir(x.i); } else await marcar(x.i, dia, 'terminou'); };
    d.querySelector('[data-no]').onclick = () => porQue(x.i, dia); });
}
/* ---- 2. a lista da semana que vem: sobrou, continua e começa ---- */
const ORIG = { sobrou: 'Sobrou', continua: 'Continua', comeca: 'Começa', mao: 'Incluído aqui' };
function listaDe(si) {
  const ant = itensDa(S.somaDias(si, -7)), sal = LISTA.filter(x => x.semana === si), refs = new Set(sal.map(x => x.ref)), id = i => (ligada(i, true) || {}).id || null;
  const atv = M.ATV.filter(a => a.ativa && !a.concluida).map(a => { const p = M.periodo(a); return { id: a.id, atividade: a.atividade, local: a.local, grupo: a.grupo, equipe: a.equipe, i: p.fer ? null : p.i, f: p.f }; });
  const sug = S.montar({ si, itens: ant, marcas: marcasDa(S.somaDias(si, -7)), atv, ligar: id, util: M.util }), mot = new Map(sug.map(x => [x.ref, x.motivo]));
  const l = S.ordenar([...sal.map(x => Object.assign({}, x, { motivo: mot.get(x.ref) || '' })), ...sug.filter(x => !refs.has(x.ref)).map(x => Object.assign({ situacao: 'entra', digitado: false }, x))], M.PCP.slice().sort((a, b) => b.v.referencia.localeCompare(a.v.referencia) || a.ordem - b.ordem));
  return { ant, entra: l.filter(x => x.situacao === 'entra'), fora: l.filter(x => x.situacao === 'fora') };
}
async function gravarLinha(x, mud, ordem) {
  const id = x.id || uuid(), row = Object.assign({ id, obra: OBRA, semana: SR, ordem: ordem != null ? ordem : x.ordem || 0, equipe: x.equipe || '', empresa: x.empresa || '', texto: x.texto, dias: x.dias, origem: x.origem, ref: x.ref || 'mao|' + id, atividade: x.atividade || null, situacao: x.situacao || 'entra', digitado: !!x.digitado }, mud);
  const { data, error } = await sb.from('plan_lista').upsert(row, { onConflict: 'obra,semana,ref' }).select();
  if (error) { Casca.aviso('Não foi salvo: ' + M.erroMsg(error), { erro: true }); return false; } LISTA = LISTA.filter(y => !(y.semana === SR && y.ref === row.ref)).concat(data); return true;
}
const eqLinha = x => S.equipeDe({ frente: x.equipe, empresa: x.empresa });
function lista() {
  const { ant, entra, fora } = listaDe(SR), T = $('tabBody'), ed = enge(), n = o => entra.filter(x => x.origem === o).length, g = porEquipe(entra.map(x => Object.assign(x, { frente: x.equipe })));
  const sem = [...new Set(M.PCP.map(S.equipeDe))].filter(e => !g.some(x => x[0] === e)), tr = new Map(entra.map(x => [x, trecho({ texto: x.texto, frente: x.equipe }, M.ATV.find(a => a.id === x.atividade))]));
  T.innerHTML = navSemana(SR) + `<div class="resumo">${[['sobrou', 'sobraram desta semana'], ['continua', 'continuam'], ['comeca', 'começam'], ['mao', 'incluídos aqui']].filter(([k]) => n(k)).map(([k, t]) => `<span class="kpi"><b>${n(k)}</b>${t}</span>`).join('') || '<span class="fraco">Nada para esta semana ainda.</span>'}</div>
    ${!ant.length ? `<p class="fraco">Sem o PCP da semana anterior: a lista vem só do médio prazo.</p>` : ''}
    ${ed ? `<button type="button" class="bt" id="lMais" style="justify-self:start">${ic('mais', 'p')}Incluir serviço</button>` : ''}
    ${g.map(([e, l]) => `<section class="grupo"><h2>${esc(eqTxt(e))}<small>${plural(l.length, 'serviço', 'serviços')}</small></h2>${l.map(x => { const t = tr.get(x); return `<div class="lin" data-n="${entra.indexOf(x)}"><button type="button" class="t" data-ed ${ed ? '' : 'disabled'}><b>${esc(x.texto)}</b><span class="fraco">${ORIG[x.origem]}${x.motivo ? ': ' + esc(PP.motivoTxt(x.motivo).toLowerCase()) : ''}</span>${t.bloq.length ? `<span class="pare">Não entrar: ${esc(juntar(t.bloq.map(b => b.unidade || curto(b.pav))))}</span>` : ''}${t.mods.length ? `<span>${t.mods.map(m => `<span class="modif">${esc(m.unidade)}</span>`).join(' ')}</span>` : ''}</button>
      <span class="dsb" role="group" aria-label="Dias">${[0, 1, 2, 3, 4, ...(x.dias.includes(5) ? [5] : [])].map(k => { const d = S.somaDias(SR, k); return `<button type="button" data-d="${k}" aria-pressed="${x.dias.includes(k)}" ${ed && (M.util(d) || x.dias.includes(k)) ? '' : 'disabled'} aria-label="${maiusc(DIAG[k])}">${'STQQSS'[k]}</button>`; }).join('')}</span>${ed ? `<button type="button" class="so-ico" data-tira aria-label="Tirar da lista">${ic('fechar', 'p')}</button>` : ''}</div>`; }).join('')}</section>`).join('')}
    ${sem.length ? `<p class="fraco"><b>Sem serviço combinado:</b> ${esc(sem.map(eqTxt).join('. '))}.</p>` : ''}
    ${fora.length ? `<details class="mais"><summary>Tirados da lista (${fora.length})</summary>${fora.map((x, k) => `<div class="codl"><span>${esc(x.texto)}</span>${ed ? `<button type="button" class="bt limpo" data-volta="${k}">Voltar para a lista</button>` : ''}</div>`).join('')}</details>` : ''}
    ${ed && entra.length ? `<button type="button" class="bt principal" id="lPassa" style="justify-self:start">Lista combinada: passar para o sistema</button>` : ''}`;
  ligaNav(s => { SR = s; }); if (!ed) return;
  const tira = async (x, sit) => { if (await gravarLinha(x, { situacao: sit })) { desenhar(); if (sit === 'fora') Casca.aviso('Tirado da lista.', { desfazer: async () => { await gravarLinha(LISTA.find(y => y.semana === SR && y.ref === x.ref) || x, { situacao: 'entra' }); desenhar(); } }); } };
  T.querySelectorAll('.lin').forEach(d => { const x = entra[+d.dataset.n]; d.querySelector('[data-tira]').onclick = () => tira(x, 'fora'); d.querySelector('[data-ed]').onclick = () => editarLinha(x);
    d.querySelectorAll('[data-d]').forEach(b => b.onclick = async () => { const k = +b.dataset.d, dias = x.dias.includes(k) ? x.dias.filter(y => y !== k) : [...x.dias, k].sort(); if (!dias.length) return aviso('Marque pelo menos um dia, ou tire o serviço da lista.'); d.querySelectorAll('button').forEach(y => y.disabled = true); await gravarLinha(x, { dias }); desenhar(); const v = $('tabBody').querySelector(`.lin[data-n="${d.dataset.n}"] [data-d="${k}"]`); if (v) v.focus({ preventScroll: true }); }); });
  T.querySelectorAll('[data-volta]').forEach(b => b.onclick = () => tira(fora[+b.dataset.volta], 'entra'));
  $('lMais').onclick = () => editarLinha(null);
  if ($('lPassa')) $('lPassa').onclick = async ev => { ev.target.disabled = true; let ok = true; const novas = entra.filter(x => !x.id); if (novas.length) { const rows = novas.map(x => { const id = uuid(); return { id, obra: OBRA, semana: SR, ordem: entra.indexOf(x), equipe: x.equipe || '', empresa: x.empresa || '', texto: x.texto, dias: x.dias, origem: x.origem, ref: x.ref || 'mao|' + id, atividade: x.atividade || null, situacao: 'entra', digitado: false }; });
      const { data, error } = await sb.from('plan_lista').upsert(rows, { onConflict: 'obra,semana,ref' }).select(); ok = !error; if (error) Casca.aviso('Não foi salvo: ' + M.erroMsg(error), { erro: true }); else LISTA = LISTA.concat(data); } if (ok) ir('reuniao', 'passar'); else ev.target.disabled = false; };
}
function editarLinha(x) {
  const eqs = [...new Map(M.PCP.map(i => [S.equipeDe(i), i])).values()], e0 = x || { equipe: '', empresa: '', texto: '', dias: [0, 1, 2, 3, 4].filter(k => M.util(S.somaDias(SR, k))), origem: 'mao' }, ds = new Set(e0.dias); let salvo = false;
  const f = Casca.folha({ titulo: x ? 'Mudar o serviço' : 'Incluir serviço', html: `<form><label class="campo"><span>Equipe</span><input class="entra" name="eq" list="eqL" value="${esc(eqLinha(e0) === 'Sem equipe' ? '' : eqLinha(e0))}" required autocomplete="off"><datalist id="eqL">${eqs.map(i => `<option value="${esc(S.equipeDe(i))}">`).join('')}</datalist></label>
    <label class="campo"><span>Serviço, como no sistema da empresa</span><textarea class="entra" name="tx" required placeholder="Ex.: ESTRUTURA DRYWALL 9º PAVIMENTO">${esc(e0.texto)}</textarea></label><div class="campo"><span>Dias</span><div class="esc">${[0, 1, 2, 3, 4, 5].map(k => `<button type="button" data-d="${k}" aria-pressed="${ds.has(k)}">${DIAS[k]}</button>`).join('')}</div></div>
    <p class="pare" role="alert" hidden></p><div class="pes"><button class="bt principal">Salvar</button></div></form>` });
  const F = f.el.querySelector('form'); f.el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { const k = +b.dataset.d; ds.has(k) ? ds.delete(k) : ds.add(k); b.setAttribute('aria-pressed', ds.has(k)); });
  F.onsubmit = async ev => { ev.preventDefault(); if (salvo) return; const eq = F.eq.value.trim(), tx = F.tx.value.trim().toUpperCase().replace(/\s+/g, ' '), ig = eqs.find(i => S.equipeDe(i) === eq), er = F.querySelector('[role=alert]');
    if (!eq || !tx || !ds.size) { er.hidden = false; er.textContent = !eq ? 'Diga a equipe.' : !tx ? 'Escreva o serviço.' : 'Marque pelo menos um dia.'; return; } salvo = true;
    const igual = x && eq === eqLinha(x), ok = await gravarLinha(e0, { equipe: igual ? x.equipe : ig ? ig.frente : eq, empresa: igual ? x.empresa || '' : ig ? ig.empresa || '' : '', texto: tx, dias: [...ds].sort() }, x ? null : LISTA.length + 900); if (ok) { f.fechar(true); desenhar(); } else salvo = false; };
}
/* ---- 3. passar para o sistema da empresa, um por um ---- */
async function copiar(t, dito) { try { await navigator.clipboard.writeText(t); Casca.aviso(dito); } catch (e) { Casca.aviso('Este navegador não deixou copiar. Selecione o texto e copie.', { erro: true }); } }
function passar() {
  const { entra } = listaDe(SR), l = entra.filter(x => x.id), T = $('tabBody'), n = l.filter(x => x.digitado).length, g = porEquipe(l.map(x => Object.assign(x, { frente: x.equipe }))), dd = x => x.dias.map(k => DIAS[k]).join(' ');
  T.innerHTML = navSemana(SR) + (!l.length ? `<div class="vazio"><h2>A lista desta semana ainda não foi combinada</h2><p>Confira a semana que vem com a equipe e volte aqui.</p><button type="button" class="bt principal" id="pLista">Ver a lista</button></div>`
    : `<div class="prz"><b role="status">${n === l.length ? 'Tudo digitado' : n + ' de ' + l.length + ' digitados'}</b><button type="button" class="bt" id="pTudo">${ic('copiar', 'p')}Copiar tudo</button></div>${entra.length > l.length ? `<p class="atencao">${plural(entra.length - l.length, 'serviço novo apareceu', 'serviços novos apareceram')} na lista depois de combinada. <a href="#" id="pLista">Ver a lista</a></p>` : ''}
      <p class="fraco">Mesma ordem e mesmo texto do sistema da empresa. Copie, cole lá e marque. ${n === l.length ? 'Agora exporte o PDF e importe aqui para conferir.' : ''}</p>
      ${g.map(([e, xs]) => `<section class="grupo"><h2>${esc(eqTxt(e))}</h2>${xs.map(x => `<div class="fecha${x.digitado ? ' passou' : ''}" data-n="${l.indexOf(x)}"><label class="cx"><input type="checkbox" ${x.digitado ? 'checked' : ''} aria-label="Já digitei"></label><div class="t"><b class="cop">${esc(x.texto)}</b>${quadrinhos({ dias: x.dias, texto: '', frente: '' }, SR, [])}</div><button type="button" class="bt" data-cp>${ic('copiar', 'p')}Copiar</button></div>`).join('')}</section>`).join('')}`);
  ligaNav(s => { SR = s; }); if ($('pLista')) $('pLista').onclick = ev => { ev.preventDefault(); ir('reuniao', 'lista'); };
  if ($('pTudo')) $('pTudo').onclick = () => copiar(g.map(([e, xs]) => e + '\n' + xs.map(x => x.texto + '\t' + dd(x)).join('\n')).join('\n\n'), 'Lista copiada: ' + plural(l.length, 'serviço', 'serviços') + '.');
  T.querySelectorAll('.fecha').forEach(d => { const x = l[+d.dataset.n]; d.querySelector('[data-cp]').onclick = () => copiar(x.texto, 'Copiado. Dias: ' + dd(x) + '.'); d.querySelector('input').onchange = async ev => { const v = ev.target.checked; ev.target.disabled = true; await gravarLinha(x, { digitado: v }); desenhar(); }; });
}
/* ---- 4. o PDF oficial voltou: o que foi combinado e ficou de fora ---- */
function conferir() {
  const l = LISTA.filter(x => x.semana === SR && x.situacao === 'entra'), its = itensDa(SR), T = $('tabBody');
  if (!l.length || !its.length) { T.innerHTML = navSemana(SR) + `<div class="vazio"><h2>${!l.length ? 'Esta semana não tem lista combinada aqui' : 'Falta o PDF desta semana'}</h2><p>${!l.length ? 'Monte a lista em Semana que vem para poder comparar com o PDF.' : 'Depois de digitar no sistema da empresa, exporte o PCP em PDF e importe aqui. O site mostra o que ficou de fora.'}</p>${l.length ? `<button class="bt principal" type="button" id="vImp">${ic('enviar', 'p')}Importar PDF</button>` : ''}</div>`; ligaNav(s => { SR = s; }); if ($('vImp')) $('vImp').onclick = importa; return; }
  const r = S.comparar(l, its), dd = d => (d || []).map(k => DIAS[k]).join(' ') || 'nenhum dia', sec = (t, sub, xs, li) => xs.length ? `<section class="grupo"><h2>${t}<small>${xs.length}</small></h2><p class="fraco">${sub}</p>${xs.map(li).join('')}</section>` : '';
  T.innerHTML = navSemana(SR) + `<div class="prz"><b role="status">${r.fora.length || r.dias.length ? 'O PDF está diferente do combinado' : 'O PDF tem tudo o que foi combinado'}</b><span>${plural(r.iguais, 'serviço igual', 'serviços iguais')}</span></div>`
    + sec('Combinado e ficou de fora', 'Está na lista da reunião e não está no PDF. Digite no sistema e exporte de novo.', r.fora, x => `<div class="codl"><span>${esc(x.texto)}<small class="fraco">${esc(eqTxt(eqLinha(x)))}</small></span><span class="fraco">${dd(x.dias)}</span></div>`)
    + sec('Dias diferentes', 'O serviço está no PDF com outros dias.', r.dias, x => `<div class="codl"><span>${esc(x.l.texto)}<small class="fraco">${esc(eqTxt(eqLinha(x.l)))}</small></span><span>combinado: <b>${dd(x.l.dias)}</b><br>no PDF: <b>${dd(x.i.dias)}</b></span></div>`)
    + sec('Só no PDF', 'Entrou no sistema da empresa sem estar na lista.', r.novos, i => `<div class="codl"><span>${esc(i.texto)}<small class="fraco">${esc(eqTxt(S.equipeDe(i)))}</small></span><span class="fraco">${dd(i.dias)}</span></div>`);
  ligaNav(s => { SR = s; });
}

/* =======================  PCP E MÉDIO PRAZO  ======================= */
function cruzar() {
  const sis = [...new Set(M.PCP.map(i => S.segunda(i.v.referencia)))].sort().reverse(), T = $('tabBody'); if (!sis.length) return vazio('Nenhum PCP importado', 'Importe o PDF do PCP fechado para comparar com o médio prazo.', enge());
  const r = S.cruzar(sis.map(si => ({ si, itens: itensDa(si) })), i => ligada(i, true), a => M.situacao(a)[0] === 'atr'), tot = r.motivos.reduce((s, x) => s + x[1], 0), mx = Math.max(1, ...r.motivos.map(x => x[1]));
  const pp = sis.map(si => [si, String((((itensDa(si)[0].v || {}).resumo || {}).ppc || {}).semana || '').split(' ')[0]]).filter(x => x[1]).reverse();
  T.innerHTML = `<p class="fraco">Últimas ${plural(sis.length, 'semana importada', 'semanas importadas')}, de ${semanaTxt(sis[sis.length - 1])} até ${semanaTxt(sis[0])}.</p>
    <section class="grupo"><h2>Feito no PCP e atrasado no médio prazo<small>${r.feitoAtrasado.length}</small></h2>${r.feitoAtrasado.length ? '<p class="fraco">O PCP pode ter só uma parte do serviço. Conclua se ele terminou mesmo.</p>' + r.feitoAtrasado.map((x, n) => `<div class="fecha"><div class="t"><b>${esc(M.rotAtv(x.a).replace(' · ', ', '))}</b><span class="fraco">${esc(M.datas(x.a).split(' · ')[0])}. OK na semana de ${semanaTxt(x.si)}: ${esc(S.frase(S.semMais(x.i.texto)))}</span></div>${enge() ? `<button type="button" class="bt" data-c="${n}">Concluir</button>` : ''}</div>`).join('') : '<p class="fraco">Nada: o médio prazo está de acordo com o PCP.</p>'}</section>
    <section class="grupo"><h2>Por que não foi feito<small>${plural(tot, 'vez', 'vezes')}</small></h2>${r.motivos.length ? r.motivos.map(([k, v]) => `<div class="mbar"><span>${esc(k === 'sem motivo' ? 'Sem motivo' : PP.MOTIVOS[k] ? k + ' ' + PP.motivoTxt(k) : S.frase(k))}</span><b>${v}</b><i style="width:${v / mx * 100}%"></i></div>`).join('') : '<p class="fraco">Nenhum PCP fechado com motivo.</p>'}</section>
    <section class="grupo"><h2>Voltou em mais de uma semana<small>${r.voltou.length}</small></h2>${r.voltou.length ? r.voltou.map(x => `<div class="codl"><span>${esc(S.frase(x.texto))}<small class="fraco">${esc(eqTxt(x.equipe))}</small></span><span><b>${x.semanas.length} semanas</b></span></div>`).join('') : '<p class="fraco">Nenhum serviço se repetiu.</p>'}</section>
    ${pp.length ? `<section class="grupo"><h2>PPC de cada semana</h2>${pp.map(([si, v]) => `<div class="codl"><span>${semanaTxt(si)}</span><b>${esc(v)}</b></div>`).join('')}</section>` : ''}`;
  T.querySelectorAll('[data-c]').forEach(b => b.onclick = async () => { b.disabled = true; await M.concluir(r.feitoAtrasado[+b.dataset.c].a.id, true); });
}

/* =======================  FOLHAS PARA IMPRIMIR  ======================= */
const obraNome = () => EU.obra.nome, sabado = its => its.some(i => (i.dias || []).includes(5));
// folha da Engenharia: um traço por serviço, e quem não se cruza nos dias divide a linha. Duas meias folhas saem numa A4, com a linha de corte.
// Mede o texto para escolher a letra: a grande se couber em 2 meias folhas; senão vai diminuindo até 8 pt (2,8 mm)
const FOLGA = 1.06, tela = document.createElement('canvas').getContext('2d'), pt = .3528;
const larg = (t, corpo, titulo) => { tela.font = `${titulo ? 700 : 400} ${corpo * 10}px ${titulo ? '"Titillium Web"' : '"Source Sans 3"'}, "Segoe UI", Arial, sans-serif`; return tela.measureText(t).width / 10 * pt * FOLGA; };
const linhasDe = (t, mm, corpo, titulo, x0) => { let n = 1, x = x0 || 0; const sp = larg(' ', corpo, titulo); for (const w of t.split(' ')) { const l = larg(w, corpo, titulo); if (x && x + l > mm) { n++; x = 0; } n += Math.max(0, Math.ceil(l / mm) - 1); x += l + sp; } return n; };
// abrevia a palavra mais comprida até caber ("Impermeab. das sacadas"); em último caso corta o fim
function abrevia(t, max, linhas) { const ps = t.split(' ');
  while (linhas(ps.join(' ')) > max) { const k = ps.reduce((m, p, i) => /[.…]$/.test(p) || p.length < 8 || (m >= 0 && ps[m].length >= p.length) ? m : i, -1);
    if (k >= 0) ps[k] = ps[k].slice(0, 6).replace(/[aeiouáéíóúâêôãõ]+$/i, '') + '.'; else if (ps.length > 1) { ps.pop(); ps[ps.length - 1] = ps[ps.length - 1].replace(/…$/, '') + '…'; } else break; }
  return ps.join(' '); }
function montarFolha(si, corpo, alto, inteiras, max) {
  const its = itensDa(si).filter(i => (i.dias || []).length), n = sabado(its) ? 6 : 5, ld = 156 / n, folhas = []; let livre = 0;
  const alguns = (l, um) => { const c = um ? 1 : 3; return l.length > c + 1 ? l.slice(0, c).join(', ') + ' e mais ' + (l.length - c) : l.join(', '); };
  // o andar e o nome ficam dentro da faixa cinza, que são os dias do serviço; sem espaço, o nome quebra ou abrevia, o andar nunca
  const barra = i => { const t = trecho(i), ds = i.dias.slice().sort(), a = ds[0], b = ds[ds.length - 1], um = a === b, un = alguns([...new Set(t.mods.map(m => m.unidade))], um), nb = alguns([...new Set(t.bloq.map(x => x.unidade || curto(x.pav)))], um);
    const p = andares(t.pavs), x0 = p ? larg(p, corpo + 1, true) + 1.5 : 0, dd = ds.length < b - a + 1 ? ' (' + ds.map(k => DIAS[k].toLowerCase()).join(', ') + ')' : '', tag = [un, nb].reduce((s, x) => s + (x ? larg(x, corpo, false) * 1.08 + 4 : 0), 0);
    let mm = (b - a + 1) * ld - 4.6 - tag, baixo = false; if (tag && mm - x0 < 22) { baixo = true; mm += tag; }   // faixa estreita: os apartamentos vão para a linha de baixo
    const linhas = x => linhasDe(x + dd, mm, corpo, false, x0), tx = abrevia(nomeServ(i, t.pavs), max, linhas), tags = (nb ? `<em>${esc(nb)}</em>` : '') + (un ? `<i>${esc(un)}</i>` : '');
    return { mm: linhas(tx) * corpo * pt * 1.02 + (baixo ? corpo * pt * 1.3 : 0) + (tag && !baixo ? .7 : .5), html: r => `<div class="s" style="grid-column:${a + 1}/span ${b - a + 1};grid-row:${r}"><span>${p ? `<b>${esc(p)}</b> ` : ''}${esc(tx + dd)}${baixo ? `<br>${tags}` : ''}</span>${baixo ? '' : tags}</div>` }; };
  for (const [e, l] of porEquipe(its)) {
    let rs = S.raias(l).map(r => { const bs = r.map(barra); return { mm: Math.max(...bs.map(b => b.mm)) + .35, bs }; }), cont = false;
    const nome = c => linhasDe(eqTxt(e) + (c ? ' (continua)' : ''), 34, corpo, true) * corpo * pt * 1.05 + 1, alt = (x, c) => Math.max(nome(c), x.reduce((s, r) => s + r.mm, .55));
    while (rs.length) { let k = rs.length; while (k && alt(rs.slice(0, k), cont) > livre) k--;
      if (!k || (inteiras && k < rs.length && alt(rs, cont) <= alto && folhas.length)) { if (livre === alto) k = 1; else { folhas.push([]); livre = alto; continue; } }
      const p = rs.slice(0, k), h = alt(p, cont); folhas[folhas.length - 1].push({ h, html: `<div class="g" style="flex:${h.toFixed(2)} 0 ${h.toFixed(2)}mm;max-height:${(h * 1.7).toFixed(1)}mm"><b class="e">${esc(eqTxt(e))}${cont ? ' (continua)' : ''}</b><div class="fx" style="grid-template-rows:${p.map(r => `minmax(${(r.mm - .35).toFixed(2)}mm,${r.mm.toFixed(2)}fr)`).join(' ')}">${p.map((r, y) => r.bs.map(b => b.html(y + 1)).join('')).join('')}</div></div>` }); livre -= h; rs = rs.slice(k); cont = true; } }
  return { corpo, n, folhas };
}
async function folhaSemana(si) {
  if (document.fonts) await Promise.all(['700 12px "Titillium Web"', '400 12px "Source Sans 3"', '700 12px "Source Sans 3"'].map(f => document.fonts.load(f).catch(() => {})));
  const escolhe = (alto, max) => { let r; for (const lin of [9, 2, 1]) for (const c of [10.5, 9.4, 8.6, 8]) for (const junta of [true, false]) { r = montarFolha(si, c, alto, junta, lin); if (r.folhas.length <= max) return r; } return montarFolha(si, 8, alto, false, 2); };
  let r = escolhe(125, 2), meia = true;
  if (r.folhas.length > 2) { const a4 = escolhe(272, 1), v = await qualFolha(r.folhas.length, a4.folhas.length); if (!v) return; if (v === 'a4') { r = a4; meia = false; } }
  const nf = r.folhas.length, um = (f, k) => `<div class="fsem${meia ? '' : ' a4'}" style="--n:${r.n};--corpo:${r.corpo}pt"><header><h1>Semana de ${semanaTxt(si)}</h1><p>${esc(obraNome())}${nf > 1 ? ', folha ' + (k + 1) + ' de ' + nf : ''}</p></header><div class="g cb"><span></span>${Array.from({ length: r.n }, (_, d) => `<b>${DIAS[d]} ${+S.somaDias(si, d).slice(8)}</b>`).join('')}</div>
    <div class="corpo">${f.map(x => x.html).join('')}</div><footer><span><i>905</i> modificado: não siga o projeto original. <em>905</em> não entrar.</span><span>Marcar no celular todo dia, até 13h15.</span></footer></div>`;
  const hs = r.folhas.map(um), por = meia ? 2 : 1; let html = ''; for (let k = 0; k < hs.length; k += por) html += `<section class="folha-papel">${hs.slice(k, k + por).join('')}</section>`;
  return Casca.imprimir(html, { folha: 'A4', margem: '0', nome: 'Semana de ' + semanaTxt(si) });
}
const qualFolha = (n, a4) => new Promise(ok => { const f = Casca.folha({ titulo: 'Folha da semana', html: `<p>São muitos serviços para duas meias folhas.</p><div class="pes"><button type="button" class="bt" data-f="meia">${n} meias folhas</button><button type="button" class="bt principal" data-f="a4">${a4 === 1 ? 'Uma A4 inteira' : a4 + ' folhas A4 inteiras'}</button></div>`, aoFechar: () => { ok(null); } }); f.el.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { f.fechar(true); ok(b.dataset.f); }); });
function escolherEmpresas(si) {
  const g = porEquipe(itensDa(si)), f = Casca.folha({ titulo: 'Folha por empreiteiro', html: `<p class="fraco">Uma folha A4 para cada equipe marcada, com os dias, os apartamentos liberados e os bloqueados.</p><button type="button" class="bt limpo" data-todos>Marcar todos</button><div class="etl">${g.map(([e, l], n) => `<label><input type="checkbox" data-n="${n}"${EQ === e ? ' checked' : ''}><span><b>${esc(eqTxt(e))}</b> <span class="fraco">${plural(l.length, 'serviço', 'serviços')}</span></span></label>`).join('')}</div><div class="pes"><button type="button" class="bt principal" data-ok>Imprimir</button></div>` });
  const cx = [...f.el.querySelectorAll('[data-n]')]; f.el.querySelector('[data-todos]').onclick = () => { const v = !cx.every(c => c.checked); cx.forEach(c => { c.checked = v; }); };
  f.el.querySelector('[data-ok]').onclick = async () => { const l = cx.filter(c => c.checked).map(c => g[+c.dataset.n]); if (!l.length) return aviso('Marque pelo menos uma equipe.'); f.fechar(true); await folhaEmpresas(si, l); };
}
async function folhaEmpresas(si, equipes) {
  const us = maisUsados(6).sort(), nomeSem = semanaTxt(si); let html = '';
  for (const [e, l] of equipes) {
    let qr = ''; try { qr = await Casca.qr(Casca.endereco('planejamento.html?obra=' + encodeURIComponent(OBRA) + '&aba=hoje&eq=' + encodeURIComponent(e)), '26mm'); } catch (x) {}
    const partes = l.flatMap(i => { const t = trecho(i), D = [0, 1, 2, 3, 4, ...((i.dias || []).includes(5) ? [5] : [])], pv = t.pavs.length ? t.pavs.slice().reverse() : [null];
      return pv.map((p, z) => { const uns = p ? (M.pavimentos.find(x => x.nome === p) || {}).unidades || [] : [], bl = t.bloq.filter(b => b.pav === p), md = t.mods.filter(m => m.pav === p), tudo = bl.some(b => !b.unidade), notas = [...bl.map(b => `<p><b>${b.unidade ? esc(b.unidade) + ': não entrar.' : 'Antes de começar:'}</b> ${esc(b.texto)}</p>`), ...md.map(m => `<p><b class="mod">${esc(m.unidade)} é modificado.</b> ${esc(m.texto.replace(/\.$/, ''))}. Ver a placa na entrada.</p>`)], cols = uns.length > 10 ? 6 : 5;
        return { alt: 18 + (nomeServ(i, t.pavs).length > 34 ? 5 : 0) + (uns.length ? 3 + Math.ceil(uns.length / cols) * 12 : 0) + notas.reduce((s, x) => s + 2.4 + Math.ceil(x.replace(/<[^>]+>/g, '').length / 75) * 5.9, 0) + (PP.diasAMais(i.texto) ? 8 : 0) + (z === pv.length - 1 ? 10 : 0), html: `<section><div class="ti"><b>${p ? esc(curto(p)) : ''}</b><h2>${esc(nomeServ(i, t.pavs))}</h2><div class="di">${D.map(k => `<span class="${(i.dias || []).includes(k) ? 'on' : ''}">${DIAS[k]} ${+S.somaDias(si, k).slice(8)}</span>`).join('')}</div></div>
          ${uns.length ? `<div class="ag" style="--c:${cols}">${uns.map(u => `<span class="${bl.some(b => b.unidade === u) ? 'b' : ''}">${esc(u)}</span>`).join('')}</div>` : ''}<div class="nt">${notas.join('')}${PP.diasAMais(i.texto) ? '<p>Continua na outra semana.</p>' : ''}</div>${z === pv.length - 1 ? '<div class="fc"><span><i></i>Feito</span><span><i></i>Não feito</span><span>Motivo nº <u></u></span></div>' : ''}</section>` }; }); });
    // cabem 240 mm de serviços por folha; a última guarda 50 mm para os motivos e a assinatura
    const topo = e.length > 26 ? 12 : 0, fl = [[]]; let h = topo; partes.forEach((p, k) => { const lim = k === partes.length - 1 ? 195 : 240; if (h + p.alt > lim && fl[fl.length - 1].length) { fl.push([]); h = topo; } fl[fl.length - 1].push(p.html); h += p.alt; });
    const pes = l.map(i => i.pessoas).find(Boolean);
    html += fl.map((f, k) => `<section class="folha-papel femp"><header><div><h1>${esc(eqTxt(e))}</h1><p>Semana de ${nomeSem}</p></div><div class="r"><b>${esc(obraNome())}</b><p>${fl.length > 1 ? 'Folha ' + (k + 1) + ' de ' + fl.length : pes ? 'Equipe: ' + esc(pes) : ''}</p></div></header><div class="lg"><span><em>000</em> liberado</span><span><em class="b">000</em> bloqueado, não entrar</span></div>${f.join('')}
      ${k === fl.length - 1 ? `<footer><div class="mt"><b>Motivos mais comuns</b>${us.map(c => `<p>${c} ${esc(PP.MOTIVOS[c])}</p>`).join('')}</div><div class="as"><div>${qr}<p>Abra no celular para ver o que mudou depois de impresso.</p></div><u></u><p>Encarregado</p></div></footer>` : ''}</section>`).join('');
  }
  return Casca.imprimir(html, { folha: 'A4', margem: '0', nome: 'Semana de ' + nomeSem + (equipes.length === 1 ? ', ' + equipes[0][0] : '') });
}

window.TUTORIAL = [
  { alvo: '.abas', titulo: 'O planejamento da obra', texto: 'Hoje mostra o que marcar no celular. Semana tem o PCP inteiro. Médio prazo e Frentes continuam como antes.' },
  { alvo: '.prz', titulo: 'Até 13h15, todo dia', texto: 'Aqui aparece quantos serviços ainda faltam marcar.' },
  { alvo: '.par', titulo: 'Um toque e está salvo', texto: 'Feito, ou não feito com o motivo. Quando o mestre marca que terminou, a Engenharia confirma.' },
  { alvo: '[data-aba=reuniao]', titulo: 'Reunião de sexta', texto: 'O site junta o que sobrou, o que continua e o que começa. Depois é só passar para o sistema da empresa.' }
];
})();
