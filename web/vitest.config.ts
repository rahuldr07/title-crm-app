import { defineConfig, mergeConfig } from 'vitest/config'
import vite from './vite.config'

export default mergeConfig(
  vite,
  defineConfig({
    test: {
      include: ['tests/repo/**/*.test.ts'],
      environment: 'node',
      fileParallelism: false,
    },
  }),
)
