// Eletricidade: lê o casa.json partilhado, mostra a planta com os pontos de todas as apps (Mobila incluída),
// gere quadros, circuitos e pontos de parede/teto, atribui circuitos, verifica cargas e faz o unifilar e a lista de material.
import {
  analisar, novasAlteracoes, haAlteracoes, guardarMeu, apagarMeu, atribuirCircuito, prepararGravacao, fundir,
  definirExtensao, extensao, eMeu, divisaoDe, movelDe, posNaParede, posPonto, posPlanta, paredeAB, comprimentoParede,
  novoId, casaVazia, APP, serializar,
} from './casa.js';
import {
  TIPOS_CIRCUITO, TIPOS_PONTO, TIPOS_MEUS, ALTURA_OMISSAO, NO_TETO, SECCOES, DISJUNTORES, circuitoNovo, verificar,
  nomePonto, fmt, propostaAtribuicao, circuitosEmFalta, listaMaterial, gruposDiferenciais, posQuadro, sugestao, TENSAO,
} from './regras.js';
import { novidades, mostrarAviso, marcarVisto, aoGravar, juntarRespostas, responder, pedidosPara, nomeApp } from './ligacoes.js';
import { abrirDestino, escolherCaminho, escolherFicheiro, plataforma, descarregar, CAMINHO_WINDOWS } from './ficheiros.js';

export const VERSAO = '0.3.0';
const $ = (s, e = document) => e.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const CORES = ['#e03131', '#1971c2', '#2f9e44', '#f08c00', '#9c36b5', '#0c8599', '#c2255c', '#5c940d', '#e8590c', '#3b5bdb', '#862e9c', '#087f5b'];
const PLAT = plataforma();

const est = {
  destino: null, doc: null, alt: novasAlteracoes(), soLeitura: false, marca: null, avisosLeitura: [],
  separador: 'planta', selecionado: null, modo: null, tipoNovo: 'tomada', filtroDiv: '', filtroOrigem: '',
  auto: localStorage.getItem('eletricidade.auto') !== '0', mensagens: [], aGravar: false, substituir: false,
};

// ------------------------------------------------------------------ ficheiro

async function abrir(destino) {
  est.destino = destino;
  if (!destino) { render(); return; }
  if (destino.caminho) localStorage.setItem('eletricidade.caminho', destino.caminho);
  try {
    const r = await destino.ler();
    est.alt = novasAlteracoes();
    est.substituir = false;
    if (!r.existe) {
      est.doc = casaVazia(); est.soLeitura = false; est.marca = null;
      est.avisosLeitura = [`Ainda não existe ${destino.descricao}. Ao gravar crio-o (a Mobila e a app de planta vão juntar-lhe os seus dados).`];
    } else {
      const a = analisar(r.texto);
      est.lido = analisar(r.texto).doc;
      est.doc = a.doc; est.soLeitura = a.soLeitura; est.avisosLeitura = a.avisos; est.marca = r.marca;
      if (destino.importado) {
        // Ficheiro importado (só leitura de origem): ao gravar substitui o casa.json desta app.
        est.substituir = true; est.soLeitura = a.soLeitura;
        est.avisosLeitura.push('Ficheiro importado. Ao gravar vai para ' + (PLAT === 'android' ? 'Documentos/Casa/casa.json' : 'um ficheiro descarregado') + '.');
      }
    }
  } catch (e) {
    est.doc = null;
    est.avisosLeitura = [e.message || String(e)];
  }
  est.selecionado = null;
  render();
}

/** Volta a ler o disco. Se houver alterações por gravar, junta-as à versão do disco (nada se perde). */
async function recarregar(silencioso = false) {
  if (!est.destino || est.destino.importado) return;
  try {
    const r = await est.destino.ler();
    if (!r.existe) return;
    const a = analisar(r.texto);
    est.lido = analisar(r.texto).doc;
    const antes = est.doc?.revisao;
    if (haAlteracoes(est.alt) && est.doc) {
      const f = fundir(a.doc, est.doc, est.alt);
      est.doc = f.doc;
      f.avisos.forEach((t) => msg(t, 'aviso'));
    } else est.doc = a.doc;
    est.soLeitura = a.soLeitura; est.avisosLeitura = a.avisos; est.marca = r.marca;
    if (!silencioso || antes !== est.doc.revisao) msg(`Lido: revisão ${est.doc.revisao}${est.doc.atualizadoPor ? ', gravado por ' + est.doc.atualizadoPor : ''}.`, 'info');
    render();
  } catch (e) { msg(e.message || String(e), 'erro'); }
}

async function gravar() {
  if (!est.doc || est.aGravar) return;
  if (est.soLeitura) { msg('Este ficheiro está aberto só para leitura. Não gravo por cima.', 'erro'); return; }
  est.aGravar = true; renderTopo();
  try {
    let destino = est.destino;
    if (!destino || !destino.podeGravar) destino = abrirDestino();
    if (!destino) { // browser sem File System Access
      const r = prepararGravacao(null, est.doc, est.alt, VERSAO);
      posFusao(r, null);
      descarregar('casa.json', r.texto);
      est.doc = r.doc; est.alt = novasAlteracoes();
      msg('casa.json descarregado. Copia-o para Z:\\Claude\\Casa\\casa.json.', 'info');
      return;
    }
    // Antes de gravar, voltar a ler o disco e juntar (regra 6).
    const disco = est.substituir ? { existe: false, texto: null } : await destino.ler();
    const r = prepararGravacao(disco.existe ? disco.texto : null, est.doc, est.alt, VERSAO);
    const resp = posFusao(r, disco.existe ? analisar(disco.texto).doc : null);
    const g = await destino.gravar(r.texto);
    est.lido = analisar(r.texto).doc;
    if (resp) msg(resp, 'ok');
    est.doc = r.doc; est.alt = novasAlteracoes(); est.marca = g?.marca ?? null; est.substituir = false;
    if (destino !== est.destino) { est.destino = destino; }
    r.avisos.forEach((t) => msg(t, 'aviso'));
    msg(`Gravado: revisão ${r.doc.revisao} em ${destino.descricao}.`, 'ok');
  } catch (e) {
    msg('Não gravei: ' + (e.message || e), 'erro');
  } finally {
    est.aGravar = false; render();
  }
}

// ------------------------------------------------------------------ comunicação com as outras apps (CASA-FORMATO.md §6)

/** Depois da fusão e antes de escrever: respostas a pedidos, vistos e material para o Orçamento. */
function posFusao(r, discoDoc) {
  const doc = r.doc;
  juntarRespostas(doc, est.doc, APP);
  // Pedidos de circuito já resolvidos: respondo sozinho.
  const feitos = [];
  for (const p of pedidosPara(doc, APP)) {
    if (p.estado !== 'aberto' || p.tipo !== 'circuito' || !(p.ref || []).length) continue;
    const pts = p.ref.map((id) => doc.eletrico.pontos.find((x) => x.id === id)).filter((x) => !x || x.tipo !== 'passa_cabos');
    if (pts.some((x) => !x || !x.circuito)) continue;
    const nomes = [...new Set(pts.map((x) => doc.eletrico.circuitos.find((c) => c.id === x.circuito)?.nome || x.circuito))];
    responder(doc, p.id, APP, 'feito', 'Circuito: ' + nomes.join(', '));
    feitos.push(p.titulo);
  }
  const ext = extensao(doc);
  const precos = ext.precos || {};
  const m = listaMaterial(doc, verificar(doc), precos);
  aoGravar(doc, APP, {
    disco: discoDoc || JSON.parse(JSON.stringify(doc)), memoria: est.doc, versao: VERSAO, pedidos: [],
    material: m.linhas.map((l) => ({ codigo: 'el-' + l.artigo.toLowerCase().replace(/[^a-z0-9]+/g, '-'), descricao: l.artigo, unidade: l.unidade, quantidade: l.qtd, categoria: 'eletricidade', grupo: l.grupo, precoUnit: precos[l.artigo] != null ? +precos[l.artigo] : null, nota: m.estimado && l.grupo === 'Cabo' ? 'Comprimento estimado' : '' })),
  });
  r.texto = serializar(doc);
  return feitos.length ? `Respondi a ${feitos.length} pedido(s) de circuito: ${feitos.join('; ')}.` : '';
}

