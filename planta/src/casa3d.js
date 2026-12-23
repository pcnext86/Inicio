// Importação da Casa 3D (GET http://192.168.1.104:6082/api/casa3d, campo `planta`). Só leitura: nunca escreve lá.
// Mantém os ids e as medidas (metros -> mm) e as mesmas coordenadas (x para a direita, y para baixo).
// O leitor aceita várias formas de descrever as divisões (retângulo x/y/largura/comprimento ou lista de pontos)
// e as aberturas (dentro de cada divisão ou numa lista à parte), e diz o que não conseguiu perceber.

import { APP, guardarDivisao, idsUsados, slug, extensao, guardarPisos, LAJE } from './casa.js';
import { pt, caixa, areaComSinal, contornoGlobal, paredeGeom, projetar } from './geometria.js';

export const URL_CASA3D = 'http://192.168.1.104:6082/api/casa3d';

const num = (...v) => { for (const x of v) { const n = Number(x); if (x !== null && x !== undefined && x !== '' && Number.isFinite(n)) return n; } return undefined; };
const texto = (...v) => { for (const x of v) if (typeof x === 'string' && x.trim()) return x.trim(); return undefined; };
const lista = (...v) => { for (const x of v) if (Array.isArray(x)) return x; return undefined; };

const LADOS = {
  // p1 = cima, p2 = direita, p3 = baixo, p4 = esquerda (CASA-FORMATO §2)
  0: ['n', 'norte', 'north', 'cima', 'topo', 'top', 'up', 'p1', 'frente', 'tras'],
  1: ['e', 'este', 'leste', 'east', 'direita', 'right', 'p2'],
  2: ['s', 'sul', 'south', 'baixo', 'bottom', 'down', 'p3'],
  3: ['o', 'w', 'oeste', 'west', 'esquerda', 'left', 'p4'],
};
function indiceLado(v) {
  if (v === undefined || v === null) return undefined;
  if (typeof v === 'number' && Number.isInteger(v)) return v; // 0..n-1
  const s = String(v).toLowerCase().trim();
  const m = /(?:^|\/)p(\d+)$/.exec(s);
  if (m) return +m[1] - 1;
  if (/^\d+$/.test(s)) return +s;
  for (const [k, nomes] of Object.entries(LADOS)) if (nomes.includes(s)) return +k;
  return undefined;
}

/** Tenta descobrir se os valores vêm em metros (o normal na Casa 3D) ou já em mm/cm. */
function escalaDe(planta, salas) {
  const u = String(planta?.unidades?.comprimento ?? planta?.unidade ?? planta?.units ?? '').toLowerCase();
  if (u === 'mm') return 1;
  if (u === 'cm') return 10;
  if (u === 'm') return 1000;
  // sem indicação: divisões com mais de 100 "unidades" de lado só podem estar em cm ou mm
  let max = 0;
  for (const s of salas) {
    max = Math.max(max, Math.abs(num(s.largura, s.width, s.w, s.l, s.sx) || 0), Math.abs(num(s.comprimento, s.profundidade, s.depth, s.d, s.h, s.height, s.sy) || 0));
    for (const p of lista(s.pontos, s.points, s.poligono, s.polygon, s.contorno, s.vertices) || []) max = Math.max(max, Math.abs(pt(p).x), Math.abs(pt(p).y));
  }
  return max > 2000 ? 1 : max > 100 ? 10 : 1000;
}

/** Encontra a lista de divisões dentro da resposta, seja qual for a forma. */
function salasDe(planta) {
  const l = lista(planta?.divisoes, planta?.divisões, planta?.rooms, planta?.divisions, planta?.salas, planta?.comodos, planta?.espacos);
  if (l) return l;
  if (Array.isArray(planta)) return planta;
  for (const k of ['divisoes', 'rooms', 'salas']) {
    const o = planta?.[k];
    if (o && typeof o === 'object') return Object.entries(o).map(([id, v]) => ({ id, ...v }));
  }
  // objeto de divisões indexado pelo id
  if (planta && typeof planta === 'object') {
    const v = Object.entries(planta).filter(([, s]) => s && typeof s === 'object' && !Array.isArray(s) && (num(s.x, s.left) !== undefined || lista(s.pontos, s.points, s.polygon)));
    if (v.length) return v.map(([id, s]) => ({ id, ...s }));
  }
  return [];
}

