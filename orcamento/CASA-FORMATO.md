# Formato comum da casa: `casa.json` (versão 1)

Este é o ficheiro próprio que as apps da casa usam para partilhar a mesma casa: a app de planta, a Mobila, o Decorador, a Eletricidade e as que vierem depois.
Cada app lê o ficheiro, altera **só o que é seu** e volta a gravá-lo sem perder o que as outras apps escreveram.

- **Sítio partilhado:** `Z:\Claude\Casa\casa.json`. A thread do My Cloud copia-o daí.
- **Codificação:** UTF-8, JSON com indentação de 2 espaços, para ficar legível e dar para comparar versões.
- **Unidades:** **milímetros** em medidas e posições (exceto `posPlanta`, que vem em metros), **graus** em ângulos, **W** em potência e **V** em tensão.
- **Exemplo completo:** [`exemplo-casa.json`](exemplo-casa.json).

### Ponto de partida: Casa 3D (só para preencher)

- O `casa.json` **não depende** da Casa 3D do painel.
- As divisões da Casa 3D (`GET http://192.168.1.104:6082/api/casa3d`, campo `planta`) servem apenas para preencher o ficheiro de início.
- É uma importação **só de leitura**. Nenhuma app escreve na Casa 3D.
- A importação mantém os mesmos ids e as mesmas medidas (metros → mm). As coordenadas são as mesmas: x para a direita, y para baixo.
- Divisões que já existam no `casa.json` não são substituídas.
- A partir daí, quem edita as divisões é a **app de planta**.

## 1. Regras de convivência (todas as apps têm de as cumprir)

1. **Ids estáveis.** Cada objeto tem `id` em texto. Um id nunca muda e nunca é reutilizado para outra coisa.
2. **Dono.** Cada objeto tem `origem.app`. Uma app só pode **apagar ou substituir** objetos cujo `origem.app` seja ela própria. Nos objetos das outras apps só pode preencher os campos marcados como **partilhados** neste documento. Por exemplo, a Eletricidade atribui o `circuito` aos pontos da Mobila.
3. **Preservar o desconhecido.** Campos que uma app não conhece são gravados de volta tal como estavam. Isto inclui `extensoes.<outra app>`.
4. **Versão.** `versao` é a versão do formato (inteiro). Uma app que conhece até à versão N:
   - lê ficheiros com `versao` ≤ N;
   - se `versao` > N, abre **só para leitura**, avisa e nunca grava por cima.

   Campos novos opcionais não sobem a versão. A versão só sobe quando muda o significado de um campo que já existe.
5. **Ao gravar:**
   - `revisao` += 1;
   - `atualizado` = data/hora ISO 8601;
   - `atualizadoPor` = "App versão", por exemplo `"Mobila 0.11.0"`.
6. **Antes de gravar, voltar a ler o disco.** Se outra app gravou entretanto, a app junta as suas alterações à versão mais recente e só depois grava. Nunca grava às cegas.
   - Recomendado: gravar primeiro em `casa.json.tmp`, guardar a versão anterior como `casa.json.bak` e depois mudar o nome do `.tmp`.
7. **Campos calculados** (`pos` dos pontos de móveis, `posPlanta`) podem ser recalculados por qualquer app.

### 1.1 Ids

| Objeto | Forma | Exemplo |
|---|---|---|
| divisão | livre, sem `/` (os da Casa 3D mantêm-se) | `escritorio`, `cozinha` |
| parede | `<divisão>/p<n>` | `escritorio/p1` |
| abertura | `<parede>/<id>` | `cozinha/p4/pt_cozinha` |
| móvel | `mov-<app>-…` | `mov-mobila-k3f9a-M1` |
| ponto elétrico | `pt-<app ou móvel>-…` | `pt-mov-mobila-k3f9a-M1-1`, `pt-eletricidade-int1` |
| ponto de água | `ag-<app>-…` | `ag-canalizacao-lava1` |
| circuito | `cir-<app>-…` | `cir-eletricidade-tomadas-escritorio` |
| equipamento de clima | `clm-climatizacao-…` | `clm-climatizacao-sala-ac1-int` |
| tubagem de clima | `tb-climatizacao-…` | `tb-climatizacao-sala-ac1-frig` |
| quadro | `qd-<app>-…` | `qd-eletricidade-geral` |

## 2. Coordenadas

