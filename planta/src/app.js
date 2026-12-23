// Planta: desenha as divisões da casa (pisos, paredes com espessura, portas e janelas, pé-direito) em 2D e 3D
// e é a dona de `divisoes` no casa.json partilhado. Importa a planta da Casa 3D só em leitura.
import {
  analisar, novasAlteracoes, haAlteracoes, copiarAlteracoes, guardarDivisao, apagarDivisao, novaDivisao, prepararGravacao,
  serializar, eMinha, divisaoDe, definirContorno, inserirVertice, apagarVertice, novoIdAbertura, pisos, guardarPisos,
  renomearPiso, casaVazia, temReferencias,
} from './casa.js';
import { converterCasa3D, aplicarImportacao, URL_CASA3D } from './casa3d.js';
import { contornoGlobal, paredeGeom, area, perimetro, verificarDivisao, espessuraDe, PE_DIREITO } from './geometria.js';
import { abrirDestino, escolherCaminho, escolherFicheiro, plataforma, descarregar, buscarJSON, lerFicheiroJSON, CAMINHO_WINDOWS } from './ficheiros.js';
import { Vista2D } from './vista2d.js';

export const VERSAO = '0.1.3';
export const NOME_APP = 'Planta divisões';
const $ = (s, e = document) => e.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const fmt = (v, d = 0) => Number(v || 0).toLocaleString('pt-PT', { maximumFractionDigits: d, minimumFractionDigits: d });
const PLAT = plataforma();
const NOME_PISO = (n) => n || '(sem piso)';

const est = {
  destino: null, doc: null, alt: novasAlteracoes(), soLeitura: false, marca: null, avisosLeitura: [], substituir: false,
  piso: localStorage.getItem('planta.piso') ?? null, modo: '2d', ferramenta: 'sel', sel: null,
  grelha: +(localStorage.getItem('planta.grelha') ?? 50), fantasma: true, todosPisos: true, corte: 0,
  desfazer: [], refazer: [], discoMudou: false, aGravar: false, mensagens: [],
};

// ------------------------------------------------------------------ mensagens

function avisar(texto, tipo = 'info', ms = 5000) {
  const m = { texto, tipo, id: Math.random() };
  est.mensagens.push(m);
  desenharMensagens();
  setTimeout(() => { est.mensagens = est.mensagens.filter((x) => x !== m); desenharMensagens(); }, ms);
}
function desenharMensagens() {
  const el = $('#mensagens');
  if (el) el.innerHTML = est.mensagens.map((m) => `<div class="msg ${m.tipo}">${esc(m.texto)}</div>`).join('');
}

// ------------------------------------------------------------------ ficheiro

async function abrir(destino) {
  est.destino = destino;
  if (!destino) { render(); return; }
  if (destino.caminho) localStorage.setItem('planta.caminho', destino.caminho);
  try {
    const r = await destino.ler();
    est.alt = novasAlteracoes(); est.substituir = false; est.discoMudou = false;
    if (!r.existe) {
      est.doc = casaVazia(); est.soLeitura = false; est.marca = null;
      est.avisosLeitura = [`Ainda não existe ${destino.descricao}. Ao gravar crio-o. Podes começar por "Importar da Casa 3D".`];
    } else {
      const a = analisar(r.texto);
      est.doc = a.doc; est.soLeitura = a.soLeitura; est.avisosLeitura = a.avisos; est.marca = r.marca;
      if (destino.importado) {
        est.substituir = true;
        est.avisosLeitura.push('Ficheiro importado. Ao gravar vai para ' + (PLAT === 'android' ? 'Documentos/Casa/casa.json' : 'um ficheiro descarregado') + '.');
      }
    }
  } catch (e) {
    est.doc = null;
    est.avisosLeitura = [e.message || String(e)];
  }
  est.sel = null; est.desfazer = []; est.refazer = [];
  acertarPiso();
  render();
  vista2d?.enquadrar(divisoesPiso());
}

/** Volta a ler o disco. Com alterações por gravar não troca o documento (a fusão é feita ao gravar). */
async function verificarDisco() {
  if (!est.destino || est.destino.importado || !est.destino.marca || est.aGravar) return;
  try {
    const m = await est.destino.marca();
    if (!m || m === est.marca) return;
    if (!haAlteracoes(est.alt)) {
      const r = await est.destino.ler();
      const a = analisar(r.texto);
      est.doc = a.doc; est.soLeitura = a.soLeitura; est.marca = r.marca;
      if (est.sel && !divisaoDe(est.doc, est.sel.div)) est.sel = null;
      est.desfazer = []; est.refazer = [];
      avisar(`Outra app gravou o casa.json (${est.doc.atualizadoPor || '?'}, revisão ${est.doc.revisao}). Voltei a lê-lo.`, 'info');
      render();
    } else if (!est.discoMudou) {
      est.discoMudou = true;
      avisar('Outra app gravou o casa.json. Ao gravar junto as tuas alterações à versão nova; nada se perde.', 'aviso', 8000);
      render();
    }
  } catch { /* disco indisponível: tenta depois */ }
}

