import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  analisar, serializar, novasAlteracoes, guardarMeu, apagarMeu, atribuirCircuito, prepararGravacao,
  posNaParede, posPonto, novoId, haAlteracoes, definirExtensao, extensao,
} from '../src/casa.js';

const TEXTO = readFileSync(new URL('../exemplos/exemplo-casa.json', import.meta.url), 'utf8');
const ler = () => analisar(TEXTO).doc;
const AGORA = new Date('2026-12-13T16:00:00.000Z');

test('lê o exemplo da Mobila', () => {
  const r = analisar(TEXTO);
  assert.equal(r.soLeitura, false);
  assert.equal(r.doc.eletrico.pontos.length, 9);
});

test('versão maior do que a conhecida abre só para leitura e não grava', () => {
  const d = JSON.parse(TEXTO); d.versao = 2;
  const r = analisar(JSON.stringify(d));
  assert.equal(r.soLeitura, true);
  const local = ler();
  assert.throws(() => prepararGravacao(JSON.stringify(d), local, novasAlteracoes(), '0.1.0', AGORA), /só para leitura/);
});

test('ficheiro que não é casa.json é recusado', () => {
  assert.throws(() => analisar('{"name":"x"}'), /formato/);
  assert.throws(() => analisar('não é json'), /JSON/);
});

test('gravar sem alterações só muda revisao, atualizado e atualizadoPor; preserva o resto (incl. extensoes e campos desconhecidos)', () => {
  const local = ler();
  const r = prepararGravacao(TEXTO, local, novasAlteracoes(), '0.1.0', AGORA);
  const antes = JSON.parse(TEXTO);
  const depois = JSON.parse(r.texto);
  assert.equal(depois.revisao, antes.revisao + 1);
  assert.equal(depois.atualizado, AGORA.toISOString());
  assert.equal(depois.atualizadoPor, 'Eletricidade 0.1.0');
  for (const k of ['revisao', 'atualizado', 'atualizadoPor']) { delete antes[k]; delete depois[k]; }
  assert.deepEqual(depois, antes);
  assert.equal(depois.moveis[1].campoDecorador, 'x');
  assert.equal(depois.extensoes.decorador.estilo, 'nórdico');
  assert.ok(r.texto.startsWith('{\n  "formato": "casa"'));
});

test('em pontos de outras apps só muda o campo circuito', () => {
  const local = ler();
  const alt = novasAlteracoes();
  atribuirCircuito(local, alt, 'pt-mov-mobila-k3f9a-M1-2', 'cir-eletricidade-tomadas-escritorio');
  // tentar substituir ou apagar um ponto da Mobila falha
  assert.throws(() => guardarMeu(local, alt, 'pontos', { id: 'pt-mov-mobila-k3f9a-M1-1', tipo: 'tomada' }), /mobila/);
  assert.throws(() => apagarMeu(local, alt, 'pontos', 'pt-mov-mobila-k3f9a-M1-1'), /mobila/);
  const r = prepararGravacao(TEXTO, local, alt, '0.1.0', AGORA);
  const antes = JSON.parse(TEXTO).eletrico.pontos;
  const depois = r.doc.eletrico.pontos;
  for (let i = 0; i < antes.length; i++) {
    const a = { ...antes[i] }, b = { ...depois[i] };
    if (a.id === 'pt-mov-mobila-k3f9a-M1-2') { assert.equal(b.circuito, 'cir-eletricidade-tomadas-escritorio'); delete a.circuito; delete b.circuito; }
    assert.deepEqual(b, a);
  }
});

