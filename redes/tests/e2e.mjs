// Teste de ponta a ponta: login no Home Assistant de teste, WebSocket e ecras.
// Corre a app num browser a serio, contra o mock.
import { createRequire } from 'node:module';
// O Playwright esta instalado no sistema, nao neste projeto.
const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_PATH || '/opt/node-tools/node_modules/playwright');
import { spawn } from 'node:child_process';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const RAIZ = new URL('..', import.meta.url).pathname;
const PORTA_APP = 8080, PORTA_HA = 8123;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

const servirApp = () => new Promise((r) => {
  const s = http.createServer((req, res) => {
    const f = path.join(RAIZ, 'www', req.url === '/' ? 'index.html' : req.url.split('?')[0]);
    fs.readFile(f, (e, b) => {
      if (e) { res.writeHead(404); return res.end('404'); }
      res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
      res.end(b);
    });
  });
  s.listen(PORTA_APP, '127.0.0.1', () => r(s));
});

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
let falhas = 0;
const verificar = (cond, texto) => {
  console.log(`${cond ? '  ok  ' : ' FALHA'} ${texto}`);
  if (!cond) falhas++;
};

const ha = spawn('node', [path.join(RAIZ, 'mock/servidor-ha.mjs'), String(PORTA_HA)], { stdio: 'ignore' });
const app = await servirApp();
await esperar(1200);

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const pag = await browser.newPage({ viewport: { width: 1180, height: 950 }, deviceScaleFactor: 1 });
const errosJs = [];
pag.on('pageerror', (e) => errosJs.push(e.message));
pag.on('console', (m) => { if (m.type() === 'error') errosJs.push('console: ' + m.text()); });

try {
  console.log('\n— login —');
  await pag.goto(`http://127.0.0.1:${PORTA_APP}/`);
  await pag.waitForSelector('#endereco');
  verificar(await pag.isVisible('#entrar'), 'ecrã de ligação aparece');

  await pag.fill('#endereco', `127.0.0.1:${PORTA_HA}`);
  await pag.click('#entrar');

  await pag.waitForURL(/auth\/authorize/, { timeout: 10000 });
  verificar(true, 'a app sai para a página de login do Home Assistant');
  const url = new URL(pag.url());
  verificar(url.searchParams.get('code_challenge_method') === 'S256', 'usa PKCE S256');
  const ci = new URL(url.searchParams.get('client_id'));
  const ru = new URL(url.searchParams.get('redirect_uri'));
  verificar(ci.host === ru.host, 'client_id e redirect_uri partilham host');

  await pag.click('#e');                           // "Entrar" na página do HA
  await pag.waitForSelector('.disp', { timeout: 15000 });
  verificar(true, 'volta do login e mostra dispositivos');
  verificar(await pag.textContent('#ponto-texto') === 'ligado', 'WebSocket ligado');

  console.log('\n— resumo —');
  const resumo = await pag.textContent('#conteudo');
  for (const p of ['Zigbee (ZHA)', 'Zigbee2MQTT', 'Matter', 'Z-Wave', 'Bluetooth LE']) {
    verificar(resumo.includes(p), `resumo mostra ${p}`);
  }
  verificar(resumo.includes('Sensor porta cozinha'), 'bateria crítica em destaque');
  await pag.screenshot({ path: '/tmp/claude-0/s/485353114865/scratchpad/app-resumo.png', fullPage: true });

  console.log('\n— energia —');
  await pag.click('.aba[data-vista="energia"]');
  await esperar(250);
  const energia = await pag.textContent('#conteudo');
  verificar(energia.includes('8%'), 'mostra o nível 8% do sensor da porta');
  verificar(energia.includes('22%'), 'mostra o nível 22% da válvula');
  verificar(energia.includes('2.95 V'), 'mostra a tensão da pilha do botão');
  verificar(!energia.includes('231.4'), 'os 231 V da tomada NÃO entram como pilha');
  verificar(!energia.includes('Candeeiro sala'), 'o candeeiro da corrente não entra no painel de pilhas');
  verificar(energia.includes('Comando porta garagem'),
    'um dispositivo a pilhas sem resposta continua no painel de pilhas');
  const nomes = await pag.$$eval('.disp .disp-nome', (n) => n.map((x) => x.textContent.trim()));
  verificar(nomes[0].startsWith('Sensor porta cozinha'), `o mais crítico vem primeiro (veio "${nomes[0]}")`);
  await pag.screenshot({ path: '/tmp/claude-0/s/485353114865/scratchpad/app-energia.png', fullPage: true });

  console.log('\n— protocolos —');
  await pag.click('.aba[data-vista="zigbee"]');
  await esperar(250);
  const zb = await pag.textContent('#conteudo');
  verificar(zb.includes('LQI 186'), 'Zigbee mostra LQI');
  verificar(zb.includes('LQI 31'), 'Zigbee2MQTT aparece na mesma vista (linkquality)');
  await pag.screenshot({ path: '/tmp/claude-0/s/485353114865/scratchpad/app-zigbee.png', fullPage: true });

  await pag.click('.aba[data-vista="ble"]');
  await esperar(250);
  const ble = await pag.textContent('#conteudo');
  verificar(ble.includes('-94 dBm'), 'Bluetooth mostra RSSI');

  await pag.click('.aba[data-vista="zwave"]');
  await esperar(250);
  const zw = await pag.textContent('#conteudo');
  verificar(zw.includes('Tomada garagem') && zw.includes('Ligado à corrente'), 'Z-Wave distingue corrente de pilhas');

  console.log('\n— tempo real e sessão —');
  await pag.click('.aba[data-vista="energia"]');
  const antes = await pag.textContent('#conteudo');
  await esperar(7000);                              // o mock mexe nos valores de 3 em 3 s
  const depois = await pag.textContent('#conteudo');
  verificar(antes !== depois, 'o ecrã atualiza sozinho quando o HA envia alterações');

  await pag.reload();
  await pag.waitForSelector('.disp', { timeout: 15000 });
  verificar(true, 'a sessão fica guardada: ao reabrir já não pede login');

  await pag.click('#sair');
  await pag.waitForSelector('#entrar', { timeout: 5000 });
  verificar(await pag.isVisible('#entrar'), 'o botão Sair volta ao ecrã de ligação');

  verificar(errosJs.length === 0, `sem erros de JavaScript${errosJs.length ? ': ' + errosJs.join(' | ') : ''}`);
} catch (e) {
  console.log('\n FALHA no fluxo:', e.message);
  await pag.screenshot({ path: '/tmp/claude-0/s/485353114865/scratchpad/app-falha.png', fullPage: true }).catch(() => {});
  falhas++;
} finally {
  await browser.close();
  app.close();
  ha.kill();
}

console.log(`\n${'='.repeat(50)}\nFALHAS: ${falhas}`);
process.exit(falhas ? 1 : 0);
