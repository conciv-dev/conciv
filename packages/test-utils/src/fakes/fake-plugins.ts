import {ORPCError} from '@orpc/server'
import {notImplemented} from './fake-router.js'
import type {Call, FakeBundle, FakeEngineOptions, FakePluginCall, FakePluginInfo} from './fake-types.js'

const builtin = (id: string): FakePluginInfo => ({
  id,
  source: {type: 'builtin'},
  features: {server: true},
  state: {status: 'active'},
})

const BUILTINS_BEFORE: readonly FakePluginInfo[] = [
  builtin('conciv.skill'),
  builtin('conciv.tool.skill'),
  builtin('conciv.tool.server'),
]

const BUILTINS_AFTER: readonly FakePluginInfo[] = [
  builtin('conciv.config.skill'),
  builtin('conciv.config.agent'),
  builtin('conciv.page'),
]

type Publish = (type: string, data: Record<string, unknown>) => void

function noBundle(pluginId: string): never {
  throw new ORPCError('PLUGIN_NOT_FOUND', {
    message: 'no active plugin with a ./plugin-experimental bundle',
    data: {pluginId, message: `the fake engine serves no plugin bundle ${pluginId}`},
  })
}

function noChunk(pluginId: string, file: string): never {
  throw new ORPCError('PLUGIN_CHUNK_NOT_FOUND', {
    message: "no such chunk in the plugin's current build",
    data: {pluginId, file},
  })
}

export function createPlugins(
  options: Pick<FakeEngineOptions, 'plugins' | 'bundles'>,
  location: {readonly directory: string},
  unanswered: string[],
  publish: Publish,
) {
  const state: {bundles: readonly FakeBundle[]} = {bundles: options.bundles ?? []}
  const find = (id: string): FakeBundle | undefined => state.bundles.find((bundle) => bundle.info.id === id)
  const emit: FakePluginCall['emit'] = publish
  return {
    emit,
    setBundles: (bundles: readonly FakeBundle[]): void => {
      state.bundles = bundles
      publish('plugin.updated', {})
    },
    handlers: {
      invoke: ({rpcId, method, input}: {rpcId: string; method: string; input?: unknown}, call: Call): unknown => {
        const handler = options.plugins?.[rpcId]?.[method]
        if (handler === undefined) return notImplemented(`plugin.invoke ${rpcId}.${method}`, unanswered)
        return handler(input, {emit, signal: call.signal})
      },
      list: () => {
        const served = state.bundles.map((bundle) => bundle.info)
        const unserved = (builtins: readonly FakePluginInfo[]) =>
          builtins.filter((info) => !served.some((bundle) => bundle.id === info.id))
        return {location, data: [...unserved(BUILTINS_BEFORE), ...served, ...unserved(BUILTINS_AFTER)]}
      },
      experimental: async ({id}: {id: string}) => {
        const load = find(id)?.experimental ?? noBundle(id)
        return {location, data: await load()}
      },
      experimentalChunk: async ({id, file}: {id: string; file: string}) => {
        const bundle = find(id) ?? noBundle(id)
        const build = await (bundle.experimental ?? noBundle(id))()
        const chunks = await (bundle.chunk ?? (() => noChunk(id, file)))(file)
        return {location, data: {revision: build.revision, chunks}}
      },
    },
  }
}
