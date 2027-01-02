import {makeNativeService} from './client.js'
import type {GrabProvider} from '@conciv/grab'
import type {WidgetRpc} from '@conciv/protocol/widget'
import type {Plugin} from '@conciv/frontend-plugin-api'

type IosBuiltins = {
  readonly builtins: readonly {readonly id: string; readonly plugin: Plugin.Definition}[]
  readonly grabProvider: GrabProvider | undefined
  readonly apiBase: string
}

export function builtins(rpc: WidgetRpc, signal: AbortSignal): IosBuiltins {
  const native = makeNativeService(rpc, signal)
  return {
    builtins: native ? [{id: 'ios', plugin: {setup: native.setup}}] : [],
    grabProvider: native?.grabProvider,
    apiBase: window.location.origin,
  }
}
