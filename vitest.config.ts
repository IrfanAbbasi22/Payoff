import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Same `@/` alias as tsconfig.json.
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    globals: true,
    environment: 'node',
    // .tsx tests render components; they opt into a DOM with a `// @vitest-environment happy-dom` comment.
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
  },
});
