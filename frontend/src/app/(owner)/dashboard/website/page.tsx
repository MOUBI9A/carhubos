"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { Copy, ExternalLink, Eye, ImagePlus, Loader2, MessageCircle, Trash2 } from 'lucide-react';
import { AgencyImage } from '@/components/ui/AgencyImage';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import api from '@/lib/api';
import { useToast } from '@/lib/contexts/ToastContext';
import { photoForm, shrinkPhoto } from '@/lib/photo';
import { shortLink } from '@/lib/poster';
import { addDays, autoAbout, autoTagline, CITIES, cityName, fill, SERVICE_WORD, SITE_COLOR } from '@/lib/site';
import { useDates } from '@/lib/useDates';
import { useTx } from '@/i18n/tx';
import { cn } from '@/lib/utils';
import { OwnAddress, type Door } from './OwnAddress';
import { ShareKit } from './ShareKit';
import { errorText, type Website } from './types';

const inputCls = 'w-full rounded-xl border border-hairline bg-surface px-4 py-3 text-base text-foreground outline-none transition-colors placeholder:text-text-faint focus:border-primary';

type Form = Pick<
  Website,
  'siteColor' | 'openDays' | 'openFrom' | 'openTo' | 'services'
> & Record<'slug' | 'city' | 'address' | 'businessPhone' | 'tagline' | 'about' | 'instagram' | 'facebook' | 'tiktok' | 'minAge' | 'licenseYears', string>;

const formOf = (s: Website): Form => ({
  slug: s.slug ?? '',
  city: s.city,
  address: s.address ?? '',
  businessPhone: s.businessPhone ?? '',
  tagline: s.tagline ?? '',
  about: s.about ?? '',
  siteColor: s.siteColor,
  openDays: s.openDays,
  openFrom: s.openFrom,
  openTo: s.openTo,
  services: s.services,
  minAge: s.minAge ? String(s.minAge) : '',
  licenseYears: s.licenseYears ? String(s.licenseYears) : '',
  instagram: s.instagram ?? '',
  facebook: s.facebook ?? '',
  tiktok: s.tiktok ?? '',
});

function Switch({ on, onChange, title, text, disabled }: { on: boolean; onChange: (on: boolean) => void; title: string; text: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={() => onChange(!on)} className="flex w-full items-center gap-4 rounded-xl p-1 text-start outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50">
      <span className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors', on ? 'bg-primary' : 'bg-text-faint/50')}>
        <span className={cn('absolute top-1 h-5 w-5 rounded-full bg-white transition-all', on ? 'start-6' : 'start-1')} />
      </span>
      <span><span className="block font-medium text-foreground">{title}</span><span className="block text-sm text-text-muted">{text}</span></span>
    </button>
  );
}

