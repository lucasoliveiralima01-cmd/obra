/* Planta de exemplo para os testes do as-built (sem IFC): dois apartamentos lado a lado, 10 x 6 m.
   Apto 01 (esquerda): sala embaixo (com pontos) e quarto em cima (sem nenhum ponto), porta entre os dois.
   Apto 02 (direita): um ambiente só. Parede de divisa em x = 5 (20 cm). Paredes externas de 20 cm, internas de 10 cm. */
const X = require('../asbuilt-extrator.js') && globalThis.AsBuiltExtrator;
const ret = (x0, y0, x1, y1) => [[x0, y0, x1, y0], [x1, y0, x1, y1], [x1, y1, x0, y1], [x0, y1, x0, y0]];
function parede(id, x0, y0, x1, y1, tipo) { const sec = ret(x0, y0, x1, y1); return { id, tipo: tipo || 'Alvenaria', larg: Math.min(x1 - x0, y1 - y0), sec, ax: X.eixoDe(sec) }; }
function planta() {
  const paredes = [
    parede('ext-sul', 0, 0, 10, 0.2), parede('ext-norte', 0, 5.8, 10, 6), parede('ext-oeste', 0, 0.2, 0.2, 5.8), parede('ext-leste', 9.8, 0.2, 10, 5.8),
    parede('divisa', 4.9, 0.2, 5.1, 5.8),
    // divisória do apto 01 em y = 3, com vão de porta entre x = 2 e 3
    parede('div-a', 0.2, 2.95, 2, 3.05), parede('div-b', 3, 2.95, 4.9, 3.05)
  ];
  const panos = X.panosDe(paredes);
  const aberturas = [{ id: 'porta-1', k: 'porta', nome: 'Porta 80', sec: [], ret: [2, 2.95, 3, 3.05] }];
  return { corte: 1, bbox: [0, 0, 10, 6], paredes: paredes.map(p => ({ id: p.id, pano: (panos.find(q => q.membros.includes(p.id)) || {}).id, tipo: p.tipo, larg: p.larg, sec: p.sec })), panos, aberturas, outros: [] };
}
const pt = (id, x, y, apto, k) => ({ id, k: k || 'tomada', x, y, z0: 0.3, z1: 0.4, apto, via: apto ? 'rede' : null, conteudo: 'Tomada', circ: [] });
function eletrica() {
  return {
    aptos: [{ pos: '01', qd: 'qd1', qdNome: 'QD 01', x: 0.4, y: 1 }, { pos: '02', qd: 'qd2', qdNome: 'QD 02', x: 9.6, y: 1 }],
    // pontos encostados nas paredes (a 5 cm da face), como as caixas reais
    pontos: [pt('e1', 0.25, 2, '01'), pt('e2', 4.85, 1.5, '01'), pt('e3', 2.5, 0.25, '01'), pt('e4', 5.15, 3, '02'), pt('e5', 9.75, 4, '02'), pt('e6', 7, 5.75, '02')]
  };
}
module.exports = { planta, eletrica, X };
