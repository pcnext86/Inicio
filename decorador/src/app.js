// Decorador: medidas da divisão -> disposição da mobília -> 3D / VR -> peças por medida para o Mobila.
import * as THREE from 'three';
import { CATALOGO } from './catalogo.js';
import { Motor, validarDivisao, NOMES_PAREDE } from './motor.js';
import { construirSala, esconderParedes } from './sala3d.js';
import { criarProjetoMobila, nomeFicheiroMobila } from './mobila.js';
import { ModoXR } from './vr.js';
import { guardarFicheiro, abrirFicheiro } from './ficheiros.js';
import { lerCasa, divisaoParaDecorador, pegadaMovel, fundir, moveisDoDecorador, gruposExternos, partilhadosDoGrupo, categoriaDeTipo } from './casa.js';
import { abrirCasa, gravarCasa } from './armazemCasa.js';

export const VERSAO = '0.2.0';
const CHAVE = 'decorador.projeto.v1';
const $ = (s, e = document) => e.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const num = (v) => (Math.round(v * 100) / 100).toLocaleString('pt-PT');

const motor = new Motor(CATALOGO);
let div = carregar();
let resultado = { colocadas: [], nao_colocadas: [], avisos: [] };
// casa.json aberto: { fonte, casa, soLeitura, aviso, divId, escolhas: {chave: bool}, doFicheiro: bool }
let casaS = null;

function exemplo() {
  return {
    nome: 'Quarto principal', descricao: '', tipo: 'quarto_casal',
    largura: 3.5, comprimento: 4.0, altura: 2.6,
    aberturas: [
      { tipo: 'porta', parede: 2, posicao: 0.2, largura: 0.8, altura: 2.0 },
      { tipo: 'janela', parede: 0, posicao: 1.0, largura: 1.5, altura: 1.2, peitoril: 0.9 },
    ],
    pecas: ['cama_casal', 'mesa_cabeceira', 'roupeiro'],
    por_medida: [], semente: 0,
  };
}

function carregar() {
  try {
    const d = JSON.parse(localStorage.getItem(CHAVE));
    if (d && d.tipo && d.largura) return { ...exemplo(), ...d };
  } catch { /* projeto novo */ }
  return exemplo();
}
const guardarLocal = () => { if (casaS) return; try { localStorage.setItem(CHAVE, JSON.stringify(div)); } catch { /* sem espaço */ } };

// ------------------------------------------------------------------ 3D

let renderer, cena, camara, grupo, paredes = [], xr;
const orb = { yaw: -35, pitch: 45, dist: 7, alvo: new THREE.Vector3() };

function iniciar3D() {
  const wrap = $('#vista');
  renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  wrap.appendChild(renderer.domElement);

  cena = new THREE.Scene();
  cena.background = new THREE.Color(0xe9ecef);
  cena.add(new THREE.HemisphereLight(0xffffff, 0xb0a090, 1.6));
  const sol = new THREE.DirectionalLight(0xffffff, 1.4);
  sol.position.set(4, 8, 3);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  Object.assign(sol.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 0.5, far: 40 });
  cena.add(sol, sol.target);
  cena.userData.sol = sol;

  camara = new THREE.PerspectiveCamera(50, 1, 0.05, 200);
  grupo = new THREE.Group();
  grupo.name = 'sala';
  cena.add(grupo);

  new ResizeObserver(redimensionar).observe(wrap);
  redimensionar();
  controlosCamara(renderer.domElement);

  xr = new ModoXR(renderer, cena, grupo, () => div, (dentro) => document.body.classList.toggle('em-xr', dentro));
  let antes = performance.now();
  renderer.setAnimationLoop((t) => {
    const dt = Math.min(0.1, (t - antes) / 1000); antes = t;
    xr.atualizar(dt);
    renderer.render(cena, camara);
  });

  ModoXR.suportado('immersive-vr').then((ok) => { $('#bvr').hidden = !ok; });
  ModoXR.suportado('immersive-ar').then((ok) => { $('#bar').hidden = !ok; });
}

