// Motor do simulador (sem ecrã, testável). Só contas: não há aqui nenhum pedido à rede nem a aparelhos reais.
// Medidas em metros, potências em W, temperaturas em °C, vapor em g/m³.
export const TAU = Math.PI * 2;
export const prende = (v, a, b) => Math.max(a, Math.min(b, v));
export const AR = 1206;                 // J/(m³K)

// ---------- cor da luz ----------
/** Cor linear (0..1) de um branco com K kelvin. */
export function kelvin(K) {
  const t = prende(K, 1000, 12000) / 100;
  const r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332;
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  return [r, g, b].map((c) => (prende(c, 0, 255) / 255) ** 2.2);
}
export function hex(c) { const n = parseInt(String(c || '#ffffff').slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255].map((x) => (x / 255) ** 2.2); }
export function hsl(h) { h = ((h % 1) + 1) % 1; const f = (n) => { const k = (n + h * 6) % 6; return prende(Math.min(k, 4 - k), 0, 1); }; return [f(5), f(3), f(1)].map((x) => (1 - x) ** 2.2); }

// ---------- a casa ----------
export const centro = (d) => ({ x: d.x + d.w / 2, y: d.y + d.h / 2 });
export const area = (d) => d.w * d.h;
export const volume = (d) => area(d) * (d.pd || 2.6);
export const dentro = (d, x, y, f = 0) => x >= d.x - f && x <= d.x + d.w + f && y >= d.y - f && y <= d.y + d.h + f;
export const divisaoEm = (M, piso, x, y, f = 0) => M.divisoes.find((d) => d.piso === piso && dentro(d, x, y, f));

/** As divisões dos dois lados de uma porta ou janela (null = rua). */
export function lados(M, a) {
  const dx = a.o === 'V' ? 0.3 : 0, dy = a.o === 'V' ? 0 : 0.3;
  const em = (s) => divisaoEm(M, a.piso, a.x + dx * s, a.y + dy * s) || null;
  return [em(-1), em(1)];
}

/** Ligações térmicas de cada divisão: paredes para a rua, vizinhas e aberturas. */
export function ligacoes(M) {
  const L = { fora: {}, vizinhas: [], aberturas: [] };
  const soma = {}, P = 0.25;
  for (const d of M.divisoes) {
    let fora = 0;
    const ve = (x, y) => {
      const v = M.divisoes.find((o) => o !== d && o.piso === d.piso && dentro(o, x, y, 0.02));
      if (!v || v.ext) fora += P * (d.pd || 2.6);
      else if (d.id < v.id) { const k = d.id + '|' + v.id; soma[k] = (soma[k] || 0) + P * (d.pd || 2.6); }
    };
    for (let s = P / 2; s < d.w; s += P) { ve(d.x + s, d.y - 0.28); ve(d.x + s, d.y + d.h + 0.28); }
    for (let s = P / 2; s < d.h; s += P) { ve(d.x - 0.28, d.y + s); ve(d.x + d.w + 0.28, d.y + s); }
    L.fora[d.id] = fora;
  }
  for (const [k, m2] of Object.entries(soma)) { const [a, b] = k.split('|'); L.vizinhas.push({ a, b, m2 }); }
  // lajes entre pisos e escadas abertas
  L.lajes = [];
  M.pisos.forEach((p, i) => { const q = M.pisos[i + 1]; if (!q) return; for (const a of M.divisoes) if (a.piso === p.id && !a.ext) for (const b of M.divisoes) if (b.piso === q.id && !b.ext) { const ox = Math.min(a.x + a.w + p.dx, b.x + b.w + q.dx) - Math.max(a.x + p.dx, b.x + q.dx), oy = Math.min(a.y + a.h + p.dy, b.y + b.h + q.dy) - Math.max(a.y + p.dy, b.y + q.dy); if (ox > 0.1 && oy > 0.1) L.lajes.push({ a: a.id, b: b.id, m2: ox * oy }); } });
  for (const [a, b, larg] of M.escadas || []) L.aberturas.push({ ab: { tipo: 'vao', larg, alt: 2 }, a, b });
  for (const a of M.aberturas) {
    const [p, q] = lados(M, a);
    L.aberturas.push({ ab: a, a: p && !p.ext ? p.id : null, b: q && !q.ext ? q.id : null });
  }
  return L;
}

