/* Gera IFCs pequenos (estrutura e elétrica) da planta do DXF de exemplo, para testar o As-built 2 de ponta a ponta
   sem os arquivos reais da obra. Cada peça é uma caixa (IfcBlock), em metros.
   Uso: node testes/gerar-ifc.js  → grava testes/arquivos/ab2-est.ifc e ab2-ele.ifc */
'use strict';

// andares: [{ nome, z }] e peca.andar (índice); sem andares, tudo no 1º pavimento
function ifc(nomeArquivo, pecas, andares = [{ nome: '1º Pavimento', z: 0 }]) {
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
  const pavs = andares.map(a => add(`IFCBUILDINGSTOREY(${gid()},$,'${a.nome}',$,$,${add(`IFCLOCALPLACEMENT(${lpRaiz},${a.z ? add(`IFCAXIS2PLACEMENT3D(${pt(0, 0, a.z)},$,$)`) : origem})`)},$,$,.ELEMENT.,${a.z ? a.z.toFixed(2) : '0.'})`));
  add(`IFCRELAGGREGATES(${gid()},$,$,$,${pred},(${pavs.join(',')}))`);
  const ids = pecas.map(p => {
    const [x0, y0, z0, x1, y1, z1] = p.caixa;
    const lp = add(`IFCLOCALPLACEMENT(${lpRaiz},${add(`IFCAXIS2PLACEMENT3D(${pt(x0, y0, z0)},$,$)`)})`);
    const bloco = add(`IFCBLOCK(${origem},${+(x1 - x0).toFixed(4)},${+(y1 - y0).toFixed(4)},${+(z1 - z0).toFixed(4)})`);
    const forma = add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${ctx},'Body','CSG',(${bloco}))`)}))`);
    return add(`${p.tipo}(${gid()},$,'${p.nome}',$,$,${lp},${forma},$${p.tipo === 'IFCWALL' || p.tipo === 'IFCDOOR' ? ',$' : ''}${p.tipo === 'IFCDOOR' ? ',$,$,$,$' : ''})`);
  });
  pavs.forEach((pav, k) => add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${gid()},$,$,$,(${ids.filter((_, i) => (pecas[i].andar || 0) === k).join(',')}),${pav})`));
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
// prédio inventado de tamanho real, para medir os mapas: aptos dos dois lados de um corredor, com laje, vigas, pilares e paredes de cada um
const nomeAndar = k => k + 1 + 'º Pavimento';
function predioGrande({ andares = 12, aptos = 12, lado = 6, prof = 9 } = {}) {
  const P = [], A = Array.from({ length: andares }, (_, k) => ({ nome: nomeAndar(k), z: k * 3 })), col = Math.ceil(aptos / 2);
  for (let k = 0; k < andares; k++) { const z = k * 3; let np = 0, nv = 0, n = 0; const p = (tipo, nome, x0, y0, z0, x1, y1, z1) => P.push({ andar: k, tipo, nome, caixa: [x0, y0, z + z0, x1, y1, z + z1] });
    for (let a = 0; a < aptos; a++) { const x = a % col * lado, cima = a >= col, y = cima ? prof + 2 : 0, ap = (k + 1) * 100 + a + 1; p('IFCSLAB', 'L' + ap, x, y, -.12, x + lado, y + prof, 0);
      for (const [dx, dy] of [[0, 0], [lado / 2, 0], [0, prof / 2], [lado / 2, prof / 2], [0, prof - .4], [lado / 2, prof - .4]]) p('IFCCOLUMN', 'P' + ++np, x + dx, y + dy, 0, x + dx + .2, y + dy + .4, 2.88);
      for (const dy of [0, prof / 2, prof - .14]) p('IFCBEAM', 'V' + ++nv, x, y + dy, 2.38, x + lado, y + dy + .14, 2.88); p('IFCBEAM', 'V' + ++nv, x, y, 2.38, x + .14, y + prof, 2.88);
      for (const [x0, y0, x1, y1] of [[0, 0, lado, .14], [0, prof - .14, lado, prof], [0, 0, .14, prof], [lado * .5, 0, lado * .5 + .1, prof * .6], [0, prof * .6, lado, prof * .6 + .1], [lado * .3, prof * .6, lado * .3 + .1, prof], [lado * .7, prof * .6, lado * .7 + .1, prof]]) p('IFCWALL', 'Parede ' + ap + '-' + (++n % 7 || 7), x + x0, y + y0, 0, x + x1, y + y1, 2.38); }
    p('IFCSLAB', 'Corredor ' + (k + 1), 0, prof, -.12, col * lado, prof + 2, 0); }
  return ifc('grande', P, A);
}
module.exports = { ifc, predioGrande, estruturaAb2, eletricaAb2, AB2_DESLOC };

if (require.main === module) {
  const fs = require('fs'), path = require('path'); const dir = path.join(__dirname, 'arquivos'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'ab2-est.ifc'), estruturaAb2()); fs.writeFileSync(path.join(dir, 'ab2-ele.ifc'), eletricaAb2());
  console.log('Gravados em ' + dir);
}
