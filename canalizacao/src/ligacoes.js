// ligacoes.js — comunicação entre as apps da casa (CASA-FORMATO.md §6).
// Ficheiro IGUAL em todas as apps: mudar aqui e copiar para as outras.
// Sem dependências; funciona no navegador, no Electron e no Android (Capacitor).
//
// Três peças, todas dentro do casa.json (secções opcionais, a `versao` do formato não muda):
//  1. ligacoes.apps.<app>.vistos  – o que esta app já viu das outras (impressão digital por objeto).
//     Ao abrir, a app compara com o disco e mostra "A Planta mudou a cozinha. Atualizar?".
//  2. ligacoes.pedidos[]          – pedidos de uma app a outra (ex.: Climatização → Eletricidade: circuito dedicado).
//  3. material.<app>              – material e quantidades de cada app, para o Orçamento.

export const LIGACOES_VERSAO = 1;

export const NOMES = {
  planta: 'Planta', mobila: 'Mobila', 'mobila-vr': 'Mobila VR', decorador: 'Decorador', eletricidade: 'Eletricidade',
  canalizacao: 'Canalização', climatizacao: 'Climatização', solar: 'Solar', orcamento: 'Orçamento', galeria: 'Galeria',
  mapa: 'Mapa', casa3d: 'Casa 3D',
};
export const nomeApp = (a) => NOMES[a] || a || '?';

// Quem segue quem: só estas fontes aparecem no aviso de cada app (as outras ficam no "ver tudo").
export const SEGUE = {
  planta: ['mapa'],
  mobila: ['planta', 'decorador', 'eletricidade', 'canalizacao'],
  'mobila-vr': ['planta', 'mobila', 'decorador'],
  decorador: ['planta', 'mobila', 'eletricidade', 'climatizacao'],
  eletricidade: ['planta', 'mobila', 'decorador', 'canalizacao', 'climatizacao', 'solar'],
  canalizacao: ['planta', 'mobila', 'decorador', 'climatizacao'],
  climatizacao: ['planta', 'eletricidade', 'decorador'],
  solar: ['planta', 'mapa', 'eletricidade', 'canalizacao', 'climatizacao'],
  orcamento: ['planta', 'mobila', 'decorador', 'eletricidade', 'canalizacao', 'climatizacao', 'solar'],
  galeria: ['planta', 'mobila', 'decorador', 'eletricidade', 'canalizacao', 'climatizacao', 'solar', 'orcamento'],
};

// Campos calculados (qualquer app os recalcula) não contam como alteração.
const IGNORAR = new Set(['posPlanta', 'atualizado', 'atualizadoPor', 'calculado']);

// ---------------- impressão digital ----------------
function estavel(v) {
  if (v === null || typeof v !== 'object') return JSON.stringify(v === undefined ? null : v);
  if (Array.isArray(v)) return '[' + v.map(estavel).join(',') + ']';
  return '{' + Object.keys(v).filter((k) => !IGNORAR.has(k) && v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + estavel(v[k])).join(',') + '}';
}
export function impressao(v) {
  const s = estavel(v);
  let h1 = 0x811c9dc5, h2 = 0x12345678;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
  }
  return h1.toString(36) + h2.toString(36);
}

const dono = (o, omissao) => (o && o.origem && o.origem.app) || omissao;
const nomeDe = (o) => (o && (o.nome || o.titulo)) || '';

