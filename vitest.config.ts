import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json-summary'],
      include: ['src/lib/domain/**/*.ts', 'src/components/**/*.tsx'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/lib/domain/types.ts'],
      thresholds: {
        lines: 80,
        branches: 75,
        'src/lib/domain/**/*.ts': {
          lines: 90,
          branches: 85,
        },
      },
    },
  },
});