function redimensionar() {
  const wrap = $('#vista');
  const w = wrap.clientWidth || 1, h = wrap.clientHeight || 1;
  if (renderer.xr.isPresenting) return;
  renderer.setSize(w, h);
  camara.aspect = w / h;
  camara.updateProjectionMatrix();
}

function atualizarCamara() {
  const p = THREE.MathUtils.degToRad(orb.pitch), y = THREE.MathUtils.degToRad(orb.yaw);
  camara.position.set(
    orb.alvo.x + Math.sin(y) * Math.cos(p) * orb.dist,
    orb.alvo.y + Math.sin(p) * orb.dist,
    orb.alvo.z + Math.cos(y) * Math.cos(p) * orb.dist,
  );
  camara.up.set(0, 1, 0);
  if (orb.pitch > 88) camara.up.set(0, 0, -1);
  camara.lookAt(orb.alvo);
  esconderParedes(paredes, camara.position, div, orb.pitch > 88);
}

function controlosCamara(el) {
  const toques = new Map();
  let ultimaDist = 0;
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); toques.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button }); });
  el.addEventListener('pointerup', (e) => { toques.delete(e.pointerId); ultimaDist = 0; });
  el.addEventListener('pointercancel', (e) => { toques.delete(e.pointerId); ultimaDist = 0; });
  el.addEventListener('pointermove', (e) => {
    const t = toques.get(e.pointerId);
    if (!t) return;
    const dx = e.clientX - t.x, dy = e.clientY - t.y;
    t.x = e.clientX; t.y = e.clientY;
    if (toques.size === 2) {
      const [a, b] = [...toques.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (ultimaDist) orb.dist = THREE.MathUtils.clamp(orb.dist * (ultimaDist / d), 1.5, 60);
      ultimaDist = d;
    } else if (t.b === 2 || t.b === 1 || e.shiftKey) {
      const f = orb.dist * 0.0015;
      const dir = new THREE.Vector3(); camara.getWorldDirection(dir); dir.y = 0; dir.normalize();
      const lado = new THREE.Vector3().crossVectors(dir, camara.up).normalize();
      orb.alvo.addScaledVector(lado, -dx * f).addScaledVector(dir, dy * f);
    } else {
      orb.yaw -= dx * 0.4;
      orb.pitch = THREE.MathUtils.clamp(orb.pitch + dy * 0.3, 8, 89);
    }
    atualizarCamara();
  });
  el.addEventListener('wheel', (e) => {
    e.preventDefault();
    orb.dist = THREE.MathUtils.clamp(orb.dist * (e.deltaY > 0 ? 1.1 : 0.9), 1.5, 60);
    atualizarCamara();
  }, { passive: false });
}

function enquadrar() {
  orb.alvo.set(div.largura / 2, 0.6, div.comprimento / 2);
  orb.dist = THREE.MathUtils.clamp(Math.max(div.largura, div.comprimento) * 1.6 + 1.5, 3, 40);
  const sol = cena.userData.sol;
  sol.position.set(div.largura / 2 + 3, 8, div.comprimento / 2 + 2);
  sol.target.position.set(div.largura / 2, 0, div.comprimento / 2);
  atualizarCamara();
}

// ------------------------------------------------------------------ projetar

let ultimaMedida = '';
function projetar() {
  const erros = validarDivisao(div);
  if (erros.length) {
    $('#resultado').innerHTML = `<div class="nota erro">${erros.map(esc).join('<br>')}</div>`;
    return;
  }
  const extras = extrasCasa();
  resultado = motor.projetar({ ...div, ...extras }, div.semente || 0);
  for (const id of extras._repetidas || []) resultado.nao_colocadas.push({ id, nome: CATALOGO.pecas[id].nome, motivo: 'já existe um móvel destes de outra app nesta divisão.', opcional: true });
  aplicarPorMedida();
  if (casaS) { casaS.doFicheiro = false; resultado.extra = desenhoFixas(); }
  desenhar3D();
  mostrarResultado();
  guardarLocal();
}

function desenhar3D() {
  paredes = construirSala(grupo, div, resultado);
  const medida = `${div.largura}x${div.comprimento}`;
  if (medida !== ultimaMedida) { ultimaMedida = medida; enquadrar(); } else atualizarCamara();
}

