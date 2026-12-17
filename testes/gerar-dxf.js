/* DXF de exemplo para os testes do As-built 2 (em cm, com $INSUNITS errado de propósito, como nos arquivos reais).
   Planta 10 x 6 m: circulação embaixo (y 15 a 350); em cima, apto 01 (sala x 15–300 + dormitório x 315–492, porta entre
   eles e um closet sem porta no dormitório) e apto 02 (x 507–985, um ambiente). Portas de entrada saindo da circulação.
   Uso: node testes/gerar-dxf.js [arquivo]   (padrão: testes/arquivos/exemplo-arq.dxf) */
'use strict';
const fs = require('fs'), path = require('path');
const ret = (cam, x0, y0, x1, y1) => [[0, 'LWPOLYLINE'], [8, cam], [90, 4], [70, 1], [10, x0], [20, y0], [10, x1], [20, y0], [10, x1], [20, y1], [10, x0], [20, y1]];
const ins = (cam, bloco, x, y, rot) => [[0, 'INSERT'], [8, cam], [2, bloco], [10, x], [20, y], [50, rot || 0]];
const mtext = (cam, x, y, h, t) => [[0, 'MTEXT'], [8, cam], [10, x], [20, y], [40, h], [71, 5], [1, t]];
function dxf() {
  const P = [
    // paredes (contorno de cada trecho); vãos de porta: entrada do 01 em x 100–190, do 02 em x 700–790 (parede y 350–365);
    // porta interna do 01 na parede x 300–315, em y 450–540
    ...ret('ARQ-Paredes', 0, 0, 1000, 15), ...ret('ARQ-Paredes', 0, 585, 1000, 600), ...ret('ARQ-Paredes', 0, 15, 15, 585), ...ret('ARQ-Paredes', 985, 15, 1000, 585),
    ...ret('ARQ-Paredes', 15, 350, 100, 365), ...ret('ARQ-Paredes', 190, 350, 700, 365), ...ret('ARQ-Paredes', 790, 350, 985, 365),
    ...ret('ARQ-Paredes', 492, 365, 507, 585), ...ret('ARQ-Paredes', 507, 450, 650, 460),   // divisa; parede do 02 nascendo nela
    ...ret('ARQ-Paredes', 300, 365, 315, 450), ...ret('ARQ-Paredes', 300, 540, 315, 585),
    ...ret('ARQ-ParedeGesso', 430, 520, 492, 525), ...ret('ARQ-ParedeGesso', 430, 365, 435, 520),   // closet (sem porta)
    ...ret('ARQ-Pilares', 0, 0, 30, 30), ...ret('ARQ-Pilares', 970, 0, 1000, 30), ...ret('ARQ-Pilares', 0, 570, 30, 600), ...ret('ARQ-Pilares', 970, 570, 1000, 600), ...ret('ARQ-Pilares', 485, 570, 515, 600),
    // laje técnica do 01 (como no projeto real): U solto na camada de esquadrias, para fora da fachada norte (y 600 a 660)
    [0, 'LWPOLYLINE'], [8, 'ARQ-Esquadria'], [90, 4], [70, 0], [10, 100], [20, 600], [10, 100], [20, 660], [10, 300], [20, 660], [10, 300], [20, 600],
    ...ins('ARQ-Esquadria', 'PORTA 90', 100, 365, 0), ...ins('ARQ-Esquadria', 'PORTA 90', 700, 365, 0), ...ins('ARQ-Esquadria', 'PORTA 90', 315, 540, 270),
    ...ins('ARQ-Equipamento', 'VASO SANITÁRIO PLENO', 350, 400, 0), ...ins('ARQ-Móveis', 'SOFÁ 210X90 PLENO', 800, 500, 0), ...ret('ARQ-Móveis', 600, 400, 680, 460),   // mesa: polilinha solta, fora de bloco
    ...mtext('ARQ-Textos', 150, 470, 10, 'APTOS\\P101 a 301'), ...mtext('ARQ-Textos', 750, 450, 10, 'APTOS\\P102 a 302'),
    ...mtext('ARQ-Textos', 380, 520, 10, 'DORMITÓRIO'), ...mtext('ARQ-Textos', 200, 530, 10, 'ESTAR'), ...mtext('ARQ-Textos', 500, 200, 10, 'CIRCULAÇÃO'),
    ...mtext('ARQ-Texto Esquadria', 145, 330, 7, 'PM01\\POSSO 98x217')
  ];
  const blocos = [
    [0, 'BLOCK'], [8, '0'], [2, 'PORTA 90'], [10, 0], [20, 0], [0, 'LINE'], [8, '0'], [10, 0], [20, 0], [11, 0], [21, 90], [0, 'ARC'], [8, '0'], [10, 0], [20, 0], [40, 90], [50, 0], [51, 90], [0, 'ENDBLK'],
    [0, 'BLOCK'], [8, '0'], [2, 'VASO SANITÁRIO PLENO'], [10, 0], [20, 0], [0, 'CIRCLE'], [8, '0'], [10, 0], [20, 0], [40, 20], [0, 'ENDBLK'],
    [0, 'BLOCK'], [8, '0'], [2, 'SOFÁ 210X90 PLENO'], [10, 0], [20, 0], ...ret('0', -105, -45, 105, 45), [0, 'ENDBLK']
  ];
  const g = [[0, 'SECTION'], [2, 'HEADER'], [9, '$ACADVER'], [1, 'AC1032'], [9, '$INSUNITS'], [70, 1], [0, 'ENDSEC'],
    [0, 'SECTION'], [2, 'BLOCKS'], ...blocos, [0, 'ENDSEC'], [0, 'SECTION'], [2, 'ENTITIES'], ...P, [0, 'ENDSEC'], [0, 'EOF']];
  return g.map(([c, v]) => c + '\n' + v).join('\n') + '\n';
}
module.exports = { dxf };
if (require.main === module) { const f = process.argv[2] || path.join(__dirname, 'arquivos', 'exemplo-arq.dxf'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, dxf()); console.log(f); }
