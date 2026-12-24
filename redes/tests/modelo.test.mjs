import test from 'node:test';
import assert from 'node:assert/strict';
import {
  protocoloDe, lqiParaPercentagem, rssiParaPercentagem, classeSinal,
  energiaDe, classeBateria, montarDispositivos, sinalDe,
  ordenarPorCriticidade, resumoPorProtocolo,
} from '../src/modelo.js';

test('protocolo: reconhece cada integracao', () => {
  assert.equal(protocoloDe(['zha']), 'zigbee');
  assert.equal(protocoloDe(['zwave_js']), 'zwave');
  assert.equal(protocoloDe(['matter']), 'matter');
  assert.equal(protocoloDe(['bthome']), 'ble');
  assert.equal(protocoloDe(['xiaomi_ble']), 'ble');
  assert.equal(protocoloDe(['hue']), 'outro');
});

test('protocolo: Zigbee2MQTT so se distingue pelas entidades', () => {
  assert.equal(protocoloDe(['mqtt'], ['sensor.x_linkquality']), 'zigbee2mqtt');
  assert.equal(protocoloDe(['mqtt'], ['sensor.x_temperatura']), 'outro');
});

test('protocolo: a primeira plataforma conhecida ganha', () => {
  assert.equal(protocoloDe(['sensor', 'zha']), 'zigbee');
});

test('sinal: LQI e RSSI convertem para percentagem', () => {
  assert.equal(lqiParaPercentagem(255), 100);
  assert.equal(lqiParaPercentagem(0), 0);
  assert.equal(lqiParaPercentagem(128), 50);
  assert.equal(lqiParaPercentagem(null), null);
  assert.equal(rssiParaPercentagem(-40), 100);
  assert.equal(rssiParaPercentagem(-100), 0);
  assert.equal(rssiParaPercentagem(-70), 50);
  assert.equal(rssiParaPercentagem(-120), 0, 'nunca abaixo de 0');
  assert.equal(rssiParaPercentagem(-10), 100, 'nunca acima de 100');
});

test('sinal: classes', () => {
  assert.equal(classeSinal(10), 'mau');
  assert.equal(classeSinal(40), 'fraco');
  assert.equal(classeSinal(60), 'razoavel');
  assert.equal(classeSinal(90), 'bom');
  assert.equal(classeSinal(null), 'desconhecido');
});

test('sinal: prefere LQI e fica com o pior valor', () => {
  const s = sinalDe([
    { entityId: 'sensor.a_lqi', estado: '200', deviceClass: null, unidade: null },
    { entityId: 'sensor.b_lqi', estado: '80', deviceClass: null, unidade: null },
    { entityId: 'sensor.a_rssi', estado: '-50', deviceClass: null, unidade: null },
  ]);
  assert.equal(s.tipo, 'lqi');
  assert.equal(s.valor, 80);
});

test('sinal: ignora valores nao numericos', () => {
  const s = sinalDe([{ entityId: 'sensor.a_lqi', estado: 'unavailable', deviceClass: null, unidade: null }]);
  assert.equal(s.tipo, null);
  assert.equal(s.texto, '—');
});

// --- energia ---------------------------------------------------------------

test('energia: nivel de bateria em percentagem', () => {
  const e = energiaDe([{ dominio: 'sensor', deviceClass: 'battery', estado: '42' }]);
  assert.equal(e.tipo, 'bateria');
  assert.equal(e.nivel, 42);
  assert.equal(e.classe, 'media');
});

test('energia: aviso de bateria fraca sem nivel', () => {
  const e = energiaDe([{ dominio: 'binary_sensor', deviceClass: 'battery', estado: 'on' }]);
  assert.equal(e.tipo, 'bateria');
  assert.equal(e.fraca, true);
  assert.equal(e.classe, 'critica', 'aviso de bateria fraca e sempre critico');
});

test('energia: binary_sensor battery off = bateria boa', () => {
  const e = energiaDe([{ dominio: 'binary_sensor', deviceClass: 'battery', estado: 'off' }]);
  assert.equal(e.classe, 'boa');
});

test('energia: deteta carregamento', () => {
  const e = energiaDe([
    { dominio: 'sensor', deviceClass: 'battery', estado: '55' },
    { dominio: 'binary_sensor', deviceClass: 'battery_charging', estado: 'on' },
  ]);
  assert.equal(e.aCarregar, true);
});

