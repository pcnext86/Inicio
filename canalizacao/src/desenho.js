// Desenhos em SVG: planta, isométrico e esquema em árvore. Devolvem texto; sem DOM.
import { APARELHOS, EQUIPAMENTOS, REDES } from './catalogo.js';
import { paredeAB, doMovel, divisaoDe } from './geometria.js';
import { percorrer } from './rede.js';
import { posicaoLigacao } from './pontos.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const num = (v, c = 1) => Number(v).toLocaleString('pt-PT', { minimumFractionDigits: 0, maximumFractionDigits: c });
const canto = (d) => [d.canto?.x || 0, d.canto?.y || 0];

/** Lugar de um aparelho na planta geral e a direção para dentro da divisão. */
export function lugar(doc, ap) {
  const rede = ['esgoto', 'af', 'aq'].find((r) => APARELHOS[ap.tipo]?.[r]);
  const pos = rede && posicaoLigacao(doc, ap, rede);
  if (!pos) return null;
  const d = divisaoDe(doc, pos.divisao), [cx, cy] = canto(d);
  const w = paredeAB(d, pos.parede);
  return { x: cx + pos.pos.x, y: cy + pos.pos.y, n: w && !ap.movel ? [-w.u[1], w.u[0]] : [0, 0], divisao: d };
}

export function limitesPlanta(doc, piso) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const inclui = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const d of doc.divisoes || []) {
    if (piso != null && (d.piso || '') !== piso) continue;
    const [cx, cy] = canto(d);
    for (const [x, y] of d.contorno || []) inclui(cx + x, cy + y);
  }
  for (const e of doc.extensoes?.canalizacao?.projeto?.equipamentos || []) {
    const d = divisaoDe(doc, e.divisao);
    if (d && (piso == null || (d.piso || '') === piso)) inclui(canto(d)[0] + e.pos.x, canto(d)[1] + e.pos.y);
  }
  if (!Number.isFinite(x0)) return { x: 0, y: 0, w: 5000, h: 4000 };
  const m = 700;
  return { x: x0 - m, y: y0 - m, w: x1 - x0 + 2 * m, h: y1 - y0 + 2 * m };
}

