# Planta – divisões

Na Loja e no telemóvel chama-se **Planta – divisões** (pacote `pt.planta.divisoes`, .exe `PlantaDivisoes`), para conviver com a outra app "Planta da casa" (`pt.planta.app`).

Desenha a planta da casa: pisos empilhados, divisões com qualquer forma, paredes com espessura, portas e janelas
com alturas e o pé-direito real, em 2D e em 3D. É a **dona das `divisoes`** no ficheiro comum `casa.json`
(formato em [`CASA-FORMATO.md`](CASA-FORMATO.md)), que a Mobila, o Decorador, a Eletricidade e a Canalização leem.

## O que faz

- **2D**: retângulo (arrastar de canto a canto) ou polígono (clicar em cada canto, pelo lado de dentro das paredes).
  Os cantos encaixam na grelha (10/50/100/250 mm) e nos cantos das outras divisões.
  Arrastar vértices, criar vértices a meio das paredes, arrastar a divisão inteira, ou escrever as coordenadas em mm.
- **Paredes**: espessura e tipo (interior/exterior) por parede ou para a divisão toda; comprimento editável.
  A espessura desenha-se **para fora** do contorno (o contorno é a face interior, como diz o formato).
- **Portas, janelas e vãos**: distância desde o início da parede, largura, altura e peitoril; arrastam-se ao longo da parede.
  Avisa se saem da parede, se se sobrepõem ou se são mais altas do que o pé-direito.
- **Pisos**: um separador por piso, com a cota do chão e um deslocamento (para empilhar no 3D pisos que na planta
  estão lado a lado). O piso de baixo aparece a tracejado para alinhar.
- **3D**: paredes com as aberturas recortadas, vidros, portas, chão e os móveis das outras apps em caixa;
  pisos empilhados pela cota; cortar as paredes a 1,2 m ou 2 m para ver o interior.
- **Desfazer/refazer** (Ctrl+Z / Ctrl+Y), Delete apaga o que está selecionado, Ctrl+S grava.

## Importar da Casa 3D (só leitura)

“Importar da Casa 3D” lê `GET http://192.168.1.104:6082/api/casa3d` (campo `planta`; o endereço pode mudar-se)
e mostra o que encontrou antes de juntar. **Nunca escreve na Casa 3D.**

- Mantém os mesmos ids e as mesmas coordenadas; metros → mm.
- **Divisões que já existem no `casa.json` ficam como estão**; só entram as novas. Ids apagados antes não voltam.
- O leitor aceita divisões como retângulo (`x`, `y`, `largura`, `comprimento`) ou lista de pontos, e portas/janelas
  dentro de cada divisão ou numa lista à parte (por parede + distância, ou pela posição na planta).
  O que não perceber aparece numa lista, em vez de ser inventado.
- **Chave**: a Casa 3D pede autenticação. A Planta (no .exe) manda o cabeçalho `X-Planta` com a chave escrita em
  `C:\Users\<utilizador>\casa3d-token.json` (`{"token": "…"}`; opcional `"cabecalho"` e `"prefixo"`). A chave só abre o
  `GET /api/casa3d` e nunca chega à janela da app. No Android escreve-se uma vez no diálogo de importação (fica só nesse aparelho).
- Forma real da Casa 3D: divisões `x, y, w, h` (m) com `piso`; aberturas soltas `x, y, o (H/V), larg, piso`. Uma porta entre duas
  divisões fica nas duas paredes; "passagem" entra como vão. Sem alturas na Casa 3D: portas 2050 mm, janelas 1200 mm com peitoril 900.
  Os pisos, lado a lado na Casa 3D, ficam empilhados (cota e deslocamento automáticos, editáveis).
- Sem rede (ou se a resposta tiver outra forma), grava a resposta num ficheiro e usa “Importar de ficheiro…”.

## Regras do casa.json que a Planta cumpre

- Só cria, altera ou apaga divisões com `origem.app = "planta"` (ou sem dono). As de outras apps ficam só para ver.
- Ids estáveis: paredes `<divisão>/p<n>` e aberturas `<parede>/<id>`. Ao criar um vértice, a primeira metade da parede
  mantém o id e a segunda recebe um número novo; ids apagados ficam reservados em `extensoes.planta.idsUsados`.
- Se a divisão tiver móveis ou pontos posicionados, o canto (referencial local) não muda ao editar os vértices,
  para os móveis não saírem do sítio.
- **Antes de gravar volta a ler o disco** e reaplica só as divisões que mudaste por cima da versão mais recente.
  Grava em `casa.json.tmp`, guarda a anterior em `casa.json.bak` e muda o nome. `revisao` += 1,
  `atualizado`, `atualizadoPor = "Planta divisões 0.1.3"`.
- Nos móveis só mexe em campos partilhados: se apagares uma divisão, os móveis dela ficam “por colocar”
  (`divisao`, `parede`, `distancia`, `pos` a `null`). Recalcula `posPlanta` (campo calculado) dos móveis e pontos das divisões que mudaste.
- Vigia o ficheiro: se outra app gravar, relê-o (ou, com alterações por gravar, junta-as ao gravar).
- `versao` maior do que 1: abre só para leitura e nunca grava por cima.
- Os pisos (cota e deslocamento) ficam em `extensoes.planta.pisos`.

| Plataforma | Onde está o casa.json |
|---|---|
| Windows (.exe) | `Z:\Claude\Casa\casa.json` (“Outro ficheiro…” para mudar) |
| Android (.apk) | `Documentos/Casa/casa.json`; “Importar…” abre outro e “Partilhar” envia-o |
| Browser | “Abrir casa.json…” (Chrome/Edge gravam por cima; os outros descarregam). `?exemplo` abre o exemplo |

## Desenvolvimento

Precisas do Node.js 20 ou mais recente.

```bash
npm install
npm test          # casa.json (fusão, regras de convivência, ids), geometria e importação da Casa 3D
npm run build     # junta tudo em www/app.js
npm run web       # http://localhost:8080 (http://localhost:8080/?exemplo abre o exemplo)
npm run zip       # dist/PlantaDivisoes-0.1.3-windows.zip com o .exe portátil
npm run apk       # android/app/build/outputs/apk/debug/app-debug.apk (precisa do Android SDK)
```

## Estrutura

```
src/casa.js       ler, editar, fundir e gravar as divisões do casa.json (sem DOM, testável)
src/geometria.js  polígonos, paredes com espessura, aberturas, peças para o 3D
src/casa3d.js     importação da Casa 3D (só leitura)
src/vista2d.js    planta em SVG (desenhar, selecionar, arrastar)
src/vista3d.js    vista 3D (three.js)
src/ficheiros.js  disco no Windows, Documentos no Android, browser; pedido à Casa 3D
src/app.js        interface
electron/         janela do .exe (ler/gravar com .tmp/.bak e pedido à Casa 3D sem CORS)
android/          projeto Android (Capacitor, com CapacitorHttp e tráfego http na rede local)
```
