import type {z} from 'zod'
import type {PageEdit, PlaygroundProgress} from './script'
import type {PlaygroundScriptId} from './playground-scripts'
import {
  type MountedPlayground,
  mountPlayground,
  type Playback,
  PlaygroundCommand,
  playgroundReport,
  withFocus,
} from './shell-api'

type Widget = {
  readonly host: HTMLDivElement
  readonly mounted: MountedPlayground
  readonly ready: Promise<void>
}

type FrameWidgetsOptions = {
  readonly script: PlaygroundScriptId
  readonly container: HTMLElement
  readonly editPage: (edit: PageEdit) => void
  readonly resetPage: () => void
}

function failureText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function report(update: Parameters<typeof playgroundReport>[0]): void {
  window.parent.postMessage(playgroundReport(update), location.origin)
}

const RETIRE_DEADLINE = 1000

function freezeAnimations(host: HTMLElement, command: 'hold' | 'resume'): void {
  const animations = [...host.getAnimations({subtree: true}), ...(host.shadowRoot?.getAnimations() ?? [])]
  animations
    .filter((animation) => animation.playState === (command === 'hold' ? 'running' : 'paused'))
    .forEach((animation) => (command === 'hold' ? animation.pause() : animation.play()))
}

function showHost(host: HTMLDivElement, shown: boolean): void {
  host.style.visibility = shown ? '' : 'hidden'
  host.style.clipPath = shown ? '' : 'inset(100%)'
  host.inert = !shown
  if (shown) host.removeAttribute('aria-hidden')
  else host.setAttribute('aria-hidden', 'true')
}

function refuseFrameFocus(): () => void {
  const frame = window.frameElement
  const realm = frame?.ownerDocument.defaultView
  if (frame === null || realm === null || realm === undefined) return () => undefined
  if (!(frame instanceof realm.HTMLElement)) return () => undefined
  const refusing = new AbortController()
  const reader = {holds: false}
  window.addEventListener(
    'blur',
    () => {
      reader.holds = false
    },
    {signal: refusing.signal},
  )
  document.addEventListener(
    'focusin',
    () => {
      if (reader.holds || navigator.userActivation.isActive) {
        reader.holds = true
        return
      }
      frame.blur()
    },
    {capture: true, signal: refusing.signal},
  )
  return () => refusing.abort()
}

type FrameCommand = Exclude<z.infer<typeof PlaygroundCommand>, {command: 'reset'}>

function follow(command: FrameCommand, playback: Playback, host: HTMLElement): void {
  if (command.command === 'speed') return playback.setSpeed(command.speed)
  if (command.command === 'start') return playback.start(command.speed, command.from)
  playback[command.command]()
  freezeAnimations(host, command.command)
}

export function createFrameWidgets(options: FrameWidgetsOptions): () => void {
  const refusingFocus = refuseFrameFocus()
  const slots: {current: Widget | undefined; spare: Widget | undefined; swapping: boolean} = {
    current: undefined,
    spare: undefined,
    swapping: false,
  }
  const listening = new AbortController()
  const boot = (): Widget => {
    const host = document.createElement('div')
    host.className = 'absolute inset-0 [contain:layout]'
    showHost(host, false)
    options.container.appendChild(host)
    const ready = Promise.withResolvers<void>()
    const widget: Widget = {
      host,
      ready: ready.promise,
      mounted: mountPlayground({
        host,
        script: options.script,
        editPage: (edit) => {
          if (slots.current === widget) options.editPage(edit)
        },
        onProgress: (progress: PlaygroundProgress) => {
          if (slots.current !== widget) return
          report({progress})
        },
        onReady: () => ready.resolve(),
        onFailure: (error) => report({failed: true, error: failureText(error)}),
        withFocus,
        hostInert: true,
      }),
    }
    void widget.ready.then(() => {
      if (slots.current !== widget) return
      showHost(host, true)
      report({ready: true})
    })
    return widget
  }
  const dispose = (widget: Widget | undefined): void => {
    widget?.mounted.stop()
    widget?.host.remove()
  }
  const retiring = new Set<Widget>()
  const drain = (): void => {
    const dying = [...retiring]
    retiring.clear()
    dying.forEach(dispose)
  }
  const retire = (widget: Widget | undefined): void => {
    if (widget === undefined) return
    showHost(widget.host, false)
    widget.mounted.playback()?.hold()
    retiring.add(widget)
    requestAnimationFrame(() => setTimeout(drain))
    setTimeout(drain, RETIRE_DEADLINE)
  }
  const bootSpare = (): void => {
    if (slots.spare === undefined && !listening.signal.aborted) slots.spare = boot()
  }
  const reset = async (): Promise<void> => {
    if (slots.swapping) return
    slots.swapping = true
    bootSpare()
    const next = slots.spare
    await next?.ready
    slots.swapping = false
    if (next === undefined || listening.signal.aborted) return
    options.resetPage()
    showHost(next.host, true)
    const previous = slots.current
    slots.current = next
    slots.spare = undefined
    report({ready: true})
    retire(previous)
  }
  slots.current = boot()
  window.addEventListener(
    'message',
    (event: MessageEvent<unknown>) => {
      if (event.source !== window.parent || event.origin !== location.origin) return
      const parsed = PlaygroundCommand.safeParse(event.data)
      if (!parsed.success) return
      if (parsed.data.command === 'reset') {
        void reset()
        return
      }
      const current = slots.current
      const playback = current?.mounted.playback()
      if (current === undefined || playback === undefined) return
      follow(parsed.data, playback, current.host)
    },
    {signal: listening.signal},
  )
  return () => {
    refusingFocus()
    listening.abort()
    drain()
    dispose(slots.current)
    dispose(slots.spare)
  }
}
