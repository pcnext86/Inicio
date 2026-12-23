// Geometria da casa a partir de `divisoes` do casa.json (mm; x para a direita, y para baixo).
// Os ids das paredes vêm sempre de paredes[i].id, nunca da posição (CASA-FORMATO.md §3.7).

export const divisaoDe = (doc, id) => (doc.divisoes || []).find((d) => d.id === id) || null;
export const canto = (d) => ({ x: +d?.canto?.x || 0, y: +d?.canto?.y || 0 });
export const peDireito = (d) => +d?.peDireito || 2600;
export const valida = (d) => Array.isArray(d?.contorno) && d.contorno.length >= 3;

export function area(d) { // m²
  if (!valida(d)) return 0;
  const c = d.contorno;
  let s = 0;
  for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i + 1) % c.length]; s += a[0] * b[1] - b[0] * a[1]; }
  return Math.abs(s) / 2 / 1e6;
}
export function perimetro(d) { // m
  return paredes(d).reduce((s, w) => s + w.L, 0) / 1000;
}

/** Paredes com vértices, comprimento, vetor unitário u (A→B) e normal n para o interior. */
export function paredes(d) {
  if (!valida(d)) return [];
  const c = d.contorno;
  // O formato manda o contorno em sentido horário no ecrã; se vier ao contrário, a normal troca de lado.
  let s = 0;
  for (let i = 0; i < c.length; i++) { const a = c[i], b = c[(i + 1) % c.length]; s += a[0] * b[1] - b[0] * a[1]; }
  const sinal = s >= 0 ? 1 : -1;
  return c.map((a, i) => {
    const b = c[(i + 1) % c.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
    const u = { x: dx / L, y: dy / L };
    const w = (d.paredes || [])[i] || {};
    return { i, id: w.id || `${d.id}/p${i + 1}`, a: { x: a[0], y: a[1] }, L, u, n: { x: -u.y * sinal, y: u.x * sinal }, tipo: w.tipo || null, espessura: +w.espessura || 200, aberturas: w.aberturas || [] };
  });
}

export function dentro(contorno, x, y) {
  let r = false;
  for (let i = 0, j = contorno.length - 1; i < contorno.length; j = i++) {
    const [xi, yi] = contorno[i], [xj, yj] = contorno[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) r = !r;
  }
  return r;
}
export function centro(d) {
  const c = d.contorno, xs = c.map((p) => p[0]), ys = c.map((p) => p[1]);
  const m = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  if (dentro(c, m.x, m.y)) return m;
  // Divisões em L: o ponto de uma grelha mais afastado das paredes.
  let melhor = m, dist = -1;
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
    const x = Math.min(...xs) + ((Math.max(...xs) - Math.min(...xs)) * i) / 12, y = Math.min(...ys) + ((Math.max(...ys) - Math.min(...ys)) * j) / 12;
    if (!dentro(c, x, y)) continue;
    const dd = Math.min(...paredes(d).map((w) => distParede(w, x, y).d));
    if (dd > dist) { dist = dd; melhor = { x, y }; }
  }
  return melhor;
}
export function distParede(w, x, y) {
  const t = Math.max(0, Math.min(w.L, (x - w.a.x) * w.u.x + (y - w.a.y) * w.u.y));
  return { t, d: Math.hypot(w.a.x + w.u.x * t - x, w.a.y + w.u.y * t - y) };
}

const PASSO = 100, ALCANCE = 600; // mm: até onde se procura outra divisão do outro lado da parede

/**
 * Troços exteriores de cada parede: [{parede, trocos:[[t0,t1]], fracao, deduzido}].
 * Por ordem: escolha do utilizador (`forcadas`), `tipo` da parede, dedução (há outra divisão interior a menos de 60 cm?).
 */
