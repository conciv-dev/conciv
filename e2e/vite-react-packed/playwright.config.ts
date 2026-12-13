import {defineConfig} from '@playwright/test'
import {e2eConfig} from '@internal/e2e-utils/config'
import {PACKED_APP_DIR, PACKED_ROOT} from './test/packed-app-dir.ts'

export default defineConfig(
  await e2eConfig('vite-react-packed', {
    dir: import.meta.dirname,
    command: (port, coldStart) =>
      `pnpm --dir ${JSON.stringify(PACKED_APP_DIR)} exec vite --port ${port} --strictPort ${coldStart}`,
    runFolders: [PACKED_ROOT],
  }),
  {
    testDir: '../vite-react/test',
    testMatch: 'widget.spec.ts',
    grep: /the user opens a magic link to a hash route and the widget opens with no error on that route/,
  },
)
