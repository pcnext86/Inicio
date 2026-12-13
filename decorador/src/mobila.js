// Exportação das peças por medida para o Mobila (formato <nome>.mobila.json, Mobila 0.10.0).
//
// O Mobila guarda um projeto como { name, cfg, materials, modules }.
// Cada módulo: { id, name, type: armario|gaveteiro|estante|mesa, W, H, D (mm), elev, plinth,
//   nDiv, nFixed, nAdj, doors (por vão), hinge, nDrawers, handlePos, matCarc, matFront, matBack,
//   matDrawer, backMode, plinthSetback, stackOn?, blockW?, elTomada?, elRede?, elCoax? }.
// Os módulos ficam lado a lado, pela ordem da lista; `stackOn` põe um módulo em cima de outro.
// O Mobila ignora chaves que não conhece, por isso o bloco `decorador` vai junto para rastreio.

import { NOMES_PAREDE } from './motor.js';

export const VERSAO_MOBILA = '0.10.0';

// Lista de materiais igual à predefinida no Mobila 0.10.0 (o Mobila não a acrescenta ao abrir um ficheiro).
export const MATERIAIS_MOBILA = [
  { id: 'm18', name: 'Aglomerado melamínico branco 18 mm', T: 18, sheetL: 2750, sheetW: 1830, grain: false, price: 0 },
  { id: 'm18c', name: 'Aglomerado melamínico carvalho 18 mm', T: 18, sheetL: 2800, sheetW: 2070, grain: true, price: 0 },
  { id: 'm16', name: 'Aglomerado melamínico branco 16 mm', T: 16, sheetL: 2750, sheetW: 1830, grain: false, price: 0 },
  { id: 'h3', name: 'HDF branco 3 mm', T: 3, sheetL: 2440, sheetW: 1220, grain: false, price: 0 },
  { id: 'mdf19l', name: 'MDF lacado branco 19 mm', T: 19, sheetL: 2440, sheetW: 1220, grain: false, price: 0, finish: 'lacado' },
  { id: 'mdf19', name: 'MDF cru 19 mm (para pintar)', T: 19, sheetL: 2440, sheetW: 1220, grain: false, price: 0, finish: 'mdf' },
  { id: 'cp18', name: 'Contraplacado bétula 18 mm', T: 18, sheetL: 2500, sheetW: 1250, grain: true, price: 0, finish: 'betula' },
  { id: 'q20', name: 'Quartzo / pedra 20 mm', T: 20, sheetL: 3000, sheetW: 1400, grain: false, price: 0, stone: true, finish: 'pedra' },
  { id: 'v8', name: 'Vidro temperado incolor 8 mm', T: 8, sheetL: 3210, sheetW: 2250, grain: false, price: 0, glass: true },
  { id: 'v10', name: 'Vidro temperado incolor 10 mm', T: 10, sheetL: 3210, sheetW: 2250, grain: false, price: 0, glass: true },
];

const mm = (m) => Math.round(m * 1000);

/** Escolhe o material do Mobila a partir da descrição do catálogo. */
function material(texto, padrao = 'm18') {
  const t = (texto || '').toLowerCase();
  if (t.includes('lacado')) return 'mdf19l';
  if (t.includes('carvalho') || t.includes('nogueira')) return 'm18c';
  if (t.includes('bétula') || t.includes('contraplacado')) return 'cp18';
  if (t.includes('mdf')) return 'mdf19';
  return padrao;
}

let contador = 0;
const novoId = () => 'D' + (++contador).toString(36) + Math.random().toString(36).slice(2, 5);

function base(nome, tipo, W, H, D, mats) {
  return {
    id: novoId(), name: nome, type: tipo, W, H, D, elev: 0, plinth: 0,
    nDiv: 0, nFixed: 0, nAdj: 0, doors: 0, hinge: 'auto', nDrawers: 0, handlePos: 'meio',
    matCarc: mats.carc, matFront: mats.frente, matBack: 'h3', matDrawer: 'm16',
    backMode: 'ranhura', plinthSetback: 0,
  };
}

/** Divide uma largura total em módulos com no máximo `max` mm (larguras inteiras, somam o total). */
export function dividir(total, max) {
  const n = Math.max(1, Math.ceil(total / max));
  const w = Math.floor(total / n);
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? total - w * (n - 1) : w));
}

