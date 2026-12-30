import {followPlayground, tellPlayground} from './follow-playground'
import {isTextField, type PlaygroundSpeed} from '@/playground/shell-api'
import {type PlaygroundProgress, type PlaygroundScript, startProgress} from '@/playground/script'

const CLOCK_TICK = 250

const IN_VIEW = 0.25

const NEAR_VIEW = '-12% 0px 50% 0px'

const MOUNT_DWELL = 600

const REDUCED_MOTION = '(prefers-reduced-motion: reduce)'

type Frame = {readonly id: number; readonly ready: boolean}

export type RunsState = {
  readonly frame: Frame | undefined
  readonly failure: string | undefined
  readonly progress: PlaygroundProgress
  readonly started: boolean
  readonly played: boolean
  readonly paused: boolean
  readonly speed: PlaygroundSpeed
  readonly seconds: number
}

function shownShare(element: Element): number {
  const rect = element.getBoundingClientRect()
  const shown = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0)
  return rect.height > 0 ? Math.max(shown, 0) / rect.height : 0
}

export function createPlaygroundRuns(script: PlaygroundScript) {
  const startValues = startProgress(script)
  let state: RunsState = {
    frame: undefined,
    failure: undefined,
    progress: startValues,
    started: false,
    played: false,
    paused: false,
    speed: 1,
    seconds: 0,
  }
  let lastId = 0
  let visible = false
  let near = false
  let hidden = false
  let still = false
  let running = false
  let begun = false
  let halted = false
  let readerTyping = false
  let waitingStart: number | undefined
  let dwell: ReturnType<typeof setTimeout> | undefined
  const clicked = {inside: false}
  const clock: {total: number; since: number | undefined; timer: ReturnType<typeof setInterval> | undefined} = {
    total: 0,
    since: undefined,
    timer: undefined,
  }
  const elements: Record<number, HTMLIFrameElement | undefined> = {}
  const refs: Record<number, ((element: HTMLIFrameElement | null) => (() => void) | undefined) | undefined> = {}
  const listeners = new Set<() => void>()

  const set = (next: Partial<RunsState>): void => {
    state = {...state, ...next}
    listeners.forEach((listener) => listener())
  }
  const clockMs = (): number => clock.total + (clock.since === undefined ? 0 : performance.now() - clock.since)
  const tickClock = (): void => {
    const seconds = Math.floor(clockMs() / 1000)
    if (seconds !== state.seconds) set({seconds})
  }
  const runClock = (): void => {
    if (clock.since !== undefined) return
    clock.since = performance.now()
    clock.timer = setInterval(tickClock, CLOCK_TICK)
  }
  const stopClock = (): void => {
    if (clock.since === undefined) return
    clock.total = clockMs()
    clock.since = undefined
    clearInterval(clock.timer)
    tickClock()
  }
  const tell = (instruction: Parameters<typeof tellPlayground>[1]): void => {
    const id = state.frame?.id
    tellPlayground(id === undefined ? undefined : elements[id], instruction)
  }

  const held = (): boolean => state.paused || hidden || readerTyping || (!begun && !visible)
  const start = (id: number): void => {
    waitingStart = held() ? id : undefined
    if (held()) return
    running = true
    begun = true
    runClock()
    set({started: !still, played: true})
    tell({command: 'start', speed: state.speed, from: still ? startValues.steps : 0})
  }
  const clear = (): void => {
    stopClock()
    running = false
    begun = false
    waitingStart = undefined
  }
  const rewind = (): void => {
    clock.total = 0
    set({progress: startValues, seconds: 0})
  }
  const openFrame = (): void => {
    lastId += 1
    set({frame: {id: lastId, ready: false}, failure: undefined, played: false})
  }
  const mount = (): void => {
    dwell = undefined
    if (state.frame !== undefined || state.failure !== undefined || !near) return
    openFrame()
  }
  const restartRun = (): void => {
    followHold()
    tell({command: 'reset'})
  }
  const failed = (id: number, error: string): void => {
    if (state.frame?.id !== id) return
    clear()
    rewind()
    set({frame: undefined, started: false, failure: error, paused: false})
    followHold()
  }
  const ready = (id: number): void => {
    if (state.frame?.id !== id) return
    if (begun) {
      clear()
      rewind()
      set({paused: false})
      followHold()
    }
    set({frame: {id, ready: !still}})
    start(id)
  }
  const progressed = (id: number, progress: PlaygroundProgress): void => {
    if (state.frame?.id !== id) return
    set({progress})
    if (!progress.ended) return
    stopClock()
    if (still) set({frame: {id, ready: true}, started: true})
  }
  const frameRef = (id: number) => {
    refs[id] ??= (element: HTMLIFrameElement | null) => {
      if (element === null) return
      elements[id] = element
      const clicks = new AbortController()
      element.addEventListener(
        'load',
        () =>
          element.contentWindow?.addEventListener(
            'pointerdown',
            (event) => {
              if (event.isTrusted) clicked.inside = true
            },
            {capture: true, signal: clicks.signal},
          ),
        {signal: clicks.signal},
      )
      const stop = followPlayground(element, {
        onReady: () => ready(id),
        onFailed: (error) => failed(id, error),
        onProgress: (progress) => progressed(id, progress),
      })
      return () => {
        stop()
        clicks.abort()
        delete elements[id]
        delete refs[id]
      }
    }
    return refs[id]
  }

  const followHold = (): void => {
    if (held() === halted) return
    halted = held()
    if (halted) {
      tell({command: 'hold'})
      stopClock()
      return
    }
    tell({command: 'resume'})
    if (running && !state.progress.ended) runClock()
    if (waitingStart !== undefined) start(waitingStart)
  }

  const watchReader = (element: HTMLElement): (() => void) => {
    const doc = element.ownerDocument
    const listening = new AbortController()
    const reader: {field: HTMLElement | undefined} = {field: undefined}
    const follow = (typing: boolean): void => {
      if (typing === readerTyping) return
      readerTyping = typing
      followHold()
    }
    const ours = (active: Element | null): boolean =>
      active instanceof HTMLIFrameElement && Object.values(elements).includes(active)
    const settle = (): void => {
      const active = doc.activeElement
      if (active instanceof HTMLIFrameElement) {
        if (!ours(active)) return
        if (!clicked.inside && reader.field?.isConnected === true) {
          reader.field.focus({preventScroll: true})
          return
        }
      }
      clicked.inside = false
      reader.field = undefined
      follow(false)
    }
    doc.addEventListener(
      'focusin',
      (event) => {
        const target = event.target
        const field = isTextField(target) && !element.contains(target)
        reader.field = field ? target : undefined
        if (field) clicked.inside = false
        follow(field)
      },
      {signal: listening.signal},
    )
    doc.addEventListener(
      'focusout',
      (event) => {
        if (event.relatedTarget === null && reader.field !== undefined) queueMicrotask(settle)
      },
      {signal: listening.signal},
    )
    return () => listening.abort()
  }

  const watchView = (element: HTMLElement): (() => void) => {
    const watching = new AbortController()
    const doc = element.ownerDocument
    hidden = doc.visibilityState === 'hidden'
    still = window.matchMedia(REDUCED_MOTION).matches
    doc.addEventListener(
      'visibilitychange',
      () => {
        hidden = doc.visibilityState === 'hidden'
        followHold()
      },
      {signal: watching.signal},
    )
    const inView = new IntersectionObserver(
      () => {
        visible = shownShare(element) >= IN_VIEW
        followHold()
      },
      {threshold: [0, IN_VIEW]},
    )
    const nearView = new IntersectionObserver(
      ([entry]) => {
        near = entry !== undefined && entry.isIntersecting
        if (!near || state.frame !== undefined) return
        dwell ??= setTimeout(mount, MOUNT_DWELL)
      },
      {rootMargin: NEAR_VIEW},
    )
    inView.observe(element)
    nearView.observe(element)
    return () => {
      watching.abort()
      inView.disconnect()
      nearView.disconnect()
    }
  }

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    read: () => state,
    frameRef,
    observe: (element: HTMLElement | null) => {
      if (element === null) return undefined
      const stopWatching = watchView(element)
      const stopReading = watchReader(element)
      return () => {
        stopWatching()
        stopReading()
        clearTimeout(dwell)
        dwell = undefined
        clear()
      }
    },
    restart: (): void => {
      if (state.frame?.ready === true) restartRun()
    },
    retry: (): void => {
      if (state.failure === undefined) return
      openFrame()
    },
    toggle: (): void => {
      set({paused: !state.paused})
      followHold()
    },
    setSpeed: (speed: PlaygroundSpeed): void => {
      set({speed})
      tell({command: 'speed', speed})
    },
  }
}
