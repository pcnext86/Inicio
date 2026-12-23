// Do casa.json para o projeto: cargas, equipamentos com posição, tubagens e pontos elétricos.
// `recalcular(doc)` só mexe no que é da Climatização: `clima` e os pontos elétricos com origem.app "climatizacao".
// É determinístico: as mesmas divisões e escolhas dão sempre o mesmo resultado, por isso pode correr por cima do disco ao gravar.
import {
  divisaoDe, canto, peDireito, valida, paredes, dentro, centro, exteriores, noTroco, absoluto, infoPiso, moveisNaParede,
} from './geometria.js';
import { carga, deduzirTetoChao } from './cargas.js';
import {
  SPLITS, FATOR_FRIO_EXTERIOR, BOMBAS, CALDEIRAS, ELEMENTO_W, MAX_ELEMENTOS, ELETRICOS, tuboAgua, conduta, NOMES_TIPO, USOS, adivinharUso,
} from './equipamentos.js';

export const APP = 'climatizacao';
export const VERSAO_CLIMA = 1;
export const eMeu = (o) => o?.origem?.app === APP;
export const slug = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9_]+/g, '-').replace(/^-|-$/g, '') || 'x';
const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
const r0 = Math.round, r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;

export const PARAMETROS = {
  tExtInverno: 2, tExtVerao: 34, norte: 0, margem: 15, isolamento: 'medio', janelas: 'duplo', sombra: 'interior', renovacoes: 0.6,
  sistema: 'split', fonteAgua: 'bomba_calor', tempAgua: 'baixa', pisoRadianteWm2: 70, coletorDivisao: {}, geradorDivisao: null, vmcDivisao: null,
};
export function parametros(doc) {
  const p = { ...PARAMETROS, ...(doc.clima?.parametros || {}) };
  const nt = doc.terreno?.norte;
  const lat = Number(doc.terreno?.geo?.lat);
  return { ...p, norte: Number.isFinite(+nt) && nt != null ? +nt : +p.norte || 0, norteDaPlanta: nt != null && Number.isFinite(+nt), lat: doc.terreno?.geo && Math.abs(lat) < 66 ? lat : 39.5 };
}

/** Campos da divisão que o utilizador pode escolher. null/undefined = valor por omissão. */
export const CAMPOS_DIV = ['uso', 'climatizar', 'sistema', 'ventilacao', 'desumidificar', 'ocupantes', 'ganhos', 'tInverno', 'tVerao', 'renovacoes', 'isolamento', 'janelas', 'sombra', 'teto', 'chao', 'paredesExteriores', 'sensores', 'bombaCondensados'];

export const entradaDiv = (doc, id) => (doc.clima?.divisoes || []).find((x) => x.divisao === id) || null;
/** O que o ficheiro guarda para uma divisão nova. */
export function entradaNova(d) {
  const uso = adivinharUso(d), u = USOS[uso];
  return {
    divisao: d.id, uso, climatizar: u.climatizar !== false, sistema: u.sistema || null, ventilacao: uso === 'wc' ? 'extrator' : 'nenhuma', desumidificar: false,
    ocupantes: u.ocupantes, ganhos: u.ganhos, tInverno: u.tInverno, tVerao: u.tVerao, renovacoes: null, isolamento: null, janelas: null, sombra: null,
    teto: null, chao: null, paredesExteriores: null, sensores: { temperatura: null, humidade: null }, bombaCondensados: null,
  };
}
/** Configuração efetiva: os null passam a ser os parâmetros da casa ou o que se deduz da planta. */
export function efetiva(doc, d, e, par) {
  const ded = deduzirTetoChao(doc, d), c = { ...entradaNova(d), ...(e || {}) };
  for (const k of ['renovacoes', 'isolamento', 'janelas', 'sombra', 'sistema']) if (c[k] == null) c[k] = par[k];
  c.teto = c.teto ?? ded.teto; c.chao = c.chao ?? ded.chao;
  const ha = d.entidadesHA || {};
  c.sensores = { temperatura: c.sensores?.temperatura || ha.temperatura || null, humidade: c.sensores?.humidade || ha.humidade || null };
  return c;
}

// ------------------------------------------------------------------ colocação

function pontoNaParede(w, t, n, z) { return { x: r0(w.a.x + w.u.x * t + w.n.x * n), y: r0(w.a.y + w.u.y * t + w.n.y * n), z: r0(z) }; }
const angulo = (w) => { const g = (Math.atan2(w.u.y, w.u.x) * 180) / Math.PI; return r0(((g % 360) + 360) % 360); };

/** Coloca o equipamento encostado a uma parede, com o centro a `t` do vértice inicial. */
function encostar(d, w, t, dim, z, fora = false) {
  const m = dim.l / 2, tt = Math.max(Math.min(m, w.L / 2), Math.min(w.L - Math.min(m, w.L / 2), t));
  const n = fora ? -(w.espessura + 100 + dim.p / 2) : dim.p / 2;
  return { divisao: d.id, parede: w.id, distancia: r0(tt - m), pos: pontoNaParede(w, tt, n, z), rotacao: angulo(w) };
}

const cruza = (a0, a1, b0, b1, folga = 0) => a0 < b1 + folga && a1 > b0 - folga;

