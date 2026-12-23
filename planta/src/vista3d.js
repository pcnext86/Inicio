// Vista 3D (three.js): paredes com espessura e aberturas, chão de cada divisão, móveis em caixa e pisos empilhados.
// Em metros: X = x da planta, Z = y da planta, Y = altura.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { contornoGlobal, pecasParedes, cantosMovel, caixa } from './geometria.js';

const M = 1 / 1000;

function prisma(pts, z0, z1, mat) {
  const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x * M, p.y * M)));
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.001, (z1 - z0) * M), bevelEnabled: false });
  // rodar 90° em X: shape (x, y) -> mundo (X, Z) e a extrusão vai para -Y; depois sobe até z1
  g.rotateX(Math.PI / 2);
  g.translate(0, z1 * M, 0);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat);
  return m;
}

export class Vista3D {
  constructor(el) {
    this.el = el;
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setClearColor(0xeef1f4);
    el.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, 1, 0.05, 500);
    this.camera.position.set(10, 14, 22);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb0b8c0, 2.4));
    const sol = new THREE.DirectionalLight(0xffffff, 1.4);
    sol.position.set(8, 20, 6);
    this.scene.add(sol);
    this.grupo = new THREE.Group();
    this.scene.add(this.grupo);
    this.mat = {
      parede: new THREE.MeshLambertMaterial({ color: 0xf3efe7, side: THREE.DoubleSide }),
      paredeExt: new THREE.MeshLambertMaterial({ color: 0xd9d2c3, side: THREE.DoubleSide }),
      chao: new THREE.MeshLambertMaterial({ color: 0xc8b89a, side: THREE.DoubleSide }),
      chaoExt: new THREE.MeshLambertMaterial({ color: 0xa9c79a, side: THREE.DoubleSide }),
      janela: new THREE.MeshLambertMaterial({ color: 0x8ec5ff, transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
      porta: new THREE.MeshLambertMaterial({ color: 0x9a6b3f, side: THREE.DoubleSide }),
      movel: new THREE.MeshLambertMaterial({ color: 0xb7a58a, side: THREE.DoubleSide }),
      sel: new THREE.MeshLambertMaterial({ color: 0x74c0fc, side: THREE.DoubleSide }),
    };
    this.ativo = false;
    this.primeira = true;
    new ResizeObserver(() => this.tamanho()).observe(el);
    const ciclo = () => {
      requestAnimationFrame(ciclo);
      if (!this.ativo) return;
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
    };
    ciclo();
  }

  tamanho() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /**
   * @param {object} o { doc, pisos:[{nome,cota,dx,dy}], mostrar: Set(nomes de pisos), corte (mm|0), selecionada (id) }
   */
  construir({ doc, pisos, mostrar, corte, selecionada }) {
    for (const c of [...this.grupo.children]) { c.geometry?.dispose(); this.grupo.remove(c); }
    if (!doc) return;
    const pts = [];
    for (const piso of pisos) {
      if (!mostrar.has(piso.nome)) continue;
      const desl = { x: piso.dx || 0, y: piso.dy || 0 };
      const mover = (p) => ({ x: p.x + desl.x, y: p.y + desl.y });
      const divs = (doc.divisoes || []).filter((d) => (d.piso || '') === piso.nome && (d.contorno || []).length >= 3);
      for (const d of divs) {
        const G = contornoGlobal(d).map(mover);
        pts.push(...G);
        const chao = prisma(G, piso.cota - 20, piso.cota, d.id === selecionada ? this.mat.sel : d.exterior ? this.mat.chaoExt : this.mat.chao);
        this.grupo.add(chao);
        for (const pc of pecasParedes(d)) {
          let z0 = pc.z0, z1 = pc.z1;
          if (corte > 0) { if (z0 >= corte) continue; z1 = Math.min(z1, corte); }
          const mat = pc.tipo === 'janela' ? this.mat.janela : pc.tipo === 'porta' ? this.mat.porta : d.exterior ? this.mat.paredeExt : this.mat.parede;
          this.grupo.add(prisma(pc.base.map(mover), piso.cota + z0, piso.cota + z1, mat));
        }
      }
      for (const m of doc.moveis || []) {
        const d = divs.find((x) => x.id === m.divisao);
        const C = d && cantosMovel(m, d);
        if (!C) continue;
        const z0 = m.pos?.z || 0, z1 = z0 + (m.dim?.a || 0);
        if (corte > 0 && z0 >= corte) continue;
        const mat = m.cor ? new THREE.MeshLambertMaterial({ color: new THREE.Color(m.cor), side: THREE.DoubleSide }) : this.mat.movel;
        this.grupo.add(prisma(C.map(mover), piso.cota + z0, piso.cota + (corte > 0 ? Math.min(z1, corte) : z1), mat));
      }
    }
    if (this.primeira && pts.length) { this.enquadrar(pts); this.primeira = false; }
    this.ultimos = pts;
  }

  enquadrar(pts = this.ultimos) {
    if (!pts?.length) return;
    const c = caixa(pts);
    const cx = (c.x0 + c.l / 2) * M, cz = (c.y0 + c.a / 2) * M, r = Math.max(c.l, c.a) * M;
    this.controls.target.set(cx, 1, cz);
    this.camera.position.set(cx + r * 0.2, Math.max(6, r * 1.1), cz + r * 1.0 + 3);
    this.controls.update();
  }
}
