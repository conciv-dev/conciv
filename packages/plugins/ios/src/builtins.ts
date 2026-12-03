import {Effect} from 'effect'
import type {Plugin} from '@conciv/frontend-plugin-api'
import type {GrabProvider} from '@conciv/grab'
import type {WidgetRpc} from '@conciv/protocol/widget'
import {makeNativeService} from './client.js'

type IosBuiltins = {
  readonly builtins: readonly {readonly id: string; readonly plugin: Plugin.Definition}[]
  readonly grabProvider: GrabProvider | undefined
  readonly apiBase: string
}

export function builtins(rpc: WidgetRpc) {
  return makeNativeService(rpc).pipe(
    Effect.map((native): IosBuiltins => ({
      builtins: native ? [{id: 'ios', plugin: {setup: native.setup}}] : [],
      grabProvider: native?.grabProvider,
      apiBase: window.location.origin,
    })),
  )
}
