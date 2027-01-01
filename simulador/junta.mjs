// node junta.mjs <casa.json> <simulador.html> : mete a casa dentro da página, para a app abrir sem escolher ficheiro nenhum.
// O resultado tem a planta da casa: é privado, não o pôr no repositório nem na internet.
import fs from 'node:fs'; import { pathToFileURL } from 'node:url';
const SEGREDO = /token|senha|password|passwd|secret|chave|api_?key|cabecalho|prefixo/i;
export function junta(html, casa) {
  if (html.includes('window.CASA_JUNTA={')) throw new Error('a página já tem uma casa');
  const j = JSON.parse(casa); if (!j.nome || !j.base || !j.divisoes?.length) throw new Error('isto não é uma casa');
  (function ve(o, c) { if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) { if (SEGREDO.test(k)) throw new Error('a casa traz uma chave em ' + c + k); ve(v, c + k + '.'); } else if (typeof o === 'string' && /eyJ[\w-]{10,}\.|[0-9a-f]{32,}|[\w-]{48,}/i.test(o)) throw new Error('parece haver uma chave em ' + c); })(j, '');
  const s = '<script>window.CASA_JUNTA=' + JSON.stringify(j).replaceAll('<', '\\u003c') + ';</script>'; return html.replace('<script>', () => s + '<script>');
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) { const [c, h] = process.argv.slice(2); fs.writeFileSync(h, junta(fs.readFileSync(h, 'utf8'), fs.readFileSync(c, 'utf8'))); console.log('casa dentro de', h, fs.statSync(h).size); }