- **Planta geral:** `x` para a direita, `y` para baixo (como no ecrã e na Casa 3D), `z` = altura acima do chão acabado.
- Os pisos ficam lado a lado no desenho e distinguem-se pelo campo `piso`.
- **Divisão:** coordenadas locais em mm, com origem no seu canto superior esquerdo. `canto` diz onde fica esse canto na planta geral (em mm).
- `contorno` é o polígono da face interior das paredes, em **sentido horário no ecrã** (x para a direita, y para baixo). Assim, o interior fica à **direita** de quem percorre cada parede.
- **Divisões retangulares:**
  - `p1` = cima (→);
  - `p2` = direita (↓);
  - `p3` = baixo (←);
  - `p4` = esquerda (↑).
- A parede `p<n>` vai do vértice `n` ao vértice `n+1`. A última fecha no primeiro.
- **Ao longo de uma parede:** `x`/`distancia` = mm desde o vértice inicial da parede.

### 2.1 Móveis

**Sistema local do móvel:**
- `x` = largura, da esquerda para a direita, visto de frente;
- `y` = profundidade, 0 nas costas e a crescer para a frente;
- `z` = altura.

**Posição e rotação:**
- `pos` (mm, coordenadas da divisão) é o canto **traseiro-esquerdo-inferior** do móvel.
- `rotacao` (graus) é o ângulo da direção `x` do móvel, medido a partir do `x` da divisão e a rodar para o `y`.

Para converter um ponto local (lx, ly, lz) para a divisão:
```
X = pos.x + lx·cos(r) − ly·sin(r)
Y = pos.y + lx·sin(r) + ly·cos(r)
Z = pos.z + lz
```

Um móvel encostado à parede `p` (de A para B), a `distancia` d do início da parede:
- `pos = A + u·d`, onde u é o vetor unitário de A para B;
- `rotacao = atan2(u.y, u.x)`;
- a frente fica virada para o interior.

`posPlanta = {x, y, z, piso}` é a mesma posição em **metros** na planta geral (`canto + pos`). É útil para desenhar a casa inteira.

## 3. Estrutura

```jsonc
{
  "formato": "casa",          // fixo
  "versao": 1,
  "id": "casa-…",
  "nome": "Casa",
  "revisao": 12,
  "atualizado": "2026-12-13T15:20:00.000Z",
  "atualizadoPor": "Mobila 0.11.0",
  "unidades": { "comprimento": "mm", "angulo": "graus" },
  "divisoes": [ … ],          // §3.1  dona: app de planta
  "moveis": [ … ],            // §3.2  dono: quem criou cada móvel
  "eletrico": { "quadros": [ … ], "circuitos": [ … ], "pontos": [ … ] },   // §3.3
  "agua": { "pontos": [ … ] },                                              // §3.4
  "clima": { … },             // §3.8  dona: app Climatização
  "decoracao": { "divisoes": { … }, "itens": [ … ] },   // §3.9  dono: Decorador
  "extensoes": { "mobila": { … }, "decorador": { … } },  // dados próprios de cada app; as outras só preservam
  "ligacoes": { "versao": 1, "apps": { … }, "pedidos": [ … ] },   // §6  comunicação entre apps
  "material": { "<app>": { "itens": [ … ] } }               // §6.3  material de cada app, para o Orçamento
}
```

### 3.1 Divisão

| Campo | Tipo | Obrig. | Descrição |
|---|---|---|---|
| `id` | texto | sim | o mesmo da Casa 3D quando vem de lá |
| `nome` | texto | sim | |
| `piso` | texto | não | ex. `"Rés-do-chão"`, `"1.º andar"` |
| `exterior` | bool | não | varanda, quintal… |
| `peDireito` | mm | não | altura do teto (por omissão 2600) |
| `canto` | `{x,y}` mm | sim | canto superior esquerdo na planta geral |
| `contorno` | `[[x,y],…]` mm | sim | face interior, sentido horário no ecrã |
| `paredes[]` | lista | sim | uma por lado do contorno, pela mesma ordem |
| `paredes[].id` | texto | sim | `<divisão>/p<n>` |
| `paredes[].espessura` | mm | não | |
| `paredes[].tipo` | texto | não | `exterior` \| `interior` |
| `paredes[].aberturas[]` | lista | não | `{id, tipo: "porta"\|"janela"\|"vao", x, largura, altura, peitoril}`, com `x` desde o vértice inicial da parede |
| `origem` | objeto | sim | `{app: "planta"}`; se veio da Casa 3D: `{app: "planta", importadoDe: "casa3d", idOriginal}` |

