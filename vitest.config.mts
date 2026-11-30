import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// Charge .env en local pour les tests d'intégration (inexistant en CI : variables d'environnement).
try {
  process.loadEnvFile('.env');
} catch {
  // pas de .env
}

// Les tests d'intégration (base réelle) ne tournent qu'avec `pnpm test:integration`.
const integration = process.env.INTEGRATION === '1';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}', 'tests/unit/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
    exclude: [
      'node_modules',
      '.next',
      'prototype',
      ...(integration ? [] : ['**/*.integration.test.{ts,tsx}']),
    ],
  },
});
