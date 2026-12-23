# Climatização

Projeto da climatização da casa a partir do `casa.json`: cargas térmicas por divisão, equipamentos com posição, tubagens,
condensados, potência elétrica, material e orçamento.

> ⚠ A ligação a 230 V é feita por um eletricista certificado e o gás dos AC só pode ser mexido por um técnico certificado em
> gases fluorados. As contas são um método simplificado: não substituem um projeto nem o certificado energético.

## O que faz

- **Planta**: divisões, móveis, equipamentos e tubos. Os equipamentos colocam-se sozinhos (fogem de janelas, portas e móveis altos) e podem ser arrastados.
- **Divisões**: sistema, ventilação, temperaturas, isolamento, janelas, sombra e paredes exteriores, com a origem de cada valor.
- **Sistemas**: split, radiadores a água, radiador ou toalheiro elétrico, piso radiante e combinações; extratores, VMC e desumidificador.
- **Elétrica**: potência e corrente de cada ponto, para a app Eletricidade atribuir o circuito.
- **Material e orçamento**: quantidades com 10 % de folga, preços escritos pelo utilizador (nunca inventados), IVA e CSV.
- **Home Assistant**: lê temperatura e humidade (só leitura). O token fica no aparelho, cifrado no Windows, e nunca vai para o `casa.json`.

## Convivência no casa.json ([formato](CASA-FORMATO.md))

- É dona de `clima`, dos pontos elétricos com `origem.app = "climatizacao"`, de `extensoes.climatizacao` e de `material.climatizacao`.
- Ao gravar relê o disco, aplica só o que o utilizador mudou e volta a calcular com as divisões que lá estão (`src/casa.js`).
- Mantém o `circuito` e qualquer campo que outra app tenha escrito nos seus pontos.
- Pede circuitos à Eletricidade e escoamento dos condensados à Canalização (`ligacoes.pedidos`).
- `versao` ou `clima.versao` mais nova: só leitura. Ficheiro vazio ou que desapareceu: não grava.

## Cálculo (`src/cargas.js`)

- **Inverno**: transmissão com pontes térmicas + ar novo, em regime estacionário, no espírito da EN 12831, mais a margem.
- **Verão**: soma horária em julho e setembro, com sol de céu limpo por orientação e latitude, temperatura sol-ar, ar novo, pessoas e aparelhos.
- As paredes exteriores vêm de `paredes[].tipo` ou deduzem-se: exterior é onde não há outra divisão a menos de 60 cm.
- O catálogo (`src/equipamentos.js`) são classes de potência correntes, não modelos de uma marca.

## Desenvolvimento

```bash
npm install
npm test        # cálculo e convivência
npm run build
npm run zip     # dist/Climatizacao-<versão>-windows.zip (só com o .exe)
npm run apk     # android/app/build/outputs/apk/debug/app-debug.apk
```

Para o `.apk` instalar por cima da versão anterior, compilar com `CLIMATIZACAO_KEYSTORE` a apontar para a chave guardada fora do repositório.
