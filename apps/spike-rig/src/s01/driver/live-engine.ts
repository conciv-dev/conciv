import {dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {start} from '@conciv/backend'
import type {StartRigEngine} from './engine.js'

const LIVE_HARNESS = 'claude'

const RIG_PLUGIN_PACKAGES = ['@internal/plugin-napl', '@internal/plugin-variant']

function packageDir(name: string): string {
  return dirname(fileURLToPath(import.meta.resolve(`${name}/package.json`)))
}

function rigPluginDirs(): string[] {
  return RIG_PLUGIN_PACKAGES.map(packageDir)
}

export function liveEngines(): StartRigEngine {
  return async ({directory}) => {
    const engine = await start({
      options: {harness: LIVE_HARNESS, plugins: rigPluginDirs()},
      root: directory,
      launchEditor: () => undefined,
    })
    return {address: {apiBase: `http://127.0.0.1:${engine.port}`, token: engine.agentToken}, stop: engine.stop}
  }
}
