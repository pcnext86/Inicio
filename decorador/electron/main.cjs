// Janela do Decorador para Windows (.exe portátil), igual ao Mobila.
const { app, BrowserWindow, Menu, shell, ipcMain, dialog } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');

// ---- casa.json (formato comum da casa) ----
ipcMain.handle('casa:ler', async (_e, caminho) => {
  try { return { caminho, texto: await fs.readFile(caminho, 'utf8') }; }
  catch (e) { return { erro: e.code === 'ENOENT' ? `Não encontrei ${caminho}` : e.message }; }
});

ipcMain.handle('casa:escolher', async () => {
  const r = await dialog.showOpenDialog({
    title: 'Abrir casa.json',
    defaultPath: 'Z:\\Claude\\Casa\\casa.json',
    filters: [{ name: 'casa.json', extensions: ['json'] }],
    properties: ['openFile'],
  });
  return r.canceled ? null : r.filePaths[0];
});

// Grava só se a revisão no disco ainda for a que foi lida (senão outra app gravou: o Decorador volta a fundir).
// Escreve primeiro em casa.json.tmp, guarda a versão anterior em casa.json.bak e depois troca.
ipcMain.handle('casa:gravar', async (_e, caminho, texto, revisaoLida) => {
  try {
    const atual = await fs.readFile(caminho, 'utf8');
    if ((+JSON.parse(atual).revisao || 0) !== revisaoLida) return { conflito: true };
    JSON.parse(texto); // nunca grava JSON partido
    await fs.writeFile(caminho + '.tmp', texto, 'utf8');
    await fs.writeFile(caminho + '.bak', atual, 'utf8');
    await fs.rename(caminho + '.tmp', caminho);
    return { ok: true };
  } catch (e) { return { erro: e.message }; }
});

function criarJanela() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Decorador',
    backgroundColor: '#f8f9fa',
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.cjs') },
  });
  Menu.setApplicationMenu(null);
  win.loadFile(path.join(__dirname, '..', 'www', 'index.html'));
  // links externos abrem no browser
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  // ficheiros guardados (projeto e .mobila.json): pergunta onde guardar, a começar em Documentos\Decorador
  win.webContents.session.on('will-download', (_e, item) => {
    item.setSaveDialogOptions({ defaultPath: path.join(app.getPath('documents'), 'Decorador', item.getFilename()) });
  });
}

app.whenReady().then(criarJanela);
app.on('window-all-closed', () => app.quit());
