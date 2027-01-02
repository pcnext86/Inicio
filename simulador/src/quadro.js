// Eletricidade: quadro, disjuntores e por onde a corrente vai. Os caminhos são calculados (tomadas pelo chão, luzes pelo teto, sempre para o ponto mais próximo): são ilustrativos, não a instalação verdadeira.
import { paredes, lugar } from './mundo.js';
import { LUZES, alimentado, potencia } from './sim.js';

export const VOLT = 230, CORES_D = ['#ffb13d', '#4fb0ff', '#5fdc9c', '#ff7a6e', '#c593ff', '#57e0dc', '#ffe15e', '#ff9ad1', '#a6c95a', '#e0a07a', '#8ea6ff', '#d8d8d8'];
const PILHAS = /^(sensor|movimento|fumo|quadro)/;
export const quadro = (M) => M.aparelhos.find((a) => a.tipo === 'quadro');
/** Paredes em canto (enviesadas), feitas com um móvel «paredeCanto». */
export const cantos = (M, d) => M.moveis.filter((m) => m.tipo === 'paredeCanto' && m.div === d.id).map((m) => { const t = (m.rot || 0) * Math.PI / 180, ux = Math.cos(t), uy = Math.sin(t), L = m.w; return { x: m.x - ux * L / 2, y: m.y - uy * L / 2, ux, uy, L, nx: -uy, ny: ux }; });
const NA_PAREDE = /^(tomada|interruptor|derivacao)$/, SO_LIGA = /^(derivacao|extensao)$/;
export const daRede = (a) => !PILHAS.test(a.tipo);
/** Disjuntor de um aparelho: o que lhe deram; senão o da luz que o interruptor manda, ou o da tomada mais próxima na mesma divisão. */
export function disjuntorDe(M, a) {
  if (a.disj) return a.disj; if (a.de) { const t = M.aparelhos.find((x) => x.id === a.de); if (t && t.de !== a.id) return disjuntorDe(M, t); } if (PILHAS.test(a.tipo) || a.tipo === 'tomada' || a.tipo === 'lampada') return null;
  if (a.tipo === 'interruptor') { for (const c of a.canais || []) for (const i of c.liga || []) { const l = M.aparelhos.find((x) => x.id === i); if (l?.disj) return l.disj; } return null; }
  let m = null, dm = 1e9; for (const t of M.aparelhos) if (t.tipo === 'tomada' && t.div === a.div && t.disj) { const q = Math.hypot(t.x - a.x, t.y - a.y); if (q < dm) { dm = q; m = t.disj; } } return m;
}
export const disjuntor = (M, id) => quadro(M)?.disjuntores?.find((d) => d.id === id);
/** Watts e amperes em cada disjuntor, agora. */
export function cargas(M, S) {
  const q = quadro(M), r = {}; for (const d of q?.disjuntores || []) r[d.id] = { w: 0, n: 0 }; let sem = 0;
  for (const a of M.aparelhos) { if (!daRede(a)) continue; const k = disjuntorDe(M, a); if (!r[k]) { if (a.tipo === 'tomada' || a.tipo === 'lampada') sem++; continue; } if (!SO_LIGA.test(a.tipo)) r[k].n++; r[k].w += potencia(M, a, S); }
  for (const k in r) r[k].A = r[k].w / VOLT; return { r, sem };
}
/** Um quadro habitual, só para começar: fica tudo marcado como «por confirmar». */
export function sugere(M, sitio, novoId) {
  const l = [], poe = (nome, A) => { const d = { id: novoId(), nome, A, on: true }; l.push(d); return d.id; }, k = {}, de = (c, n, A) => (k[c] ||= poe(n, A)), pd = (a) => M.divisoes.find((d) => d.id === a.div) || {};
  for (const a of M.aparelhos) { if (a.disj || (a.tipo !== 'lampada' && a.tipo !== 'tomada')) continue; const d = pd(a), n = ((d.id || '') + ' ' + (d.nome || '')).toLowerCase(); a.disj = a.tipo === 'lampada' ? de('l' + a.piso, 'Luzes: ' + a.piso, 10) : /cozinha/.test(n) ? de('coz', 'Tomadas: Cozinha', 16) : /lavand/.test(n) ? de('lav', 'Tomadas: ' + d.nome, 16) : d.ext ? de('rua', 'Tomadas: exterior', 16) : de('t' + a.piso, 'Tomadas: ' + a.piso, 16); a.disjTalvez = 1; }
  const q = { id: novoId(), tipo: 'quadro', nome: 'Quadro elétrico', on: true, z: 1.5, disjuntores: l, ...sitio }; M.aparelhos.push(q); return q;
}
/**
 * Cabos: troços {p, q, div, piso, disj, ids, s} em metros, s = distância ao quadro, ids = quem vem a seguir nesse fio, de = a ligação a que o troço pertence, vem = de onde ela parte (null = quadro).
 * As tomadas vão pelo chão do próprio piso e as luzes pelo teto. De cada disjuntor sai um fio do quadro para o ponto mais próximo, daí para o mais próximo desse, e assim por diante.
 */
