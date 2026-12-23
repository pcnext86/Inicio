// Ler e gravar o casa.json em cada plataforma.
//  - Windows (.exe, Electron): diretamente no disco, por omissão em Z:\Claude\Casa\casa.json.
//    Grava em casa.json.tmp, guarda a versão anterior em casa.json.bak e muda o nome do .tmp.
//  - Android (Capacitor): Documentos/Casa/casa.json, com o mesmo .tmp/.bak. Também abre um ficheiro escolhido
//    (só para ler e juntar) e partilha o ficheiro gravado.
//  - Browser: escolhe o ficheiro (File System Access API) e grava por cima dele; sem essa API, descarrega.
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const CAMINHO_WINDOWS = 'Z:\\Claude\\Casa\\casa.json';
const CAMINHO_ANDROID = 'Casa/casa.json';

const nativo = () => Capacitor.isNativePlatform();
const electron = () => typeof window !== 'undefined' && !!window.casaFS;

export function plataforma() {
  if (electron()) return 'windows';
  if (nativo()) return 'android';
  return 'browser';
}

/** Interface comum: { descricao, ler() -> {existe, texto, marca}, gravar(texto), marca() } */
export function abrirDestino(caminho) {
  if (electron()) return destinoElectron(caminho || CAMINHO_WINDOWS);
  if (nativo()) return destinoAndroid();
  return null; // no browser o destino vem de escolherFicheiro()
}

function destinoElectron(caminho) {
  const fs = window.casaFS;
  return {
    descricao: caminho,
    caminho,
    podeGravar: true,
    ler: () => fs.ler(caminho),
    gravar: (texto) => fs.gravar(caminho, texto),
    marca: () => fs.marca(caminho),
  };
}

function destinoAndroid() {
  const base = { directory: Directory.Documents };
  const existe = async (path) => { try { await Filesystem.stat({ ...base, path }); return true; } catch { return false; } };
  return {
    descricao: 'Documentos/' + CAMINHO_ANDROID,
    podeGravar: true,
    async ler() {
      try {
        const r = await Filesystem.readFile({ ...base, path: CAMINHO_ANDROID, encoding: Encoding.UTF8 });
        const s = await Filesystem.stat({ ...base, path: CAMINHO_ANDROID });
        return { existe: true, texto: r.data, marca: String(s.mtime) };
      } catch { return { existe: false, texto: null, marca: null }; }
    },
    async gravar(texto) {
      const tmp = CAMINHO_ANDROID + '.tmp', bak = CAMINHO_ANDROID + '.bak';
      await Filesystem.writeFile({ ...base, path: tmp, data: texto, encoding: Encoding.UTF8, recursive: true });
      if (await existe(CAMINHO_ANDROID)) {
        await Filesystem.copy({ directory: Directory.Documents, toDirectory: Directory.Documents, from: CAMINHO_ANDROID, to: bak });
        try { await Filesystem.deleteFile({ ...base, path: CAMINHO_ANDROID }); } catch { /* segue */ }
      }
      await Filesystem.rename({ directory: Directory.Documents, toDirectory: Directory.Documents, from: tmp, to: CAMINHO_ANDROID });
      const s = await Filesystem.stat({ ...base, path: CAMINHO_ANDROID });
      return { marca: String(s.mtime) };
    },
    async marca() { try { return String((await Filesystem.stat({ ...base, path: CAMINHO_ANDROID })).mtime); } catch { return null; } },
    async partilhar() {
      const u = await Filesystem.getUri({ ...base, path: CAMINHO_ANDROID });
      try { await Share.share({ title: 'casa.json', url: u.uri, dialogTitle: 'Enviar casa.json' }); } catch { /* cancelado */ }
    },
  };
}

/** Windows: pede outro caminho. */
export async function escolherCaminho(atual) {
  if (electron()) return window.casaFS.escolher(atual || CAMINHO_WINDOWS);
  return null;
}

/** Browser (e Android como importação): escolhe um ficheiro. Devolve um destino só de leitura ou com escrita (File System Access). */
export async function escolherFicheiro() {
  if (!nativo() && typeof window !== 'undefined' && window.showOpenFilePicker) {
    const [h] = await window.showOpenFilePicker({ types: [{ description: 'casa.json', accept: { 'application/json': ['.json'] } }] });
    const ler = async () => { const f = await h.getFile(); return { existe: true, texto: await f.text(), marca: String(f.lastModified) }; };
    return {
      descricao: h.name,
      podeGravar: true,
      ler,
      async gravar(texto) {
        const w = await h.createWritable();
        await w.write(texto);
        await w.close();
        return { marca: String((await h.getFile()).lastModified) };
      },
      async marca() { return String((await h.getFile()).lastModified); },
    };
  }
  const texto = await new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = '.json,application/json';
    i.onchange = () => { const f = i.files[0]; if (f) f.text().then(resolve); else resolve(null); };
    i.click();
  });
  if (texto == null) return null;
  return { descricao: 'ficheiro escolhido', podeGravar: false, importado: true, ler: async () => ({ existe: true, texto, marca: null }), marca: async () => null };
}

export function descarregar(nome, texto) {
  const blob = new Blob([texto], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/**
 * Lê JSON de um endereço (Casa 3D). No .exe o pedido sai do processo principal (sem limites de CORS);
 * no Android vai pelo CapacitorHttp (ativado no capacitor.config.json); no browser é um fetch normal.
 */
export async function buscarJSON(url, ms = 8000, chave = '') {
  if (electron() && window.casaFS.buscar) {
    const r = await window.casaFS.buscar(url, ms);
    if (!r.ok) throw new Error(r.erro || `O servidor respondeu ${r.estado}.`);
    try { return JSON.parse(r.texto); } catch { throw new Error('A resposta não é JSON.'); }
  }
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    const headers = { Accept: 'application/json' };
    if (chave) headers['X-Planta'] = chave;
    const r = await fetch(url, { signal: ctl.signal, headers });
    if (r.status === 401 || r.status === 403) throw new Error(chave ? `A Casa 3D recusou a chave (${r.status}).` : `A Casa 3D pede a chave X-Planta (${r.status}).`);
    if (!r.ok) throw new Error(`O servidor respondeu ${r.status}.`);
    return await r.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`Sem resposta de ${url} em ${ms / 1000} s.`);
    throw new Error(`Não consegui ler ${url}: ${e.message}`);
  } finally {
    clearTimeout(t);
  }
}

/** Escolhe um ficheiro JSON qualquer e devolve o conteúdo já lido (ou null). */
export function lerFicheiroJSON() {
  return new Promise((resolve, reject) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = '.json,application/json';
    i.onchange = () => {
      const f = i.files[0];
      if (!f) return resolve(null);
      f.text().then((t) => { try { resolve(JSON.parse(t)); } catch { reject(new Error('O ficheiro não é JSON válido.')); } });
    };
    i.click();
  });
}
