import { defineConfig } from 'vite';

export default defineConfig({
  resolve: {
    alias: {
      '@hexblade/engine': new URL('../packages/engine/src/index.ts', import.meta.url).pathname,
      '@hexblade/canvas': new URL('../packages/canvas/src/index.ts', import.meta.url).pathname,
    },
  },
});
