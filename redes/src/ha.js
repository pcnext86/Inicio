// Ligacao ao Home Assistant: autenticacao (OAuth2 + PKCE) e WebSocket API.
// Nao toca no DOM. A parte que muda entre Windows e Android esta em window.plataforma.

// --- utilitarios de endereco ------------------------------------------------

/** Normaliza o endereco escrito pelo utilizador: aceita "192.168.1.50:8123". */
export function normalizarUrl(texto) {
  let t = String(texto || '').trim();
  if (!t) throw new Error('Escreve o endereço do Home Assistant.');
  if (!/^https?:\/\//i.test(t)) t = 'http://' + t;
  let u;
  try { u = new URL(t); } catch { throw new Error(`"${texto}" não é um endereço válido.`); }
  // Sem porta escrita e em http: assume a 8123, que e a do Home Assistant.
  // Em https deixa como esta, que e o caso tipico de um proxy na 443.
  const temPortaEscrita = /:\d+(\/|$|\?)/.test(t.replace(/^https?:\/\//i, ''));
  if (!temPortaEscrita && u.protocol === 'http:') u.port = '8123';
  return u.origin;
}

/** Endereco do WebSocket a partir do endereco base. */
export function urlWebsocket(base) {
  const u = new URL(base);
  u.protocol = u.protocol === 'https:' ? 'wss:' : 'ws:';
  u.pathname = '/api/websocket';
  return u.toString();
}

// --- PKCE --------------------------------------------------------------------

function base64url(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Gera o par verifier/challenge para PKCE (S256), como o HA exige em apps nativas. */
export async function gerarPkce() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const verifier = base64url(bytes);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return { verifier, challenge: base64url(digest), metodo: 'S256' };
}

/**
 * Monta o endereco da pagina de login do Home Assistant.
 * client_id e redirect_uri partilham host e porta de proposito: e a condicao
 * que faz o HA aceitar o pedido sem ir buscar um ficheiro a um site nosso.
 */
export function urlAutorizacao({ base, clientId, redirectUri, estado, challenge }) {
  const u = new URL('/auth/authorize', base);
  u.searchParams.set('client_id', clientId);
  u.searchParams.set('redirect_uri', redirectUri);
  u.searchParams.set('state', estado);
  if (challenge) {
    u.searchParams.set('code_challenge', challenge);
    u.searchParams.set('code_challenge_method', 'S256');
  }
  return u.toString();
}

/**
 * Faz o POST ao /auth/token.
 * O pedido tem de sair por fora da WebView: o Home Assistant nao manda
 * cabecalhos de CORS, por isso um fetch feito dentro da pagina seria bloqueado
 * pelo browser. Em Windows vai pelo processo do Electron e em Android pelo
 * CapacitorHttp; ambos entram aqui como `transporte`.
 */
async function pedirToken(base, corpo, transporte) {
  const url = new URL('/auth/token', base).toString();
  const opcoes = {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(corpo).toString(),
  };
  const r = transporte ? await transporte(url, opcoes) : await fetch(url, opcoes);
  const texto = typeof r.text === 'function' ? await r.text() : r.texto;
  let dados;
  try { dados = JSON.parse(texto); } catch { throw new Error(`Resposta inesperada do Home Assistant (${r.status}).`); }
  const ok = r.ok !== undefined ? r.ok : (r.status >= 200 && r.status < 300);
  if (!ok) {
    throw new Error(dados.error_description || dados.error || `O Home Assistant recusou o pedido (${r.status}).`);
  }
  return dados;
}

/** Troca o codigo devolvido pelo login por um token de acesso. */
export function trocarCodigo({ base, clientId, codigo, verifier, transporte }) {
  return pedirToken(base, {
    grant_type: 'authorization_code', code: codigo, client_id: clientId,
    ...(verifier ? { code_verifier: verifier } : {}),
  }, transporte);
}

/** Renova o token de acesso (o de acesso dura 30 minutos). */
export function renovarToken({ base, clientId, refreshToken, transporte }) {
  return pedirToken(base, {
    grant_type: 'refresh_token', refresh_token: refreshToken, client_id: clientId,
  }, transporte);
}

// --- WebSocket ---------------------------------------------------------------

const COMANDOS_REGISTO = [
  ['devices', 'config/device_registry/list'],
  ['entities', 'config/entity_registry/list'],
  ['areas', 'config/area_registry/list'],
];

/**
 * Ligacao ao WebSocket do Home Assistant.
 * Trata do handshake, dos pedidos com id e da subscricao de alteracoes de estado.
 * Reconecta sozinha com espera crescente.
 */
export class LigacaoHA extends EventTarget {
  constructor({ base, obterToken, WebSocketImpl }) {
    super();
    this.base = base;
    this.obterToken = obterToken;          // async () => access_token (ja renovado)
    this.WS = WebSocketImpl || globalThis.WebSocket;
    this.ws = null;
    this.proximoId = 1;
    this.pendentes = new Map();
    this.estados = {};
    this.ligada = false;
    this.aFechar = false;
    this.tentativa = 0;
    this.timerReligar = null;
  }

  aviso(tipo, detalhe) { this.dispatchEvent(new CustomEvent(tipo, { detail: detalhe })); }

  async ligar() {
    this.aFechar = false;
    let token;
    try {
      token = await this.obterToken();
    } catch (e) {
      this.aviso('erro', { fatal: true, mensagem: e.message });
      return;
    }

    const ws = new this.WS(urlWebsocket(this.base));
    this.ws = ws;

    ws.onmessage = (ev) => {
      let m;
      try { m = JSON.parse(ev.data); } catch { return; }

      if (m.type === 'auth_required') { ws.send(JSON.stringify({ type: 'auth', access_token: token })); return; }
      if (m.type === 'auth_invalid') {
        this.aviso('erro', { fatal: true, mensagem: m.message || 'O Home Assistant recusou o acesso.' });
        this.aFechar = true; try { ws.close(); } catch {}
        return;
      }
      if (m.type === 'auth_ok') {
        this.ligada = true; this.tentativa = 0;
        this.aviso('ligada', { versao: m.ha_version });
        this.carregarTudo().catch((e) => this.aviso('erro', { mensagem: e.message }));
        return;
      }
      if (m.type === 'result') {
        const p = this.pendentes.get(m.id);
        if (!p) return;
        this.pendentes.delete(m.id);
        m.success ? p.resolve(m.result) : p.reject(new Error(m.error?.message || 'Pedido recusado.'));
        return;
      }
      if (m.type === 'event' && m.event?.event_type === 'state_changed') {
        const { entity_id, new_state } = m.event.data;
        if (new_state) this.estados[entity_id] = new_state; else delete this.estados[entity_id];
        this.aviso('estado', { entityId: entity_id });
      }
    };

    ws.onclose = () => {
      this.ligada = false;
      for (const p of this.pendentes.values()) p.reject(new Error('Ligação fechada.'));
      this.pendentes.clear();
      if (this.aFechar) return;
      this.aviso('desligada', {});
      // Espera crescente, no maximo 30 s, para nao martelar o servidor.
      const espera = Math.min(30000, 1000 * 2 ** this.tentativa++);
      this.timerReligar = setTimeout(() => this.ligar(), espera);
    };

    ws.onerror = () => { /* o onclose trata da reconexao */ };
  }

  fechar() {
    this.aFechar = true;
    clearTimeout(this.timerReligar);
    try { this.ws?.close(); } catch {}
  }

  pedir(mensagem) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== 1) return reject(new Error('Sem ligação ao Home Assistant.'));
      const id = this.proximoId++;
      // O temporizador tem de ser limpo na resposta: senao fica um handle vivo
      // por cada pedido, o que segura o processo e enche a memoria com o tempo.
      const timer = setTimeout(() => {
        if (this.pendentes.delete(id)) reject(new Error('O Home Assistant não respondeu a tempo.'));
      }, 20000);
      this.pendentes.set(id, {
        resolve: (v) => { clearTimeout(timer); resolve(v); },
        reject: (e) => { clearTimeout(timer); reject(e); },
      });
      this.ws.send(JSON.stringify({ ...mensagem, id }));
    });
  }

  /** Vai buscar registos e estados, e passa a receber alteracoes em tempo real. */
  async carregarTudo() {
    const registos = {};
    for (const [chave, tipo] of COMANDOS_REGISTO) registos[chave] = await this.pedir({ type: tipo });

    const estados = await this.pedir({ type: 'get_states' });
    this.estados = Object.fromEntries(estados.map((s) => [s.entity_id, s]));

    await this.pedir({ type: 'subscribe_events', event_type: 'state_changed' });
    this.aviso('dados', { ...registos, states: this.estados });
  }
}