### 3.2 Móvel

| Campo | Tipo | Obrig. | Descrição |
|---|---|---|---|
| `id` | texto | sim | `mov-<app>-…` |
| `nome` | texto | sim | |
| `tipo` | texto | sim | `armario`, `roupeiro`, `gaveteiro`, `mesa`, `estante`, `cama`, `sofa`, `eletrodomestico`, `outro` |
| `dim` | `{l, p, a}` mm | sim | largura, profundidade, altura |
| `divisao` | id \| null | **partilhado** | `null` = por colocar |
| `parede` | id \| null | **partilhado** | parede onde encosta |
| `distancia` | mm \| null | **partilhado** | desde o vértice inicial da parede até à lateral esquerda do móvel |
| `pos` | `{x,y,z}` \| null | **partilhado** | §2.1 |
| `rotacao` | graus | **partilhado** | |
| `posPlanta` | `{x,y,z,piso}` m | calculado | |
| `sobre` | id \| null | não | móvel por baixo (ex.: estante sobre a secretária); herda a posição dele |
| `cor`, `acabamento` | texto | não | para desenhar |
| `origem` | objeto | sim | `{app, projeto?, ficheiro?, modulo?}` |

A app dona do móvel, ao voltar a gravar, **mantém** os campos partilhados que outra app tenha preenchido. A exceção é quando o próprio utilizador os mudou nessa app.

### 3.3 Eletricidade

#### Ponto (`eletrico.pontos[]`)

| Campo | Tipo | Obrig. | Descrição |
|---|---|---|---|
| `id` | texto | sim | |
| `tipo` | texto | sim | `tomada`, `tomada_tampa`, `torre_tomadas`, `bloco_tomadas`, `interruptor`, `luz_teto`, `luz_parede`, `spot`, `fita_led`, `fonte_24v`, `rede`, `coaxial`, `passa_cabos`, `clima` (equipamento de climatização, §3.8.4), `outro`. Uma app que não conheça um tipo trata-o como `outro` |
| `quantidade` | inteiro | não | módulos no mesmo ponto (por omissão 1) |
| `modulos` | `{tomada, rede, coaxial}` | não | para torres e blocos |
| `divisao` | id \| null | sim | igual à do móvel quando `movel` está preenchido |
| `parede` | id \| null | não | para pontos de parede |
| `movel` | id \| null | não | se o ponto está num móvel |
| `local` | `{x,y,z}` mm | se `movel` | no sistema local do móvel (§2.1) |
| `pos` | `{x,y,z}` mm \| null | sim* | na divisão. *Nos pontos de móveis é calculado a partir do móvel |
| `posPlanta` | `{x,y,z,piso}` m | calculado | |
| `tensao` | V | sim | 230, 24, ou 0 para rede/coaxial/passa-cabos |
| `potencia` | W | não | |
| `comprimento` | mm | não | fita LED |
| `alimentadoPor` | id | não | ex.: fita LED → `fonte_24v` do mesmo móvel |
| `circuito` | id \| null | **partilhado** | atribuído pela Eletricidade |
| `sugestaoCircuito` | texto | não | `tomadas`, `iluminacao`, `rede`, `tv`, `clima` |
| `modo` | texto | não | `vista`, `tampa`, `escamoteavel`, `sob_tampo`, `painel_fundo`, `encastrado`, `parede` |
| `entidadeHA` | texto | não | entidade do Home Assistant ligada a este ponto (ex. `switch.escritorio`) |
| `nota` | texto | não | |
| `origem` | objeto | sim | |

#### Circuito (`eletrico.circuitos[]`)

`{id, nome, tipo, quadro, disjuntor, seccao, diferencial, origem}`
- `tipo`: `"tomadas"` \| `"iluminacao"` \| `"cozinha"` \| `"maquinas"` \| `"rede"` \| `"tv"` \| `"outro"`
- `disjuntor` em A, `seccao` em mm², `diferencial` por exemplo `"30mA"`

#### Quadro (`eletrico.quadros[]`)

`{id, nome, divisao, parede, pos, origem}`

### 3.4 Água (`agua.pontos[]`)

Reservado para uma app de canalização:

`{id, tipo, divisao, parede?, movel?, local?, pos, diametro, origem}`
- `tipo`: `"agua_fria"` \| `"agua_quente"` \| `"esgoto"` \| `"gas"`
- `diametro` em mm