function aplicarPorMedida() {
  for (const c of resultado.colocadas) {
    if (c.externo) { c.por_medida = false; continue; }
    const auto = CATALOGO.pecas[c.id].regra === 'ajustar_parede' || c.reduzida;
    c.por_medida = auto || (div.por_medida || []).includes(c.id);
  }
}

let tProjetar;
const projetarDepois = () => { clearTimeout(tProjetar); tProjetar = setTimeout(projetar, 250); };

function mostrarResultado() {
  const r = resultado;
  const nMed = r.colocadas.filter((c) => c.por_medida).length;
  const ocup = Math.round((100 * r.area_ocupada) / Math.max(r.area_divisao, 0.01));
  $('#resultado').innerHTML = `
    <p><b>${r.colocadas.length} peças colocadas</b>${(r.fixas || []).length ? ` · ${r.fixas.length} de outras apps ficam onde estão` : ''} · ocupam ${ocup}% do chão</p>
    <table class="tbl"><thead><tr><th>Peça</th><th>Medidas (m)</th><th>Onde</th></tr></thead><tbody>
    ${r.colocadas.map((c) => `<tr><td>${esc(c.nome)}${c.por_medida ? ' <span class="tag">por medida</span>' : ''}${c.externo ? ` <span class="tag ext">${esc(nomeApp(c.app || 'mobila'))}</span>` : ''}</td>
      <td>${num(c.largura)} × ${num(c.profundidade)} × ${num(c.altura)}</td>
      <td>${c.parede >= 0 ? 'Parede ' + NOMES_PAREDE[c.parede] : 'Centro'}</td></tr>`).join('')}
    </tbody></table>
    ${r.nao_colocadas.map((n) => `<div class="nota aviso">${esc(n.nome)}${/^já existe/.test(n.motivo) ? ':' : ' não cabe:'} ${esc(n.motivo)}</div>`).join('')}
    ${r.avisos.map((a) => `<div class="nota erro">${esc(a)}</div>`).join('')}`;
  const b = $('#bmobila');
  b.textContent = `Enviar ao Mobila (${nMed} peça${nMed === 1 ? '' : 's'})`;
  b.disabled = nMed === 0;
}


// ------------------------------------------------------------------ casa.json

const divCasa = () => casaS?.casa.divisoes.find((d) => d.id === casaS.divId);
const gruposDaDivisao = () => (casaS ? gruposExternos(casaS.casa, casaS.divId) : []);
const nomeApp = (a) => (a === 'mobila' ? 'Mobila' : a === 'planta' ? 'Planta' : a);

/** Móveis de outras apps: fixos (obstáculos) ou a colocar pelo motor. */
function extrasCasa() {
  if (!casaS) return {};
  const fixas = [], externos = [];
  for (const g of gruposDaDivisao()) {
    const mexer = !!casaS.escolhas[g.chave];
    if (g.estado === 'aqui' && !mexer) {
      for (const m of g.moveis) { const pg = pegadaMovel(m); if (pg) fixas.push({ id: m.id, nome: m.nome, ...pg }); }
    } else if (mexer) {
      externos.push({ id: 'ext:' + g.chave, grupo: g.chave, nome: g.nome, categoria: categoriaDeTipo(g.tipo), cor: g.moveis[0].cor || '#d8d2c4',
        largura: g.largura, profundidade: g.profundidade, altura: g.altura, app: g.app });
    }
  }
  // não duplica o que outra app já tem nesta divisão (ex.: a secretária feita no Mobila)
  const presentes = gruposDaDivisao().filter((g) => g.estado === 'aqui' || casaS.escolhas[g.chave]);
  const repetidas = div.pecas.filter((id) => presentes.some((g) => DUPLICA[id]?.(g)));
  return { fixas, externos, pecas: div.pecas.filter((id) => !repetidas.includes(id)), _repetidas: repetidas };
}
const alto = (g) => g.altura > 1.2;
const DUPLICA = {
  secretaria: (g) => g.tipo === 'mesa', cadeira_escritorio: (g) => g.tipo === 'mesa',
  roupeiro: (g) => g.tipo === 'roupeiro', armario: (g) => (g.tipo === 'armario' && alto(g)) || g.tipo === 'roupeiro',
  cama_casal: (g) => g.tipo === 'cama', cama_solteiro: (g) => g.tipo === 'cama', sofa: (g) => g.tipo === 'sofa',
  estante: (g) => g.tipo === 'estante', comoda: (g) => g.tipo === 'gaveteiro',
  bancada: (g) => g.tipo === 'armario' && !alto(g), bancada_2: (g) => g.tipo === 'armario' && !alto(g),
};