// Lista todos os objetos da casa: chave → {app, tipo, id, nome, divisao, obj}.
// A chave é "<tipo>:<id>" e é o que fica guardado em vistos.
export function objetos(casa) {
  const r = {};
  const add = (tipo, id, app, obj, extra) => {
    if (id == null || obj == null) return;
    const o = tipo === 'ponto' && obj.movel ? { ...obj, pos: undefined } : obj; // pos dos pontos de móveis é calculada
    r[tipo + ':' + id] = { tipo, id: String(id), app, nome: nomeDe(obj), divisao: obj.divisao || (tipo === 'divisao' ? id : null), obj: o, ...extra };
  };
  if (!casa || typeof casa !== 'object') return r;
  for (const d of casa.divisoes || []) add('divisao', d.id, dono(d, 'planta'), d);
  if (casa.terreno) add('terreno', 'terreno', dono(casa.terreno, 'planta'), casa.terreno, { nome: 'terreno' });
  const ep = casa.extensoes && casa.extensoes.planta;
  if (ep && ep.pisos) add('pisos', 'pisos', 'planta', ep.pisos, { nome: 'pisos' });
  for (const m of casa.moveis || []) add('movel', m.id, dono(m, '?'), m);
  const el = casa.eletrico || {};
  for (const q of el.quadros || []) add('quadro', q.id, dono(q, 'eletricidade'), q);
  for (const c of el.circuitos || []) add('circuito', c.id, dono(c, 'eletricidade'), c);
  for (const p of el.pontos || []) add('ponto', p.id, dono(p, '?'), p);
  for (const p of (casa.agua && casa.agua.pontos) || []) add('agua', p.id, dono(p, 'canalizacao'), p);
  const cl = casa.clima;
  if (cl) {
    const a = dono(cl, 'climatizacao');
    if (cl.parametros) add('clima-param', 'parametros', a, cl.parametros, { nome: 'parâmetros' });
    for (const d of cl.divisoes || []) add('clima-div', d.divisao, a, { ...d, carga: undefined }, { divisao: d.divisao });
    for (const e of cl.equipamentos || []) add('clima-eq', e.id, a, e);
    for (const t of cl.tubagens || []) add('clima-tubo', t.id, a, t);
  }
  const dc = casa.decoracao;
  if (dc) {
    for (const [k, v] of Object.entries(dc.divisoes || {})) add('deco-div', k, dono(v, 'decorador'), v, { divisao: k });
    for (const it of dc.itens || []) add('deco-item', it.id, dono(it, 'decorador'), it);
  }
  const ex = casa.extensoes || {};
  if (ex.solar) add('solar', 'solar', 'solar', { ...ex.solar, revisao: undefined }, { nome: 'projeto solar' });
  if (ex.eletricidade) add('ext', 'eletricidade', 'eletricidade', ex.eletricidade, { nome: 'dados gerais' });
  for (const [a, m] of Object.entries(casa.material || {})) add('material', a, a, m && m.itens, { nome: 'material' });
  for (const p of (casa.ligacoes && casa.ligacoes.pedidos) || []) add('pedido', p.id, p.de, p, { nome: p.titulo });
  return r;
}

// Objetos de uma fonte externa só de leitura (ex.: mapa-edificios.json do Mapa do Mark).
export function objetosExternos(fonte, dados) {
  const r = {};
  if (!dados) return r;
  let lista = [];
  if (Array.isArray(dados)) lista = dados.map((v, i) => [v.id ?? i, v]);
  else if (Array.isArray(dados.features)) lista = dados.features.map((f, i) => [f.id ?? f.properties?.id ?? i, f]);
  else if (Array.isArray(dados.edificios)) lista = dados.edificios.map((v, i) => [v.id ?? i, v]);
  else if (typeof dados === 'object') lista = Object.entries(dados);
  for (const [id, v] of lista) {
    if (!v || typeof v !== 'object') continue;
    r['ext-' + fonte + ':' + id] = { tipo: 'edificio', id: String(id), app: fonte, nome: v.nome || v.properties?.nome || '', obj: v };
  }
  return r;
}

// ---------------- secção ligacoes ----------------
export function secao(casa) {
  if (!casa.ligacoes || typeof casa.ligacoes !== 'object') casa.ligacoes = {};
  const l = casa.ligacoes;
  if (!l.versao) l.versao = LIGACOES_VERSAO;
  if (!l.apps || typeof l.apps !== 'object') l.apps = {};
  if (!Array.isArray(l.pedidos)) l.pedidos = [];
  return l;
}
const minha = (casa, app) => (casa && casa.ligacoes && casa.ligacoes.apps && casa.ligacoes.apps[app]) || null;

