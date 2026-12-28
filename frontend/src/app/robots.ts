import type { MetadataRoute } from 'next';
import { agencyAtThisAddress, origin } from '@/lib/site-server';

export default async function robots(): Promise<MetadataRoute.Robots> {
  const home = await agencyAtThisAddress();
  if (home) return { rules: { userAgent: '*', allow: '/', disallow: ['/api/'] }, sitemap: `${home.url}/sitemap.xml` };
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/dashboard', '/admin', '/agent', '/portal', '/onboarding', '/estimate-approval', '/sign/', '/review/', '/my/', '/offers/', '/verify-email', '/reset-password'] },
    sitemap: `${await origin()}/sitemap.xml`,
  };
}
