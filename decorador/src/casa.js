// casa.json (formato comum da casa, versão 1): leitura, conversões e fusão segura.
//
// Regras que o Decorador cumpre (CASA-FORMATO.md §1):
//  - só apaga/substitui móveis com origem.app = "decorador" (e da divisão em que está a trabalhar);
//  - nos móveis das outras apps só mexe nos campos partilhados (divisao, parede, distancia, pos, rotacao)
//    e nos calculados (posPlanta, pos dos pontos elétricos desses móveis);
//  - não toca nas divisões (são da app de planta) nem na eletricidade/água;
//  - preserva tudo o que não conhece; volta a ler o disco antes de gravar e funde.
//
// Conversão de referenciais. No Decorador: x = largura, z = comprimento (metros), paredes 0..3 = Norte, Este, Sul, Oeste,
// e a posição de uma abertura conta a partir do canto de menor coordenada. No casa.json: mm, y para baixo,
// p1 = cima (→), p2 = direita (↓), p3 = baixo (←), p4 = esquerda (↑), com x desde o vértice inicial da parede.
// Logo: Decorador x = casa x, Decorador z = casa y, parede w = p(w+1).

export const VERSAO_FORMATO = 1;
export const APP = 'decorador';
const MM = 1000;

const r2 = (v) => Math.round(v);
const rad = (g) => (g * Math.PI) / 180;
const norm360 = (g) => ((Math.round(g) % 360) + 360) % 360;

/** Lê o texto do ficheiro. Devolve { casa, soLeitura, aviso }. Lança erro se não for um casa.json. */
export function lerCasa(texto) {
  const casa = JSON.parse(texto);
  if (casa.formato !== 'casa') throw new Error('não é um casa.json (falta "formato": "casa")');
  const v = +casa.versao || 0;
  if (v > VERSAO_FORMATO) {
    return { casa, soLeitura: true, aviso: `O casa.json é da versão ${v} e o Decorador só conhece até à ${VERSAO_FORMATO}. Abri só para leitura: atualiza o Decorador para gravar.` };
  }
  return { casa, soLeitura: false, aviso: '' };
}

// ------------------------------------------------------------------ divisões

/** Retângulo alinhado? Devolve {W, L} em mm ou null. */
function retangulo(contorno) {
  if (!Array.isArray(contorno) || contorno.length !== 4) return null;
  const [a, b, c, d] = contorno;
  const ok = a[0] === 0 && a[1] === 0 && b[1] === 0 && b[0] > 0 && c[0] === b[0] && c[1] > 0 && d[0] === 0 && d[1] === c[1];
  return ok ? { W: b[0], L: c[1] } : null;
}

/** Converte uma divisão do casa.json nos dados que o motor do Decorador usa. */
export function divisaoParaDecorador(d) {
  const ret = retangulo(d.contorno);
  if (!ret) {
    return { id: d.id, nome: d.nome, suportada: false, motivo: 'Só sei projetar divisões retangulares por agora.' };
  }
  const { W, L } = ret;
  const aberturas = [];
  (d.paredes || []).forEach((p, w) => {
    if (w > 3) return;
    const comp = w % 2 === 0 ? W : L;
    for (const ab of p.aberturas || []) {
      const larg = +ab.largura || 0;
      // p3 e p4 correm ao contrário do Decorador
      const pos = w < 2 ? +ab.x : comp - +ab.x - larg;
      const tipo = ab.tipo === 'janela' ? 'janela' : 'porta'; // "vao" fica livre como uma porta
      const a = { tipo, parede: w, posicao: pos / MM, largura: larg / MM, altura: (+ab.altura || (tipo === 'porta' ? 2000 : 1200)) / MM, id: ab.id };
      if (tipo === 'janela') a.peitoril = (ab.peitoril ?? 900) / MM;
      aberturas.push(a);
    }
  });
  return {
    id: d.id, nome: d.nome, suportada: true,
    largura: W / MM, comprimento: L / MM, altura: (d.peDireito || 2600) / MM,
    aberturas, piso: d.piso || '', canto: d.canto || { x: 0, y: 0 },
  };
}

// ------------------------------------------------------------------ móveis

/** Rotação (graus) da parede w do Decorador no casa.json. */
const ROT_PAREDE = [0, 90, 180, 270];

const FOLGA_TIPO = { armario: 0.7, roupeiro: 0.8, gaveteiro: 0.7, mesa: 0.8, estante: 0.6, cama: 0.6, sofa: 0.4, eletrodomestico: 0.9 };
const folgaFrente = (t) => FOLGA_TIPO[t] ?? 0.5;

