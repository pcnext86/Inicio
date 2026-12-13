import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { converterCasa3D, aplicarImportacao } from '../src/casa3d.js';
import { analisar, novasAlteracoes, casaVazia, divisaoDe } from '../src/casa.js';

const EXEMPLO = readFileSync(new URL('../exemplos/exemplo-casa.json', import.meta.url), 'utf8');

// Forma provável da Casa 3D: divisões retangulares em metros, aberturas por parede.
const RESPOSTA = {
  planta: {
    divisoes: [
      { id: 'escritorio', nome: 'Escritório', x: 10, y: 2, largura: 3.5, comprimento: 3.0,
        janelas: [{ id: 'jn_esc', parede: 'N', distancia: 2.2, largura: 1.0, altura: 1.2, peitoril: 0.9 }] },
      { id: 'cozinha', nome: 'Cozinha', x: 15.58, y: 4.93, largura: 3.24, comprimento: 3.49 },
      { id: 'sala', nome: 'Sala', x: 10, y: 5.2, largura: 5, comprimento: 4, pe_direito: 2.7, piso: 'Rés-do-chão' },
    ],
    portas: [{ id: 'pt_cozinha', divisao: 'cozinha', parede: 'O', distancia: 2.42, largura: 0.9, altura: 2.05 }],
  },
};

test('converte para o formato do casa.json igual ao exemplo', () => {
  const { divisoes, relatorio } = converterCasa3D(RESPOSTA);
  assert.equal(relatorio.lidas, 3);
  assert.equal(relatorio.aberturas, 2);
  assert.deepEqual(relatorio.ignoradas, []);
  const ex = analisar(EXEMPLO).doc;
  for (const id of ['escritorio', 'cozinha']) {
    const a = divisoes.find((d) => d.id === id), b = divisaoDe(ex, id);
    assert.deepEqual(a.canto, b.canto);
    assert.deepEqual(a.contorno, b.contorno);
    assert.deepEqual(a.origem, b.origem);
    assert.deepEqual(a.paredes.map((p) => p.aberturas), b.paredes.map((p) => p.aberturas));
  }
  assert.equal(divisoes[2].peDireito, 2700);
});

test('aceita lista de pontos e aberturas pela posição', () => {
  const r = converterCasa3D({ planta: { rooms: [{ id: 'l', name: 'Sala em L', points: [[0, 0], [6, 0], [6, 3], [3, 3], [3, 5], [0, 5]] }],
    doors: [{ id: 'd1', x: 1.5, y: 5, width: 0.8 }] } });
  const d = r.divisoes[0];
  assert.equal(d.paredes.length, 6);
  const p = d.paredes.find((q) => q.aberturas.length);
  assert.equal(p.id, 'l/p5'); // parede de baixo (de [3,5] para [0,5])
  assert.equal(p.aberturas[0].x, 1100);
  assert.equal(p.aberturas[0].tipo, 'porta');
});

test('diz o que não percebeu', () => {
  const r = converterCasa3D({ planta: { divisoes: [{ id: 'x', nome: 'Sem medidas' }] } });
  assert.equal(r.divisoes.length, 0);
  assert.match(r.relatorio.ignoradas[0], /Sem medidas/);
  assert.match(converterCasa3D({ outra: 1 }).relatorio.ignoradas[0], /Não encontrei/);
});

test('não substitui divisões já existentes', () => {
  const doc = analisar(EXEMPLO).doc, alt = novasAlteracoes();
  doc.divisoes[0].nome = 'Escritório mudado';
  const { divisoes } = converterCasa3D(RESPOSTA);
  const r = aplicarImportacao(doc, alt, divisoes);
  assert.deepEqual(r.novas, ['sala']);
  assert.deepEqual(r.existentes, ['escritorio', 'cozinha']);
  assert.equal(divisaoDe(doc, 'escritorio').nome, 'Escritório mudado');
  const vazio = casaVazia();
  assert.equal(aplicarImportacao(vazio, novasAlteracoes(), divisoes).novas.length, 3);
});
