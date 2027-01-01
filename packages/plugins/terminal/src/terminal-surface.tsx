import {useQuery} from '@conciv/frontend-plugin-api'
import type {HeldPty} from './terminal-transport.js'
import {causeFrom, terminalErrors} from './errors/errors.js'
import {PANEL_KEY, type TerminalState} from './terminal-state.js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {createMemo, createSignal, type JSX, onCleanup, onMount, untrack} from 'solid-js'
import {createTerminalModel, Terminal, type TerminalTheme} from '@conciv/ui-kit-terminal'
import {createKeyed, type MountedSession, type ServerRef, usePlugin} from '@conciv/frontend-plugin-api'

const ESCAPE_KEY = String.fromCharCode(27)
const FALLBACK_FONT = 'monospace'
const FIELD_TAGS: readonly string[] = ['INPUT', 'TEXTAREA', 'SELECT']

type TerminalSize = {readonly cols: number; readonly rows: number}

type PtyRequest = {readonly sessionId: string; readonly size: TerminalSize; readonly model: string | undefined}

function resolvedColor(element: Element, scheme: 'light' | 'dark', token: string): string | undefined {
  const probe = document.createElement('span')
  probe.style.colorScheme = scheme
  probe.style.color = `var(${token})`
  element.append(probe)
  const color = getComputedStyle(probe).color
  probe.remove()
  return color === '' ? undefined : color
}

function readTerminalTheme(element: Element, scheme: 'light' | 'dark'): TerminalTheme {
  const text = resolvedColor(element, scheme, '--chat-text')
  return {
    background: resolvedColor(element, scheme, '--chat-canvas'),
    foreground: text,
    cursor: text,
    selectionBackground: resolvedColor(element, scheme, '--chat-fill-strong'),
  }
}

function readTerminalFont(element: Element, font: string): string | undefined {
  const probe = document.createElement('span')
  probe.style.fontFamily = font
  element.append(probe)
  const family = getComputedStyle(probe).fontFamily
  probe.remove()
  return family === '' || family.includes('var(') ? undefined : family
}

async function loadTerminalFont(fonts: FontFaceSet, family: string | undefined, size: number): Promise<string> {
  if (family === undefined) throw terminalErrors.FONT_UNAVAILABLE({internal: {size}})
  await fonts.load(`${size}px ${family}`).catch((cause: unknown) => {
    throw terminalErrors.FONT_UNAVAILABLE(causeFrom(cause, {font: family}))
  })
  return family
}

function takesFocusOnPress(node: EventTarget, element: HTMLElement, view: Window & typeof globalThis): boolean {
  if (!(node instanceof view.HTMLElement) || node.matches(':disabled') || node.contains(element)) return false
  return node.tabIndex >= 0
}

type WidgetFrame = {readonly root: ShadowRoot | Document; readonly view: Window & typeof globalThis}

function widgetFrame(element: HTMLElement): WidgetFrame | undefined {
  const view = element.ownerDocument.defaultView
  if (view === null) return undefined
  const root = element.getRootNode()
  return root instanceof view.ShadowRoot || root instanceof view.Document ? {root, view} : undefined
}

function keyScope(frame: WidgetFrame): ShadowRoot | HTMLElement {
  return frame.root instanceof frame.view.Document ? frame.root.documentElement : frame.root
}

function typedIntoAField(target: EventTarget | null, view: Window & typeof globalThis): boolean {
  if (!(target instanceof view.HTMLElement)) return false
  return FIELD_TAGS.includes(target.tagName) || target.isContentEditable
}

function answeredByAnotherOwner(event: KeyboardEvent, element: HTMLElement, view: Window & typeof globalThis): boolean {
  if (event.defaultPrevented) return true
  const target = event.target
  if (target instanceof view.Node && element.contains(target)) return false
  return typedIntoAField(target, view)
}

function keepFocusInsideTheWidget(element: HTMLElement, {root, view}: WidgetFrame): void {
  makeEventListener(root, 'mousedown', (event) => {
    if (!element.contains(root.activeElement)) return
    if (event.composedPath().some((node) => node === element || takesFocusOnPress(node, element, view))) return
    event.preventDefault()
  })
}

function isPlainEnter(event: KeyboardEvent): boolean {
  if (event.isComposing || event.keyCode === 229) return false
  if (event.shiftKey || event.ctrlKey || event.altKey || event.metaKey) return false
  return event.type === 'keydown' && event.key === 'Enter'
}

async function openPty(server: ServerRef, request: PtyRequest): Promise<string> {
  const size = {cols: request.size.cols, rows: request.size.rows}
  const pty = await server.client.experimental.persistentPty.create({
    sessionId: request.sessionId,
    size,
    model: request.model,
  })
  return pty.id
}

