// Home Assistant, só leitura: lista os sensores de temperatura e humidade e lê os valores.
// O endereço e o token ficam neste aparelho (cifrados no Windows), nunca no casa.json, que é partilhado.
import { Capacitor, CapacitorHttp } from '@capacitor/core';

const K = 'climatizacao.ha';
const local = () => { try { return JSON.parse(localStorage.getItem(K)) || {}; } catch { return {}; } };
const win = () => window.casaHA;

export async function config() { if (win()) return win().config(); const c = local(); return { url: c.url || '', temToken: !!c.token }; }
export async function guardar(url, token) {
  if (win()) return win().guardar({ url, token });
  if (!url) { localStorage.removeItem(K); return { url: '', temToken: false }; }
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error('O endereço tem de começar por http:// ou https://.');
  const a = local(), n = { url: u.origin, token: token || (a.url === u.origin ? a.token : undefined) };
  localStorage.setItem(K, JSON.stringify(n));
  return { url: n.url, temToken: !!n.token };
}
async function estados() {
  if (win()) return win().estados();
  const c = local();
  if (!c.url || !c.token) throw new Error('Falta o endereço ou o token do Home Assistant.');
  const headers = { Authorization: 'Bearer ' + c.token }, url = c.url + '/api/states';
  let status, data;
  if (Capacitor.isNativePlatform()) ({ status, data } = await CapacitorHttp.get({ url, headers, connectTimeout: 10000, readTimeout: 10000, disableRedirects: true }));
  else { const r = await fetch(url, { headers, redirect: 'error' }); status = r.status; data = r.ok ? await r.json() : null; }
  if (status === 401) throw new Error('O Home Assistant recusou o token.');
  if (status !== 200) throw new Error('O Home Assistant respondeu ' + status + '.');
  return typeof data === 'string' ? JSON.parse(data) : data;
}
export async function sensores() { return filtrar(await estados()); }

/** Só sensores de temperatura e humidade: [{id, nome, tipo, valor (número ou null), unidade}] */
export function filtrar(lista) {
  return (Array.isArray(lista) ? lista : []).filter((e) => /^sensor\./.test(e.entity_id) && ['temperature', 'humidity'].includes(e.attributes?.device_class)).map((e) => {
    const u = e.attributes.unit_of_measurement || '', v = e.state === '' || e.state == null ? NaN : Number(e.state);
    const f = /F/.test(u);
    return { id: e.entity_id, nome: e.attributes.friendly_name || e.entity_id, tipo: e.attributes.device_class === 'humidity' ? 'humidade' : 'temperatura', valor: Number.isFinite(v) ? Math.round((f ? ((v - 32) * 5) / 9 : v) * 10) / 10 : null, unidade: f ? '°C' : u };
  }).sort((a, b) => a.nome.localeCompare(b.nome));
}
const norm = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Sensores cujo nome contém o nome da divisão, se só houver um. */
export function sugerir(divisao, tipo, lista) {
  const n = norm(divisao.nome || divisao.id);
  if (n.length < 2) return null;
  const c = lista.filter((s) => s.tipo === tipo && ` ${norm(s.nome)} ${norm(s.id)} `.includes(` ${n} `));
  return c.length === 1 ? c[0].id : null;
}
