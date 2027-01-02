// Luzes reais: ligação ao Home Assistant. Desligada de origem. Só manda ligar e desligar às luzes da casa, uma de cada vez,
// e carregar no botão de reiniciar de uma Alexa ou de um aparelho de rede, depois de a pessoa dizer que sim.
// A pessoa entra na página do próprio Home Assistant: a senha nunca passa por aqui. A autorização fica só neste aparelho.
const GAVETA = 'simulador-casa-ha', ESTADO = 'simulador-casa-ha-pedido';
const le = (g, k) => { try { return JSON.parse(g.getItem(k)); } catch { return null; } }, poe = (g, k, v) => { try { v == null ? g.removeItem(k) : g.setItem(k, JSON.stringify(v)); } catch { /* só nesta vez */ } };
/** Só se pode mandar numa entidade que o modelo da casa diz ser uma luz (lâmpada ou fita), e só do tipo light ou switch. */
export const podeMandar = (M, e) => typeof e === 'string' && /^(light|switch)\.[a-z0-9_]+$/.test(e) && M.aparelhos.some((a) => a.entidade === e && (a.tipo === 'lampada' || a.tipo === 'fita')) && !M.aparelhos.some((a) => a.entidade === e && a.tipo !== 'lampada' && a.tipo !== 'fita') && !M.aparelhos.some((a) => (a.canais || []).some((c) => c.entidade === e));
export const entidades = (M) => [...new Set(M.aparelhos.map((a) => a.entidade).filter((e) => podeMandar(M, e)))];
/** O botão do Home Assistant que faz isto a este aparelho; null se o modelo da casa não o tiver. */
export const ACOES = ['reiniciar', 'desligar', 'ligar'];
export const botaoDe = (M, a, qual) => { const e = a?.acoes?.[qual]; return ACOES.includes(qual) && M.aparelhos.includes(a) && /^(alexa|ap|redesw|gateway|router)$/.test(a.tipo) && typeof e === 'string' && /^button\.[a-z0-9_]+$/.test(e) ? e : null; };
/** O próprio Home Assistant, se o modelo da casa disser em que servidor corre: só se reinicia o programa. */
export const ehHA = (M, a) => a?.sistema === 'ha' && M.aparelhos.some((x) => x.dentro?.includes(a));
/** A televisão que se pode ligar e desligar: só a que o modelo da casa marca em «comando». */
export const tvDe = (M, a) => (a?.tipo === 'tv' && M.aparelhos.includes(a) && /^(media_player|remote)\.[a-z0-9_]+$/.test(a.comando || '') ? a.comando : null);
/** Tudo o que se fica a ver: as luzes, os botões (para saber se respondem) e o que se mostra nas informações. */
export const aVer = (M) => [...new Set([...entidades(M), ...M.aparelhos.flatMap((a) => [...ACOES.map((q) => botaoDe(M, a, q)), ...Object.values(a.infoHA || {}), a.camara, tvDe(M, a)]).filter((e) => /^(camera|media_player|remote|button|sensor|binary_sensor|device_tracker)\.[a-z0-9_]+$/.test(e || ''))].concat(entidades(M)))];
/** «homeassistant.local» ou «192.168.1.20:8123» passa a endereço completo; null se não for da rede de casa nem https. */
export function endereco(t) {
  t = String(t || '').trim(); if (!t) return null; if (!/^https?:\/\//i.test(t)) t = 'http://' + t; let u; try { u = new URL(t); } catch { return null; } if (u.username || u.password) return null;
  const h = u.hostname, casa = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.)[\d.]+$/.test(h) || h.endsWith('.local') || !h.includes('.'); if (u.protocol === 'http:' && !casa) return null; if (u.protocol === 'http:' && !u.port && !/:80(\/|$)/.test(t)) u.port = '8123'; return u.origin;
}

