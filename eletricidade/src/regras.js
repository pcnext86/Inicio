// Regras elétricas (habitação, Portugal, valores habituais das RTIEBT), verificação de cargas,
// lista de material e orçamento. Sem DOM: testável no Node.
// São valores de referência para o projeto. A ligação à rede de 230 V é feita por um eletricista certificado,
// que confirma secções, proteções e o modo de instalação.
import { posGeral, divisaoDe, eMeu } from './casa.js';

export const TENSAO = 230;

export const TIPOS_CIRCUITO = {
  iluminacao: { nome: 'Iluminação', disjuntor: 10, seccao: 1.5, diferencial: '30mA' },
  tomadas: { nome: 'Tomadas', disjuntor: 16, seccao: 2.5, diferencial: '30mA' },
  cozinha: { nome: 'Cozinha (placa/forno)', disjuntor: 32, seccao: 6, diferencial: '30mA' },
  maquinas: { nome: 'Máquinas (lavar/secar)', disjuntor: 20, seccao: 2.5, diferencial: '30mA' },
  rede: { nome: 'Rede (dados)', disjuntor: null, seccao: null, diferencial: null },
  tv: { nome: 'TV (coaxial)', disjuntor: null, seccao: null, diferencial: null },
  outro: { nome: 'Outro', disjuntor: 16, seccao: 2.5, diferencial: '30mA' },
};

export const TIPOS_PONTO = {
  tomada: 'Tomada', tomada_tampa: 'Tomada com tampa', torre_tomadas: 'Torre de tomadas', bloco_tomadas: 'Bloco de tomadas',
  interruptor: 'Interruptor', luz_teto: 'Luz de teto', luz_parede: 'Aplique de parede', spot: 'Spot',
  fita_led: 'Fita LED', fonte_24v: 'Fonte 24 V', rede: 'Tomada de rede (RJ45)', coaxial: 'Tomada TV (coaxial)',
  passa_cabos: 'Passa-cabos', outro: 'Outro',
};

// Tipos de ponto que a Eletricidade cria (parede e teto).
export const TIPOS_MEUS = ['tomada', 'tomada_tampa', 'interruptor', 'luz_teto', 'luz_parede', 'spot', 'rede', 'coaxial', 'outro'];

// Altura por omissão (mm) ao criar um ponto.
export const ALTURA_OMISSAO = { tomada: 300, tomada_tampa: 1100, interruptor: 1100, luz_parede: 1900, rede: 300, coaxial: 300, outro: 300 };
export const NO_TETO = new Set(['luz_teto', 'spot']);

// Potência estimada (W) quando o ponto não a indica. Tomadas não somam potência: contam-se (máx. 8 por circuito).
export const POTENCIA_OMISSAO = { luz_teto: 60, luz_parede: 30, spot: 10, fita_led: 0, fonte_24v: 0 };

// Corrente máxima de disjuntor por secção (cobre, embebido, valores habituais em habitação).
export const DISJUNTOR_MAX = { 1.5: 10, 2.5: 20, 4: 25, 6: 32, 10: 40, 16: 63 };
export const SECCOES = [1.5, 2.5, 4, 6, 10, 16];
export const DISJUNTORES = [6, 10, 16, 20, 25, 32, 40, 50, 63];
export const MAX_TOMADAS = 8;

export function circuitoNovo(tipo) {
  const t = TIPOS_CIRCUITO[tipo] || TIPOS_CIRCUITO.outro;
  return { tipo, disjuntor: t.disjuntor, seccao: t.seccao, diferencial: t.diferencial };
}

/** Tipo de circuito que um ponto sugere (campo sugestaoCircuito ou pelo tipo). */
export function sugestao(p) {
  if (p.sugestaoCircuito) return p.sugestaoCircuito;
  if (['luz_teto', 'luz_parede', 'spot', 'fita_led', 'interruptor'].includes(p.tipo)) return 'iluminacao';
  if (p.tipo === 'rede') return 'rede';
  if (p.tipo === 'coaxial') return 'tv';
  if (p.tipo === 'passa_cabos') return null;
  return 'tomadas';
}

export const numTomadas = (p) => {
  if (!['tomada', 'tomada_tampa', 'torre_tomadas', 'bloco_tomadas'].includes(p.tipo)) return 0;
  if (p.modulos && Number.isFinite(p.modulos.tomada)) return p.modulos.tomada;
  return p.quantidade ?? 1;
};

