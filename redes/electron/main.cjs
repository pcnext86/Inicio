// Processo principal do .exe. Trata do que a janela nao pode fazer sozinha:
// o login no Home Assistant, os pedidos HTTP (sem as travas de CORS do browser)
// e guardar as credenciais em disco.
const { app, BrowserWindow, Menu, shell, ipcMain, session } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const http = require('node:http');

const PORTA_LOGIN = 8599;
const FICHEIRO = () => path.join(app.getPath('userData'), 'credenciais.json');

// --- credenciais ------------------------------------------------------------
// Ficam na pasta do utilizador, nao ao lado do .exe: um .exe portatil anda em
// pens e nao deve levar o token do Home Assistant consigo sem se dar por isso.

async function lerCredenciais() {
  try { return JSON.parse(await fs.readFile(FICHEIRO(), 'utf8')); } catch { return null; }
}

async function gravarCredenciais(_e, c) {
  if (c == null) { await fs.rm(FICHEIRO(), { force: true }); return true; }
  await fs.mkdir(path.dirname(FICHEIRO()), { recursive: true });
  await fs.writeFile(FICHEIRO(), JSON.stringify(c, null, 2), { encoding: 'utf8', mode: 0o600 });
  return true;
}

// --- pedidos HTTP -----------------------------------------------------------

async function pedirHttp(_e, url, opcoes = {}) {
  if (!/^https?:\/\//i.test(String(url))) return { status: 0, texto: '', erro: 'Endereço inválido.' };
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(url, {
      method: opcoes.method || 'GET',
      headers: opcoes.headers || {},
      body: opcoes.body,
      signal: ctl.signal,
    });
    return { status: r.status, texto: await r.text() };
  } catch (e) {
    return { status: 0, texto: '', erro: e.name === 'AbortError' ? 'O Home Assistant não respondeu.' : e.message };
  } finally { clearTimeout(t); }
}

// --- login ------------------------------------------------------------------

/**
 * Abre a pagina de login do Home Assistant numa janela e espera que ele
 * devolva o codigo a http://127.0.0.1:8599/callback.
 * O servidor so vive durante o login e so aceita ligacoes da propria maquina.
 */
function login(_e, { url, estado }) {
  return new Promise((resolve) => {
    let janela = null, servidor = null, terminado = false;
    const terminar = (r) => {
      if (terminado) return; terminado = true;
      clearTimeout(limite);
      try { servidor?.close(); } catch {}
      try { janela?.destroy(); } catch {}
      resolve(r);
    };
    const limite = setTimeout(() => terminar({ erro: 'O login demorou demasiado. Tenta outra vez.' }), 5 * 60 * 1000);

    servidor = http.createServer((req, res) => {
      const u = new URL(req.url, `http://127.0.0.1:${PORTA_LOGIN}`);
      const pagina = (texto) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(`<!DOCTYPE html><html lang="pt-PT"><meta charset="utf-8"><title>Redes</title>
          <body style="font:16px system-ui;text-align:center;padding:60px">${texto}</body></html>`);
      };
      // Raiz: so existe para o caso de o Home Assistant querer confirmar quem somos.
      if (u.pathname === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Redes</title>
          <link rel="redirect_uri" href="http://127.0.0.1:${PORTA_LOGIN}/callback"></head>
          <body>Redes</body></html>`);
      }
      if (u.pathname !== '/callback') { res.writeHead(404); return res.end(); }

      const codigo = u.searchParams.get('code');
      const devolvido = u.searchParams.get('state');
      const erro = u.searchParams.get('error_description') || u.searchParams.get('error');
      if (erro) { pagina('<h2>O login não foi concluído.</h2><p>Podes fechar esta janela.</p>'); return terminar({ erro }); }
      if (devolvido !== estado) {
        pagina('<h2>Resposta inesperada.</h2><p>Tenta outra vez.</p>');
        return terminar({ erro: 'A resposta do login não corresponde ao pedido.' });
      }
      if (!codigo) { pagina('<h2>Faltou o código.</h2>'); return terminar({ erro: 'O Home Assistant não devolveu o código.' }); }
      pagina('<h2>Pronto.</h2><p>Já podes voltar à aplicação Redes.</p>');
      terminar({ codigo });
    });

    servidor.on('error', (e) => terminar({
      erro: e.code === 'EADDRINUSE'
        ? `A porta ${PORTA_LOGIN} está ocupada. Fecha o que a está a usar e tenta outra vez.`
        : `Não consegui preparar o login: ${e.message}`,
    }));

    servidor.listen(PORTA_LOGIN, '127.0.0.1', () => {
      janela = new BrowserWindow({
        width: 520, height: 760, title: 'Entrar no Home Assistant',
        autoHideMenuBar: true,
        webPreferences: { contextIsolation: true, sandbox: true, partition: 'persist:login-ha' },
      });
      janela.loadURL(url);
      janela.on('closed', () => { janela = null; terminar({ erro: 'Fechaste a janela do login.' }); });
    });
  });
}

// --- janela -----------------------------------------------------------------

function criarJanela() {
  const win = new BrowserWindow({
    width: 1120, height: 820, minWidth: 420, minHeight: 560,
    title: 'Redes', backgroundColor: '#f3f5f8',
    webPreferences: {
      contextIsolation: true, sandbox: true, nodeIntegration: false,
      preload: path.join(__dirname, 'preload.cjs'),
    },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, '..', 'www', 'index.html'));
  // Links para fora abrem no browser do sistema, nunca dentro da app.
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) { e.preventDefault(); shell.openExternal(url); }
  });
}

ipcMain.handle('redes:lerCredenciais', lerCredenciais);
ipcMain.handle('redes:gravarCredenciais', gravarCredenciais);
ipcMain.handle('redes:pedirHttp', pedirHttp);
ipcMain.handle('redes:login', login);
ipcMain.handle('redes:abrirFora', (_e, url) => {
  if (/^https?:\/\//i.test(String(url))) shell.openExternal(url);
});

app.whenReady().then(() => {
  // A app nao precisa de camara, microfone nem localizacao: recusa tudo.
  session.defaultSession.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  criarJanela();
});
app.on('window-all-closed', () => app.quit());