Campos opcionais que a app **Canalização** (dona destes pontos, `origem.app = "canalizacao"`) também grava:
- `nome`, `aparelho` (ex.: `lavatorio`, `sanita`, `lava_loica`, `maq_roupa`), `local` (sistema do móvel, se `movel`), `posPlanta`;
- `funcao` para pontos que não são de aparelhos: `"entrada"` (contador), `"aquecedor"` (+ `aquecedor`: `esquentador`, `caldeira`, `termoacumulador`, `bomba_calor`, `solar`), `"tubo_queda"`, `"caixa_visita"`;
- ids: `ag-canalizacao-<aparelho>-af|aq|esgoto`, `ag-canalizacao-entrada`, `ag-canalizacao-aquecedor`, `ag-canalizacao-caixa-visita`, `ag-canalizacao-tq-<id>`;
- o projeto completo fica em `extensoes.canalizacao.projeto`.

As outras apps só preservam estes pontos (a Mobila pode usá-los para furar as costas dos móveis).

### 3.5 Terreno (`terreno`, dono: app de planta)

Secção opcional, ao nível de `divisoes`. Guarda os edifícios à volta, o norte e a localização da casa.
**A localização é privada:** só existe no `casa.json` do Sergio. Nunca vai para código, exemplos ou capturas.

| Campo | Tipo | Descrição |
|---|---|---|
| `origem` | objeto | `{app: "planta"}` |
| `geo` | `{lat, lon}` \| null | ponto de ancoragem (WGS84) |
| `ancora` | `{x, y}` mm | ponto da planta que fica em `geo` (coordenadas 3D: planta + desvio do piso) |
| `norte` | graus | para onde aponta o norte na planta, a partir do "cima" do ecrã, no sentido dos ponteiros |
| `edificios[]` | lista | `{id, nome, contorno [[x,y]] mm, ll? [[lon,lat]], altura mm, base mm, pisos?, telhado?, fonte: "mapa"\|"osm"\|"manual", casa?: bool}`; `contorno` é recalculado a partir de `ll` quando há `ll` |
| `lote` | `[[x,y]]` mm \| null | contorno do terreno (reservado) |

Conversão usada: `e = Δlon·cos(lat)·111320`, `n = Δlat·110540` (metros); depois roda pelo `norte` e soma a `ancora`.

### 3.6 Dados próprios da planta (`extensoes.planta`)

- `pisos`: `{ "<piso>": {nome, ordem, cota (mm), desvio {x,y} (mm), peDireito?, oculto?} }`. Na planta geral os pisos ficam lado a lado; `desvio` desloca o piso só para os empilhar em 3D, e `cota` é a altura do chão.
- `apagados`: ids de divisões, paredes e aberturas apagados (para nunca serem reutilizados).

### 3.7 Ids das paredes depois de editar a forma

Quando a planta divide ou junta paredes, as paredes que já existiam **mantêm o id**. A parede nova recebe o número livre seguinte (ex.: `sala/p5` entre `sala/p2` e `sala/p3`).
A ordem na lista `paredes[]` continua a ser a do contorno. Por isso as apps devem usar o `id` guardado em `paredes[i].id` e nunca reconstruí-lo a partir da posição `i`.

### 3.8 Climatização (`clima`, dona: app Climatização)

Secção opcional, ao nível de `divisoes`, com `origem.app = "climatizacao"`. As outras apps só leem e preservam.

| Campo | Tipo | Descrição |
|---|---|---|
| `versao` | inteiro | versão desta secção (1). Uma app que só conheça até N abre só para leitura se for maior |
| `origem` | objeto | `{app: "climatizacao"}` |
| `atualizado`, `atualizadoPor` | texto | como no topo do ficheiro |
| `parametros` | objeto | `tExtInverno`, `tExtVerao` (°C), `norte` (graus, como em `terreno.norte`; se existir `terreno.norte`, esse prevalece), `margem` (%), `isolamento` (`sem`/`fraco`/`medio`/`bom`), `janelas` (`simples`/`duplo`/`duplo_ct`/`pvc`), `sombra` (`nenhum`/`interior`/`exterior`), `renovacoes` (h⁻¹), `sistema`, `fonteAgua` (`bomba_calor`/`caldeira`), `tempAgua` (`baixa`/`alta`), `pisoRadianteWm2`, `coletorDivisao` ({piso: id}), `geradorDivisao`, `vmcDivisao` |
| `divisoes[]` | lista | uma por divisão (§3.8.1) |
| `equipamentos[]` | lista | §3.8.2 |
| `tubagens[]` | lista | §3.8.3 |
| `totais` | objeto | `aquecimento`, `arrefecimento`, `potenciaEletrica` (W) |

