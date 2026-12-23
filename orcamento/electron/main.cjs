// Janela do Orçamento e obras para Windows (igual ao Decorador/Mobila), com acesso direto ao casa.json.
const { app, BrowserWindow, Menu, shell, ipcMain, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs');

const CAMINHO_PADRAO = 'Z:\\Claude\\Casa\\casa.json';
const fichConfig = () => path.join(app.getPath('userData'), 'config.json');
function lerConfig() { try { return JSON.parse(fs.readFileSync(fichConfig(), 'utf8')); } catch { return {}; } }
function gravarConfig(c) { fs.mkdirSync(path.dirname(fichConfig()), { recursive: true }); fs.writeFileSync(fichConfig(), JSON.stringify(c, null, 2)); }
const caminho = () => lerConfig().caminho || CAMINHO_PADRAO;

let win;
function criarJanela() {
  win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 900, minHeight: 600, title: 'Orçamento e obras', backgroundColor: '#f8f9fa',
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.cjs') },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, '..', 'www', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
}

ipcMain.handle('casa:caminho', () => caminho());
ipcMain.handle('casa:escolher', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Escolher o casa.json', defaultPath: caminho(), filters: [{ name: 'casa.json', extensions: ['json'] }], properties: ['openFile'] });
  if (r.canceled || !r.filePaths[0]) return null;
  gravarConfig({ ...lerConfig(), caminho: r.filePaths[0] });
  return r.filePaths[0];
});
ipcMain.handle('casa:ler', async () => {
  const p = caminho();
  const texto = await fs.promises.readFile(p, 'utf8');
  const st = await fs.promises.stat(p);
  return { caminho: p, texto, mtime: st.mtimeMs };
});
ipcMain.handle('casa:mtime', async () => { try { return (await fs.promises.stat(caminho())).mtimeMs; } catch { return null; } });
// Grava em casa.json.tmp, guarda a anterior em casa.json.bak e muda o nome do .tmp (regra 6 do formato).
ipcMain.handle('casa:gravar', async (_e, texto) => {
  const p = caminho();
  JSON.parse(texto); // nunca grava JSON partido
  const tmp = p + '.tmp';
  await fs.promises.writeFile(tmp, texto, 'utf8');
  try { await fs.promises.copyFile(p, p + '.bak'); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  await fs.promises.rename(tmp, p);
  return (await fs.promises.stat(p)).mtimeMs;
});
// Exportar (lista de compras, PDF): pergunta onde guardar, a começar em Documentos\Orcamento
ipcMain.handle('exportar', async (_e, nome, dados, base64) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('documents'), 'Orcamento', nome) });
  if (r.canceled || !r.filePath) return null;
  await fs.promises.mkdir(path.dirname(r.filePath), { recursive: true });
  await fs.promises.writeFile(r.filePath, base64 ? Buffer.from(dados, 'base64') : dados);
  shell.showItemInFolder(r.filePath);
  return r.filePath;
});

app.whenReady().then(criarJanela);
app.on('window-all-closed', () => app.quit());
