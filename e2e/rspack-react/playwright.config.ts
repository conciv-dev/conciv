import {e2eConfig} from '@internal/e2e-utils/config'

export default await e2eConfig('rspack-react', {
  dir: import.meta.dirname,
  pluginCopies: ['live-line', 'hook-boom'],
  command: (port) => `pnpm exec rspack serve --port ${port}`,
})