const SECCAO_DISJ = { 10: 1.5, 16: 2.5, 20: 2.5, 25: 4, 32: 6, 40: 10, 50: 16, 63: 16 };
/** Faz o que outra app pediu (ponto de luz, tomada, circuito dedicado). Devolve o texto da resposta. */
function cumprirPedido(p) {
  const d = p.dados || {};
  if (p.tipo === 'ponto_luz' || p.tipo === 'tomada') {
    const div = divisaoDe(est.doc, d.divisao);
    if (!div) throw new Error(`a divisão ${d.divisao} já não existe`);
    garantirQuadro();
    const tipo = d.tipoPonto || (p.tipo === 'ponto_luz' ? 'luz_teto' : 'tomada');
    const id = novoId(est.doc, 'pt', `${tipo}-${div.id}`);
    const pt = { id, tipo, quantidade: 1, divisao: div.id, parede: d.parede || null, movel: null, pos: d.pos || null, tensao: TENSAO, potencia: d.potencia || null, circuito: null,
      nota: `Pedido de ${nomeApp(p.de)}: ${p.titulo}`, pedido: p.id };
    if (!pt.pos) { const xs = div.contorno.map((v) => v[0]), ys = div.contorno.map((v) => v[1]); pt.pos = { x: Math.round((Math.min(...xs) + Math.max(...xs)) / 2), y: Math.round((Math.min(...ys) + Math.max(...ys)) / 2), z: tipo === 'luz_teto' ? div.peDireito || 2600 : ALTURA_OMISSAO[tipo] ?? 300 }; }
    pt.posPlanta = posPlanta(est.doc, pt);
    let cid;
    if (d.dedicado) { cid = novoCircuito(d.sugestao === 'maquinas' ? 'maquinas' : 'outro', `${d.nome || TIPOS_PONTO[tipo] || tipo} (${div.nome || div.id})`); }
    else {
      const tc = TIPOS_CIRCUITO[d.sugestao] ? d.sugestao : sugestao(pt);
      const c = circuitos().find((c) => c.tipo === tc && pontos().some((q) => q.circuito === c.id && q.divisao === div.id));
      cid = c ? c.id : novoCircuito(tc, `${(TIPOS_CIRCUITO[tc] || TIPOS_CIRCUITO.outro).nome} ${(div.nome || div.id).toLowerCase()}`);
    }
    pt.circuito = cid;
    guardarMeu(est.doc, est.alt, 'pontos', pt);
    return `Criei o ponto ${TIPOS_PONTO[tipo] || tipo} (${id})${cid ? ` no circuito ${nomeCircuito(cid) || cid}` : ', ainda sem circuito'}.`;
  }
  if (p.tipo === 'circuito') {
    const refs = (p.ref || []).filter((id) => pontos().some((q) => q.id === id));
    if (!refs.length) return 'Os pontos já não existem.';
    garantirQuadro();
    if (d.dedicado) {
      const dj = Math.max(16, +d.disjuntor || 16);
      const cid = novoCircuito('outro', p.titulo.replace(/^Circuito dedicado( \([^)]*\))? para /, '').replace(/, \d+ W$/, '').slice(0, 60) + ' (dedicado)');
      const c = circuitos().find((x) => x.id === cid);
      if (c) { c.disjuntor = dj; c.seccao = +d.seccao || SECCAO_DISJ[dj] || 2.5; }
      for (const id of refs) atribuirCircuito(est.doc, est.alt, id, cid);
      return `Criei o circuito dedicado ${c ? c.nome : cid} (${dj} A, ${c ? c.seccao : '?'} mm²).`;
    }
    const prop = propostaAtribuicao(est.doc).filter((x) => refs.includes(x.ponto));
    for (const x of prop) atribuirCircuito(est.doc, est.alt, x.ponto, x.circuito);
    return prop.length ? `Atribuí circuito a ${prop.length} ponto(s).` : 'Atribuí à mão.';
  }
  return '';
}

function avisoLigacoes() {
  const alvo = $('#lig-el'); if (!alvo || !est.doc) return;
  const nov = novidades(est.lido || est.doc, APP);
  mostrarAviso(alvo, nov, {
    atualizar: (apps) => {
      marcarVisto(est.doc, APP, { referencia: est.lido || est.doc, fontesApps: apps });
      est.alt.ligacoes = true;
      if (est.soLeitura) { render(); return; }
      // Dar seguimento: circuitos em falta para divisões novas e circuito para os pontos novos.
      if (circuitosEmFalta(est.doc).length) criarSugeridos(); else atribuirAuto();
    },
    ignorar: (apps) => { marcarVisto(est.doc, APP, { referencia: est.lido || est.doc, fontesApps: apps }); est.alt.ligacoes = true; alterado(); },
    responder: (p, estado, texto) => {
      let t = texto;
      if (estado === 'feito') { try { t = cumprirPedido(p) || texto; } catch (e) { msg('Não consegui fazer o pedido: ' + (e.message || e), 'erro'); return; } if (t) msg(t, 'ok'); }
      responder(est.doc, p.id, APP, estado, t); est.alt.ligacoes = true; alterado();
    },
    abrirPedido: (p) => { const id = (p.ref || []).find((x) => pontos().some((q) => q.id === x)); if (id) { est.selecionado = { tipo: 'ponto', id }; est.separador = 'planta'; est.filtroDiv = ''; render(); } },
  });
}

let temporizador = null;
function alterado() {
  if (est.auto && !est.soLeitura && est.destino?.podeGravar) {
    clearTimeout(temporizador);
    temporizador = setTimeout(gravar, 2500);
  }
  render();
}

// Vigia o ficheiro: se outra app gravou, relê (e junta as alterações por gravar).
async function vigiar() {
  if (!est.destino || est.destino.importado || est.aGravar || !est.destino.marca) return;
  try {
    const m = await est.destino.marca();
    if (m && est.marca && m !== est.marca) await recarregar(true);
  } catch { /* disco indisponível por momentos */ }
}
setInterval(vigiar, 4000);
window.addEventListener('focus', vigiar);

function msg(texto, nivel = 'info') {
  est.mensagens.unshift({ texto, nivel, t: Date.now() });
  est.mensagens = est.mensagens.slice(0, 3);
  renderMensagens();
}

// ------------------------------------------------------------------ dados auxiliares

const circuitos = () => est.doc?.eletrico.circuitos || [];
const quadros = () => est.doc?.eletrico.quadros || [];
const pontos = () => est.doc?.eletrico.pontos || [];
const divisoes = () => est.doc?.divisoes || [];
const corCircuito = (id) => {
  const i = circuitos().findIndex((c) => c.id === id);
  return i < 0 ? '#adb5bd' : CORES[i % CORES.length];
};
const nomeCircuito = (id) => circuitos().find((c) => c.id === id)?.nome || '';
const nomeDiv = (id) => divisaoDe(est.doc, id)?.nome || '—';
const origemApp = (o) => o?.origem?.app || '?';
const NOMES_APP = { eletricidade: 'Eletricidade', mobila: 'Mobila', decorador: 'Decorador', planta: 'Planta' };

function opcoesCircuito(sel, p) {
  const so24 = p && Number(p.tensao) === 24;
  return `<option value="">— sem circuito —</option>` + circuitos().map((c) =>
    `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.nome)}${c.disjuntor ? ` · ${c.disjuntor} A` : ''}</option>`).join('')
    + (so24 ? '' : '');
}

function opcoesParedes(div, sel) {
  return (div?.paredes || []).map((w, i) => {
    const L = comprimentoParede(div, w.id);
    return `<option value="${esc(w.id)}" ${w.id === sel ? 'selected' : ''}>Parede ${i + 1} (${fmt(L / 1000)} m)</option>`;
  }).join('');
}

// ------------------------------------------------------------------ ações sobre os dados

function novoPonto(tipo, divId, paredeId, distancia, xy) {
  const div = divisaoDe(est.doc, divId);
  if (!div) return;
  const id = novoId(est.doc, 'pt', `${tipo}-${div.id}`);
  const tensao = ['rede', 'coaxial'].includes(tipo) ? 0 : TENSAO;
  const p = { id, tipo, quantidade: 1, divisao: div.id, parede: null, movel: null, pos: null, tensao, circuito: null };
  if (NO_TETO.has(tipo)) {
    p.pos = { x: Math.round(xy.x), y: Math.round(xy.y), z: div.peDireito || 2600 };
  } else {
    p.parede = paredeId;
    p.distancia = Math.round(distancia);
    p.pos = posNaParede(div, paredeId, distancia, ALTURA_OMISSAO[tipo] ?? 300);
  }
  if (tipo === 'tomada_tampa') p.nota = 'IP44';
  p.posPlanta = posPlanta(est.doc, p);
  // circuito sugerido: um do mesmo tipo que já sirva a divisão
  const tipoC = sugestao(p);
  const c = circuitos().find((c) => c.tipo === tipoC && pontos().some((q) => q.circuito === c.id && q.divisao === div.id));
  if (c) p.circuito = c.id;
  guardarMeu(est.doc, est.alt, 'pontos', p);
  est.selecionado = { tipo: 'ponto', id };
  alterado();
}