async function gravar() {
  if (!est.doc || est.aGravar) return;
  if (est.soLeitura) { avisar('Este ficheiro está só para leitura.', 'erro'); return; }
  est.aGravar = true; render();
  try {
    if (est.destino?.podeGravar && !est.substituir) {
      const r = await est.destino.ler();
      const p = prepararGravacao(r.existe ? r.texto : null, est.doc, est.alt, { versaoApp: VERSAO, nomeApp: NOME_APP });
      const w = await est.destino.gravar(p.texto);
      est.doc = p.doc; est.marca = w.marca;
      p.avisos.forEach((a) => avisar(a, 'aviso', 9000));
    } else if (PLAT === 'android') {
      const dest = abrirDestino();
      const r = await dest.ler();
      const base = est.substituir || !r.existe ? null : r.texto;
      const p = prepararGravacao(base, est.doc, est.alt, { versaoApp: VERSAO, nomeApp: NOME_APP });
      const w = await dest.gravar(p.texto);
      est.destino = dest; est.substituir = false; est.doc = p.doc; est.marca = w.marca;
    } else {
      const p = prepararGravacao(null, est.doc, est.alt, { versaoApp: VERSAO, nomeApp: NOME_APP });
      est.doc = p.doc;
      descarregar('casa.json', p.texto);
    }
    est.alt = novasAlteracoes(); est.discoMudou = false; est.desfazer = []; est.refazer = [];
    avisar(`Gravado: revisão ${est.doc.revisao}.`, 'ok');
  } catch (e) {
    avisar('Não gravei: ' + (e.message || e), 'erro', 10000);
  } finally {
    est.aGravar = false; render();
  }
}

// ------------------------------------------------------------------ desfazer

function instantaneo() { return { doc: serializar(est.doc), alt: copiarAlteracoes(est.alt), sel: est.sel }; }
function repor(s) { est.doc = JSON.parse(s.doc); est.alt = s.alt; est.sel = s.sel; }
function comecarEdicao() {
  est.desfazer.push(instantaneo());
  if (est.desfazer.length > 80) est.desfazer.shift();
  est.refazer = [];
}
function desfazer() {
  const s = est.desfazer.pop();
  if (!s) return;
  est.refazer.push(instantaneo());
  repor(s); render();
}
function refazer() {
  const s = est.refazer.pop();
  if (!s) return;
  est.desfazer.push(instantaneo());
  repor(s); render();
}

/** Faz uma alteração com registo para desfazer e mostra mensagem de erro se falhar. */
function alterar(fn) {
  if (est.soLeitura) { avisar('Este ficheiro está só para leitura.', 'erro'); return; }
  const antes = instantaneo();
  try {
    fn();
    est.desfazer.push(antes); est.refazer = [];
  } catch (e) {
    repor(antes);
    avisar(e.message || String(e), 'erro');
  }
  render();
}

// ------------------------------------------------------------------ pisos e seleção

const listaPisos = () => (est.doc ? pisos(est.doc) : []);
function acertarPiso() {
  const ps = listaPisos();
  if (!ps.some((p) => p.nome === est.piso)) est.piso = ps[0]?.nome ?? '';
}
const divisoesPiso = () => (est.doc?.divisoes || []).filter((d) => (d.piso || '') === est.piso && (d.contorno || []).length >= 3);
const pisoAtual = () => listaPisos().find((p) => p.nome === est.piso) || { nome: est.piso, cota: 0, dx: 0, dy: 0 };
const divSel = () => (est.sel ? divisaoDe(est.doc, est.sel.div) : null);
const editavel = (d) => d && eMinha(d) && !est.soLeitura;

function selecionar(sel) {
  est.sel = sel;
  render();
}

// ------------------------------------------------------------------ operações da vista 2D

const api2d = {
  estado() {
    const ps = listaPisos(), i = ps.findIndex((p) => p.nome === est.piso);
    const abaixo = i > 0 ? ps[i - 1] : null, atual = ps[i] || { dx: 0, dy: 0 };
    return {
      doc: est.doc, sel: est.sel, ferramenta: est.ferramenta, grelha: est.grelha, soLeitura: est.soLeitura, fantasma: est.fantasma,
      divisoesPiso: divisoesPiso(),
      divisoesAbaixo: abaixo ? (est.doc.divisoes || []).filter((d) => (d.piso || '') === abaixo.nome && (d.contorno || []).length >= 3) : [],
      deslocAbaixo: abaixo ? { x: (abaixo.dx || 0) - (atual.dx || 0), y: (abaixo.dy || 0) - (atual.dy || 0) } : { x: 0, y: 0 },
    };
  },
  selecionar,
  comecarEdicao,
  avisar,
  definirContorno: (div, G) => definirContorno(est.doc, div, G),
  inserirVertice(idDiv, i, p) {
    const d = structuredClone(divisaoDe(est.doc, idDiv));
    const k = inserirVertice(est.doc, d, i, p);
    guardarDivisao(est.doc, est.alt, d);
    est.sel = { div: idDiv, vertice: k };
    return k;
  },
  editarDivisao(div, fim) {
    if (div) guardarDivisao(est.doc, est.alt, div);
    if (fim) render(); else { vista2d.desenhar(); if (est.modo === '3d') construir3d(); }
  },
  criarDivisao(pontos) {
    alterar(() => {
      const n = (est.doc.divisoes || []).length + 1;
      const d = novaDivisao(est.doc, est.alt, { nome: `Divisão ${n}`, piso: est.piso, pontos, peDireito: ultimoPeDireito(), espessura: 100 });
      est.sel = { div: d.id };
    });
    est.ferramenta = 'sel';
    render();
    setTimeout(() => { const i = $('#f-nome'); if (i) { i.focus(); i.select(); } }, 30);
  },
};

function ultimoPeDireito() {
  const ds = divisoesPiso();
  return ds.length ? +ds[ds.length - 1].peDireito || PE_DIREITO : PE_DIREITO;
}

// ------------------------------------------------------------------ importação da Casa 3D

