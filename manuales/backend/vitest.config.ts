import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Real-Postgres tests are opt-in: `npm run test:pg` (vitest.pg.config.ts).
    exclude: ['**/node_modules/**', 'src/**/*.integration.test.ts'],
  },
});
