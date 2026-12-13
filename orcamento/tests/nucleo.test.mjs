import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as N from '../src/nucleo.js';

const texto = readFileSync(new URL('./dados/exemplo-casa.json', import.meta.url), 'utf8');
const casa = () => N.lerCasa(texto).casa;

test('lê o exemplo e junta material de todas as apps', () => {
  const c = casa();
  const l = N.juntarMaterial(c);
  const origens = new Set(l.map((x) => x.origem));
  for (const a of ['mobila', 'decorador', 'eletricidade', 'planta']) assert.ok(origens.has(a), a);
  assert.ok(l.find((x) => x.chave === 'mov:mov-mobila-k3f9a-M1'));
  const pav = l.find((x) => x.chave === 'acab:escritorio:pavimento');
  assert.equal(pav.quantidade, 10.5);
  const led = l.find((x) => x.chave === 'ele:escritorio:fita_led');
  assert.equal(led.unidade, 'm');
  // chaves únicas
  assert.equal(new Set(l.map((x) => x.chave)).size, l.length);
});

test('sem preços não há total inventado', () => {
  const c = casa();
  const r = N.calcular(c, N.meusDados(c));
  assert.equal(r.totais.total, 0);
  assert.equal(r.totais.semPreco, r.linhas.length);
  assert.ok(r.linhas.every((l) => l.subtotal === null));
});

test('preço da loja escolhida, ou o mais barato', () => {
  const c = casa();
  const d = N.meusDados(c);
  d.lojas = [{ id: 'a', nome: 'Loja A' }, { id: 'b', nome: 'Loja B' }];
  d.precos['acab:escritorio:pavimento'] = { a: { preco: 20 }, b: { preco: 15 } };
  let r = N.calcular(c, d);
  let pav = r.linhas.find((x) => x.chave === 'acab:escritorio:pavimento');
  assert.equal(pav.loja, 'b'); assert.equal(pav.subtotal, 157.5);
  d.escolha['acab:escritorio:pavimento'] = 'a';
  r = N.calcular(c, d);
  pav = r.linhas.find((x) => x.chave === 'acab:escritorio:pavimento');
  assert.equal(pav.subtotal, 210);
  assert.equal(r.porDivisao.escritorio, 210);
  assert.equal(r.porObra.pavimento, 210);
  const lc = N.listaCompras(c, d);
  assert.equal(lc.find((g) => g.loja === 'Loja A').total, 210);
  assert.match(N.csvCompras(c, d), /Loja A;Pavimento;Escritório;Pavimento;10,5;m²;20;210/);
});

test('tarefas: canalização e eletricidade antes de acabamentos e móveis', () => {
  const c = casa();
  c.agua.pontos.push({ id: 'ag-canalizacao-x', tipo: 'agua_fria', divisao: 'cozinha', diametro: 16, origem: { app: 'canalizacao' } });
  const d = N.meusDados(c);
  const t = N.gerarTarefas(c, d);
  const ordem = t.map((x) => N.FASE[x.fase].ordem);
  assert.deepEqual(ordem, [...ordem].sort((a, b) => a - b));
  const mov = t.find((x) => x.id === 't:escritorio:moveis');
  assert.ok(mov.bloqueadaPor.some((n) => n.startsWith('Eletricidade – Escritório')));
  assert.ok(!mov.bloqueadaPor.some((n) => n.includes('Cozinha')));
  for (const x of t) if (N.FASE[x.fase].ordem < N.FASE.moveis.ordem) d.tarefas[x.id] = { estado: 'feito' };
  assert.equal(N.gerarTarefas(c, d).find((x) => x.id === 't:escritorio:moveis').bloqueadaPor.length, 0);
});

test('avisa datas fora de ordem', () => {
  const c = casa();
  const d = N.meusDados(c);
  d.tarefas['t:escritorio:eletricidade'] = { fim: '2027-01-20' };
  d.tarefas['t:escritorio:paredes'] = { inicio: '2027-01-10' };
  assert.equal(N.avisosDatas(N.gerarTarefas(c, d)).length, 1);
});