test('energia: tensao baixa conta como pilha, 230 V nao', () => {
  const pilha = energiaDe([{ dominio: 'sensor', deviceClass: 'voltage', estado: '2.9' }]);
  assert.equal(pilha.tipo, 'bateria');
  assert.equal(pilha.tensao, 2.9);
  const tomada = energiaDe([{ dominio: 'sensor', deviceClass: 'voltage', estado: '231.4' }]);
  assert.equal(tomada.tipo, 'rede', 'uma tomada a medir 231 V nao tem pilhas');
});

test('energia: sem indicios de bateria = alimentado pela rede', () => {
  const e = energiaDe([{ dominio: 'light', deviceClass: null, estado: 'on' }]);
  assert.equal(e.tipo, 'rede');
  assert.equal(e.nivel, null);
});

test('energia: sem entidades = desconhecido', () => {
  assert.equal(energiaDe([]).tipo, 'desconhecido');
});

test('energia: com varias baterias fica a mais baixa', () => {
  const e = energiaDe([
    { dominio: 'sensor', deviceClass: 'battery', estado: '80' },
    { dominio: 'sensor', deviceClass: 'battery', estado: '15' },
  ]);
  assert.equal(e.nivel, 15);
  assert.equal(e.classe, 'fraca');
});

test('classeBateria: limiares', () => {
  assert.equal(classeBateria(5, null), 'critica');
  assert.equal(classeBateria(10, null), 'critica');
  assert.equal(classeBateria(11, null), 'fraca');
  assert.equal(classeBateria(25, null), 'fraca');
  assert.equal(classeBateria(26, null), 'media');
  assert.equal(classeBateria(50, null), 'media');
  assert.equal(classeBateria(51, null), 'boa');
  assert.equal(classeBateria(null, null), 'desconhecida');
  assert.equal(classeBateria(90, true), 'critica', 'o aviso manda sobre o nivel');
});

// --- montagem --------------------------------------------------------------

const DADOS = {
  areas: [{ area_id: 'cozinha', name: 'Cozinha' }],
  devices: [
    { id: 'd1', name: 'Sensor porta', name_by_user: null, area_id: 'cozinha', manufacturer: 'IKEA', model: 'E1745' },
    { id: 'd2', name: 'Lampada', name_by_user: 'Candeeiro sala', area_id: null, manufacturer: 'Philips', model: 'LCT015' },
    { id: 'd3', name: 'Fechadura', name_by_user: null, area_id: null, manufacturer: 'Yale', model: 'YRD' },
    { id: 'd4', name: 'Sem entidades', name_by_user: null, area_id: null },
  ],
  entities: [
    { entity_id: 'binary_sensor.porta', device_id: 'd1', platform: 'zha' },
    { entity_id: 'sensor.porta_battery', device_id: 'd1', platform: 'zha' },
    { entity_id: 'sensor.porta_lqi', device_id: 'd1', platform: 'zha' },
    { entity_id: 'light.candeeiro', device_id: 'd2', platform: 'zha' },
    { entity_id: 'sensor.candeeiro_lqi', device_id: 'd2', platform: 'zha' },
    { entity_id: 'lock.fechadura', device_id: 'd3', platform: 'zwave_js' },
    { entity_id: 'sensor.fechadura_battery', device_id: 'd3', platform: 'zwave_js' },
    { entity_id: 'sensor.escondida', device_id: 'd1', platform: 'zha', disabled_by: 'integration' },
  ],
  states: {
    'binary_sensor.porta': { state: 'off', attributes: {} },
    'sensor.porta_battery': { state: '8', attributes: { device_class: 'battery', unit_of_measurement: '%' } },
    'sensor.porta_lqi': { state: '190', attributes: {} },
    'light.candeeiro': { state: 'on', attributes: {} },
    'sensor.candeeiro_lqi': { state: '40', attributes: {} },
    'lock.fechadura': { state: 'locked', attributes: {} },
    'sensor.fechadura_battery': { state: '70', attributes: { device_class: 'battery', unit_of_measurement: '%' } },
  },
};

