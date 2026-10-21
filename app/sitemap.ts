import type { MetadataRoute } from 'next';

const base = () => (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');

/** Pages publiques seulement : l'espace prestataire n'a rien à faire dans un moteur de recherche. */
export default function sitemap(): MetadataRoute.Sitemap {
  const pages: [string, number][] = [['', 1], ['/tarifs', 0.8], ['/inscription', 0.6], ['/mentions-legales', 0.2], ['/cgv', 0.2], ['/confidentialite', 0.2]];
  return pages.map(([path, priority]) => ({ url: `${base()}${path}`, changeFrequency: 'monthly', priority }));
}
