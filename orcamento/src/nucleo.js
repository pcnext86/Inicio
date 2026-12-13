// Núcleo do Orçamento e obras (sem DOM, testável no Node).
// Lê o casa.json, junta o material de todas as apps, aplica preços por loja e gera as tarefas pela ordem certa.
// Só escreve em extensoes.orcamento: tudo o resto é preservado tal como está no disco.

export const APP = 'orcamento';
export const VERSAO_APP = '0.2.0';
export const ATUALIZADO_POR = `Orçamento e obras ${VERSAO_APP}`;
export const VERSAO_FORMATO = 1;

// Obras pela ordem em que se fazem. Canalização e eletricidade vêm sempre antes dos acabamentos e dos móveis.
export const FASES = [
  { id: 'canalizacao', nome: 'Canalização', ordem: 1 },
  { id: 'eletricidade', nome: 'Eletricidade', ordem: 2 },
  { id: 'climatizacao', nome: 'Climatização', ordem: 3 },
  { id: 'solar', nome: 'Solar', ordem: 4 },
  { id: 'paredes', nome: 'Paredes e teto', ordem: 5 },
  { id: 'pavimento', nome: 'Pavimento', ordem: 6 },
  { id: 'portas', nome: 'Portas e janelas', ordem: 7 },
  { id: 'moveis', nome: 'Móveis', ordem: 8 },
  { id: 'decoracao', nome: 'Decoração', ordem: 9 },
];
export const FASE = Object.fromEntries(FASES.map((f) => [f.id, f]));

export const ESTADOS = { por_fazer: 'Por fazer', em_curso: 'Em curso', feito: 'Feito' };

const NOMES_PONTO = {
  tomada: 'Tomada', tomada_tampa: 'Tomada com tampa', torre_tomadas: 'Torre de tomadas', bloco_tomadas: 'Bloco de tomadas',
  interruptor: 'Interruptor', luz_teto: 'Luz de teto', luz_parede: 'Aplique de parede', spot: 'Spot', fita_led: 'Fita LED',
  fonte_24v: 'Fonte 24 V', rede: 'Tomada de rede (RJ45)', coaxial: 'Tomada coaxial (TV)', passa_cabos: 'Passa-cabos', outro: 'Outro ponto elétrico',
};
const NOMES_AGUA = { agua_fria: 'Ponto de água fria', agua_quente: 'Ponto de água quente', esgoto: 'Ponto de esgoto', gas: 'Ponto de gás' };
const NOMES_MOVEL = {
  armario: 'Armário', roupeiro: 'Roupeiro', gaveteiro: 'Gaveteiro', mesa: 'Mesa', estante: 'Estante', cama: 'Cama',
  sofa: 'Sofá', eletrodomestico: 'Eletrodoméstico', outro: 'Móvel',
};
const NOMES_ABERTURA = { porta: 'Porta', janela: 'Janela', vao: 'Vão' };

// ---------- leitura ----------

export function lerCasa(texto) {
  let casa;
  try { casa = JSON.parse(texto); } catch (e) { throw new Error('O ficheiro não é JSON válido: ' + e.message); }
  if (!casa || typeof casa !== 'object' || casa.formato !== 'casa') throw new Error('Não é um ficheiro casa.json (falta "formato": "casa").');
  const versao = Number.isInteger(casa.versao) ? casa.versao : 1;
  const soLeitura = versao > VERSAO_FORMATO;
  return { casa, soLeitura, aviso: soLeitura ? `O ficheiro é da versão ${versao} do formato e esta app só conhece até à ${VERSAO_FORMATO}. Abre só para leitura e não grava.` : null };
}

export function dadosVazios() {
  return { lojas: [], precos: {}, escolha: {}, ajustes: {}, extras: [], tarefas: {}, tarefasExtra: [], revisaoPropria: 0 };
}

