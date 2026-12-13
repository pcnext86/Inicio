// Constrói a divisão e a mobília em 3D (Three.js). Usado no ecrã e em VR (escala real 1:1).
// Referencial: x = largura (parede Norte), z = comprimento (parede Oeste), y = altura. Metros.
import * as THREE from 'three';

const ESPESSURA = 0.1;
const COR_CHAO = 0xc8ad8c;
const COR_PAREDE = 0xeeebe3;
const COR_POR_MEDIDA = 0xff8c1a;

const mats = new Map();
function mat(cor, opacidade = 1) {
  const k = `${cor}|${opacidade}`;
  if (!mats.has(k)) {
    const m = new THREE.MeshStandardMaterial({ color: cor, roughness: 0.85, metalness: 0 });
    if (opacidade < 1) Object.assign(m, { transparent: true, opacity: opacidade, depthWrite: false, side: THREE.DoubleSide });
    mats.set(k, m);
  }
  return mats.get(k);
}
const geo = new THREE.BoxGeometry(1, 1, 1);

function caixa(pai, sx, sy, sz, x, y, z, cor, opacidade = 1) {
  const m = new THREE.Mesh(geo, mat(cor, opacidade));
  m.scale.set(Math.max(sx, 0.001), Math.max(sy, 0.001), Math.max(sz, 0.001));
  m.position.set(x, y, z);
  m.castShadow = opacidade === 1;
  m.receiveShadow = true;
  pai.add(m);
  return m;
}

function rectParede(w, a0, a1, d0, d1, W, L) {
  switch (w) {
    case 0: return { x: a0, z: d0, w: a1 - a0, d: d1 - d0 };
    case 1: return { x: W - d1, z: a0, w: d1 - d0, d: a1 - a0 };
    case 2: return { x: a0, z: L - d1, w: a1 - a0, d: d1 - d0 };
    default: return { x: d0, z: a0, w: d1 - d0, d: a1 - a0 };
  }
}

function bloco(pai, w, a0, a1, y0, y1, W, L, cor, op = 1) {
  if (a1 - a0 < 0.005 || y1 - y0 < 0.005) return;
  const comp = w % 2 === 0 ? W : L;
  const e0 = a0 <= 0.001 ? ESPESSURA : 0, e1 = a1 >= comp - 0.001 ? ESPESSURA : 0;
  const r = rectParede(w, a0 - e0, a1 + e1, -ESPESSURA, 0, W, L);
  caixa(pai, r.w, y1 - y0, r.d, r.x + r.w / 2, (y0 + y1) / 2, r.z + r.d / 2, cor, op);
}

function parede(pai, w, div, W, L, H) {
  const comp = w % 2 === 0 ? W : L;
  const abs = (div.aberturas || []).filter((a) => +a.parede === w).sort((a, b) => a.posicao - b.posicao);
  let cursor = 0;
  for (const ab of abs) {
    const p0 = Math.min(Math.max(+ab.posicao, 0), comp), p1 = Math.min(p0 + +ab.largura, comp);
    bloco(pai, w, cursor, p0, 0, H, W, L, COR_PAREDE);
    if (ab.tipo === 'porta') {
      bloco(pai, w, p0, p1, Math.min(ab.altura ?? 2, H), H, W, L, COR_PAREDE);
    } else {
      const pe = ab.peitoril ?? 0.9, topo = Math.min(pe + (ab.altura ?? 1.2), H);
      bloco(pai, w, p0, p1, 0, pe, W, L, COR_PAREDE);
      bloco(pai, w, p0, p1, topo, H, W, L, COR_PAREDE);
      bloco(pai, w, p0, p1, pe, topo, W, L, 0x9fd0ff, 0.25);
    }
    cursor = Math.max(cursor, p1);
  }
  bloco(pai, w, cursor, comp, 0, H, W, L, COR_PAREDE);
}

function cadeira(pai, cor) {
  caixa(pai, 0.44, 0.04, 0.44, 0, 0.46, 0, cor);
  caixa(pai, 0.44, 0.45, 0.04, 0, 0.7, -0.2, cor);
  const esc = new THREE.Color(cor).multiplyScalar(0.7).getHex();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) caixa(pai, 0.035, 0.45, 0.035, sx * 0.19, 0.225, sz * 0.19, esc);
}

