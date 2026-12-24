// Home Assistant de mentira, so para desenvolver e testar a app sem mexer no real.
// Implementa /auth/authorize, /auth/token e /api/websocket com dados de exemplo.
//   node mock/servidor-ha.mjs [porta]
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { DISPOSITIVOS, ENTIDADES, AREAS, estadosIniciais } from './dados.mjs';

const PORTA = Number(process.argv[2] || 8123);
const VERSAO = '2026.12.0';
const codigos = new Map();          // code -> { clientId, challenge }
const tokens = new Set(['token-de-longa-duracao-de-teste']);
const refresh = new Map();
let estados = estadosIniciais();

const sha256b64url = async (s) => {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Buffer.from(d).toString('base64url');
};

const servidor = http.createServer(async (req, res) => {
  const u = new URL(req.url, `http://${req.headers.host}`);

  // CORS: SO neste servidor de teste, para dar para correr a app num browser.
  // O Home Assistant a serio NAO manda estes cabecalhos, e e por isso que a
  // app faz os pedidos de token por fora da WebView (Electron / CapacitorHttp).
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  // Pagina de login: mostra um botao que devolve o codigo ao redirect_uri.
  if (u.pathname === '/auth/authorize') {
    const { client_id, redirect_uri, state, code_challenge } = Object.fromEntries(u.searchParams);
    const ci = new URL(client_id), ru = new URL(redirect_uri);
    if (ci.host !== ru.host) {       // a mesma regra que o HA aplica
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('client_id e redirect_uri têm de partilhar host e porta.');
    }
    const codigo = 'cod_' + Math.random().toString(36).slice(2);
    codigos.set(codigo, { clientId: client_id, challenge: code_challenge });
    const destino = `${redirect_uri}${redirect_uri.includes('?') ? '&' : '?'}code=${codigo}&state=${encodeURIComponent(state)}`;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(`<!DOCTYPE html><html lang="pt"><meta charset="utf-8">
      <title>Entrar - Home Assistant (teste)</title>
      <body style="font:16px system-ui;max-width:380px;margin:60px auto;padding:0 20px">
      <h2>Home Assistant (teste)</h2>
      <p>Isto é um servidor de teste. Carrega para entrar.</p>
      <p><input placeholder="utilizador" value="sergio" style="width:100%;padding:10px;margin:4px 0">
      <input type="password" placeholder="palavra-passe" value="xxxxxx" style="width:100%;padding:10px;margin:4px 0"></p>
      <p><a id="e" href="${destino}" style="display:block;text-align:center;background:#03a9f4;color:#fff;
        padding:12px;border-radius:8px;text-decoration:none">Entrar</a></p></body></html>`);
  }

  if (u.pathname === '/auth/token' && req.method === 'POST') {
    let corpo = '';
    for await (const c of req) corpo += c;
    const p = new URLSearchParams(corpo);
    const responder = (o, c = 200) => {
      res.writeHead(c, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(o));
    };
    if (p.get('grant_type') === 'authorization_code') {
      const guardado = codigos.get(p.get('code'));
      if (!guardado) return responder({ error: 'invalid_request', error_description: 'Invalid code' }, 400);
      codigos.delete(p.get('code'));
      if (guardado.challenge) {
        const esperado = await sha256b64url(p.get('code_verifier') || '');
        if (esperado !== guardado.challenge) {
          return responder({ error: 'invalid_request', error_description: 'PKCE inválido' }, 400);
        }
      }
      const at = 'at_' + Math.random().toString(36).slice(2);
      const rt = 'rt_' + Math.random().toString(36).slice(2);
      tokens.add(at); refresh.set(rt, true);
      return responder({ access_token: at, refresh_token: rt, expires_in: 1800, token_type: 'Bearer' });
    }
    if (p.get('grant_type') === 'refresh_token') {
      if (!refresh.has(p.get('refresh_token'))) return responder({ error: 'invalid_grant' }, 400);
      const at = 'at_' + Math.random().toString(36).slice(2);
      tokens.add(at);
      return responder({ access_token: at, expires_in: 1800, token_type: 'Bearer' });
    }
    return responder({ error: 'unsupported_grant_type' }, 400);
  }

  res.writeHead(404); res.end('nao encontrado');
});

const wss = new WebSocketServer({ server: servidor, path: '/api/websocket' });
const subscritores = new Set();

wss.on('connection', (ws) => {
  let autenticado = false;
  ws.send(JSON.stringify({ type: 'auth_required', ha_version: VERSAO }));

  ws.on('message', (bruto) => {
    let m; try { m = JSON.parse(bruto); } catch { return; }

    if (m.type === 'auth') {
      if (!tokens.has(m.access_token)) {
        ws.send(JSON.stringify({ type: 'auth_invalid', message: 'Token inválido.' }));
        return ws.close();
      }
      autenticado = true;
      return ws.send(JSON.stringify({ type: 'auth_ok', ha_version: VERSAO }));
    }
    if (!autenticado) return;

    const ok = (result) => ws.send(JSON.stringify({ id: m.id, type: 'result', success: true, result }));
    switch (m.type) {
      case 'config/device_registry/list': return ok(DISPOSITIVOS);
      case 'config/entity_registry/list': return ok(ENTIDADES);
      case 'config/area_registry/list':   return ok(AREAS);
      case 'get_states':                  return ok(Object.values(estados));
      case 'subscribe_events':            subscritores.add(ws); return ok(null);
      default: return ws.send(JSON.stringify({ id: m.id, type: 'result', success: false,
        error: { code: 'unknown_command', message: `Comando ${m.type} não existe.` } }));
    }
  });
  ws.on('close', () => subscritores.delete(ws));
});

// De vez em quando mexe num valor, para se ver a atualizacao em tempo real.
setInterval(() => {
  const alvos = ['sensor.sensor_porta_cozinha_battery', 'sensor.termometro_quarto_signal_strength'];
  const id = alvos[Math.floor(Math.random() * alvos.length)];
  const s = estados[id];
  if (!s) return;
  const delta = Math.random() < 0.5 ? -1 : 1;
  s.state = String(Math.round((Number(s.state) + delta) * 10) / 10);
  s.last_changed = new Date().toISOString();
  const msg = JSON.stringify({ type: 'event', event: { event_type: 'state_changed',
    data: { entity_id: id, new_state: s } } });
  for (const ws of subscritores) { try { ws.send(msg); } catch {} }
}, 3000);

servidor.listen(PORTA, () => {
  console.log(`Home Assistant de teste em http://127.0.0.1:${PORTA}`);
  console.log(`Token de longa duracao para testar: token-de-longa-duracao-de-teste`);
});
