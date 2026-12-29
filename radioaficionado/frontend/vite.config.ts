/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** `npm run dev:fake` (dev server only): swaps Keycloak for a stub, to pair with the backend's `dev:fake`. */
const fakeKeycloak = (): Plugin => ({
  name: 'fake-keycloak',
  enforce: 'pre',
  apply: 'serve',
  resolveId(source) {
    if (!source.endsWith('/services/keycloak') && source !== './keycloak') return null;
    return fileURLToPath(new URL('./src/test/fakeKeycloak.ts', import.meta.url));
  },
});

export default defineConfig(({ mode }) => ({
  plugins: [react(), mode === 'fake' && fakeKeycloak()],
  base: '/radioaficionado/',
  server: {
    port: 5198,
    proxy: {
      // Shared app launcher (served by nginx in production): launcher/ dev server.
      '/launcher': {
        target: 'http://localhost:5195',
        changeOrigin: true,
      },
      '/radioaficionado/api': {
        target: 'http://127.0.0.1:3021',
        changeOrigin: true,
      },
      // Keycloak locally lives at the root, so strip the /keycloak prefix.
      '/keycloak': {
        target: 'http://localhost:8080',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/keycloak/, ''),
      },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
}));
