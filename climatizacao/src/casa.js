// casa.json: leitura, fusão e gravação segundo o CASA-FORMATO.md (versão 1). Sem DOM nem disco: testável no Node.
//
// O que o utilizador muda fica registado em `alt`. Ao gravar, a app relê o disco, aplica `alt` por cima dessa versão e volta a
// calcular o projeto com as divisões que lá estão. Assim nunca apaga o que outra app gravou entretanto.
import { APP, VERSAO_CLIMA, CAMPOS_DIV, PARAMETROS, entradaNova, recalcular, eMeu } from './projeto.js';
import { divisaoDe } from './geometria.js';
import { listaMaterial } from './material.js';
import { aoGravar, juntarRespostas, pedidoCircuito, impressao } from './ligacoes.js';

export const VERSAO_FORMATO = 1;
const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
const objeto = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

export function casaVazia(agora = new Date()) {
  return { formato: 'casa', versao: 1, id: 'casa-' + Math.random().toString(36).slice(2, 8), nome: 'Casa', revisao: 0, atualizado: agora.toISOString(), atualizadoPor: '', unidades: { comprimento: 'mm', angulo: 'graus' }, divisoes: [], moveis: [], eletrico: { quadros: [], circuitos: [], pontos: [] }, agua: { pontos: [] }, extensoes: {} };
}

/** @returns {{doc, soLeitura, avisos}} */
export function analisar(texto) {
  let doc;
  try { doc = JSON.parse(String(texto).replace(/^\uFEFF/, '')); } catch (e) { throw new Error('O ficheiro não é JSON válido: ' + e.message); }
  if (!objeto(doc)) throw new Error('O ficheiro não tem um objeto casa.');
  if (doc.formato !== 'casa') throw new Error('Não é um casa.json (o campo "formato" não é "casa").');
  const avisos = [], v = Number(doc.versao);
  let soLeitura = false;
  const fechar = (t) => { soLeitura = true; avisos.push(t); };
  if (!Number.isInteger(v) || v < 1) fechar('O ficheiro não indica uma versão válida. Abri só para leitura.');
  else if (v > VERSAO_FORMATO) fechar(`O ficheiro é da versão ${v} do formato e esta app só conhece até à ${VERSAO_FORMATO}. Abri só para leitura.`);
  if (doc.clima != null && !objeto(doc.clima)) fechar('A secção "clima" não tem o formato esperado. Abri só para leitura.');
  else if (Number(doc.clima?.versao) > VERSAO_CLIMA) fechar(`A secção "clima" é da versão ${doc.clima.versao}, mais nova do que esta app. Abri só para leitura.`);
  else if (doc.clima?.origem?.app && !eMeu(doc.clima)) fechar(`A secção "clima" pertence à app ${doc.clima.origem.app}. Abri só para leitura.`);
  if (doc.divisoes != null && !Array.isArray(doc.divisoes)) fechar('A lista de divisões não tem o formato esperado. Abri só para leitura.');
  return { doc, soLeitura, avisos };
}
export const serializar = (doc) => JSON.stringify(doc, null, 2) + '\n';

// ------------------------------------------------------------------ alterações do utilizador

export const novasAlteracoes = () => ({ param: {}, div: {}, pos: {}, precos: {}, iva: undefined, ligacoes: false });
export const haAlteracoes = (a) => a.ligacoes || a.iva !== undefined || [a.param, a.div, a.pos, a.precos].some((o) => Object.keys(o).length);

/** Aplica as alterações a um documento (o que está em memória ou o que acabou de ser lido do disco). */
export function aplicar(doc, alt) {
  const avisos = [];
  const cl = (doc.clima ??= {});
  cl.parametros ??= {};
  for (const [k, v] of Object.entries(alt.param)) {
    if (!(k in PARAMETROS)) continue;
    cl.parametros[k] = k === 'coletorDivisao' ? { ...(cl.parametros[k] || {}), ...v } : v;
  }
  cl.divisoes ??= [];
  for (const [id, campos] of Object.entries(alt.div)) {
    const d = divisaoDe(doc, id);
    if (!d) { avisos.push(`A divisão "${id}" já não existe na planta; as escolhas que lhe fizeste perderam-se.`); continue; }
    let e = cl.divisoes.find((x) => x.divisao === id);
    if (!e) cl.divisoes.push((e = entradaNova(d)));
    for (const k of CAMPOS_DIV) if (k in campos) e[k] = clone(campos[k]);
  }
  cl.equipamentos ??= [];
  for (const [id, p] of Object.entries(alt.pos)) {
    let e = cl.equipamentos.find((x) => x.id === id);
    if (!e) { if (!p) continue; cl.equipamentos.push((e = { id })); }
    if (p) Object.assign(e, clone(p), { movido: true }); else e.movido = false;
  }
  if (Object.keys(alt.precos).length || alt.iva !== undefined) {
    if (!objeto(doc.extensoes)) doc.extensoes = {};
    const x = (doc.extensoes[APP] ??= {});
    x.precos ??= {};
    for (const [k, v] of Object.entries(alt.precos)) if (v == null) delete x.precos[k]; else x.precos[k] = v;
    if (alt.iva !== undefined) x.iva = alt.iva;
  }
  return avisos;
}

