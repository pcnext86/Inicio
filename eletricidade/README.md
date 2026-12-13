# Eletricidade

Projeto da instalação elétrica da casa: quadros, circuitos, tomadas, interruptores e pontos de luz,
com verificação de cargas, esquema unifilar, lista de material e orçamento.

> ⚠ **A ligação à rede de 230 V é feita por um eletricista certificado.** Esta app serve para projetar;
> não substitui o projeto da instalação nem a inspeção.

## O casa.json

A Eletricidade trabalha sobre o ficheiro partilhado `Z:\Claude\Casa\casa.json` (formato em [`CASA-FORMATO.md`](CASA-FORMATO.md)),
o mesmo que a Mobila, o Decorador e a app de planta usam.

- **É dona de** `eletrico.quadros`, `eletrico.circuitos` e dos pontos de parede e de teto com `origem.app = "eletricidade"`.
- **Nos pontos das outras apps** (torres de tomadas, fontes de 24 V, LEDs e spots da Mobila) só preenche o campo partilhado `circuito`.
  Os pontos de 24 V seguem o circuito da fonte que os alimenta.
- **Preserva tudo o resto** tal como estava, incluindo campos desconhecidos e `extensoes` das outras apps.
  Os seus próprios dados (preços, potência contratada, ids já usados) ficam em `extensoes.eletricidade`.
- **Antes de gravar volta a ler o disco** e junta as suas alterações à versão mais recente: só reaplica os objetos que
  o utilizador mudou nesta sessão e as atribuições de circuito. Grava em `casa.json.tmp`, guarda a anterior em `casa.json.bak`
  e muda o nome. Atualiza `revisao`, `atualizado` e `atualizadoPor` (`"Eletricidade 0.1.0"`).
- **Vigia o ficheiro**: se outra app gravar enquanto a Eletricidade está aberta, relê-o sozinha (e mantém o que estava por gravar).
- Ficheiro com `versao` maior do que 1: abre **só para leitura** e nunca grava por cima.
- Ids novos com prefixo da app (`pt-eletricidade-…`, `cir-eletricidade-…`, `qd-eletricidade-…`). Ids apagados ficam reservados.

## O que faz

- **Planta** de todas as divisões com móveis e pontos (quadrados = pontos da Eletricidade, círculos = de outras apps; cor = circuito).
  Colocar pontos: escolher o tipo e clicar junto à parede (ou no teto, para luzes e spots). Colocar o quadro numa parede.
- **Pontos**: tabela de todos os pontos, com filtro por divisão e por app, e o circuito de cada um.
- **Circuitos**: tipo, quadro, disjuntor, secção e diferencial, com a carga de cada um. “Criar circuitos que faltam” e
  “Atribuir automaticamente” tratam das divisões com pontos.
- **Verificação**: disjuntor vs. secção, carga vs. disjuntor (aviso acima de 80 %), máx. 8 tomadas por circuito,
  diferencial de 30 mA, fontes de 24 V vs. consumo dos LEDs, pontos sem circuito.
- **Quadro e unifilar**: interruptor geral, diferenciais (até 5 circuitos cada) e disjuntores.
- **Material e orçamento**: disjuntores, diferenciais, fio H07V-U (fase, neutro e terra), tubo VD, aparelhagem.
  Com o quadro na planta o cabo é medido pelo percurso; sem ele é uma estimativa. Preços editáveis; exporta CSV.

| Plataforma | Onde está o casa.json |
|---|---|
| Windows (.exe) | `Z:\Claude\Casa\casa.json` (“Outro ficheiro…” para mudar) |
| Android (.apk) | `Documentos/Casa/casa.json`; “Importar…” abre outro e “Partilhar” envia-o |
| Browser | “Abrir casa.json…” (Chrome/Edge gravam por cima; os outros descarregam) |

## Desenvolvimento

Precisas do Node.js 20 ou mais recente.

```bash
npm install
npm test          # testes do casa.json (fusão, regras de convivência) e das regras elétricas
npm run build     # junta tudo em www/app.js
npm run web       # http://localhost:8080
npm run exe       # dist/Eletricidade-0.1.0-portable.exe
npm run apk       # android/app/build/outputs/apk/debug/app-debug.apk (precisa do Android SDK)
```

## Estrutura

```
src/casa.js       ler, fundir e gravar o casa.json (sem DOM, testável)
src/regras.js     circuitos, verificação de cargas, unifilar, material
src/ficheiros.js  disco no Windows, Documentos no Android, browser
src/app.js        interface
electron/         janela do .exe (main.cjs e preload.cjs: ler/gravar com .tmp/.bak)
android/          projeto Android (Capacitor)
exemplos/         exemplo-casa.json
```
