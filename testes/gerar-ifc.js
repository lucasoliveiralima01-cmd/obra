/* Gera IFCs pequenos (arquitetura e elétrica) da planta de exemplo, para testar o as-built de ponta a ponta
   sem os arquivos reais da obra. Cada peça é uma caixa (IfcBlock), em metros.
   Uso: node testes/gerar-ifc.js  → grava testes/arquivos/exemplo-arq.ifc e exemplo-ele.ifc */
'use strict';

function ifc(nomeArquivo, pecas) {
  const L = []; let n = 0; const add = s => { L.push('#' + (++n) + '=' + s + ';'); return '#' + n; };
  let g = 0; const gid = () => "'" + (nomeArquivo.slice(0, 4) + String(++g).padStart(18, '0')).slice(0, 22) + "'";
  const pt = (x, y, z) => add(`IFCCARTESIANPOINT((${+x.toFixed(4)},${+y.toFixed(4)},${+z.toFixed(4)}))`);
  const origem = add(`IFCAXIS2PLACEMENT3D(${pt(0, 0, 0)},$,$)`);
  const ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${origem},$)`);
  const un = add(`IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)`);
  const proj = add(`IFCPROJECT(${gid()},$,'Exemplo as-built',$,$,$,$,(${ctx}),${add(`IFCUNITASSIGNMENT((${un}))`)})`);
  const lpRaiz = add(`IFCLOCALPLACEMENT($,${origem})`);
  const pred = add(`IFCBUILDING(${gid()},$,'Prédio',$,$,${lpRaiz},$,$,.ELEMENT.,$,$,$)`);
  add(`IFCRELAGGREGATES(${gid()},$,$,$,${proj},(${pred}))`);
  const pav = add(`IFCBUILDINGSTOREY(${gid()},$,'1º Pavimento',$,$,${add(`IFCLOCALPLACEMENT(${lpRaiz},${origem})`)},$,$,.ELEMENT.,0.)`);
  add(`IFCRELAGGREGATES(${gid()},$,$,$,${pred},(${pav}))`);
  const ids = pecas.map(p => {
    const [x0, y0, z0, x1, y1, z1] = p.caixa;
    const lp = add(`IFCLOCALPLACEMENT(${lpRaiz},${add(`IFCAXIS2PLACEMENT3D(${pt(x0, y0, z0)},$,$)`)})`);
    const bloco = add(`IFCBLOCK(${origem},${+(x1 - x0).toFixed(4)},${+(y1 - y0).toFixed(4)},${+(z1 - z0).toFixed(4)})`);
    const forma = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${ctx},'Body','CSG',(${bloco}))`)}))`);
    return add(`${p.tipo}(${gid()},$,'${p.nome}',$,$,${lp},${forma},$${p.tipo === 'IFCWALL' || p.tipo === 'IFCDOOR' ? ',$' : ''}${p.tipo === 'IFCDOOR' ? ',$,$,$,$' : ''})`);
  });
  add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${gid()},$,$,$,(${ids.join(',')}),${pav})`);
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('${nomeArquivo}','',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${L.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
}

// a planta de testes/planta-exemplo.js (2 apartamentos) repetida em duas alas (y e y + 6,2 m) = 4 apartamentos.
// Cada parede ganha revestimento de 1 cm nas duas faces, como as paredes de acabamento que o Revit exporta separadas.
const PAREDES = [['ext-sul', 0, 0, 10, 0.2], ['ext-norte', 0, 5.8, 10, 6], ['ext-oeste', 0, 0.2, 0.2, 5.8], ['ext-leste', 9.8, 0.2, 10, 5.8],
  ['divisa', 4.9, 0.2, 5.1, 5.8], ['div-a', 0.2, 2.95, 2, 3.05], ['div-b', 3, 2.95, 4.9, 3.05]];
const ALAS = [0, 6.2];
function arquitetura() {
  const P = [];
  for (const dy of ALAS) for (const [id, x0, y0, x1, y1] of PAREDES) {
    const z = c => [c[0], c[1] + dy, 0, c[2], c[3] + dy, 2.8]; P.push({ tipo: 'IFCWALL', nome: 'Parede básica:Alvenaria ' + id + ':1', caixa: z([x0, y0, x1, y1]) });
    const hor = x1 - x0 > y1 - y0, r = 0.01;
    (hor ? [[x0, y0 - r, x1, y0], [x0, y1, x1, y1 + r]] : [[x0 - r, y0, x0, y1], [x1, y0, x1 + r, y1]]).forEach(c => P.push({ tipo: 'IFCWALL', nome: 'Parede básica:Reboco e pintura 1cm:1', caixa: z(c) }));
  }
  ALAS.forEach(dy => P.push({ tipo: 'IFCDOOR', nome: 'Porta:Porta 80x210:1', caixa: [2, 2.94 + dy, 0, 3, 3.06 + dy, 2.1] }));
  return ifc('exemplo-arq', P);
}
// cada apartamento: o quadro e as tomadas ligados por eletrodutos no piso (caixas que se tocam = mesma rede)
function eletrica() {
  const P = [];
  const caixa = (x, y, z0, z1) => [x - 0.05, y - 0.05, z0, x + 0.05, y + 0.05, z1];
  const duto = (a, b) => { const e = 0.02; P.push({ tipo: 'IFCFLOWSEGMENT', nome: 'Eletroduto:PVC 25:1', caixa: [Math.min(a[0], b[0]) - e, a[1] - e, 0.05, Math.max(a[0], b[0]) + e, a[1] + e, 0.09] });
    P.push({ tipo: 'IFCFLOWSEGMENT', nome: 'Eletroduto:PVC 25:1', caixa: [b[0] - e, Math.min(a[1], b[1]) - e, 0.05, b[0] + e, Math.max(a[1], b[1]) + e, 0.09] }); };
  const apto = (qd, nomeQd, tomadas) => {
    P.push({ tipo: 'IFCFLOWTERMINAL', nome: 'Quadro de distribuição:' + nomeQd + ':1', caixa: caixa(qd[0], qd[1], 0.05, 1.6) });
    tomadas.forEach(t => { P.push({ tipo: 'IFCFLOWTERMINAL', nome: 'Tomada:Tomada 2P+T 10A:1', caixa: caixa(t[0], t[1], 0.05, 0.4) }); duto(qd, t); }); };
  ALAS.forEach((dy, i) => {
    apto([0.3, 1 + dy], 'QD 0' + (i * 2 + 1), [[0.3, 2 + dy], [4.8, 1.5 + dy], [2.5, 0.3 + dy]]);
    apto([9.7, 1 + dy], 'QD 0' + (i * 2 + 2), [[5.2, 3 + dy], [9.7, 4 + dy], [7, 5.7 + dy]]);
  });
  return ifc('exemplo-ele', P);
}
module.exports = { ifc, arquitetura, eletrica };

if (require.main === module) {
  const fs = require('fs'), path = require('path'); const dir = path.join(__dirname, 'arquivos'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'exemplo-arq.ifc'), arquitetura()); fs.writeFileSync(path.join(dir, 'exemplo-ele.ifc'), eletrica());
  console.log('Gravados em ' + dir);
}