Os preços do orçamento ficam em `extensoes.climatizacao` (`precos` por código de material, `iva`).

#### 3.8.1 `clima.divisoes[]`

`{divisao, uso, climatizar, sistema, ventilacao, desumidificar, ocupantes, ganhos (W/m²), tInverno, tVerao (null = não arrefece), renovacoes, isolamento, janelas, sombra (null = como nos parâmetros), teto (habitado|desvao|cobertura), chao (habitado|terreno|exterior), paredesExteriores ([ids de parede] ou null = deduzido), sensores {temperatura, humidade} (entidades do Home Assistant), bombaCondensados, carga {area m², volume m³, aquecimento W, arrefecimento W, metodo, calculado}}`

- `sistema`: `nenhum`, `split`, `radiador_agua`, `radiador_eletrico`, `piso_radiante`, `split_piso`, `split_radiador`, ou `null` (= `parametros.sistema`).
- `ventilacao`: `nenhuma`, `extrator`, `vmc`.
- Sensores: se a divisão tiver o campo opcional `entidadesHA = {temperatura, humidade}` (proposto para a Planta), a Climatização usa-o; as escolhas feitas na Climatização em `sensores` têm prioridade.

#### 3.8.2 `clima.equipamentos[]`

| Campo | Descrição |
|---|---|
| `id` | `clm-climatizacao-…` (estável) |
| `tipo` | `split_interior`, `split_exterior`, `radiador`, `radiador_eletrico`, `toalheiro`, `piso_radiante`, `coletor`, `bomba_calor`, `vmc`, `boca_vmc`, `extrator`, `desumidificador` |
| `nome` | texto |
| `divisao`, `parede`, `distancia`, `pos {x,y,z}` mm, `rotacao`, `posPlanta` | como nos móveis (§2.1), mas `pos` é o **centro** do equipamento; as unidades exteriores têm `pos` fora do contorno da divisão a que pertencem |
| `dim {l,p,a}` | mm |
| `potenciaTermica {arrefecimento, aquecimento}` | W |
| `potenciaEletrica` | W (máxima) |
| `liga` | ids ligados (ex.: unidade exterior → interior) |
| `movido` | `true` se o utilizador escolheu a posição à mão |
| específicos | `modelo {kw, btu, liquido, gas}`, `elementos`, `circuitos`, `tuboPiso`, `areaUtil`, `saidas`, `caudal`, `litrosDia` |

#### 3.8.3 `clima.tubagens[]`

`{id: "tb-climatizacao-…", tipo, de, para, diametro, comprimento (m), percurso ([[x,y],…] mm na planta geral, ou null), piso, nota}`

- `tipo`: `frigorifica`, `condensados`, `cabo_interligacao`, `agua_ida`, `agua_retorno`, `piso_radiante`, `conduta`.
- Os **condensados** precisam de escoamento: a Canalização pode ler estes troços (`para` diz se vão para tubo de queda/exterior ou para bomba de condensados).

#### 3.8.4 Pontos elétricos da Climatização (`eletrico.pontos[]`)

- `tipo: "clima"`, `sugestaoCircuito: "clima"`, `origem: {app: "climatizacao", equipamento}`, id `pt-climatizacao-…`.
- Campos extra: `equipamento` (tipo do equipamento), `equipamentoId`, `potencia` (W, máxima), `correnteMax` (A), `dedicado` (true = circuito próprio recomendado).
- O desumidificador sai como `tipo: "tomada"`, `sugestaoCircuito: "tomadas"`.
- A Eletricidade atribui `circuito`; a Climatização mantém-no quando volta a gravar. A ligação a 230 V é feita por um eletricista certificado.

### 3.9 Decoração (`decoracao`, dono: Decorador)

Secção opcional (não muda a `versao`). As outras apps só a preservam. Especificação completa em [`DECORACAO.md`](DECORACAO.md).

