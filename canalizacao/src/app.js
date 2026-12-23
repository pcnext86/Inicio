// Canalização: lê as divisões e os móveis do casa.json partilhado, coloca aparelhos e equipamentos, traça e dimensiona
// a água fria, a água quente e o esgoto, e grava os agua.pontos.
import {
  APP, analisar, novasAlteracoes, haAlteracoes, guardar, apagar, definirConfig, definirPreco, precos, prepararGravacao, fundir,
  projeto, novoId, casaVazia, serializar,
} from './casa.js';
import { APARELHOS, EQUIPAMENTOS, AQUECEDORES, TUBOS, PVC, REDES, temRede } from './catalogo.js';
import { divisaoDe, movelDe, paredeAB, paredeMaisProxima, dentro, naParede, pisos } from './geometria.js';
import { calcular, percorrer } from './rede.js';
import { listaMaterial, itensOrcamento, pedidosTomadas } from './material.js';
import { aparelhosSugeridos, colocar } from './sugestoes.js';
import { posicaoLigacao } from './pontos.js';
import { planta, limitesPlanta, isometrico, esquema, esc, num } from './desenho.js';
import { novidades, mostrarAviso, marcarVisto, aoGravar, juntarRespostas, responder } from './ligacoes.js';
import { abrirDestino, escolherCaminho, escolherFicheiro, plataforma, exportar, CAMINHO_WINDOWS } from './ficheiros.js';

export const VERSAO = '0.1.0';
const $ = (s, e = document) => e.querySelector(s);
const PLAT = plataforma();
// O Electron não tem prompt() e o aviso comum (ligacoes.js) usa-o para perguntar o motivo de uma recusa.
if (PLAT === 'windows') window.prompt = () => '';

const est = {
  destino: null, doc: null, lido: null, alt: novasAlteracoes(), soLeitura: false, marca: null, avisosLeitura: [], substituir: false, aGravar: false,
  separador: 'planta', selecionado: null, modo: null, piso: null, vista: null, redes: new Set(['af', 'aq', 'esgoto']),
  auto: localStorage.getItem('canalizacao.auto') !== '0', mensagens: [],
};
let P = null, C = null; // projeto e cálculo do documento atual

// ------------------------------------------------------------------ ficheiro

async function abrir(destino) {
  est.destino = destino;
  if (!destino) { render(); return; }
  if (destino.caminho) localStorage.setItem('canalizacao.caminho', destino.caminho);
  Object.assign(est, { alt: novasAlteracoes(), substituir: false, selecionado: null, modo: null, vista: null, piso: null });
  try {
    const r = await destino.ler();
    if (!r.existe) {
      Object.assign(est, { doc: casaVazia(), lido: null, soLeitura: false, marca: null });
      est.avisosLeitura = [`Ainda não existe ${destino.descricao}. Desenha primeiro as divisões na Planta.`];
    } else {
      const a = analisar(r.texto);
      Object.assign(est, { doc: a.doc, lido: analisar(r.texto).doc, soLeitura: a.soLeitura, avisosLeitura: a.avisos, marca: r.marca });
      if (destino.importado) {
        est.substituir = true;
        est.avisosLeitura.push('Ficheiro importado. Ao gravar vai para ' + (PLAT === 'android' ? 'Documentos/Casa/casa.json e substitui o que lá estiver (fica uma cópia em casa.json.bak).' : 'um ficheiro descarregado.'));
      }
    }
    const ps = pisos(est.doc);
    if (ps.length > 1) est.piso = ps[0].id; // um piso de cada vez lê-se melhor
  } catch (e) { est.doc = null; est.avisosLeitura = [e.message || String(e)]; }
  render();
}

/** Volta a ler o disco e junta-lhe o que estiver por gravar. */
async function recarregar(silencioso = false) {
  if (!est.destino || est.destino.importado) return;
  try {
    const r = await est.destino.ler();
    if (!r.existe) return;
    const a = analisar(r.texto);
    const antes = est.doc?.revisao;
    est.lido = analisar(r.texto).doc;
    if (haAlteracoes(est.alt) && est.doc && !a.soLeitura) {
      const mem = est.doc;
      const f = fundir(a.doc, est.doc, est.alt);
      juntarRespostas(f.doc, mem, APP);
      est.doc = f.doc;
      f.avisos.forEach((t) => msg(t, 'aviso'));
    } else { est.doc = a.doc; est.alt = novasAlteracoes(); }
    Object.assign(est, { soLeitura: a.soLeitura, avisosLeitura: a.avisos, marca: r.marca });
    if (!silencioso || antes !== est.doc.revisao) msg(`Lido: revisão ${est.doc.revisao}${est.doc.atualizadoPor ? ', gravado por ' + est.doc.atualizadoPor : ''}.`);
    render();
  } catch (e) { msg(e.message || String(e), 'erro'); }
}

/** Depois da fusão e antes de escrever: respostas, vistos, pedidos de tomadas e material para o Orçamento (CASA-FORMATO §6). */
function posFusao(r, disco) {
  juntarRespostas(r.doc, est.doc, APP);
  const p = projeto(r.doc);
  aoGravar(r.doc, APP, {
    disco: disco || JSON.parse(JSON.stringify(r.doc)), memoria: est.doc, versao: VERSAO,
    pedidos: pedidosTomadas(r.doc, p), material: itensOrcamento(listaMaterial(r.doc, p, calcular(r.doc, p), precos(r.doc))),
  });
  r.texto = serializar(r.doc);
}