// vistos[chave] = "<impressão>|<app dona>"
const hashV = (v) => (v == null ? v : String(v).split('|')[0]);
const appV = (v) => (v == null ? null : String(v).split('|')[1] || null);
const valV = (h, a) => h + '|' + a;
function mapaHashes(objs) { const h = {}; for (const [k, o] of Object.entries(objs)) h[k] = impressao(o.obj); return h; }

const ROTULO = {
  divisao: ['divisão', 'divisões'], terreno: ['terreno', 'terreno'], pisos: ['pisos', 'pisos'], movel: ['móvel', 'móveis'],
  quadro: ['quadro', 'quadros'], circuito: ['circuito', 'circuitos'], ponto: ['ponto elétrico', 'pontos elétricos'],
  agua: ['ponto de água', 'pontos de água'], 'clima-param': ['parâmetros', 'parâmetros'], 'clima-div': ['divisão (clima)', 'divisões (clima)'],
  'clima-eq': ['equipamento', 'equipamentos'], 'clima-tubo': ['tubagem', 'tubagens'], 'deco-div': ['decoração de divisão', 'decorações de divisão'],
  'deco-item': ['artigo de decoração', 'artigos de decoração'], solar: ['projeto solar', 'projeto solar'], ext: ['dados gerais', 'dados gerais'],
  material: ['material', 'material'], pedido: ['pedido', 'pedidos'], edificio: ['edifício', 'edifícios'],
};
export const rotulo = (tipo, n = 1) => (ROTULO[tipo] || [tipo, tipo])[n === 1 ? 0 : 1];

// ---------------- 1. novidades ----------------
// Compara o casa.json (tal como está no disco) com o que a app viu da última vez.
// externos: { mapa: <conteúdo do mapa-edificios.json> } (opcional).
// Devolve { primeiraVez, fontes: [{app, nome, segue, novos[], alterados[], apagados[], texto}], meus: {...}, pedidos: [...], total }
export function novidades(casa, app, externos = {}) {
  const eu = minha(casa, app);
  const vistos = (eu && eu.vistos) || null;
  const objs = { ...objetos(casa) };
  for (const [f, d] of Object.entries(externos || {})) Object.assign(objs, objetosExternos(f, d));
  const segue = new Set(SEGUE[app] || []);
  const porApp = {};
  const reg = (a, tipo, o) => {
    const f = porApp[a] || (porApp[a] = { app: a, nome: nomeApp(a), segue: segue.has(a), novos: [], alterados: [], apagados: [] });
    f[tipo].push(o);
  };
  if (vistos) {
    for (const [k, o] of Object.entries(objs)) {
      if (o.tipo === 'pedido') continue; // pedidos têm lista própria
      if (o.tipo === 'material' && app !== 'orcamento' && app !== 'galeria') continue;
      const h = impressao(o.obj);
      const a = o.app === app ? '__meus' : o.app;
      if (!(k in vistos)) reg(a, 'novos', o);
      else if (hashV(vistos[k]) !== h) reg(a, 'alterados', o);
    }
    for (const k of Object.keys(vistos)) {
      if (k in objs) continue;
      const [tipo, ...resto] = k.split(':'); const id = resto.join(':');
      if (tipo === 'pedido' || (tipo === 'material' && app !== 'orcamento' && app !== 'galeria')) continue;
      const extF = tipo.startsWith('ext-') ? tipo.slice(4) : null;
      if (extF && !(extF in (externos || {}))) continue; // fonte externa não lida desta vez
      const ownerGuess = appV(vistos[k]) || extF || '?';
      reg(ownerGuess === app ? '__meus' : ownerGuess, 'apagados', { tipo: extF ? 'edificio' : tipo, id, app: ownerGuess, nome: '' });
    }
  }
  const meus = porApp.__meus || null; delete porApp.__meus;
  const fontes = Object.values(porApp).sort((a, b) => (b.segue - a.segue) || a.nome.localeCompare(b.nome));
  for (const f of fontes) f.texto = textoFonte(f);
  if (meus) { meus.nome = 'as suas coisas (mudadas por outra app)'; meus.texto = textoFonte(meus); }
  const peds = pedidosPara(casa, app);
  const respostas = ((casa.ligacoes && casa.ligacoes.pedidos) || []).filter((p) => p.de === app && p.estado && p.estado !== 'aberto');
  const total = fontes.filter((f) => f.segue).reduce((s, f) => s + f.novos.length + f.alterados.length + f.apagados.length, 0);
  return { primeiraVez: !vistos, fontes, meus, pedidos: peds, respostas, total, pendentes: peds.filter((p) => p.estado === 'aberto').length };
}

