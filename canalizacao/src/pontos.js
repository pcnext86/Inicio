// agua.pontos derivados do projeto (CASA-FORMATO §3.4). As posições são refeitas a partir das divisões e dos móveis atuais.
import { APARELHOS, EQUIPAMENTOS, AQUECEDORES, REDES, temRede } from './catalogo.js';
import { divisaoDe, movelDe, naParede, doMovel, posPlanta } from './geometria.js';
import { calcular } from './rede.js';

const SUFIXO = { af: 'af', aq: 'aq', esgoto: 'esgoto' };
const DESVIO = { af: 75, aq: -75, esgoto: 0 }; // água quente à esquerda, fria à direita

/** Divisão, posição (e local no móvel) de uma ligação de um aparelho; null se a divisão ou o móvel já não existem. */
export function posicaoLigacao(doc, ap, rede) {
  const z = ap.alturas?.[rede] ?? APARELHOS[ap.tipo][rede].z;
  if (ap.movel) {
    const m = movelDe(doc, ap.movel);
    if (!m?.pos || !divisaoDe(doc, m.divisao)) return null;
    const local = { x: Math.round((ap.local?.x ?? m.dim.l / 2) + DESVIO[rede]), y: Math.round(ap.local?.y ?? 0), z: z - (m.pos.z || 0) };
    return { divisao: m.divisao, parede: m.parede ?? null, movel: m.id, local, pos: doMovel(m, local) };
  }
  const d = divisaoDe(doc, ap.divisao);
  // Visto de dentro da divisão, as paredes correm no sentido horário: a direita é o sentido em que a distância cresce.
  const pos = d && naParede(d, ap.parede, (ap.distancia || 0) + DESVIO[rede], z);
  return pos ? { divisao: d.id, parede: ap.parede, movel: null, local: null, pos } : null;
}

export function derivarPontos(doc, proj) {
  if (!proj.aparelhos.length && !proj.equipamentos.length) return [];
  const c = calcular(doc, proj);
  const r = [];
  const origem = { app: 'canalizacao' };
  const add = (o) => r.push({ ...o, posPlanta: posPlanta(doc, o.divisao, o.pos), origem });
  for (const ap of proj.aparelhos) {
    for (const rede of ['af', 'aq', 'esgoto']) {
      if (!APARELHOS[ap.tipo] || !temRede(ap, rede)) continue;
      const p = posicaoLigacao(doc, ap, rede);
      if (!p) continue;
      add({ id: `ag-canalizacao-${ap.id}-${SUFIXO[rede]}`, tipo: REDES[rede].tipo, nome: ap.nome, aparelho: ap.tipo, ...p, diametro: c.diametros[`${ap.id}:${rede}`] });
    }
  }
  for (const e of proj.equipamentos) {
    if (!EQUIPAMENTOS[e.tipo] || !divisaoDe(doc, e.divisao)) continue;
    const b = { nome: e.nome, funcao: e.tipo, divisao: e.divisao, parede: null, movel: null, local: null, pos: e.pos };
    const id = 'ag-canalizacao-' + (e.tipo === 'tubo_queda' ? 'tq-' : '') + e.id;
    if (e.tipo === 'entrada') add({ id, tipo: 'agua_fria', ...b, diametro: c.diametros[`${e.id}:af`] ?? null });
    else if (e.tipo === 'aquecedor') {
      add({ id, tipo: 'agua_quente', ...b, aquecedor: e.aquecedor, diametro: c.diametros[`${e.id}:aq`] ?? null });
      if (AQUECEDORES[e.aquecedor]?.gas) add({ id: id + '-gas', tipo: 'gas', ...b, aquecedor: e.aquecedor, diametro: null, nota: 'Diâmetro e instalação de gás a definir por instalador credenciado.' });
    } else if (e.tipo === 'coletor') add({ id, tipo: 'agua_fria', ...b, diametro: c.diametros[`${e.id}:af`] ?? null });
    else add({ id, tipo: 'esgoto', ...b, diametro: c.diametros[`${e.id}:esgoto`] ?? null });
  }
  return r;
}
