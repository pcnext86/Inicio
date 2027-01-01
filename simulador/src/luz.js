// Luz física por divisão: para cada lâmpada guarda-se quanto ela ilumina cada ponto (em lux por lúmen).
// Mudar cor, brilho ou ligar/desligar é só somar outra vez, por isso é imediato, seja qual for o número de luzes.
import { TAU } from './sim.js';

/** Obstáculo: caixa rodada à volta do eixo vertical. */
export const caixa = (cx, cy, cz, hx, hy, hz, rot = 0, dono = null) => ({ cx, cy, cz, hx, hy, hz, c: Math.cos(rot), s: Math.sin(rot), r: Math.hypot(hx, hz), dono });

export function tapa(o, x, y, z, dx, dy, dz) {
  const px = x - o.cx, pz = z - o.cz, c = o.c, s = o.s; let t0 = 0.002, t1 = 0.998, a = y - o.cy, d = dy, h = o.hy, u, v;
  if (d < 1e-9 && d > -1e-9) { if (a >= h || a <= -h) return false; } else { u = (-h - a) / d; v = (h - a) / d; if (u > v) { const q = u; u = v; v = q; } if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 >= t1) return false; }
  a = px * c - pz * s; d = dx * c - dz * s; h = o.hx;
  if (d < 1e-9 && d > -1e-9) { if (a >= h || a <= -h) return false; } else { u = (-h - a) / d; v = (h - a) / d; if (u > v) { const q = u; u = v; v = q; } if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 >= t1) return false; }
  a = px * s + pz * c; d = dx * s + dz * c; h = o.hz;
  if (d < 1e-9 && d > -1e-9) return a < h && a > -h; u = (-h - a) / d; v = (h - a) / d; if (u > v) { const q = u; u = v; v = q; } return Math.max(u, t0) < Math.min(v, t1);
}
/** Índice do primeiro obstáculo que tapa o caminho, ou -1. B = círculos em planta [x, z, r]: afasta depressa os que ficam longe do raio. */
function primeiro(obs, B, x, y, z, dx, dy, dz) {
  const l2 = dx * dx + dz * dz;
  for (let i = 0, j = 0; i < obs.length; i++, j += 3) {
    const px = B[j] - x, pz = B[j + 1] - z, r = B[j + 2], k = px * dz - pz * dx; if (k * k > r * r * l2 && px * px + pz * pz > r * r) continue;
    const e = px * dx + pz * dz; if (px * px + pz * pz > r * r && (e < 0 || e > l2 + r * Math.sqrt(l2))) continue;
    if (tapa(obs[i], x, y, z, dx, dy, dz)) return i;
  }
  return -1;
}
const circulos = (obs) => { const B = new Float64Array(obs.length * 3); obs.forEach((o, i) => { B[3 * i] = o.cx; B[3 * i + 1] = o.cz; B[3 * i + 2] = o.r + 1e-6; }); return B; };

