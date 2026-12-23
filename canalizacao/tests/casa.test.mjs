import test from 'node:test';
import assert from 'node:assert/strict';
import { analisar, novasAlteracoes, haAlteracoes, guardar, apagar, prepararGravacao, fundir, projeto, novoId, definirPreco, precos, serializar } from '../src/casa.js';
import { casa, texto } from './apoio.mjs';

const semMeu = (d) => { const c = JSON.parse(JSON.stringify(d)); for (const k of ['revisao', 'atualizado', 'atualizadoPor', 'agua']) delete c[k]; delete c.extensoes.canalizacao; return c; };

test('grava só o que é da Canalização e preserva o resto', () => {
  const { doc, alt } = casa();
  const r = prepararGravacao(texto, doc, alt, '0.1.0');
  assert.deepEqual(semMeu(r.doc), semMeu(JSON.parse(texto)));
  assert.equal(r.doc.revisao, JSON.parse(texto).revisao + 1);
  assert.equal(r.doc.atualizadoPor, 'Canalização 0.1.0');
  const ps = r.doc.agua.pontos;
  assert.ok(ps.length > 10);
  for (const p of ps) {
    assert.ok(p.id.startsWith('ag-canalizacao-') && p.origem.app === 'canalizacao', p.id);
    assert.ok(['agua_fria', 'agua_quente', 'esgoto', 'gas'].includes(p.tipo));
    assert.ok(p.pos && p.divisao);
    assert.ok(p.tipo === 'gas' || p.diametro > 0, p.id);
  }
  assert.equal(new Set(ps.map((p) => p.id)).size, ps.length);
  for (const id of ['ll-af', 'll-aq', 'll-esgoto', 'entrada', 'aquecedor', 'caixa-visita', 'tq-tq1']) assert.ok(ps.some((p) => p.id === 'ag-canalizacao-' + id), id);
});

test('gravação concorrente: mantém o que outra app e outra cópia da Canalização gravaram', () => {
  const { doc, alt } = casa();
  const um = prepararGravacao(texto, doc, alt, '0.1.0');
  const a = analisar(um.texto).doc, altA = novasAlteracoes();
  const b = analisar(um.texto).doc, altB = novasAlteracoes();
  guardar(a, altA, 'aparelhos', { ...projeto(a).aparelhos.find((x) => x.id === 'lv'), nome: 'Lavatório novo' });
  apagar(b, altB, 'aparelhos', 'ml');
  const g1 = JSON.parse(prepararGravacao(um.texto, a, altA, '0.1.0').texto);
  g1.moveis.push({ id: 'mov-mobila-x', nome: 'Novo', tipo: 'outro', origem: { app: 'mobila' } });
  g1.agua.pontos.push({ id: 'ag-outra-1', tipo: 'agua_fria', origem: { app: 'outra' }, campo: 1 });
  g1.agua.pontos.find((p) => p.id === 'ag-canalizacao-lv-af').campoDesconhecido = 'x';
  g1.revisao = 50;
  const g2 = prepararGravacao(serializar(g1), b, altB, '0.1.0');
  assert.equal(g2.doc.revisao, 51);
  assert.equal(g2.avisos.length, 1);
  assert.ok(g2.doc.moveis.some((m) => m.id === 'mov-mobila-x'));
  assert.ok(g2.doc.agua.pontos.some((p) => p.id === 'ag-outra-1' && p.campo === 1));
  const lv = g2.doc.agua.pontos.find((p) => p.id === 'ag-canalizacao-lv-af');
  assert.equal(lv.nome, 'Lavatório novo');
  assert.equal(lv.campoDesconhecido, 'x');
  assert.ok(!g2.doc.agua.pontos.some((p) => p.id.startsWith('ag-canalizacao-ml-')));
  assert.notEqual(novoId(g2.doc, 'ml'), 'ml', 'um id apagado não se reutiliza');
});

test('não substitui nem apaga pontos de outra app com o mesmo id', () => {
  const d = JSON.parse(texto);
  d.agua.pontos.push({ id: 'ag-canalizacao-ll-af', tipo: 'gas', origem: { app: 'outra' } });
  const { doc, alt } = casa();
  const r = prepararGravacao(JSON.stringify(d), doc, alt, '0.1.0');
  assert.equal(r.doc.agua.pontos.find((p) => p.id === 'ag-canalizacao-ll-af').tipo, 'gas');
  assert.equal(r.avisos.length, 1);
});

test('versão mais nova do formato ou do projeto: só leitura e nunca grava', () => {
  const { doc, alt } = casa();
  for (const muda of [(d) => { d.versao = 2; }, (d) => { d.extensoes.canalizacao = { projeto: { esquema: 9 } }; }, (d) => { d.extensoes.canalizacao = { projeto: { aparelhos: {} } }; }]) {
    const d = JSON.parse(texto); muda(d);
    assert.equal(analisar(JSON.stringify(d)).soLeitura, true);
    assert.throws(() => prepararGravacao(JSON.stringify(d), doc, alt, '0.1.0'));
  }
  assert.throws(() => analisar('{'));
  assert.throws(() => analisar('{"formato":"outro"}'));
});

test('preços: grava, apaga e junta', () => {
  const d = analisar(texto).doc, alt = novasAlteracoes();
  assert.equal(haAlteracoes(alt), false);
  definirPreco(d, alt, 'pvc-110', 5);
  const r = prepararGravacao(texto, d, alt, '0.1.0');
  assert.equal(precos(r.doc)['pvc-110'], 5);
  const alt2 = novasAlteracoes();
  definirPreco(r.doc, alt2, 'pvc-110', null);
  assert.equal('pvc-110' in precos(fundir(JSON.parse(r.texto), r.doc, alt2).doc), false);
});

test('os pontos seguem o móvel quando a Mobila o muda de sítio', () => {
  const { doc, alt } = casa();
  guardar(doc, alt, 'aparelhos', { id: 'mm', tipo: 'lavatorio', nome: 'x', divisao: 'escritorio', movel: 'mov-mobila-k3f9a-M1' });
  const um = prepararGravacao(texto, doc, alt, '0.1.0');
  const d = JSON.parse(um.texto);
  const p1 = um.doc.agua.pontos.find((p) => p.id === 'ag-canalizacao-mm-esgoto');
  assert.deepEqual([p1.movel, p1.pos.x, p1.divisao], ['mov-mobila-k3f9a-M1', 1100, 'escritorio']);
  d.moveis.find((m) => m.id === 'mov-mobila-k3f9a-M1').pos.x += 500;
  const dois = prepararGravacao(JSON.stringify(d), analisar(JSON.stringify(d)).doc, novasAlteracoes(), '0.1.0');
  assert.equal(dois.doc.agua.pontos.find((p) => p.id === 'ag-canalizacao-mm-esgoto').pos.x, 1600);
});
