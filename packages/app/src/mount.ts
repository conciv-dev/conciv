import {causeFrom, widgetErrors} from '@conciv/errors'
import {Cause, Effect, Exit, Fiber, Option, Ref, Scope} from 'effect'
import type {EngineConnectionTimings} from '@conciv/client'
import type {GrabProvider} from '@conciv/grab'
import type {PluginOptions} from '@conciv/frontend-plugin-api'
import type {Entry} from '@conciv/frontend-plugin-api/host'
import {createPanelProxy, WidgetPanelCommandSchema, type Engine, type PanelProxy} from '@conciv/protocol/widget'
import type {ConcivSettingsInit} from '@conciv/types/config-types'
import {PANEL_EVENT} from '@conciv/types/event-bus'
import {WidgetId} from '@conciv/protocol/schema/browser-tab'
import type {WidgetName} from './mount-impl.js'

export type {ConcivSettingsInit} from '@conciv/types/config-types'
export type {Engine} from '@conciv/protocol/widget'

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
  logRedact?: boolean
}

export type ConcivHandle = {
  mount: (el: HTMLElement) => Promise<void>
  unmount: () => void
}

function renderWidget(init: ConcivInit, name: WidgetName, el: HTMLElement, panel: PanelProxy) {
  return Effect.tryPromise({
    try: () => import('./mount-impl.js'),
    catch: (cause) => widgetErrors.MOUNT_FAILED(causeFrom(cause)),
  }).pipe(
    Effect.flatMap(({mountImpl}) =>
      Effect.acquireRelease(
        Effect.try({
          try: () => mountImpl(init, name, el, panel),
          catch: (cause) => widgetErrors.MOUNT_FAILED(causeFrom(cause)),
        }),
        (teardown) => Effect.sync(teardown),
      ),
    ),
  )
}

export function createConciv(init: ConcivInit = {}): ConcivHandle {
  const named = init.id !== undefined
  const id = init.id ?? `widget_${crypto.randomUUID()}`
  const mounted = Ref.makeUnsafe(Option.none<Scope.Closeable>())

  const release = (scope?: Scope.Closeable) =>
    Ref.modify(mounted, (current) =>
      Option.isSome(current) && (scope === undefined || current.value === scope)
        ? [current, Option.none<Scope.Closeable>()]
        : [Option.none<Scope.Closeable>(), current],
    ).pipe(
      Effect.flatMap(Option.match({onNone: () => Effect.void, onSome: (closing) => Scope.close(closing, Exit.void)})),
    )

  const mountWidget = Effect.fn('conciv.mount')(function* (el: HTMLElement) {
    yield* Effect.annotateCurrentSpan('widget', id)
    const widgetId = WidgetId.safeParse(id)
    if (!widgetId.success) return yield* Effect.fail(widgetErrors.INVALID_ID())
    if (Option.isSome(yield* Ref.get(mounted))) return
    const scope = yield* Scope.make()
    yield* Ref.set(mounted, Option.some(scope))
    const panel = createPanelProxy()
    const listen = (event: Event) => {
      if (event.target !== el) return
      const command = WidgetPanelCommandSchema.safeParse(event instanceof CustomEvent ? event.detail : undefined)
      if (command.success) panel.run(command.data).catch(reportError)
    }
    el.addEventListener(PANEL_EVENT, listen)
    const unlisten = Effect.sync(() => el.removeEventListener(PANEL_EVENT, listen))
    yield* Scope.addFinalizer(scope, unlisten)
    const rendering = yield* renderWidget(init, {id: widgetId.data, named}, el, panel).pipe(
      Effect.andThen(Effect.promise(() => panel.ready)),
      Scope.provide(scope),
      Effect.forkIn(scope),
    )
    yield* Fiber.join(rendering).pipe(
      Effect.asVoid,
      Effect.catchCause((cause) =>
        Cause.hasInterruptsOnly(cause)
          ? Effect.void
          : Effect.failCause(cause).pipe(Effect.onError(() => release(scope))),
      ),
    )
  })

  return {
    mount: (el) => (typeof document === 'undefined' ? Promise.resolve() : Effect.runPromise(mountWidget(el))),
    unmount: () => Effect.runSync(release()),
  }
}

function insideCaptureFrame(): boolean {
  try {
    return window.frameElement?.hasAttribute('data-conciv-capture') === true
  } catch {
    return false
  }
}

export function mountConciv(init: Pick<ConcivInit, 'plugins' | 'logRedact' | 'loginCode'> = {}): Promise<void> {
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
