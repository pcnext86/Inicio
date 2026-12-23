// casa.json: leitura, fusão e gravação seguindo as regras de convivência do CASA-FORMATO.md (versão 1).
// Sem DOM nem ficheiros: testável no Node. A leitura e a escrita no disco ficam em ficheiros.js.
//
// O projeto (aparelhos, equipamentos e opções) vive em extensoes.canalizacao.projeto. Os agua.pontos desta app são
// derivados dele em cada gravação. Ao gravar relê-se o disco e só se reaplicam os objetos mudados nesta sessão (`alt`),
// por isso nunca se perde o que outra app, ou outra cópia da Canalização, gravou entretanto.
import { derivarPontos } from './pontos.js';

export const APP = 'canalizacao';
export const VERSAO_FORMATO = 1;
export const ESQUEMA = 1; // versão de extensoes.canalizacao.projeto
export const LISTAS = ['aparelhos', 'equipamentos'];

const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
export const eMeu = (o) => o?.origem?.app === APP;

export const CONFIG_OMISSAO = {
  sistema: 'coletores', // coletores | tradicional
  material: 'multicamada', // multicamada | pex | cobre
  passagem: 'chao', // por onde corre a água: chao | teto
  velocidadeMax: 1.5, // m/s
  pressao: 300, // kPa na entrada
  pendente: 2, // % dos ramais de esgoto
  alturaEsgoto: 200, // mm disponíveis para os ramais de esgoto
  folga: 10, // %
  iva: 23, // %
  horas: 0, precoHora: 0, // mão de obra
};

export function casaVazia(agora = new Date()) {
  return {
    formato: 'casa', versao: VERSAO_FORMATO, id: 'casa-' + Math.random().toString(36).slice(2, 8), nome: 'Casa',
    revisao: 0, atualizado: agora.toISOString(), atualizadoPor: '', unidades: { comprimento: 'mm', angulo: 'graus' },
    divisoes: [], moveis: [], eletrico: { quadros: [], circuitos: [], pontos: [] }, agua: { pontos: [] }, extensoes: {},
  };
}

const objeto = (v) => v && typeof v === 'object' && !Array.isArray(v);

/** Lê o texto de um casa.json. @returns {{doc, soLeitura:boolean, avisos:string[]}} */
export function analisar(texto) {
  let doc;
  try { doc = JSON.parse(String(texto).replace(/^\uFEFF/, '')); } catch (e) { throw new Error('O ficheiro não é JSON válido: ' + e.message); }
  if (!objeto(doc)) throw new Error('O ficheiro não tem um objeto casa.');
  if (doc.formato !== 'casa') throw new Error('Não é um casa.json (o campo "formato" não é "casa").');
  const avisos = [];
  const v = Number(doc.versao);
  if (!Number.isInteger(v) || v < 1) avisos.push('O ficheiro não indica uma versão válida. Abri só para leitura.');
  else if (v > VERSAO_FORMATO) avisos.push(`O ficheiro é da versão ${v} do formato e esta app só conhece até à versão ${VERSAO_FORMATO}. Abri só para leitura; não vou gravar por cima.`);
  const p = doc.extensoes?.[APP]?.projeto;
  if (p !== undefined && p !== null && p?.esquema !== ESQUEMA) avisos.push('O projeto de canalização deste ficheiro foi feito por outra versão da app, que esta não conhece. Abri só para leitura para não o estragar.');
  return { doc, soLeitura: avisos.length > 0, avisos };
}

export const serializar = (doc) => JSON.stringify(doc, null, 2) + '\n';

/** Projeto do documento, sempre com todas as listas e opções (não altera o documento). */
export function projeto(doc) {
  const p = doc?.extensoes?.[APP]?.projeto;
  const bom = p?.esquema === ESQUEMA ? p : {};
  return { ...bom, esquema: ESQUEMA, config: { ...CONFIG_OMISSAO, ...(bom.config || {}) }, aparelhos: bom.aparelhos || [], equipamentos: bom.equipamentos || [] };
}
export const precos = (doc) => doc?.extensoes?.[APP]?.precos || {};

function minhaExtensao(doc) {
  if (!objeto(doc.extensoes)) doc.extensoes = {};
  if (!objeto(doc.extensoes[APP])) doc.extensoes[APP] = {};
  const e = doc.extensoes[APP];
  if (!objeto(e.projeto)) e.projeto = { esquema: ESQUEMA, config: {}, aparelhos: [], equipamentos: [] };
  for (const l of LISTAS) if (!Array.isArray(e.projeto[l])) e.projeto[l] = [];
  if (!objeto(e.projeto.config)) e.projeto.config = {};
  if (!objeto(e.precos)) e.precos = {};
  if (!Array.isArray(e.idsUsados)) e.idsUsados = [];
  return e;
}

// ------------------------------------------------------------------ alterações desta sessão

export const novasAlteracoes = () => ({ aparelhos: new Set(), equipamentos: new Set(), config: new Set(), precos: new Set(), ligacoes: false });
export const haAlteracoes = (a) => a.ligacoes || ['aparelhos', 'equipamentos', 'config', 'precos'].some((k) => a[k].size > 0);

export function guardar(doc, alt, lista, obj) {
  if (!obj?.id) throw new Error('Objeto sem id.');
  const l = minhaExtensao(doc).projeto[lista];
  const i = l.findIndex((o) => o.id === obj.id);
  if (i >= 0) l[i] = obj; else l.push(obj);
  alt[lista].add(obj.id);
  return obj;
}