function atualizarMeuPonto(id, campos) {
  const p = pontos().find((x) => x.id === id);
  if (!p || !eMeu(p)) return;
  const n = { ...p, ...campos };
  const div = divisaoDe(est.doc, n.divisao);
  if (n.parede && div) n.pos = posNaParede(div, n.parede, n.distancia ?? 0, n.pos?.z ?? 300);
  n.posPlanta = posPlanta(est.doc, n);
  const circuitoMudou = (campos.circuito !== undefined) && campos.circuito !== p.circuito;
  guardarMeu(est.doc, est.alt, 'pontos', n);
  if (circuitoMudou) atribuirCircuito(est.doc, est.alt, id, n.circuito);
  alterado();
}

function novoCircuito(tipo = 'tomadas', nome, divId) {
  const t = TIPOS_CIRCUITO[tipo];
  const q = quadros()[0];
  const nomeFinal = nome || `${t.nome} ${circuitos().filter((c) => c.tipo === tipo).length + 1}`;
  const id = novoId(est.doc, 'cir', nomeFinal);
  guardarMeu(est.doc, est.alt, 'circuitos', { id, nome: nomeFinal, ...circuitoNovo(tipo), quadro: q ? q.id : null });
  return id;
}

function garantirQuadro() {
  if (quadros().length) return quadros()[0].id;
  const id = novoId(est.doc, 'qd', 'geral');
  guardarMeu(est.doc, est.alt, 'quadros', { id, nome: 'Quadro geral', divisao: null, parede: null, pos: null });
  return id;
}

function criarSugeridos() {
  const falta = circuitosEmFalta(est.doc);
  if (!falta.length) { msg('Não faltam circuitos: cada divisão com pontos já tem os seus.', 'info'); return; }
  garantirQuadro();
  for (const f of falta) novoCircuito(f.tipo, f.nome[0].toUpperCase() + f.nome.slice(1));
  msg(`Criei ${falta.length} circuito(s): ${falta.map((f) => f.nome).join(', ')}.`, 'ok');
  atribuirAuto();
}

function atribuirAuto() {
  const prop = propostaAtribuicao(est.doc);
  for (const x of prop) atribuirCircuito(est.doc, est.alt, x.ponto, x.circuito);
  msg(prop.length ? `Atribuí circuito a ${prop.length} ponto(s).` : 'Não há pontos por atribuir que eu saiba onde pôr.', prop.length ? 'ok' : 'info');
  alterado();
}

// ------------------------------------------------------------------ desenho da planta

function limites() {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const ds = est.filtroDiv ? divisoes().filter((d) => d.id === est.filtroDiv) : divisoes();
  for (const d of ds) for (const [x, y] of d.contorno || []) {
    const gx = (d.canto?.x || 0) + x, gy = (d.canto?.y || 0) + y;
    x0 = Math.min(x0, gx); y0 = Math.min(y0, gy); x1 = Math.max(x1, gx); y1 = Math.max(y1, gy);
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, w: 5000, h: 4000 };
  const m = 600;
  return { x: x0 - m, y: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m };
}

function svgPlanta() {
  const doc = est.doc;
  const vb = limites();
  const r = Math.max(60, Math.min(vb.w, vb.h) / 70);
  const fonte = r * 1.15;
  const partes = [];
  const fdiv = est.filtroDiv;
  for (const d of divisoes()) {
    const cx = d.canto?.x || 0, cy = d.canto?.y || 0;
    const pts = (d.contorno || []).map(([x, y]) => `${cx + x},${cy + y}`).join(' ');
    const apagada = fdiv && fdiv !== d.id;
    partes.push(`<g class="div${apagada ? ' apagada' : ''}" data-div="${esc(d.id)}"><polygon points="${pts}" class="chao"/>`);
    (d.paredes || []).forEach((w) => {
      const ab = paredeAB(d, w.id);
      if (!ab) return;
      partes.push(`<line x1="${cx + ab.a.x}" y1="${cy + ab.a.y}" x2="${cx + ab.b.x}" y2="${cy + ab.b.y}" class="parede"/>`);
      const L = Math.hypot(ab.b.x - ab.a.x, ab.b.y - ab.a.y) || 1;
      const ux = (ab.b.x - ab.a.x) / L, uy = (ab.b.y - ab.a.y) / L;
      for (const ab2 of w.aberturas || []) {
        const sx = cx + ab.a.x + ux * ab2.x, sy = cy + ab.a.y + uy * ab2.x;
        partes.push(`<line x1="${sx}" y1="${sy}" x2="${sx + ux * ab2.largura}" y2="${sy + uy * ab2.largura}" class="abertura ${esc(ab2.tipo)}"/>`);
      }
    });
    const xs = d.contorno.map((v) => v[0]), ys = d.contorno.map((v) => v[1]);
    partes.push(`<text x="${cx + (Math.min(...xs) + Math.max(...xs)) / 2}" y="${cy + Math.min(...ys) + fonte * 2.4}" class="nome-div" font-size="${fonte * 1.3}">${esc(d.nome)}</text></g>`);
  }
  // móveis
  for (const m of doc.moveis || []) {
    const d = divisaoDe(doc, m.divisao);
    if (!d || !m.pos || !m.dim) continue;
    const a = ((m.rotacao || 0) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
    const cnt = [[0, 0], [m.dim.l, 0], [m.dim.l, m.dim.p], [0, m.dim.p]].map(([lx, ly]) =>
      `${(d.canto?.x || 0) + m.pos.x + lx * c - ly * s},${(d.canto?.y || 0) + m.pos.y + lx * s + ly * c}`).join(' ');
    partes.push(`<polygon points="${cnt}" class="movel ${m.sobre ? 'sobre' : ''}"><title>${esc(m.nome)} (${esc(NOMES_APP[origemApp(m)] || origemApp(m))})</title></polygon>`);
  }
  // quadros
  for (const q of quadros()) {
    const g = posQuadro(doc, q);
    if (!g) continue;
    const sel = est.selecionado?.tipo === 'quadro' && est.selecionado.id === q.id;
    partes.push(`<g class="quadro${sel ? ' sel' : ''}" data-quadro="${esc(q.id)}"><rect x="${g.x - r * 1.6}" y="${g.y - r}" width="${r * 3.2}" height="${r * 2}" rx="${r * 0.2}"/><text x="${g.x}" y="${g.y + fonte * 0.35}" font-size="${fonte}">QE</text><title>${esc(q.nome)}</title></g>`);
  }
  // ligações 24 V (fonte -> LEDs)
  for (const p of pontos()) {
    if (!p.alimentadoPor) continue;
    const f = pontos().find((x) => x.id === p.alimentadoPor);
    const a = f && geral(f), b = geral(p);
    if (a && b) partes.push(`<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="liga24"/>`);
  }
  // pontos
  for (const p of pontos()) {
    const g = geral(p);
    if (!g) continue;
    const meu = eMeu(p);
    const sel = est.selecionado?.tipo === 'ponto' && est.selecionado.id === p.id;
    const cor = p.circuito ? corCircuito(p.circuito) : (precisa(p) ? '#fff' : '#dee2e6');
    const forma = meu
      ? `<rect x="${g.x - r}" y="${g.y - r}" width="${2 * r}" height="${2 * r}" rx="${r * 0.25}" fill="${cor}"/>`
      : `<circle cx="${g.x}" cy="${g.y}" r="${r}" fill="${cor}"/>`;
    const apag = fdiv && fdiv !== p.divisao;
    partes.push(`<g class="ponto${sel ? ' sel' : ''}${p.circuito || !precisa(p) || Number(p.tensao) === 24 ? '' : ' sem'}${apag ? ' apagada' : ''}" data-ponto="${esc(p.id)}">${forma}<text x="${g.x}" y="${g.y + fonte * 0.35}" font-size="${fonte}" fill="${p.circuito ? '#fff' : '#212529'}">${letra(p)}</text><title>${esc(nomePonto(doc, p))}${p.circuito ? ' · ' + esc(nomeCircuito(p.circuito)) : ' · sem circuito'}</title></g>`);
  }
  return `<svg id="planta" viewBox="${vb.x} ${vb.y} ${vb.w} ${vb.h}" preserveAspectRatio="xMidYMid meet" style="--r:${r}">${partes.join('')}</svg>`;
}

const precisa = (p) => Number(p.tensao) === TENSAO || p.tipo === 'rede' || p.tipo === 'coaxial';
function geral(p) {
  const pos = posPonto(est.doc, p);
  const d = divisaoDe(est.doc, p.divisao);
  return pos && d ? { x: (d.canto?.x || 0) + pos.x, y: (d.canto?.y || 0) + pos.y } : null;
}
function letra(p) {
  return { tomada: 'T', tomada_tampa: 'Tʷ', torre_tomadas: 'TT', bloco_tomadas: 'BT', interruptor: 'I', luz_teto: 'L', luz_parede: 'A', spot: 'S', fita_led: 'LED', fonte_24v: '24', rede: 'R', coaxial: 'TV', passa_cabos: 'PC', outro: '?' }[p.tipo] || '?';
}

/** Clique na planta: em modo de inserção cria o ponto ou coloca o quadro; senão seleciona. */
function cliquePlanta(ev) {
  const svg = $('#planta');
  if (!svg) return;
  const alvo = ev.target.closest('[data-ponto],[data-quadro]');
  if (!est.modo) {
    if (alvo?.dataset.ponto) est.selecionado = { tipo: 'ponto', id: alvo.dataset.ponto };
    else if (alvo?.dataset.quadro) est.selecionado = { tipo: 'quadro', id: alvo.dataset.quadro };
    else est.selecionado = null;
    render();
    return;
  }
  if (est.soLeitura) { msg('Só leitura.', 'erro'); return; }
  const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
  const m = pt.matrixTransform(svg.getScreenCTM().inverse());
  const d = divisoes().find((d) => dentro(d, m.x - (d.canto?.x || 0), m.y - (d.canto?.y || 0)));
  if (!d) { msg('Clica dentro de uma divisão.', 'aviso'); return; }
  const lx = m.x - (d.canto?.x || 0), ly = m.y - (d.canto?.y || 0);
  if (est.modo === 'ponto' && NO_TETO.has(est.tipoNovo)) { novoPonto(est.tipoNovo, d.id, null, 0, { x: lx, y: ly }); return; }
  const w = paredeMaisProxima(d, lx, ly);
  if (!w) return;
  if (est.modo === 'ponto') novoPonto(est.tipoNovo, d.id, w.id, w.dist, null);
  else if (est.modo === 'quadro') {
    const id = est.selecionado?.tipo === 'quadro' ? est.selecionado.id : garantirQuadro();
    const q = quadros().find((x) => x.id === id);
    guardarMeu(est.doc, est.alt, 'quadros', { ...q, divisao: d.id, parede: w.id, distancia: Math.round(w.dist), pos: posNaParede(d, w.id, w.dist, q.pos?.z ?? 1500) });
    est.modo = null; est.selecionado = { tipo: 'quadro', id };
    alterado();
  }
}

function dentro(d, x, y) {
  const c = d.contorno || [];
  let ok = false;
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const [xi, yi] = c[i], [xj, yj] = c[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ok = !ok;
  }
  return ok;
}

function paredeMaisProxima(d, x, y) {
  let melhor = null;
  for (const w of d.paredes || []) {
    const ab = paredeAB(d, w.id);
    if (!ab) continue;
    const dx = ab.b.x - ab.a.x, dy = ab.b.y - ab.a.y, L2 = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((x - ab.a.x) * dx + (y - ab.a.y) * dy) / L2));
    const px = ab.a.x + t * dx, py = ab.a.y + t * dy;
    const dist = Math.hypot(x - px, y - py);
    if (!melhor || dist < melhor.d) melhor = { id: w.id, d: dist, dist: t * Math.sqrt(L2) };
  }
  return melhor;
}

