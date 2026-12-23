// Cargas térmicas por divisão (método simplificado, para projeto doméstico).
//  Inverno: regime estacionário, no espírito da EN 12831: transmissão + pontes térmicas + ar novo, mais a margem.
//  Verão: soma horária (6h–21h solares) em julho e setembro: transmissão com temperatura sol-ar, sol pelos vidros
//  por orientação, ar novo (sensível e latente), pessoas e aparelhos. Fica a hora pior de cada divisão.
import { area, exteriores, azimute, peDireito, noTroco, infoPiso, valida } from './geometria.js';

export const ISOLAMENTO = { // U em W/m²K (já sem as pontes térmicas, que se somam em `pt`)
  sem: { nome: 'Sem isolamento', parede: 1.7, cobertura: 2.6, chao: 2.1, pt: 0.1 },
  fraco: { nome: 'Fraco (parede dupla sem isolante)', parede: 1.1, cobertura: 1.3, chao: 1.3, pt: 0.1 },
  medio: { nome: 'Médio (3–5 cm de isolante)', parede: 0.6, cobertura: 0.6, chao: 0.7, pt: 0.1 },
  bom: { nome: 'Bom (8 cm ou mais, sem falhas)', parede: 0.35, cobertura: 0.3, chao: 0.35, pt: 0.05 },
};
export const JANELAS = {
  simples: { nome: 'Vidro simples', U: 5.2, g: 0.85 },
  duplo: { nome: 'Vidro duplo, alumínio sem corte térmico', U: 3.4, g: 0.75 },
  duplo_ct: { nome: 'Vidro duplo, alumínio com corte térmico', U: 2.6, g: 0.65 },
  pvc: { nome: 'Vidro duplo baixo emissivo, PVC', U: 1.6, g: 0.55 },
};
export const SOMBRA = { nenhum: { nome: 'Sem proteção', f: 1 }, interior: { nome: 'Cortina ou estore interior', f: 0.65 }, exterior: { nome: 'Estore ou portada exterior', f: 0.2 } };
const U_PORTA = 3, FRACAO_VIDRO = 0.75;
export const TETO = { habitado: { nome: 'Outra divisão aquecida', b: 0 }, desvao: { nome: 'Desvão / sótão não aquecido', b: 0.8 }, cobertura: { nome: 'Cobertura ou terraço', b: 1 } };
export const CHAO = { habitado: { nome: 'Outra divisão aquecida', b: 0 }, terreno: { nome: 'Terreno', b: 0.45 }, exterior: { nome: 'Exterior ou garagem aberta', b: 1 } };

const MESES = [{ A: 1085, B: 0.207, C: 0.136, decl: 20.6, dT: 0 }, { A: 1151, B: 0.177, C: 0.092, decl: 0, dT: -3 }];
const rad = Math.PI / 180;
const HORAS = Array.from({ length: 24 }, (_, h) => h);

/** Irradiância de céu limpo (W/m²) numa superfície vertical com azimute `az`, ou horizontal (az = null), à hora solar h. */
export function irradiancia(mes, h, az, lat) {
  const H = 15 * (h - 12) * rad, d = mes.decl * rad, L = lat * rad;
  const sb = Math.cos(L) * Math.cos(d) * Math.cos(H) + Math.sin(L) * Math.sin(d);
  if (sb <= 0.02) return 0;
  const Edn = mes.A * Math.exp(-mes.B / sb);
  if (az == null) return Edn * (sb + mes.C);
  // Azimute do sol a partir do norte, sentido dos ponteiros.
  const sul = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(L) - Math.tan(d) * Math.cos(L));
  const cosT = Math.sqrt(Math.max(0, 1 - sb * sb)) * Math.cos(sul - (az - 180) * rad);
  const Y = cosT > -0.2 ? 0.55 + 0.437 * cosT + 0.313 * cosT * cosT : 0.45;
  return Edn * Math.max(0, cosT) + mes.C * Edn * Y + 0.1 * Edn * (mes.C + sb);
}
const tExt = (max, h) => max - 11 * (1 - Math.cos((2 * Math.PI * (h - 15)) / 24)) / 2;

/** Teto e chão por omissão, pela posição do piso na casa. */
export function deduzirTetoChao(doc, d) {
  const ordens = (doc.divisoes || []).filter((o) => !o.exterior && valida(o)).map((o) => infoPiso(doc, o.piso).ordem);
  const eu = infoPiso(doc, d.piso).ordem;
  return { teto: ordens.some((o) => o > eu) ? 'habitado' : 'desvao', chao: ordens.some((o) => o < eu) ? 'habitado' : 'terreno' };
}

/**
 * @param cfg configuração efetiva da divisão (já com os valores por omissão)
 * @param par parâmetros da casa ({tExtInverno, tExtVerao, norte, margem, lat})
 */
