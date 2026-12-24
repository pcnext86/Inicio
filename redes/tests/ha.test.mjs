import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarUrl, urlWebsocket, urlAutorizacao, LigacaoHA } from '../src/ha.js';

test('endereco: aceita as formas que uma pessoa escreve', () => {
  assert.equal(normalizarUrl('192.168.1.50:8123'), 'http://192.168.1.50:8123');
  assert.equal(normalizarUrl('homeassistant.local'), 'http://homeassistant.local:8123');
  assert.equal(normalizarUrl('  homeassistant.local  '), 'http://homeassistant.local:8123');
  assert.equal(normalizarUrl('http://192.168.1.50'), 'http://192.168.1.50:8123');
  assert.equal(normalizarUrl('192.168.1.50:80'), 'http://192.168.1.50',
    'porta escrita manda: a 80 é implícita em http, o que importa é não virar 8123');
  assert.equal(normalizarUrl('https://casa.duckdns.org'), 'https://casa.duckdns.org', 'https fica na 443');
  assert.equal(normalizarUrl('http://ha.local:8123/lovelace'), 'http://ha.local:8123', 'ignora o caminho');
});

test('endereco: recusa lixo com mensagem util', () => {
  assert.throws(() => normalizarUrl(''), /Escreve o endereço/);
  assert.throws(() => normalizarUrl('   '), /Escreve o endereço/);
  assert.throws(() => normalizarUrl('http://'), /não é um endereço válido/);
});

test('websocket: http vira ws e https vira wss', () => {
  assert.equal(urlWebsocket('http://ha.local:8123'), 'ws://ha.local:8123/api/websocket');
  assert.equal(urlWebsocket('https://casa.pt'), 'wss://casa.pt/api/websocket');
});

test('autorizacao: client_id e redirect_uri partilham host e porta', () => {
  const url = new URL(urlAutorizacao({
    base: 'http://ha.local:8123', clientId: 'http://127.0.0.1:8599/',
    redirectUri: 'http://127.0.0.1:8599/callback', estado: 'abc', challenge: 'XYZ',
  }));
  assert.equal(url.origin + url.pathname, 'http://ha.local:8123/auth/authorize');
  const ci = new URL(url.searchParams.get('client_id'));
  const ru = new URL(url.searchParams.get('redirect_uri'));
  assert.equal(ci.host, ru.host, 'é esta igualdade que evita a verificação IndieAuth');
  assert.equal(url.searchParams.get('code_challenge'), 'XYZ');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('state'), 'abc');
});

// --- WebSocket com um duplo -------------------------------------------------

class WSFalso {
  constructor(url) {
    this.url = url; this.readyState = 1; this.enviado = [];
    WSFalso.ultima = this;
    queueMicrotask(() => this.servidor({ type: 'auth_required', ha_version: '2026.12.0' }));
  }
  send(t) {
    this.enviado.push(JSON.parse(t));
    const m = JSON.parse(t);
    if (m.type === 'auth') {
      this.servidor(m.access_token === 'bom'
        ? { type: 'auth_ok', ha_version: '2026.12.0' }
        : { type: 'auth_invalid', message: 'Token inválido.' });
    } else if (m.id) {
      const r = { 'config/device_registry/list': [{ id: 'd1', name: 'X' }],
                  'config/entity_registry/list': [{ entity_id: 'light.x', device_id: 'd1', platform: 'zha' }],
                  'config/area_registry/list': [],
                  'get_states': [{ entity_id: 'light.x', state: 'on', attributes: {} }],
                  'subscribe_events': null }[m.type];
      this.servidor({ id: m.id, type: 'result', success: true, result: r });
    }
  }
  servidor(obj) { this.onmessage?.({ data: JSON.stringify(obj) }); }
  close() { this.readyState = 3; this.onclose?.(); }
}

test('ligacao: handshake completo e carrega registos e estados', async () => {
  const lig = new LigacaoHA({ base: 'http://ha.local:8123', obterToken: async () => 'bom', WebSocketImpl: WSFalso });
  const dados = await new Promise((resolve, reject) => {
    lig.addEventListener('dados', (e) => resolve(e.detail));
    lig.addEventListener('erro', (e) => reject(new Error(e.detail.mensagem)));
    lig.ligar();
  });
  assert.equal(dados.devices.length, 1);
  assert.equal(dados.entities[0].platform, 'zha');
  assert.equal(dados.states['light.x'].state, 'on');
  const tipos = WSFalso.ultima.enviado.map((m) => m.type);
  assert.ok(tipos.includes('subscribe_events'), 'tem de subscrever as alterações');
  lig.fechar();
});

test('ligacao: token recusado avisa e nao fica a tentar', async () => {
  const lig = new LigacaoHA({ base: 'http://ha.local:8123', obterToken: async () => 'mau', WebSocketImpl: WSFalso });
  const erro = await new Promise((resolve) => {
    lig.addEventListener('erro', (e) => resolve(e.detail));
    lig.ligar();
  });
  assert.equal(erro.fatal, true);
  assert.match(erro.mensagem, /inválido/);
  assert.equal(lig.aFechar, true, 'não deve voltar a tentar com um token que o HA recusou');
});

test('ligacao: state_changed atualiza o estado em memoria', async () => {
  const lig = new LigacaoHA({ base: 'http://ha.local:8123', obterToken: async () => 'bom', WebSocketImpl: WSFalso });
  await new Promise((r) => { lig.addEventListener('dados', r); lig.ligar(); });
  WSFalso.ultima.servidor({ type: 'event', event: { event_type: 'state_changed',
    data: { entity_id: 'light.x', new_state: { entity_id: 'light.x', state: 'off', attributes: {} } } } });
  assert.equal(lig.estados['light.x'].state, 'off');
  lig.fechar();
});

test('ligacao: fechar a serio nao agenda nova tentativa', async () => {
  const lig = new LigacaoHA({ base: 'http://ha.local:8123', obterToken: async () => 'bom', WebSocketImpl: WSFalso });
  await new Promise((r) => { lig.addEventListener('dados', r); lig.ligar(); });
  let religou = false;
  lig.addEventListener('desligada', () => { religou = true; });
  lig.fechar();
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(religou, false);
});
