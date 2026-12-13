import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analisar, novasAlteracoes, atribuirCircuito, guardarMeu } from '../src/casa.js';
import { verificar, listaMaterial, propostaAtribuicao, circuitosEmFalta, potencia230, numTomadas } from '../src/regras.js';

const ler = () => analisar(readFileSync(new URL('../exemplos/exemplo-casa.json', import.meta.url), 'utf8')).doc;

test('cargas: fontes de 24 V contam pela potência da fonte; torre conta tomadas', () => {
  const d = ler();
  const v = verificar(d);
  const c = v.circuitos[0];
  assert.equal(c.carga, 40); // duas fontes de 20 W
  assert.equal(c.tomadas, 2);
  assert.equal(c.capacidade, 16 * 230);
  assert.equal(c.avisos.filter((a) => a.nivel === 'erro').length, 0);
  const f = v.fontes.find((x) => x.fonte.id === 'pt-mov-mobila-k3f9a-M2-fonte');
  assert.equal(f.consumo, 6);
  assert.equal(potencia230(d.eletrico.pontos.find((p) => p.tipo === 'fita_led')), 0);
  assert.equal(numTomadas(d.eletrico.pontos[1]), 2);
});

test('aponta interruptor sem circuito e quadro sem posição não estraga a lista', () => {
  const d = ler();
  const v = verificar(d);
  assert.ok(v.gerais.some((a) => a.texto.startsWith('Interruptor')));
  const m = listaMaterial(d, v);
  assert.ok(m.linhas.some((l) => l.artigo === 'Disjuntor 1P+N 16 A'));
  assert.ok(m.estimado);
  assert.ok(m.total > 0);
});

test('disjuntor demasiado grande para a secção é erro', () => {
  const d = ler();
  d.eletrico.circuitos[0].disjuntor = 32;
  const v = verificar(d);
  assert.ok(v.circuitos[0].avisos.some((a) => a.nivel === 'erro' && a.texto.includes('2,5')));
});

test('fonte sobrecarregada é erro', () => {
  const d = ler();
  d.eletrico.pontos.find((p) => p.id === 'pt-mov-mobila-k3f9a-M1-3').potencia = 30;
  const v = verificar(d);
  assert.ok(v.fontes.some((f) => f.avisos.some((a) => a.nivel === 'erro')));
});

test('sugere circuitos em falta e atribui pela divisão', () => {
  const d = ler();
  const alt = novasAlteracoes();
  const falta = circuitosEmFalta(d);
  assert.ok(falta.some((f) => f.tipo === 'iluminacao' && f.divisao === 'escritorio'));
  guardarMeu(d, alt, 'circuitos', { id: 'cir-eletricidade-iluminacao-escritorio', nome: 'Iluminação escritório', tipo: 'iluminacao', quadro: 'qd-eletricidade-geral', disjuntor: 10, seccao: 1.5, diferencial: '30mA' });
  const prop = propostaAtribuicao(d);
  assert.ok(prop.some((x) => x.ponto === 'pt-eletricidade-int1' && x.circuito === 'cir-eletricidade-iluminacao-escritorio'));
  // os spots de 24 V da estante seguem a fonte deles
  assert.ok(prop.some((x) => x.ponto === 'pt-mov-mobila-k3f9a-M2-1' && x.circuito === 'cir-eletricidade-tomadas-escritorio'));
  for (const x of prop) atribuirCircuito(d, alt, x.ponto, x.circuito);
  assert.equal(verificar(d).gerais.filter((a) => a.texto.includes('ainda não tem circuito')).length, 0);
});

test('com o quadro na planta o cabo é medido', () => {
  const d = ler();
  Object.assign(d.eletrico.quadros[0], { divisao: 'escritorio', parede: 'escritorio/p4', pos: { x: 0, y: 2500, z: 1500 } });
  const m = listaMaterial(d);
  assert.equal(m.estimado, false);
  assert.ok(m.linhas.find((l) => l.artigo.startsWith('Fio H07V-U 2,5')).qtd > 0);
});
