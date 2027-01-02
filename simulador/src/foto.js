// Modo fotografia: segue os raios de luz um a um (path tracing). Quanto mais tempo, mais limpa fica a imagem.
import * as THREE from 'three';
import { WebGLPathTracer, DenoiseMaterial } from 'three-gpu-pathtracer';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { FEITIOS } from './modelos.js';
import { olho } from './mundo.js';
import * as sim from './sim.js';

/** Solta a memória da placa: o dispose da própria biblioteca falha a meio. */
const solta = (o, n = 0) => { if (!o || typeof o !== 'object' || n > 3) return; for (const k of ['_pathTracer', '_primaryTarget', '_blendTargets', '_sobolTarget', '_renderQuad', '_fsQuad', '_quad', 'material', 'uniforms']) if (o[k] && typeof o[k] === 'object') solta(o[k], n + 1); if (Array.isArray(o)) for (const x of o) solta(x, n + 1); for (const u of Object.values(o)) if (u?.value?.isTexture) try { u.value.dispose(); } catch { /* já solta */ } if (o.isMaterial || o.isRenderTarget || o.isWebGLRenderTarget) try { o.dispose(); } catch { /* já solto */ } };

export class Foto {
  /** partilha: usar sempre o mesmo traçador (na torre, que faz muitas seguidas). */
  constructor(renderer, mundo, partilha = false) { this.r = renderer; this.mundo = mundo; this.partilha = partilha; }
  /** Cena só para a fotografia: mesmas formas, luzes verdadeiras em vez da luz calculada. */
  cena(S, t, dentro) {
    const w = this.mundo, M = w.M, k = w.escala, C = new THREE.Scene(), troca = new Map(); w.raiz.updateMatrixWorld(true);
    const luzes = new Set(M.aparelhos.filter((a) => sim.LUZES.has(a.tipo)).map((a) => w.itens.get(a.id)));
    w.raiz.traverse((o) => {
      if (!o.isMesh || o.userData.sombra) return; let v = o; while (v) { if (!v.visible) return; v = v.parent; }
      if (o.userData.teto && !dentro) return; if (o.userData.fino && !dentro) return;
      let de = o; while (de && !luzes.has(de)) de = de.parent; // o candeeiro não tapa a sua própria luz
      let m = de ? null : troca.get(o.material); if (!m || o.userData.brilha) {
        if (o.userData.brilha) { const c = o.material.color.clone(); m = new THREE.MeshStandardMaterial({ color: '#000', emissive: o.userData.brilha === 'luz' ? c : '#fff', roughness: 0.4 }); if (o.material.map) { m.emissiveMap = o.material.map; m.emissiveIntensity = c.r; } else { m.emissive = c; } m.side = o.material.side; }
        else if (o.material.transparent) m = new THREE.MeshPhysicalMaterial({ color: '#eef6f8', roughness: 0.02, transmission: 1, thickness: 0, ior: 1.0, side: 2 });
        else { const s = o.material; m = new THREE.MeshStandardMaterial({ color: s.color, map: s.map, normalMap: null, roughness: Math.max(0.06, s.roughness), metalness: s.metalness, side: s.side === 2 || o.userData.parede ? 2 : 0 }); }
        if (de) { m.castShadow = false; if (o.userData.brilha === 'luz') m.emissive.multiplyScalar(0.5); } else if (!o.userData.brilha) troca.set(o.material, m);
      }
      const g = new THREE.BufferGeometry(); for (const a of ['position', 'normal', 'uv']) g.setAttribute(a, o.geometry.attributes[a]); g.setIndex(o.geometry.index); const me = new THREE.Mesh(g, m); me.matrixAutoUpdate = false; me.matrix.copy(o.matrixWorld); me.matrixWorld.copy(o.matrixWorld); C.add(me);
    });
    const perto = this.mundo.vista.div;
    M.aparelhos.forEach((a, i) => {
      if (!sim.LUZES.has(a.tipo) || !sim.acesa(M, a) || !w.itens.get(a.id)?.visible) return; let fs = w.fontes(a); const dif = a.tipo === 'fita' && a.modo !== 'branco' && a.efeito; if (fs.length > 1 && !dif) fs = [[a.id, fs.flatMap(([, f]) => f)]]; const n = fs.length; // menos luzes = menos grão
      fs.forEach(([, f], g) => {
        const c = olho(a, sim.corDe(a, t, i * 0.37 + g * 0.22)), y = Math.max(0.05, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]), q = a.modo === 'cor' || a.efeito, lm = (a.lm || 800) * (a.brilho ?? 100) / 100 * (q ? 0.55 : 1 / y) * k / n, cor = new THREE.Color().setRGB(...c);
        const q3 = w.desvio(a.piso), cx = q3[0] + f.reduce((s, p) => s + p.x, 0) / f.length, cy = q3[1] + f.reduce((s, p) => s + p.y, 0) / f.length, cz = q3[2] + f.reduce((s, p) => s + p.z, 0) / f.length;
        if (a.tipo === 'fita' || a.feitio === 'plafon') { const L = a.tipo === 'fita' ? (a.comp || 2) / n : 0.24, A = a.tipo === 'fita' ? 0.02 : 0.24, v = a.sentido === 'v', N = f[0].n, l = new THREE.RectAreaLight(cor, lm / (L * A * Math.PI), v ? A : L, v ? L : A); l.position.set(cx + N[0] * 0.01, cy + N[1] * 0.01, cz + N[2] * 0.01); l.lookAt(cx + N[0], cy + N[1], cz + N[2]); C.add(l); }
        else { const l = new THREE.PointLight(cor, lm / (4 * Math.PI), 0, 2); l.position.set(cx, cy, cz); C.add(l); }
      });
    });
    if (w.sol.visible) { const l = new THREE.DirectionalLight(w.sol.color, w.sol.intensity); l.position.copy(w.sol.position); l.target.position.copy(w.sol.target.position); C.add(l, l.target); }
    C.background = new THREE.Color().setRGB(...w.ceu); const e = new THREE.DataTexture(new Float32Array(4 * 4 * 2).map((_, i) => [...w.ceu, 1][i % 4]), 4, 2, THREE.RGBAFormat, THREE.FloatType); e.mapping = THREE.EquirectangularReflectionMapping; e.needsUpdate = true; C.environment = e; C.environmentIntensity = dentro || perto ? 1 : 0.8; C.updateMatrixWorld(true); return C;
  }
  abre(camera, S, t, dentro, leve) {
    const p = this.pt = (this.partilha && Foto.pt) || new WebGLPathTracer(this.r); if (this.partilha) Foto.pt = p; p.bounces = leve ? 5 : 8; p.filterGlossyFactor = 0.6; p.renderScale = leve ? 0.6 : 1; p.tiles.set(leve ? 2 : 3, leve ? 2 : 3); p.dynamicLowRes = true; p.lowResScale = 0.2; p.minSamples = 1; p.fadeDuration = 200; p.rasterizeScene = false; const q = this.limpo = new FullScreenQuad(new DenoiseMaterial({ blending: THREE.NoBlending })); q.material.fragmentShader = q.material.fragmentShader.replace('centrPx.rgb *= centrPx.a;', () => `centrPx.rgb *= centrPx.a;
      vec3 soma = vec3(0.0); float ps = 0.0; vec2 tam = vec2(textureSize(tex, 0)); // pontos soltos muito claros ou escuros: segue os vizinhos
      for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) { if (i == 0 && j == 0) continue; vec3 v = texture2D(tex, uv + vec2(i, j) / tam).rgb; float w = 1.0 / (1.0 + dot(v, vec3(1.0))); soma += v * w; ps += w; }
      vec3 med = soma / ps; float lc = dot(centrPx.rgb, vec3(0.33)), lm = dot(med, vec3(0.33)); if (lc > lm * 1.6 + 0.05 || lc < lm * 0.5) centrPx.rgb = med;`);
    p.renderToCanvasCallback = (alvo, r) => { const u = q.material.uniforms, n = Math.max(1, p.samples); u.map.value = alvo.texture; u.sigma.value = 2; u.kSigma.value = 2; u.threshold.value = Math.min(1.5, Math.max(0.07, 2 / Math.sqrt(n))); const ac = r.autoClear; r.autoClear = false; q.render(r); r.autoClear = ac; }; this.C = this.cena(S, t, dentro); p.setScene(this.C, camera);
  }
  mexeu() { this.pt?.updateCamera(); }
  passo() { this.pt.renderSample(); return this.pt.samples; }
  fecha() { this.limpo?.dispose(); if (!this.partilha) solta(this.pt); this.pt = null; this.C?.traverse((o) => { if (o.isMesh) { o.material.dispose(); } }); this.C = null; }
}
