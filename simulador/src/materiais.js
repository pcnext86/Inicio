// Materiais feitos em código (sem ficheiros de fora). A cada um junta-se a luz calculada em luz.js.
import * as THREE from 'three';
const sorte = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
const tela = (n, f) => { const c = document.createElement('canvas'); c.width = c.height = n; f(c.getContext('2d'), n, sorte(n * 7 + 13)); return c; };
const cinza = (v, a = 1) => `rgba(${v},${v},${v},${a})`;
// Cada padrão é cinzento à volta do branco: a cor vem do material. [lado em metros, desenho, relevo]
const PADROES = {
  liso: null,
  tinta: [1.2, (g, n, r) => { g.fillStyle = '#f6f6f6'; g.fillRect(0, 0, n, n); for (let i = 0; i < 9000; i++) { g.fillStyle = cinza(r() > 0.5 ? 255 : 225, 0.16); g.fillRect(r() * n, r() * n, 2 + r() * 3, 2 + r() * 3); } }, 0.25],
  soalho: [1.6, (g, n, r) => { const k = 8, h = n / k; for (let i = 0; i < k; i++) { const off = r() * n; for (let j = 0; j < 2; j++) { const v = 205 + r() * 45, x = (off + j * n / 2) % n; for (const X of [x, x - n]) { g.fillStyle = cinza(v); g.fillRect(X, i * h, n / 2, h); g.fillStyle = cinza(70, 0.8); g.fillRect(X, i * h, 2, h); } } for (let q = 0; q < 60; q++) { g.fillStyle = cinza(110, 0.05 + r() * 0.07); g.fillRect(0, i * h + r() * h, n, 1); } g.fillStyle = cinza(60, 0.8); g.fillRect(0, i * h, n, 2); } }, 0.5],
  mosaico: [0.9, (g, n, r) => { g.fillStyle = '#b9b5ae'; g.fillRect(0, 0, n, n); const k = 2, h = n / k; for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { const v = 240 + r() * 12; g.fillStyle = cinza(v); g.fillRect(i * h + 2, j * h + 2, h - 4, h - 4); for (let q = 0; q < 40; q++) { g.fillStyle = cinza(190, 0.07); g.beginPath(); g.ellipse(i * h + r() * h, j * h + r() * h, 30 * r() + 4, 9 * r() + 2, r() * 3, 0, 7); g.fill(); } } }, 0.5],
  azulejo: [0.6, (g, n, r) => { g.fillStyle = '#c9c9c9'; g.fillRect(0, 0, n, n); const k = 3, h = n / k; for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { g.fillStyle = cinza(246 + r() * 9); g.fillRect(i * h + 2, j * h + 2, h - 4, h - 4); } }, 0.6],
  madeira: [0.9, (g, n, r) => { g.fillStyle = '#eee'; g.fillRect(0, 0, n, n); for (let i = 0; i < 260; i++) { const y = r() * n, a = 3 + r() * 7, f = r() * 6; g.strokeStyle = cinza(r() > 0.35 ? 120 : 255, 0.06 + r() * 0.1); g.lineWidth = 0.6 + r() * 2.2; g.beginPath(); for (let x = 0; x <= n; x += 16) g.lineTo(x, y + Math.sin(x / n * 6.283 + f) * a); g.stroke(); } }, 0.25],
  azulejoVelho: [0.6, (g, n, r) => { g.fillStyle = '#f6f3ee'; g.fillRect(0, 0, n, n); const k = 4, h = n / k; for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { const x = i * h + 2.5, y = j * h + 2.5, L = h - 5, v = 206 + r() * 16; g.fillStyle = cinza(v); g.fillRect(x, y, L, L); for (let q = 0; q < 16; q++) { const a = x + r() * L, b = y + r() * L, R = 14 + r() * 30, d = g.createRadialGradient(a, b, 0, a, b, R), c = r() > 0.5 ? '255,255,255' : '150,132,122'; d.addColorStop(0, `rgba(${c},.2)`); d.addColorStop(1, `rgba(${c},0)`); g.fillStyle = d; g.fillRect(x, y, L, L); } } }, 0.5],
  marmore: [1.2, (g, n, r) => { g.fillStyle = '#f2ece4'; g.fillRect(0, 0, n, n); for (let i = 0; i < 90; i++) { const x = r() * n, y = r() * n, a = 0.35 + (r() - 0.5) * 0.5, l = 8 + r() * 46; g.strokeStyle = ['rgba(92,66,52,.55)', 'rgba(150,120,100,.4)', 'rgba(70,58,54,.5)'][i % 3]; g.lineWidth = 1 + r() * 5; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l * 0.5, y + l * a + (r() - 0.5) * 12, x + l, y + l * a); g.stroke(); } }, 0.1],
  riscas: [0.5, (g, n, r) => { for (let y = 0; y < n; y += 7) { g.fillStyle = ['#56626e', '#8b949b', '#39434e', '#c3c2ba', '#6d7780', '#a9a89f'][Math.floor(r() * 6)]; g.fillRect(0, y, n, 7); } for (let i = 0; i < 2600; i++) { g.fillStyle = cinza(r() * 255, 0.18); g.fillRect(r() * n, r() * n, 5, 2); } }, 0.8],
  pedraPartida: [0.7, (g, n, r) => { g.fillStyle = '#b9a898'; g.fillRect(0, 0, n, n); const k = 4, h = n / k; for (let j = 0; j < k; j++) for (let x = -(j % 2) * h * 0.8; x < n; x += h * 1.6) { g.fillStyle = cinza(214 + r() * 34); g.fillRect(x + 3, j * h + 3, h * 1.6 - 6, h - 6); for (let q = 0; q < 26; q++) { g.fillStyle = cinza(r() > 0.5 ? 255 : 150, 0.16); g.beginPath(); g.ellipse(x + r() * h * 1.5, j * h + r() * h, 6 + r() * 26, 4 + r() * 12, r() * 3, 0, 7); g.fill(); } } }, 1.6],
  tecido: [0.25, (g, n, r) => { for (let i = 0; i < n; i += 4) for (let j = 0; j < n; j += 4) { g.fillStyle = cinza(((i + j) / 4 % 2 ? 232 : 205) + r() * 20); g.fillRect(i, j, 4, 4); } }, 0.9],
  cortica: [0.6, (g, n, r) => { g.fillStyle = '#dedede'; g.fillRect(0, 0, n, n); for (let i = 0; i < 7000; i++) { g.fillStyle = cinza(r() > 0.5 ? 250 : 150, 0.1 + r() * 0.12); g.beginPath(); g.ellipse(r() * n, r() * n, 1 + r() * 5, 1 + r() * 3, r() * 3, 0, 7); g.fill(); } }, 0.15],
  argolas: [0.42, (g, n, r) => { g.fillStyle = '#1f8f3a'; g.fillRect(0, 0, n, n); const a = (x, y, k) => { for (const [s, c] of [[1, '#dfe9a0'], [0.78, '#f3f5dd'], [0.56, '#3c9a3a'], [0.36, '#e4ea9a']]) { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, k * s, k * s * 0.92, 0, 0, 7); g.fill(); } }; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) a((i + 0.5) * n / 2, (j + 0.5) * n / 2, n * 0.15); }, 0.1],
  retalhos: [1.3, (g, n, r) => { const k = 4, h = n / k, cs = ['#e3d089', '#d8b9b4', '#efe6c8', '#e9d9a0', '#cfa9a8', '#f0e9d6'], f = ['#5fb0a2', '#5aa877', '#7dbbc6', '#cf9fa6']; for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) { g.fillStyle = cs[(i * 5 + j * 3) % 6]; g.fillRect(i * h, j * h, h, h); const x = (i + 0.5) * h, y = (j + 0.5) * h; if ((i + j) % 2) { g.fillStyle = f[(i + 2 * j) % 4]; g.fillRect(x - h * 0.34, y - h * 0.34, h * 0.68, h * 0.68); } g.fillStyle = (i + j) % 2 ? '#f4efe0' : f[(2 * i + j) % 4]; for (let q = 0; q < 5; q++) { g.save(); g.translate(x, y); g.rotate(q * 1.257); g.beginPath(); g.ellipse(0, -h * 0.15, h * 0.07, h * 0.13, 0, 0, 7); g.fill(); g.restore(); } } }, 0.15],
  folhas: [1.1, (g, n, r) => { g.fillStyle = '#f1efe8'; g.fillRect(0, 0, n, n); const cs = ['#27463c', '#3f6b57', '#7d9a86', '#b9c4b4', '#1f3550']; for (let i = 0; i < 46; i++) { const x = r() * n, y = r() * n, a = r() * 6.3, s = 30 + r() * 62; for (const X of [0, n, -n]) { g.save(); g.translate(x + X, y); g.rotate(a); g.fillStyle = cs[i % 5]; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * 0.35, -s * 0.5, 0, -s); g.quadraticCurveTo(-s * 0.35, -s * 0.5, 0, 0); g.fill(); g.strokeStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -s); g.stroke(); g.restore(); } } }, 0.3],
  flores: [0.28, (g, n, r) => { g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, n, n); for (let i = 0; i < 46; i++) { const x = r() * n, y = r() * n; g.strokeStyle = '#9aa38f'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 20, y + 14, x + 30 * (r() - 0.5), y + 38); g.stroke(); g.fillStyle = ['#c98f95', '#d9c27a', '#a9a4b8', '#b8ad9c'][i % 4]; for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + 7 * Math.cos(k * 1.257), y + 7 * Math.sin(k * 1.257), 5, 0, 7); g.fill(); } } }, 0.2],
  ramos: [1.3, (g, n, r) => { g.fillStyle = '#f3f2ef'; g.fillRect(0, 0, n, n); g.strokeStyle = '#4a4a50'; const ramo = (x, y, a, l, w) => { if (l < 14) return; const X = x + Math.cos(a) * l, Y = y + Math.sin(a) * l; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(X, Y); g.stroke(); ramo(X, Y, a + 0.25 + r() * 0.5, l * 0.74, w * 0.7); if (r() > 0.25) ramo(X, Y, a - 0.3 - r() * 0.5, l * 0.68, w * 0.7); }; for (let i = 0; i < 5; i++) ramo((i + 0.5) * n / 5, n * (0.5 + 0.5 * r()), -1.57 + (r() - 0.5) * 0.5, 74, 4); }, 0.2],
  reboco: [1, (g, n, r) => { g.fillStyle = '#ddd'; g.fillRect(0, 0, n, n); for (let i = 0; i < 16000; i++) { g.fillStyle = cinza(150 + r() * 105, 0.35); g.beginPath(); g.arc(r() * n, r() * n, 1 + r() * 3, 0, 7); g.fill(); } }, 1],
  relva: [1, (g, n, r) => { g.fillStyle = '#999'; g.fillRect(0, 0, n, n); for (let i = 0; i < 14000; i++) { g.strokeStyle = cinza(120 + r() * 135, 0.5); const x = r() * n, y = r() * n; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 8, y - 4 - r() * 8); g.stroke(); } }, 1],
  pedra: [0.8, (g, n, r) => { g.fillStyle = '#e8e8e8'; g.fillRect(0, 0, n, n); for (let i = 0; i < 9000; i++) { g.fillStyle = cinza(60 + r() * 195, 0.35); g.fillRect(r() * n, r() * n, 1 + r() * 3, 1 + r() * 3); } }, 0.1],
};
export const NOMES_PADRAO = { liso: 'Liso', tinta: 'Tinta', soalho: 'Soalho', cortica: 'Cortiça', mosaico: 'Mosaico', azulejo: 'Azulejo', azulejoVelho: 'Azulejo manchado', marmore: 'Mármore', madeira: 'Madeira', tecido: 'Tecido', pedra: 'Pedra', reboco: 'Reboco', relva: 'Relva' };
const txt = new Map();
function texturas(nome) {
  if (txt.has(nome)) return txt.get(nome); const d = PADROES[nome]; if (!d) return null;
  const c = tela(512, d[1]), map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const g = c.getContext('2d').getImageData(0, 0, 512, 512).data, o = new Uint8Array(512 * 512 * 4), L = (x, y) => g[4 * ((y & 511) * 512 + (x & 511)) + 1] / 255;
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) { const i = 4 * (y * 512 + x), a = (L(x - 1, y) - L(x + 1, y)) * d[2] * 2, b = (L(x, y + 1) - L(x, y - 1)) * d[2] * -2, l = Math.hypot(a, b, 1); o[i] = 127.5 + 127.5 * a / l; o[i + 1] = 127.5 + 127.5 * b / l; o[i + 2] = 127.5 + 127.5 / l; o[i + 3] = 255; }
  const nor = new THREE.DataTexture(o, 512, 512);
  for (const t of [map, nor]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / d[0], 1 / d[0]); t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; }
  const r = { map, nor }; txt.set(nome, r); return r;
}
/** Junta a luz calculada (atributo irr, em lux) e deixa o reflexo do ambiente só para o brilho. */
export function luzCalculada(m) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 irr; varying vec3 vIrr;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvIrr = irr;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vIrr;')
      .replace('#include <lights_fragment_maps>', THREE.ShaderChunk.lights_fragment_maps.replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '') + '\nirradiance += max(vIrr, 0.0);')
      .replace('#include <aomap_fragment>', '');
  };
  m.customProgramCacheKey = () => 'irr'; return m;
}
const ms = new Map();
/** mat('madeira', '#7a4a2b', {rug, met, foto}) ; materiais iguais são partilhados */
export function mat(padrao, cor = '#ffffff', o = {}) {
  const k = JSON.stringify([padrao, cor, o]); if (ms.has(k)) return ms.get(k);
  const t = texturas(padrao), C = new THREE.Color(cor);
  const m = new THREE.MeshStandardMaterial({ color: C, roughness: o.rug ?? { mosaico: 0.28, azulejo: 0.15, azulejoVelho: 0.2, marmore: 0.18, riscas: 0.95, pedraPartida: 0.9, soalho: 0.42, cortica: 0.35, madeira: 0.45, pedra: 0.2, tecido: 0.95, liso: 0.5 }[padrao] ?? 0.85, metalness: o.met || 0, map: t?.map || null, normalMap: t?.nor || null, side: o.dupla ? THREE.DoubleSide : THREE.FrontSide });
  if (o.foto) { m.map = new THREE.TextureLoader().load(o.foto); m.map.colorSpace = THREE.SRGBColorSpace; m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; m.map.repeat.set(1 / (o.lado || 1), 1 / (o.lado || 1)); m.normalMap = null; }
  m.userData.rho = Math.min(0.85, 0.2126 * C.r + 0.7152 * C.g + 0.0722 * C.b) * (o.met ? 0.6 : 0.92); m.userData.partilhado = true;
  luzCalculada(m); ms.set(k, m); return m;
}
/** Vidro martelado: deixa passar a luz mas não se vê nada. */
export function fosco() { const k = 'fosco'; if (!ms.has(k)) ms.set(k, new THREE.MeshPhysicalMaterial({ color: '#e6eef0', transparent: true, opacity: 0.72, roughness: 0.7, metalness: 0, depthWrite: false })); return ms.get(k); }
export function vidro() { const k = 'vidro'; if (!ms.has(k)) ms.set(k, new THREE.MeshPhysicalMaterial({ color: '#cfe3ea', transparent: true, opacity: 0.16, roughness: 0.02, metalness: 0, depthWrite: false })); return ms.get(k); }