function etiqueta(texto, destaque) {
  const c = document.createElement('canvas');
  const linhas = texto.split('\n');
  const ctx = c.getContext('2d');
  ctx.font = 'bold 44px system-ui, sans-serif';
  const larg = Math.max(...linhas.map((l) => ctx.measureText(l).width)) + 40;
  c.width = Math.ceil(larg); c.height = 60 * linhas.length + 20;
  ctx.font = 'bold 44px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(33,37,41,0.78)';
  ctx.beginPath(); ctx.roundRect(0, 0, c.width, c.height, 18); ctx.fill();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  linhas.forEach((l, i) => { ctx.fillStyle = i > 0 || destaque ? '#ffb15c' : '#fff'; ctx.fillText(l, c.width / 2, 40 + i * 60); });
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  const esc = 0.0028;
  s.scale.set(c.width * esc, c.height * esc, 1);
  s.renderOrder = 10;
  return s;
}

/** Peça de mobília: grupo no centro da pegada, frente para +Z local. */
function peca(p, etiquetas) {
  const g = new THREE.Group();
  g.name = p.id;
  g.position.set(p.x, p.elevacao || 0, p.z);
  g.rotation.y = THREE.MathUtils.degToRad(p.rot);
  const w = p.largura, d = p.profundidade, h = p.altura;
  const cor = new THREE.Color(p.cor).getHex();
  const esc = new THREE.Color(p.cor).multiplyScalar(0.75).getHex();
  const claro = new THREE.Color(p.cor).lerp(new THREE.Color(0xffffff), 0.08).getHex();
  switch (p.categoria) {
    case 'cama': {
      caixa(g, w, h * 0.55, d, 0, h * 0.275, 0, cor);
      caixa(g, w - 0.04, h * 0.45, d - 0.06, 0, h * 0.775, 0.02, 0xf5f5f0);
      const hc = p.altura_cabeceira || 1;
      caixa(g, w, hc, 0.06, 0, hc / 2, -d / 2 + 0.03, esc);
      const n = w > 1.2 ? 2 : 1;
      for (let i = 0; i < n; i++) caixa(g, Math.min(0.6, w / n - 0.1), 0.12, 0.35, (i - (n - 1) / 2) * (w / 2), h + 0.06, -d / 2 + 0.3, 0xffffff);
      break;
    }
    case 'sofa':
      caixa(g, w, 0.42, d, 0, 0.21, 0, cor);
      caixa(g, w, h, 0.2, 0, h / 2, -d / 2 + 0.1, esc);
      caixa(g, 0.15, 0.62, d, -w / 2 + 0.075, 0.31, 0, esc);
      caixa(g, 0.15, 0.62, d, w / 2 - 0.075, 0.31, 0, esc);
      break;
    case 'mesa': case 'mesa_baixa': case 'mesa_jantar': {
      caixa(g, w, 0.04, d, 0, h - 0.02, 0, cor);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) caixa(g, 0.05, h - 0.04, 0.05, sx * (w / 2 - 0.06), (h - 0.04) / 2, sz * (d / 2 - 0.06), esc);
      const nc = p.cadeiras || 0, npl = Math.ceil(nc / 2);
      for (let i = 0; i < nc; i++) {
        const lado = i % 2 === 0 ? 1 : -1, k = Math.floor(i / 2);
        const c = new THREE.Group();
        c.position.set((k - (npl - 1) / 2) * (w / Math.max(npl, 1)), 0, lado * (d / 2 + 0.25));
        c.rotation.y = lado < 0 ? 0 : Math.PI;
        cadeira(c, 0x5a4d47);
        g.add(c);
      }
      break;
    }
    case 'cadeira': cadeira(g, cor); break;
    case 'roupeiro': {
      caixa(g, w, h, d, 0, h / 2, 0, cor);
      const n = Math.max(1, Math.round(w / 0.5)), lp = w / n;
      for (let i = 0; i < n; i++) {
        caixa(g, lp - 0.006, h - 0.02, 0.02, -w / 2 + lp * (i + 0.5), h / 2, d / 2 + 0.01, claro);
        caixa(g, 0.02, 0.25, 0.03, -w / 2 + lp * (i + 0.5) + (lp / 2 - 0.06) * (i % 2 === 0 ? 1 : -1), 1.05, d / 2 + 0.03, 0x888888);
      }
      break;
    }
    case 'estante': {
      caixa(g, w, h, 0.02, 0, h / 2, -d / 2 + 0.01, esc);
      caixa(g, 0.02, h, d, -w / 2 + 0.01, h / 2, 0, cor);
      caixa(g, 0.02, h, d, w / 2 - 0.01, h / 2, 0, cor);
      for (let y = 0; y <= h + 0.001; y += 0.38) caixa(g, w, 0.02, d, 0, Math.min(y, h - 0.01) + 0.01, 0, cor);
      break;
    }
    case 'cozinha': {
      caixa(g, w, h - 0.12, d - 0.03, 0, 0.1 + (h - 0.12) / 2, -0.015, cor);
      caixa(g, w, 0.1, d - 0.08, 0, 0.05, -0.04, 0x4d4d4d);
      caixa(g, w, 0.03, d, 0, h - 0.015, 0, 0x3d3d42);
      const n = Math.max(1, Math.round(w / 0.6));
      for (let i = 0; i < n; i++) caixa(g, w / n - 0.006, h - 0.17, 0.02, -w / 2 + (w / n) * (i + 0.5), 0.1 + (h - 0.17) / 2, d / 2 - 0.02, claro);
      break;
    }
    case 'sanita':
      caixa(g, w, 0.4, d * 0.65, 0, 0.2, d * 0.17, cor);
      caixa(g, w, h, 0.18, 0, h / 2, -d / 2 + 0.09, cor);
      break;
    case 'duche':
      caixa(g, w, h, d, 0, h / 2, 0, cor);
      caixa(g, 0.01, 1.9, d, w / 2, 0.95 + h, 0, 0xb3d9ff, 0.25);
      break;
    default:
      caixa(g, w, h, d, 0, h / 2, 0, cor);
      caixa(g, w - 0.02, 0.01, 0.01, 0, h - 0.06, d / 2 + 0.005, esc);
  }
  if (p.por_medida) {
    const t = 0.03;
    caixa(g, w + t, 0.01, t, 0, 0.006, d / 2 + t / 2, COR_POR_MEDIDA);
    caixa(g, w + t, 0.01, t, 0, 0.006, -d / 2 - t / 2, COR_POR_MEDIDA);
    caixa(g, t, 0.01, d, w / 2 + t / 2, 0.006, 0, COR_POR_MEDIDA);
    caixa(g, t, 0.01, d, -w / 2 - t / 2, 0.006, 0, COR_POR_MEDIDA);
  }
  if (etiquetas) {
    const sub = p.app ? `\n${p.app === 'mobila' ? 'Mobila' : p.app}${p.fixo ? ' · fixo' : ''}` : p.por_medida ? '\npor medida' : '';
    const e = etiqueta(p.nome + sub, false);
    e.position.set(0, h + 0.3, 0);
    g.add(e);
  }
  return g;
}

