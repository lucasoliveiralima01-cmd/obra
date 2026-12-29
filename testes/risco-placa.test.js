/* Placa da área: sugestão, partes editadas, o que o mapa mudou depois, e o que vai para o banco. */
'use strict';
const test = require('node:test'), assert = require('node:assert'), P = require('../novo/risco-placa.js');
const GBY = { fis: { n: 'Físico', c: '#0a0' }, qui: { n: 'Químico', c: '#f00' }, aci: { n: 'Acidentes', c: '#00f' } }, area = o => Object.assign({ titulo: 'Central', riscos: [{ g: 'fis', i: 'P', ag: 'Ruído' }, { g: 'qui', i: 'G', ag: 'Poeira' }] }, o);
const papel = (a, bl) => P.placa({ obra: 'Obra', pav: 'Térreo', area: a, blocos: bl || P.atual(a, null).blocos, GBY, contato: { nome: 'Fulana', tel: '9' }, img: new Map() });
const salva = (a, muda) => { const b = P.atual(a, null).blocos; muda(b); return Object.assign({}, a, { placa: P.gravavel(a, b) }); }, parte = (b, k) => b.find(x => x.k === k);

test('sem nada escrito a placa não inventa proteção; a sugestão vem da lista da Segurança, se houver', () => {
  assert.deepEqual(parte(P.atual(area(), null).blocos, 'sim').itens, []); assert.equal(P.sugestao(area(), null).daLista, false); assert(parte(P.sugestao(area(), null).blocos, 'passos').itens.length > 1);
  const s = P.sugestao(area(), { porRisco: { fis: { epi: ['auricular'], texto: ['Só isto.'] } } }); assert.equal(s.daLista, true); assert.deepEqual(parte(s.blocos, 'passos').itens, [{ t: 'Só isto.' }]);
});
test('placa gravada do jeito antigo continua valendo', () => { const h = papel(area({ placa: { epi: ['luva'], texto: ['Antiga <b>'] } })); assert(/Luva/.test(h) && /Antiga &lt;b&gt;/.test(h)); });
test('texto escrito fica; o que ninguém mudou segue o mapa; tirar guarda para voltar', () => {
  const a = salva(area(), b => { parte(b, 'riscos').itens[0].nome = 'Pó de cimento'; parte(b, 'sim').itens.push({ s: 'geral', nome: 'Manga comprida' }, { s: 'fumar' }); parte(b, 'passos').itens.push({ t: 'Feche o saco' }, { t: ' ' }, { t: 'Some', fora: true }); });
  assert.deepEqual(a.placa.texto, ['Feche o saco']); assert.equal(parte(a.placa.blocos, 'passos').itens.length, 2); assert.deepEqual(P.protecoes(a, null).nomes, ['Manga comprida'], 'proibido não é proteção de uso');
  const h = papel(a); assert(/Pó de cimento/.test(h) && !/>Poeira</.test(h) && /Químico, risco GRANDE/.test(h) && /Não fume/.test(h) && !/Some/.test(h)); assert.deepEqual(P.atual(a, null).mudou, []);
});
test('risco novo nunca fica escondido, nem com a parte dos riscos fora da placa', () => {
  const a = salva(area(), b => { parte(b, 'riscos').fora = true; }); assert(!/Ruído/.test(papel(a))); a.riscos = [...a.riscos, { g: 'aci', i: 'M', ag: 'Queda' }];
  const at = P.atual(a, null); assert.match(at.mudou.join(), /Risco novo: Queda \(médio\)/); const h = papel(a); assert(/Queda/.test(h) && !/Ruído/.test(h), 'só o novo aparece');
  const b = Object.assign({}, a, { placa: P.gravavel(a, at.blocos) }); assert.deepEqual(P.atual(b, null).mudou, [], 'quem salvou já conferiu');
});
test('risco que saiu ou mudou de tamanho avisa e não apaga o que foi escrito', () => {
  const a = salva(area(), b => { parte(b, 'riscos').itens[0].det = 'Use máscara'; parte(b, 'cab').titulo = 'Meu título'; }); a.riscos = [{ g: 'qui', i: 'M', ag: 'Poeira' }]; a.titulo = 'Outro nome';
  const at = P.atual(a, null), t = at.mudou.join('|'); assert.match(t, /Poeira: era risco grande, agora é médio. Confira o texto/); assert.match(t, /Saiu do mapa: Ruído/); assert.match(t, /"Central" para "Outro nome"/); const h = papel(a); assert(/Use máscara/.test(h) && /Ruído/.test(h) && /Meu título/.test(h));
  assert.deepEqual(P.atual(Object.assign({}, a, { placa: P.gravavel(a, at.blocos) }), null).mudou, []);
});
test('dois riscos com o mesmo nome continuam dois; tudo que se escreve sai sem virar código', () => {
  const a = salva(area({ riscos: [{ g: 'fis', i: 'P', ag: 'Ruído' }, { g: 'fis', i: 'P', ag: 'Ruído' }] }), b => { b.splice(-1, 0, { k: 'livre', t: '<i>', texto: '<img src=x>' }, { k: 'img', asset: 'a', leg: '<u>', tam: '"x' }); parte(b, 'rod').itens.push({ r: '<s>', v: '"1' }); });
  assert.deepEqual(P.atual(a, null).mudou, []); const h = papel(a); assert.equal(h.match(/>Ruído</g).length, 2); assert(!/<i>|<img src=x|<u>|<s>|"x/.test(h)); assert(/não carregou/.test(h));
});
