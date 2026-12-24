import { defineConfig } from 'vitest/config';

// `npm run test:pg`: starts a throwaway PostgreSQL 15 via embedded-postgres (real binaries, no Docker).
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.integration.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 180_000,
    fileParallelism: false,
  },
});