export function exteriores(doc, d, forcadas = null) {
  const vizinhas = (doc.divisoes || []).filter((o) => o.id !== d.id && !o.exterior && valida(o) && (o.piso || '') === (d.piso || ''));
  const c = canto(d);
  return paredes(d).map((w) => {
    const tudo = { parede: w, trocos: [[0, w.L]], fracao: 1, deduzido: false }, nada = { parede: w, trocos: [], fracao: 0, deduzido: false };
    if (Array.isArray(forcadas)) return forcadas.includes(w.id) ? tudo : nada;
    if (w.tipo === 'interior') return nada;
    if (w.tipo === 'exterior') return tudo;
    const n = Math.max(1, Math.round(w.L / PASSO)), passo = w.L / n, trocos = [];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) * passo;
      let livre = true;
      for (let o = 50; o <= ALCANCE && livre; o += 50) {
        const x = c.x + w.a.x + w.u.x * t - w.n.x * o, y = c.y + w.a.y + w.u.y * t - w.n.y * o;
        if (vizinhas.some((v) => dentro(v.contorno, x - canto(v).x, y - canto(v).y))) livre = false;
      }
      if (!livre) continue;
      const u = trocos[trocos.length - 1];
      if (u && Math.abs(u[1] - i * passo) < 1) u[1] = (i + 1) * passo; else trocos.push([i * passo, (i + 1) * passo]);
    }
    // Restos curtos são a espessura das paredes entre divisões vizinhas, não fachada.
    if (trocos.length && !(trocos.length === 1 && trocos[0][1] - trocos[0][0] > w.L - 1)) for (let i = trocos.length - 1; i >= 0; i--) if (trocos[i][1] - trocos[i][0] < 500) trocos.splice(i, 1);
    const comp = trocos.reduce((s, [a, b]) => s + b - a, 0);
    return { parede: w, trocos, fracao: comp / w.L, deduzido: true };
  });
}
export const noTroco = (trocos, t) => trocos.some(([a, b]) => t >= a - 1 && t <= b + 1);

/** Azimute (graus a partir do norte, sentido dos ponteiros) para onde a face exterior da parede está virada. */
export function azimute(w, norte = 0) {
  const g = (Math.atan2(-w.n.x, w.n.y) * 180) / Math.PI; // 0 = para cima no ecrã
  return (((g - (+norte || 0)) % 360) + 360) % 360;
}
const PONTOS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
export const nomeAzimute = (a) => PONTOS[Math.round(a / 45) % 8];

/** Planta geral com os pisos alinhados pelo `desvio` da Planta e a altura absoluta (para medir entre pisos). */
export function absoluto(doc, divId, pos) {
  const d = divisaoDe(doc, divId), c = canto(d), p = infoPiso(doc, d?.piso);
  return { x: c.x + pos.x + p.desvio.x, y: c.y + pos.y + p.desvio.y, z: (pos.z || 0) + p.cota, piso: d?.piso || '' };
}
export function ordemNome(nome) {
  const s = String(nome || '').toLowerCase();
  if (/cave|subcave|-1/.test(s)) return -1;
  if (/r[eé]s|r\/c|t[eé]rreo/.test(s)) return 0;
  const m = s.match(/(\d+)/);
  if (m) return +m[1];
  if (/s[oó]t[aã]o/.test(s)) return 50;
  return 0;
}
export function infoPiso(doc, piso) {
  const p = doc.extensoes?.planta?.pisos?.[piso || ''] || {};
  const ordem = Number.isFinite(+p.ordem) && p.ordem != null ? +p.ordem : ordemNome(piso);
  return { ordem, cota: Number.isFinite(+p.cota) && p.cota != null ? +p.cota : ordem * 2900, desvio: { x: +p.desvio?.x || 0, y: +p.desvio?.y || 0 } };
}

/** Móveis da divisão junto a uma parede: [{t0,t1,z0,z1,n0,tipo}] nas coordenadas da parede. */
export function moveisNaParede(doc, d, w) {
  const r = [];
  for (const m of doc.moveis || []) {
    if (m.divisao !== d.id || !m.pos || !m.dim) continue;
    const g = ((+m.rotacao || 0) * Math.PI) / 180, cs = Math.cos(g), sn = Math.sin(g);
    const pts = [[0, 0], [m.dim.l, 0], [m.dim.l, m.dim.p], [0, m.dim.p]].map(([x, y]) => {
      const X = m.pos.x + x * cs - y * sn - w.a.x, Y = m.pos.y + x * sn + y * cs - w.a.y;
      return { t: X * w.u.x + Y * w.u.y, n: X * w.n.x + Y * w.n.y };
    });
    const t = pts.map((p) => p.t), n = pts.map((p) => p.n);
    r.push({ t0: Math.min(...t), t1: Math.max(...t), n0: Math.min(...n), z0: +m.pos.z || 0, z1: (+m.pos.z || 0) + (+m.dim.a || 0), tipo: m.tipo });
  }
  return r;
}
