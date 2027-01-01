# Simulador da Casa

Casa em 3D para experimentar antes de mexer na casa verdadeira: luzes, interruptores, aquecimento, humidade, consumo, Wi-Fi, som e regras.
**Nunca manda ordens para a casa.** O único pedido que faz é um `GET` à Casa 3D, e só quando se carrega em «Copiar o estado real da casa».

Traz uma casa inventada (`src/exemplo.js`). A planta verdadeira é privada e fica num ficheiro do próprio computador, nunca aqui.

## Usar
- `simulador-casa.json` (a casa) na pasta do utilizador ou ao lado do `.exe`. Sem ele abre a casa de exemplo.
- `casa3d-token.json`, o mesmo da Planta, para copiar o estado real.

## Construir
```
npm install
node --test testes/*.mjs
node constroi.mjs - exe/simulador.html          # página única, sem dados da casa
cd exe && go test . && GOOS=windows GOARCH=amd64 go build -buildvcs=false -trimpath -ldflags "-s -w -H windowsgui" -o Simulador-da-Casa-1.3-Windows.exe .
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
