// Janela do Decorador para Windows (.exe portátil), igual ao Mobila.
const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('node:path');

function criarJanela() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'Decorador',
    backgroundColor: '#f8f9fa',
    webPreferences: { contextIsolation: true, sandbox: true },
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
