// Junta tudo num só www/app.js (como o Mobila e o Decorador), para funcionar em file:// (Electron) e no Android.
import { build } from 'esbuild';
await build({
  entryPoints: ['src/app.js'],
  bundle: true,
  format: 'iife',
  target: ['chrome100', 'safari15'],
  minify: true,
  legalComments: 'eof',
  outfile: 'www/app.js',
  logLevel: 'info',
});
