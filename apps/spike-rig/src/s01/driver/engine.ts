import {dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import type {BackendOptions} from '@conciv/backend-defaults/backend'
import {defineVariantPlugin, type CaptureProvider} from '@internal/plugin-variant'

export type RigEngineStart = {directory: string; capture: CaptureProvider}

export type EngineAddress = {apiBase: string; token: string}

export type RigEngine = {address: EngineAddress; stop: () => Promise<void>}

export type StartRigEngine = (start: RigEngineStart) => Promise<RigEngine>

export type RigComposition = {options: BackendOptions['options']; plugins: NonNullable<BackendOptions['plugins']>}

const NAPL_PLUGIN_PACKAGE = '@internal/plugin-napl'

function packageDir(name: string): string {
  return dirname(fileURLToPath(import.meta.resolve(`${name}/package.json`)))
}

export function composeEngine(start: RigEngineStart): RigComposition {
  return {
    options: {plugins: [packageDir(NAPL_PLUGIN_PACKAGE)]},
    plugins: [defineVariantPlugin({capture: start.capture})],
  }
}
