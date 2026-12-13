// Ponte segura entre a janela e o disco (só para o casa.json).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('decoradorNativo', {
  lerCasa: (caminho) => ipcRenderer.invoke('casa:ler', caminho),
  escolherCasa: () => ipcRenderer.invoke('casa:escolher'),
  gravarCasa: (caminho, texto, revisaoLida) => ipcRenderer.invoke('casa:gravar', caminho, texto, revisaoLida),
});
