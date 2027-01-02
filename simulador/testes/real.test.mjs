import test from 'node:test'; import assert from 'node:assert'; import fs from 'node:fs'; import vm from 'node:vm'; import * as sim from '../src/sim.js'; import { exemplo } from '../src/exemplo.js';
test('copiar a casa real muda só o modelo simulado', () => {
  const w = {}; vm.runInNewContext(fs.readFileSync(new URL('../src/real.js', import.meta.url), 'utf8'), { window: w, location: { protocol: 'file:', hostname: '' }, Date, Map, Object, Number, Math });
  assert.equal(w.REAL, false);
  const M = typeof exemplo === 'function' ? exemplo() : structuredClone(exemplo), S = sim.estadoInicial(M), L = M.aparelhos.find((a) => a.tipo === 'lampada'), d = M.divisoes.find((x) => !x.ext), ab = M.aberturas.find((a) => a.tipo === 'porta'); L.entidade = 'light.x'; L.on = false; ab.aberta = false;
  const n = w.aplicaReal(M, S, { luzes: { 'light.x': { on: true, ok: true }, 'light.y': { on: true } }, clima: { [d.id]: { t: 21.5, h: 40 }, nada: { t: 1 } }, marcas: [{ tipo: 'porta', ab: ab.id, aberto: true }] }, sim);
  assert.equal(n, 3); assert.equal(L.on, true); assert.equal(ab.aberta, true); assert.equal(S.div[d.id].T, 21.5); assert.ok(Math.abs(sim.hr(21.5, S.div[d.id].v) - 40) < 0.5);
  L.on = true; w.aplicaReal(M, S, { luzes: { 'light.x': { on: false, ok: false } } }, sim); assert.equal(L.on, true);
});
