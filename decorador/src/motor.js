// Motor de disposição da mobília (sem DOM: corre no browser, no Quest e no Node para testes).
//
// Coordenadas da divisão em metros: x de 0 a largura, z de 0 a comprimento.
// Paredes: 0 = Norte (z=0), 1 = Este (x=largura), 2 = Sul (z=comprimento), 3 = Oeste (x=0).
// A posição de uma abertura (porta/janela) é medida ao longo da parede a partir do canto
// de menor coordenada (x para Norte/Sul, z para Este/Oeste).

export const NOMES_PAREDE = ['Norte', 'Este', 'Sul', 'Oeste'];
const PASSO = 0.05;
const EPS = 0.002;
const MARGEM_PORTA = 0.05;

// ---------------------------------------------------------------- utilidades

const r2 = (x, z, w, d) => ({ x, z, w, d });
const vazio = () => r2(0, 0, 0, 0);
const temArea = (r) => r.w > 0 && r.d > 0;
const centro = (r) => ({ x: r.x + r.w / 2, z: r.z + r.d / 2 });
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const enc = (r, e) => r2(r.x - e, r.z - e, r.w + 2 * e, r.d + 2 * e);
const snap = (v, s) => Math.round(v / s) * s;

function sobrepoe(a, b) {
  const A = enc(a, -EPS), B = enc(b, -EPS);
  return A.x < B.x + B.w && B.x < A.x + A.w && A.z < B.z + B.d && B.z < A.z + A.d;
}