- `decoracao.divisoes.<id da divisão>`: `{estilo, paleta[], paredeBase, paredes{<id parede>: acabamento}, chao, teto, rodape{altura, cor}, origem}`. Cada acabamento é `{tipo, cor}`, por exemplo `{"tipo": "tinta", "cor": "#f3eee4"}`.
- `decoracao.itens[]`: artigos que não são móveis (cortinas, estores, tapetes, candeeiros, quadros, espelhos, plantas), com `id` `dec-decorador-…`, `tipo`, `divisao`, `parede`/`distancia` ou `pos`/`rotacao` (como os móveis, §2.1), `dim`, `cor` e `origem`.
- Candeeiros com `ligacao: "ponto_luz"` (pendentes e apliques) dizem à Eletricidade onde falta um ponto de luz e a `potencia` prevista.
- Os móveis soltos do Decorador (sofás, mesas, camas…) ficam em `moveis[]` com `origem.app = "decorador"` e um campo extra `modelo`.

### 3.10 Solar (`extensoes.solar` e `solar.json`, dona: app Solar)

A app Solar grava o projeto fotovoltaico num ficheiro próprio, `solar.json`, na mesma pasta do `casa.json` (especificação em `docs/SOLAR-FORMATO.md` do código da Solar). No `casa.json` só escreve:
- `extensoes.solar` = `{ficheiro: "solar.json", revisao, atualizado, resumo, prumadas, cabos}`, com a descida dos cabos e os percursos DC/AC em metros (`percurso3d`, planta com os pisos empilhados pelo `desvio`/`cota` de `extensoes.planta.pisos`);
- pontos em `eletrico.pontos` com `origem.app = "solar"`: `pt-solar-inversor` e, se houver, `pt-solar-bateria` (`tipo: "outro"`, `tensao`, `potencia`, `divisao`, `pos`, `posPlanta`). A Eletricidade atribui-lhes o `circuito` e a Solar mantém-no.

A Solar lê `divisoes`, `extensoes.planta.pisos`, `terreno` (norte, `geo`, edifícios à volta para as sombras) e, para verificar conflitos, `agua.pontos` e os outros pontos elétricos.

## 4. O que cada app faz

| App | É dona de | Lê / completa |
|---|---|---|
| **Planta** | `divisoes` (paredes, aberturas, pé-direito), `terreno` e `extensoes.planta`; pode importar da Casa 3D uma vez | recalcula `pos`/`posPlanta` dos móveis encostados a paredes quando a parede muda |
| **Mobila** | os seus `moveis` (um por módulo, com `origem.projeto`), os pontos elétricos desses móveis e `extensoes.mobila.projetos` (projeto completo, para reabrir) | põe cada móvel numa parede; pode importar as divisões da Casa 3D se o ficheiro ainda não as tiver |
| **Decorador** | `decoracao` (acabamentos por divisão e artigos), os seus móveis soltos (com `modelo`) e `extensoes.decorador` | coloca móveis de outras apps (campos partilhados) |
| **Eletricidade** | `quadros`, `circuitos`, pontos de parede e de teto | atribui `circuito` a todos os pontos e verifica cargas |
| **Canalização** | `agua.pontos` com `origem.app = "canalizacao"` e `extensoes.canalizacao` | lê divisões e móveis (põe lava-loiças, lavatórios e máquinas nos móveis da Mobila); pode ler os condensados em `clima.tubagens` |
| **Climatização** | `clima`, os pontos elétricos com `origem.app = "climatizacao"` e `extensoes.climatizacao` | lê divisões (paredes, aberturas, pé-direito), `terreno.norte` e as entidades do Home Assistant; manda potências e pontos para a Eletricidade |
| **Solar** | `solar.json`, `extensoes.solar` e os pontos elétricos com `origem.app = "solar"` (inversor, bateria) | lê divisões, pisos e terreno da planta; verifica conflitos dos cabos com `agua.pontos`, chaminés e outros pontos elétricos |

## 5. Lista de verificação para implementar noutra app

- [ ] Ler `versao`. Se for maior do que a suportada, abrir só para leitura.
- [ ] Manter em memória o JSON completo tal como foi lido.
- [ ] Alterar só os seus objetos e os campos partilhados.
- [ ] Antes de gravar, voltar a ler o disco e repetir a fusão.
- [ ] Ao substituir os seus objetos, apagar primeiro os que têm o seu `origem.app` (e o mesmo `origem.projeto`, se trabalhar por projeto) e depois inserir os novos.
- [ ] Manter os campos partilhados e o `circuito` que outras apps preencheram nos seus objetos.
- [ ] Atualizar `revisao`, `atualizado` e `atualizadoPor`.
- [ ] Ids estáveis com o prefixo da app. Nunca reutilizar ids.
- [ ] Comunicação (§6): ao abrir, `novidades()` e aviso; ao gravar, `juntarRespostas()` e `aoGravar()` com os pedidos e o material da app.

