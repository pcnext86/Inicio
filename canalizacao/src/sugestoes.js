// Sugestão dos aparelhos de uma divisão pelo nome, e onde cabem ao longo das paredes. Só sugere: tudo se pode mudar.
import { APARELHOS } from './catalogo.js';
import { paredeAB, naParede, doMovel } from './geometria.js';

const simples = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function aparelhosSugeridos(div) {
  const n = simples(div.nome);
  if (/kitchenet|cozinha/.test(n)) return ['lava_loica', 'maq_loica'];
  if (/lavandaria|tratamento de roupa/.test(n)) return ['maq_roupa', 'tanque'];
  if (/\bwc\b|casa de banho|\bi\.?s\.?\b|banho|sanitari|lavabo/.test(n)) return /servico|social|lavabo/.test(n) ? ['lavatorio', 'sanita'] : ['lavatorio', 'sanita', 'duche'];
  if (/quintal|jardim|terraco|patio/.test(n)) return ['torneira'];
  return [];
}

/** Lugares livres para estes tipos: [{tipo, parede, distancia}] ou só os que couberam. */
export function colocar(doc, div, tipos, existentes = []) {
  const ocupado = {};
  for (const w of div.paredes || []) {
    const ab = paredeAB(div, w.id);
    if (!ab) continue;
    const l = (ocupado[w.id] = (w.aberturas || []).filter((a) => a.tipo !== 'janela').map((a) => [a.x, a.x + a.largura]));
    for (const e of existentes) if (e.parede === w.id) { const m = APARELHOS[e.tipo].largura / 2; l.push([e.distancia - m, e.distancia + m]); }
    // móveis encostados a esta parede
    for (const mv of doc.moveis || []) {
      if (mv.divisao !== div.id || !mv.pos || !mv.dim) continue;
      const ks = [[0, 0], [mv.dim.l, 0], [mv.dim.l, mv.dim.p], [0, mv.dim.p]].map(([x, y]) => doMovel(mv, { x, y, z: 0 }));
      const af = ks.map((p) => Math.abs((p.x - ab.a[0]) * -ab.u[1] + (p.y - ab.a[1]) * ab.u[0]));
      if (Math.min(...af) > 400) continue;
      const ao = ks.map((p) => (p.x - ab.a[0]) * ab.u[0] + (p.y - ab.a[1]) * ab.u[1]);
      l.push([Math.min(...ao), Math.max(...ao)]);
    }
  }
  const r = [];
  for (const tipo of tipos) {
    const larg = APARELHOS[tipo].largura;
    const paredes = (div.paredes || []).filter((w) => ocupado[w.id]);
    // de preferência ao lado do que já foi posto, para juntar a canalização
    const ult = r.at(-1)?.parede;
    paredes.sort((a, b) => (b.id === ult) - (a.id === ult));
    for (const w of paredes) {
      const L = paredeAB(div, w.id).L;
      let x = null;
      for (let s = 100; s + larg <= L - 100; s += 50) if (!ocupado[w.id].some(([a, b]) => s < b && s + larg > a)) { x = s; break; }
      if (x == null) continue;
      ocupado[w.id].push([x, x + larg]);
      // junto a um canto, também ocupa a parede vizinha
      const ps = div.paredes, i = ps.indexOf(w), seg = ps[(i + 1) % ps.length], ant = ps.at(i - 1);
      if (x < 600) ocupado[ant.id]?.push([paredeAB(div, ant.id).L - 700, Infinity]);
      if (x + larg > L - 600) ocupado[seg.id]?.push([-Infinity, 700]);
      r.push({ tipo, parede: w.id, distancia: Math.round(x + larg / 2), pos: naParede(div, w.id, x + larg / 2, 0) });
      break;
    }
  }
  return r;
}
