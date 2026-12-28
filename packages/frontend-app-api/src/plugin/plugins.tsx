import {onCleanup, untrack} from 'solid-js'
import type {PluginOptions} from '@conciv/frontend-plugin-api'
import {useLog, type Entry} from '@conciv/frontend-plugin-api/host'
import type {BridgePluginExperimental, BridgePluginExperimentals} from './startup'
import type {ConcivClient} from '@conciv/client'
import {pluginDefinition, pluginModules} from './module'
import {
  createPluginExperimentalState,
  PLUGIN_EXPERIMENTAL_INITIAL_TIMEOUT_MS,
  transitionPluginExperimental,
  type LoadedPluginExperimental,
  type PluginExperimentalEffect,
  type PluginExperimentalEvent,
} from './plugin-experimental-machine'
import {widgetPluginErrors} from '@conciv/errors'

export type PluginExperimentalSource = {
  readonly pluginExperimentals: () => Promise<BridgePluginExperimentals>
  readonly on: (
    listener: (message: {readonly type: 'pluginExperimentals'} & BridgePluginExperimentals) => void,
  ) => () => void
}

export type PluginExperimental = {
  readonly definition: Entry
  readonly options: PluginOptions
  readonly client: () => ConcivClient | undefined
}

export function PluginExperimentalLoader(props: {
  source: PluginExperimentalSource
  client: () => ConcivClient | undefined
  onChange: (plugins: readonly PluginExperimental[], reserved: readonly string[]) => void
}) {
  const log = useLog()
  const client = () => props.client()
  const initial = createPluginExperimentalState()
  const machine = {state: initial.state}
  const queue: PluginExperimentalEvent[] = []
  let timer: ReturnType<typeof setTimeout> | undefined

  const dispatch = (event: PluginExperimentalEvent) => {
    queue.push(event)

    if (queue.length === 1) untrack(drain)
  }

  const drain = () => {
    const event = queue[0]

    if (!event) return

    try {
      const next = transitionPluginExperimental(machine.state, event)

      machine.state = next.state
      next.effects.forEach((effect) =>
        Promise.try(() => run(effect)).catch((cause: unknown) =>
          log.error({message: 'plugin experimental effect failed', action: 'plugin', error: cause}),
        ),
      )
    } finally {
      queue.shift()
    }

    drain()
  }

  const run = (effect: PluginExperimentalEffect) => {
    if (effect.type === 'fetch.initial')
      return void Promise.all([Promise.try(() => props.source.pluginExperimentals()), pluginModules()]).then(
        ([experimentals]) => dispatch({type: 'initial.resolved', attempt: effect.attempt, experimentals}),
        (cause: unknown) => dispatch({type: 'initial.failed', attempt: effect.attempt, cause}),
      )

    if (effect.type === 'timer.start') {
      clearTimeout(timer)
      timer = setTimeout(
        () => dispatch({type: 'timeout', attempt: effect.attempt}),
        PLUGIN_EXPERIMENTAL_INITIAL_TIMEOUT_MS,
      )

      return
    }

    if (effect.type === 'timer.stop') {
      clearTimeout(timer)
      timer = undefined

      return
    }

    if (effect.type === 'evaluate')
      return void Promise.all(effect.plugins.map((plugin) => evaluate(plugin, client))).then(
        (loaded) => dispatch({type: 'evaluated', attempt: effect.attempt, loaded}),
        (cause: unknown) => dispatch({type: 'evaluate.failed', attempt: effect.attempt, cause}),
      )

    if (effect.type === 'publish')
      return props.onChange(
        effect.plugins.map((plugin) => ({definition: plugin.definition, options: plugin.options, client})),
        effect.reserved,
      )

    log.error({message: 'failed to load plugin experimentals', action: 'plugin', error: effect.cause})
  }

  onCleanup(
    props.source.on((message) => {
      if (message.type === 'pluginExperimentals')
        dispatch({type: 'pushed', experimentals: {plugins: message.plugins, reserved: message.reserved}})
    }),
  )
  onCleanup(() => dispatch({type: 'disposed'}))
  initial.effects.forEach(run)

  return null
}

async function evaluate(
  plugin: BridgePluginExperimental,
  client: () => ConcivClient | undefined,
): Promise<LoadedPluginExperimental> {
  return {
    id: plugin.id,
    revision: plugin.revision,
    options: plugin.options,
    definition: await pluginDefinition(plugin.id, plugin, (file) => fetchChunks(client(), plugin.id, file)),
  }
}

function fetchChunks(client: ConcivClient | undefined, id: string, file: string) {
  if (!client) return Promise.reject(widgetPluginErrors.NO_ENGINE_CONNECTION({file, id}))

  return client.plugin.experimentalChunk({id, file}).then((result) => result.data.chunks)
}
