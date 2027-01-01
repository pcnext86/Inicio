import test from 'node:test'; import assert from 'node:assert/strict'; import * as s from '../src/sim.js';
const casa = () => ({ pisos: [{ id: 'r', cota: 0, dx: 0, dy: 0 }], rua: { T: 10, H: 80, nuvens: 1, amplitude: 0 }, regras: [],
  divisoes: [{ id: 'a', piso: 'r', x: 0, y: 0, w: 4, h: 4, pd: 2.6, T: 15, H: 70 }, { id: 'b', piso: 'r', x: 4.1, y: 0, w: 3, h: 4, pd: 2.6, T: 15, H: 70 }],
  aberturas: [{ id: 'p', tipo: 'porta', piso: 'r', x: 4.05, y: 2, o: 'V', larg: 0.8, alt: 2, aberta: false }, { id: 'j', tipo: 'janela', piso: 'r', x: 0, y: 2, o: 'V', larg: 1.2, alt: 1.2, aberta: false }],
  aparelhos: [{ id: 'aq', tipo: 'aquecedor', div: 'a', piso: 'r', x: 1, y: 1, w: 1500, alvo: 21, on: true }, { id: 'l', tipo: 'lampada', div: 'a', piso: 'r', x: 2, y: 2, w: 10, on: true, rgb: true }, { id: 'i', tipo: 'interruptor', div: 'a', piso: 'r', canais: [{ on: true, liga: ['l'] }] }] });
test('aquecer 2 h: sobe, respeita o termóstato, a porta aberta leva calor à vizinha', () => {
  const M = casa(), S = s.estadoInicial(M); s.passo(M, S, 7200); const a1 = S.div.a.T, b1 = S.div.b.T;
  assert.ok(a1 > 17 && a1 < 21.6, a1); assert.ok(b1 < 15.5, b1);
  const N = casa(); N.aberturas[0].aberta = true; const R = s.estadoInicial(N); s.passo(N, R, 7200);
  assert.ok(R.div.b.T > b1 + 0.5 && R.div.a.T < a1, `${R.div.a.T} ${R.div.b.T}`);
  assert.ok(S.wh > 1500 && S.wh <= 3030, S.wh);
});
test('janela aberta arrefece e seca; o passo grande dá o mesmo que o pequeno', () => {
  const M = casa(); M.aparelhos[0].on = false; const S = s.estadoInicial(M); M.aberturas[1].aberta = true; s.passo(M, S, 1800); assert.ok(S.div.a.T < 14, S.div.a.T);
  const A = casa(), B = casa(), x = s.estadoInicial(A), y = s.estadoInicial(B); s.passo(A, x, 3600); for (let i = 0; i < 180; i++) s.passo(B, y, 20);
  assert.ok(Math.abs(x.div.a.T - y.div.a.T) < 1e-6);
});
test('sem corrente no interruptor a lâmpada apaga', () => { const M = casa(); assert.ok(s.acesa(M, M.aparelhos[1])); M.aparelhos[2].canais[0].on = false; assert.ok(!s.acesa(M, M.aparelhos[1])); });
test('sol: inverno baixo a sul ao meio-dia, noite às 20 h', () => { const v = s.sol(1, 12.6); assert.ok(v.alt > 0.4 && v.alt < 0.55); assert.ok(Math.abs(v.az - Math.PI) < 0.05); assert.ok(s.sol(1, 20).alt < 0); assert.ok(s.sol(1, 9).az < Math.PI); });
test('Wi-Fi e som perdem com a parede', () => { const M = casa(); M.aparelhos.push({ tipo: 'ap', piso: 'r', x: 1, y: 2 }, { tipo: 'alexa', piso: 'r', x: 1, y: 2, on: true, volume: 50 }); assert.ok(s.wifi(M, 'r', 3, 2).dbm > s.wifi(M, 'r', 5, 2).dbm + 8); const f = s.som(M, 'r', 5, 2); M.aberturas[0].aberta = true; assert.ok(s.som(M, 'r', 5, 2) > f + 10); });
test('regra: só dispara quando muda, e espera o tempo pedido', () => {
  const M = casa(), S = s.estadoInicial(M), m = {}; S.abs = 0; M.aparelhos[1].on = false; M.regras = [{ id: 1, ativa: true, quando: { tipo: 'aberta', alvo: 'p' }, espera: 1, faz: [{ alvo: 'l', acao: 'ligar' }] }];
  s.regras(M, S, m); M.aberturas[0].aberta = true; assert.equal(s.regras(M, S, m).length, 0); S.abs = 60; assert.equal(s.regras(M, S, m).length, 1); assert.ok(M.aparelhos[1].on); assert.equal(s.regras(M, S, m).length, 0);
});
test('humidade: desumidificador baixa-a; orvalho certo', () => { const M = casa(); M.aparelhos = [{ id: 'd', tipo: 'desumidificador', div: 'a', on: true, alvo: 40, w: 250 }]; const S = s.estadoInicial(M), h0 = s.hr(S.div.a.T, S.div.a.v); s.passo(M, S, 7200); assert.ok(s.hr(S.div.a.T, S.div.a.v) < h0 - 4); assert.ok(Math.abs(s.orvalho(20, 50) - 9.3) < 0.2); });
test('porta com vidro: deixa entrar sol, a de madeira não', () => { const c = (vidro) => { const M = casa(); M.aparelhos = []; M.rua.nuvens = 0; M.norte = -90; M.aberturas[1] = { id: 'pv', tipo: 'porta', piso: 'r', x: 0, y: 2, o: 'V', larg: 1.4, alt: 2.1, aberta: false, ...(vidro ? { vidro: 0.05 } : {}) }; const S = s.estadoInicial(M); S.dia = 1; S.min = 720; s.passo(M, S, 7200); return S.div.a.T; }; assert.ok(c(true) > c(false) + 0.3, `${c(true)} ${c(false)}`); });
test('uma divisão minúscula com passagens largas não rebenta a conta', () => {
  const d = (id, x, w, h, T) => ({ id, nome: id, piso: 'P', x, y: 0, w, h, pd: 2.6, T, H: 70, perdas: 1, renova: 0.5 }), v = (id, x) => ({ id, tipo: 'vao', piso: 'P', x, y: 0.4, o: 'V', larg: 0.7, alt: 2.4 });
  const M = { lat: 39.5, dia: 1, rua: { T: 8, H: 90, nuvens: 0.9, amplitude: 3, vento: 1 }, pisos: [{ id: 'P', cota: 0, dx: 0, dy: 0 }], divisoes: [d('a', 0, 4, 4, 12), d('n', 4, 0.6, 0.8, 16), d('c', 4.6, 4, 4, 22)], aberturas: [v('v1', 4), v('v2', 4.6)], moveis: [], aparelhos: [{ id: 'q', tipo: 'aquecedor', div: 'n', x: 4.3, y: 0.1, w: 1000, alvo: 40, on: true }], regras: [] };
  const S = s.estadoInicial(M); for (let i = 0; i < 240; i++) { s.passo(M, S, 360); for (const k of Object.values(S.div)) assert.ok(k.T > 0 && k.T < 60 && k.v > 0, JSON.stringify(k)); }
});
