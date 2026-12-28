import {defineConfig, devices} from '@playwright/test'
import {e2ePort} from '@internal/e2e-utils/config'

const port = await e2ePort('docs-site')

const origin = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: 'test',
  workers: 1,
  timeout: 30_000,
  expect: {timeout: 10_000},
  reporter: process.env.GITHUB_ACTIONS ? [['line'], ['json', {outputFile: 'test-results.json'}]] : [['line']],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: origin,
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `pnpm --filter site exec vite preview --port ${port} --strictPort`,
    url: `${origin}/docs/playground`,
    reuseExistingServer: false,
    stdout: 'pipe',
    timeout: 180_000,
  },
})
