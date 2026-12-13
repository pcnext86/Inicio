const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('casaDisco', {
  caminho: () => ipcRenderer.invoke('casa:caminho'),
  escolher: () => ipcRenderer.invoke('casa:escolher'),
  ler: () => ipcRenderer.invoke('casa:ler'),
  mtime: () => ipcRenderer.invoke('casa:mtime'),
  gravar: (texto) => ipcRenderer.invoke('casa:gravar', texto),
  exportar: (nome, dados, base64) => ipcRenderer.invoke('exportar', nome, dados, base64),
});
