import test from 'node:test';
import assert from 'node:assert/strict';
import { projeto, guardar, definirConfig, apagar } from '../src/casa.js';
import { calcular, construir, percorrer, caudalAgua, caudalEsgoto, velocidade, capacidadeEsgoto } from '../src/rede.js';
import { listaMaterial, itensOrcamento, pedidosTomadas } from '../src/material.js';
import { colocar, aparelhosSugeridos } from '../src/sugestoes.js';
import { casa } from './apoio.mjs';

const calc = (doc) => calcular(doc, projeto(doc));
const perto = (a, b, e) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

test('hidráulica de base', () => {
  assert.equal(caudalAgua([0.1]), 0.1);
  perto(caudalAgua([0.2, 0.2, 0.2, 0.15, 0.25]), 0.5469, 1e-9);
  perto(caudalAgua([0.1, 0.1]), 0.2, 1e-9); // nunca acima da soma
  perto(velocidade(0.2, 16), 0.995, 0.001);
  assert.ok(caudalEsgoto([90, 30, 30]) >= 90 && caudalEsgoto([90, 30, 30]) <= 150);
  perto(capacidadeEsgoto(103.6, 2, false) / capacidadeEsgoto(103.6, 2, true), 2, 1e-9);
});

test('a árvore liga todos os pontos, só com ângulos retos', () => {
  const piso = {};
  const ts = [[1000, 0], [1000, 500], [3000, 700], [-200, 900], [1000, 0]].map(([x, y], i) => ({ id: 't' + i, p: [x, y, 500], plano: 0, piso, caudais: [1] }));
  const nos = construir({ id: 'r', p: [0, 0, 300], plano: 0, piso }, ts);
  assert.equal(nos.filter((n) => n.terminal).length, 5);
  nos.forEach((n, i) => {
    if (n.pai == null) return;
    const q = nos[n.pai].p;
    assert.ok([0, 1, 2].filter((k) => Math.abs(n.p[k] - q[k]) >= 1).length <= 1, 'ortogonal');
    let k = i, voltas = 0; while (nos[k].pai != null && voltas++ < 100) k = nos[k].pai;
    assert.equal(k, 0, 'chega à raiz');
  });
});

for (const dois of [false, true]) for (const sistema of ['coletores', 'tradicional']) test(`rede completa: ${sistema}, ${dois ? 'dois pisos' : 'um piso'}`, () => {
  const { doc } = casa({ sistema, dois });
  const c = calc(doc);
  assert.deepEqual(c.avisos.filter((a) => a.nivel === 'erro'), []);
  assert.deepEqual(c.semDestino, []);
  for (const id of ['ll', 'lv', 'dc']) for (const r of ['af', 'aq', 'esgoto']) assert.ok(c.diametros[`${id}:${r}`] > 0, id + r);
  assert.ok(c.diametros['wc:esgoto'] >= 90);
  assert.equal(c.diametros['tq1:esgoto'], 110);
  assert.equal(c.grupos.some((g) => g.tipo === 'coletor'), sistema === 'coletores');
  for (const g of c.grupos) percorrer(g.trocos, (t, pai) => {
    if (!pai) return;
    assert.ok(pai.D >= t.D, `${g.rede}: o diâmetro não diminui em direção ${g.rede === 'esgoto' ? 'à saída' : 'à origem'}`);
    assert.ok(pai.Q >= t.Q - 1e-9);
  });
  // conservação de caudais na entrada: água fria mais água quente
  const p = c.grupos.find((g) => g.rede === 'af' && g.tipo === 'principal');
  const total = p.trocos.flatMap((t) => t.caudais).reduce((a, b) => a + b, 0);
  perto(total, (0.2 + 0.15 + 0.1 + 0.1 + 0.15) + (0.2 + 0.1 + 0.15), 1e-9);
  // a pressão no piso de cima desce com a altura
  assert.ok(c.pressao['dc:af'] < 300 - (dois ? 3 : 0) * 9.81);
  if (dois) assert.ok(c.quedas[0].L > 6);
});