const FEM = new Set(['divisao', 'clima-div', 'clima-tubo', 'deco-div']);
const ADJ = { novos: ['novo', 'novos', 'nova', 'novas'], alterados: ['alterado', 'alterados', 'alterada', 'alteradas'], apagados: ['apagado', 'apagados', 'apagada', 'apagadas'] };
function contar(lista, estado) {
  const c = {};
  for (const o of lista) c[o.tipo] = (c[o.tipo] || 0) + 1;
  return Object.entries(c).map(([t, n]) => `${n} ${rotulo(t, n)} ${ADJ[estado][(FEM.has(t) ? 2 : 0) + (n === 1 ? 0 : 1)]}`).join(', ');
}
function textoFonte(f) {
  return ['novos', 'alterados', 'apagados'].filter((e) => f[e].length).map((e) => contar(f[e], e)).join('; ');
}

// Ids das divisões tocadas por uma lista de novidades (útil para recalcular só essas).
export function divisoesTocadas(nov, fontesApps) {
  const s = new Set();
  for (const f of nov.fontes) {
    if (fontesApps && !fontesApps.includes(f.app)) continue;
    for (const o of [...f.novos, ...f.alterados, ...f.apagados]) if (o.divisao) s.add(o.divisao); else if (o.tipo === 'divisao') s.add(o.id);
  }
  return [...s];
}

// Marca como visto (depois de "Atualizar" ou "Ignorar"). casa = a casa em memória da app;
// referencia = o casa.json tal como está no disco (por omissão a própria casa). fontesApps = só estas (null = todas).
export function marcarVisto(casa, app, { referencia, fontesApps = null, externos = {} } = {}) {
  const ref = referencia || casa;
  const l = secao(casa);
  const eu = l.apps[app] || (l.apps[app] = {});
  const objs = { ...objetos(ref) };
  for (const [f, d] of Object.entries(externos || {})) Object.assign(objs, objetosExternos(f, d));
  const vistos = { ...(eu.vistos || {}) };
  const tocar = (a) => !fontesApps || fontesApps.includes(a);
  for (const [k, o] of Object.entries(objs)) {
    if (!tocar(o.app) || o.app === app) continue;
    vistos[k] = valV(impressao(o.obj), o.app);
  }
  for (const k of Object.keys(vistos)) {
    if (k in objs) continue;
    const extF = k.startsWith('ext-') ? k.slice(4, k.indexOf(':')) : null;
    if (extF && !(extF in (externos || {}))) continue;
    const a = appV(vistos[k]) || extF;
    if (a === app || !tocar(a)) continue;
    delete vistos[k];
  }
  eu.vistos = vistos;
  return casa;
}

