// Catálogo genérico: classes de potência correntes, não modelos de uma marca. O valor elétrico é o máximo, com folga;
// confirmar sempre na chapa de características do aparelho comprado.
export const SPLITS = [
  { kw: 2.5, btu: 9000, frio: 2500, calor: 3000, eletrica: 1400, liquido: '1/4"', gas: '3/8"', dim: { l: 800, p: 210, a: 290 } },
  { kw: 3.5, btu: 12000, frio: 3500, calor: 4000, eletrica: 1700, liquido: '1/4"', gas: '3/8"', dim: { l: 850, p: 210, a: 290 } },
  { kw: 5.0, btu: 18000, frio: 5000, calor: 5600, eletrica: 2400, liquido: '1/4"', gas: '1/2"', dim: { l: 980, p: 230, a: 320 } },
  { kw: 7.1, btu: 24000, frio: 7100, calor: 8000, eletrica: 3300, liquido: '3/8"', gas: '5/8"', dim: { l: 1100, p: 240, a: 340 } },
];
export const FATOR_FRIO_EXTERIOR = 0.8; // uma bomba de calor ar-ar dá menos calor no dia mais frio
export const BOMBAS = [
  { kw: 5, eletrica: 2600 }, { kw: 7, eletrica: 3200 }, { kw: 9, eletrica: 3900 }, { kw: 12, eletrica: 5000 }, { kw: 16, eletrica: 6500 },
];
export const CALDEIRAS = [{ kw: 24 }, { kw: 30 }, { kw: 35 }];
export const ELEMENTO_W = { alta: 120, baixa: 42 }; // alumínio 600 mm, ΔT 50 °C e ΔT 22 °C
export const MAX_ELEMENTOS = 14;
export const ELETRICOS = [500, 750, 1000, 1500, 2000];
export const TUBO_AGUA = [{ d: 16, di: 12 }, { d: 20, di: 16 }, { d: 26, di: 20 }, { d: 32, di: 26 }, { d: 40, di: 33 }];
/** Tubo multicamada para `q` W com queda de temperatura dT, abaixo de 0,7 m/s. */
export function tuboAgua(q, dT) {
  const m3s = q / (1163 * dT) / 3600;
  return (TUBO_AGUA.find((t) => m3s / ((Math.PI * (t.di / 1000) ** 2) / 4) <= 0.7) || TUBO_AGUA[TUBO_AGUA.length - 1]).d;
}
/** Conduta circular para `c` m³/h abaixo de 3 m/s. */
export const conduta = (c) => [80, 100, 125, 150, 160, 200, 250].find((d) => c / 3600 / ((Math.PI * (d / 1000) ** 2) / 4) <= 3) || 250;

export const NOMES_TIPO = {
  split_interior: 'AC, unidade interior', split_exterior: 'AC, unidade exterior', radiador: 'Radiador a água', radiador_eletrico: 'Radiador elétrico',
  toalheiro: 'Toalheiro elétrico', piso_radiante: 'Piso radiante', coletor: 'Coletor', bomba_calor: 'Bomba de calor ar-água', caldeira: 'Caldeira',
  vmc: 'VMC (central)', boca_vmc: 'Boca de VMC', extrator: 'Extrator', desumidificador: 'Desumidificador',
};
export const SISTEMAS = {
  nenhum: 'Nenhum', split: 'Ar condicionado (split)', radiador_agua: 'Radiadores a água', radiador_eletrico: 'Radiador / toalheiro elétrico',
  piso_radiante: 'Piso radiante', split_piso: 'Split (frio) + piso radiante', split_radiador: 'Split (frio) + radiadores a água',
};
export const USOS = {
  sala: { nome: 'Sala', ocupantes: 3, ganhos: 5, tInverno: 20, tVerao: 25 },
  quarto: { nome: 'Quarto', ocupantes: 2, ganhos: 3, tInverno: 19, tVerao: 25 },
  escritorio: { nome: 'Escritório', ocupantes: 1, ganhos: 12, tInverno: 20, tVerao: 25 },
  cozinha: { nome: 'Cozinha', ocupantes: 2, ganhos: 15, tInverno: 19, tVerao: 26 },
  wc: { nome: 'Casa de banho', ocupantes: 0, ganhos: 3, tInverno: 22, tVerao: null, sistema: 'radiador_eletrico' },
  circulacao: { nome: 'Circulação', ocupantes: 0, ganhos: 2, tInverno: 18, tVerao: null, climatizar: false },
  arrumos: { nome: 'Arrumos / lavandaria', ocupantes: 0, ganhos: 2, tInverno: 16, tVerao: null, climatizar: false },
  garagem: { nome: 'Garagem', ocupantes: 0, ganhos: 0, tInverno: 12, tVerao: null, climatizar: false },
  outro: { nome: 'Outro', ocupantes: 1, ganhos: 5, tInverno: 20, tVerao: 25 },
};
export function adivinharUso(d) {
  const s = `${d.nome || ''} ${d.id}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  if (/\bwc\b|banho|sanitari|lavabo/.test(s)) return 'wc';
  if (/garag/.test(s)) return 'garagem';
  if (/cozinha|kitchen/.test(s)) return 'cozinha';
  if (/quarto|suite/.test(s)) return 'quarto';
  if (/escritorio|estudio/.test(s)) return 'escritorio';
  if (/corredor|hall|entrada|escada|circula/.test(s)) return 'circulacao';
  if (/arrum|despensa|lavandaria|marquise|sotao/.test(s)) return 'arrumos';
  if (/sala|estar|jantar/.test(s)) return 'sala';
  return 'outro';
}
