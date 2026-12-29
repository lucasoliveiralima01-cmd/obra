/* =====================================================================
   Placa da área de risco e cartaz do andar: só monta o papel (HTML pronto para
   Casca.imprimir). Quem chama é o risco.js, com os dados já lidos.

   Os textos de proteção são da Segurança da obra: ficam em config/protecoes
   (por tipo de risco) e, se a área tiver os seus, em area.placa. SUGESTAO é só um
   ponto de partida para ela conferir e editar: nada daqui vai para o papel sem ser salvo.
   ===================================================================== */
(function (raiz) {
'use strict';
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EPI = { capacete: 'Capacete', botina: 'Botina', oculos: 'Óculos', luva: 'Luva', auricular: 'Protetor auricular', respirador: 'Respirador', cinto: 'Cinto de segurança' };
const SUGESTAO = {
  fis: { epi: ['auricular'], texto: ['Use o protetor auricular enquanto a máquina estiver ligada.', 'Faça pausas na sombra e beba água.'] },
  qui: { epi: ['respirador', 'oculos', 'luva'], texto: ['Abra os sacos devagar, para levantar menos poeira.', 'Caiu produto no olho ou na pele? Lave com água limpa e chame a Segurança.'] },
  bio: { epi: ['luva', 'botina'], texto: ['Lave as mãos antes de comer e de beber água.', 'Não deixe água parada nem lixo aberto.'] },
  erg: { epi: ['luva', 'botina'], texto: ['Peso grande? Peça ajuda ou use o carrinho.', 'Dobre os joelhos e mantenha as costas retas ao levantar.'] },
  aci: { epi: ['capacete', 'botina', 'oculos'], texto: ['Desligue e tire da tomada antes de limpar ou consertar.', 'Não tire as proteções das máquinas.'] }
};
const GRAU = { P: 'pequeno', M: 'médio', G: 'grande' }, ORD = { P: 0, M: 1, G: 2 };
const linhas = t => [...new Set((Array.isArray(t) ? t : String(t || '').split('\n')).map(x => String(x).trim()).filter(Boolean))];
// o que vale para a área: os textos dela ou, sem eles, os da lista para cada tipo de risco que ela tem
function protecoes(area, lista) {
  if (area.placa) return { epi: (area.placa.epi || []).filter(k => EPI[k]), texto: linhas(area.placa.texto), de: 'area' };
  const por = (lista && lista.porRisco) || {}, g = [...new Set((area.riscos || []).slice().sort((a, b) => ORD[b.i] - ORD[a.i]).map(r => r.g))].map(k => por[k]).filter(Boolean);
  return { epi: Object.keys(EPI).filter(k => g.some(x => (x.epi || []).includes(k))), texto: linhas(g.flatMap(x => x.texto || [])), de: g.length ? 'lista' : '' };
}
const ordenados = area => (area.riscos || []).filter(r => ORD[r.i] != null).slice().sort((a, b) => ORD[b.i] - ORD[a.i]);   // empate: a ordem em que a Segurança escreveu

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
let nEpi = 0;   // o recorte do círculo precisa de um nome só dele em cada desenho
const desenhoEpi = k => { const n = 'epi' + nEpi++; return `<svg viewBox="0 0 100 100" aria-hidden="true"><clipPath id="${n}"><circle cx="50" cy="50" r="47"/></clipPath><circle cx="50" cy="50" r="50" fill="var(--ob)"/><g fill="#fff" clip-path="url(#${n})">${SIM[k]}</g></svg>`; };

/* ---------------- papel ---------------- */
const TRI = '<svg class="tri" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5L22 20.5H2z"/><path d="M12 9.5v5"/><path d="M12 17.5v.01" stroke-width="2.3"/></svg>';
const CINZA = { G: '#000', M: '#777', P: '#ddd' };
const bola = (r, cor, GBY, t) => `<i style="background:${cor ? GBY[r.g].c : CINZA[r.i]};width:${t};height:${t}"></i>`;
const nomeRisco = (r, GBY) => r.ag ? r.ag : 'Risco ' + GBY[r.g].n.toLowerCase(), GRUPO = { Acidentes: 'Acidente' };
const deTipo = (r, GBY) => GRUPO[GBY[r.g].n] || GBY[r.g].n;
// d: { obra, pav, area, prot, GBY, cor, contato:{nome,tel}, qr, data }
function placa(d) {
  const [um, ...mais] = ordenados(d.area), p = d.prot;
  return `<section class="folha-papel placa ${d.folha === 'A3' ? 'a3' : ''} ${d.cor ? 'cor' : ''}"><div class="fl"><header>${TRI}<div><h1>${esc(d.area.titulo || 'Área de risco')}</h1><p>${esc(d.obra)}, ${esc(d.pav)}</p></div></header>
  <div class="meio"><section class="ri">${um ? `<div class="G">${bola(um, d.cor, d.GBY, { P: '20mm', M: '27mm', G: '34mm' }[um.i])}<div><b>${esc(nomeRisco(um, d.GBY))}</b><span>${deTipo(um, d.GBY)}, risco ${GRAU[um.i].toUpperCase()}</span></div></div>` : '<div class="G"><div><b>Riscos ainda não avaliados</b></div></div>'}
  ${mais.length ? `<div class="pq">${mais.map(r => `<div>${bola(r, d.cor, d.GBY, { P: '8mm', M: '10.5mm', G: '13mm' }[r.i])}<div><b>${esc(nomeRisco(r, d.GBY))}</b><span>${deTipo(r, d.GBY)}, ${GRAU[r.i]}</span></div></div>`).join('')}</div>` : ''}</section>
  ${p.epi.length ? `<section class="ob"><h2>Só entre usando</h2><div>${p.epi.map(k => `<figure>${desenhoEpi(k)}<figcaption>${EPI[k]}</figcaption></figure>`).join('')}</div></section>` : ''}
  ${p.texto.length ? `<section class="co"><ol>${p.texto.map(t => `<li>${esc(t)}</li>`).join('')}</ol></section>` : ''}</div>
  ${pe(d)}</div></section>`;
}
const pe = d => `<footer>${d.contato && (d.contato.nome || d.contato.tel) ? `<div><span>Segurança do trabalho</span><b>${esc([d.contato.nome, d.contato.tel].filter(Boolean).join(', '))}</b></div>` : ''}<div><span>Emergência</span><b>SAMU 192</b></div><div class="q">${d.qr || ''}<p>Mapa completo${d.data ? `<br>${esc(d.data)}` : ''}<span data-folha></span></p></div></footer>`;
// um bloco do cartaz: número igual ao do desenho, os riscos e a proteção daquela área
const blocoCartaz = (d, a, n, prot) => `<article class="area"><i class="nr">${n}</i><div><h3>${esc(a.titulo || 'Área sem título')}</h3><p>${ordenados(a).map(r => `<span class="r">${bola(r, d.cor, d.GBY, { P: '4mm', M: '5.5mm', G: '7mm' }[r.i])}${esc(nomeRisco(r, d.GBY))} (${deTipo(r, d.GBY).toLowerCase()}, ${GRAU[r.i]})</span>`).join('') || 'Riscos ainda não avaliados'}</p>${prot.epi.length ? `<p><b>Use:</b> ${esc(prot.epi.map(k => EPI[k].toLowerCase()).join(', '))}.</p>` : ''}${prot.texto.map(t => `<p>${esc(t)}</p>`).join('')}</div></article>`;
const cabCartaz = d => n => `<header>${TRI}<div><h1>Riscos: ${esc(d.pav)}</h1><p>${esc(d.obra)}</p></div></header>${n ? '' : `<img class="planta" src="${d.img}" alt="">`}`;
const api = { EPI, SUGESTAO, protecoes, ordenados, linhas, placa, pe, blocoCartaz, cabCartaz, desenhoEpi };
if (typeof module !== 'undefined') module.exports = api; else raiz.Placa = api;
})(typeof window !== 'undefined' ? window : this);
