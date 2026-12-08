import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { verifyReleaseSite } from './production-assets.mjs';

verifyReleaseSite();
const work = path.resolve('.tmp/portable-build');
const site = path.join(work, 'site');
const handoff = fs.mkdtempSync(path.join(work, 'delivery-'));
const name = '水豚噜噜·快乐魔法工坊_V5.6.0-轻雪_Windows_x64';
const folder = path.join(handoff, name);
fs.mkdirSync(folder);
fs.cpSync(site, path.join(folder, 'site'), { recursive: true, errorOnExist: true });

const files = fs.readdirSync(site, { recursive: true, withFileTypes: true })
  .filter((item) => item.isFile())
  .map((item) => path.relative(site, path.join(item.parentPath, item.name)).replaceAll('\\', '/'))
  .sort();
const manifest = files.map((file) => {
  const content = fs.readFileSync(path.join(site, file));
  const hash = createHash('sha256').update(content).digest('hex');
  return `${file}\t${content.length}\t${hash}`;
}).join('\n');
const manifestFile = path.join(work, 'launcher-manifest.tsv');
fs.writeFileSync(manifestFile, manifest);
const csc = path.join(process.env.WINDIR, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe');
execFileSync(csc, [
  '/nologo', '/target:exe', '/platform:x64', '/optimize+', '/debug-', '/codepage:65001',
  `/win32icon:${path.resolve('public/assets/brand/capylulu.ico')}`, `/resource:${manifestFile},WorkshopFiles`,
  `/out:${path.join(folder, '启动快乐魔法工坊.exe')}`, path.resolve('scripts/release/Launcher.cs')
], { stdio: 'inherit' });
fs.copyFileSync('scripts/release/体验说明.txt', path.join(folder, '体验说明.txt'));

// Use .NET's ZIP writer with UTF-8 names for Windows Explorer extraction.
execFileSync('powershell.exe', [
  '-NoProfile', '-NonInteractive', '-Command',
  "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; "
    + "[IO.Compression.ZipFile]::CreateFromDirectory($env:WORKSHOP_PACKAGE, $env:WORKSHOP_ZIP, "
    + "[IO.Compression.CompressionLevel]::Optimal, $true, [Text.Encoding]::UTF8)"
], { stdio: 'inherit', env: { ...process.env, WORKSHOP_PACKAGE: folder, WORKSHOP_ZIP: folder + '.zip' } });
fs.writeFileSync(path.join(work, 'last-delivery.txt'), handoff);
console.log(`Packaged ${files.length} site files -> ${folder}.zip`);
