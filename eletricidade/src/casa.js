// casa.json: leitura, fusão e gravação seguindo as regras de convivência do CASA-FORMATO.md (versão 1).
// Sem DOM nem ficheiros: testável no Node. A leitura e a escrita no disco ficam em ficheiros.js.
//
// Ideia: a app guarda o JSON completo tal como o leu (`doc`) e um registo do que o utilizador mudou
// (`alteracoes`). Ao gravar volta a ler o disco e aplica as alterações por cima do que lá está,
// por isso nunca apaga o que outra app (ou outra cópia da Eletricidade) gravou entretanto.

export const APP = 'eletricidade';
export const VERSAO_FORMATO = 1;

const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
export const eMeu = (obj) => !!obj && obj.origem && obj.origem.app === APP;

// Listas do bloco elétrico de que a Eletricidade é dona (só os objetos com origem.app "eletricidade").
export const LISTAS = ['quadros', 'circuitos', 'pontos'];

export function casaVazia(agora = new Date()) {
  return {
    formato: 'casa',
    versao: VERSAO_FORMATO,
    id: 'casa-' + Math.random().toString(36).slice(2, 8),
    nome: 'Casa',
    revisao: 0,
    atualizado: agora.toISOString(),
    atualizadoPor: '',
    unidades: { comprimento: 'mm', angulo: 'graus' },
    divisoes: [],
    moveis: [],
    eletrico: { quadros: [], circuitos: [], pontos: [] },
    agua: { pontos: [] },
    extensoes: {},
  };
}

// Garante que as listas existem, sem mexer em mais nada.
function garantirEstrutura(doc) {
  if (!Array.isArray(doc.divisoes)) doc.divisoes = doc.divisoes ?? [];
  if (!Array.isArray(doc.moveis)) doc.moveis = doc.moveis ?? [];
  if (!doc.eletrico || typeof doc.eletrico !== 'object') doc.eletrico = {};
  for (const l of LISTAS) if (!Array.isArray(doc.eletrico[l])) doc.eletrico[l] = [];
  return doc;
}

/**
 * Lê o texto de um casa.json.
 * @returns {{doc, soLeitura:boolean, avisos:string[]}}
 */
