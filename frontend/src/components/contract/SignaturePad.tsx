"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import Pad from 'signature_pad';
import { useTx } from '@/i18n/tx';

const INK = '#16151d';
/** Wide enough to print well, small enough to send in one message. */
const MAX_WIDTH = 700;

export interface SignatureHandle {
  /** The drawing without the empty space around it, or null when nothing is drawn. */
  read: () => string | null;
}

function crop(canvas: HTMLCanvasElement): string | null {
  const { width, height } = canvas;
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, width, height).data;
  let [left, top, right, bottom] = [width, height, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (pixels[(y * width + x) * 4 + 3] > 20) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  // A dot is not a signature.
  if (right - left < 24 && bottom - top < 24) return null;
  const pad = 8;
  const w = right - left + 1;
  const h = bottom - top + 1;
  const k = Math.min(1, MAX_WIDTH / w);
  const out = document.createElement('canvas');
  out.width = Math.round(w * k) + pad * 2;
  out.height = Math.round(h * k) + pad * 2;
  const ctx = out.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(canvas, left, top, w, h, pad, pad, Math.round(w * k), Math.round(h * k));
  return out.toDataURL('image/png');
}

/** A white box to sign in with a finger, a pen or the mouse. */
export function SignaturePad({ ref, onChange }: { ref: Ref<SignatureHandle>; onChange: (drawn: boolean) => void }) {
  const tx = useTx();
  const canvas = useRef<HTMLCanvasElement>(null);
  const pad = useRef<Pad | null>(null);
  const [drawn, setDrawn] = useState(false);

  useImperativeHandle(ref, () => ({ read: () => (canvas.current && pad.current && !pad.current.isEmpty() ? crop(canvas.current) : null) }), []);

  useEffect(() => {
    const c = canvas.current!;
    const p = new Pad(c, { minWidth: 1, maxWidth: 3, penColor: INK });
    pad.current = p;
    let known = 0;
    // The phone turns, or the window changes: the drawing stays.
    const fit = () => {
      if (c.offsetWidth === known) return;
      known = c.offsetWidth;
      const lines = p.toData();
      const ratio = Math.max(window.devicePixelRatio || 1, 1);
      c.width = c.offsetWidth * ratio;
      c.height = c.offsetHeight * ratio;
      c.getContext('2d')!.scale(ratio, ratio);
      p.clear();
      p.fromData(lines);
    };
    const end = () => {
      setDrawn(true);
      onChange(true);
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(c);
    p.addEventListener('endStroke', end);
    return () => {
      watch.disconnect();
      p.removeEventListener('endStroke', end);
      p.off();
    };
    // The pad lives as long as the box; onChange only sets a state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clear = () => {
    pad.current?.clear();
    setDrawn(false);
    onChange(false);
  };

  return (
    <div>
      <div className="relative overflow-hidden rounded-2xl border-2 border-dashed border-border bg-white">
        <canvas ref={canvas} role="img" aria-label={tx('Box for the signature')} className="block h-48 w-full touch-none sm:h-56" />
        {!drawn && <p className="pointer-events-none absolute inset-x-6 bottom-9 border-b border-[#c9c6d2] pb-2 text-center text-sm text-[#6d6a77]">{tx('Sign here with your finger')}</p>}
      </div>
      <button type="button" onClick={clear} disabled={!drawn} className="mt-2 h-10 text-sm font-semibold text-primary hover:underline disabled:opacity-40">{tx('Start again')}</button>
    </div>
  );
}