/** Peças para desenhar a partir dos móveis do casa.json (fixos de outras apps e, se for o caso, os meus guardados). */
function desenhoDe(moveis, extra = {}) {
  const out = [];
  for (const m of moveis) {
    const pg = pegadaMovel(m);
    if (!pg) continue;
    out.push({ id: m.id, nome: m.nome, categoria: categoriaDeTipo(m.tipo), cor: m.cor || '#d8d2c4', x: pg.x, z: pg.z, rot: pg.yaw,
      largura: pg.largura, profundidade: pg.profundidade, altura: pg.altura, elevacao: pg.elevacao, app: m.origem?.app, ...extra });
  }
  return out;
}

function desenhoFixas() {
  const ids = new Set(resultado.fixas || []);
  const moveis = (casaS?.casa.moveis || []).filter((m) => m.divisao === casaS.divId && m.origem?.app !== 'decorador');
  // os fixos e o que está por cima deles
  const fixos = moveis.filter((m) => ids.has(m.id) || (m.sobre && ids.has(m.sobre)));
  return desenhoDe(fixos, { fixo: true });
}

async function abrirCasaUI(escolher = false) {
  try {
    const r = await abrirCasa(escolher);
    if (!r) return;
    const { casa, soLeitura, aviso } = lerCasa(r.texto);
    const divs = (casa.divisoes || []).filter((d) => !d.exterior);
    if (!divs.length) throw new Error('o casa.json ainda não tem divisões (são criadas pela app de planta)');
    casaS = { fonte: r.fonte, casa, soLeitura: soLeitura || !r.fonte.podeGravar, aviso, divId: null, escolhas: {}, doFicheiro: true };
    escolherDivisao((divs.find((d) => d.id === casaS?.divId) || divs[0]).id);
    estado(`casa.json aberto (${r.fonte.nome}, revisão ${casa.revisao ?? 0}).`);
  } catch (e) { estado('Não consegui abrir o casa.json: ' + e.message, true); }
}

function escolherDivisao(id) {
  const d = casaS.casa.divisoes.find((x) => x.id === id);
  const conv = divisaoParaDecorador(d);
  casaS.divId = id;
  casaS.escolhas = {};
  casaS.suportada = conv.suportada;
  if (!conv.suportada) {
    desenharFormulario();
    $('#resultado').innerHTML = `<div class="nota erro">${esc(d.nome)}: ${esc(conv.motivo)}</div>`;
    return;
  }
  const guardado = casaS.casa.extensoes?.decorador?.divisoes?.[id] || {};
  const tipo = guardado.tipo || adivinharTipo(d.nome);
  div = {
    ...exemplo(), nome: d.nome, descricao: guardado.descricao || '', tipo,
    largura: conv.largura, comprimento: conv.comprimento, altura: conv.altura, aberturas: conv.aberturas,
    pecas: guardado.pecas || CATALOGO.tipos_divisao[tipo].pecas.filter((p) => !CATALOGO.pecas[p].opcional),
    por_medida: guardado.por_medida || [], semente: guardado.semente || 0,
  };
  ultimaMedida = '';
  desenharFormulario();
  // se o Decorador já tem móveis gravados nesta divisão, mostra-os como estão (outra app pode tê-los ajustado)
  const meus = casaS.casa.moveis.filter((m) => m.origem?.app === 'decorador' && m.divisao === id);
  if (meus.length) {
    casaS.doFicheiro = true;
    resultado = { colocadas: [], nao_colocadas: [], avisos: [], area_divisao: div.largura * div.comprimento, area_ocupada: 0, fixas: [] };
    const outros = casaS.casa.moveis.filter((m) => m.divisao === id && m.origem?.app !== 'decorador');
    resultado.extra = [...desenhoDe(meus).map((p, i) => ({ ...p, app: null, por_medida: !!meus[i].porMedida })), ...desenhoDe(outros, { fixo: true })];
    desenhar3D();
    $('#resultado').innerHTML = `<div class="nota aviso">A mostrar o que está gravado no casa.json (${meus.length} peças do Decorador). Carrega em "Projetar de novo" para refazer.</div>`;
    atualizarBotoes();
  } else projetar();
}