/** Pegada de um móvel do casa.json no referencial do Decorador (metros, centro e yaw do Three.js). */
export function pegadaMovel(m) {
  if (!m.pos || !m.dim) return null;
  const r = rad(m.rotacao || 0), l = m.dim.l, p = m.dim.p;
  const cx = m.pos.x + (l / 2) * Math.cos(r) - (p / 2) * Math.sin(r);
  const cy = m.pos.y + (l / 2) * Math.sin(r) + (p / 2) * Math.cos(r);
  const rot = norm360(m.rotacao || 0);
  const rodado = rot % 180 !== 0;
  const rx = (cx - (rodado ? p : l) / 2) / MM, rz = (cy - (rodado ? l : p) / 2) / MM;
  const rw = (rodado ? p : l) / MM, rd = (rodado ? l : p) / MM;
  const f = folgaFrente(m.tipo);
  // espaço livre à frente (a frente é o y local: 0° -> +y, 90° -> -x, 180° -> -y, 270° -> +x)
  const cl = f <= 0 || m.pos.z > 300 ? null
    : rot === 0 ? { x: rx, z: rz + rd, w: rw, d: f }
    : rot === 90 ? { x: rx - f, z: rz, w: f, d: rd }
    : rot === 180 ? { x: rx, z: rz - f, w: rw, d: f }
    : rot === 270 ? { x: rx + rw, z: rz, w: f, d: rd } : null;
  return {
    rx, rz, rw, rd, cl,
    x: cx / MM, z: cy / MM, yaw: -(m.rotacao || 0),
    largura: l / MM, profundidade: p / MM, altura: (m.dim.a || 0) / MM, elevacao: (m.pos.z || 0) / MM,
  };
}

/** pos e rotacao (casa.json) a partir de uma peça colocada pelo motor do Decorador. */
export function posicaoCasa(c) {
  const rot = norm360(-c.rot);
  const r = rad(rot), l = c.largura * MM, p = c.profundidade * MM;
  const cx = c.x * MM, cy = c.z * MM;
  return {
    pos: { x: r2(cx - (l / 2) * Math.cos(r) + (p / 2) * Math.sin(r)), y: r2(cy - (l / 2) * Math.sin(r) - (p / 2) * Math.cos(r)), z: r2((c.elevacao || 0) * MM) },
    rotacao: rot,
  };
}

/** parede e distancia (casa.json) de uma peça encostada à parede w do Decorador. */
export function paredeCasa(c, div) {
  if (c.parede == null || c.parede < 0 || (c.afastamento || 0) > 0.01) return { parede: null, distancia: null };
  const w = c.parede, comp = (w % 2 === 0 ? div.largura : div.comprimento) * MM;
  const a0 = c.posicao_parede * MM, l = c.largura * MM;
  return { parede: `${div.id}/p${w + 1}`, distancia: r2(w < 2 ? a0 : comp - a0 - l) };
}

export function posPlanta(pos, div) {
  if (!pos) return null;
  const canto = div?.canto || { x: 0, y: 0 };
  return { x: (canto.x + pos.x) / MM, y: (canto.y + pos.y) / MM, z: (pos.z || 0) / MM, piso: div?.piso || '' };
}

const TIPO_CASA = {
  cama: 'cama', sofa: 'sofa', roupeiro: 'roupeiro', estante: 'estante', cozinha: 'armario', eletro: 'eletrodomestico',
  mesa: 'mesa', mesa_baixa: 'mesa', mesa_jantar: 'mesa', caixa: 'armario', cadeira: 'outro', sanita: 'outro', duche: 'outro',
};
const CATEGORIA_DE_TIPO = {
  cama: 'cama', sofa: 'sofa', roupeiro: 'roupeiro', estante: 'estante', mesa: 'mesa', gaveteiro: 'caixa', armario: 'caixa', eletrodomestico: 'eletro',
};
export const categoriaDeTipo = (t) => CATEGORIA_DE_TIPO[t] || 'caixa';

/** Id estável de uma peça do Decorador: mov-decorador-<divisão>-<peça>[-n]. */
export function idMovel(divId, pecaId, n) {
  return `mov-decorador-${divId}-${pecaId}${n > 1 ? '-' + n : ''}`;
}

