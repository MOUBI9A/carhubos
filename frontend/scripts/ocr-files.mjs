// The camera reads the lines at the bottom of a passport or an identity card on the phone itself
// (src/lib/read-id.ts). These are the files it needs. They are big and come from npm, so they are not
// kept in the code: this copies them into public/ocr before the site is built or started.
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'ocr');
const FILES = [
  ['tesseract.js/dist/worker.min.js', 'worker.min.js'],
  ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'tesseract-core-simd-lstm.wasm.js'],
  ['tesseract.js-core/tesseract-core-lstm.wasm.js', 'tesseract-core-lstm.wasm.js'],
  ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', 'eng.traineddata.gz'],
];

mkdirSync(out, { recursive: true });
for (const [from, name] of FILES) {
  const source = join(root, 'node_modules', from);
  const target = join(out, name);
  if (!existsSync(source)) {
    console.warn(`ocr-files: ${from} is missing. Reading an ID with the camera will say "type it".`);
    continue;
  }
  if (!existsSync(target) || statSync(target).size !== statSync(source).size) copyFileSync(source, target);
}
