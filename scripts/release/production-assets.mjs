import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const work = '.tmp/portable-build';
const staged = path.join(work, 'public');
const groups = JSON.parse(fs.readFileSync('src/cards/cardGroups.json', 'utf8'));
const fixedAssets = [
  'album/cover-mark.svg',
  'audio/sunshine.mp3', 'audio/starlight.mp3',
  'audio/sunshine-ambience.mp3', 'audio/starlight-ambience.mp3',
  'brand/capylulu.ico', 'brand/capylulu-32.png', 'brand/capylulu-180.png', 'brand/capylulu-logo.webp',
  'lulu/capylulu_statue.glb',
  'workshop/v5.2-fairytale-world.glb', 'workshop/v5.1-garland-orchard.glb',
  'workshop/citrus-coin-crown.glb', 'workshop/orange-reward-pod.glb', 'workshop/v5.3-starlight-moon.glb',
  'cards/thumbs/card_back.webp',
  ...groups.flatMap(({ first, count }) => Array.from({ length: count }, (_, i) =>
    `cards/thumbs/card_${String(first + i).padStart(2, '0')}.webp`))
];
const layerKeys = ['bg', 'sub', 'frame', 'foil', 'emissive', 'fg'];

function writeAsset(relative, data) {
  const out = path.join(staged, relative);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, data);
}

function fingerprint(relative, data) {
  const suffix = path.extname(relative);
  const digest = createHash('sha256').update(data).digest('hex').slice(0, 16);
  const name = `${relative.slice(0, -suffix.length)}.${digest}${suffix}`;
  writeAsset(name, data);
  return name;
}

function readLayer(folder, file) {
  if (typeof file !== 'string' || /[\\/:]/.test(file) || !file.toLowerCase().endsWith('.png')) {
    throw new Error(`Invalid source card image in ${folder}`);
  }
  return fs.readFileSync(path.join('public/assets/cards', folder, file));
}

export function prepareReleaseAssets() {
  // Make a new allowlisted tree even if an earlier build left extra files behind.
  fs.mkdirSync(work, { recursive: true });
  const expected = path.resolve(fs.realpathSync('.'), staged);
  const actual = fs.existsSync(staged)
    ? fs.realpathSync(staged)
    : path.join(fs.realpathSync(work), 'public');
  if (actual !== expected) throw new Error(`Unexpected public staging path: ${actual}`);
  fs.rmSync(staged, { force: true, recursive: true });
  const urls = {};
  for (const file of fixedAssets) {
    const original = `assets/${file}`;
    urls[`./${original}`] = './' + fingerprint(original, fs.readFileSync(path.join('public', original)));
  }

  const backs = new Map();
  for (const [group, { filename, namespace, sourceFirst, count, tier }] of groups.entries()) {
    const source = path.posix.join(namespace, filename);
    const { schemaVersion, global, cards } = JSON.parse(fs.readFileSync(`public/assets/cards/${source}`, 'utf8'));
    if (cards.length !== count) throw new Error(`Unexpected card count in ${source}`);
    const sourceBack = global.cardBackFile;
    if (!backs.has(sourceBack)) {
      const image = fingerprint('assets/cards/back.png', readLayer('', sourceBack));
      backs.set(sourceBack, path.posix.basename(image));
    }
    const runtimeCards = cards.map(({ folderName, rarity, files, normalization, params }, i) => {
      if (String(folderName) !== String(sourceFirst + i)) throw new Error(`Missing or out of order: ${source}/${folderName}`);
      const folder = path.posix.join(namespace, String(folderName));
      const layers = {};
      for (const key of layerKeys) {
        if (files[key]) {
          const image = fingerprint(`assets/cards/${folder}/${key}.png`, readLayer(folder, files[key]));
          layers[key] = path.posix.basename(image);
        } else if (['bg', 'sub', 'frame', 'foil'].includes(key) || (tier === 'dream' && key === 'emissive')) {
          throw new Error(`Missing card ${folder} layer: ${key}`);
        }
      }
      return { folderName, rarity, files: layers, normalization, params };
    });
    const { uniformSize, cardAspect, useCustomBack, backTransform } = global;
    const data = JSON.stringify({
      schemaVersion, global: { uniformSize, cardAspect, useCustomBack, backTransform, cardBackFile: backs.get(sourceBack) },
      cards: runtimeCards
    });
    urls[`./assets/cards/${source}`] = './' + fingerprint(`assets/cards/catalog-${group + 1}.json`, data);
  }

  const mitLicenses = [
    ['three', 'LICENSE'], ['three.quarks', 'LICENSE'], ['quarks.core', 'LICENSE'], ['lil-gui', 'LICENSE.md']
  ];
  for (const [name, file] of mitLicenses) {
    writeAsset(`licenses/${name}.txt`, fs.readFileSync(`node_modules/${name}/${file}`));
  }
  writeAsset('licenses/meshoptimizer.txt', fs.readFileSync('public/licenses/meshoptimizer.txt'));
  const gsap = JSON.parse(fs.readFileSync('node_modules/gsap/package.json', 'utf8'));
  writeAsset('licenses/GSAP.txt', `GSAP ${gsap.version} — © Webflow, Inc. All rights reserved.\n${gsap.license}\n`);
  fs.writeFileSync(path.join(work, 'asset-urls.json'), JSON.stringify(urls));
}

export function verifyReleaseSite() {
  const site = path.join(work, 'site');
  const listed = fs.readdirSync(staged, { recursive: true, withFileTypes: true })
    .filter((item) => item.isFile()).map((item) => path.relative(staged, path.join(item.parentPath, item.name)));
  const allowed = new Set(['index.html', ...listed]);
  for (const file of listed) {
    const bytes = fs.readFileSync(path.join(site, file));
    if (!bytes.equals(fs.readFileSync(path.join(staged, file)))) {
      throw new Error(`Production output differs from allowlist: ${file}`);
    }
  }
  for (const item of fs.readdirSync(site, { recursive: true, withFileTypes: true })) {
    if (!item.isDirectory()) {
      const file = path.relative(site, path.join(item.parentPath, item.name)).replaceAll('\\', '/');
      const bundle = /^assets\/(?:factory|workshop|vfx|three|CardNormalizer\.worker)-[\w-]{8}\.js$/.test(file)
        || /^assets\/workshop-[\w-]{8}\.css$/.test(file);
      if (!allowed.has(file.replaceAll('/', path.sep)) && !bundle) {
        throw new Error(`Unlisted production output: ${file}`);
      }
    }
  }
}
