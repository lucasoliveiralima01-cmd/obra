/* =====================================================================
   Placa da área de risco e cartaz do andar: só monta o papel (HTML pronto para
   Casca.imprimir). Quem chama é o risco.js, com os dados já lidos.

   Os textos de proteção são da Segurança da obra: ficam em config/protecoes
   (por tipo de risco) e, se a área tiver os seus, em area.placa. SUGESTAO é só um
   ponto de partida para ela conferir e editar: nada daqui vai para o papel sem ser salvo.

   Placa editada fica em area.placa.blocos, na ordem do papel. Cada parte tirada continua
   lá com "fora", para poder voltar. Texto que ninguém mudou não é guardado: segue o mapa.
     s 'img' é um ícone que a pessoa trouxe: { s: 'img', asset, nome, forma: 'c' em círculo ou '' como veio }
     cab    { titulo?, sub? }                 sim    { t, itens: [{ s, nome? }] }
     riscos { itens: [{ g, ag, i, nome?, det? }] }   passos { t?, itens: [{ t }] }
     livre  { t, texto }      img { asset, leg, tam }      rod { itens: [{ c?, r?, v? }] }
   placa.deitada: folha em paisagem; sozinha (sem blocos) só muda a folha e os textos seguem a lista.
   epi e texto continuam gravados ao lado, para o cartaz e para quem lê do jeito antigo.
   ===================================================================== */
