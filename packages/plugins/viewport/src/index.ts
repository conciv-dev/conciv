import {readFile} from 'node:fs/promises'
import {Effect} from 'effect'
import type {EvlogError} from 'evlog'
import {z} from 'zod'
import {Log, Plugin} from '@conciv/backend-plugin-api/effect'
import type {Context} from '@conciv/backend-plugin-api/effect/plugin'
import type {RpcClient} from '@conciv/backend-plugin-api/effect/rpc'
import {Definition as PageDefinition} from '@conciv/protocol/page'
import type {SystemError} from '@conciv/protocol/schema/rpc'
import {viewportErrors} from './errors/errors.js'
import {RESOLVED_RUNTIME_ID, RUNTIME_ID, claims, withRuntimeImport} from './inject.js'
import {Viewport, ViewportStateSchema, type Size} from './rpc.js'
import {info} from './skill.js'
import {register, type Dispatch, type Target} from './tools.js'

const GET_OPERATION = 'viewport.get'

const SET_OPERATION = 'viewport.set'

const RUNTIME_FILE = new URL('../dist/runtime-entry.js', import.meta.url)

const IDLE_RUNTIME = 'export {}\n'

const NO_RUNTIME_CODES = ['unsupported']

type PageError = Effect.Error<ReturnType<RpcClient<typeof PageDefinition, SystemError>['operate']>>

type Operation = {readonly name: string; readonly input: {readonly size?: Size | null}; readonly reading: boolean}

const FAILURE_NAMES: Readonly<Record<string, 'NO_RUNTIME' | 'PAGE_CLOSED' | 'PAGE'>> = {
  [viewportErrors.NO_RUNTIME.code]: 'NO_RUNTIME',
  [viewportErrors.PAGE_CLOSED.code]: 'PAGE_CLOSED',
  [viewportErrors.PAGE.code]: 'PAGE',
}

function pageFailure(error: PageError) {
  const detail = error.message
  if (error.type === 'tab_gone') return viewportErrors.PAGE_CLOSED({data: {detail}})
  if (error.type === 'failed' && NO_RUNTIME_CODES.includes(error.data.code))
    return viewportErrors.NO_RUNTIME({data: {detail}})
  return viewportErrors.PAGE({data: {detail}})
}

function failureDetail(error: EvlogError): {readonly detail: string} {
  const detail = error.data?.detail
  return {detail: typeof detail === 'string' ? detail : error.message}
}

function dispatch(ctx: Pick<Context, 'rpc'>): Dispatch {
  const page = ctx.rpc(PageDefinition)
  const operate = (target: Target, operation: Operation) =>
    page.operate({...target, name: operation.name, input: operation.input, reading: operation.reading}).pipe(
      Effect.mapError(pageFailure),
      Effect.flatMap((value) => {
        const state = ViewportStateSchema.safeParse(value)
        if (state.success) return Effect.succeed(state.data)
        return Effect.fail(viewportErrors.PAGE({data: {detail: z.prettifyError(state.error)}}))
      }),
    )
  return {
    get: (target) => operate(target, {name: GET_OPERATION, input: {}, reading: true}),
    set: (target, size) => operate(target, {name: SET_OPERATION, input: {size}, reading: false}),
  }
}

function registerRpc(ctx: Pick<Context, 'rpc'>, page: Dispatch) {
  return ctx.rpc.register(Viewport, {
    get: ({sessionId, tabId}, call) =>
      page
        .get({sessionId, tabId})
        .pipe(
          Effect.mapError((error) =>
            call.error(FAILURE_NAMES[error.code ?? ''] ?? 'PAGE', error.message, failureDetail(error)),
          ),
        ),
    set: ({sessionId, tabId, size}, call) =>
      page
        .set({sessionId, tabId}, size)
        .pipe(
          Effect.mapError((error) =>
            call.error(FAILURE_NAMES[error.code ?? ''] ?? 'PAGE', error.message, failureDetail(error)),
          ),
        ),
  })
}

const runtimeSource = Effect.tryPromise(() => readFile(RUNTIME_FILE, 'utf8')).pipe(
  Effect.catchCause((cause) =>
    Log.warn('the viewport runtime bundle is missing, so no page can be emulated', {cause}).pipe(
      Effect.as(IDLE_RUNTIME),
    ),
  ),
)

function hooks(source: Effect.Effect<string>) {
  return {
    resolveId: (id: string) => Effect.succeed(id === RUNTIME_ID ? RESOLVED_RUNTIME_ID : null),
    load: (id: string) => (id === RESOLVED_RUNTIME_ID ? source : Effect.succeed(null)),
    transform: (code: string, id: string) => Effect.succeed(claims(id) ? withRuntimeImport(code) : null),
  }
}

export default Plugin.define({
  id: 'viewport',
  effect: Effect.fn('Viewport.plugin')(function* (ctx: Context) {
    const page = dispatch(ctx)
    yield* register(ctx, page)
    yield* ctx.skill.transform((editor) => editor.add(info))
    yield* registerRpc(ctx, page).pipe(Effect.orDie)
    const source = yield* Effect.cached(runtimeSource)
    yield* ctx.bundler.transform((editor) => editor.add(hooks(source)))
  }),
})