## 6. Comunicação entre as apps (`ligacoes` e `material`)

Para que uma app dê seguimento ao que outra fez (a Planta muda uma divisão e a Mobila, o Decorador, a Canalização, a Eletricidade, a Climatização e a Solar ficam a saber; a Mobila põe tomadas e a Eletricidade recebe-as; tudo chega ao Orçamento).
São secções **opcionais**: a `versao` do formato continua a ser 1, e uma app antiga que não as conheça só as preserva (regra 3). O código é o mesmo em todas as apps: `src/ligacoes.js` (cópia igual; mudar num sítio e copiar para os outros).

### 6.1 O que cada app já viu (`ligacoes.apps.<app>`)

```jsonc
"ligacoes": {
  "versao": 1,
  "apps": {
    "mobila": {
      "nome": "Mobila", "versao": "0.12.0", "revisao": 7, "atualizado": "2026-12-13T21:30:00.000Z",
      "vistos": { "divisao:cozinha": "1x8k2f0a9z3|planta", "ponto:pt-mov-mobila-k3f9a-M1-1": "0p2m1c7d2q|mobila", "ext-mapa:12": "…|mapa" }
    }
  },
  "pedidos": [ … ]
}
```

- `vistos` guarda, para cada objeto da casa, uma **impressão digital** do conteúdo e a app dona: `"<impressão>|<app>"`. A chave é `<tipo>:<id>` (`divisao`, `terreno`, `pisos`, `movel`, `ponto`, `circuito`, `quadro`, `agua`, `clima-param`, `clima-div`, `clima-eq`, `clima-tubo`, `deco-div`, `deco-item`, `solar`, `ext`, `material`, `pedido`; fontes externas `ext-<fonte>:<id>`, ex. `ext-mapa:<id do edifício>`).
- A impressão ignora campos calculados (`posPlanta`, `atualizado`, `atualizadoPor`, `calculado`, a `pos` dos pontos de móveis e a `carga` do clima).
- **Ao abrir**, a app compara o disco com os seus `vistos` e mostra um aviso: *"Planta: 1 divisão alterada, 1 divisão nova. [Atualizar] [Já vi]"*. Só mostra as apps que segue (tabela 6.4); as outras aparecem numa linha à parte.
- A Mobila mostra o número de novidades no separador Casa; as outras apps mostram o aviso no topo.
- Também avisa quando outra app mexeu nos campos partilhados dos **seus** objetos (ex.: a Eletricidade atribuiu o `circuito`, a Planta recalculou a posição de um móvel).
- **Atualizar** = a app volta a ler o disco, refaz o que depende dessas alterações (recalcula posições, cargas, redes, material…) e marca como visto. **Já vi** = só marca como visto.
- **Ao gravar**, depois da fusão: para cada objeto de outra app, se ninguém lhe mexeu desde que a app o viu, fica o valor gravado; se outra app o mudou entretanto e ainda não foi visto, continua por ver. Os objetos da própria app ficam sempre com o valor gravado. `revisao` sobe quando a app mudou algo seu.
- Na primeira vez (sem `vistos`) não há aviso: o que está no ficheiro fica como ponto de partida.
- Cada app só escreve em `ligacoes.apps.<ela própria>`.

### 6.2 Pedidos entre apps (`ligacoes.pedidos[]`)

| Campo | Descrição |
|---|---|
| `id` | `ped-<app que pede>-<chave>` (estável; a mesma necessidade dá sempre o mesmo id) |
| `de`, `para` | app que pede e app que deve fazer |
| `tipo` | `circuito` (pontos que precisam de circuito; `dados {potencia, dedicado, correnteMax, tensao}`), `ponto_luz`, `tomada`, `ponto_agua`, `esgoto`, `rever` (genérico) |
| `titulo`, `texto` | o que aparece ao utilizador, ex. *"Circuito dedicado 16 A para o AC da sala"* |
| `ref` | ids dos objetos em causa (pontos, equipamentos, móveis…) |
| `dados` | o que a app destinatária precisa para o fazer sozinha |
| `estado` | `aberto` \| `feito` \| `recusado` |
| `resposta` | `{por, texto, data}`, escrita pela app destinatária |
| `criado`, `atualizado` | ISO 8601 |

