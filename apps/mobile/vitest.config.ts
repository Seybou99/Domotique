import { defineConfig } from 'vitest/config';

// Tests de la logique pure (client HTTP, appairage). Les composants React Native
// ne sont pas testés ici : ils demandent un environnement natif.
export default defineConfig({
  test: { include: ['test/**/*.test.ts'], environment: 'node' },
});
