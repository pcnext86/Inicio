// Ponte entre a janela e o processo principal. So passa estas cinco funcoes:
// a janela nunca tem acesso ao Node nem ao sistema de ficheiros.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('redes', {
  lerCredenciais: () => ipcRenderer.invoke('redes:lerCredenciais'),
  gravarCredenciais: (c) => ipcRenderer.invoke('redes:gravarCredenciais', c),
  pedirHttp: (url, opcoes) => ipcRenderer.invoke('redes:pedirHttp', url, opcoes),
  login: (p) => ipcRenderer.invoke('redes:login', p),
  abrirFora: (url) => ipcRenderer.invoke('redes:abrirFora', url),
});