/** Potência que o ponto pede à rede de 230 V (W). Pontos de 24 V contam através da sua fonte. */
export function potencia230(p) {
  if (Number(p.tensao) !== TENSAO) return 0;
  const q = p.quantidade ?? 1;
  if (Number.isFinite(p.potencia)) return p.tipo === 'fonte_24v' ? p.potencia : p.potencia * (p.modulos ? 1 : q);
  return (POTENCIA_OMISSAO[p.tipo] || 0) * q;
}

export const precisaCircuito = (p) => Number(p.tensao) === TENSAO || p.tipo === 'rede' || p.tipo === 'coaxial';

/**
 * Verifica a instalação. Devolve, por circuito, a carga e os avisos; e avisos gerais.
 * nivel: 'erro' | 'aviso' | 'info'
 */
export function verificar(doc) {
  const el = doc.eletrico || { quadros: [], circuitos: [], pontos: [] };
  const pontos = el.pontos || [];
  const porId = new Map(pontos.map((p) => [p.id, p]));
  const quadros = new Set((el.quadros || []).map((q) => q.id));
  const gerais = [];
  const circuitos = (el.circuitos || []).map((c) => {
    const ps = pontos.filter((p) => p.circuito === c.id);
    const carga = ps.reduce((s, p) => s + potencia230(p), 0);
    const tomadas = ps.reduce((s, p) => s + numTomadas(p), 0);
    const capacidade = c.disjuntor ? c.disjuntor * TENSAO : 0;
    const avisos = [];
    const sem230 = c.tipo === 'rede' || c.tipo === 'tv';
    if (!sem230) {
      if (!c.disjuntor) avisos.push({ nivel: 'erro', texto: 'Sem disjuntor.' });
      if (!c.seccao) avisos.push({ nivel: 'erro', texto: 'Sem secção de cabo.' });
      if (c.disjuntor && c.seccao) {
        const max = DISJUNTOR_MAX[c.seccao];
        if (max && c.disjuntor > max) avisos.push({ nivel: 'erro', texto: `Disjuntor de ${c.disjuntor} A é demasiado para cabo de ${fmt(c.seccao)} mm² (máx. ${max} A).` });
      }
      if (capacidade && carga > capacidade) avisos.push({ nivel: 'erro', texto: `Carga de ${carga} W passa a capacidade do disjuntor (${capacidade} W).` });
      else if (capacidade && carga > capacidade * 0.8) avisos.push({ nivel: 'aviso', texto: `Carga de ${carga} W acima de 80 % da capacidade (${capacidade} W).` });
      if (!c.diferencial) avisos.push({ nivel: 'aviso', texto: 'Sem diferencial: em habitação os circuitos devem estar protegidos por diferencial de 30 mA.' });
      if (c.tipo === 'iluminacao' && c.seccao && c.seccao < 1.5) avisos.push({ nivel: 'erro', texto: 'Iluminação precisa de pelo menos 1,5 mm².' });
      if (['tomadas', 'maquinas', 'cozinha'].includes(c.tipo) && c.seccao && c.seccao < 2.5) avisos.push({ nivel: 'erro', texto: 'Tomadas precisam de pelo menos 2,5 mm².' });
    }
    if (tomadas > MAX_TOMADAS && c.tipo === 'tomadas') avisos.push({ nivel: 'aviso', texto: `${tomadas} tomadas neste circuito (recomendado até ${MAX_TOMADAS}).` });
    if (!c.quadro) avisos.push({ nivel: 'aviso', texto: 'Não está ligado a nenhum quadro.' });
    else if (!quadros.has(c.quadro)) avisos.push({ nivel: 'erro', texto: `O quadro "${c.quadro}" não existe.` });
    for (const p of ps) {
      const s = sugestao(p);
      if (Number(p.tensao) === 24) continue; // segue a fonte
      if (sem230 && Number(p.tensao) === TENSAO) avisos.push({ nivel: 'erro', texto: `${nomePonto(doc, p)} é de 230 V e está num circuito de ${TIPOS_CIRCUITO[c.tipo].nome.toLowerCase()}.` });
      else if (!sem230 && Number(p.tensao) === 0 && p.tipo !== 'passa_cabos') avisos.push({ nivel: 'aviso', texto: `${nomePonto(doc, p)} não é de energia (rede/TV) e está num circuito de 230 V.` });
      else if (c.tipo === 'iluminacao' && s === 'tomadas' && p.tipo !== 'fonte_24v') avisos.push({ nivel: 'aviso', texto: `${nomePonto(doc, p)} é uma tomada num circuito de iluminação.` });
    }
    return { circuito: c, pontos: ps, carga, tomadas, capacidade, avisos };
  });

  for (const p of pontos) {
    if (precisaCircuito(p) && !p.circuito && !(Number(p.tensao) === 24)) {
      gerais.push({ nivel: 'aviso', texto: `${nomePonto(doc, p)} ainda não tem circuito.` });
    }
    if (p.circuito && !(el.circuitos || []).some((c) => c.id === p.circuito)) {
      gerais.push({ nivel: 'erro', texto: `${nomePonto(doc, p)} aponta para um circuito que não existe (${p.circuito}).` });
    }
  }

  // Fontes de 24 V: soma dos consumos que alimentam.
  const fontes = pontos.filter((p) => p.tipo === 'fonte_24v').map((f) => {
    const filhos = pontos.filter((p) => p.alimentadoPor === f.id);
    const consumo = filhos.reduce((s, p) => s + (Number(p.potencia) || 0) * (p.modulos ? 1 : (p.quantidade ?? 1)), 0);
    const avisos = [];
    if (Number.isFinite(f.potencia) && consumo > f.potencia) avisos.push({ nivel: 'erro', texto: `Os LEDs pedem ${consumo} W e a fonte só dá ${f.potencia} W.` });
    else if (Number.isFinite(f.potencia) && consumo > f.potencia * 0.8) avisos.push({ nivel: 'aviso', texto: `Os LEDs pedem ${consumo} W, acima de 80 % da fonte (${f.potencia} W).` });
    if (!f.circuito) avisos.push({ nivel: 'aviso', texto: 'A fonte ainda não tem circuito de 230 V.' });
    for (const x of filhos) if ((x.circuito ?? null) !== (f.circuito ?? null)) avisos.push({ nivel: 'info', texto: `${nomePonto(doc, x)} tem circuito diferente da fonte.` });
    return { fonte: f, filhos, consumo, avisos };
  });
  for (const p of pontos) {
    if (p.alimentadoPor && !porId.has(p.alimentadoPor)) gerais.push({ nivel: 'aviso', texto: `${nomePonto(doc, p)} diz ser alimentado por "${p.alimentadoPor}", que não existe.` });
  }

  const total = circuitos.reduce((s, c) => s + c.carga, 0);
  const pc = Number(doc.extensoes?.eletricidade?.potenciaContratada) || 0;
  if (pc && total > pc * 1000 * 1.0) gerais.push({ nivel: 'info', texto: `A potência ligada (${total} W) é maior do que a contratada (${pc} kVA). É normal se nem tudo funcionar ao mesmo tempo.` });

  const n = (nv) => circuitos.reduce((s, c) => s + c.avisos.filter((a) => a.nivel === nv).length, 0)
    + fontes.reduce((s, f) => s + f.avisos.filter((a) => a.nivel === nv).length, 0)
    + gerais.filter((a) => a.nivel === nv).length;
  return { circuitos, fontes, gerais, total, erros: n('erro'), avisos: n('aviso') };
}

