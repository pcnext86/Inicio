import { readFileSync } from 'node:fs';
import { analisar, novasAlteracoes, guardar, definirConfig } from '../src/casa.js';
export const texto = readFileSync(new URL('./dados/exemplo-casa.json', import.meta.url), 'utf8');
/** A casa de exemplo com uma cozinha e um "WC" (o escritório) canalizados. */
export function casa({ sistema = 'coletores', dois = false } = {}) {
  const { doc } = analisar(texto);
  if (dois) {
    const wc = JSON.parse(JSON.stringify(doc.divisoes.find((d) => d.id === 'cozinha')));
    Object.assign(wc, { id: 'wc1', nome: 'WC', piso: '1.º andar', canto: { x: 35580, y: 4930 } });
    wc.paredes.forEach((w, i) => { w.id = `wc1/p${i + 1}`; w.aberturas = []; });
    doc.divisoes.push(wc);
    doc.extensoes.planta = { pisos: { 'Rés-do-chão': { cota: 0, desvio: { x: 0, y: 0 } }, '1.º andar': { cota: 3000, desvio: { x: -20000, y: 0 } } } };
  }
  const alt = novasAlteracoes();
  const ap = (id, tipo, parede, distancia, extra) => guardar(doc, alt, 'aparelhos', { id, tipo, nome: id, divisao: parede.split('/')[0], parede, distancia, ...extra });
  const eq = (id, tipo, divisao, x, y, z, extra) => guardar(doc, alt, 'equipamentos', { id, tipo, nome: id, divisao, pos: { x, y, z }, ...extra });
  const wc = dois ? 'wc1' : 'cozinha';
  ap('ll', 'lava_loica', 'cozinha/p1', 800);
  ap('ml', 'maq_loica', 'cozinha/p1', 1500);
  ap('lv', 'lavatorio', `${wc}/p3`, 600);
  ap('wc', 'sanita', `${wc}/p3`, 1400);
  ap('dc', 'duche', `${wc}/p3`, 2300);
  eq('entrada', 'entrada', 'cozinha', 0, 200, 500);
  eq('aquecedor', 'aquecedor', 'cozinha', 3240, 300, 1200, { aquecedor: 'esquentador' });
  eq('c1', 'coletor', wc, 3240, 1500, 500);
  eq('tq1', 'tubo_queda', wc, 3100, 3300, 0);
  eq('caixa-visita', 'caixa_visita', 'cozinha', 1500, 4500, 0);
  definirConfig(doc, alt, 'sistema', sistema);
  return { doc, alt };
}