/** Converte uma peça colocada em módulos do Mobila. */
export function modulosDaPeca(p) {
  const mats = {
    carc: material(p.materiais?.corpo || p.materiais?.estrutura, 'm18'),
    frente: material(p.materiais?.portas || p.materiais?.frente || p.materiais?.corpo, 'm18'),
  };
  const W = mm(p.largura), H = mm(p.altura), D = mm(p.profundidade);
  const mods = [];
  const partes = (max) => dividir(W, max);
  const nomeParte = (i, n) => (n > 1 ? `${p.nome} ${i + 1}/${n}` : p.nome);

  switch (p.id) {
    case 'roupeiro':
    case 'armario': {
      const roupeiro = p.id === 'roupeiro';
      // roupeiros até ao teto: corpo de 2200 mm + maleiro por cima (portas muito altas empenam)
      const comMaleiro = roupeiro && H - 2200 >= 250;
      const hCorpo = comMaleiro ? 2200 : H;
      const ws = partes(roupeiro ? 1000 : 900);
      ws.forEach((w, i) => {
        const m = base(nomeParte(i, ws.length), 'armario', w, hCorpo, D, mats);
        Object.assign(m, roupeiro
          ? { plinth: 80, nDiv: 1, nFixed: 1, nAdj: 2, doors: 1 }
          : { plinth: 80, nDiv: 0, nFixed: 1, nAdj: 3, doors: w >= 600 ? 2 : 1 });
        mods.push(m);
        if (comMaleiro) {
          const mal = base(`Maleiro ${ws.length > 1 ? `${i + 1}/${ws.length}` : ''}`.trim(), 'armario', w, H - 2200, D, mats);
          Object.assign(mal, { nAdj: 0, doors: w >= 600 ? 2 : 1, handlePos: 'baixo', stackOn: m.id });
          mods.push(mal);
        }
      });
      break;
    }
    case 'comoda': {
      partes(1000).forEach((w, i, a) => {
        const m = base(nomeParte(i, a.length), 'gaveteiro', w, H, D, mats);
        Object.assign(m, { plinth: 80, nDrawers: H >= 800 ? 4 : 3 });
        mods.push(m);
      });
      break;
    }
    case 'mesa_cabeceira': {
      const m = base(p.nome, 'gaveteiro', W, H, D, mats);
      Object.assign(m, { plinth: 50, nDrawers: 2 });
      mods.push(m);
      break;
    }
    case 'secretaria': {
      const m = base(p.nome, 'mesa', W, H, D, { carc: material(p.materiais?.tampo, 'm18c'), frente: 'm18' });
      Object.assign(m, { nDrawers: W >= 1200 ? 3 : 0, blockW: 450 });
      mods.push(m);
      break;
    }
    case 'estante': {
      const prateleiras = Math.max(2, Math.round(H / 360) - 1);
      partes(900).forEach((w, i, a) => {
        const m = base(nomeParte(i, a.length), 'estante', w, H, D, mats);
        Object.assign(m, { plinth: 60, nFixed: 1, nAdj: prateleiras - 1 });
        mods.push(m);
      });
      break;
    }
    case 'movel_tv': {
      // módulos até 600 mm: prateleiras de 19 mm mais largas fletem (o Mobila avisa)
      partes(600).forEach((w, i, a) => {
        const m = base(nomeParte(i, a.length), 'armario', w, H, D, mats);
        Object.assign(m, { plinth: 60, nAdj: 1, doors: w >= 600 ? 2 : 1, handlePos: 'meio' });
        if (i === 0) Object.assign(m, { elTomada: 2, elRede: 1, elCoax: 1 }); // TV, box e router
        mods.push(m);
      });
      break;
    }
    case 'bancada':
    case 'bancada_2': {
      // móveis base de cozinha; a altura inclui o tampo (30 mm, encomendado à parte)
      partes(800).forEach((w, i, a) => {
        const m = base(nomeParte(i, a.length), 'armario', w, Math.max(600, H - 30), D, mats);
        Object.assign(m, { plinth: 100, nAdj: 1, doors: w >= 600 ? 2 : 1, handlePos: 'alto' });
        mods.push(m);
      });
      break;
    }
    case 'base_lavatorio': {
      const m = base(p.nome, 'armario', W, H, D, mats);
      Object.assign(m, { plinth: 0, nAdj: 0, doors: W >= 600 ? 2 : 1, handlePos: 'alto' });
      mods.push(m);
      break;
    }
    default: {
      const m = base(p.nome, 'armario', W, H, D, mats);
      Object.assign(m, { plinth: 60, nAdj: 1, doors: W >= 600 ? 2 : 1 });
      mods.push(m);
    }
  }
  return mods;
}

/**
 * Cria o projeto Mobila com todas as peças por medida da divisão.
 * Abre-se no Mobila com "Abrir" (aceita .json/.mobila).
 */
export function criarProjetoMobila(divisao, resultado) {
  contador = 0;
  const pecas = resultado.colocadas.filter((c) => c.por_medida);
  const modules = [];
  const rastreio = [];
  for (const p of pecas) {
    const mods = modulosDaPeca(p);
    modules.push(...mods);
    rastreio.push({
      peca: p.nome, tipo: p.id,
      medidas_mm: { largura: mm(p.largura), altura: mm(p.altura), profundidade: mm(p.profundidade) },
      parede: p.parede >= 0 ? NOMES_PAREDE[p.parede] : 'centro',
      distancia_ao_canto_mm: mm(p.posicao_parede || 0),
      materiais: p.materiais,
      modulos: mods.map((m) => m.id),
    });
  }
  return {
    name: `${divisao.nome || 'Divisão'} (Decorador)`,
    materials: MATERIAIS_MOBILA.map((m) => ({ ...m })),
    modules,
    decorador: {
      formato: 'decorador.pedido.v1',
      versao_mobila: VERSAO_MOBILA,
      criado_em: new Date().toISOString(),
      divisao: {
        nome: divisao.nome, descricao: divisao.descricao, tipo: divisao.tipo,
        largura_mm: mm(divisao.largura), comprimento_mm: mm(divisao.comprimento), pe_direito_mm: mm(divisao.altura),
        aberturas: (divisao.aberturas || []).map((a) => ({
          tipo: a.tipo, parede: NOMES_PAREDE[a.parede], posicao_mm: mm(a.posicao), largura_mm: mm(a.largura),
          altura_mm: mm(a.altura ?? (a.tipo === 'porta' ? 2 : 1.2)), ...(a.tipo === 'janela' ? { peitoril_mm: mm(a.peitoril ?? 0.9) } : {}),
        })),
      },
      pecas: rastreio,
    },
  };
}

export function nomeFicheiroMobila(divisao) {
  const base = (divisao.nome || 'divisao').trim().replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_') || 'divisao';
  return `${base}.mobila.json`;
}