export function analisar(texto) {
  let doc;
  try {
    doc = JSON.parse(String(texto).replace(/^﻿/, ''));
  } catch (e) {
    throw new Error('O ficheiro não é JSON válido: ' + e.message);
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw new Error('O ficheiro não tem um objeto casa.');
  if (doc.formato !== 'casa') throw new Error('Não é um casa.json (o campo "formato" não é "casa").');
  const avisos = [];
  const v = Number(doc.versao);
  let soLeitura = false;
  if (!Number.isInteger(v) || v < 1) {
    avisos.push('O ficheiro não indica uma versão válida. Abri só para leitura.');
    soLeitura = true;
  } else if (v > VERSAO_FORMATO) {
    avisos.push(`O ficheiro é da versão ${v} do formato e esta app só conhece até à versão ${VERSAO_FORMATO}. Abri só para leitura; não vou gravar por cima.`);
    soLeitura = true;
  }
  garantirEstrutura(doc);
  return { doc, soLeitura, avisos };
}

export function serializar(doc) {
  return JSON.stringify(doc, null, 2) + '\n';
}

// ------------------------------------------------------------------ registo de alterações

/** Alterações feitas nesta sessão, para reaplicar por cima da versão mais recente do disco. */
export function novasAlteracoes() {
  return {
    // ids de objetos meus criados, alterados ou apagados: lista -> Set(id)
    meus: { quadros: new Set(), circuitos: new Set(), pontos: new Set() },
    // campo partilhado `circuito` nos pontos de outras apps: id do ponto -> id do circuito | null
    circuito: new Map(),
    // os meus dados em extensoes.eletricidade
    extensao: false,
    // comunicação com as outras apps (vistos, respostas a pedidos): CASA-FORMATO.md §6
    ligacoes: false,
  };
}

export const haAlteracoes = (a) =>
  a.extensao || a.ligacoes || a.circuito.size > 0 || LISTAS.some((l) => a.meus[l].size > 0);

// ------------------------------------------------------------------ edição (no documento em memória)

function lista(doc, nome) { return garantirEstrutura(doc).eletrico[nome]; }

/** Cria ou substitui um objeto meu (quadro, circuito ou ponto). */
export function guardarMeu(doc, alt, nomeLista, obj) {
  if (!obj || !obj.id) throw new Error('Objeto sem id.');
  const l = lista(doc, nomeLista);
  const i = l.findIndex((o) => o.id === obj.id);
  if (i >= 0 && !eMeu(l[i])) throw new Error(`"${obj.id}" pertence à app ${l[i].origem?.app ?? '?'}; não o posso substituir.`);
  const novo = { ...obj, origem: { ...(obj.origem || {}), app: APP } };
  if (i >= 0) l[i] = novo; else l.push(novo);
  alt.meus[nomeLista].add(obj.id);
  return novo;
}

/** Apaga um objeto meu. Ao apagar um circuito, tira-o dos pontos que o usavam. Ao apagar um quadro, tira-o dos circuitos. */
export function apagarMeu(doc, alt, nomeLista, id) {
  const l = lista(doc, nomeLista);
  const i = l.findIndex((o) => o.id === id);
  if (i < 0) return false;
  if (!eMeu(l[i])) throw new Error(`"${id}" pertence à app ${l[i].origem?.app ?? '?'}; não o posso apagar.`);
  l.splice(i, 1);
  alt.meus[nomeLista].add(id);
  // Um id nunca é reutilizado: fica reservado em extensoes.eletricidade.idsUsados.
  const ext = { ...extensao(doc) };
  ext.idsUsados = [...new Set([...(ext.idsUsados || []), id])];
  definirExtensao(doc, alt, ext);
  if (nomeLista === 'circuitos') {
    for (const p of lista(doc, 'pontos')) if (p.circuito === id) atribuirCircuito(doc, alt, p.id, null);
  }
  if (nomeLista === 'quadros') {
    for (const c of lista(doc, 'circuitos')) if (c.quadro === id && eMeu(c)) guardarMeu(doc, alt, 'circuitos', { ...c, quadro: null });
  }
  return true;
}

/**
 * Atribui um circuito a um ponto (meu ou de outra app; em pontos de outras apps só este campo muda).
 * Os pontos de 24 V alimentados por uma fonte seguem o circuito da fonte.
 */
export function atribuirCircuito(doc, alt, idPonto, idCircuito) {
  const pontos = lista(doc, 'pontos');
  const p = pontos.find((o) => o.id === idPonto);
  if (!p) return false;
  const valor = idCircuito || null;
  p.circuito = valor;
  if (eMeu(p)) alt.meus.pontos.add(p.id); else alt.circuito.set(p.id, valor);
  for (const f of pontos) {
    if (f.alimentadoPor === idPonto && f.id !== idPonto && (f.circuito ?? null) !== valor) atribuirCircuito(doc, alt, f.id, valor);
  }
  return true;
}

export function definirExtensao(doc, alt, dados) {
  doc.extensoes = doc.extensoes && typeof doc.extensoes === 'object' ? doc.extensoes : {};
  doc.extensoes[APP] = dados;
  alt.extensao = true;
}

export function extensao(doc) {
  return (doc.extensoes && doc.extensoes[APP]) || {};
}

// ------------------------------------------------------------------ fusão e gravação

/**
 * Junta as alterações desta sessão (`alt`, com os objetos atuais de `local`) à versão do disco (`disco`).
 * Devolve um documento novo; não altera `disco` nem `local`.
 * @returns {{doc, avisos:string[]}}
 */
export function fundir(disco, local, alt) {
  const doc = garantirEstrutura(clone(disco));
  const avisos = [];

  for (const nome of LISTAS) {
    const ids = alt.meus[nome];
    if (!ids.size) continue;
    const destino = doc.eletrico[nome];
    const meusLocais = new Map(lista(local, nome).filter((o) => ids.has(o.id)).map((o) => [o.id, o]));
    for (const id of ids) {
      const i = destino.findIndex((o) => o.id === id);
      const meu = meusLocais.get(id);
      if (i >= 0 && !eMeu(destino[i])) {
        // Entretanto outra app gravou um objeto com o mesmo id: não lhe toco.
        avisos.push(`O id "${id}" já é de outra app (${destino[i].origem?.app ?? '?'}); a minha versão não foi gravada.`);
        continue;
      }
      if (meu) {
        if (i >= 0) destino[i] = clone(meu); else destino.push(clone(meu));
      } else if (i >= 0) {
        destino.splice(i, 1);
      }
    }
  }

  // Campo partilhado `circuito` nos pontos das outras apps.
  for (const [id, cir] of alt.circuito) {
    const p = doc.eletrico.pontos.find((o) => o.id === id);
    if (!p) { avisos.push(`O ponto "${id}" já não existe no ficheiro (foi apagado por outra app); a atribuição de circuito perdeu-se.`); continue; }
    if (eMeu(p)) continue;
    p.circuito = cir;
  }

  if (alt.extensao) {
    doc.extensoes = doc.extensoes && typeof doc.extensoes === 'object' ? doc.extensoes : {};
    const ext = local.extensoes && local.extensoes[APP];
    const antes = doc.extensoes[APP];
    if (ext === undefined) delete doc.extensoes[APP];
    else {
      const nova = clone(ext);
      const ids = new Set([...(antes?.idsUsados || []), ...(nova.idsUsados || [])]);
      if (ids.size) nova.idsUsados = [...ids];
      doc.extensoes[APP] = nova;
    }
  }

  // Coerência: circuitos que já não existem.
  const circuitos = new Set(doc.eletrico.circuitos.map((c) => c.id));
  for (const p of doc.eletrico.pontos) {
    if (p.circuito && !circuitos.has(p.circuito)) {
      avisos.push(`O ponto "${p.id}" apontava para o circuito "${p.circuito}", que já não existe. Ficou sem circuito.`);
      p.circuito = null;
    }
  }
  return { doc, avisos };
}

/** Prepara o documento para gravar: revisao + 1, atualizado, atualizadoPor. */
export function carimbar(doc, versaoApp, agora = new Date()) {
  doc.revisao = (Number.isFinite(Number(doc.revisao)) ? Number(doc.revisao) : 0) + 1;
  doc.atualizado = agora.toISOString();
  doc.atualizadoPor = `Eletricidade ${versaoApp}`;
  return doc;
}

/**
 * Passo completo de gravação a partir do texto que está agora no disco (ou null se o ficheiro não existe).
 * @returns {{texto, doc, avisos}}  Lança erro se não for seguro gravar.
 */
export function prepararGravacao(textoDisco, local, alt, versaoApp, agora = new Date()) {
  let base;
  const avisos = [];
  if (textoDisco == null || String(textoDisco).trim() === '') {
    base = local;
  } else {
    const r = analisar(textoDisco);
    if (r.soLeitura) throw new Error(r.avisos.join(' '));
    base = r.doc;
    if (Number(base.revisao) !== Number(local.revisao)) {
      avisos.push(`Entretanto o ficheiro foi gravado por ${base.atualizadoPor || 'outra app'} (revisão ${base.revisao}). Juntei as minhas alterações a essa versão.`);
    }
  }
  const f = fundir(base, local, alt);
  carimbar(f.doc, versaoApp, agora);
  return { texto: serializar(f.doc), doc: f.doc, avisos: avisos.concat(f.avisos) };
}

// ------------------------------------------------------------------ geometria

export const divisaoDe = (doc, id) => (doc.divisoes || []).find((d) => d.id === id) || null;
export const movelDe = (doc, id) => (doc.moveis || []).find((m) => m.id === id) || null;

/** Vértices A e B de uma parede (`<divisão>/p<n>`), em mm na divisão. */
export function paredeAB(div, idParede) {
  if (!div || !Array.isArray(div.contorno)) return null;
  const n = Number(String(idParede).split('/').pop().replace(/^p/, ''));
  if (!Number.isInteger(n) || n < 1 || n > div.contorno.length) return null;
  const a = div.contorno[n - 1];
  const b = div.contorno[n % div.contorno.length];
  return { a: { x: a[0], y: a[1] }, b: { x: b[0], y: b[1] } };
}

/** Posição (mm, coordenadas da divisão) de um ponto numa parede, a `distancia` do vértice inicial e à altura z. */
export function posNaParede(div, idParede, distancia, z) {
  const ab = paredeAB(div, idParede);
  if (!ab) return null;
  const dx = ab.b.x - ab.a.x, dy = ab.b.y - ab.a.y;
  const L = Math.hypot(dx, dy) || 1;
  const d = Math.max(0, Math.min(L, Number(distancia) || 0));
  return { x: Math.round(ab.a.x + (dx / L) * d), y: Math.round(ab.a.y + (dy / L) * d), z: Math.round(Number(z) || 0) };
}

export function comprimentoParede(div, idParede) {
  const ab = paredeAB(div, idParede);
  return ab ? Math.hypot(ab.b.x - ab.a.x, ab.b.y - ab.a.y) : 0;
}

/** Posição de um ponto na divisão: usa `pos`; nos pontos de móveis sem `pos` calcula-a a partir do móvel (§2.1). */
export function posPonto(doc, p) {
  if (p.pos && Number.isFinite(p.pos.x)) return p.pos;
  if (p.movel && p.local) {
    const m = movelDe(doc, p.movel);
    if (m && m.pos) {
      const r = ((m.rotacao || 0) * Math.PI) / 180;
      return {
        x: m.pos.x + p.local.x * Math.cos(r) - p.local.y * Math.sin(r),
        y: m.pos.y + p.local.x * Math.sin(r) + p.local.y * Math.cos(r),
        z: (m.pos.z || 0) + (p.local.z || 0),
      };
    }
  }
  return null;
}

/** Posição na planta geral, em mm (canto da divisão + pos). */
export function posGeral(doc, p) {
  const pos = posPonto(doc, p);
  const div = divisaoDe(doc, p.divisao);
  if (!pos || !div) return null;
  return { x: (div.canto?.x || 0) + pos.x, y: (div.canto?.y || 0) + pos.y, z: pos.z || 0, piso: div.piso || '' };
}

/** posPlanta (m) como o formato a define. Campo calculado: qualquer app o pode recalcular. */
export function posPlanta(doc, p) {
  const g = posGeral(doc, p);
  return g ? { x: g.x / 1000, y: g.y / 1000, z: g.z / 1000, piso: g.piso } : null;
}

// ------------------------------------------------------------------ ids

const slug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'x';

/** Id novo e nunca usado no documento, com o prefixo da app: `pt-eletricidade-…`, `cir-eletricidade-…`, `qd-eletricidade-…`. */
export function novoId(doc, prefixo, base) {
  const usados = new Set();
  const juntar = (arr) => (arr || []).forEach((o) => o && o.id && usados.add(o.id));
  juntar(doc.divisoes); juntar(doc.moveis);
  for (const l of LISTAS) juntar(doc.eletrico?.[l]);
  juntar(doc.agua?.pontos);
  // ids apagados nesta app também ficam reservados (nunca reutilizar)
  for (const id of extensao(doc).idsUsados || []) usados.add(id);
  const raiz = `${prefixo}-${APP}-${slug(base)}`;
  if (!usados.has(raiz)) return raiz;
  for (let n = 2; ; n++) if (!usados.has(`${raiz}-${n}`)) return `${raiz}-${n}`;
}
