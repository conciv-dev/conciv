import {startProgress, type PlaygroundProgress, type PlaygroundScript} from '@/playground/script'
import {isTextField, type PlaygroundSpeed} from '@/playground/shell-api'
import {followPlayground, tellPlayground} from './follow-playground'

const TAIL_HOLD = 3800

type Frame = {readonly id: number; readonly ready: boolean}

export type RunsState = {
  readonly frames: readonly Frame[]
  readonly fading: boolean
  readonly progress: PlaygroundProgress
  readonly started: boolean
  readonly paused: boolean
  readonly speed: PlaygroundSpeed
  readonly seconds: number
}

const CLOCK_TICK = 250

const IN_VIEW = 0.25

type Hold = {
  timer: ReturnType<typeof setTimeout> | undefined
  remaining: number
  since: number
  armed: boolean
  done: boolean
}

export function createPlaygroundRuns(script: PlaygroundScript) {
  const startValues = startProgress(script)
  let state: RunsState = {
    frames: [{id: 1, ready: false}],
    fading: false,
    progress: startValues,
    started: false,
    paused: false,
    speed: 1,
    seconds: 0,
  }
  let lastId = 1
  let visible = false
  let started = false
  let halted = false
  let readerTyping = false
  const clicked = {inside: false}
  let waitingStart: number | undefined
  const hold: Hold = {timer: undefined, remaining: 0, since: 0, armed: false, done: false}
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
  const current = (): Frame | undefined => state.frames[0]
  const upcoming = (): Frame | undefined => state.frames[1]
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
  const resetClock = (): void => {
    stopClock()
    clock.total = 0
    set({seconds: 0})
  }
  const tell = (id: number | undefined, instruction: Parameters<typeof tellPlayground>[1]): void =>
    tellPlayground(id === undefined ? undefined : elements[id], instruction)

  const held = (): boolean => state.paused || !visible || readerTyping
  const start = (id: number): void => {
    waitingStart = held() ? id : undefined
    if (held()) return
    started = true
    resetClock()
    runClock()
    set({started: true})
    tell(id, {command: 'start', speed: state.speed})
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) mountNext()
  }
  const swap = (): void => {
    const next = upcoming()
    if (held() || state.fading || next?.ready !== true || !hold.done) return
    resetClock()
    set({fading: true, progress: startValues})
  }
  const runHold = (): void => {
    if (!hold.armed || hold.done || hold.timer !== undefined) return
    hold.since = performance.now()
    hold.timer = setTimeout(() => {
      hold.timer = undefined
      hold.done = true
      swap()
    }, hold.remaining)
  }
  const pauseHold = (): void => {
    if (hold.timer === undefined) return
    clearTimeout(hold.timer)
    hold.timer = undefined
    hold.remaining -= performance.now() - hold.since
  }
  const resetHold = (armed: boolean, done: boolean): void => {
    clearTimeout(hold.timer)
    Object.assign(hold, {timer: undefined, remaining: TAIL_HOLD, since: 0, armed, done})
  }
  const mountNext = (): void => {
    if (state.frames.length > 1) return
    lastId += 1
    set({frames: [...state.frames, {id: lastId, ready: false}]})
  }
  const startFirst = (): void => {
    const first = current()
    if (started || first?.ready !== true) return
    if (visible || matchMedia('(prefers-reduced-motion: reduce)').matches) start(first.id)
  }
  const ready = (id: number): void => {
    set({frames: state.frames.map((frame) => (frame.id === id ? {...frame, ready: true} : frame))})
    if (current()?.id === id && state.frames.length === 1) startFirst()
    else swap()
  }
  const progressed = (id: number, progress: PlaygroundProgress): void => {
    if (current()?.id !== id || state.fading) return
    set({progress})
    if (progress.ended) stopClock()
    if (!progress.ended || hold.armed) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    resetHold(true, false)
    mountNext()
    if (!held()) runHold()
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
  const fadeEnded = (): void => {
    if (!state.fading) return
    const next = upcoming()
    set({frames: next === undefined ? [] : [next], fading: false})
    resetHold(false, false)
    if (next !== undefined) start(next.id)
  }

  const followHold = (): void => {
    if (held() === halted) return
    halted = held()
    if (halted) {
      tell(current()?.id, {command: 'hold'})
      pauseHold()
      stopClock()
      return
    }
    tell(current()?.id, {command: 'resume'})
    if (state.started && !state.progress.ended) runClock()
    if (waitingStart !== undefined) start(waitingStart)
    runHold()
    swap()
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
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry !== undefined && entry.isIntersecting && entry.intersectionRatio >= IN_VIEW
        startFirst()
        followHold()
      },
      {threshold: [0, IN_VIEW]},
    )
    observer.observe(element)
    return () => observer.disconnect()
  }

  return {
    subscribe: (listener: () => void) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    read: () => state,
    frameRef,
    fadeEnded,
    observe: (element: HTMLElement | null) => {
      if (element === null) return undefined
      const stopWatching = watchView(element)
      const stopReading = watchReader(element)
      return () => {
        stopWatching()
        stopReading()
        stopClock()
      }
    },
    restart: (): void => {
      resetHold(false, true)
      mountNext()
      swap()
    },
    toggle: (): void => {
      set({paused: !state.paused})
      followHold()
    },
    setSpeed: (speed: PlaygroundSpeed): void => {
      set({speed})
      tell(current()?.id, {command: 'speed', speed})
    },
  }
}
