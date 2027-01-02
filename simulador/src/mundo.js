// Constrói a casa em 3D a partir do modelo e trata da luz. x da planta -> X, y da planta -> Z, altura -> Y.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mat, vidro, fosco } from './materiais.js';
import { movel, aparelho, APARELHOS, FEITIOS, MOVEIS } from './modelos.js';
import { Forno, caixa } from './luz.js';
import * as sim from './sim.js';

const GR = Math.PI / 180;
/** O olho habitua-se ao branco quente ou frio: fica mais perto do neutro. Nas cores não mexe. */
export const olho = (a, c) => a.modo === 'cor' || a.efeito ? c : c.map((x) => Math.max(0.02, x) ** 0.36);
export const PAREDE = 0.05;
/** Interior da divisão, já com a espessura das paredes quando a planta as tem coladas. */
export function rect(M, d) {
  const r = { x0: d.x, y0: d.y, x1: d.x + d.w, y1: d.y + d.h }, cola = (x, y) => !d.rua && M.divisoes.some((o) => o !== d && !o.rua && o.piso === d.piso && sim.dentro(o, x, y, 0.001)), c = sim.centro(d);
  const al = (f) => [0.2, 0.5, 0.8].some(f);
  if (al((t) => cola(d.x - 0.06, d.y + d.h * t))) r.x0 += PAREDE; if (al((t) => cola(d.x + d.w + 0.06, d.y + d.h * t))) r.x1 -= PAREDE;
  if (al((t) => cola(d.x + d.w * t, d.y - 0.06))) r.y0 += PAREDE; if (al((t) => cola(d.x + d.w * t, d.y + d.h + 0.06))) r.y1 -= PAREDE;
  return { ...r, cx: c.x, cy: c.y };
}
/** As 4 paredes: origem, direção, normal para dentro, comprimento. */
export function paredes(M, d) {
  const r = rect(M, d), w = r.x1 - r.x0, h = r.y1 - r.y0;
  return [{ n: 'cima', x: r.x0, y: r.y0, ux: 1, uy: 0, nx: 0, ny: 1, L: w }, { n: 'direita', x: r.x1, y: r.y0, ux: 0, uy: 1, nx: -1, ny: 0, L: h }, { n: 'baixo', x: r.x1, y: r.y1, ux: -1, uy: 0, nx: 0, ny: -1, L: w }, { n: 'esquerda', x: r.x0, y: r.y1, ux: 0, uy: -1, nx: 1, ny: 0, L: h }];
}
/** Parte da malha acima (lado 1) ou abaixo (lado -1) da altura y0, com os triângulos cortados a direito. */
function corta(g, y0, lado) {
  const A = ['position', 'normal', 'uv'].map((k) => [k, g.attributes[k]]).filter((x) => x[1]), out = A.map(() => []), idx = g.index, n = idx ? idx.count : g.attributes.position.count, ponto = (i) => A.map(([, a]) => Array.from({ length: a.itemSize }, (_, k) => a.getComponent(i, k))), alt = (p) => (p[0][1] - y0) * lado; let N = 0;
  for (let t = 0; t < n; t += 3) { const T = [0, 1, 2].map((k) => ponto(idx ? idx.getX(t + k) : t + k)), P = []; T.forEach((a, k) => { const b = T[(k + 1) % 3], x = alt(a), y = alt(b); if (x >= 0) P.push(a); if ((x > 0 && y < 0) || (x < 0 && y > 0)) { const f = x / (x - y); P.push(a.map((v, j) => v.map((u, m) => u + (b[j][m] - u) * f))); } });
    for (let k = 1; k + 1 < P.length; k++) for (const p of [P[0], P[k], P[k + 1]]) { p.forEach((v, j) => out[j].push(...v)); N++; } }
  const r = new THREE.BufferGeometry(); A.forEach(([k, a], j) => r.setAttribute(k, new THREE.Float32BufferAttribute(out[j], a.itemSize))); return r.setIndex([...Array(N).keys()]);
}
const zAb = (a) => a.tipo === 'janela' ? [a.peit ?? 0.9, (a.peit ?? 0.9) + (a.alt || 1.2)] : [a.tipo === 'vao' ? a.peit || 0 : 0, a.alt || 2.02]; // vão com peit: começa acima do chão (degraus)
/** Parte envidraçada, por onde entra a luz: janela inteira, ou porta com vidro (a.vidro = altura onde o vidro começa). */
const zVidro = (a) => a.tipo === 'porta' && a.vidro != null ? [a.vidro, (a.alt || 2.02) - 0.12] : zAb(a);
export function furos(M, d, p) {
  const l = [];
  for (const a of M.aberturas) {
    if (a.piso !== d.piso || (a.o === 'V') !== (p.ux === 0)) continue;
    const dx = a.x - p.x, dy = a.y - p.y, s = dx * p.ux + dy * p.uy, k = Math.abs(dx * p.nx + dy * p.ny); if (k > 0.38) continue;
    const a0 = Math.max(0, s - a.larg / 2), a1 = Math.min(p.L, s + a.larg / 2), [z0, z1] = zAb(a); if (a1 - a0 > 0.05) l.push({ a0, a1, z0, z1: Math.min(z1, d.pd || 2.6), a });
  }
  return l;
}
function grelha(L, passo, cortes) { const n = Math.max(1, Math.round(L / passo)), s = new Set([0, L]); for (let i = 1; i < n; i++) s.add(+(L * i / n).toFixed(4)); for (const c of cortes) if (c > 0 && c < L) s.add(+c.toFixed(4)); const l = [...s].sort((a, b) => a - b); return l.filter((v, i) => i === 0 || v - l[i - 1] > 0.004); }
/** Superfície plana em grelha: o = origem, u e v = direções; fura(s, t) diz se o quadrado fica de fora. */
function face(o, u, v, n, S, T, fura) {
  const P = [], N = [], U = [], I = [], ns = S.length;
  for (const t of T) for (const s of S) { P.push(o[0] + u[0] * s + v[0] * t, o[1] + u[1] * s + v[1] * t, o[2] + u[2] * s + v[2] * t); N.push(...n); U.push(Math.abs(n[1]) > 0.5 ? o[0] + u[0] * s + v[0] * t : s, Math.abs(n[1]) > 0.5 ? o[2] + u[2] * s + v[2] * t : t); }
  const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], f = c[0] * n[0] + c[1] * n[1] + c[2] * n[2] > 0;
  for (let j = 0; j < T.length - 1; j++) for (let i = 0; i < ns - 1; i++) { if (fura && fura((S[i] + S[i + 1]) / 2, (T[j] + T[j + 1]) / 2)) continue; const a = j * ns + i, b = a + 1, d = a + ns, e = d + 1; f ? I.push(a, b, e, a, e, d) : I.push(a, e, b, a, d, e); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g;
}
/** Onde fica e para onde olha um aparelho: [x, altura, y, rotação em graus]. */
export function lugar(M, a) {
  const d = M.divisoes.find((q) => q.id === a.div), t = a.tipo === 'lampada' ? FEITIOS[a.feitio || 'lampada']?.z : APARELHOS[a.tipo]?.z;
  return [a.x, a.z ?? (t === 'teto' ? d?.pd || 2.6 : a.tipo === 'fita' ? 2.2 : APARELHOS[a.tipo]?.alt ?? (t === 'mesa' ? 0.75 : 0)), a.y, a.rot || 0];
}

