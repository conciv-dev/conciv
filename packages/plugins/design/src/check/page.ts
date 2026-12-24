import {Context, Effect, Layer, Schema} from 'effect'
import type {EvlogError} from 'evlog'
import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'
import type {RpcClient} from '@conciv/backend-plugin-api/effect/rpc'
import {Definition as PageDefinition} from '@conciv/protocol/page'
import type {SystemError} from '@conciv/protocol/schema/rpc'
import type * as Session from '@conciv/protocol/schema/session'
import type {BrowserTabId} from '@conciv/types/chat-types'
import {designErrors} from '../errors/errors.js'
import {
  MEASURE_OPERATION,
  Measured,
  PICTURES_OPERATION,
  PicturesOutput,
  type PicturesInput,
  ROUTE_OPERATION,
  RouteOutput,
  SHOTS_OPERATION,
  ShotsOutput,
  type MeasureInput,
  type ShotsInput,
} from '../model/live.js'

export type DesignTarget = {readonly sessionId: Session.Id; readonly tabId: BrowserTabId}

export interface DesignPageShape {
  readonly settle: (target: DesignTarget, timeout: number) => Effect.Effect<{readonly applied: boolean}, EvlogError>
  readonly measure: (target: DesignTarget, input: MeasureInput) => Effect.Effect<Measured, EvlogError>
  readonly shots: (target: DesignTarget, input: ShotsInput) => Effect.Effect<ShotsOutput, EvlogError>
  readonly pictures: (target: DesignTarget, input: PicturesInput) => Effect.Effect<PicturesOutput, EvlogError>
  readonly route: (target: DesignTarget) => Effect.Effect<RouteOutput, EvlogError>
}

const NO_PAGE_CODES = ['disconnected']

type PageError = Effect.Error<ReturnType<RpcClient<typeof PageDefinition, SystemError>['operate']>>

function noPage(cause: PageError): boolean {
  if (cause.type === 'tab_gone') return !cause.data.dispatched
  return cause.type === 'failed' && NO_PAGE_CODES.includes(cause.data.code)
}

export const DesignPage = Context.Service<DesignPageShape>('@conciv/plugin-design/DesignPage')

export const designPageLayer = (ctx: Pick<PluginContext, 'rpc'>) =>
  Layer.sync(DesignPage)(() => {
    const page = ctx.rpc(PageDefinition)
    const failed = (cause: {readonly message: string}) => designErrors.PAGE({detail: cause.message})
    const operateFailed = (cause: PageError) => (noPage(cause) ? designErrors.NO_PAGE() : failed(cause))
    type Payload = Parameters<typeof page.operate>[0]['input']
    const operate = <A, I>(target: DesignTarget, name: string, input: Payload, output: Schema.Codec<A, I>) =>
      Effect.gen(function* () {
        const value = yield* page
          .operate({sessionId: target.sessionId, tabId: target.tabId, name, input, reading: true})
          .pipe(Effect.mapError(operateFailed))
        return yield* Schema.decodeUnknownEffect(output)(value).pipe(
          Effect.mapError((cause) =>
            designErrors.PAGE({detail: `the page answered ${name} with an unexpected shape: ${cause.message}`}),
          ),
        )
      })
    const service: DesignPageShape = {
      settle: (target, timeout) =>
        page['hmr.wait']({sessionId: target.sessionId, tabId: target.tabId, timeout}).pipe(Effect.mapError(failed)),
      measure: (target, input) => operate(target, MEASURE_OPERATION, input, Measured),
      shots: (target, input) =>
        operate(target, SHOTS_OPERATION, {...input, nodes: input.nodes.map((node) => ({...node}))}, ShotsOutput),
      pictures: (target, input) =>
        operate(
          target,
          PICTURES_OPERATION,
          {pictures: input.pictures.map((picture) => ({...picture}))},
          PicturesOutput,
        ),
      route: (target) => operate(target, ROUTE_OPERATION, {}, RouteOutput),
    }
    return service
  })