function adivinharTipo(nome) {
  const n = (nome || '').toLowerCase();
  if (/cozinha/.test(n)) return 'cozinha';
  if (/banho|wc/.test(n)) return 'casa_de_banho';
  if (/sala/.test(n)) return 'sala';
  if (/escrit/.test(n)) return 'escritorio';
  if (/solteiro|crian|filh/.test(n)) return 'quarto_solteiro';
  if (/quarto|suite|suíte/.test(n)) return 'quarto_casal';
  return 'sala';
}

async function gravarNaCasaUI() {
  if (!casaS) return;
  if (!casaS.suportada) { estado('Esta divisão não é retangular: nada a gravar.', true); return; }
  const dc = divisaoParaDecorador(divCasa());
  const meus = casaS.doFicheiro ? null : moveisDoDecorador(dc, resultado);
  const partilhados = {};
  if (!casaS.doFicheiro) {
    const grupos = gruposDaDivisao();
    for (const c of resultado.colocadas.filter((x) => x.externo)) {
      const g = grupos.find((x) => x.chave === c.grupo);
      if (g) Object.assign(partilhados, partilhadosDoGrupo(g, c, dc));
    }
  }
  const extensao = { tipo: div.tipo, descricao: div.descricao, pecas: div.pecas, por_medida: div.por_medida, semente: div.semente || 0 };
  try {
    const r = await gravarCasa(casaS.fonte, (disco) => fundir(disco, { divisao: casaS.divId, meus, partilhados, extensao, versaoApp: VERSAO }));
    casaS.casa = r.casa;
    casaS.doFicheiro = true;
    const msg = r.descarregado ? 'Este browser não grava no ficheiro: descarreguei uma cópia do casa.json.' : `Gravado no casa.json (revisão ${r.casa.revisao}).`;
    estado([msg, ...r.avisos].join(' '), r.avisos.length > 0);
    desenharFormulario();
    mostrarResultado();
  } catch (e) { estado('Não gravei: ' + e.message, true); }
}

function htmlCasa() {
  if (!casaS) return '';
  const c = casaS.casa;
  const opcoes = (c.divisoes || []).filter((d) => !d.exterior)
    .map((d) => `<option value="${esc(d.id)}" ${d.id === casaS.divId ? 'selected' : ''}>${esc(d.nome)}${d.piso ? ' · ' + esc(d.piso) : ''}</option>`).join('');
  const grupos = gruposDaDivisao();
  return `<div class="grp casa"><h4>Casa: ${esc(c.nome || 'casa.json')}</h4>
    <p class="muted small">${esc(casaS.fonte.nome)} · revisão ${c.revisao ?? 0}${c.atualizadoPor ? ' · última gravação: ' + esc(c.atualizadoPor) : ''}</p>
    ${casaS.aviso ? `<div class="nota erro">${esc(casaS.aviso)}</div>` : ''}
    ${!casaS.fonte.podeGravar ? '<div class="nota aviso">Este browser só consegue ler o ficheiro. "Gravar na casa" descarrega uma cópia.</div>' : ''}
    <label class="fld"><span>Divisão</span><select id="fdivcasa">${opcoes}</select></label>
    <p class="muted small">As medidas, as portas e as janelas vêm da planta e não se alteram aqui.</p>
    ${grupos.length ? `<h4>Móveis de outras apps</h4>${grupos.map((g) => `
      <div class="peca"><span>${esc(g.nome)} <span class="muted small">${nomeApp(g.app)} · ${num(g.largura)}×${num(g.profundidade)} m${g.estado === 'aqui' ? '' : ' · por colocar'}</span></span>
      <label class="chk small"><input type="checkbox" data-ext="${esc(g.chave)}" ${casaS.escolhas[g.chave] ? 'checked' : ''}> ${g.estado === 'aqui' ? 'mudar de sítio' : 'pôr aqui'}</label></div>`).join('')}` : ''}
    <div class="btnrow"><button id="breler">Voltar a ler</button></div>
  </div>`;
}

