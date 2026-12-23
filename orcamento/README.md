# Orçamento e obras

Junta o material de todas as apps da casa (Planta, Mobila, Decorador, Eletricidade e Canalização) a partir do
ficheiro comum `Z:\Claude\Casa\casa.json` (formato em `CASA-FORMATO.md`, versão 1). Mostra as quantidades,
os preços por loja (escritos por ti; a app nunca inventa preços), os totais por divisão e por obra e as tarefas
pela ordem certa, com estado e datas. Exporta a lista de compras (CSV e PDF) e um PDF completo.

Usa a mesma base do Decorador e da Mobila: **Capacitor** para Android e **Electron** para Windows.

## O que entra no orçamento

| Obra (pela ordem) | De onde vem | Quantidade |
|---|---|---|
| 1. Canalização | `agua.pontos` (app de canalização) | pontos por divisão, tipo e diâmetro |
| 2. Eletricidade | `eletrico.pontos` (todas as apps), `quadros`, `circuitos` | pontos por divisão e tipo; fita LED em metros; disjuntores por amperagem; cabo por secção (metros por preencher) |
| 3. Paredes e teto | `divisoes` (Planta) | m² de paredes (perímetro × pé-direito − portas e janelas) e de teto |
| 4. Pavimento | `divisoes` | m² de pavimento e metros de rodapé (sem as portas) |
| 5. Portas e janelas | aberturas das paredes | uma por abertura (a mesma porta em duas divisões conta uma vez) |
| 6. Móveis | `moveis` (Mobila, Decorador…) e materiais dos projetos da Mobila | um por móvel; chapas por preencher (o número vem do corte da Mobila) |
| 7. Decoração | itens acrescentados à mão | |

Qualquer quantidade pode ser corrigida; um item pode ser excluído ou marcado como comprado. Também se acrescentam
itens e tarefas à mão.

**Preços:** acrescenta as lojas e escreve o preço unitário em cada uma. Conta o preço da loja escolhida ou, se não
escolheres, o mais barato que escreveste. Itens sem preço aparecem como "sem preço" e não entram nos totais.

**Tarefas:** uma por divisão e por obra com material. Uma tarefa avisa enquanto as das fases anteriores (na mesma
divisão ou gerais) não estiverem feitas, e há aviso de datas fora de ordem.

## Convivência no casa.json

- Só escreve em `extensoes.orcamento` (lojas, preços, escolhas, ajustes, itens e tarefas próprias, estados e datas).
  Tudo o resto é gravado tal como está no disco, incluindo campos que a app não conhece.
- Antes de gravar volta sempre a ler o disco e junta as suas alterações à versão mais recente.
- Grava em `casa.json.tmp`, guarda a anterior em `casa.json.bak` e muda o nome do `.tmp`.
- `revisao` += 1, `atualizado` e `atualizadoPor` = `"Orçamento e obras 0.1.0"`.
- Se `versao` for maior do que 1, abre só para leitura.
- No Windows grava sozinha 1,5 s depois de cada alteração e, a cada 4 s, vê se outra app gravou e volta a ler.
- No Android (e no browser) abre uma cópia do `casa.json`; ao gravar cria um `casa.json` já fundido em
  `Documentos/Orcamento` e abre o menu Partilhar, para o copiares de volta para `Z:\Claude\Casa`.

## Desenvolvimento

```bash
npm install
npm test          # testes do núcleo com o exemplo-casa.json
npm run build     # junta tudo em www/app.js
npm run web       # abre em http://localhost:8080
npm run exe       # dist/Orcamento-e-obras-<versão>-win-x64.zip (o .exe e os ficheiros dele num só .zip)
npm run apk       # android/app/build/outputs/apk/debug/app-debug.apk (precisa do Android SDK)
```

No .exe o caminho do `casa.json` é `Z:\Claude\Casa\casa.json` por omissão; "Outro ficheiro…" muda-o e fica lembrado.

## Estrutura

```
src/nucleo.js     material, preços, totais, tarefas e fusão para gravar (sem DOM, testável no Node)
src/pdf.js        PDF completo e da lista de compras (jsPDF)
src/ficheiros.js  abrir e guardar (Windows, Android, browser)
src/app.js        interface
electron/         janela do .exe e acesso ao disco
android/          projeto Android (Capacitor)
```
