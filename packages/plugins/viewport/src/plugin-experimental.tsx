import {
  Effect,
  Exit,
  Fiber,
  FiberHandle,
  Layer,
  ManagedRuntime,
  Option,
  Scope,
  Semaphore,
  Stream,
  SubscriptionRef,
} from 'effect'
import {createMemo, onCleanup, Show} from 'solid-js'
import {createStore, reconcile} from 'solid-js/store'
import {z} from 'zod'
import {
  Contract,
  Log,
  Panel,
  Plugin,
  Store,
  Style,
  ToolRegistry,
  type PanelTab,
  type ToolComponent,
} from '@conciv/frontend-plugin-api'
import {PageOperation} from '@conciv/frontend-plugin-api/page'
import {OpaqueUi, type InternalUi} from '@internal/frontend-app-api'
import pluginCss from './.generated/css.js'
import {viewportErrors} from './errors/errors.js'
import type {Size, ViewportState} from './rpc.js'
import {install} from './runtime.js'
import {ViewportMachine} from './viewport-machine.js'
import {presetId, sizeLabel, SizeInput, sizeSentence, ViewportPanel} from './viewport-panel.js'

const GET_OPERATION = 'viewport.get'

const SET_OPERATION = 'viewport.set'

const SetInput = z.object({size: SizeInput.nullable()})

const AnswerSchema = z.object({size: SizeInput.nullable(), presetId: z.string().nullable()})

const SavedPage = z.object({presetId: z.string().nullable(), size: SizeInput.nullable()})

const SavedViewport = z.object({pages: z.record(z.string(), SavedPage)})

type MachineEffect = ReturnType<typeof ViewportMachine.transition>['effects'][number]

type Driver = {
  readonly state: SubscriptionRef.SubscriptionRef<ViewportMachine.State>
  readonly dispatch: (event: ViewportMachine.Event) => Effect.Effect<void>
}

type ViewportApi = {
  readonly size: () => Size | null
  readonly set: (size: Size | null) => void
}

export const ViewportContract = Contract.define<ViewportApi, 'viewport'>('viewport')

function reasonFor(cause: unknown): ViewportMachine.ErrorCode {
  const code = typeof cause === 'object' && cause !== null ? Object.getOwnPropertyDescriptor(cause, 'code') : undefined
  return code?.value === viewportErrors.NO_RUNTIME.code ? 'NO_RUNTIME' : 'APPLY_FAILED'
}

const drive = Effect.fn('Viewport.drive')(function* (report: (error: ViewportMachine.ErrorCode) => void) {
  const state = yield* SubscriptionRef.make(ViewportMachine.initial)
  const transitions = yield* Semaphore.make(1)
  const applying = yield* FiberHandle.make<void, never>()

  const apply = (attempt: number, size: Size | null): Effect.Effect<void> =>
    Effect.try({try: () => install().set(size), catch: (cause) => ({cause, error: reasonFor(cause)})}).pipe(
      Effect.matchEffect({
        onSuccess: () => dispatch({type: 'applied', attempt, size}),
        onFailure: (failure) =>
          Log.error('the page could not be shown at that viewport size', {
            plugin: 'viewport',
            cause: failure.cause,
          }).pipe(Effect.andThen(dispatch({type: 'failed', attempt, error: failure.error}))),
      }),
    )

  const perform = (effect: MachineEffect): Effect.Effect<void> => {
    if (effect.type === 'report-failed') return Effect.sync(() => report(effect.error))
    const size = effect.type === 'apply' ? effect.size : null
    return FiberHandle.run(applying, apply(effect.attempt, size)).pipe(Effect.asVoid)
  }

  const dispatch = (event: ViewportMachine.Event): Effect.Effect<void> =>
    transitions.withPermits(1)(
      Effect.gen(function* () {
        const effects = yield* SubscriptionRef.modify(state, (current) => {
          const next = ViewportMachine.transition(current, event)
          return [next.effects, next.state]
        })
        yield* Effect.forEach(effects, perform, {discard: true})
      }),
    )

  yield* Effect.addFinalizer(() => dispatch({type: 'disposed'}))
  return {state, dispatch}
})

function settled(driver: Driver) {
  return SubscriptionRef.changes(driver.state).pipe(
    Stream.filter((value) => value.status !== 'applying' && value.status !== 'clearing'),
    Stream.runHead,
    Effect.map(Option.getOrElse(() => ViewportMachine.initial)),
  )
}

function liveSize(state: ViewportMachine.State): Size | null {
  return state.status === 'on' ? state.size : null
}

function answer(tabId: ViewportState['tabId'], state: ViewportMachine.State): ViewportState {
  const size = liveSize(state)
  return {tabId, size, presetId: presetId(size)}
}

type PluginRuntime = ManagedRuntime.ManagedRuntime<never, never>