export function nomePonto(doc, p) {
  const t = TIPOS_PONTO[p.tipo] || p.tipo;
  const d = divisaoDe(doc, p.divisao);
  const m = p.movel ? (doc.moveis || []).find((x) => x.id === p.movel) : null;
  return `${t}${m ? ' em ' + m.nome : ''}${d ? ' (' + d.nome + ')' : ''}`;
}

export const fmt = (v) => (Math.round(v * 100) / 100).toLocaleString('pt-PT');

// ------------------------------------------------------------------ atribuição automática

/**
 * Atribui circuitos aos pontos que ainda não têm, pela sugestão do ponto:
 * primeiro um circuito desse tipo que já sirva a mesma divisão, depois um cujo nome tenha a divisão.
 * Devolve a lista [{ponto, circuito}] (não altera o documento).
 */
export function propostaAtribuicao(doc) {
  const el = doc.eletrico;
  const res = [];
  // Pontos de 24 V seguem o circuito da fonte que os alimenta.
  for (const p of el.pontos) {
    if (!p.alimentadoPor) continue;
    const f = el.pontos.find((x) => x.id === p.alimentadoPor);
    if (f && f.circuito && p.circuito !== f.circuito) res.push({ ponto: p.id, circuito: f.circuito });
  }
  for (const p of el.pontos) {
    if (p.circuito || !precisaCircuito(p) || Number(p.tensao) === 24) continue;
    const tipo = sugestao(p);
    if (!tipo) continue;
    const doTipo = el.circuitos.filter((c) => c.tipo === tipo || (tipo === 'tomadas' && c.tipo === 'outro' && false));
    const div = divisaoDe(doc, p.divisao);
    let c = doTipo.find((c) => el.pontos.some((q) => q.circuito === c.id && q.divisao === p.divisao));
    if (!c && div) c = doTipo.find((c) => norm(c.nome).includes(norm(div.nome)));
    if (c) res.push({ ponto: p.id, circuito: c.id });
  }
  return res;
}
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Circuitos que faltam para que cada divisão com pontos tenha o seu circuito de iluminação / tomadas / rede. */
export function circuitosEmFalta(doc) {
  const el = doc.eletrico;
  const falta = [];
  const vistos = new Set();
  for (const p of el.pontos) {
    if (p.circuito || !precisaCircuito(p) || Number(p.tensao) === 24) continue;
    const tipo = sugestao(p);
    const div = divisaoDe(doc, p.divisao);
    if (!tipo || !div) continue;
    const chave = tipo + '|' + div.id;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const existe = el.circuitos.some((c) => c.tipo === tipo && (norm(c.nome).includes(norm(div.nome)) || el.pontos.some((q) => q.circuito === c.id && q.divisao === div.id)));
    if (!existe) falta.push({ tipo, divisao: div.id, nome: `${TIPOS_CIRCUITO[tipo]?.nome || tipo} ${div.nome.toLowerCase()}` });
  }
  return falta;
}

