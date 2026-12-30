import {onCleanup} from 'solid-js'
import {createStore} from 'solid-js/store'
import {makeEventListener} from '@solid-primitives/event-listener'
import {z} from 'zod'
import {createKeyed, createSimpleContext, usePlugin} from '@conciv/frontend-plugin-api'
import type {ReactFiber} from '@conciv/frontend-plugin-api/page'
import {pageErrors} from '../errors/errors.js'
import {
  describeSlot,
  FRAME_FAILED,
  FRAME_READY,
  panelDecision,
  panelObserved,
  startPanel,
  transitionPanel,
  type PanelAction,
  type PanelEffect,
  type PanelEvent,
  type PanelState,
} from './panel-machine.js'
import type {Reading} from './slot.js'

const THEME_KEY = 'React::DevTools::theme'

const OPERATIONS = 'operations'

const Envelope = z.object({event: z.string(), payload: z.unknown().optional()})

const FrameReport = z.discriminatedUnion('event', [
  z.object({event: z.literal(FRAME_READY)}),
  z.object({event: z.literal(FRAME_FAILED), payload: z.string()}),
])

type SessionInput = {
  readonly roots: () => readonly ReactFiber[]
  readonly markInstalled: () => void
}

type DevtoolsSession = {
  ready(): boolean
  state(): PanelState
  readonly frame: HTMLIFrameElement
  send(event: PanelEvent): void
}

function failureText(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error)
}

function buildFrame(): HTMLIFrameElement {
  const frame = document.createElement('iframe')
  frame.title = 'React DevTools'
  frame.src = 'about:blank'
  frame.className = 'border-none flex-1 min-h-0 w-full'
  return frame
}

function runInFrame(frame: HTMLIFrameElement, code: string): void {
  const framed = frame.contentDocument
  if (framed === null) throw pageErrors.DEVTOOLS_FRAME_UNAVAILABLE()
  const script = framed.createElement('script')
  script.textContent = code
  framed.head.append(script)
}

function createDevtoolsSession(input: SessionInput): DevtoolsSession {
  const ctx = usePlugin()
  const frame = buildFrame()
  const [held, setHeld] = createStore<{panel: PanelState; reading: Reading | undefined}>({
    panel: startPanel(),
    reading: undefined,
  })

  function send(event: PanelEvent): void {
    const {state, effects} = transitionPanel(held.panel, event)
    setHeld('panel', state)
    for (const effect of effects) runEffect(effect)
  }

  async function installBackend(): Promise<void> {
    const slot = await import('./slot.js')
    send({type: (await slot.installBackend()) ? 'backend.installed' : 'backend.unavailable'})
  }

  async function startReading(action: PanelAction): Promise<void> {
    const slot = await import('./slot.js')
    const reading = await slot.read(action, input.roots())
    setHeld('reading', reading)
    send({type: 'read.succeeded', facts: reading.facts})
  }

  async function injectFrame(): Promise<void> {
    const {default: code} = await import('../../dist/devtools/frame.iife.js?raw')
    runInFrame(frame, code)
  }

  function postTheme(mode: 'light' | 'dark'): void {
    try {
      localStorage.setItem(THEME_KEY, JSON.stringify(mode))
    } catch (error) {
      ctx.log.warn({message: 'the react devtools theme could not be stored', action: 'page', cause: error})
    }
    frame.contentWindow?.dispatchEvent(new Event(THEME_KEY))
  }

  function tellDecision(): void {
    const observed = panelObserved(held.panel)
    const decision = panelDecision(held.panel)
    if (decision !== undefined) input.markInstalled()
    ctx.log.info({
      message: 'the react devtools panel negotiated the page hook',
      action: 'page',
      hook: observed === undefined ? 'unreadable' : describeSlot(observed.slot),
      plan: decision?.action ?? 'decline',
    })
  }

  function runEffect(effect: PanelEffect): void {
    switch (effect.type) {
      case 'backend.install':
        return void installBackend().catch(() => send({type: 'backend.unavailable'}))
      case 'decision.taken':
        return tellDecision()
      case 'frame.inject':
        return void injectFrame().catch((error: unknown) => send({type: 'frame.failed', because: failureText(error)}))
      case 'theme.post':
        return postTheme(effect.mode)
      case 'read.start':
        return void startReading(effect.action).catch((error: unknown) =>
          send({type: 'read.failed', because: failureText(error)}),
        )
      case 'read.stop':
        return held.reading?.stop()
    }
  }

  makeEventListener(window, 'message', (event: MessageEvent) => {
    if (event.source === frame.contentWindow) {
      const report = FrameReport.safeParse(event.data)
      if (!report.success) return
      if (report.data.event === FRAME_FAILED) send({type: 'frame.failed', because: report.data.payload})
      else send({type: 'frame.ready'})
      return
    }
    if (event.source !== window) return
    const envelope = Envelope.safeParse(event.data)
    if (!envelope.success) return
    frame.contentWindow?.postMessage(envelope.data, location.origin)
    if (envelope.data.event === OPERATIONS) send({type: 'operations.seen'})
  })

  createKeyed(
    () => ctx.appearance.mode(),
    (mode) => send({type: 'theme.changed', mode}),
  )

  void import('./slot.js').then(
    (slot) => send({type: 'slot.observed', observed: slot.observeSlot()}),
    () => send({type: 'backend.unavailable'}),
  )
  onCleanup(() => send({type: 'panel.closed'}))

  return {
    ready: () => held.panel.status !== 'negotiating',
    state: () => held.panel,
    frame,
    send,
  }
}

export const {use: useDevtoolsSession, provider: DevtoolsSessionProvider} = createSimpleContext({
  name: 'ReactDevtoolsSession',
  gate: true,
  init: (props: SessionInput) => createDevtoolsSession(props),
})
