import { defineConfig } from 'vitest/config';

// Live copilot evaluation only (npm run eval). The normal test run never includes it.
export default defineConfig({ test: { include: ['evals/**/*.eval.ts'], testTimeout: 3 * 60 * 60 * 1000 } });
