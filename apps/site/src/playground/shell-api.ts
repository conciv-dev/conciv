import {z} from 'zod'
import type {PlaygroundScriptId} from './playground-scripts'
import type {PageEdit, PlaygroundProgress} from './script'

type StartPlaygroundOptions = {
  readonly host: HTMLElement
  readonly script: PlaygroundScriptId
  readonly reducedMotion: boolean
  readonly editPage: (edit: PageEdit) => void
  readonly onProgress?: (progress: PlaygroundProgress) => void
  readonly onReady?: () => void
  readonly onFailure?: (error: unknown) => void
  readonly withFocus?: <Value>(signal: AbortSignal, run: () => Promise<Value>) => Promise<Value>
}

export type Playback = {
  readonly stop: () => void
  readonly hold: () => void
  readonly resume: () => void
  readonly setSpeed: (speed: PlaygroundSpeed) => void
  readonly start: (speed: PlaygroundSpeed) => void
}

export type StartPlayground = (options: StartPlaygroundOptions) => Playback

export const PLAYGROUND_HOST_CLASS = 'pointer-events-none fixed inset-0 z-2147483000'

const PLAYGROUND_SHELL_URL = '/playground-shell/start-playground.js'

const PLAYGROUND_SOURCE = 'conciv-playground'

const FRAME_IN_VIEW = 0.25

const FOCUS_LOCK = 'conciv-playground-focus'

const PlaygroundSpeed = z.literal([0.5, 1, 2])

export type PlaygroundSpeed = z.infer<typeof PlaygroundSpeed>

export const PLAYGROUND_SPEEDS: readonly PlaygroundSpeed[] = [...PlaygroundSpeed.values]

const PlaygroundInstruction = z.discriminatedUnion('command', [
  z.object({command: z.enum(['hold', 'resume'])}),
  z.object({command: z.literal('reset')}),
  z.object({command: z.enum(['speed', 'start']), speed: PlaygroundSpeed}),
])

type PlaygroundInstruction = z.infer<typeof PlaygroundInstruction>

export const PlaygroundCommand = z.intersection(z.object({source: z.literal(PLAYGROUND_SOURCE)}), PlaygroundInstruction)

const PlaygroundUpdate = z.union([
  z.object({
    progress: z.object({
      turn: z.number(),
      turns: z.number(),
      step: z.number(),
      steps: z.number(),
      pageChanges: z.number(),
      count: z.number(),
      queued: z.number(),
      ended: z.boolean(),
    }),
  }),
  z.object({ready: z.literal(true)}),
  z.object({failed: z.literal(true)}),
])

type PlaygroundUpdate = z.infer<typeof PlaygroundUpdate>

export const PlaygroundReport = z.intersection(z.object({source: z.literal(PLAYGROUND_SOURCE)}), PlaygroundUpdate)

export function playgroundCommand(instruction: PlaygroundInstruction): z.infer<typeof PlaygroundCommand> {
  return {source: PLAYGROUND_SOURCE, ...instruction}
}

export function playgroundReport(update: PlaygroundUpdate): z.infer<typeof PlaygroundReport> {
  return {source: PLAYGROUND_SOURCE, ...update}
}

export function isTextField(target: unknown): target is HTMLElement {
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return true
  return target instanceof HTMLElement && target.isContentEditable
}

function focusChange(target: Document, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = new AbortController()
    const changed = (): void => {
      done.abort()
      requestAnimationFrame(() => resolve())
    }
    target.addEventListener('focusin', changed, {signal: done.signal})
    target.addEventListener('focusout', changed, {signal: done.signal})
    signal.addEventListener('abort', changed, {signal: done.signal})
  })
}

const TEXT_FIELDS = ['INPUT', 'TEXTAREA', 'SELECT']

function readerBusy(parent: Document): boolean {
  const active = parent.activeElement
  const realm = parent.defaultView
  if (realm === null || !(active instanceof realm.HTMLElement)) return false
  if (window.frameElement?.closest('[role=figure]')?.contains(active) === true) return false
  return TEXT_FIELDS.includes(active.tagName) || active.isContentEditable
}

