import { encode } from 'uqr';

export type PosterShape = 'post' | 'story' | 'print';
export const POSTER_SIZE: Record<PosterShape, [number, number]> = { post: [1080, 1350], story: [1080, 1920], print: [1240, 1754] };

export interface PosterWords {
  /** "Atlas Rent" */
  agency: string;
  /** "Dacia Duster" or "Rent a car in Casablanca" */
  title: string;
  price?: string;
  day: string;
  /** "Cars from" */
  before?: string;
  call: string;
  phone?: string | null;
  link: string;
}

/** The letters of the website. Their real names are made when the site is built. */
function siteFont(): string {
  const css = getComputedStyle(document.documentElement);
  return [css.getPropertyValue('--font-hanken'), css.getPropertyValue('--font-noto-arabic'), '"Segoe UI"', 'Arial', 'sans-serif'].map((f) => f.trim()).filter(Boolean).join(', ');
}
const CAR_SHAPE =
  'M3 22v-5.5c0-1.500 1-2.700 2.500-3L13 12l6-5.200C20.500 5.500 22.300 5 24.200 5h9.300c2.200 0 4 .7 5.500 2.200L43.500 12l9.500 1.500c1.800.3 3 1.800 3 3.600V22h-4.200a7 7 0 0 0-13.600 0H20.800a7 7 0 0 0-13.600 0zM17.500 12 22 8.300h5V12zM30 8.300h3.700c1.200 0 2.300.4 3.100 1.300L39 12h-9zM9.400 22a4.600 4.600 0 1 0 9.200 0a4.600 4.600 0 1 0-9.200 0M40.400 22a4.600 4.600 0 1 0 9.200 0a4.600 4.600 0 1 0-9.200 0';
let FONT = 'Arial, sans-serif';

/** A photo from another address must allow drawing; without it the picture is made without a photo. */
function load(src: string): Promise<HTMLImageElement | null> {
  return new Promise((done) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => done(img);
    img.onerror = () => done(null);
    // Another cache entry than the page: the page asked for the photo without permission to draw it.
    img.src = src + (src.includes('?') ? '&' : '?') + 'draw=1';
  });
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

/** The biggest letters that fit in the box. */
function fitText(ctx: CanvasRenderingContext2D, text: string, width: number, maxLines: number, from: number, weight = 800) {
  for (let size = from; size > 24; size -= 4) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    const lines = wrapText(ctx, text, width);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= width)) return { size, lines };
  }
  return { size: 24, lines: wrapText(ctx, text, width).slice(0, maxLines) };
}

/**
 * Draws the picture an agency posts on Instagram, Facebook or WhatsApp, or prints for its window:
 * the car on top, its price on a number plate, and a code that opens the website.
 */