export class Mundo {
  constructor(renderer, cena) {
    Object.assign(this, { renderer, cena }); cena.background = new THREE.Color('#9fb2c8'); this.andares = new Map(); this.raiz = new THREE.Group(); cena.add(this.raiz); this.itens = new Map(); this.salas = new Map(); this.escala = 0.01; this.quente = 0; this.vez = 0;
    this.sol = new THREE.DirectionalLight('#fff3df', 0); this.sol.castShadow = true; this.sol.shadow.mapSize.set(2048, 2048); this.sol.shadow.bias = -0.0004; this.sol.shadow.normalBias = 0.02; cena.add(this.sol, this.sol.target);
    this.pm = new THREE.PMREMGenerator(renderer); this.rt = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType }); this.cubo = new THREE.CubeCamera(0.03, 30, this.rt); cena.add(this.cubo);
  }
  limpa() { this.raiz.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && !o.material.userData.partilhado && o.material.isMeshBasicMaterial) o.material.dispose(); }); this.raiz.clear(); this.andares = new Map(); this.itens.clear(); this.salas.clear(); }

  construir(M) {
    this.limpa(); this.M = M; this.obs = []; this.iSala = new Map(M.divisoes.map((d, i) => [d.id, i])); const passo = this.passo = M.divisoes.length > 8 ? 0.18 : M.divisoes.length > 1 ? 0.15 : 0.1;
    for (const d of M.divisoes) this.sala(d, passo);
    for (const a of M.aberturas) this.abertura(a);
    for (const m of M.moveis) this.poe(m, 'movel'); for (const a of M.aparelhos) this.poe(a, 'aparelho');
    // só para as sombras do sol: paredes e tetos que a câmara não vê
    for (const p of M.pisos) { const ds = new Set(M.divisoes.filter((d) => d.piso === p.id).map((d) => d.id)), as = new Set(M.aberturas.filter((x) => x.piso === p.id).map((x) => x.id)), gs = this.obs.filter((o) => o.casa && (o.sala ? ds.has(o.sala) : as.has(o.dono))).map((o) => new THREE.BoxGeometry(o.hx * 2 + 0.03, o.hy * 2 + (o.hy < 0.06 ? 0.16 : 0.03), o.hz * 2 + 0.03).translate(o.cx, o.cy, o.cz));
      if (gs.length) { const s = new THREE.Mesh(mergeGeometries(gs), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, shadowSide: THREE.FrontSide })); s.castShadow = true; s.userData.sombra = true; this.andar(p.id).add(s); } }
    this.fornos = new Map(); this.fila = []; this.trabalho = null; this.mostrar(this.vista || {}); this.cozer();
  }
  /** Refaz só uma divisão (acabamentos, móveis, aparelhos). A luz fica provisória até o piso voltar a ser calculado. */
  refaz(id) {
    const M = this.M, d = M.divisoes.find((x) => x.id === id), g0 = this.salas.get(id), md = [0, 0, 0]; let n = 0; const junta = (o) => { const a = o.geometry?.attributes.irr; if (!a) return; for (let i = 0; i < a.count; i += 7) { md[0] += a.getX(i); md[1] += a.getY(i); md[2] += a.getZ(i); n++; } }, fora = (g) => { g.traverse((o) => { junta(o); o.geometry?.dispose(); }); g.removeFromParent(); };
    if (g0) { fora(g0); this.salas.delete(id); } for (const [k, g] of [...this.itens]) if (g.userData.tipo !== 'abertura' && g.userData.divs[0] === id) { fora(g); this.itens.delete(k); this.obs = this.obs.filter((o) => o.dono !== k); }
    const abs = M.aberturas.filter((a) => sim.lados(M, a).includes(d)); for (const a of abs) { const g = this.itens.get(a.id); if (g) fora(g); this.itens.delete(a.id); this.obs = this.obs.filter((o) => o.dono !== a.id); }
    this.obs = this.obs.filter((o) => o.sala !== id); this.sala(d, this.passo); for (const a of abs) this.abertura(a); for (const m of M.moveis) if (m.div === id) this.poe(m, 'movel'); for (const a of M.aparelhos) if (a.div === id) this.poe(a, 'aparelho');
    this.media = n ? [id, md.map((v) => v / n)] : null;
    this.mostrar(this.vista); this.cozer([d.piso]);
  }
  /** Cada piso está no seu grupo, sempre desenhado a partir do chão dele. Na vista da casa toda os grupos vão para o sítio verdadeiro, com um afastamento a mais entre pisos. */
  andar(piso) { let g = this.andares.get(piso); if (!g) { this.andares.set(piso, g = new THREE.Group()); const d = this.desvio(piso); g.position.set(...d); g.userData.piso = piso; this.raiz.add(g); } return g; }
  desvio(piso) { const t = this.vista?.toda, i = this.M.pisos.findIndex((p) => p.id === piso), p = this.M.pisos[i]; return t && p ? [p.dx || 0, (p.cota || 0) + i * (t.afasta || 0), p.dy || 0] : [0, 0, 0]; }
  arruma() { for (const [p, g] of this.andares) { g.position.set(...this.desvio(p)); g.visible = !this.vista?.toda?.sem?.includes(p); } for (const g of this.itens.values()) if (g.userData.poco) for (const o of g.userData.poco) o.visible = !this.vista?.toda; this.raiz.updateMatrixWorld(true); }
  grupo(id) { if (!this.salas.has(id)) { const g = new THREE.Group(); g.userData.div = id; this.andar(this.M.divisoes.find((d) => d.id === id)?.piso).add(g); this.salas.set(id, g); } return this.salas.get(id); }
  malha(g, geo, m, sala, extra = {}) { const me = new THREE.Mesh(geo, m); me.receiveShadow = true; Object.assign(me.userData, { coze: true, sala, ...extra }); g.add(me); return me; }
  sala(d, passo) {
    if (d.rua) passo *= 2; const M = this.M, g = this.grupo(d.id), r = rect(M, d), H = d.pd || 2.6, w = r.x1 - r.x0, h = r.y1 - r.y0, mx = d.mat || {};
    const chao = mx.chao || (d.ext ? ['mosaico', '#b9ada0'] : ['mosaico', '#d9d3cb']), par = mx.parede || (d.ext ? ['reboco', '#ece8e0'] : ['tinta', '#f0eeea']), tet = mx.teto || ['tinta', '#f5f4f1'];
    const cor = (l) => mat(l[0], l[1], { ...(l[2] ? { foto: l[2], lado: l[3] || 1 } : {}) }), e = d.ext ? 0 : PAREDE;
    const q = d.furo, fx = d.x - r.x0 + e, fy = d.y - r.y0 + e; // furo = [x, y, largura, comprimento] sem chão, para a escada que desce
    const S = grelha(w + 2 * e, passo, q ? [q[0] + fx, q[0] + q[2] + fx] : []), T = grelha(h + 2 * e, passo, q ? [q[1] + fy, q[1] + q[3] + fy] : []);
    this.malha(g, face([r.x0 - e, d.sobe || 0, r.y0 - e], [1, 0, 0], [0, 0, 1], [0, 1, 0], S, T, q && ((s, t) => s > q[0] + fx && s < q[0] + q[2] + fx && t > q[1] + fy && t < q[1] + q[3] + fy)), cor(chao), d.id, { parte: 'chao', div: d.id });
    if (!d.ext || d.coberto) { const t = this.malha(g, face([r.x0, H, r.y0], [1, 0, 0], [0, 0, 1], [0, -1, 0], grelha(w, passo * 1.4, []), grelha(h, passo * 1.4, [])), cor(tet), d.id, { parte: 'teto', div: d.id }); t.userData.teto = true; this.obs.push(Object.assign(caixa(r.cx, H + 0.06, r.cy, w / 2 + 0.1, 0.05, h / 2 + 0.1), { casa: 1, sala: d.id })); }
    const topo = mat('liso', '#3a3d42', { rug: 0.9 }), rod = mat('liso', mx.rodape || '#e9e6df', { rug: 0.5 });
    paredes(M, d).forEach((p, ip) => {
      const F = furos(M, d, p), viz = (s) => { const x = p.x + p.ux * s - p.nx * 0.3, y = p.y + p.uy * s - p.ny * 0.3; return M.divisoes.some((o) => o !== d && !o.ext && o.piso === d.piso && sim.dentro(o, x, y)); };
      const fura = (s, t) => F.some((f) => s > f.a0 && s < f.a1 && t > f.z0 && t < f.z1) || (d.ext && !d.cheias?.includes(ip) && t > (d.muro ?? 0.9) && !viz(s)), meia = mx.meia, mt = (m0) => (s, t) => fura(s, t) || (m0 ? t > meia[0] : t < meia[0]);
      const fr = d.fachada?.ip === ip, Hs = grelha(fr ? d.fachada.alt : H, passo * 1.15, [...F.flatMap((f) => [f.z0, f.z1]), ...(d.ext ? [d.muro ?? 0.9] : []), ...(meia ? [meia[0]] : [])]), Ss = grelha(p.L, passo * 1.15, F.flatMap((f) => [f.a0, f.a1]));
      const m = (mx.paredes && mx.paredes[ip]) || par;
      const me = this.malha(g, face([p.x, 0, p.y], [p.ux, 0, p.uy], [0, 1, 0], [p.nx, 0, p.ny], Ss, Hs, meia ? mt(false) : fura), cor(m), d.id, { parte: 'parede', ip, div: d.id }); me.userData.parede = true; if (fr) me.userData.fachada = true;
      if (meia) this.malha(g, face([p.x, 0, p.y], [p.ux, 0, p.uy], [0, 1, 0], [p.nx, 0, p.ny], Ss, Hs, mt(true)), cor(meia.slice(1)), d.id, { parte: 'parede', ip, div: d.id, parede: true, semEditar: true });
      if (d.ext) return;
      // rodapé, topo da parede e obstáculos à luz
      const por = d.furo ? [{ a0: 0, a1: p.L }] : F.filter((f) => f.z0 < 0.05).sort((a, b) => a.a0 - b.a0); let s0 = 0; const tr = []; for (const f of por) { if (f.a0 - s0 > 0.03) tr.push([s0, f.a0]); s0 = f.a1; } if (p.L - s0 > 0.03) tr.push([s0, p.L]);
      for (const [a, b] of tr) { const L = b - a, c = (a + b) / 2, q = new THREE.BoxGeometry(L, 0.075, 0.012, Math.max(1, Math.round(L / 0.5)), 1, 1).rotateY(Math.atan2(-p.uy, p.ux)).translate(p.x + p.ux * c + p.nx * 0.006, 0.0375 + (d.sobe || 0), p.y + p.uy * c + p.ny * 0.006); this.malha(g, q, rod, d.id, { parte: 'rodape', div: d.id, teto: false, parede: true, fino: true }); }
      const tp = new THREE.PlaneGeometry(p.L + 0.1, 0.1).rotateX(-Math.PI / 2).rotateY(Math.atan2(-p.uy, p.ux)).translate(p.x + p.ux * p.L / 2 - p.nx * 0.05, H + 0.001, p.y + p.uy * p.L / 2 - p.ny * 0.05); this.malha(g, tp, topo, d.id, { topo: true, div: d.id });
      const ob = (a, b, z0, z1) => { if (b - a < 0.01 || z1 - z0 < 0.01) return; const c = (a + b) / 2; this.obs.push(Object.assign(caixa(p.x + p.ux * c - p.nx * 0.025, (z0 + z1) / 2, p.y + p.uy * c - p.ny * 0.025, p.ux ? (b - a) / 2 : 0.02, (z1 - z0) / 2, p.ux ? 0.02 : (b - a) / 2), { casa: 1, sala: d.id })); };
      let a0 = 0; for (const f of [...F].sort((a, b) => a.a0 - b.a0)) { ob(a0, f.a0, 0, H); ob(f.a0, f.a1, 0, f.z0); ob(f.a0, f.a1, f.z1, H); a0 = Math.max(a0, f.a1); } ob(a0, p.L, 0, H);
    });
  }
  abertura(a) {
    const M = this.M, [p, q] = sim.lados(M, a), din = p && !p.ext ? p : q && !q.ext ? q : p || q; if (!din || (a.livre && p?.ext && q?.ext)) return;
    const g = new THREE.Group(), rot = a.o === 'V' ? Math.PI / 2 : 0, s = din === q ? 1 : -1, [z0, z1] = zAb(a), w = a.larg, h = z1 - z0, cx = mat('madeira', a.cor || (a.tipo === 'janela' ? '#2a1d18' : '#8a5a34')), rua = !p || !q || p.ext || q.ext;
    const c = (m, W, Hh, D, x, y, z) => { const b = new THREE.Mesh(new THREE.BoxGeometry(W, Hh, D, Math.max(1, Math.round(W / 0.35)), Math.max(1, Math.round(Hh / 0.35)), 1), m); { const P = b.geometry.attributes.position, N = b.geometry.attributes.normal, U = b.geometry.attributes.uv; for (let i = 0; i < P.count; i++) { const q = [P.getX(i), P.getY(i), P.getZ(i)], ao = Math.abs(N.getX(i)) > 0.5 ? [1, 2] : Math.abs(N.getY(i)) > 0.5 ? [0, 2] : Hh > W ? [1, 0] : [0, 1]; U.setXY(i, q[ao[0]], q[ao[1]]); } } // veio da madeira ao comprido
    b.position.set(x, y + Hh / 2, z); b.castShadow = true; b.receiveShadow = true; Object.assign(b.userData, { coze: true, sala: din.id }); g.add(b); return b; };
    const e = 0.055;
    if (a.tipo === 'vao') { const H = din.pd || 2.6, l = din.mat?.parede || ['tinta', '#f0eeea'], pr = mat(l[0], l[1]); if (H - z1 > 0.02) c(pr, w, H - z1 + 0.01, 0.097, 0, z1, 0); else c(pr, w, 0.02, 0.1, 0, H, 0); for (const k of [-1, 1]) if (!a.batentes || a.batentes[(k + 1) / 2]) c(pr, 0.01, z1 - z0, 0.102, k * (w / 2 - 0.004), z0, 0);
      if (a.arco) { const R = w / 2, s = new THREE.Shape(); s.moveTo(-R, 0); for (let i = 0; i <= 24; i++) s.lineTo(-R * Math.cos(Math.PI * i / 24), R * Math.sin(Math.PI * i / 24)); s.lineTo(R, R); s.lineTo(-R, R); const ge = new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false }); ge.setIndex([...Array(ge.attributes.position.count).keys()]); const q = new THREE.Mesh(ge, pr); q.position.set(0, z1 - R, -0.05); q.castShadow = q.receiveShadow = true; Object.assign(q.userData, { coze: true, sala: din.id }); g.add(q); } } // forra a espessura da parede
    if (a.tipo !== 'vao') { c(cx, e, h, 0.13, -w / 2 + e / 2, z0, 0); c(cx, e, h, 0.13, w / 2 - e / 2, z0, 0); c(cx, w, e, 0.13, 0, z1 - e, 0); }
    if (a.tipo === 'janela') {
      c(cx, w, e, 0.16, 0, z0, 0); const n = a.folhas || (w > 0.9 ? 2 : 1), L = (w - 2 * e) / n;
      for (let i = 0; i < n; i++) { const x = -w / 2 + e + L * (i + 0.5), f = new THREE.Group(); f.position.set(x - (i ? -1 : 1) * L / 2, 0, 0); if (a.aberta) f.rotation.y = (i ? -1 : 1) * 1.1 * (a.o === 'V' ? s : -s) * -1; const dx = (i ? -1 : 1) * L / 2;
        for (const [W, Hh, X, Y] of [[0.045, h - 2 * e, dx - L / 2 + 0.0225, z0 + e], [0.045, h - 2 * e, dx + L / 2 - 0.0225, z0 + e], [L, 0.045, dx, z0 + e], [L, 0.045, dx, z1 - e - 0.045]]) { const b = c(cx, W, Hh, 0.045, X, Y, 0); g.remove(b); f.add(b); }
        const [qc, ql] = Array.isArray(a.quadros) ? a.quadros : [2, 3], v = new THREE.Mesh(new THREE.PlaneGeometry(L - 0.08, h - 2 * e - 0.08), a.fosco ? fosco() : vidro()); v.material.side = 2; v.position.set(dx, z0 + h / 2, 0); f.add(v); if (a.quadros) { for (let k = 1; k < qc; k++) { const b = c(cx, 0.02, h - 2 * e, 0.03, dx - L / 2 + L * k / qc, z0 + e, 0); g.remove(b); f.add(b); } for (let k = 1 / ql; k < 0.999; k += 1 / ql) { const b = c(cx, L, 0.02, 0.03, dx, z0 + e + (h - 2 * e) * k, 0); g.remove(b); f.add(b); } } g.add(f); }
      if (a.caixa) c(mat('liso', '#eceae4', { rug: 0.6 }), w + 0.3, Math.min(0.5, (din.pd || 2.6) - z1), 0.14, 0, z1, s * 0.115);
      if (a.estore) { const lam = []; const y0 = z1 - h * (a.estoreAte ?? 1); for (let y = Math.max(z0 + 0.03, y0); y < z1; y += 0.05) lam.push(new THREE.BoxGeometry(w - 0.06, 0.046, 0.012).translate(0, y, 0)); const b = new THREE.Mesh(mergeGeometries(lam), mat('liso', '#d9d6ce', { rug: 0.6 })); b.position.z = (a.o === 'V' ? -1 : -1) * s * 0.09; b.userData = { coze: true, sala: din.id, deixa: 0.14 }; b.castShadow = b.receiveShadow = true; g.add(b); }
      if (a.estore) this.obs.push(Object.assign(caixa(a.x, z1 - h * (a.estoreAte ?? 1) / 2, a.y, a.o === 'V' ? 0.01 : w / 2, h * (a.estoreAte ?? 1) / 2, a.o === 'V' ? w / 2 : 0.01), { dono: a.id, casa: 1 }));
    } else if (a.tipo === 'porta') {
      const nf = a.folhas || 1, L = (w - 2 * e) / nf, H = h - e, pq = mat('liso', a.puxador || '#c9b27a', { met: 1, rug: 0.3 }), zv = a.vidro;
      for (let q = 0; q < nf; q++) {
        const f = new THREE.Group(), lado = (q ? -1 : 1) * (a.inverte ? -1 : 1), p = (...x) => { const b = c(...x); g.remove(b); f.add(b); return b; }; f.position.set(lado * (-w / 2 + e), 0, 0); // x da folha: 0 na dobradiça, L na fechadura
        const X = (x) => lado * x;
        if (zv == null) p(cx, L, H, 0.04, X(L / 2), 0, 0);
        else {
          const m = a.caixilho || 0.09; if (zv > m + 0.02) p(cx, L, zv, 0.04, X(L / 2), 0, 0); else p(cx, L, m, 0.04, X(L / 2), 0, 0); const b0 = Math.max(zv, m), t1 = H - m; p(cx, L, m, 0.04, X(L / 2), t1, 0);
          for (const x of [m / 2, L - m / 2]) p(cx, m, t1 - b0, 0.04, X(x), b0, 0); const [nc, nl] = a.quadros || [1, 1], W = L - 2 * m;
          for (let i = 1; i < nc; i++) p(cx, 0.022, t1 - b0, 0.03, X(m + W * i / nc), b0, 0); for (let i = 1; i < nl; i++) p(cx, W, 0.022, 0.03, X(L / 2), b0 + (t1 - b0) * i / nl - 0.011, 0);
          const v = new THREE.Mesh(new THREE.PlaneGeometry(W, t1 - b0), a.fosco ? fosco() : vidro()); v.material.side = 2; v.position.set(X(L / 2), (b0 + t1) / 2, 0); f.add(v);
        }
        for (const k of [-1, 1]) { p(pq, 0.12, 0.018, 0.018, X(L - 0.1), 1.0, k * 0.05); p(pq, 0.035, 0.16, 0.008, X(L - 0.055), 0.93, k * 0.023);
          if (a.tabuas) { const pts = zv == null ? [[0.14, 0.72], [0.98, H - 1.1]] : [[0.1, zv - 0.2]]; for (const [Y, H2] of pts) { const n = Math.max(3, Math.round(L / 0.12)), W = L - 0.2; for (let i = 0; i < n; i++) p(cx, W / n - 0.01, H2, 0.014, X(0.1 + W * (i + 0.5) / n), Y, k * 0.022); } }
          else if (!a.lisa && zv == null) for (const [Y, H2] of [[0.15, 0.7], [1.05, 0.82]]) p(cx, L - 0.26, H2, 0.012, X(L / 2), Y, k * 0.022); }
        if (a.aberta) f.rotation.y = lado * (a.para ? -1 : 1) * 1.5; g.add(f);
      }
      if (a.caixa) c(mat('liso', '#eceae4', { rug: 0.6 }), w + 0.3, Math.min(0.5, (din.pd || 2.6) - z1), 0.14, 0, z1, s * 0.115);
      if (!a.aberta && (zv ?? 1) > 0.05) { const hh = zv == null ? h : zv; this.obs.push(Object.assign(caixa(a.x, hh / 2, a.y, a.o === 'V' ? 0.012 : w / 2, hh / 2, a.o === 'V' ? w / 2 : 0.012), { dono: a.id, casa: 1 })); }
    }
    g.position.set(a.x, 0, a.y); g.rotation.y = rot; g.userData = { id: a.id, tipo: 'abertura', divs: [p?.id, q?.id].filter(Boolean), rua }; this.andar(a.piso).add(g); this.itens.set(a.id, g);
  }
  /** Numa divisão com escada que desce, separa o que fica abaixo do chão: na casa toda não se mostra, porque lá em baixo já está a escada verdadeira do outro piso. */
  poco(g, y0) {
    const l = []; for (const o of [...g.children]) { if (!o.isMesh) continue; o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; if (b.min.y >= y0 - 0.05) continue; if (b.max.y <= y0 + 0.01) { l.push(o); continue; }
      const q = o.geometry, f = o.clone(); f.userData = { ...o.userData }; o.geometry = corta(q, y0, 1); f.geometry = corta(q, y0, -1); q.dispose(); g.add(f); l.push(f); }
    g.userData.poco = l; for (const o of l) o.visible = !this.vista?.toda;
  }
  poe(x, classe) {
    const velho = this.itens.get(x.id); if (velho) { velho.removeFromParent(); this.obs = this.obs.filter((o) => o.dono !== x.id); }
    const g = classe === 'movel' ? movel(x) : aparelho(x), L = classe === 'movel' ? [x.x, (x.z || 0) + (this.M.divisoes.find((q) => q.id === x.div)?.sobe || 0), x.y, x.rot || 0] : lugar(this.M, x);
    g.position.set(L[0], L[1], L[2]); g.rotation.y = -L[3] * GR; g.userData.id = x.id; g.userData.tipo = classe; g.userData.divs = [x.div]; if (x.fachada) g.userData.fachada = true;
    for (const [cx, cy, cz, hx, hy, hz, r] of g.userData.occ) { const c = Math.cos(L[3] * GR), s = Math.sin(L[3] * GR); this.obs.push(caixa(L[0] + cx * c - cz * s, L[1] + cy, L[2] + cx * s + cz * c, hx, hy, hz, r - L[3] * GR, x.id)); }
    if (this.M.divisoes.find((q) => q.id === x.div)?.furo) this.poco(g, -L[1]);
    g.traverse((o) => { if (o.isMesh) o.userData.sala = x.div; }); this.andar(this.M.divisoes.find((q) => q.id === x.div)?.piso ?? x.piso).add(g); this.itens.set(x.id, g); return g;
  }
  /** vista = {piso, div} ; teto = ver o teto (dentro da divisão) */
  mostrar(v) {
    this.vista = v; this.arruma(); const M = this.M, piso = v.div ? M.divisoes.find((d) => d.id === v.div)?.piso : v.piso;
    const vistas = new Set([v.div]); // de dentro vê-se também o que está para lá das passagens e das portas abertas
    if (v.div && this.dentro) for (let n = 0; n < 3; n++) for (const a of M.aberturas) if (a.piso === piso && (a.tipo === 'vao' || a.aberta)) { const [p, q] = sim.lados(M, a); if (p && q && (vistas.has(p.id) || vistas.has(q.id))) vistas.add(p.id).add(q.id); }
    this.vistas = this.dentro ? vistas : null; const ve = (ids) => v.div ? ids.some((i) => vistas.has(i)) : ids.some((i) => { const d = M.divisoes.find((q) => q.id === i); return d && (!piso || d.piso === piso); });
    for (const [id, g] of this.salas) g.visible = ve([id]); for (const g of this.itens.values()) g.visible = ve(g.userData.divs) && (!g.userData.fachada || !!this.dentro);
    for (const d of M.divisoes) if (d.fachada) this.salas.get(d.id)?.traverse((o) => { if (o.userData.fachada) o.visible = !!this.dentro; }); // a frente da casa só se vê da rua: de cima tapava as divisões
  }
  /** Cada piso tem a sua luz: mexer num não obriga a refazer os outros. O piso à vista vai primeiro. */
  cozer(pisos) {
    this.provisorio();
    const t = this.M.pisos.map((p) => p.id), q = pisos || t; this.trabalho = null; this.fila = [...new Set([...this.fila, ...(this.atual ? [this.atual] : []), ...q])].filter((p) => t.includes(p)); this.atual = null; this.raiz.updateMatrixWorld(true);
  }
  /** O que acabou de ser feito ainda não tem luz calculada: fica com a média da sua divisão, para não aparecer a preto. */
  provisorio() {
    const falta = [], md = new Map(this.media ? [this.media] : []), soma = new Map(); this.media = null; this.raiz.traverse((o) => { if (o.isMesh && o.userData.coze && !o.geometry.attributes.irr) falta.push(o); }); if (!falta.length) return; const q = new Set(falta.map((o) => o.userData.sala));
    this.raiz.traverse((o) => { const a = o.geometry?.attributes.irr, k = o.userData.sala; if (!a || !q.has(k) || md.has(k)) return; const s = soma.get(k) || [0, 0, 0, 0]; for (let i = 0; i < a.count; i += 7) { s[0] += a.getX(i); s[1] += a.getY(i); s[2] += a.getZ(i); s[3]++; } soma.set(k, s); }); for (const [k, s] of soma) md.set(k, s.slice(0, 3).map((v) => v / s[3]));
    for (const o of falta) { const n = o.geometry.attributes.position.count, a = new Float32Array(n * 3), c = md.get(o.userData.sala) || [1.5, 1.5, 1.55]; for (let i = 0; i < n; i++) a.set(c, i * 3); o.geometry.setAttribute('irr', new THREE.BufferAttribute(a, 3)); }
  }
  pisoVisto() { return this.vista.div ? this.M.divisoes.find((d) => d.id === this.vista.div)?.piso : this.vista.piso; }
  get pronto() { const v = this.pisoVisto(), falta = (p) => this.fila.includes(p) || this.atual === p; return !!this.fornos?.size && (v ? !falta(v) : !this.fila.length && !this.atual); }
  get temLuz() { const v = this.pisoVisto(), t = this.fornos; return !!t?.size && (v ? t.has(this.nAndar(v)) : true); }
  get forno() { return this.fornos?.size ? this.fornos : null; }
  prepara(piso) {
    const M = this.M, l = [], na = this.nAndar(piso); let N = 0; for (const g of this.andares.values()) g.position.set(0, 0, 0); this.raiz.updateMatrixWorld(true); // as contas da luz fazem-se com cada piso no seu chão
    this.raiz.traverse((o) => { if (o.isMesh && o.userData.coze && this.nAndar(M.divisoes[this.iSala.get(o.userData.sala)]?.piso) === na) { l.push([o, N]); N += o.geometry.attributes.position.count; } });
    const p = new Float32Array(N * 3), n = new Float32Array(N * 3), area = new Float32Array(N), rho = new Float32Array(N), sala = new Uint16Array(N), rua = new Float32Array(N), andar = new Uint8Array(N), v = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    for (const [o, b] of l) {
      const P = o.geometry.attributes.position, Q = o.geometry.attributes.normal, nm = new THREE.Matrix3().getNormalMatrix(o.matrixWorld), s = this.iSala.get(o.userData.sala) ?? M.divisoes.length, ex = o.userData.deixa || (M.divisoes[s]?.ext ? 1 : 0), r = o.material.userData.rho ?? 0.6;
      for (let i = 0; i < P.count; i++) { const k = (b + i) * 3; v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).toArray(p, k); v.fromBufferAttribute(Q, i).applyMatrix3(nm).normalize().toArray(n, k); rho[b + i] = r; sala[b + i] = s; rua[b + i] = ex; andar[b + i] = this.nAndar(M.divisoes[s]?.piso); }
      const I = o.geometry.index.array; for (let i = 0; i < I.length; i += 3) { A.fromArray(p, (b + I[i]) * 3); B.fromArray(p, (b + I[i + 1]) * 3); C.fromArray(p, (b + I[i + 2]) * 3); const a = B.sub(A).cross(C.sub(A)).length() / 6; for (let k = 0; k < 3; k++) area[b + I[i + k]] += a; }
    }
    this.arruma(); const F = new Forno({ p, n, area, rho, sala, rua, andar }, this.obs, M.divisoes.length + 1); F.malhas = l; F.na = na; F.passagens = M.aberturas.filter((a) => a.tipo === 'vao' || (a.tipo === 'porta' && a.aberta)).map((a) => [a, sim.lados(M, a)]).filter(([, [p, q]]) => p && q && !p.ext && !q.ext).map(([a, [p, q]]) => [this.iSala.get(p.id), this.iSala.get(q.id), a.larg * (zAb(a)[1] - zAb(a)[0])]); return F;
  }
  nAndar(p) { return 1 + this.M.pisos.findIndex((q) => q.id === p); }
  *coze(piso) {
    const M = this.M, F = this.novo = this.prepara(piso); F.custo = 0; this.gaveta?.liga(F); yield;
    for (const a of M.aparelhos) { if (this.nAndar(a.piso) !== F.na) continue; const fs = this.fontes(a); if (!fs) continue; for (const [id, f] of fs) { F.acender(id, f, a.id, this.nAndar(a.piso)); yield; } }
    for (const d of M.divisoes) if (d.luzCima && this.nAndar(d.piso) === F.na) { const q = d.luzCima, f = []; for (const i of [-1, 0, 1]) for (const j of [-1, 1]) f.push({ x: d.x + q.x + i * q.larg / 3, y: (d.pd || 2.6) - 0.06, z: d.y + q.y + j * q.comp / 4, f: 1 / 6, n: [0, -1, 0] }); F.acender('j:cima-' + d.id, f, null, this.nAndar(d.piso)); yield; }
    for (const a of M.aberturas) if (this.nAndar(a.piso) === F.na && (a.tipo === 'janela' || (a.tipo === 'porta' && (a.aberta || a.vidro != null)))) { const f = this.janela(a); if (f) { F.acender('j:' + a.id, f, a.id, this.nAndar(a.piso)); yield; } }
    yield* F.cantos();
  }
  /** Avança o cálculo durante `ms`; true quando acabou de haver luz nova. */
  trabalha(ms = 12) {
    if (!this.trabalho) { if (!this.fila.length) return false; const v = this.pisoVisto(), i = Math.max(0, this.fila.indexOf(v)); if (this.gaveta && !this.gaveta.tem(this.nAndar(this.fila[i]))) return false; this.atual = this.fila.splice(i, 1)[0]; this.trabalho = this.coze(this.atual); }
    const t = performance.now(); while (performance.now() - t < ms) if (this.trabalho.next().done) { this.trabalho = null; break; }
    this.novo.custo += performance.now() - t; if (this.trabalho) return false;
    const F = this.novo; this.gaveta?.guarda(F); this.fornos.set(F.na, F); this.atual = null; for (const [o, b] of F.malhas) { const c = o.geometry.attributes.position.count, a = new THREE.BufferAttribute(F.irr.subarray(b * 3, (b + c) * 3), 3); a.setUsage(THREE.DynamicDrawUsage); o.geometry.setAttribute('irr', a); }
    return true;
  }
  fontes(a) {
    const [X, Y, Z, rot] = lugar(this.M, a), c = Math.cos(rot * GR), s = Math.sin(rot * GR), W = (x, y, z) => ({ x: X + x * c - z * s, y: Y + y, z: Z + x * s + z * c }), frente = [-s, 0, c];
    if (a.tipo === 'lampada') { const f = FEITIOS[a.feitio] || FEITIOS.lampada, [x, y, z] = f.foco, comp = /^(tubo|caixaLuz|caixaEspelho)$/.test(a.feitio), r = a.feitio === 'plafon' || a.feitio === 'prato' ? 0.1 : a.feitio === 'caixaEspelho' ? 0.24 : comp ? 0.5 : 0.03; return [[a.id, [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([i, j]) => ({ ...W(x + i * r, y, z + (comp ? 0 : j * r)), f: 0.25, ...(f.baixo ? { n: [0, -1, 0] } : {}) }))]]; }
    if (a.tipo === 'fita') { const L = a.comp || 2, v = a.sentido === 'v', k = a.rgbic ? 4 : 1, n = Math.max(2, Math.ceil(L * 4 / k)), l = []; for (let g = 0; g < k; g++) { const f = []; for (let i = 0; i < n; i++) { const q = -L / 2 + L * (g + (i + 0.5) / n) / k; f.push({ ...W(v ? 0 : q, v ? q : 0, 0.02), f: 1 / n, n: frente }); } l.push([a.id + '#' + g, f]); } return l; }
    if (a.tipo === 'tv' || a.tipo === 'monitor') { const w = a.larg || (a.tipo === 'tv' ? 1.24 : 0.6), h = w * 0.57, f = []; for (const i of [-1, 1]) for (const j of [-1, 1]) f.push({ ...W(i * w / 4, 0.1 + h / 2 + j * h / 4, 0.03), f: 0.25, n: frente }); return [[a.id, f]]; }
    return null;
  }
  janela(a) {
    const [p, q] = sim.lados(this.M, a), A = p && !p.ext, B = q && !q.ext; if (A === B || (!A && !B)) return null; const s = B ? 1 : -1, v = a.o === 'V', [z0, zt] = a.aberta ? zAb(a) : zVidro(a), z1 = a.estore && (a.estoreAte ?? 1) < 0.97 ? zt - (zt - z0) * a.estoreAte : zt, f = [];
    for (const i of [-1, 0, 1]) for (const j of [-1, 1]) f.push({ x: a.x + (v ? s * 0.07 : i * a.larg * 0.32), y: (z0 + z1) / 2 + j * (z1 - z0) / 4, z: a.y + (v ? i * a.larg * 0.32 : s * 0.07), f: 1 / 6, n: v ? [s, 0, 0] : [0, 0, s] }); return f;
  }
  /** Soma a luz de tudo o que está aceso agora. t = segundos, para os efeitos. */
  iluminar(S, t, { expo = 1, brusco = false } = {}) {
    const M = this.M, Fs = [...(this.fornos?.values() || [])].filter((F) => { const v = this.pisoVisto(); return !v || F.na === this.nAndar(v); }); if (!Fs.length) return; const pesos = new Map(), cores = new Map();
    M.aparelhos.forEach((a, i) => {
      if (sim.LUZES.has(a.tipo)) { const on = sim.acesa(M, a), b = on ? (a.brilho ?? 100) / 100 : 0, lm = (a.lm || 800) * b * (a.modo === 'cor' || a.efeito ? 0.55 : 1), k = a.tipo === 'fita' && a.rgbic ? 4 : 1, cs = [];
        for (let g = 0; g < k; g++) { const c = on ? olho(a, sim.corDe(a, t, i * 0.37 + g * 0.22)) : [0, 0, 0], y = Math.max(0.05, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]), n = a.modo === 'cor' || a.efeito ? 1 : 1 / y; cs.push(c.map((x) => x * b)); pesos.set(a.tipo === 'fita' ? a.id + '#' + g : a.id, c.map((x) => x * n * lm / k)); } cores.set(a.id, cs); }
      else if ((a.tipo === 'tv' || a.tipo === 'monitor') && a.on !== false && sim.comDisjuntor(M, a)) { const lm = (a.tipo === 'tv' ? 260 : 90) * (a.larg ? (a.larg / (a.tipo === 'tv' ? 1.24 : 0.6)) ** 2 : 1); pesos.set(a.id, a.tipo === 'tv' ? [lm * 0.95, lm, lm * 1.25].map((x, k) => x * (0.8 + 0.2 * Math.sin(t * 0.7 + k))) : [lm * 0.7, lm * 0.9, lm * 1.35]); }
    });
    const so = sim.sol(S.dia, S.min / 60, M.lat), nu = M.rua.nuvens ?? 0.3, alt = Math.max(0, Math.sin(so.alt)), crep = Math.max(0, Math.min(1, (so.alt + 0.1) / 0.2)), ceu = (20000 * alt + 500 * crep) * (1 - 0.3 * nu) + 0.4;
    const cc = so.alt > 0.15 ? [0.93, 0.99, 1.08] : [0.9, 0.95, 1.2];
    for (const a of M.aberturas) { const k = 'j:' + a.id; if (Fs.some((F) => F.luzes.has(k))) { const lm = ceu * 0.5 * a.larg * ((z) => z[1] - z[0])(a.aberta ? zAb(a) : zVidro(a)) * (a.fosco ? 0.5 : 0.7) * (a.estore ? 1 - 0.98 * (a.estoreAte ?? 1) : 1); pesos.set(k, cc.map((x) => x * lm)); } }
    for (const d of M.divisoes) if (d.luzCima) { const q = d.luzCima, lm = ceu * 0.5 * q.larg * q.comp * (q.passa ?? 0.35); pesos.set('j:cima-' + d.id, cc.map((x) => x * lm)); } // claridade que desce pela caixa da escada
    this.rua = !this.vista.div && M.divisoes.some((d) => d.ext && !d.coberto && !d.rua && d.w * d.h >= 20 && (!this.vista.piso || d.piso === this.vista.piso)); // um pátio grande ao sol não pode ficar queimado quando se vê o piso de cima
    const base = this.base = this.vista.div ? 1.3 : Math.max(1.3, this.rua ? (this.lux || 0) * 0.16 : Math.min(40, (this.lux || 0) * 0.1)); // visto de cima, um mínimo para se perceberem as divisões às escuras (não conta nos lux)
    for (const F of Fs) { F.extra = (base - 1.3) * 0.897; F.somar(pesos, cc.map((x) => x * ceu * (this.vista.div ? 0.6 : 0.15)), base); }
    // olho: adapta-se à luz da divisão (ou da casa) que se está a ver
    let e = 0, ar = 0, at = 0, cl = 0, e4 = 0; for (const F of Fs) for (let i = 0; i < F.N; i += 7) { const d = M.divisoes[F.sala[i]]; if (!d || (this.vista.div ? d.id !== this.vista.div && !(this.vistas?.has(d.id) && !d.ext) : (this.vista.piso && d.piso !== this.vista.piso))) continue; if (!this.vista.div && d.ext && (d.coberto || d.rua || (d.w * d.h < 20))) continue; const j = i * 3; const q = Math.min(4000, 0.2126 * F.irr[j] + 0.7152 * F.irr[j + 1] + 0.0722 * F.irr[j + 2]) + 0.01; const A = F.area[i] * (this.vista.div && d.id !== this.vista.div ? 0.12 : !this.vista.div && d.ext ? 0.25 : 1); e += A * q * q; ar += A * q; at += A; cl += A * F.rho[i]; e4 += (d.id === this.vista.div ? A : 0) * (q * F.rho[i]) ** 3; }
    this.lux = this.vista.div ? Math.sqrt(e / (at || 1)) : e / (ar || 1); /* dentro, os cantos escuros contam mais */ let alvo = 2.7 / Math.max(this.vista.div ? 16 : 26, this.lux) ** 0.93 * expo * (this.vista.div ? Math.min(1, 0.46 / (cl / (at || 1))) : 1); /* divisões muito claras pedem menos exposição */ if (this.vista.div) alvo = Math.min(alvo, 2.0 * expo / Math.max(8, (e4 / (at || 1)) ** (1 / 3))); this.escala = brusco ? alvo : this.escala + (alvo - this.escala) * 0.15; const k = this.escala;
    for (const F of Fs) { F.esc = k; for (let i = 0; i < F.irr.length; i++) F.irr[i] *= k; for (const [o] of F.malhas) o.geometry.attributes.irr.needsUpdate = true; }
    // sol
    const ds = sim.dirSol(M, so), c = this.centro || { x: 0, y: 0, r: 8 }; const h0 = c.z || 0; this.sol.target.position.set(c.x, h0, c.y); this.sol.position.set(c.x + ds.x * 20, h0 + Math.max(0.5, ds.z * 20), c.y + ds.y * 20); const sc = this.sol.shadow.camera; if (sc.right !== c.r) { sc.left = sc.bottom = -c.r; sc.right = sc.top = c.r; sc.near = 1; sc.far = 45; sc.updateProjectionMatrix(); }
    this.sol.intensity = so.alt > 0.02 ? Math.min(this.rua ? 5 : 14, 24000 * alt * (1 - 0.92 * nu) * k) : 0; this.sol.color.setRGB(1, 0.92 - 0.25 * (1 - alt) ** 4, 0.82 - 0.5 * (1 - alt) ** 4); this.sol.visible = this.sol.intensity > 0;
    this.ceu = [0.25 * ceu * k, 0.36 * ceu * k, 0.55 * ceu * k].map((x, i) => Math.min([0.72, 0.84, 1][i], x * 0.35) + [0.006, 0.008, 0.016][i]); this.cena.background = (this.cena.background?.isColor ? this.cena.background : new THREE.Color()).setRGB(...this.ceu);
    // o que se vê a brilhar
    M.aparelhos.forEach((a) => { const g = this.itens.get(a.id); if (!g) return; const cs = cores.get(a.id); g.traverse((o) => { const b = o.userData.brilha; if (!b) return;
      if (b === 'luz') { const q = cs[0], f = a.feitio === 'mesa' || /^(pe|lanterna)/.test(a.feitio) ? 1.6 : /^(plafon|tubo|caixa|prato)/.test(a.feitio) ? 2.4 : 5; q[0] + q[1] + q[2] > 0 ? o.material.color.setRGB(...q.map((x) => 0.12 + x * f)) : o.material.color.setRGB(...[0.55, 0.54, 0.5].map((x) => x * Math.min(1, this.lux * k * 0.35))); }
      else if (b.startsWith('fita')) { const c = a.rgbic ? cs[Math.floor(+b.slice(4) / 2)] : cs[0]; o.material.color.setRGB(...c.map((x) => 0.03 + x * 4)); }
      else if (b.startsWith('canal')) { const on = (a.canais || [])[+b.slice(5)]?.on; o.material.color.set(on ? '#ffb13d' : '#2f6bff').multiplyScalar(on ? 2.2 : 1.1); }
      else if (b === 'ecra') o.material.color.setScalar(a.on === false || !sim.comDisjuntor(M, a) ? 0.015 : 1.15);
      else { const on = a.tipo === 'aquecedor' ? sim.aquece(a, S) : a.tipo === 'desumidificador' ? sim.seca(a, S) : a.on !== false && sim.comDisjuntor(M, a); o.material.color.set(o.userData.cor || '#3aa0ff').multiplyScalar(on ? 1.8 : 0.04); } }); });
  }
  /** Reflexos verdadeiros: fotografa a divisão à volta e usa-a nos materiais brilhantes. */
  reflexos(x, y, z) { this.cubo.position.set(x, z, y); const v = this.cena.visible, e = this.cena.environment, tm = this.renderer.toneMapping; this.renderer.toneMapping = THREE.NoToneMapping; this.cubo.update(this.renderer, this.cena); this.renderer.toneMapping = tm; const n = this.pm.fromCubemap(this.rt.texture, this.pmrt); this.pmrt = n; this.cena.environment = n.texture; this.cena.visible = v; return e; }
  /** lux à altura de uma mesa (0,8 m) num ponto */
  luxEm(x, y) { let m = 0, dm = 1e9; for (const F of this.fornos.values()) if (F.esc) for (let i = 0; i < F.N; i++) { const j = 3 * i; if (F.n[j + 1] < 0.9 || F.p[j + 1] > 0.02) continue; const d = (F.p[j] - x) ** 2 + (F.p[j + 2] - y) ** 2; if (d < dm) { dm = d; m = Math.max(0, (0.2126 * F.irr[j] + 0.7152 * F.irr[j + 1] + 0.0722 * F.irr[j + 2]) / F.esc - F.extra * F.ao[i]); } } return m; }
  /** lux médio no chão por divisão */
  luxSalas() { const n = this.M.divisoes.length, s = new Float64Array(n + 1), a = new Float64Array(n + 1); for (const F of this.fornos?.values() || []) { if (!F.esc) continue; for (let i = 0; i < F.N; i++) { const j = 3 * i; if (F.n[j + 1] < 0.9 || F.p[j + 1] > 0.02) continue; const k = F.sala[i]; s[k] += F.area[i] * Math.max(0, (0.2126 * F.irr[j] + 0.7152 * F.irr[j + 1] + 0.0722 * F.irr[j + 2]) / F.esc - F.extra * F.ao[i]); a[k] += F.area[i]; } } return s.map((v, i) => v / (a[i] || 1)); }
}
export { MOVEIS };