// ---------- humidade ----------
export const satura = (T) => 216.7 * 6.112 * Math.exp(17.62 * T / (243.12 + T)) / (273.15 + T);   // g/m³ a 100%
export const hr = (T, v) => prende(100 * v / satura(T), 0, 100);
export const vapor = (T, h) => satura(T) * h / 100;
export const orvalho = (T, h) => { const g = Math.log(prende(h, 1, 100) / 100) + 17.62 * T / (243.12 + T); return 243.12 * g / (17.62 - g); };

// ---------- sol ----------
/** Altura e direção do sol (radianos; azimute a partir do norte, para leste). */
export function sol(dia, hora, lat = 39.5) {
  const dec = 23.44 * Math.PI / 180 * Math.sin(TAU * (284 + dia) / 365), H = (hora - 12.6) * Math.PI / 12, f = lat * Math.PI / 180;
  const alt = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H));
  const az = Math.atan2(-Math.cos(dec) * Math.sin(H), Math.sin(dec) * Math.cos(f) - Math.cos(dec) * Math.sin(f) * Math.cos(H));
  return { alt, az: (az + TAU) % TAU };
}
export const irradiancia = (alt, nuvens = 0.3) => alt <= 0 ? { direta: 0, difusa: 0 } : { direta: 900 * Math.exp(-0.13 / Math.sin(alt + 0.03)) * (1 - 0.9 * nuvens), difusa: (40 + 130 * Math.sin(alt)) * (1 + 0.6 * nuvens) };

// ---------- aparelhos ----------
export const LUZES = new Set(['lampada', 'fita']);
/** O disjuntor está em cima? Quem não tem disjuntor marcado conta como ligado. */
export function comDisjuntor(M, a) {
  const q = M.aparelhos.find((x) => x.tipo === 'quadro'); if (!q) return true; if (q.on === false) return a === q; if (!q.disjuntores?.some((d) => d.on === false)) return true;
  let k = a.disj; if (!k && a.tipo !== 'lampada' && a.tipo !== 'tomada') { let dm = 1e9; for (const t of M.aparelhos) if (t.tipo === 'tomada' && t.div === a.div && t.disj) { const v = Math.hypot(t.x - a.x, t.y - a.y); if (v < dm) { dm = v; k = t.disj; } } }
  return !k || q.disjuntores.find((d) => d.id === k)?.on !== false;
}
/** Há corrente na luz? Com comutador de escada (comuta), cada toque num dos interruptores troca o estado. */
export const alimentado = (M, a) => { if (!comDisjuntor(M, a)) return false; const l = M.aparelhos.filter((i) => i.tipo === 'interruptor').flatMap((i) => (i.canais || []).filter((c) => (c.liga || []).includes(a.id))); return l.some((c) => c.comuta) ? l.filter((c) => !c.on).length % 2 === 0 : l.every((c) => c.on); };
export const acesa = (M, a) => LUZES.has(a.tipo) && !!a.on && alimentado(M, a);
/** Cor linear que a luz dá agora; t = segundos (para os efeitos). */
export function corDe(a, t = 0, i = 0) {
  const e = a.efeito;
  if (e === 'arco-iris') return hsl(t / 12 + i);
  if (e === 'festa') return hsl(Math.floor(t / 1.6 + i * 7) * 0.381966);
  if (e === 'fogo') { const f = 0.65 + 0.2 * Math.sin(t * 7 + i * 9) + 0.15 * Math.sin(t * 13.7 + i * 5); return [f, f * 0.22, f * 0.02]; }
  if (e === 'aurora') return hsl(0.33 + 0.22 * Math.sin(t / 5 + i * 3));
  if (e === 'musica') { const b = 0.25 + 0.75 * Math.max(0, Math.sin(t * TAU * 2)) ** 3; return hsl(t / 9 + i).map((x) => x * b); }
  return a.modo === 'cor' ? hex(a.cor) : kelvin(a.k || 2700);
}
/** Potência que o aparelho gasta agora. */
export function potencia(M, a, S) {
  if (a.tipo === 'quadro' || !comDisjuntor(M, a)) return 0;
  if (LUZES.has(a.tipo)) return acesa(M, a) ? (a.w || 8) * (0.08 + 0.92 * (a.brilho ?? 100) / 100) : 0.4;
  if (a.tipo === 'tomada') return a.on ? (a.carga || 0) : 0;
  if (a.tipo === 'aquecedor') return aquece(a, S) ? (a.w || 1500) : 0;
  if (a.tipo === 'desumidificador') return seca(a, S) ? (a.w || 250) : 0;
  if (a.tipo === 'alexa') return a.on ? 2 + 4 * (a.volume || 0) / 100 : 0;
  if (a.on === false) return a.espera || 0;
  return a.w || 0;
}
const T0 = (S, a) => S.div[a.div]?.T ?? 20;
export const aquece = (a, S) => !!a.on && (a.histerese = T0(S, a) < (a.alvo ?? 21) - (a.histerese ? -0.2 : 0.3));
export const seca = (a, S) => { const d = S.div[a.div]; return !!a.on && !!d && hr(d.T, d.v) > (a.alvo ?? 55); };

