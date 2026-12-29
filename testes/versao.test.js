/* Troca entre a versão clássica e a nova (versao.js): para onde cada página leva, sem vai e volta. */
'use strict';
const test = require('node:test'), assert = require('assert'), fs = require('fs'), path = require('path'), vm = require('vm');
const RAIZ = path.join(__dirname, '..'), COD = fs.readFileSync(RAIZ + '/versao.js', 'utf8'), LISTA = [...COD.match(/const NOVAS = \[([^\]]*)\]/)[1].matchAll(/'([\w-]+)'/g)].map(m => m[1]);
// abre um endereço e segue os desvios; devolve onde parou
function abrir(url, escolha, cod = COD) {
  const guarda = { 'obra-versao': escolha }; let u = new URL(url, 'https://x.io/obra/'), n = 0, w;
  for (let vai = true; vai; n++) { assert.ok(n < 3, 'vai e volta'); vai = false;
    w = { location: { get href() { return u.href; }, pathname: u.pathname, search: u.search, hash: u.hash, replace: h => { vai = new URL(h, u); } }, document: { currentScript: { src: 'https://x.io/obra/versao.js' } }, URL, URLSearchParams, stop() {}, history: { replaceState: (a, b, h) => { u = new URL(h, u); } }, localStorage: { getItem: k => guarda[k] ?? null, setItem: (k, v) => { guarda[k] = v; } } };
    w.window = w; vm.runInNewContext(cod, w); if (vai) u = vai; }
  return { url: u.pathname + u.search + u.hash, V: w.Versao, guarda, trocar: () => { let para; w.location.replace = h => { para = h; }; w.Versao.trocar(); return abrir(para, guarda['obra-versao'], cod); } };
}
const COM = COD.replace(/const NOVAS = \[[^\]]*\]/, "const NOVAS = ['index', 'pendencias', 'apartamento']");
test('a lista de páginas novas é a da pasta novo/', () => {
  const pasta = fs.readdirSync(RAIZ + '/novo').filter(f => f.endsWith('.html')).map(f => f.slice(0, -5)).sort(); assert.deepEqual([...LISTA].sort(), pasta); });
test('toda página da clássica carrega versao.js antes de tudo', () => {
  for (const f of fs.readdirSync(RAIZ).filter(f => f.endsWith('.html') && f !== '404.html')) { const h = fs.readFileSync(RAIZ + '/' + f, 'utf8'); assert.match(h.match(/<script[^>]*>/)[0], /src="versao.js"/, f); } });
test('sem escolha ou com a clássica, fica na clássica', () => { for (const e of [undefined, 'classica']) assert.equal(abrir('pendencias.html?obra=a&p=1', e, COM).url, '/obra/pendencias.html?obra=a&p=1'); });
test('com a nova, o link do aviso abre a mesma página, obra e item', () => { assert.equal(abrir('pendencias.html?obra=a&p=1#x', 'nova', COM).url, '/obra/novo/pendencias.html?obra=a&p=1#x'); assert.equal(abrir('', 'nova', COM).url, '/obra/novo/index.html'); });
test('página que ainda não existe na nova abre a clássica', () => { const a = abrir('risco.html?obra=a', 'nova', COM); assert.equal(a.url, '/obra/risco.html?obra=a'); assert.equal(a.V.link('risco.html?obra=a'), '/obra/risco.html?obra=a'); assert.equal(a.V.link('pendencias.html?obra=a'), '/obra/novo/pendencias.html?obra=a'); });
test('trocar vai para a mesma página e volta, sem laço', () => {
  const a = abrir('pendencias.html?obra=a&p=1', 'classica', COM), b = a.trocar(); assert.equal(b.url, '/obra/novo/pendencias.html?obra=a&p=1'); assert.equal(b.guarda['obra-versao'], 'nova');
  const c = b.trocar(); assert.equal(c.url, '/obra/pendencias.html?obra=a&p=1'); assert.equal(c.guarda['obra-versao'], 'classica');
  assert.equal(abrir('risco.html?obra=a', 'classica', COM).trocar().url, '/obra/novo/index.html?obra=a'); assert.equal(abrir('novo/apartamento.html?obra=a&apto=905', 'nova', COM).trocar().url, '/obra/personalizacoes.html?obra=a&apto=905'); });
test('página da nova que não veio abre a clássica só desta vez', () => { const a = abrir('pendencias.html?obra=a&versao=classica', 'nova', COM); assert.equal(a.url, '/obra/pendencias.html?obra=a'); assert.equal(a.guarda['obra-versao'], 'nova'); });
test('todo arquivo da versão nova é guardado para abrir sem sinal', () => { const sw = fs.readFileSync(RAIZ + '/sw.js', 'utf8'); for (const f of fs.readdirSync(RAIZ + '/novo')) assert.ok(sw.includes("'novo/" + f + "'"), 'falta novo/' + f + ' no BASICO do sw.js'); });