function ligarCasa() {
  if (!casaS) return;
  $('#fdivcasa').onchange = (e) => escolherDivisao(e.target.value);
  $('#breler').onclick = () => abrirCasaUI(false);
  document.querySelectorAll('[data-ext]').forEach((el) => { el.onchange = () => { casaS.escolhas[el.dataset.ext] = el.checked; projetar(); }; });
}

function atualizarBotoes() {
  const b = $('#bcasagravar');
  b.hidden = !casaS;
  if (casaS) b.disabled = (casaS.aviso && casaS.soLeitura && casaS.fonte.podeGravar) || !casaS.suportada;
  $('#prjname').readOnly = !!casaS;
}

// ------------------------------------------------------------------ formulário

function tiposOpcoes() {
  return Object.entries(CATALOGO.tipos_divisao).map(([k, t]) => `<option value="${k}" ${k === div.tipo ? 'selected' : ''}>${esc(t.nome)}</option>`).join('');
}

function campo(rotulo, chave, valor, attrs = '') {
  return `<label class="fld"><span>${rotulo}</span><input type="number" data-k="${chave}" value="${valor}" step="0.01" ${attrs} ${casaS ? 'disabled' : ''}></label>`;
}

function desenharFormulario() {
  $('#prjname').value = div.nome;
  const tipo = CATALOGO.tipos_divisao[div.tipo];
  $('#form').innerHTML = htmlCasa() + `
    <div class="grp"><h4>Divisão</h4>
      <label class="fld"><span>Descrição</span><textarea id="fdesc" rows="3" placeholder="Estilo, quem usa, o que é preciso...">${esc(div.descricao)}</textarea></label>
      <label class="fld"><span>Tipo de divisão</span><select id="ftipo">${tiposOpcoes()}</select></label>
      <div class="row3">${campo('Largura (m)', 'largura', div.largura, 'min="1" max="30"')}${campo('Comprimento (m)', 'comprimento', div.comprimento, 'min="1" max="30"')}${campo('Pé-direito (m)', 'altura', div.altura, 'min="2" max="6"')}</div>
      <p class="muted small">Largura = parede Norte (fundo da vista)${casaS ? ', p1 na planta' : ''}. Comprimento = parede Oeste (esquerda)${casaS ? ', p4 na planta' : ''}.</p>
    </div>
    <div class="grp"><h4>Portas e janelas</h4>
      <div id="aberturas">${div.aberturas.map(htmlAbertura).join('') || '<p class="muted small">Sem portas nem janelas.</p>'}</div>
      ${casaS ? '' : '<div class="btnrow"><button id="bporta">+ Porta</button><button id="bjanela">+ Janela</button></div>'}
      <p class="muted small">Distância ao canto: medida a partir do canto Norte (paredes Este/Oeste) ou Oeste (paredes Norte/Sul).</p>
    </div>
    <div class="grp"><h4>Mobília</h4>
      <p class="muted small">Marca as peças que queres. "Por medida" vai para o Mobila.</p>
      ${tipo.pecas.map((id) => {
        const p = CATALOGO.pecas[id], sempre = p.regra === 'ajustar_parede';
        return `<div class="peca"><label class="chk"><input type="checkbox" data-inc="${id}" ${div.pecas.includes(id) ? 'checked' : ''}> ${esc(p.nome)}</label>
          <label class="chk small"><input type="checkbox" data-med="${id}" ${sempre || div.por_medida.includes(id) ? 'checked' : ''} ${sempre ? 'disabled title="Sempre feita à medida da parede"' : ''}> por medida</label></div>`;
      }).join('')}
      <div class="btnrow"><button id="bprojetar" class="primary">Projetar de novo</button><button id="balt">Outra alternativa</button></div>
    </div>
    <div class="grp"><h4>Resultado</h4><div id="resultado"></div></div>`;
  ligarFormulario();
  ligarCasa();
  atualizarBotoes();
  if (casaS) document.querySelectorAll('.abertura input, .abertura select').forEach((el) => { el.disabled = true; });
}