// ---------- estado e passo ----------
export function estadoInicial(M) {
  const S = { min: 20 * 60, dia: M.dia || 1, wh: 0, whDiv: {}, div: {}, lig: ligacoes(M), pico: 0, registo: [] };
  for (const d of M.divisoes) { const T = d.T ?? (d.ext ? M.rua.T : 18), h = d.H ?? (d.ext ? M.rua.H : 60); S.div[d.id] = { T, Tm: d.Tm ?? T - 0.5, v: vapor(T, h) }; }
  return S;
}
const GUARDA = 0.9;                                  // g por m² e por ponto de humidade
const fluxo = (larg, alt, dT) => 0.065 * larg * alt ** 1.5 * Math.sqrt(Math.abs(dT)) + 0.008 * larg * alt;   // m³/s por uma porta aberta

export function temperaturaRua(M, min) { return M.rua.T + (M.rua.amplitude ?? 3.5) * Math.cos(TAU * (min / 1440 - 15 / 24)); }

/** Avança a casa `seg` segundos. */
/** Troca entre dois volumes num passo dt, sem passar do equilíbrio: uma divisão minúscula com passagens largas não pode fazer a conta explodir. */
const troca = (G, Ca, Cb, dt) => { const C = Ca * Cb === Infinity ? Math.min(Ca, Cb) : Ca * Cb / (Ca + Cb); return C / dt * (1 - Math.exp(-G * dt / C)); };
export function passo(M, S, seg) {
  const n = Math.max(1, Math.ceil(seg / 20)), dt = seg / n, parte = {}; for (const l of S.lig.aberturas) for (const i of [l.a, l.b]) if (i) parte[i] = (parte[i] || 0) + 1;
  const vol = {}; for (const d of M.divisoes) vol[d.id] = volume(d) / (parte[d.id] || 1);
  for (let k = 0; k < n; k++) {
    const Tr = temperaturaRua(M, S.min), vr = vapor(Tr, M.rua.H), Q = {}, QM = {}, W = {};
    const s = sol(S.dia, S.min / 60), I = irradiancia(s.alt, M.rua.nuvens);
    for (const d of M.divisoes) { Q[d.id] = (d.pessoas || 0) * 75; QM[d.id] = 0; W[d.id] = ((d.pessoas || 0) * 50 + (d.vapor || 0)) / 3600; }   // g/s
    let total = 0;
    for (const a of M.aparelhos) {
      const p = potencia(M, a, S); total += p;
      S.whDiv[a.div] = (S.whDiv[a.div] || 0) + p * dt / 3600;
      if (Q[a.div] === undefined) continue;
      Q[a.div] += a.tipo === 'tomada' && !a.calor ? 0 : p;                      // tudo o que gasta acaba em calor na divisão
      if (a.tipo === 'desumidificador' && p > 0) { const d = S.div[a.div], g = (a.litrosDia || 12) * 1000 / 86400 * prende(hr(d.T, d.v) / 70, 0.2, 1.3); W[a.div] -= g; Q[a.div] += g * 2450; }
    }
    S.wh += total * dt / 3600; S.pico = Math.max(S.pico, total); S.agora = total;
    for (const l of S.lig.vizinhas) { const a = S.div[l.a], b = S.div[l.b], q = 1.6 * l.m2 * (a.Tm - b.Tm); QM[l.a] -= q; QM[l.b] += q; }
    for (const l of S.lig.lajes) { const a = S.div[l.a], b = S.div[l.b], q = 1.4 * l.m2 * (a.Tm - b.Tm); QM[l.a] -= q; QM[l.b] += q; }
    for (const { ab, a, b } of S.lig.aberturas) {
      if (!a && !b) continue;
      const A = a && S.div[a], B = b && S.div[b], TA = A ? A.T : Tr, TB = B ? B.T : Tr, vA = A ? A.v : vr, vB = B ? B.v : vr;
      const alt = ab.alt || 2, abre = ab.tipo === 'vao' ? 1 : ab.aberta ? (ab.tipo === 'janela' ? 0.6 : 1) : 0;
      const rua = !a || !b, G = abre * AR * fluxo(ab.larg, alt, TA - TB) * (rua ? 1 + (M.rua.vento || 0) / 12 : 1) + (rua ? (ab.tipo === 'janela' || ab.vidro != null ? (ab.estore ? 2.6 : 4) : 2.5) * ab.larg * alt : 1.5);
      const Va = a ? vol[a] : Infinity, Vb = b ? vol[b] : Infinity, q = troca(G, AR * 4 * Va, AR * 4 * Vb, dt) * (TA - TB), w = troca(abre * fluxo(ab.larg, alt, TA - TB) + 0.0015, Va, Vb, dt) * (vA - vB);
      if (a) { Q[a] -= q; W[a] -= w; } if (b) { Q[b] += q; W[b] += w; }
      if ((ab.tipo === 'janela' || ab.vidro != null) && rua) {
        const av = ab.vidro != null ? Math.max(0, alt - 0.12 - ab.vidro) : alt, livre = ab.estore ? 1 - (ab.estoreAte ?? 1) : 1;
        const fx = ab.o === 'V' ? (a ? 1 : -1) : 0, fy = ab.o === 'V' ? 0 : (a ? 1 : -1);    // para onde a janela olha
        const dir = dirSol(M, s), c = Math.max(0, fx * dir.x + fy * dir.y), alvo = a || b;
        QM[alvo] += livre * ab.larg * av * 0.6 * (I.direta * c + I.difusa * 0.5);
      }
    }
    for (const d of M.divisoes) {
      const e = S.div[d.id];
      if (d.ext) { e.T = Tr; e.Tm = Tr; e.v = vr; continue; }
      const V = volume(d), fp = d.perdas ?? 1, sup = 2 * (d.w + d.h) * (d.pd || 2.6) + 2 * area(d);
      const ren = AR * V * (d.renova ?? 0.6) / 3600 * fp;
      const gM = 3.2 * sup, q = gM * (e.Tm - e.T);
      const cima = temCima(M, d) ? 0 : area(d) * 1.1;
      e.T += dt * (Q[d.id] + (d.ganho || 0) + q - ren * (e.T - Tr)) / (AR * V * 4);
      e.Tm += dt * (QM[d.id] - q - fp * (1.2 * (S.lig.fora[d.id] || 0) + cima) * (e.Tm - Tr)) / (sup * 65000);
      const agua = sup * GUARDA * (hr(e.T, e.v) - (e.hm ??= hr(e.T, e.v))) / 9000;                 // paredes, roupa e móveis guardam e largam humidade
      e.v = Math.max(0.5, e.v + dt * (W[d.id] + V * (d.renova ?? 0.6) / 3600 * (vr - e.v) - agua) / V); e.hm += dt * agua / (sup * GUARDA);
      const s1 = satura(e.T); if (e.v > s1) e.v = s1;
    }
    S.min += dt / 60; if (S.min >= 1440) { S.min -= 1440; S.dia = S.dia % 365 + 1; }
  }
}
/** Direção horizontal para o sol, em coordenadas da planta. M.norte = graus que o cimo da planta está rodado do norte. */
export function dirSol(M, s) { const a = s.az - (M.norte || 0) * Math.PI / 180, c = Math.cos(s.alt); return { x: Math.sin(a) * c, y: -Math.cos(a) * c, z: Math.sin(s.alt) }; }
const temCima = (M, d) => { const i = M.pisos.findIndex((p) => p.id === d.piso); const p = M.pisos[i], q = M.pisos[i + 1]; if (!q) return false; const c = centro(d); return !!divisaoEm(M, q.id, c.x + p.dx - q.dx, c.y + p.dy - q.dy); };

