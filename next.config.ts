import type { NextConfig } from 'next';

const config: NextConfig = {
  // Image Docker minimale : .next/standalone contient seulement ce qui sert à l'exécution.
  output: 'standalone',
  poweredByHeader: false,
  // Développement : autoriser 127.0.0.1 (sinon les ressources de dev, donc l'hydratation, sont bloquées).
  allowedDevOrigins: ['127.0.0.1'],
  // En-têtes de sécurité (Caddy ajoute HSTS). Pas de CSP stricte sur les scripts : Next.js en injecte en ligne.
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=()',
          },
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'",
          },
        ],
      },
    ];
  },
};

export default config;