class Colocador {
  constructor(doc, ext) { this.doc = doc; this.ext = ext; this.ocup = []; this.fora = []; }
  ocupar(e, z) {
    if (!e.parede) return;
    const d = divisaoDe(this.doc, e.divisao), w = d && paredes(d).find((x) => x.id === e.parede);
    if (w) this.ocup.push({ parede: e.parede, t0: e.distancia, t1: e.distancia + e.dim.l, z0: e.pos.z - e.dim.a / 2, z1: e.pos.z + e.dim.a / 2 });
  }
  /** Melhor sítio numa parede da divisão. `pref(w, t, extra)` dá pontos a mais (menor = melhor). */
  parede(d, dim, z, { pref = () => 0, evitarCama = false, folga = 50 } = {}) {
    const z0 = z - dim.a / 2, z1 = z + dim.a / 2;
    let melhor = null;
    for (const x of this.ext.get(d.id) || []) {
      const w = x.parede;
      if (w.L < dim.l + 100) continue;
      const mov = moveisNaParede(this.doc, d, w);
      for (let t = dim.l / 2 + 50; t <= w.L - dim.l / 2 - 50 + 1; t += 50) {
        const a = t - dim.l / 2, b = t + dim.l / 2;
        let p = 0;
        for (const ab of w.aberturas) {
          const pe = ab.tipo === 'janela' ? +ab.peitoril || 0 : 0, al = +ab.altura || (ab.tipo === 'janela' ? 1200 : 2050);
          if (cruza(a, b, +ab.x || 0, (+ab.x || 0) + (+ab.largura || 0), folga) && cruza(z0, z1, pe, pe + al)) p += 1000;
        }
        for (const m of mov) {
          if (!cruza(a, b, m.t0, m.t1) || m.n0 > dim.p + 150) continue;
          if (cruza(z0, z1, m.z0, m.z1)) p += 500;
          else if (evitarCama && m.tipo === 'cama') p += 60;
        }
        for (const o of this.ocup) if (o.parede === w.id && cruza(a, b, o.t0, o.t1, 50) && cruza(z0, z1, o.z0, o.z1)) p += 800;
        p += pref(w, t, x);
        if (!melhor || p < melhor.p - 1e-6) melhor = { p, w, t };
      }
    }
    if (!melhor) { // nenhuma parede tem comprimento para ele: fica centrado na maior
      const w = paredes(d).sort((a, b) => b.L - a.L)[0];
      return { ...encostar(d, w, w.L / 2, dim, z), conflito: true };
    }
    return { ...encostar(d, melhor.w, melhor.t, dim, z), conflito: melhor.p >= 500 };
  }
  /** Sítio no exterior o mais perto possível de `ref` (posição na divisão `d`). Procura no mesmo piso. */
  exterior(d, ref, dim, z) {
    const c = canto(d), g = { x: c.x + ref.x, y: c.y + ref.y };
    let melhor = null;
    for (const o of this.doc.divisoes) {
      if (o.exterior || !valida(o) || (o.piso || '') !== (d.piso || '')) continue;
      const co = canto(o);
      for (const x of this.ext.get(o.id) || []) {
        const w = x.parede;
        for (let t = dim.l / 2 + 50; t <= w.L - dim.l / 2 - 50 + 1; t += 100) {
          if (!noTroco(x.trocos, t - dim.l / 2 + 50) || !noTroco(x.trocos, t + dim.l / 2 - 50)) continue;
          const e = encostar(o, w, t, dim, z, true), G = { x: co.x + e.pos.x, y: co.y + e.pos.y };
          let p = Math.abs(G.x - g.x) + Math.abs(G.y - g.y) + (o.id === d.id ? 0 : 300);
          for (const ab of w.aberturas) {
            const pe = ab.tipo === 'janela' ? +ab.peitoril || 0 : 0;
            const al = +ab.altura || (ab.tipo === 'janela' ? 1200 : 2050);
            if (cruza(t - dim.l / 2, t + dim.l / 2, +ab.x || 0, (+ab.x || 0) + (+ab.largura || 0), 50) && cruza(z - dim.a / 2, z + dim.a / 2, pe, pe + al)) p += 20000;
          }
          for (const f of this.fora) if (f.piso === (o.piso || '') && Math.hypot(f.x - G.x, f.y - G.y) < (f.l + dim.l) / 2 + 150) p += 40000;
          if (!melhor || p < melhor.p - 1e-6) melhor = { p, e, G, piso: o.piso || '' };
        }
      }
    }
    if (!melhor) return null;
    this.fora.push({ ...melhor.G, l: dim.l, piso: melhor.piso });
    return { ...melhor.e, conflito: melhor.p >= 20000 };
  }
}

const NO_TETO = new Set(['boca_vmc', 'vmc']);
export const FORA = new Set(['split_exterior', 'bomba_calor']);
/** Tipos que andam presos à parede quando o utilizador os arrasta. */
export const NA_PAREDE = (t) => !NO_TETO.has(t) && !FORA.has(t) && t !== 'piso_radiante' && t !== 'desumidificador';

