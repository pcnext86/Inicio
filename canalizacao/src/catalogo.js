// Aparelhos, equipamentos e tubos. Caudais em l/s (água) e l/min (esgoto), alturas e diâmetros em mm.
// São valores de referência usados em projeto predial em Portugal (Decreto Regulamentar n.º 23/95);
// o projetista ou o canalizador confirma-os. Cada aparelho pode ter caudal e diâmetro próprios.
const a = (nome, letra, af, aq, esgoto, extra = {}) => ({ nome, letra, af, aq, esgoto, ...extra });
export const APARELHOS = {
  lavatorio: a('Lavatório', 'LV', { q: 0.1, z: 550 }, { q: 0.1, z: 550 }, { q: 30, d: 40, z: 500 }, { largura: 600, sifao: 'Sifão de lavatório', esquadrias: 2 }),
  sanita: a('Sanita', 'WC', { q: 0.1, z: 200 }, null, { q: 90, d: 90, z: 180 }, { largura: 700, esquadrias: 1, retrete: true }),
  bide: a('Bidé', 'BD', { q: 0.1, z: 200 }, { q: 0.1, z: 200 }, { q: 30, d: 40, z: 100 }, { largura: 600, sifao: 'Sifão de bidé', esquadrias: 2 }),
  duche: a('Duche', 'DC', { q: 0.15, z: 1100 }, { q: 0.15, z: 1100 }, { q: 30, d: 40, z: 0 }, { largura: 900, sifao: 'Sifão de base de duche' }),
  banheira: a('Banheira', 'BN', { q: 0.25, z: 650 }, { q: 0.25, z: 650 }, { q: 60, d: 40, z: 50 }, { largura: 1700, sifao: 'Sifão de banheira' }),
  lava_loica: a('Lava-loiça', 'LL', { q: 0.2, z: 550 }, { q: 0.2, z: 550 }, { q: 30, d: 50, z: 450 }, { largura: 800, sifao: 'Sifão de lava-loiça', esquadrias: 2, cozinha: true }),
  maq_loica: a('Máquina de lavar loiça', 'ML', { q: 0.15, z: 500 }, null, { q: 60, d: 50, z: 450 }, { largura: 600, sifao: 'Sifão de máquina', torneira: 1, cozinha: true, potencia: 2200 }),
  maq_roupa: a('Máquina de lavar roupa', 'MR', { q: 0.2, z: 800 }, null, { q: 60, d: 50, z: 600 }, { largura: 600, sifao: 'Sifão de máquina', torneira: 1, potencia: 2200 }),
  tanque: a('Tanque', 'TQL', { q: 0.2, z: 1000 }, { q: 0.2, z: 1000 }, { q: 60, d: 50, z: 400 }, { largura: 600, sifao: 'Sifão de tanque' }),
  urinol: a('Urinol', 'UR', { q: 0.15, z: 1100 }, null, { q: 60, d: 50, z: 500 }, { largura: 500, sifao: 'Sifão de urinol' }),
  torneira: a('Torneira (rega, quintal)', 'TR', { q: 0.3, z: 600 }, null, null, { largura: 300 }),
  condensados: a('Condensados (ar condicionado)', 'CD', null, null, { q: 1, d: 40, z: 300 }, { largura: 200, sifao: 'Sifão de condensados' }),
};

export const EQUIPAMENTOS = {
  entrada: { nome: 'Entrada de água (contador)', letra: 'E', z: 500 },
  aquecedor: { nome: 'Aquecimento de água', letra: 'AQ', z: 1200 },
  coletor: { nome: 'Coletor de água', letra: 'C', z: 500 },
  caixa_pavimento: { nome: 'Caixa de pavimento (sifonada)', letra: 'CP', z: 0 },
  tubo_queda: { nome: 'Tubo de queda', letra: 'TQ', z: 0 },
  caixa_visita: { nome: 'Caixa de visita (saída do esgoto)', letra: 'CV', z: 0 },
};

export const AQUECEDORES = {
  esquentador: { nome: 'Esquentador', gas: true },
  caldeira: { nome: 'Caldeira', gas: true, potencia: 150 },
  termoacumulador: { nome: 'Termoacumulador', potencia: 2000, dedicado: true },
  bomba_calor: { nome: 'Bomba de calor', potencia: 2000, dedicado: true },
  solar: { nome: 'Solar térmico', potencia: 100 },
};

// [diâmetro exterior, diâmetro interior]
export const TUBOS = {
  multicamada: { nome: 'Tubo multicamada', b: 0.000134, d: [[16, 12], [20, 16], [26, 20], [32, 26], [40, 33], [50, 42]] },
  pex: { nome: 'Tubo PEX', b: 0.000134, d: [[16, 12.4], [20, 16.2], [25, 20.4], [32, 26.2], [40, 32.6], [50, 40.8]] },
  cobre: { nome: 'Tubo de cobre', b: 0.000152, d: [[15, 13], [18, 16], [22, 20], [28, 26], [35, 33], [42, 40]] },
};
export const PVC = [[40, 34], [50, 44], [75, 69], [90, 84], [110, 103.6], [125, 118.6], [160, 153.6]];

export const REDES = {
  af: { nome: 'Água fria', cor: '#1971c2', tipo: 'agua_fria' },
  aq: { nome: 'Água quente', cor: '#e03131', tipo: 'agua_quente' },
  esgoto: { nome: 'Esgoto', cor: '#7f5539', tipo: 'esgoto' },
};
/** Redes ligadas de um aparelho (o utilizador pode desligar uma). */
export const temRede = (ap, r) => !!APARELHOS[ap.tipo]?.[r] && ap[r] !== false;
export const caudalDe = (ap, r) => (r !== 'esgoto' && ap.caudal > 0 ? ap.caudal : APARELHOS[ap.tipo][r].q);
