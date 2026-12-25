import type { AgencySite } from '@/lib/site';

const NETS = [
  { key: 'instagram', name: 'Instagram', url: 'https://www.instagram.com/' },
  { key: 'facebook', name: 'Facebook', url: 'https://www.facebook.com/' },
  { key: 'tiktok', name: 'TikTok', url: 'https://www.tiktok.com/@' },
] as const;

/** Names, not logos: they read the same for everybody. */
export function SocialLinks({ site }: { site: Pick<AgencySite, 'instagram' | 'facebook' | 'tiktok'> }) {
  return NETS.filter((n) => site[n.key]).map((n) => (
    <a key={n.key} href={`${n.url}${encodeURIComponent(site[n.key]!)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-xl border border-border bg-surface px-4 text-sm font-semibold hover:border-primary">
      {n.name}
    </a>
  ));
}