// ------------------------------------------------------------------ painéis

function painelSelecionado() {
  const s = est.selecionado;
  if (!s) {
    return `<div class="dica"><b>Planta.</b> Quadrados são os teus pontos (parede e teto); círculos são pontos de outras apps (Mobila: torres, fontes 24 V, LEDs).
      A cor é o circuito; branco = ainda sem circuito. Clica num ponto para o ver ou atribuir circuito.</div>` + legenda();
  }
  if (s.tipo === 'quadro') return painelQuadro(quadros().find((q) => q.id === s.id));
  const p = pontos().find((x) => x.id === s.id);
  if (!p) return '';
  const meu = eMeu(p);
  const div = divisaoDe(est.doc, p.divisao);
  const mov = p.movel ? movelDe(est.doc, p.movel) : null;
  const fonte = p.alimentadoPor ? pontos().find((x) => x.id === p.alimentadoPor) : null;
  const filhos = pontos().filter((x) => x.alimentadoPor === p.id);
  const dis = est.soLeitura ? 'disabled' : '';
  let h = `<h3>${esc(TIPOS_PONTO[p.tipo] || p.tipo)}</h3>
    <p class="sub">${esc(nomeDiv(p.divisao))}${mov ? ' · móvel <b>' + esc(mov.nome) + '</b>' : ''} · de <b>${esc(NOMES_APP[origemApp(p)] || origemApp(p))}</b><br><code>${esc(p.id)}</code></p>`;
  h += `<label>Circuito <select data-acao="circuito-ponto" data-id="${esc(p.id)}" ${dis} ${Number(p.tensao) === 24 ? 'title="Os pontos de 24 V seguem o circuito da fonte"' : ''}>${opcoesCircuito(p.circuito, p)}</select></label>`;
  if (Number(p.tensao) === 24 && fonte) h += `<p class="nota">Alimentado a 24 V por <a href="#" data-sel-ponto="${esc(fonte.id)}">${esc(nomePonto(est.doc, fonte))}</a>. Muda o circuito na fonte.</p>`;
  if (filhos.length) h += `<p class="nota">Alimenta ${filhos.length} ponto(s) de 24 V (${filhos.reduce((s, x) => s + (x.potencia || 0), 0)} W): seguem o circuito desta fonte.</p>`;
  if (!meu) {
    h += `<table class="ficha">${linhaFicha('Tensão', p.tensao + ' V')}${linhaFicha('Potência', p.potencia != null ? p.potencia + ' W' : '—')}
      ${p.modulos ? linhaFicha('Módulos', `${p.modulos.tomada || 0} tomada(s), ${p.modulos.rede || 0} rede, ${p.modulos.coaxial || 0} coaxial`) : linhaFicha('Quantidade', p.quantidade ?? 1)}
      ${p.comprimento ? linhaFicha('Comprimento', fmt(p.comprimento / 1000) + ' m') : ''}${p.modo ? linhaFicha('Montagem', p.modo) : ''}
      ${p.sugestaoCircuito ? linhaFicha('Sugere circuito de', TIPOS_CIRCUITO[p.sugestaoCircuito]?.nome || p.sugestaoCircuito) : ''}
      ${p.nota ? linhaFicha('Nota', p.nota) : ''}${p.entidadeHA ? linhaFicha('Home Assistant', p.entidadeHA) : ''}</table>
      <p class="nota">Este ponto é da ${esc(NOMES_APP[origemApp(p)] || origemApp(p))}: aqui só se atribui o circuito. O resto muda-se nessa app.</p>`;
    return h;
  }
  h += `<label>Tipo <select data-campo="tipo" data-id="${esc(p.id)}" ${dis}>${TIPOS_MEUS.map((t) => `<option value="${t}" ${t === p.tipo ? 'selected' : ''}>${TIPOS_PONTO[t]}</option>`).join('')}</select></label>`;
  if (p.parede) {
    h += `<label>Parede <select data-campo="parede" data-id="${esc(p.id)}" ${dis}>${opcoesParedes(div, p.parede)}</select></label>
      <div class="lado"><label>Distância ao canto (mm) <input type="number" step="10" data-campo="distancia" data-id="${esc(p.id)}" value="${p.distancia ?? 0}" ${dis}></label>
      <label>Altura (mm) <input type="number" step="10" data-campo="z" data-id="${esc(p.id)}" value="${p.pos?.z ?? 0}" ${dis}></label></div>`;
  } else {
    h += `<div class="lado"><label>x (mm) <input type="number" step="10" data-campo="x" data-id="${esc(p.id)}" value="${Math.round(p.pos?.x ?? 0)}" ${dis}></label>
      <label>y (mm) <input type="number" step="10" data-campo="y" data-id="${esc(p.id)}" value="${Math.round(p.pos?.y ?? 0)}" ${dis}></label></div>`;
  }
  h += `<div class="lado"><label>Quantidade <input type="number" min="1" data-campo="quantidade" data-id="${esc(p.id)}" value="${p.quantidade ?? 1}" ${dis}></label>
    <label>Potência (W) <input type="number" min="0" data-campo="potencia" data-id="${esc(p.id)}" value="${p.potencia ?? ''}" placeholder="—" ${dis}></label></div>
    <label>Entidade Home Assistant <input data-campo="entidadeHA" data-id="${esc(p.id)}" value="${esc(p.entidadeHA || '')}" placeholder="ex. light.escritorio" ${dis}></label>
    <label>Nota <input data-campo="nota" data-id="${esc(p.id)}" value="${esc(p.nota || '')}" ${dis}></label>
    <button class="perigo" data-acao="apagar-ponto" data-id="${esc(p.id)}" ${dis}>Apagar ponto</button>`;
  return h;
}
const linhaFicha = (a, b) => `<tr><th>${esc(a)}</th><td>${esc(b)}</td></tr>`;

