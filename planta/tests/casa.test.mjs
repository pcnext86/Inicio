import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  analisar, novasAlteracoes, novaDivisao, guardarDivisao, apagarDivisao, prepararGravacao, serializar,
  divisaoDe, inserirVertice, apagarVertice, definirContorno, novoIdAbertura, pisos, guardarPisos, renomearPiso, idsUsados,
} from '../src/casa.js';
import { contornoGlobal, pecasParedes, verificarDivisao, contornoExterior, area } from '../src/geometria.js';

const EXEMPLO = readFileSync(new URL('../exemplos/exemplo-casa.json', import.meta.url), 'utf8');
const abrir = () => analisar(EXEMPLO).doc;
const opc = { agora: new Date('2026-12-13T16:00:00Z'), versaoApp: '0.1.0' };

test('lê o exemplo e grava sem mudar nada além de revisao/atualizado', () => {
  const doc = abrir();
  const r = prepararGravacao(EXEMPLO, doc, novasAlteracoes(), opc);
  const antes = JSON.parse(EXEMPLO), depois = JSON.parse(r.texto);
  assert.equal(depois.revisao, antes.revisao + 1);
  assert.equal(depois.atualizadoPor, 'Planta 0.1.0');
  delete antes.revisao; delete antes.atualizado; delete antes.atualizadoPor;
  delete depois.revisao; delete depois.atualizado; delete depois.atualizadoPor;
  assert.deepEqual(depois, antes);
});

test('versão mais nova abre só para leitura e recusa gravar por cima', () => {
  const t = EXEMPLO.replace('"versao": 1', '"versao": 2');
  const a = analisar(t);
  assert.equal(a.soLeitura, true);
  assert.throws(() => prepararGravacao(t, a.doc, novasAlteracoes(), opc));
});

test('nova divisão: sentido horário, canto, paredes p1..pn', () => {
  const doc = abrir(), alt = novasAlteracoes();
  // contorno dado em sentido anti-horário: tem de ficar horário
  const d = novaDivisao(doc, alt, { nome: 'Sala de Estar', piso: 'Rés-do-chão', pontos: [[0, 0], [0, 4000], [5000, 4000], [5000, 0]].map(([x, y]) => [x + 2000, y + 8000]) });
  assert.equal(d.id, 'sala_de_estar');
  assert.deepEqual(d.canto, { x: 2000, y: 8000 });
  assert.deepEqual(d.contorno[1], [5000, 0]);
  assert.deepEqual(d.paredes.map((p) => p.id), ['sala_de_estar/p1', 'sala_de_estar/p2', 'sala_de_estar/p3', 'sala_de_estar/p4']);
  assert.equal(area(d.contorno), 20e6);
  assert.ok(alt.divisoes.has('sala_de_estar'));
});

test('fusão: outra app gravou entretanto, nada se perde', () => {
  const mem = abrir(), alt = novasAlteracoes();
  const esc = structuredClone(divisaoDe(mem, 'escritorio'));
  esc.peDireito = 2700;
  guardarDivisao(mem, alt, esc);
  // entretanto a Mobila acrescentou um móvel e a Eletricidade mudou um circuito, no disco
  const disco = JSON.parse(EXEMPLO);
  disco.revisao = 9;
  disco.moveis.push({ id: 'mov-mobila-x-M9', nome: 'Novo', tipo: 'outro', dim: { l: 1, p: 1, a: 1 }, divisao: null, origem: { app: 'mobila' } });
  disco.eletrico.pontos[0].circuito = 'cir-eletricidade-tomadas-escritorio';
  disco.extensoes.mobila.coisa = 1;
  const r = prepararGravacao(serializar(disco), mem, alt, opc);
  assert.equal(r.doc.revisao, 10);
  assert.equal(divisaoDe(r.doc, 'escritorio').peDireito, 2700);
  assert.ok(r.doc.moveis.some((m) => m.id === 'mov-mobila-x-M9'));
  assert.equal(r.doc.eletrico.pontos[0].circuito, 'cir-eletricidade-tomadas-escritorio');
  assert.equal(r.doc.extensoes.mobila.coisa, 1);
  assert.equal(r.doc.extensoes.decorador.estilo, 'nórdico');
  assert.equal(r.doc.moveis.find((m) => m.id === 'mov-mobila-k3f9a-M1').campoDecorador, 'x');
});

test('divisões de outra app não se alteram nem se apagam', () => {
  const mem = abrir();
  mem.divisoes[0].origem = { app: 'mobila' };
  const alt = novasAlteracoes();
  assert.throws(() => guardarDivisao(mem, alt, { ...mem.divisoes[0], nome: 'x' }));
  assert.throws(() => apagarDivisao(mem, alt, 'escritorio'));
});

test('se no disco a divisão passou a ser de outra app, não a substituo', () => {
  const mem = abrir(), alt = novasAlteracoes();
  guardarDivisao(mem, alt, { ...divisaoDe(mem, 'cozinha'), nome: 'Cozinha nova' });
  const disco = JSON.parse(EXEMPLO);
  disco.divisoes[1].origem = { app: 'outra' };
  const r = prepararGravacao(serializar(disco), mem, alt, opc);
  assert.equal(divisaoDe(r.doc, 'cozinha').nome, 'Cozinha');
  assert.equal(r.avisos.length, 1);
});

