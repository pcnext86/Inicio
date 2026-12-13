// Geometria da planta (sem DOM): polígonos, paredes com espessura, aberturas e peças para o 3D.
// Convenções do CASA-FORMATO.md: x para a direita, y para baixo, mm. O contorno é a face interior das
// paredes em sentido horário no ecrã, por isso o interior fica à direita de quem percorre cada parede.

export const PE_DIREITO = 2600;
export const ESPESSURA_INTERIOR = 100;
export const ESPESSURA_EXTERIOR = 300;

export const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
export const add = (a, b) => ({ x: a.x + b.x, y: a.y + b.y });
export const mul = (a, k) => ({ x: a.x * k, y: a.y * k });
export const comp = (a) => Math.hypot(a.x, a.y);
export const dist = (a, b) => comp(sub(a, b));
export const pt = (p) => (Array.isArray(p) ? { x: +p[0] || 0, y: +p[1] || 0 } : { x: +p.x || 0, y: +p.y || 0 });

/** Área com sinal no ecrã (y para baixo): positiva = sentido horário. */
export function areaComSinal(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pt(pts[i]), b = pt(pts[(i + 1) % pts.length]);
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}
export const area = (pts) => Math.abs(areaComSinal(pts));
export const sentidoHorario = (pts) => areaComSinal(pts) > 0;

export function perimetro(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) s += dist(pt(pts[i]), pt(pts[(i + 1) % pts.length]));
  return s;
}

export function caixa(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts.map(pt)) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return { x0, y0, x1, y1, l: x1 - x0, a: y1 - y0 };
}

export function dentro(p, pts) {
  let r = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pt(pts[i]), b = pt(pts[j]);
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) r = !r;
  }
  return r;
}

/** Projeção de p no segmento ab: {t (0..1), d (mm ao longo), distancia (mm até ao segmento), ponto}. */
export function projetar(p, a, b) {
  const ab = sub(b, a), L = comp(ab) || 1;
  let t = ((p.x - a.x) * ab.x + (p.y - a.y) * ab.y) / (L * L);
  t = Math.max(0, Math.min(1, t));
  const q = add(a, mul(ab, t));
  return { t, d: t * L, distancia: dist(p, q), ponto: q, L };
}

/** Segmentos que se cruzam (sem contar extremidades partilhadas). */
function cruzam(a, b, c, d) {
  const o = (p, q, r) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}
export function autoIntersecta(pts) {
  const P = pts.map(pt), n = P.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (cruzam(P[i], P[(i + 1) % n], P[j], P[(j + 1) % n])) return true;
    }
  return false;
}

// ------------------------------------------------------------------ divisões

/** Contorno em coordenadas da planta geral (mm). */
export function contornoGlobal(div) {
  const c = div.canto || { x: 0, y: 0 };
  return (div.contorno || []).map((p) => ({ x: (c.x || 0) + pt(p).x, y: (c.y || 0) + pt(p).y }));
}

/** Parede n (índice) da divisão: extremos globais, vetor unitário, normal para fora, comprimento. */
export function paredeGeom(div, i, G = contornoGlobal(div)) {
  const n = G.length, a = G[i], b = G[(i + 1) % n];
  const L = dist(a, b) || 1;
  const u = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
  // interior à direita (no ecrã com y para baixo): (-u.y, u.x); fora: (u.y, -u.x)
  return { a, b, L, u, fora: { x: u.y, y: -u.x }, dentro: { x: -u.y, y: u.x } };
}

export const espessuraDe = (div, parede) =>
  Number(parede?.espessura) > 0 ? Number(parede.espessura) : parede?.tipo === 'exterior' ? ESPESSURA_EXTERIOR : ESPESSURA_INTERIOR;

function intersecaoLinhas(p, r, q, s) {
  const den = r.x * s.y - r.y * s.x;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((q.x - p.x) * s.y - (q.y - p.y) * s.x) / den;
  return add(p, mul(r, t));
}

/**
 * Face exterior das paredes (offset para fora com a espessura de cada parede, em esquadria).
 * Devolve, para cada vértice i, o ponto exterior onde se juntam a parede i-1 e a parede i.
 */
export function contornoExterior(div, G = contornoGlobal(div)) {
  const n = G.length;
  const paredes = div.paredes || [];
  const out = [];
  for (let i = 0; i < n; i++) {
    const ip = (i - 1 + n) % n;
    const P = paredeGeom(div, ip, G), W = paredeGeom(div, i, G);
    const eP = espessuraDe(div, paredes[ip]), eW = espessuraDe(div, paredes[i]);
    const p0 = add(P.a, mul(P.fora, eP)), w0 = add(W.a, mul(W.fora, eW));
    let x = intersecaoLinhas(p0, P.u, w0, W.u);
    // paralelas, ou esquadria demasiado comprida (ângulos muito agudos): fica-se pelo ponto da própria parede
    if (!x || dist(x, G[i]) > 4 * Math.max(eP, eW)) x = w0;
    out.push(x);
  }
  return out;
}

