// Guardar e abrir ficheiros em todas as plataformas:
//  - Android (Capacitor): grava em Documentos/Decorador e abre o menu "Partilhar"
//    (para mandar ao Mobila, ao Drive, ao WhatsApp...).
//  - Windows (.exe) e browser: descarrega o ficheiro (o .exe pergunta onde guardar).
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

const nativo = () => Capacitor.isNativePlatform();

export async function guardarFicheiro(nome, texto) {
  if (nativo()) {
    let r;
    try {
      r = await Filesystem.writeFile({ path: `Decorador/${nome}`, data: texto, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true });
    } catch {
      r = await Filesystem.writeFile({ path: nome, data: texto, directory: Directory.Cache, encoding: Encoding.UTF8 });
    }
    try { await Share.share({ title: nome, url: r.uri, dialogTitle: 'Enviar ' + nome }); } catch { /* utilizador cancelou */ }
    return `Documentos/Decorador/${nome}`;
  }
  const blob = new Blob([texto], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return nome;
}

export function abrirFicheiro(aceita) {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = aceita;
    i.onchange = () => { const f = i.files[0]; if (f) f.text().then(resolve); else resolve(null); };
    i.click();
  });
}
