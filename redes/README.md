# Redes

App para **Windows (.exe)** e **Android (.apk)** que mostra os dispositivos
Zigbee, Thread/Matter, Z-Wave e Bluetooth do teu Home Assistant, com a
**qualidade de sinal** e o **estado de energia** de cada um.

Entras com a tua conta do Home Assistant e a app preenche-se sozinha.

## O que mostra

| Vista | Conteúdo |
|---|---|
| **Resumo** | Contagem por protocolo, o que tem bateria, o que está sem resposta, e os dispositivos a precisar de atenção |
| **Energia** | Todos os dispositivos a pilhas, do mais crítico para o menos: nível %, a carregar, tensão da pilha, aviso de bateria fraca |
| **Zigbee** | ZHA e Zigbee2MQTT, com LQI |
| **Matter** | Dispositivos Matter |
| **Z-Wave** | Nós Z-Wave |
| **Bluetooth** | Dispositivos BLE com RSSI |

Os valores atualizam-se sozinhos: a app fica ligada ao Home Assistant por
WebSocket e recebe as alterações à medida que acontecem.

### Como é lido o estado de energia

A app olha para as entidades de cada dispositivo:

- `sensor` com *device class* **battery** → nível em %
- `binary_sensor` **battery** → aviso de bateria fraca
- `binary_sensor` **battery_charging** → está a carregar
- `sensor` **voltage** com valor até 10 V → tensão da pilha
  (uma tomada a medir 230 V **não** conta como pilha)

Se não houver nenhum destes indícios, o dispositivo é dado como **ligado à
corrente**. Um dispositivo a pilhas que esteja *sem resposta* continua a
aparecer como "a pilhas", porque é justamente sobre esse que interessa saber.

Limiares: ≤10% crítico · ≤25% fraco · ≤50% médio · >50% bom.

## Entrar na conta

Carregas em **Entrar na conta do Home Assistant**, a página de login do teu
Home Assistant abre, escreves lá a palavra-passe (nunca na app) e voltas já
ligado. É OAuth2 com PKCE, o mesmo mecanismo da app oficial.

- **Windows**: a app abre uma janela de login e recebe a resposta num
  servidor temporário em `127.0.0.1:8599`, que só existe durante o login.
- **Android**: a app sai para a página de login e volta a si própria.

A app nunca vê a tua palavra-passe. Fica só com um token, guardado neste
dispositivo (no Windows em `%APPDATA%/Redes/credenciais.json`).

### Em alternativa: token

Há sempre a opção **"Prefiro usar um token"**: crias um token de acesso de
longa duração no teu perfil do Home Assistant (fundo da página *Segurança*)
e colas na app. Usa isto se:

- o teu Home Assistant está num domínio que não seja da rede local,
  `.local`, DuckDNS ou Nabu Casa (no Android a app avisa-te quando é o caso);
- preferes um acesso que não expira.

## Compilar

```bash
npm install
npm test          # testes do modelo e da ligação
npm run build     # junta tudo em www/app.js

npm run exe       # Windows  -> dist/Redes-<versão>-portable.exe
npm run apk       # Android  -> android/app/build/outputs/apk/debug/app-debug.apk
```

Para o `.apk` é preciso o Android SDK (plataforma 35, build-tools 35) e o
`ANDROID_HOME` definido.

### Experimentar sem mexer no Home Assistant real

Há um Home Assistant de mentira para desenvolver e testar:

```bash
npm run mock      # http://127.0.0.1:8123, com uma casa de exemplo
npm run web       # a app em http://127.0.0.1:8080
node tests/e2e.mjs  # teste de ponta a ponta: login, WebSocket, ecrãs
```

Token do servidor de teste: `token-de-longa-duracao-de-teste`

## Notas técnicas

- Os pedidos de token saem **por fora** da WebView (processo do Electron no
  Windows, CapacitorHttp no Android). O Home Assistant não manda cabeçalhos
  de CORS, por isso um pedido feito dentro da página seria bloqueado.
- O `client_id` e o `redirect_uri` partilham sempre host e porta. É essa
  igualdade que faz o Home Assistant aceitar o login sem ir buscar um
  ficheiro de verificação a um site externo — que é o que permite a esta app
  funcionar sem depender de nada na internet.
- No Android, a lista de endereços para onde a app pode navegar está em
  `capacitor.config.json` (`allowNavigation`) e é repetida em
  `src/plataforma.js` para a app poder avisar antes de tentar. **Se mexeres
  numa, mexe na outra.**
- A app só lê. Não liga nem desliga nada no Home Assistant.
