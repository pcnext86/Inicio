// Dados de exemplo para o Home Assistant de teste: uma casa com os quatro
// protocolos, baterias em varios estados e um dispositivo sem resposta.

export const AREAS = [
  { area_id: 'cozinha', name: 'Cozinha' },
  { area_id: 'sala', name: 'Sala' },
  { area_id: 'quarto', name: 'Quarto' },
  { area_id: 'garagem', name: 'Garagem' },
];

const d = (id, name, area_id, manufacturer, model) => ({ id, name, name_by_user: null, area_id, manufacturer, model });

export const DISPOSITIVOS = [
  d('d1', 'Sensor porta cozinha', 'cozinha', 'IKEA', 'E1745'),
  d('d2', 'Candeeiro sala', 'sala', 'Philips', 'LCT015'),
  d('d3', 'Botão quarto', 'quarto', 'Aqara', 'WXKG11LM'),
  d('d4', 'Válvula radiador', 'quarto', 'Moes', 'TRV601'),
  d('d5', 'Candeeiro varanda', 'sala', 'Tuya', 'TS0505B'),
  d('d6', 'Tomada garagem', 'garagem', 'Fibaro', 'FGWPE'),
  d('d7', 'Sensor fumo', 'cozinha', 'Aeotec', 'ZW164'),
  d('d8', 'Interruptor Matter', 'sala', 'Eve', 'Eve Energy'),
  d('d9', 'Termómetro quarto', 'quarto', 'Xiaomi', 'LYWSD03MMC'),
  d('d10', 'Comando porta garagem', 'garagem', 'Sonoff', 'SNZB-01'),
];

const e = (entity_id, device_id, platform, extra = {}) => ({ entity_id, device_id, platform, ...extra });

export const ENTIDADES = [
  // ZHA
  e('binary_sensor.sensor_porta_cozinha', 'd1', 'zha'),
  e('sensor.sensor_porta_cozinha_battery', 'd1', 'zha'),
  e('sensor.sensor_porta_cozinha_lqi', 'd1', 'zha'),
  e('light.candeeiro_sala', 'd2', 'zha'),
  e('sensor.candeeiro_sala_lqi', 'd2', 'zha'),
  e('sensor.botao_quarto_battery', 'd3', 'zha'),
  e('sensor.botao_quarto_voltage', 'd3', 'zha'),
  e('sensor.desativada_de_origem', 'd3', 'zha', { disabled_by: 'integration' }),
  // Zigbee2MQTT (chega como mqtt)
  e('climate.valvula_radiador', 'd4', 'mqtt'),
  e('sensor.valvula_radiador_battery', 'd4', 'mqtt'),
  e('sensor.valvula_radiador_linkquality', 'd4', 'mqtt'),
  e('light.candeeiro_varanda', 'd5', 'mqtt'),
  e('sensor.candeeiro_varanda_linkquality', 'd5', 'mqtt'),
  // Z-Wave
  e('switch.tomada_garagem', 'd6', 'zwave_js'),
  e('sensor.tomada_garagem_voltage', 'd6', 'zwave_js'),
  e('binary_sensor.sensor_fumo', 'd7', 'zwave_js'),
  e('sensor.sensor_fumo_battery', 'd7', 'zwave_js'),
  // Matter
  e('switch.interruptor_matter', 'd8', 'matter'),
  // BLE
  e('sensor.termometro_quarto_temperature', 'd9', 'xiaomi_ble'),
  e('sensor.termometro_quarto_battery', 'd9', 'xiaomi_ble'),
  e('sensor.termometro_quarto_signal_strength', 'd9', 'xiaomi_ble'),
  // Zigbee sem resposta
  e('binary_sensor.comando_porta_garagem', 'd10', 'zha'),
  e('sensor.comando_porta_garagem_battery', 'd10', 'zha'),
];

const s = (entity_id, state, attributes = {}) => ({
  entity_id, state, attributes, last_changed: new Date().toISOString(),
});

export function estadosIniciais() {
  const bat = (n) => ({ device_class: 'battery', unit_of_measurement: '%', state_class: 'measurement' });
  const lista = [
    s('binary_sensor.sensor_porta_cozinha', 'off', { device_class: 'door', friendly_name: 'Sensor porta cozinha' }),
    s('sensor.sensor_porta_cozinha_battery', '8', { ...bat(), friendly_name: 'Sensor porta cozinha Battery' }),
    s('sensor.sensor_porta_cozinha_lqi', '186', { friendly_name: 'Sensor porta cozinha LQI' }),

    s('light.candeeiro_sala', 'on', { friendly_name: 'Candeeiro sala' }),
    s('sensor.candeeiro_sala_lqi', '52', { friendly_name: 'Candeeiro sala LQI' }),

    s('sensor.botao_quarto_battery', '64', { ...bat(), friendly_name: 'Botão quarto Battery' }),
    s('sensor.botao_quarto_voltage', '2.95', { device_class: 'voltage', unit_of_measurement: 'V', friendly_name: 'Botão quarto Voltage' }),

    s('climate.valvula_radiador', 'heat', { friendly_name: 'Válvula radiador' }),
    s('sensor.valvula_radiador_battery', '22', { ...bat(), friendly_name: 'Válvula radiador Battery' }),
    s('sensor.valvula_radiador_linkquality', '31', { friendly_name: 'Válvula radiador Linkquality' }),

    s('light.candeeiro_varanda', 'off', { friendly_name: 'Candeeiro varanda' }),
    s('sensor.candeeiro_varanda_linkquality', '142', { friendly_name: 'Candeeiro varanda Linkquality' }),

    s('switch.tomada_garagem', 'on', { friendly_name: 'Tomada garagem' }),
    s('sensor.tomada_garagem_voltage', '231.4', { device_class: 'voltage', unit_of_measurement: 'V', friendly_name: 'Tomada garagem Voltage' }),

    s('binary_sensor.sensor_fumo', 'off', { device_class: 'smoke', friendly_name: 'Sensor fumo' }),
    s('sensor.sensor_fumo_battery', '91', { ...bat(), friendly_name: 'Sensor fumo Battery' }),

    s('switch.interruptor_matter', 'off', { friendly_name: 'Interruptor Matter' }),

    s('sensor.termometro_quarto_temperature', '21.4', { device_class: 'temperature', unit_of_measurement: '°C', friendly_name: 'Termómetro quarto Temperature' }),
    s('sensor.termometro_quarto_battery', '47', { ...bat(), friendly_name: 'Termómetro quarto Battery' }),
    s('sensor.termometro_quarto_signal_strength', '-94', { device_class: 'signal_strength', unit_of_measurement: 'dBm', friendly_name: 'Termómetro quarto Signal strength' }),

    // Sem resposta de proposito
    s('binary_sensor.comando_porta_garagem', 'unavailable', { friendly_name: 'Comando porta garagem' }),
    s('sensor.comando_porta_garagem_battery', 'unavailable', { ...bat(), friendly_name: 'Comando porta garagem Battery' }),
  ];
  return Object.fromEntries(lista.map((x) => [x.entity_id, x]));
}