function aberturasSoltas(planta) {
  const out = [];
  const juntar = (l, tipo) => { for (const a of l || []) if (a && typeof a === 'object') out.push({ ...a, _tipo: tipo }); };
  juntar(lista(planta?.aberturas, planta?.openings), undefined);
  juntar(lista(planta?.portas, planta?.doors), 'porta');
  juntar(lista(planta?.janelas, planta?.windows), 'janela');
  juntar(lista(planta?.vaos, planta?.vãos), 'vao');
  return out;
}

function tipoAbertura(a, omissao) {
  const t = String(a.tipo ?? a.type ?? a.kind ?? omissao ?? '').toLowerCase();
  if (/jan|win/.test(t)) return 'janela';
  if (/v[aã]o|open|arco|passag|abert/.test(t)) return 'vao';
  if (/port|door/.test(t)) return 'porta';
  const id = String(a.id ?? '').toLowerCase();
  if (/^(jn|jan|win)/.test(id)) return 'janela';
  return 'porta';
}

/**
 * Converte a resposta da Casa 3D em divisões no formato do casa.json.
 * @returns {{divisoes, relatorio: {lidas, aberturas, ignoradas: string[]}}}
 */
export function converterCasa3D(resposta) {
  let planta = resposta && typeof resposta === 'object' && 'planta' in resposta ? resposta.planta : resposta;
  if (typeof planta === 'string') { try { planta = JSON.parse(planta); } catch { /* fica */ } }
  const salas = salasDe(planta);
  const ignoradas = [];
  if (!salas.length) return { divisoes: [], relatorio: { lidas: 0, aberturas: 0, ignoradas: ['Não encontrei divisões no campo "planta" da resposta.'] } };
  const K = escalaDe(planta, salas);
  const mm = (v) => Math.round(v * K);
  const divisoes = [];
  const usados = new Set();
  let nAb = 0;

  salas.forEach((s, k) => {
    if (!s || typeof s !== 'object') { ignoradas.push(`Entrada ${k + 1}: não é um objeto.`); return; }
    let id = texto(s.id, s.key, s.slug) ?? slug(texto(s.nome, s.name, s.label, s.titulo) || `divisao_${k + 1}`);
    id = String(id).replace(/\//g, '_');
    if (usados.has(id)) { ignoradas.push(`"${id}" aparece repetida; fiquei com a primeira.`); return; }
    const nome = texto(s.nome, s.name, s.label, s.titulo) ?? id;
    let G; // contorno global em mm
    const pts = lista(s.pontos, s.points, s.poligono, s.polygon, s.contorno, s.vertices);
    const ox = num(s.x, s.left, s.posX, s.px), oy = num(s.y, s.top, s.posY, s.py, s.z);
    if (pts && pts.length >= 3) {
      const base = s.contorno && (ox !== undefined || oy !== undefined) ? { x: ox || 0, y: oy || 0 } : { x: 0, y: 0 };
      G = pts.map((p) => ({ x: mm(base.x + pt(p).x), y: mm(base.y + pt(p).y) }));
    } else {
      const w = num(s.largura, s.width, s.w, s.l, s.sx, s.comprimentoX);
      const h = num(s.comprimento, s.profundidade, s.depth, s.d, s.h, s.height, s.sy, s.comprimentoY);
      if (ox === undefined || oy === undefined || !(w > 0) || !(h > 0)) { ignoradas.push(`"${nome}": sem posição e medidas que eu perceba.`); return; }
      G = [{ x: mm(ox), y: mm(oy) }, { x: mm(ox + w), y: mm(oy) }, { x: mm(ox + w), y: mm(oy + h) }, { x: mm(ox), y: mm(oy + h) }];
    }
    if (areaComSinal(G) < 0) G.reverse();
    const cx = caixa(G);
    // O pé-direito pode vir como pe_direito/peDireito/alturaTeto, ou como "altura" quando há largura e comprimento.
    const temLC = num(s.largura, s.width) !== undefined && num(s.comprimento, s.profundidade, s.depth) !== undefined;
    const pe = num(s.peDireito, s.pe_direito, s.pedireito, s.alturaTeto, s.altura_teto, s.ceiling, s.ceilingHeight, temLC ? s.altura : undefined);
    const esp = num(s.espessura, s.espessuraParede, s.wall, s.wallThickness);
    const div = {
      id,
      nome,
      piso: texto(s.piso, s.floor, s.andar, s.nivel) ?? (num(s.piso, s.floor) !== undefined ? String(s.piso ?? s.floor) : undefined),
      exterior: !!(s.exterior ?? s.outdoor ?? /varanda|quintal|terra[cç]o|jardim|p[aá]tio/i.test(nome)),
      peDireito: pe !== undefined ? mm(pe) : 2600,
      canto: { x: cx.x0, y: cx.y0 },
      contorno: G.map((p) => [p.x - cx.x0, p.y - cx.y0]),
      paredes: G.map((_, i) => {
        const p = { id: `${id}/p${i + 1}`, aberturas: [] };
        if (esp !== undefined) p.espessura = mm(esp);
        return p;
      }),
      origem: { app: APP, importadoDe: 'casa3d', idOriginal: texto(s.id, s.key) ?? id },
    };
    if (div.piso === undefined) div.piso = 'Rés-do-chão'; // como a Mobila faz ao importar
    for (const a of lista(s.aberturas, s.openings) || []) if (colocarAbertura(div, a, undefined, mm, ignoradas)) nAb++;
    for (const a of lista(s.portas, s.doors) || []) if (colocarAbertura(div, a, 'porta', mm, ignoradas)) nAb++;
    for (const a of lista(s.janelas, s.windows) || []) if (colocarAbertura(div, a, 'janela', mm, ignoradas)) nAb++;
    usados.add(id);
    divisoes.push(div);
  });

  // aberturas numa lista à parte: pela divisão indicada, ou pela parede mais próxima da posição
  for (const a of aberturasSoltas(planta)) {
    const ref = texto(a.divisao, a.divisão, a.room, a.sala, a.comodo);
    let alvo = ref ? divisoes.filter((d) => d.id === ref || d.nome === ref || d.origem.idOriginal === ref) : [];
    if (!alvo.length) {
      const piso = texto(a.piso, a.floor, a.andar);
      alvo = piso ? divisoes.filter((d) => (d.piso || '') === piso) : divisoes;
    }
    nAb += colocarAbertura(alvo, a, a._tipo, mm, ignoradas) ? 1 : 0;
  }
  for (const d of divisoes) for (const p of d.paredes) p.aberturas.sort((x, y) => x.x - y.x);
  return { divisoes, relatorio: { lidas: divisoes.length, aberturas: nAb, ignoradas } };
}

/** Coloca uma abertura numa parede. `alvo` é uma divisão ou uma lista de candidatas (escolhe a parede mais próxima). */
function colocarAbertura(alvo, a, tipoOmissao, mm, ignoradas) {
  const divs = Array.isArray(alvo) ? alvo : [alvo];
  const tipo = tipoAbertura(a, tipoOmissao);
  const largura = num(a.largura, a.larg, a.width, a.w, a.l);
  const altura = num(a.altura, a.alt, a.height, a.h);
  const peitoril = num(a.peitoril, a.sill, a.peitorial, a.elevacao, a.z0);
  const L = largura !== undefined ? mm(largura) : tipo === 'janela' ? 1000 : 800;
  const H = altura !== undefined ? mm(altura) : tipo === 'janela' ? 1200 : 2050;
  const S = peitoril !== undefined ? mm(peitoril) : tipo === 'janela' ? 900 : 0;
  const idOrig = String(texto(a.id, a.key, a.nome) ?? `${tipo}${Math.random().toString(36).slice(2, 6)}`).replace(/\//g, '_');

  let div, i, x;
  const lado = indiceLado(a.parede ?? a.lado ?? a.wall ?? a.side);
  const ao = num(a.distancia, a.offset, a.pos, a.posicao, a.x_parede, a.along, lado !== undefined ? a.x : undefined);
  if (lado !== undefined && ao !== undefined && divs.length === 1) {
    div = divs[0]; i = lado;
    if (i < 0 || i >= div.paredes.length) { ignoradas.push(`Abertura "${idOrig}": parede ${lado} não existe em "${div.nome}".`); return false;}
    x = mm(ao);
    if (a.centro === true || a.center === true) x -= L / 2;
  } else {
    // posição na planta (centro da abertura): procura a parede mais próxima. Uma porta entre duas divisões fica
    // nas duas paredes (cada uma com o seu id), para o vão aparecer dos dois lados.
    const px = num(a.x, a.cx, a.posX), py = num(a.y, a.cy, a.posY, a.z);
    if (px === undefined || py === undefined) { ignoradas.push(`Abertura "${idOrig}": sem parede nem posição que eu perceba.`); return false; }
    const P = { x: mm(px), y: mm(py) };
    const ori = String(a.o ?? a.orientacao ?? a.orientation ?? '').toUpperCase();
    const cand = [];
    for (const d of divs) {
      const G = contornoGlobal(d);
      for (let k = 0; k < G.length; k++) {
        const g = paredeGeom(d, k, G);
        if (ori === 'H' && Math.abs(g.u.y) > 0.3) continue;
        if (ori === 'V' && Math.abs(g.u.x) > 0.3) continue;
        const pr = projetar(P, g.a, g.b);
        cand.push({ dist: pr.distancia, div: d, i: k, d: pr.d });
      }
    }
    cand.sort((p, q) => p.dist - q.dist);
    if (!cand.length || cand[0].dist > 600) { ignoradas.push(`Abertura "${idOrig}": nenhuma parede perto da posição indicada.`); return false; }
    const juntas = cand.filter((c) => c.dist <= Math.max(150, cand[0].dist + 50));
    const usadas = new Set();
    let ok = false;
    for (const c of juntas) {
      if (usadas.has(c.div.id)) continue;
      usadas.add(c.div.id);
      ok = porNaParede(c.div, c.i, c.d - L / 2) || ok;
    }
    return ok;
  }
  return porNaParede(div, i, x);

  function porNaParede(div, i, x) {
  const par = div.paredes[i];
  const id = `${par.id}/${idOrig}`;
  if (div.paredes.some((p) => p.aberturas.some((q) => q.id === id))) return false;
  par.aberturas.push({ id, tipo, x: Math.round(Math.max(0, x)), largura: L, altura: H, peitoril: tipo === 'janela' ? S : peitoril !== undefined ? S : 0, planta: idOrig });
  return true;
  }
}

/**
 * Junta as divisões importadas ao documento. As que já existem (mesmo id) ficam como estão.
 * @returns {{novas: string[], existentes: string[]}}
 */
export function aplicarImportacao(doc, alt, divisoes) {
  const usados = idsUsados(doc);
  const novas = [], existentes = [];
  for (const d of divisoes) {
    if ((doc.divisoes || []).some((x) => x.id === d.id) || usados.has(d.id)) { existentes.push(d.id); continue; }
    guardarDivisao(doc, alt, JSON.parse(JSON.stringify(d)));
    novas.push(d.id);
  }
  if (novas.length) alinharPisos(doc, alt);
  return { novas, existentes };
}

/** Ordem de um piso pelo nome: cave por baixo, rés-do-chão, 1.º, 2.º…, sótão no topo. */
export function ordemPiso(nome) {
  const n = String(nome || '').toLowerCase();
  if (/cave|sub-?solo|garagem/.test(n)) return -1;
  if (/r[ée]s|t[ée]rreo/.test(n)) return 0;
  if (/s[óo]t[ãa]o|águas-furtadas|aguas/.test(n)) return 99;
  const m = /(\d+)/.exec(n);
  return m ? +m[1] : 0;
}

/**
 * Na Casa 3D os pisos estão lado a lado na planta. Se a Planta ainda não tem pisos configurados, empilha-os:
 * ordena-os pelo nome, dá-lhes cota (pé-direito + laje) e um deslocamento que põe cada piso por cima do rés-do-chão
 * (alinhando os cantos das caixas). Tudo fica editável no painel do piso.
 */
export function alinharPisos(doc, alt) {
  if (Array.isArray(extensao(doc).pisos) && extensao(doc).pisos.length) return false;
  const porPiso = new Map();
  for (const d of doc.divisoes || []) {
    const G = contornoGlobal(d);
    if (!G.length) continue;
    const k = d.piso || '';
    const c = caixa(G);
    const b = porPiso.get(k) || { x0: Infinity, y0: Infinity, pe: 0 };
    b.x0 = Math.min(b.x0, c.x0); b.y0 = Math.min(b.y0, c.y0); b.pe = Math.max(b.pe, +d.peDireito || 2600);
    porPiso.set(k, b);
  }
  if (porPiso.size < 2) return false;
  const nomes = [...porPiso.keys()].sort((a, b) => ordemPiso(a) - ordemPiso(b));
  const ref = nomes.find((n) => ordemPiso(n) === 0) ?? nomes[0];
  const R = porPiso.get(ref);
  // cotas: rés-do-chão (ou o primeiro) a 0, os de cima a somar, os de baixo a descer
  const cota = new Map([[ref, 0]]);
  const iR = nomes.indexOf(ref);
  for (let i = iR + 1; i < nomes.length; i++) cota.set(nomes[i], cota.get(nomes[i - 1]) + porPiso.get(nomes[i - 1]).pe + LAJE);
  for (let i = iR - 1; i >= 0; i--) cota.set(nomes[i], cota.get(nomes[i + 1]) - porPiso.get(nomes[i]).pe - LAJE);
  guardarPisos(doc, alt, nomes.map((n) => ({ nome: n, cota: cota.get(n), dx: R.x0 - porPiso.get(n).x0, dy: R.y0 - porPiso.get(n).y0 })));
  return true;
}