// ---------------- ao gravar ----------------
// Chamar sobre o resultado final da fusão, mesmo antes de escrever no disco.
//   final   = o que vai ser gravado (já fundido com o disco)
//   disco   = o casa.json lido do disco mesmo antes da fusão (null se não existia)
//   memoria = a casa que a app tinha em memória (onde estão os vistos atualizados por "Atualizar")
//   opcoes  = { versao: '0.2.0', pedidos: [...] (os pedidos que esta app quer ter abertos; null = não mexer),
//               material: [...] (itens para o Orçamento; null = não mexer), externos: {mapa: …} }
export function aoGravar(final, app, { disco = null, memoria = null, versao = '', pedidos = null, material = null, externos = {} } = {}) {
  const l = secao(final);
  const antes = (memoria && minha(memoria, app)) || (disco && minha(disco, app)) || null;
  const seen = (antes && antes.vistos) || null;
  if (pedidos) sincronizarPedidos(final, app, pedidos);
  if (material) publicarMaterial(final, app, material, versao);
  const objsF = { ...objetos(final) };
  for (const [f, d] of Object.entries(externos || {})) Object.assign(objsF, objetosExternos(f, d));
  const objsD = disco ? objetos(disco) : {};
  const hD = mapaHashes(objsD);
  const vistos = {};
  let mudouMeu = false;
  for (const [k, o] of Object.entries(objsF)) {
    const h = impressao(o.obj);
    const meuObj = o.app === app;
    const sv = seen ? hashV(seen[k]) : undefined;
    if (meuObj && sv !== h) mudouMeu = true;
    let v;
    if (!seen || meuObj) v = h;                          // primeira vez, ou é meu: fica o que eu gravo
    else if (k.startsWith('ext-')) v = sv;               // fonte externa: só "marcarVisto" a marca
    else if (!(k in hD)) v = sv;                         // não estava no disco: deixa como estava
    else if (hD[k] === sv) v = h;                        // ninguém mexeu desde que vi: aceito o resultado (inclui o que eu mudei)
    else v = sv;                                         // outra app mudou e ainda não vi: continua por ver
    if (v !== undefined) vistos[k] = valV(v, o.app);
  }
  if (seen) for (const k of Object.keys(seen)) {
    if (k in objsF) continue;
    const extF = k.startsWith('ext-') ? k.slice(4, k.indexOf(':')) : null;
    if (extF) { if (!(extF in (externos || {}))) vistos[k] = seen[k]; continue; }
    if (appV(seen[k]) === app) { mudouMeu = true; continue; } // eu apaguei uma coisa minha
    if (k in hD) continue;                               // eu tirei uma coisa dos outros: esquece
    vistos[k] = seen[k];                                 // outra app apagou e ainda não vi: continua por ver
  }
  const ant = l.apps[app] || {};
  l.apps[app] = {
    ...ant,
    nome: nomeApp(app),
    versao: versao || ant.versao || '',
    revisao: (+ant.revisao || 0) + (mudouMeu || !ant.revisao ? 1 : 0),
    atualizado: new Date().toISOString(),
    vistos,
  };
  return final;
}

// ---------------- 2. pedidos ----------------
// Pedido: { id: "ped-<de>-<chave>", de, para, tipo, titulo, texto?, ref: [ids], dados?, estado, criado, atualizado, resposta? }
// tipo: "circuito" (pontos que precisam de circuito; dados {potencia, dedicado, correnteMax, tensao}),
//       "ponto_luz", "ponto_agua", "esgoto", "tomada", "rever" (genérico, só texto).
// estado: "aberto" | "feito" | "recusado". Quem cria (de) é dono; quem recebe (para) só muda estado e resposta.
export function pedidosPara(casa, app) {
  return ((casa && casa.ligacoes && casa.ligacoes.pedidos) || []).filter((p) => p.para === app);
}
export function pedidosDe(casa, app) {
  return ((casa && casa.ligacoes && casa.ligacoes.pedidos) || []).filter((p) => p.de === app);
}

