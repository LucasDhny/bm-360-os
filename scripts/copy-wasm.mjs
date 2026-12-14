import { copyFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, '..');
const targetDir = resolve(rootDir, 'public/wasm');
mkdirSync(targetDir, { recursive: true });

const assetsToCopy = [
  {
    src: resolve(rootDir, 'node_modules/sql.js/dist/sql-wasm-browser.wasm'),
    dest: resolve(targetDir, 'sql-wasm-browser.wasm'),
    label: 'sql-wasm-browser.wasm',
  },
  {
    src: resolve(rootDir, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs'),
    dest: resolve(targetDir, 'pdf.worker.min.mjs'),
    label: 'pdf.worker.min.mjs',
  },
];

let missingCount = 0;
for (const asset of assetsToCopy) {
  if (existsSync(asset.src)) {
    copyFileSync(asset.src, asset.dest);
    console.log(`[bm-360-os] Copied ${asset.label} to public/wasm/${asset.label}`);
  } else {
    console.error(`[bm-360-os] ERREUR CRITIQUE — Ressource locale introuvable : ${asset.src}`);
    missingCount += 1;
  }
}

if (missingCount > 0) {
  process.exit(1);
}
