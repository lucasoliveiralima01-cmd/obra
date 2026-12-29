/* A tabela "o que cada cargo vê e faz" da Administração nova tem de dizer o mesmo que o nuvem.js. Rodar: node --test testes/*.test.js */
'use strict';
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), ler = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const pega = (src, nome) => new Function('return ' + src.match(new RegExp('const ' + nome + ' = ([\\[{][\\s\\S]*?[\\]}]);\\n'))[1])();
test('tabela de cargos igual ao que o site libera', () => {
  const nuvem = ler('nuvem.js'), adm = ler('novo/admin.html'), VE = pega(nuvem, 'VE'), EDITA = pega(nuvem, 'EDITA'), CARGOS = pega(adm, 'CARGOS').map(c => c[0]), PODE = pega(adm, 'PODE');
  assert.deepStrictEqual([...CARGOS].sort(), Object.keys(VE).sort(), 'os mesmos cargos nos dois');
  const F = { Pendências: 'pendencias', Modificações: 'personalizacao', Planejamento: 'planejamento', Almoxarifado: 'almox', Cerâmicas: 'ceramica', Riscos: 'risco', Concretagem: 'concretagem', Fachadas: 'fachada', 'As-built': 'asbuilt', Conferências: 'conferencia' };
  for (const [nome, ...l] of PODE.filter(r => F[r[0]])) l.forEach((x, i) => { const c = CARGOS[i], v = x[0], f = F[nome]; assert.strictEqual(v !== 'n', VE[c].includes(f), nome + ' para ' + c); if (f !== 'pendencias') assert.strictEqual(v === 'e', EDITA[c].includes(f), 'edita ' + nome + ' para ' + c); });
  assert.strictEqual(PODE.filter(r => F[r[0]]).length, Object.keys(F).length);
});