async function gravar() {
  if (!est.doc || est.aGravar) return;
  if (est.soLeitura) { msg('Este ficheiro está aberto só para leitura. Não gravo por cima.', 'erro'); return; }
  est.aGravar = true; renderTopo();
  const alt = est.alt, doc = est.doc;
  try {
    let destino = est.destino;
    if (!destino?.podeGravar) destino = abrirDestino();
    if (!destino) { // browser sem acesso ao ficheiro
      const r = prepararGravacao(null, doc, alt, VERSAO);
      posFusao(r, null);
      await exportar('casa.json', r.texto, 'application/json');
      Object.assign(est, { doc: r.doc, alt: novasAlteracoes(), substituir: false });
      msg('casa.json descarregado. Copia-o para Z:\\Claude\\Casa\\casa.json.');
      return;
    }
    const disco = est.substituir ? { existe: false } : await destino.ler(); // regra 6: reler antes de gravar
    est.alt = novasAlteracoes(); // o que mudar enquanto grava fica para a gravação seguinte
    const r = prepararGravacao(disco.existe ? disco.texto : null, doc, alt, VERSAO);
    posFusao(r, disco.existe ? analisar(disco.texto).doc : null);
    const g = await destino.gravar(r.texto);
    const novo = analisar(r.texto).doc;
    est.doc = haAlteracoes(est.alt) ? fundir(novo, est.doc, est.alt).doc : novo;
    Object.assign(est, { lido: analisar(r.texto).doc, marca: g?.marca ?? null, substituir: false, destino });
    r.avisos.forEach((t) => msg(t, 'aviso'));
    msg(`Gravado: revisão ${r.doc.revisao} em ${destino.descricao}.`, 'ok');
  } catch (e) {
    // nada se perde: as alterações voltam a ficar por gravar
    for (const k of ['aparelhos', 'equipamentos', 'config', 'precos']) alt[k].forEach((x) => est.alt[k].add(x));
    est.alt.ligacoes ||= alt.ligacoes;
    msg('Não gravei: ' + (e.message || e) + ' As alterações continuam aqui.', 'erro');
  } finally { est.aGravar = false; render(); }
}

let temporizador = null;
function alterado() {
  if (est.auto && !est.soLeitura && est.destino?.podeGravar) { clearTimeout(temporizador); temporizador = setTimeout(gravar, 2500); }
  render();
}

// Se outra app gravou, relê (e junta o que está por gravar).
async function vigiar() {
  if (!est.destino?.marca || est.destino.importado || est.aGravar || arrasto) return;
  if (/INPUT|SELECT/.test(document.activeElement?.tagName) && document.activeElement.closest('main')) return; // não interrompe quem escreve
  try { const m = await est.destino.marca(); if (m && m !== est.marca && !est.aGravar) await recarregar(true); } catch { /* disco indisponível por momentos */ }
}
setInterval(vigiar, 4000);
window.addEventListener('focus', vigiar);

function msg(texto, nivel = 'info') { est.mensagens = [{ texto, nivel, t: Date.now() }, ...est.mensagens].slice(0, 3); renderMensagens(); }

// ------------------------------------------------------------------ outras apps

function avisoLigacoes() {
  const alvo = $('#lig-el');
  if (!alvo || !est.doc) return;
  const ref = est.lido || est.doc;
  const nov = novidades(ref, APP);
  // respostas dadas nesta sessão e ainda por gravar
  const mem = new Map((est.doc.ligacoes?.pedidos || []).map((p) => [p.id, p]));
  nov.pedidos = nov.pedidos.filter((p) => (mem.get(p.id)?.estado || p.estado) === 'aberto');
  const visto = (apps) => { marcarVisto(est.doc, APP, { referencia: ref, fontesApps: apps }); est.alt.ligacoes = true; est.lido = JSON.parse(JSON.stringify(ref)); est.lido.ligacoes = JSON.parse(JSON.stringify(est.doc.ligacoes)); alterado(); };
  mostrarAviso(alvo, nov, {
    atualizar: (apps) => { visto(apps); msg('Redes refeitas com as divisões e os móveis atuais.', 'ok'); },
    ignorar: visto,
    responder: (p, estado, texto) => {
      let t = texto;
      if (estado === 'feito') { try { t = cumprirPedido(p); } catch (e) { msg('Não consegui fazer o pedido: ' + e.message, 'erro'); render(); return; } msg(t, 'ok'); }
      responder(est.doc, p.id, APP, estado, t);
      est.alt.ligacoes = true;
      alterado();
    },
  });
}

/** Cria o aparelho que outra app pediu. */
function cumprirPedido(p) {
  const d = p.dados || {}, texto = `${d.aparelho || ''} ${p.titulo || ''}`.toLowerCase();
  if (P.aparelhos.some((a) => a.pedido === p.id)) return 'Já estava no projeto.';
  if (!['ponto_agua', 'esgoto'].includes(p.tipo)) return 'Tratado.';
  const movel = d.movel || (p.ref || []).find((id) => movelDe(est.doc, id)) || null;
  const div = divisaoDe(est.doc, d.divisao || movelDe(est.doc, movel)?.divisao);
  if (!div) throw new Error('a divisão já não existe');
  const tipo = APARELHOS[d.aparelho] ? d.aparelho : p.de === 'climatizacao' || /condensad/.test(texto) ? 'condensados' : /loi?[çc]a|lou[çc]a/.test(texto) ? (/m[áa]q/.test(texto) ? 'maq_loica' : 'lava_loica') : /roupa/.test(texto) ? 'maq_roupa' : /lavat/.test(texto) ? 'lavatorio' : null;
  if (!tipo) throw new Error('não percebi que aparelho é; coloca-o à mão na planta');
  const o = { pedido: p.id, movel: movel && tipo !== 'condensados' ? movel : null };
  if (o.movel) o.local = d.local || null;
  else {
    const w = d.pos ? paredeMaisProxima(div, d.pos.x, d.pos.y) : null;
    o.parede = d.parede && paredeAB(div, d.parede) ? d.parede : w?.id || div.paredes[0].id;
    const ab = paredeAB(div, o.parede);
    o.distancia = d.pos ? Math.round((d.pos.x - ab.a[0]) * ab.u[0] + (d.pos.y - ab.a[1]) * ab.u[1]) : Math.round(ab.L / 2);
    if (tipo === 'condensados' && d.pos?.z) o.alturas = { esgoto: d.pos.z };
  }
  return `Juntei ${novoAparelho(tipo, div, o).nome} (${div.nome}).`;
}

// ------------------------------------------------------------------ ações

const nomeDiv = (id) => divisaoDe(est.doc, id)?.nome || '—';
function novoAparelho(tipo, div, o) {
  const base = APARELHOS[tipo].nome, nomes = new Set(P.aparelhos.map((a) => a.nome));
  let nome = `${base} – ${div.nome}`;
  for (let n = 2; nomes.has(nome); n++) nome = `${base} ${n} – ${div.nome}`;
  const ap = { id: novoId(est.doc, `${tipo}-${div.id}`), tipo, nome, divisao: div.id, parede: null, distancia: 0, movel: null, ...o };
  guardar(est.doc, est.alt, 'aparelhos', ap);
  P = projeto(est.doc);
  return ap;
}
function mudar(lista, id, campos) {
  const o = P[lista].find((x) => x.id === id);
  if (o) { guardar(est.doc, est.alt, lista, { ...o, ...campos }); alterado(); }
}

