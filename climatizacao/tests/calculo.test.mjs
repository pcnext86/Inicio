import test from 'node:test';
import assert from 'node:assert/strict';
import { irradiancia, carga } from '../src/cargas.js';
import { exteriores, azimute, paredes, dentro, centro } from '../src/geometria.js';
import { recalcular, parametros, efetiva } from '../src/projeto.js';
import { orcamento, csv, listaMaterial } from '../src/material.js';
import { tuboAgua, conduta, adivinharUso } from '../src/equipamentos.js';
import { filtrar, sugerir } from '../src/ha.js';

const div = (id, x, y, l, a, o = {}) => ({ id, nome: o.nome || id, piso: o.piso || 'Rés-do-chão', peDireito: 2500, canto: { x, y }, contorno: [[0, 0], [l, 0], [l, a], [0, a]], paredes: [1, 2, 3, 4].map((n) => ({ id: `${id}/p${n}`, aberturas: (o.ab || {})[n] || [] })), origem: { app: 'planta' }, ...o.extra });
const casa = (...divisoes) => ({ formato: 'casa', versao: 1, divisoes, moveis: [], eletrico: { pontos: [] }, extensoes: {} });
const jan = (l = 2000) => [{ id: 'j', tipo: 'janela', x: 500, largura: l, altura: 1200, peitoril: 900 }];
const cargaDe = (doc, d, e = {}) => { const p = parametros(doc); return carga(doc, d, efetiva(doc, d, e, p), p); };

test('perda de calor igual à conta feita à mão', () => {
  const d = div('a', 0, 0, 4000, 4000), doc = casa(d); doc.clima = { parametros: { margem: 0, tExtInverno: 0 } };
  // 40 m² de parede a 0,7 + teto 16·0,6·0,8 + chão 16·0,7·0,45, ΔT 20; ar 0,34·0,6·40·20
  const q = cargaDe(doc, d, { uso: 'sala', tInverno: 20 });
  assert.equal(q.aquecimento, Math.round((40 * 0.7 + 16 * 0.6 * 0.8 + 16 * 0.7 * 0.45) * 20 + 0.34 * 0.6 * 40 * 20));
});

test('sol: nascente de manhã, poente à tarde, simétrico, nada à noite', () => {
  const m = { A: 1085, B: 0.207, C: 0.136, decl: 20.6 };
  assert.equal(irradiancia(m, 0, 180, 39.5), 0);
  assert.ok(irradiancia(m, 8, 90, 39.5) > 600 && irradiancia(m, 8, 270, 39.5) < 150);
  assert.ok(Math.abs(irradiancia(m, 8, 90, 39.5) - irradiancia(m, 16, 270, 39.5)) < 1e-6);
  const h = irradiancia(m, 12, null, 39.5); assert.ok(h > 900 && h < 1100, String(h));
  assert.ok(irradiancia(m, 12, 180, 39.5) > irradiancia(m, 12, 0, 39.5));
});

test('orientação das paredes com o norte rodado', () => {
  const w = paredes(div('a', 0, 0, 4000, 3000));
  assert.deepEqual(w.map((x) => azimute(x, 0)), [0, 90, 180, 270]);
  assert.deepEqual(w.map((x) => azimute(x, 90)), [270, 0, 90, 180]);
  // contorno no sentido contrário: a face exterior continua para fora
  const c = div('b', 0, 0, 4000, 3000); c.contorno.reverse();
  for (const x of paredes(c)) assert.ok(dentro(c.contorno, x.a.x + x.u.x * 1000 + x.n.x * 100, x.a.y + x.u.y * 1000 + x.n.y * 100));
});

test('janela a poente pesa mais do que a norte; estore exterior baixa a carga', () => {
  const q = (n, e) => { const d = div('a', 0, 0, 4000, 4000, { ab: { [n]: jan() } }); return cargaDe(casa(d), d, { uso: 'sala', ...e }).arrefecimento; };
  assert.ok(q(4, { sombra: 'nenhum' }) > q(1, { sombra: 'nenhum' }) * 1.3);
  assert.ok(q(4, { sombra: 'exterior' }) < q(4, { sombra: 'nenhum' }) * 0.75);
});