// gerador pseudo-aleatório determinístico (para "outra alternativa")
function rng(semente) {
  let s = (semente * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

export function validarDivisao(div) {
  const erros = [];
  const W = +div.largura || 0, L = +div.comprimento || 0, H = +div.altura || 0;
  if (W < 1 || W > 30) erros.push('A largura tem de estar entre 1 e 30 m.');
  if (L < 1 || L > 30) erros.push('O comprimento tem de estar entre 1 e 30 m.');
  if (H < 2 || H > 6) erros.push('O pé-direito tem de estar entre 2 e 6 m.');
  (div.aberturas || []).forEach((ab, i) => {
    const p = +ab.parede || 0;
    const comp = p % 2 === 0 ? W : L;
    const pos = +ab.posicao || 0, lar = +ab.largura || 0;
    if (lar <= 0.1) erros.push(`Abertura ${i + 1}: largura demasiado pequena.`);
    if (pos < 0 || pos + lar > comp + EPS)
      erros.push(`${ab.tipo === 'porta' ? 'Porta' : 'Janela'} ${i + 1}: não cabe na parede ${NOMES_PAREDE[p]} (${comp.toFixed(2)} m).`);
  });
  return erros;
}

// ---------------------------------------------------------------- motor

export class Motor {
  constructor(catalogo) {
    this.catalogo = catalogo;
  }

  /** Gera a disposição. `semente` muda as escolhas em caso de empate (alternativas). */
  projetar(div, semente = 0) {
    this.W = +div.largura; this.L = +div.comprimento; this.H = +div.altura;
    this.aberturas = div.aberturas || [];
    this.colocadas = [];
    this.rand = rng(semente + 1);
    const jitter = semente === 0 ? 0 : 0.6;

    this.zonasPorta = this.aberturas
      .filter((a) => a.tipo === 'porta')
      .map((a) => {
        const p0 = +a.posicao - MARGEM_PORTA;
        return this.rectParede(+a.parede, p0, p0 + +a.largura + 2 * MARGEM_PORTA, 0, +a.largura);
      });

    // móveis de outras apps já colocados nesta divisão: obstáculos fixos (com espaço livre à frente)
    for (const f of div.fixas || []) {
      const fp = r2(f.rx, f.rz, f.rw, f.rd);
      const cl = f.cl ? r2(f.cl.x, f.cl.z, f.cl.w, f.cl.d) : vazio();
      this.colocadas.push({ id: f.id, nome: f.nome, fixa: true, externo: true, parede: -1, _fp: fp, _cl: cl });
    }

    const pecasCat = this.catalogo.pecas;
    const naoColocadasExt = [];
    // móveis de outras apps por colocar (ex.: feitos no Mobila): têm prioridade, já foram feitos à medida
    for (const e of div.externos || []) {
      const item = { regra: 'parede', folga: 0.7, folga_minima: 0.5, prefs: ['parede_sem_janela'], ...e };
      const r = this.colocarParede(item, jitter, false);
      if (r) { r.externo = true; r.grupo = e.grupo; r.app = e.app; this.colocadas.push(r); }
      else naoColocadasExt.push({ id: e.id, nome: e.nome, motivo: 'Não cabe em nenhuma parede livre desta divisão.', opcional: false, externo: true });
    }
    const tipo = this.catalogo.tipos_divisao[div.tipo] || { pecas: [] };
    const lista = div.pecas || tipo.pecas;
    const forcadas = div.por_medida || [];
    const naoColocadas = [...naoColocadasExt], avisos = [];

    for (const id of lista) {
      if (!pecasCat[id]) { naoColocadas.push({ id, nome: id, motivo: 'Peça desconhecida no catálogo.' }); continue; }
      const item = { ...structuredClone(pecasCat[id]), id };
      const res = this.colocar(item, jitter);
      if (!res.length) {
        let motivo = 'Não há espaço livre suficiente respeitando portas, janelas e zonas de passagem.';
        if (['ladeia', 'frente_a'].includes(item.regra) && !this.procurar(item.alvo))
          motivo = `Depende de "${pecasCat[item.alvo]?.nome || item.alvo}", que não foi colocada.`;
        naoColocadas.push({ id, nome: item.nome, motivo, opcional: !!item.opcional });
        continue;
      }
      for (const r of res) {
        if (forcadas.includes(id)) r.por_medida = true;
        if (r.folga_reduzida) avisos.push(`${r.nome}: espaço à frente reduzido para ${r.folga_usada.toFixed(2)} m.`);
        this.colocadas.push(r);
      }
    }

    const fixas = this.colocadas.filter((c) => c.fixa);
    this.colocadas = this.colocadas.filter((c) => !c.fixa);
    const areaOcupada = this.colocadas.reduce((s, c) => s + c.largura * c.profundidade, 0) + fixas.reduce((s, c) => s + c._fp.w * c._fp.d, 0);
    const area = this.W * this.L;
    if (area > 0 && areaOcupada / area > 0.55)
      avisos.push(`A mobília ocupa ${Math.round((100 * areaOcupada) / area)}% do chão: a divisão pode ficar apertada.`);
    for (const n of naoColocadas) if (!n.opcional) avisos.push(`Peça essencial sem espaço: ${n.nome}.`);

    const colocadas = this.colocadas.map(({ _fp, _cl, ...resto }) => resto);
    return { colocadas, nao_colocadas: naoColocadas, avisos, area_divisao: area, area_ocupada: areaOcupada, semente, fixas: fixas.map((f) => f.id) };
  }

  // ------------------------------------------------------------ geometria

  compParede(w) { return w % 2 === 0 ? this.W : this.L; }

  /** Retângulo no chão a partir de coordenadas da parede: a0..a1 ao longo, d0..d1 de afastamento. */
  rectParede(w, a0, a1, d0, d1) {
    switch (w) {
      case 0: return r2(a0, d0, a1 - a0, d1 - d0);
      case 1: return r2(this.W - d1, a0, d1 - d0, a1 - a0);
      case 2: return r2(a0, this.L - d1, a1 - a0, d1 - d0);
      default: return r2(d0, a0, d1 - d0, a1 - a0);
    }
  }

  static rotParede(w) { return [0, -90, 180, 90][w]; }

  dentro(r) {
    return r.x >= -EPS && r.z >= -EPS && r.x + r.w <= this.W + EPS && r.z + r.d <= this.L + EPS;
  }

  /** Pode uma peça com pegada `fp` e zona livre `cl` ficar ali? */
  valido(fp, cl, altura, parede, a0, a1, ignorar = [], ignorarFolgas = false) {
    if (!this.dentro(fp)) return false;
    if (temArea(cl) && !this.dentro(cl)) return false;
    for (const z of this.zonasPorta) if (sobrepoe(fp, z)) return false;
    for (const c of this.colocadas) {
      if (ignorar.includes(c.id)) continue;
      if (sobrepoe(fp, c._fp)) return false;
      if (!ignorarFolgas && temArea(c._cl) && sobrepoe(fp, c._cl)) return false;
      if (temArea(cl) && sobrepoe(cl, c._fp)) return false;
    }
    // janelas: peças mais altas que o peitoril não podem tapar a janela
    if (parede >= 0) {
      for (const ab of this.aberturas) {
        if (ab.tipo !== 'janela' || +ab.parede !== parede) continue;
        const p0 = +ab.posicao, p1 = p0 + +ab.largura;
        if (a0 < p1 - EPS && a1 > p0 + EPS && altura > (ab.peitoril ?? 0.9) + EPS) return false;
      }
    }
    return true;
  }

  procurar(id) { return this.colocadas.find((c) => c.id === id); }

  centrosAberturas(tipo) {
    return this.aberturas.filter((a) => a.tipo === tipo).map((a) => {
      const m = +a.posicao + +a.largura / 2;
      const r = this.rectParede(+a.parede, m, m, 0, 0);
      return { x: r.x, z: r.z };
    });
  }

  paredeTem(w, tipo) { return this.aberturas.some((a) => a.tipo === tipo && +a.parede === w); }

  // ------------------------------------------------------------ colocação

  colocar(item, jitter) {
    let r;
    switch (item.regra) {
      case 'ladeia': return this.colocarLadeia(item);
      case 'frente_a': r = this.colocarFrente(item); break;
      case 'centro': r = this.colocarCentro(item, jitter); break;
      case 'canto': r = this.colocarParede(item, jitter, true); break;
      case 'ajustar_parede': r = this.colocarAjustar(item, jitter); break;
      default:
        r = this.colocarParede(item, jitter, false);
        if (!r && item.por_medida_possivel) r = this.colocarReduzido(item, jitter);
    }
    return r ? [r] : [];
  }

  folgas(item) {
    const f = item.folga ?? 0.6, fm = item.folga_minima ?? f;
    return Math.abs(f - fm) < 1e-6 ? [f] : [f, fm];
  }

  altura(item) { return item.ate_teto ? snap(this.H - 0.02, 0.01) : item.altura ?? 0.8; }

  registo(item, w, a0, largura, prof, d0, folga, rot, porMedida) {
    const fp = this.rectParede(w, a0, a0 + largura, d0, d0 + prof);
    const cl = folga > 0 ? this.rectParede(w, a0, a0 + largura, d0 + prof, d0 + prof + folga) : vazio();
    const c = centro(fp);
    return {
      id: item.id, nome: item.nome, categoria: item.categoria || 'caixa', cor: item.cor || '#999999',
      parede: w, posicao_parede: snap(a0, 0.001), afastamento: snap(d0, 0.001),
      x: c.x, z: c.z, rot,
      largura: snap(largura, 0.001), profundidade: prof, altura: this.altura(item),
      altura_cabeceira: item.altura_cabeceira || 0, cadeiras: item.cadeiras || 0,
      folga_usada: folga, folga_reduzida: folga < (item.folga ?? folga) - EPS,
      por_medida: porMedida, reduzida: porMedida && item.regra !== 'ajustar_parede',
      materiais: item.materiais || {}, _fp: fp, _cl: cl,
    };
  }

  pontuar(item, w, a0, largura, c) {
    let s = 0;
    const wl = this.compParede(w);
    for (const p of item.prefs || []) {
      switch (p) {
        case 'centrado': s -= Math.abs(a0 + largura / 2 - wl / 2); break;
        case 'longe_porta': {
          const ds = this.centrosAberturas('porta').map((x) => dist(c, x));
          if (ds.length) s += 0.8 * Math.min(...ds);
          break;
        }
        case 'perto_janela': for (const x of this.centrosAberturas('janela')) s -= dist(c, x); break;
        case 'parede_sem_janela': if (!this.paredeTem(w, 'janela')) s += 1.5; break;
        case 'parede_mais_longa': s += 0.5 * wl; break;
        case 'encostar_canto': if (a0 <= EPS || a0 + largura >= wl - EPS) s += 2; break;
        case 'oposto_tv': {
          const tv = this.colocadas.find((x) => this.catalogo.pecas[x.id]?.tv);
          if (tv && w === (tv.parede + 2) % 4) {
            s += 6;
            s -= 1.5 * Math.abs(a0 + largura / 2 - (tv.posicao_parede + tv.largura / 2));
          }
          break;
        }
        case 'oposto_cama':
          for (const x of this.colocadas) if (x.categoria === 'cama' && w === (x.parede + 2) % 4) s += 2;
          break;
        case 'adjacente_bancada': {
          const b = this.procurar('bancada');
          if (b && (w === (b.parede + 1) % 4 || w === (b.parede + 3) % 4)) {
            s += 4;
            s -= 0.5 * dist(c, centro(b._fp));
          }
          break;
        }
      }
    }
    if (this.paredeTem(w, 'porta')) s -= 0.5;
    return s;
  }

  /** Peça encostada a uma parede (ou num canto, se `soCantos`). */
  colocarParede(item, jitter, soCantos, larguraForcada = -1) {
    const largura = larguraForcada < 0 ? item.largura : larguraForcada;
    const prof = item.profundidade, alt = this.altura(item);
    for (const folga of this.folgas(item)) {
      let melhor = null, melhorS = -Infinity;
      for (let w = 0; w < 4; w++) {
        const wl = this.compParede(w);
        if (largura > wl + EPS) continue;
        let posicoes = [];
        if (soCantos) posicoes = [0, wl - largura];
        else {
          for (let a = 0; a + largura <= wl + EPS; a += PASSO) posicoes.push(a);
          if (!posicoes.length || Math.abs(posicoes.at(-1) + largura - wl) > EPS) posicoes.push(wl - largura);
        }
        for (const a0 of posicoes) {
          const fp = this.rectParede(w, a0, a0 + largura, 0, prof);
          const cl = folga > 0 ? this.rectParede(w, a0, a0 + largura, prof, prof + folga) : vazio();
          if (!this.valido(fp, cl, alt, w, a0, a0 + largura)) continue;
          let s = this.pontuar(item, w, a0, largura, centro(fp)) + this.rand() * jitter;
          if (soCantos) {
            const ds = this.centrosAberturas('porta').map((x) => dist(centro(fp), x));
            if (ds.length) s += Math.min(...ds);
          }
          if (s > melhorS) {
            melhorS = s;
            melhor = this.registo(item, w, a0, largura, prof, 0, folga, Motor.rotParede(w), larguraForcada >= 0);
          }
        }
      }
      if (melhor) return melhor;
    }
    return null;
  }

  /** Se a medida standard não cabe, tenta uma versão por medida mais estreita. */
  colocarReduzido(item, jitter) {
    const minimo = item.min_largura ?? item.largura;
    for (let l = item.largura - PASSO; l >= minimo - EPS; l -= PASSO) {
      const r = this.colocarParede(item, jitter, false, snap(l, 0.01));
      if (r) return r;
    }
    return null;
  }

  /** Peça por medida que ocupa o maior troço livre de uma parede (roupeiro, cozinha). */
  colocarAjustar(item, jitter) {
    const prof = item.profundidade, alt = this.altura(item);
    const minimo = item.min_largura ?? 1, maximo = item.max_largura ?? 4;
    for (const folga of this.folgas(item)) {
      let melhor = null, melhorS = -Infinity;
      for (let w = 0; w < 4; w++) {
        const wl = this.compParede(w);
        const n = Math.floor(wl / PASSO + EPS);
        const trocos = [];
        let ini = -1;
        for (let i = 0; i <= n; i++) {
          const a = i * PASSO;
          let ok = i < n;
          if (ok) {
            const a1 = Math.min(a + PASSO, wl);
            const fp = this.rectParede(w, a, a1, 0, prof);
            const cl = folga > 0 ? this.rectParede(w, a, a1, prof, prof + folga) : vazio();
            ok = this.valido(fp, cl, alt, w, a, a1);
          }
          if (ok && ini < 0) ini = a;
          else if (!ok && ini >= 0) { trocos.push([ini, a]); ini = -1; }
        }
        for (let [t0, t1] of trocos) {
          if (Math.abs(t1 - n * PASSO) < EPS) t1 = wl; // resto final da parede
          const comp = t1 - t0;
          if (comp < minimo - EPS) continue;
          const largura = Math.min(comp, maximo);
          let a0 = t0;
          if (comp > maximo && t1 >= wl - EPS && t0 > EPS) a0 = t1 - largura; // encostar ao canto do fim
          const fp = this.rectParede(w, a0, a0 + largura, 0, prof);
          const cl = folga > 0 ? this.rectParede(w, a0, a0 + largura, prof, prof + folga) : vazio();
          if (!this.valido(fp, cl, alt, w, a0, a0 + largura)) continue;
          const s = 1.5 * largura + this.pontuar(item, w, a0, largura, centro(fp)) + this.rand() * jitter;
          if (s > melhorS) {
            melhorS = s;
            melhor = this.registo(item, w, a0, largura, prof, 0, folga, Motor.rotParede(w), true);
          }
        }
      }
      if (melhor) return melhor;
    }
    return null;
  }

  /** Peças de cada lado de outra (mesas de cabeceira ao lado da cama). */
  colocarLadeia(item) {
    const alvo = this.procurar(item.alvo) || this.colocadas.find((c) => c.categoria === 'cama');
    if (!alvo) return [];
    const w = alvo.parede, prof = item.profundidade, alt = this.altura(item);
    const out = [];
    const qtd = item.quantidade || 1;
    for (const lado of [-1, 1]) {
      if (out.length >= qtd) break;
      const minimo = item.por_medida_possivel ? item.min_largura ?? item.largura : item.largura;
      for (let l = item.largura; l >= minimo - EPS; l -= PASSO) {
        const a0 = lado < 0 ? alvo.posicao_parede - l - 0.02 : alvo.posicao_parede + alvo.largura + 0.02;
        const fp = this.rectParede(w, a0, a0 + l, 0, prof);
        if (this.valido(fp, vazio(), alt, w, a0, a0 + l, [alvo.id])) {
          const r = this.registo(item, w, a0, l, prof, 0, 0, Motor.rotParede(w), l < item.largura - EPS);
          out.push(r);
          this.colocadas.push(r); // para a segunda não colidir com a primeira
          break;
        }
      }
    }
    this.colocadas = this.colocadas.filter((c) => !out.includes(c));
    return out;
  }

  /** Peça à frente de outra (mesa de centro frente ao sofá, cadeira frente à secretária). */
  colocarFrente(item) {
    const alvo = this.procurar(item.alvo);
    if (!alvo) return null;
    const w = alvo.parede;
    const d0 = alvo.afastamento + alvo.profundidade + (item.distancia ?? 0.4);
    const a0 = alvo.posicao_parede + alvo.largura / 2 - item.largura / 2;
    const fp = this.rectParede(w, a0, a0 + item.largura, d0, d0 + item.profundidade);
    if (!this.valido(fp, vazio(), this.altura(item), -1, 0, 0, [alvo.id], true)) return null;
    return this.registo(item, w, a0, item.largura, item.profundidade, d0, 0, Motor.rotParede(w) + (item.rodar || 0), false);
  }

  /** Peça no meio da divisão (mesa de jantar), com folga à volta para as cadeiras. */
  colocarCentro(item, jitter) {
    const alt = this.altura(item), folga = item.folga ?? 0.7;
    const cDiv = { x: this.W / 2, z: this.L / 2 };
    let melhor = null, melhorS = -Infinity;
    for (const rot of [0, 1]) {
      const sx = rot === 0 ? item.largura : item.profundidade;
      const sz = rot === 0 ? item.profundidade : item.largura;
      for (let x = folga; x + sx + folga <= this.W + EPS; x += 0.1) {
        for (let z = folga; z + sz + folga <= this.L + EPS; z += 0.1) {
          const fp = r2(x, z, sx, sz), cl = enc(fp, folga);
          if (!this.valido(fp, cl, alt, -1, 0, 0)) continue;
          const c = centro(fp);
          let s = -dist(c, cDiv) + this.rand() * jitter;
          for (const o of this.colocadas) s += 0.15 * Math.min(2, dist(c, centro(o._fp)));
          if (s > melhorS) {
            melhorS = s;
            melhor = {
              id: item.id, nome: item.nome, categoria: item.categoria || 'mesa', cor: item.cor || '#999999',
              parede: -1, posicao_parede: 0, afastamento: 0, x: c.x, z: c.z, rot: rot === 0 ? 0 : 90,
              largura: item.largura, profundidade: item.profundidade, altura: alt, altura_cabeceira: 0,
              cadeiras: item.cadeiras || 0, folga_usada: folga, folga_reduzida: false, por_medida: false, reduzida: false,
              materiais: item.materiais || {}, _fp: fp, _cl: cl,
            };
          }
        }
      }
    }
    return melhor;
  }
}