test('avisos: sem entrada, sem saída de esgoto, pressão baixa e tubo de queda sem ventilação', () => {
  const { doc, alt } = casa();
  definirConfig(doc, alt, 'pressao', 40);
  guardar(doc, alt, 'equipamentos', { ...projeto(doc).equipamentos.find((e) => e.id === 'tq1'), ventilado: false });
  const t = () => calc(doc).avisos.map((a) => a.texto).join('\n');
  assert.match(t(), /mínimo de 50 kPa/);
  assert.match(t(), /acima da cobertura/);
  for (const id of ['entrada', 'tq1', 'caixa-visita']) apagar(doc, alt, 'equipamentos', id);
  assert.match(t(), /entrada de água/);
  assert.match(t(), /Sem saída de esgoto/);
});

test('aparelho cuja divisão desapareceu fica por colocar, sem rebentar', () => {
  const { doc } = casa();
  doc.divisoes = doc.divisoes.filter((d) => d.id !== 'cozinha');
  assert.ok(calc(doc).porColocar.length >= 5);
});

test('caixa de pavimento recebe lavatório e duche, e a sanita vai direta', () => {
  const { doc, alt } = casa({ dois: true });
  guardar(doc, alt, 'equipamentos', { id: 'cp', tipo: 'caixa_pavimento', nome: 'CP', divisao: 'wc1', pos: { x: 1500, y: 2500, z: 0 } });
  const g = calc(doc).grupos.find((x) => x.raiz.id === 'cp');
  assert.deepEqual(g.trocos.flatMap((t) => t.terminais.map((x) => x.id)).sort(), ['dc', 'lv']);
  assert.ok(calc(doc).diametros['cp:esgoto'] >= 75);
});

test('material: sem preços inventados, com total e IVA quando o utilizador os escreve', () => {
  const { doc } = casa();
  const c = calc(doc), p = projeto(doc);
  const m = listaMaterial(doc, p, c);
  assert.equal(m.total, 0);
  assert.equal(m.semPreco, m.linhas.length);
  assert.ok(itensOrcamento(m).every((i) => i.precoUnit === null && i.quantidade > 0));
  const l = m.linhas.find((x) => x.codigo.startsWith('multicamada-16'));
  const m2 = listaMaterial(doc, p, c, { [l.codigo]: 2 });
  perto(m2.total, l.quantidade * 2, 0.006);
  perto(m2.comIva, m2.total * 1.23, 0.011);
  // o comprimento de tubo bate certo com as redes, mais 10 % de folga
  let L = 0; for (const g of c.grupos) if (g.rede !== 'esgoto') percorrer(g.trocos, (t) => { L += t.L; });
  perto(m.linhas.filter((x) => /^multicamada-\d+$/.test(x.codigo)).reduce((s, x) => s + x.quantidade, 0), L * 1.1, 0.4);
});

test('pedidos de tomada só para o que tem eletricidade', () => {
  const { doc } = casa();
  assert.deepEqual(pedidosTomadas(doc, projeto(doc)).map((p) => p.chave), ['tomada-ml']);
});

test('sugestões por nome da divisão, sem sobrepor portas nem aparelhos', () => {
  const { doc } = casa();
  const d = doc.divisoes.find((x) => x.id === 'cozinha');
  assert.deepEqual(aparelhosSugeridos({ nome: 'WC de serviço' }), ['lavatorio', 'sanita']);
  assert.deepEqual(aparelhosSugeridos({ nome: 'Quarto' }), []);
  assert.deepEqual(aparelhosSugeridos({ nome: 'Casa de banho' }), ['lavatorio', 'sanita', 'duche']);
  const l = colocar(doc, d, ['lavatorio', 'sanita', 'duche', 'maq_roupa']);
  assert.equal(l.length, 4);
  for (const w of l.filter((x) => x.parede === 'cozinha/p4')) assert.ok(w.distancia + 300 <= 2420 || w.distancia - 300 >= 3320);
});