/** Aberturas de uma parede, ordenadas, com avisos de sobreposição e de saírem da parede. */
export function verificarAberturas(div, i, G = contornoGlobal(div)) {
  const avisos = [];
  const par = (div.paredes || [])[i];
  const { L } = paredeGeom(div, i, G);
  const pe = Number(div.peDireito) || PE_DIREITO;
  const abs = [...(par?.aberturas || [])].sort((p, q) => p.x - q.x);
  let fim = -Infinity;
  for (const ab of abs) {
    const nome = ab.tipo === 'janela' ? 'A janela' : ab.tipo === 'vao' ? 'O vão' : 'A porta';
    if (ab.x < 0 || ab.x + ab.largura > L + 0.5) avisos.push(`${nome} ${ab.id} sai da parede ${par.id} (${Math.round(L)} mm).`);
    if ((ab.peitoril || 0) + (ab.altura || 0) > pe) avisos.push(`${nome} ${ab.id} é mais alta do que o pé-direito (${pe} mm).`);
    if (ab.x < fim) avisos.push(`${nome} ${ab.id} sobrepõe-se a outra abertura na parede ${par.id}.`);
    fim = Math.max(fim, ab.x + ab.largura);
  }
  return avisos;
}

export function verificarDivisao(div) {
  const avisos = [];
  const c = div.contorno || [];
  if (c.length < 3) { avisos.push(`${div.nome || div.id}: o contorno tem menos de 3 vértices.`); return avisos; }
  if (autoIntersecta(c)) avisos.push(`${div.nome || div.id}: o contorno cruza-se a si próprio.`);
  if ((div.paredes || []).length !== c.length) avisos.push(`${div.nome || div.id}: o número de paredes não bate com o contorno.`);
  const G = contornoGlobal(div);
  for (let i = 0; i < c.length; i++) {
    if (paredeGeom(div, i, G).L < 1) avisos.push(`${div.nome || div.id}: há dois vértices no mesmo sítio.`);
    avisos.push(...verificarAberturas(div, i, G));
  }
  return avisos;
}

// ------------------------------------------------------------------ peças para o 3D

/**
 * Peças das paredes de uma divisão: prismas {base: [4 pontos globais mm], z0, z1, tipo}.
 * Cada parede é cortada nas aberturas: troço cheio, por baixo do peitoril e por cima da padieira.
 * Também devolve os vidros das janelas e as folhas das portas (finos, a meio da parede).
 */
export function pecasParedes(div) {
  const G = contornoGlobal(div);
  const n = G.length;
  if (n < 3) return [];
  const E = contornoExterior(div, G);
  const pe = Number(div.peDireito) || PE_DIREITO;
  const pecas = [];
  for (let i = 0; i < n; i++) {
    const g = paredeGeom(div, i, G);
    const par = (div.paredes || [])[i] || {};
    const e = espessuraDe(div, par);
    const A = E[i], B = E[(i + 1) % n];
    const interior = (d) => add(g.a, mul(g.u, d));
    const exterior = (d) => (d <= 0 ? A : d >= g.L ? B : add(interior(d), mul(g.fora, e)));
    const quad = (d0, d1) => [interior(d0), interior(d1), exterior(d1), exterior(d0)];
    const cortes = [...(par.aberturas || [])]
      .map((ab) => ({ ...ab, x0: Math.max(0, +ab.x || 0), x1: Math.min(g.L, (+ab.x || 0) + (+ab.largura || 0)) }))
      .filter((ab) => ab.x1 > ab.x0)
      .sort((p, q) => p.x0 - q.x0);
    let d = 0;
    for (const ab of cortes) {
      if (ab.x0 > d) pecas.push({ base: quad(d, ab.x0), z0: 0, z1: pe, tipo: 'parede', parede: par.id });
      const x0 = Math.max(d, ab.x0);
      if (ab.x1 <= x0) continue;
      const peit = Math.max(0, +ab.peitoril || 0), topo = Math.min(pe, peit + (+ab.altura || 0));
      if (peit > 0) pecas.push({ base: quad(x0, ab.x1), z0: 0, z1: peit, tipo: 'parede', parede: par.id });
      if (topo < pe) pecas.push({ base: quad(x0, ab.x1), z0: topo, z1: pe, tipo: 'parede', parede: par.id });
      // vidro ou folha da porta: placa fina a meio da espessura
      if (ab.tipo === 'janela' || ab.tipo === 'porta') {
        const meio = e / 2, f = ab.tipo === 'janela' ? 12 : 40;
        const p0 = add(interior(x0), mul(g.fora, meio - f / 2)), p1 = add(interior(ab.x1), mul(g.fora, meio - f / 2));
        const q1 = add(p1, mul(g.fora, f)), q0 = add(p0, mul(g.fora, f));
        pecas.push({ base: [p0, p1, q1, q0], z0: peit, z1: topo, tipo: ab.tipo, abertura: ab.id });
      }
      d = Math.max(d, ab.x1);
    }
    if (d < g.L) pecas.push({ base: quad(d, g.L), z0: 0, z1: pe, tipo: 'parede', parede: par.id });
  }
  return pecas;
}

// ------------------------------------------------------------------ móveis

/** Retângulo de um móvel em coordenadas globais (4 cantos) a partir de pos/rotacao/dim (§2.1). */
export function cantosMovel(m, div) {
  if (!m?.pos || !m?.dim || !div) return null;
  const r = ((m.rotacao || 0) * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  const cx = (div.canto?.x || 0) + m.pos.x, cy = (div.canto?.y || 0) + m.pos.y;
  const local = [[0, 0], [m.dim.l, 0], [m.dim.l, m.dim.p], [0, m.dim.p]];
  return local.map(([lx, ly]) => ({ x: cx + lx * c - ly * s, y: cy + lx * s + ly * c }));
}
