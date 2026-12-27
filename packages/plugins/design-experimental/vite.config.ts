import {defineConfig, type UserConfig} from 'vite'
import {experimental} from '@conciv/frontend-plugin-api/vite'
import {concivTest} from '@internal/vitest-config/conciv-test'

export default defineConfig(async ({mode}): Promise<UserConfig> => ({
  plugins: [experimental(), concivTest({browser: true})],
  publicDir: false,
  test:
    mode === 'test'
      ? {browser: {commands: (await import('./test/utils/figma-design-sources.js')).figmaCommands()}}
      : undefined,
}))
