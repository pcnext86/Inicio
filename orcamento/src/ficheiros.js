// Acesso ao casa.json em cada plataforma:
//  - Windows (.exe): lê e grava diretamente no caminho escolhido (por omissão Z:\Claude\Casa\casa.json),
//    sempre com nova leitura antes de gravar e com .tmp/.bak.
//  - Android e browser: abre uma cópia escolhida pelo utilizador; ao gravar cria um casa.json novo
//    (já fundido) em Documentos/Orcamento e abre o menu "Partilhar".
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

export const disco = typeof window !== 'undefined' ? window.casaDisco ?? null : null; // só no .exe
const nativo = () => Capacitor.isNativePlatform();

export function abrirFicheiro(aceita = '.json,application/json') {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = aceita;
    i.onchange = () => { const f = i.files[0]; if (f) f.text().then((t) => resolve({ nome: f.name, texto: t })); else resolve(null); };
    i.click();
  });
}

// texto: string; ou base64 quando b64 = true
export async function guardarFicheiro(nome, conteudo, { b64 = false, mime = 'application/octet-stream' } = {}) {
  if (disco) return disco.exportar(nome, conteudo, b64);
  if (nativo()) {
    const opts = b64 ? { data: conteudo } : { data: conteudo, encoding: Encoding.UTF8 };
    let r;
    try {
      r = await Filesystem.writeFile({ path: `Orcamento/${nome}`, directory: Directory.Documents, recursive: true, ...opts });
    } catch {
      r = await Filesystem.writeFile({ path: nome, directory: Directory.Cache, ...opts });
    }
    try { await Share.share({ title: nome, url: r.uri, dialogTitle: 'Enviar ' + nome }); } catch { /* cancelado */ }
    return `Documentos/Orcamento/${nome}`;
  }
  const blob = b64 ? new Blob([Uint8Array.from(atob(conteudo), (c) => c.charCodeAt(0))], { type: mime }) : new Blob([conteudo], { type: mime });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return nome;
}