export function planta(doc, proj, calc, { piso = null, redes, selecionado, vista }) {
  const s = [], r = 130, f = 130;
  const mostra = (d) => d && (piso == null || (d.piso || '') === piso);
  for (const d of (doc.divisoes || []).filter(mostra)) {
    const [cx, cy] = canto(d);
    s.push(`<polygon points="${d.contorno.map(([x, y]) => `${cx + x},${cy + y}`).join(' ')}" class="chao"/>`);
    for (const w of d.paredes || []) {
      const ab = paredeAB(d, w.id);
      if (!ab) continue;
      s.push(`<line x1="${cx + ab.a[0]}" y1="${cy + ab.a[1]}" x2="${cx + ab.b[0]}" y2="${cy + ab.b[1]}" class="parede"/>`);
      for (const o of w.aberturas || []) {
        const x = cx + ab.a[0] + ab.u[0] * o.x, y = cy + ab.a[1] + ab.u[1] * o.x;
        s.push(`<line x1="${x}" y1="${y}" x2="${x + ab.u[0] * o.largura}" y2="${y + ab.u[1] * o.largura}" class="abertura ${esc(o.tipo)}"/>`);
      }
    }
    const xs = d.contorno.map((v) => v[0]), ys = d.contorno.map((v) => v[1]);
    s.push(`<text x="${cx + (Math.min(...xs) + Math.max(...xs)) / 2}" y="${cy + (Math.min(...ys) + Math.max(...ys)) / 2}" class="nome-div" font-size="190">${esc(d.nome)}</text>`);
  }
  for (const m of doc.moveis || []) {
    const d = divisaoDe(doc, m.divisao);
    if (!mostra(d) || !m.pos || !m.dim) continue;
    const [cx, cy] = canto(d);
    const ps = [[0, 0], [m.dim.l, 0], [m.dim.l, m.dim.p], [0, m.dim.p]].map(([x, y]) => doMovel(m, { x, y, z: 0 })).map((p) => `${cx + p.x},${cy + p.y}`).join(' ');
    s.push(`<polygon points="${ps}" class="movel"><title>${esc(m.nome)}</title></polygon>`);
  }
  // tubos: esgoto por baixo, água por cima, com um pequeno afastamento para não se taparem
  const des = { esgoto: 0, af: 35, aq: -35 };
  for (const rede of ['esgoto', 'af', 'aq']) {
    if (!redes.has(rede)) continue;
    for (const g of calc.grupos.filter((x) => x.rede === rede)) percorrer(g.trocos, (t) => {
      for (let i = 1; i < t.pontos.length; i++) {
        const a = t.pontos[i - 1], b = t.pontos[i], p = t.pisos[i - 1];
        // subida ou descida entre pisos: uma bola em cada piso que atravessa
        if (a[0] === b[0] && a[1] === b[1]) {
          const passa = calc.pisos.filter((n) => n.cota > Math.min(a[2], b[2]) - 200 && n.cota < Math.max(a[2], b[2]) + 200);
          if (passa.length > 1) for (const n of passa) if (piso == null || n.id === piso)
            s.push(`<circle cx="${a[0] - n.desvio.x + des[rede]}" cy="${a[1] - n.desvio.y + des[rede]}" r="60" fill="#fff" class="subida" style="stroke:${REDES[rede].cor}"><title>${esc(REDES[rede].nome)}: passa entre pisos, ø${t.D}</title></circle>`);
        }
        if (piso != null && p.id !== piso) continue;
        if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) < 1) continue;
        const k = des[rede], q = (v) => `${v[0] - p.desvio.x + k},${v[1] - p.desvio.y + k}`;
        s.push(`<polyline points="${q(a)} ${q(b)}" class="tubo ${rede}" style="stroke-width:${rede === 'esgoto' ? Math.max(40, t.D * 0.8) : 26 + t.D * 0.5}"><title>${esc(REDES[rede].nome)} ø${t.D} · ${num(t.L)} m</title></polyline>`);
      }
    });
  }
  const sinal = (o, x, y, letra, cls, atr, titulo) => s.push(`<g class="${cls}${selecionado === o.id ? ' sel' : ''}" ${atr}="${esc(o.id)}" transform="translate(${x} ${y})">${cls.includes('equip') ? `<rect x="${-r}" y="${-r}" width="${2 * r}" height="${2 * r}" rx="30"/>` : `<circle r="${r}"/>`}<text y="${f * 0.35}" font-size="${letra.length > 2 ? f * 0.85 : f}">${letra}</text><title>${esc(titulo)}</title></g>`);
  for (const ap of proj.aparelhos) {
    const l = lugar(doc, ap);
    if (l && mostra(l.divisao)) sinal(ap, l.x + l.n[0] * r * 1.2, l.y + l.n[1] * r * 1.2, APARELHOS[ap.tipo].letra, 'aparelho', 'data-ap', ap.nome);
  }
  for (const e of proj.equipamentos) {
    const d = divisaoDe(doc, e.divisao);
    if (mostra(d)) sinal(e, canto(d)[0] + e.pos.x, canto(d)[1] + e.pos.y, EQUIPAMENTOS[e.tipo].letra, 'equip', 'data-eq', e.nome);
  }
  // os tubos de queda passam por todos os pisos: nos outros aparecem a tracejado
  for (const q of calc.quedas) for (const p of calc.pisos) {
    if (p === q.piso || (piso != null && p.id !== piso)) continue;
    s.push(`<g class="passagem" transform="translate(${q.x - p.desvio.x} ${q.y - p.desvio.y})"><circle r="${r}"/><text y="${f * 0.35}" font-size="${f}">TQ</text><title>${esc(q.nome)}, que vem de ${esc(q.piso.nome)}</title></g>`);
  }
  const v = vista || limitesPlanta(doc, piso);
  return `<svg id="planta" viewBox="${v.x} ${v.y} ${v.w} ${v.h}" preserveAspectRatio="xMidYMid meet">${s.join('')}</svg>`;
}

