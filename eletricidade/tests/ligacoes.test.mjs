import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as L from '../src/ligacoes.js';
const clone = (x) => JSON.parse(JSON.stringify(x));
const base = JSON.parse(fs.readFileSync(new URL('../exemplos/exemplo-casa.json', import.meta.url), 'utf8'));

test('avisa a Eletricidade quando a Planta e a Mobila mudam, e deixa de avisar depois de ver', () => {
  let disco = clone(base);
  disco = L.aoGravar(clone(disco), 'eletricidade', { disco, versao: '0.2.0' });
  const pl = clone(disco); pl.divisoes[0].peDireito = 2700;
  L.aoGravar(pl, 'planta', { disco, versao: '0.2.0' }); disco = pl;
  const n = L.novidades(disco, 'eletricidade');
  assert.equal(n.total, 1);
  assert.equal(n.fontes[0].app, 'planta');
  const mem = clone(disco); L.marcarVisto(mem, 'eletricidade', { referencia: disco });
  const fin = clone(disco); L.aoGravar(fin, 'eletricidade', { disco, memoria: mem });
  assert.equal(L.novidades(fin, 'eletricidade').total, 0);
});

test('pedido de circuito: aberto, respondido e mantido enquanto nada muda', () => {
  let disco = clone(base);
  const ped = [{ chave: 'circ-ac', para: 'eletricidade', tipo: 'circuito', titulo: 'Circuito dedicado 16 A', ref: ['pt-x'], dados: { potencia: 1500 } }];
  L.aoGravar(disco, 'climatizacao', { disco, pedidos: ped });
  assert.equal(L.novidades(disco, 'eletricidade').pendentes, 1);
  const mem = clone(disco); L.responder(mem, L.pedidosPara(mem, 'eletricidade')[0].id, 'eletricidade', 'feito', 'ok');
  const fin = clone(disco); L.juntarRespostas(fin, mem, 'eletricidade');
  assert.equal(L.novidades(fin, 'eletricidade').pendentes, 0);
  L.aoGravar(fin, 'climatizacao', { disco: fin, pedidos: ped });
  assert.equal(fin.ligacoes.pedidos[0].estado, 'feito');
  L.aoGravar(fin, 'climatizacao', { disco: fin, pedidos: [] });
  assert.equal(fin.ligacoes.pedidos.length, 0);
});
