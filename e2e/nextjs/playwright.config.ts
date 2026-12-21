import {e2eConfig} from '@internal/e2e-utils/config'

export default await e2eConfig('nextjs', {
  dir: import.meta.dirname,
  pluginCopies: ['live-line', 'hook-boom'],
  command: (port) => `rm -rf .next && pnpm exec next dev --port ${port}`,
})