test('LEDs de 24 V seguem o circuito da fonte', () => {
  const local = ler();
  const alt = novasAlteracoes();
  guardarMeu(local, alt, 'circuitos', { id: 'cir-eletricidade-ilum-esc', nome: 'Iluminação escritório', tipo: 'iluminacao', quadro: 'qd-eletricidade-geral', disjuntor: 10, seccao: 1.5, diferencial: '30mA' });
  atribuirCircuito(local, alt, 'pt-mov-mobila-k3f9a-M2-fonte', 'cir-eletricidade-ilum-esc');
  const ps = local.eletrico.pontos;
  assert.equal(ps.find((p) => p.id === 'pt-mov-mobila-k3f9a-M2-1').circuito, 'cir-eletricidade-ilum-esc');
  assert.equal(ps.find((p) => p.id === 'pt-mov-mobila-k3f9a-M2-2').circuito, 'cir-eletricidade-ilum-esc');
  assert.equal(alt.circuito.size, 3);
});

test('relê o disco antes de gravar e junta: não perde o que a Mobila gravou entretanto', () => {
  const local = ler();
  const alt = novasAlteracoes();
  // eu: novo circuito, nova tomada de parede, atribuo circuito a um ponto da Mobila
  guardarMeu(local, alt, 'circuitos', { id: 'cir-eletricidade-ilum-esc', nome: 'Iluminação escritório', tipo: 'iluminacao', quadro: 'qd-eletricidade-geral', disjuntor: 10, seccao: 1.5, diferencial: '30mA' });
  guardarMeu(local, alt, 'pontos', { id: 'pt-eletricidade-tom1', tipo: 'tomada', divisao: 'escritorio', parede: 'escritorio/p2', pos: { x: 3500, y: 1000, z: 300 }, tensao: 230, circuito: 'cir-eletricidade-tomadas-escritorio' });
  atribuirCircuito(local, alt, 'pt-mov-mobila-k3f9a-M2-fonte', 'cir-eletricidade-ilum-esc');

  // entretanto a Mobila gravou: novo móvel, novo ponto, mudou uma nota, revisão 4
  const disco = JSON.parse(TEXTO);
  disco.revisao = 4; disco.atualizadoPor = 'Mobila 0.11.0';
  disco.moveis.push({ id: 'mov-mobila-k3f9a-M3', nome: 'Gaveteiro', tipo: 'gaveteiro', dim: { l: 400, p: 500, a: 600 }, origem: { app: 'mobila' } });
  disco.eletrico.pontos.push({ id: 'pt-mov-mobila-k3f9a-M3-1', tipo: 'tomada', divisao: 'escritorio', movel: 'mov-mobila-k3f9a-M3', tensao: 230, circuito: null, origem: { app: 'mobila' } });
  disco.eletrico.pontos.find((p) => p.id === 'pt-mov-mobila-k3f9a-M1-1').nota = 'Nota nova da Mobila';
  disco.extensoes.mobila.novo = true;

  const r = prepararGravacao(JSON.stringify(disco), local, alt, '0.1.0', AGORA);
  const d = r.doc;
  assert.equal(d.revisao, 5);
  assert.ok(r.avisos.some((a) => a.includes('Mobila')));
  assert.ok(d.moveis.some((m) => m.id === 'mov-mobila-k3f9a-M3'));
  assert.ok(d.eletrico.pontos.some((p) => p.id === 'pt-mov-mobila-k3f9a-M3-1'));
  assert.equal(d.eletrico.pontos.find((p) => p.id === 'pt-mov-mobila-k3f9a-M1-1').nota, 'Nota nova da Mobila');
  assert.equal(d.extensoes.mobila.novo, true);
  assert.ok(d.eletrico.circuitos.some((c) => c.id === 'cir-eletricidade-ilum-esc'));
  assert.ok(d.eletrico.pontos.some((p) => p.id === 'pt-eletricidade-tom1'));
  assert.equal(d.eletrico.pontos.find((p) => p.id === 'pt-mov-mobila-k3f9a-M2-fonte').circuito, 'cir-eletricidade-ilum-esc');
});

