import test from 'node:test'; import assert from 'node:assert/strict'; import { Forno, caixa } from '../src/luz.js';
const um = (p, n) => ({ p: Float32Array.from(p), n: Float32Array.from(n), area: new Float32Array(p.length / 3).fill(1), rho: new Float32Array(p.length / 3).fill(0.5), sala: new Uint16Array(p.length / 3), rua: new Uint8Array(p.length / 3) });
test('800 lm a 2 m por cima: 15,9 lux; uma caixa no meio faz sombra', () => {
  const f = new Forno(um([0, 0, 0, 3, 0, 0], [0, 1, 0, 0, 1, 0]), [], 1); f.acender('l', [{ x: 0, y: 2.015, z: 0, f: 1 }]); const e = f.luzes.get('l').val[0] * 800; assert.ok(Math.abs(e - 15.9) < 0.1, e);
  const g = new Forno(um([0, 0, 0, 3, 0, 0], [0, 1, 0, 0, 1, 0]), [caixa(0, 1, 0, 0.3, 0.1, 0.3, 0.7)], 1); g.acender('l', [{ x: 0, y: 2, z: 0, f: 1 }]); assert.deepEqual([...g.luzes.get('l').idx], [1]);
});
test('caixa rodada 90° tapa onde deve', () => { const f = new Forno(um([0, 0, 0], [0, 1, 0]), [caixa(0, 1, 0.8, 1, 0.1, 0.05, Math.PI / 2)], 1); f.acender('l', [{ x: 0, y: 2, z: 0, f: 1 }]); assert.equal(f.luzes.get('l').idx.length, 0); });
