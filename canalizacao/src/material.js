// Lista de material, orçamento e pedidos às outras apps, a partir das redes calculadas. Sem DOM.
import { APARELHOS, AQUECEDORES, TUBOS, temRede } from './catalogo.js';
import { percorrer } from './rede.js';
import { posicaoLigacao } from './pontos.js';
import { divisaoDe } from './geometria.js';

/** Linhas {codigo, grupo, descricao, unidade, quantidade, divisao, preco (null = por preencher), total}. Os preços só vêm do utilizador. */
export function listaMaterial(doc, proj, calc, precos = {}) {
  const cfg = proj.config, mapa = new Map();
  const add = (grupo, codigo, descricao, unidade, q, divisao = null) => {
    if (!(q > 0)) return;
    const k = codigo + '|' + (divisao || '');
    const l = mapa.get(k) || { codigo, grupo, descricao, unidade, quantidade: 0, divisao };
    l.quantidade += q;
    mapa.set(k, l);
  };
  const m = cfg.material, tubo = TUBOS[m].nome, folga = 1 + cfg.folga / 100;
  for (const g of calc.grupos) {
    percorrer(g.trocos, (t) => {
      if (g.rede === 'esgoto') {
        add('Esgoto', `pvc-${t.D}`, `Tubo PVC esgoto ø${t.D}`, 'm', t.L * folga);
        add('Esgoto', `pvc-curva45-${t.D}`, `Curva PVC 45° ø${t.D}`, 'un', t.curvas * 2);
        if (t.filhos.length) add('Esgoto', `pvc-forquilha-${t.D}`, `Forquilha PVC 45° ø${t.D}`, 'un', t.filhos.length - 1);
      } else {
        add('Água', `${m}-${t.D}`, `${tubo} ø${t.D}`, 'm', t.L * folga);
        if (g.rede === 'aq') add('Água', `isolamento-${t.D}`, `Isolamento térmico para tubo ø${t.D}`, 'm', t.L * folga);
        add('Água', `${m}-joelho-${t.D}`, `Joelho 90° ø${t.D} (${m})`, 'un', t.curvas);
        if (t.filhos.length) add('Água', `${m}-te-${t.D}`, `Tê ø${t.D} (${m})`, 'un', t.filhos.length - 1);
        if (t.terminal?.ap) add('Água', `${m}-patere-${t.D}`, `Joelho de parede com rosca ø${t.D} × 1/2"`, 'un', 1);
      }
    });
    // derivações logo à saída da raiz (não contam no coletor, que tem uma saída por tubo)
    if (g.tipo !== 'coletor' && g.trocos.length > 1) {
      const D = Math.max(...g.trocos.map((t) => t.D));
      if (g.rede === 'esgoto') add('Esgoto', `pvc-forquilha-${D}`, `Forquilha PVC 45° ø${D}`, 'un', g.trocos.length - 1);
      else add('Água', `${m}-te-${D}`, `Tê ø${D} (${m})`, 'un', g.trocos.length - 1);
    }
  }
  const saidas = new Map();
  for (const g of calc.grupos.filter((x) => x.tipo === 'coletor')) { const k = g.coletor + '|' + g.rede; saidas.set(k, (saidas.get(k) || 0) + 1); }
  for (const [k, n] of saidas) {
    const [id, rede] = k.split('|'), c = proj.equipamentos.find((e) => e.id === id);
    add('Água', `coletor-${rede}-${n}`, `Coletor de água ${rede === 'af' ? 'fria' : 'quente'} com ${n} ${n === 1 ? 'saída' : 'saídas'} e válvulas`, 'un', 1, c?.divisao);
  }
  for (const id of new Set([...saidas.keys()].map((k) => k.split('|')[0]))) add('Água', 'caixa-coletor', 'Caixa de coletor de encastrar', 'un', 1, proj.equipamentos.find((e) => e.id === id)?.divisao);

  const comAgua = new Set();
  for (const ap of proj.aparelhos) {
    const c = APARELHOS[ap.tipo];
    const pos = c && ['af', 'aq', 'esgoto'].filter((r) => temRede(ap, r)).map((r) => posicaoLigacao(doc, ap, r)).find(Boolean);
    if (!pos) continue;
    const d = pos.divisao;
    for (const r of ['af', 'aq']) if (temRede(ap, r)) comAgua.add(d + '|' + r);
    const n = (temRede(ap, 'af') ? 1 : 0) + (temRede(ap, 'aq') ? 1 : 0);
    if (c.esquadrias) add('Aparelhos', 'torneira-esquadria', 'Torneira de esquadria 1/2"', 'un', Math.min(n, c.esquadrias), d);
    if (c.torneira) add('Aparelhos', 'torneira-maquina', 'Torneira para máquina 3/4"', 'un', n, d);
    if (c.sifao && temRede(ap, 'esgoto')) add('Aparelhos', 'sifao-' + ap.tipo, c.sifao, 'un', 1, d);
  }
  for (const k of comAgua) { const [d, r] = k.split('|'); add('Aparelhos', 'valvula-corte-' + r, `Válvula de corte da divisão (água ${r === 'af' ? 'fria' : 'quente'})`, 'un', 1, d); }

  for (const e of proj.equipamentos) {
    if (!divisaoDe(doc, e.divisao)) continue;
    if (e.tipo === 'entrada') { add('Água', 'corte-geral', 'Torneira de corte geral', 'un', 1); add('Água', 'retencao', 'Válvula de retenção', 'un', 1); }
    if (e.tipo === 'aquecedor') { add('Aparelhos', 'aquecedor-' + e.aquecedor, AQUECEDORES[e.aquecedor]?.nome || e.nome, 'un', 1, e.divisao); add('Água', 'grupo-seguranca', 'Grupo de segurança do aquecimento', 'un', 1, e.divisao); }
    if (e.tipo === 'caixa_pavimento') add('Esgoto', 'caixa-pavimento', 'Caixa de pavimento sifonada', 'un', 1, e.divisao);
    if (e.tipo === 'caixa_visita') add('Esgoto', 'caixa-visita', 'Caixa de visita com tampa', 'un', 1);
  }
  for (const q of calc.quedas) {
    add('Esgoto', `pvc-${q.D}`, `Tubo PVC esgoto ø${q.D}`, 'm', q.L * folga);
    add('Esgoto', `boca-limpeza-${q.D}`, `Boca de limpeza ø${q.D}`, 'un', 1);
    if (q.ventilado) add('Esgoto', `terminal-${q.D}`, `Terminal de ventilação ø${q.D}`, 'un', 1);
  }
  if (cfg.horas > 0) add('Mão de obra', 'mao-de-obra', 'Mão de obra de canalizador', 'h', cfg.horas);

  const ordem = ['Água', 'Esgoto', 'Aparelhos', 'Mão de obra'];
  const linhas = [...mapa.values()].map((l) => {
    const quantidade = l.unidade === 'm' ? Math.ceil(l.quantidade * 10 - 1e-6) / 10 : l.quantidade;
    const preco = l.codigo === 'mao-de-obra' ? (cfg.precoHora > 0 ? cfg.precoHora : null) : precos[l.codigo] ?? null;
    return { ...l, quantidade, preco, total: preco == null ? null : Math.round(quantidade * preco * 100) / 100 };
  }).sort((a, b) => ordem.indexOf(a.grupo) - ordem.indexOf(b.grupo) || a.codigo.localeCompare(b.codigo, 'pt', { numeric: true }) || String(a.divisao).localeCompare(String(b.divisao)));
  const total = Math.round(linhas.reduce((s, l) => s + (l.total || 0), 0) * 100) / 100;
  const iva = Math.round(total * cfg.iva) / 100;
  return { linhas, total, iva, comIva: Math.round((total + iva) * 100) / 100, semPreco: linhas.filter((l) => l.preco == null).length };
}