test('objetos meus que não alterei ficam como estão no disco (outra cópia da Eletricidade pode tê-los mudado)', () => {
  const local = ler();
  const alt = novasAlteracoes();
  guardarMeu(local, alt, 'pontos', { id: 'pt-eletricidade-tom1', tipo: 'tomada', divisao: 'escritorio', tensao: 230, circuito: null });
  const disco = JSON.parse(TEXTO);
  disco.eletrico.circuitos[0].disjuntor = 20; // outra cópia mudou
  const r = prepararGravacao(JSON.stringify(disco), local, alt, '0.1.0', AGORA);
  assert.equal(r.doc.eletrico.circuitos[0].disjuntor, 20);
});

test('apagar um circuito tira-o dos pontos (também dos da Mobila) e o id fica reservado', () => {
  const local = ler();
  const alt = novasAlteracoes();
  apagarMeu(local, alt, 'circuitos', 'cir-eletricidade-tomadas-escritorio');
  const r = prepararGravacao(TEXTO, local, alt, '0.1.0', AGORA);
  assert.equal(r.doc.eletrico.circuitos.length, 0);
  assert.ok(r.doc.eletrico.pontos.every((p) => p.circuito == null));
  assert.deepEqual(r.doc.extensoes.eletricidade.idsUsados, ['cir-eletricidade-tomadas-escritorio']);
  assert.notEqual(novoId(r.doc, 'cir', 'tomadas escritório'), 'cir-eletricidade-tomadas-escritorio');
});

test('se a Mobila apagou um ponto a que dei circuito, avisa e não o recria', () => {
  const local = ler();
  const alt = novasAlteracoes();
  atribuirCircuito(local, alt, 'pt-mov-mobila-k3f9a-M1-2', 'cir-eletricidade-tomadas-escritorio');
  const disco = JSON.parse(TEXTO);
  disco.eletrico.pontos = disco.eletrico.pontos.filter((p) => p.id !== 'pt-mov-mobila-k3f9a-M1-2');
  const r = prepararGravacao(JSON.stringify(disco), local, alt, '0.1.0', AGORA);
  assert.ok(!r.doc.eletrico.pontos.some((p) => p.id === 'pt-mov-mobila-k3f9a-M1-2'));
  assert.ok(r.avisos.some((a) => a.includes('já não existe')));
});

test('se outra app usou entretanto um id meu, não lhe toco', () => {
  const local = ler();
  const alt = novasAlteracoes();
  guardarMeu(local, alt, 'pontos', { id: 'pt-eletricidade-x', tipo: 'tomada', divisao: 'escritorio', tensao: 230 });
  const disco = JSON.parse(TEXTO);
  disco.eletrico.pontos.push({ id: 'pt-eletricidade-x', tipo: 'outro', origem: { app: 'mobila' } });
  const r = prepararGravacao(JSON.stringify(disco), local, alt, '0.1.0', AGORA);
  assert.equal(r.doc.eletrico.pontos.find((p) => p.id === 'pt-eletricidade-x').origem.app, 'mobila');
});

test('ficheiro inexistente: grava o documento local', () => {
  const local = ler();
  const alt = novasAlteracoes();
  definirExtensao(local, alt, { potenciaContratada: 6.9 });
  assert.ok(haAlteracoes(alt));
  const r = prepararGravacao(null, local, alt, '0.1.0', AGORA);
  assert.equal(extensao(r.doc).potenciaContratada, 6.9);
  assert.equal(r.doc.revisao, 4);
});

test('posição numa parede e de pontos de móveis', () => {
  const d = ler();
  const div = d.divisoes[0];
  assert.deepEqual(posNaParede(div, 'escritorio/p2', 1000, 300), { x: 3500, y: 1000, z: 300 });
  assert.deepEqual(posNaParede(div, 'escritorio/p3', 500, 1100), { x: 3000, y: 3000, z: 1100 });
  const p = { ...d.eletrico.pontos[1] }; delete p.pos;
  assert.deepEqual(posPonto(d, p), { x: 1184, y: 380, z: 750 });
});

test('o texto gravado volta a ser lido igual', () => {
  const d = ler();
  assert.deepEqual(analisar(serializar(d)).doc, d);
});
