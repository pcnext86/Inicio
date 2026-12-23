// casa.json do lado da Planta: leitura, edição das divisões, fusão e gravação, segundo o CASA-FORMATO.md (versão 1).
// Sem DOM nem ficheiros: testável no Node. A leitura e a escrita no disco ficam em ficheiros.js.
//
// A Planta é dona de `divisoes` (paredes, aberturas, pé-direito). Guarda o JSON completo tal como o leu e um registo
// das divisões que o utilizador mudou nesta sessão. Ao gravar volta a ler o disco e reaplica só essas divisões por cima
// do que lá está, por isso nunca apaga o que outra app gravou entretanto.

import { contornoGlobal, caixa, pt } from './geometria.js';

export const APP = 'planta';
export const VERSAO_FORMATO = 1;

const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
const r1 = (v) => Math.round(v);

/** Uma divisão é da Planta se origem.app for "planta" ou se não tiver dono (ficheiros antigos). */
export const eMinha = (d) => !!d && (!d.origem || !d.origem.app || d.origem.app === APP);

export function casaVazia(agora = new Date()) {
  return {
    formato: 'casa',
    versao: VERSAO_FORMATO,
    id: 'casa-' + Math.random().toString(36).slice(2, 8),
    nome: 'Casa',
    revisao: 0,
    atualizado: agora.toISOString(),
    atualizadoPor: '',
    unidades: { comprimento: 'mm', angulo: 'graus' },
    divisoes: [],
    moveis: [],
    eletrico: { quadros: [], circuitos: [], pontos: [] },
    agua: { pontos: [] },
    extensoes: {},
  };
}

function garantirEstrutura(doc) {
  if (!Array.isArray(doc.divisoes)) doc.divisoes = [];
  if (!Array.isArray(doc.moveis)) doc.moveis = doc.moveis ?? [];
  return doc;
}

