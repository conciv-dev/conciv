import type {Engine} from '@conciv/backend/start'
import type {ConcivConfig} from '@conciv/types/config-types'
import {concivStateDir} from '@conciv/home/state-dir'
import {installConcivBinShim} from './bin-shim.js'
import {makeOpenInEditor} from './open-editor.js'
import {drainHostLogToEngine} from './host-log.js'

export type Builtins = {
  embedEntry?: string
  widgetPageDir?: string
}

export function makeEngineBooter(options: ConcivConfig, root: string, builtins: Builtins): () => Promise<Engine> {
  let booting: Promise<Engine> | null = null
  return () => {
    if (booting) return booting
    const stateRoot = options.stateRoot ?? root
    booting = Promise.resolve()
      .then(() => installConcivBinShim(concivStateDir(stateRoot)))
      .then(async (agentPath) => {
        const {start} = await import('@conciv/backend/start')
        const engine = await start({
          options,
          root,
          port: options.port === undefined ? undefined : {exact: options.port},
          launchEditor: makeOpenInEditor(root),
          widgetPageDir: builtins.widgetPageDir,
          devEndpointDir: options.devEndpointDir,
          homeDir: options.homeDir,
          childEnv: (corePort) => ({...process.env, PATH: agentPath, CONCIV_PORT: String(corePort)}),
        })
        return drainHostLogToEngine(options, root, engine)
      })
    return booting
  }
}
