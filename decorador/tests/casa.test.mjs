// Testes do casa.json (formato comum da casa), com o exemplo do Sergio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { lerCasa, divisaoParaDecorador, pegadaMovel, posicaoCasa, paredeCasa, fundir, moveisDoDecorador, gruposExternos, partilhadosDoGrupo } from '../src/casa.js';
import { Motor } from '../src/motor.js';
import { CATALOGO } from '../src/catalogo.js';

const texto = fs.readFileSync(new URL('./dados/exemplo-casa.json', import.meta.url), 'utf8');
const exemplo = () => JSON.parse(texto);
const quase = (a, b, e = 1e-6) => Math.abs(a - b) < e;

test('lê o exemplo e recusa gravar versões mais novas', () => {
  assert.equal(lerCasa(texto).soLeitura, false);
  const v2 = exemplo(); v2.versao = 2;
  assert.equal(lerCasa(JSON.stringify(v2)).soLeitura, true);
  assert.throws(() => fundir(v2, { divisao: 'escritorio', meus: [] }));
  assert.throws(() => lerCasa('{"a":1}'));
});

test('converte divisões e aberturas (p3/p4 correm ao contrário)', () => {
  const c = exemplo();
  const esc = divisaoParaDecorador(c.divisoes[0]);
  assert.equal(esc.largura, 3.5); assert.equal(esc.comprimento, 3); assert.equal(esc.altura, 2.6);
  assert.deepEqual([esc.aberturas[0].tipo, esc.aberturas[0].parede, esc.aberturas[0].posicao, esc.aberturas[0].peitoril], ['janela', 0, 2.2, 0.9]);
  const coz = divisaoParaDecorador(c.divisoes[1]);
  const porta = coz.aberturas[0];
  assert.equal(porta.parede, 3);
  assert.ok(quase(porta.posicao, 3.49 - 2.42 - 0.9), String(porta.posicao));
  assert.equal(divisaoParaDecorador({ id: 'l', nome: 'L', contorno: [[0, 0], [5, 0], [5, 2], [2, 2], [2, 5], [0, 5]] }).suportada, false);
});

test('posição do móvel: ida e volta nas 4 paredes e regra pos = A + u·d', () => {
  const div = { id: 'q', largura: 3.5, comprimento: 4, canto: { x: 0, y: 0 } };
  const W = 3500, L = 4000;
  const A = [[0, 0], [W, 0], [W, L], [0, L]], U = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const rot = [0, -90, 180, 90];
  for (let w = 0; w < 4; w++) {
    const comp = w % 2 === 0 ? 3.5 : 4, a0 = 0.7, l = 1.6, p = 0.5;
    const along = a0 + l / 2;
    const c = { parede: w, posicao_parede: a0, afastamento: 0, largura: l, profundidade: p, rot: rot[w],
      x: [along, 3.5 - p / 2, along, p / 2][w], z: [p / 2, along, 4 - p / 2, along][w] };
    const { pos, rotacao } = posicaoCasa(c);
    const { parede, distancia } = paredeCasa(c, div);
    assert.equal(parede, `q/p${w + 1}`);
    assert.equal(rotacao, [0, 90, 180, 270][w]);
    assert.deepEqual([pos.x, pos.y], [A[w][0] + U[w][0] * distancia, A[w][1] + U[w][1] * distancia], `parede ${w}`);
    const back = pegadaMovel({ pos, rotacao, dim: { l: l * 1000, p: p * 1000, a: 800 }, tipo: 'armario' });
    assert.ok(quase(back.x, c.x, 1e-3) && quase(back.z, c.z, 1e-3), `centro parede ${w}`);
    void comp;
  }
});

test('os pontos elétricos do exemplo batem com a fórmula (mesma conta que o Mobila)', () => {
  const c = exemplo();
  const m1 = c.moveis.find((m) => m.id === 'mov-mobila-k3f9a-M1');
  // move a secretária do Mobila e confirma que o ponto acompanha
  const { casa } = fundir(c, { divisao: 'escritorio', meus: null, partilhados: { [m1.id]: { divisao: 'escritorio', parede: 'escritorio/p1', distancia: 1000, pos: { x: 1000, y: 0, z: 0 }, rotacao: 0 } } });
  const pt = casa.eletrico.pontos.find((p) => p.id === 'pt-mov-mobila-k3f9a-M1-1');
  assert.deepEqual(pt.pos, { x: 1000 + 784, y: 380, z: 750 });
  assert.deepEqual(pt.posPlanta, { x: 11.784, y: 2.38, z: 0.75, piso: 'Rés-do-chão' });
  // a estante que está "sobre" a secretária vai atrás dela
  const m2 = casa.moveis.find((m) => m.id === 'mov-mobila-k3f9a-M2');
  assert.deepEqual(m2.pos, { x: 1000, y: 0, z: 750 });
  assert.equal(m2.distancia, 1000);
  // o circuito atribuído pela Eletricidade fica
  assert.equal(pt.circuito, 'cir-eletricidade-tomadas-escritorio');
});

