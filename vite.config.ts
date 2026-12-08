import { defineConfig } from 'vitest/config';

// GitHub Pages serves this repo at /tech-terminal/. Override with BASE=/ for a custom domain.
export default defineConfig({
  base: process.env.BASE ?? '/tech-terminal/',
  build: { target: 'es2022', sourcemap: true },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
