// Modelo 3D de um aparelho, sozinho, a rodar devagar: para a janela de informações.
import * as THREE from 'three';
import { aparelho } from './modelos.js';
const W = 300, H = 170;
export class Retrato {
  constructor() {
    this.tela = Object.assign(document.createElement('canvas'), { className: 'ret' }); const r = this.r = new THREE.WebGLRenderer({ canvas: this.tela, alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); r.setSize(W, H, false); r.toneMapping = THREE.ACESFilmicToneMapping;
    this.cena = new THREE.Scene(); const s = new THREE.DirectionalLight('#fff4e6', 3.2), f = new THREE.DirectionalLight('#a9c8ff', 1.4); s.position.set(2, 3, 4); f.position.set(-3, 1, -2); this.cena.add(new THREE.HemisphereLight('#ffffff', '#5a6472', 2.2), s, f); this.cam = new THREE.PerspectiveCamera(28, W / H, 0.01, 20); this.fotos = new Map(); this.meus = [];
  }
  /** Os materiais da casa levam a luz já calculada das divisões; aqui usam-se cópias simples. */
  poe(a) {
    this.tira(); const g = this.g = new THREE.Group(), m = aparelho(a); m.traverse((o) => { if (!o.isMesh) return; const v = o.material, brilha = o.userData.brilha, c = brilha ? new THREE.MeshBasicMaterial({ color: brilha === 'ecra' && v.map ? '#ffffff' : o.userData.cor || '#ffffff', map: v.map, side: v.side }) : new THREE.MeshStandardMaterial({ color: v.color, map: v.map, roughness: Math.max(0.3, v.roughness), metalness: v.metalness * 0.5, side: v.side }); if (c.color.getHSL({}).l < 0.04 && !brilha) c.color.set('#2b2e33'); o.material = c; this.meus.push(c, o.geometry); });
    const b = new THREE.Box3().setFromObject(m), c = b.getCenter(new THREE.Vector3()), R = b.getSize(new THREE.Vector3()).length() / 2; m.position.sub(c); g.add(m); this.cena.add(g); const k = R / Math.sin(14 * Math.PI / 180) * 0.92; this.cam.position.set(0, k * 0.38, k * 0.93); this.cam.lookAt(0, 0, 0);
  }
  tira() { if (this.g) this.g.removeFromParent(); for (const x of this.meus) x.dispose(); this.meus = []; this.g = null; }
  foto(a) { const k = a.id + JSON.stringify([a.cor, a.feitio]); if (!this.fotos.has(k)) { this.poe(a); this.g.rotation.y = 0.5; this.r.render(this.cena, this.cam); this.fotos.set(k, this.tela.toDataURL()); this.tira(); } return this.fotos.get(k); }
  mostra(a) { cancelAnimationFrame(this.vez); this.poe(a); const t0 = performance.now(), anda = (t) => { this.g.rotation.y = 0.5 + Math.sin((t - t0) / 1600) * 0.7; this.r.render(this.cena, this.cam); this.vez = requestAnimationFrame(anda); }; this.vez = requestAnimationFrame(anda); }
  para() { cancelAnimationFrame(this.vez); this.tira(); this.tela.remove(); }
}
