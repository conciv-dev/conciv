import type {PlainLog} from '@internal/log'
import type {SettingsScope, SettingsSnapshot} from '@conciv/protocol'
import type {ConcivClient} from '@conciv/client'
import type {EnableState} from './installed'
import {readEnableState} from './enable-state'
import {widgetPluginErrors} from '@conciv/errors'

const WHERE: {readonly scope: SettingsScope; readonly namespace: string} = {scope: 'global', namespace: 'plugin-enable'}

export function createManager({
  client,
  builtins,
  log,
}: {
  readonly client: ConcivClient
  readonly builtins: readonly string[]
  readonly log: PlainLog
}) {
  return {
    async setEnabled(id: string, enabled: boolean) {
      if (builtins.includes(id)) throw widgetPluginErrors.BUILTIN()
      await client.settings.set({...WHERE, key: id, value: enabled})
    },
    on(listener: (state: readonly EnableState[]) => void, failed?: (cause: unknown) => void) {
      const controller = new AbortController()
      follow(client, controller.signal, (snapshot) => listener(readEnableState(snapshot, log))).catch(
        (error: unknown) => {
          if (controller.signal.aborted) return
          log.error('following the plugin enable state failed', {action: 'plugins', cause: error})
          failed?.(error)
        },
      )
      return () => controller.abort()
    },
  }
}

async function follow(client: ConcivClient, signal: AbortSignal, listener: (snapshot: SettingsSnapshot) => void) {
  const stream = await client.settings.changes(WHERE, {signal})

  for await (const snapshot of stream) listener(snapshot)

  throw widgetPluginErrors.ENABLE_STREAM_ENDED()
}
