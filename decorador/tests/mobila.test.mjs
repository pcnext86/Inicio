// Testes da exportação para o Mobila (.mobila.json)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Motor } from '../src/motor.js';
import { CATALOGO } from '../src/catalogo.js';
import { criarProjetoMobila, dividir, modulosDaPeca, nomeFicheiroMobila } from '../src/mobila.js';

const CAMPOS = ['id', 'name', 'type', 'W', 'H', 'D', 'elev', 'plinth', 'nDiv', 'nFixed', 'nAdj', 'doors', 'hinge', 'nDrawers',
  'handlePos', 'matCarc', 'matFront', 'matBack', 'matDrawer', 'backMode', 'plinthSetback'];

test('dividir soma o total e respeita o máximo', () => {
  for (const [t, m] of [[3200, 1000], [950, 800], [800, 800], [2401, 600]]) {
    const p = dividir(t, m);
    assert.equal(p.reduce((a, b) => a + b, 0), t);
    assert.ok(p.every((w) => w <= m));
  }
});

test('projeto tem a estrutura do Mobila 0.10.0', () => {
  const div = { nome: 'Quarto', tipo: 'quarto_casal', largura: 3.5, comprimento: 4, altura: 2.6,
    aberturas: [{ tipo: 'porta', parede: 2, posicao: 0.2, largura: 0.8 }] };
  const r = new Motor(CATALOGO).projetar(div);
  const p = criarProjetoMobila(div, r);
  assert.ok(Array.isArray(p.modules) && p.modules.length > 0);
  assert.ok(p.materials.some((m) => m.id === 'm18') && p.materials.some((m) => m.id === 'h3'));
  const ids = new Set(p.materials.map((m) => m.id));
  const vistos = new Set();
  for (const m of p.modules) {
    for (const c of CAMPOS) assert.ok(c in m, `${m.name}: falta ${c}`);
    assert.ok(['armario', 'gaveteiro', 'estante', 'mesa'].includes(m.type));
    assert.ok(m.W >= 150 && m.H >= 150 && m.D >= 100, `${m.name}: medidas mínimas do Mobila`);
    for (const k of ['matCarc', 'matFront', 'matBack', 'matDrawer']) assert.ok(ids.has(m[k]), `${m.name}: material ${m[k]}`);
    if (m.stackOn) assert.ok(vistos.has(m.stackOn), 'stackOn aponta para um módulo anterior');
    vistos.add(m.id);
  }
  assert.equal(nomeFicheiroMobila(div), 'Quarto.mobila.json');
});

test('roupeiro até ao teto leva maleiro e a largura total bate certo', () => {
  const mods = modulosDaPeca({ id: 'roupeiro', nome: 'Roupeiro', largura: 3.2, altura: 2.58, profundidade: 0.6, materiais: {} });
  const corpos = mods.filter((m) => !m.stackOn), maleiros = mods.filter((m) => m.stackOn);
  assert.equal(corpos.reduce((s, m) => s + m.W, 0), 3200);
  assert.equal(maleiros.length, corpos.length);
  assert.ok(maleiros.every((m) => m.H + 2200 === 2580));
});