/** Móveis do Decorador (casa.json) a partir do resultado do motor. */
export function moveisDoDecorador(div, resultado) {
  const contagem = {};
  return resultado.colocadas.filter((c) => !c.externo).map((c) => {
    contagem[c.id] = (contagem[c.id] || 0) + 1;
    const { pos, rotacao } = posicaoCasa(c);
    const { parede, distancia } = paredeCasa(c, div);
    const m = {
      id: idMovel(div.id, c.id, contagem[c.id]),
      nome: c.nome,
      tipo: TIPO_CASA[c.categoria] || 'outro',
      dim: { l: r2(c.largura * MM), p: r2(c.profundidade * MM), a: r2(c.altura * MM) },
      divisao: div.id, parede, distancia, pos, rotacao,
      posPlanta: posPlanta(pos, div),
      cor: c.cor,
      origem: { app: APP, projeto: div.id, peca: c.id },
    };
    if (c.por_medida) m.porMedida = true; // para fazer no Mobila
    return m;
  });
}

// ------------------------------------------------------------------ fusão

function recalcularPontos(casa, ids, divisoesPorId) {
  for (const pt of casa.eletrico?.pontos || []) {
    if (!pt.movel || !ids.has(pt.movel) || !pt.local) continue;
    const m = casa.moveis.find((x) => x.id === pt.movel);
    if (!m) continue;
    pt.divisao = m.divisao;
    if (!m.pos) { pt.pos = null; pt.posPlanta = null; continue; }
    const r = rad(m.rotacao || 0);
    pt.pos = {
      x: r2(m.pos.x + pt.local.x * Math.cos(r) - pt.local.y * Math.sin(r)),
      y: r2(m.pos.y + pt.local.x * Math.sin(r) + pt.local.y * Math.cos(r)),
      z: r2((m.pos.z || 0) + pt.local.z),
    };
    pt.posPlanta = posPlanta(pt.pos, divisoesPorId[m.divisao]);
  }
}

/**
 * Junta as alterações do Decorador à versão mais recente do disco. Não altera `disco`.
 * alt = {
 *   divisao: id da divisão em que se trabalhou,
 *   meus: [móveis do Decorador dessa divisão] ou null (não mexer nos meus),
 *   partilhados: { idMovel: {divisao, parede, distancia, pos, rotacao} }  (móveis de outras apps),
 *   extensao: { ... } dados do Decorador para extensoes.decorador.divisoes[divisao],
 *   versaoApp: "0.2.0"
 * }
 * Devolve { casa, avisos }.
 */
export function fundir(disco, alt) {
  const { soLeitura, aviso } = lerCasa(JSON.stringify(disco));
  if (soLeitura) throw new Error(aviso);
  const casa = structuredClone(disco);
  const avisos = [];
  casa.moveis = casa.moveis || [];
  const divisoesPorId = Object.fromEntries((casa.divisoes || []).map((d) => [d.id, d]));
  const mexidos = new Set();

  if (alt.meus) {
    // os meus desta divisão: pelo projeto (= divisão) ou, em móveis antigos sem projeto, pela divisão onde estão
    const meuDaqui = (m) => m.origem?.app === APP && (m.origem.projeto ? m.origem.projeto === alt.divisao : m.divisao === alt.divisao);
    const antigos = new Map(casa.moveis.filter(meuDaqui).map((m) => [m.id, m]));
    casa.moveis = casa.moveis.filter((m) => !meuDaqui(m));
    for (const novo of alt.meus) {
      const velho = antigos.get(novo.id);
      // preserva campos que outras apps acrescentaram aos meus móveis
      casa.moveis.push(velho ? { ...velho, ...novo } : novo);
      mexidos.add(novo.id);
    }
  }

  for (const [id, campos] of Object.entries(alt.partilhados || {})) {
    const m = casa.moveis.find((x) => x.id === id);
    if (!m) { avisos.push(`O móvel ${id} já não existe no casa.json (outra app apagou-o). Não foi colocado.`); continue; }
    if (m.origem?.app === APP) continue;
    for (const k of ['divisao', 'parede', 'distancia', 'pos', 'rotacao']) if (k in campos) m[k] = campos[k];
    m.posPlanta = posPlanta(m.pos, divisoesPorId[m.divisao]);
    mexidos.add(id);
  }

  // móveis "sobre" outro herdam a posição do de baixo
  for (const m of casa.moveis) {
    if (!m.sobre || !mexidos.has(m.sobre)) continue;
    const base = casa.moveis.find((x) => x.id === m.sobre);
    if (!base) continue;
    if (m.origem?.app !== APP && m.origem?.app !== base.origem?.app) continue;
    m.divisao = base.divisao; m.parede = base.parede; m.distancia = base.distancia; m.rotacao = base.rotacao;
    m.pos = base.pos ? { x: base.pos.x, y: base.pos.y, z: (base.pos.z || 0) + (base.dim?.a || 0) } : null;
    m.posPlanta = posPlanta(m.pos, divisoesPorId[m.divisao]);
    mexidos.add(m.id);
  }

  recalcularPontos(casa, mexidos, divisoesPorId);

  casa.extensoes = casa.extensoes || {};
  const ext = (casa.extensoes[APP] = casa.extensoes[APP] || {});
  if (alt.extensao && alt.divisao) {
    ext.divisoes = ext.divisoes || {};
    ext.divisoes[alt.divisao] = { ...(ext.divisoes[alt.divisao] || {}), ...alt.extensao };
  }

  casa.revisao = (+casa.revisao || 0) + 1;
  casa.atualizado = new Date().toISOString();
  casa.atualizadoPor = `Decorador ${alt.versaoApp || ''}`.trim();
  return { casa, avisos };
}

