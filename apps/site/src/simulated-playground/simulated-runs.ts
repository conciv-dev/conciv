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

export function createSimulatedRuns(playground: SimulatedPlayground) {
  let state = SIMULATED_START
  const listeners = new Set<() => void>()
  const live: {
    playback: SimulatedPlayback | undefined
    run: AbortController | undefined
    resetting: Promise<void>
    clock: ReturnType<typeof setInterval> | undefined
    visible: boolean
  } = {playback: undefined, run: undefined, resetting: Promise.resolve(), clock: undefined, visible: false}

  const set = (next: Partial<SimulatedRunsState>): void => {
    state = {...state, ...next}
    listeners.forEach((listener) => listener())
  }
  const stopClock = (): void => {
    clearInterval(live.clock)
    live.clock = undefined
  }
  const runClock = (): void => {
    if (live.clock !== undefined) return
    live.clock = setInterval(() => set({seconds: state.seconds + 1}), CLOCK_TICK_MS)
  }
  const nextRun = (): AbortController => {
    live.run?.abort()
    const run = new AbortController()
    live.run = run
    return run
  }
  const play = (playback: SimulatedPlayback, run: AbortController): void => {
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
    if (live.playback === undefined || !live.visible || state.started) return
    play(live.playback, nextRun())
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
        live.visible = true
        startWhenShown()
      })
    },
    mountPanel: (host: HTMLDivElement | null) => {
      if (host === null) return undefined
      const lifetime = new AbortController()
      Promise.all([import('./start-simulated-playground'), playground.load()])
        .then(([{startSimulatedPlayground}, script]) =>
          startSimulatedPlayground({
            host,
            script: script.default,
            session: playground.session,
            root: demoAppSelector(playground),
            reducedMotion: reducedMotion(),
            onStep: (step) => {
              if (!lifetime.signal.aborted) set({step})
            },
          }),
        )
        .then((playback) => {
          if (lifetime.signal.aborted) return playback.dispose()
          live.playback = playback
          set({ready: true, steps: playback.steps})
          startWhenShown()
        })
        .catch((error: unknown) => {
          if (!lifetime.signal.aborted) set({failure: describeFailure(error)})
        })
      return () => {
        lifetime.abort()
        live.run?.abort()
        stopClock()
        live.playback?.dispose()
        live.playback = undefined
        set({ready: false, started: false, paused: false, ended: false, step: -1})
      }
    },
    toggle: (): void => {
      const playback = live.playback
      if (playback === undefined || !state.started || state.ended) return
      if (state.paused) {
        playback.resume()
        runClock()
        set({paused: false})
        return
      }
      playback.hold()
      stopClock()
      set({paused: true})
    },
    restart: (): void => {
      const playback = live.playback
      if (playback === undefined) return
      const run = nextRun()
      stopClock()
      playback.resume()
      set({paused: false, ended: false, step: -1})
      live.resetting = live.resetting
        .then(async () => {
          if (run.signal.aborted) return
          await playback.reset()
          if (!run.signal.aborted) play(playback, run)
        })
        .catch((error: unknown) => {
          if (!run.signal.aborted) set({failure: describeFailure(error)})
        })
    },
    setSpeed: (speed: PlaygroundSpeed): void => {
      live.playback?.setSpeed(speed)
      set({speed})
    },
    count: (): void => set({count: state.count + 1, pageChanges: state.pageChanges + 1}),
  }
}
