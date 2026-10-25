import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // PGlite (base locale) charge un module WebAssembly : il reste hors du bundle serveur.
  serverExternalPackages: ['@electric-sql/pglite', 'imapflow', 'mailparser', 'nodemailer'],
  poweredByHeader: false,
  devIndicators: false,
  // Développement seulement : essais depuis un téléphone ou l'émulateur Android du réseau local.
  // Toute autre origine est refusée par le serveur de développement.
  allowedDevOrigins: ['127.0.0.1', '10.*.*.*', '192.168.*.*', ...Array.from({ length: 16 }, (_, i) => `172.${16 + i}.*.*`), '*.local'],
  // Envois de fichiers par formulaire (modèle Word, import CSV) : 1 Mo par défaut, trop juste pour
  // un modèle avec logo. 4 Mo reste sous la limite des fonctions Vercel (4,5 Mo).
  experimental: { serverActions: { bodySizeLimit: '4mb' } },
  outputFileTracingRoot: path.resolve(__dirname),
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
        { key: 'Cross-Origin-Opener-Policy', value: 'same-origin-allow-popups' },
        // Pas d'intégration dans un autre site, pas de plugin, pas de changement de <base>.
        { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
        ...(process.env.NODE_ENV === 'production' ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }] : []),
      ],
    }, {
      // Pages et réponses personnelles : jamais gardées en cache partagé.
      source: '/(dashboard|api)/:path*',
      headers: [{ key: 'Cache-Control', value: 'private, no-store' }],
    }];
  },
};

export default nextConfig;