export function carga(doc, d, cfg, par) {
  const A = area(d), V = (A * peDireito(d)) / 1000;
  const iso = ISOLAMENTO[cfg.isolamento] || ISOLAMENTO.medio, jan = JANELAS[cfg.janelas] || JANELAS.duplo;
  const som = (SOMBRA[cfg.sombra] || SOMBRA.nenhum).f, n = Math.max(0, +cfg.renovacoes || 0);
  const pecas = []; // {nome, az, area, U, vidro}
  for (const e of exteriores(doc, d, cfg.paredesExteriores)) {
    if (!e.fracao) continue;
    const az = azimute(e.parede, par.norte);
    let furos = 0;
    for (const ab of e.parede.aberturas) {
      const ar = ((+ab.largura || 0) * (+ab.altura || (ab.tipo === 'janela' ? 1200 : 2050))) / 1e6;
      if (!ar || !noTroco(e.trocos, (+ab.x || 0) + (+ab.largura || 0) / 2)) continue;
      furos += ar;
      if (ab.tipo === 'janela') pecas.push({ nome: 'janela', az, area: ar, U: jan.U, vidro: true });
      else if (ab.tipo === 'porta') pecas.push({ nome: 'porta', az, area: ar, U: U_PORTA });
    }
    const opaca = Math.max(0, (e.parede.L * e.fracao * peDireito(d)) / 1e6 - furos);
    pecas.push({ nome: 'parede', az, area: opaca, U: iso.parede + iso.pt });
  }
  const bt = (TETO[cfg.teto] || TETO.desvao).b, bc = (CHAO[cfg.chao] || CHAO.terreno).b;
  const Ht = pecas.reduce((s, p) => s + p.area * p.U, 0) + A * iso.cobertura * bt + A * iso.chao * bc;
  const dTi = Math.max(0, +cfg.tInverno - par.tExtInverno);
  const m = 1 + (+par.margem || 0) / 100;
  const inv = { transmissao: Ht * dTi, ar: 0.34 * n * V * dTi };
  const aquecimento = Math.round((inv.transmissao + inv.ar) * m);

  let arrefecimento = 0, pico = null, curva = null;
  if (cfg.tVerao != null) {
    curva = HORAS.map(() => 0);
    for (const mes of MESES) {
      const tm = par.tExtVerao + mes.dT, Ti = +cfg.tVerao, lat = par.lat;
      const sol = {}; const I = (az, h) => { const k = az + '|' + ((h + 24) % 24); return (sol[k] ??= irradiancia(mes, (h + 24) % 24, az, lat)); };
      const solAr = (az, h) => tExt(tm, h) + (0.6 * I(az, h)) / 20 - (az == null ? 3 : 0);
      const media = (az) => HORAS.reduce((s, h) => s + solAr(az, h), 0) / 24;
      const med = new Map([...new Set([null, ...pecas.map((p) => p.az)])].map((az) => [az, media(az)]));
      for (const h of HORAS) {
        const p = { opacos: 0, vidros: 0, sol: 0, ar: 0, pessoas: 0, aparelhos: 0 };
        const dT = tExt(tm, h) - Ti;
        for (const q of pecas) {
          if (q.vidro) {
            p.vidros += q.area * q.U * dT;
            // Parte do sol fica guardada na massa da divisão e sai nas horas seguintes.
            p.sol += q.area * FRACAO_VIDRO * jan.g * som * (0.5 * I(q.az, h) + 0.3 * I(q.az, h - 1) + 0.2 * I(q.az, h - 2));
          } else p.opacos += q.area * q.U * (med.get(q.az) + 0.5 * (solAr(q.az, h - 6) - med.get(q.az)) - Ti);
        }
        if (bt) p.opacos += A * iso.cobertura * bt * (med.get(null) + 0.5 * (solAr(null, h - 5) - med.get(null)) - Ti);
        if (cfg.chao === 'exterior') p.opacos += A * iso.chao * dT;
        p.ar = 0.34 * n * V * dT + 0.83 * n * V * 3; // sensível + latente (3 g/kg a mais lá fora)
        p.pessoas = (+cfg.ocupantes || 0) * 125;
        p.aparelhos = (+cfg.ganhos || 0) * A;
        const t = Math.max(0, Object.values(p).reduce((s, x) => s + x, 0)) * m;
        curva[h] = Math.max(curva[h], t);
        if (h >= 6 && h <= 21 && t > arrefecimento) { arrefecimento = t; pico = { hora: h, mes: mes.dT ? 'setembro' : 'julho', parcelas: p }; }
      }
    }
    arrefecimento = Math.round(arrefecimento);
  }
  return { area: A, volume: V, aquecimento, arrefecimento, pecas, inverno: inv, pico, curva };
}