/** The website every agency gets by itself: look at it, change it, share it. */
export default function WebsitePage() {
  const tx = useTx();
  const locale = useLocale();
  const dates = useDates();
  const { showToast } = useToast();
  const [site, setSite] = useState<Website | null>(null);
  const [failed, setFailed] = useState(false);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [photoBusy, setPhotoBusy] = useState<'cover' | 'logo' | null>(null);
  /** Changes when the website changed, so the small preview loads again. */
  const [version, setVersion] = useState(1);
  const preview = useRef<HTMLIFrameElement>(null);
  const [door, setDoor] = useState<Door | null>(null);
  const slugNow = site?.slug;
  useEffect(() => {
    if (!slugNow) return;
    let live = true;
    // A new name gets its certificate now; until then the link on carhub.codes is shown.
    api.get<Door>('/website/domain', { timeout: 60_000 }).then(({ data }) => live && setDoor(data), () => undefined);
    return () => {
      live = false;
    };
  }, [slugNow]);

  const take = useCallback((data: Website) => {
    setSite(data);
    setForm(formOf(data));
    setVersion((v) => v + 1);
  }, []);
  const load = useCallback(() => {
    setFailed(false);
    api
      .get<Website>('/website')
      .then(({ data }) => take(data))
      .catch(() => setFailed(true));
  }, [take]);
  useEffect(load, [load]);

  const changed = useMemo(() => !!site && !!form && JSON.stringify(form) !== JSON.stringify(formOf(site)), [site, form]);
  useEffect(() => {
    if (!changed) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', stay);
    return () => window.removeEventListener('beforeunload', stay);
  }, [changed]);

  if (failed) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 text-center">
        <p className="font-semibold">{tx('Connection problem')}</p>
        <Button variant="outline" onClick={load}>{tx('Try again')}</Button>
      </div>
    );
  }
  if (!site || !form) {
    return <div className="space-y-6" aria-busy><Skeleton className="h-16 w-72 rounded-xl" /><Skeleton className="h-44 rounded-2xl" /><Skeleton className="h-96 rounded-2xl" /></div>;
  }

  const link = door?.address ?? `${window.location.origin}/agency/${site.slug}`;
  const set = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm((f) => f && { ...f, [key]: e.target.value });
  const toggle = <T,>(list: T[], item: T) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

  const patch = async (body: object, message: string) => {
    setSaving(true);
    try {
      const { data } = await api.patch<Website>('/website', body);
      take(data);
      showToast('success', tx(message), '');
    } catch (err) {
      showToast('danger', tx('Not saved'), tx(errorText(err, 'Check your internet and try again.')));
    } finally {
      setSaving(false);
    }
  };
  const save = () => {
    const { slug, minAge, licenseYears, openDays, ...rest } = form;
    const body = { ...rest, openDays: [...openDays].sort(), minAge: Number(minAge) || 0, licenseYears: Number(licenseYears) || 0 };
    return patch(slug.trim().toLowerCase() !== site.slug ? { ...body, slug: slug.trim().toLowerCase() } : body, 'Your website is up to date');
  };
  // A switch answers at once; what is still being typed stays in the form.
  const flip = async (body: Partial<Website>) => {
    try {
      const { data } = await api.patch<Website>('/website', body);
      setSite(data);
      setVersion((v) => v + 1);
      showToast('success', tx('Saved'), '');
    } catch (err) {
      showToast('danger', tx('Not saved'), tx(errorText(err, 'Check your internet and try again.')));
    }
  };
  const photo = async (kind: 'cover' | 'logo', file?: File) => {
    setPhotoBusy(kind);
    try {
      const { data } = file
        ? await api.post<Website>(`/website/photo/${kind}`, photoForm(await shrinkPhoto(file, kind === 'logo' ? 500 : 1800)), { timeout: 60_000 })
        : await api.delete<Website>(`/website/photo/${kind}`);
      setSite(data);
      setVersion((v) => v + 1);
      showToast('success', tx(file ? 'Photo saved' : 'Photo removed'), '');
    } catch (err) {
      showToast('danger', tx('Not saved'), tx(errorText(err, 'Check your internet and try again.')));
    } finally {
      setPhotoBusy(null);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      showToast('success', tx('Link copied'), '');
    } catch {
      window.prompt(tx('Copy the link'), link);
    }
  };

  const auto = { name: site.name, city: cityName(form.city, locale) };
  const photoPicker = (kind: 'cover' | 'logo', title: string, text: string) => {
    const url = kind === 'cover' ? site.coverUrl : site.logoUrl;
    return (
      <div className="flex items-center gap-4">
        <AgencyImage src={url} alt="" slot="empty" ratio={kind === 'cover' ? '3 / 2' : '1 / 1'} rounded="rounded-xl" className={cn('shrink-0', kind === 'cover' ? 'w-32' : 'w-20')} />
        <div>
          <p className="font-medium text-foreground">{title}</p>
          <p className="text-sm text-text-muted">{text}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <label className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold hover:bg-foreground/5 has-focus-visible:ring-2 has-focus-visible:ring-primary">
              {photoBusy === kind ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
              {url ? tx('Change the photo') : tx('Choose a photo')}
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                aria-label={title}
                disabled={!!photoBusy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) photo(kind, file);
                }}
              />
            </label>
            {url && <Button type="button" variant="ghost" size="sm" disabled={!!photoBusy} onClick={() => photo(kind)}><Trash2 className="h-4 w-4" />{tx('Remove')}</Button>}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-8 pb-28">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">{tx('My website')}</h1>
        <p className="mt-1.5 text-sm text-text-muted">{tx('Made by itself from your agency and your cars. Share the link everywhere.')}</p>
      </header>

      <Card className="!bg-primary text-primary-foreground">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="min-w-0">
            <p className="text-sm opacity-90">{site.siteOn ? tx('Your address') : tx('Your website is off')}</p>
            <p dir="ltr" className="mt-1 text-xl font-semibold [overflow-wrap:anywhere] sm:text-2xl rtl:text-right">{shortLink(link)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {[
              { icon: ExternalLink, text: 'Open', href: link },
              { icon: MessageCircle, text: 'Send on WhatsApp', href: `https://wa.me/?text=${encodeURIComponent(`${site.name}\n${link}`)}` },
            ].map((b) => (
              <a key={b.text} href={b.href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-white px-4 text-sm font-semibold text-[#1a1923] hover:bg-white/90"><b.icon className="h-4 w-4" />{tx(b.text)}</a>
            ))}
            <button type="button" onClick={copy} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/60 px-4 text-sm font-semibold hover:bg-white/10"><Copy className="h-4 w-4" />{tx('Copy the link')}</button>
          </div>
        </div>
        <dl className="mt-6 grid grid-cols-3 gap-4 border-t border-white/25 pt-5">
          {[
            [site.stats.visits, 'Visits in 30 days'],
            [site.stats.requests, 'Requests in 30 days'],
            [site.stats.cars, 'Cars on your website'],
          ].map(([n, text]) => (
            <div key={text}><dd className="text-2xl font-semibold tabular sm:text-3xl">{n}</dd><dt className="text-sm opacity-90">{tx(String(text))}</dt></div>
          ))}
        </dl>
      </Card>

      {(site.stats.waiting > 0 || site.stats.withPhoto < site.stats.cars || site.stats.cars === 0) && (
        <div className="grid gap-3 md:grid-cols-2">
          {site.stats.waiting > 0 && (
            <Link href="/dashboard/requests" className="rounded-2xl border border-warning/40 bg-warning/10 p-4 font-medium hover:border-warning">{fill(tx('Requests waiting for your answer: {n}'), { n: site.stats.waiting })}</Link>
          )}
          {site.stats.cars === 0 ? (
            <Link href="/dashboard/fleet?add=1" className="rounded-2xl border border-warning/40 bg-warning/10 p-4 font-medium hover:border-warning">{tx('Add your first car, so your website is not empty.')}</Link>
          ) : (
            site.stats.withPhoto < site.stats.cars && (
              <Link href="/dashboard/fleet" className="rounded-2xl border border-hairline bg-surface p-4 font-medium hover:border-primary">{fill(tx('Cars without a photo: {n}. A photo brings more clients.'), { n: site.stats.cars - site.stats.withPhoto })}</Link>
            )
          )}
        </div>
      )}

      {site.slug && <ShareKit site={site} link={link} />}

      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="space-y-8">
          <Card>
            <h2 className="text-lg font-semibold tracking-tight">{tx('The look')}</h2>
            <div className="mt-5 space-y-6">
              <div role="radiogroup" aria-label={tx('Colour')}>
                <p className="mb-2 text-sm font-medium">{tx('Colour')}</p>
                <div className="flex flex-wrap gap-3">
                  {Object.entries(SITE_COLOR).map(([key, c]) => (
                    <button key={key} type="button" role="radio" aria-checked={form.siteColor === key} aria-label={tx(c.word)} title={tx(c.word)} onClick={() => setForm({ ...form, siteColor: key })} className={cn('h-12 w-12 rounded-xl outline-none ring-offset-2 ring-offset-surface focus-visible:ring-2 focus-visible:ring-foreground', form.siteColor === key && 'ring-2 ring-foreground')} style={{ background: c.hex }} />
                  ))}
                </div>
              </div>
              {photoPicker('cover', tx('Big photo at the top'), tx('Your shop or your best car. Empty: we use a photo of your cars.'))}
              {photoPicker('logo', tx('Logo'), tx('Empty: we use the first letters of your name.'))}
              <label className="block text-sm font-medium">
                {tx('One sentence about you')}
                <input value={form.tagline} onChange={set('tagline')} maxLength={90} placeholder={fill(tx(autoTagline), auto)} className={cn(inputCls, 'mt-1.5')} />
              </label>
              <label className="block text-sm font-medium">
                {tx('About your agency')}
                <textarea value={form.about} onChange={set('about')} maxLength={1200} rows={5} placeholder={fill(tx(autoAbout), auto)} className={cn(inputCls, 'mt-1.5')} />
                <span className="mt-1 block text-sm font-normal text-text-muted">{tx('Empty: we write it for you, in the language of each visitor.')}</span>
              </label>
            </div>
          </Card>

          <Card>
            <h2 className="text-lg font-semibold tracking-tight">{tx('How to find you')}</h2>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <label className="block text-sm font-medium">
                {tx('City')}
                <input list="cities" value={form.city} onChange={set('city')} maxLength={60} className={cn(inputCls, 'mt-1.5')} />
                <datalist id="cities">{CITIES.map((c) => <option key={c} value={c} />)}</datalist>
              </label>
              <label className="block text-sm font-medium">
                {tx('Phone and WhatsApp')}
                <input type="tel" dir="ltr" value={form.businessPhone} onChange={set('businessPhone')} maxLength={30} placeholder="06 12 34 56 78" className={cn(inputCls, 'mt-1.5 rtl:text-right')} />
              </label>
              <label className="block text-sm font-medium sm:col-span-2">
                {tx('Address')}
                <input value={form.address} onChange={set('address')} maxLength={160} className={cn(inputCls, 'mt-1.5')} />
              </label>
              <div className="sm:col-span-2">
                <p className="mb-2 text-sm font-medium">{tx('Open days')}</p>
                <div className="flex flex-wrap gap-2">
                  {[1, 2, 3, 4, 5, 6, 7].map((d) => {
                    const yes = form.openDays.includes(d);
                    return <button key={d} type="button" aria-pressed={yes} onClick={() => setForm({ ...form, openDays: toggle(form.openDays, d) })} className={cn('min-h-11 min-w-14 rounded-xl border px-3 text-sm font-semibold', yes ? 'border-primary bg-primary/10 text-primary' : 'border-hairline text-text-muted hover:border-primary/60')}>{dates.weekday(addDays('2024-01-01', d - 1))}</button>;
                  })}
                </div>
              </div>
              <label className="block text-sm font-medium">{tx('Opens at')}<input type="time" value={form.openFrom} onChange={set('openFrom')} className={cn(inputCls, 'mt-1.5')} /></label>
              <label className="block text-sm font-medium">{tx('Closes at')}<input type="time" value={form.openTo} onChange={set('openTo')} className={cn(inputCls, 'mt-1.5')} /></label>
            </div>
          </Card>

          <Card>
            <h2 className="text-lg font-semibold tracking-tight">{tx('What you offer')}</h2>
            <div className="mt-5 grid gap-2 sm:grid-cols-2">
              {Object.entries(SERVICE_WORD).map(([key, word]) => (
                <label key={key} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-hairline px-4 py-2 has-checked:border-primary has-checked:bg-primary/5">
                  <input type="checkbox" checked={form.services.includes(key)} onChange={() => setForm({ ...form, services: toggle(form.services, key) })} className="h-5 w-5 accent-primary" />
                  {tx(word)}
                </label>
              ))}
            </div>
            <div className="mt-6 grid gap-5 sm:grid-cols-2">
              <label className="block text-sm font-medium">{tx('Youngest age of a client')}<input type="number" min={18} max={99} value={form.minAge} onChange={set('minAge')} placeholder={tx('We do not say')} className={cn(inputCls, 'mt-1.5')} /></label>
              <label className="block text-sm font-medium">{tx('Years of driving licence')}<input type="number" min={0} max={20} value={form.licenseYears} onChange={set('licenseYears')} placeholder={tx('We do not say')} className={cn(inputCls, 'mt-1.5')} /></label>
            </div>
          </Card>

          <Card>
            <h2 className="text-lg font-semibold tracking-tight">{tx('Your accounts')}</h2>
            <p className="mt-1 text-sm text-text-muted">{tx('Write the name of the account, or paste its link.')}</p>
            <div className="mt-5 grid gap-5 sm:grid-cols-3">
              {(['instagram', 'facebook', 'tiktok'] as const).map((k) => (
                <label key={k} className="block text-sm font-medium">{{ instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok' }[k]}<input dir="ltr" value={form[k]} onChange={set(k)} maxLength={160} placeholder="atlas.rent" className={cn(inputCls, 'mt-1.5')} /></label>
              ))}
            </div>
          </Card>

          <Card>
            <h2 className="text-lg font-semibold tracking-tight">{tx('Who can see it')}</h2>
            <div className="mt-4 space-y-3">
              <Switch on={site.siteOn} onChange={(siteOn) => flip({ siteOn })} title={tx('My website is on')} text={tx('Off: nobody can open it.')} />
              <Switch on={site.siteOn && site.marketOn} disabled={!site.siteOn} onChange={(marketOn) => flip({ marketOn })} title={tx('My free cars are also on the CarHub marketplace')} text={tx('More people see your cars. They ask you directly.')} />
            </div>
            <label className="mt-6 block text-sm font-medium">
              {tx('Web name')}
              <span className="mt-1.5 flex items-center rounded-xl border border-hairline bg-surface focus-within:border-primary" dir="ltr">
                <input value={form.slug} onChange={set('slug')} maxLength={40} autoCapitalize="none" spellCheck={false} className="min-w-0 flex-1 bg-transparent py-3 ps-4 text-base font-semibold outline-none" />
                <span className="pe-4 text-text-muted">.{door?.root ?? 'carhub.codes'}</span>
              </span>
              {form.slug !== site.slug && <span className="mt-1.5 block font-normal text-warning">{tx('Careful: the old link and the old pictures stop working.')}</span>}
            </label>
          </Card>

          {door && <OwnAddress door={door} onChange={setDoor} />}
        </div>

        <aside className="hidden xl:sticky xl:top-8 xl:block">
          <p className="mb-3 flex items-center gap-2 text-sm font-medium text-text-muted"><Eye className="h-4 w-4" />{tx('On a phone it looks like this')}</p>
          <div className="overflow-hidden rounded-[2rem] border-[10px] border-[#1a1923] bg-[#1a1923]">
            {site.siteOn && site.slug ? (
              <iframe ref={preview} key={version} src={`/agency/${site.slug}?preview=1`} title={tx('My website')} className="h-[40rem] w-full rounded-[1.4rem] bg-white" />
            ) : (
              <p className="grid h-[40rem] place-items-center px-8 text-center text-white">{tx('Your website is off')}</p>
            )}
          </div>
        </aside>
      </div>

      {changed && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-hairline bg-surface px-4 py-3 shadow-lg max-lg:bottom-16 lg:start-64">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-end gap-3">
            <p className="me-auto text-sm font-medium">{tx('You changed something.')}</p>
            <Button type="button" variant="ghost" onClick={() => setForm(formOf(site))} disabled={saving}>{tx('Cancel')}</Button>
            <Button type="button" onClick={save} isLoading={saving}>{tx('Save my website')}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