// ---------- paredes atravessadas, Wi-Fi e som ----------
/** Quantas paredes cruza a linha entre dois pontos do mesmo piso (a contar mudanças de divisão). */
export function paredesEntre(M, piso, x0, y0, x1, y1) {
  const n = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.15)); let antes, par = 0, abertas = 0;
  for (let i = 0; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n, d = divisaoEm(M, piso, x, y); if (!d) continue;
    if (antes && antes !== d) { const ab = M.aberturas.some((a) => a.piso === piso && (a.tipo === 'vao' || a.aberta) && Math.hypot(a.x - x, a.y - y) < a.larg / 2 + 0.25); ab ? abertas++ : par++; }
    antes = d;
  }
  return { par, abertas };
}
const global = (M, piso, x, y, z) => { const p = M.pisos.find((q) => q.id === piso); return [x + p.dx, y + p.dy, z + p.cota]; };
/** Sinal Wi-Fi (dBm) no ponto, do melhor ponto de acesso ligado. banda = 2.4 ou 5 */
export function wifi(M, piso, x, y, z = 1, banda = 5) {
  let m = -100, qual = null; const g = global(M, piso, x, y, z), ip = M.pisos.findIndex((p) => p.id === piso);
  for (const a of M.aparelhos) {
    if (a.tipo !== 'ap' || a.on === false) continue;
    const h = global(M, a.piso, a.x, a.y, a.z ?? 2.4), d = Math.max(0.5, Math.hypot(g[0] - h[0], g[1] - h[1], g[2] - h[2])), ia = M.pisos.findIndex((p) => p.id === a.piso);
    const q = M.pisos[ia], r = M.pisos[ip], par = paredesEntre(M, piso, x, y, a.x + q.dx - r.dx, a.y + q.dy - r.dy).par;
    const s = (banda === 5 ? 23 - 46.4 : 20 - 40) - 22 * Math.log10(d) - par * (banda === 5 ? 8 : 5) - Math.abs(ia - ip) * (banda === 5 ? 20 : 14);
    if (s > m) { m = s; qual = a; }
  }
  return { dbm: m, ap: qual };
}
/** Nível de som (dB) no ponto, de todas as Alexas a falar. */
export function som(M, piso, x, y) {
  let e = 0; const ip = M.pisos.findIndex((p) => p.id === piso);
  for (const a of M.aparelhos) {
    if (a.tipo !== 'alexa' || !a.on || a.silencio || !(a.volume > 0)) continue;
    const ia = M.pisos.findIndex((p) => p.id === a.piso), q = M.pisos[ia], r = M.pisos[ip], ax = a.x + q.dx - r.dx, ay = a.y + q.dy - r.dy;
    const d = Math.max(0.5, Math.hypot(ax - x, ay - y)), w = paredesEntre(M, piso, x, y, ax, ay);
    e += 10 ** ((52 + 32 * a.volume / 100 - Math.min(14, 20 * Math.log10(d)) - Math.max(0, d - 5) * 0.8 - w.par * 22 - w.abertas * 5 - Math.abs(ia - ip) * 26) / 10);
  }
  return e ? Math.max(20, 10 * Math.log10(e)) : 20;
}

