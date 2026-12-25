import type { MetadataRoute } from 'next';
import { origin } from '@/lib/site-server';

export default async function robots(): Promise<MetadataRoute.Robots> {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/api/', '/dashboard', '/admin', '/agent', '/portal', '/onboarding', '/estimate-approval', '/sign/', '/verify-email', '/reset-password'] },
    sitemap: `${await origin()}/sitemap.xml`,
  };
}
