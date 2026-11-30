import {createBackend} from '@conciv/backend-defaults/backend'
import {composeEngine, type StartRigEngine} from './engine.js'

const LIVE_HARNESS = 'claude'

export function liveEngines(): StartRigEngine {
  return async (start) => {
    const composed = composeEngine(start)
    const engine = await createBackend({
      options: {...composed.options, harness: LIVE_HARNESS},
      root: start.directory,
      launchEditor: () => undefined,
      plugins: composed.plugins,
    })
    return {address: {apiBase: `http://127.0.0.1:${engine.port}`, token: engine.agentToken}, stop: engine.stop}
  }
}