export function rotas(M) {
  const Q = quadro(M); if (!Q) return []; const fora = [], faixas = new Map((Q.disjuntores || []).map((d, i) => [d.id, i % 8])), pQ = M.pisos.find((p) => p.id === Q.piso), dQ = M.divisoes.find((d) => d.id === Q.div);
  for (const piso of M.pisos) {
    const ds = M.divisoes.filter((d) => d.piso === piso.id), aps = M.aparelhos.filter((a) => a.piso === piso.id && a !== Q && daRede(a) && !(M.rede || []).some((c) => c.para === a.id) && faixas.has(disjuntorDe(M, a)) && ds.some((d) => d.id === a.div)); if (!ds.length || !aps.length) continue;
    // nós: pontos por onde se passa de uma divisão para a outra, e os próprios aparelhos; dentro de uma divisão vai-se a direito
    const nos = [], W = [], por = new Map(ds.map((d) => [d.id, []])), no = (x, y, d, w, o) => { const i = nos.length; nos.push({ x, y, d, nx: w?.nx || 0, ny: w?.ny || 0, par: -1, ...o }); por.get(d.id).push(i); return i; }; for (const d of ds) for (const p of paredes(M, d)) W.push({ ...p, d });
    for (let i = 0; i < W.length; i++) for (let k = i + 1; k < W.length; k++) { const a = W[i], b = W[k]; if (a.d === b.d || a.nx * b.nx + a.ny * b.ny > -0.5 || Math.abs((a.x - b.x) * b.nx + (a.y - b.y) * b.ny) > 0.4) continue; const t = [0, a.L].map((s) => (a.x + a.ux * s - b.x) * b.ux + (a.y + a.uy * s - b.y) * b.uy), t0 = Math.max(0, Math.min(...t)) + 0.06, t1 = Math.min(b.L, Math.max(...t)) - 0.06; if (t1 < t0) continue; const n = Math.max(1, Math.ceil((t1 - t0) / 0.45)); for (let q = 0; q <= n; q++) { const s = t0 + (t1 - t0) * q / n, x = b.x + b.ux * s, y = b.y + b.uy * s, r = (x - a.x) * a.ux + (y - a.y) * a.uy, A = no(a.x + a.ux * r, a.y + a.uy * r, a.d, a), B = no(x, y, b.d, b); nos[A].par = B; nos[B].par = A; } }
    for (const d of ds) for (const p of cantos(M, d)) W.push({ ...p, d });
    const encosta = (x, y, l) => { let m = null; for (const w of l) { const s = Math.max(0, Math.min(w.L, (x - w.x) * w.ux + (y - w.y) * w.uy)), k = Math.hypot(w.x + w.ux * s - x, w.y + w.uy * s - y); if (!m || k < m.k) m = { w, k, x: w.x + w.ux * s, y: w.y + w.uy * s }; } return m; };
    const onde = new Map(); for (const a of aps) { const d = ds.find((q) => q.id === a.div), L = lugar(M, a), z = L[1] + (d.sobe || 0), m = encosta(a.x, a.y, W.filter((w) => w.d === d)), solto = a.tipo === 'lampada' && z > (d.pd || 2.6) - 0.7 && m.k > 0.12; onde.set(a, { n: solto || m.k > 0.35 ? no(a.x, a.y, d, null) : no(m.x, m.y, d, m.w), z, d }); }
    const mesmo = Q.piso === piso.id, ox = mesmo ? Q.x : Q.x + pQ.dx - piso.dx, oy = mesmo ? Q.y : Q.y + pQ.dy - piso.dy, f = encosta(ox, oy, W.filter((w) => (mesmo ? w.d === dQ : !w.d.ext))); if (!f) continue; const ini = no(f.x, f.y, f.w.d, f.w), sobe = M.pisos.indexOf(piso) > M.pisos.indexOf(pQ);
    const lado = (p, q, cima) => { const A = onde.get(p.a), B = onde.get(q.a), a = nos[A.n], b = nos[B.n]; return !cima && p.a.tipo === 'tomada' && q.a.tipo === 'tomada' && A.d === B.d && a.nx === b.nx && a.ny === b.ny && (a.nx || a.ny) && q.v < 0.5 && Math.abs(A.z - B.z) < 0.1; };
    /** Distância de um nó a todos, a direito dentro de cada divisão. */
    const caminhos = (de) => { const D = nos.map(() => Infinity), pai = nos.map(() => -1), ok = new Uint8Array(nos.length); D[de] = 0; for (;;) { let u = -1; for (let i = 0; i < nos.length; i++) if (!ok[i] && D[i] < Infinity && (u < 0 || D[i] < D[u])) u = i; if (u < 0) return { D, pai }; ok[u] = 1; const a = nos[u]; for (const v of por.get(a.d.id)) { if (ok[v]) continue; const c = D[u] + Math.hypot(a.x - nos[v].x, a.y - nos[v].y); if (c < D[v]) { D[v] = c; pai[v] = u; } } if (a.par >= 0) { const c = D[u] + 0.1 + Math.hypot(a.x - nos[a.par].x, a.y - nos[a.par].y); if (c < D[a.par]) { D[a.par] = c; pai[a.par] = u; } } } }, doIni = caminhos(ini);
    for (const [dj, fx] of faixas) {
      const meus = aps.filter((a) => disjuntorDe(M, a) === dj), teto = (a) => /^(lampada|interruptor|derivacao)$/.test(a.tipo), caixas = meus.filter((a) => a.tipo === 'derivacao'), tomadas = meus.filter((a) => a.tipo === 'tomada'), ficha = new Map(), cadeia = [[], []];
      for (const a of meus) { const x = a.de && meus.find((q) => q.id === a.de); if (x) { ficha.set(x, [...(ficha.get(x) || []), a]); continue; } if (teto(a)) { cadeia[1].push(a); continue; } if (a.tipo !== 'tomada') { const t = tomadas.filter((q) => q.div === a.div).sort((p, q) => Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y))[0]; if (t) { ficha.set(t, [...(ficha.get(t) || []), a]); continue; } if (!tomadas.length && meus.some((q) => q.tipo === 'lampada')) { cadeia[1].push(a); continue; } } cadeia[0].push(a); }
      // luzes: com caixas de derivação neste piso, o fio vai do quadro à caixa mais próxima, daí à seguinte (ou à que lhe disseram, em «de»), e cada luz e interruptor sai da sua caixa (a da mesma divisão, se houver)
      if (caixas.length) { const C = caixas.map((c) => [c, caminhos(onde.get(c).n).D]), resto = []; for (const a of cadeia[1]) { if (a.tipo === 'derivacao') continue; let b = null; for (const [c, D] of C) { const v = D[onde.get(a).n] + (a.div === c.div ? 0 : 2); if (!b || v < b.v) b = { c, v }; } if (b.v < Infinity) ficha.set(b.c, [...(ficha.get(b.c) || []), a]); else resto.push(a); } cadeia[1] = [...caixas.filter((c) => !caixas.some((q) => q.id === c.de)), ...resto]; }
      // sem caixas: em cada divisão os tubos abrem em leque, a direito pelo teto, a partir da descida do interruptor; de divisão para divisão vai-se ao interruptor mais próximo
      for (const d of ds) { const aqui = cadeia[1].filter((a) => a.div === d.id), h = !caixas.length && aqui.filter((a) => a.tipo === 'interruptor').sort((a, b) => doIni.D[onde.get(a).n] - doIni.D[onde.get(b).n])[0]; if (!h) continue; const l = aqui.filter((a) => a !== h); if (l.length) { ficha.set(h, l); cadeia[1] = cadeia[1].filter((a) => !l.includes(a)); } }
      cadeia.forEach((falta, cima) => {
        if (!falta.length) return; const alt = (d) => (d.sobe && !cima ? d.sobe : 0) + (cima ? Math.max(0.5, (d.pd || 2.6) - 0.05 - fx * 0.02) : 0.02 + fx * 0.002), pt = (i, z) => { const n = nos[i], k = 0.02 + fx * 0.014; return [n.x + n.nx * k, z, n.y + n.ny * k]; }, ordem = []; let aqui = ini, C = doIni, s = 0;
        while (falta.length) { let b = null; for (const a of falta) { const v = C.D[onde.get(a).n]; if (v < Infinity && (!b || v < b.v)) b = { a, v }; } if (!b) break; falta.splice(falta.indexOf(b.a), 1); const c = []; for (let i = onde.get(b.a).n; i >= 0; i = C.pai[i]) c.push(i); ordem.push({ a: b.a, c: c.reverse(), v: b.v }); aqui = onde.get(b.a).n; C = caminhos(aqui); }
        const desce = (a) => [a, ...(ficha.get(a) || []).flatMap(desce)], ids = ordem.map(({ a }) => desce(a).map((x) => x.id)), vez = { de: ordem[0]?.a.id, vem: null }, junta = (p, q, d, v, l, pi = piso.id) => { if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > 1e-3) fora.push({ p, q, div: d.id, piso: pi, disj: dj, teto: !!cima, ids: l, s: v, ...vez }); }, todos = ids.flat(), A = nos[ini].d, zi = alt(A); if (!ordem.length) return;
        // do quadro ao chão ou ao teto; para outro piso, o fio sobe ou desce pela parede do quadro
        const off = (fx - 3.5) * 0.016, qp = nos[ini], qx = mesmo ? [Q.x - qp.ny * off, Q.z || 1.5, Q.y + qp.nx * off] : pt(ini, sobe ? 0.01 : (A.pd || 2.6)); if (!mesmo && dQ) { const w = encosta(Q.x, Q.y, [...paredes(M, dQ), ...cantos(M, dQ)]).w, a = [Q.x - w.ny * off, Q.z || 1.5, Q.y + w.nx * off]; junta(a, [a[0], sobe ? dQ.pd || 2.6 : 0.01, a[2]], dQ, 0, todos, Q.piso); s = sobe ? (dQ.pd || 2.6) - a[1] : a[1]; }
        const q1 = [qx[0], zi, qx[2]]; junta(qx, q1, A, s, todos); s += Math.abs(qx[1] - zi); junta(q1, pt(ini, zi), A, s, todos);
        ordem.forEach(({ a, c, v }, k) => { vez.de = a.id; vez.vem = k ? ordem[k - 1].a.id : null; const resto = ids.slice(k).flat(), ant = k && !cima ? ordem[k - 1].a : null, oa = ant && onde.get(ant), ob = onde.get(a); let t = s; // duas caixas quase lado a lado: troço direito na parede, sem ir ao chão
          const junto = !!ant && lado(ordem[k - 1], ordem[k], cima); if (junto) { const A = pt(oa.n, oa.z), B = pt(ob.n, ob.z); junta(A, B, ob.d, s + Math.abs(oa.z - alt(oa.d)), resto); } else for (let i = 1; i < c.length; i++) { const u = nos[c[i - 1]], w = nos[c[i]]; junta(pt(c[i - 1], alt(u.d)), pt(c[i], alt(w.d)), w.d, t, resto); t += Math.hypot(u.x - w.x, u.y - w.y); } s += v;
          const o = onde.get(a), n = o.n, z0 = alt(o.d), b = pt(n, z0), z = o.z, ao = [a.x, z, a.y], m = [b[0], z, b[2]]; if (!junto) { let n = k + 1; const l = [...ids[k]]; while (n < ordem.length && lado(ordem[n - 1], ordem[n], cima)) l.push(...ids[n++]); junta(b, m, o.d, s, l); } if (!NA_PAREDE.test(a.tipo)) junta(m, ao, o.d, s + Math.abs(z - z0), ids[k]);
          if (cima) { const segue = (pai, s, z) => { const fs = ficha.get(pai) || []; if (!fs.length) return; const P = caminhos(onde.get(pai).n).pai, z0 = alt(onde.get(pai).d); for (const x of fs) { vez.de = x.id; vez.vem = pai.id; const e = onde.get(x), l = desce(x).map((y) => y.id), c = []; for (let i = e.n; i >= 0; i = P[i]) c.push(i); c.reverse(); let t = s + (pai.tipo === 'derivacao' ? Math.abs(z - z0) : 0); for (let i = 1; i < c.length; i++) { const u = nos[c[i - 1]], w = nos[c[i]]; junta(pt(c[i - 1], alt(u.d)), pt(c[i], alt(w.d)), w.d, t, l); t += Math.hypot(u.x - w.x, u.y - w.y); } const ze = alt(e.d), q = pt(e.n, ze); junta(q, [q[0], e.z, q[2]], e.d, t, l); if (!NA_PAREDE.test(x.tipo)) junta([q[0], e.z, q[2]], [x.x, e.z, x.y], e.d, t + Math.abs(e.z - ze), l); segue(x, t, e.z); } }; segue(a, s, z); }
          else { const chao = (d) => (d.sobe || 0) + 0.03, segue = (pai, f0, d0, r) => { for (const x of ficha.get(pai) || []) { vez.de = x.id; vez.vem = pai.id; const e = onde.get(x), l = desce(x).map((y) => y.id), pe = [x.x, chao(d0), x.y], q = [x.x, Math.max(0.05, e.z), x.y], r1 = r + Math.hypot(f0[0] - pe[0], f0[2] - pe[2]); junta(f0, pe, o.d, r, l); junta(pe, q, e.d, r1, l); segue(x, pe, e.d, r1); } }, r = s + Math.abs(z - z0), f0 = [b[0] + nos[n].nx * 0.03, chao(o.d), b[2] + nos[n].ny * 0.03], l = (ficha.get(a) || []).flatMap(desce).map((x) => x.id); if (l.length) { vez.de = ficha.get(a)[0].id; vez.vem = a.id; junta([f0[0], z, f0[2]], f0, o.d, r, l); segue(a, f0, o.d, r + z); } } });
      });
    }
  }
  return fora;
}
/** Cabos de rede (PoE) ditos pelo dono: M.rede = [{ de, para, pontos: [[divisão, x, y, z], …] }]. Mesmo formato dos troços de rotas, com disj 'rede'. */
export function redes(M) {
  const l = []; for (const c of M.rede || []) {
    const A = M.aparelhos.find((a) => a.id === c.de), B = M.aparelhos.find((a) => a.id === c.para); if (!A || !B) continue; const ponto = (a) => { const L = lugar(M, a); return [a.div, L[0], L[2], L[1] + 0.01]; }, P = [ponto(A), ...(c.pontos || []), ponto(B)]; let s = 0;
    for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], pa = M.divisoes.find((d) => d.id === a[0])?.piso, d = M.divisoes.find((q) => q.id === b[0]); if (!d || pa !== d.piso) continue; const p = [a[1], a[3], a[2]], q = [b[1], b[3], b[2]], L = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); if (L < 1e-3) continue; l.push({ p, q, div: b[0], piso: d.piso, disj: 'rede', teto: false, ids: [B.id], s, de: B.id, vem: A.id }); s += L; }
  } return l;
}
/** As ligações, uma a uma, pela ordem em que se fazem: disjuntor a disjuntor, a começar no piso do quadro. */
export function ligacoes(M, l) {
  const Q = quadro(M), m = new Map(), comp = (g) => Math.hypot(g.p[0] - g.q[0], g.p[1] - g.q[1], g.p[2] - g.q[2]), nd = new Map((Q?.disjuntores || []).map((d, i) => [d.id, i])); nd.set('rede', 99); l.forEach((g, i) => { const k = g.disj + '|' + g.de; let e = m.get(k); if (!e) m.set(k, e = { disj: g.disj, de: g.de, vem: g.vem, piso: M.aparelhos.find((a) => a.id === g.de)?.piso, s0: g.s, s1: g.s, m: 0, i }); e.s0 = Math.min(e.s0, g.s); e.s1 = Math.max(e.s1, g.s + comp(g)); e.m += comp(g); g.lig = e; });
  const r = [...m.values()].sort((a, b) => nd.get(a.disj) - nd.get(b.disj) || (b.piso === Q.piso) - (a.piso === Q.piso) || a.i - b.i); r.forEach((e, i) => { e.n = i; }); return r;
}
/** O que sai de uma caixa de derivação: { vem, caixas, pontos }. Os pontos incluem o que segue de um ponto para outro; o que já sai de outra caixa não conta. */
export function alimenta(M, id, l = ligacoes(M, rotas(M))) {
  const tipo = new Map(M.aparelhos.map((a) => [a.id, a.tipo])), caixas = [], pontos = [], anda = (i) => { for (const e of l) if (e.vem === i && e.de !== id && !pontos.includes(e.de) && !caixas.includes(e.de)) { if (tipo.get(e.de) === 'derivacao') caixas.push(e.de); else { pontos.push(e.de); anda(e.de); } } }; anda(id);
  return { vem: l.find((e) => e.de === id)?.vem ?? null, caixas, pontos };
}
export { LUZES, alimentado };
