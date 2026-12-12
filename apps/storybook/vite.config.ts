import path from 'node:path'
import {defineConfig} from 'vitest/config'
import {storybookTest} from '@storybook/addon-vitest/vitest-plugin'
import {playwright} from '@vitest/browser-playwright'
import {browserOptimizeDeps} from '@internal/vitest-config'
import {concivTest, STORYBOOK_SETUP} from '@internal/vitest-config/conciv-test'

const STORY_THEMES = [
  {name: 'storybook-light', theme: 'light'},
  {name: 'storybook-dark', theme: 'dark'},
  {name: 'storybook-light-terminal', theme: 'light terminal'},
  {name: 'storybook-dark-terminal', theme: 'dark terminal'},
]

export default defineConfig({
  plugins: [concivTest()],
  test: {
    coverage: {enabled: false},
    maxWorkers: 2,
    projects: STORY_THEMES.map(({name, theme}) => ({
      extends: true,
      plugins: [
        storybookTest({configDir: path.join(import.meta.dirname, 'src', 'storybook'), initialGlobals: {theme}}),
      ],
      optimizeDeps: {...browserOptimizeDeps(['@testing-library/dom']), force: true},
      test: {
        name,
        isolate: false,
        setupFiles: [STORYBOOK_SETUP],
        browser: {
          enabled: true,
          headless: true,
          provider: playwright({
            launchOptions: {
              channel: 'chromium',
              args: ['--disable-dev-shm-usage', '--js-flags=--max-old-space-size=4096'],
            },
            contextOptions: {reducedMotion: 'reduce'},
          }),
          instances: [{browser: 'chromium'}],
        },
      },
    })),
  },
})