test('gravar só mexe em extensoes.orcamento e preserva o resto', () => {
  const c = casa();
  const d = N.meusDados(c);
  d.lojas.push({ id: 'a', nome: 'A' });
  const { casa: novo, texto: t } = N.fundirParaGravar(texto, d, new Date('2027-01-01T00:00:00Z'));
  const orig = JSON.parse(texto);
  assert.equal(novo.revisao, orig.revisao + 1);
  assert.equal(novo.atualizadoPor, N.ATUALIZADO_POR);
  assert.equal(novo.atualizado, '2027-01-01T00:00:00.000Z');
  for (const k of ['divisoes', 'moveis', 'eletrico', 'agua']) assert.deepEqual(novo[k], orig[k]);
  assert.deepEqual(novo.extensoes.mobila, orig.extensoes.mobila);
  assert.deepEqual(novo.extensoes.decorador, orig.extensoes.decorador);
  assert.equal(novo.moveis[1].campoDecorador, 'x');
  assert.equal(novo.extensoes.orcamento.lojas[0].nome, 'A');
  assert.ok(t.startsWith('{\n  "formato": "casa"'));
});

test('relê o disco: outra app gravou entretanto e nada se perde', () => {
  const c = casa();
  const d = N.meusDados(c);
  d.precos.x = { a: { preco: 1 } };
  const disco = JSON.parse(texto);
  disco.revisao = 9;
  disco.moveis.push({ id: 'mov-mobila-novo', nome: 'Novo', tipo: 'armario', origem: { app: 'mobila' } });
  const { casa: novo } = N.fundirParaGravar(JSON.stringify(disco), d);
  assert.equal(novo.revisao, 10);
  assert.ok(novo.moveis.find((m) => m.id === 'mov-mobila-novo'));
});

test('outra cópia desta app gravou: junta por chave', () => {
  const c = casa();
  const d = N.meusDados(c); d._revisaoLida = 0;
  d.precos.x = { a: { preco: 1 } };
  const disco = JSON.parse(texto);
  disco.extensoes.orcamento = { revisaoPropria: 1, precos: { y: { a: { preco: 2 } } }, lojas: [{ id: 'b', nome: 'B' }] };
  const r = N.fundirParaGravar(JSON.stringify(disco), d);
  assert.ok(r.conflito);
  assert.ok(r.casa.extensoes.orcamento.precos.x && r.casa.extensoes.orcamento.precos.y);
  assert.equal(r.casa.extensoes.orcamento.revisaoPropria, 2);
});

test('versão do formato maior: só leitura e não grava', () => {
  const t = texto.replace('"versao": 1', '"versao": 2');
  assert.ok(N.lerCasa(t).soLeitura);
  assert.throws(() => N.fundirParaGravar(t, N.dadosVazios()), /só para leitura/);
});

test('recusa ficheiros que não são casa.json', () => {
  assert.throws(() => N.lerCasa('{"a":1}'), /casa\.json/);
  assert.throws(() => N.lerCasa('{'), /JSON/);
});

test('material publicado pelas apps substitui as estimativas e traz o preço escrito na app', () => {
  const c = casa();
  c.agua.pontos.push({ id: 'ag-canalizacao-x', tipo: 'agua_fria', divisao: 'cozinha', diametro: 16, origem: { app: 'canalizacao' } });
  c.material = { canalizacao: { itens: [{ codigo: 'pex16', descricao: 'Tubo multicamada 16 mm', unidade: 'm', quantidade: 12.5, precoUnit: 1.2 }] },
    climatizacao: { itens: [{ codigo: 'split-2.5', descricao: 'Split 2,5 kW', unidade: 'un', quantidade: 1, precoUnit: null, divisao: 'cozinha' }] } };
  const r = N.calcular(c, N.meusDados(c));
  assert.ok(!r.linhas.some((l) => l.chave.startsWith('agua:')));
  const tubo = r.linhas.find((l) => l.chave === 'mat:canalizacao:pex16');
  assert.equal(tubo.subtotal, 15);
  const sp = r.linhas.find((l) => l.chave.startsWith('mat:climatizacao:'));
  assert.equal(sp.obra, 'climatizacao'); assert.equal(sp.divisao, 'cozinha');
});
