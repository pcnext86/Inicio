// Gaveta da luz: em aparelhos lentos guarda no disco a luz já calculada de cada piso. Se nada mudou na casa, da próxima vez não se calcula outra vez.
const VERSAO = 1; // subir quando as contas de luz.js mudarem
const marca = (h, a) => { const u = a instanceof Uint8Array ? a : new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2); for (let i = 0; i < u.length; i++) h = Math.imul(h ^ u[i], 16777619) + (h >>> 15) | 0; return h; };
const texto = (h, x) => marca(h, new TextEncoder().encode(JSON.stringify(x)));

export class Gaveta {
  constructor() { this.G = new Map(); this.pedidos = new Set(); this.db = new Promise((ok) => { try { const a = indexedDB.open('simulador-casa-luz', 1); a.onupgradeneeded = () => a.result.createObjectStore('pisos'); a.onsuccess = () => ok(a.result); a.onerror = a.onblocked = () => ok(null); } catch { ok(null); } }); }
  /** true quando já se sabe se há luz guardada para este piso. Nunca espera mais de 5 segundos, contados só depois de a casa estar feita. */
  tem(na) {
    if (this.G.has(na)) return true; if (this.pedidos.has(na)) return false; this.pedidos.add(na); const fim = (v) => { if (!this.G.has(na)) this.G.set(na, v || null); }; setTimeout(fim, 5000);
    this.db.then((db) => { if (!db) return fim(); try { const q = db.transaction('pisos').objectStore('pisos').get(na); q.onsuccess = () => fim(q.result); q.onerror = () => fim(); } catch { fim(); } }); return false;
  }
  liga(F) {
    let h = VERSAO; for (const a of [F.p, F.n, F.area, F.rho, F.rua, F.andar, new Uint8Array(F.sala.buffer)]) h = marca(h, a); h = texto(h, [F.N, F.nSalas, F.passagens, F.obs]);
    const g = this.G.get(F.na), bom = g && g.h === h && g.ao.length === F.N, acende = F.acender.bind(F), cantos = F.cantos.bind(F), fs = {}; F.ficha = { h, fs }; F.porGuardar = !bom;
    F.acender = (id, ...a) => { const k = fs[id] = texto(3, a), l = bom && g.fs[id] === k && g.luzes.get(id); if (l) { F.luzes.set(id, l); return; } F.porGuardar = true; acende(id, ...a); };
    F.cantos = function* () { if (bom) F.ao.set(g.ao); else yield* cantos(); };
  }
  guarda(F) {
    if (!F.porGuardar || F.custo < 1500) return; F.porGuardar = false; const x = { ...F.ficha, ao: F.ao, luzes: F.luzes }; this.G.set(F.na, x);
    clearTimeout(this['t' + F.na]); this['t' + F.na] = setTimeout(async () => { const db = await this.db; try { db?.transaction('pisos', 'readwrite').objectStore('pisos').put(x, F.na); } catch { /* sem espaço: calcula-se outra vez */ } }, 3000);
  }
}
