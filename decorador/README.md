# Decorador

Introduzes as medidas de uma divisão (largura, comprimento, pé-direito), o nome, a descrição, as portas e as janelas.
O Decorador projeta a mobília para essa divisão e mostra-a em 3D. No Meta Quest 3 podes vê-la em VR à escala real
ou em realidade mista, dentro da divisão verdadeira. As peças que têm de ser feitas por medida (roupeiro embutido,
cozinha, estantes, móvel de TV...) saem num ficheiro `.mobila.json` que o **Mobila** abre diretamente para gerar o corte,
a furação, as ferragens e a montagem.

Usa a mesma base do Mobila: **Three.js + WebXR**, **Capacitor** para Android e **Electron** para o `.exe` portátil.

## Como funciona

1. **Divisão**: nome, descrição, tipo (quarto de casal, quarto de solteiro, sala, escritório, cozinha, casa de banho) e medidas em metros.
   A largura é a parede Norte (fundo da vista 3D) e o comprimento é a parede Oeste (à esquerda).
2. **Portas e janelas**: em que parede estão, distância ao canto, largura e altura (e o peitoril, nas janelas).
3. **Mobília**: escolhe as peças. O motor coloca-as sem tapar portas nem janelas, deixa espaço livre à frente
   de cada peça (passagem, abrir portas e gavetas) e põe o sofá em frente à TV, as mesas de cabeceira ao lado da cama, etc.
   "Outra alternativa" mostra outra disposição válida.
4. **Por medida**: o roupeiro embutido e a cozinha são sempre feitos à medida da parede. Nas outras peças marca "por medida".
   Se uma peça de catálogo não couber, o Decorador encolhe-a e passa-a a "por medida".
5. **Enviar ao Mobila**: cria `<nome>.mobila.json`. No Mobila: **Abrir** e escolher o ficheiro.

## A casa partilhada: `casa.json`

O Decorador lê e grava o `casa.json` comum às apps da casa (planta, Mobila, Eletricidade...), seguindo as regras
de [docs/CASA-FORMATO.md](docs/CASA-FORMATO.md).

1. **Casa** abre o `casa.json`. No Windows vai direto a `Z:\Claude\Casa\casa.json` (se não existir, pergunta onde está).
   No Android usa `Documentos/Casa/casa.json`. No Chrome/Edge do PC escolhes o ficheiro.
2. Escolhes a **divisão**. As medidas, as portas e as janelas vêm da planta e ficam só para leitura.
3. Os móveis do **Mobila** e de outras apps que já estão na divisão ficam onde estão: o Decorador contorna-os,
   respeitando o espaço livre à frente deles, e não duplica o que já existe (ex.: não põe outra secretária).
   Os que estão **por colocar** aparecem na lista. Com "pôr aqui", o Decorador escolhe-lhes uma parede
   (módulos do mesmo projeto ficam lado a lado, como no Mobila). Com "mudar de sítio", reposiciona-os.
4. **Gravar na casa**:
   - volta a ler o ficheiro e junta as alterações à versão mais recente;
   - substitui só os móveis do Decorador dessa divisão (`mov-decorador-<divisão>-<peça>`);
   - nos móveis das outras apps só preenche `divisao`, `parede`, `distancia`, `pos` e `rotacao`, e recalcula
     `posPlanta` e a `pos` dos pontos elétricos que estão nesses móveis (o `circuito` fica como está);
   - não toca em divisões, eletricidade, água nem extensões das outras apps;
   - grava em `casa.json.tmp`, guarda a anterior em `casa.json.bak` e só troca se ninguém gravou entretanto
     (senão volta a juntar e tenta de novo);
   - se o ficheiro for de uma versão do formato mais nova, abre só para leitura.
5. As escolhas do Decorador (tipo de divisão, descrição, peças) ficam em `extensoes.decorador.divisoes.<divisão>`.
6. As peças que o Decorador marcou **por medida** levam `"porMedida": true`, para o Mobila as poder ir buscar.

## Formato para o Mobila

É o formato de projeto do próprio Mobila 0.10.0 (`{ name, materials, modules }`), com um bloco extra `decorador`
(divisão, aberturas, de onde veio cada módulo), que o Mobila ignora e mantém ao guardar.

| Peça no Decorador | Módulos no Mobila |
|---|---|
| Roupeiro embutido | `armario` até 1000 mm de largura (1 divisória, 1 porta por vão). Se for até ao teto, corpo de 2200 mm e **maleiro** por cima (`stackOn`) |
| Armário | `armario` até 900 mm, 2 portas |
| Cómoda | `gaveteiro`, 3 ou 4 gavetas |
| Mesa de cabeceira | `gaveteiro`, 2 gavetas |
| Secretária | `mesa` (bloco de 3 gavetas se tiver 1200 mm ou mais) |
| Estante | `estante` até 900 mm |
| Móvel de TV | `armario` até 600 mm (com 2 tomadas, RJ45 e coaxial no primeiro) |
| Cozinha | `armario` base até 800 mm, rodapé 100 mm (o tampo de 30 mm é à parte) |
| Móvel de lavatório | `armario` com portas |

Testado no próprio Mobila 0.10.0: os ficheiros de `exemplos/` abrem sem erros e geram a lista de cortes.

## Desenvolvimento

Precisas do Node.js 20 ou mais recente.

```bash
npm install
npm test          # testes do motor e da exportação para o Mobila
npm run build     # junta tudo em www/app.js
npm run web       # abre em http://localhost:8080
```

## Windows (.exe portátil)

```bash
npm run exe       # cria dist/Decorador-0.2.0-portable.exe
```

## Android (.apk)

Como no Mobila: precisas do Android Studio (com o JDK 21 que traz).

```bash
npm run build
npx cap sync android
npx cap open android      # Build > Build APK(s)
# ou na linha de comandos (Windows): npm run apk:win
```

O APK fica em `android/app/build/outputs/apk/debug/app-debug.apk`.

## Meta Quest 3

- **VR e realidade mista** usam WebXR, que funciona no **browser do Quest**. Abre no browser do Quest
  **https://pcnext86.github.io/Inicio/** e aparecem os botões **Entrar em VR** e **Realidade mista**.
  Esta versão está no ramo `gh-pages` (cópia de `www/`); para atualizar, copia `www/` para esse ramo depois do `npm run build`.
  - VR: stick esquerdo anda, stick direito roda, botão A/X alterna entre escala real e maquete.
  - Realidade mista: gatilho no canto Norte-Oeste do chão e depois gatilho num ponto da parede Norte.
    A mobília fica alinhada com a divisão verdadeira.
- O `.apk` também se instala no Quest como painel 2D. Para o modo imersivo a Meta recomenda o browser do Quest (ou empacotar a versão web como PWA), por isso o VR é pelo browser.

## Estrutura

```
src/catalogo.js   peças (medidas, folgas, regras) e tipos de divisão
src/motor.js      motor de disposição (sem DOM, testável no Node)
src/mobila.js     exportação para o Mobila
src/sala3d.js     divisão e mobília em Three.js
src/vr.js         VR e realidade mista (WebXR)
src/casa.js       casa.json: conversões e fusão segura
src/armazemCasa.js onde está o casa.json e como se grava em cada plataforma
src/app.js        interface
src/ficheiros.js  guardar e abrir (Android, Windows, browser)
electron/         janela do .exe
android/          projeto Android (Capacitor)
exemplos/         ficheiros .mobila.json de exemplo
docs/             formato do casa.json
```
