import {readFile} from 'node:fs/promises'
import {Effect, Option} from 'effect'
import {z} from 'zod'
import {Log, Plugin} from '@conciv/backend-plugin-api/effect'
import type {Context} from '@conciv/backend-plugin-api/effect/plugin'
import type {RpcClient} from '@conciv/backend-plugin-api/effect/rpc'
import {Definition as PageDefinition} from '@conciv/protocol/page'
import type {SystemError} from '@conciv/protocol/schema/rpc'
import type {BrowserTabId} from '@conciv/types/chat-types'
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

function pageFailure(error: PageError) {
  const detail = error.message
  if (error.type === 'tab_gone') return viewportErrors.NO_RUNTIME({data: {detail}})
  if (error.type === 'failed' && NO_RUNTIME_CODES.includes(error.data.code))
    return viewportErrors.NO_RUNTIME({data: {detail}})
  return viewportErrors.PAGE({data: {detail}})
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

function findSession(ctx: Pick<Context, 'browserTabs'>, tabId: BrowserTabId) {
  return ctx.browserTabs.sessions().pipe(
    Effect.flatMap((sessions) =>
      Effect.findFirst(sessions, (sessionId) =>
        ctx.browserTabs.list(sessionId).pipe(Effect.map((listed) => listed.tabs.some((tab) => tab.id === tabId))),
      ),
    ),
    Effect.flatMap((found) =>
      Option.isSome(found)
        ? Effect.succeed(found.value)
        : Effect.fail(viewportErrors.NO_RUNTIME({data: {detail: `no session holds the browser tab ${tabId}`}})),
    ),
  )
}

function registerRpc(ctx: Pick<Context, 'rpc' | 'browserTabs'>, page: Dispatch) {
  return ctx.rpc.register(Viewport, {
    get: ({tabId}) =>
      findSession(ctx, tabId).pipe(
        Effect.flatMap((sessionId) => page.get({sessionId, tabId})),
        Effect.orDie,
      ),
    set: ({tabId, size}) =>
      findSession(ctx, tabId).pipe(
        Effect.flatMap((sessionId) => page.set({sessionId, tabId}, size)),
        Effect.orDie,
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
