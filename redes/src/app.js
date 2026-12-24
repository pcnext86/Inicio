// Arranque da app: liga tudo e trata dos ecras.
import { normalizarUrl, LigacaoHA, renovarToken } from './ha.js';
import { montarDispositivos, ordenarPorCriticidade, resumoPorProtocolo } from './modelo.js';
import { cofre, entrar, concluirLogin, identidade, abrirFora, plataforma, transporte, navegacaoPermitida } from './plataforma.js';
import { vistaResumo, vistaEnergia, vistaProtocolo, cartao } from './ui.js';

const $ = (s) => document.querySelector(s);
const estado = { credenciais: null, ligacao: null, dados: null, lista: [], vista: 'resumo', versao: null };

// --- ecras ------------------------------------------------------------------

function mostrarEcra(nome) {
  for (const e of document.querySelectorAll('.ecra')) e.hidden = e.dataset.ecra !== nome;
}

function erroLigacao(msg) {
  $('#erro').textContent = msg;
  $('#erro').hidden = !msg;
}

function ocupado(sim, texto) {
  $('#entrar').disabled = sim;
  $('#usar-token').disabled = sim;
  $('#estado-ligacao').textContent = texto || '';
}

// --- autenticacao -----------------------------------------------------------

/** Devolve um token de acesso valido, renovando-o quando falta pouco. */
async function tokenValido() {
  const c = estado.credenciais;
  if (!c) throw new Error('Sem credenciais.');
  if (c.tipo === 'token') return c.accessToken;             // token de longa duracao

  const margem = 60_000;
  if (c.expiraEm && Date.now() < c.expiraEm - margem) return c.accessToken;

  const novo = await renovarToken({
    base: c.base, clientId: identidade().clientId, refreshToken: c.refreshToken, transporte,
  });
  c.accessToken = novo.access_token;
  c.expiraEm = Date.now() + (novo.expires_in || 1800) * 1000;
  await cofre.gravar(c);
  return c.accessToken;
}

async function ligar() {
  const lig = new LigacaoHA({ base: estado.credenciais.base, obterToken: tokenValido });
  estado.ligacao = lig;

  lig.addEventListener('ligada', (e) => {
    estado.versao = e.detail.versao;
    $('#ponto').className = 'ponto ok';
    $('#ponto-texto').textContent = 'ligado';
  });
  lig.addEventListener('desligada', () => {
    $('#ponto').className = 'ponto mau';
    $('#ponto-texto').textContent = 'a religar…';
  });
  lig.addEventListener('erro', async (e) => {
    if (!e.detail.fatal) return;
    // Um token recusado nao se resolve a tentar outra vez: volta ao inicio.
    await cofre.apagar();
    estado.credenciais = null;
    mostrarEcra('ligar');
    erroLigacao(e.detail.mensagem + ' Entra outra vez.');
  });
  lig.addEventListener('dados', (e) => { estado.dados = e.detail; recalcular(); mostrarEcra('principal'); });
  lig.addEventListener('estado', agendarRedesenho);

  await lig.ligar();
}

// Os estados mudam muitas vezes por segundo numa casa cheia de sensores:
// junta as alteracoes e redesenha no maximo duas vezes por segundo.
let timerRedesenho = null;
function agendarRedesenho() {
  if (timerRedesenho) return;
  timerRedesenho = setTimeout(() => { timerRedesenho = null; recalcular(); }, 500);
}

function recalcular() {
  if (!estado.dados) return;
  estado.dados.states = estado.ligacao.estados;
  estado.lista = ordenarPorCriticidade(montarDispositivos(estado.dados));
  desenhar();
}

function desenhar() {
  const l = estado.lista;
  const corpo = {
    resumo: () => vistaResumo(l, resumoPorProtocolo(l), { base: estado.credenciais.base, versao: estado.versao }),
    energia: () => vistaEnergia(l),
    zigbee: () => vistaProtocolo(l, 'zigbee') + (l.some((d) => d.protocolo === 'zigbee2mqtt') ? vistaProtocolo(l, 'zigbee2mqtt') : ''),
    matter: () => vistaProtocolo(l, 'matter'),
    zwave: () => vistaProtocolo(l, 'zwave'),
    ble: () => vistaProtocolo(l, 'ble'),
  }[estado.vista];
  $('#conteudo').innerHTML = corpo ? corpo() : '';
  for (const b of document.querySelectorAll('.aba')) b.classList.toggle('on', b.dataset.vista === estado.vista);
}