/** Aplica uma posição escolhida à mão. Devolve null se já não fizer sentido (parede ou divisão desapareceu). */
function posicaoManual(doc, eq, sel) {
  const d = divisaoDe(doc, sel.divisao);
  if (!d || !valida(d)) return null;
  if (NA_PAREDE(eq.tipo)) {
    const w = paredes(d).find((x) => x.id === sel.parede);
    if (!w) return null;
    return { ...encostar(d, w, (+sel.distancia || 0) + eq.dim.l / 2, eq.dim, sel.pos?.z ?? eq.pos.z), movido: true };
  }
  if (!Number.isFinite(sel.pos?.x) || !Number.isFinite(sel.pos?.y)) return null;
  if (!FORA.has(eq.tipo) && !dentro(d.contorno, sel.pos.x, sel.pos.y)) return null;
  return { divisao: d.id, parede: FORA.has(eq.tipo) ? sel.parede ?? null : null, distancia: null, pos: { x: r0(sel.pos.x), y: r0(sel.pos.y), z: r0(sel.pos.z ?? eq.pos.z) }, rotacao: sel.rotacao ?? eq.rotacao ?? 0, movido: true };
}

// ------------------------------------------------------------------ recálculo

const CAMPOS_EQ = new Set(['id', 'tipo', 'nome', 'divisao', 'parede', 'distancia', 'pos', 'rotacao', 'posPlanta', 'dim', 'potenciaTermica', 'potenciaEletrica', 'liga', 'movido', 'modelo', 'elementos', 'circuitos', 'tuboPiso', 'areaUtil', 'saidas', 'caudal', 'litrosDia', 'funcao', 'serve']);
const CAMPOS_TB = new Set(['id', 'tipo', 'de', 'para', 'diametro', 'comprimento', 'percurso', 'piso', 'nota', 'bomba', 'divisao']);
const desconhecidos = (velho, conhecidos) => Object.fromEntries(Object.entries(velho || {}).filter(([k]) => !conhecidos.has(k)));

/** @returns {{avisos:[{nivel,divisao,texto}], detalhes:Map}} */
export function recalcular(doc, versaoApp = '', agora = new Date()) {
  const antes = (doc.clima?.equipamentos || []).filter((e) => e.movido).map((e) => e.id);
  const r = calcular(doc, agora);
  // Um equipamento mudado à mão que deixou de existir ainda reservou lugar nesta passagem: repete sem ele.
  const agoraIds = new Set(doc.clima.equipamentos.map((e) => e.id));
  if (!antes.some((id) => !agoraIds.has(id))) return r;
  const s = calcular(doc, agora);
  return { ...s, avisos: [...new Map([...r.avisos.filter((a) => /escolhida à mão/.test(a.texto)), ...s.avisos].map((a) => [a.divisao + a.texto, a])).values()] };
}

