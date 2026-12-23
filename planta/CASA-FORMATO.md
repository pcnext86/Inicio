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
  "extensoes": { "mobila": { … }, "decorador": { … } }   // dados próprios de cada app; as outras só preservam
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
| `tipo` | texto | sim | `tomada`, `tomada_tampa`, `torre_tomadas`, `bloco_tomadas`, `interruptor`, `luz_teto`, `luz_parede`, `spot`, `fita_led`, `fonte_24v`, `rede`, `coaxial`, `passa_cabos`, `outro` |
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
| `sugestaoCircuito` | texto | não | `tomadas`, `iluminacao`, `rede`, `tv` |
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

As outras apps só preservam estes pontos.

## 4. O que cada app faz

| App | É dona de | Lê / completa |
|---|---|---|
| **Planta** (nova) | `divisoes` (paredes, aberturas, pé-direito); pode importar da Casa 3D uma vez | pode arrastar móveis (campos partilhados) |
| **Mobila** | os seus `moveis` (um por módulo, com `origem.projeto`), os pontos elétricos desses móveis e `extensoes.mobila.projetos` (projeto completo, para reabrir) | põe cada móvel numa parede; pode importar as divisões da Casa 3D se o ficheiro ainda não as tiver |
| **Decorador** | os seus móveis e decoração | coloca móveis de outras apps (campos partilhados) |
| **Eletricidade** | `quadros`, `circuitos`, pontos de parede e de teto | atribui `circuito` a todos os pontos e verifica cargas |

## 5. Lista de verificação para implementar noutra app

- [ ] Ler `versao`. Se for maior do que a suportada, abrir só para leitura.
- [ ] Manter em memória o JSON completo tal como foi lido.
- [ ] Alterar só os seus objetos e os campos partilhados.
- [ ] Antes de gravar, voltar a ler o disco e repetir a fusão.
- [ ] Ao substituir os seus objetos, apagar primeiro os que têm o seu `origem.app` (e o mesmo `origem.projeto`, se trabalhar por projeto) e depois inserir os novos.
- [ ] Manter os campos partilhados e o `circuito` que outras apps preencheram nos seus objetos.
- [ ] Atualizar `revisao`, `atualizado` e `atualizadoPor`.
- [ ] Ids estáveis com o prefixo da app. Nunca reutilizar ids.
