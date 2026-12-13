// Põe o .exe portátil num só .zip (Windows: PowerShell; Linux/macOS: zip).
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
const v = JSON.parse(readFileSync('package.json', 'utf8')).version;
const exe = `dist/PlantaDivisoes-${v}-portable.exe`, zip = `dist/PlantaDivisoes-${v}-windows.zip`;
rmSync(zip, { force: true });
if (process.platform === 'win32') {
  execFileSync('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path '${exe}' -DestinationPath '${zip}'`], { stdio: 'inherit' });
} else {
  execFileSync('zip', ['-j', zip, exe], { stdio: 'inherit' });
}
console.log('Criado ' + zip);
