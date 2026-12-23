# Canalização

Projeto da canalização da casa: água fria e quente, esgotos e ventilação, com diâmetros, pendentes, coletores,
isométrico, esquemas, lista de material e orçamento. Lê as divisões e os móveis do `casa.json` partilhado e escreve lá os pontos de água.

> Serve para projetar. Antes da obra, um projetista ou canalizador confirma o projeto. O gás é feito por um instalador
> credenciado e as ligações a 230 V por um eletricista certificado.

## O casa.json

Formato em [`CASA-FORMATO.md`](CASA-FORMATO.md); por omissão em `Z:\Claude\Casa\casa.json` (no Android, `Documentos/Casa/casa.json`).

- **É dona de** `agua.pontos` com `origem.app = "canalizacao"`, de `extensoes.canalizacao` e de `material.canalizacao`.
- O projeto fica em `extensoes.canalizacao.projeto` (`esquema: 1`, `config`, `aparelhos`, `equipamentos`), os preços em `precos` e os ids apagados em `idsUsados`.
  Os `agua.pontos` são derivados do projeto em cada gravação, com as divisões e os móveis que estão no disco.
- **Antes de gravar relê o disco** e só reaplica o que mudou nesta sessão. Grava com `.tmp` e `.bak`.
- `versao` maior do que 1, ou um projeto de outra versão da app: abre **só para leitura**.
- `funcao` nos pontos: `entrada`, `aquecedor`, `tubo_queda`, `caixa_visita` e também `coletor` e `caixa_pavimento`.
- Pede à Eletricidade as tomadas das máquinas e do aquecimento, e responde aos pedidos `ponto_agua` e `esgoto` das outras apps (§6).

## Como calcula

- **Traçado:** automático, em ângulo reto, por baixo do chão (a água pode ir pelo teto). Não contorna paredes, vigas nem fundações.
- **Água:** soma dos caudais dos aparelhos com simultaneidade de conforto médio, `Qc = 0,5469 · Qa^0,5137`. Escolhe o menor tubo que respeita a
  velocidade máxima. Perdas pela fórmula de Flamant, mais 20 % para acessórios. Não conta as perdas do contador nem do aquecedor.
- **Esgoto:** `Qc = 7,3497 · Qa^0,5352` (l/min), Manning-Strickler com K = 120, ramais coletivos e coletor predial a meia secção.
  O diâmetro nunca diminui no sentido do escoamento.
- **Tubos de queda:** taxa de ocupação de 1/3 a 1/7 conforme o diâmetro, mínimo ø110 com sanita, prolongados acima da cobertura.
- Os caudais e diâmetros mínimos em `src/catalogo.js` são valores de referência do Decreto Regulamentar n.º 23/95, **por confirmar no texto do diploma**.

## Desenvolvimento

```bash
npm install
npm test        # fusão do casa.json, redes, material
npm run web     # http://localhost:8080
npm run zip     # .exe portátil e dist/Canalizacao-<versão>-windows.zip
npm run apk     # android/app/build/outputs/apk/debug/app-debug.apk (precisa do Android SDK)
```

`src/ligacoes.js` é igual em todas as apps da casa: mudar num sítio e copiar para os outros.
