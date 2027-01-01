import type {EnableState} from './installed'
import {readEnableState} from './enable-state'
import type {ConcivClient} from '@conciv/client'
import {widgetPluginErrors} from '@conciv/errors'
import type {SettingsScope} from '@conciv/protocol'
import {useLog} from '@conciv/frontend-plugin-api/host'

const WHERE: {readonly scope: SettingsScope; readonly namespace: string} = {scope: 'global', namespace: 'plugin-enable'}

export function createManager(client: ConcivClient, builtins: readonly string[]) {
  const log = useLog()
  return {
    async setEnabled({id, enabled}: EnableState, signal: AbortSignal) {
      if (builtins.includes(id)) throw widgetPluginErrors.BUILTIN()
      await client.settings.set({...WHERE, key: id, value: enabled}, {signal})
    },
    async follow(signal: AbortSignal, listener: (state: readonly EnableState[]) => void) {
      const stream = await client.settings.changes(WHERE, {signal})
      for await (const snapshot of stream) {
        if (signal.aborted) return
        listener(readEnableState(snapshot, log))
      }
      throw widgetPluginErrors.ENABLE_STREAM_ENDED()
    },
  }
}
