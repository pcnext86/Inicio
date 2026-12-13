// Ponte segura entre a janela e o disco (só estas operações sobre o casa.json, mais ler a Casa 3D).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('casaFS', {
  ler: (caminho) => ipcRenderer.invoke('casa:ler', caminho),
  gravar: (caminho, texto) => ipcRenderer.invoke('casa:gravar', caminho, texto),
  marca: (caminho) => ipcRenderer.invoke('casa:marca', caminho),
  escolher: (atual) => ipcRenderer.invoke('casa:escolher', atual),
  buscar: (url, ms) => ipcRenderer.invoke('casa3d:buscar', url, ms),
});