(function (raiz) {
'use strict';
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EPI = { capacete: 'Capacete', botina: 'Botina', oculos: 'Óculos', luva: 'Luva', auricular: 'Protetor auricular', respirador: 'Respirador', cinto: 'Cinto de segurança' };
const SUGESTAO = {
  fis: { epi: ['auricular'], texto: ['Use o protetor auricular enquanto a máquina estiver ligada.', 'Faça pausas na sombra e beba água.'] },
  qui: { epi: ['respirador', 'oculos', 'luva'], texto: ['Caiu produto no olho ou na pele? Lave com água limpa e chame a Segurança.', 'Abra os sacos devagar, para levantar menos poeira.'] },
  bio: { epi: ['luva', 'botina'], texto: ['Lave as mãos antes de comer e de beber água.', 'Não deixe água parada nem lixo aberto.'] },
  erg: { epi: ['luva', 'botina'], texto: ['Peso grande? Peça ajuda ou use o carrinho.', 'Dobre os joelhos e mantenha as costas retas ao levantar.'] },
  aci: { epi: ['capacete', 'botina', 'oculos'], texto: ['Desligue e tire da tomada antes de limpar ou consertar.', 'Não tire as proteções das máquinas.'] }
};
const GRAU = { P: 'pequeno', M: 'médio', G: 'grande' }, ORD = { P: 0, M: 1, G: 2 };
const linhas = t => [...new Set((Array.isArray(t) ? t : String(t || '').split('\n')).map(x => String(x).trim()).filter(Boolean))];
// o que vale para a área: os textos dela ou, sem eles, os da lista para cada tipo de risco que ela tem
function protecoes(area, lista) {
  if (area.placa && area.placa.blocos) { const b = area.placa.blocos.filter(x => !x.fora), sim = b.filter(x => x.k === 'sim').flatMap(x => vivos(x.itens)).filter(ehUso);
    return { epi: sim.map(x => x.s).filter(k => EPI[k]), nomes: sim.map(nomeSim).filter(Boolean), texto: linhas(b.filter(x => x.k === 'passos').flatMap(x => vivos(x.itens).map(i => i.t))), de: 'area' }; }
  if (area.placa && (area.placa.epi || area.placa.texto)) return { epi: (area.placa.epi || []).filter(k => EPI[k]), texto: linhas(area.placa.texto), de: 'area' };
  const por = (lista && lista.porRisco) || {}, g = [...new Set((area.riscos || []).slice().sort((a, b) => ORD[b.i] - ORD[a.i]).map(r => r.g))].map(k => por[k]).filter(Boolean);
  return { epi: Object.keys(EPI).filter(k => g.some(x => (x.epi || []).includes(k))), texto: linhas(g.flatMap(x => x.texto || [])), vez: linhas([0, 1, 2, 3].flatMap(n => g.map(x => linhas(x.texto)[n]).filter(Boolean))), de: g.length ? 'lista' : '' };
}
const ordenados = area => (area.riscos || []).filter(r => ORD[r.i] != null).slice().sort((a, b) => ORD[b.i] - ORD[a.i]);   // empate: a ordem em que a Segurança escreveu

/* ---------------- a placa em partes ---------------- */
const vivos = l => (l || []).filter(x => !x.fora);
// a placa sai com 4 instruções grandes: a primeira de cada tipo de risco, depois a segunda; as outras ficam fora, para pôr de volta
const CABEM = 4, passos = p => { const v = p.vez ? p.vez.slice(0, CABEM) : p.texto; return [...v, ...p.texto.filter(t => !v.includes(t))].map(t => v.includes(t) ? { t } : { t, fora: true }); };
// o mesmo risco escrito duas vezes na área continua sendo dois
const comChave = l => { const n = {}; return (l || []).map(r => { const k = r.g + '|' + String(r.ag || '').trim().toLowerCase(); n[k] = (n[k] || 0) + 1; return [k + '|' + n[k], r]; }); };
const montar = (area, p) => [{ k: 'cab' }, { k: 'riscos', itens: ordenados(area).map(r => ({ g: r.g, ag: r.ag || '', i: r.i })) }, { k: 'sim', t: 'Só entre usando', itens: p.epi.map(s => ({ s })) }, { k: 'passos', itens: passos(p) }, { k: 'rod', itens: [{ c: 'seg' }, { c: 'eme' }] }];
// a sugestão: a lista da Segurança ou, se ela não escreveu nada destes riscos, o ponto de partida
const sugestao = (area, lista) => { const a = { riscos: area.riscos }, p = protecoes(a, lista); return p.de ? { blocos: montar(area, p), daLista: true } : { blocos: montar(area, protecoes(a, { porRisco: SUGESTAO })), daLista: false }; };
/* A placa como ela sai hoje, com o que mudou no mapa depois da edição. Risco novo entra sempre, mesmo se a parte dos
   riscos foi tirada; risco que saiu do mapa fica na placa e é avisado, porque alguém pode ter escrito nele. */
function atual(area, lista) {
  const pl = area.placa; if (!pl || !pl.blocos) return { blocos: montar(area, protecoes(area, lista)), mudou: [] };
  const blocos = JSON.parse(JSON.stringify(pl.blocos)), mudou = [], mapa = new Map(comChave(ordenados(area))), nome = r => r.ag || 'Risco sem nome', novos = [];
  let b = blocos.find(x => x.k === 'riscos'); if (!b) blocos.splice(1, 0, b = { k: 'riscos', itens: [] });
  for (const [k, it] of comChave(b.itens)) { const r = mapa.get(k); mapa.delete(k);
    if (!r) { if (!it.fica) { mudou.push(`Saiu do mapa: ${nome(it)}. Continua na placa.`); it.saiu = true; } }
    else if (r.i !== it.i) { mudou.push(`${nome(it)}: era risco ${GRAU[it.i]}, agora é ${GRAU[r.i]}.${it.det != null ? ' Confira o texto que está na placa.' : ''}`); it.i = r.i; } }
  for (const r of mapa.values()) { mudou.push(`Risco novo: ${nome(r)} (${GRAU[r.i]}). Já entrou na placa.`); novos.push({ g: r.g, ag: r.ag || '', i: r.i, novo: true }); }
  if (novos.length) { if (b.fora) { delete b.fora; b.itens.forEach(x => { x.fora = true; }); } b.itens.push(...novos); }
  const c = blocos.find(x => x.k === 'cab'); if (c && c.titulo != null && c.de != null && c.de !== (area.titulo || '')) mudou.push(`O nome da área mudou de "${c.de}" para "${area.titulo || ''}".`);
  return { blocos, mudou };
}
// o que vai para o banco: sem as marcas de tela, com o grau e o nome da área de agora (quem salva já conferiu)
function gravavel(area, blocos) {
  const bl = blocos.filter(b => !(b.k === 'livre' && !b.fora && !b.t && !b.texto)).map(b => { const n = Object.assign({}, b); if (b.itens) n.itens = b.itens.filter(x => b.k !== 'passos' || String(x.t || '').trim()).map(x => { const y = Object.assign({}, x); if (y.saiu) y.fica = true; delete y.saiu; delete y.novo; return y; }); if (b.k === 'cab') { if (b.titulo != null) n.de = area.titulo || ''; else delete n.de; } return n; });
  const p = protecoes({ placa: { blocos: bl } }); return { epi: p.epi, texto: p.texto, blocos: bl };
}

/* ---------------- desenhos de proteção ---------------- */
const ombro = '<path d="M14 96C16 78 34 77 41 73V64H59V73C66 77 84 78 86 96Z"/>', cab = '<ellipse cx="50" cy="46" rx="19" ry="25"/>';
const LUVA = '<path d="M8 46V22a4 4 0 0 1 8 0V40h1.5V14a4 4 0 0 1 8 0V40H27V12a4 4 0 0 1 8 0V40h1.5V18a4 4 0 0 1 8 0V48c5-5 9-7 12-4 2 2-1 5-4 9L44.5 66V74H12V64C9 58 8 52 8 46Z"/><path d="M12 78H44.5V88H12Z"/>';
const SIM = {
  respirador: ombro + cab + '<g fill="var(--ob)" stroke="#fff" stroke-width="2.5"><path d="M30 50L50 43 70 50 67 65Q50 80 33 65Z"/></g><circle cx="50" cy="60" r="5.5"/><path d="M31 51L31 36M69 51L69 36" stroke="var(--ob)" stroke-width="2.5"/>',
  oculos: ombro + cab + '<g fill="#fff" stroke="var(--ob)" stroke-width="4.5"><rect x="32" y="36" width="16" height="14" rx="5"/><rect x="52" y="36" width="16" height="14" rx="5"/></g><path d="M48 42h4M31 41h-2M69 41h2" stroke="var(--ob)" stroke-width="4"/>',
  auricular: ombro + cab + '<path d="M27 44C25 10 75 10 73 44" fill="none" stroke="var(--ob)" stroke-width="11"/><path d="M27 44C25 10 75 10 73 44" fill="none" stroke="#fff" stroke-width="5"/><g stroke="var(--ob)" stroke-width="3"><rect x="19" y="37" width="14" height="24" rx="6"/><rect x="67" y="37" width="14" height="24" rx="6"/></g>',
  capacete: ombro + '<ellipse cx="50" cy="50" rx="18" ry="22"/><path d="M24 42C24 8 76 8 76 42Z" stroke="var(--ob)" stroke-width="4"/><path d="M18 40H82V47H18Z" stroke="var(--ob)" stroke-width="2"/><path d="M43 40V18M57 40V18" stroke="var(--ob)" stroke-width="3"/>',
  luva: `<g transform="translate(13 24) scale(.58)">${LUVA}</g><g transform="translate(87 24) scale(-.58 .58)">${LUVA}</g>`,
  botina: '<path d="M31 18H55V48C58 58 79 57 82 70V74H31Z"/><path d="M31 78H82V85H50V82H44V85H31Z"/><path d="M36 26h12M36 34h12" stroke="var(--ob)" stroke-width="3"/>',
  cinto: '<ellipse cx="50" cy="19" rx="10" ry="12"/><path d="M32 36H68L74 66 66 67 63 52V92H53V72H47V92H37V52L34 67 26 66Z"/><path d="M39 36L60 62M61 36L40 62M37 63H63M41 64L44 78M59 64L56 78" fill="none" stroke="var(--ob)" stroke-width="4"/><path d="M50 48L88 10" fill="none" stroke="#fff" stroke-width="3"/>'
};
// símbolos que se podem acrescentar: m = moldura (obr: círculo cheio, manda; pro: círculo cortado, proíbe; ate: triângulo, avisa)
const CHAMA = '<path d="M51 34C54 46 68 52 66 67 65 77 58 83 50 83 41 83 34 77 35 67 36 59 42 57 42 48 47 51 49 55 49 59 53 52 53 43 51 34Z"/>', gente = (x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})">`;
const MAIS = {
  facial: { n: 'Protetor facial', m: 'obr', d: ombro + cab + '<path d="M29 34H71V62Q50 78 29 62Z" stroke="var(--ob)" stroke-width="4"/><path d="M27 32C29 14 71 14 73 32" fill="none" stroke="var(--ob)" stroke-width="7"/><path d="M27 32C29 14 71 14 73 32" fill="none" stroke="#fff" stroke-width="3"/>' },
  colete: { n: 'Colete refletivo', m: 'obr', d: '<path d="M27 26L41 18Q50 34 59 18L73 26 70 46 74 84H26L30 46Z"/><path d="M50 32V84M28 58H72M27 72H73" stroke="var(--ob)" stroke-width="4" fill="none"/>' },
  avental: { n: 'Avental', m: 'obr', d: '<path d="M36 32H64V46Q66 54 76 56V84H24V56Q34 54 36 46Z"/><path d="M38 32C38 10 62 10 62 32" fill="none" stroke="#fff" stroke-width="4"/><path d="M38 64H62V76H38Z" fill="none" stroke="var(--ob)" stroke-width="3"/>' },
  maos: { n: 'Lave as mãos', m: 'obr', d: `<path d="M22 20H52V14H60V20H64Q72 20 72 28V36H62V31H22Z"/><path d="M67 40q-6 9 0 11 6-2 0-11ZM56 44q-5 8 0 10 5-2 0-10Z"/><g transform="translate(26 88) rotate(-90) scale(.42)">${LUVA}</g>` },
  desligar: { n: 'Desligue antes de mexer', m: 'obr', d: '<path d="M32 40H68V54Q68 66 56 67V76H44V67Q32 66 32 54Z"/><path d="M41 40V24M59 40V24" stroke="#fff" stroke-width="7" stroke-linecap="round"/><path d="M50 74V92" stroke="#fff" stroke-width="5"/>' },
  geral: { n: 'Proteção', m: 'obr', d: '<path d="M42 18H58L55 60H45Z"/><circle cx="50" cy="75" r="8"/>' },
  fumar: { n: 'Não fume', m: 'pro', d: '<path d="M18 52H60V62H18ZM63 52H68V62H63ZM71 52H76V62H71Z"/><path d="M73 46C75 36 63 38 65 26" fill="none" stroke="#000" stroke-width="4"/>' },
  fogo: { n: 'Não acenda fogo', m: 'pro', d: gente(0, -9, 1) + CHAMA + '</g>' },
  entrar: { n: 'Entrada proibida', m: 'pro', d: '<circle cx="50" cy="24" r="8"/><path d="M36 35H64V60H58V82H51.5V62H48.5V82H42V60H36Z"/>' },
  mexer: { n: 'Não ligue nem mexa', m: 'pro', d: `<g transform="translate(24 20) scale(.7)">${LUVA}</g>` },
  celular: { n: 'Não use o celular', m: 'pro', d: '<rect x="36" y="20" width="28" height="60" rx="5"/><path d="M40 28H60V68H40Z" fill="#fff"/><circle cx="50" cy="74" r="2.5" fill="#fff"/>' },
  atencao: { n: 'Atenção', m: 'ate', d: '<path d="M44 34H56L53 65H47Z"/><circle cx="50" cy="75" r="5.5"/>' },
  carga: { n: 'Carga suspensa', m: 'ate', d: '<path d="M50 28V42M50 42L34 60M50 42L66 60" fill="none" stroke="#000" stroke-width="4"/><path d="M29 60H71V80H29Z"/>' },
  piso: { n: 'Piso escorregadio', m: 'ate', d: '<circle cx="60" cy="41" r="5.5"/><path d="M56 48L44 62M44 62L58 66 62 77M44 62L32 72M54 51L66 56M54 51L42 48" fill="none" stroke="#000" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M24 83h52" stroke="#000" stroke-width="3.5"/>' },
  choque: { n: 'Risco de choque', m: 'ate', d: '<path d="M55 30L35 60H48L41 83 67 51H53L61 30Z"/>' },
  queda: { n: 'Risco de queda', m: 'ate', d: '<path d="M20 62H42V84H20Z"/><circle cx="66" cy="50" r="5.5"/><path d="M61 55L50 63M50 63L42 54M50 63L56 75M59 57L70 66M59 57L54 46" fill="none" stroke="#000" stroke-width="5" stroke-linecap="round"/>' },
  objetos: { n: 'Queda de materiais', m: 'ate', d: '<path d="M46 26L56 29 53 39 43 36ZM58 43L67 40 70 49 61 52ZM36 44L45 43 46 52 37 53Z"/><path d="M41 67a10 10 0 0 1 20 0ZM36 67H66V71H36ZM34 84Q36 75 51 75T68 84Z"/>' },
  inflamavel: { n: 'Inflamável', m: 'ate', d: CHAMA },
  maquina: { n: 'Peças em movimento', m: 'ate', d: '<g fill="none" stroke="#000"><circle cx="43" cy="66" r="9" stroke-width="6"/><circle cx="43" cy="66" r="14" stroke-width="5" stroke-dasharray="5.5 5.5"/><circle cx="62" cy="48" r="5.5" stroke-width="5"/><circle cx="62" cy="48" r="9.5" stroke-width="4.5" stroke-dasharray="4.26 4.26"/></g>' },
  toxico: { n: 'Produto tóxico', m: 'ate', d: '<path d="M50 32C38 32 34 40 35 49 35 55 41 56 42 61V66H58V61C59 56 65 55 65 49 66 40 62 32 50 32Z"/><g fill="#fff"><circle cx="43.5" cy="48" r="4"/><circle cx="56.5" cy="48" r="4"/><path d="M50 53l3 6h-6z"/></g><path d="M31 70L69 82M69 70L31 82" stroke="#000" stroke-width="5" stroke-linecap="round"/>' }
};
const GRUPOS = [['obr', 'Obrigatório'], ['pro', 'Proibido'], ['ate', 'Atenção']], ehObr = s => !!EPI[s] || !MAIS[s] || MAIS[s].m === 'obr', ehUso = x => x.s === 'img' ? !/^(n[ãa]o|nunca|proibid|cuidado|aten[çc][ãa]o|perigo|risco)/i.test((x.nome || '').trim()) : ehObr(x.s);   // no ícone próprio, o nome diz se é coisa de usar
const desenho = (x, img) => { if (x.s !== 'img') return desenhoEpi(x.s); const u = img && img.get(chaveIcone(x)); return `<span class="ic ${x.forma === 'c' ? 'c' : ''} ${u ? u.cls : ''}" data-ic="${esc(chaveIcone(x))}">${u ? `<img src="${esc(u.src)}" alt="">` : ''}</span>`; };
const chaveIcone = x => x.asset + '|' + (x.forma || ''), SO = 'Só entre usando', tituloSim = b => b.t === SO && vivos(b.itens).some(x => !ehUso(x)) ? 'Nesta área' : b.t;   // "só entre usando: não fume" não faria sentido
const nomeSim = x => x.nome || (x.s === 'img' ? '' : EPI[x.s] || (MAIS[x.s] || MAIS.geral).n);
const simbolos = m => m === 'obr' ? [...Object.keys(EPI), ...Object.keys(MAIS).filter(k => MAIS[k].m === m)] : Object.keys(MAIS).filter(k => MAIS[k].m === m);
let nEpi = 0;   // o recorte do círculo precisa de um nome só dele em cada desenho
function desenhoEpi(k) {
  const x = MAIS[k] || (SIM[k] ? null : MAIS.geral), m = x ? x.m : 'obr', d = x ? x.d : SIM[k], n = 'epi' + nEpi++, svg = t => `<svg viewBox="0 0 100 100" class="s-${m}" aria-hidden="true">${t}</svg>`;
  if (m === 'pro') return svg(`<circle cx="50" cy="50" r="50" fill="#fff"/><g fill="#000">${d}</g><path d="M18 18L82 82" stroke="#fff" stroke-width="13"/><g fill="none" stroke="var(--pr)" stroke-width="8.5"><circle cx="50" cy="50" r="45"/><path d="M18 18L82 82"/></g>`);
  if (m === 'ate') return svg(`<path d="M50 7L96 89H4Z" fill="var(--tp)" stroke="#000" stroke-width="7" stroke-linejoin="round"/><g fill="#000" transform="translate(9 9) scale(.82 .87)">${d}</g>`);
  return svg(`<clipPath id="${n}"><circle cx="50" cy="50" r="47"/></clipPath><circle cx="50" cy="50" r="50" fill="var(--ob)"/><g fill="#fff" clip-path="url(#${n})">${d}</g>`);
}

/* ---------------- papel ---------------- */
const TRI = '<svg class="tri" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5L22 20.5H2z"/><path d="M12 9.5v5"/><path d="M12 17.5v.01" stroke-width="2.3"/></svg>';
const CINZA = { G: '#000', M: '#777', P: '#ddd' };
const bola = (r, cor, GBY, t) => `<i style="background:${cor ? GBY[r.g].c : CINZA[r.i]};width:${t};height:${t}"></i>`;
const nomeRisco = (r, GBY) => r.ag ? r.ag : 'Risco ' + GBY[r.g].n.toLowerCase(), GRUPO = { Acidentes: 'Acidente' };
const deTipo = (r, GBY) => GRUPO[GBY[r.g].n] || GBY[r.g].n;
// textos de cada parte: o que a pessoa escreveu ou, se não escreveu, o que o mapa e a lista dizem
const textoRisco = (x, GBY, grande) => ({ nome: x.nome != null ? x.nome : nomeRisco(x, GBY), det: x.det != null ? x.det : deTipo(x, GBY) + (grande ? ', risco ' + GRAU[x.i].toUpperCase() : ', ' + GRAU[x.i]) });
const contatoDe = d => d.contato ? [d.contato.nome, d.contato.tel].filter(Boolean).join(', ') : '';
const textoRod = (x, d) => ({ r: x.r != null ? x.r : x.c === 'seg' ? 'Segurança do trabalho' : x.c === 'eme' ? 'Emergência' : '', v: x.v != null ? x.v : x.c === 'seg' ? contatoDe(d) : x.c === 'eme' ? 'SAMU 192' : '' });
const textoCab = (b, d) => ({ titulo: b.titulo != null ? b.titulo : d.area.titulo || 'Área de risco', sub: b.sub != null ? b.sub : d.obra + ', ' + d.pav });
/* d: { obra, pav, area, blocos, GBY, cor, folha, contato: { nome, tel }, qr, data, img: Map do arquivo para a imagem pronta }
   data-p diz qual parte é (bloco ou bloco.item): serve para tocar na placa e para dizer o que não coube */
function placa(d) {
  const partes = d.blocos.map((b, n) => ({ b, n, l: (b.itens || []).map((x, i) => ({ x, p: n + '.' + i })).filter(o => !o.x.fora) })).filter(o => !o.b.fora), h2 = b => b.t ? `<h2>${esc(b.t)}</h2>` : '';
  const M = {
    riscos: ({ n, l }) => { const [um, ...mais] = l, T = (o, g) => textoRisco(o.x, d.GBY, g);
      return `<section class="ri" data-p="${n}">${um ? `<div class="G" data-p="${um.p}">${bola(um.x, d.cor, d.GBY, { P: '20mm', M: '27mm', G: '34mm' }[um.x.i])}<div><b>${esc(T(um, 1).nome)}</b><span>${esc(T(um, 1).det)}</span></div></div>` : ordenados(d.area).length ? '' : '<div class="G"><div><b>Riscos ainda não avaliados</b></div></div>'}
      ${mais.length ? `<div class="pq">${mais.map(o => `<div data-p="${o.p}">${bola(o.x, d.cor, d.GBY, { P: '8mm', M: '10.5mm', G: '13mm' }[o.x.i])}<div><b>${esc(T(o).nome)}</b><span>${esc(T(o).det)}</span></div></div>`).join('')}</div>` : ''}</section>`; },
    sim: ({ b, n, l }) => l.length ? `<section class="ob${l.some(o => ehUso(o.x)) ? '' : ' av'}${l.length === 7 ? ' sete' : l.length === 8 ? ' oito' : ''}" data-p="${n}">${h2({ t: tituloSim(b) })}<div>${l.map(o => `<figure data-p="${o.p}">${desenho(o.x, d.img)}<figcaption>${esc(nomeSim(o.x))}</figcaption></figure>`).join('')}</div></section>` : '',
    passos: ({ b, n, l }) => l.length ? `<section class="co" data-p="${n}">${h2(b)}<ol>${l.map(o => `<li data-p="${o.p}"><span>${esc(o.x.t)}</span></li>`).join('')}</ol></section>` : '',
    livre: ({ b, n }) => b.t || b.texto ? `<section class="li" data-p="${n}">${h2(b)}${b.texto ? `<p>${esc(b.texto)}</p>` : ''}</section>` : '',
    img: ({ b, n }) => { const u = d.img && d.img.get(b.asset); return `<figure class="im ${/^[pmg]$/.test(b.tam) ? b.tam : 'm'}" data-p="${n}">${u ? `<img src="${esc(u)}" alt="">` : '<p class="sem">A imagem não carregou</p>'}${b.leg ? `<figcaption>${esc(b.leg)}</figcaption>` : ''}</figure>`; } };
  // deitada: riscos e proteções de um lado, o que fazer do outro; faltando um lado, o outro toma a folha
  const faz = l => l.map(o => M[o.b.k] ? M[o.b.k](o) : '').join(''), lados = d.deitada ? [faz(partes.filter(o => ['riscos', 'sim'].includes(o.b.k))), faz(partes.filter(o => !['riscos', 'sim'].includes(o.b.k)))].filter(Boolean) : [faz(partes)];
  const cab = partes.find(o => o.b.k === 'cab'), rod = partes.find(o => o.b.k === 'rod'), C = cab && textoCab(cab.b, d);
  return `<section class="folha-papel placa ${d.deitada ? 'deit' : ''} ${d.folha === 'A3' ? 'a3' : ''} ${d.cor ? 'cor' : ''}"><div class="fl">${cab ? `<header data-p="${cab.n}">${TRI}<div><h1>${esc(C.titulo)}</h1><p>${esc(C.sub)}</p></div></header>` : ''}
  <div class="meio">${lados.map(h => `<div class="col">${h}</div>`).join('')}</div>
  ${rod ? pe(d, rod) : ''}</div></section>`;
}
const pe = (d, rod) => `<footer${rod ? ` data-p="${rod.n}"` : ''}>${(rod ? rod.l : [{ x: { c: 'seg' } }, { x: { c: 'eme' } }]).map(o => [textoRod(o.x, d), o.p]).filter(([t]) => t.v).map(([t, p]) => `<div${p ? ` data-p="${p}"` : ''}><span>${esc(t.r)}</span><b>${esc(t.v)}</b></div>`).join('')}<div class="q">${d.qr || ''}<p>Mapa completo${d.data ? `<br>${esc(d.data)}` : ''}<span data-folha></span></p></div></footer>`;
// um bloco do cartaz: número igual ao do desenho, os riscos e a proteção daquela área
const blocoCartaz = (d, a, n, prot) => `<article class="area"><i class="nr">${n}</i><div><h3>${esc(a.titulo || 'Área sem título')}</h3><p>${ordenados(a).map(r => `<span class="r">${bola(r, d.cor, d.GBY, { P: '4mm', M: '5.5mm', G: '7mm' }[r.i])}${esc(nomeRisco(r, d.GBY))} (${deTipo(r, d.GBY).toLowerCase()}, ${GRAU[r.i]})</span>`).join('') || 'Riscos ainda não avaliados'}</p>${(prot.nomes || prot.epi).length ? `<p><b>Use:</b> ${esc((prot.nomes || prot.epi.map(k => EPI[k])).map(t => t.charAt(0).toLowerCase() + t.slice(1)).join(', '))}.</p>` : ''}${prot.texto.map(t => `<p>${esc(t)}</p>`).join('')}</div></article>`;
const cabCartaz = d => n => `<header>${TRI}<div><h1>Riscos: ${esc(d.pav)}</h1><p>${esc(d.obra)}</p></div></header>${n ? '' : `<img class="planta" src="${d.img}" alt="">`}`;
const api = { MAIS, desenho, chaveIcone, tituloSim, SO, GRUPOS, simbolos, ehObr, nomeSim, vivos, atual, sugestao, gravavel, textoRisco, textoRod, textoCab, EPI, SUGESTAO, protecoes, ordenados, linhas, placa, pe, blocoCartaz, cabCartaz, desenhoEpi };
if (typeof module !== 'undefined') module.exports = api; else raiz.Placa = api;
})(typeof window !== 'undefined' ? window : this);
