import {Show, type Accessor, type JSX} from 'solid-js'
import type {Log} from 'evlog'
import {Slot, Style, type Plugin} from '@conciv/frontend-plugin-api'
import {causeFrom} from '@conciv/errors'
import type {WidgetRpc} from '@conciv/protocol/widget'
import type {ElementRect, GrabActions, GrabProvider} from '@conciv/grab'
import type {GrabMode} from './rpc.js'
import pluginCss from './.generated/css.js'
import {IosBridge} from './bridge.js'
import {IosBridgeMachine} from './bridge-machine.js'
import {iosErrors} from './errors/errors.js'

type NativeCall = (message: Record<string, unknown>) => void

type NativeApi = {
  handshake: NativeCall
  bridgeIncompatible: NativeCall
  open: NativeCall
  close: NativeCall
  grabResult: NativeCall
  grabCapability: NativeCall
}

type PanelToggledDetail = {open?: boolean; connected?: boolean; mascotRect?: ElementRect | null}

type NativeHandler = {postMessage: (message: unknown) => void}

declare global {
  interface Window {
    webkit?: {messageHandlers?: {concivBridge?: NativeHandler}}
    __concivNative?: NativeApi
  }
  interface WindowEventMap {
    'conciv:panel-toggled': CustomEvent<PanelToggledDetail>
  }
}

const log: Pick<Log, 'warn'> = {warn: (...line: unknown[]) => console.warn(...line)}

type NativeService = {
  readonly grabProvider: GrabProvider
  readonly setup: Plugin.Setup
}

function installTransport(receive: (raw: unknown) => void, signal: AbortSignal): void {
  const forward =
    (type: string): NativeCall =>
    (message) =>
      receive({...message, type})
  window.__concivNative = {
    handshake: forward('handshake'),
    bridgeIncompatible: forward('bridge.incompatible'),
    open: forward('open'),
    close: forward('close'),
    grabResult: forward('grabResult'),
    grabCapability: forward('grabCapability'),
  }
  signal.addEventListener('abort', () => Reflect.deleteProperty(window, '__concivNative'), {once: true})
}

async function widgetCommand(command: string, run: () => Promise<void>): Promise<void> {
  try {
    await run()
  } catch (cause) {
    throw iosErrors.WIDGET_COMMAND_FAILED({command, ...causeFrom(cause)})
  }
}

function warnOnFailure(step: Promise<unknown>): Promise<void> {
  return step.then(
    () => undefined,
    (error: unknown) => log.warn({message: 'the iOS client failed', plugin: 'ios', part: 'client', error}),
  )
}

function followSignal(rpc: WidgetRpc, signal: IosBridgeMachine.NativeSignal) {
  if (signal.type === 'open') return widgetCommand('open', () => rpc('panel').open())
  if (signal.type === 'close') return widgetCommand('close', () => rpc('panel').close())
  return widgetCommand('rebind', () => rpc('engine').rebind({apiBase: signal.apiBase}))
}

function IncompatibleBridgeAlert(props: {state: Accessor<IosBridgeMachine.NativeState>}): JSX.Element {
  return (
    <Show when={IosBridgeMachine.readIncompatible(props.state())}>
      {(info) => (
        <div
          role="alert"
          class="pad-optical-4 text-chat-sm color-inverted font-chat text-center bg-error pointer-events-auto inset-x-0 top-0 fixed z-50"
        >
          <span class="text-cap-box block">
            Update the conciv widget or the app SDK: the native app speaks bridge versions {info().nativeMinV} to{' '}
            {info().nativeMaxV}, which this widget does not support.
          </span>
        </div>
      )}
    </Show>
  )
}

function startNativeService(rpc: WidgetRpc, signal: AbortSignal): NativeService {
  const following = {last: Promise.resolve()}
  const client = IosBridge.makeNativeClient({
    post: (message) => window.webkit?.messageHandlers?.concivBridge?.postMessage(message),
    publish: (native) => {
      following.last = following.last.then(() =>
        signal.aborted ? undefined : warnOnFailure(followSignal(rpc, native)),
      )
    },
    clientId: `native-${crypto.randomUUID()}`,
    apiBase: window.location.origin,
    log,
    signal,
  })
  installTransport(client.receive, signal)
  window.addEventListener(
    'conciv:panel-toggled',
    (event) => {
      const detail = event.detail
      if (!detail) return
      client.panelToggled({
        open: detail.open === true,
        connected: detail.connected === true,
        mascotRect: detail.mascotRect ?? null,
      })
    },
    {signal},
  )

  const picking = () => client.state().pick.status === 'picking'
  const pickWith = async (mode: GrabMode) => {
    try {
      await widgetCommand('close', () => rpc('panel').close())
      return await client.pick(mode)
    } finally {
      if (!picking()) await warnOnFailure(widgetCommand('open', () => rpc('panel').open()))
    }
  }
  const actions: GrabActions = {
    pick: () => pickWith('activate'),
    comment: () => pickWith('comment'),
    cancel: () => client.cancel(),
    isActive: picking,
    grabbable: () => client.state().grabbable,
  }
  return {
    grabProvider: () => actions,
    setup: (ctx) => {
      ctx.add(Style, pluginCss)
      ctx.add(Slot, {at: 'page.overlay', hides: false, render: () => <IncompatibleBridgeAlert state={client.state} />})
    },
  }
}

export function makeNativeService(rpc: WidgetRpc, signal: AbortSignal): NativeService | undefined {
  if (window.webkit?.messageHandlers?.concivBridge === undefined) return undefined
  return startNativeService(rpc, signal)
}
