// Testes do motor de disposição: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Motor, validarDivisao } from '../src/motor.js';
import { CATALOGO } from '../src/catalogo.js';

const motor = new Motor(CATALOGO);
const ids = (r) => r.colocadas.map((c) => c.id);

function pegada(c) {
  const r = ((Math.round(c.rot) % 180) + 180) % 180;
  const sx = r === 0 ? c.largura : c.profundidade, sz = r === 0 ? c.profundidade : c.largura;
  return { x0: c.x - sx / 2, x1: c.x + sx / 2, z0: c.z - sz / 2, z1: c.z + sz / 2 };
}
function semSobreposicoes(r) {
  const p = r.colocadas.map(pegada);
  for (let i = 0; i < p.length; i++)
    for (let j = i + 1; j < p.length; j++) {
      const a = p[i], b = p[j], e = 0.01;
      if (a.x0 + e < b.x1 && b.x0 + e < a.x1 && a.z0 + e < b.z1 && b.z0 + e < a.z1) return `${r.colocadas[i].nome} / ${r.colocadas[j].nome}`;
    }
  return null;
}
function dentro(r, W, L) {
  return r.colocadas.every((c) => { const p = pegada(c); return p.x0 > -0.01 && p.z0 > -0.01 && p.x1 < W + 0.01 && p.z1 < L + 0.01; });
}

const QUARTO = { tipo: 'quarto_casal', largura: 3.5, comprimento: 4.0, altura: 2.6,
  aberturas: [{ tipo: 'porta', parede: 2, posicao: 0.2, largura: 0.8, altura: 2.0 },
    { tipo: 'janela', parede: 0, posicao: 1.0, largura: 1.5, altura: 1.2, peitoril: 0.9 }] };

test('quarto de casal', () => {
  const r = motor.projetar(QUARTO);
  assert.ok(ids(r).includes('cama_casal'));
  assert.equal(ids(r).filter((i) => i === 'mesa_cabeceira').length, 2);
  const roup = r.colocadas.find((c) => c.id === 'roupeiro');
  assert.ok(roup && roup.por_medida, 'roupeiro por medida');
  assert.equal(roup.altura, 2.58);
  assert.equal(semSobreposicoes(r), null);
  assert.ok(dentro(r, 3.5, 4));
  assert.notEqual(r.colocadas.find((c) => c.id === 'cama_casal').parede, 0, 'cama não fica debaixo da janela');
});

test('sala: sofá em frente à TV e mesa de centro', () => {
  const r = motor.projetar({ tipo: 'sala', largura: 5, comprimento: 4, altura: 2.7,
    aberturas: [{ tipo: 'porta', parede: 3, posicao: 0.3, largura: 0.9 }, { tipo: 'janela', parede: 1, posicao: 1, largura: 2, peitoril: 0.4 }] });
  const tv = r.colocadas.find((c) => c.id === 'movel_tv'), sofa = r.colocadas.find((c) => c.id === 'sofa');
  assert.ok(tv && sofa);
  assert.equal(sofa.parede, (tv.parede + 2) % 4);
  assert.ok(ids(r).includes('mesa_centro'));
  assert.equal(semSobreposicoes(r), null);
  assert.ok(dentro(r, 5, 4));
});

test('cozinha e casa de banho sem sobreposições', () => {
  const k = motor.projetar({ tipo: 'cozinha', largura: 3, comprimento: 2.6, altura: 2.5, aberturas: [{ tipo: 'porta', parede: 2, posicao: 2, largura: 0.8 }] });
  assert.ok(ids(k).includes('bancada'));
  assert.equal(semSobreposicoes(k), null);
  const b = motor.projetar({ tipo: 'casa_de_banho', largura: 1.8, comprimento: 2.2, altura: 2.4, aberturas: [{ tipo: 'porta', parede: 2, posicao: 0.9, largura: 0.7 }] });
  assert.equal(semSobreposicoes(b), null);
});

test('portas ficam livres', () => {
  const r = motor.projetar(QUARTO);
  // porta na parede Sul, x 0.2..1.0: zona de abertura z 3.2..4.0
  for (const c of r.colocadas) {
    const p = pegada(c);
    const bloqueia = p.x0 < 1.05 && p.x1 > 0.15 && p.z1 > 3.2 + 0.01;
    assert.ok(!bloqueia, `${c.nome} bloqueia a porta`);
  }
});

test('divisão minúscula reporta o que não cabe', () => {
  const r = motor.projetar({ tipo: 'quarto_casal', largura: 1.2, comprimento: 1.2, altura: 2.5, aberturas: [] });
  assert.ok(!ids(r).includes('cama_casal'));
  assert.ok(r.avisos.length > 0);
});

test('validação', () => {
  assert.equal(validarDivisao({ largura: 0.5, comprimento: 3, altura: 2.5 }).length, 1);
  assert.equal(validarDivisao({ largura: 3, comprimento: 3, altura: 2.5, aberturas: [{ tipo: 'porta', parede: 0, posicao: 2.5, largura: 0.8 }] }).length, 1);
});

test('alternativas são válidas e determinísticas', () => {
  for (let s = 1; s < 15; s++) {
    const r = motor.projetar(QUARTO, s);
    assert.equal(semSobreposicoes(r), null, `semente ${s}`);
    assert.deepEqual(r, motor.projetar(QUARTO, s));
  }
});

test('muitas divisões aleatórias: nunca sobrepõe nem sai da divisão', () => {
  let seed = 42;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 120; i++) {
    const tipos = Object.keys(CATALOGO.tipos_divisao);
    const W = 1.5 + rnd() * 5, L = 1.5 + rnd() * 5;
    const pw = Math.floor(rnd() * 4), comp = pw % 2 === 0 ? W : L;
    const div = { tipo: tipos[i % tipos.length], largura: +W.toFixed(2), comprimento: +L.toFixed(2), altura: 2.6,
      aberturas: [{ tipo: 'porta', parede: pw, posicao: +(rnd() * (comp - 0.8)).toFixed(2), largura: 0.8 }] };
    div.pecas = CATALOGO.tipos_divisao[div.tipo].pecas;
    const r = motor.projetar(div, i % 3);
    assert.equal(semSobreposicoes(r), null, JSON.stringify(div));
    assert.ok(dentro(r, div.largura, div.comprimento), JSON.stringify(div));
  }
});
