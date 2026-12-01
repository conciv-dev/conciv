import {Effect, Exit, Scope} from 'effect'
import type {WidgetOutcome, WidgetRequest} from '@conciv/protocol/simulation'
import {servePorts} from './control-connection.js'
import * as SimulatedProvider from './backend/simulated-provider.js'
import {makeUiRouter, type Ask} from './backend/simulated-ui.js'

export type {Interface as Provider, ProviderResponseEvent} from './backend/simulated-provider.js'

export type InPageOptions = {
  readonly version: string
  readonly ask: (request: WidgetRequest, signal: AbortSignal) => Promise<WidgetOutcome>
}

export type InPage = {
  readonly provider: SimulatedProvider.Interface
  readonly connect: () => {readonly backend: MessagePort; readonly ui: MessagePort}
  readonly close: () => Promise<void>
}

export function simulateInPage(options: InPageOptions): InPage {
  const scope = Effect.runSync(Scope.make())
  const backend = Effect.runSync(SimulatedProvider.makeBackend(options.version).pipe(Scope.provide(scope)))
  const ask: Ask = (request) => Effect.tryPromise((signal) => options.ask(request, signal))
  const backendPorts = servePorts(backend.router, backend.close)
  const uiPorts = servePorts(makeUiRouter(ask, options.version), () => Effect.void)
  return {
    provider: backend.provider,
    connect: () => ({backend: backendPorts.connect(), ui: uiPorts.connect()}),
    close: async () => {
      await Promise.all([backendPorts.close(), uiPorts.close()])
      await Effect.runPromise(Scope.close(scope, Exit.void))
    },
  }
}
