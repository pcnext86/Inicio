// Catálogo de peças e tipos de divisão. Medidas em metros.
// folga = espaço livre necessário à frente da peça (ou à volta, se folga_todos_lados).
export const CATALOGO = {
 "versao": 1,
 "nota": "Medidas em metros. folga = espaço livre necessário à frente da peça (ou à volta, se folga_todos_lados).",
 "pecas": {
  "cama_casal": {
   "nome": "Cama de casal",
   "categoria": "cama",
   "largura": 1.6,
   "profundidade": 2.0,
   "altura": 0.5,
   "altura_cabeceira": 1.0,
   "folga": 0.6,
   "cor": "#c8b49a",
   "regra": "parede",
   "prefs": [
    "longe_porta",
    "centrado",
    "parede_sem_janela"
   ],
   "materiais": {
    "estrutura": "Madeira de carvalho",
    "cabeceira": "Estofado cinza"
   }
  },
  "cama_solteiro": {
   "nome": "Cama de solteiro",
   "categoria": "cama",
   "largura": 0.9,
   "profundidade": 1.9,
   "altura": 0.45,
   "altura_cabeceira": 0.9,
   "folga": 0.6,
   "cor": "#c8b49a",
   "regra": "parede",
   "prefs": [
    "longe_porta",
    "encostar_canto"
   ],
   "materiais": {
    "estrutura": "Madeira de pinho"
   }
  },
  "mesa_cabeceira": {
   "nome": "Mesa de cabeceira",
   "categoria": "caixa",
   "largura": 0.45,
   "profundidade": 0.4,
   "altura": 0.55,
   "folga": 0.0,
   "cor": "#8d6e63",
   "regra": "ladeia",
   "alvo": "cama_casal",
   "quantidade": 2,
   "por_medida_possivel": true,
   "min_largura": 0.3,
   "materiais": {
    "corpo": "MDF lacado",
    "frente": "MDF lacado"
   }
  },
  "roupeiro": {
   "nome": "Roupeiro embutido",
   "categoria": "roupeiro",
   "largura": 2.0,
   "profundidade": 0.6,
   "altura": 2.4,
   "ate_teto": true,
   "folga": 0.8,
   "cor": "#efe8dc",
   "regra": "ajustar_parede",
   "min_largura": 1.0,
   "max_largura": 4.0,
   "prefs": [
    "parede_sem_janela",
    "parede_mais_livre"
   ],
   "materiais": {
    "corpo": "Aglomerado melamínico branco 19 mm",
    "portas": "MDF lacado branco 19 mm",
    "interior": "Varão, prateleiras e gavetas"
   }
  },
  "comoda": {
   "nome": "Cómoda",
   "categoria": "caixa",
   "largura": 1.0,
   "profundidade": 0.5,
   "altura": 0.85,
   "folga": 0.8,
   "cor": "#a1887f",
   "regra": "parede",
   "opcional": true,
   "por_medida_possivel": true,
   "min_largura": 0.6,
   "prefs": [
    "oposto_cama"
   ],
   "materiais": {
    "corpo": "MDF lacado",
    "frente": "MDF lacado"
   }
  },
  "secretaria": {
   "nome": "Secretária",
   "categoria": "mesa",
   "largura": 1.4,
   "profundidade": 0.7,
   "altura": 0.75,
   "folga": 0.9,
   "cor": "#bcaaa4",
   "regra": "parede",
   "prefs": [
    "perto_janela"
   ],
   "por_medida_possivel": true,
   "min_largura": 0.9,
   "max_largura": 2.4,
   "materiais": {
    "tampo": "Carvalho 25 mm",
    "estrutura": "Metal preto"
   }
  },
  "estante": {
   "nome": "Estante",
   "categoria": "estante",
   "largura": 1.0,
   "profundidade": 0.35,
   "altura": 2.0,
   "folga": 0.7,
   "cor": "#d7ccc8",
   "regra": "parede",
   "opcional": true,
   "por_medida_possivel": true,
   "min_largura": 0.6,
   "max_largura": 3.0,
   "prefs": [
    "parede_sem_janela"
   ],
   "materiais": {
    "corpo": "Contraplacado de bétula 18 mm"
   }
  },
  "movel_tv": {
   "nome": "Móvel de TV",
   "categoria": "caixa",
   "largura": 1.8,
   "profundidade": 0.45,
   "altura": 0.5,
   "folga": 2.0,
   "folga_minima": 1.4,
   "cor": "#6d4c41",
   "regra": "parede",
   "prefs": [
    "parede_sem_janela",
    "centrado",
    "parede_mais_longa"
   ],
   "por_medida_possivel": true,
   "min_largura": 1.2,
   "max_largura": 3.0,
   "tv": true,
   "materiais": {
    "corpo": "MDF lacado",
    "frente": "Folha de nogueira"
   }
  },
  "sofa": {
   "nome": "Sofá 3 lugares",
   "categoria": "sofa",
   "largura": 2.2,
   "profundidade": 0.9,
   "altura": 0.85,
   "folga": 0.4,
   "cor": "#5c7a99",
   "regra": "parede",
   "prefs": [
    "oposto_tv",
    "centrado"
   ],
   "materiais": {
    "estrutura": "Madeira maciça",
    "revestimento": "Tecido"
   }
  },
  "mesa_centro": {
   "nome": "Mesa de centro",
   "categoria": "mesa_baixa",
   "largura": 1.1,
   "profundidade": 0.6,
   "altura": 0.4,
   "folga": 0.0,
   "cor": "#a1887f",
   "regra": "frente_a",
   "alvo": "sofa",
   "distancia": 0.4,
   "opcional": true,
   "materiais": {
    "tampo": "Carvalho"
   }
  },
  "poltrona": {
   "nome": "Poltrona",
   "categoria": "sofa",
   "largura": 0.8,
   "profundidade": 0.8,
   "altura": 0.85,
   "folga": 0.4,
   "cor": "#7895b2",
   "regra": "parede",
   "opcional": true,
   "prefs": [
    "perto_janela"
   ],
   "materiais": {
    "revestimento": "Tecido"
   }
  },
  "mesa_jantar": {
   "nome": "Mesa de jantar (4 lugares)",
   "categoria": "mesa_jantar",
   "largura": 1.4,
   "profundidade": 0.9,
   "altura": 0.75,
   "folga": 0.7,
   "folga_todos_lados": true,
   "cadeiras": 4,
   "cor": "#8d6e63",
   "regra": "centro",
   "opcional": true,
   "materiais": {
    "tampo": "Carvalho maciço"
   }
  },
  "bancada": {
   "nome": "Móveis de cozinha (bancada)",
   "categoria": "cozinha",
   "largura": 2.4,
   "profundidade": 0.6,
   "altura": 0.9,
   "folga": 1.1,
   "folga_minima": 0.9,
   "cor": "#eceff1",
   "regra": "ajustar_parede",
   "min_largura": 1.2,
   "max_largura": 5.0,
   "prefs": [
    "parede_mais_livre"
   ],
   "materiais": {
    "corpo": "Aglomerado hidrófugo 19 mm",
    "portas": "MDF lacado",
    "tampo": "Compacto 12 mm"
   }
  },
  "bancada_2": {
   "nome": "Bancada lateral (em L)",
   "categoria": "cozinha",
   "largura": 1.2,
   "profundidade": 0.6,
   "altura": 0.9,
   "folga": 1.1,
   "folga_minima": 0.9,
   "cor": "#eceff1",
   "regra": "ajustar_parede",
   "min_largura": 0.8,
   "max_largura": 3.0,
   "opcional": true,
   "prefs": [
    "adjacente_bancada"
   ],
   "materiais": {
    "corpo": "Aglomerado hidrófugo 19 mm",
    "portas": "MDF lacado",
    "tampo": "Compacto 12 mm"
   }
  },
  "frigorifico": {
   "nome": "Frigorífico",
   "categoria": "eletro",
   "largura": 0.6,
   "profundidade": 0.65,
   "altura": 1.85,
   "folga": 1.0,
   "cor": "#b0bec5",
   "regra": "parede",
   "prefs": [
    "encostar_canto"
   ],
   "materiais": {}
  },
  "mesa_cozinha": {
   "nome": "Mesa de cozinha (2-4 lugares)",
   "categoria": "mesa_jantar",
   "largura": 1.1,
   "profundidade": 0.7,
   "altura": 0.75,
   "folga": 0.6,
   "folga_todos_lados": true,
   "cadeiras": 2,
   "cor": "#a1887f",
   "regra": "centro",
   "opcional": true,
   "materiais": {
    "tampo": "Compacto"
   }
  },
  "base_lavatorio": {
   "nome": "Móvel de lavatório",
   "categoria": "caixa",
   "largura": 0.8,
   "profundidade": 0.46,
   "altura": 0.85,
   "folga": 0.7,
   "cor": "#eceff1",
   "regra": "parede",
   "prefs": [
    "parede_sem_janela"
   ],
   "por_medida_possivel": true,
   "min_largura": 0.5,
   "max_largura": 1.6,
   "materiais": {
    "corpo": "Aglomerado hidrófugo",
    "tampo": "Resina com lavatório"
   }
  },
  "sanita": {
   "nome": "Sanita",
   "categoria": "sanita",
   "largura": 0.38,
   "profundidade": 0.7,
   "altura": 0.8,
   "folga": 0.6,
   "cor": "#fafafa",
   "regra": "parede",
   "prefs": [
    "longe_porta"
   ],
   "materiais": {}
  },
  "base_duche": {
   "nome": "Base de duche",
   "categoria": "duche",
   "largura": 0.9,
   "profundidade": 0.9,
   "altura": 0.05,
   "folga": 0.6,
   "cor": "#cfd8dc",
   "regra": "canto",
   "materiais": {}
  },
  "cadeira_escritorio": {
   "nome": "Cadeira de escritório",
   "categoria": "cadeira",
   "largura": 0.6,
   "profundidade": 0.6,
   "altura": 1.0,
   "folga": 0.0,
   "cor": "#424242",
   "regra": "frente_a",
   "alvo": "secretaria",
   "distancia": 0.05,
   "opcional": true,
   "rodar": 180,
   "materiais": {}
  },
  "armario": {
   "nome": "Armário",
   "categoria": "roupeiro",
   "largura": 1.0,
   "profundidade": 0.45,
   "altura": 2.0,
   "folga": 0.7,
   "cor": "#efe8dc",
   "regra": "parede",
   "opcional": true,
   "por_medida_possivel": true,
   "min_largura": 0.5,
   "max_largura": 3.0,
   "prefs": [
    "parede_sem_janela"
   ],
   "materiais": {
    "corpo": "Aglomerado melamínico",
    "portas": "MDF lacado"
   }
  }
 },
 "tipos_divisao": {
  "quarto_casal": {
   "nome": "Quarto de casal",
   "pecas": [
    "cama_casal",
    "mesa_cabeceira",
    "roupeiro",
    "comoda",
    "poltrona"
   ]
  },
  "quarto_solteiro": {
   "nome": "Quarto de solteiro",
   "pecas": [
    "cama_solteiro",
    "roupeiro",
    "secretaria",
    "cadeira_escritorio",
    "estante"
   ]
  },
  "sala": {
   "nome": "Sala de estar / jantar",
   "pecas": [
    "movel_tv",
    "sofa",
    "mesa_centro",
    "mesa_jantar",
    "estante",
    "poltrona"
   ]
  },
  "escritorio": {
   "nome": "Escritório",
   "pecas": [
    "secretaria",
    "cadeira_escritorio",
    "estante",
    "armario",
    "poltrona"
   ]
  },
  "cozinha": {
   "nome": "Cozinha",
   "pecas": [
    "frigorifico",
    "bancada",
    "bancada_2",
    "mesa_cozinha"
   ]
  },
  "casa_de_banho": {
   "nome": "Casa de banho",
   "pecas": [
    "base_duche",
    "base_lavatorio",
    "sanita",
    "armario"
   ]
  }
 }
};