/** Divisão no ponto da planta geral, ou a mais próxima (para a caixa de visita, que pode ficar no exterior). */
function divisaoEm(x, y, fora) {
  const ds = (est.doc.divisoes || []).filter((d) => est.piso == null || (d.piso || '') === est.piso);
  const loc = (d) => [x - (d.canto?.x || 0), y - (d.canto?.y || 0)];
  const d = ds.find((k) => dentro(k, ...loc(k)));
  if (d || !fora) return d || null;
  return ds.reduce((m, k) => { const w = paredeMaisProxima(k, ...loc(k)); return w && (!m || w.afastamento < m.a) ? { k, a: w.afastamento } : m; }, null)?.k || null;
}

function posEquipamento(tipo, x, y, z) {
  const d = divisaoEm(x, y, tipo === 'caixa_visita');
  if (!d) return null;
  let px = Math.round(x - (d.canto?.x || 0)), py = Math.round(y - (d.canto?.y || 0));
  if (['entrada', 'aquecedor', 'coletor'].includes(tipo)) { // encosta à parede quando está perto
    const w = paredeMaisProxima(d, px, py);
    if (w && w.afastamento < 400) { const q = naParede(d, w.id, w.distancia, 0); px = q.x; py = q.y; }
  }
  return { divisao: d.id, pos: { x: px, y: py, z } };
}

function clicarPlanta(x, y) {
  if (est.soLeitura) { msg('O ficheiro está só para leitura.', 'erro'); return; }
  const [classe, tipo] = est.modo.split(':');
  if (classe === 'ap') {
    const d = divisaoEm(x, y);
    if (!d) { msg('Clica dentro de uma divisão.', 'aviso'); return; }
    const w = paredeMaisProxima(d, x - (d.canto?.x || 0), y - (d.canto?.y || 0));
    est.selecionado = novoAparelho(tipo, d, { parede: w.id, distancia: w.distancia }).id;
  } else {
    const l = posEquipamento(tipo, x, y, EQUIPAMENTOS[tipo].z);
    if (!l) { msg('Clica dentro de uma divisão.', 'aviso'); return; }
    const unico = ['entrada', 'aquecedor', 'caixa_visita'].includes(tipo) && P.equipamentos.find((e) => e.tipo === tipo);
    if (unico) { guardar(est.doc, est.alt, 'equipamentos', { ...unico, ...l }); est.selecionado = unico.id; } // só há um: muda de sítio
    else {
      const n = P.equipamentos.filter((e) => e.tipo === tipo).length + 1;
      const base = { tubo_queda: `TQ${n}`, coletor: `Coletor ${n}`, caixa_pavimento: `Caixa de pavimento ${n}`, entrada: 'Entrada de água', caixa_visita: 'Caixa de visita', aquecedor: AQUECEDORES.termoacumulador.nome }[tipo];
      const e = { id: novoId(est.doc, tipo === 'tubo_queda' ? String(n) : tipo), tipo, nome: base, ...l };
      if (tipo === 'aquecedor') e.aquecedor = 'termoacumulador';
      guardar(est.doc, est.alt, 'equipamentos', e);
      est.selecionado = e.id;
    }
    est.modo = null;
  }
  alterado();
}

function largar(id, x, y) {
  const ap = P.aparelhos.find((a) => a.id === id);
  if (ap) {
    const d = divisaoEm(x, y);
    if (!d) { msg('Larga dentro de uma divisão.', 'aviso'); render(); return; }
    const w = paredeMaisProxima(d, x - (d.canto?.x || 0), y - (d.canto?.y || 0));
    mudar('aparelhos', id, { divisao: d.id, parede: w.id, distancia: w.distancia, movel: null, local: null });
    return;
  }
  const e = P.equipamentos.find((k) => k.id === id), l = e && posEquipamento(e.tipo, x, y, e.pos.z);
  if (l) mudar('equipamentos', id, l); else { msg('Larga dentro de uma divisão.', 'aviso'); render(); }
}

function sugerir() {
  let n = 0;
  const cheias = [];
  for (const d of est.doc.divisoes || []) {
    if (est.piso != null && (d.piso || '') !== est.piso) continue;
    const ja = P.aparelhos.filter((a) => (a.movel ? movelDe(est.doc, a.movel)?.divisao : a.divisao) === d.id);
    const tipos = aparelhosSugeridos(d).filter((t) => !ja.some((a) => a.tipo === t || (t === 'duche' && a.tipo === 'banheira')));
    const l = colocar(est.doc, d, tipos, ja);
    l.forEach((x) => novoAparelho(x.tipo, d, { parede: x.parede, distancia: x.distancia }));
    n += l.length;
    if (l.length < tipos.length) cheias.push(d.nome);
  }
  if (cheias.length) msg(`Não couberam todos em: ${cheias.join(', ')}.`, 'aviso');
  msg(n ? `Juntei ${n} aparelho(s) pelos nomes das divisões. Arrasta-os para o sítio certo.` : 'Não há nada a sugerir: cozinhas, casas de banho e lavandarias já têm aparelhos, ou não as reconheci pelo nome.', n ? 'ok' : 'info');
  if (n) alterado();
}

// ------------------------------------------------------------------ vistas

const opc = (l, sel) => l.map(([v, n]) => `<option value="${esc(v)}" ${String(v) === String(sel ?? '') ? 'selected' : ''}>${esc(n)}</option>`).join('');
const dis = () => (est.soLeitura ? 'disabled' : '');
const chkRedes = () => Object.entries(REDES).map(([k, r]) => `<label class="auto"><input type="checkbox" data-rede="${k}" ${est.redes.has(k) ? 'checked' : ''}><i class="cor" style="background:${r.cor}"></i>${r.nome}</label>`).join('');
const selPiso = () => (C.pisos.length > 1 ? `<label>Piso <select data-acao="piso">${opc([['*', 'Todos'], ...C.pisos.map((p) => [p.id, p.nome])], est.piso ?? '*')}</select></label>` : '');

