import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const args = process.argv.slice(2);
const shouldOpen = args.includes('--open');
const fixedPort = args.includes('--fixed-port');
const portArg = args.find((a) => a.startsWith('--port='));
const basePort = portArg ? Number(portArg.split('=')[1]) : 4173;
const distDir = path.resolve(import.meta.dirname, '..', 'dist');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.ico': 'image/x-icon'
};

if (!fs.existsSync(path.join(distDir, 'index.html'))) {
  console.error('dist/index.html not found. Please run `npm run build` first.');
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  let relPath = '/';
  try {
    relPath = decodeURIComponent(urlPath);
  } catch {
    relPath = urlPath;
  }
  if (relPath === '/') relPath = '/index.html';

  const safePath = path.normalize(relPath).replace(/^(\.\.[/\\])+/, '').replace(/^[/\\]+/, '');
  const filePath = path.join(distDir, safePath);
  const file = filePath.startsWith(distDir) ? fs.statSync(filePath, { throwIfNoEntry: false }) : undefined;

  if (!file?.isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': file.size,
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600'
  });
  fs.createReadStream(filePath).pipe(res);
});

function openBrowser(url) {
  if (!shouldOpen) return;
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
  } else {
    const command = process.platform === 'darwin' ? 'open' : 'xdg-open';
    spawn(command, [url], { detached: true, stdio: 'ignore' }).unref();
  }
}

async function isCurrentWorkshop(url) {
  try {
    const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(1500) });
    return response.ok && await response.text() === fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  } catch {
    return false;
  }
}

function startListen(port) {
  const url = `http://127.0.0.1:${port}/`;
  const onListening = () => {
    server.off('error', onError);
    console.log(`Capylulu's Little Magic Factory serving at ${url}`);
    openBrowser(url);
  };
  const onError = async (err) => {
    server.off('listening', onListening);
    if (err.code === 'EADDRINUSE') {
      if (!fixedPort && port < basePort + 20) {
        startListen(port + 1);
        return;
      }
      if (fixedPort && await isCurrentWorkshop(url)) {
        console.log(`工坊已经在运行。${url}`);
        openBrowser(url);
        return;
      }
      if (fixedPort) {
        console.error(`端口 ${port} 已被占用。请关闭旧版工坊或占用该端口的程序后重试，以继续使用原地址的存档。`);
        process.exitCode = 1;
        return;
      }
    }
    console.error(err);
    process.exitCode = 1;
  };
  server.once('error', onError);
  server.listen(port, '127.0.0.1', onListening);
}

startListen(basePort);