/** Lê o texto de um casa.json. @returns {{doc, soLeitura, avisos}} */
export function analisar(texto) {
  let doc;
  try {
    doc = JSON.parse(String(texto).replace(/^﻿/, ''));
  } catch (e) {
    throw new Error('O ficheiro não é JSON válido: ' + e.message);
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error('O ficheiro não tem um objeto casa.');
  if (doc.formato !== 'casa') throw new Error('Não é um casa.json (o campo "formato" não é "casa").');
  const avisos = [];
  const v = Number(doc.versao);
  let soLeitura = false;
  if (!Number.isInteger(v) || v < 1) {
    avisos.push('O ficheiro não indica uma versão válida. Abri só para leitura.');
    soLeitura = true;
  } else if (v > VERSAO_FORMATO) {
    avisos.push(`O ficheiro é da versão ${v} do formato e a Planta só conhece até à versão ${VERSAO_FORMATO}. Abri só para leitura; não vou gravar por cima.`);
    soLeitura = true;
  }
  garantirEstrutura(doc);
  const alheias = doc.divisoes.filter((d) => !eMinha(d));
  if (alheias.length) avisos.push(`${alheias.length} divisão(ões) pertencem a outra app (${[...new Set(alheias.map((d) => d.origem.app))].join(', ')}): ficam só para ver.`);
  return { doc, soLeitura, avisos };
}

export const serializar = (doc) => JSON.stringify(doc, null, 2) + '\n';

// ------------------------------------------------------------------ alterações desta sessão

export function novasAlteracoes() {
  return { divisoes: new Set(), extensao: false };
}
export const haAlteracoes = (a) => a.extensao || a.divisoes.size > 0;
export const copiarAlteracoes = (a) => ({ divisoes: new Set(a.divisoes), extensao: a.extensao });

// ------------------------------------------------------------------ extensoes.planta

export function extensao(doc) {
  const e = doc.extensoes?.planta;
  return e && typeof e === 'object' ? e : {};
}
export function definirExtensao(doc, alt, valor) {
  if (!doc.extensoes || typeof doc.extensoes !== 'object') doc.extensoes = {};
  doc.extensoes.planta = valor;
  alt.extensao = true;
}

// ------------------------------------------------------------------ ids

/** Todos os ids já usados (atuais e apagados), para nunca reutilizar um id. */
export function idsUsados(doc) {
  const s = new Set(extensao(doc).idsUsados || []);
  for (const d of doc.divisoes || []) {
    s.add(d.id);
    for (const p of d.paredes || []) {
      s.add(p.id);
      for (const a of p.aberturas || []) s.add(a.id);
    }
  }
  return s;
}

function reservar(doc, alt, ids) {
  const e = { ...extensao(doc) };
  e.idsUsados = [...new Set([...(e.idsUsados || []), ...ids])];
  definirExtensao(doc, alt, e);
}

export function slug(t) {
  return String(t || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'divisao';
}

export function novoIdDivisao(doc, nome) {
  const usados = idsUsados(doc), base = slug(nome);
  if (!usados.has(base)) return base;
  for (let k = 2; ; k++) if (!usados.has(`${base}_${k}`)) return `${base}_${k}`;
}

export function novoIdParede(doc, div) {
  const usados = idsUsados(doc);
  let k = 1;
  for (const p of div.paredes || []) {
    const m = /\/p(\d+)$/.exec(p.id || '');
    if (m) k = Math.max(k, +m[1] + 1);
  }
  while (usados.has(`${div.id}/p${k}`)) k++;
  return `${div.id}/p${k}`;
}

export function novoIdAbertura(doc, parede, tipo) {
  const usados = idsUsados(doc);
  const pre = tipo === 'janela' ? 'jn' : tipo === 'vao' ? 'vao' : 'pt';
  for (let k = 1; ; k++) if (!usados.has(`${parede.id}/${pre}${k}`)) return `${parede.id}/${pre}${k}`;
}

// ------------------------------------------------------------------ edição

export const divisaoDe = (doc, id) => (doc.divisoes || []).find((d) => d.id === id) || null;

/** Coloca (cria ou substitui) uma divisão minha no documento em memória. */
export function guardarDivisao(doc, alt, div) {
  garantirEstrutura(doc);
  const i = doc.divisoes.findIndex((d) => d.id === div.id);
  if (i >= 0 && !eMinha(doc.divisoes[i])) throw new Error(`A divisão "${div.id}" pertence à app ${doc.divisoes[i].origem.app}; não a posso alterar.`);
  const nova = { ...div, origem: { ...(div.origem || {}), app: APP } };
  if (i >= 0) doc.divisoes[i] = nova; else doc.divisoes.push(nova);
  alt.divisoes.add(div.id);
  return nova;
}

export function apagarDivisao(doc, alt, id) {
  const i = doc.divisoes.findIndex((d) => d.id === id);
  if (i < 0) return false;
  const d = doc.divisoes[i];
  if (!eMinha(d)) throw new Error(`A divisão "${id}" pertence à app ${d.origem.app}; não a posso apagar.`);
  const ids = [d.id, ...(d.paredes || []).flatMap((p) => [p.id, ...(p.aberturas || []).map((a) => a.id)])];
  doc.divisoes.splice(i, 1);
  alt.divisoes.add(id);
  reservar(doc, alt, ids);
  return true;
}

/** Cria uma divisão a partir de um contorno em coordenadas globais (mm). Acerta o sentido para horário. */
export function novaDivisao(doc, alt, { nome, piso, pontos, peDireito, espessura, tipoParede, exterior, id }) {
  let P = pontos.map(pt);
  if (areaSinal(P) < 0) P = P.reverse();
  // começa no vértice de cima à esquerda (num retângulo: p1 = cima, p2 = direita, p3 = baixo, p4 = esquerda)
  let k0 = 0;
  P.forEach((p, k) => { if (p.y < P[k0].y - 0.5 || (Math.abs(p.y - P[k0].y) <= 0.5 && p.x < P[k0].x)) k0 = k; });
  P = [...P.slice(k0), ...P.slice(0, k0)];
  const cx = caixa(P);
  const did = id || novoIdDivisao(doc, nome);
  const div = {
    id: did,
    nome: nome || did,
    piso: piso || '',
    exterior: !!exterior,
    peDireito: peDireito || 2600,
    canto: { x: r1(cx.x0), y: r1(cx.y0) },
    contorno: P.map((p) => [r1(p.x - cx.x0), r1(p.y - cx.y0)]),
    paredes: P.map((_, k) => ({ id: `${did}/p${k + 1}`, espessura: espessura || 100, tipo: tipoParede || 'interior', aberturas: [] })),
    origem: { app: APP },
  };
  if (!piso) delete div.piso;
  return guardarDivisao(doc, alt, div);
}

function areaSinal(P) {
  let s = 0;
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a.x * b.y - b.x * a.y; }
  return s;
}

/** Há móveis ou pontos com coordenadas nesta divisão? Nesse caso o referencial local não pode mudar. */
export function temReferencias(doc, id) {
  return (doc.moveis || []).some((m) => m.divisao === id && m.pos) ||
    (doc.eletrico?.pontos || []).some((p) => p.divisao === id && p.pos) ||
    (doc.agua?.pontos || []).some((p) => p.divisao === id && p.pos) ||
    (doc.eletrico?.quadros || []).some((q) => q.divisao === id && q.pos);
}

/**
 * Define o contorno a partir de pontos globais. Mantém o canto (referencial local) se houver móveis ou pontos
 * posicionados na divisão; senão acerta o canto ao canto superior esquerdo do novo contorno.
 */
export function definirContorno(doc, div, pontosGlobais) {
  const P = pontosGlobais.map(pt);
  let canto = div.canto || { x: 0, y: 0 };
  if (!temReferencias(doc, div.id)) { const c = caixa(P); canto = { x: r1(c.x0), y: r1(c.y0) }; }
  div.canto = { x: r1(canto.x), y: r1(canto.y) };
  div.contorno = P.map((p) => [r1(p.x - canto.x), r1(p.y - canto.y)]);
  return div;
}

/** Parte a parede i em duas no ponto global p. A primeira metade mantém o id; a segunda recebe um id novo. */
export function inserirVertice(doc, div, i, p) {
  const G = contornoGlobal(div);
  const a = G[i], b = G[(i + 1) % G.length];
  const L = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (L * L)));
  const q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }, d = t * L;
  const par = div.paredes[i];
  const novaId = novoIdParede(doc, div);
  const ficam = [], vao = [];
  for (const ab of par.aberturas || []) (ab.x + ab.largura / 2 <= d ? ficam : vao).push(ab);
  const nova = { ...clone(par), id: novaId, aberturas: [] };
  nova.aberturas = vao.map((ab) => ({ ...ab, x: r1(ab.x - d), id: novaId + ab.id.slice(par.id.length) }));
  par.aberturas = ficam;
  G.splice(i + 1, 0, q);
  div.paredes.splice(i + 1, 0, nova);
  definirContorno(doc, div, G);
  return i + 1;
}

