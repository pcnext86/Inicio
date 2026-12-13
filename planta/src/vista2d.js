// Vista 2D da planta em SVG: desenhar, selecionar e arrastar divisões, vértices e aberturas.
// Trabalha em mm na planta geral; o ecrã é só uma transformação (ox, oy, k = px por mm).

import { contornoGlobal, contornoExterior, paredeGeom, espessuraDe, area, caixa, dentro, projetar, cantosMovel, add, mul, dist } from './geometria.js';
import { eMinha } from './casa.js';

const NS = 'http://www.w3.org/2000/svg';
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const P = (pts) => pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
const m2 = (mm2) => (mm2 / 1e6).toLocaleString('pt-PT', { maximumFractionDigits: 2 });
const TOL_PX = 10;

/** Ponto bem dentro do polígono para pôr o nome (o centro da caixa, ou o ponto interior mais afastado das paredes). */
function pontoInterior(G, c) {
  const meio = { x: c.x0 + c.l / 2, y: c.y0 + c.a / 2 };
  const folga = (p) => {
    let m = Infinity;
    for (let i = 0; i < G.length; i++) m = Math.min(m, projetar(p, G[i], G[(i + 1) % G.length]).distancia);
    return m;
  };
  if (dentro(meio, G) && folga(meio) > Math.min(c.l, c.a) * 0.3) return meio;
  let melhor = meio, mf = -1;
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
    const p = { x: c.x0 + (c.l * i) / 12, y: c.y0 + (c.a * j) / 12 };
    if (!dentro(p, G)) continue;
    const f = folga(p);
    if (f > mf) { mf = f; melhor = p; }
  }
  return melhor;
}

