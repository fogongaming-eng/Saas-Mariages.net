import type { MetadataRoute } from 'next';

const base = () => (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/', disallow: ['/dashboard', '/api/'] },
    sitemap: `${base()}/sitemap.xml`,
  };
}
