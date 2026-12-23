import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as C from '../src/casa.js';
import { recalcular, eMeu, APP } from '../src/projeto.js';
import { novidades } from '../src/ligacoes.js';

const EX = readFileSync(new URL('../exemplos/exemplo-casa.json', import.meta.url), 'utf8');
const ler = (t = EX) => C.analisar(t).doc;
const alt = (o = {}) => Object.assign(C.novasAlteracoes(), o);
const gravar = (texto, a = alt(), local = ler(texto)) => C.prepararGravacao(texto, local, a, '0.1.0');
/** Tudo o que não é meu nem é carimbo/comunicação. */
const dosOutros = (d) => { const x = structuredClone(d); for (const k of ['clima', 'revisao', 'atualizado', 'atualizadoPor', 'ligacoes', 'material']) delete x[k]; delete x.extensoes[APP]; x.eletrico.pontos = x.eletrico.pontos.filter((p) => !eMeu(p)); return x; };

test('gravar preserva tudo o que é das outras apps e carimba o ficheiro', () => {
  const d = ler(); d.campoNovo = { x: 1 }; d.extensoes.outra = { y: [1] }; d.material = { mobila: { itens: [] } }; d.ligacoes = { versao: 1, apps: { mobila: { vistos: { a: 'b' } } }, pedidos: [{ id: 'ped-mobila-x', de: 'mobila', para: 'eletricidade', estado: 'aberto' }] };
  const r = gravar(JSON.stringify(d));
  assert.deepEqual(dosOutros(r.doc), dosOutros(d));
  assert.deepEqual(r.doc.material.mobila, d.material.mobila);
  assert.deepEqual(r.doc.ligacoes.apps.mobila, d.ligacoes.apps.mobila);
  assert.deepEqual(r.doc.ligacoes.pedidos.find((p) => p.de === 'mobila'), d.ligacoes.pedidos[0]);
  assert.equal(r.doc.revisao, d.revisao + 1);
  assert.equal(r.doc.atualizadoPor, 'Climatização 0.1.0');
  assert.equal(r.doc.clima.origem.app, 'climatizacao');
});

test('gravar duas vezes sem mudar nada dá o mesmo projeto', () => {
  for (const sistema of ['split', 'split_radiador', 'split_piso', 'radiador_agua', 'piso_radiante', 'radiador_eletrico']) {
    const a = gravar(EX, alt({ param: { sistema }, div: { cozinha: { ventilacao: 'vmc', desumidificar: true }, escritorio: { ventilacao: 'extrator' } } }));
    const b = gravar(a.texto);
    assert.equal(C.impressaoMinha(a.doc), C.impressaoMinha(b.doc), sistema);
    assert.equal(a.doc.clima.divisoes[0].carga.calculado, b.doc.clima.divisoes[0].carga.calculado);
  }
});

test('outra app grava entretanto: ficam as alterações das duas', () => {
  const local = ler(), outro = ler();
  outro.revisao = 9; outro.atualizadoPor = 'Planta 0.1.3'; outro.divisoes[0].contorno[1][0] = 6000; outro.divisoes[0].contorno[2][0] = 6000; outro.moveis.push({ id: 'mov-novo', divisao: null, origem: { app: 'mobila' } });
  const r = C.prepararGravacao(JSON.stringify(outro), local, alt({ div: { escritorio: { tInverno: 22 } } }), '0.1.0');
  assert.equal(r.doc.revisao, 10);
  assert.ok(r.doc.moveis.some((m) => m.id === 'mov-novo'));
  const e = r.doc.clima.divisoes.find((x) => x.divisao === 'escritorio');
  assert.equal(e.tInverno, 22); assert.equal(e.carga.area, 18); // calculado com a parede nova
  assert.match(r.avisos.join(), /Planta 0\.1\.3/);
});

test('o circuito que a Eletricidade atribuiu mantém-se e o pedido fecha', () => {
  const a = gravar(EX), id = 'pt-climatizacao-escritorio-ac1-ext';
  const p = a.doc.eletrico.pontos.find((x) => x.id === id);
  assert.equal(p.circuito, null); assert.equal(p.dedicado, true); assert.equal(p.sugestaoCircuito, 'clima'); assert.equal(p.potencia, 1400);
  assert.ok(a.doc.ligacoes.pedidos.some((x) => x.para === 'eletricidade' && x.ref.includes(id)));
  assert.ok(a.doc.ligacoes.pedidos.some((x) => x.para === 'canalizacao' && x.tipo === 'esgoto'));
  p.circuito = 'cir-eletricidade-ac'; p.campoDaEletricidade = 7;
  const b = gravar(JSON.stringify(a.doc), alt({ param: { margem: 40 } }));
  const q = b.doc.eletrico.pontos.find((x) => x.id === id);
  assert.equal(q.circuito, 'cir-eletricidade-ac'); assert.equal(q.campoDaEletricidade, 7);
  assert.ok(!b.doc.ligacoes.pedidos.some((x) => x.ref.includes(id) && x.para === 'eletricidade'));
});

