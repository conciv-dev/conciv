import {z} from 'zod'
import type {PlaygroundScriptId} from './playground-scripts'
import type {PageEdit, PlaygroundProgress} from './script'

export type StartPlaygroundOptions = {
  readonly host: HTMLElement
  readonly script: PlaygroundScriptId
  readonly reducedMotion: boolean
  readonly editPage: (edit: PageEdit) => void
  readonly onProgress?: (progress: PlaygroundProgress) => void
  readonly onReady?: () => void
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

const PlaygroundSpeed = z.literal([0.5, 1, 2])

export type PlaygroundSpeed = z.infer<typeof PlaygroundSpeed>

export const PLAYGROUND_SPEEDS: readonly PlaygroundSpeed[] = [...PlaygroundSpeed.values]

const PlaygroundInstruction = z.discriminatedUnion('command', [
  z.object({command: z.enum(['hold', 'resume'])}),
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
      ended: z.boolean(),
    }),
  }),
  z.object({ready: z.literal(true)}),
])

type PlaygroundUpdate = z.infer<typeof PlaygroundUpdate>

export const PlaygroundReport = z.intersection(z.object({source: z.literal(PLAYGROUND_SOURCE)}), PlaygroundUpdate)

export function playgroundCommand(instruction: PlaygroundInstruction): z.infer<typeof PlaygroundCommand> {
  return {source: PLAYGROUND_SOURCE, ...instruction}
}

export function playgroundReport(update: PlaygroundUpdate): z.infer<typeof PlaygroundReport> {
  return {source: PLAYGROUND_SOURCE, ...update}
}

const ShellModule = z.object({
  startPlayground: z.custom<StartPlayground>((value) => typeof value === 'function'),
})

async function loadPlayground(): Promise<StartPlayground> {
  const loaded: unknown = await import(/* @vite-ignore */ new URL(PLAYGROUND_SHELL_URL, document.baseURI).href)
  return ShellModule.parse(loaded).startPlayground
}

export type MountPlaygroundOptions = Omit<StartPlaygroundOptions, 'reducedMotion'> & {
  readonly onFailure: (error: unknown) => void
}

export type MountedPlayground = {
  readonly playback: () => Playback | undefined
  readonly stop: () => void
}

export function mountPlayground({onFailure, ...options}: MountPlaygroundOptions): MountedPlayground {
  const state: {closed: boolean; playback: Playback | undefined} = {closed: false, playback: undefined}
  loadPlayground()
    .then((startPlayground) => {
      if (state.closed) return
      const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches
      state.playback = startPlayground({...options, reducedMotion})
    })
    .catch((error: unknown) => {
      if (!state.closed) onFailure(error)
    })
  return {
    playback: () => state.playback,
    stop: () => {
      state.closed = true
      state.playback?.stop()
    },
  }
}