function htmlAbertura(a, i) {
  const paredeSel = NOMES_PAREDE.map((n, k) => `<option value="${k}" ${+a.parede === k ? 'selected' : ''}>Parede ${n}</option>`).join('');
  return `<div class="abertura" data-i="${i}">
    <div class="abhead"><b>${a.tipo === 'porta' ? 'Porta' : 'Janela'}</b><select data-a="parede">${paredeSel}</select>${casaS ? '' : `<button class="danger" data-rm="${i}" title="Remover">✕</button>`}</div>
    <div class="row${a.tipo === 'janela' ? 4 : 3}">
      <label class="fld"><span>Dist. ao canto</span><input type="number" step="0.01" data-a="posicao" value="${a.posicao}"></label>
      <label class="fld"><span>Largura</span><input type="number" step="0.01" data-a="largura" value="${a.largura}"></label>
      <label class="fld"><span>Altura</span><input type="number" step="0.01" data-a="altura" value="${a.altura ?? (a.tipo === 'porta' ? 2 : 1.2)}"></label>
      ${a.tipo === 'janela' ? `<label class="fld"><span>Peitoril</span><input type="number" step="0.01" data-a="peitoril" value="${a.peitoril ?? 0.9}"></label>` : ''}
    </div></div>`;
}

function ligarFormulario() {
  $('#fdesc').oninput = (e) => { div.descricao = e.target.value; guardarLocal(); };
  $('#ftipo').onchange = (e) => {
    div.tipo = e.target.value;
    div.pecas = CATALOGO.tipos_divisao[div.tipo].pecas.filter((id) => !CATALOGO.pecas[id].opcional);
    div.por_medida = []; div.semente = 0;
    desenharFormulario(); projetar();
  };
  document.querySelectorAll('[data-k]').forEach((el) => {
    el.oninput = () => { const v = parseFloat(el.value.replace(',', '.')); if (!isNaN(v)) { div[el.dataset.k] = v; projetarDepois(); } };
  });
  document.querySelectorAll('.abertura').forEach((box) => {
    const i = +box.dataset.i;
    box.querySelectorAll('[data-a]').forEach((el) => {
      el.oninput = el.onchange = () => {
        const v = parseFloat(String(el.value).replace(',', '.'));
        if (!isNaN(v)) { div.aberturas[i][el.dataset.a] = el.dataset.a === 'parede' ? Math.round(v) : v; projetarDepois(); }
      };
    });
  });
  document.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = () => { div.aberturas.splice(+b.dataset.rm, 1); desenharFormulario(); projetar(); }; });
  if ($('#bporta')) $('#bporta').onclick = () => { div.aberturas.push({ tipo: 'porta', parede: 2, posicao: 0.2, largura: 0.8, altura: 2.0 }); desenharFormulario(); projetar(); };
  if ($('#bjanela')) $('#bjanela').onclick = () => { div.aberturas.push({ tipo: 'janela', parede: 0, posicao: 0.5, largura: 1.2, altura: 1.2, peitoril: 0.9 }); desenharFormulario(); projetar(); };
  document.querySelectorAll('[data-inc]').forEach((el) => {
    el.onchange = () => {
      const id = el.dataset.inc;
      const ordem = CATALOGO.tipos_divisao[div.tipo].pecas;
      div.pecas = ordem.filter((x) => (x === id ? el.checked : div.pecas.includes(x)));
      projetar();
    };
  });
  document.querySelectorAll('[data-med]').forEach((el) => {
    el.onchange = () => {
      const id = el.dataset.med;
      div.por_medida = el.checked ? [...new Set([...div.por_medida, id])] : div.por_medida.filter((x) => x !== id);
      projetar();
    };
  });
  $('#bprojetar').onclick = () => { div.semente = 0; projetar(); };
  $('#balt').onclick = () => { div.semente = (div.semente || 0) + 1; projetar(); };
}

// ------------------------------------------------------------------ ficheiros

function estado(msg, erro = false) {
  const el = $('#estado');
  el.textContent = msg;
  el.className = erro ? 'estado erro' : 'estado';
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.textContent = ''; }, 8000);
}