function frameInView(frame: Element, signal: AbortSignal): Promise<void> {
  const realm = frame.ownerDocument.defaultView
  if (realm === null) return Promise.resolve()
  return new Promise((resolve) => {
    const observer = new realm.IntersectionObserver(
      ([entry]) => {
        if (entry === undefined || entry.intersectionRatio < FRAME_IN_VIEW) return
        observer.disconnect()
        resolve()
      },
      {threshold: [0, FRAME_IN_VIEW]},
    )
    observer.observe(frame)
    signal.addEventListener(
      'abort',
      () => {
        observer.disconnect()
        resolve()
      },
      {once: true},
    )
  })
}

export function pageLock(name: string, page: Window): string {
  return `${name}:${page.performance.timeOrigin}`
}

function frameShown(frame: Element): boolean {
  const rect = frame.getBoundingClientRect()
  const shown = Math.min(rect.bottom, window.parent.innerHeight) - Math.max(rect.top, 0)
  return rect.height > 0 && shown / rect.height >= FRAME_IN_VIEW
}

async function mayTakeFocus(signal: AbortSignal): Promise<void> {
  const parent = window.parent === window ? undefined : window.parent.document
  const frame = window.frameElement
  if (parent === undefined || frame === null || signal.aborted) return
  await frameInView(frame, signal)
  if (signal.aborted || !readerBusy(parent)) return
  await focusChange(parent, signal)
  return mayTakeFocus(signal)
}

function focusFree(): boolean {
  const frame = window.frameElement
  if (window.parent === window || frame === null) return true
  return frameShown(frame) && !readerBusy(window.parent.document)
}

function widgetFrames(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
}

type Taken<Value> = {readonly taken: true; readonly value: Value} | {readonly taken: false}

export async function withFocus<Value>(signal: AbortSignal, run: () => Promise<Value>): Promise<Value> {
  await mayTakeFocus(signal)
  const outcome = await navigator.locks.request(
    pageLock(FOCUS_LOCK, window.parent),
    {signal},
    async (): Promise<Taken<Value>> => {
      if (!focusFree()) return {taken: false}
      const value = await run()
      await widgetFrames()
      return {taken: true, value}
    },
  )
  if (outcome.taken) return outcome.value
  await widgetFrames()
  return withFocus(signal, run)
}

const ShellModule = z.object({
  startPlayground: z.custom<StartPlayground>((value) => typeof value === 'function'),
})

async function loadPlayground(): Promise<StartPlayground> {
  const loaded: unknown = await import(/* @vite-ignore */ new URL(PLAYGROUND_SHELL_URL, document.baseURI).href)
  return ShellModule.parse(loaded).startPlayground
}

type MountPlaygroundOptions = Omit<StartPlaygroundOptions, 'reducedMotion' | 'onFailure'> & {
  readonly onFailure: (error: unknown) => void
  readonly hostInert?: boolean
}

export type MountedPlayground = {
  readonly playback: () => Playback | undefined
  readonly stop: () => void
}

export function mountPlayground({onFailure, hostInert = false, ...options}: MountPlaygroundOptions): MountedPlayground {
  const state: {closed: boolean; playback: Playback | undefined} = {closed: false, playback: undefined}
  const closing = new AbortController()
  loadPlayground()
    .then((startPlayground) => {
      if (state.closed) return
      const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
      const start = (released: () => void): void => {
        const playback = startPlayground({
          ...options,
          reducedMotion,
          onFailure: (error) => {
            if (!state.closed) onFailure(error)
          },
          onReady: () => {
            released()
            options.onReady?.()
          },
        })
        state.playback = {
          ...playback,
          hold: () => {
            released()
            playback.hold()
          },
        }
      }
      if (options.withFocus === undefined || hostInert) return start(() => undefined)
      return options.withFocus(
        closing.signal,
        () =>
          new Promise<void>((resolve) => {
            closing.signal.addEventListener('abort', () => resolve(), {once: true})
            start(resolve)
          }),
      )
    })
    .catch((error: unknown) => {
      if (!state.closed) onFailure(error)
    })
  return {
    playback: () => state.playback,
    stop: () => {
      state.closed = true
      closing.abort()
      state.playback?.stop()
    },
  }
}