/** Itens para material.canalizacao (CASA-FORMATO §6.3). */
export const itensOrcamento = (m) => m.linhas.map((l) => ({ codigo: l.codigo, descricao: l.descricao, unidade: l.unidade, quantidade: l.quantidade, categoria: 'canalizacao', grupo: l.grupo, divisao: l.divisao, precoUnit: l.preco, nota: '' }));

/** Tomadas que a Eletricidade tem de prever para as máquinas e para o aquecimento (§6.2). Potências típicas. */
export function pedidosTomadas(doc, proj) {
  const r = [];
  const pedir = (o, nome, potencia, divisao, parede, pos, dedicado, sugestao) => r.push({
    chave: 'tomada-' + o.id, para: 'eletricidade', tipo: 'tomada',
    titulo: `Tomada para ${nome} (${divisaoDe(doc, divisao).nome || divisao}), ${potencia} W`,
    texto: 'Potência típica: confirma na chapa do aparelho. A ligação a 230 V é feita por um eletricista certificado.',
    ref: [], dados: { divisao, parede, pos, potencia, dedicado, sugestao, nome, tipoPonto: 'tomada_tampa' },
  });
  for (const ap of proj.aparelhos) {
    const c = APARELHOS[ap.tipo];
    if (!c?.potencia) continue;
    const rede = temRede(ap, 'af') ? 'af' : 'esgoto', p = temRede(ap, rede) && posicaoLigacao(doc, ap, rede);
    if (p) pedir(ap, ap.nome, c.potencia, p.divisao, p.parede, { ...p.pos, z: Math.max(p.pos.z, 600) + 300 }, true, 'maquinas');
  }
  for (const e of proj.equipamentos) {
    const a = e.tipo === 'aquecedor' && AQUECEDORES[e.aquecedor];
    if (a?.potencia && divisaoDe(doc, e.divisao)) pedir(e, a.nome, a.potencia, e.divisao, null, e.pos, !!a.dedicado, 'maquinas');
  }
  return r;
}