async function guardarProjeto() {
  const nome = `${(div.nome || 'divisao').replace(/[\\/:*?"<>|]+/g, '').trim() || 'divisao'}.decorador.json`;
  try {
    const onde = await guardarFicheiro(nome, JSON.stringify({ formato: 'decorador.projeto.v1', versao: VERSAO, divisao: div }, null, 1));
    estado(`Guardado: ${onde}`);
  } catch (e) { estado('Não foi possível guardar: ' + e.message, true); }
}

async function abrirProjeto() {
  try {
    const texto = await abrirFicheiro('.json,.decorador.json');
    if (!texto) return;
    const d = JSON.parse(texto);
    const dados = d.divisao || d;
    if (!dados.tipo || !dados.largura) throw new Error('não é um projeto do Decorador');
    casaS = null;
    div = { ...exemplo(), ...dados };
    ultimaMedida = '';
    desenharFormulario(); projetar();
    estado('Projeto aberto.');
  } catch (e) { estado('Ficheiro inválido: ' + e.message, true); }
}

async function enviarMobila() {
  const prj = criarProjetoMobila(div, resultado);
  if (!prj.modules.length) { estado('Não há peças marcadas "por medida".', true); return; }
  try {
    const onde = await guardarFicheiro(nomeFicheiroMobila(div), JSON.stringify(prj, null, 1));
    estado(`Projeto do Mobila criado (${prj.modules.length} módulos): ${onde}. No Mobila, usa "Abrir".`);
  } catch (e) { estado('Não foi possível criar o ficheiro do Mobila: ' + e.message, true); }
}

// ------------------------------------------------------------------ arranque

function montar() {
  document.body.innerHTML = `
  <header>
    <span class="logo">Decorador</span>
    <input id="prjname" placeholder="Nome da divisão">
    <div class="hbtn">
      <button id="bcasa" title="Abrir o casa.json partilhado pelas apps da casa">Casa</button><button id="bcasagravar" class="primary" hidden>Gravar na casa</button>
      <button id="bnew">Novo</button><button id="bopen">Abrir</button><button id="bsave">Guardar</button>
      <button id="bmobila" class="primary">Enviar ao Mobila</button>
    </div>
  </header>
  <div class="app">
    <aside><div id="form"></div><p class="muted small versao">Decorador ${VERSAO} · casa.json versão 1 · compatível com Mobila 0.10/0.11</p></aside>
    <main>
      <div class="toolbar">
        <button id="b3d">3D</button><button id="btopo">De cima</button>
        <button id="bvr" hidden>Entrar em VR</button><button id="bar" hidden>Realidade mista</button>
        <span id="estado" class="estado"></span>
      </div>
      <div id="vista" class="vwrap"></div>
    </main>
  </div>`;
  $('#prjname').oninput = (e) => { div.nome = e.target.value; guardarLocal(); };
  $('#bnew').onclick = () => { if (confirm('Começar um projeto novo? O atual fica perdido se não o guardou.')) { casaS = null; div = exemplo(); ultimaMedida = ''; desenharFormulario(); projetar(); } };
  $('#bcasa').onclick = () => abrirCasaUI(!!casaS);
  $('#bcasagravar').onclick = gravarNaCasaUI;
  $('#bopen').onclick = abrirProjeto;
  $('#bsave').onclick = guardarProjeto;
  $('#bmobila').onclick = enviarMobila;
  $('#b3d').onclick = () => { orb.pitch = 45; orb.yaw = -35; atualizarCamara(); };
  $('#btopo').onclick = () => { orb.pitch = 89; orb.yaw = 0; atualizarCamara(); };
  $('#bvr').onclick = () => xr.entrar('immersive-vr').catch((e) => estado('VR indisponível: ' + e.message, true));
  $('#bar').onclick = () => xr.entrar('immersive-ar').catch((e) => estado('Realidade mista indisponível: ' + e.message, true));
  iniciar3D();
  desenharFormulario();
  projetar();
}

window.addEventListener('DOMContentLoaded', montar);
// para testes e depuração
window.decorador = { obter: () => ({ div, resultado }), projetar, criarProjetoMobila: () => criarProjetoMobila(div, resultado) };
