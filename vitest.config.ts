import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@hexblade/engine': new URL('./packages/engine/src/index.ts', import.meta.url).pathname,
      '@hexblade/canvas': new URL('./packages/canvas/src/index.ts', import.meta.url).pathname,
    },
  },
  test: {
    include: ['packages/**/src/**/*.test.ts'],
  },
});