export async function drawPoster(
  canvas: HTMLCanvasElement,
  shape: PosterShape,
  words: PosterWords,
  look: { color: string; photo?: string | null; logo?: string | null; rtl: boolean },
): Promise<void> {
  const [W, H] = POSTER_SIZE[shape];
  FONT = siteFont();
  const all = Object.values(words).join(' ');
  const [photo, logo] = await Promise.all([
    look.photo ? load(look.photo) : null,
    look.logo ? load(look.logo) : null,
    ...[600, 700, 800].map((w) => document.fonts?.load(`${w} 40px ${FONT}`, all).catch(() => [])),
  ]);
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const pad = Math.round(W * 0.066);
  const { rtl } = look;
  const start = rtl ? W - pad : pad;
  const end = rtl ? pad : W - pad;
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = look.color;
  ctx.fillRect(0, 0, W, H);

  // ── The photo fills the top, up to both edges.
  const photoH = Math.round(H * (shape === 'story' ? 0.5 : 0.54));
  if (photo) {
    const k = Math.max(W / photo.width, photoH / photo.height);
    const [sw, sh] = [W / k, photoH / k];
    ctx.drawImage(photo, (photo.width - sw) / 2, (photo.height - sh) / 2, sw, sh, 0, 0, W, photoH);
  } else {
    // No photo yet: the shape of a car instead of an empty box.
    ctx.fillStyle = 'rgba(255,255,255,.1)';
    ctx.fillRect(0, 0, W, photoH);
    ctx.save();
    const k = (W * 0.72) / 59;
    ctx.translate((W - 59 * k) / 2, photoH * 0.56 - 14 * k);
    ctx.scale(k, k);
    ctx.fillStyle = 'rgba(255,255,255,.3)';
    ctx.fill(new Path2D(CAR_SHAPE), 'evenodd');
    ctx.restore();
  }

  // ── The name of the agency, on a white label at the top.
  const label = 84;
  const { size: nameSize, lines } = fitText(ctx, words.agency, W - pad * 2 - label - 60, 1, 46, 700);
  ctx.font = `700 ${nameSize}px ${FONT}`;
  const nameW = ctx.measureText(lines[0]).width;
  const labelW = nameW + 56 + (logo ? label : 0);
  const top = shape === 'story' ? 150 : pad;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.roundRect(rtl ? start - labelW : start, top, labelW, label, 14);
  ctx.fill();
  if (logo) {
    const s = Math.min((label - 20) / logo.width, (label - 20) / logo.height);
    const [lw, lh] = [logo.width * s, logo.height * s];
    const x = rtl ? start - 10 - (label - 20) : start + 10;
    ctx.drawImage(logo, x + (label - 20 - lw) / 2, top + (label - lh) / 2, lw, lh);
  }
  ctx.fillStyle = '#16151d';
  ctx.textAlign = 'start';
  ctx.fillText(lines[0], start + (rtl ? -1 : 1) * (28 + (logo ? label - 16 : 0)), top + label / 2 + nameSize * 0.35);

  // ── The price plate sits on the line between photo and colour.
  ctx.fillStyle = '#fff';
  if (words.price) {
    const plateH = 124;
    ctx.font = `800 84px ${FONT}`;
    const priceW = ctx.measureText(words.price).width + 56;
    ctx.font = `700 34px ${FONT}`;
    const madW = ctx.measureText('MAD').width + 40;
    const dayW = ctx.measureText(words.day).width + 40;
    const beforeW = words.before ? ctx.measureText(words.before).width + 48 : 0;
    const w = beforeW + priceW + madW + dayW;
    const box = rtl ? start - w : start;
    const x = box + (rtl ? 0 : beforeW);
    const y = photoH - plateH / 2;
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#16151d';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.roundRect(box, y, w, plateH, 14);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    for (const line of [x + priceW, x + priceW + madW, ...(beforeW ? [rtl ? x + w - beforeW : x] : [])]) {
      ctx.moveTo(line, y);
      ctx.lineTo(line, y + plateH);
    }
    ctx.stroke();
    ctx.fillStyle = '#16151d';
    ctx.font = `800 84px ${FONT}`;
    ctx.fillText(words.price, x + priceW / 2, y + plateH / 2 + 30);
    ctx.font = `700 34px ${FONT}`;
    ctx.fillText('MAD', x + priceW + madW / 2, y + plateH / 2 + 12);
    ctx.fillText(words.day, x + priceW + madW + dayW / 2, y + plateH / 2 + 12);
    if (words.before) ctx.fillText(words.before, rtl ? x + w - beforeW / 2 : box + beforeW / 2, y + plateH / 2 + 12);
    ctx.restore();
  }

  // ── The code that opens the website, in the lower corner.
  const qr = encode(words.link, { ecc: 'M', border: 2 });
  const code = Math.round(W * (shape === 'print' ? 0.3 : 0.25));
  const cell = Math.floor(code / qr.size);
  const qrW = cell * qr.size;
  const foot = shape === 'story' ? 190 : pad;
  const qrX = rtl ? end : end - qrW;
  const qrY = H - foot - qrW;
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.roundRect(qrX, qrY, qrW, qrW, 14);
  ctx.fill();
  ctx.fillStyle = '#16151d';
  qr.data.forEach((row, y) => row.forEach((dark, x) => dark && ctx.fillRect(qrX + x * cell, qrY + y * cell, cell, cell)));

  // ── The words.
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'start';
  let y = photoH + (words.price ? 62 : 0) + 34;
  const room = qrY - y - 30;
  const title = fitText(ctx, words.title, W - pad * 2, room > 260 ? 3 : 2, shape === 'story' ? 116 : 96);
  ctx.font = `800 ${title.size}px ${FONT}`;
  for (const line of title.lines) {
    y += title.size * 1.08;
    ctx.fillText(line, start, y);
  }

  const side = W - pad * 2 - qrW - 40;
  let low = H - foot;
  if (words.phone) {
    ctx.font = `800 52px ${FONT}`;
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = rtl ? 'right' : 'left';
    ctx.fillText(words.phone, start, low);
    ctx.restore();
    low -= 74;
  }
  const call = fitText(ctx, words.call, side, 3, 40, 600);
  ctx.font = `600 ${call.size}px ${FONT}`;
  [...call.lines].reverse().forEach((line, i) => ctx.fillText(line, start, low - i * call.size * 1.25));
}

/** "carhub.codes/agency/atlas" is easier to read and to type than the full address. */
export const shortLink = (url: string) => url.replace(/^https?:\/\/(www\.)?/, '');