/** Impressão do que é meu no ficheiro (sem datas nem campos calculados), para saber se há algo por gravar. */
export const impressaoMinha = (doc) => {
  const { atualizado, atualizadoPor, ...c } = doc.clima || {};
  return impressao([c, (doc.eletrico?.pontos || []).filter(eMeu), doc.extensoes?.[APP] ?? null]);
};

/** Pedidos às outras apps: circuitos à Eletricidade e escoamento dos condensados à Canalização. */
export function pedidos(doc) {
  const nd = (id) => divisaoDe(doc, id)?.nome || id, r = [];
  for (const p of (doc.eletrico?.pontos || []).filter(eMeu)) {
    const q = pedidoCircuito(p, { nome: p.nome.replace(/ \(.*\)$/, ''), nomeDivisao: nd(p.divisao) });
    if (q) r.push(q);
  }
  for (const t of (doc.clima?.tubagens || []).filter((x) => x.tipo === 'condensados')) {
    const e = doc.clima.equipamentos.find((x) => x.id === t.de);
    if (!e) continue;
    r.push({ chave: 'cond-' + t.id.replace('tb-climatizacao-', ''), para: 'canalizacao', tipo: 'esgoto', titulo: `Escoamento dos condensados do AC (${nd(e.divisao)})`, texto: t.nota, ref: [e.id, t.id], dados: { divisao: e.divisao, parede: e.parede, pos: e.pos, diametro: 20, bomba: !!t.bomba } });
  }
  return r;
}

/**
 * Gravação a partir do texto que está agora no disco (null se o ficheiro não existe).
 * @returns {{texto, doc, avisos}} Lança erro se não for seguro gravar.
 */
export function prepararGravacao(textoDisco, local, alt, versaoApp, agora = new Date()) {
  const avisos = [];
  let doc, disco = null;
  // Um ficheiro que existe mas está vazio pode estar a meio de uma gravação de outra app: não escrevo por cima.
  if (textoDisco != null) {
    if (!String(textoDisco).trim()) throw new Error('O casa.json está vazio neste momento (outra app pode estar a gravar). Tenta outra vez.');
    const r = analisar(textoDisco);
    if (r.soLeitura) throw new Error(r.avisos.join(' '));
    doc = r.doc; disco = clone(r.doc);
    if (Number(doc.revisao) !== Number(local.revisao)) avisos.push(`Entretanto o ficheiro foi gravado por ${doc.atualizadoPor || 'outra app'} (revisão ${doc.revisao}). Juntei as minhas alterações a essa versão.`);
  } else doc = clone(local);
  avisos.push(...aplicar(doc, alt));
  const calc = recalcular(doc, versaoApp, agora);
  const quem = `Climatização ${versaoApp}`;
  doc.clima.atualizado = agora.toISOString(); doc.clima.atualizadoPor = quem;
  doc.revisao = (Number.isFinite(Number(doc.revisao)) ? Number(doc.revisao) : 0) + 1;
  doc.atualizado = agora.toISOString(); doc.atualizadoPor = quem;
  juntarRespostas(doc, local, APP);
  const precos = doc.extensoes?.[APP]?.precos || {};
  aoGravar(doc, APP, { disco: disco || clone(doc), memoria: local, versao: versaoApp, pedidos: pedidos(doc), material: listaMaterial(doc).map((i) => ({ ...i, precoUnit: precos[i.codigo] ?? null })) });
  return { texto: serializar(doc), doc, avisos, calc };
}