export class Forno {
  /** pontos: {p, n (Float32Array), area, rho (reflexão), sala (índice), rua (0/1), dono} ; nSalas */
  constructor(pontos, obstaculos, nSalas) {
    Object.assign(this, pontos); this.N = this.p.length / 3; this.obs = obstaculos; this.nSalas = nSalas;
    this.irr = new Float32Array(this.N * 3); this.ao = new Float32Array(this.N).fill(1); this.luzes = new Map();
    this.absorve = new Float32Array(nSalas).fill(1e-3);
    for (let i = 0; i < this.N; i++) this.absorve[this.sala[i]] += this.area[i] * (1 - this.rho[i]);
  }
  perto(x, z, R) { return this.obs.filter((o) => Math.hypot(o.cx - x, o.cz - z) < R + o.r); }
  /** Cantos mais escuros: parte do hemisfério livre até 0,9 m. */
  *cantos() {
    const R = 0.9, dirs = []; for (let i = 0; i < 10; i++) { const z = Math.sqrt((i + 0.5) / 10), r = Math.sqrt(1 - z * z), f = i * 2.39996; dirs.push([r * Math.cos(f), r * Math.sin(f), z]); }
    const { p, n } = this, cel = new Map();
    for (let i = 0; i < this.N; i++) {
      const x = p[3 * i], y = p[3 * i + 1], z = p[3 * i + 2], nx = n[3 * i], ny = n[3 * i + 1], nz = n[3 * i + 2];
      const k = Math.floor(x) + ',' + Math.floor(z); let obs = cel.get(k); if (!obs) { cel.set(k, obs = this.perto(Math.floor(x) + 0.5, Math.floor(z) + 0.5, R + 0.75)); obs.B = circulos(obs); }
      const a = Math.abs(ny) < 0.9 ? [nz, 0, -nx] : [1, 0, 0], l = Math.hypot(...a) || 1, tx = a[0] / l, tz = a[2] / l, bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx;
      let livre = 0;
      for (const d of dirs) {
        const dx = (tx * d[0] + bx * d[1] + nx * d[2]) * R, dy = (by * d[1] + ny * d[2]) * R, dz = (tz * d[0] + bz * d[1] + nz * d[2]) * R;
        if (primeiro(obs, obs.B, x + nx * 0.02, y + ny * 0.02, z + nz * 0.02, dx, dy, dz) < 0) livre++;
      }
      this.ao[i] = 0.25 + 0.75 * livre / dirs.length;
      if (i % 4000 === 3999) yield;
    }
  }
  /** fontes: [{x,y,z, n?:[x,y,z] (emite só para esse lado), f (fração do fluxo)}]; dono = objeto que não tapa a sua própria luz */
  acender(id, fontes, dono, andar = 0, alcance = 9) {
    const { p, n } = this, idx = [], val = [], salas = new Float32Array(this.nSalas);
    const cx = fontes.reduce((s, f) => s + f.x, 0) / fontes.length, cz = fontes.reduce((s, f) => s + f.z, 0) / fontes.length;
    const R = alcance + Math.max(...fontes.map((f) => Math.hypot(f.x - cx, f.z - cz))), obs = this.perto(cx, cz, R).filter((o) => !dono || o.dono !== dono), B = circulos(obs); let ult = null;
    for (let i = 0; i < this.N; i++) {
      const x = p[3 * i], z = p[3 * i + 2]; if (this.andar && this.andar[i] !== andar) continue; if (Math.abs(x - cx) > R || Math.abs(z - cz) > R) continue;
      const nx = n[3 * i], ny = n[3 * i + 1], nz = n[3 * i + 2], X = x + nx * 0.015, Y = p[3 * i + 1] + ny * 0.015, Z = z + nz * 0.015; let e = 0;
      for (const f of fontes) {
        const dx = f.x - X, dy = f.y - Y, dz = f.z - Z, d2 = dx * dx + dy * dy + dz * dz, c = dx * nx + dy * ny + dz * nz; if (c <= 0 || d2 > R * R) continue;
        const d = Math.sqrt(d2); let I = 1 / (2 * TAU);
        if (f.n) { const k = -(dx * f.n[0] + dy * f.n[1] + dz * f.n[2]) / d; if (k <= 0) continue; I = k / Math.PI; }
        if (ult && tapa(ult, X, Y, Z, dx, dy, dz)) continue;
        const t = primeiro(obs, B, X, Y, Z, dx, dy, dz); if (t >= 0) ult = obs[t]; else e += f.f * I * (c / d) / Math.max(d2, 0.02);
      }
      if (e > 1e-6) { idx.push(i); val.push(e); salas[this.sala[i]] += e * this.area[i] * this.rho[i]; }
    }
    for (let s = 0; s < this.nSalas; s++) salas[s] /= this.absorve[s];          // luz refletida, já com todos os ressaltos
    // a luz refletida também passa de divisão em divisão pelas portas abertas
    if (this.passagens?.length) { const b = Float32Array.from(salas); for (let k = 0; k < 4; k++) { const t = Float32Array.from(b); for (const [p, q, A] of this.passagens) { t[q] += salas[p] * A * 0.5 / this.absorve[q]; t[p] += salas[q] * A * 0.5 / this.absorve[p]; } salas.set(t); } }
    this.luzes.set(id, { idx: Uint32Array.from(idx), val: Float32Array.from(val), salas });
  }
  /** pesos: Map id -> [r,g,b] em lúmens; ceu: [r,g,b] lux para os pontos da rua. Devolve a luz refletida por sala. */
  somar(pesos, ceu, base = 0) {
    const { irr, ao, sala, rua, N } = this, amb = new Float32Array(this.nSalas * 3).map((_, i) => base * [0.75, 0.9, 1.3][i % 3]); irr.fill(0);
    for (const [id, w] of pesos) {
      const l = this.luzes.get(id); if (!l || !(w[0] + w[1] + w[2] > 0)) continue;
      const { idx, val } = l, [r, g, b] = w;
      for (let k = 0; k < idx.length; k++) { const j = idx[k] * 3, e = val[k]; irr[j] += e * r; irr[j + 1] += e * g; irr[j + 2] += e * b; }
      for (let s = 0; s < this.nSalas; s++) { const e = l.salas[s]; amb[3 * s] += e * r; amb[3 * s + 1] += e * g; amb[3 * s + 2] += e * b; }
    }
    for (let i = 0; i < N; i++) { const s = sala[i] * 3, j = i * 3, a = ao[i], c = rua[i] * (0.65 + 0.35 * this.n[j + 1]); irr[j] += a * (amb[s] + c * ceu[0]); irr[j + 1] += a * (amb[s + 1] + c * ceu[1]); irr[j + 2] += a * (amb[s + 2] + c * ceu[2]); }
    return amb;
  }
}
