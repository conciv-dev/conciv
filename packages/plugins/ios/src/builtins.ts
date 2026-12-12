import {Effect, Exit, Scope} from 'effect'
import type {Plugin} from '@conciv/frontend-plugin-api'
import type {GrabProvider} from '@conciv/grab'
import type {WidgetRpc} from '@conciv/protocol/widget'
import {makeNativeService} from './client.js'

type IosBuiltins = {
  readonly builtins: readonly {readonly id: string; readonly plugin: Plugin.Definition}[]
  readonly grabProvider: GrabProvider | undefined
  readonly apiBase: string
  readonly dispose: () => void
}

export function builtins(rpc: WidgetRpc): IosBuiltins {
  const scope = Effect.runSync(Scope.make())
  const native = Effect.runSync(makeNativeService(rpc).pipe(Scope.provide(scope)))
  return {
    builtins: native ? [{id: 'ios', plugin: {setup: native.setup}}] : [],
    grabProvider: native?.grabProvider,
    apiBase: window.location.origin,
    dispose: () => void Effect.runPromise(Scope.close(scope, Exit.void)),
  }
}
