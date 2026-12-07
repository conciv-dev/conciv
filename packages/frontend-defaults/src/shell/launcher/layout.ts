import {createMemo, createSignal, onCleanup, untrack} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {createMediaQuery} from '@solid-primitives/media'
import {createWindowSize} from '@solid-primitives/resize-observer'
import {createTimer} from '@solid-primitives/timer'
import {Debouncer} from '@tanstack/pacer'
import {PHONE_MEDIA_QUERY} from '@internal/frontend-app-api/lib/media-query'

export type Size = {width: number; height: number}
export type Box = {left: number; top: number; width: number; height: number}
type InputMode = 'pointer' | 'key'
type Input = {mode: InputMode; key: string}
type LayoutSide = {vertical: 'above' | 'below'; horizontal: 'left' | 'right'}

const RELEASE_MS = 150
const FOCUS_CHECK_MS = 250
const MODIFIER_KEYS = ['Shift', 'Control', 'Alt', 'Meta', 'CapsLock']
const INPUT_ATTRIBUTE = 'data-input'

type HoldAt = {launcher: Element; pointerInside: boolean; holds: (active: Element) => boolean}
type PanelWatch = {element: HTMLElement; watch: () => void; fills: () => boolean}

export function viewportWidth(): number {
  return document.documentElement.clientWidth || window.innerWidth
}

export function viewportHeight(): number {
  return document.documentElement.clientHeight || window.innerHeight
}

export function remToPx(rem: number): number {
  return rem * (Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16)
}

function sameSize(a: Size, b: Size): boolean {
  return a.width === b.width && a.height === b.height
}

function sameInput(a: Input, b: Input): boolean {
  return a.mode === b.mode && a.key === b.key
}

function isEditable(node: EventTarget | undefined): boolean {
  if (!(node instanceof Element)) return false
  if (node instanceof HTMLElement && node.isContentEditable) return true
  return node.localName === 'input' || node.localName === 'textarea'
}

function activeWithin(launcher: Element): Element | null {
  const root = launcher.getRootNode()
  if (root instanceof ShadowRoot) return document.activeElement === root.host ? root.activeElement : null
  return document.activeElement
}

function focusHolds(at: HoldAt): boolean {
  const active = activeWithin(at.launcher)
  return !!active && at.launcher.contains(active) && active.matches(':focus-visible') && at.holds(active)
}