test('paredes exteriores deduzidas: a partilhada é interior, também só em parte', () => {
  const a = div('a', 0, 0, 4000, 3000), b = div('b', 4200, 0, 3000, 1500), doc = casa(a, b);
  assert.deepEqual(exteriores(doc, a).map((x) => Math.round(x.fracao * 10) / 10), [1, 0.5, 1, 1]);
  assert.deepEqual(exteriores(doc, b).map((x) => x.fracao), [1, 1, 1, 0]);
  b.piso = '1.º andar'; assert.equal(exteriores(doc, a)[1].fracao, 1);
  assert.deepEqual(exteriores(doc, a, ['a/p1']).map((x) => x.fracao), [1, 0, 0, 0]);
});

test('o AC não fica por cima de janelas nem portas e a unidade exterior fica fora de todas as divisões', () => {
  const a = div('sala', 0, 0, 5000, 4000, { ab: { 1: [{ id: 'j', tipo: 'janela', x: 200, largura: 3000, altura: 1500, peitoril: 900 }], 4: [{ id: 'p', tipo: 'porta', x: 100, largura: 900, altura: 2050 }] } }), b = div('quarto', 5200, 0, 3000, 4000), doc = casa(a, b);
  recalcular(doc);
  const i = doc.clima.equipamentos.find((e) => e.id === 'clm-climatizacao-sala-ac1-int');
  if (i.parede === 'sala/p1') assert.ok(i.distancia >= 3200);
  for (const u of doc.clima.equipamentos.filter((e) => e.tipo === 'split_exterior')) {
    const c = doc.divisoes.find((d) => d.id === u.divisao).canto, x = c.x + u.pos.x, y = c.y + u.pos.y;
    for (const d of doc.divisoes) assert.ok(!dentro(d.contorno, x - d.canto.x, y - d.canto.y), u.id);
  }
});

test('os equipamentos chegam para a carga, em casas pequenas e grandes', () => {
  for (const [l, p] of [[2500, 2500], [6000, 5000], [12000, 9000]]) for (const sistema of ['split', 'radiador_agua', 'radiador_eletrico']) {
    const d = div('sala', 0, 0, l, p, { ab: { 3: jan() } }), doc = casa(d); doc.clima = { parametros: { sistema } };
    const r = recalcular(doc), q = r.detalhes.get('sala'), es = doc.clima.equipamentos;
    if (r.avisos.some((a) => a.nivel === 'erro')) continue;
    const soma = (t, k) => es.filter((e) => e.tipo === t).reduce((s, e) => s + e.potenciaTermica[k], 0);
    if (sistema === 'split') { assert.ok(soma('split_interior', 'arrefecimento') >= q.arrefecimento); assert.ok(soma('split_interior', 'aquecimento') * 0.8 >= q.aquecimento); }
    else assert.ok(soma(sistema === 'radiador_agua' ? 'radiador' : 'radiador_eletrico', 'aquecimento') >= q.aquecimento);
  }
});

test('dois pisos: teto e chão deduzidos, coletor por piso, sem percurso entre pisos', () => {
  const a = div('sala', 0, 0, 5000, 4000), b = div('quarto', 9000, 0, 5000, 4000, { piso: '1.º andar' }), doc = casa(a, b);
  doc.extensoes.planta = { pisos: { '1.º andar': { ordem: 1, cota: 2800, desvio: { x: -9000, y: 0 } } } }; doc.clima = { parametros: { sistema: 'piso_radiante' } };
  const r = recalcular(doc);
  assert.deepEqual([r.detalhes.get('sala').cfg.teto, r.detalhes.get('sala').cfg.chao, r.detalhes.get('quarto').cfg.teto, r.detalhes.get('quarto').cfg.chao], ['habitado', 'terreno', 'desvao', 'habitado']);
  assert.equal(doc.clima.equipamentos.filter((e) => e.tipo === 'coletor').length, 2);
  const t = doc.clima.tubagens.find((x) => x.id.startsWith('tb-climatizacao-gerador-coletor-1-o-andar') && x.tipo === 'agua_ida') || doc.clima.tubagens.find((x) => x.id.includes('gerador') && x.percurso === null);
  assert.equal(t.percurso, null); assert.ok(t.comprimento < 25, String(t.comprimento));
});

