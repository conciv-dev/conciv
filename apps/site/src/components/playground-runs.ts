import {startProgress, type PlaygroundProgress, type PlaygroundScript} from '@/playground/script'
import {isTextField, type PlaygroundSpeed} from '@/playground/shell-api'
import {followPlayground, tellPlayground} from './follow-playground'

const TAIL_HOLD = 3800

const CLOCK_TICK = 250

const IN_VIEW = 0.25

const NEAR_VIEW = '-12% 0px 50% 0px'

const MOUNT_DWELL = 600

const FRAME_SLOTS = ['conciv-playground-frame-1', 'conciv-playground-frame-2']

type Frame = {readonly id: number; readonly ready: boolean}

export type RunsState = {
  readonly frame: Frame | undefined
  readonly progress: PlaygroundProgress
  readonly started: boolean
  readonly paused: boolean
  readonly speed: PlaygroundSpeed
  readonly seconds: number
}

type Hold = {
  timer: ReturnType<typeof setTimeout> | undefined
  remaining: number
  since: number
  armed: boolean
}

function takeFrameSlot(signal: AbortSignal): Promise<void> {
  const granted = Promise.withResolvers<void>()
  const asks = FRAME_SLOTS.map((name) => ({name, controller: new AbortController()}))
  const taken = {slot: false}
  asks.forEach((ask) => {
    navigator.locks
      .request(ask.name, {signal: AbortSignal.any([signal, ask.controller.signal])}, () => {
        if (taken.slot) return undefined
        taken.slot = true
        asks.forEach((other) => other !== ask && other.controller.abort())
        granted.resolve()
        return new Promise<void>((release) => signal.addEventListener('abort', () => release(), {once: true}))
      })
      .catch(() => undefined)
  })
  return granted.promise
}

function reducedMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function createPlaygroundRuns(script: PlaygroundScript) {
  const startValues = startProgress(script)
  let state: RunsState = {
    frame: undefined,
    progress: startValues,
    started: false,
    paused: false,
    speed: 1,
    seconds: 0,
  }
  let lastId = 0
  let visible = false
  let near = false
  let running = false
  let halted = false
  let readerTyping = false
  let waitingStart: number | undefined
  const slot: {asking: AbortController | undefined; dwell: ReturnType<typeof setTimeout> | undefined} = {
    asking: undefined,
    dwell: undefined,
  }
  const clicked = {inside: false}
  const hold: Hold = {timer: undefined, remaining: TAIL_HOLD, since: 0, armed: false}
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
  const resetClock = (): void => {
    stopClock()
    clock.total = 0
  }
  const tell = (instruction: Parameters<typeof tellPlayground>[1]): void => {
    const id = state.frame?.id
    tellPlayground(id === undefined ? undefined : elements[id], instruction)
  }
  const resetHold = (): void => {
    clearTimeout(hold.timer)
    Object.assign(hold, {timer: undefined, remaining: TAIL_HOLD, since: 0, armed: false})
  }

  const held = (): boolean => state.paused || !visible || readerTyping
  const start = (id: number): void => {
    waitingStart = held() ? id : undefined
    if (held()) return
    running = true
    runClock()
    set({started: true})
    tell({command: 'start', speed: state.speed})
  }
  const clear = (): void => {
    resetHold()
    resetClock()
    running = false
    waitingStart = undefined
  }
  const mountFrame = (): void => {
    clear()
    lastId += 1
    set({frame: {id: lastId, ready: false}, progress: startValues, seconds: 0})
  }
  const resetRun = (): void => {
    clear()
    set({progress: startValues, seconds: 0})
    tell({command: 'reset'})
  }
  const runHold = (): void => {
    if (!hold.armed || hold.timer !== undefined) return
    hold.since = performance.now()
    hold.timer = setTimeout(resetRun, hold.remaining)
  }
  const pauseHold = (): void => {
    if (hold.timer === undefined) return
    clearTimeout(hold.timer)
    hold.timer = undefined
    hold.remaining -= performance.now() - hold.since
  }
  const mount = (): void => {
    slot.dwell = undefined
    if (slot.asking !== undefined || !near) return
    const asking = new AbortController()
    slot.asking = asking
    void takeFrameSlot(asking.signal).then(() => {
      if (!asking.signal.aborted) mountFrame()
    })
  }
  const unmount = (): void => {
    clearTimeout(slot.dwell)
    slot.dwell = undefined
    slot.asking?.abort()
    slot.asking = undefined
    clear()
    set({frame: undefined, progress: startValues, seconds: 0, started: false})
  }
  const shown = (id: number): void => {
    if (state.frame?.id === id) set({frame: {id, ready: true}})
  }
  const ready = (id: number): void => {
    if (state.frame?.id !== id) return
    shown(id)
    if (visible || reducedMotion()) start(id)
    else waitingStart = id
  }
  const progressed = (id: number, progress: PlaygroundProgress): void => {
    if (state.frame?.id !== id) return
    set({progress})
    if (!progress.ended || hold.armed) return
    stopClock()
    if (reducedMotion()) return
    hold.armed = true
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
        onFailed: () => shown(id),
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
      pauseHold()
      stopClock()
      return
    }
    tell({command: 'resume'})
    if (running && !state.progress.ended) runClock()
    if (waitingStart !== undefined) start(waitingStart)
    runHold()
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
    const inView = new IntersectionObserver(
      ([entry]) => {
        visible = entry !== undefined && entry.isIntersecting && entry.intersectionRatio >= IN_VIEW
        followHold()
      },
      {threshold: [0, IN_VIEW]},
    )
    const nearView = new IntersectionObserver(
      ([entry]) => {
        near = entry !== undefined && entry.isIntersecting
        if (near && slot.dwell === undefined) slot.dwell = setTimeout(mount, MOUNT_DWELL)
        if (!near) unmount()
      },
      {rootMargin: NEAR_VIEW},
    )
    inView.observe(element)
    nearView.observe(element)
    return () => {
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
        unmount()
      }
    },
    restart: (): void => {
      if (state.frame?.ready === true) resetRun()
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