test('ficheiros mais novos ou de outro dono não são gravados', () => {
  for (const m of [(d) => (d.versao = 2), (d) => (d.clima = { versao: 2 }), (d) => (d.clima = { origem: { app: 'outra' } }), (d) => (d.versao = 'x')]) {
    const d = ler(); m(d);
    assert.equal(C.analisar(JSON.stringify(d)).soLeitura, true);
    assert.throws(() => C.prepararGravacao(JSON.stringify(d), ler(), alt(), '0.1.0'));
  }
  assert.throws(() => C.prepararGravacao('', ler(), alt(), '0.1.0'), /vazio/);
  assert.throws(() => C.prepararGravacao('{"formato":"ca', ler(), alt(), '0.1.0'), /JSON/);
});

test('um id já usado por outra app não é tocado', () => {
  const d = ler(), alheio = { id: 'pt-climatizacao-escritorio-ac1-ext', tipo: 'tomada', origem: { app: 'mobila' } };
  d.eletrico.pontos.push(alheio);
  const r = gravar(JSON.stringify(d));
  assert.deepEqual(r.doc.eletrico.pontos.filter((p) => p.id === alheio.id), [alheio]);
});

test('posição escolhida à mão mantém-se e volta a automática', () => {
  const id = 'clm-climatizacao-escritorio-ac1-int';
  const a = gravar(EX, alt({ pos: { [id]: { divisao: 'escritorio', parede: 'escritorio/p2', distancia: 500, pos: { x: 0, y: 0, z: 2100 } } } }));
  const e = (d) => d.clima.equipamentos.find((x) => x.id === id);
  assert.deepEqual([e(a.doc).parede, e(a.doc).distancia, e(a.doc).pos.z, e(a.doc).movido], ['escritorio/p2', 500, 2100, true]);
  const b = gravar(a.texto); assert.equal(e(b.doc).distancia, 500);
  const c = gravar(b.texto, alt({ pos: { [id]: null } })); assert.equal(e(c.doc).movido, false); assert.notEqual(e(c.doc).distancia, 500);
  // a parede desaparece na Planta: volta à automática e avisa
  const d = structuredClone(a.doc); d.divisoes[0].paredes[1].id = 'escritorio/p9';
  const r = recalcular(d); assert.equal(e(d).movido, false); assert.ok(r.avisos.some((x) => /à mão/.test(x.texto)));
});

test('campos desconhecidos dentro do que é meu também ficam', () => {
  const a = gravar(EX); a.doc.clima.extra = 1; a.doc.clima.equipamentos[0].marca = 'X'; a.doc.clima.divisoes[0].obs = 'y';
  const b = gravar(JSON.stringify(a.doc));
  assert.equal(b.doc.clima.extra, 1); assert.equal(b.doc.clima.equipamentos[0].marca, 'X'); assert.equal(b.doc.clima.divisoes[0].obs, 'y');
});

test('uma divisão alterada pela Planta aparece como novidade só até gravar', () => {
  const a = gravar(EX); assert.equal(novidades(a.doc, APP).total, 0);
  const d = structuredClone(a.doc); d.divisoes[0].peDireito = 3000;
  assert.equal(novidades(d, APP).total, 1);
});

test('os preços são só os do utilizador e seguem para o Orçamento', () => {
  const a = gravar(EX); assert.ok(a.doc.material.climatizacao.itens.length > 5); assert.ok(a.doc.material.climatizacao.itens.every((i) => i.precoUnit === null));
  const b = gravar(a.texto, alt({ precos: { 'clima-split-2-5': 500 }, iva: 6 }));
  assert.equal(b.doc.material.climatizacao.itens.find((i) => i.codigo === 'clima-split-2-5').precoUnit, 500); assert.equal(b.doc.extensoes.climatizacao.iva, 6);
  assert.deepEqual(gravar(b.texto, alt({ precos: { 'clima-split-2-5': null } })).doc.extensoes.climatizacao.precos, {});
});

test('casa sem divisões, sem eletrico e com contorno estragado não rebenta', () => {
  assert.equal(C.prepararGravacao(null, C.casaVazia(), alt(), '0.1.0').doc.clima.equipamentos.length, 0);
  const d = ler(); delete d.eletrico; delete d.extensoes; delete d.moveis; d.divisoes[0].contorno = [];
  const r = gravar(JSON.stringify(d)); assert.equal(r.doc.clima.divisoes.length, 1);
});
