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
/** Obstáculos arrumados em quadrados de 0,4 m vistos de cima: cada raio só experimenta os dos quadrados por onde passa. */
const L = 0.4;
class Grelha {
  constructor(obs) {
    this.obs = obs; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const o of obs) { x0 = Math.min(x0, o.cx - o.r); x1 = Math.max(x1, o.cx + o.r); z0 = Math.min(z0, o.cz - o.r); z1 = Math.max(z1, o.cz + o.r); }
    const W = obs.length ? Math.ceil((x1 - x0) / L) + 1 : 0, H = obs.length ? Math.ceil((z1 - z0) / L) + 1 : 0, cel = Array.from({ length: W * H }, () => []);
    obs.forEach((o, i) => { const c = Math.abs(o.c), s = Math.abs(o.s), ex = o.hx * c + o.hz * s + 1e-6, ez = o.hx * s + o.hz * c + 1e-6;
      for (let b = Math.max(0, Math.floor((o.cz - ez - z0) / L)); b < H && b <= (o.cz + ez - z0) / L; b++) for (let a = Math.max(0, Math.floor((o.cx - ex - x0) / L)); a < W && a <= (o.cx + ex - x0) / L; a++) cel[b * W + a].push(i); });
    Object.assign(this, { cel, W, H, x0, z0, visto: new Int32Array(obs.length), vez: 0, serve: new Uint8Array(obs.length).fill(1), ult: -1 });
  }
  tapado(x, y, z, dx, dy, dz) {
    const { obs, cel, W, H, visto, serve } = this, vez = this.vez = (this.vez + 1) | 0; if (this.ult >= 0 && serve[this.ult]) { visto[this.ult] = vez; if (tapa(obs[this.ult], x, y, z, dx, dy, dz)) return true; }
    const X = (x - this.x0) / L, Z = (z - this.z0) / L, DX = dx / L, DZ = dz / L, sa = DX > 0 ? 1 : -1, sb = DZ > 0 ? 1 : -1, ta = DX ? Math.abs(1 / DX) : 1e9, tb = DZ ? Math.abs(1 / DZ) : 1e9;
    let a = Math.floor(X), b = Math.floor(Z), ma = DX ? (DX > 0 ? a + 1 - X : X - a) * ta : 1e9, mb = DZ ? (DZ > 0 ? b + 1 - Z : Z - b) * tb : 1e9;
    for (;;) {
      if (a >= 0 && b >= 0 && a < W && b < H) { const l = cel[b * W + a]; for (let j = 0; j < l.length; j++) { const i = l[j]; if (visto[i] === vez) continue; visto[i] = vez; if (serve[i] && tapa(obs[i], x, y, z, dx, dy, dz)) { this.ult = i; return true; } } }
      if (ma < mb) { if (ma > 1) return false; ma += ta; a += sa; } else { if (mb > 1) return false; mb += tb; b += sb; }
    }
  }
}

export class Forno {
  /** pontos: {p, n (Float32Array), area, rho (reflexão), sala (índice), rua (0/1), dono} ; nSalas */
  constructor(pontos, obstaculos, nSalas) {
    Object.assign(this, pontos); this.N = this.p.length / 3; this.obs = obstaculos; this.nSalas = nSalas;
    this.irr = new Float32Array(this.N * 3); this.ao = new Float32Array(this.N).fill(1); this.luzes = new Map();
    this.absorve = new Float32Array(nSalas).fill(1e-3);
    for (let i = 0; i < this.N; i++) this.absorve[this.sala[i]] += this.area[i] * (1 - this.rho[i]);
  }
  get grelha() { if (this._g?.obs !== this.obs || this._g.serve.length !== this.obs.length) this._g = new Grelha(this.obs); return this._g; }
  /** Cantos mais escuros: parte do hemisfério livre até 0,9 m. */
  *cantos() {
    const R = 0.9, dirs = []; for (let i = 0; i < 10; i++) { const z = Math.sqrt((i + 0.5) / 10), r = Math.sqrt(1 - z * z), f = i * 2.39996; dirs.push([r * Math.cos(f), r * Math.sin(f), z]); }
    const { p, n } = this, G = this.grelha;
    for (let i = 0; i < this.N; i++) {
      const x = p[3 * i], y = p[3 * i + 1], z = p[3 * i + 2], nx = n[3 * i], ny = n[3 * i + 1], nz = n[3 * i + 2];
      const a = Math.abs(ny) < 0.9 ? [nz, 0, -nx] : [1, 0, 0], l = Math.hypot(...a) || 1, tx = a[0] / l, tz = a[2] / l, bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx;
      let livre = 0;
      for (const d of dirs) {
        const dx = (tx * d[0] + bx * d[1] + nx * d[2]) * R, dy = (by * d[1] + ny * d[2]) * R, dz = (tz * d[0] + bz * d[1] + nz * d[2]) * R;
        if (!G.tapado(x + nx * 0.02, y + ny * 0.02, z + nz * 0.02, dx, dy, dz)) livre++;
      }
      this.ao[i] = 0.25 + 0.75 * livre / dirs.length;
      if (i % 4000 === 3999) yield;
    }
  }
  /** fontes: [{x,y,z, n?:[x,y,z] (emite só para esse lado), f (fração do fluxo)}]; dono = objeto que não tapa a sua própria luz */
  acender(id, fontes, dono, andar = 0, alcance = 9) {
    const { p, n } = this, idx = [], val = [], salas = new Float32Array(this.nSalas);
    const cx = fontes.reduce((s, f) => s + f.x, 0) / fontes.length, cz = fontes.reduce((s, f) => s + f.z, 0) / fontes.length;
    const R = alcance + Math.max(...fontes.map((f) => Math.hypot(f.x - cx, f.z - cz))), G = this.grelha; this.obs.forEach((o, i) => { G.serve[i] = Math.hypot(o.cx - cx, o.cz - cz) < R + o.r && (!dono || o.dono !== dono) ? 1 : 0; });
    for (let i = 0; i < this.N; i++) {
      const x = p[3 * i], z = p[3 * i + 2]; if (this.andar && this.andar[i] !== andar) continue; if (Math.abs(x - cx) > R || Math.abs(z - cz) > R) continue;
      const nx = n[3 * i], ny = n[3 * i + 1], nz = n[3 * i + 2], X = x + nx * 0.015, Y = p[3 * i + 1] + ny * 0.015, Z = z + nz * 0.015; let e = 0;
      for (const f of fontes) {
        const dx = f.x - X, dy = f.y - Y, dz = f.z - Z, d2 = dx * dx + dy * dy + dz * dz, c = dx * nx + dy * ny + dz * nz; if (c <= 0 || d2 > R * R) continue;
        const d = Math.sqrt(d2); let I = 1 / (2 * TAU);
        if (f.n) { const k = -(dx * f.n[0] + dy * f.n[1] + dz * f.n[2]) / d; if (k <= 0) continue; I = k / Math.PI; }
        if (!G.tapado(X, Y, Z, dx, dy, dz)) e += f.f * I * (c / d) / Math.max(d2, 0.02);
      }
      if (e > 1e-6) { idx.push(i); val.push(e); salas[this.sala[i]] += e * this.area[i] * this.rho[i]; }
    }
    G.serve.fill(1); for (let s = 0; s < this.nSalas; s++) salas[s] /= this.absorve[s];          // luz refletida, já com todos os ressaltos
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