function legenda() {
  if (!circuitos().length) return '';
  return `<h4>Circuitos</h4><ul class="legenda">${circuitos().map((c) => `<li><i style="background:${corCircuito(c.id)}"></i>${esc(c.nome)}</li>`).join('')}<li><i class="vazio"></i>Sem circuito</li></ul>`;
}

function painelQuadro(q) {
  if (!q) return '';
  const meu = eMeu(q);
  const dis = est.soLeitura || !meu ? 'disabled' : '';
  const div = divisaoDe(est.doc, q.divisao);
  return `<h3>${esc(q.nome)}</h3><p class="sub"><code>${esc(q.id)}</code></p>
    <label>Nome <input data-qcampo="nome" data-id="${esc(q.id)}" value="${esc(q.nome)}" ${dis}></label>
    <label>Divisão <select data-qcampo="divisao" data-id="${esc(q.id)}" ${dis}><option value="">— por colocar —</option>${divisoes().map((d) => `<option value="${esc(d.id)}" ${d.id === q.divisao ? 'selected' : ''}>${esc(d.nome)}</option>`).join('')}</select></label>
    ${div ? `<label>Parede <select data-qcampo="parede" data-id="${esc(q.id)}" ${dis}>${opcoesParedes(div, q.parede)}</select></label>
    <div class="lado"><label>Distância (mm) <input type="number" step="10" data-qcampo="distancia" data-id="${esc(q.id)}" value="${q.distancia ?? 0}" ${dis}></label>
    <label>Altura (mm) <input type="number" step="10" data-qcampo="z" data-id="${esc(q.id)}" value="${q.pos?.z ?? 1500}" ${dis}></label></div>` : ''}
    <button data-acao="modo-quadro" ${dis}>Colocar na planta (clicar junto a uma parede)</button>
    ${meu ? `<button class="perigo" data-acao="apagar-quadro" data-id="${esc(q.id)}" ${dis}>Apagar quadro</button>` : ''}`;
}

function vistaPlanta() {
  const dis = est.soLeitura ? 'disabled' : '';
  return `<div class="barra">
      <label>Divisão <select data-acao="filtro-div"><option value="">Todas</option>${divisoes().map((d) => `<option value="${esc(d.id)}" ${d.id === est.filtroDiv ? 'selected' : ''}>${esc(d.nome)}</option>`).join('')}</select></label>
      <label>Novo ponto <select data-acao="tipo-novo" ${dis}>${TIPOS_MEUS.map((t) => `<option value="${t}" ${t === est.tipoNovo ? 'selected' : ''}>${TIPOS_PONTO[t]}${NO_TETO.has(t) ? ' (teto)' : ''}</option>`).join('')}</select></label>
      <button data-acao="modo-ponto" class="${est.modo === 'ponto' ? 'ativo' : ''}" ${dis}>${est.modo === 'ponto' ? 'A colocar… (clica na planta)' : '+ Colocar ponto'}</button>
      <button data-acao="modo-quadro" class="${est.modo === 'quadro' ? 'ativo' : ''}" ${dis}>${est.modo === 'quadro' ? 'A colocar quadro…' : 'Colocar quadro'}</button>
      ${est.modo ? '<button data-acao="cancelar-modo">Cancelar</button>' : ''}
    </div>
    <div class="planta-wrap"><div class="planta">${divisoes().length ? svgPlanta() : '<p class="vazio">O casa.json ainda não tem divisões. Abre a app de planta ou a Mobila (pode importar as divisões da Casa 3D) e depois recarrega.</p>'}</div>
    <aside class="painel">${painelSelecionado()}</aside></div>`;
}

function vistaPontos() {
  const dis = est.soLeitura ? 'disabled' : '';
  const apps = [...new Set(pontos().map(origemApp))];
  const lista = pontos().filter((p) => (!est.filtroDiv || p.divisao === est.filtroDiv) && (!est.filtroOrigem || origemApp(p) === est.filtroOrigem));
  return `<div class="barra">
      <label>Divisão <select data-acao="filtro-div"><option value="">Todas</option>${divisoes().map((d) => `<option value="${esc(d.id)}" ${d.id === est.filtroDiv ? 'selected' : ''}>${esc(d.nome)}</option>`).join('')}</select></label>
      <label>App <select data-acao="filtro-origem"><option value="">Todas</option>${apps.map((a) => `<option value="${esc(a)}" ${a === est.filtroOrigem ? 'selected' : ''}>${esc(NOMES_APP[a] || a)}</option>`).join('')}</select></label>
      <button data-acao="atribuir-auto" ${dis}>Atribuir circuitos automaticamente</button>
    </div>
    <table class="tabela"><thead><tr><th>Ponto</th><th>Divisão</th><th>Móvel</th><th>App</th><th>Tensão</th><th>Potência</th><th>Circuito</th></tr></thead><tbody>
    ${lista.map((p) => {
      const mov = p.movel ? movelDe(est.doc, p.movel) : null;
      return `<tr class="${p.circuito || !precisa(p) ? '' : 'falta'}"><td><a href="#" data-sel-ponto="${esc(p.id)}">${esc(TIPOS_PONTO[p.tipo] || p.tipo)}${(p.quantidade ?? 1) > 1 ? ' ×' + p.quantidade : ''}</a>${p.nota ? `<div class="sub">${esc(p.nota)}</div>` : ''}</td>
        <td>${esc(nomeDiv(p.divisao))}</td><td>${esc(mov?.nome || '')}</td><td>${esc(NOMES_APP[origemApp(p)] || origemApp(p))}</td>
        <td>${p.tensao} V</td><td>${p.potencia != null ? p.potencia + ' W' : ''}</td>
        <td>${precisa(p) || p.circuito ? `<select data-acao="circuito-ponto" data-id="${esc(p.id)}" ${dis}>${opcoesCircuito(p.circuito, p)}</select>` : '<span class="sub">não precisa</span>'}</td></tr>`;
    }).join('') || '<tr><td colspan="7" class="vazio">Sem pontos.</td></tr>'}
    </tbody></table>`;
}

function vistaCircuitos(ver) {
  const dis = est.soLeitura ? 'disabled' : '';
  return `<div class="barra">
      <label>Tipo <select id="tipo-circuito" ${dis}>${Object.entries(TIPOS_CIRCUITO).map(([k, t]) => `<option value="${k}">${t.nome}</option>`).join('')}</select></label>
      <button data-acao="novo-circuito" ${dis}>+ Novo circuito</button>
      <button data-acao="criar-sugeridos" ${dis}>Criar circuitos que faltam</button>
      <button data-acao="atribuir-auto" ${dis}>Atribuir pontos automaticamente</button>
    </div>
    <div class="cartoes">${ver.circuitos.map((v) => cartaoCircuito(v, dis)).join('') || '<p class="vazio">Ainda não há circuitos. Usa “Criar circuitos que faltam” para começar pelas divisões com pontos.</p>'}</div>`;
}

