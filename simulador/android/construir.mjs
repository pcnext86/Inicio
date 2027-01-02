// Constrói o APK. Só escreve na pasta android/ e, da primeira vez, a chave de assinatura na pasta indicada.
// node construir.mjs <build-tools> <android.jar> <pasta bin do JDK> <pasta da chave>
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto'; import { spawnSync } from 'node:child_process';
const [bt, droid, jdk, cofre] = process.argv.slice(2), aqui = import.meta.dirname, W = process.platform === 'win32', em = (...p) => path.join(aqui, ...p);
for (const v of ['JAVA_TOOL_OPTIONS', '_JAVA_OPTIONS']) delete process.env[v];
const corre = (nome, prog, args) => { const r = spawnSync(prog, args, { cwd: aqui, encoding: 'utf8', windowsHide: true }); if (r.error || r.status) { console.log('FALHOU', nome, r.error || '', r.stdout, r.stderr); process.exit(1); } console.log('feito', nome); return r.stdout; };
const exe = (n) => path.join(bt, n + (W ? '.exe' : '')), ferro = (n) => path.join(jdk, n + (W ? '.exe' : '')), lib = (n) => path.join(bt, 'lib', n + '.jar');
fs.rmSync(em('saida'), { recursive: true, force: true }); for (const d of ['cls', 'dex', 'a/assets']) fs.mkdirSync(em('saida', d), { recursive: true });
fs.copyFileSync(em('..', 'exe', 'simulador.html'), em('saida', 'a', 'assets', 'simulador.html'));
corre('recursos', exe('aapt2'), ['compile', '--dir', em('res'), '-o', em('saida', 'res.zip')]);
const apk = em('saida', 'base.apk'); corre('juntar', exe('aapt2'), ['link', '-I', droid, '--manifest', em('AndroidManifest.xml'), '-o', apk, em('saida', 'res.zip')]);
corre('java', ferro('javac'), ['-nowarn', '-source', '11', '-target', '11', '-encoding', 'UTF-8', '-cp', droid, '-d', em('saida', 'cls'), em('src/pt/sergio/simulador/Casa.java')]);
corre('programa', ferro('jar'), ['cf', em('saida', 'p.jar'), '-C', em('saida', 'cls'), '.']);
corre('dex', ferro('java'), ['-cp', lib('d8'), 'com.android.tools.r8.D8', '--release', '--lib', droid, '--min-api', '26', '--output', em('saida', 'dex'), em('saida', 'p.jar')]);
corre('meter tudo', ferro('jar'), ['ufM', apk, '-C', em('saida', 'a'), 'assets', '-C', em('saida', 'dex'), 'classes.dex']);
const reto = em('saida', 'reto.apk'), fim = em('Simulador-da-Casa-1.14.apk'), chave = path.join(cofre, 'simulador.p12'), senha = path.join(cofre, 'senha.txt'); corre('alinhar', exe('zipalign'), ['-f', '-p', '4', apk, reto]);
if (!fs.existsSync(chave)) { fs.mkdirSync(cofre, { recursive: true }); if (!fs.existsSync(senha)) fs.writeFileSync(senha, crypto.randomBytes(24).toString('hex')); corre('chave nova', ferro('keytool'), ['-genkeypair', '-keystore', chave, '-storetype', 'PKCS12', '-storepass:file', senha, '-alias', 'simulador', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '12000', '-dname', 'CN=Simulador da Casa']); }
const ass = ['-jar', lib('apksigner')]; corre('assinar', ferro('java'), [...ass, 'sign', '--ks', chave, '--ks-pass', 'file:' + senha, '--ks-key-alias', 'simulador', '--out', fim, reto]); corre('conferir', ferro('java'), [...ass, 'verify', '--min-sdk-version', '26', fim]);
const tem = corre('lista', ferro('jar'), ['tf', fim]).split(/\r?\n/); for (const f of ['assets/simulador.html', 'classes.dex', 'resources.arsc', 'AndroidManifest.xml']) if (!tem.includes(f)) { console.log('FALHOU falta', f); process.exit(1); }
console.log(corre('ficha', exe('aapt2'), ['dump', 'badging', fim]).split('\n').slice(0, 4).join('\n')); console.log('PRONTO', fim, fs.statSync(fim).size, 'sha256', crypto.createHash('sha256').update(fs.readFileSync(fim)).digest('hex'));