// A app diz quais pedidos quer ter (derivados do seu estado). Os que já não fazem falta saem;
// os que mudaram voltam a "aberto"; a resposta do destinatário mantém-se enquanto nada muda.
export function sincronizarPedidos(casa, app, desejados) {
  const l = secao(casa);
  const agora = new Date().toISOString();
  const existentes = Object.fromEntries(l.pedidos.filter((p) => p.de === app).map((p) => [p.id, p]));
  const novos = [];
  for (const d of desejados) {
    if (!d || !d.para || !d.chave && !d.id) continue;
    const id = d.id || `ped-${app}-${String(d.chave).replace(/[^\w.-]+/g, '-')}`;
    const base = { id, de: app, para: d.para, tipo: d.tipo || 'rever', titulo: d.titulo || '', texto: d.texto || '', ref: d.ref || [], dados: d.dados || {} };
    const ex = existentes[id];
    if (ex) {
      const mudou = impressao({ ...base, estado: 0 }) !== impressao({ id: ex.id, de: ex.de, para: ex.para, tipo: ex.tipo, titulo: ex.titulo, texto: ex.texto || '', ref: ex.ref || [], dados: ex.dados || {}, estado: 0 });
      novos.push(mudou ? { ...ex, ...base, estado: 'aberto', atualizado: agora, respostaAnterior: ex.resposta || ex.respostaAnterior, resposta: undefined } : ex);
    } else novos.push({ ...base, estado: 'aberto', criado: agora, atualizado: agora });
  }
  l.pedidos = [...l.pedidos.filter((p) => p.de !== app), ...novos];
  return l.pedidos;
}

// O destinatário responde. estado: "feito" | "recusado" | "aberto".
export function responder(casa, idPedido, app, estado, texto = '') {
  const p = secao(casa).pedidos.find((x) => x.id === idPedido);
  if (!p || p.para !== app) return false;
  p.estado = estado;
  p.resposta = estado === 'aberto' ? undefined : { por: app, texto, data: new Date().toISOString() };
  return true;
}

// Na fusão ao gravar: respostas que esta app deu a pedidos de outras (campos partilhados).
// Copia estado/resposta dos pedidos "para mim" da casa em memória para o resultado final.
export function juntarRespostas(final, memoria, app) {
  const mem = Object.fromEntries(pedidosPara(memoria, app).map((p) => [p.id, p]));
  for (const p of secao(final).pedidos) {
    const m = mem[p.id];
    if (!m || p.para !== app) continue;
    if (m.resposta && (!p.resposta || p.resposta.data < m.resposta.data)) { p.estado = m.estado; p.resposta = m.resposta; }
  }
  return final;
}

// ---------------- 3. material para o Orçamento ----------------
// itens: [{ codigo?, descricao, unidade, quantidade, categoria?, divisao?, precoUnit? (só se o utilizador o escreveu), nota? }]
export function publicarMaterial(casa, app, itens, versao = '') {
  if (!casa.material || typeof casa.material !== 'object') casa.material = {};
  casa.material[app] = {
    origem: { app }, versao, atualizado: new Date().toISOString(),
    itens: (itens || []).filter((i) => i && i.descricao && +i.quantidade > 0).map((i) => ({ ...i, quantidade: Math.round(+i.quantidade * 1000) / 1000 })),
  };
  return casa.material[app];
}
export function materialDe(casa) {
  const r = [];
  for (const [app, m] of Object.entries((casa && casa.material) || {})) for (const i of (m && m.itens) || []) r.push({ app, ...i });
  return r;
}

// ---------------- estado geral (para a Galeria e o Orçamento) ----------------
export function estadoGeral(casa) {
  const l = (casa && casa.ligacoes) || {};
  const peds = l.pedidos || [];
  const apps = new Set([...Object.keys(l.apps || {}), ...peds.map((p) => p.para), ...peds.map((p) => p.de)]);
  const out = [];
  for (const a of apps) {
    const eu = (l.apps || {})[a] || {};
    const nov = eu.vistos ? novidades(casa, a) : null;
    out.push({
      app: a, nome: nomeApp(a), versao: eu.versao || '', atualizado: eu.atualizado || null,
      pedidosAbertos: peds.filter((p) => p.para === a && p.estado === 'aberto').length,
      pedidosFeitos: peds.filter((p) => p.de === a && p.estado === 'feito').length,
      porVer: nov ? nov.total : null,
      fontes: nov ? nov.fontes.filter((f) => f.segue).map((f) => ({ app: f.app, texto: f.texto })) : [],
    });
  }
  return out.sort((x, y) => x.nome.localeCompare(y.nome));
}

