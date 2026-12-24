// Modelo: transforma os registos do Home Assistant numa lista de dispositivos
// normalizada, com protocolo, qualidade de sinal e estado de energia.
// Funcoes puras, sem rede nem DOM: e isto que os testes cobrem.

// --- protocolos -------------------------------------------------------------

export const PROTOCOLOS = {
  zigbee:     { nome: 'Zigbee (ZHA)',  icone: 'zigbee' },
  zigbee2mqtt:{ nome: 'Zigbee2MQTT',   icone: 'zigbee' },
  matter:     { nome: 'Matter',        icone: 'matter' },
  zwave:      { nome: 'Z-Wave',        icone: 'zwave'  },
  ble:        { nome: 'Bluetooth LE',  icone: 'ble'    },
  outro:      { nome: 'Outro',         icone: 'outro'  },
};

// Integracoes que falam Bluetooth LE. Lista explicita: e mais fiavel do que
// adivinhar, e um dominio que falte aparece como "outro" em vez de dar erro.
export const DOMINIOS_BLE = new Set([
  'bthome', 'xiaomi_ble', 'govee_ble', 'switchbot', 'oralb', 'inkbird',
  'qingping', 'sensorpush', 'thermopro', 'moat', 'ruuvitag_ble', 'airthings_ble',
  'aranet', 'ld2410_ble', 'ibeacon', 'private_ble_device', 'yalexs_ble',
  'melnor', 'kegtron', 'led_ble', 'snooz', 'eq3btsmart', 'medcom_ble',
  'tilt_ble', 'bluemaestro', 'am43', 'fjaraskupan', 'gardena_bluetooth',
  'mopeka', 'leaone', 'bluetooth_le_tracker', 'improv_ble', 'husqvarna_automower_ble',
]);

const POR_PLATAFORMA = { zha: 'zigbee', matter: 'matter', zwave_js: 'zwave' };

/** Descobre o protocolo de um dispositivo a partir das plataformas das suas entidades. */
export function protocoloDe(plataformas, entidades = []) {
  for (const p of plataformas) {
    if (POR_PLATAFORMA[p]) return POR_PLATAFORMA[p];
    if (DOMINIOS_BLE.has(p)) return 'ble';
  }
  // Zigbee2MQTT chega como MQTT: so da para distinguir pelas entidades que cria.
  if (plataformas.includes('mqtt') &&
      entidades.some((e) => /_linkquality$/.test(e))) return 'zigbee2mqtt';
  return 'outro';
}

// --- qualidade de sinal -----------------------------------------------------

/** LQI (0-255) para percentagem. */
export function lqiParaPercentagem(lqi) {
  if (lqi == null || Number.isNaN(lqi)) return null;
  return Math.max(0, Math.min(100, Math.round((lqi / 255) * 100)));
}

/** RSSI em dBm para percentagem. -100 dBm ou pior = 0%, -40 dBm ou melhor = 100%. */
export function rssiParaPercentagem(dbm) {
  if (dbm == null || Number.isNaN(dbm)) return null;
  return Math.max(0, Math.min(100, Math.round(((dbm + 100) / 60) * 100)));
}

/** Classifica uma percentagem de sinal. */
export function classeSinal(pct) {
  if (pct == null) return 'desconhecido';
  if (pct < 25) return 'mau';
  if (pct < 50) return 'fraco';
  if (pct < 75) return 'razoavel';
  return 'bom';
}

// --- energia ----------------------------------------------------------------

/**
 * Le o estado de energia de um dispositivo a partir das suas entidades.
 * Devolve { tipo, nivel, aCarregar, fraca, tensao, classe }.
 *   tipo: 'bateria' | 'rede' | 'desconhecido'
 * Nota: o Home Assistant nem sempre diz como um dispositivo e alimentado.
 * Aqui a regra e: se ha qualquer indicio de bateria (nivel, aviso de bateria
 * fraca, carregamento ou tensao baixa) e porque tem bateria; se o dispositivo
 * tem entidades mas nenhum desses indicios, assume-se alimentacao pela rede.
 */
export function energiaDe(ents) {
  let nivel = null, fraca = null, aCarregar = null, tensao = null;
  // Um dispositivo a pilhas que esta sem resposta nao da valores, mas continua
  // a ter o sensor de bateria. Sem isto apareceria como "ligado a corrente",
  // que e mentira logo no dispositivo sobre o qual interessa saber.
  let temSensorBateria = false;

  for (const e of ents) {
    if ((e.deviceClass === 'battery' && (e.dominio === 'sensor' || e.dominio === 'binary_sensor'))
        || /_battery(_level)?$/.test(e.entityId || '')) temSensorBateria = true;
    const dc = e.deviceClass;
    const v = Number.parseFloat(e.estado);
    if (e.dominio === 'sensor' && dc === 'battery' && Number.isFinite(v)) {
      // Se houver mais do que um, fica o mais baixo: e o que interessa saber.
      nivel = nivel == null ? v : Math.min(nivel, v);
    } else if (e.dominio === 'binary_sensor' && dc === 'battery') {
      fraca = e.estado === 'on';            // 'on' = bateria fraca
    } else if (e.dominio === 'binary_sensor' && dc === 'battery_charging') {
      aCarregar = e.estado === 'on';
    } else if (e.dominio === 'sensor' && dc === 'voltage' && Number.isFinite(v) && v > 0 && v <= 10) {
      // Tensao baixa = pilha. Uma tomada mede 230 V e nao entra aqui.
      tensao = tensao == null ? v : Math.min(tensao, v);
    }
  }

  const temBateria = temSensorBateria || nivel != null || fraca != null || aCarregar != null || tensao != null;
  const tipo = temBateria ? 'bateria' : (ents.length > 0 ? 'rede' : 'desconhecido');
  // So faz sentido classificar bateria em quem tem bateria: um candeeiro ligado
  // a rede nao e uma "bateria desconhecida", e um dispositivo sem problema nenhum.
  const classe = temBateria ? classeBateria(nivel, fraca) : tipo;
  return { tipo, nivel, fraca, aCarregar, tensao, classe };
}

