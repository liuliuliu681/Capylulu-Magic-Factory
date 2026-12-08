import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const tmpDir = path.resolve('.tmp');
fs.mkdirSync(tmpDir, { recursive: true });

const env = {
  ...process.env,
  TEMP: tmpDir,
  TMP: tmpDir
};

const groups = JSON.parse(fs.readFileSync('src/cards/cardGroups.json', 'utf8'));
function missingCards(directory) {
  return groups.flatMap(({ namespace, filename }) => {
    const source = path.join(directory, namespace);
    const file = path.join(source, filename);
    if (!fs.existsSync(file)) return [file];
    const document = JSON.parse(fs.readFileSync(file, 'utf8'));
    return [
      path.join(directory, document.global.cardBackFile),
      ...document.cards.flatMap((card) => Object.values(card.files).filter(Boolean)
        .map((layer) => path.join(source, String(card.folderName), layer)))
    ].filter((asset) => !fs.existsSync(asset));
  });
}

const cardSource = path.resolve('public/assets/cards');
const missing = missingCards(cardSource);
if (missing.length) throw new Error(`Missing bundled card asset: ${path.relative(process.cwd(), missing[0])}. Restore it from the project release.`);

if (process.argv.includes('--release')) {
  const { prepareReleaseAssets, verifyReleaseSite } = await import('./release/production-assets.mjs');
  prepareReleaseAssets();
  execSync('npx --no-install tsc --noEmit && npx --no-install vite build --mode release', {
    stdio: 'inherit', env: { ...env, NODE_ENV: 'production' }
  });
  verifyReleaseSite();
  process.exit(0);
}

execSync('npx tsc --noEmit && npx vite build', { stdio: 'inherit', env });

const indexHtml = path.resolve('dist', 'index.html');
if (!fs.existsSync(indexHtml) || missingCards(path.resolve('dist/assets/cards')).length) {
  throw new Error('Build verification failed: index or required card assets are missing.');
}

console.log('Build succeeded cleanly -> dist/index.html & staged assets verified.');
