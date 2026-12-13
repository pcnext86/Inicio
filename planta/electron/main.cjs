// Janela da Planta para Windows (.exe portátil). Lê e grava o casa.json diretamente no disco.
const { app, BrowserWindow, Menu, shell, ipcMain, dialog } = require('electron');
const path = require('node:path');
const os = require('node:os');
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

// Token só de leitura da Casa 3D: o Sergio escreve-o num ficheiro casa3d-token.json, nunca na app nem no chat.
// Procura-o na pasta do utilizador (ex.: C:\Users\Sincr\casa3d-token.json) e ao lado do .exe.
// Formato: { "token": "…" }  (opcional: "cabecalho", por omissão "X-Planta", e "prefixo", por omissão "")
// O token fica só aqui, no processo principal: a janela nunca o vê.
const NOME_TOKEN = 'casa3d-token.json';
async function lerToken() {
  const sitios = [path.join(os.homedir(), NOME_TOKEN)];
  if (process.env.PORTABLE_EXECUTABLE_DIR) sitios.push(path.join(process.env.PORTABLE_EXECUTABLE_DIR, NOME_TOKEN));
  for (const f of sitios) {
    let texto;
    try { texto = await fs.readFile(f, 'utf8'); } catch { continue; }
    try {
      const c = JSON.parse(texto.replace(/^\uFEFF/, ''));
      const token = String(c.token || '').trim();
      if (!token) return { erro: `O ficheiro ${f} não tem "token".` };
      return { token, cabecalho: c.cabecalho || 'X-Planta', prefixo: c.prefixo ?? '', ficheiro: f };
    } catch (e) {
      return { erro: `O ficheiro ${f} não é JSON válido: ${e.message}` };
    }
  }
  return null;
}

// Lê um endereço da rede local (Casa 3D, só leitura: só GET). Feito aqui para não depender de CORS.
async function buscar(_e, url, ms = 8000) {
  if (!/^https?:\/\//i.test(String(url))) return { ok: false, erro: 'Endereço inválido.' };
  const tk = await lerToken();
  if (tk?.erro) return { ok: false, erro: tk.erro };
  const headers = { Accept: 'application/json' };
  if (tk) headers[tk.cabecalho] = tk.prefixo + tk.token;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { method: 'GET', signal: ctl.signal, headers });
    if (r.status === 401 || r.status === 403) {
      return { ok: false, estado: r.status, erro: tk
        ? `A Casa 3D recusou o token de ${tk.ficheiro} (${r.status}). Confirma o token.`
        : `A Casa 3D pede autenticação (${r.status}). Cria o ficheiro ${path.join(os.homedir(), NOME_TOKEN)} com {"token": "…"}.` };
    }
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