function vistaPlanta() {
  if (!(est.doc.divisoes || []).length) return '<p class="vazio">O casa.json ainda não tem divisões. Desenha-as na Planta e volta aqui.</p>';
  return `<div class="barra">${selPiso()}
    <label>Colocar <select data-acao="modo" ${dis()}><option value="">Escolher…</option>
      <optgroup label="Aparelhos">${opc(Object.entries(APARELHOS).map(([k, v]) => ['ap:' + k, v.nome]), est.modo)}</optgroup>
      <optgroup label="Instalação">${opc(Object.entries(EQUIPAMENTOS).map(([k, v]) => ['eq:' + k, v.nome]), est.modo)}</optgroup></select></label>
    ${est.modo ? '<button data-acao="cancelar">Terminar</button><span class="aviso-txt">Clica na planta para colocar.</span>' : `<button data-acao="sugerir" ${dis()}>Sugerir aparelhos</button>`}
    ${chkRedes()}</div>
    <div class="planta-wrap"><div class="planta${est.modo ? ' colocar' : ''}">${planta(est.doc, P, C, { piso: est.piso, redes: est.redes, selecionado: est.selecionado, vista: est.vista })}
      <div class="zoom"><button data-acao="mais" aria-label="Aproximar">+</button><button data-acao="menos" aria-label="Afastar">−</button><button data-acao="ajustar">Ver tudo</button></div></div>
    <aside class="painel">${painel()}</aside></div>`;
}

const campo = (o, k, rotulo, valor, extra = '') => `<label>${rotulo} <input data-obj="${esc(o.id)}" data-campo="${k}" value="${esc(valor ?? '')}" ${extra} ${dis()}></label>`;
const numero = (o, k, r, v, extra = '') => campo(o, k, r, v, `type="number" step="any" ${extra}`);
function painel() {
  const ap = P.aparelhos.find((a) => a.id === est.selecionado), e = P.equipamentos.find((a) => a.id === est.selecionado);
  if (ap) return painelAparelho(ap);
  if (e) return painelEquipamento(e);
  const falta = [];
  if (!P.aparelhos.length) falta.push('Carrega em <b>Sugerir aparelhos</b> ou escolhe um em <b>Colocar</b>.');
  for (const [t, por] of [['entrada', 'a entrada de água'], ['aquecedor', 'o aquecimento de água'], ['coletor', 'um coletor por piso (se usares coletores)'], ['tubo_queda', 'os tubos de queda'], ['caixa_visita', 'a caixa de visita, onde o esgoto sai da casa']])
    if (!P.equipamentos.some((x) => x.tipo === t) && !(t === 'coletor' && P.config.sistema !== 'coletores')) falta.push(`Coloca ${por}.`);
  return `<h3>${falta.length ? 'O que falta' : 'Planta completa'}</h3>${falta.length ? `<ol class="dica">${falta.map((t) => `<li>${t}</li>`).join('')}</ol>` : ''}
    <p class="dica">Toca num símbolo para o ver ou mudar, e arrasta-o para o mover. Os tubos e os diâmetros refazem-se sozinhos.</p>
    <p class="nota">Os tubos seguem em ângulo reto por baixo do ${P.config.passagem === 'teto' ? 'teto (água) e do chão (esgoto)' : 'chão'}. Não contornam paredes, vigas nem fundações: confirma o caminho na obra.</p>`;
}

function painelAparelho(ap) {
  const c = APARELHOS[ap.tipo], div = divisaoDe(est.doc, ap.movel ? movelDe(est.doc, ap.movel)?.divisao : ap.divisao);
  const moveis = (est.doc.moveis || []).filter((m) => m.pos && m.divisao === (div?.id ?? ap.divisao));
  const linhas = ['af', 'aq', 'esgoto'].filter((r) => c[r]).map((r) => {
    const D = C.diametros[`${ap.id}:${r}`], p = C.pressao[`${ap.id}:${r}`];
    return `<tr><td><label class="auto"><input type="checkbox" data-obj="${esc(ap.id)}" data-liga="${r}" ${temRede(ap, r) ? 'checked' : ''} ${dis()}>${REDES[r].nome}</label></td><td>${temRede(ap, r) ? (D ? 'ø' + D : 'por ligar') : '—'}</td><td>${temRede(ap, r) && Number.isFinite(p) ? Math.round(p) + ' kPa' : ''}</td>
      <td><input type="number" step="any" aria-label="Altura ${REDES[r].nome}" data-obj="${esc(ap.id)}" data-altura="${r}" value="${ap.alturas?.[r] ?? c[r].z}" ${dis()}></td></tr>`;
  }).join('');
  return `<h3>${esc(c.nome)}</h3>${campo(ap, 'nome', 'Nome', ap.nome)}
    <label>Tipo <select data-obj="${esc(ap.id)}" data-campo="tipo" ${dis()}>${opc(Object.entries(APARELHOS).map(([k, v]) => [k, v.nome]), ap.tipo)}</select></label>
    ${moveis.length || ap.movel ? `<label>Num móvel <select data-obj="${esc(ap.id)}" data-campo="movel" ${dis()}>${opc([['', 'Não, na parede'], ...moveis.map((m) => [m.id, m.nome])], ap.movel)}</select></label>` : ''}
    ${ap.movel ? numero(ap, 'localx', 'Distância à esquerda do móvel (mm)', ap.local?.x ?? Math.round((movelDe(est.doc, ap.movel)?.dim.l || 0) / 2))
      : div ? `<div class="lado"><label>Parede <select data-obj="${esc(ap.id)}" data-campo="parede" ${dis()}>${opc((div.paredes || []).map((w, i) => [w.id, `Parede ${i + 1} (${num((paredeAB(div, w.id)?.L || 0) / 1000, 2)} m)`]), ap.parede)}</select></label>${numero(ap, 'distancia', 'Ao canto (mm)', ap.distancia)}</div>` : '<p class="aviso-txt">A divisão já não existe. Arrasta-o ou volta a colocar.</p>'}
    <table class="ficha"><thead><tr><th>Ligação</th><th>Tubo</th><th>Pressão</th><th>Altura (mm)</th></tr></thead><tbody>${linhas}</tbody></table>
    <details><summary>Caudal, diâmetro e caminho</summary>
      ${c.af ? numero(ap, 'caudal', `Caudal de água (l/s), normal ${num(c.af.q, 2)}`, ap.caudal, 'min="0"') : ''}
      ${c.esgoto ? `<label>Diâmetro mínimo do esgoto <select data-obj="${esc(ap.id)}" data-campo="diamEsgoto" ${dis()}>${opc([['', `Normal (ø${c.esgoto.d})`], ...PVC.filter(([d]) => d >= c.esgoto.d).map(([d]) => [d, 'ø' + d])], ap.diamEsgoto)}</select></label>` : ''}
      <label class="auto"><input type="checkbox" data-obj="${esc(ap.id)}" data-campo="curva" ${ap.curva === 'yx' ? 'checked' : ''} ${dis()}> Virar o tubo para o outro lado</label></details>
    <button class="perigo" data-acao="apagar" data-id="${esc(ap.id)}" ${dis()}>Apagar</button>`;
}

