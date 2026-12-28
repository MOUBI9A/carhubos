import { readZone, type ReadDocument } from './mrz';

/**
 * Reads the lines at the bottom of a passport, or on the back of an identity card, from a photo.
 * Everything happens on the phone: the photo is never sent to CarHub or to anybody else.
 * The reading program (about 7 MB) is fetched the first time only, from our own website (public/ocr).
 */
export type ReadStep = 'getting-ready' | 'reading';

const FRAME = 40;

/**
 * The photo on a canvas `wide` pixels wide, turned by `quarter` quarter turns, and only the part from `top` (0–1) down.
 * A white frame goes around it: letters that touch the edge of a picture are read badly.
 */
function draw(photo: ImageBitmap, quarter: number, top: number, wide: number): HTMLCanvasElement {
  const turned = quarter % 2 === 1;
  const w = turned ? photo.height : photo.width;
  const h = turned ? photo.width : photo.height;
  const cut = Math.round(h * top);
  const scale = Math.min(2.5, wide / w);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale) + 2 * FRAME;
  canvas.height = Math.round((h - cut) * scale) + 2 * FRAME;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.beginPath();
  ctx.rect(FRAME, FRAME, canvas.width - 2 * FRAME, canvas.height - 2 * FRAME);
  ctx.clip();
  ctx.translate(FRAME, FRAME);
  ctx.scale(scale, scale);
  ctx.translate(0, -cut);
  ctx.translate(w / 2, h / 2);
  ctx.rotate((quarter * Math.PI) / 2);
  ctx.drawImage(photo, -photo.width / 2, -photo.height / 2);
  return canvas;
}

/** Straight first: the whole photo, then its lower part bigger and smaller. On its side only when nothing was found. */
const STRAIGHT = [[0, 0, 1700], [0, 0.45, 1700], [0, 0.45, 1150]] as const;
const ON_ITS_SIDE = [[1, 0, 1700], [3, 0, 1700]] as const;

export async function readIdPhoto(file: Blob, onStep?: (step: ReadStep) => void): Promise<ReadDocument | null> {
  onStep?.('getting-ready');
  const photo = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const [{ createWorker, PSM }, { simd }] = await Promise.all([import('tesseract.js'), import('wasm-feature-detect')]);
  const here = `${window.location.origin}/ocr`;
  const worker = await createWorker('eng', 1, {
    workerPath: `${here}/worker.min.js`,
    corePath: `${here}/${(await simd()) ? 'tesseract-core-simd-lstm.wasm.js' : 'tesseract-core-lstm.wasm.js'}`,
    langPath: here,
    gzip: true,
    workerBlobURL: false,
  });
  try {
    await worker.setParameters({ tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789<', tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    onStep?.('reading');
    // Each look reads a letter or two wrong, and not the same ones. The numbers have check digits, so several
    // looks together give a result that one look alone does not (lib/mrz.ts).
    const looks: string[] = [];
    let best: ReadDocument | null = null;
    for (const [quarter, top, wide] of [...STRAIGHT, ...ON_ITS_SIDE]) {
      if (quarter !== 0 && best) break;
      const { data } = await worker.recognize(draw(photo, quarter, top, wide));
      if (quarter !== 0) looks.length = 0;
      looks.push(data.text);
      best = readZone(looks) ?? best;
      // Two looks at least: the names have no check digit, so two looks must agree on them.
      if (best?.sure && looks.length >= 2) break;
    }
    return best;
  } finally {
    photo.close();
    await worker.terminate().catch(() => undefined);
  }
}