export class Vista2D {
  /**
   * @param {HTMLElement} el
   * @param {object} app  { estado(), selecionar(sel), comecarEdicao(), editarDivisao(div, fim), criarDivisao(pts), avisar(txt) }
   */
  constructor(el, app) {
    this.el = el;
    this.app = app;
    this.v = { ox: 40, oy: 40, k: 0.06 };
    this.ponteiros = new Map();
    this.arrasto = null;
    this.desenho = null; // {tipo:'ret'|'pol', pontos:[], cursor}
    this.cursor = null;
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.setAttribute('class', 'planta2d');
    el.appendChild(this.svg);
    this.svg.addEventListener('pointerdown', (e) => this.baixo(e));
    this.svg.addEventListener('pointermove', (e) => this.mover(e));
    this.svg.addEventListener('pointerup', (e) => this.cima(e));
    this.svg.addEventListener('pointercancel', (e) => this.cima(e, true));
    this.svg.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15, this.ecra(e)); }, { passive: false });
    this.svg.addEventListener('dblclick', (e) => { if (this.desenho?.tipo === 'pol') { e.preventDefault(); this.fecharPoligono(); } });
    this.enquadrado = false;
  }

  // ------------------------------------------------------------ coordenadas
  ecra(e) { const r = this.svg.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  mm(s) { return { x: (s.x - this.v.ox) / this.v.k, y: (s.y - this.v.oy) / this.v.k }; }
  zoom(f, s) {
    const a = this.mm(s);
    this.v.k = Math.max(0.005, Math.min(2, this.v.k * f));
    this.v.ox = s.x - a.x * this.v.k; this.v.oy = s.y - a.y * this.v.k;
    this.desenhar();
  }
  enquadrar(divs) {
    const pts = divs.flatMap((d) => contornoGlobal(d));
    const r = this.svg.getBoundingClientRect();
    if (!r.width || !r.height) return;
    if (!pts.length) { this.v = { ox: 40, oy: 40, k: 0.06 }; this.desenhar(); return; }
    const c = caixa(pts), m = 900;
    const k = Math.min((r.width - 40) / (c.l + 2 * m), (r.height - 40) / (c.a + 2 * m));
    this.v.k = Math.max(0.005, Math.min(0.5, k));
    this.v.ox = r.width / 2 - (c.x0 + c.l / 2) * this.v.k;
    this.v.oy = r.height / 2 - (c.y0 + c.a / 2) * this.v.k;
    this.enquadrado = true;
    this.desenhar();
  }

  // ------------------------------------------------------------ encaixe
  encaixar(p, ignorarDiv, ignorarVertice) {
    const est = this.app.estado();
    const tol = TOL_PX / this.v.k;
    let x = p.x, y = p.y, bx = tol, by = tol, guia = {};
    for (const d of est.divisoesPiso) {
      contornoGlobal(d).forEach((q, i) => {
        if (d.id === ignorarDiv && i === ignorarVertice) return;
        if (Math.abs(q.x - p.x) < bx) { bx = Math.abs(q.x - p.x); x = q.x; guia.x = q.x; }
        if (Math.abs(q.y - p.y) < by) { by = Math.abs(q.y - p.y); y = q.y; guia.y = q.y; }
      });
    }
    const g = est.grelha || 0;
    if (g > 0) {
      if (guia.x === undefined) x = Math.round(p.x / g) * g;
      if (guia.y === undefined) y = Math.round(p.y / g) * g;
    }
    this.guias = guia;
    return { x: Math.round(x), y: Math.round(y) };
  }

  // ------------------------------------------------------------ ponteiro
  alvo(e) {
    let t = e.target;
    while (t && t !== this.svg) { if (t.dataset?.tipo) return t.dataset; t = t.parentNode; }
    return null;
  }

  baixo(e) {
    this.svg.setPointerCapture?.(e.pointerId);
    const s = this.ecra(e);
    this.ponteiros.set(e.pointerId, s);
    if (this.ponteiros.size === 2) { // pinça: zoom com dois dedos
      const [a, b] = [...this.ponteiros.values()];
      this.arrasto = { tipo: 'pinca', d0: dist(a, b), k0: this.v.k, c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, m: this.mm({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }) };
      return;
    }
    const est = this.app.estado();
    const p = this.mm(s);
    if (est.ferramenta === 'ret' && !est.soLeitura) {
      const q = this.encaixar(p);
      this.desenho = { tipo: 'ret', pontos: [q], cursor: q };
      this.arrasto = { tipo: 'ret', s0: s };
      return;
    }
    if (est.ferramenta === 'pol' && !est.soLeitura) {
      const q = this.encaixar(p);
      if (!this.desenho) this.desenho = { tipo: 'pol', pontos: [], cursor: q };
      const pts = this.desenho.pontos;
      if (pts.length >= 3 && dist(q, pts[0]) * this.v.k < TOL_PX) { this.fecharPoligono(); return; }
      pts.push(q);
      this.desenhar();
      return;
    }
    const a = this.alvo(e);
    const div = a?.div ? est.doc.divisoes.find((d) => d.id === a.div) : null;
    const editavel = div && eMinha(div) && !est.soLeitura;
    if (a?.tipo === 'vertice' && editavel) {
      this.app.selecionar({ div: div.id, vertice: +a.i });
      this.arrasto = { tipo: 'vertice', s0: s, div: structuredClone(div), i: +a.i, iniciou: false };
    } else if (a?.tipo === 'meio' && editavel) {
      this.app.comecarEdicao();
      const novo = this.app.inserirVertice(div.id, +a.i, p);
      this.arrasto = { tipo: 'vertice', s0: s, div: structuredClone(this.app.estado().doc.divisoes.find((d) => d.id === div.id)), i: novo, iniciou: true };
    } else if (a?.tipo === 'abertura') {
      this.app.selecionar({ div: div.id, parede: +a.i, abertura: a.ab });
      if (editavel) {
        const par = div.paredes[+a.i], ab = par.aberturas.find((x) => x.id === a.ab);
        const g = paredeGeom(div, +a.i);
        this.arrasto = { tipo: 'abertura', s0: s, div: structuredClone(div), i: +a.i, ab: a.ab, desvio: projetar(p, g.a, g.b).d - ab.x, iniciou: false };
      }
    } else if (a?.tipo === 'parede') {
      this.app.selecionar({ div: div.id, parede: +a.i });
      if (editavel) this.arrasto = { tipo: 'divisao', s0: s, div: structuredClone(div), p0: p, iniciou: false };
    } else if (a?.tipo === 'divisao') {
      const sel = est.sel;
      if (sel?.div !== div.id || sel.parede !== undefined) this.app.selecionar({ div: div.id });
      if (editavel) this.arrasto = { tipo: 'divisao', s0: s, div: structuredClone(div), p0: p, iniciou: false };
      else this.arrasto = { tipo: 'pan', s0: s, v0: { ...this.v } };
    } else {
      this.arrasto = { tipo: 'pan', s0: s, v0: { ...this.v }, limpar: true };
    }
  }

  mover(e) {
    const s = this.ecra(e);
    if (this.ponteiros.has(e.pointerId)) this.ponteiros.set(e.pointerId, s);
    const p = this.mm(s);
    const A = this.arrasto;
    if (this.desenho && !A) { this.desenho.cursor = this.encaixar(p); this.desenhar(); return; }
    if (!A) return;
    const moveu = dist(s, A.s0 || s) > 4;
    if (A.tipo === 'pinca') {
      if (this.ponteiros.size < 2) return;
      const [a, b] = [...this.ponteiros.values()];
      this.v.k = Math.max(0.005, Math.min(2, A.k0 * dist(a, b) / (A.d0 || 1)));
      const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.v.ox = c.x - A.m.x * this.v.k; this.v.oy = c.y - A.m.y * this.v.k;
      this.desenhar();
      return;
    }
    if (A.tipo === 'pan') {
      if (!moveu && !A.moveu) return;
      A.moveu = true;
      this.v.ox = A.v0.ox + (s.x - A.s0.x); this.v.oy = A.v0.oy + (s.y - A.s0.y);
      this.desenhar();
      return;
    }
    if (A.tipo === 'ret') { this.desenho.cursor = this.encaixar(p); this.desenhar(); return; }
    if (!moveu && !A.iniciou) return;
    if (!A.iniciou) { this.app.comecarEdicao(); A.iniciou = true; }
    const div = structuredClone(A.div);
    if (A.tipo === 'vertice') {
      const G = contornoGlobal(div);
      G[A.i] = this.encaixar(p, div.id, A.i);
      this.app.definirContorno(div, G);
    } else if (A.tipo === 'divisao') {
      // arrasta pelo primeiro vértice, para encaixar a divisão nas outras
      const G = contornoGlobal(div);
      const alvo = this.encaixar(add(G[0], { x: p.x - A.p0.x, y: p.y - A.p0.y }), div.id, -1);
      // também tenta encaixar pelos outros vértices
      let d = { x: alvo.x - G[0].x, y: alvo.y - G[0].y };
      const tol = TOL_PX / this.v.k;
      for (const q of G.slice(1)) {
        const m = this.encaixar(add(q, { x: p.x - A.p0.x, y: p.y - A.p0.y }), div.id, -1);
        const dd = { x: m.x - q.x, y: m.y - q.y };
        if (this.guias.x !== undefined && Math.abs(dd.x - (p.x - A.p0.x)) < tol) d.x = dd.x;
        if (this.guias.y !== undefined && Math.abs(dd.y - (p.y - A.p0.y)) < tol) d.y = dd.y;
      }
      div.canto = { x: Math.round(div.canto.x + d.x), y: Math.round(div.canto.y + d.y) };
    } else if (A.tipo === 'abertura') {
      const g = paredeGeom(div, A.i);
      const par = div.paredes[A.i], ab = par.aberturas.find((x) => x.id === A.ab);
      const g10 = Math.max(10, this.app.estado().grelha || 10);
      ab.x = Math.max(0, Math.min(Math.round(g.L - ab.largura), Math.round((projetar(p, g.a, g.b).d - A.desvio) / g10) * g10));
    }
    this.app.editarDivisao(div, false);
  }

  cima(e, cancelado) {
    this.ponteiros.delete(e.pointerId);
    const A = this.arrasto;
    this.arrasto = this.ponteiros.size ? this.arrasto : null;
    if (!A || A.tipo === 'pinca') { this.arrasto = null; return; }
    if (A.tipo === 'pan') { if (A.limpar && !A.moveu) this.app.selecionar(null); return; }
    if (A.tipo === 'ret') {
      const [a] = this.desenho.pontos, b = this.desenho.cursor;
      this.desenho = null;
      if (!cancelado && Math.abs(b.x - a.x) >= 300 && Math.abs(b.y - a.y) >= 300) {
        this.app.criarDivisao([a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }]);
      } else this.desenhar();
      return;
    }
    this.guias = {};
    if (A.iniciou) this.app.editarDivisao(null, true);
  }

  fecharPoligono() {
    const d = this.desenho;
    this.desenho = null;
    if (d && d.pontos.length >= 3) this.app.criarDivisao(d.pontos);
    else this.desenhar();
  }
  cancelarDesenho() { this.desenho = null; this.desenhar(); }

  // ------------------------------------------------------------ desenho
  desenhar() {
    const est = this.app.estado();
    if (!est.doc) { this.svg.innerHTML = ''; return; }
    const { k, ox, oy } = this.v;
    const T = (p) => ({ x: ox + p.x * k, y: oy + p.y * k });
    const partes = [];
    const r = this.svg.getBoundingClientRect();

    // grelha de 1 m (ou 5 m se estiver muito afastado)
    const passo = k * 1000 >= 12 ? 1000 : 5000;
    const a0 = this.mm({ x: 0, y: 0 }), a1 = this.mm({ x: r.width, y: r.height });
    let g = '';
    for (let x = Math.floor(a0.x / passo) * passo; x <= a1.x; x += passo) g += `M${(ox + x * k).toFixed(1)} 0V${r.height}`;
    for (let y = Math.floor(a0.y / passo) * passo; y <= a1.y; y += passo) g += `M0 ${(oy + y * k).toFixed(1)}H${r.width}`;
    partes.push(`<path class="grelha" d="${g}"/>`);

    // piso de baixo em fundo (com o deslocamento relativo entre os pisos)
    if (est.fantasma && est.divisoesAbaixo.length) {
      for (const d of est.divisoesAbaixo) {
        const G = contornoGlobal(d).map((p) => T({ x: p.x + est.deslocAbaixo.x, y: p.y + est.deslocAbaixo.y }));
        partes.push(`<polygon class="fantasma" points="${P(G)}"/>`);
      }
    }

    const sel = est.sel;
    for (const d of est.divisoesPiso) {
      const G = contornoGlobal(d), E = contornoExterior(d, G);
      const Gs = G.map(T), Es = E.map(T);
      const minha = eMinha(d);
      const ativa = sel?.div === d.id;
      partes.push(`<g class="div${ativa ? ' ativa' : ''}${minha ? '' : ' alheia'}${d.exterior ? ' exterior' : ''}">`);
      partes.push(`<polygon class="chao" data-tipo="divisao" data-div="${esc(d.id)}" points="${P(Gs)}"/>`);
      const n = G.length;
      for (let i = 0; i < n; i++) {
        const geo = paredeGeom(d, i, G), par = d.paredes?.[i] || {};
        const quad = [Gs[i], Gs[(i + 1) % n], Es[(i + 1) % n], Es[i]];
        const selP = ativa && sel.parede === i;
        partes.push(`<polygon class="parede${selP ? ' sel' : ''}${par.tipo === 'exterior' ? ' ext' : ''}" data-tipo="parede" data-div="${esc(d.id)}" data-i="${i}" points="${P(quad)}"/>`);
        const e = espessuraDe(d, par);
        for (const ab of par.aberturas || []) {
          const x0 = Math.max(0, ab.x), x1 = Math.min(geo.L, ab.x + ab.largura);
          if (x1 <= x0) continue;
          const pa = add(geo.a, mul(geo.u, x0)), pb = add(geo.a, mul(geo.u, x1));
          const fa = add(pa, mul(geo.fora, e)), fb = add(pb, mul(geo.fora, e));
          const selA = ativa && sel.abertura === ab.id;
          partes.push(`<g class="abertura ${ab.tipo}${selA ? ' sel' : ''}" data-tipo="abertura" data-div="${esc(d.id)}" data-i="${i}" data-ab="${esc(ab.id)}">`);
          partes.push(`<polygon class="vao" points="${P([pa, pb, fb, fa].map(T))}"/>`);
          if (ab.tipo === 'janela') {
            const m0 = T(add(pa, mul(geo.fora, e / 2))), m1 = T(add(pb, mul(geo.fora, e / 2)));
            partes.push(`<line class="vidro" x1="${m0.x}" y1="${m0.y}" x2="${m1.x}" y2="${m1.y}"/>`);
          } else if (ab.tipo === 'porta') {
            // folha aberta para dentro, dobradiça no início, e o arco
            const L = x1 - x0, f = add(pa, mul(geo.dentro, L));
            const A0 = T(pa), F = T(f), B = T(pb);
            partes.push(`<line class="folha" x1="${A0.x}" y1="${A0.y}" x2="${F.x}" y2="${F.y}"/>`);
            partes.push(`<path class="arco" d="M${F.x} ${F.y}A${L * k} ${L * k} 0 0 ${'0'} ${B.x} ${B.y}"/>`);
          }
          partes.push('</g>');
        }
      }
      // nome e área
      const c = caixa(G), cc = T(pontoInterior(G, c));
      if (k * Math.min(c.l, c.a) > 40) {
        partes.push(`<text class="nome" x="${cc.x}" y="${cc.y - 2}">${esc(d.nome || d.id)}</text>`);
        partes.push(`<text class="txt-area" x="${cc.x}" y="${cc.y + 13}">${m2(area(G))} m²</text>`);
      }
      partes.push('</g>');
    }

    // móveis (só para ver nesta versão)
    for (const m of est.doc.moveis || []) {
      const d = est.divisoesPiso.find((x) => x.id === m.divisao);
      const C = d && cantosMovel(m, d);
      if (!C) continue;
      partes.push(`<polygon class="movel" points="${P(C.map(T))}"><title>${esc(m.nome)} (${esc(m.origem?.app)})</title></polygon>`);
    }

    // seleção: cotas das paredes, vértices e pontos para acrescentar vértices
    const ds = sel && est.divisoesPiso.find((x) => x.id === sel.div);
    if (ds) {
      const G = contornoGlobal(ds), n = G.length;
      const editavel = eMinha(ds) && !est.soLeitura;
      for (let i = 0; i < n; i++) {
        const geo = paredeGeom(ds, i, G);
        const meio = add(geo.a, mul(geo.u, geo.L / 2));
        const t = T(add(meio, mul(geo.dentro, 14 / k + 6 / k)));
        if (geo.L * k > 45) partes.push(`<text class="cota" x="${t.x}" y="${t.y + 4}">${Math.round(geo.L)}</text>`);
        if (editavel && geo.L * k > 30) {
          const q = T(meio);
          partes.push(`<circle class="meio" data-tipo="meio" data-div="${esc(ds.id)}" data-i="${i}" cx="${q.x}" cy="${q.y}" r="6"><title>Arrastar para criar um vértice</title></circle>`);
        }
      }
      if (editavel) G.forEach((p, i) => {
        const q = T(p);
        partes.push(`<circle class="vertice${sel.vertice === i ? ' sel' : ''}" data-tipo="vertice" data-div="${esc(ds.id)}" data-i="${i}" cx="${q.x}" cy="${q.y}" r="7"/>`);
      });
    }

    // guias de encaixe
    if (this.arrasto && this.guias) {
      if (this.guias.x !== undefined) { const x = ox + this.guias.x * k; partes.push(`<line class="guia" x1="${x}" y1="0" x2="${x}" y2="${r.height}"/>`); }
      if (this.guias.y !== undefined) { const y = oy + this.guias.y * k; partes.push(`<line class="guia" x1="0" y1="${y}" x2="${r.width}" y2="${y}"/>`); }
    }

    // desenho em curso
    if (this.desenho) {
      const { tipo, pontos, cursor } = this.desenho;
      if (tipo === 'ret' && cursor) {
        const a = pontos[0], b = cursor;
        const R = [a, { x: b.x, y: a.y }, b, { x: a.x, y: b.y }].map(T);
        partes.push(`<polygon class="novo" points="${P(R)}"/>`);
        const t = T({ x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) });
        partes.push(`<text class="cota forte" x="${t.x}" y="${t.y - 6}">${Math.abs(b.x - a.x)} × ${Math.abs(b.y - a.y)} mm</text>`);
      } else if (tipo === 'pol') {
        const pts = cursor ? [...pontos, cursor] : pontos;
        partes.push(`<polyline class="novo" points="${P(pts.map(T))}"/>`);
        pontos.forEach((p, i) => { const q = T(p); partes.push(`<circle class="vertice${i === 0 ? ' primeiro' : ''}" cx="${q.x}" cy="${q.y}" r="5"/>`); });
        if (cursor && pontos.length) {
          const l = pontos[pontos.length - 1], t = T({ x: (l.x + cursor.x) / 2, y: (l.y + cursor.y) / 2 });
          partes.push(`<text class="cota forte" x="${t.x}" y="${t.y - 6}">${Math.round(dist(l, cursor))}</text>`);
        }
      }
    }
    // escala
    const esc1m = 1000 * k;
    partes.push(`<g class="escala"><line x1="12" y1="${r.height - 14}" x2="${12 + esc1m}" y2="${r.height - 14}"/><text x="${12 + esc1m / 2}" y="${r.height - 20}">1 m</text></g>`);
    this.svg.innerHTML = partes.join('');
  }
}
