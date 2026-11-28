import type { NextConfig } from 'next';

const config: NextConfig = {
  // Image Docker minimale : .next/standalone contient seulement ce qui sert à l'exécution.
  output: 'standalone',
  poweredByHeader: false,
};

export default config;
