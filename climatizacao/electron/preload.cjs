// Ponte segura entre a janela e o disco (o casa.json e a leitura do Home Assistant).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('casaFS', {
  ler: (caminho) => ipcRenderer.invoke('casa:ler', caminho),
  gravar: (caminho, texto) => ipcRenderer.invoke('casa:gravar', caminho, texto),
  marca: (caminho) => ipcRenderer.invoke('casa:marca', caminho),
  aoFechar: (cb) => ipcRenderer.on('casa:fechar', async () => { let r; try { r = await cb(); } catch (e) { r = { porGravar: true, motivo: String(e.message || e) }; } ipcRenderer.send('casa:fechado', r); }),
  escolher: (atual) => ipcRenderer.invoke('casa:escolher', atual),
});
contextBridge.exposeInMainWorld('casaHA', {
  config: () => ipcRenderer.invoke('ha:config'),
  guardar: (c) => ipcRenderer.invoke('ha:guardar', c),
  estados: () => ipcRenderer.invoke('ha:estados'),
});
