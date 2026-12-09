import {causeFrom, widgetErrors} from '@conciv/errors'
import {consoleWrite, startWidgetLog, type WidgetLog} from '@internal/log/client'
import type {EvlogWrite} from '@internal/log'
import {Cause, Deferred, Effect, Exit, Fiber, Option, Ref, Scope} from 'effect'
import type {EngineConnectionTimings} from '@conciv/client'
import type {GrabProvider} from '@conciv/grab'
import type {PluginOptions} from '@conciv/frontend-plugin-api'
import type {Entry} from '@conciv/frontend-plugin-api/host'
import type {
  Engine,
  EngineDefinition as EngineDefinitionApi,
  PanelDefinition as PanelDefinitionApi,
  WidgetApi,
  WidgetRpc,
} from '@conciv/protocol/widget'
import {readLogLevel, type ConcivSettingsInit, type LogLevel} from '@conciv/types/config-types'
import {WidgetId} from '@conciv/protocol/schema/browser-tab'

export type {ConcivSettingsInit} from '@conciv/types/config-types'
export type {Engine, WidgetRpc} from '@conciv/protocol/widget'

export const PanelDefinition = 'panel' satisfies keyof WidgetApi
export type PanelDefinition = PanelDefinitionApi

export const EngineDefinition = 'engine' satisfies keyof WidgetApi
export type EngineDefinition = EngineDefinitionApi

export type PluginEntry = readonly [plugin: Entry, options: PluginOptions]

export type ConcivInit = {
  id?: string
  plugins?: readonly PluginEntry[]
  settings?: ConcivSettingsInit
  apiBase?: string
  grabProvider?: GrabProvider
  engineToken?: () => Promise<string>
  loginCode?: string
  /** @internal */
  engine?: Engine
  timings?: {
    engine?: Partial<EngineConnectionTimings>
    queryRetryDelayMs?: number
  }
  logLevel?: LogLevel
}

export type ConcivHandle = {
  mount: (el: HTMLElement) => Promise<void>
  unmount: () => void
  rpc: WidgetRpc
}

type Mounted = {readonly scope: Scope.Closeable; readonly widget: Deferred.Deferred<WidgetApi>}

function failUnlessInterrupted<E>(cause: Cause.Cause<E>, interrupted: Effect.Effect<void, E>): Effect.Effect<void, E> {
  return Cause.hasInterruptsOnly(cause) ? interrupted : Effect.failCause(cause)
}

type RenderWidget = {
  readonly init: ConcivInit
  readonly el: HTMLElement
  readonly widget: Deferred.Deferred<WidgetApi>
  readonly page: EvlogWrite
}

function startMountLog(page: EvlogWrite): Effect.Effect<WidgetLog, never, Scope.Scope> {
  return Effect.acquireRelease(
    Effect.sync(() => new AbortController()),
    (unmounted) => Effect.sync(() => unmounted.abort()),
  ).pipe(Effect.map((unmounted) => startWidgetLog(unmounted.signal, {fallback: page})))
}

function renderWidget({init, el, widget, page}: RenderWidget) {
  return Effect.all([
    startMountLog(page),
    Effect.tryPromise({
      try: () => import('./mount-impl.js'),
      catch: (cause) => widgetErrors.MOUNT_FAILED(causeFrom(cause)),
    }),
  ]).pipe(
    Effect.flatMap(([log, {mountImpl, claimWidgetTab}]) =>
      claimWidgetTab(init.id, log.log).pipe(
        Effect.flatMap((claimed) =>
          Effect.acquireRelease(
            Effect.try({
              try: () => mountImpl({init, el, widget, claimed, log}),
              catch: (cause) => widgetErrors.MOUNT_FAILED(causeFrom(cause)),
            }),
            (teardown) => Effect.sync(teardown),
          ),
        ),
      ),
    ),
  )
}

export function createConciv(init: ConcivInit = {}): ConcivHandle {
  const page = consoleWrite({level: readLogLevel({config: init.logLevel}), service: 'conciv-widget'})
  const mounted = Ref.makeUnsafe(Option.none<Mounted>())

  const release = (scope?: Scope.Closeable) =>
    Ref.modify(mounted, (current) =>
      Option.isSome(current) && (scope === undefined || current.value.scope === scope)
        ? [Option.some(current.value.scope), Option.none<Mounted>()]
        : [Option.none<Scope.Closeable>(), current],
    ).pipe(
      Effect.flatMap(Option.match({onNone: () => Effect.void, onSome: (closing) => Scope.close(closing, Exit.void)})),
    )

  const mountWidget = Effect.fn('conciv.mount')(function* (el: HTMLElement) {
    yield* Effect.annotateCurrentSpan('widget', init.id)
    if (!WidgetId.optional().safeParse(init.id).success) return yield* Effect.fail(widgetErrors.INVALID_ID())
    if (Option.isSome(yield* Ref.get(mounted))) return
    const scope = yield* Scope.make()
    const widget = yield* Deferred.make<WidgetApi>()
    yield* Ref.set(mounted, Option.some({scope, widget}))
    yield* Scope.addFinalizer(scope, Deferred.interrupt(widget))
    const rendering = yield* renderWidget({init, el, widget, page}).pipe(
      Effect.andThen(Deferred.await(widget)),
      Scope.provide(scope),
      Effect.forkIn(scope),
    )
    yield* Fiber.join(rendering).pipe(
      Effect.asVoid,
      Effect.catchCause((cause) =>
        failUnlessInterrupted(cause, Effect.void).pipe(Effect.onError(() => release(scope))),
      ),
    )
  })

  function call(run: (widget: WidgetApi) => Promise<void>): Promise<void> {
    return Effect.runPromise(
      Ref.get(mounted).pipe(
        Effect.flatMap(
          Option.match({
            onNone: () => Effect.fail(widgetErrors.NOT_MOUNTED()),
            onSome: ({scope, widget}) =>
              Deferred.await(widget).pipe(
                Effect.flatMap((api) => Effect.tryPromise({try: () => run(api), catch: (cause) => cause})),
                Effect.forkIn(scope),
                Effect.flatMap(Fiber.join),
                Effect.catchCause((cause) => failUnlessInterrupted(cause, Effect.fail(widgetErrors.UNMOUNTED()))),
              ),
          }),
        ),
      ),
    )
  }

  const clients: WidgetApi = {
    panel: {
      open: () => call((widget) => widget.panel.open()),
      close: () => call((widget) => widget.panel.close()),
      toggle: () => call((widget) => widget.panel.toggle()),
    },
    engine: {
      rebind: (input) => call((widget) => widget.engine.rebind(input)),
    },
  }

  return {
    mount: (el) => (typeof document === 'undefined' ? Promise.resolve() : Effect.runPromise(mountWidget(el))),
    unmount: () => Effect.runSync(release()),
    rpc: (ref) => clients[ref],
  }
}

function insideCaptureFrame(): boolean {
  try {
    return window.frameElement?.hasAttribute('data-conciv-capture') === true
  } catch {
    return false
  }
}

export function mountConciv(init: Pick<ConcivInit, 'plugins' | 'logLevel' | 'loginCode'> = {}): Promise<void> {
  if (typeof document === 'undefined') return Promise.resolve()
  if (insideCaptureFrame()) return Promise.resolve()
  if (document.querySelector('[data-conciv-script-root]')) return Promise.resolve()
  const el = document.createElement('div')
  el.setAttribute('data-conciv-script-root', '')
  document.body.appendChild(el)
  return createConciv({...init, id: 'conciv'})
    .mount(el)
    .catch((error: unknown) => {
      el.remove()
      throw error
    })
}
