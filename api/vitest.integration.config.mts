import { defineConfig } from 'vitest/config'

try {
  process.loadEnvFile('.env')
} catch {
  // sem .env: usa as variáveis do ambiente
}

export default defineConfig({
  test: {
    include: ['test/integration/**/*.test.ts'],
    fileParallelism: false,
    env: {
      DATABASE_URL: process.env.DATABASE_URL_TEST || '',
    },
  },
})