function cartaoCircuito(v, dis0) {
  const c = v.circuito;
  const meu = eMeu(c);
  const dis = dis0 || (!meu ? 'disabled' : '');
  const pct = v.capacidade ? Math.min(100, (v.carga / v.capacidade) * 100) : 0;
  const nivel = v.avisos.some((a) => a.nivel === 'erro') ? 'erro' : v.avisos.some((a) => a.nivel === 'aviso') ? 'aviso' : 'ok';
  const sem230 = c.tipo === 'rede' || c.tipo === 'tv';
  return `<div class="cartao ${nivel}" style="border-left-color:${corCircuito(c.id)}">
    <div class="lado"><label class="grande">Nome <input data-ccampo="nome" data-id="${esc(c.id)}" value="${esc(c.nome)}" ${dis}></label>
    <label>Tipo <select data-ccampo="tipo" data-id="${esc(c.id)}" ${dis}>${Object.entries(TIPOS_CIRCUITO).map(([k, t]) => `<option value="${k}" ${k === c.tipo ? 'selected' : ''}>${t.nome}</option>`).join('')}</select></label></div>
    <div class="lado">
      <label>Quadro <select data-ccampo="quadro" data-id="${esc(c.id)}" ${dis}><option value="">—</option>${quadros().map((q) => `<option value="${esc(q.id)}" ${q.id === c.quadro ? 'selected' : ''}>${esc(q.nome)}</option>`).join('')}</select></label>
      ${sem230 ? '' : `<label>Disjuntor <select data-ccampo="disjuntor" data-id="${esc(c.id)}" ${dis}><option value="">—</option>${DISJUNTORES.map((a) => `<option value="${a}" ${a === c.disjuntor ? 'selected' : ''}>${a} A</option>`).join('')}</select></label>
      <label>Secção <select data-ccampo="seccao" data-id="${esc(c.id)}" ${dis}><option value="">—</option>${SECCOES.map((s) => `<option value="${s}" ${s === c.seccao ? 'selected' : ''}>${fmt(s)} mm²</option>`).join('')}</select></label>
      <label>Diferencial <select data-ccampo="diferencial" data-id="${esc(c.id)}" ${dis}><option value="">—</option>${['30mA', '300mA'].map((s) => `<option value="${s}" ${s === c.diferencial ? 'selected' : ''}>${s.replace('mA', ' mA')}</option>`).join('')}</select></label>`}
    </div>
    ${sem230 ? '' : `<div class="carga"><div class="barra-carga"><i style="width:${pct}%" class="${nivel}"></i></div><span>${v.carga} W de ${v.capacidade} W${v.tomadas ? ` · ${v.tomadas} tomada(s)` : ''}</span></div>`}
    <div class="sub">${v.pontos.length} ponto(s): ${v.pontos.slice(0, 12).map((p) => `<a href="#" data-sel-ponto="${esc(p.id)}">${esc(nomePonto(est.doc, p))}</a>`).join(', ')}${v.pontos.length > 12 ? '…' : ''}</div>
    ${v.avisos.length ? `<ul class="avisos">${v.avisos.map((a) => `<li class="${a.nivel}">${esc(a.texto)}</li>`).join('')}</ul>` : ''}
    ${meu ? `<button class="perigo pequeno" data-acao="apagar-circuito" data-id="${esc(c.id)}" ${dis}>Apagar circuito</button>` : `<p class="nota">Circuito de ${esc(origemApp(c))}.</p>`}
  </div>`;
}

function vistaQuadro(ver) {
  const dis = est.soLeitura ? 'disabled' : '';
  const ext = extensao(est.doc);
  return `<div class="barra"><button data-acao="novo-quadro" ${dis}>+ Novo quadro</button>
      <label>Potência contratada (kVA) <input type="number" step="0.15" min="0" id="potencia-contratada" value="${ext.potenciaContratada ?? ''}" placeholder="ex. 6,9" ${dis}></label>
      <span class="sub">Potência ligada: ${fmt(ver.total / 1000)} kW</span></div>
    <div class="quadros">${quadros().map((q) => `<div class="cartao">${painelQuadro(q)}</div>`).join('') || '<p class="vazio">Sem quadros.</p>'}</div>
    <h3>Esquema unifilar</h3>${unifilar(ver)}
    <p class="nota">Esquema de projeto. A montagem do quadro e a ligação à rede de 230 V são feitas por um eletricista certificado.</p>`;
}

function unifilar(ver) {
  const blocos = [];
  for (const q of quadros()) {
    const cs = circuitos().filter((c) => c.quadro === q.id);
    if (!cs.length) continue;
    const grupos = gruposDiferenciais(cs);
    const largCir = 120, x0 = 40;
    const W = Math.max(500, x0 + cs.length * largCir + grupos.length * 20 + 40);
    const H = 330;
    const s = [`<text x="10" y="20" class="t-quadro">${esc(q.nome)}</text>`,
      `<line x1="${W / 2}" y1="30" x2="${W / 2}" y2="60" class="fio"/>`,
      `<rect x="${W / 2 - 22}" y="60" width="44" height="34" class="aparelho"/><text x="${W / 2}" y="82" class="t">IG 40 A</text>`,
      `<line x1="${W / 2}" y1="94" x2="${W / 2}" y2="110" class="fio"/>`,
      `<line x1="${x0}" y1="110" x2="${W - 40}" y2="110" class="barramento"/>`];
    let x = x0;
    for (const g of grupos) {
      const gx0 = x, gx1 = x + g.circuitos.length * largCir;
      const gm = (gx0 + gx1) / 2;
      s.push(`<line x1="${gm}" y1="110" x2="${gm}" y2="128" class="fio"/>`);
      if (g.diferencial) s.push(`<rect x="${gm - 30}" y="128" width="60" height="34" class="aparelho dif"/><text x="${gm}" y="143" class="t">ID 40 A</text><text x="${gm}" y="156" class="t">${esc(g.diferencial.replace('mA', ' mA'))}</text>`);
      else s.push(`<line x1="${gm}" y1="128" x2="${gm}" y2="162" class="fio"/>`);
      s.push(`<line x1="${gx0 + largCir / 2}" y1="176" x2="${gx1 - largCir / 2}" y2="176" class="fio"/><line x1="${gm}" y1="162" x2="${gm}" y2="176" class="fio"/>`);
      for (const c of g.circuitos) {
        const cx = x + largCir / 2;
        const v = ver.circuitos.find((k) => k.circuito.id === c.id);
        const erro = v?.avisos.some((a) => a.nivel === 'erro');
        s.push(`<line x1="${cx}" y1="176" x2="${cx}" y2="194" class="fio"/>`);
        if (c.disjuntor) s.push(`<rect x="${cx - 24}" y="194" width="48" height="30" class="aparelho ${erro ? 'erro' : ''}"/><text x="${cx}" y="214" class="t">${c.disjuntor} A</text>`);
        else s.push(`<line x1="${cx}" y1="194" x2="${cx}" y2="224" class="fio tracejado"/>`);
        s.push(`<line x1="${cx}" y1="224" x2="${cx}" y2="262" class="fio" style="stroke:${corCircuito(c.id)}"/>`);
        if (c.seccao) s.push(`<text x="${cx + 4}" y="246" class="t pequeno" style="text-anchor:start">3G${fmt(c.seccao)}</text>`);
        s.push(`<text x="${cx}" y="280" class="t nome">${esc(c.nome.length > 18 ? c.nome.slice(0, 17) + '…' : c.nome)}</text>`);
        s.push(`<text x="${cx}" y="296" class="t pequeno">${v ? v.pontos.length + ' pt · ' + v.carga + ' W' : ''}</text>`);
        x += largCir;
      }
      x += 20;
    }
    blocos.push(`<svg class="unifilar" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${s.join('')}</svg>`);
  }
  return blocos.join('') || '<p class="vazio">Liga circuitos a um quadro para ver o esquema.</p>';
}

function vistaMaterial(ver) {
  const ext = extensao(est.doc);
  const m = listaMaterial(est.doc, ver, ext.precos || {});
  const dis = est.soLeitura ? 'disabled' : '';
  let grupo = '';
  const linhas = m.linhas.map((l) => {
    const cab = l.grupo !== grupo ? `<tr class="grupo"><th colspan="5">${esc(l.grupo)}</th></tr>` : '';
    grupo = l.grupo;
    return `${cab}<tr><td>${esc(l.artigo)}</td><td class="num">${fmt(l.qtd)} ${l.unidade}</td>
      <td class="num"><input type="number" step="0.01" min="0" data-preco="${esc(l.artigo)}" value="${l.preco}" ${dis}> €</td><td class="num">${l.total.toFixed(2)} €</td></tr>`;
  }).join('');
  return `<div class="barra"><button data-acao="csv">Exportar CSV</button>
    ${m.estimado ? '<span class="aviso-txt">Comprimentos de cabo estimados por alto: coloca o quadro na planta para medir.</span>' : ''}</div>
    <table class="tabela material"><thead><tr><th>Artigo</th><th>Qtd.</th><th>Preço un.</th><th>Total</th></tr></thead><tbody>${linhas || '<tr><td colspan="4" class="vazio">Sem material: cria circuitos e pontos.</td></tr>'}</tbody>
    <tfoot><tr><th colspan="3">Total (material, sem IVA e sem mão de obra)</th><th class="num">${m.total.toFixed(2)} €</th></tr></tfoot></table>
    <p class="nota">Aparelhagem dos móveis (torres, fontes, LEDs) vem na lista da Mobila. Preços editáveis e guardados no casa.json (extensoes.eletricidade).</p>`;
}