function painelEquipamento(e) {
  const D = ['af', 'aq', 'esgoto'].map((r) => C.diametros[`${e.id}:${r}`] && `${REDES[r].nome} ø${C.diametros[`${e.id}:${r}`]}`).filter(Boolean).join(', ');
  const q = C.quedas.find((x) => x.id === e.id);
  return `<h3>${esc(EQUIPAMENTOS[e.tipo].nome)}</h3><p class="sub">${esc(nomeDiv(e.divisao))}${D ? ' · ' + D : ''}${q ? ` · ${num(q.L)} m` : ''}</p>${campo(e, 'nome', 'Nome', e.nome)}
    ${e.tipo === 'aquecedor' ? `<label>Tipo <select data-obj="${esc(e.id)}" data-campo="aquecedor" ${dis()}>${opc(Object.entries(AQUECEDORES).map(([k, v]) => [k, v.nome]), e.aquecedor)}</select></label>` : ''}
    ${e.tipo === 'aquecedor' && AQUECEDORES[e.aquecedor]?.gas ? '<p class="nota">O gás e a exaustão são feitos por um instalador credenciado.</p>' : ''}
    ${e.tipo === 'tubo_queda' ? `<label class="auto"><input type="checkbox" data-obj="${esc(e.id)}" data-campo="ventilado" ${e.ventilado !== false ? 'checked' : ''} ${dis()}> Sobe acima da cobertura (ventilação)</label>` : ''}
    <div class="lado">${numero(e, 'x', 'x (mm)', e.pos.x)}${numero(e, 'y', 'y (mm)', e.pos.y)}${['tubo_queda', 'caixa_visita', 'caixa_pavimento'].includes(e.tipo) ? '' : numero(e, 'z', 'Altura (mm)', e.pos.z)}</div>
    <button class="perigo" data-acao="apagar" data-id="${esc(e.id)}" ${dis()}>Apagar</button>`;
}

function vistaRedes() {
  const c = P.config, sel = (k, r, l) => `<label>${r} <select data-config="${k}" ${dis()}>${opc(l, c[k])}</select></label>`, n = (k, r, ex = '') => `<label>${r} <input type="number" step="any" data-config="${k}" value="${c[k]}" ${ex} ${dis()}></label>`;
  const tabela = (rede) => {
    const l = [];
    for (const g of C.grupos.filter((x) => x.rede === rede)) percorrer(g.trocos, (t, pai) => l.push(`<tr><td>${esc(pai ? 'Derivação' : g.nome)}</td><td>${esc(t.terminal?.nome || 'Derivação para ' + t.terminais.map((x) => x.nome.split(' – ')[0]).join(', '))}</td><td class="num">${num(t.L)} m</td><td class="num">${rede === 'esgoto' ? num(t.Q, 0) + ' l/min' : num(t.Q, 2) + ' l/s'}</td><td class="num"><b>ø${t.D}</b></td><td class="num">${rede === 'esgoto' ? num(t.desnivel, 0) + ' mm' : num(t.V, 2) + ' m/s'}</td></tr>`));
    if (rede === 'esgoto') for (const q of C.quedas) l.push(`<tr><td>${esc(q.nome)}</td><td>Tubo de queda, da base até acima da cobertura</td><td class="num">${num(q.L)} m</td><td class="num">${num(q.Q, 0)} l/min</td><td class="num"><b>ø${q.D}</b></td><td></td></tr>`);
    return `<h3><i class="cor" style="background:${REDES[rede].cor}"></i> ${REDES[rede].nome}</h3>${l.length ? `<div class="rola"><table class="tabela"><thead><tr><th>De</th><th>Para</th><th class="num">Comprimento</th><th class="num">Caudal</th><th class="num">Tubo</th><th class="num">${rede === 'esgoto' ? 'Desnível' : 'Velocidade'}</th></tr></thead><tbody>${l.join('')}</tbody></table></div>` : '<p class="sub">Ainda sem tubos.</p>'}`;
  };
  return `<div class="barra">${sel('sistema', 'Distribuição', [['coletores', 'Com coletores'], ['tradicional', 'Em série (tês)']])}${sel('material', 'Tubo de água', Object.entries(TUBOS).map(([k, v]) => [k, v.nome.replace('Tubo ', '').replace('de ', '')]))}${sel('passagem', 'A água passa', [['chao', 'Pelo chão'], ['teto', 'Pelo teto']])}
    ${n('velocidadeMax', 'Velocidade máx. (m/s)', 'min="0.5" max="2"')}${n('pressao', 'Pressão na entrada (kPa)', 'min="0" max="1000"')}${n('pendente', 'Pendente do esgoto (%)', 'min="1" max="4"')}${n('alturaEsgoto', 'Altura para o esgoto (mm)', 'min="0"')}</div>${['af', 'aq', 'esgoto'].map(tabela).join('')}
    <p class="nota">Caudais com simultaneidade, para uma habitação. A pressão conta a altura e as perdas nos tubos (mais 20 % para acessórios), mas não as do contador nem as do aquecedor. A pressão na entrada é um valor de partida: confirma-a com um manómetro ou com a entidade gestora.</p>`;
}

function vistaEsquemas() {
  const iso = isometrico(est.doc, C, { redes: est.redes, piso: est.piso });
  return `<div class="barra">${selPiso()}${chkRedes()}<button data-acao="svg-iso" ${iso ? '' : 'disabled'}>Guardar isométrico</button>${PLAT === 'android' ? '' : '<button data-acao="imprimir">Imprimir ou PDF</button>'}</div>
    <h3>Isométrico</h3>${iso || '<p class="vazio">Coloca aparelhos, a entrada de água e a saída de esgoto na planta para ver o isométrico.</p>'}
    ${Object.keys(REDES).filter((r) => est.redes.has(r)).map((r) => { const s = esquema(C, r); return s ? `<h3>Esquema: ${REDES[r].nome.toLowerCase()}</h3><div class="rola">${s}</div>` : ''; }).join('')}`;
}

