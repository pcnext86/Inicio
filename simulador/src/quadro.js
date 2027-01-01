// Eletricidade: quadro, disjuntores e por onde a corrente vai. Os caminhos são calculados (pelas paredes, junto ao teto): são ilustrativos, não a instalação verdadeira.
import { paredes, lugar } from './mundo.js';
import { LUZES, alimentado, potencia } from './sim.js';

export const VOLT = 230, CORES_D = ['#ffb13d', '#4fb0ff', '#5fdc9c', '#ff7a6e', '#c593ff', '#57e0dc', '#ffe15e', '#ff9ad1', '#a6c95a', '#e0a07a', '#8ea6ff', '#d8d8d8'];
const PILHAS = /^(sensor|movimento|fumo|quadro)/;
export const quadro = (M) => M.aparelhos.find((a) => a.tipo === 'quadro');
export const daRede = (a) => !PILHAS.test(a.tipo);
/** Disjuntor de um aparelho: o que lhe deram; senão o da luz que o interruptor manda, ou o da tomada mais próxima na mesma divisão. */
export function disjuntorDe(M, a) {
  if (a.disj) return a.disj; if (PILHAS.test(a.tipo) || a.tipo === 'tomada' || a.tipo === 'lampada') return null;
  if (a.tipo === 'interruptor') { for (const c of a.canais || []) for (const i of c.liga || []) { const l = M.aparelhos.find((x) => x.id === i); if (l?.disj) return l.disj; } return null; }
  let m = null, dm = 1e9; for (const t of M.aparelhos) if (t.tipo === 'tomada' && t.div === a.div && t.disj) { const q = Math.hypot(t.x - a.x, t.y - a.y); if (q < dm) { dm = q; m = t.disj; } } return m;
}
export const disjuntor = (M, id) => quadro(M)?.disjuntores?.find((d) => d.id === id);
/** Watts e amperes em cada disjuntor, agora. */
export function cargas(M, S) {
  const q = quadro(M), r = {}; for (const d of q?.disjuntores || []) r[d.id] = { w: 0, n: 0 }; let sem = 0;
  for (const a of M.aparelhos) { if (!daRede(a)) continue; const k = disjuntorDe(M, a); if (!r[k]) { if (a.tipo === 'tomada' || a.tipo === 'lampada') sem++; continue; } r[k].n++; r[k].w += potencia(M, a, S); }
  for (const k in r) r[k].A = r[k].w / VOLT; return { r, sem };
}
/** Um quadro habitual, só para começar: fica tudo marcado como «por confirmar». */
export function sugere(M, sitio, novoId) {
  const l = [], poe = (nome, A) => { const d = { id: novoId(), nome, A, on: true }; l.push(d); return d.id; }, k = {}, de = (c, n, A) => (k[c] ||= poe(n, A)), pd = (a) => M.divisoes.find((d) => d.id === a.div) || {};
  for (const a of M.aparelhos) { if (a.disj || (a.tipo !== 'lampada' && a.tipo !== 'tomada')) continue; const d = pd(a), n = ((d.id || '') + ' ' + (d.nome || '')).toLowerCase(); a.disj = a.tipo === 'lampada' ? de('l' + a.piso, 'Luzes: ' + a.piso, 10) : /cozinha/.test(n) ? de('coz', 'Tomadas: Cozinha', 16) : /lavand/.test(n) ? de('lav', 'Tomadas: ' + d.nome, 16) : d.ext ? de('rua', 'Tomadas: exterior', 16) : de('t' + a.piso, 'Tomadas: ' + a.piso, 16); a.disjTalvez = 1; }
  const q = { id: novoId(), tipo: 'quadro', nome: 'Quadro elétrico', on: true, z: 1.5, disjuntores: l, ...sitio }; M.aparelhos.push(q); return q;
}
/** Árvore dos cabos: troços {p, q, div, disj, ids, s} em metros, s = distância ao quadro. */
export function rotas(M) {
  const Q = quadro(M); if (!Q) return []; const segs = new Map(), ordem = new Map((Q.disjuntores || []).map((d, i) => [d.id, i])), pQ = M.pisos.find((p) => p.id === Q.piso);
  for (const piso of M.pisos) {
    const ds = M.divisoes.filter((d) => d.piso === piso.id), W = []; if (!ds.length) continue; const aps = M.aparelhos.filter((a) => a.piso === piso.id && a !== Q && daRede(a) && ordem.has(disjuntorDe(M, a))); if (!aps.length) continue;
    for (const d of ds) paredes(M, d).forEach((p) => W.push({ ...p, d, pts: new Map() })); const nos = [], lig = [], chave = new Map();
    const no = (w, s) => { s = Math.max(0, Math.min(w.L, s)); const x = w.x + w.ux * s, y = w.y + w.uy * s, k = w.d.id + '|' + x.toFixed(2) + '|' + y.toFixed(2); let i = chave.get(k); if (i == null) { i = nos.length; nos.push({ x, y, d: w.d, nx: w.nx, ny: w.ny }); lig.push([]); chave.set(k, i); } w.pts.set(i, s); return i; }, liga = (a, b, c) => { lig[a].push([b, c]); lig[b].push([a, c]); };
    const perto = (x, y, so) => { let m = null; for (const w of W) { if (so ? w.d.id !== so : w.d.ext) continue; const s = Math.max(0, Math.min(w.L, (x - w.x) * w.ux + (y - w.y) * w.uy)), k = Math.hypot(w.x + w.ux * s - x, w.y + w.uy * s - y); if (!m || k < m.k) m = { w, s, k }; } return m; };
    for (const w of W) { no(w, 0); no(w, w.L); }
    for (const a of W) for (const s of [0, a.L]) { const x = a.x + a.ux * s, y = a.y + a.uy * s; for (const b of W) { if (b.d === a.d) continue; const t = (x - b.x) * b.ux + (y - b.y) * b.uy, k = Math.abs((x - b.x) * b.nx + (y - b.y) * b.ny); if (t > -0.02 && t < b.L + 0.02 && k < 0.4) liga(no(a, s), no(b, t), 0.05 + k * 2); } }
    const fim = aps.map((a) => { const m = perto(a.x, a.y, a.div); return m && [a, no(m.w, m.s)]; }).filter(Boolean), mesmo = Q.piso === piso.id, ox = mesmo ? Q.x : Q.x + pQ.dx - piso.dx, oy = mesmo ? Q.y : Q.y + pQ.dy - piso.dy, f = perto(ox, oy, mesmo ? Q.div : null); if (!f) continue; const ini = no(f.w, f.s);
    for (const w of W) { const l = [...w.pts].sort((a, b) => a[1] - b[1]); for (let i = 1; i < l.length; i++) if (l[i][0] !== l[i - 1][0]) liga(l[i][0], l[i - 1][0], l[i][1] - l[i - 1][1]); }
    const dist = nos.map(() => Infinity), pai = nos.map(() => -1), feito = new Set(); dist[ini] = 0; for (;;) { let u = -1; for (let i = 0; i < nos.length; i++) if (!feito.has(i) && dist[i] < Infinity && (u < 0 || dist[i] < dist[u])) u = i; if (u < 0) break; feito.add(u); for (const [v, c] of lig[u]) if (dist[u] + c < dist[v]) { dist[v] = dist[u] + c; pai[v] = u; } }
    const sobeQ = mesmo ? Math.max(0, (nos[ini].d.pd || 2.6) - (Q.z || 1.5)) : 2.6, cima = M.pisos.indexOf(piso) > M.pisos.indexOf(pQ);
    for (const [a, n] of fim) {
      if (dist[n] === Infinity) continue; const dj = disjuntorDe(M, a), faixa = ordem.get(dj), alt = (d) => Math.max(0.5, (d.pd || 2.6) - 0.1 - (faixa % 8) * 0.03), pt = (i, z) => [nos[i].x + nos[i].nx * 0.012, z, nos[i].y + nos[i].ny * 0.012], junta = (p, q, d, s) => { const k = dj + '|' + [...p, ...q].map((v) => v.toFixed(2)).join(','); let g = segs.get(k); if (!g) segs.set(k, g = { p, q, div: d.id, piso: piso.id, disj: dj, ids: [], s }); g.ids.push(a.id); };
      const A = nos[ini].d, off = ((faixa % 8) - 3.5) * 0.016, qx = mesmo ? [Q.x + nos[ini].ny * off, Q.z || 1.5, Q.y + nos[ini].nx * off] : [...pt(ini, cima ? 0.02 : alt(A) + 0.08)]; junta(qx, [mesmo ? qx[0] : pt(ini, 0)[0], alt(A), mesmo ? qx[2] : pt(ini, 0)[2]], A, 0);
      const c = []; for (let i = n; i >= 0; i = pai[i]) c.push(i); c.reverse(); for (let i = 1; i < c.length; i++) { const u = nos[c[i - 1]], v = nos[c[i]]; junta(pt(c[i - 1], alt(u.d)), pt(c[i], alt(v.d)), v.d, sobeQ + dist[c[i - 1]]); }
      const L = lugar(M, a), d = nos[n].d, z = L[1] + (d.sobe || 0), s = sobeQ + dist[n]; if (z > (d.pd || 2.6) - 0.45 && Math.hypot(a.x - nos[n].x, a.y - nos[n].y) > 0.12) junta(pt(n, alt(d)), [a.x, Math.min(z, alt(d)), a.y], d, s); else { const zp = Math.max(0.08, a.tipo === 'tomada' || a.tipo === 'interruptor' ? z : Math.min(z, 0.3)); junta(pt(n, alt(d)), pt(n, zp), d, s); if (Math.hypot(a.x - nos[n].x, a.y - nos[n].y) > 0.12) junta(pt(n, zp), [a.x, Math.max(0.03, z), a.y], d, s + alt(d) - zp); }
    }
  }
  return [...segs.values()];
}
export { LUZES, alimentado };
