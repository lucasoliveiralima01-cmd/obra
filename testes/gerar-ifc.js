/* Gera IFCs pequenos (estrutura e elétrica) da planta do DXF de exemplo, para testar o As-built 2 de ponta a ponta
   sem os arquivos reais da obra. Cada peça é uma caixa (IfcBlock), em metros.
   Uso: node testes/gerar-ifc.js  → grava testes/arquivos/ab2-est.ifc e ab2-ele.ifc */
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

// As-built 2: estrutura (só os pilares) e elétrica da planta do DXF de exemplo (testes/gerar-dxf.js, em metros), nas
// coordenadas "do projeto": deslocadas de AB2_DESLOC, como o IFC real fica em relação ao DXF
const AB2_DESLOC = [30, -4];
function estruturaAb2() {
  const [dx, dy] = AB2_DESLOC, pil = [[0, 0, 0.3, 0.3], [9.7, 0, 10, 0.3], [0, 5.7, 0.3, 6], [9.7, 5.7, 10, 6], [4.85, 5.7, 5.15, 6]];
  return ifc('ab2-est', pil.map(([x0, y0, x1, y1], i) => ({ tipo: 'IFCCOLUMN', nome: 'Pilar:P' + (i + 1) + ':1', caixa: [x0 + dx, y0 + dy, 0, x1 + dx, y1 + dy, 2.8] })));
}
function eletricaAb2() {
  const [dx, dy] = AB2_DESLOC, cx = (x, y, z0, z1) => [x - 0.05 + dx, y - 0.02 + dy, z0, x + 0.05 + dx, y + 0.02 + dy, z1];
  // apto 01: tomadas na parede norte (face em y 5,85) e na divisa (face em x 4,92); apto 02: na divisa do lado dele (face em x 5,07)
  const P = [[1.5, 5.83, 0.25, 0.35], [2.5, 5.83, 0.25, 0.35], [3.5, 5.83, 1.05, 1.15], [4.9, 4.0, 0.25, 0.35], [5.09, 4.0, 0.25, 0.35], [8, 5.83, 0.25, 0.35]];
  return ifc('ab2-ele', P.map(([x, y, z0, z1]) => ({ tipo: 'IFCFLOWTERMINAL', nome: 'Tomada:Tomada 2P+T 10A:1', caixa: cx(x, y, z0, z1) })));
}
module.exports = { ifc, estruturaAb2, eletricaAb2, AB2_DESLOC };

if (require.main === module) {
  const fs = require('fs'), path = require('path'); const dir = path.join(__dirname, 'arquivos'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'ab2-est.ifc'), estruturaAb2()); fs.writeFileSync(path.join(dir, 'ab2-ele.ifc'), eletricaAb2());
  console.log('Gravados em ' + dir);
}