const euro = (v) => v.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
const material = () => listaMaterial(est.doc, P, C, precos(est.doc));
function vistaMaterial() {
  const m = material();
  let grupo = '';
  const vistos = new Set();
  const n = (k, r) => `<label>${r} <input type="number" step="any" min="0" data-config="${k}" value="${P.config[k]}" ${dis()}></label>`;
  return `<div class="barra">${n('folga', 'Folga nos tubos (%)')}${n('horas', 'Mão de obra (h)')}${n('precoHora', 'Preço por hora (€)')}${n('iva', 'IVA (%)')}<button data-acao="csv" ${m.linhas.length ? '' : 'disabled'}>Exportar CSV</button></div>
    ${m.semPreco ? `<p class="aviso-txt">Faltam preços em ${m.semPreco} de ${m.linhas.length} linhas. O total só conta as que têm preço.</p>` : ''}
    <div class="rola"><table class="tabela material"><thead><tr><th>Artigo</th><th>Divisão</th><th class="num">Quantidade</th><th class="num">Preço sem IVA</th><th class="num">Total</th></tr></thead><tbody>${m.linhas.map((l) => {
      const cab = l.grupo !== grupo ? `<tr class="grupo"><th colspan="5">${esc(l.grupo)}</th></tr>` : '';
      grupo = l.grupo;
      // o preço é por artigo: nas divisões seguintes mostra-se só o valor
      const caixa = l.codigo === 'mao-de-obra' || vistos.has(l.codigo) ? (l.preco == null ? '—' : euro(l.preco)) : `<input type="number" step="0.01" min="0" aria-label="Preço de ${esc(l.descricao)}" data-preco="${esc(l.codigo)}" value="${l.preco ?? ''}" ${dis()}> €`;
      vistos.add(l.codigo);
      return `${cab}<tr><td>${esc(l.descricao)}</td><td>${l.divisao ? esc(nomeDiv(l.divisao)) : ''}</td><td class="num">${num(l.quantidade)} ${l.unidade}</td><td class="num">${caixa}</td><td class="num">${l.total == null ? '—' : euro(l.total)}</td></tr>`;
    }).join('') || '<tr><td colspan="5" class="vazio">Sem material: coloca aparelhos na planta.</td></tr>'}</tbody>
    <tfoot><tr><th colspan="4">Total sem IVA</th><th class="num">${euro(m.total)}</th></tr><tr><td colspan="4">IVA (${num(P.config.iva)} %)</td><td class="num">${euro(m.iva)}</td></tr><tr><th colspan="4">Total com IVA</th><th class="num">${euro(m.comIva)}</th></tr></tfoot></table></div>
    <p class="nota">As quantidades de curvas e tês são uma estimativa pelo traçado. Loiças e torneiras não entram. A lista segue para a app Orçamento quando gravas.</p>`;
}

function vistaVerificacao() {
  const e = C.avisos.filter((a) => a.nivel === 'erro').length, v = C.avisos.length - e;
  return `<p>${C.avisos.length ? `${e} ${e === 1 ? 'erro' : 'erros'} e ${v} ${v === 1 ? 'aviso' : 'avisos'}.` : P.aparelhos.length ? 'Nada a corrigir nas regras que a app verifica.' : 'Ainda não há aparelhos para verificar.'}</p>
    <ul class="avisos grande">${C.avisos.map((a) => `<li class="${a.nivel}"><b>${esc(a.onde)}:</b> ${esc(a.texto)}</li>`).join('')}</ul>
    <p class="nota">Verifica pressões, velocidades, espera pela água quente, pendentes, altura para os ramais, comprimento sem ventilação e ligações em falta. Os caudais, diâmetros mínimos e fórmulas são os de referência do regulamento predial (Decreto Regulamentar n.º 23/95); antes da obra, um projetista ou canalizador confirma o projeto.</p>`;
}

// ------------------------------------------------------------------ render

function renderTopo() {
  const t = $('#topo'), d = est.doc;
  if (!t) return;
  const pend = haAlteracoes(est.alt);
  const pill = !d ? '' : est.soLeitura ? '<span class="pill erro">Só leitura</span>' : est.aGravar ? '<span class="pill">A gravar…</span>' : pend ? '<span class="pill aviso">Por gravar</span>' : est.substituir ? '<span class="pill aviso">Importado</span>' : est.marca ? '<span class="pill ok">Gravado</span>' : '';
  t.innerHTML = `<div class="marca">Canalização <small>${VERSAO}</small></div>
    <div class="ficheiro">${est.destino ? esc(est.destino.descricao) : 'Nenhum ficheiro'}${d ? ` · revisão ${d.revisao ?? 0}` : ''} ${pill}</div>
    <div class="botoes">${PLAT === 'windows' ? '<button data-acao="outro-caminho">Outro ficheiro…</button>' : `<button data-acao="escolher">${PLAT === 'android' ? 'Importar…' : 'Abrir casa.json…'}</button>`}
      <button data-acao="recarregar" ${!est.destino || est.destino.importado ? 'disabled' : ''}>Recarregar</button>
      <label class="auto"><input type="checkbox" data-acao="auto" ${est.auto ? 'checked' : ''}> gravar sozinho</label>
      <button class="primario" data-acao="gravar" ${!d || est.soLeitura || (!pend && !est.substituir) ? 'disabled' : ''}>Gravar</button>
      ${PLAT === 'android' ? '<button data-acao="partilhar">Partilhar</button>' : ''}</div>`;
}

function renderMensagens() {
  const m = $('#mensagens');
  if (!m) return;
  m.innerHTML = est.mensagens.filter((x) => Date.now() - x.t < 9000).map((x) => `<div class="msg ${x.nivel}">${esc(x.texto)}</div>`).join('');
  $('#avisos-leitura').innerHTML = est.avisosLeitura.map((t) => `<div>${esc(t)}</div>`).join('');
}
setInterval(renderMensagens, 3000);

function render() {
  renderTopo();
  renderMensagens();
  const c = $('#conteudo');
  if (!est.doc) {
    c.innerHTML = `<div class="inicio"><h2>Abrir a casa</h2><p>A Canalização usa o <b>casa.json</b> partilhado com a Planta, a Mobila e as outras apps da casa.</p>
      ${PLAT === 'browser' ? '<button class="primario" data-acao="escolher">Abrir casa.json…</button> <button data-acao="exemplo">Ver com o exemplo</button>' : `<button class="primario" data-acao="abrir-omissao">Tentar outra vez</button> ${PLAT === 'windows' ? '<button data-acao="outro-caminho">Outro ficheiro…</button>' : '<button data-acao="escolher">Importar…</button>'}`}</div>`;
    return;
  }
  P = projeto(est.doc);
  C = calcular(est.doc, P);
  if (est.piso != null && !C.pisos.some((p) => p.id === est.piso)) est.piso = null;
  const erros = C.avisos.filter((a) => a.nivel === 'erro').length, avs = C.avisos.length - erros;
  const tabs = [['planta', 'Planta'], ['redes', 'Redes e diâmetros'], ['esquemas', 'Esquemas'], ['material', 'Material e orçamento'], ['verificacao', `Verificação${erros ? ` <b class="n erro">${erros}</b>` : ''}${avs ? ` <b class="n aviso">${avs}</b>` : ''}`]];
  const scroll = $('.vista')?.scrollTop || 0;
  const abertos = !!$('.painel details')?.open;
  c.innerHTML = `<div id="lig-el"></div><nav class="tabs">${tabs.map(([k, n]) => `<button data-tab="${k}" class="${k === est.separador ? 'ativo' : ''}">${n}</button>`).join('')}</nav>
    <div class="vista">${{ planta: vistaPlanta, redes: vistaRedes, esquemas: vistaEsquemas, material: vistaMaterial, verificacao: vistaVerificacao }[est.separador]()}</div>`;
  $('.vista').scrollTop = scroll;
  if (abertos && $('.painel details')) $('.painel details').open = true;
  avisoLigacoes();
}