function follow(driver: Driver, runtime: PluginRuntime) {
  const [store, setStore] = createStore<{value: ViewportMachine.State}>({value: ViewportMachine.initial})
  const fiber = runtime.runFork(
    Stream.runForEach(SubscriptionRef.changes(driver.state), (value) =>
      Effect.sync(() => setStore('value', reconcile(structuredClone(value)))),
    ),
  )
  onCleanup(() => void runtime.runFork(Fiber.interrupt(fiber)))
  return () => store.value
}

function readAnswer(output: string | undefined) {
  if (output === undefined) return undefined
  try {
    const parsed = AnswerSchema.safeParse(JSON.parse(output))
    return parsed.success ? parsed.data : undefined
  } catch {
    return undefined
  }
}

function cardTitle(state: {size: Size | null} | undefined, running: boolean): string {
  if (running || state === undefined) return 'Changing the viewport size'
  return state.size === null
    ? 'Put the page back at the real window size'
    : `Showed the page at ${sizeLabel(state.size)}`
}

function viewportCard(ui: InternalUi): ToolComponent {
  return (props) => {
    const state = createMemo(() => readAnswer(props.output))
    const running = () => props.status === 'pending' || props.status === 'running' || props.status === 'streaming'
    return (
      <ui.BasicTool {...props} icon="monitor" title={cardTitle(state(), running())} expandable={state() !== undefined}>
        <Show when={state()}>
          {(value) => (
            <p role="status" class="text-sm color-muted">
              {sizeSentence(value().size)}
            </p>
          )}
        </Show>
      </ui.BasicTool>
    )
  }
}

const viewport: Plugin.Definition = Plugin.define({
  stores: {view: Store.project(SavedViewport, {pages: {}})},
  setup(ctx) {
    ctx.add(Style, pluginCss)
    const runtime = ManagedRuntime.make(Layer.empty)
    const scope = runtime.runSync(Scope.make())
    const report = (error: ViewportMachine.ErrorCode) =>
      ctx.toast.show({title: viewportErrors[error].message, variant: 'error'})
    const driver = runtime.runSync(Effect.provideService(drive(report), Scope.Scope, scope))

    const savedPage = () => ctx.stores.view.value.pages[ctx.browserTab.id]

    const remember = (state: ViewportMachine.State) =>
      Effect.sync(() => {
        const size = liveSize(state)
        ctx.stores.view.update((draft) => {
          draft.pages[ctx.browserTab.id] = {presetId: presetId(size), size}
        })
      })

    const request = (size: Size | null) =>
      driver.dispatch({type: 'requested', size}).pipe(
        Effect.andThen(settled(driver)),
        Effect.tap(remember),
        Effect.map((state) => answer(ctx.browserTab.id, state)),
      )

    const read = () => SubscriptionRef.get(driver.state).pipe(Effect.map((state) => answer(ctx.browserTab.id, state)))

    const current = () => liveSize(runtime.runSync(SubscriptionRef.get(driver.state)))

    const kept = savedPage()?.size ?? null
    if (kept !== null) void runtime.runPromise(request(kept))

    onCleanup(() => {
      if (current() !== null) install().set(null)
      runtime.runSync(Scope.close(scope, Exit.void))
      void runtime.dispose()
    })

    ctx.add(PageOperation, {
      name: SET_OPERATION,
      run: (input, signal) =>
        runtime.runPromise(
          Effect.try({try: () => SetInput.parse(input), catch: () => viewportErrors.SIZE_REFUSED()}).pipe(
            Effect.flatMap(({size}) => request(size)),
          ),
          {signal},
        ),
    })
    ctx.add(PageOperation, {name: GET_OPERATION, run: (_input, signal) => runtime.runPromise(read(), {signal})})

    const tab: PanelTab = {
      id: 'viewport',
      title: 'Viewport',
      pinned: true,
      label: () => (
        <>
          <ctx.ui.Icon name="monitor" />
          Viewport
        </>
      ),
    }

    ctx.add(Panel, {
      id: 'viewport',
      region: 'pane',
      list: () => [tab],
      render: () => {
        const state = follow(driver, runtime)
        const busy = () => state().status === 'applying' || state().status === 'clearing'
        return (
          <ViewportPanel
            ui={ctx.ui}
            size={liveSize(state())}
            savedId={savedPage()?.presetId ?? null}
            busy={busy()}
            onPick={(size) => void runtime.runPromise(request(size))}
          />
        )
      },
    })

    ctx.add(ToolRegistry, {name: 'viewport_set', render: viewportCard(OpaqueUi.toInternal(ctx.ui))})

    ctx.provide(ViewportContract, {
      size: current,
      set: (size) => void runtime.runPromise(request(size)),
    })
  },
})

export default viewport
