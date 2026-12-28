import type {Plugin} from '@conciv/frontend-plugin-api'
import type {Entry} from '@conciv/frontend-plugin-api/host'
import {installReactBridge} from './react.js'
import {createPageSessionGrouper, pageSessionEntry} from './client.js'

type PageBuiltin = {
  readonly id: string
  readonly plugin: Plugin.Definition
  readonly windowEntry: NonNullable<Entry['windowEntry']>
  readonly server: boolean
  readonly toolGroup: {readonly entry: typeof pageSessionEntry; readonly createGrouper: typeof createPageSessionGrouper}
}

export const builtins: readonly [PageBuiltin] = [
  {
    id: 'conciv.page',
    plugin: {enforce: 'pre', beforeRegister: installReactBridge},
    windowEntry: () => import('./renderer.js'),
    server: true,
    toolGroup: {entry: pageSessionEntry, createGrouper: createPageSessionGrouper},
  },
]
