import type {Log} from 'evlog'
import type {GrabMode} from './rpc.js'
import {type JSX, Show} from 'solid-js'
import {causeFrom} from '@conciv/errors'
import pluginCss from './.generated/css.js'
import {makeNativeClient} from './bridge.js'
import {iosErrors} from './errors/errors.js'
import {IosBridgeMachine} from './bridge-machine.js'
import {createStore, reconcile} from 'solid-js/store'
import type {WidgetRpc} from '@conciv/protocol/widget'
import {type Plugin, Slot, Style} from '@conciv/frontend-plugin-api'
import type {ElementRect, GrabActions, GrabProvider} from '@conciv/grab'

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

type Incompatible = {nativeMinV: number; nativeMaxV: number}

type BridgeView = {incompatible: Incompatible | null; grabbable: boolean; picking: boolean}

type NativeService = {
  readonly grabProvider: GrabProvider
  readonly setup: Plugin.Setup
}

function IncompatibleBridgeAlert(props: {view: BridgeView}): JSX.Element {
  return (
    <Show when={props.view.incompatible}>
      {(info) => (
        <div
          role="alert"
          class="pad-optical-4 text-sm color-inverted font-sans text-center bg-error pointer-events-auto inset-x-0 top-0 fixed z-nav"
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

type Warning = {part: 'bridge'; detail: unknown} | {part: 'client'; cause: unknown}

function createWarnings() {
  const early: Warning[] = []
  let logger: Log | undefined

  function write(log: Log, warning: Warning) {
    try {
      if (warning.part === 'bridge') log.warn({message: 'the iOS bridge warned', plugin: 'ios', ...warning})
      else log.warn({message: 'the iOS client failed', plugin: 'ios', ...warning})
    } catch (cause) {
      reportError(cause)
      reportError(warning)
    }
  }

  return {
    warn(warning: Warning) {
      if (logger) return write(logger, warning)
      if (early.length === 16) early.shift()
      early.push(warning)
      reportError(warning.part === 'client' ? warning.cause : warning.detail)
    },
    useLogger(log: Log) {
      logger = log
      for (const warning of early.splice(0)) write(log, warning)
      return () => {
        if (logger === log) logger = undefined
      }
    },
  }
}

function installTransport(receive: (raw: unknown) => void) {
  const forward =
    (type: string): NativeCall =>
    (message) =>
      receive({...message, type})
  const api: NativeApi = {
    handshake: forward('handshake'),
    bridgeIncompatible: forward('bridge.incompatible'),
    open: forward('open'),
    close: forward('close'),
    grabResult: forward('grabResult'),
    grabCapability: forward('grabCapability'),
  }
  window.__concivNative = api
  return () => {
    if (window.__concivNative === api) Reflect.deleteProperty(window, '__concivNative')
  }
}

export function makeNativeService(rpc: WidgetRpc, signal: AbortSignal): NativeService | undefined {
  if (signal.aborted || window.webkit?.messageHandlers?.concivBridge === undefined) return undefined
  const warnings = createWarnings()
  const [view, setView] = createStore<BridgeView>({incompatible: null, grabbable: false, picking: false})
  let commands = Promise.resolve()

  async function widgetCommand(command: 'open' | 'close') {
    if (signal.aborted) return
    try {
      await rpc('panel')[command]()
    } catch (cause) {
      throw iosErrors.WIDGET_COMMAND_FAILED({command, ...causeFrom(cause)})
    }
  }

  const warn = (cause: unknown) => warnings.warn({part: 'client', cause})
  const client = makeNativeClient({
    clientId: `native-${crypto.randomUUID()}`,
    post: (message) => {
      if (!signal.aborted) return window.webkit?.messageHandlers?.concivBridge?.postMessage(message)
    },
    warn: (detail) => warnings.warn({part: 'bridge', detail}),
    onState: (state) => {
      if (signal.aborted) return
      setView(
        reconcile({
          incompatible: IosBridgeMachine.readIncompatible(state),
          grabbable: state.grabbable,
          picking: state.pick.status === 'picking',
        }),
      )
    },
    onSignal: ({type}) => {
      commands = commands.then(() => widgetCommand(type)).catch(warn)
    },
  })

  window.addEventListener(
    'conciv:panel-toggled',
    ({detail}) => {
      if (!detail) return
      client.panelToggled({
        open: detail.open === true,
        connected: detail.connected === true,
        mascotRect: detail.mascotRect ?? null,
      })
    },
    {signal},
  )
  const uninstall = installTransport(client.receive)
  signal.addEventListener(
    'abort',
    () => {
      client.dispose()
      uninstall()
    },
    {once: true},
  )
  client.start()

  async function pickWith(mode: GrabMode) {
    try {
      await widgetCommand('close')
      if (signal.aborted) return null
      return await client.pick(mode)
    } finally {
      if (!signal.aborted && !view.picking) await widgetCommand('open').catch(warn)
    }
  }

  const actions: GrabActions = {
    pick: () => pickWith('activate'),
    comment: () => pickWith('comment'),
    cancel: client.cancel,
    isActive: () => !signal.aborted && view.picking,
    grabbable: () => !signal.aborted && view.grabbable,
  }
  return {
    grabProvider: () => actions,
    setup: (ctx) => {
      ctx.add(Style, pluginCss)
      ctx.add(Slot, {at: 'page.overlay', hides: false, render: () => <IncompatibleBridgeAlert view={view} />})
      return warnings.useLogger(ctx.log)
    },
  }
}