export function createLauncherLayout(options: {panelMinWidth: () => number}) {
  const windowSize = createWindowSize()
  const viewport = createMemo(
    (): Size => {
      const resized = {width: windowSize.width, height: windowSize.height}
      return {width: viewportWidth() || resized.width, height: viewportHeight() || resized.height}
    },
    undefined,
    {equals: sameSize},
  )
  const narrow = createMediaQuery(PHONE_MEDIA_QUERY)
  const [visible, setVisible] = createSignal(document.visibilityState === 'visible')
  makeEventListener(document, 'visibilitychange', () => setVisible(document.visibilityState === 'visible'))
  const [fontsReady, setFontsReady] = createSignal(document.fonts.status === 'loaded')
  const readFonts = (): void => {
    setFontsReady(document.fonts.status === 'loaded')
  }
  makeEventListener(document.fonts, 'loading', readFonts)
  makeEventListener(document.fonts, 'loadingdone', readFonts)
  const [launcher, setLauncher] = createSignal<Box | null>(null)
  const [held, setHeld] = createSignal(false)
  const [input, setInput] = createSignal<Input>({mode: 'pointer', key: ''}, {equals: sameInput})
  const [typing, setTyping] = createSignal(false)
  const [panel, setPanel] = createSignal<PanelWatch | undefined>()
  const [focusCheck, setFocusCheck] = createSignal<HoldAt | null>(null)
  const hosts: {main: HTMLElement | null; frames: Set<HTMLElement>} = {main: null, frames: new Set()}

  const side = createMemo((): LayoutSide => {
    const box = launcher()
    const window = viewport()
    const below = !!box && box.top + box.height / 2 < window.height / 2
    const right = !box || box.left + box.width / 2 >= window.width / 2
    return {vertical: below ? 'below' : 'above', horizontal: right ? 'left' : 'right'}
  })

  const everyHost = (): HTMLElement[] => (hosts.main ? [hosts.main, ...hosts.frames] : [...hosts.frames])

  const mark = (mode: InputMode): void => {
    everyHost()
      .filter((each) => each.getAttribute(INPUT_ATTRIBUTE) !== mode)
      .forEach((each) => each.setAttribute(INPUT_ATTRIBUTE, mode))
  }

  const markInput = (next: {mode: InputMode; key?: string}): void => {
    setInput({mode: next.mode, key: next.key ?? untrack(input).key})
    mark(next.mode)
  }

  makeEventListener(
    document,
    'keydown',
    (event: KeyboardEvent) => {
      if (MODIFIER_KEYS.includes(event.key)) return
      markInput({mode: 'key', key: event.key})
    },
    {capture: true},
  )
  const markPointer = (): void => markInput({mode: 'pointer'})
  makeEventListener(document, 'pointerdown', markPointer, {capture: true})
  makeEventListener(document, 'pointermove', markPointer, {capture: true, passive: true})

  const insideHost = (event: Event): boolean => {
    const path = event.composedPath()
    return everyHost().some((each) => path.includes(each))
  }
  makeEventListener(
    document,
    'focusin',
    (event: FocusEvent) => {
      if (insideHost(event)) setTyping(isEditable(event.composedPath()[0]))
    },
    {capture: true},
  )
  makeEventListener(
    document,
    'focusout',
    (event: FocusEvent) => {
      if (insideHost(event)) setTyping(false)
    },
    {capture: true},
  )

  const host = (element: HTMLElement): void => {
    hosts.main = element
    element.setAttribute(INPUT_ATTRIBUTE, untrack(input).mode)
  }

  const addHost = (element: HTMLElement): (() => void) => {
    hosts.frames.add(element)
    element.setAttribute(INPUT_ATTRIBUTE, untrack(input).mode)
    return () => {
      hosts.frames.delete(element)
      if (element.shadowRoot?.activeElement) setTyping(false)
    }
  }

  const release = new Debouncer(() => setHeld(false), {wait: RELEASE_MS})
  onCleanup(() => release.cancel())

  const hold = (at: HoldAt): void => {
    release.cancel()
    setFocusCheck(null)
    if (at.pointerInside) {
      setHeld(true)
      return
    }
    if (focusHolds(at)) {
      setHeld(true)
      setFocusCheck(at)
      return
    }
    release.maybeExecute()
  }

  createTimer(
    () => {
      const at = untrack(focusCheck)
      if (at && !focusHolds(at)) hold({...at, pointerInside: at.launcher.matches(':hover')})
    },
    () => (focusCheck() ? FOCUS_CHECK_MS : false),
    setInterval,
  )

  const panelRect = (): DOMRect | null => {
    const current = panel()
    if (!current) return null
    current.watch()
    const {element} = current
    return element.isConnected && element.getAttribute('aria-hidden') !== 'true'
      ? element.getBoundingClientRect()
      : null
  }

  return {
    viewport,
    narrow,
    side,
    visible,
    fontsReady,
    held,
    typing,
    input,
    animateNext: markPointer,
    launcher,
    setLauncher,
    hold,
    host,
    addHost,
    frameHosts: (): ReadonlySet<HTMLElement> => hosts.frames,
    markInput,
    setPanel,
    panel: {
      minWidth: options.panelMinWidth,
      rect: panelRect,
      fills: (): boolean => panel()?.fills() ?? false,
    },
  }
}

export type LauncherLayout = ReturnType<typeof createLauncherLayout>
