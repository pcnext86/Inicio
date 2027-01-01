import test from 'node:test'; import assert from 'node:assert/strict'; import { junta } from '../junta.mjs';
const casa = { nome: 'X</script>', base: '1', divisoes: [{ id: 'a' }] }, p = '<body><script>A</script></body>';
test('a casa entra antes do programa e uma chave nunca entra', () => {
  const h = junta(p, JSON.stringify(casa)); assert.ok(h.indexOf('CASA_JUNTA') < h.indexOf('>A<')); assert.ok(!h.includes('X</script>')); assert.throws(() => junta(h, JSON.stringify(casa)));
  assert.throws(() => junta(p, JSON.stringify({ ...casa, a: { token: 'x' } }))); assert.throws(() => junta(p, JSON.stringify({ ...casa, x: 'a'.repeat(64) })));
});