/** Tira o vértice i: a parede anterior estende-se e fica com as aberturas da parede que desaparece. */
export function apagarVertice(doc, alt, div, i) {
  const n = div.contorno.length;
  if (n <= 3) throw new Error('Uma divisão precisa de pelo menos 3 vértices.');
  const G = contornoGlobal(div);
  const ip = (i - 1 + n) % n;
  const ant = div.paredes[ip], sai = div.paredes[i];
  const Lant = Math.hypot(G[i].x - G[ip].x, G[i].y - G[ip].y);
  ant.aberturas = [...(ant.aberturas || []), ...(sai.aberturas || []).map((ab) => ({ ...ab, x: r1(ab.x + Lant), id: ant.id + ab.id.slice(sai.id.length) }))];
  reservar(doc, alt, [sai.id, ...(sai.aberturas || []).map((a) => a.id)]);
  G.splice(i, 1);
  div.paredes.splice(i, 1);
  definirContorno(doc, div, G);
}

// ------------------------------------------------------------------ pisos (extensoes.planta.pisos)

export const LAJE = 300;

/** Pisos por ordem, de baixo para cima: {nome, cota (mm), dx, dy (mm: deslocamento para empilhar no 3D)}. */
export function pisos(doc) {
  const guardados = Array.isArray(extensao(doc).pisos) ? extensao(doc).pisos : [];
  const nomes = [...guardados.map((p) => p.nome)];
  for (const d of doc.divisoes || []) if (!nomes.includes(d.piso || '')) nomes.push(d.piso || '');
  if (!nomes.length) nomes.push('Rés-do-chão');
  const out = [];
  let cota = 0;
  for (const nome of nomes) {
    const g = guardados.find((p) => p.nome === nome) || {};
    const c = Number.isFinite(g.cota) ? g.cota : cota;
    out.push({ nome, cota: c, dx: +g.dx || 0, dy: +g.dy || 0 });
    const pe = Math.max(0, ...(doc.divisoes || []).filter((d) => (d.piso || '') === nome).map((d) => +d.peDireito || 2600));
    cota = c + (pe || 2600) + LAJE;
  }
  return out;
}