- Quem pede é **dono** do pedido. Em cada gravação, a app que pede diz quais pedidos ainda fazem falta: os novos entram como `aberto`, os que já não fazem falta saem (ex.: a Eletricidade atribuiu o circuito → o pedido desaparece), e os que mudaram (ex.: potência maior) voltam a `aberto`.
- A app destinatária só muda `estado` e `resposta` (campos **partilhados**). Pode responder sozinha quando faz o trabalho (ex.: ao atribuir o circuito), ou o utilizador carrega em *Feito* / *Não fazer* no aviso.
- Pedidos que as apps fazem hoje:
  - Mobila → Eletricidade: `circuito` para os pontos de 230 V de cada móvel já colocado (tomadas, torres, fontes 24 V). Fecha sozinho quando os pontos têm circuito.
  - Climatização → Eletricidade: `circuito` por ponto sem circuito (`dedicado`, `disjuntor` sugerido = corrente × 1,25, mínimo 16 A). Climatização → Canalização: `esgoto` para os condensados de cada split (`dados {divisao, parede, pos, diametro: 20, bomba}`).
  - Solar → Eletricidade: `circuito` dedicado para a saída AC do inversor (`dados {disjuntor, seccao, fases}` do dimensionamento da Solar).
  - Decorador → Eletricidade: `ponto_luz` para candeeiros com `ligacao: "ponto_luz"` (`dados {divisao, parede, pos, potencia, tipoPonto: "luz_teto"|"luz_parede"}`).
  - Canalização → Eletricidade: `tomada` para máquinas de lavar e aquecedores elétricos (termoacumulador, bomba de calor, caldeira), com `dados {divisao, parede, pos, potencia, dedicado, tipoPonto}`.
- A Eletricidade, ao carregar em *Feito*: cria o ponto pedido (`ponto_luz`, `tomada`) com `pedido: <id>` e um circuito (dedicado quando pedido); num `circuito` dedicado cria o circuito com o disjuntor pedido e atribui-o aos pontos.
- A ligação a 230 V é sempre feita por um eletricista certificado; os pedidos só organizam o projeto.

### 6.3 Material para o Orçamento (`material.<app>`)

```jsonc
"material": {
  "canalizacao": { "origem": {"app": "canalizacao"}, "versao": "0.2.0", "atualizado": "…",
    "itens": [ { "codigo": "pex16", "descricao": "Tubo multicamada 16 mm", "unidade": "m", "quantidade": 42.5,
                 "categoria": "canalizacao", "divisao": "cozinha", "precoUnit": null, "nota": "" } ] }
}
```

- Cada app só escreve `material.<ela própria>` e substitui a lista inteira em cada gravação.
- `quantidade` já inclui as folgas da app. `precoUnit` (€, sem IVA) só se o utilizador o escreveu na app; **nunca inventado**.
- O Orçamento junta todas as listas, mostra de que app vem cada linha e avisa quando uma lista mudou desde o último orçamento (com os `vistos`, chave `material:<app>`).

### 6.4 Quem segue quem

| App | Avisa quando mudam |
|---|---|
| Planta | Mapa (`mapa-edificios.json`, só leitura) |
| Mobila | Planta, Decorador, Eletricidade, Canalização |
| Mobila VR | Planta, Mobila, Decorador |
| Decorador | Planta, Mobila, Eletricidade, Climatização |
| Eletricidade | Planta, Mobila, Decorador, Canalização, Climatização, Solar |
| Canalização | Planta, Mobila, Decorador, Climatização |
| Climatização | Planta, Eletricidade, Decorador |
| Solar | Planta, Mapa, Eletricidade, Canalização, Climatização |
| Orçamento | todas (sobretudo `material`) |
| Galeria | todas (painel "Estado da casa": o que cada app ainda tem por ver e pedidos abertos) |

**Fontes externas só de leitura.** O Mapa (`Z:\Claude\Casa\mapa-edificios.json`, cópia deixada pela torre) e a Casa 3D (`casa3d.json`) nunca são alterados. A Planta e a Solar guardam as impressões dos edifícios do Mapa em `vistos` (`ext-mapa:<id>`) e avisam quando o Mapa mudou (edifício novo, mais alto, apagado…).