export class HA {
  /** muda(estados) é chamado sempre que chega o estado de uma luz; avisa(fase) quando a ligação muda. */
  constructor({ muda, avisa }) { Object.assign(this, { muda, avisa, fase: 'parado', estados: new Map(), espera: new Map(), n: 0, ws: null, lista: [] }); this.conta = le(localStorage, GAVETA); }
  get autorizado() { return !!this.conta?.refresh; }
  get base() { return this.conta?.base || null; }
  cliente() { return location.origin + '/'; }
  podeEntrar() { return /^https?:$/.test(location.protocol); }
  entrar(base) { const estado = Array.from(crypto.getRandomValues(new Uint8Array(16)), (x) => x.toString(16).padStart(2, '0')).join(''); poe(localStorage, ESTADO, { estado, base }); window.APP?.casaHA?.(base); location.href = `${base}/auth/authorize?` + new URLSearchParams({ response_type: 'code', client_id: this.cliente(), redirect_uri: this.cliente(), state: estado }); }
  /** No regresso da página do Home Assistant troca o código por uma autorização. true se entrou, false se falhou, null se não havia regresso. */
  async regresso() {
    const q = new URLSearchParams(location.search), code = q.get('code'), p = le(localStorage, ESTADO); if (!q.has('state')) return null; history.replaceState(null, '', location.pathname); poe(localStorage, ESTADO, null); if (!code || !p || p.estado !== q.get('state')) return false;
    try { const t = await this.pede(p.base, { grant_type: 'authorization_code', code }); if (!t.refresh_token) return false; this.conta = { base: p.base, refresh: t.refresh_token }; poe(localStorage, GAVETA, this.conta); this.acesso = [t.access_token, Date.now() + (t.expires_in - 60) * 1000]; return true; } catch { return false; }
  }
  async pede(base, d) { const c = new AbortController(), t = setTimeout(() => c.abort(), 10000); try { const r = await fetch(base + '/auth/token', { method: 'POST', body: new URLSearchParams({ ...d, client_id: this.cliente() }), signal: c.signal }); if (r.status === 400 || r.status === 403) throw Object.assign(new Error('recusado'), { recusado: true }); if (!r.ok) throw new Error(String(r.status)); return await r.json(); } finally { clearTimeout(t); } }
  async chave() { if (this.acesso && Date.now() < this.acesso[1]) return this.acesso[0]; const t = await this.pede(this.conta.base, { grant_type: 'refresh_token', refresh_token: this.conta.refresh }); this.acesso = [t.access_token, Date.now() + (t.expires_in - 60) * 1000]; return t.access_token; }
  passa(f) { if (this.fase !== f) { this.fase = f; this.avisa(f); } }
  liga(lista) { this.lista = lista; this.quer = true; this.tenta = 0; window.APP?.casaHA?.(this.conta.base); this.abre(); }
  desliga() { this.quer = false; clearTimeout(this.outra); this.fecha(); this.estados.clear(); this.passa('parado'); }
  fecha() { clearInterval(this.pulso); const w = this.ws; this.ws = null; if (w) { w.onclose = w.onmessage = w.onerror = null; try { w.close(); } catch { /* já estava */ } } for (const p of this.espera.values()) { clearTimeout(p.t); p.nao(new Error('sem ligação')); } this.espera.clear(); }
  caiu() { this.fecha(); if (!this.quer) return; this.passa('sem ligação'); clearTimeout(this.outra); this.outra = setTimeout(() => this.abre(), Math.min(30000, 1000 * 2 ** this.tenta++)); }
  async abre() {
    const vez = this.vez = (this.vez || 0) + 1; this.fecha(); if (this.fase !== 'sem ligação') this.passa('a ligar'); let chave; try { chave = await this.chave(); } catch (e) { if (vez !== this.vez || !this.quer) return; if (e.recusado) { this.esquece(); this.passa('recusado'); return; } return this.caiu(); }
    if (vez !== this.vez || !this.quer) return; let w; try { w = this.ws = new WebSocket(this.conta.base.replace(/^http/, 'ws') + '/api/websocket'); } catch { return this.caiu(); } this.visto = Date.now();
    this.pulso = setInterval(() => { if (Date.now() - this.visto > 35000) return this.caiu(); if (this.fase === 'ligado') this.diz({ type: 'ping' }).catch(() => {}); }, 12000); w.onclose = w.onerror = () => this.caiu();
    w.onmessage = (ev) => { this.visto = Date.now(); let l; try { l = JSON.parse(ev.data); } catch { return; } for (const m of Array.isArray(l) ? l : [l]) this.chega(m, chave); };
  }
  chega(m, chave) {
    if (m.type === 'auth_required') return this.ws.send(JSON.stringify({ type: 'auth', access_token: chave })); if (m.type === 'auth_invalid') { this.acesso = null; return this.caiu(); }
    if (m.type === 'auth_ok') { this.diz({ type: 'subscribe_entities', entity_ids: this.lista }).then(() => { this.tenta = 0; this.passa('ligado'); }, () => this.caiu()); return; }
    if (m.type === 'pong' || m.type === 'result') { const p = this.espera.get(m.id); if (!p) return; this.espera.delete(m.id); clearTimeout(p.t); m.type === 'pong' || m.success ? p.sim(m.result) : p.nao(new Error(m.error?.message || 'recusado')); return; }
    if (m.type !== 'event' || !m.event) return; const { a, c, r } = m.event, guarda = (e, x) => { if (!this.lista.includes(e)) return; const v = this.estados.get(e) || {}; if (x.s !== undefined) v.s = x.s; if (x.a && 'brightness' in x.a) v.b = x.a.brightness; if (x.a && typeof x.a.entity_picture === 'string' && x.a.entity_picture.startsWith('/api/')) v.p = x.a.entity_picture; this.estados.set(e, v); };
    for (const [e, x] of Object.entries(a || {})) guarda(e, x); for (const [e, x] of Object.entries(c || {})) if (x['+']) guarda(e, x['+']); for (const e of r || []) guarda(e, { s: 'unavailable' }); this.muda(this.estados);
  }
  diz(m) { return new Promise((sim, nao) => { if (this.ws?.readyState !== 1) return nao(new Error('sem ligação')); const id = ++this.n; this.espera.set(id, { sim, nao, t: setTimeout(() => { this.espera.delete(id); nao(new Error('sem resposta')); }, 8000) }); this.ws.send(JSON.stringify({ id, ...m })); }); }
  /** Carrega no botão de um aparelho (reiniciar, desligar, ligar). Só se chama depois da pergunta. */
  carrega(M, a, qual) { const e = botaoDe(M, a, qual); if (this.fase !== 'ligado') return Promise.reject(new Error('sem ligação')); if (ehHA(M, a) && qual === 'reiniciar') return this.diz({ type: 'call_service', domain: 'homeassistant', service: 'restart' }); if (!e || !this.lista.includes(e)) return Promise.reject(new Error('sem botão')); return this.diz({ type: 'call_service', domain: 'button', service: 'press', target: { entity_id: e } }); }
  /** Ligar ou desligar a televisão. Só se chama pelo botão da janela dela. */
  tv(M, a, ligar) { const e = tvDe(M, a); if (this.fase !== 'ligado') return Promise.reject(new Error('sem ligação')); if (!e || !this.lista.includes(e)) return Promise.reject(new Error('sem comando')); return this.diz({ type: 'call_service', domain: e.split('.')[0], service: ligar ? 'turn_on' : 'turn_off', target: { entity_id: e } }); }
  /** Ligar ou apagar uma luz. */
  manda(M, e, ligar) { if (this.fase !== 'ligado') return Promise.reject(new Error('sem ligação')); if (!podeMandar(M, e) || !this.lista.includes(e)) return Promise.reject(new Error('não é uma luz')); return this.diz({ type: 'call_service', domain: e.split('.')[0], service: ligar ? 'turn_on' : 'turn_off', target: { entity_id: e } }); }
  esquece() { const c = this.conta; this.conta = this.acesso = null; poe(localStorage, GAVETA, c && { base: c.base }); this.conta = c && { base: c.base }; }
  async sair() { const c = this.conta; this.desliga(); this.esquece(); if (c?.refresh) try { await fetch(c.base + '/auth/revoke', { method: 'POST', body: new URLSearchParams({ token: c.refresh }) }); } catch { /* fica por anular no Home Assistant */ } }
}