/** Classifica o estado da bateria: critica / fraca / media / boa. */
export function classeBateria(nivel, fraca) {
  if (fraca === true) return 'critica';
  if (nivel == null) return fraca === false ? 'boa' : 'desconhecida';
  if (nivel <= 10) return 'critica';
  if (nivel <= 25) return 'fraca';
  if (nivel <= 50) return 'media';
  return 'boa';
}

// --- montagem ---------------------------------------------------------------

// Ordem de atencao: quem precisa de pilhas novas primeiro, quem nao tem pilhas no fim.
const PESO_BATERIA = {
  critica: 0, fraca: 1, media: 2, desconhecida: 3, boa: 4, rede: 5, desconhecido: 6,
};

/**
 * Junta registos de dispositivos, entidades, areas e estados numa lista pronta a mostrar.
 * @param {{devices:Array, entities:Array, areas:Array, states:Object}} dados
 */
export function montarDispositivos({ devices = [], entities = [], areas = [], states = {} }) {
  const areaPorId = new Map(areas.map((a) => [a.area_id, a.name]));
  const entsPorDispositivo = new Map();

  for (const er of entities) {
    if (!er.device_id || er.disabled_by) continue;
    const st = states[er.entity_id];
    const lista = entsPorDispositivo.get(er.device_id) || [];
    lista.push({
      entityId: er.entity_id,
      dominio: er.entity_id.split('.')[0],
      plataforma: er.platform,
      estado: st ? st.state : 'unavailable',
      deviceClass: st?.attributes?.device_class ?? er.original_device_class ?? null,
      unidade: st?.attributes?.unit_of_measurement ?? null,
      nome: st?.attributes?.friendly_name ?? er.entity_id,
      atualizado: st?.last_changed ?? null,
    });
    entsPorDispositivo.set(er.device_id, lista);
  }

  const out = [];
  for (const d of devices) {
    const ents = entsPorDispositivo.get(d.id) || [];
    if (ents.length === 0) continue;                   // dispositivo sem entidades ativas
    const plataformas = [...new Set(ents.map((e) => e.plataforma))];
    const protocolo = protocoloDe(plataformas, ents.map((e) => e.entityId));

    out.push({
      id: d.id,
      nome: d.name_by_user || d.name || '(sem nome)',
      area: d.area_id ? (areaPorId.get(d.area_id) || null) : null,
      fabricante: d.manufacturer || null,
      modelo: d.model || null,
      viaDispositivo: d.via_device_id || null,
      protocolo,
      protocoloNome: PROTOCOLOS[protocolo].nome,
      sinal: sinalDe(ents),
      energia: energiaDe(ents),
      disponivel: ents.some((e) => e.estado !== 'unavailable' && e.estado !== 'unknown'),
      entidades: ents,
    });
  }
  return out;
}

/** Extrai a melhor medida de sinal disponivel num dispositivo. */
export function sinalDe(ents) {
  let lqi = null, rssi = null;
  for (const e of ents) {
    const v = Number.parseFloat(e.estado);
    if (!Number.isFinite(v)) continue;
    if (/_lqi$|_linkquality$/.test(e.entityId)) lqi = lqi == null ? v : Math.min(lqi, v);
    else if (e.deviceClass === 'signal_strength' && e.unidade === 'dBm') rssi = rssi == null ? v : Math.min(rssi, v);
    else if (/_rssi$/.test(e.entityId)) rssi = rssi == null ? v : Math.min(rssi, v);
  }
  if (lqi != null) {
    const pct = lqiParaPercentagem(lqi);
    return { tipo: 'lqi', valor: lqi, texto: `LQI ${lqi}`, percentagem: pct, classe: classeSinal(pct) };
  }
  if (rssi != null) {
    const pct = rssiParaPercentagem(rssi);
    return { tipo: 'rssi', valor: rssi, texto: `${rssi} dBm`, percentagem: pct, classe: classeSinal(pct) };
  }
  return { tipo: null, valor: null, texto: '—', percentagem: null, classe: 'desconhecido' };
}

/** Ordena: baterias mais criticas primeiro, depois sinal pior, depois nome. */
export function ordenarPorCriticidade(lista) {
  return [...lista].sort((a, b) => {
    const pa = PESO_BATERIA[a.energia.classe] ?? 5;
    const pb = PESO_BATERIA[b.energia.classe] ?? 5;
    if (pa !== pb) return pa - pb;
    const na = a.energia.nivel ?? 999, nb = b.energia.nivel ?? 999;
    if (na !== nb) return na - nb;
    const sa = a.sinal.percentagem ?? 999, sb = b.sinal.percentagem ?? 999;
    if (sa !== sb) return sa - sb;
    return a.nome.localeCompare(b.nome, 'pt');
  });
}

/** Conta dispositivos por protocolo. */
export function resumoPorProtocolo(lista) {
  const r = {};
  for (const k of Object.keys(PROTOCOLOS)) r[k] = { total: 0, bateria: 0, indisponiveis: 0, criticos: 0 };
  for (const d of lista) {
    const e = r[d.protocolo];
    e.total++;
    if (d.energia.tipo === 'bateria') e.bateria++;
    if (!d.disponivel) e.indisponiveis++;
    if (d.energia.classe === 'critica') e.criticos++;
  }
  return r;
}
