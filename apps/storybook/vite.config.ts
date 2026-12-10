import path from 'node:path'
import {defineConfig} from 'vitest/config'
import {storybookTest} from '@storybook/addon-vitest/vitest-plugin'
import {playwright} from '@vitest/browser-playwright'
import {browserOptimizeDeps} from '@internal/vitest-config'
import {concivTest} from '@internal/vitest-config/conciv-test'

export default defineConfig({
  plugins: [concivTest()],
  test: {
    coverage: {enabled: false},
    projects: [
      {
        extends: true,
        plugins: [storybookTest({configDir: path.join(import.meta.dirname, 'src', 'storybook')})],
        optimizeDeps: {...browserOptimizeDeps(['@testing-library/dom']), force: true},
        test: {
          name: 'storybook',
          maxWorkers: 2,
          isolate: false,
          setupFiles: [path.join(import.meta.dirname, 'test', 'utils', 'screenshot-story.ts')],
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
            expect: {
              toMatchScreenshot: {
                comparatorName: 'pixelmatch',
                comparatorOptions: {allowedMismatchedPixels: 16},
                resolveScreenshotPath: ({testFileName, testName, arg, browserName, platform, ext}) =>
                  path.join(
                    import.meta.dirname,
                    '__screenshots__',
                    testFileName,
                    `${testName}-${arg}-${browserName}-${platform}${ext}`,
                  ),
                resolveDiffPath: ({testFileName, testName, arg, browserName, platform, ext}) =>
                  path.join(
                    import.meta.dirname,
                    '.vitest',
                    'screenshot-diffs',
                    testFileName,
                    `${testName}-${arg}-${browserName}-${platform}${ext}`,
                  ),
              },
            },
          },
        },
      },
    ],
  },
})
