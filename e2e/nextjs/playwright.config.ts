import {join} from 'node:path'
import {e2eConfig} from '@internal/e2e-utils/config'

const WEBPACK_DIST = '.next-webpack'

const WEBPACK_STATE = '.conciv-webpack'

const WEBPACK_HOME = join(import.meta.dirname, '.conciv-e2e-webpack')

const WEBPACK_SERVER_TIMEOUT = 420_000

export default await e2eConfig('nextjs', {
  dir: import.meta.dirname,
  pluginCopies: ['live-line', 'hook-boom'],
  runFolders: [WEBPACK_HOME, join(import.meta.dirname, WEBPACK_DIST), join(import.meta.dirname, WEBPACK_STATE)],
  command: (port) => `rm -rf .next && pnpm exec next dev --port ${port}`,
  alsoRun: {
    name: 'webpack',
    home: WEBPACK_HOME,
    stateRoot: WEBPACK_STATE,
    timeout: WEBPACK_SERVER_TIMEOUT,
    command: (port) => `rm -rf ${WEBPACK_DIST} ${WEBPACK_STATE} && pnpm exec next dev --webpack --port ${port}`,
    env: {
      CONCIV_E2E_DIST_DIR: WEBPACK_DIST,
      CONCIV_E2E_STATE_ROOT: WEBPACK_STATE,
      CONCIV_E2E_TSCONFIG: 'tsconfig.webpack.json',
    },
  },
})
