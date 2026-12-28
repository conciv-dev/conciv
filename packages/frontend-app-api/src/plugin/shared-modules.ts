import * as effect from './effect-namespace.js'
import * as zod from 'zod'
import * as solid from 'solid-js'
import * as solidWeb from 'solid-js/web'
import * as solidStore from 'solid-js/store'
import * as pluginApi from '@conciv/frontend-plugin-api'
import * as pluginApiPage from '@conciv/frontend-plugin-api/page'
import * as pluginApiGrab from '@conciv/frontend-plugin-api/grab'
import * as protocolRpc from '@conciv/protocol/schema/rpc'
import * as errors from '@conciv/errors'
import * as client from '@conciv/client'
import type {PluginModule} from '@conciv/frontend-plugin-api/host'

export const sharedModules = {
  effect,
  '@conciv/frontend-plugin-api': pluginApi,
  '@conciv/protocol/schema/rpc': protocolRpc,
  zod,
  '@conciv/errors': errors,
  'solid-js': solid,
  'solid-js/web': solidWeb,
  'solid-js/store': solidStore,
  '@conciv/client': client,
  '@conciv/frontend-plugin-api/page': pluginApiPage,
  '@conciv/frontend-plugin-api/grab': pluginApiGrab,
} satisfies Record<PluginModule, object> & {effect: typeof import('effect')}
