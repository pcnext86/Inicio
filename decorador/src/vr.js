// Modo VR / realidade mista (WebXR) para o Meta Quest 3.
//  - VR: a divisão aparece à escala real à tua volta. Stick esquerdo anda, stick direito roda.
//  - Realidade mista (passthrough): vês a mobília dentro da divisão verdadeira.
//    Calibração: gatilho no canto Norte-Oeste do chão, depois gatilho num ponto da parede Norte.
import * as THREE from 'three';

export class ModoXR {
  constructor(renderer, cena, grupoSala, obterDivisao, aoMudar) {
    this.renderer = renderer;
    this.cena = cena;
    this.sala = grupoSala;
    this.obterDivisao = obterDivisao;
    this.aoMudar = aoMudar || (() => {});
    this.sessao = null;
    this.modo = null;
    this.dolly = new THREE.Group();
    this.dolly.name = 'dolly';
    this.controladores = [];
    this.calib = [];
    this.aviso = null;
    this._tempo = 0;
  }

  static async suportado(modo) {
    try { return !!navigator.xr && (await navigator.xr.isSessionSupported(modo)); } catch { return false; }
  }

  async entrar(modo = 'immersive-vr') {
    if (this.sessao) return;
    const opcoes = { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] };
    const sessao = await navigator.xr.requestSession(modo, opcoes);
    this.modo = modo;
    this.sessao = sessao;
    this.renderer.xr.enabled = true;
    this.renderer.xr.setReferenceSpaceType('local-floor');
    await this.renderer.xr.setSession(sessao);
    this._prepararCena();
    sessao.addEventListener('end', () => this._sair());
    this.aoMudar(true);
  }

  sair() { this.sessao?.end(); }

  _prepararCena() {
    const div = this.obterDivisao();
    this._fundo = this.cena.background;
    if (this.modo === 'immersive-ar') {
      this.cena.background = null; // passthrough
      this._mostrarParedes(false);
      this.calib = [];
      this._mostrarAviso('Realidade mista: aponta ao canto Norte-Oeste do chão e carrega no gatilho.');
    } else {
      // começa no centro da divisão, virado para Norte
      this.sala.position.set(-div.largura / 2, 0, -div.comprimento / 2);
      this.sala.rotation.set(0, 0, 0);
      this._mostrarAviso('Stick esquerdo: andar · Stick direito: rodar · Botão A/X: ver de cima');
    }
    this.cena.add(this.dolly);
    this.dolly.add(this.renderer.xr.getCamera());
    for (let i = 0; i < 2; i++) {
      const c = this.renderer.xr.getController(i);
      const raio = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -3)]),
        new THREE.LineBasicMaterial({ color: 0xffb15c }),
      );
      c.add(raio);
      c.add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.12), new THREE.MeshStandardMaterial({ color: 0x333333 })));
      c.addEventListener('selectstart', () => this._gatilho(c));
      c.addEventListener('connected', (e) => { c.userData.fonte = e.data; });
      c.addEventListener('disconnected', () => { c.userData.fonte = null; });
      this.dolly.add(c);
      this.controladores.push(c);
    }
  }

  _sair() {
    for (const c of this.controladores) this.dolly.remove(c);
    this.controladores = [];
    this.cena.remove(this.dolly);
    this.dolly.position.set(0, 0, 0);
    this.dolly.rotation.set(0, 0, 0);
    this.sala.position.set(0, 0, 0);
    this.sala.rotation.set(0, 0, 0);
    this.sala.scale.setScalar(1);
    this.cena.background = this._fundo;
    this._mostrarParedes(true);
    if (this.aviso) { this.dolly.remove(this.aviso); this.aviso = null; }
    this.sessao = null;
    this.renderer.xr.enabled = false;
    this.aoMudar(false);
  }

  _mostrarParedes(v) {
    this.sala.traverse((o) => {
      if (/^parede\d$/.test(o.name)) o.visible = v;
    });
  }

  _mostrarAviso(texto) {
    if (this.aviso) this.dolly.remove(this.aviso);
    const c = document.createElement('canvas');
    c.width = 1024; c.height = 160;
    const ctx = c.getContext('2d');
    ctx.fillStyle = 'rgba(33,37,41,0.85)';
    ctx.beginPath(); ctx.roundRect(0, 0, 1024, 160, 24); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '34px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const palavras = texto.split(' '); const linhas = [''];
    for (const p of palavras) { const t = (linhas.at(-1) + ' ' + p).trim(); if (ctx.measureText(t).width > 960) linhas.push(p); else linhas[linhas.length - 1] = t; }
    linhas.forEach((l, i) => ctx.fillText(l, 512, 80 + (i - (linhas.length - 1) / 2) * 44));
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.156), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false }));
    m.renderOrder = 20;
    m.position.set(0, 1.0, -1.2);
    m.rotation.x = -0.35;
    this.aviso = m;
    this.dolly.add(m);
    this._tempo = 8;
  }

  _gatilho(c) {
    if (this.modo !== 'immersive-ar') return;
    const p = new THREE.Vector3();
    c.getWorldPosition(p);
    // projeta para o chão (y = 0 no espaço local-floor)
    p.y = 0;
    this.calib.push(p);
    if (this.calib.length === 1) {
      this.sala.position.copy(p);
      this._mostrarAviso('Agora aponta a um ponto da parede Norte (para a direita do canto) e carrega no gatilho.');
    } else {
      const [o, n] = this.calib;
      const ang = Math.atan2(-(n.z - o.z), n.x - o.x); // x local da sala ao longo da parede Norte
      this.sala.position.copy(o);
      this.sala.rotation.set(0, ang, 0);
      this.calib = [];
      this._mostrarAviso('Divisão alinhada. Gatilho de novo para recomeçar a calibração.');
    }
  }

  /** Chamar a cada frame (dt em segundos). */
  atualizar(dt) {
    if (!this.sessao) return;
    if (this.aviso && (this._tempo -= dt) <= 0) { this.dolly.remove(this.aviso); this.aviso = null; }
    if (this.modo !== 'immersive-vr') return;
    const cam = this.renderer.xr.getCamera();
    for (const c of this.controladores) {
      const fonte = c.userData.fonte;
      const gp = fonte?.gamepad;
      if (!gp) continue;
      const ax = gp.axes.length >= 4 ? [gp.axes[2], gp.axes[3]] : [gp.axes[0] || 0, gp.axes[1] || 0];
      if (fonte.handedness === 'left') {
        if (Math.hypot(ax[0], ax[1]) > 0.15) {
          const dir = new THREE.Vector3();
          cam.getWorldDirection(dir); dir.y = 0; dir.normalize();
          const lado = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0));
          this.dolly.position.addScaledVector(dir, -ax[1] * dt * 1.4).addScaledVector(lado, ax[0] * dt * 1.4);
        }
      } else if (fonte.handedness === 'right') {
        if (Math.abs(ax[0]) > 0.7 && !c.userData.rodou) {
          this.dolly.rotation.y -= Math.sign(ax[0]) * Math.PI / 6;
          c.userData.rodou = true;
        } else if (Math.abs(ax[0]) < 0.3) c.userData.rodou = false;
      }
      // botão A/X (índice 4): alterna entre escala real e maquete
      const b = gp.buttons[4];
      if (b?.pressed && !c.userData.carregou) {
        c.userData.carregou = true;
        this._alternarMaquete();
      } else if (b && !b.pressed) c.userData.carregou = false;
    }
  }

  _alternarMaquete() {
    const div = this.obterDivisao();
    if (this.sala.scale.x === 1) {
      const s = 0.12;
      this.sala.scale.setScalar(s);
      const cam = this.renderer.xr.getCamera();
      const p = new THREE.Vector3(); cam.getWorldPosition(p);
      const d = new THREE.Vector3(); cam.getWorldDirection(d); d.y = 0; d.normalize();
      const alvo = p.clone().addScaledVector(d, 0.7);
      this.sala.position.set(alvo.x - (div.largura * s) / 2, 0.8, alvo.z - (div.comprimento * s) / 2);
      this.sala.rotation.set(0, 0, 0);
      this._mostrarAviso('Maquete. Botão A/X para voltar à escala real.');
    } else {
      this.sala.scale.setScalar(1);
      this.sala.position.set(-div.largura / 2, 0, -div.comprimento / 2);
      this.dolly.position.set(0, 0, 0);
      this._mostrarAviso('Escala real.');
    }
  }
}