function vistaVerificacao(ver) {
  const todos = [
    ...ver.gerais.map((a) => ({ ...a, onde: 'Geral' })),
    ...ver.circuitos.flatMap((v) => v.avisos.map((a) => ({ ...a, onde: v.circuito.nome }))),
    ...ver.fontes.flatMap((f) => f.avisos.map((a) => ({ ...a, onde: nomePonto(est.doc, f.fonte) }))),
  ];
  const ordem = { erro: 0, aviso: 1, info: 2 };
  todos.sort((a, b) => ordem[a.nivel] - ordem[b.nivel]);
  return `<p>${ver.erros} erro(s), ${ver.avisos} aviso(s).</p>
    <h3>Fontes de 24 V (Mobila)</h3>
    <table class="tabela"><thead><tr><th>Fonte</th><th>Potência</th><th>Consumo dos LEDs</th><th>Circuito 230 V</th></tr></thead><tbody>
    ${ver.fontes.map((f) => `<tr><td><a href="#" data-sel-ponto="${esc(f.fonte.id)}">${esc(nomePonto(est.doc, f.fonte))}</a></td><td>${f.fonte.potencia ?? '—'} W</td><td>${f.consumo} W (${f.filhos.length} ponto(s))</td><td>${esc(nomeCircuito(f.fonte.circuito) || '—')}</td></tr>`).join('') || '<tr><td colspan="4" class="vazio">Sem fontes.</td></tr>'}
    </tbody></table>
    <h3>Avisos</h3><ul class="avisos grande">${todos.map((a) => `<li class="${a.nivel}"><b>${esc(a.onde)}:</b> ${esc(a.texto)}</li>`).join('') || '<li class="ok">Tudo certo.</li>'}</ul>
    <p class="nota">Verificação de projeto com valores de referência. Antes de ligar, o eletricista certificado confirma tudo no local.</p>`;
}

// ------------------------------------------------------------------ render

function renderTopo() {
  const t = $('#topo');
  if (!t) return;
  const d = est.doc;
  const pend = haAlteracoes(est.alt);
  const estado = !d ? '' : est.substituir && !pend ? '<span class="pill aviso">Importado</span>' : est.soLeitura ? '<span class="pill erro">Só leitura</span>'
    : est.aGravar ? '<span class="pill">A gravar…</span>'
    : pend ? '<span class="pill aviso">Por gravar</span>' : '<span class="pill ok">Gravado</span>';
  t.innerHTML = `<div class="marca">⚡ Eletricidade <small>${VERSAO}</small></div>
    <div class="ficheiro">${est.destino ? esc(est.destino.descricao) : 'Nenhum ficheiro'}${d ? ` · revisão ${d.revisao ?? 0}${d.atualizadoPor ? ' · ' + esc(d.atualizadoPor) : ''}` : ''} ${estado}</div>
    <div class="botoes">
      ${PLAT === 'windows' ? '<button data-acao="outro-caminho">Outro ficheiro…</button>' : ''}
      ${PLAT !== 'windows' ? `<button data-acao="escolher">${PLAT === 'android' ? 'Importar…' : 'Abrir casa.json…'}</button>` : ''}
      ${PLAT === 'browser' ? '<button data-acao="exemplo">Exemplo</button>' : ''}
      <button data-acao="recarregar" ${!est.destino || est.destino.importado ? 'disabled' : ''}>Recarregar</button>
      <label class="auto"><input type="checkbox" data-acao="auto" ${est.auto ? 'checked' : ''}> gravar sozinho</label>
      <button class="primario" data-acao="gravar" ${!d || est.soLeitura || (!pend && !est.substituir) ? 'disabled' : ''}>Gravar</button>
      ${PLAT === 'android' ? '<button data-acao="partilhar">Partilhar</button>' : ''}
    </div>`;
}

function renderMensagens() {
  const m = $('#mensagens');
  if (!m) return;
  const agora = Date.now();
  m.innerHTML = est.mensagens.filter((x) => agora - x.t < 9000).map((x) => `<div class="msg ${x.nivel}">${esc(x.texto)}</div>`).join('');
  const l = $('#avisos-leitura');
  if (l) l.innerHTML = est.avisosLeitura.map((t) => `<div>${esc(t)}</div>`).join('');
}
setInterval(renderMensagens, 5000);

function render() {
  renderTopo();
  renderMensagens();
  const c = $('#conteudo');
  if (!est.doc) {
    c.innerHTML = `<div class="inicio"><h2>Abrir a casa</h2>
      <p>A Eletricidade trabalha sobre o <b>casa.json</b> partilhado com a Mobila, o Decorador e a app de planta.
      ${PLAT === 'windows' ? `Por omissão está em <code>${esc(CAMINHO_WINDOWS)}</code>.` : ''}</p>
      ${PLAT === 'windows' ? `<button class="primario" data-acao="abrir-omissao">Abrir ${esc(CAMINHO_WINDOWS)}</button> <button data-acao="outro-caminho">Outro ficheiro…</button>` : ''}
      ${PLAT === 'android' ? '<button class="primario" data-acao="abrir-omissao">Abrir Documentos/Casa/casa.json</button> <button data-acao="escolher">Importar outro…</button>' : ''}
      ${PLAT === 'browser' ? '<button class="primario" data-acao="escolher">Abrir casa.json…</button> <button data-acao="exemplo">Ver com o exemplo</button>' : ''}
      </div>`;
    return;
  }
  const ver = verificar(est.doc);
  const tabs = [['planta', 'Planta'], ['pontos', `Pontos (${pontos().length})`], ['circuitos', `Circuitos (${circuitos().length})`], ['quadro', 'Quadro e unifilar'], ['material', 'Material e orçamento'], ['verificacao', `Verificação${ver.erros ? ` <b class="n erro">${ver.erros}</b>` : ''}${ver.avisos ? ` <b class="n aviso">${ver.avisos}</b>` : ''}`]];
  const vista = { planta: vistaPlanta, pontos: vistaPontos, circuitos: vistaCircuitos, quadro: vistaQuadro, material: vistaMaterial, verificacao: vistaVerificacao }[est.separador](ver);
  const scroll = $('.vista')?.scrollTop || 0;
  c.innerHTML = `<div id="lig-el"></div><nav class="tabs">${tabs.map(([k, n]) => `<button data-tab="${k}" class="${k === est.separador ? 'ativo' : ''}">${n}</button>`).join('')}</nav><div class="vista">${vista}</div>`;
  const v = $('.vista'); if (v) v.scrollTop = scroll;
  avisoLigacoes();
}

// ------------------------------------------------------------------ eventos