async function importarCasa3D(origem) {
  if (est.soLeitura) { avisar('Este ficheiro está só para leitura.', 'erro'); return; }
  let resposta;
  try {
    if (origem === 'ficheiro') {
      resposta = await lerFicheiroJSON();
      if (!resposta) return;
    } else {
      const url = localStorage.getItem('planta.casa3d') || URL_CASA3D;
      avisar('A ler a Casa 3D…', 'info', 2500);
      resposta = await buscarJSON(url, 8000, PLAT === 'windows' ? '' : localStorage.getItem('planta.chave3d') || '');
    }
  } catch (e) {
    avisar(e.message + ' Podes gravar a resposta num ficheiro e usar "Importar de ficheiro".', 'erro', 12000);
    return;
  }
  const { divisoes, relatorio } = converterCasa3D(resposta);
  const existentes = new Set((est.doc.divisoes || []).map((d) => d.id));
  const novas = divisoes.filter((d) => !existentes.has(d.id));
  mostrarDialogo(`
    <h2>Importar da Casa 3D</h2>
    <p>Li <b>${relatorio.lidas}</b> divisões e <b>${relatorio.aberturas}</b> portas/janelas. A Casa 3D não é alterada.</p>
    <table class="tabela"><thead><tr><th>Divisão</th><th>Piso</th><th>Área</th><th>Aberturas</th><th></th></tr></thead><tbody>
    ${divisoes.map((d) => `<tr><td>${esc(d.nome)} <small>${esc(d.id)}</small></td><td>${esc(NOME_PISO(d.piso))}</td><td>${fmt(area(d.contorno) / 1e6, 2)} m²</td>
      <td>${d.paredes.reduce((s, p) => s + p.aberturas.length, 0)}</td>
      <td>${existentes.has(d.id) ? '<span class="pill">já existe: fica como está</span>' : '<span class="pill ok">nova</span>'}</td></tr>`).join('')}
    </tbody></table>
    ${relatorio.ignoradas.length ? `<div class="avisos"><b>Não percebi:</b><ul>${relatorio.ignoradas.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
    <div class="botoes">
      <button data-acao="fechar">Cancelar</button>
      <button class="primario" data-acao="ok" ${novas.length ? '' : 'disabled'}>Juntar ${novas.length} divisão(ões) nova(s)</button>
    </div>`, (acao) => {
    if (acao !== 'ok') return;
    let r;
    alterar(() => { r = aplicarImportacao(est.doc, est.alt, novas); });
    if (r) {
      acertarPiso();
      if (!divisoesPiso().length) est.piso = listaPisos().find((p) => (est.doc.divisoes || []).some((d) => (d.piso || '') === p.nome))?.nome ?? est.piso;
      render();
      vista2d.enquadrar(divisoesPiso());
      avisar(`Importei ${r.novas.length} divisão(ões). Grava para as pôr no casa.json.`, 'ok');
    }
  });
}

function mostrarDialogo(html, aoFechar) {
  const fundo = document.createElement('div');
  fundo.className = 'dialogo-fundo';
  fundo.innerHTML = `<div class="dialogo">${html}</div>`;
  document.body.appendChild(fundo);
  fundo.addEventListener('click', (e) => {
    const a = e.target.closest('[data-acao]')?.dataset.acao || (e.target === fundo ? 'fechar' : null);
    if (!a) return;
    fundo.remove();
    aoFechar?.(a, fundo);
  });
}

// ------------------------------------------------------------------ painel lateral

function painel() {
  const d = divSel();
  if (!est.doc) return '';
  if (!d) return painelCasa();
  const ed = editavel(d);
  const dis = ed ? '' : 'disabled';
  if (est.sel.parede !== undefined && d.paredes?.[est.sel.parede]) return painelParede(d, est.sel.parede, ed);
  const G = contornoGlobal(d);
  const avisos = verificarDivisao(d);
  const esp = new Set(d.paredes.map((p) => espessuraDe(d, p)));
  const tipos = new Set(d.paredes.map((p) => p.tipo || ''));
  return `
    <h3>${esc(d.nome)} <small>${esc(d.id)}</small></h3>
    ${!eMinha(d) ? `<p class="pill aviso">Pertence à app ${esc(d.origem.app)}: só para ver.</p>` : ''}
    ${d.origem?.importadoDe ? `<p class="nota">Importada da ${d.origem.importadoDe === 'casa3d' ? 'Casa 3D' : esc(d.origem.importadoDe)} (${esc(d.origem.idOriginal)}).</p>` : ''}
    <label>Nome <input id="f-nome" data-campo="nome" value="${esc(d.nome)}" ${dis}></label>
    <div class="lado">
      <label>Piso <select data-campo="piso" ${dis}>${listaPisos().map((p) => `<option value="${esc(p.nome)}" ${p.nome === (d.piso || '') ? 'selected' : ''}>${esc(NOME_PISO(p.nome))}</option>`).join('')}</select></label>
      <label>Pé-direito (mm) <input type="number" step="10" min="1800" data-campo="peDireito" value="${d.peDireito ?? PE_DIREITO}" ${dis}></label>
    </div>
    <div class="lado">
      <label>Espessura das paredes (mm) <input type="number" step="10" min="20" data-campo="espessuraTodas" value="${esp.size === 1 ? [...esp][0] : ''}" placeholder="várias" ${dis}></label>
      <label>Tipo das paredes <select data-campo="tipoTodas" ${dis}>
        ${tipos.size > 1 ? '<option value="">várias</option>' : ''}
        <option value="interior" ${tipos.size === 1 && tipos.has('interior') ? 'selected' : ''}>interior</option>
        <option value="exterior" ${tipos.size === 1 && tipos.has('exterior') ? 'selected' : ''}>exterior</option>
        ${tipos.size === 1 && tipos.has('') ? '<option value="" selected>—</option>' : ''}
      </select></label>
    </div>
    <label class="auto"><input type="checkbox" data-campo="exterior" ${d.exterior ? 'checked' : ''} ${dis}> Exterior (varanda, quintal…)</label>
    <p class="numeros">Área <b>${fmt(area(G) / 1e6, 2)} m²</b> · perímetro ${fmt(perimetro(G) / 1000, 2)} m · volume ${fmt((area(G) / 1e6) * ((d.peDireito || PE_DIREITO) / 1000), 1)} m³</p>
    ${avisos.length ? `<div class="avisos"><ul>${avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>` : ''}
    <h4>Paredes</h4>
    <table class="tabela"><thead><tr><th>Parede</th><th>Compr.</th><th>Esp.</th><th>Aberturas</th></tr></thead><tbody>
    ${d.paredes.map((p, i) => `<tr class="clicavel" data-ir-parede="${i}"><td>${esc(p.id.split('/').pop())}</td><td>${fmt(paredeGeom(d, i, G).L)}</td><td>${espessuraDe(d, p)}</td>
      <td>${(p.aberturas || []).map((a) => (a.tipo === 'janela' ? '🪟' : a.tipo === 'vao' ? '▭' : '🚪')).join(' ')}</td></tr>`).join('')}
    </tbody></table>
    <h4>Vértices (mm, planta geral)</h4>
    <table class="tabela vertices"><thead><tr><th>#</th><th>x</th><th>y</th><th></th></tr></thead><tbody>
    ${G.map((p, i) => `<tr class="${est.sel.vertice === i ? 'sel' : ''}"><td>${i + 1}</td>
      <td><input type="number" step="10" data-vertice="${i}" data-eixo="x" value="${Math.round(p.x)}" ${dis}></td>
      <td><input type="number" step="10" data-vertice="${i}" data-eixo="y" value="${Math.round(p.y)}" ${dis}></td>
      <td>${ed && G.length > 3 ? `<button class="pequeno" data-apagar-vertice="${i}" title="Tirar vértice">×</button>` : ''}</td></tr>`).join('')}
    </tbody></table>
    <p class="nota">Arrasta os pontos azuis para mover vértices e os pontos brancos a meio das paredes para criar novos. Arrasta o chão para mover a divisão.</p>
    ${ed ? '<button class="perigo" data-acao="apagar-divisao">Apagar divisão</button>' : ''}`;
}

function painelParede(d, i, ed) {
  const dis = ed ? '' : 'disabled';
  const p = d.paredes[i], g = paredeGeom(d, i);
  const avisos = verificarDivisao(d).filter((a) => a.includes(p.id));
  return `
    <p><button class="pequeno" data-acao="voltar">← ${esc(d.nome)}</button></p>
    <h3>Parede ${esc(p.id.split('/').pop())} <small>${esc(p.id)}</small></h3>
    <div class="lado">
      <label>Comprimento (mm) <input type="number" step="10" min="100" data-parede="comprimento" value="${Math.round(g.L)}" ${dis}></label>
      <label>Espessura (mm) <input type="number" step="10" min="20" data-parede="espessura" value="${espessuraDe(d, p)}" ${dis}></label>
      <label>Tipo <select data-parede="tipo" ${dis}>
        <option value="" ${!p.tipo ? 'selected' : ''}>—</option>
        <option value="interior" ${p.tipo === 'interior' ? 'selected' : ''}>interior</option>
        <option value="exterior" ${p.tipo === 'exterior' ? 'selected' : ''}>exterior</option></select></label>
    </div>
    <p class="nota">Mudar o comprimento mexe no vértice final da parede, na mesma direção.</p>
    ${avisos.length ? `<div class="avisos"><ul>${avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>` : ''}
    <h4>Portas e janelas</h4>
    ${(p.aberturas || []).map((a) => `
      <fieldset class="abertura ${est.sel.abertura === a.id ? 'sel' : ''}">
        <legend>${esc(a.id.split('/').pop())}</legend>
        <div class="lado">
          <label>Tipo <select data-ab="${esc(a.id)}" data-c="tipo" ${dis}>
            ${['porta', 'janela', 'vao'].map((t) => `<option value="${t}" ${a.tipo === t ? 'selected' : ''}>${t === 'vao' ? 'vão' : t}</option>`).join('')}</select></label>
          <label>Desde o início (mm) <input type="number" step="10" min="0" data-ab="${esc(a.id)}" data-c="x" value="${a.x}" ${dis}></label>
          <label>Largura <input type="number" step="10" min="100" data-ab="${esc(a.id)}" data-c="largura" value="${a.largura}" ${dis}></label>
        </div>
        <div class="lado">
          <label>Altura <input type="number" step="10" min="100" data-ab="${esc(a.id)}" data-c="altura" value="${a.altura}" ${dis}></label>
          <label>Peitoril <input type="number" step="10" min="0" data-ab="${esc(a.id)}" data-c="peitoril" value="${a.peitoril ?? 0}" ${dis}></label>
          ${ed ? `<label>&nbsp;<button class="pequeno" data-apagar-ab="${esc(a.id)}">Apagar</button></label>` : ''}
        </div>
      </fieldset>`).join('') || '<p class="nota">Sem aberturas.</p>'}
    ${ed ? `<div class="botoes"><button data-nova-ab="porta">+ Porta</button><button data-nova-ab="janela">+ Janela</button><button data-nova-ab="vao">+ Vão</button></div>` : ''}
    <p class="nota">"Desde o início" é a distância do vértice inicial da parede até ao lado da abertura. Também podes arrastá-la na planta.</p>`;
}

function painelCasa() {
  const ps = listaPisos(), p = pisoAtual();
  const ds = divisoesPiso();
  const total = ds.reduce((s, d) => s + (d.exterior ? 0 : area(d.contorno)), 0);
  const avisos = ds.flatMap((d) => verificarDivisao(d));
  const vazio = !ds.length;
  return `
    <h3>${esc(NOME_PISO(est.piso))}</h3>
    <div class="lado">
      <label>Nome do piso <input data-piso="nome" value="${esc(p.nome)}" ${est.soLeitura ? 'disabled' : ''}></label>
      <label>Cota do chão (mm) <input type="number" step="10" data-piso="cota" value="${p.cota}" ${est.soLeitura ? 'disabled' : ''}></label>
    </div>
    <div class="lado">
      <label>Deslocar no 3D x (mm) <input type="number" step="10" data-piso="dx" value="${p.dx}" ${est.soLeitura ? 'disabled' : ''}></label>
      <label>y (mm) <input type="number" step="10" data-piso="dy" value="${p.dy}" ${est.soLeitura ? 'disabled' : ''}></label>
    </div>
    <p class="nota">Na planta os pisos podem estar lado a lado. O deslocamento põe este piso por cima do de baixo no 3D (o piso de baixo aparece a tracejado para alinhar).</p>
    ${ps.length > 1 && vazio && !est.soLeitura ? '<button class="pequeno" data-acao="apagar-piso">Apagar este piso (está vazio)</button>' : ''}
    <p class="numeros">${ds.length} divisões · área interior ${fmt(total / 1e6, 2)} m²</p>
    <table class="tabela"><thead><tr><th>Divisão</th><th>Área</th><th>Pé-dir.</th></tr></thead><tbody>
      ${ds.map((d) => `<tr class="clicavel" data-ir-div="${esc(d.id)}"><td>${esc(d.nome)}${eMinha(d) ? '' : ' <span class="pill">' + esc(d.origem.app) + '</span>'}</td><td>${fmt(area(d.contorno) / 1e6, 2)} m²</td><td>${d.peDireito ?? PE_DIREITO}</td></tr>`).join('')}
    </tbody></table>
    ${avisos.length ? `<div class="avisos"><b>A verificar</b><ul>${avisos.map((a) => `<li>${esc(a)}</li>`).join('')}</ul></div>` : ''}
    <h4>Como desenhar</h4>
    <ul class="nota">
      <li><b>Retângulo</b>: arrasta de um canto ao outro.</li>
      <li><b>Polígono</b>: clica em cada canto (pelo lado de dentro das paredes); fecha no primeiro ponto ou com duplo clique / Enter.</li>
      <li>Os cantos encaixam na grelha e nos cantos das outras divisões.</li>
      <li>Clica numa parede para lhe pôr portas e janelas.</li>
      <li>Ctrl+Z desfaz, Delete apaga o que está selecionado, Esc cancela.</li>
    </ul>`;
}

function aplicarCampoDivisao(el) {
  const d = divSel();
  if (!editavel(d)) return;
  const c = el.dataset.campo;
  alterar(() => {
    const n = structuredClone(d);
    if (c === 'nome') n.nome = el.value.trim() || d.nome;
    else if (c === 'piso') { n.piso = el.value; if (!n.piso) delete n.piso; est.piso = el.value; }
    else if (c === 'peDireito') n.peDireito = Math.max(1800, Math.round(+el.value || PE_DIREITO));
    else if (c === 'exterior') n.exterior = el.checked;
    else if (c === 'espessuraTodas') { const v = Math.round(+el.value); if (v > 0) n.paredes.forEach((p) => { p.espessura = v; }); }
    else if (c === 'tipoTodas') { if (el.value) n.paredes.forEach((p) => { p.tipo = el.value; }); }
    guardarDivisao(est.doc, est.alt, n);
  });
}

function aplicarVertice(el) {
  const d = divSel();
  if (!editavel(d)) return;
  alterar(() => {
    const n = structuredClone(d), G = contornoGlobal(n);
    G[+el.dataset.vertice][el.dataset.eixo] = Math.round(+el.value);
    definirContorno(est.doc, n, G);
    guardarDivisao(est.doc, est.alt, n);
  });
}

function aplicarParede(el) {
  const d = divSel(), i = est.sel.parede;
  if (!editavel(d)) return;
  alterar(() => {
    const n = structuredClone(d), p = n.paredes[i];
    const c = el.dataset.parede;
    if (c === 'espessura') p.espessura = Math.max(20, Math.round(+el.value));
    else if (c === 'tipo') { if (el.value) p.tipo = el.value; else delete p.tipo; }
    else if (c === 'comprimento') {
      const G = contornoGlobal(n), g = paredeGeom(n, i, G), L = Math.max(100, +el.value);
      G[(i + 1) % G.length] = { x: Math.round(g.a.x + g.u.x * L), y: Math.round(g.a.y + g.u.y * L) };
      definirContorno(est.doc, n, G);
    }
    guardarDivisao(est.doc, est.alt, n);
  });
}

function aplicarAbertura(el) {
  const d = divSel(), i = est.sel.parede;
  if (!editavel(d)) return;
  alterar(() => {
    const n = structuredClone(d);
    const a = n.paredes[i].aberturas.find((x) => x.id === el.dataset.ab);
    const c = el.dataset.c;
    if (c === 'tipo') a.tipo = el.value;
    else a[c] = Math.max(0, Math.round(+el.value || 0));
    est.sel = { ...est.sel, abertura: a.id };
    guardarDivisao(est.doc, est.alt, n);
  });
}

function novaAbertura(tipo) {
  const d = divSel(), i = est.sel.parede;
  if (!editavel(d)) return;
  alterar(() => {
    const n = structuredClone(d), p = n.paredes[i];
    const L = paredeGeom(n, i).L;
    const larg = tipo === 'janela' ? 1000 : tipo === 'vao' ? 900 : 800;
    // primeiro espaço livre da parede, a 100 mm do canto
    const ocup = [...(p.aberturas || [])].sort((a, b) => a.x - b.x);
    let x = 100;
    for (const a of ocup) { if (x + larg <= a.x - 50) break; x = Math.max(x, a.x + a.largura + 100); }
    if (x + larg > L) x = Math.max(0, Math.round((L - larg) / 2));
    const a = {
      id: novoIdAbertura(est.doc, p, tipo), tipo, x: Math.round(x), largura: Math.min(larg, Math.round(L)),
      altura: tipo === 'janela' ? 1200 : 2050, peitoril: tipo === 'janela' ? 900 : 0,
    };
    p.aberturas = [...(p.aberturas || []), a];
    est.sel = { div: d.id, parede: i, abertura: a.id };
    guardarDivisao(est.doc, est.alt, n);
  });
}

function apagarSelecionado() {
  const d = divSel();
  if (!editavel(d)) return;
  const s = est.sel;
  if (s.abertura) {
    alterar(() => {
      const n = structuredClone(d), p = n.paredes[s.parede];
      p.aberturas = p.aberturas.filter((a) => a.id !== s.abertura);
      // o id fica reservado (não se reutiliza)
      const e = { ...(est.doc.extensoes?.planta || {}) };
      e.idsUsados = [...new Set([...(e.idsUsados || []), s.abertura])];
      est.doc.extensoes = { ...(est.doc.extensoes || {}), planta: e }; est.alt.extensao = true;
      est.sel = { div: d.id, parede: s.parede };
      guardarDivisao(est.doc, est.alt, n);
    });
  } else if (s.vertice !== undefined && s.parede === undefined) {
    alterar(() => {
      const n = structuredClone(d);
      apagarVertice(est.doc, est.alt, n, s.vertice);
      est.sel = { div: d.id };
      guardarDivisao(est.doc, est.alt, n);
    });
  } else if (s.parede === undefined) {
    const refs = temReferencias(est.doc, d.id);
    mostrarDialogo(`<h2>Apagar "${esc(d.nome)}"?</h2>
      <p>A divisão, as paredes e as aberturas saem do casa.json quando gravares. Os ids não voltam a ser usados.</p>
      ${refs ? '<p class="pill aviso">Há móveis ou pontos nesta divisão: os móveis ficam "por colocar".</p>' : ''}
      <div class="botoes"><button data-acao="fechar">Cancelar</button><button class="perigo" data-acao="ok">Apagar</button></div>`, (a) => {
      if (a === 'ok') alterar(() => { apagarDivisao(est.doc, est.alt, d.id); est.sel = null; });
    });
  }
}

function aplicarPiso(el) {
  const c = el.dataset.piso;
  const p = pisoAtual();
  alterar(() => {
    if (c === 'nome') {
      const novo = el.value.trim();
      if (!novo || novo === p.nome) return;
      if (listaPisos().some((x) => x.nome === novo)) throw new Error(`Já existe o piso "${novo}".`);
      renomearPiso(est.doc, est.alt, p.nome, novo);
      est.piso = novo;
    } else {
      guardarPisos(est.doc, est.alt, listaPisos().map((x) => (x.nome === p.nome ? { ...x, [c]: Math.round(+el.value || 0) } : x)));
    }
  });
}

function novoPiso() {
  const ps = listaPisos();
  const nomes = ['Rés-do-chão', '1.º andar', '2.º andar', '3.º andar', 'Sótão', 'Cave'];
  const nome = nomes.find((n) => !ps.some((p) => p.nome === n)) || `Piso ${ps.length + 1}`;
  alterar(() => {
    const ult = ps[ps.length - 1];
    const pe = Math.max(PE_DIREITO, ...(est.doc.divisoes || []).filter((d) => (d.piso || '') === ult?.nome).map((d) => +d.peDireito || 0));
    guardarPisos(est.doc, est.alt, [...ps, { nome, cota: ult ? ult.cota + pe + 300 : 0, dx: ult?.dx || 0, dy: ult?.dy || 0 }]);
    est.piso = nome; est.sel = null;
  });
}

function apagarPiso() {
  alterar(() => {
    guardarPisos(est.doc, est.alt, listaPisos().filter((p) => p.nome !== est.piso));
    acertarPiso();
  });
}

// ------------------------------------------------------------------ 3D

let vista3d = null;
async function construir3d() {
  if (!vista3d) {
    const { Vista3D } = await import('./vista3d.js');
    vista3d = new Vista3D($('#v3d'));
  }
  vista3d.ativo = est.modo === '3d';
  vista3d.tamanho();
  const ps = listaPisos();
  const i = ps.findIndex((p) => p.nome === est.piso);
  const mostrar = new Set(est.todosPisos ? ps.slice(0, i + 1).map((p) => p.nome) : [est.piso]);
  vista3d.construir({ doc: est.doc, pisos: ps, mostrar, corte: est.corte, selecionada: est.sel?.div });
}

// ------------------------------------------------------------------ interface

let vista2d = null;

function render() {
  const app = $('#app');
  if (!app.dataset.montado) montar();
  const alteracoes = est.alt.divisoes.size + (est.alt.extensao && !est.alt.divisoes.size ? 1 : 0);
  $('#ficheiro').innerHTML = est.destino
    ? `${esc(est.destino.descricao)} ${est.doc ? `<span class="pill">revisão ${est.doc.revisao ?? 0}${est.doc.atualizadoPor ? ' · ' + esc(est.doc.atualizadoPor) : ''}</span>` : ''}
       ${est.soLeitura ? '<span class="pill erro">só leitura</span>' : ''} ${est.discoMudou ? '<span class="pill aviso">mudou no disco</span>' : ''}`
    : 'Nenhum casa.json aberto';
  $('#b-gravar').disabled = !est.doc || est.soLeitura || est.aGravar || (!haAlteracoes(est.alt) && !est.substituir);
  $('#b-gravar').textContent = est.aGravar ? 'A gravar…' : haAlteracoes(est.alt) ? `Gravar (${alteracoes})` : 'Gravar';
  $('#b-desfazer').disabled = !est.desfazer.length;
  $('#b-refazer').disabled = !est.refazer.length;
  $('#b-importar').disabled = !est.doc || est.soLeitura;
  $('#b-recarregar').hidden = !est.destino || !!est.destino.importado;
  $('#b-outro').textContent = PLAT === 'windows' ? 'Outro ficheiro…' : PLAT === 'android' ? 'Importar…' : 'Abrir casa.json…';
  $('#b-partilhar').hidden = PLAT !== 'android';
  $('#avisos-leitura').innerHTML = est.avisosLeitura.map((a) => `<div>${esc(a)}</div>`).join('');
  $('#avisos-leitura').hidden = !est.avisosLeitura.length;

  const ps = listaPisos();
  $('#pisos').innerHTML = est.doc
    ? ps.slice().reverse().map((p) => `<button class="${p.nome === est.piso ? 'ativo' : ''}" data-ir-piso="${esc(p.nome)}">${esc(NOME_PISO(p.nome))}</button>`).join('') +
      (est.soLeitura ? '' : '<button data-acao="novo-piso" title="Acrescentar piso">+ piso</button>')
    : '';
  document.querySelectorAll('[data-ferramenta]').forEach((b) => b.classList.toggle('ativo', b.dataset.ferramenta === est.ferramenta));
  document.querySelectorAll('[data-modo]').forEach((b) => b.classList.toggle('ativo', b.dataset.modo === est.modo));
  $('#ferr-2d').hidden = est.modo !== '2d';
  $('#ferr-3d').hidden = est.modo !== '3d';
  $('#v2d').hidden = est.modo !== '2d';
  $('#v3d').hidden = est.modo !== '3d';
  $('#vazio').hidden = !!est.doc;
  $('#lado').innerHTML = painel();
  if (est.doc) {
    if (est.modo === '2d') {
      vista2d.desenhar();
      if (!vista2d.enquadrado) vista2d.enquadrar(divisoesPiso());
    } else construir3d();
  }
  if (vista3d) vista3d.ativo = est.modo === '3d';
  localStorage.setItem('planta.piso', est.piso ?? '');
}

function montar() {
  const app = $('#app');
  app.dataset.montado = '1';
  app.innerHTML = `
  <header>
    <span class="marca">Planta – divisões <small>${VERSAO}</small></span>
    <span class="ficheiro" id="ficheiro"></span>
    <span class="botoes">
      <button id="b-desfazer" title="Desfazer (Ctrl+Z)">↶</button>
      <button id="b-refazer" title="Refazer (Ctrl+Y)">↷</button>
      <button id="b-importar">Importar da Casa 3D</button>
      <button id="b-recarregar" title="Voltar a ler o ficheiro">Recarregar</button>
      <button id="b-outro"></button>
      <button id="b-partilhar">Partilhar</button>
      <button id="b-gravar" class="primario">Gravar</button>
    </span>
  </header>
  <div id="avisos-leitura" class="seguranca" hidden></div>
  <div class="barra-pisos">
    <span class="botoes" id="pisos"></span>
    <span class="botoes">
      <button data-modo="2d">2D</button><button data-modo="3d">3D</button>
    </span>
    <span class="botoes" id="ferr-2d">
      <button data-ferramenta="sel" title="Selecionar e arrastar">Selecionar</button>
      <button data-ferramenta="ret" title="Desenhar uma divisão retangular">Retângulo</button>
      <button data-ferramenta="pol" title="Desenhar uma divisão com qualquer forma">Polígono</button>
      <label class="auto">Grelha <select id="grelha">${[0, 10, 50, 100, 250].map((g) => `<option value="${g}" ${g === est.grelha ? 'selected' : ''}>${g ? g + ' mm' : 'sem'}</option>`).join('')}</select></label>
      <label class="auto"><input type="checkbox" id="fantasma" checked> Piso de baixo</label>
      <button data-acao="enquadrar" title="Ver tudo">⤢</button>
    </span>
    <span class="botoes" id="ferr-3d" hidden>
      <label class="auto"><input type="checkbox" id="todos" checked> Pisos de baixo</label>
      <label class="auto">Cortar paredes <select id="corte"><option value="0">não</option><option value="1200">a 1,2 m</option><option value="2000">a 2 m</option></select></label>
      <button data-acao="enquadrar3d" title="Ver tudo">⤢</button>
    </span>
  </div>
  <main>
    <section class="area">
      <div id="v2d"></div>
      <div id="v3d" hidden></div>
      <div id="vazio" class="vazio">
        <p>Abre o casa.json para começar.</p>
        <p><button class="primario" data-acao="abrir">Abrir casa.json…</button> <button data-acao="nova">Começar uma casa nova</button></p>
      </div>
    </section>
    <aside id="lado"></aside>
  </main>
  <div id="mensagens"></div>`;

  vista2d = new Vista2D($('#v2d'), api2d);
  new ResizeObserver(() => vista2d.desenhar()).observe($('#v2d'));

  $('#b-gravar').onclick = gravar;
  $('#b-desfazer').onclick = desfazer;
  $('#b-refazer').onclick = refazer;
  $('#b-recarregar').onclick = () => {
    if (haAlteracoes(est.alt)) {
      mostrarDialogo('<h2>Recarregar?</h2><p>Tens alterações por gravar. Se recarregares perdes-as.</p><div class="botoes"><button data-acao="fechar">Cancelar</button><button class="perigo" data-acao="ok">Recarregar e perder</button></div>',
        (a) => { if (a === 'ok') abrir(est.destino); });
    } else abrir(est.destino);
  };
  $('#b-importar').onclick = () => mostrarDialogo(`<h2>Importar da Casa 3D</h2>
    <p>Lê a planta da Casa 3D (só leitura) e junta as divisões que ainda não existem no casa.json. As que já existem ficam como estão.</p>
    <label>Endereço <input id="url3d" value="${esc(localStorage.getItem('planta.casa3d') || URL_CASA3D)}"></label>
    ${PLAT === 'windows'
    ? '<p class="nota">A chave vai do ficheiro C:\\Users\\&lt;utilizador&gt;\\casa3d-token.json.</p>'
    : `<label>Chave X-Planta (fica só neste aparelho) <input id="chave3d" type="password" autocomplete="off" value="${esc(localStorage.getItem('planta.chave3d') || '')}"></label>`}
    <div class="botoes"><button data-acao="fechar">Cancelar</button><button data-acao="ficheiro">Importar de ficheiro…</button><button class="primario" data-acao="rede">Ler da Casa 3D</button></div>`,
  (a, fundo) => {
    const u = fundo.querySelector('#url3d')?.value.trim();
    if (u) localStorage.setItem('planta.casa3d', u);
    const k = fundo.querySelector('#chave3d');
    if (k) { if (k.value.trim()) localStorage.setItem('planta.chave3d', k.value.trim()); else localStorage.removeItem('planta.chave3d'); }
    if (a === 'rede') importarCasa3D('rede');
    if (a === 'ficheiro') importarCasa3D('ficheiro');
  });
  $('#b-outro').onclick = async () => {
    if (PLAT === 'windows') {
      const c = await escolherCaminho(est.destino?.caminho);
      if (c) abrir(abrirDestino(c));
    } else {
      try { const d = await escolherFicheiro(); if (d) abrir(d); } catch { /* cancelado */ }
    }
  };
  $('#b-partilhar').onclick = () => est.destino?.partilhar?.();
  $('#grelha').onchange = (e) => { est.grelha = +e.target.value; localStorage.setItem('planta.grelha', est.grelha); };
  $('#fantasma').onchange = (e) => { est.fantasma = e.target.checked; render(); };
  $('#todos').onchange = (e) => { est.todosPisos = e.target.checked; render(); };
  $('#corte').onchange = (e) => { est.corte = +e.target.value; render(); };

  app.addEventListener('click', (e) => {
    const t = e.target.closest('button, tr.clicavel');
    if (!t) return;
    const ds = t.dataset;
    if (ds.ferramenta) { est.ferramenta = ds.ferramenta; vista2d.cancelarDesenho(); render(); }
    else if (ds.modo) { est.modo = ds.modo; render(); }
    else if (ds.irPiso !== undefined) { est.piso = ds.irPiso; est.sel = null; vista2d.enquadrado = false; render(); }
    else if (ds.irDiv) { est.sel = { div: ds.irDiv }; render(); }
    else if (ds.irParede !== undefined) { est.sel = { div: est.sel.div, parede: +ds.irParede }; render(); }
    else if (ds.apagarVertice !== undefined) { est.sel = { div: est.sel.div, vertice: +ds.apagarVertice }; apagarSelecionado(); }
    else if (ds.apagarAb) { est.sel = { ...est.sel, abertura: ds.apagarAb }; apagarSelecionado(); }
    else if (ds.novaAb) novaAbertura(ds.novaAb);
    else if (ds.acao === 'voltar') { est.sel = { div: est.sel.div }; render(); }
    else if (ds.acao === 'apagar-divisao') { est.sel = { div: est.sel.div }; apagarSelecionado(); }
    else if (ds.acao === 'novo-piso') novoPiso();
    else if (ds.acao === 'apagar-piso') apagarPiso();
    else if (ds.acao === 'enquadrar') vista2d.enquadrar(divisoesPiso());
    else if (ds.acao === 'enquadrar3d') vista3d?.enquadrar();
    else if (ds.acao === 'abrir') $('#b-outro').click();
    else if (ds.acao === 'nova') { est.destino = est.destino || { descricao: 'casa nova (ainda não gravada)', podeGravar: false }; est.doc = casaVazia(); est.avisosLeitura = []; acertarPiso(); render(); }
  });
  $('#lado').addEventListener('change', (e) => {
    const el = e.target;
    if (el.dataset.campo) aplicarCampoDivisao(el);
    else if (el.dataset.vertice !== undefined) aplicarVertice(el);
    else if (el.dataset.parede) aplicarParede(el);
    else if (el.dataset.ab) aplicarAbertura(el);
    else if (el.dataset.piso) aplicarPiso(el);
  });
  document.addEventListener('keydown', (e) => {
    const emCampo = /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName);
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !emCampo) { e.preventDefault(); e.shiftKey ? refazer() : desfazer(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y' && !emCampo) { e.preventDefault(); refazer(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); gravar(); }
    else if (emCampo) return;
    else if (e.key === 'Escape') { vista2d.cancelarDesenho(); est.ferramenta = 'sel'; render(); }
    else if (e.key === 'Enter' && vista2d.desenho?.tipo === 'pol') vista2d.fecharPoligono();
    else if (e.key === 'Delete' || e.key === 'Backspace') { if (est.sel) { e.preventDefault(); apagarSelecionado(); } }
  });
  window.addEventListener('beforeunload', (e) => { if (haAlteracoes(est.alt)) { e.preventDefault(); e.returnValue = ''; } });
}

// ------------------------------------------------------------------ arranque

async function iniciar() {
  render();
  if (PLAT === 'windows') await abrir(abrirDestino(localStorage.getItem('planta.caminho') || CAMINHO_WINDOWS));
  else if (PLAT === 'android') await abrir(abrirDestino());
  else if (new URLSearchParams(location.search).has('exemplo')) {
    const r = await fetch('exemplo-casa.json');
    const texto = await r.text();
    await abrir({ descricao: 'exemplo-casa.json (exemplo)', podeGravar: false, ler: async () => ({ existe: true, texto, marca: null }) });
  }
  setInterval(verificarDisco, 3000);
}

window.__planta = { est, gravar, render, v2d: () => vista2d };
iniciar();
