// Renderização na torre: a torre desenha a imagem e este aparelho só a mostra. Vai pela morada que já serve o simulador, sem outra porta nem vídeo: pedidos pequenos para lá, imagens JPEG para cá.
const pausa = (t) => new Promise((ok) => setTimeout(ok, t));

/** Lado do aparelho: manda a casa e o ponto de vista, recebe imagens. estado() e casa() dão o que se está a ver; avisa(fase) quando muda. */
export class Torre {
  constructor({ ecra, estado, casa, avisa }) { Object.assign(this, { ecra, estado, casa, avisa, ligada: false, viva: false, passagens: 0, id: Math.random().toString(36).slice(2, 12), tCasa: 0, tVivo: 0 }); }
  /** Há uma torre por trás desta página? */
  async ha(vezes = 1) { if (!/^https?:$/.test(location.protocol)) return false; for (; vezes > 1; vezes--) { if (await this.ha()) return true; await pausa(3000); } try { const r = await fetch('/torre/ha', { signal: AbortSignal.timeout(4000) }); return r.ok && (await r.json()).torre === true; } catch { return false; } }
  liga() { if (this.ligada) return; this.ligada = true; this.vez = (this.vez || 0) + 1; this.ve = this.vCasa = null; this.n = 0; this.falhas = 0; this.tVivo = performance.now(); this.tela ||= Object.assign(document.createElement('canvas'), { id: 'daTorre' }); this.ecra.append(this.tela); this.tela.hidden = true; this.recebe(this.vez); }
  desliga() { this.ligada = false; this.poeViva(false); this.tela?.remove(); }
  poeViva(v) { if (v === this.viva) return; this.viva = v; if (this.tela) this.tela.hidden = !v; this.avisa(v); }
  /** Chamar em cada volta: manda o que mudou, uma coisa de cada vez. */
  async passo(n) {
    if (!this.ligada || this.ocupada || document.hidden) return; this.ocupada = true;
    try {
      if (n - this.tCasa > 250) { this.tCasa = n; const c = this.casa(); if (c !== this.vCasa) { await this.manda('casa', c); this.vCasa = c; } }
      const e = JSON.stringify(this.estado()); if (e !== this.ve && this.vCasa) { await this.manda('pede', e); this.ve = e; }
    } catch { this.ve = this.vCasa = null; await pausa(1000); }
    this.ocupada = false;
  }
  async manda(onde, corpo) { const r = await fetch(`/torre/${onde}?id=${this.id}`, { method: 'POST', body: corpo, signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(r.status); }
  async recebe(vez) {
    while (this.ligada && vez === this.vez) {
      if (document.hidden) { await pausa(500); this.tVivo = performance.now(); continue; }
      try {
        const r = await fetch(`/torre/ve?id=${this.id}&n=${this.n}`, { signal: AbortSignal.timeout(20000) }); if (!this.ligada || vez !== this.vez) return;
        if (r.status === 200) { const b = await createImageBitmap(await r.blob()); this.n = +r.headers.get('X-N'); this.passagens = +r.headers.get('X-P'); const t = this.tela; if (t.width !== b.width || t.height !== b.height) { t.width = b.width; t.height = b.height; } t.getContext('2d').drawImage(b, 0, 0); b.close(); this.tVivo = performance.now(); this.poeViva(true); this.avisa(true); }
        else if (r.status === 204) { if (!this.viva && performance.now() - this.tVivo > 45000) throw new Error('sem imagens'); }
        else throw new Error(r.status);
        this.falhas = 0;
      } catch { if (!this.ligada || vez !== this.vez) return; if (++this.falhas > 2 || performance.now() - this.tVivo > 45000) { this.poeViva(false); this.ve = this.vCasa = null; } await pausa(1500); }
    }
  }
}

/** Lado da torre: uma página escondida que vai buscar trabalho ao servidor deste mesmo computador e devolve imagens. */
export class Oficina {
  /** aplica(casa|null, estado) põe a cena; tira() → Blob da imagem atual. */
  constructor({ aplica, tira, placa = '' }) { Object.assign(this, { aplica, tira, placa, chave: location.hash.slice(7), casas: new Map(), vistos: new Map(), atual: null, falta: false, aMandar: false }); this.anda(); }
  async pede(u, o) { return fetch(`/torre/${u}${u.includes('?') ? '&' : '?'}chave=${this.chave}`, o); }
  async anda() {
    for (;;) try {
      const r = await this.pede('trabalho?placa=' + encodeURIComponent(this.placa) + (this.nova ? '' : '&nova=1')); this.nova = true; if (r.status === 204) continue; if (!r.ok) throw new Error(r.status); const t = await r.json(); let casa = null;
      if (this.casas.get(t.id) !== t.casa || this.atual?.id !== t.id) { const c = await this.pede('casa?id=' + t.id); if (!c.ok) continue; casa = await c.json(); this.casas.set(t.id, t.casa); }
      while (this.aMandar) await pausa(2); this.atual = t; this.vistos.set(t.id, 0); await this.aplica(casa, t.estado); this.falta = true;
    } catch (e) { console.warn(e); await pausa(1000); }
  }
  /** Manda a imagem que está no ecrã. passagens = 0 é a imagem rápida; mais do que isso é a realista. */
  async manda(passagens, q = 0.84) {
    if (this.aMandar || !this.atual) return false; this.aMandar = true; this.falta = false; const t = this.atual;
    try { const b = await this.tira(q); await this.pede(`pronto?id=${t.id}&p=${passagens}`, { method: 'POST', body: b }); } catch { /* o aparelho pede outra vez */ }
    this.aMandar = false; return true;
  }
}