/** Limpa `grupo` e constrói lá dentro a divisão. Devolve as 4 paredes (para a câmara esconder). */
export function construirSala(grupo, div, resultado, { etiquetas = true } = {}) {
  for (const c of [...grupo.children]) {
    grupo.remove(c);
    c.traverse((o) => { if (o.material?.map) { o.material.map.dispose(); o.material.dispose(); } });
  }
  const W = +div.largura, L = +div.comprimento, H = +div.altura;
  caixa(grupo, W, 0.02, L, W / 2, -0.01, L / 2, COR_CHAO);
  // grelha de 1 m para dar noção de escala
  for (let x = 1; x < W - 0.01; x++) caixa(grupo, 0.01, 0.002, L, x, 0.001, L / 2, 0x8c7359);
  for (let z = 1; z < L - 0.01; z++) caixa(grupo, W, 0.002, 0.01, W / 2, 0.001, z, 0x8c7359);

  const paredes = [];
  for (let w = 0; w < 4; w++) {
    const g = new THREE.Group();
    g.name = 'parede' + w;
    grupo.add(g);
    paredes.push(g);
    parede(g, w, div, W, L, H);
  }
  // zona de abertura das portas
  for (const ab of div.aberturas || []) {
    if (ab.tipo !== 'porta') continue;
    const r = rectParede(+ab.parede, +ab.posicao, +ab.posicao + +ab.largura, 0, +ab.largura, W, L);
    caixa(grupo, r.w, 0.004, r.d, r.x + r.w / 2, 0.003, r.z + r.d / 2, 0x4d99ff, 0.35);
  }
  for (const p of [...(resultado.colocadas || []), ...(resultado.extra || [])]) grupo.add(peca(p, etiquetas));
  return paredes;
}

/** Esconde as paredes que ficam entre a câmara e o interior da divisão. */
export function esconderParedes(paredes, camPos, div, deCima) {
  if (paredes.length !== 4) return;
  const W = +div.largura, L = +div.comprimento;
  const pts = [[W / 2, 0], [W, L / 2], [W / 2, L], [0, L / 2]];
  const nrm = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let i = 0; i < 4; i++) {
    const fora = (camPos.x - pts[i][0]) * nrm[i][0] + (camPos.z - pts[i][1]) * nrm[i][1] > 0;
    paredes[i].visible = deCima || !fora;
  }
}
