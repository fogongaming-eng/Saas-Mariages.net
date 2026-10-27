import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  typescript: { ignoreBuildErrors: true },
  
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // PGlite (base locale) charge un module WebAssembly : il reste hors du bundle serveur.
  serverExternalPackages: ['@electric-sql/pglite', 'imapflow', 'mailparser', 'nodemailer'],
  poweredByHeader: false,
  devIndicators: false,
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

