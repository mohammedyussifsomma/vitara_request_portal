import path from 'node:path';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: {
    jsx: 'automatic',
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  test: {
    environment: 'node',
    exclude: [
      ...configDefaults.exclude,
      ...(process.env.FIRESTORE_EMULATOR_HOST
        ? []
        : ['tests/firestore.rules.test.ts', 'tests/functions.emulator.test.ts']),
    ],
  },
});
