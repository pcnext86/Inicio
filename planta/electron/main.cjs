// Janela da Planta para Windows (.exe portátil). Lê e grava o casa.json diretamente no disco.
const { app, BrowserWindow, Menu, shell, ipcMain, dialog } = require('electron');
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

// Lê um endereço da rede local (Casa 3D, só leitura). Feito aqui para não depender de CORS.
async function buscar(_e, url, ms = 8000) {
  if (!/^https?:\/\//i.test(String(url))) return { ok: false, erro: 'Endereço inválido.' };
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { method: 'GET', signal: ctl.signal, headers: { Accept: 'application/json' } });
    return { ok: r.ok, estado: r.status, texto: await r.text() };
  } catch (e) {
    return { ok: false, erro: e.name === 'AbortError' ? `Sem resposta de ${url} em ${ms / 1000} s.` : `Não consegui ligar a ${url}: ${e.cause?.code || e.message}` };
  } finally {
    clearTimeout(t);
  }
}

function criarJanela() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Planta – divisões',
    backgroundColor: '#f6f7f9',
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.cjs') },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, '..', 'www', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.session.on('will-download', (_e, item) => {
    item.setSaveDialogOptions({ defaultPath: path.join(app.getPath('documents'), 'PlantaDivisoes', item.getFilename()) });
  });
}

ipcMain.handle('casa:ler', ler);
ipcMain.handle('casa:gravar', gravar);
ipcMain.handle('casa:marca', marca);
ipcMain.handle('casa:escolher', escolher);
ipcMain.handle('casa3d:buscar', buscar);
app.whenReady().then(criarJanela);
app.on('window-all-closed', () => app.quit());
