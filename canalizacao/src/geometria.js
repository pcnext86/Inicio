// Posições na divisão, na planta geral e em 3D (pisos empilhados). Medidas em mm.
export const divisaoDe = (doc, id) => (doc.divisoes || []).find((d) => d.id === id) || null;
export const movelDe = (doc, id) => (doc.moveis || []).find((m) => m.id === id) || null;

/** Vértices de uma parede. Usa a posição na lista paredes[], porque o número do id pode não seguir o contorno (CASA-FORMATO §3.7). */
export function paredeAB(div, id) {
  const i = (div?.paredes || []).findIndex((w) => w.id === id);
  const c = div?.contorno || [];
  if (i < 0 || i >= c.length) return null;
  const a = c[i], b = c[(i + 1) % c.length];
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return { a, b, L, u: [(b[0] - a[0]) / L, (b[1] - a[1]) / L] };
}

/** Ponto numa parede, a `dist` do vértice inicial e à altura z. */
export function naParede(div, id, dist, z) {
  const w = paredeAB(div, id);
  if (!w) return null;
  const d = Math.max(0, Math.min(w.L, Number(dist) || 0));
  return { x: Math.round(w.a[0] + w.u[0] * d), y: Math.round(w.a[1] + w.u[1] * d), z: Math.round(Number(z) || 0) };
}

/** Ponto do sistema local de um móvel → coordenadas da divisão (§2.1). */
export function doMovel(m, l) {
  if (!m?.pos) return null;
  const r = ((m.rotacao || 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return { x: Math.round(m.pos.x + l.x * c - l.y * s), y: Math.round(m.pos.y + l.x * s + l.y * c), z: Math.round((m.pos.z || 0) + l.z) };
}

export function dentro(d, x, y) {
  const c = d.contorno || [];
  let ok = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const [xi, yi] = c[i], [xj, yj] = c[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ok = !ok;
  }
  return ok;
}

export function paredeMaisProxima(d, x, y) {
  let m = null;
  for (const w of d.paredes || []) {
    const ab = paredeAB(d, w.id);
    if (!ab) continue;
    const t = Math.max(0, Math.min(ab.L, (x - ab.a[0]) * ab.u[0] + (y - ab.a[1]) * ab.u[1]));
    const dist = Math.hypot(x - ab.a[0] - ab.u[0] * t, y - ab.a[1] - ab.u[1] * t);
    if (!m || dist < m.afastamento) m = { id: w.id, afastamento: dist, distancia: Math.round(t) };
  }
  return m;
}

const PISO_ALTURA = 2900;
/** Cota e desvio de cada piso (extensoes.planta.pisos). Sem esses dados, empilha pela ordem das divisões e assinala `estimado`. */
export function pisos(doc) {
  const dados = doc.extensoes?.planta?.pisos || {};
  const nomes = [...new Set((doc.divisoes || []).map((d) => d.piso || ''))];
  return nomes.map((id, i) => {
    const p = dados[id];
    const tem = Number.isFinite(Number(p?.cota)) && p?.cota != null;
    const pd = Math.max(...doc.divisoes.filter((d) => (d.piso || '') === id).map((d) => d.peDireito || 2600));
    return { id, nome: p?.nome || id || 'Piso', cota: tem ? Number(p.cota) : i * PISO_ALTURA, desvio: { x: p?.desvio?.x || 0, y: p?.desvio?.y || 0 }, peDireito: pd, estimado: !tem && nomes.length > 1 };
  }).sort((a, b) => a.cota - b.cota);
}

/** Coordenadas 3D (pisos empilhados) de uma posição numa divisão. */
export function em3D(doc, ps, divisao, pos) {
  const d = divisaoDe(doc, divisao);
  if (!d || !pos) return null;
  const p = ps.find((x) => x.id === (d.piso || ''));
  return { p: [(d.canto?.x || 0) + pos.x + p.desvio.x, (d.canto?.y || 0) + pos.y + p.desvio.y, p.cota + (pos.z || 0)], piso: p };
}

export function posPlanta(doc, divisao, pos) {
  const d = divisaoDe(doc, divisao);
  return d && pos ? { x: ((d.canto?.x || 0) + pos.x) / 1000, y: ((d.canto?.y || 0) + pos.y) / 1000, z: (pos.z || 0) / 1000, piso: d.piso || '' } : null;
}
