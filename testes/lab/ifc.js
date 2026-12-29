/* Um prédio inventado em IFC, pequeno e sem nenhum dado de obra: laje, vigas de borda, pilares e paredes por andar. */
'use strict';
exports.predio = ({ andares = 11, larg = 30, prof = 16 } = {}) => {
  const L = []; let n = 0; const p = s => (L.push(`#${++n}=${s};`), '#' + n), f = v => { const s = String(+v.toFixed(3)); return s.includes('.') ? s : s + '.'; };
  const gid = () => "'" + String(n).padStart(22, '0') + "'", pt = (...c) => p(`IFCCARTESIANPOINT((${c.map(f).join(',')}))`);
  const eixos = o => p(`IFCAXIS2PLACEMENT3D(${o},$,$)`), zero = pt(0, 0, 0), cima = p('IFCDIRECTION((0.,0.,1.))'), dono = '$';
  const un = p('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)'), uns = p(`IFCUNITASSIGNMENT((${un}))`), ctx = p(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${eixos(zero)},$)`);
  const proj = p(`IFCPROJECT(${gid()},${dono},'Prédio inventado',$,$,$,$,(${ctx}),${uns})`), lugar = (pai, z) => p(`IFCLOCALPLACEMENT(${pai || '$'},${eixos(pt(0, 0, z))})`);
  const l0 = lugar(null, 0), sitio = p(`IFCSITE(${gid()},${dono},'Terreno',$,$,${l0},$,$,.ELEMENT.,$,$,$,$,$)`), pred = p(`IFCBUILDING(${gid()},${dono},'Prédio',$,$,${l0},$,$,.ELEMENT.,$,$,$)`);
  // caixa: x, y do centro, lados, base (z no andar) e altura
  const caixa = (tipo, nome, pav, x, y, a, b, z, h, fim) => { const perfil = p(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${p(`IFCAXIS2PLACEMENT2D(${pt(x, y)},$)`)},${f(a)},${f(b)})`), sol = p(`IFCEXTRUDEDAREASOLID(${perfil},${eixos(pt(0, 0, z))},${cima},${f(h)})`);
    const forma = p(`IFCPRODUCTDEFINITIONSHAPE($,$,(${p(`IFCSHAPEREPRESENTATION(${ctx},'Body','SweptSolid',(${sol}))`)}))`); return p(`${tipo}(${gid()},${dono},'${nome}',$,$,${p(`IFCLOCALPLACEMENT(${pav},${eixos(zero)})`)},${forma},'${nome}'${fim || ''})`); };
  const pavs = [];
  for (let k = 1; k <= andares; k++) {
    const z = (k - 1) * 3, pl = lugar(l0, z), nome = k === 1 ? 'T\\X2\\00E9\\X0\\rreo' : k + '\\X2\\00BA\\X0\\ pavimento', el = [];
    const st = p(`IFCBUILDINGSTOREY(${gid()},${dono},'${nome}',$,$,${pl},$,$,.ELEMENT.,${f(z)})`); pavs.push(st);
    el.push(caixa('IFCSLAB', 'L' + k, pl, larg / 2, prof / 2, larg, prof, -.12, .12, ',.FLOOR.'));
    let i = 0; for (const y of [.2, prof / 2 - 1.5, prof / 2 + 1.5, prof - .2]) for (let x = .2; x <= larg; x += (larg - .4) / 4) el.push(caixa('IFCCOLUMN', 'P' + ++i, pl, x, y, .4, .4, 0, 2.88));
    [[larg / 2, .1, larg, .2], [larg / 2, prof - .1, larg, .2], [.1, prof / 2, .2, prof], [larg - .1, prof / 2, .2, prof]].forEach(([x, y, a, b], v) => el.push(caixa('IFCBEAM', 'V' + (v + 1), pl, x, y, a, b, 2.4, .48)));
    for (const [x, y, a, b] of [[larg / 4, prof / 2 - 1.5, larg / 2 - 1, .12], [larg * .75, prof / 2 + 1.5, larg / 2 - 1, .12], [larg / 4, prof / 4 - .5, .12, prof / 2 - 2], [larg * .6, prof * .8, .12, prof / 2 - 3.5]]) el.push(caixa('IFCWALLSTANDARDCASE', 'Parede', pl, x, y, a, b, 0, 2.6));
    p(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${gid()},${dono},$,$,(${el.join(',')}),${st})`);
  }
  p(`IFCRELAGGREGATES(${gid()},${dono},$,$,${proj},(${sitio}))`); p(`IFCRELAGGREGATES(${gid()},${dono},$,$,${sitio},(${pred}))`); p(`IFCRELAGGREGATES(${gid()},${dono},$,$,${pred},(${pavs.join(',')}))`);
  return `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('predio.ifc','','','','','','');\nFILE_SCHEMA(('IFC2X3'));\nENDSEC;\nDATA;\n${L.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
};
