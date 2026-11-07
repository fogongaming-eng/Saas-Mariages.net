import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // PGlite (base locale) charge un module WebAssembly : il reste hors du bundle serveur.
  serverExternalPackages: ['@electric-sql/pglite', 'imapflow', 'mailparser', 'nodemailer', 'resend'],
  poweredByHeader: false,
  // Le tableur intégré envoie le contenu modifié d'un classeur (jusqu'à 60 000 cellules) : au-delà du 1 Mo par défaut.
  experimental: { serverActions: { bodySizeLimit: '8mb' } },
  devIndicators: false,
  // Aumatly s'ouvre aussi depuis les autres appareils de l'équipe, par l'adresse de l'ordinateur sur le réseau local
  // (le lanceur sert la version de développement) : adresses privées et noms « .local » seulement.
  allowedDevOrigins: ['*.local', '192.168.*.*', '10.*.*.*', ...Array.from({ length: 16 }, (_, index) => `172.${16 + index}.*.*`)],
  outputFileTracingRoot: path.resolve(__dirname),
  async headers() {
    return [{
      source: '/:path*',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Frame-Options', value: 'DENY' },
      ],
    }];
  },
};

export default nextConfig;