export const paraTexto = (casa) => JSON.stringify(casa, null, 2);

// ------------------------------------------------------------------ móveis de outras apps na divisão

/**
 * Agrupa os móveis de outras apps que interessam a esta divisão:
 *  - "aqui": já colocados nesta divisão (obstáculos fixos, ou a reposicionar);
 *  - "porColocar": sem divisão (divisao null).
 * Os módulos de um mesmo projeto do Mobila que ficam lado a lado formam um grupo (como no Mobila).
 */
export function gruposExternos(casa, divId) {
  const grupos = new Map();
  const todos = (casa.moveis || []).filter((m) => m.origem?.app !== APP);
  for (const m of todos) {
    if (m.sobre) continue; // vão com o de baixo
    const aqui = m.divisao === divId && m.pos;
    const porColocar = m.divisao == null || (m.divisao === divId && !m.pos);
    if (!aqui && !porColocar) continue;
    // agrupa só os por colocar do mesmo projeto; os já colocados ficam como estão
    const chave = porColocar && m.origem?.projeto ? `${m.origem.app}:${m.origem.projeto}` : m.id;
    if (!grupos.has(chave)) grupos.set(chave, { chave, app: m.origem?.app || '?', projeto: m.origem?.projeto || null, estado: aqui ? 'aqui' : 'porColocar', moveis: [] });
    grupos.get(chave).moveis.push(m);
  }
  for (const g of grupos.values()) {
    g.nome = g.moveis.length > 1 ? `${g.moveis[0].origem?.ficheiro?.replace(/\.mobila\.json$/, '') || g.moveis[0].nome} (${g.moveis.length} módulos)` : g.moveis[0].nome;
    g.largura = g.moveis.reduce((s, m) => s + (m.dim?.l || 0), 0) / MM;
    g.profundidade = Math.max(...g.moveis.map((m) => m.dim?.p || 0)) / MM;
    g.altura = Math.max(...g.moveis.map((m) => alturaComSobre(casa, m))) / MM;
    g.tipo = g.moveis[0].tipo;
  }
  return [...grupos.values()];
}

function alturaComSobre(casa, m) {
  const cima = (casa.moveis || []).filter((x) => x.sobre === m.id);
  return (m.dim?.a || 0) + Math.max(0, ...cima.map((x) => alturaComSobre(casa, x)));
}

/** Campos partilhados para pôr um grupo (já colocado pelo motor como uma peça) nos seus módulos. */
export function partilhadosDoGrupo(g, c, div) {
  const out = {};
  const { parede, distancia } = paredeCasa(c, div);
  // os módulos vão da esquerda para a direita vistos de frente, como no Mobila
  let offset = 0;
  const { pos, rotacao } = posicaoCasa(c);
  const r = rad(rotacao);
  for (const m of g.moveis) {
    out[m.id] = {
      divisao: div.id,
      parede,
      distancia: distancia == null ? null : distancia + offset,
      pos: { x: r2(pos.x + offset * Math.cos(r)), y: r2(pos.y + offset * Math.sin(r)), z: m.pos?.z && !m.sobre ? m.pos.z : 0 },
      rotacao,
    };
    offset += m.dim?.l || 0;
  }
  return out;
}
