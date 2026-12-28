"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocale } from 'next-intl';
import { useFormatter } from '@/i18n/format';
import { Check, Copy, Download } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import api from '@/lib/api';
import { loadTexts, translate } from '@/i18n/tx';
import { useTx } from '@/i18n/tx';
import { autoTagline, cityName, fill, showPhone, siteColor, type MarketCar, type MarketResult } from '@/lib/site';
import { drawPoster, POSTER_SIZE, shortLink, type PosterShape } from '@/lib/poster';
import { cn } from '@/lib/utils';
import type { Website } from './types';

const SHAPES: { shape: PosterShape; word: string; use: string }[] = [
  { shape: 'post', word: 'Post', use: 'Instagram, Facebook' },
  { shape: 'story', word: 'Story', use: 'WhatsApp, Instagram' },
  { shape: 'print', word: 'To print', use: 'A4' },
];
const LANGS = [
  { code: 'fr', word: 'Français' },
  { code: 'ar', word: 'العربية' },
  { code: 'en', word: 'English' },
];

/** Pictures and words that are ready to post. */
export function ShareKit({ site, link }: { site: Website; link: string }) {
  const tx = useTx();
  const locale = useLocale();
  const format = useFormatter();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [cars, setCars] = useState<MarketCar[]>([]);
  const [shape, setShape] = useState<PosterShape>('post');
  const [lang, setLang] = useState<string>(locale);
  const [carId, setCarId] = useState('');
  const [copied, setCopied] = useState(false);
  const [drawing, setDrawing] = useState(true);

  useEffect(() => {
    if (!site.slug) return;
    let live = true;
    api
      .get<MarketResult>(`/public/sites/${site.slug}/cars`)
      .then(({ data }) => live && setCars(data.items))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [site.slug]);

  // The picture can be in another language than the page: its words are fetched when it is chosen.
  const [ready, setReady] = useState('');
  useEffect(() => {
    let live = true;
    void loadTexts(lang).then(() => live && setReady(lang));
    return () => {
      live = false;
    };
  }, [lang]);

  const car = cars.find((c) => c.id === carId);
  const words = useMemo(() => {
    const t = (text: string) => translate(text, lang);
    const city = cityName(site.city, lang);
    const url = car ? `${link}/${car.id}` : link;
    const price = car?.pricePerDay ?? site.fromPrice ?? undefined;
    const title = car ? `${car.brand} ${car.model}` : site.tagline || fill(t(autoTagline), { city });
    const money = price ? format.number(price) : undefined;
    return {
      poster: {
        agency: site.name,
        title,
        price: money,
        day: t('day'),
        before: car ? undefined : price ? t('Cars from') : undefined,
        call: t('Scan the code to see the cars and ask for one.'),
        phone: site.businessPhone && showPhone(site.businessPhone),
        link: url,
      },
      text: [
        car ? fill(t('{car} to rent in {city}'), { car: title, city }) : `${site.name}: ${title}`,
        money ? fill(t(car ? '{price} MAD per day' : 'From {price} MAD per day'), { price: money }) : '',
        t('See if it is free and ask for it in one minute:'),
        url,
        site.businessPhone ? `${t('Phone')}: ${showPhone(site.businessPhone)}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
      photo: car?.photos[0] ?? site.coverUrl ?? [...cars].sort((a, b) => a.pricePerDay - b.pricePerDay).find((c) => c.photos[0])?.photos[0],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `ready` says that the words of `lang` have arrived
  }, [lang, ready, car, cars, link, site, format]);

  useEffect(() => {
    if (!canvas.current) return;
    let live = true;
    setDrawing(true);
    // Drawn beside the page first, so an older drawing can never land on a newer one.
    const paper = document.createElement('canvas');
    drawPoster(paper, shape, words.poster, { color: siteColor(site.siteColor), photo: words.photo, logo: site.logoUrl, rtl: lang === 'ar' }).then(() => {
      const target = canvas.current;
      if (!live || !target) return;
      target.width = paper.width;
      target.height = paper.height;
      target.getContext('2d')!.drawImage(paper, 0, 0);
      setDrawing(false);
    });
    return () => {
      live = false;
    };
  }, [shape, words, site.siteColor, site.logoUrl, lang]);

  const download = () =>
    canvas.current?.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${site.slug}-${car ? `${car.brand}-${car.model}-`.replace(/\s+/g, '-').toLowerCase() : ''}${shape}-${lang}.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }, 'image/png');
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(words.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt(tx('Copy the text'), words.text);
    }
  };

  const [w, h] = POSTER_SIZE[shape];
  const choice = (active: boolean) => cn('min-h-11 rounded-xl border px-4 py-2 text-start text-sm font-semibold transition-colors', active ? 'border-primary bg-primary/10 text-primary' : 'border-hairline hover:border-primary/60');

  return (
    <Card>
      <h2 className="text-lg font-semibold tracking-tight text-foreground">{tx('Pictures for social media')}</h2>
      <p className="mt-1 text-sm text-text-muted">{tx('Choose, download, post. The code on the picture opens your website.')}</p>
      <div className="mt-6 grid gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,18rem)]">
        <div className="space-y-6">
          <div>
            <p className="mb-2 text-sm font-medium">{tx('Which picture?')}</p>
            <div className="flex flex-wrap gap-2">
              {SHAPES.map((s) => (
                <button key={s.shape} type="button" aria-pressed={shape === s.shape} onClick={() => setShape(s.shape)} className={choice(shape === s.shape)}>
                  {tx(s.word)} <span className="block text-xs font-normal text-text-muted">{s.use}</span>
                </button>
              ))}
            </div>
          </div>
          <label className="block text-sm font-medium">
            {tx('Which car?')}
            <select value={carId} onChange={(e) => setCarId(e.target.value)} className="mt-2 h-12 w-full rounded-xl border border-hairline bg-surface px-4 text-base font-normal outline-none focus:border-primary">
              <option value="">{tx('My whole agency')}</option>
              {cars.map((c) => <option key={c.id} value={c.id}>{`${c.brand} ${c.model} ${c.year}, ${format.number(c.pricePerDay)} ${tx('MAD')}`}</option>)}
            </select>
          </label>
          <div>
            <p className="mb-2 text-sm font-medium">{tx('Language')}</p>
            <div className="flex flex-wrap gap-2">
              {LANGS.map((l) => <button key={l.code} type="button" aria-pressed={lang === l.code} onClick={() => setLang(l.code)} className={choice(lang === l.code)}>{l.word}</button>)}
            </div>
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">{tx('Text for your post')}</p>
            <p dir={lang === 'ar' ? 'rtl' : 'ltr'} className="whitespace-pre-line rounded-xl bg-surface-raised p-4 text-sm leading-relaxed [overflow-wrap:anywhere]">{words.text}</p>
            <Button type="button" variant="outline" size="sm" className="mt-3" onClick={copy}>
              {copied ? <Check className="h-4 w-4 text-success" /> : <Copy className="h-4 w-4" />}{copied ? tx('Copied') : tx('Copy the text')}
            </Button>
          </div>
        </div>
        <div>
          <canvas ref={canvas} role="img" aria-label={`${words.poster.agency}, ${words.poster.title}`} style={{ aspectRatio: `${w} / ${h}` }} className={cn('w-full rounded-xl bg-surface-raised ring-1 ring-hairline transition-opacity', drawing && 'opacity-40')} />
          <Button type="button" className="mt-4 w-full" onClick={download} disabled={drawing}><Download className="h-4 w-4" />{tx('Download the picture')}</Button>
          <p className="mt-2 text-center text-xs text-text-muted" dir="ltr">{shortLink(words.poster.link)}</p>
        </div>
      </div>
    </Card>
  );
}
