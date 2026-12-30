import terminal from './client.js'
import type {Plugin} from '@conciv/frontend-plugin-api'

export const builtins: readonly [{readonly id: string; readonly plugin: Plugin.Definition}] = [
  {id: 'terminal', plugin: terminal},
]
