import test from 'node:test'; import assert from 'node:assert/strict'; import { podeMandar, entidades, endereco, botaoDe, aVer, HA } from '../src/ha.js';
const M = { aparelhos: [{ tipo: 'lampada', entidade: 'light.a' }, { tipo: 'fita', entidade: 'switch.b' }, { tipo: 'tomada', entidade: 'switch.forno' }, { tipo: 'lampada', entidade: 'switch.forno' }, { tipo: 'lampada', entidade: 'switch.canal' }, { tipo: 'interruptor', canais: [{ entidade: 'switch.canal' }] }, { tipo: 'lampada', entidade: 'media_player.x' }, { tipo: 'lampada' }] };
test('só se manda em luzes', () => { assert.deepEqual(entidades(M), ['light.a', 'switch.b']); for (const e of ['switch.forno', 'switch.canal', 'media_player.x', 'light.outra', undefined]) assert.equal(podeMandar(M, e), false, String(e)); });
test('morada do Home Assistant', () => { assert.equal(endereco('homeassistant.local'), 'http://homeassistant.local:8123'); assert.equal(endereco('192.168.1.5:8123/lovelace'), 'http://192.168.1.5:8123'); assert.equal(endereco('https://casa.exemplo.pt'), 'https://casa.exemplo.pt'); for (const m of ['', 'http://exemplo.com', 'http://u:p@192.168.1.5', 'javascript:alert(1)']) assert.equal(endereco(m), null, m); });
test('só se carrega no botão que o modelo diz ser daquele aparelho', () => {
  const N = { aparelhos: [{ id: 'x', tipo: 'alexa', acoes: { reiniciar: 'button.x', desligar: 'switch.forno', ligar: 'button.a b' } }, { id: 'y', tipo: 'tomada', acoes: { reiniciar: 'button.y' } }, { id: 'z', tipo: 'router', acoes: {}, infoHA: { a: 'sensor.z', b: 'lock.porta' } }, { tipo: 'lampada', entidade: 'light.a' }] }, [x, y, z] = N.aparelhos;
  assert.equal(botaoDe(N, x, 'reiniciar'), 'button.x'); for (const [a, q] of [[x, 'desligar'], [x, 'ligar'], [x, 'constructor'], [y, 'reiniciar'], [z, 'reiniciar'], [{ ...x }, 'reiniciar'], [null, 'reiniciar']]) assert.equal(botaoDe(N, a, q), null, q);
  assert.deepEqual(aVer(N).sort(), ['button.x', 'light.a', 'sensor.z']);
});
test('carregar num botão manda só button.press, e só com ligação', async () => {
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }; const N = { aparelhos: [{ id: 'x', tipo: 'alexa', acoes: { reiniciar: 'button.x' } }] }, x = N.aparelhos[0], h = new HA({ muda() {}, avisa() {} }), foi = []; h.diz = async (m) => { foi.push(m); };
  await assert.rejects(h.carrega(N, x, 'reiniciar')); h.fase = 'ligado'; await assert.rejects(h.carrega(N, x, 'reiniciar')); h.lista = aVer(N); await assert.rejects(h.carrega(N, x, 'desligar')); assert.equal(foi.length, 0); await h.carrega(N, x, 'reiniciar');
  assert.deepEqual(foi, [{ type: 'call_service', domain: 'button', service: 'press', target: { entity_id: 'button.x' } }]);
});