test('fusão: só substitui os móveis do Decorador da divisão e preserva o resto', () => {
  const c = exemplo();
  const div = divisaoParaDecorador(c.divisoes[0]);
  const r = new Motor(CATALOGO).projetar({ ...div, tipo: 'escritorio', pecas: ['estante', 'poltrona'] });
  const meus = moveisDoDecorador(div, r);
  const { casa } = fundir(c, { divisao: 'escritorio', meus, extensao: { tipo: 'escritorio' }, versaoApp: '0.2.0' });
  assert.equal(casa.revisao, c.revisao + 1);
  assert.equal(casa.atualizadoPor, 'Decorador 0.2.0');
  assert.ok(!casa.moveis.some((m) => m.id === 'mov-decorador-sofa1'), 'o sofá antigo do Decorador nesta divisão sai');
  assert.ok(casa.moveis.every((m) => m.origem?.app !== 'decorador' || m.id.startsWith('mov-decorador-escritorio-')));
  // os da Mobila ficam exatamente iguais (incluindo campos que o Decorador não conhece)
  for (const id of ['mov-mobila-k3f9a-M1', 'mov-mobila-k3f9a-M2']) {
    assert.deepEqual(casa.moveis.find((m) => m.id === id), c.moveis.find((m) => m.id === id));
  }
  assert.deepEqual(casa.divisoes, c.divisoes);
  assert.deepEqual(casa.eletrico, c.eletrico);
  assert.deepEqual(casa.extensoes.mobila, c.extensoes.mobila);
  assert.equal(casa.extensoes.decorador.estilo, 'nórdico');
  assert.equal(casa.extensoes.decorador.divisoes.escritorio.tipo, 'escritorio');
  // ids estáveis: a mesma peça na mesma divisão mantém o id
  const outra = moveisDoDecorador(div, new Motor(CATALOGO).projetar({ ...div, tipo: 'escritorio', pecas: ['estante', 'poltrona'] }, 3));
  assert.deepEqual(outra.map((m) => m.id).sort(), meus.map((m) => m.id).sort());
});

test('a divisão do escritório: a secretária do Mobila é obstáculo e nada lhe fica em cima', () => {
  const c = exemplo();
  const div = divisaoParaDecorador(c.divisoes[0]);
  const grupos = gruposExternos(c, 'escritorio');
  assert.equal(grupos.length, 1);
  assert.equal(grupos[0].estado, 'aqui');
  assert.equal(grupos[0].altura, 1.45, 'altura inclui a estante por cima');
  const fixas = grupos[0].moveis.map((m) => ({ id: m.id, nome: m.nome, ...pegadaMovel(m) }));
  const r = new Motor(CATALOGO).projetar({ ...div, tipo: 'escritorio', pecas: ['estante', 'armario', 'poltrona'], fixas });
  const f = fixas[0];
  for (const p of r.colocadas) {
    const rr = ((Math.round(p.rot) % 180) + 180) % 180;
    const sx = rr === 0 ? p.largura : p.profundidade, sz = rr === 0 ? p.profundidade : p.largura;
    const x0 = p.x - sx / 2, z0 = p.z - sz / 2;
    const sobrepoe = x0 < f.rx + f.rw - 0.01 && f.rx < x0 + sx - 0.01 && z0 < f.rz + f.rd + 0.79 && f.rz < z0 + sz - 0.01;
    assert.ok(!sobrepoe, `${p.nome} em cima ou à frente da secretária`);
  }
});

test('móveis do Mobila por colocar: o Decorador põe o grupo lado a lado numa parede', () => {
  const c = exemplo();
  // simula um roupeiro de 2 módulos feito no Mobila e ainda sem divisão
  for (const [i, w] of [[1, 1000], [2, 1000]]) {
    c.moveis.push({ id: `mov-mobila-rp1-M${i}`, nome: `Roupeiro ${i}`, tipo: 'roupeiro', dim: { l: w, p: 600, a: 2200 }, divisao: null, parede: null, distancia: null, pos: null, rotacao: 0,
      origem: { app: 'mobila', projeto: 'rp1', ficheiro: 'Quarto.mobila.json', modulo: `M${i}` } });
  }
  const div = divisaoParaDecorador(c.divisoes[1]);
  const g = gruposExternos(c, 'cozinha').find((x) => x.projeto === 'rp1');
  assert.equal(g.estado, 'porColocar');
  assert.equal(g.largura, 2);
  const r = new Motor(CATALOGO).projetar({ ...div, tipo: 'cozinha', pecas: [], externos: [{ id: 'grp', grupo: g.chave, nome: g.nome, categoria: 'roupeiro', largura: g.largura, profundidade: g.profundidade, altura: g.altura, cor: '#ccc' }] });
  const col = r.colocadas.find((x) => x.externo);
  assert.ok(col, 'grupo colocado');
  const part = partilhadosDoGrupo(g, col, div);
  const { casa } = fundir(c, { divisao: 'cozinha', meus: [], partilhados: part });
  const [a, b] = ['mov-mobila-rp1-M1', 'mov-mobila-rp1-M2'].map((id) => casa.moveis.find((m) => m.id === id));
  assert.equal(a.divisao, 'cozinha');
  assert.equal(b.distancia - a.distancia, 1000, 'módulos encostados um ao outro');
  assert.ok(a.posPlanta && a.posPlanta.x > 15, 'posPlanta calculada');
});