document.addEventListener('click', async (ev) => {
  const sel = ev.target.closest('[data-sel-ponto]');
  if (sel) { ev.preventDefault(); est.selecionado = { tipo: 'ponto', id: sel.dataset.selPonto }; est.separador = 'planta'; const p = pontos().find((x) => x.id === sel.dataset.selPonto); if (p && est.filtroDiv && p.divisao !== est.filtroDiv) est.filtroDiv = ''; render(); return; }
  const tab = ev.target.closest('[data-tab]');
  if (tab) { est.separador = tab.dataset.tab; est.modo = null; render(); return; }
  if (ev.target.closest('#planta')) { cliquePlanta(ev); return; }
  const b = ev.target.closest('button[data-acao]');
  if (!b) return;
  const id = b.dataset.id;
  try {
    switch (b.dataset.acao) {
      case 'abrir-omissao': await abrir(abrirDestino(localStorage.getItem('eletricidade.caminho') || undefined)); break;
      case 'outro-caminho': { const c = await escolherCaminho(est.destino?.caminho); if (c) await abrir(abrirDestino(c)); break; }
      case 'escolher': { const d = await escolherFicheiro(); if (d) await abrir(d); break; }
      case 'exemplo': await abrirExemplo(); break;
      case 'recarregar': await recarregar(); break;
      case 'gravar': clearTimeout(temporizador); await gravar(); break;
      case 'partilhar': await est.destino?.partilhar?.(); break;
      case 'modo-ponto': est.modo = est.modo === 'ponto' ? null : 'ponto'; est.separador = 'planta'; render(); break;
      case 'modo-quadro': if (!quadros().length) garantirQuadro(); if (est.selecionado?.tipo !== 'quadro') est.selecionado = { tipo: 'quadro', id: quadros().find(eMeu)?.id }; est.modo = 'quadro'; est.separador = 'planta'; render(); break;
      case 'cancelar-modo': est.modo = null; render(); break;
      case 'apagar-ponto': if (confirm('Apagar este ponto?')) { apagarMeu(est.doc, est.alt, 'pontos', id); est.selecionado = null; alterado(); } break;
      case 'apagar-circuito': if (confirm('Apagar este circuito? Os pontos ficam sem circuito.')) { apagarMeu(est.doc, est.alt, 'circuitos', id); alterado(); } break;
      case 'apagar-quadro': if (confirm('Apagar este quadro?')) { apagarMeu(est.doc, est.alt, 'quadros', id); est.selecionado = null; alterado(); } break;
      case 'novo-circuito': novoCircuito($('#tipo-circuito').value); alterado(); break;
      case 'novo-quadro': { const qid = novoId(est.doc, 'qd', 'quadro'); guardarMeu(est.doc, est.alt, 'quadros', { id: qid, nome: `Quadro ${quadros().length + 1}`, divisao: null, parede: null, pos: null }); alterado(); break; }
      case 'criar-sugeridos': criarSugeridos(); break;
      case 'atribuir-auto': atribuirAuto(); break;
      case 'csv': exportarCSV(); break;
      default: break;
    }
  } catch (e) { msg(e.message || String(e), 'erro'); }
});

document.addEventListener('change', (ev) => {
  const t = ev.target;
  if (!est.doc && t.dataset.acao !== 'auto') return;
  try {
    if (t.dataset.acao === 'auto') { est.auto = t.checked; localStorage.setItem('eletricidade.auto', t.checked ? '1' : '0'); if (est.auto && haAlteracoes(est.alt)) alterado(); return; }
    if (t.dataset.acao === 'filtro-div') { est.filtroDiv = t.value; render(); return; }
    if (t.dataset.acao === 'filtro-origem') { est.filtroOrigem = t.value; render(); return; }
    if (t.dataset.acao === 'tipo-novo') { est.tipoNovo = t.value; est.modo = 'ponto'; render(); return; }
    if (t.dataset.acao === 'circuito-ponto') {
      const p = pontos().find((x) => x.id === t.dataset.id);
      if (p && eMeu(p)) atualizarMeuPonto(p.id, { circuito: t.value || null });
      else { atribuirCircuito(est.doc, est.alt, t.dataset.id, t.value || null); alterado(); }
      return;
    }
    if (t.dataset.campo) {
      const p = pontos().find((x) => x.id === t.dataset.id);
      if (!p) return;
      const k = t.dataset.campo, v = t.value;
      const n = (x) => (x === '' ? null : Number(x));
      if (k === 'z') atualizarMeuPonto(p.id, { pos: { ...p.pos, z: n(v) ?? 0 } });
      else if (k === 'x' || k === 'y') atualizarMeuPonto(p.id, { pos: { ...p.pos, [k]: n(v) ?? 0 } });
      else if (k === 'tipo') {
        const camp = { tipo: v, tensao: ['rede', 'coaxial'].includes(v) ? 0 : TENSAO };
        const div = divisaoDe(est.doc, p.divisao);
        if (NO_TETO.has(v) && p.parede) Object.assign(camp, { parede: null, distancia: undefined, pos: { ...p.pos, z: div?.peDireito || 2600 } });
        if (!NO_TETO.has(v) && !p.parede && div) { const w = paredeMaisProxima(div, p.pos.x, p.pos.y); Object.assign(camp, { parede: w.id, distancia: Math.round(w.dist), pos: { ...p.pos, z: ALTURA_OMISSAO[v] ?? 300 } }); }
        atualizarMeuPonto(p.id, camp);
      } else if (k === 'quantidade' || k === 'potencia' || k === 'distancia') atualizarMeuPonto(p.id, { [k]: n(v) ?? (k === 'quantidade' ? 1 : undefined) });
      else atualizarMeuPonto(p.id, { [k]: v || undefined });
      return;
    }
    if (t.dataset.ccampo) {
      const c = circuitos().find((x) => x.id === t.dataset.id);
      if (!c) return;
      const k = t.dataset.ccampo;
      let v = t.value;
      if (k === 'disjuntor' || k === 'seccao') v = v === '' ? null : Number(v);
      if (v === '') v = null;
      const n = { ...c, [k]: v };
      if (k === 'tipo') Object.assign(n, circuitoNovo(v));
      guardarMeu(est.doc, est.alt, 'circuitos', n);
      alterado();
      return;
    }
    if (t.dataset.qcampo) {
      const q = quadros().find((x) => x.id === t.dataset.id);
      if (!q) return;
      const k = t.dataset.qcampo;
      const n = { ...q };
      if (k === 'nome') n.nome = t.value;
      if (k === 'divisao') { n.divisao = t.value || null; const d = divisaoDe(est.doc, n.divisao); n.parede = d?.paredes?.[0]?.id || null; n.distancia = 0; }
      if (k === 'parede') n.parede = t.value;
      if (k === 'distancia') n.distancia = Number(t.value) || 0;
      const z = k === 'z' ? Number(t.value) || 0 : (q.pos?.z ?? 1500);
      const d = divisaoDe(est.doc, n.divisao);
      n.pos = d && n.parede ? posNaParede(d, n.parede, n.distancia || 0, z) : null;
      guardarMeu(est.doc, est.alt, 'quadros', n);
      alterado();
      return;
    }
    if (t.dataset.preco !== undefined) {
      const ext = { ...extensao(est.doc) };
      ext.precos = { ...(ext.precos || {}), [t.dataset.preco]: Number(t.value) || 0 };
      definirExtensao(est.doc, est.alt, ext);
      alterado();
      return;
    }
    if (t.id === 'potencia-contratada') {
      const ext = { ...extensao(est.doc) };
      const v = Number(String(t.value).replace(',', '.'));
      if (v > 0) ext.potenciaContratada = v; else delete ext.potenciaContratada;
      definirExtensao(est.doc, est.alt, ext);
      alterado();
    }
  } catch (e) { msg(e.message || String(e), 'erro'); }
});

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && est.modo) { est.modo = null; render(); }
  if ((ev.ctrlKey || ev.metaKey) && ev.key === 's') { ev.preventDefault(); clearTimeout(temporizador); gravar(); }
});

function exportarCSV() {
  const ext = extensao(est.doc);
  const m = listaMaterial(est.doc, verificar(est.doc), ext.precos || {});
  const linhas = [['Grupo', 'Artigo', 'Quantidade', 'Unidade', 'Preço unitário (€)', 'Total (€)'], ...m.linhas.map((l) => [l.grupo, l.artigo, l.qtd, l.unidade, l.preco, l.total]), ['', 'Total', '', '', '', m.total]];
  const csv = '\uFEFF' + linhas.map((l) => l.map((x) => `"${String(x).replace('.', ',').replace(/"/g, '""')}"`).join(';')).join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'material-eletricidade.csv';
  document.body.appendChild(a); a.click(); a.remove();
}

async function abrirExemplo() {
  const r = await fetch('exemplo-casa.json');
  const texto = await r.text();
  await abrir({ descricao: 'exemplo (não grava)', podeGravar: false, importado: true, ler: async () => ({ existe: true, texto, marca: null }), marca: async () => null });
}

// ------------------------------------------------------------------ arranque

document.body.innerHTML = `<header id="topo"></header>
  <div class="seguranca">⚠ A ligação à rede de 230 V tem de ser feita por um <b>eletricista certificado</b>. Esta app serve para projetar; não substitui o projeto nem a inspeção da instalação.</div>
  <div id="avisos-leitura"></div><div id="mensagens"></div><main id="conteudo"></main>`;
if (PLAT === 'windows') abrir(abrirDestino(localStorage.getItem('eletricidade.caminho') || CAMINHO_WINDOWS));
else if (PLAT === 'android') abrir(abrirDestino());
else render();
void APP;