export function guardarPisos(doc, alt, lista) {
  definirExtensao(doc, alt, { ...extensao(doc), pisos: lista.map((p) => ({ nome: p.nome, cota: r1(p.cota), dx: r1(p.dx || 0), dy: r1(p.dy || 0) })) });
}

/** Muda o nome de um piso em todas as divisões minhas que o usam. */
export function renomearPiso(doc, alt, antigo, novo) {
  for (const d of doc.divisoes) if ((d.piso || '') === antigo && eMinha(d)) guardarDivisao(doc, alt, { ...d, piso: novo });
  guardarPisos(doc, alt, pisos(doc).map((p) => (p.nome === antigo ? { ...p, nome: novo } : p)));
}

// ------------------------------------------------------------------ fusão e gravação

const posPlantaDe = (div, pos) =>
  div && pos ? { x: ((div.canto?.x || 0) + pos.x) / 1000, y: ((div.canto?.y || 0) + pos.y) / 1000, z: (pos.z || 0) / 1000, piso: div.piso || '' } : null;

/**
 * Junta as alterações desta sessão (`mem` + `alt`) à versão mais recente do disco (`disco`).
 * Devolve {doc, avisos}. Não mexe em `disco`.
 */
export function fundir(disco, mem, alt, { agora = new Date(), versaoApp = '0.0.0', nomeApp = 'Planta' } = {}) {
  const out = garantirEstrutura(clone(disco));
  const avisos = [];
  const apagadas = new Set();
  for (const id of alt.divisoes) {
    const minha = (mem.divisoes || []).find((d) => d.id === id);
    const i = out.divisoes.findIndex((d) => d.id === id);
    if (i >= 0 && !eMinha(out.divisoes[i])) {
      avisos.push(`A divisão "${id}" passou a pertencer à app ${out.divisoes[i].origem.app}; não gravei as minhas alterações nela.`);
      continue;
    }
    if (minha) {
      if (i >= 0) out.divisoes[i] = clone(minha); else out.divisoes.push(clone(minha));
    } else if (i >= 0) {
      out.divisoes.splice(i, 1);
      apagadas.add(id);
    }
  }
  if (alt.extensao) {
    if (!out.extensoes || typeof out.extensoes !== 'object') out.extensoes = {};
    const doDisco = out.extensoes.planta && typeof out.extensoes.planta === 'object' ? out.extensoes.planta : {};
    const minha = clone(extensao(mem));
    minha.idsUsados = [...new Set([...(doDisco.idsUsados || []), ...(minha.idsUsados || [])])];
    out.extensoes.planta = { ...doDisco, ...minha };
  }
  // Móveis em divisões apagadas ficam "por colocar" (campos partilhados); posPlanta é recalculada nas divisões mudadas.
  for (const m of out.moveis || []) {
    if (!m || typeof m !== 'object') continue;
    if (apagadas.has(m.divisao)) {
      m.divisao = null; m.parede = null; m.distancia = null; m.pos = null;
      if ('posPlanta' in m) m.posPlanta = null;
    } else if (alt.divisoes.has(m.divisao) && m.pos && 'posPlanta' in m) {
      m.posPlanta = posPlantaDe(out.divisoes.find((d) => d.id === m.divisao), m.pos);
    }
  }
  for (const p of out.eletrico?.pontos || []) {
    if (p && alt.divisoes.has(p.divisao) && p.pos && 'posPlanta' in p) {
      const d = out.divisoes.find((x) => x.id === p.divisao);
      if (d) p.posPlanta = posPlantaDe(d, p.pos);
    }
  }
  out.revisao = (Number(out.revisao) || 0) + 1;
  out.atualizado = agora.toISOString();
  out.atualizadoPor = `${nomeApp} ${versaoApp}`;
  return { doc: out, avisos };
}

/**
 * Prepara o texto a gravar a partir do texto atual do disco (ou null se não existir).
 * Lança erro se o disco tiver uma versão do formato mais nova.
 */
export function prepararGravacao(textoDisco, mem, alt, opcoes) {
  let disco;
  if (textoDisco == null) {
    // Ainda não há ficheiro: grava o que está em memória (que já tem as alterações).
    disco = mem;
  } else {
    const a = analisar(textoDisco);
    if (a.soLeitura) throw new Error(a.avisos[0] || 'O casa.json no disco só pode ser lido.');
    disco = a.doc;
  }
  const r = fundir(disco, mem, alt, opcoes);
  return { texto: serializar(r.doc), doc: r.doc, avisos: r.avisos };
}