// ---------------- aviso no ecrã (igual em todas as apps) ----------------
const CSS = `.lig{margin:8px;padding:10px 12px;border:1px solid #c9a227;border-left:5px solid #c9a227;background:#fff8e1;color:#3b2f00;border-radius:8px;font:14px/1.4 system-ui,sans-serif}
.lig h4{margin:0 0 6px;font-size:15px}.lig ul{margin:4px 0 6px 18px;padding:0}.lig li{margin:2px 0}.lig .lig-b{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px}
.lig button{font:inherit;padding:5px 10px;border-radius:6px;border:1px solid #a8861a;background:#fff;color:#3b2f00;cursor:pointer}.lig button.lig-p{background:#c9a227;color:#fff;border-color:#a8861a}
.lig details{margin-top:4px}.lig small{color:#6b5a1a}.lig .lig-ped{padding:6px 0;border-top:1px dashed #d9c27a}.lig .lig-ped:first-child{border-top:0}
@media (prefers-color-scheme:dark){.lig{background:#2b2410;color:#f3e6b5;border-color:#8a7020}.lig button{background:#3a3115;color:#f3e6b5}.lig small{color:#cdbb7d}}`;
function esc(s) { return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function linhaObj(o) {
  const n = o.nome ? `${o.nome} (${o.id})` : o.id;
  return `${rotulo(o.tipo)} ${esc(n)}`;
}

// Mostra o aviso dentro de `alvo` (elemento). Devolve o elemento criado, ou null se não houver nada a dizer.
// acoes: { atualizar(fontesApps) → Promise|void, ignorar(fontesApps), responder(pedido, estado), abrirPedido(pedido) }
export function mostrarAviso(alvo, nov, acoes = {}, { mostrarTudo = false } = {}) {
  if (!alvo) return null;
  if (typeof document !== 'undefined' && !document.getElementById('lig-css')) {
    const st = document.createElement('style'); st.id = 'lig-css'; st.textContent = CSS; document.head.appendChild(st);
  }
  const velho = alvo.querySelector(':scope > .lig'); if (velho) velho.remove();
  const fontes = nov.fontes.filter((f) => mostrarTudo || f.segue);
  const outras = nov.fontes.filter((f) => !f.segue);
  const abertos = nov.pedidos.filter((p) => p.estado === 'aberto');
  const resp = nov.respostas || [];
  if (!fontes.length && !abertos.length && !resp.length && !(nov.meus && (nov.meus.alterados.length || nov.meus.apagados.length))) return null;
  const el = document.createElement('div'); el.className = 'lig';
  let h = '';
  if (fontes.length) {
    h += `<h4>Há alterações de outras apps</h4><ul>`;
    for (const f of fontes) {
      const itens = [...f.novos.map((o) => 'novo: ' + linhaObj(o)), ...f.alterados.map((o) => 'alterado: ' + linhaObj(o)), ...f.apagados.map((o) => 'apagado: ' + linhaObj(o))];
      h += `<li><b>${esc(f.nome)}</b>: ${esc(f.texto)}<details><summary><small>ver</small></summary><ul>${itens.slice(0, 60).map((t) => `<li><small>${t}</small></li>`).join('')}${itens.length > 60 ? `<li><small>… e mais ${itens.length - 60}</small></li>` : ''}</ul></details></li>`;
    }
    h += `</ul>`;
  }
  if (nov.meus && (nov.meus.alterados.length || nov.meus.apagados.length)) {
    h += `<p><small>Outra app mudou campos partilhados das suas coisas (${esc(nov.meus.texto)}), por exemplo o circuito ou a posição. São mantidos ao gravar.</small></p>`;
  }
  if (abertos.length) {
    h += `<h4>Pedidos para esta app (${abertos.length})</h4><div>`;
    for (const p of abertos) {
      h += `<div class="lig-ped" data-ped="${esc(p.id)}"><b>${esc(nomeApp(p.de))}</b>: ${esc(p.titulo)}${p.texto ? `<br><small>${esc(p.texto)}</small>` : ''}
        <div class="lig-b">${acoes.abrirPedido ? '<button data-lp="ver">Ver</button>' : ''}<button data-lp="feito">Feito</button><button data-lp="recusado">Não fazer</button></div></div>`;
    }
    h += `</div>`;
  }
  if (resp.length) {
    h += `<p><small>Respostas aos seus pedidos: ${resp.map((p) => `${esc(nomeApp(p.para))} ${p.estado === 'feito' ? 'fez' : 'recusou'} “${esc(p.titulo)}”${p.resposta?.texto ? ` (${esc(p.resposta.texto)})` : ''}`).join('; ')}.</small></p>`;
  }
  if (fontes.length) {
    const apps = fontes.map((f) => f.app);
    h += `<div class="lig-b">${acoes.atualizar ? '<button class="lig-p" data-la="atualizar">Atualizar</button>' : ''}<button data-la="ignorar">Já vi, esconder</button></div>`;
    el.dataset.apps = apps.join(',');
  }
  if (outras.length && !mostrarTudo) h += `<small>Também há alterações de: ${outras.map((f) => esc(f.nome)).join(', ')}.</small>`;
  el.innerHTML = h;
  el.addEventListener('click', async (ev) => {
    const b = ev.target.closest('button'); if (!b) return;
    const apps = (el.dataset.apps || '').split(',').filter(Boolean);
    if (b.dataset.la === 'atualizar') { b.disabled = true; try { await acoes.atualizar(apps); } finally { b.disabled = false; } el.remove(); }
    else if (b.dataset.la === 'ignorar') { if (acoes.ignorar) await acoes.ignorar(apps); el.remove(); }
    else if (b.dataset.lp) {
      const div = b.closest('[data-ped]'); const p = nov.pedidos.find((x) => x.id === div.dataset.ped);
      if (b.dataset.lp === 'ver') { if (acoes.abrirPedido) acoes.abrirPedido(p); return; }
      let texto = '';
      if (b.dataset.lp === 'recusado' && typeof prompt === 'function') texto = prompt('Porquê? (opcional)') || '';
      if (acoes.responder) await acoes.responder(p, b.dataset.lp, texto);
      div.remove();
      if (!el.querySelector('[data-ped]') && !el.querySelector('[data-la]')) el.remove();
    }
  });
  alvo.prepend(el);
  return el;
}

// ---------------- ajudas para pedidos comuns ----------------
const DISJ = [6, 10, 16, 20, 25, 32, 40, 50, 63];
// Sugestão (o eletricista confirma): corrente máxima × 1,25, nunca abaixo de 16 A num circuito dedicado.
export const disjuntorPara = (correnteA) => Math.max(16, DISJ.find((d) => d >= (+correnteA || 0) * 1.25) || 63);
// Pedido de circuito para um ponto elétrico que ainda não tem circuito (null se já tem ou não precisa).
export function pedidoCircuito(p, { nome = '', nomeDivisao = '', texto = '' } = {}) {
  if (!p || p.circuito || !(+p.tensao > 0)) return null;
  const I = +p.correnteMax || (+p.potencia ? Math.round((p.potencia / 230) * 10) / 10 : 0);
  const dj = p.dedicado ? disjuntorPara(I) : null;
  const quem = nome || p.nome || p.id;
  return {
    chave: 'circ-' + p.id, para: 'eletricidade', tipo: 'circuito',
    titulo: `${p.dedicado ? `Circuito dedicado${dj ? ` (${dj} A)` : ''}` : 'Circuito'} para ${quem}${nomeDivisao ? ` (${nomeDivisao})` : ''}${p.potencia ? `, ${p.potencia} W` : ''}`,
    texto: texto || 'A ligação a 230 V é feita por um eletricista certificado.',
    ref: [p.id], dados: { divisao: p.divisao || null, potencia: +p.potencia || null, correnteMax: I || null, dedicado: !!p.dedicado, disjuntor: dj, tensao: +p.tensao, sugestao: p.sugestaoCircuito || null },
  };
}