test('montagem: produz dispositivos com protocolo, area e energia', () => {
  const l = montarDispositivos(DADOS);
  assert.equal(l.length, 3, 'o dispositivo sem entidades fica de fora');

  const porta = l.find((d) => d.id === 'd1');
  assert.equal(porta.nome, 'Sensor porta');
  assert.equal(porta.area, 'Cozinha');
  assert.equal(porta.protocolo, 'zigbee');
  assert.equal(porta.energia.tipo, 'bateria');
  assert.equal(porta.energia.nivel, 8);
  assert.equal(porta.energia.classe, 'critica');
  assert.equal(porta.sinal.tipo, 'lqi');
  assert.equal(porta.sinal.valor, 190);
  assert.equal(porta.entidades.length, 3, 'a entidade desativada nao entra');
});

test('montagem: name_by_user tem prioridade sobre name', () => {
  const l = montarDispositivos(DADOS);
  assert.equal(l.find((d) => d.id === 'd2').nome, 'Candeeiro sala');
});

test('montagem: candeeiro ligado a rede nao inventa bateria', () => {
  const c = montarDispositivos(DADOS).find((d) => d.id === 'd2');
  assert.equal(c.energia.tipo, 'rede');
  assert.equal(c.energia.nivel, null);
});

test('montagem: entidade sem estado conta como indisponivel', () => {
  const l = montarDispositivos({
    ...DADOS,
    states: { ...DADOS.states, 'binary_sensor.porta': undefined, 'sensor.porta_battery': undefined, 'sensor.porta_lqi': undefined },
  });
  assert.equal(l.find((d) => d.id === 'd1').disponivel, false);
});

test('ordenacao: criticos primeiro, depois sinal pior', () => {
  const l = ordenarPorCriticidade(montarDispositivos(DADOS));
  assert.equal(l[0].id, 'd1', 'bateria a 8% vem primeiro');
  assert.equal(l[1].id, 'd3', 'bateria a 70% antes do que nao tem bateria');
  assert.equal(l[2].id, 'd2');
});

test('resumo: conta por protocolo', () => {
  const r = resumoPorProtocolo(montarDispositivos(DADOS));
  assert.equal(r.zigbee.total, 2);
  assert.equal(r.zigbee.bateria, 1);
  assert.equal(r.zigbee.criticos, 1);
  assert.equal(r.zwave.total, 1);
  assert.equal(r.matter.total, 0);
});

test('montagem: aguenta dados vazios', () => {
  assert.deepEqual(montarDispositivos({}), []);
  assert.deepEqual(montarDispositivos({ devices: [{ id: 'x' }] }), []);
});

test('energia: quem esta ligado a rede nao e classificado como bateria', () => {
  const e = energiaDe([{ dominio: 'light', deviceClass: null, estado: 'on' }]);
  assert.equal(e.classe, 'rede', 'um candeeiro nao tem bateria "desconhecida"');
});

test('ordenacao: bateria boa vem antes de quem nao tem bateria', () => {
  const base = { sinal: { percentagem: 50 }, nome: 'x' };
  const l = ordenarPorCriticidade([
    { ...base, id: 'rede', energia: { classe: 'rede', nivel: null } },
    { ...base, id: 'boa', energia: { classe: 'boa', nivel: 90 } },
    { ...base, id: 'critica', energia: { classe: 'critica', nivel: 5 } },
  ]);
  assert.deepEqual(l.map((d) => d.id), ['critica', 'boa', 'rede']);
});

test('energia: dispositivo a pilhas sem resposta continua a ser a pilhas', () => {
  // Sem isto, o sensor que deixou de responder - justamente o que interessa -
  // apareceria como "ligado a corrente".
  const e = energiaDe([
    { dominio: 'binary_sensor', deviceClass: 'door', estado: 'unavailable', entityId: 'binary_sensor.x' },
    { dominio: 'sensor', deviceClass: 'battery', estado: 'unavailable', entityId: 'sensor.x_battery' },
  ]);
  assert.equal(e.tipo, 'bateria');
  assert.equal(e.nivel, null);
  assert.equal(e.classe, 'desconhecida');
});

test('energia: reconhece bateria pelo nome da entidade quando falta o device_class', () => {
  const e = energiaDe([{ dominio: 'sensor', deviceClass: null, estado: 'unavailable', entityId: 'sensor.no_battery_level' }]);
  assert.equal(e.tipo, 'bateria');
});

test('energia: a corrente continua a ser corrente', () => {
  const e = energiaDe([{ dominio: 'light', deviceClass: null, estado: 'on', entityId: 'light.sala' }]);
  assert.equal(e.tipo, 'rede');
});