// ------------------------------------------------------------------ planta: tocar, arrastar, deslocar e ampliar

let arrasto = null;
const dedos = new Map();
function noDesenho(svg, ev) { const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(svg.getScreenCTM().inverse()); return [p.x, p.y]; }
const vistaAtual = () => est.vista || limitesPlanta(est.doc, est.piso);
function aplicarVista() { const v = est.vista; $('#planta')?.setAttribute('viewBox', `${v.x} ${v.y} ${v.w} ${v.h}`); }
function ampliar(f, x, y) {
  const v = vistaAtual(), w = Math.max(800, Math.min(200000, v.w * f)), k = w / v.w;
  x ??= v.x + v.w / 2; y ??= v.y + v.h / 2;
  est.vista = { x: x - (x - v.x) * k, y: y - (y - v.y) * k, w, h: v.h * k };
  aplicarVista();
}
document.addEventListener('pointerdown', (ev) => {
  const svg = ev.target.closest?.('#planta');
  if (!svg || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
  dedos.set(ev.pointerId, [ev.clientX, ev.clientY]);
  if (dedos.size === 2) { const [a, b] = [...dedos.values()]; arrasto = { pinca: Math.hypot(a[0] - b[0], a[1] - b[1]) }; return; }
  const g = ev.target.closest('[data-ap],[data-eq]');
  arrasto = { g, id: g && (g.dataset.ap || g.dataset.eq), x: ev.clientX, y: ev.clientY, v: vistaAtual(), escala: svg.getScreenCTM().a, mexeu: false, t0: g?.getAttribute('transform') };
});
document.addEventListener('pointermove', (ev) => {
  if (!arrasto || !dedos.has(ev.pointerId)) return;
  dedos.set(ev.pointerId, [ev.clientX, ev.clientY]);
  const svg = $('#planta');
  if (!svg) return;
  if (arrasto.pinca) {
    if (dedos.size < 2) return;
    const [a, b] = [...dedos.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (d > 10) { ampliar(arrasto.pinca / d, ...noDesenho(svg, { clientX: (a[0] + b[0]) / 2, clientY: (a[1] + b[1]) / 2 })); arrasto.pinca = d; }
    return;
  }
  const dx = ev.clientX - arrasto.x, dy = ev.clientY - arrasto.y;
  if (!arrasto.mexeu && Math.hypot(dx, dy) < 6) return;
  arrasto.mexeu = true;
  if (arrasto.g && !est.modo && !est.soLeitura) arrasto.g.setAttribute('transform', `translate(${noDesenho(svg, ev).join(' ')})`);
  else { est.vista = { ...arrasto.v, x: arrasto.v.x - dx / arrasto.escala, y: arrasto.v.y - dy / arrasto.escala }; aplicarVista(); }
});
document.addEventListener('pointerup', (ev) => {
  if (!dedos.delete(ev.pointerId) || !arrasto) return;
  const a = arrasto, svg = $('#planta');
  if (a.pinca) { if (!dedos.size) arrasto = null; return; }
  arrasto = null;
  if (!svg) return;
  const [x, y] = noDesenho(svg, ev);
  if (a.mexeu) { if (a.g && !est.modo && !est.soLeitura) { est.selecionado = a.id; largar(a.id, x, y); } return; }
  if (est.modo) clicarPlanta(x, y);
  else { est.selecionado = a.id || null; render(); }
});
document.addEventListener('pointercancel', (ev) => { if (dedos.delete(ev.pointerId)) { arrasto = null; render(); } });
document.addEventListener('wheel', (ev) => {
  const svg = ev.target.closest?.('#planta');
  if (!svg) return;
  ev.preventDefault();
  ampliar(ev.deltaY > 0 ? 1.15 : 1 / 1.15, ...noDesenho(svg, ev));
}, { passive: false });

// ------------------------------------------------------------------ eventos

document.addEventListener('click', async (ev) => {
  const tab = ev.target.closest('[data-tab]');
  if (tab) { est.separador = tab.dataset.tab; est.modo = null; render(); $('.vista').scrollTop = 0; return; }
  const b = ev.target.closest('button[data-acao]');
  if (!b) return;
  try {
    switch (b.dataset.acao) {
      case 'abrir-omissao': await abrir(abrirDestino(localStorage.getItem('canalizacao.caminho') || undefined)); break;
      case 'outro-caminho': { const c = await escolherCaminho(est.destino?.caminho); if (c && podeSair()) await abrir(abrirDestino(c)); break; }
      case 'escolher': { const d = podeSair() && await escolherFicheiro(); if (d) await abrir(d); break; }
      case 'exemplo': { const t = await (await fetch('exemplo-casa.json')).text(); await abrir({ descricao: 'exemplo', podeGravar: false, importado: true, ler: async () => ({ existe: true, texto: t, marca: null }) }); break; }
      case 'recarregar': await recarregar(); break;
      case 'gravar': clearTimeout(temporizador); await gravar(); break;
      case 'partilhar': await est.destino?.partilhar?.(); break;
      case 'cancelar': est.modo = null; render(); break;
      case 'sugerir': sugerir(); break;
      case 'mais': ampliar(1 / 1.4); break;
      case 'menos': ampliar(1.4); break;
      case 'ajustar': est.vista = null; render(); break;
      case 'apagar': {
        const lista = P.aparelhos.some((a) => a.id === b.dataset.id) ? 'aparelhos' : 'equipamentos';
        if (confirm(`Apagar ${P[lista].find((o) => o.id === b.dataset.id).nome}?`)) { apagar(est.doc, est.alt, lista, b.dataset.id); est.selecionado = null; alterado(); }
        break;
      }
      case 'svg-iso': msg('Guardado: ' + await exportar('canalizacao-isometrico.svg', isometrico(est.doc, C, { redes: est.redes, piso: est.piso }), 'image/svg+xml')); break;
      case 'imprimir': window.print(); break;
      case 'csv': msg('Guardado: ' + await exportar('material-canalizacao.csv', csv(), 'text/csv')); break;
      default: break;
    }
  } catch (e) { if (e.name !== 'AbortError') msg(e.message || String(e), 'erro'); }
});
const podeSair = () => !haAlteracoes(est.alt) || confirm('Há alterações por gravar. Abrir outro ficheiro e perdê-las?');

const LIMITES = { velocidadeMax: [0.5, 2], pressao: [0, 1000], pendente: [1, 4], alturaEsgoto: [0, 2000], folga: [0, 100], iva: [0, 100], horas: [0, 10000], precoHora: [0, 10000] };
document.addEventListener('change', (ev) => {
  const t = ev.target, s = t.dataset;
  if (s.acao === 'auto') { est.auto = t.checked; localStorage.setItem('canalizacao.auto', t.checked ? '1' : '0'); if (est.auto && est.doc && haAlteracoes(est.alt)) alterado(); return; }
  if (!est.doc) return;
  const v = t.value === '' ? null : Number(t.value);
  if (s.acao === 'piso') { est.piso = t.value === '*' ? null : t.value; est.vista = null; render(); return; }
  if (s.acao === 'modo') { est.modo = t.value || null; est.selecionado = null; render(); return; }
  if (s.rede) { if (t.checked) est.redes.add(s.rede); else est.redes.delete(s.rede); render(); return; }
  if (s.config) {
    const l = LIMITES[s.config];
    if (l && (v == null || !Number.isFinite(v) || v < l[0] || v > l[1])) { msg(`Escreve um valor entre ${num(l[0])} e ${num(l[1])}.`, 'aviso'); render(); return; }
    definirConfig(est.doc, est.alt, s.config, l ? v : t.value); alterado(); return;
  }
  if (s.preco) { definirPreco(est.doc, est.alt, s.preco, v != null && v >= 0 ? v : null); alterado(); return; }
  if (!s.obj) return;
  const ap = P.aparelhos.find((a) => a.id === s.obj);
  if (ap) {
    if (s.liga) mudar('aparelhos', ap.id, { [s.liga]: t.checked });
    else if (s.altura) { const h = { ...ap.alturas }; if (v == null) delete h[s.altura]; else h[s.altura] = v; mudar('aparelhos', ap.id, { alturas: h }); }
    else if (s.campo === 'tipo') mudar('aparelhos', ap.id, { tipo: t.value, nome: ap.nome.replace(APARELHOS[ap.tipo].nome, APARELHOS[t.value].nome), alturas: undefined, af: undefined, aq: undefined, esgoto: undefined, caudal: undefined, diamEsgoto: undefined });
    else if (s.campo === 'movel') {
      if (t.value) mudar('aparelhos', ap.id, { movel: t.value, local: null });
      else { // volta à parede, no sítio onde estava
        const p = posicaoLigacao(est.doc, ap, ['esgoto', 'af', 'aq'].find((r) => APARELHOS[ap.tipo][r])), d = divisaoDe(est.doc, p?.divisao || ap.divisao), w = p && paredeMaisProxima(d, p.pos.x, p.pos.y);
        mudar('aparelhos', ap.id, { movel: null, local: null, divisao: d.id, parede: w?.id || d.paredes[0].id, distancia: w?.distancia ?? 0 });
      }
    } else if (s.campo === 'localx') mudar('aparelhos', ap.id, { local: { y: 0, ...ap.local, x: v ?? 0 } });
    else if (s.campo === 'curva') mudar('aparelhos', ap.id, { curva: t.checked ? 'yx' : undefined });
    else if (s.campo === 'nome') mudar('aparelhos', ap.id, { nome: t.value.trim() || APARELHOS[ap.tipo].nome });
    else if (s.campo === 'parede') mudar('aparelhos', ap.id, { parede: t.value });
    else if (s.campo === 'distancia') mudar('aparelhos', ap.id, { distancia: Math.max(0, Math.min(paredeAB(divisaoDe(est.doc, ap.divisao), ap.parede)?.L ?? 0, v ?? 0)) });
    else mudar('aparelhos', ap.id, { [s.campo]: v > 0 ? v : undefined }); // caudal, diamEsgoto
    return;
  }
  const e = P.equipamentos.find((a) => a.id === s.obj);
  if (!e) return;
  if (['x', 'y', 'z'].includes(s.campo)) mudar('equipamentos', e.id, { pos: { ...e.pos, [s.campo]: v ?? 0 } });
  else if (s.campo === 'ventilado') mudar('equipamentos', e.id, { ventilado: t.checked });
  else if (s.campo === 'aquecedor') mudar('equipamentos', e.id, { aquecedor: t.value, nome: e.nome === AQUECEDORES[e.aquecedor]?.nome ? AQUECEDORES[t.value].nome : e.nome });
  else mudar('equipamentos', e.id, { nome: t.value.trim() || EQUIPAMENTOS[e.tipo].nome });
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && est.modo) { est.modo = null; render(); }
  if ((ev.ctrlKey || ev.metaKey) && ev.key === 's') { ev.preventDefault(); clearTimeout(temporizador); gravar(); }
});

function csv() {
  const m = material(), n = (v) => (v == null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : v);
  const l = [['Grupo', 'Artigo', 'Divisão', 'Quantidade', 'Unidade', 'Preço sem IVA (€)', 'Total (€)'], ...m.linhas.map((x) => [x.grupo, x.descricao, x.divisao ? nomeDiv(x.divisao) : '', x.quantidade, x.unidade, x.preco, x.total]), ['', 'Total sem IVA', '', '', '', '', m.total], ['', 'IVA', '', '', '', '', m.iva], ['', 'Total com IVA', '', '', '', '', m.comIva]];
  return '\uFEFF' + l.map((x) => x.map((v) => `"${String(n(v)).replace(/"/g, '""')}"`).join(';')).join('\r\n');
}

document.body.innerHTML = '<header id="topo"></header><div id="avisos-leitura"></div><div id="mensagens" role="status"></div><main id="conteudo"></main>';
if (PLAT === 'browser') render(); else abrir(abrirDestino(localStorage.getItem('canalizacao.caminho') || undefined));
