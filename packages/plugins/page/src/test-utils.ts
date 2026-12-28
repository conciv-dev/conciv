import type {Plugin} from '@conciv/frontend-plugin-api'
import type {Entry} from '@conciv/frontend-plugin-api/host'
import {builtins} from './builtins.js'
import type {createPageSessionGrouper, pageSessionEntry} from './client.js'

const [page] = builtins

export const pageTestPlugin: {
  readonly id: string
  readonly plugin: Plugin.Definition
  readonly windowEntry: NonNullable<Entry['windowEntry']>
  readonly builtin: boolean
  readonly server: boolean
  readonly toolGroup: {readonly entry: typeof pageSessionEntry; readonly createGrouper: typeof createPageSessionGrouper}
} = {...page, builtin: true}