const ESTILO = `text{font-family:system-ui,"Segoe UI",sans-serif;fill:#212529}.chao3{fill:#f1f3f5;fill-opacity:.55;stroke:#adb5bd}.eti{font-weight:600;paint-order:stroke;stroke:#fff;stroke-linejoin:round}.cor-af{stroke:${REDES.af.cor}}.cor-aq{stroke:${REDES.aq.cor}}.cor-esgoto{stroke:${REDES.esgoto.cor}}.tubo3{fill:none;stroke-linecap:round;stroke-linejoin:round}`;

/** Isométrico (30°) das redes escolhidas, com os pisos empilhados. */
export function isometrico(doc, calc, { redes, piso = null }) {
  const C = Math.cos(Math.PI / 6), S = 0.5;
  const iso = ([x, y, z]) => [(x - y) * C, (x + y) * S - z];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const P = (p) => { const q = iso(p); x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); return q.map((v) => Math.round(v)).join(','); };
  const chao = [], tubos = [], textos = [];
  const usados = new Set(calc.pisos.filter((p) => piso == null || p.id === piso));
  for (const d of doc.divisoes || []) {
    const p = calc.pisos.find((q) => q.id === (d.piso || ''));
    if (!usados.has(p)) continue;
    chao.push(`<polygon class="chao3" stroke-width="12" points="${d.contorno.map(([x, y]) => P([canto(d)[0] + x + p.desvio.x, canto(d)[1] + y + p.desvio.y, p.cota])).join(' ')}"/>`);
  }
  const eti = []; // etiquetas já postas, para não escrever umas por cima das outras
  const texto = (p, t, tam, cor) => {
    let [x, y] = iso(p);
    const larg = t.length * tam * 0.55;
    for (let k = 0; k < 14 && eti.some((e) => Math.abs(e.x - x) < (e.l + larg) / 2 && Math.abs(e.y - y) < tam * 1.05); k++) y -= tam * 1.05;
    eti.push({ x, y, l: larg });
    x0 = Math.min(x0, x - larg / 2); x1 = Math.max(x1, x + larg / 2); y0 = Math.min(y0, y - tam);
    textos.push(`<text class="eti" x="${Math.round(x)}" y="${Math.round(y)}" text-anchor="middle" font-size="${tam}" stroke-width="${tam / 4}" style="fill:${cor}">${esc(t)}</text>`);
  };
  const nomes = new Map();
  for (const g of calc.grupos.filter((x) => redes.has(x.rede))) percorrer(g.trocos, (t) => {
    if (piso != null && !t.pisos.some((p) => p.id === piso)) return;
    tubos.push(`<polyline class="tubo3 cor-${g.rede}" stroke-width="${g.rede === 'esgoto' ? 50 : 32}" points="${t.pontos.map(P).join(' ')}"/>`);
    let m = 0, melhor = null; // etiqueta no segmento mais comprido
    for (let i = 1; i < t.pontos.length; i++) { const a = t.pontos[i - 1], b = t.pontos[i], L = Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]); if (L > m) { m = L; melhor = a.map((v, k) => (v + b[k]) / 2); } }
    if (t.L >= 0.6) texto(melhor, 'ø' + t.D, 120, REDES[g.rede].cor);
    if (t.terminal) { const v = nomes.get(t.terminal.id); if (!v || t.terminal.p[2] > v.p[2]) nomes.set(t.terminal.id, t.terminal); }
    nomes.set(g.raiz.id, nomes.get(g.raiz.id) || g.raiz);
  });
  if (redes.has('esgoto')) for (const q of calc.quedas) {
    tubos.push(`<polyline class="tubo3 cor-esgoto" stroke-width="75" points="${P([q.x, q.y, q.zBase])} ${P([q.x, q.y, q.zTopo])}"/>`);
    texto([q.x, q.y, q.zTopo + 150], `${q.nome} ø${q.D}`, 150, REDES.esgoto.cor);
    nomes.delete(q.id);
  }
  for (const n of nomes.values()) texto([n.p[0], n.p[1], n.p[2] + 130], n.nome, 140, '#212529');
  if (!tubos.length) return '';
  const m = 300, w = x1 - x0 + 2 * m, h = y1 - y0 + 2 * m;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="folha" viewBox="${Math.round(x0 - m)} ${Math.round(y0 - m)} ${Math.round(w)} ${Math.round(h)}" preserveAspectRatio="xMidYMid meet"><style>${ESTILO}</style>${chao.join('')}${tubos.join('')}${textos.join('')}</svg>`;
}

/** Esquema em árvore (sem escala): da origem para os aparelhos, ou dos aparelhos para a saída no esgoto. */
export function esquema(calc, rede) {
  const PX = 190, PY = 46, s = [];
  let linha = 0, fundo = 0;
  const caixa = (x, y, t, forte) => s.push(`<rect x="${x}" y="${y - 14}" width="150" height="28" rx="5" fill="${forte ? '#e7f5ff' : '#fff'}" stroke="#495057"/><text x="${x + 75}" y="${y + 4}" text-anchor="middle" font-size="11.5"${forte ? ' font-weight="700"' : ''}>${esc(t.length > 24 ? t.slice(0, 23) + '…' : t)}</text>`);
  const gs = calc.grupos.filter((g) => g.rede === rede);
  const feitos = new Set();
  // um terminal que é raiz de outro grupo (coletor, tubo de queda, caixa de pavimento) continua nesse grupo
  const seguintes = (id, atual) => gs.filter((g) => g.raiz.id === id && g !== atual && !feitos.has(g));
  const ramo = (t, x, atual) => {
    const continua = t.terminal ? seguintes(t.terminal.id, atual) : [];
    continua.forEach((g) => feitos.add(g));
    const filhos = [...t.filhos.map((f) => [f, atual]), ...continua.flatMap((g) => g.trocos.map((f) => [f, g]))];
    const xf = x + PX, saida = t.terminal ? xf + 150 : xf;
    const ys = filhos.map(([f, g]) => ramo(f, saida, g));
    const y = ys.length ? (ys[0] + ys.at(-1)) / 2 : 30 + linha++ * PY;
    s.push(`<line x1="${x}" y1="${y}" x2="${xf}" y2="${y}" stroke="${REDES[rede].cor}" stroke-width="2.5"/>`);
    s.push(`<text x="${x + 8}" y="${y - 6}" font-size="11">ø${t.D} · ${num(t.L)} m</text><text x="${x + 8}" y="${y + 14}" font-size="10" style="fill:#868e96">${rede === 'esgoto' ? num(t.Q, 0) + ' l/min' : num(t.Q, 2) + ' l/s · ' + num(t.V) + ' m/s'}</text>`);
    if (t.terminal) caixa(xf, y, t.terminal.nome, filhos.length > 0);
    if (ys.length > 1) s.push(`<line x1="${saida}" y1="${ys[0]}" x2="${saida}" y2="${ys.at(-1)}" stroke="${REDES[rede].cor}" stroke-width="2.5"/>`);
    fundo = Math.max(fundo, saida);
    return y;
  };
  const ids = new Set(gs.flatMap((g) => { const l = []; percorrer(g.trocos, (t) => t.terminal && l.push(t.terminal.id)); return l; }));
  const raizes = new Map();
  for (const g of gs) if (!ids.has(g.raiz.id)) raizes.set(g.raiz.id, [...(raizes.get(g.raiz.id) || []), g]);
  for (const l of raizes.values()) {
    l.forEach((g) => feitos.add(g));
    const ys = l.flatMap((g) => g.trocos.map((t) => ramo(t, 160, g)));
    const y = (ys[0] + ys.at(-1)) / 2;
    if (ys.length > 1) s.push(`<line x1="160" y1="${ys[0]}" x2="160" y2="${ys.at(-1)}" stroke="${REDES[rede].cor}" stroke-width="2.5"/>`);
    caixa(10, y, l[0].raiz.nome, true);
  }
  if (!s.length) return '';
  const W = fundo + 20, H = linha * PY + 20;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="arvore" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><style>${ESTILO}</style>${s.join('')}</svg>`;
}
