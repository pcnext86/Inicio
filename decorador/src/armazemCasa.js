// Onde está o casa.json e como se lê/grava com segurança em cada plataforma.
//  - Windows (.exe): diretamente no disco, por omissão Z:\Claude\Casa\casa.json. Grava em .tmp, guarda .bak
//    e só troca se ninguém gravou entretanto (compara a revisão).
//  - Android: Documentos/Casa/casa.json (sincronizado com o My Cloud pela app que o Sergio usar), com .bak.
//  - Browser com acesso a ficheiros (Chrome/Edge no PC): escolhe o ficheiro uma vez e grava nele.
//  - Outros browsers: abre só para ler; "Gravar" descarrega uma cópia.
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { lerCasa } from './casa.js';

export const CAMINHO_WINDOWS = 'Z:\\Claude\\Casa\\casa.json';
const CHAVE = 'decorador.casa.caminho';
const nativoAndroid = () => Capacitor.isNativePlatform();
const electron = () => typeof window !== 'undefined' && window.decoradorNativo;

/** Fonte = { nome, ler(): texto, escrever(texto, revisaoLida): {ok, conflito}, podeGravar } */
function fonteElectron(caminho) {
  return {
    nome: caminho, podeGravar: true,
    async ler() { const r = await window.decoradorNativo.lerCasa(caminho); if (r.erro) throw new Error(r.erro); return r.texto; },
    escrever: (texto, rev) => window.decoradorNativo.gravarCasa(caminho, texto, rev),
  };
}

function fonteAndroid() {
  const path = 'Casa/casa.json';
  const ler = async () => (await Filesystem.readFile({ path, directory: Directory.Documents, encoding: Encoding.UTF8 })).data;
  return {
    nome: 'Documentos/Casa/casa.json', podeGravar: true, ler,
    async escrever(texto, rev) {
      const atual = JSON.parse(await ler());
      if ((+atual.revisao || 0) !== rev) return { conflito: true };
      await Filesystem.writeFile({ path: 'Casa/casa.json.bak', data: JSON.stringify(atual, null, 2), directory: Directory.Documents, encoding: Encoding.UTF8 });
      await Filesystem.writeFile({ path, data: texto, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true });
      return { ok: true };
    },
  };
}

function fonteHandle(handle) {
  const ler = async () => (await handle.getFile()).text();
  return {
    nome: handle.name, podeGravar: true, ler,
    async escrever(texto, rev) {
      const atual = JSON.parse(await ler());
      if ((+atual.revisao || 0) !== rev) return { conflito: true };
      const w = await handle.createWritable();
      await w.write(texto);
      await w.close();
      return { ok: true };
    },
  };
}

function fonteSoLeitura(nome, texto) {
  return {
    nome, podeGravar: false, ler: async () => texto,
    async escrever(t) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([t], { type: 'application/json' }));
      a.download = 'casa.json';
      document.body.appendChild(a); a.click(); a.remove();
      return { ok: true, descarregado: true };
    },
  };
}

/** Abre o casa.json. `escolher` = mostrar o seletor em vez do sítio habitual. */
export async function abrirCasa(escolher = false) {
  if (electron()) {
    let caminho = (!escolher && localStorage.getItem(CHAVE)) || CAMINHO_WINDOWS;
    let r = escolher ? { erro: 'escolher' } : await window.decoradorNativo.lerCasa(caminho);
    if (r.erro) {
      caminho = await window.decoradorNativo.escolherCasa();
      if (!caminho) return null;
      r = await window.decoradorNativo.lerCasa(caminho);
      if (r.erro) throw new Error(r.erro);
    }
    localStorage.setItem(CHAVE, caminho);
    return { fonte: fonteElectron(caminho), texto: r.texto };
  }
  if (nativoAndroid()) {
    const f = fonteAndroid();
    try { return { fonte: f, texto: await f.ler() }; } catch {
      throw new Error('Não encontrei Documentos/Casa/casa.json no telemóvel. Copia lá o casa.json da casa.');
    }
  }
  if (window.showOpenFilePicker) {
    const [h] = await window.showOpenFilePicker({ types: [{ description: 'casa.json', accept: { 'application/json': ['.json'] } }] });
    if ((await h.requestPermission?.({ mode: 'readwrite' })) === 'denied') {
      const t = await (await h.getFile()).text();
      return { fonte: fonteSoLeitura(h.name, t), texto: t };
    }
    const f = fonteHandle(h);
    return { fonte: f, texto: await f.ler() };
  }
  const texto = await new Promise((res) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = '.json';
    i.onchange = () => (i.files[0] ? i.files[0].text().then(res) : res(null));
    i.click();
  });
  return texto ? { fonte: fonteSoLeitura('casa.json', texto), texto } : null;
}

/**
 * Grava com fusão: lê o disco, aplica `fundirCom(casaDoDisco)` e grava se ninguém mexeu entretanto.
 * Tenta até 3 vezes se outra app gravar no meio. Devolve { casa, avisos, descarregado }.
 */
export async function gravarCasa(fonte, fundirCom) {
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const { casa: disco, soLeitura, aviso } = lerCasa(await fonte.ler());
    if (soLeitura) throw new Error(aviso);
    const { casa, avisos } = fundirCom(disco);
    const r = await fonte.escrever(JSON.stringify(casa, null, 2), +disco.revisao || 0);
    if (r.erro) throw new Error(r.erro);
    if (r.ok) return { casa, avisos, descarregado: !!r.descarregado };
  }
  throw new Error('Outra app está sempre a gravar o casa.json. Tenta outra vez daqui a pouco.');
}
