# Dashboards para Home Assistant

## `redes-radio.yaml` — Redes Rádio

Dashboard que junta **Zigbee, Thread/Matter, Z-Wave e Bluetooth LE** num sítio só:
mapas nativos onde existem, e tabelas de sinal e saúde onde não existem.

### Instalar

1. **Definições › Dashboards › + Adicionar dashboard › Novo do zero**
   Nome: `Redes Rádio`
2. Abrir o dashboard › ✏️ (editar) › menu ⋮ › **Editor de configuração em bruto**
3. Apagar tudo o que lá está e colar o conteúdo de `redes-radio.yaml`
4. **Guardar**

Não precisa de HACS nem de reiniciar. Só usa cards do core
(`markdown`, `button`, `grid`).

### O que faz

| Vista | Conteúdo |
|---|---|
| **Resumo** | Protocolos detetados, dispositivos indisponíveis, baterias fracas, atalhos para os painéis nativos |
| **Zigbee** | Link para o mapa ZHA, tabela de LQI/RSSI (ZHA) e de link quality (Zigbee2MQTT), ordenadas do pior para o melhor |
| **Thread / Matter** | Onde estão (e onde não estão) os mapas Thread, lista de dispositivos Matter |
| **Z-Wave** | Link para o mapa nativo, tabela de nós com estado alive/asleep/dead e bateria |
| **Bluetooth** | Tabela de RSSI ordenada, integrações BLE ativas |

Auto-adapta-se: o que não tiveres instalado aparece como *"não detetado"*,
não dá erro.

### Mapas reais — o que existe mesmo

| Protocolo | Mapa de topologia |
|---|---|
| Zigbee (ZHA) | ✅ Nativo — `/config/zha/visualization` |
| Zigbee2MQTT | ✅ Separador *Map* na UI do Z2M |
| Z-Wave JS | ⚠️ Nativo ("Mostrar mapa"), mas desenha vizinhos reportados, não rotas reais. Grafo a sério: add-on **Z-Wave JS UI** › *Network graph* |
| Thread | ⚠️ Parcial — add-on **OTBR** (web UI) mostra só routers; add-on **Matter Server** tem separador *Thread* |
| Matter | ❌ Sem mapa de topologia próprio |
| BLE | ❌ Não existe — BLE é estrela, não mesh. Vê-se cobertura (RSSI) e proxies |

### Sensores desativados de origem

Várias tabelas dependem de sensores que o HA cria **desativados**. Se uma tabela
vier vazia ou com poucas linhas, é quase sempre isto:

- **ZHA**: sensores *LQI* e *RSSI* por dispositivo
- **Z-Wave JS**: sensor *Node status*
- **BLE** (bthome, xiaomi_ble, etc.): sensor *Signal strength*

Ativar: página do dispositivo › **+N entidades desativadas** › ativar › aguardar
alguns minutos até reportarem.

### Extras opcionais

No fim do YAML há um bloco comentado com:
- `iframe` para embeber o mapa ZHA ou o Z2M dentro da própria vista
- cards HACS que valem a pena (`Zigbee Map`, `zigbee2mqtt-networkmap`, `auto-entities`)

Ficaram comentados de propósito: iframes e cards de terceiros são a parte que
mais vezes parte com atualizações do HA.
