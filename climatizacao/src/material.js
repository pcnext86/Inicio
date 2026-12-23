// Lista de material a partir do projeto. Os preços são só os que o utilizador escreve (nunca inventados).
import { divisaoDe, perimetro } from './geometria.js';
import { APP } from './projeto.js';

const mm = (d) => (typeof d === 'number' ? `Ø${d} mm` : d);

export function listaMaterial(doc) {
  const itens = new Map(), cl = doc.clima || {}, eqs = cl.equipamentos || [], tbs = cl.tubagens || [];
  const add = (codigo, descricao, unidade, quantidade, divisao, grupo, nota = '') => {
    if (!(quantidade > 0)) return;
    const k = codigo + '|' + (divisao || ''), v = itens.get(k);
    if (v) v.quantidade += quantidade; else itens.set(k, { codigo, descricao, unidade, quantidade, categoria: 'climatizacao', divisao: divisao || null, grupo, nota });
  };
  const cod = (s) => 'clima-' + String(s).toLowerCase().replace(/"/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const F = 1.1; // folga de 10 % em tubos e cabos
  for (const e of eqs) {
    // A unidade exterior pode estar presa à parede de outra divisão: o material conta para a divisão servida.
    const d = e.divisao, kw = e.modelo?.kw;
    switch (e.tipo) {
      case 'split_interior': add(cod('split ' + kw), `Ar condicionado split ${String(kw).replace(".", ",")} kW (${e.modelo.btu} BTU), interior + exterior`, 'un', 1, d, 'Equipamento'); break;
      case 'split_exterior': {
        const s = eqs.find((x) => e.liga?.includes(x.id))?.divisao || d;
        add('clima-suporte-ext', 'Suporte com apoios antivibráticos para unidade exterior', 'un', 1, s, 'Instalação do AC');
        add('clima-corte-local', 'Interruptor de corte local IP65', 'un', 1, s, 'Instalação do AC'); break;
      }
      case 'radiador': add(cod('radiador elemento'), 'Elemento de radiador de alumínio, 600 mm', 'un', e.elementos, d, 'Equipamento'); add('clima-kit-radiador', 'Kit de radiador: válvula termostática, detentor, purgador e suportes', 'un', 1, d, 'Hidráulica'); break;
      case 'radiador_eletrico': case 'toalheiro': add(cod(e.tipo + ' ' + e.potenciaEletrica), `${e.nome}, com termóstato`, 'un', 1, d, 'Equipamento'); break;
      case 'piso_radiante':
        add('clima-placa-piso', 'Placa isolante com pitões para piso radiante', 'm²', e.areaUtil * 1.05, d, 'Piso radiante');
        add('clima-banda', 'Banda perimetral', 'm', perimetro(divisaoDe(doc, d)) * 1.05, d, 'Piso radiante');
        add('clima-termostato', 'Termóstato de ambiente', 'un', 1, d, 'Piso radiante');
        add('clima-atuador', 'Atuador eletrotérmico', 'un', e.circuitos, d, 'Piso radiante'); break;
      case 'coletor': add(cod('coletor ' + e.saidas), `Coletor de ${e.saidas} saídas com caixa e caudalímetros`, 'un', 1, d, 'Hidráulica'); break;
      case 'bomba_calor': add(cod('bomba calor ' + e.potenciaTermica.aquecimento / 1000), `Bomba de calor ar-água ${e.potenciaTermica.aquecimento / 1000} kW`, 'un', 1, d, 'Equipamento'); add('clima-kit-gerador', 'Kit hidráulico: vaso de expansão, filtro, válvulas de corte e de segurança', 'un', 1, d, 'Hidráulica'); break;
      case 'caldeira': add(cod('caldeira ' + e.potenciaTermica.aquecimento / 1000), `Caldeira mural de condensação ${e.potenciaTermica.aquecimento / 1000} kW`, 'un', 1, d, 'Equipamento'); add('clima-kit-gerador', 'Kit hidráulico: vaso de expansão, filtro, válvulas de corte e de segurança', 'un', 1, d, 'Hidráulica'); break;
      case 'vmc': add(cod('vmc ' + e.caudal), `Central de VMC de fluxo simples, ${e.caudal} m³/h`, 'un', 1, d, 'Ventilação'); break;
      case 'boca_vmc': add(cod('boca ' + e.funcao + ' ' + e.caudal), e.nome, 'un', 1, d, 'Ventilação'); break;
      case 'extrator': add(cod('extrator ' + e.caudal), `${e.nome}, com válvula antirretorno`, 'un', 1, d, 'Ventilação'); break;
      case 'desumidificador': add(cod('desum ' + e.litrosDia), e.nome, 'un', 1, d, 'Equipamento'); break;
      default:
    }
  }
  for (const t of tbs) {
    const L = t.comprimento * F, d = t.divisao || eqs.find((e) => e.id === t.de)?.divisao || null;
    switch (t.tipo) {
      case 'frigorifica': add(cod('cobre ' + t.diametro), `Tubo de cobre frigorífico isolado ${t.diametro}`, 'm', L, d, 'Instalação do AC'); add('clima-calha', 'Calha para tubagem de AC', 'm', L, d, 'Instalação do AC'); add('clima-instalacao-ac', 'Instalação e arranque do AC por técnico certificado (gases fluorados)', 'serviço', 1, d, 'Mão de obra'); break;
      case 'cabo_interligacao': add(cod('cabo ' + t.diametro), `Cabo de interligação ${t.diametro} mm²`, 'm', L, d, 'Instalação do AC'); break;
      case 'condensados': add(cod('condensados ' + t.diametro), `Tubo de condensados ${mm(t.diametro)}`, 'm', L, d, 'Instalação do AC'); if (t.bomba) add('clima-bomba-cond', 'Bomba de condensados', 'un', 1, d, 'Instalação do AC'); break;
      case 'agua_ida': case 'agua_retorno': add(cod('multicamada ' + t.diametro), `Tubo multicamada ${mm(t.diametro)} com isolamento`, 'm', L, d, 'Hidráulica'); break;
      case 'piso_radiante': add('clima-tubo-piso-16', 'Tubo para piso radiante Ø16 mm', 'm', L, d, 'Piso radiante'); break;
      case 'conduta': add(cod('conduta ' + t.diametro), `Conduta ${mm(t.diametro)}`, 'm', L, d, 'Ventilação'); if (t.para === 'exterior') add('clima-grelha-ext', 'Grelha exterior com rede', 'un', 1, d, 'Ventilação'); break;
      default:
    }
  }
  return [...itens.values()].map((i) => ({ ...i, quantidade: i.unidade === 'un' || i.unidade === 'serviço' ? Math.ceil(i.quantidade - 1e-9) : Math.ceil(i.quantidade * 10 - 1e-9) / 10 }));
}

export function orcamento(doc) {
  const ext = doc.extensoes?.[APP] || {}, precos = ext.precos || {}, iva = Number.isFinite(+ext.iva) && ext.iva != null ? +ext.iva : 23;
  const porCod = new Map();
  for (const i of listaMaterial(doc)) { const v = porCod.get(i.codigo); if (v) v.quantidade = Math.round((v.quantidade + i.quantidade) * 10) / 10; else porCod.set(i.codigo, { ...i, divisao: null }); }
  const linhas = [...porCod.values()].map((l) => { const p = precos[l.codigo]; const preco = p == null || p === '' || !Number.isFinite(+p) ? null : +p; return { ...l, preco, total: preco == null ? null : preco * l.quantidade }; })
    .sort((a, b) => a.grupo.localeCompare(b.grupo) || a.descricao.localeCompare(b.descricao));
  const sub = linhas.reduce((s, l) => s + (l.total || 0), 0);
  return { linhas, subtotal: sub, iva, valorIva: (sub * iva) / 100, total: sub * (1 + iva / 100), semPreco: linhas.filter((l) => l.preco == null).length };
}
export function csv(doc) {
  const n = (x) => (x == null ? '' : String(Math.round(x * 100) / 100).replace('.', ',')), q = (s) => { let t = String(s ?? ''); if (/^[=+\-@]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; };
  const o = orcamento(doc);
  const l = [['Grupo', 'Código', 'Descrição', 'Quantidade', 'Unidade', 'Preço s/ IVA (€)', 'Total s/ IVA (€)'].map(q).join(';')];
  for (const i of o.linhas) l.push([q(i.grupo), q(i.codigo), q(i.descricao), n(i.quantidade), q(i.unidade), n(i.preco), n(i.total)].join(';'));
  l.push(['', '', q('Subtotal'), '', '', '', n(o.subtotal)].join(';'), ['', '', q(`IVA ${o.iva} %`), '', '', '', n(o.valorIva)].join(';'), ['', '', q('Total'), '', '', '', n(o.total)].join(';'));
  if (o.semPreco) l.push(['', '', q(`Atenção: ${o.semPreco} linha(s) sem preço`), '', '', '', ''].join(';'));
  return '\uFEFF' + l.join('\r\n') + '\r\n';
}