test('apagar divisão: ids reservados, móveis ficam por colocar', () => {
  const mem = abrir(), alt = novasAlteracoes();
  apagarDivisao(mem, alt, 'escritorio');
  const r = prepararGravacao(EXEMPLO, mem, alt, opc);
  assert.equal(divisaoDe(r.doc, 'escritorio'), null);
  const m = r.doc.moveis.find((x) => x.id === 'mov-mobila-k3f9a-M1');
  assert.equal(m.divisao, null); assert.equal(m.pos, null); assert.equal(m.posPlanta, null);
  assert.equal(m.origem.app, 'mobila');
  assert.ok(r.doc.extensoes.planta.idsUsados.includes('escritorio/p1/jn_esc'));
  // o id não volta a ser usado
  const d = novaDivisao(r.doc, novasAlteracoes(), { nome: 'Escritório', pontos: [[0, 0], [1000, 0], [1000, 1000]] });
  assert.equal(d.id, 'escritorio_2');
});

test('mover a divisão recalcula posPlanta dos móveis e pontos dela', () => {
  const mem = abrir(), alt = novasAlteracoes();
  const d = structuredClone(divisaoDe(mem, 'escritorio'));
  d.canto = { x: 11000, y: 2000 };
  guardarDivisao(mem, alt, d);
  const r = prepararGravacao(EXEMPLO, mem, alt, opc);
  assert.equal(r.doc.moveis.find((x) => x.id === 'mov-mobila-k3f9a-M1').posPlanta.x, 11.4);
  assert.equal(r.doc.eletrico.pontos.find((x) => x.id === 'pt-mov-mobila-k3f9a-M1-1').posPlanta.x, 12.184);
  // o sofá do decorador não tinha posPlanta: continua sem
  assert.equal('posPlanta' in r.doc.moveis.find((x) => x.id === 'mov-decorador-sofa1'), false);
});

test('inserir e apagar vértice mantém ids das paredes e das aberturas', () => {
  const doc = abrir(), alt = novasAlteracoes();
  const d = structuredClone(divisaoDe(doc, 'escritorio'));
  const G = contornoGlobal(d);
  const k = inserirVertice(doc, d, 0, { x: G[0].x + 1500, y: G[0].y });
  assert.equal(k, 1);
  assert.deepEqual(d.paredes.map((p) => p.id), ['escritorio/p1', 'escritorio/p5', 'escritorio/p2', 'escritorio/p3', 'escritorio/p4']);
  // a janela (x=2200) passou para a parede nova, a 700 mm do início
  assert.equal(d.paredes[1].aberturas[0].id, 'escritorio/p5/jn_esc');
  assert.equal(d.paredes[1].aberturas[0].x, 700);
  // há móveis na divisão: o canto não muda
  assert.deepEqual(d.canto, { x: 10000, y: 2000 });
  apagarVertice(doc, alt, d, 1);
  assert.deepEqual(d.paredes.map((p) => p.id), ['escritorio/p1', 'escritorio/p2', 'escritorio/p3', 'escritorio/p4']);
  assert.equal(d.paredes[0].aberturas[0].x, 2200);
  assert.ok(idsUsados(doc).has('escritorio/p5'));
  assert.equal(novoIdAbertura(doc, d.paredes[0], 'porta'), 'escritorio/p1/pt1');
});

test('definirContorno sem móveis acerta o canto', () => {
  const doc = abrir();
  const d = structuredClone(divisaoDe(doc, 'cozinha'));
  const G = contornoGlobal(d).map((p) => ({ x: p.x - 100, y: p.y }));
  definirContorno(doc, d, G);
  assert.deepEqual(d.canto, { x: 15480, y: 4930 });
  assert.deepEqual(d.contorno[0], [0, 0]);
});

test('pisos: ordem, cotas por omissão e mudança de nome', () => {
  const doc = abrir(), alt = novasAlteracoes();
  novaDivisao(doc, alt, { nome: 'Quarto', piso: '1.º andar', pontos: [[0, 0], [3000, 0], [3000, 3000], [0, 3000]] });
  let ps = pisos(doc);
  assert.deepEqual(ps.map((p) => [p.nome, p.cota]), [['Rés-do-chão', 0], ['1.º andar', 2900]]);
  guardarPisos(doc, alt, ps.map((p) => (p.nome === '1.º andar' ? { ...p, cota: 3000, dx: -500 } : p)));
  renomearPiso(doc, alt, '1.º andar', 'Primeiro');
  ps = pisos(doc);
  assert.deepEqual(ps[1], { nome: 'Primeiro', cota: 3000, dx: -500, dy: 0 });
  assert.equal(divisaoDe(doc, 'quarto').piso, 'Primeiro');
});

test('geometria: avisos e peças 3D com aberturas', () => {
  const doc = abrir();
  const esc = divisaoDe(doc, 'escritorio');
  assert.deepEqual(verificarDivisao(esc), []);
  const pecas = pecasParedes(esc);
  // p1 com janela: 2 troços cheios + peitoril + padieira + vidro; p2..p4 inteiras
  assert.equal(pecas.filter((p) => p.parede === 'escritorio/p1').length, 4);
  assert.equal(pecas.filter((p) => p.tipo === 'janela').length, 1);
  assert.equal(pecas.length, 4 + 1 + 3);
  const E = contornoExterior(esc);
  assert.deepEqual(E[0], { x: 9900, y: 1900 });
  const mau = structuredClone(esc);
  mau.paredes[0].aberturas[0].x = 3000;
  assert.match(verificarDivisao(mau)[0], /sai da parede/);
});
