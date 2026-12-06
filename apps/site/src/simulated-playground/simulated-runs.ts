import {startInView} from '@/lib/use-timed-sequence'
import type {PlaygroundSpeed} from '@/playground/shell-api'
import {demoAppSelector, type SimulatedPlayground} from './simulated-playgrounds'
import type {SimulatedPlayback, SimulatedStepLabel} from './start-simulated-playground'

export type SimulatedRunsState = {
  readonly failure: string | undefined
  readonly ready: boolean
  readonly started: boolean
  readonly paused: boolean
  readonly ended: boolean
  readonly steps: readonly SimulatedStepLabel[]
  readonly step: number
  readonly count: number
  readonly pageChanges: number
  readonly speed: PlaygroundSpeed
  readonly seconds: number
}

export const SIMULATED_START: SimulatedRunsState = {
  failure: undefined,
  ready: false,
  started: false,
  paused: false,
  ended: false,
  steps: [],
  step: -1,
  count: 0,
  pageChanges: 0,
  speed: 1,
  seconds: 0,
}

const CLOCK_TICK_MS = 1000

function describeFailure(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function reducedMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches
}

type MountedPlayback = {
  readonly playback: SimulatedPlayback
  run: AbortController | undefined
  resetting: Promise<void>
}

export function createSimulatedRuns(playground: SimulatedPlayground) {
  let state = SIMULATED_START
  const listeners = new Set<() => void>()
  const view: {
    mounted: MountedPlayback | undefined
    clock: ReturnType<typeof setInterval> | undefined
    visible: boolean
  } = {mounted: undefined, clock: undefined, visible: false}

  const set = (next: Partial<SimulatedRunsState>): void => {
    state = {...state, ...next}
    listeners.forEach((listener) => listener())
  }
  const stopClock = (): void => {
    clearInterval(view.clock)
    view.clock = undefined
  }
  const runClock = (): void => {
    if (view.clock !== undefined) return
    view.clock = setInterval(() => set({seconds: state.seconds + 1}), CLOCK_TICK_MS)
  }
  const nextRun = (mounted: MountedPlayback): AbortController => {
    mounted.run?.abort()
    const run = new AbortController()
    mounted.run = run
    return run
  }
  const play = ({playback}: MountedPlayback, run: AbortController): void => {
    set({started: true, paused: false, ended: false, step: -1, seconds: 0, count: 0, pageChanges: 0})
    runClock()
    playback
      .play(run.signal)
      .then(() => {
        if (run.signal.aborted) return
        stopClock()
        set({ended: true})
      })
      .catch((error: unknown) => {
        if (run.signal.aborted) return
        stopClock()
        set({failure: describeFailure(error)})
      })
  }
  const startWhenShown = (): void => {
    const mounted = view.mounted
    if (mounted === undefined || !view.visible || state.started) return
    play(mounted, nextRun(mounted))
  }

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    read: () => state,
    observe: (element: HTMLElement | null) => {
      if (element === null) return undefined
      return startInView(element, () => {
        view.visible = true
        startWhenShown()
      })
    },
    mountPanel: (host: HTMLDivElement | null) => {
      if (host === null) return undefined
      const lifetime = new AbortController()
      const owned: {mounted: MountedPlayback | undefined} = {mounted: undefined}
      Promise.all([import('./start-simulated-playground'), playground.load()])
        .then(([{startSimulatedPlayground}, script]) =>
          startSimulatedPlayground({
            host,
            script: script.default,
            session: playground.session,
            root: demoAppSelector(playground),
            reducedMotion: reducedMotion(),
            mounting: lifetime.signal,
            onStep: (step) => {
              if (!lifetime.signal.aborted) set({step})
            },
          }),
        )
        .then((playback) => {
          if (lifetime.signal.aborted) return playback.dispose()
          playback.setSpeed(state.speed)
          const mounted: MountedPlayback = {playback, run: undefined, resetting: Promise.resolve()}
          owned.mounted = mounted
          view.mounted = mounted
          set({ready: true, steps: playback.steps})
          startWhenShown()
        })
        .catch((error: unknown) => {
          if (!lifetime.signal.aborted) set({failure: describeFailure(error)})
        })
      return () => {
        lifetime.abort()
        const mounted = owned.mounted
        mounted?.run?.abort()
        mounted?.playback.dispose()
        if (view.mounted !== mounted) return
        view.mounted = undefined
        stopClock()
        set({ready: false, started: false, paused: false, ended: false, step: -1})
      }
    },
    toggle: (): void => {
      const mounted = view.mounted
      if (mounted === undefined || !state.started || state.ended) return
      if (state.paused) {
        mounted.playback.resume()
        runClock()
        set({paused: false})
        return
      }
      mounted.playback.hold()
      stopClock()
      set({paused: true})
    },
    restart: (): void => {
      const mounted = view.mounted
      if (mounted === undefined) return
      const run = nextRun(mounted)
      stopClock()
      mounted.playback.resume()
      set({paused: false, ended: false, step: -1})
      mounted.resetting = mounted.resetting
        .then(async () => {
          if (run.signal.aborted) return
          await mounted.playback.reset()
          if (!run.signal.aborted) play(mounted, run)
        })
        .catch((error: unknown) => {
          if (!run.signal.aborted) set({failure: describeFailure(error)})
        })
    },
    setSpeed: (speed: PlaygroundSpeed): void => {
      view.mounted?.playback.setSpeed(speed)
      set({speed})
    },
    count: (): void => set({count: state.count + 1, pageChanges: state.pageChanges + 1}),
  }
}
