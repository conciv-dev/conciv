import {Show, type JSX} from 'solid-js'
import {createStore, reconcile} from 'solid-js/store'
import {Effect, FiberSet, Queue, Stream, SubscriptionRef} from 'effect'
import {Plugin, Slot, Style} from '@conciv/frontend-plugin-api'
import {PANEL_TOGGLED_EVENT, type WidgetPanelToggledDetail} from '@conciv/types/event-bus'
import type {GrabActions, GrabProvider} from '@conciv/grab'
import type {GrabMode} from './rpc.js'
import pluginCss from './.generated/css.js'
import {IosBridge} from './bridge.js'
import {IosBridgeMachine} from './bridge-machine.js'

type NativeCall = (message: Record<string, unknown>) => void

type NativeApi = {
  handshake: NativeCall
  bridgeIncompatible: NativeCall
  open: NativeCall
  close: NativeCall
  grabResult: NativeCall
  grabCapability: NativeCall
}

type NativeHandler = {postMessage: (message: unknown) => void}

declare global {
  interface Window {
    webkit?: {messageHandlers?: {concivBridge?: NativeHandler}}
    __concivNative?: NativeApi
  }
  interface WindowEventMap {
    [PANEL_TOGGLED_EVENT]: CustomEvent<WidgetPanelToggledDetail>
  }
}

type Incompatible = {nativeMinV: number; nativeMaxV: number}

type BridgeView = {incompatible: Incompatible | null; grabbable: boolean; picking: boolean}

type NativeService = {
  readonly grabProvider: GrabProvider
  readonly setup: Plugin.Setup
}

export type NativePanel = {
  readonly instance: () => string | undefined
  readonly open: () => void
  readonly close: () => void
  readonly rebind: (apiBase: string) => Promise<void>
}

const installTransport = Effect.acquireRelease(
  Effect.gen(function* () {
    const calls = yield* Queue.unbounded<unknown>()
    const forward =
      (type: string): NativeCall =>
      (message) =>
        void Queue.offerUnsafe(calls, {...message, type})
    window.__concivNative = {
      handshake: forward('handshake'),
      bridgeIncompatible: forward('bridge.incompatible'),
      open: forward('open'),
      close: forward('close'),
      grabResult: forward('grabResult'),
      grabCapability: forward('grabCapability'),
    }
    const transport: IosBridge.NativeTransport = {
      calls: Stream.fromQueue(calls),
      post: (message) => Effect.sync(() => window.webkit?.messageHandlers?.concivBridge?.postMessage(message)),
    }
    return transport
  }),
  () => Effect.sync(() => Reflect.deleteProperty(window, '__concivNative')),
)

const listenPanelToggled = (listener: (event: WindowEventMap[typeof PANEL_TOGGLED_EVENT]) => void) =>
  Effect.acquireRelease(
    Effect.sync(() => window.addEventListener(PANEL_TOGGLED_EVENT, listener)),
    () => Effect.sync(() => window.removeEventListener(PANEL_TOGGLED_EVENT, listener)),
  )

function rebindTo(panel: NativePanel, apiBase: string): Effect.Effect<void> {
  return Effect.tryPromise(() => panel.rebind(apiBase)).pipe(
    Effect.catch((error) => Effect.logError('the widget could not rebind to the api base the app handed over', error)),
    Effect.annotateLogs({plugin: 'ios', part: 'client'}),
  )
}

function IncompatibleBridgeAlert(props: {view: BridgeView}): JSX.Element {
  return (
    <Show when={props.view.incompatible}>
      {(info) => (
        <div
          role="alert"
          class="text-chat-sm text-chat-on-accent font-chat px-4 py-3 text-center bg-chat-danger pointer-events-auto inset-x-0 top-0 fixed z-50"
        >
          Update the conciv widget or the app SDK: the native app speaks bridge versions {info().nativeMinV} to{' '}
          {info().nativeMaxV}, which this widget does not support.
        </div>
      )}
    </Show>
  )
}

const startNativeService = Effect.fn('ios.native.start')(function* (panel: NativePanel) {
  const transport = yield* installTransport
  const client = yield* IosBridge.makeNativeClient({
    transport,
    clientId: `native-${crypto.randomUUID()}`,
    apiBase: window.location.origin,
  })
  const run = yield* FiberSet.makeRuntime<never, unknown, unknown>()
  const runPromise = yield* FiberSet.makeRuntimePromise<never, unknown, unknown>()
  const [view, setView] = createStore<BridgeView>({incompatible: null, grabbable: false, picking: false})

  const followers = yield* FiberSet.make<void, never>()
  yield* FiberSet.run(
    followers,
    Stream.runForEach(SubscriptionRef.changes(client.state), (state) =>
      Effect.sync(() =>
        setView(
          reconcile({
            incompatible: IosBridgeMachine.readIncompatible(state),
            grabbable: state.grabbable,
            picking: state.pick.status === 'picking',
          }),
        ),
      ),
    ),
  )
  yield* FiberSet.run(
    followers,
    Stream.runForEach(client.signals, (signal) =>
      Effect.sync(() => {
        if (signal.type === 'open') return panel.open()
        if (signal.type === 'close') return panel.close()
        run(rebindTo(panel, signal.apiBase))
      }),
    ),
  )
  yield* listenPanelToggled((event) => {
    const detail = event.detail
    if (detail.instance !== panel.instance()) return
    run(client.panelToggled({open: detail.open, connected: detail.connected, mascotRect: detail.mascotRect}))
  })

  const reopenUnlessPicking = SubscriptionRef.get(client.state).pipe(
    Effect.flatMap((state) => (state.pick.status === 'picking' ? Effect.void : Effect.sync(() => panel.open()))),
  )
  const pickWith = (mode: GrabMode) =>
    runPromise(
      Effect.sync(() => panel.close()).pipe(Effect.andThen(client.pick(mode)), Effect.ensuring(reopenUnlessPicking)),
    )
  const actions: GrabActions = {
    pick: () => pickWith('activate'),
    comment: () => pickWith('comment'),
    cancel: () => void run(client.cancel),
    isActive: () => view.picking,
    grabbable: () => view.grabbable,
  }
  const service: NativeService = {
    grabProvider: () => actions,
    setup: (ctx) => {
      ctx.add(Style, pluginCss)
      ctx.add(Slot, {at: 'page.overlay', hides: false, render: () => <IncompatibleBridgeAlert view={view} />})
    },
  }
  return service
})

export const makeNativeService = (panel: NativePanel) =>
  Effect.suspend(() => {
    if (window.webkit?.messageHandlers?.concivBridge === undefined) return Effect.succeed(undefined)
    return startNativeService(panel)
  })
