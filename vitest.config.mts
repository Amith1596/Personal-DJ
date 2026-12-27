import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    include: ['src/**/*.test.ts', 'tests/unit/**/*.test.ts'],
    coverage: {
      include: ['src/studio/**/*.ts'],
      exclude: [
        '**/*.test.ts',
        '**/*.d.ts',
        // Need a real AudioContext. Playwright covers them by measuring the
        // exported file: tests/e2e/studio.spec.ts and studio-edit.spec.ts.
        'src/studio/audio/bake.ts',
        'src/studio/audio/player.ts',
        // Colours and class names only.
        'src/studio/ui/theme.ts',
      ],
      thresholds: { lines: 80 },
    },
  },
});