function calcular(doc, agora) {
  const clima = (doc.clima ??= {});
  const velhosEq = new Map((clima.equipamentos || []).map((e) => [e.id, e])), velhosTb = new Map((clima.tubagens || []).map((t) => [t.id, t]));
  const par = parametros(doc), avisos = [], detalhes = new Map();
  const aviso = (nivel, divisao, texto) => avisos.push({ nivel, divisao, texto });
  clima.versao ??= VERSAO_CLIMA;
  clima.origem = { ...(clima.origem || {}), app: APP };
  clima.parametros = { ...clone(PARAMETROS), ...(clima.parametros || {}) };

  const divs = (doc.divisoes || []).filter((d) => !d.exterior && valida(d));
  for (const d of doc.divisoes || []) if (!d.exterior && !valida(d)) aviso('aviso', d.id, 'A divisão não tem contorno válido; ficou de fora do cálculo.');

  // --- configuração e cargas por divisão
  const cfgs = new Map(), ext = new Map(), curvaTotal = Array(24).fill(0);
  let totalAq = 0, somaArr = 0;
  const entradas = [];
  for (const d of divs) {
    const e = { ...entradaNova(d), ...(entradaDiv(doc, d.id) || {}) }, cfg = efetiva(doc, d, e, par);
    ext.set(d.id, exteriores(doc, d, cfg.paredesExteriores));
    const q = carga(doc, d, cfg, par), aq = q.aquecimento, ar = q.arrefecimento;
    detalhes.set(d.id, { cfg, ...q, exteriores: ext.get(d.id) });
    const nova = { area: r2(q.area), volume: r2(q.volume), aquecimento: aq, arrefecimento: ar, metodo: 'simplificado (EN 12831 / soma horária)' };
    const a = e.carga;
    const igual = a && Object.keys(nova).every((k) => a[k] === nova[k]);
    e.carga = igual ? a : { ...nova, calculado: agora.toISOString() };
    entradas.push(e); cfgs.set(d.id, cfg);
    if (cfg.climatizar) { totalAq += aq; somaArr += ar; (q.curva || []).forEach((v, h) => (curvaTotal[h] += v)); }
    if (cfg.climatizar && !ext.get(d.id).some((x) => x.fracao)) aviso('info', d.id, 'Sem paredes exteriores: confirma na divisão se está certo.');
    for (const x of ext.get(d.id)) for (const a of x.parede.aberturas) if (a.tipo === 'janela' && !noTroco(x.trocos, (+a.x || 0) + (+a.largura || 0) / 2)) aviso('aviso', d.id, `Há uma janela na parede ${x.parede.i + 1}, que parece interior, e não entrou nas contas. Se der para a rua, marca essa parede como exterior.`);
    if (peDireito(d) < 2000 || peDireito(d) > 5000) aviso('aviso', d.id, `Pé-direito de ${peDireito(d)} mm: confirma na Planta.`);
  }
  clima.divisoes = entradas;

  // --- equipamentos
  const eqs = [], tubos = [], pontos = [], col = new Colocador(doc, ext);
  const movidos = [...velhosEq.values()].filter((e) => e.movido);
  const id = (d, s) => `clm-climatizacao-${d ? slug(d.id) + '-' : ''}${s}`;
  /** Junta o equipamento; a posição escolhida pelo utilizador ganha à automática. */
  const por = (eq, auto) => {
    const v = velhosEq.get(eq.id);
    let pos = null;
    if (v?.movido) {
      pos = posicaoManual(doc, { ...eq, pos: v.pos || { z: 0 } }, v);
      if (!pos) aviso('aviso', eq.divisao, `${eq.nome}: a posição escolhida à mão já não existe na planta; voltei à automática.`);
    }
    if (!pos) {
      pos = auto();
      if (!pos) return null;
      if (pos.conflito) aviso('aviso', pos.divisao, `${eq.nome}: não há parede livre com espaço; confirma a posição.`);
      delete pos.conflito;
    }
    const e = { ...desconhecidos(v, CAMPOS_EQ), ...eq, ...pos, movido: !!pos.movido };
    const a = absolutoPlano(doc, e.divisao, e.pos);
    e.posPlanta = a;
    eqs.push(e); col.ocupar(e);
    if (v?.movido && FORA.has(e.tipo)) { const c = canto(divisaoDe(doc, e.divisao)); col.fora.push({ x: c.x + e.pos.x, y: c.y + e.pos.y, l: e.dim.l, piso: divisaoDe(doc, e.divisao).piso || '' }); }
    return e;
  };
  const nomeD = (d) => d.nome || d.id;
  const cIni = (d) => { const c = centro(d); return { divisao: d.id, parede: null, distancia: null, rotacao: 0, pos: { x: r0(c.x), y: r0(c.y), z: 0 } }; };

  /** Tubo entre duas posições (percurso em L; entre pisos só o comprimento). */
  const tubo = (tid, tipo, a, b, extra = {}) => {
    const A = absoluto(doc, a.divisao, a.pos), B = absoluto(doc, b.divisao, b.pos), mesmo = A.piso === B.piso;
    const comp = (Math.abs(A.x - B.x) + Math.abs(A.y - B.y) + Math.abs(A.z - B.z)) / 1000 + 0.5;
    const ga = absolutoPlano(doc, a.divisao, a.pos, 1), gb = absolutoPlano(doc, b.divisao, b.pos, 1);
    const percurso = mesmo ? limpar([[ga.x, ga.y], a.parede && eVertical(doc, a) ? [gb.x, ga.y] : [ga.x, gb.y], [gb.x, gb.y]]) : null;
    const t = { ...desconhecidos(velhosTb.get(tid), CAMPOS_TB), id: tid, tipo, de: a.id, para: b.id, diametro: null, comprimento: r1(comp), percurso, piso: A.piso, nota: '', ...extra };
    tubos.push(t);
    return t;
  };
  const eletrico = (eq, p) => {
    const pid = eq.id.replace(/^clm-climatizacao-/, 'pt-climatizacao-');
    pontos.push({
      id: pid, tipo: 'clima', nome: `${NOMES_TIPO[eq.tipo]} (${nomeD(divisaoDe(doc, eq.divisao))})`, quantidade: 1, divisao: eq.divisao, parede: eq.parede ?? null, movel: null,
      pos: { ...eq.pos }, tensao: 230, sugestaoCircuito: 'clima', dedicado: false, equipamento: eq.tipo, equipamentoId: eq.id, posPlanta: eq.posPlanta, ...p,
      correnteMax: r1((p.potencia || eq.potenciaEletrica) / 230), potencia: p.potencia || eq.potenciaEletrica, origem: { app: APP, equipamento: eq.id },
    });
  };

  // splits, emissores e ventilação por divisão. As posições escolhidas à mão reservam lugar primeiro.
  for (const m of movidos) if (m.parede && m.dim && m.pos && NA_PAREDE(m.tipo)) col.ocupar(m);
  const reserva = col.ocup; col.ocup = [...reserva];

  const agua = []; // emissores a água: {eq, d, q}
  for (const d of divs) {
    const cfg = cfgs.get(d.id), q = detalhes.get(d.id);
    if (cfg.climatizar) {
      const s = cfg.sistema, frio = q.arrefecimento;
      const usaSplit = ['split', 'split_piso', 'split_radiador'].includes(s);
      const calorNoSplit = s === 'split' ? q.aquecimento : 0;
      if (usaSplit && (frio > 0 || calorNoSplit > 0)) {
        let n = 1, cat;
        for (; n <= 6; n++) { cat = SPLITS.find((c) => c.frio * n >= frio && c.calor * FATOR_FRIO_EXTERIOR * n >= calorNoSplit); if (cat) break; }
        if (!cat) { cat = SPLITS.at(-1); n = 6; aviso('erro', d.id, 'Carga demasiado grande para splits murais: pede um projeto a um técnico.'); }
        if (n > 1) aviso('info', d.id, `A carga pede ${n} splits de ${String(cat.kw).replace('.', ',')} kW.`);
        for (let k = 1; k <= n; k++) porSplit(d, cat, k, cfg);
      } else if (usaSplit) aviso('info', d.id, 'Sem temperatura de verão definida, o split desta divisão não foi incluído.');
      if (['radiador_agua', 'split_radiador'].includes(s) && q.aquecimento > 0) {
        const porEl = ELEMENTO_W[par.tempAgua] || ELEMENTO_W.baixa, total = Math.max(3, Math.ceil(q.aquecimento / porEl)), n = Math.ceil(total / MAX_ELEMENTOS);
        for (let k = 1; k <= n; k++) {
          const el = Math.max(3, Math.ceil(total / n)), dim = { l: el * 80, p: 100, a: 680 };
          const e = por({ id: id(d, 'rad' + k), tipo: 'radiador', nome: `Radiador ${el} elementos`, dim, potenciaTermica: { arrefecimento: 0, aquecimento: el * porEl }, potenciaEletrica: 0, elementos: el },
            () => col.parede(d, dim, 500, { pref: prefJanela }));
          agua.push({ eq: e, d, q: q.aquecimento / n });
        }
        if (n > 2) aviso('aviso', d.id, `${n} radiadores: com água a baixa temperatura o piso radiante pode servir melhor.`);
      }
      if (['piso_radiante', 'split_piso'].includes(s) && q.aquecimento > 0) {
        const fixos = (doc.moveis || []).filter((m) => m.divisao === d.id && ['armario', 'roupeiro', 'eletrodomestico'].includes(m.tipo) && !(m.pos?.z > 50) && m.dim).reduce((t, m) => t + (m.dim.l * m.dim.p) / 1e6, 0);
        const util = r1(Math.max(0, q.area * 0.9 - fixos)), W = r0(util * Math.min(100, +par.pisoRadianteWm2 || 70));
        const mt = r0(util * 6.7), circ = Math.max(1, Math.ceil(mt / 90));
        const e = por({ id: id(d, 'piso'), tipo: 'piso_radiante', nome: 'Piso radiante', dim: { l: r0(Math.sqrt(util) * 1000), p: r0(Math.sqrt(util) * 1000), a: 50 }, potenciaTermica: { arrefecimento: 0, aquecimento: W }, potenciaEletrica: 0, circuitos: circ, tuboPiso: mt, areaUtil: util }, () => cIni(d));
        agua.push({ eq: e, d, q: Math.min(W, q.aquecimento), piso: true, circ });
        if (W < q.aquecimento) aviso('aviso', d.id, `O piso radiante dá ${W} W e a divisão precisa de ${q.aquecimento} W: falta reforço ou mais isolamento.`);
      }
      if (s === 'radiador_eletrico' && q.aquecimento > 0) {
        const wc = cfg.uso === 'wc' && q.aquecimento <= 1000, max = wc ? 1000 : 2000, n = Math.ceil(q.aquecimento / max), P = ELETRICOS.find((x) => x >= q.aquecimento / n);
        for (let k = 1; k <= n; k++) {
          const dim = wc ? { l: 500, p: 100, a: 1200 } : { l: 400 + P * 0.3, p: 100, a: 550 };
          const e = por({ id: id(d, (wc ? 'toa' : 're') + k), tipo: wc ? 'toalheiro' : 'radiador_eletrico', nome: `${wc ? 'Toalheiro' : 'Radiador elétrico'} ${P} W`, dim, potenciaTermica: { arrefecimento: 0, aquecimento: P }, potenciaEletrica: P }, () => col.parede(d, dim, wc ? 1200 : 450, { pref: wc ? undefined : prefJanela }));
          eletrico(e, { dedicado: P >= 1500, nota: wc ? 'Casa de banho: respeitar os volumes de segurança da banheira e do duche.' : '' });
        }
      }
      if (s !== 'nenhum' && frio > 0 && !usaSplit) aviso('info', d.id, `Este sistema não arrefece (carga de verão ${frio} W).`);
    }
    if (cfg.ventilacao === 'extrator') {
      const caudal = cfg.uso === 'cozinha' ? 250 : Math.max(95, r0((q.volume * 6) / 5) * 5), D = conduta(caudal), dim = { l: 160, p: 80, a: 160 };
      const e = por({ id: id(d, 'extrator'), tipo: 'extrator', nome: `Extrator ${caudal} m³/h`, dim, potenciaTermica: { arrefecimento: 0, aquecimento: 0 }, potenciaEletrica: caudal > 150 ? 70 : 25, caudal }, () => col.parede(d, dim, Math.min(2300, peDireito(d) - 200), { pref: prefFora }));
      eletrico(e, { sugestaoCircuito: 'iluminacao', nota: 'Pode ligar com a luz ou com um sensor de humidade.' });
      const sai = saida(d, e, 160);
      if (sai) tubo(e.id.replace('clm-', 'tb-') + '-conduta', 'conduta', e, sai, { diametro: D, para: 'exterior' });
      else aviso('aviso', d.id, 'O extrator não tem parede exterior perto: a conduta tem de sair pela cobertura.');
    }
    if (cfg.desumidificar) {
      const L = q.volume <= 50 ? 12 : q.volume <= 100 ? 20 : 30, dim = { l: 350, p: 250, a: 550 };
      const e = por({ id: id(d, 'desum'), tipo: 'desumidificador', nome: `Desumidificador ${L} L/dia`, dim, potenciaTermica: { arrefecimento: 0, aquecimento: 0 }, potenciaEletrica: L === 12 ? 250 : L === 20 ? 400 : 600, litrosDia: L }, () => { const p = col.parede(d, dim, 275); return { ...p, parede: null, distancia: null }; });
      eletrico(e, { tipo: 'tomada', sugestaoCircuito: 'tomadas', pos: { ...e.pos, z: 300 } });
    }
  }

  function prefJanela(w, t) {
    const j = w.aberturas.filter((a) => a.tipo === 'janela').map((a) => Math.abs((+a.x || 0) + (+a.largura || 0) / 2 - t));
    return j.length ? -40 + Math.min(...j) / 50 : Math.abs(t - w.L / 2) / 200;
  }
  function prefFora(w, t, x) { return noTroco(x.trocos, t) ? Math.abs(t - w.L / 2) / 200 : 100; }
  function saida(d, e, l) {
    const f = new Colocador(doc, ext), s = f.exterior(d, e.pos, { l, p: 0, a: 160 }, e.pos.z);
    return s && { ...s, id: 'exterior' };
  }

  function porSplit(d, cat, k, cfg) {
    const z = Math.max(1900, Math.min(2250, peDireito(d) - 100 - cat.dim.a / 2));
    const base = { potenciaTermica: { arrefecimento: cat.frio, aquecimento: cat.calor }, modelo: { kw: cat.kw, btu: cat.btu, liquido: cat.liquido, gas: cat.gas } };
    const i = por({ id: id(d, `ac${k}-int`), tipo: 'split_interior', nome: `AC ${String(cat.kw).replace('.', ',')} kW (interior)`, dim: cat.dim, ...base, potenciaEletrica: 0, liga: [] },
      () => col.parede(d, cat.dim, z, { evitarCama: true, pref: prefFora }));
    const dim = { l: 850, p: 320, a: 600 };
    const o = por({ id: id(d, `ac${k}-ext`), tipo: 'split_exterior', nome: `AC ${String(cat.kw).replace('.', ',')} kW (exterior)`, dim, ...base, potenciaEletrica: cat.eletrica, liga: [i.id] },
      () => col.exterior(d, i.pos, dim, 400));
    if (!o) { aviso('erro', d.id, 'Não encontrei parede exterior neste piso para a unidade exterior do AC. Marca as paredes exteriores da divisão.'); return; }
    i.liga = [o.id];
    const t = (s) => `tb-climatizacao-${slug(d.id)}-ac${k}-${s}`;
    const f = tubo(t('frig'), 'frigorifica', i, o, { diametro: `${cat.liquido} + ${cat.gas}`, divisao: d.id });
    if (f.comprimento < 3) { f.comprimento = 3; f.nota = 'Mínimo habitual de 3 m; confirmar no manual.'; }
    if (f.comprimento > 15) aviso('aviso', d.id, `Tubagem do AC com ${f.comprimento} m: confirma o máximo e a carga de gás no manual.`);
    tubo(t('cabo'), 'cabo_interligacao', i, o, { diametro: cat.kw > 5 ? '4G2,5' : '4G1,5', comprimento: f.comprimento, divisao: d.id });
    const w = ext.get(i.divisao)?.find((x) => x.parede.id === i.parede);
    const gravidade = w && noTroco(w.trocos, i.distancia + i.dim.l / 2);
    const bomba = cfg.bombaCondensados ?? !gravidade;
    tubo(t('cond'), 'condensados', i, o, { diametro: bomba ? 10 : 20, para: bomba ? 'bomba de condensados' : 'exterior', bomba, divisao: d.id, nota: bomba ? 'Com bomba de condensados.' : 'Por gravidade, com queda mínima de 2 %.' });
    if (!gravidade && cfg.bombaCondensados === false) aviso('aviso', d.id, 'Os condensados sem bomba precisam de queda contínua até ao esgoto: a unidade não está numa parede exterior.');
    eletrico(o, { dedicado: true, nota: 'Alimentação pela unidade exterior; corte local acessível.' });
  }

  // água: coletores por piso e gerador
  if (agua.length) {
    const cols = [];
    const porPiso = new Map();
    for (const a of agua) { const k = a.d.piso || ''; if (!porPiso.has(k)) porPiso.set(k, []); porPiso.get(k).push(a); }
    const dT = par.tempAgua === 'alta' ? 10 : 5;
    for (const [piso, lista] of porPiso) {
      const cand = divs.filter((d) => (d.piso || '') === piso), pedido = divisaoDe(doc, (par.coletorDivisao || {})[piso]);
      const pref = (d) => ['circulacao', 'arrumos', 'garagem', 'wc'].indexOf(cfgs.get(d.id).uso);
      const d = pedido && cand.includes(pedido) ? pedido : [...cand].sort((a, b) => (pref(a) < 0 ? 9 : pref(a)) - (pref(b) < 0 ? 9 : pref(b)))[0];
      const saidas = lista.reduce((s, a) => s + (a.circ || 1), 0), dim = { l: Math.min(1200, 300 + saidas * 55), p: 120, a: 500 };
      const temPiso = lista.some((a) => a.piso);
      if (saidas > 12) aviso('aviso', d.id, `Coletor com ${saidas} saídas: divide em dois.`);
      const c = por({ id: id(null, 'coletor-' + slug(piso || 'casa')), tipo: 'coletor', nome: `Coletor ${saidas} saídas`, dim, potenciaTermica: { arrefecimento: 0, aquecimento: r0(lista.reduce((s, a) => s + a.q, 0)) }, potenciaEletrica: temPiso ? 60 : 0, saidas }, () => col.parede(d, dim, 500));
      if (temPiso) eletrico(c, { nota: 'Atuadores e bomba do grupo de mistura.' });
      for (const a of lista) {
        const D = a.piso ? 16 : tuboAgua(a.q, dT), b = a.eq.id.replace('clm-', 'tb-');
        for (const [s, tipo] of [['ida', 'agua_ida'], ['ret', 'agua_retorno']]) {
          const ligacao = tubo(`${b}-${s}`, tipo, c, a.eq, { diametro: D, divisao: a.d.id });
          if (a.circ > 1) { ligacao.comprimento = r1(ligacao.comprimento * a.circ); ligacao.nota = `${a.circ} circuitos`; }
        }
        if (a.piso) tubos.push({ ...desconhecidos(velhosTb.get(b + '-serpentina'), CAMPOS_TB), id: b + '-serpentina', tipo: 'piso_radiante', de: c.id, para: a.eq.id, diametro: 16, comprimento: a.eq.tuboPiso, percurso: null, piso, nota: `${a.circ} circuito(s), passo 150 mm`, divisao: a.d.id });
      }
      cols.push(c);
    }
    const Q = agua.reduce((s, a) => s + a.q, 0), caldeira = par.fonteAgua === 'caldeira';
    const cat = (caldeira ? CALDEIRAS : BOMBAS).find((x) => x.kw * 1000 >= Q) || (caldeira ? CALDEIRAS : BOMBAS).at(-1);
    if (cat.kw * 1000 < Q) aviso('erro', null, `O aquecimento a água pede ${r1(Q / 1000)} kW, mais do que o maior gerador do catálogo (${cat.kw} kW): pede um projeto.`);
    if (!caldeira && par.tempAgua === 'alta') aviso('aviso', null, 'Bomba de calor com água a alta temperatura gasta bastante mais. Prefere baixa temperatura, com radiadores maiores ou piso radiante.');
    if (caldeira && agua.some((a) => a.piso)) aviso('info', null, 'Caldeira com piso radiante: precisa de grupo de mistura para baixar a temperatura da água.');
    const prefG = (d) => ['garagem', 'arrumos', 'cozinha', 'circulacao'].indexOf(cfgs.get(d.id).uso);
    const dg = divs.find((d) => d.id === par.geradorDivisao) || [...divs].sort((a, b) => infoPiso(doc, a.piso).ordem - infoPiso(doc, b.piso).ordem || (prefG(a) < 0 ? 9 : prefG(a)) - (prefG(b) < 0 ? 9 : prefG(b)))[0];
    const dim = caldeira ? { l: 440, p: 340, a: 740 } : { l: 1100, p: 450, a: 1000 };
    const g = por({ id: id(null, 'gerador'), tipo: caldeira ? 'caldeira' : 'bomba_calor', nome: `${caldeira ? 'Caldeira' : 'Bomba de calor'} ${cat.kw} kW`, dim, potenciaTermica: { arrefecimento: 0, aquecimento: cat.kw * 1000 }, potenciaEletrica: caldeira ? 150 : cat.eletrica, liga: cols.map((c) => c.id) },
      () => (caldeira ? col.parede(dg, dim, 1500, { pref: prefFora }) : col.exterior(dg, centro(dg), dim, 600)));
    if (g) {
      eletrico(g, { dedicado: !caldeira, nota: caldeira ? '' : 'Inclui a resistência de apoio. Confirmar monofásico ou trifásico.' });
      for (const c of cols) for (const [s, tipo] of [['ida', 'agua_ida'], ['ret', 'agua_retorno']]) tubo(`tb-climatizacao-gerador-${slug(c.id.replace('clm-climatizacao-', ''))}-${s}`, tipo, g, c, { diametro: tuboAgua(c.potenciaTermica.aquecimento, dT) });
    } else aviso('erro', dg.id, 'Não encontrei parede exterior para a bomba de calor.');
  }

  // VMC
  const vm = divs.filter((d) => cfgs.get(d.id).ventilacao === 'vmc');
  if (vm.length) {
    const humida = (d) => ['wc', 'cozinha', 'arrumos'].includes(cfgs.get(d.id).uso);
    const cx = (d) => (cfgs.get(d.id).uso === 'cozinha' ? 90 : 45), ad = (d) => Math.max(30, 30 * (cfgs.get(d.id).ocupantes || 1));
    const hum = vm.filter(humida), sec = vm.filter((d) => !humida(d)), total = Math.max(hum.reduce((s, d) => s + cx(d), 0), 0);
    if (!hum.length) aviso('erro', null, 'A VMC precisa de pelo menos uma divisão húmida (casa de banho, cozinha ou lavandaria) para extrair o ar.');
    else {
      const pr = (d) => ['arrumos', 'garagem', 'circulacao', 'wc'].indexOf(cfgs.get(d.id).uso);
      const dv = divs.find((d) => d.id === par.vmcDivisao) || [...divs].sort((a, b) => (pr(a) < 0 ? 9 : pr(a)) - (pr(b) < 0 ? 9 : pr(b)))[0], dim = { l: 400, p: 400, a: 250 };
      const c = por({ id: id(null, 'vmc'), tipo: 'vmc', nome: `VMC ${total} m³/h`, dim, potenciaTermica: { arrefecimento: 0, aquecimento: 0 }, potenciaEletrica: 60, caudal: total, liga: [] }, () => { const p = cIni(dv); p.pos.z = peDireito(dv) - 150; return p; });
      eletrico(c, { nota: 'Ligada em permanência.' });
      for (const d of vm) {
        const h = humida(d), caudal = h ? cx(d) : ad(d), bd = { l: 160, p: 160, a: 60 };
        const b = por({ id: id(d, 'boca'), tipo: 'boca_vmc', nome: h ? `Boca de extração ${caudal} m³/h` : `Entrada de ar ${caudal} m³/h`, dim: bd, potenciaTermica: { arrefecimento: 0, aquecimento: 0 }, potenciaEletrica: 0, caudal, funcao: h ? 'extracao' : 'admissao' },
          () => { if (h) { const p = cIni(d); p.pos = { x: p.pos.x + 300, y: p.pos.y, z: peDireito(d) - 30 }; if (!dentro(d.contorno, p.pos.x, p.pos.y)) p.pos.x -= 300; return p; } const p = col.parede(d, bd, Math.min(2200, peDireito(d) - 150), { pref: prefFora }); return { ...p, parede: null, distancia: null }; });
        if (h) { c.liga.push(b.id); tubo(b.id.replace('clm-', 'tb-') + '-conduta', 'conduta', b, c, { diametro: conduta(caudal), divisao: d.id }); }
      }
      const sai = saida(dv, c, 200);
      if (sai) tubo('tb-climatizacao-vmc-saida', 'conduta', c, sai, { diametro: conduta(total), para: 'exterior', nota: 'Saída para o exterior.' });
      const adm = sec.reduce((s, d) => s + ad(d), 0);
      if (adm < total) aviso('aviso', null, `A VMC extrai ${total} m³/h e só há ${adm} m³/h de entradas de ar: põe VMC também nos quartos e na sala.`);
    }
  }

  clima.equipamentos = eqs; clima.tubagens = tubos;
  clima.totais = { ...(clima.totais || {}), aquecimento: r0(totalAq), arrefecimento: r0(Math.max(...curvaTotal, 0)), potenciaEletrica: r0(pontos.reduce((s, p) => s + p.potencia, 0)) };
  porPontos(doc, pontos, aviso);
  return { avisos, detalhes, somaArrefecimento: r0(somaArr) };
}