export default function TerminalSurface(props: {
  session: MountedSession
  terminal: TerminalState
  terminalKey: string
}): JSX.Element {
  const ctx = usePlugin()
  const server = untrack(() => props.session.server)
  const sessionId = untrack(() => props.session.id)
  const terminalKey = untrack(() => props.terminalKey)
  const held: HeldPty = {ptyId: '', cursor: undefined}
  const [mounted, setMounted] = createSignal<HTMLDivElement>()
  const model = createTerminalModel({
    transport: untrack(() => props.terminal.transport(server.client.experimental.persistentPty, held)),
    beforeConnect: async (size) => {
      const request = {sessionId, size, model: untrack(() => props.terminal.spawnModel(sessionId))}
      const ptyId = await openPty(server, request).catch((cause: unknown) => {
        ctx.log.error({message: 'opening the session terminal failed', action: 'terminal', sessionId, error: cause})
        const error = terminalErrors.OPEN_FAILED(causeFrom(cause))
        ctx.toast.show({title: error.message, description: error.fix, variant: 'error'})
        props.terminal.fail(terminalKey, error)
        throw error
      })
      if (held.ptyId !== ptyId) Object.assign(held, {ptyId, cursor: undefined})
      props.terminal.opened({key: terminalKey, ptyId, model: request.model, busy: model.busy})
    },
    theme: () => {
      const element = untrack(mounted)
      return element
        ? readTerminalTheme(
            element,
            untrack(() => ctx.appearance.mode()),
          )
        : {}
    },
  })
  const fontSize = model.terminal.options.fontSize ?? 13
  const family = createMemo(() => {
    const element = mounted()
    return element && readTerminalFont(element, ctx.appearance.font('mono'))
  })
  const font = useQuery(() => {
    const name = family()
    return ctx.query('terminal-font', {
    input: {name, fontSize},
    queryFn: () => loadTerminalFont(document.fonts, name, fontSize),
    enabled: mounted() !== undefined,
    staleTime: Infinity,
    retry: false,
  })
  })
  const drawnFont = createMemo(() => {
    if (font.isSuccess) return font.data
    return font.isError ? FALLBACK_FONT : undefined
  })
  createKeyed(drawnFont, (drawn) => {
    model.terminal.options.fontFamily = drawn
    const element = mounted()
    if (element && element.clientWidth > 0 && element.clientHeight > 0) model.fit()
  })
  createKeyed(
    () => font.error,
    (error) => ctx.log.warn({message: 'the terminal font did not load', action: 'terminal', sessionId, cause: error}),
  )
  createKeyed(
    () => {
      const element = mounted()
      return element && {element, scheme: ctx.appearance.mode()}
    },
    ({element, scheme}) => {
      model.terminal.options.theme = readTerminalTheme(element, scheme)
    },
    {equals: (previous, next) => previous.element === next.element && previous.scheme === next.scheme},
  )
  onCleanup(() => props.terminal.closed(terminalKey))
  const terminal = untrack(() => props.terminal)
  const pasteHeldGrabs = (): boolean => {
    if (model.status() !== 'open' || terminal.held().length === 0) return true
    const block = terminal
      .takeHeld()
      .map((entry) => entry.text)
      .join('\n\n')
    model.paste(model.terminal.modes.bracketedPasteMode ? block : block.replaceAll(/[\r\n]+/g, ' '))
    model.sendInput('\r')
    return false
  }
  model.terminal.attachCustomKeyEventHandler((event) => {
    if (event.type === 'keydown' && event.key === 'Escape') event.preventDefault()
    if (!isPlainEnter(event)) return true
    if (pasteHeldGrabs()) return true
    event.preventDefault()
    return false
  })
  const shown = () => ctx.layout.state(PANEL_KEY, props.session) === 'visible'
  const interruptOnEscape = (element: HTMLDivElement) => {
    onMount(() => {
      const frame = widgetFrame(element)
      if (frame === undefined) return
      keepFocusInsideTheWidget(element, frame)
      makeEventListener<{keydown: KeyboardEvent}>(
        keyScope(frame),
        'keydown',
        (event) => {
          if (event.key !== 'Escape' || !model.busy() || !shown()) return
          if (answeredByAnotherOwner(event, element, frame.view)) return
          event.preventDefault()
          event.stopImmediatePropagation()
          model.sendInput(ESCAPE_KEY)
        },
        {capture: true},
      )
    })
  }
  return (
    <div
      ref={(element) => {
        onMount(() => setMounted(element))
        interruptOnEscape(element)
      }}
      class="flex flex-1 flex-col min-h-0"
    >
      <Terminal model={model} onBackToChat={() => ctx.layout.close(PANEL_KEY, props.session)} class="flex-1 min-h-0" />
    </div>
  )
}