// ------------------------------------------------------------------ cabo, material e orçamento

const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/**
 * Comprimento estimado de um circuito (m): sai do quadro pelo teto, vai de ponto em ponto (vizinho mais próximo)
 * e desce/sobe a cada ponto. Margem de 15 %. Se o quadro não estiver na planta, usa 12 m + 3 m por ponto.
 */
export function comprimentoCircuito(doc, c, pontos) {
  const q = (doc.eletrico.quadros || []).find((x) => x.id === c.quadro);
  const qg = q ? posQuadro(doc, q) : null;
  const ps = pontos.map((p) => ({ p, g: posGeral(doc, p) })).filter((x) => x.g);
  if (!pontos.length) return { metros: 0, estimado: false };
  if (!qg || ps.length < pontos.length) return { metros: 12 + 3 * pontos.length, estimado: true };
  let atual = qg;
  let total = 0;
  const pe = (p) => divisaoDe(doc, p.divisao)?.peDireito || 2600;
  total += Math.max(0, 2600 - (qg.z || 1500)); // sobe do quadro ao teto
  const resto = [...ps];
  while (resto.length) {
    resto.sort((a, b) => manhattan(atual, a.g) - manhattan(atual, b.g));
    const { p, g } = resto.shift();
    total += manhattan(atual, g) + 2 * Math.max(0, pe(p) - (g.z || 0));
    atual = g;
  }
  return { metros: Math.ceil((total / 1000) * 1.15), estimado: false };
}

export function posQuadro(doc, q) {
  if (!q.pos || !q.divisao) return null;
  const d = divisaoDe(doc, q.divisao);
  if (!d) return null;
  return { x: (d.canto?.x || 0) + q.pos.x, y: (d.canto?.y || 0) + q.pos.y, z: q.pos.z ?? 1500 };
}

export const PRECOS_OMISSAO = {
  'Disjuntor 1P+N 10 A': 6, 'Disjuntor 1P+N 16 A': 6, 'Disjuntor 1P+N 20 A': 7, 'Disjuntor 1P+N 25 A': 8, 'Disjuntor 1P+N 32 A': 9,
  'Disjuntor 1P+N 40 A': 12, 'Interruptor diferencial 2P 40 A 30 mA': 35, 'Interruptor geral 2P 40 A': 15, 'Quadro (caixa)': 40,
  'Fio H07V-U 1,5 mm² (m)': 0.25, 'Fio H07V-U 2,5 mm² (m)': 0.4, 'Fio H07V-U 4 mm² (m)': 0.65, 'Fio H07V-U 6 mm² (m)': 0.95, 'Fio H07V-U 10 mm² (m)': 1.6,
  'Tubo VD 16 (m)': 0.3, 'Tubo VD 20 (m)': 0.35, 'Tubo VD 25 (m)': 0.5,
  'Tomada': 5, 'Tomada com tampa (IP44)': 9, 'Interruptor': 5, 'Ponto de luz (casquilho/ligador)': 3, 'Tomada RJ45': 9, 'Tomada TV': 7,
  'Caixa de aparelhagem': 0.6, 'Caixa de derivação': 1.2, 'Cabo UTP Cat6 (m)': 0.5, 'Cabo coaxial (m)': 0.6,
};

