import {Context, Effect, Layer, Schema} from 'effect'
import type {EvlogError} from 'evlog'
import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'
import type {RpcClient} from '@conciv/backend-plugin-api/effect/rpc'
import {Definition as PageDefinition} from '@conciv/protocol/page'
import type {SystemError} from '@conciv/protocol/schema/rpc'
import type * as Session from '@conciv/protocol/schema/session'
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

export interface DesignPageShape {
  readonly settle: (sessionId: Session.Id, timeout: number) => Effect.Effect<{readonly applied: boolean}, EvlogError>
  readonly measure: (sessionId: Session.Id, input: MeasureInput) => Effect.Effect<Measured, EvlogError>
  readonly shots: (sessionId: Session.Id, input: ShotsInput) => Effect.Effect<ShotsOutput, EvlogError>
  readonly pictures: (sessionId: Session.Id, input: PicturesInput) => Effect.Effect<PicturesOutput, EvlogError>
  readonly route: (sessionId: Session.Id) => Effect.Effect<RouteOutput, EvlogError>
}

const NO_PAGE_CODES = ['disconnected']

type PageError = Effect.Error<ReturnType<RpcClient<typeof PageDefinition, SystemError>['operate']>>

function noPage(cause: PageError): boolean {
  if (cause.type === 'tab_gone') return !cause.data.dispatched
  return cause.type === 'failed' && NO_PAGE_CODES.includes(cause.data.code)
}

export const DesignPage = Context.Service<DesignPageShape>('@conciv/plugin-design/DesignPage')

export const designPageLayer = (ctx: Pick<PluginContext, 'rpc' | 'browserTabs'>) =>
  Layer.sync(DesignPage)(() => {
    const page = ctx.rpc(PageDefinition)
    const failed = (cause: {readonly message: string}) => designErrors.PAGE({detail: cause.message})
    const operateFailed = (cause: PageError) => (noPage(cause) ? designErrors.NO_PAGE() : failed(cause))
    const served = () =>
      Effect.flatMap(ctx.browserTabs.list(), ({tabs}) => {
        const [tab] = tabs
        return tab === undefined ? Effect.fail(designErrors.NO_PAGE()) : Effect.succeed(tab)
      })
    type Payload = Parameters<typeof page.operate>[0]['input']
    const operate = <A, I>(sessionId: Session.Id, name: string, input: Payload, output: Schema.Codec<A, I>) =>
      Effect.gen(function* () {
        const tab = yield* served()
        const value = yield* page
          .operate({sessionId, tabId: tab.id, name, input, reading: true})
          .pipe(Effect.mapError(operateFailed))
        return yield* Schema.decodeUnknownEffect(output)(value).pipe(
          Effect.mapError((cause) =>
            designErrors.PAGE({detail: `the page answered ${name} with an unexpected shape: ${cause.message}`}),
          ),
        )
      })
    const service: DesignPageShape = {
      settle: (sessionId, timeout) =>
        served().pipe(
          Effect.flatMap((tab) => page['hmr.wait']({sessionId, tabId: tab.id, timeout}).pipe(Effect.mapError(failed))),
        ),
      measure: (sessionId, input) => operate(sessionId, MEASURE_OPERATION, input, Measured),
      shots: (sessionId, input) =>
        operate(sessionId, SHOTS_OPERATION, {...input, nodes: input.nodes.map((node) => ({...node}))}, ShotsOutput),
      pictures: (sessionId, input) =>
        operate(
          sessionId,
          PICTURES_OPERATION,
          {pictures: input.pictures.map((picture) => ({...picture}))},
          PicturesOutput,
        ),
      route: (sessionId) => operate(sessionId, ROUTE_OPERATION, {}, RouteOutput),
    }
    return service
  })