// --- acoes ------------------------------------------------------------------

async function aoEntrar() {
  erroLigacao('');
  let base;
  try { base = normalizarUrl($('#endereco').value); } catch (e) { return erroLigacao(e.message); }
  if (!navegacaoPermitida(base)) {
    // Mais vale dizer isto agora do que deixar o login abrir no browser e nunca voltar.
    return erroLigacao(`Neste telemóvel o login só funciona com endereços da rede local `
      + `(IP de casa, .local, DuckDNS ou Nabu Casa). Para ${new URL(base).hostname}, `
      + `usa a opção "Prefiro usar um token" aqui em baixo.`);
  }
  ocupado(true, 'A abrir o login do Home Assistant…');
  try {
    const tokens = await entrar(base);               // no Android a pagina sai aqui
    await guardarTokens(base, tokens);
  } catch (e) {
    erroLigacao(e.message);
  } finally {
    ocupado(false, '');
  }
}

async function guardarTokens(base, t) {
  estado.credenciais = {
    tipo: 'oauth', base,
    accessToken: t.access_token,
    refreshToken: t.refresh_token,
    expiraEm: Date.now() + (t.expires_in || 1800) * 1000,
  };
  await cofre.gravar(estado.credenciais);
  await ligar();
}

async function aoUsarToken() {
  erroLigacao('');
  let base;
  try { base = normalizarUrl($('#endereco').value); } catch (e) { return erroLigacao(e.message); }
  const token = $('#token').value.trim();
  if (!token) return erroLigacao('Cola aqui o token de acesso de longa duração.');
  estado.credenciais = { tipo: 'token', base, accessToken: token };
  await cofre.gravar(estado.credenciais);
  ocupado(true, 'A ligar…');
  try { await ligar(); } finally { ocupado(false, ''); }
}

async function aoSair() {
  estado.ligacao?.fechar();
  await cofre.apagar();
  estado.credenciais = null; estado.dados = null; estado.lista = [];
  mostrarEcra('ligar');
}

// --- arranque ---------------------------------------------------------------

async function arrancar() {
  $('#plataforma').textContent = plataforma === 'windows' ? 'Windows' : 'Android';
  $('#entrar').addEventListener('click', aoEntrar);
  $('#usar-token').addEventListener('click', aoUsarToken);
  $('#sair').addEventListener('click', aoSair);
  $('#alternar-token').addEventListener('click', () => {
    const z = $('#zona-token');
    z.hidden = !z.hidden;
    $('#alternar-token').textContent = z.hidden ? 'Prefiro usar um token' : 'Prefiro entrar na conta';
  });
  $('#abrir-tokens').addEventListener('click', (ev) => {
    ev.preventDefault();
    try { abrirFora(normalizarUrl($('#endereco').value) + '/profile/security'); }
    catch { erroLigacao('Escreve primeiro o endereço do Home Assistant.'); }
  });
  for (const b of document.querySelectorAll('.aba')) {
    b.addEventListener('click', () => { estado.vista = b.dataset.vista; desenhar(); });
  }

  // Voltamos de um login no browser/Android?
  try {
    const r = await concluirLogin();
    if (r) { await guardarTokens(r.base, r.tokens); return; }
  } catch (e) { erroLigacao(e.message); }

  const guardadas = await cofre.ler();
  if (guardadas) {
    estado.credenciais = guardadas;
    $('#endereco').value = guardadas.base;
    mostrarEcra('principal');
    $('#conteudo').innerHTML = cartao('A ligar…', '<p class="nota">A falar com o Home Assistant.</p>');
    try { await ligar(); } catch (e) { mostrarEcra('ligar'); erroLigacao(e.message); }
  } else {
    mostrarEcra('ligar');
  }
}

document.addEventListener('DOMContentLoaded', arrancar);