/** Lista de material: { linhas: [{grupo, artigo, qtd, unidade, preco, total}], total, estimado } */
export function listaMaterial(doc, ver = verificar(doc), precos = {}) {
  const P = { ...PRECOS_OMISSAO, ...precos };
  const conta = new Map();
  const add = (grupo, artigo, qtd, unidade = 'un') => {
    if (!qtd) return;
    const k = grupo + '|' + artigo;
    const l = conta.get(k) || { grupo, artigo, qtd: 0, unidade };
    l.qtd += qtd;
    conta.set(k, l);
  };
  let estimado = false;
  const el = doc.eletrico;

  // Quadro
  for (const q of el.quadros || []) {
    const cs = el.circuitos.filter((c) => c.quadro === q.id);
    if (!cs.length) continue;
    add('Quadro', 'Quadro (caixa)', 1);
    add('Quadro', 'Interruptor geral 2P 40 A', 1);
    for (const g of gruposDiferenciais(cs)) if (g.diferencial) add('Quadro', 'Interruptor diferencial 2P 40 A 30 mA', 1);
  }
  for (const c of el.circuitos) if (c.disjuntor) add('Quadro', `Disjuntor 1P+N ${c.disjuntor} A`, 1);

  // Cabo e tubo
  for (const v of ver.circuitos) {
    const c = v.circuito;
    const { metros, estimado: e } = comprimentoCircuito(doc, c, v.pontos.filter((p) => Number(p.tensao) !== 24));
    if (!metros) continue;
    estimado = estimado || e;
    if (c.tipo === 'rede') { add('Cabo', 'Cabo UTP Cat6 (m)', metros, 'm'); add('Cabo', 'Tubo VD 20 (m)', metros, 'm'); continue; }
    if (c.tipo === 'tv') { add('Cabo', 'Cabo coaxial (m)', metros, 'm'); add('Cabo', 'Tubo VD 20 (m)', metros, 'm'); continue; }
    if (c.seccao) add('Cabo', `Fio H07V-U ${fmt(c.seccao)} mm² (m)`, metros * 3, 'm'); // fase, neutro e terra
    add('Cabo', c.seccao >= 6 ? 'Tubo VD 25 (m)' : c.seccao >= 2.5 ? 'Tubo VD 20 (m)' : 'Tubo VD 16 (m)', metros, 'm');
    add('Cabo', 'Caixa de derivação', Math.max(1, Math.ceil(v.pontos.length / 3)));
  }

  // Aparelhagem: só a dos meus pontos de parede/teto (a dos móveis vem com o móvel).
  for (const p of el.pontos) {
    if (!eMeu(p)) continue;
    const q = p.quantidade ?? 1;
    const art = { tomada: 'Tomada', tomada_tampa: 'Tomada com tampa (IP44)', interruptor: 'Interruptor', luz_teto: 'Ponto de luz (casquilho/ligador)', luz_parede: 'Ponto de luz (casquilho/ligador)', spot: 'Ponto de luz (casquilho/ligador)', rede: 'Tomada RJ45', coaxial: 'Tomada TV' }[p.tipo];
    if (art) add('Aparelhagem', art, q);
    if (p.tipo !== 'luz_teto' && p.tipo !== 'spot') add('Aparelhagem', 'Caixa de aparelhagem', 1);
  }
  // Pontos dos móveis que precisam de alimentação até ao móvel
  for (const p of el.pontos) {
    if (eMeu(p) || Number(p.tensao) !== TENSAO) continue;
    add('Ligação aos móveis', 'Caixa de derivação', 1);
  }

  const linhas = [...conta.values()].map((l) => {
    const preco = P[l.artigo] ?? 0;
    return { ...l, qtd: Math.round(l.qtd * 100) / 100, preco, total: Math.round(l.qtd * preco * 100) / 100 };
  });
  const ordem = ['Quadro', 'Cabo', 'Aparelhagem', 'Ligação aos móveis'];
  linhas.sort((a, b) => ordem.indexOf(a.grupo) - ordem.indexOf(b.grupo) || a.artigo.localeCompare(b.artigo, 'pt'));
  return { linhas, total: Math.round(linhas.reduce((s, l) => s + l.total, 0) * 100) / 100, estimado };
}

/** Agrupa os circuitos de um quadro por diferencial (no máximo 5 circuitos por diferencial). */
export function gruposDiferenciais(circuitos) {
  const grupos = [];
  const porChave = new Map();
  for (const c of circuitos) {
    const k = c.diferencial || '';
    let g = porChave.get(k);
    if (!g || (k && g.circuitos.length >= 5)) { g = { diferencial: k || null, circuitos: [] }; grupos.push(g); porChave.set(k, g); }
    g.circuitos.push(c);
  }
  return grupos;
}