// Os dados próprios da app, sempre com todas as chaves (campos desconhecidos de versões futuras mantêm-se).
export function meusDados(casa) {
  const e = casa?.extensoes?.[APP];
  const d = { ...dadosVazios(), ...(e && typeof e === 'object' ? structuredClone(e) : {}) };
  for (const k of ['precos', 'escolha', 'ajustes', 'tarefas']) if (!d[k] || typeof d[k] !== 'object' || Array.isArray(d[k])) d[k] = {};
  for (const k of ['lojas', 'extras', 'tarefasExtra']) if (!Array.isArray(d[k])) d[k] = [];
  return d;
}

// ---------- geometria das divisões ----------

export function areaM2(contorno) {
  if (!Array.isArray(contorno) || contorno.length < 3) return 0;
  let s = 0;
  for (let i = 0; i < contorno.length; i++) {
    const [x1, y1] = contorno[i];
    const [x2, y2] = contorno[(i + 1) % contorno.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2 / 1e6;
}

export function perimetroM(contorno) {
  if (!Array.isArray(contorno) || contorno.length < 2) return 0;
  let s = 0;
  for (let i = 0; i < contorno.length; i++) {
    const [x1, y1] = contorno[i];
    const [x2, y2] = contorno[(i + 1) % contorno.length];
    s += Math.hypot(x2 - x1, y2 - y1);
  }
  return s / 1000;
}

const r2 = (n) => Math.round(n * 100) / 100;

// ---------- material ----------
// Cada linha: { chave, nome, obra, divisao, unidade, quantidade, origem, detalhe }
// A chave é estável (vem dos ids do casa.json) para os preços não se perderem quando outra app grava.

// Obra de cada linha de material publicada pelas apps (CASA-FORMATO.md §6.3).
const OBRA_APP = { canalizacao: 'canalizacao', eletricidade: 'eletricidade', climatizacao: 'climatizacao', solar: 'solar', mobila: 'moveis', 'mobila-vr': 'moveis', decorador: 'decoracao' };
function obraDe(app, i) {
  if (app === 'decorador') { const g = `${i.grupo ?? ''} ${i.descricao ?? ''}`; if (/pavimento|rodap/i.test(g)) return 'pavimento'; if (/tinta|pintura|papel de parede|parede/i.test(g)) return 'paredes'; }
  return OBRA_APP[app] ?? 'decoracao';
}
/** Apps que publicaram a sua lista de material em casa.material (as linhas dessas apps substituem as estimativas desta app). */
export function appsComMaterial(casa) {
  return new Set(Object.entries(casa?.material ?? {}).filter(([a, m]) => OBRA_APP[a] && Array.isArray(m?.itens) && m.itens.length).map(([a]) => a));
}

export function juntarMaterial(casa, dados = meusDados(casa)) {
  const linhas = [];
  const add = (l) => linhas.push({ detalhe: '', ...l });
  const nomeDiv = nomesDivisoes(casa);
  const publicou = appsComMaterial(casa);
  const temMat = (o) => publicou.has(o?.origem?.app);

  // Material publicado pelas próprias apps (quantidades delas; preço só se o utilizador o escreveu lá)
  const usadas = new Set();
  for (const app of publicou) {
    const m = casa.material[app];
    for (const i of m.itens) {
      const div = i.divisao && (casa.divisoes ?? []).find((d) => d.id === i.divisao || d.nome === i.divisao);
      let k = `mat:${app}:${i.codigo || String(i.descricao).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50)}${div ? ':' + div.id : ''}`;
      for (let n = 2; usadas.has(k); n++) k = k.replace(/#\d+$/, '') + '#' + n;
      usadas.add(k);
      add({ chave: k, nome: i.descricao, obra: obraDe(app, i), divisao: div ? div.id : null, unidade: i.unidade || 'un', quantidade: numOuNull(i.quantidade), origem: app,
        detalhe: [i.grupo, i.nota].filter(Boolean).join(' · '), precoApp: Number.isFinite(+i.precoUnit) && i.precoUnit !== null && i.precoUnit !== '' ? +i.precoUnit : null });
    }
  }

  // Canalização (agua.pontos), agrupado por divisão, tipo e diâmetro
  const grupos = new Map();
  for (const p of casa?.agua?.pontos ?? []) {
    if (temMat(p)) continue;
    const k = `agua:${p.divisao ?? '-'}:${p.tipo ?? 'outro'}:${p.diametro ?? '-'}`;
    const g = grupos.get(k) ?? { chave: k, nome: (NOMES_AGUA[p.tipo] ?? 'Ponto de água') + (p.diametro ? ` ø${p.diametro} mm` : ''), obra: 'canalizacao', divisao: p.divisao ?? null, unidade: 'un', quantidade: 0, origem: p.origem?.app ?? '?' };
    g.quantidade += 1;
    grupos.set(k, g);
  }
  grupos.forEach(add);

  // Eletricidade: pontos (de todas as apps), agrupados por divisão e tipo
  grupos.clear();
  for (const p of casa?.eletrico?.pontos ?? []) {
    if (temMat(p)) continue;
    const tipo = p.tipo ?? 'outro';
    if (tipo === 'fita_led') {
      const k = `ele:${p.divisao ?? '-'}:fita_led`;
      const g = grupos.get(k) ?? { chave: k, nome: 'Fita LED', obra: 'eletricidade', divisao: p.divisao ?? null, unidade: 'm', quantidade: 0, origem: p.origem?.app ?? '?' };
      g.quantidade = r2(g.quantidade + (Number(p.comprimento) || 0) / 1000);
      grupos.set(k, g);
      continue;
    }
    let sufixo = '';
    let nome = NOMES_PONTO[tipo] ?? 'Ponto elétrico';
    if (p.modulos && typeof p.modulos === 'object') {
      const m = p.modulos;
      sufixo = `:${m.tomada ?? 0}-${m.rede ?? 0}-${m.coaxial ?? 0}`;
      const partes = [];
      if (m.tomada) partes.push(`${m.tomada} tomada${m.tomada > 1 ? 's' : ''}`);
      if (m.rede) partes.push(`${m.rede} RJ45`);
      if (m.coaxial) partes.push(`${m.coaxial} coaxial`);
      if (partes.length) nome += ` (${partes.join(', ')})`;
    }
    if (tipo === 'fonte_24v' && p.potencia) { sufixo += `:${p.potencia}`; nome += ` ${p.potencia} W`; }
    const k = `ele:${p.divisao ?? '-'}:${tipo}${sufixo}`;
    const g = grupos.get(k) ?? { chave: k, nome, obra: 'eletricidade', divisao: p.divisao ?? null, unidade: 'un', quantidade: 0, origem: p.origem?.app ?? '?' };
    // torres e blocos: "quantidade" são os módulos, não o número de torres
    g.quantidade += (p.modulos ? 1 : (Number.isInteger(p.quantidade) && p.quantidade > 0 ? p.quantidade : 1));
    grupos.set(k, g);
  }
  grupos.forEach(add);

  // Quadros e disjuntores (circuitos)
  for (const q of publicou.has('eletricidade') ? [] : casa?.eletrico?.quadros ?? []) {
    add({ chave: `ele:quadro:${q.id}`, nome: q.nome ? `Quadro elétrico: ${q.nome}` : 'Quadro elétrico', obra: 'eletricidade', divisao: q.divisao ?? null, unidade: 'un', quantidade: 1, origem: q.origem?.app ?? '?' });
  }
  grupos.clear();
  for (const c of publicou.has('eletricidade') ? [] : casa?.eletrico?.circuitos ?? []) {
    if (!c.disjuntor) continue;
    const k = `ele:disjuntor:${c.disjuntor}`;
    const g = grupos.get(k) ?? { chave: k, nome: `Disjuntor ${c.disjuntor} A`, obra: 'eletricidade', divisao: null, unidade: 'un', quantidade: 0, origem: c.origem?.app ?? '?', detalhe: '' };
    g.quantidade += 1;
    g.detalhe = [g.detalhe, c.nome].filter(Boolean).join(', ');
    grupos.set(k, g);
  }
  grupos.forEach(add);
  grupos.clear();
  for (const c of publicou.has('eletricidade') ? [] : casa?.eletrico?.circuitos ?? []) {
    if (!c.seccao) continue;
    const k = `ele:cabo:${c.seccao}`;
    if (!grupos.has(k)) grupos.set(k, { chave: k, nome: `Cabo ${String(c.seccao).replace(".", ",")} mm² (metros a confirmar)`, obra: 'eletricidade', divisao: null, unidade: 'm', quantidade: null, origem: c.origem?.app ?? '?' });
  }
  grupos.forEach(add);

  // Acabamentos e portas/janelas (divisões da app de planta)
  const aberturasVistas = new Set();
  for (const d of casa?.divisoes ?? []) {
    const area = r2(areaM2(d.contorno));
    const per = perimetroM(d.contorno);
    const pe = (Number(d.peDireito) || 2600) / 1000;
    let vaos = 0;
    let portas = 0;
    for (const par of d.paredes ?? []) {
      for (const a of par.aberturas ?? []) {
        vaos += ((Number(a.largura) || 0) / 1000) * ((Number(a.altura) || 0) / 1000);
        if (a.tipo === 'porta' || a.tipo === 'vao') portas += (Number(a.largura) || 0) / 1000;
        // a mesma porta pode aparecer nas duas divisões: conta uma vez (pelo id da planta, se houver)
        const unico = a.planta ? `planta:${a.planta}` : a.id;
        if (aberturasVistas.has(unico)) continue;
        aberturasVistas.add(unico);
        const k = `aber:${unico}`;
        add({ chave: k, nome: `${NOMES_ABERTURA[a.tipo] ?? 'Abertura'} ${a.largura ?? '?'}×${a.altura ?? '?'} mm`, obra: 'portas', divisao: d.id, unidade: 'un', quantidade: 1, origem: d.origem?.app ?? 'planta' });
      }
    }
    if (!area) continue;
    add({ chave: `acab:${d.id}:pavimento`, nome: d.exterior ? 'Pavimento exterior' : 'Pavimento', obra: 'pavimento', divisao: d.id, unidade: 'm²', quantidade: area, origem: 'planta' });
    add({ chave: `acab:${d.id}:rodape`, nome: 'Rodapé', obra: 'pavimento', divisao: d.id, unidade: 'm', quantidade: r2(Math.max(0, per - portas)), origem: 'planta' });
    if (!d.exterior) {
      add({ chave: `acab:${d.id}:paredes`, nome: 'Pintura de paredes', obra: 'paredes', divisao: d.id, unidade: 'm²', quantidade: r2(Math.max(0, per * pe - vaos)), origem: 'planta' });
      add({ chave: `acab:${d.id}:teto`, nome: 'Pintura de teto', obra: 'paredes', divisao: d.id, unidade: 'm²', quantidade: area, origem: 'planta' });
    }
  }

  // Móveis (Mobila, Decorador e outras apps): um por móvel
  for (const m of casa?.moveis ?? []) {
    if (temMat(m)) continue;
    const dim = m.dim ? ` ${m.dim.l}×${m.dim.p}×${m.dim.a} mm` : '';
    add({
      chave: `mov:${m.id}`, nome: (m.nome || NOMES_MOVEL[m.tipo] || 'Móvel') + dim, obra: 'moveis', divisao: m.divisao ?? null,
      unidade: 'un', quantidade: 1, origem: m.origem?.app ?? '?', detalhe: m.acabamento ?? '',
    });
  }

  // Chapas da Mobila: os materiais que cada projeto usa. O número de chapas vem do corte da Mobila, por isso fica por preencher.
  for (const [pid, info] of Object.entries(publicou.has('mobila') ? {} : casa?.extensoes?.mobila?.projetos ?? {})) {
    const proj = info?.projeto;
    if (!proj) continue;
    const usados = new Set();
    for (const mod of proj.modules ?? []) for (const k of ['matCarc', 'matFront', 'matBack', 'matDrawer']) if (mod[k]) usados.add(mod[k]);
    const movelDoProjeto = (casa.moveis ?? []).find((m) => m.origem?.app === 'mobila' && m.origem?.projeto === pid);
    for (const mat of proj.materials ?? []) {
      if (!usados.has(mat.id)) continue;
      add({
        chave: `chapa:${pid}:${mat.id}`, nome: `Chapa ${mat.name}${mat.sheetL ? ` ${mat.sheetL}×${mat.sheetW} mm` : ''}`, obra: 'moveis',
        divisao: movelDoProjeto?.divisao ?? null, unidade: 'chapa', quantidade: null, origem: 'mobila', detalhe: `Projeto ${info.nome ?? proj.name ?? pid} (nº de chapas: ver o corte na Mobila)`,
      });
    }
  }

  // Itens acrescentados à mão nesta app
  for (const x of dados.extras ?? []) {
    add({ chave: `extra:${x.id}`, nome: x.nome || 'Item', obra: FASE[x.obra] ? x.obra : 'decoracao', divisao: x.divisao ?? null, unidade: x.unidade || 'un', quantidade: numOuNull(x.quantidade), origem: APP, extra: true });
  }

  // Ajustes do utilizador (quantidade corrigida, comprado, excluído)
  for (const l of linhas) {
    const a = dados.ajustes?.[l.chave];
    l.quantidadeCalculada = l.quantidade;
    if (a && a.quantidade != null && a.quantidade !== '') l.quantidade = numOuNull(a.quantidade);
    l.comprado = !!a?.comprado;
    l.excluido = !!a?.excluido;
    l.nomeDivisao = l.divisao ? (nomeDiv[l.divisao] ?? l.divisao) : 'Geral';
  }
  return linhas;
}

function numOuNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export function nomesDivisoes(casa) {
  return Object.fromEntries((casa?.divisoes ?? []).map((d) => [d.id, d.nome || d.id]));
}

// ---------- preços ----------

// Preço a usar: o da loja escolhida; se não houver escolha, o mais barato que o utilizador escreveu. Nunca inventa.
export function precoDe(dados, chave) {
  const p = dados.precos?.[chave] ?? {};
  const validos = Object.entries(p).filter(([loja, v]) => Number.isFinite(v?.preco) && dados.lojas.some((l) => l.id === loja));
  const escolhida = dados.escolha?.[chave];
  if (escolhida && Number.isFinite(p[escolhida]?.preco)) return { loja: escolhida, preco: p[escolhida].preco, escolhida: true };
  if (!validos.length) return null;
  validos.sort((a, b) => a[1].preco - b[1].preco);
  return { loja: validos[0][0], preco: validos[0][1].preco, escolhida: false };
}

export function calcular(casa, dados) {
  const linhas = juntarMaterial(casa, dados);
  const porDivisao = {};
  const porObra = {};
  const tot = { total: 0, semPreco: 0, semQuantidade: 0, comprado: 0, porComprar: 0 };
  for (const l of linhas) {
    const p = precoDe(dados, l.chave) ?? (l.precoApp != null ? { loja: null, preco: l.precoApp, escolhida: false } : null);
    l.preco = p?.preco ?? null;
    l.loja = p?.loja ?? null;
    l.lojaEscolhida = p?.escolhida ?? false;
    l.subtotal = l.preco != null && l.quantidade != null ? Math.round(l.preco * l.quantidade * 100) / 100 : null;
    if (l.excluido) continue;
    if (l.quantidade == null) tot.semQuantidade++;
    if (l.preco == null) tot.semPreco++;
    if (l.subtotal == null) continue;
    tot.total += l.subtotal;
    if (l.comprado) tot.comprado += l.subtotal; else tot.porComprar += l.subtotal;
    const kd = l.divisao ?? '';
    porDivisao[kd] = (porDivisao[kd] ?? 0) + l.subtotal;
    porObra[l.obra] = (porObra[l.obra] ?? 0) + l.subtotal;
  }
  for (const o of [porDivisao, porObra, tot]) for (const k in o) o[k] = Math.round(o[k] * 100) / 100;
  return { linhas, porDivisao, porObra, totais: tot };
}

// Lista de compras: só o que falta comprar, agrupado pela loja (escolhida ou a mais barata).
export function listaCompras(casa, dados) {
  const { linhas } = calcular(casa, dados);
  const lojaNome = Object.fromEntries(dados.lojas.map((l) => [l.id, l.nome]));
  const grupos = new Map();
  for (const l of linhas) {
    if (l.excluido || l.comprado) continue;
    const nome = l.loja ? lojaNome[l.loja] : 'Sem loja (falta preço)';
    if (!grupos.has(nome)) grupos.set(nome, []);
    grupos.get(nome).push(l);
  }
  return [...grupos.entries()].map(([loja, itens]) => ({ loja, itens, total: Math.round(itens.reduce((s, l) => s + (l.subtotal ?? 0), 0) * 100) / 100 }));
}

export function csvCompras(casa, dados) {
  const esc = (v) => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const num = (n) => (n == null ? '' : String(n).replace('.', ','));
  const out = [['Loja', 'Item', 'Divisão', 'Obra', 'Quantidade', 'Unidade', 'Preço unitário (€)', 'Subtotal (€)'].join(';')];
  for (const g of listaCompras(casa, dados)) {
    for (const l of g.itens) out.push([g.loja, l.nome, l.nomeDivisao, FASE[l.obra]?.nome, num(l.quantidade), l.unidade, num(l.preco), num(l.subtotal)].map(esc).join(';'));
  }
  return '﻿' + out.join('\r\n') + '\r\n';
}

// ---------- tarefas ----------

// Uma tarefa por divisão e por obra que tenha material, mais as tarefas acrescentadas à mão.
export function gerarTarefas(casa, dados) {
  const linhas = juntarMaterial(casa, dados).filter((l) => !l.excluido);
  const nomeDiv = nomesDivisoes(casa);
  const mapa = new Map();
  for (const l of linhas) {
    const id = `t:${l.divisao ?? 'geral'}:${l.obra}`;
    if (!mapa.has(id)) mapa.set(id, { id, divisao: l.divisao ?? null, fase: l.obra, nome: `${FASE[l.obra].nome} – ${l.divisao ? (nomeDiv[l.divisao] ?? l.divisao) : 'Geral'}`, itens: 0, auto: true });
    mapa.get(id).itens++;
  }
  for (const t of dados.tarefasExtra ?? []) {
    mapa.set(`tx:${t.id}`, { id: `tx:${t.id}`, divisao: t.divisao ?? null, fase: FASE[t.fase] ? t.fase : 'decoracao', nome: t.nome || 'Tarefa', itens: 0, auto: false });
  }
  const lista = [...mapa.values()].map((t) => {
    const e = dados.tarefas?.[t.id] ?? {};
    return { ...t, estado: ESTADOS[e.estado] ? e.estado : 'por_fazer', inicio: e.inicio ?? '', fim: e.fim ?? '', nota: e.nota ?? '', nomeDivisao: t.divisao ? (nomeDiv[t.divisao] ?? t.divisao) : 'Geral' };
  });
  const ordemDiv = Object.keys(nomeDiv);
  lista.sort((a, b) => FASE[a.fase].ordem - FASE[b.fase].ordem
    || (a.divisao == null ? -1 : ordemDiv.indexOf(a.divisao)) - (b.divisao == null ? -1 : ordemDiv.indexOf(b.divisao))
    || a.nome.localeCompare(b.nome, 'pt'));
  for (const t of lista) t.bloqueadaPor = bloqueios(t, lista);
  return lista;
}

// Tarefas de fases anteriores, na mesma divisão ou gerais, que ainda não estão feitas.
export function bloqueios(t, lista) {
  const ordem = FASE[t.fase].ordem;
  return lista.filter((o) => o !== t && FASE[o.fase].ordem < ordem && o.estado !== 'feito'
    && (o.divisao === t.divisao || o.divisao == null || t.divisao == null)).map((o) => o.nome);
}

// Avisos de datas fora de ordem (uma fase a começar antes de a anterior acabar).
export function avisosDatas(lista) {
  const avisos = [];
  for (const t of lista) {
    if (!t.inicio) continue;
    for (const o of lista) {
      if (o === t || FASE[o.fase].ordem >= FASE[t.fase].ordem) continue;
      if (!(o.divisao === t.divisao || o.divisao == null || t.divisao == null)) continue;
      if (o.fim && o.fim > t.inicio) avisos.push(`"${t.nome}" começa a ${t.inicio}, antes de acabar "${o.nome}" (${o.fim}).`);
    }
    if (t.fim && t.fim < t.inicio) avisos.push(`"${t.nome}" acaba antes de começar.`);
  }
  return avisos;
}

// ---------- gravar ----------

// Junta os dados desta app com a versão mais recente do disco. Só mexe em extensoes.orcamento e nos campos de revisão.
// Devolve { texto, casa } pronto a gravar, ou lança erro se não puder gravar.
export function fundirParaGravar(textoDisco, meus, agora = new Date()) {
  const { casa, soLeitura, aviso } = lerCasa(textoDisco);
  if (soLeitura) throw new Error(aviso);
  const atual = casa.extensoes?.[APP];
  const base = meus._revisaoLida ?? 0;
  const conflito = atual && (atual.revisaoPropria ?? 0) > base;
  const novo = structuredClone(meus);
  delete novo._revisaoLida;
  if (conflito) Object.assign(novo, fundirMeus(atual, novo));
  delete novo._apagados;
  novo.revisaoPropria = Math.max(atual?.revisaoPropria ?? 0, base) + 1;
  novo.versaoApp = VERSAO_APP;
  if (!casa.extensoes || typeof casa.extensoes !== 'object') casa.extensoes = {};
  casa.extensoes[APP] = novo;
  casa.revisao = (Number.isInteger(casa.revisao) ? casa.revisao : 0) + 1;
  casa.atualizado = agora.toISOString();
  casa.atualizadoPor = ATUALIZADO_POR;
  return { casa, texto: JSON.stringify(casa, null, 2) + '\n', conflito: !!conflito };
}

// Outra cópia desta app gravou entretanto: junta por chave (o que mudei aqui ganha, o resto fica).
function fundirMeus(disco, meus) {
  const r = { ...disco, ...meus };
  for (const k of ['precos', 'escolha', 'ajustes', 'tarefas']) r[k] = { ...(disco[k] ?? {}), ...(meus[k] ?? {}) };
  for (const k of ['lojas', 'extras', 'tarefasExtra']) {
    const ids = new Set((meus[k] ?? []).map((x) => x.id));
    r[k] = [...(meus[k] ?? []), ...(disco[k] ?? []).filter((x) => !ids.has(x.id) && !(meus._apagados ?? []).includes(x.id))];
  }
  return r;
}

export function novoId(prefixo) {
  return `${prefixo}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export const euro = (n) => (n == null ? '—' : n.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR' }));
export const numPT = (n) => (n == null ? '?' : n.toLocaleString('pt-PT', { maximumFractionDigits: 2 }));