export function apagar(doc, alt, lista, id) {
  const e = minhaExtensao(doc);
  const i = e.projeto[lista].findIndex((o) => o.id === id);
  if (i < 0) return false;
  e.projeto[lista].splice(i, 1);
  if (!e.idsUsados.includes(id)) e.idsUsados.push(id); // um id nunca é reutilizado
  alt[lista].add(id);
  return true;
}

export function definirConfig(doc, alt, chave, valor) { minhaExtensao(doc).projeto.config[chave] = valor; alt.config.add(chave); }

/** Preço unitário escrito pelo utilizador; null apaga-o. */
export function definirPreco(doc, alt, codigo, valor) {
  const p = minhaExtensao(doc).precos;
  if (valor == null) delete p[codigo]; else p[codigo] = valor;
  alt.precos.add(codigo);
}

const slug = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';

/** Id novo dentro do projeto, nunca usado antes (os ids dos agua.pontos derivam dele). */
export function novoId(doc, base) {
  const p = projeto(doc);
  const usados = new Set([...p.aparelhos, ...p.equipamentos].map((o) => o.id).concat(doc.extensoes?.[APP]?.idsUsados || []));
  const pontos = (doc.agua?.pontos || []).map((x) => String(x.id));
  const ocupado = (id) => usados.has(id) || pontos.some((x) => x === `ag-${APP}-${id}` || x.startsWith(`ag-${APP}-${id}-`));
  const raiz = slug(base);
  if (!ocupado(raiz)) return raiz;
  for (let n = 2; ; n++) if (!ocupado(`${raiz}-${n}`)) return `${raiz}-${n}`;
}

// ------------------------------------------------------------------ fusão e gravação

/** Atualiza os agua.pontos desta app. `antes` = ids que o projeto do disco gerava; os que já não existem saem. */
function sincronizarPontos(doc, antes) {
  const avisos = [];
  if (!objeto(doc.agua)) doc.agua = {};
  if (!Array.isArray(doc.agua.pontos)) doc.agua.pontos = [];
  const novos = derivarPontos(doc, projeto(doc));
  const ids = new Set(novos.map((p) => p.id));
  const l = doc.agua.pontos.filter((p) => !(eMeu(p) && antes.has(p.id) && !ids.has(p.id)));
  for (const p of novos) {
    const i = l.findIndex((x) => x.id === p.id);
    if (i < 0) l.push(p);
    else if (eMeu(l[i])) l[i] = { ...l[i], ...p, origem: { ...l[i].origem, ...p.origem } }; // mantém campos que não conheço
    else avisos.push(`O id "${p.id}" já é de outra app (${l[i].origem?.app ?? '?'}); esse ponto não foi gravado.`);
  }
  doc.agua.pontos = l;
  return avisos;
}

/** Junta as alterações da sessão (com os objetos atuais de `local`) à versão do disco. Não altera as entradas. */
export function fundir(disco, local, alt) {
  const doc = clone(disco);
  const antes = new Set(derivarPontos(doc, projeto(doc)).map((p) => p.id));
  const meu = local.extensoes?.[APP] || {};
  if (LISTAS.some((l) => alt[l].size) || alt.config.size || alt.precos.size) {
    const e = minhaExtensao(doc);
    for (const nome of LISTAS) {
      const l = e.projeto[nome];
      for (const id of alt[nome]) {
        const i = l.findIndex((o) => o.id === id);
        const novo = clone((meu.projeto?.[nome] || []).find((o) => o.id === id));
        if (novo && i >= 0) l[i] = novo;
        else if (novo) l.push(novo);
        else if (i >= 0) l.splice(i, 1);
      }
    }
    for (const k of alt.config) e.projeto.config[k] = clone(meu.projeto?.config?.[k]);
    for (const k of alt.precos) { if (meu.precos?.[k] == null) delete e.precos[k]; else e.precos[k] = meu.precos[k]; }
    e.idsUsados = [...new Set([...e.idsUsados, ...(meu.idsUsados || [])])];
  }
  const avisos = sincronizarPontos(doc, antes);
  return { doc, avisos };
}

/**
 * Passo completo de gravação a partir do texto que está agora no disco (null se não existe).
 * @returns {{texto, doc, avisos}} Lança erro se não for seguro gravar.
 */
export function prepararGravacao(textoDisco, local, alt, versaoApp, agora = new Date()) {
  let base = local;
  const avisos = [];
  if (textoDisco != null && String(textoDisco).trim() !== '') {
    const r = analisar(textoDisco);
    if (r.soLeitura) throw new Error(r.avisos.join(' '));
    base = r.doc;
    if (Number(base.revisao) !== Number(local.revisao)) avisos.push(`Entretanto o ficheiro foi gravado por ${base.atualizadoPor || 'outra app'} (revisão ${base.revisao}). Juntei as minhas alterações a essa versão.`);
  }
  const f = fundir(base, local, alt);
  f.doc.revisao = (Number(f.doc.revisao) || 0) + 1;
  f.doc.atualizado = agora.toISOString();
  f.doc.atualizadoPor = `Canalização ${versaoApp}`;
  return { texto: serializar(f.doc), doc: f.doc, avisos: avisos.concat(f.avisos) };
}
