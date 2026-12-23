// Janela da Climatização para Windows (.exe portátil). Lê e grava o casa.json diretamente no disco.
const { app, BrowserWindow, Menu, shell, ipcMain, dialog, safeStorage } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');

async function ler(_e, caminho) {
  try {
    const [texto, st] = await Promise.all([fs.readFile(caminho, 'utf8'), fs.stat(caminho)]);
    return { existe: true, texto, marca: String(st.mtimeMs) };
  } catch (e) {
    if (e.code === 'ENOENT') return { existe: false, texto: null, marca: null };
    throw new Error(`Não consegui ler ${caminho}: ${e.message}`);
  }
}

// Grava em casa.json.tmp, guarda a versão anterior em casa.json.bak e muda o nome do .tmp.
async function gravar(_e, caminho, texto) {
  const tmp = caminho + '.tmp', bak = caminho + '.bak';
  await fs.mkdir(path.dirname(caminho), { recursive: true });
  await fs.writeFile(tmp, texto, 'utf8');
  try { await fs.copyFile(caminho, bak); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  try {
    await fs.rename(tmp, caminho);
  } catch {
    // Em partilhas de rede o rename por cima de um ficheiro existente pode falhar: apaga e volta a tentar.
    await fs.rm(caminho, { force: true });
    await fs.rename(tmp, caminho);
  }
  const st = await fs.stat(caminho);
  return { marca: String(st.mtimeMs) };
}

async function marca(_e, caminho) {
  try { return String((await fs.stat(caminho)).mtimeMs); } catch { return null; }
}

async function escolher(e, atual) {
  const win = BrowserWindow.fromWebContents(e.sender);
  const r = await dialog.showOpenDialog(win, {
    title: 'Escolher o casa.json',
    defaultPath: atual,
    filters: [{ name: 'casa.json', extensions: ['json'] }],
    properties: ['openFile', 'promptToCreate'],
  });
  return r.canceled ? null : r.filePaths[0];
}

// Home Assistant: só leitura (GET /api/states). O token fica cifrado pelo Windows no perfil da app;
// nunca vai para o casa.json nem volta para a janela.
const ficheiroHA = () => path.join(app.getPath('userData'), 'home-assistant.json');
async function configHA() { try { return JSON.parse(await fs.readFile(ficheiroHA(), 'utf8')); } catch { return {}; } }
async function haConfig() { const c = await configHA(); return { url: c.url || '', temToken: !!c.token }; }
async function haGuardar(_e, { url, token }) {
  const c = await configHA();
  if (!url) { await fs.rm(ficheiroHA(), { force: true }); return { url: '', temToken: false }; }
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error('O endereço tem de começar por http:// ou https://.');
  const n = { url: u.origin, token: c.url === u.origin ? c.token : undefined }; // outro endereço: pede outra vez o token
  if (token) {
    if (!safeStorage.isEncryptionAvailable()) throw new Error('O Windows não tem o cofre de senhas disponível; não guardei o token.');
    n.token = safeStorage.encryptString(token).toString('base64');
  }
  await fs.mkdir(path.dirname(ficheiroHA()), { recursive: true });
  await fs.writeFile(ficheiroHA(), JSON.stringify(n), 'utf8');
  return { url: n.url, temToken: !!n.token };
}
async function haEstados() {
  const c = await configHA();
  if (!c.url || !c.token) throw new Error('Falta o endereço ou o token do Home Assistant.');
  const r = await fetch(c.url + '/api/states', { headers: { Authorization: 'Bearer ' + safeStorage.decryptString(Buffer.from(c.token, 'base64')) }, redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (r.status === 401) throw new Error('O Home Assistant recusou o token.');
  if (!r.ok) throw new Error('O Home Assistant respondeu ' + r.status + '.');
  return r.json();
}

function criarJanela() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Climatização',
    backgroundColor: '#f6f7f9',
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.cjs') },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, '..', 'www', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  // Ao fechar, dá tempo à janela para gravar o que falta (no máximo 8 s, para nunca ficar presa).
  let fechar = false;
  win.on('close', (e) => {
    if (fechar || win.webContents.isDestroyed() || win.webContents.isCrashed()) return;
    e.preventDefault();
    const sair = () => { if (!fechar) { fechar = true; if (!win.isDestroyed()) win.close(); } };
    const tempo = setTimeout(sair, 8000);
    ipcMain.removeAllListeners('casa:fechado');
    ipcMain.once('casa:fechado', async (_e, r) => {
      clearTimeout(tempo);
      if (r?.porGravar) {
        const { response } = await dialog.showMessageBox(win, { type: 'warning', message: 'Há alterações por gravar.', detail: r.motivo || '', buttons: ['Voltar', 'Sair sem gravar'], defaultId: 0, cancelId: 0 });
        if (response === 0) return;
      }
      sair();
    });
    win.webContents.send('casa:fechar');
  });
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.session.on('will-download', (_e, item) => {
    item.setSaveDialogOptions({ defaultPath: path.join(app.getPath('documents'), 'Climatização', item.getFilename()) });
  });
}

ipcMain.handle('casa:ler', ler);
ipcMain.handle('casa:gravar', gravar);
ipcMain.handle('casa:marca', marca);
ipcMain.handle('casa:escolher', escolher);
ipcMain.handle('ha:config', haConfig);
ipcMain.handle('ha:guardar', haGuardar);
ipcMain.handle('ha:estados', haEstados);
// Uma só janela: duas cópias a gravar o mesmo ficheiro só atrapalhavam.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  app.whenReady().then(criarJanela);
}
app.on('window-all-closed', () => app.quit());
