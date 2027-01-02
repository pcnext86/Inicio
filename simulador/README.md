# Simulador da Casa

Casa em 3D para experimentar antes de mexer na casa verdadeira: luzes, interruptores, aquecimento, humidade, consumo, Wi-Fi, som e regras.
**De origem não manda ordens para a casa.** Só o faz com «Luzes reais» ligado: a luzes, e, depois de perguntar, ao botão de reiniciar de Alexas, aparelhos de rede e do próprio Home Assistant. Fora disso, o único pedido que faz é um `GET` à Casa 3D, e só quando se carrega em «Copiar o estado real da casa».

Traz uma casa inventada (`src/exemplo.js`). A planta verdadeira é privada e fica num ficheiro do próprio computador, nunca aqui.

## Decorar e eletricidade
- **Decorar** (dentro de uma divisão): ideias prontas por tipo de divisão, materiais (ripado, molduras, pedra, papel de parede, azulejo, soalho…), móveis, tomadas e interruptores novos (também duplas), antes/depois, voltar atrás e lista com áreas. `src/decorar.js`, `src/mobilia.js`.
- **Quadro**: disjuntores, a que pertence cada tomada e luz, carga em cada um e a corrente a correr. As tomadas vão a direito pelo chão do piso e as luzes em leque pelo teto, do quadro para o ponto mais próximo e daí para o seguinte. «Ver as ligações uma a uma» mostra-as por ordem. O caminho é suposto e só ilustrativo. `src/quadro.js`.
- **Luzes reais** (`src/ha.js`): desligado de origem. A pessoa entra no seu Home Assistant e passa a ligar e desligar as lâmpadas e fitas que têm `entidade`, uma de cada vez. Tocar numa Alexa ou num aparelho de rede abre uma janela com informações e «Reiniciar» (`button.press` no botão que o modelo indica em `acoes`), sempre com pergunta. Mais nada pode ser comandado. Mostra só o estado que o Home Assistant confirma; a autorização fica no aparelho. Não há chaves no código.
- **Casa toda**: os pisos todos no sítio, que se afastam, juntam ou escondem. Em aparelhos lentos a qualidade da imagem baixa só enquanto se mexe, parado desenha menos vezes, e a luz calculada fica guardada no aparelho (`src/gaveta.js`).
- **Renderizar na torre** (`src/torre.js`, `exe/torre.go`): botão desligado de origem. O `.exe -rede` abre um browser escondido que faz a imagem, rápida enquanto se mexe e realista parado, e manda-a em JPEG pela mesma porta. Os outros aparelhos só a mostram; se a torre falhar, voltam a desenhar eles. Até 8 aparelhos; fecha ao fim de 3 minutos sem uso.
- «Por dentro» anda-se a pé: comando no ecrã, ou WASD e setas.

## Usar
- `simulador-casa.json` (a casa) na pasta do utilizador ou ao lado do `.exe`. Sem ele abre a casa de exemplo.
- `casa3d-token.json`, o mesmo da Planta, para copiar o estado real.

## Construir
```
npm install
node --test testes/*.mjs
node constroi.mjs - exe/simulador.html          # página única, sem dados da casa
cd exe && go test . && GOOS=windows GOARCH=amd64 go build -buildvcs=false -trimpath -ldflags "-s -w -H windowsgui" -o Simulador-da-Casa-1.14-Windows.exe .
```
Android (depois do `exe/simulador.html` feito): `node android/construir.mjs <build-tools> <android.jar> <bin do JDK> <pasta da chave>`.
A app abre o `simulador-casa.json` uma vez e fica com ele; a chave da Casa 3D escreve-se na app e fica só no telemóvel.

`node constroi.mjs casa.json saida.html` faz uma página com a casa lá dentro (para o telemóvel): é privada, não a publicar.

Para a app abrir logo com a casa, `node junta.mjs casa.json exe/simulador.html` antes de construir o `.exe` e o APK (recusa ficheiros com chaves). Essas apps trazem a planta: são privadas.

`Simulador-da-Casa.exe -rede` mostra a página aos browsers da rede de casa, na porta 47317, sem o estado real.

## O que é conta e o que é aproximação
- Luz: lux por lúmen em cada ponto, com sombras; a luz refletida é a média da divisão. A «Fotografia realista» segue os raios um a um.
- Temperatura e humidade: um nó de ar e um de paredes por divisão, com paredes, lajes, portas, sol, pessoas e aparelhos. `perdas` e `renova` afinam cada divisão com leituras reais.
- Wi-Fi e som: distância e paredes. Não conta reflexos nem interferências.

Usa three.js, three-mesh-bvh e three-gpu-pathtracer (licença MIT).