function limpar(p) { return p.filter((a, i) => !i || a[0] !== p[i - 1][0] || a[1] !== p[i - 1][1]); }
function eVertical(doc, e) { const w = paredes(divisaoDe(doc, e.divisao)).find((x) => x.id === e.parede); return !!w && Math.abs(w.u.y) > Math.abs(w.u.x); }
/** posPlanta do formato: canto + pos, em metros (escala 1000) ou mm (escala 1). */
export function absolutoPlano(doc, divId, pos, escala = 1000) {
  const d = divisaoDe(doc, divId), c = canto(d);
  return { x: (c.x + pos.x) / escala, y: (c.y + pos.y) / escala, z: (pos.z || 0) / escala, piso: d?.piso || '' };
}

/** Substitui os meus pontos elétricos, mantendo `circuito` e tudo o que as outras apps lá puseram. */
function porPontos(doc, novos, aviso) {
  const el = doc.eletrico && typeof doc.eletrico === 'object' ? doc.eletrico : (doc.eletrico = {});
  if (!Array.isArray(el.quadros)) el.quadros = [];
  if (!Array.isArray(el.circuitos)) el.circuitos = [];
  if (!Array.isArray(el.pontos)) el.pontos = [];
  const porId = new Map(novos.map((p) => [p.id, p])), feitos = new Set(), r = [];
  for (const v of el.pontos) {
    const n = porId.get(v.id);
    if (!eMeu(v)) { r.push(v); if (n) { feitos.add(v.id); aviso('aviso', n.divisao, `O id "${v.id}" já é de outra app; o ponto elétrico não foi gravado.`); } continue; }
    if (!n) continue; // meu e já não faz falta
    feitos.add(v.id);
    r.push({ ...v, ...n, circuito: v.circuito ?? null, origem: { ...v.origem, ...n.origem } });
  }
  for (const n of novos) if (!feitos.has(n.id)) r.push({ ...n, circuito: null });
  el.pontos = r;
}
