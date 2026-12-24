// O que muda entre o .exe (Electron) e o .apk/browser (Capacitor).
// O resto da app so fala com este modulo, nunca diretamente com a plataforma.
import { gerarPkce, urlAutorizacao, trocarCodigo } from './ha.js';

/**
 * Faz pedidos HTTP por fora da WebView, para o CORS do Home Assistant nao
 * os bloquear. Em Windows passa pelo processo do Electron; em Android o
 * CapacitorHttp ja substitui o fetch da pagina por um pedido nativo.
 */
export function transporte(url, opcoes) {
  if (noElectron()) return window.redes.pedirHttp(url, opcoes);
  return fetch(url, opcoes);
}

const CHAVE = 'redes.credenciais';
const CHAVE_LOGIN = 'redes.login-em-curso';

const noElectron = () => typeof window !== 'undefined' && !!window.redes?.login;

/** Guarda e le as credenciais (endereco + tokens). */
export const cofre = {
  async ler() {
    if (noElectron()) return window.redes.lerCredenciais();
    try { return JSON.parse(localStorage.getItem(CHAVE) || 'null'); } catch { return null; }
  },
  async gravar(c) {
    if (noElectron()) return window.redes.gravarCredenciais(c);
    localStorage.setItem(CHAVE, JSON.stringify(c));
  },
  async apagar() {
    if (noElectron()) return window.redes.gravarCredenciais(null);
    localStorage.removeItem(CHAVE);
  },
};

/** Identidade da app perante o Home Assistant. */
export function identidade() {
  if (noElectron()) {
    // No Windows a app abre um servidor so para receber a resposta do login.
    // client_id e redirect_uri partilham host e porta, que e o que o HA exige
    // para nao ir procurar um ficheiro de verificacao num site nosso.
    return { clientId: 'http://127.0.0.1:8599/', redirectUri: 'http://127.0.0.1:8599/callback' };
  }
  const o = location.origin;                     // https://localhost no Android
  return { clientId: o + '/', redirectUri: o + '/index.html' };
}

/**
 * Faz o utilizador entrar na conta do Home Assistant dele.
 * Windows: abre uma janela de login e espera pelo codigo.
 * Android/browser: sai para a pagina de login do HA e volta com o codigo no endereco.
 */
export async function entrar(base) {
  const { clientId, redirectUri } = identidade();
  const pkce = await gerarPkce();
  const estado = Math.random().toString(36).slice(2) + Date.now().toString(36);
  const url = urlAutorizacao({ base, clientId, redirectUri, estado, challenge: pkce.challenge });

  if (noElectron()) {
    const r = await window.redes.login({ url, estado, porta: 8599 });
    if (r.erro) throw new Error(r.erro);
    return trocarCodigo({ base, clientId, codigo: r.codigo, verifier: pkce.verifier, transporte });
  }

  sessionStorage.setItem(CHAVE_LOGIN, JSON.stringify({ base, estado, verifier: pkce.verifier }));
  location.href = url;
  await new Promise(() => {});                   // a pagina vai embora
}

/**
 * Chamado no arranque: se viemos de um login, troca o codigo por um token.
 * Devolve null quando nao ha login em curso.
 */
export async function concluirLogin() {
  if (noElectron() === false && typeof location !== 'undefined') {
    const p = new URLSearchParams(location.search);
    const codigo = p.get('code');
    if (!codigo) return null;

    const guardado = sessionStorage.getItem(CHAVE_LOGIN);
    sessionStorage.removeItem(CHAVE_LOGIN);
    limparEndereco();
    if (!guardado) throw new Error('Login fora de prazo. Tenta outra vez.');

    const { base, estado, verifier } = JSON.parse(guardado);
    if (p.get('state') !== estado) throw new Error('A resposta do login não corresponde ao pedido. Tenta outra vez.');

    const { clientId } = identidade();
    const tokens = await trocarCodigo({ base, clientId, codigo, verifier, transporte });
    return { base, tokens };
  }
  return null;
}

function limparEndereco() {
  try { history.replaceState(null, '', location.pathname); } catch {}
}

/** Abre um endereco fora da app (o browser do sistema). */
export function abrirFora(url) {
  if (noElectron()) return window.redes.abrirFora(url);
  window.open(url, '_blank', 'noopener');
}

export const plataforma = noElectron() ? 'windows' : 'android';

/**
 * No Android a janela da app so pode navegar para os enderecos declarados em
 * allowNavigation (capacitor.config.json). Se o Home Assistant estiver fora
 * dessa lista, o login abre no browser e nunca volta - uma falha silenciosa.
 * Esta funcao repete a lista para podermos avisar antes de tentar.
 * Tem de ser mantida a par do capacitor.config.json.
 */
const PADROES_NAVEGACAO = [
  /^homeassistant\.local$/i, /\.local$/i, /^localhost$/i, /^127\./,
  /^10\./, /^192\.168\./, /^172\.(1[6-9]|2\d|3[01])\./,
  /\.duckdns\.org$/i, /\.nabu\.casa$/i,
];

export function navegacaoPermitida(base) {
  if (noElectron()) return true;          // no Windows a app abre a sua propria janela
  let host;
  try { host = new URL(base).hostname; } catch { return true; }
  return PADROES_NAVEGACAO.some((r) => r.test(host));
}
