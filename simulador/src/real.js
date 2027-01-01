
// Copiar o estado da casa real para o simulador. Só existe quando a página é servida pelo .exe ou pela app Android, e só lê.
window.REAL = !!window.APP || location.protocol === 'http:' && location.hostname === '127.0.0.1';
/** j = resposta da Casa 3D (?lista=1). Muda só o modelo simulado; devolve quantos valores copiou. */
window.aplicaReal = function (M, S, j, sim) {
  let n = 0; const luz = j.luzes || {}, marcas = new Map();
  for (const m of j.marcas || []) { if (m.ent) marcas.set(m.ent, m); if (m.entidade) marcas.set(m.entidade, m); }
  const ligado = (e) => { const l = e && luz[e]; if (l && l.ok !== false && typeof l.on === 'boolean') return l.on; const m = e && marcas.get(e); return m && typeof m.aberto === 'boolean' ? m.aberto : null; };
  for (const a of M.aparelhos) {
    const v = ligado(a.entidade); if (v !== null) { a.on = v; n++; }
    for (const c of a.canais || []) { const w = ligado(c.entidade); if (w !== null) { c.on = w; n++; } }
  }
  // uma luz acesa de verdade tem corrente: liga também, no simulador, o interruptor que a alimenta
  for (const s of M.aparelhos) for (const c of s.canais || []) if (!c.entidade && (c.liga || []).some((i) => { const a = M.aparelhos.find((x) => x.id === i); return a && a.entidade && ligado(a.entidade); })) c.on = true;
  for (const m of j.marcas || []) { const o = m.ab && M.aberturas.find((x) => x.id === m.ab); if (o && typeof m.aberto === 'boolean') { if (!!o.aberta !== m.aberto) { o.aberta = m.aberto; M.mudouPorta = true; } n++; } if (m.tipo === 'tv' && typeof m.aberto === 'boolean') { const t = M.aparelhos.find((x) => x.tipo === 'tv'); if (t) { t.on = m.aberto; n++; } } }
  for (const [d, c] of Object.entries(j.clima || {})) { const e = S.div[d], t = Number(c && c.t), h = Number(c && c.h), q = M.divisoes.find((x) => x.id === d); if (c?.t == null || !Number.isFinite(t)) continue; if (q && q.ext) { M.rua.T = t; if (c.h != null && h) M.rua.H = h; n++; continue; } if (!e) continue; e.T = t; e.Tm = t - 0.1; if (c.h != null && Number.isFinite(h)) { e.v = sim.vapor(t, h); e.hm = h; } n++; }
  const d = new Date(); S.min = d.getHours() * 60 + d.getMinutes(); S.dia = Math.ceil((d - new Date(d.getFullYear(), 0, 0)) / 864e5) || 1; S.dia = Math.min(365, S.dia); M.dia = S.dia;
  return n;
};