test('ids únicos em toda a casa', () => {
  const doc = casa(div('sala', 0, 0, 9000, 8000), div('wc', 9200, 0, 2000, 2000), div('cozinha', 9200, 2200, 3000, 3000));
  doc.clima = { parametros: { sistema: 'split_radiador' }, divisoes: [{ divisao: 'sala', ventilacao: 'vmc' }, { divisao: 'wc', ventilacao: 'vmc' }] };
  recalcular(doc);
  for (const l of [doc.clima.equipamentos, doc.clima.tubagens, doc.eletrico.pontos]) assert.equal(new Set(l.map((x) => x.id)).size, l.length);
  assert.ok(doc.clima.equipamentos.some((e) => e.tipo === 'toalheiro'));
});

test('diâmetros, usos e centro de divisões em L', () => {
  assert.equal(tuboAgua(1500, 10), 16); assert.ok(tuboAgua(12000, 5) >= 32); assert.equal(conduta(45), 80); assert.equal(conduta(95), 125);
  assert.equal(adivinharUso({ id: 'wc_suite', nome: 'Casa de banho' }), 'wc'); assert.equal(adivinharUso({ id: 'x', nome: 'Quarto Principal' }), 'quarto');
  const L = { id: 'l', contorno: [[0, 0], [5000, 0], [5000, 1000], [1000, 1000], [1000, 5000], [0, 5000]], paredes: [] }, c = centro(L); assert.ok(dentro(L.contorno, c.x, c.y));
});

test('orçamento: total com IVA, linhas sem preço contadas, CSV sem fórmulas', () => {
  const doc = casa(div('sala', 0, 0, 4000, 4000)); recalcular(doc);
  assert.equal(orcamento(doc).total, 0); assert.equal(orcamento(doc).semPreco, orcamento(doc).linhas.length);
  const l = listaMaterial(doc)[0]; doc.extensoes.climatizacao = { precos: { [l.codigo]: 100 } };
  assert.equal(Math.round(orcamento(doc).total), Math.round(l.quantidade * 123));
  assert.ok(csv(doc).split('\r\n').every((x) => !/(^|;)"?[=@]/.test(x)));
});

test('Home Assistant: filtra sensores, converte °F e só associa quando não há dúvida', () => {
  const s = filtrar([
    { entity_id: 'sensor.sala_temp', state: '68', attributes: { device_class: 'temperature', unit_of_measurement: '°F', friendly_name: 'Sala temperatura' } },
    { entity_id: 'sensor.sala_hum', state: 'unavailable', attributes: { device_class: 'humidity', friendly_name: 'Sala humidade' } },
    { entity_id: 'light.sala', state: 'on', attributes: {} },
  ]);
  assert.equal(s.length, 2); assert.equal(s.find((x) => x.tipo === 'temperatura').valor, 20); assert.equal(s.find((x) => x.tipo === 'humidade').valor, null);
  assert.equal(sugerir({ id: 's', nome: 'Sala' }, 'temperatura', s), 'sensor.sala_temp'); assert.equal(sugerir({ id: 'q', nome: 'Quarto' }, 'temperatura', s), null);
  assert.equal(sugerir({ id: 's', nome: 'Sala' }, 'temperatura', [...s, { ...s.find((x) => x.tipo === 'temperatura'), id: 'sensor.sala_temp2' }]), null);
});