// ---------- regras ----------
/** Experimenta as regras: devolve o que disparou. `antes` guarda o estado de cada condição (só dispara quando passa a verdade). */
export function regras(M, S, antes) {
  const feito = [];
  for (const r of M.regras || []) {
    if (!r.ativa) continue;
    const v = verdade(M, S, r.quando), era = antes[r.id]; antes[r.id] = v;
    if (v && era === false && (!r.se || verdade(M, S, r.se))) { S.fila = (S.fila || []).concat({ r, em: S.abs + (r.espera || 0) * 60 }); }
  }
  for (const f of (S.fila || []).filter((f) => f.em <= S.abs)) { for (const a of f.r.faz) aplica(M, a); feito.push(f.r); }
  S.fila = (S.fila || []).filter((f) => f.em > S.abs);
  return feito;
}
export function verdade(M, S, q) {
  const a = M.aparelhos.find((x) => x.id === q.alvo), d = S.div[q.alvo];
  if (q.tipo === 'hora') { const [h, m] = q.valor.split(':').map(Number); return ((S.min - h * 60 - m) + 1440) % 1440 < 30; }
  if (q.tipo === 'noite') return sol(S.dia, S.min / 60).alt < 0;
  if (q.tipo === 'ligado') return !!a && !!a.on;
  if (q.tipo === 'desligado') return !!a && !a.on;
  if (q.tipo === 'aberta' || q.tipo === 'fechada') { const p = M.aberturas.find((x) => x.id === q.alvo); return !!p && !!p.aberta === (q.tipo === 'aberta'); }
  if (q.tipo === 'pessoas') return (M.divisoes.find((x) => x.id === q.alvo)?.pessoas || 0) > 0;
  if (q.tipo === 'vazia') return (M.divisoes.find((x) => x.id === q.alvo)?.pessoas || 0) === 0;
  if (!d) return false;
  const v = /^h/.test(q.tipo) ? hr(d.T, d.v) : d.T;
  return /acima$/.test(q.tipo) ? v > +q.valor : v < +q.valor;
}
export function aplica(M, f) {
  if (f.acao === 'cena') return cena(M, f.alvo, f.valor);
  for (const a of f.alvo === '*luzes' ? M.aparelhos.filter((x) => LUZES.has(x.tipo)) : M.aparelhos.filter((x) => x.id === f.alvo || (LUZES.has(x.tipo) && x.div === f.alvo))) {
    if (f.acao === 'ligar') a.on = true; else if (f.acao === 'desligar') a.on = false; else if (f.acao === 'trocar') a.on = !a.on; else if (f.acao === 'brilho') { a.on = true; a.brilho = +f.valor; }
  }
}
export const CENAS = {
  'Luz quente': { k: 2700, brilho: 80 }, 'Leitura': { k: 4000, brilho: 100 }, 'Relaxar': { k: 2200, brilho: 40 }, 'Cinema': { cor: '#2446ff', brilho: 15 },
  'Noite': { cor: '#ff6a1a', brilho: 5 }, 'Cores': { efeito: 'arco-iris', brilho: 80 }, 'Azul': { cor: '#0a5cff', brilho: 70 }, 'Roxo': { cor: '#8a1cff', brilho: 70 }, 'Festa': { efeito: 'festa', brilho: 100 }, 'Fogo': { efeito: 'fogo', brilho: 70 }, 'Música': { efeito: 'musica', brilho: 100 },
};
export function cena(M, div, nome) {
  const c = CENAS[nome]; if (!c) return;
  for (const a of M.aparelhos) if (LUZES.has(a.tipo) && (div === '*' || a.div === div)) {
    a.on = true; a.brilho = c.brilho; a.efeito = null;
    if (a.soLiga) continue;
    if (a.rgb) { if (c.efeito) a.efeito = c.efeito; else if (c.cor) { a.modo = 'cor'; a.cor = c.cor; } }
    if (c.k && a.branco !== false) { a.modo = 'branco'; a.k = c.k; }
  }
}
