import type {PlaygroundSpeed} from './playground-speed'

const TAIL_HOLD = 3800

const CLOCK_TICK = 250

const IN_VIEW = 0.25

const NEAR_VIEW = '-12% 0px 50% 0px'

const MOUNT_DWELL = 600

const FRAME_SLOTS = ['conciv-playground-frame-1', 'conciv-playground-frame-2']

const SLOT_ATTRIBUTE = 'data-playground-slot'

export type RunControls = {
  readonly start: (speed: PlaygroundSpeed) => void
  readonly hold: () => void
  readonly resume: () => void
  readonly setSpeed: (speed: PlaygroundSpeed) => void
}

type Slot = {readonly id: number; readonly ready: boolean}

export type RunsState<Progress> = {
  readonly slot: Slot | undefined
  readonly progress: Progress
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

type SlotAsk = {readonly signal: AbortSignal; readonly steal?: string; readonly onLost: () => void}

function pageLock(name: string): string {
  return `${name}:${performance.timeOrigin}`
}

function isTextField(target: unknown): target is HTMLElement {
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return true
  return target instanceof HTMLElement && target.isContentEditable
}

function takeFrameSlot({signal, steal, onLost}: SlotAsk): Promise<string> {
  const granted = Promise.withResolvers<string>()
  const names = steal === undefined ? FRAME_SLOTS.map(pageLock) : [steal]
  const asks = names.map((name) => ({name, controller: new AbortController()}))
  const taken: {slot: string | undefined} = {slot: undefined}
  asks.forEach((ask) => {
    const options = steal === undefined ? {signal: AbortSignal.any([signal, ask.controller.signal])} : {steal: true}
    navigator.locks
      .request(ask.name, options, () => {
        if (taken.slot !== undefined || signal.aborted) return undefined
        taken.slot = ask.name
        asks.forEach((other) => other !== ask && other.controller.abort())
        granted.resolve(ask.name)
        return new Promise<void>((release) => signal.addEventListener('abort', () => release(), {once: true}))
      })
      .catch(() => {
        if (taken.slot === ask.name && !signal.aborted) onLost()
      })
  })
  return granted.promise
}

function shownShare(element: Element): number {
  const rect = element.getBoundingClientRect()
  const shown = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0)
  return rect.height > 0 ? Math.max(shown, 0) / rect.height : 0
}

async function findPreloadedSlot(): Promise<string | undefined> {
  const {held = []} = await navigator.locks.query()
  const ours = FRAME_SLOTS.map(pageLock)
  if (ours.some((name) => !held.some((lock) => lock.name === name))) return undefined
  const preloaded = [...document.querySelectorAll(`[${SLOT_ATTRIBUTE}]`)].find((holder) => shownShare(holder) < IN_VIEW)
  return preloaded?.getAttribute(SLOT_ATTRIBUTE) ?? undefined
}

function reducedMotion(): boolean {
  return matchMedia('(prefers-reduced-motion: reduce)').matches
}

export function createPlaygroundRuns<Progress extends {readonly ended: boolean}>(startValues: Progress) {
  const flags = {lastId: 0, visible: false, near: false, running: false, halted: false, readerTyping: false}
  const state: {current: RunsState<Progress>} = {
    current: {slot: undefined, progress: startValues, started: false, paused: false, speed: 1, seconds: 0},
  }
  const waiting: {start: number | undefined} = {start: undefined}
  const run: {controls: RunControls | undefined} = {controls: undefined}
  const slot: {
    asking: AbortController | undefined
    dwell: ReturnType<typeof setTimeout> | undefined
    holder: HTMLElement | undefined
  } = {asking: undefined, dwell: undefined, holder: undefined}
  const hold: Hold = {timer: undefined, remaining: TAIL_HOLD, since: 0, armed: false}
  const clock: {total: number; since: number | undefined; timer: ReturnType<typeof setInterval> | undefined} = {
    total: 0,
    since: undefined,
    timer: undefined,
  }
  const listeners = new Set<() => void>()

  const set = (next: Partial<RunsState<Progress>>): void => {
    state.current = {...state.current, ...next}
    listeners.forEach((listener) => listener())
  }
  const clockMs = (): number => clock.total + (clock.since === undefined ? 0 : performance.now() - clock.since)
  const tickClock = (): void => {
    const seconds = Math.floor(clockMs() / 1000)
    if (seconds !== state.current.seconds) set({seconds})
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
  const resetHold = (): void => {
    clearTimeout(hold.timer)
    Object.assign(hold, {timer: undefined, remaining: TAIL_HOLD, since: 0, armed: false})
  }

  const held = (): boolean => state.current.paused || !flags.visible || flags.readerTyping
  const start = (id: number): void => {
    waiting.start = held() ? id : undefined
    if (held()) return
    flags.running = true
    runClock()
    set({started: true})
    run.controls?.start(state.current.speed)
  }
  const clear = (): void => {
    resetHold()
    resetClock()
    flags.running = false
    waiting.start = undefined
    run.controls = undefined
  }
  const mountRun = (): void => {
    clear()
    flags.lastId += 1
    set({slot: {id: flags.lastId, ready: false}, progress: startValues, seconds: 0})
  }
  const runHold = (): void => {
    if (!hold.armed || hold.timer !== undefined) return
    hold.since = performance.now()
    hold.timer = setTimeout(mountRun, hold.remaining)
  }
  const pauseHold = (): void => {
    if (hold.timer === undefined) return
    clearTimeout(hold.timer)
    hold.timer = undefined
    hold.remaining -= performance.now() - hold.since
  }
  const ask = (steal?: string): void => {
    const asking = new AbortController()
    slot.asking = asking
    void takeFrameSlot({signal: asking.signal, steal, onLost: lost}).then((name) => {
      if (asking.signal.aborted) return
      slot.holder?.setAttribute(SLOT_ATTRIBUTE, name)
      mountRun()
    })
  }
  const mount = (): void => {
    slot.dwell = undefined
    if (slot.asking !== undefined || !flags.near) return
    ask()
    claim()
  }
  const claim = (): void => {
    const asking = slot.asking
    if (!flags.visible || asking === undefined || state.current.slot !== undefined) return
    void findPreloadedSlot().then((name) => {
      if (name === undefined || slot.asking !== asking || state.current.slot !== undefined || !flags.visible) return
      asking.abort()
      ask(name)
    })
  }
  const unmount = (): void => {
    clearTimeout(slot.dwell)
    slot.dwell = undefined
    slot.asking?.abort()
    slot.asking = undefined
    slot.holder?.removeAttribute(SLOT_ATTRIBUTE)
    clear()
    set({slot: undefined, progress: startValues, seconds: 0, started: false})
  }
  const lost = (): void => {
    unmount()
    if (flags.near) slot.dwell = setTimeout(mount, MOUNT_DWELL)
  }

  const followHold = (): void => {
    if (held() === flags.halted) return
    flags.halted = held()
    if (flags.halted) {
      run.controls?.hold()
      pauseHold()
      stopClock()
      return
    }
    run.controls?.resume()
    if (flags.running && !state.current.progress.ended) runClock()
    if (waiting.start !== undefined) start(waiting.start)
    runHold()
  }

  const watchReader = (element: HTMLElement): (() => void) => {
    const doc = element.ownerDocument
    const listening = new AbortController()
    const follow = (typing: boolean): void => {
      if (typing === flags.readerTyping) return
      flags.readerTyping = typing
      followHold()
    }
    doc.addEventListener('focusin', (event) => follow(isTextField(event.target) && !element.contains(event.target)), {
      signal: listening.signal,
    })
    doc.addEventListener(
      'focusout',
      (event) => {
        if (event.relatedTarget === null) follow(false)
      },
      {signal: listening.signal},
    )
    return () => listening.abort()
  }

  const watchView = (element: HTMLElement): (() => void) => {
    const inView = new IntersectionObserver(
      ([entry]) => {
        flags.visible = entry !== undefined && entry.isIntersecting && entry.intersectionRatio >= IN_VIEW
        followHold()
        claim()
      },
      {threshold: [0, IN_VIEW]},
    )
    const nearView = new IntersectionObserver(
      ([entry]) => {
        flags.near = entry !== undefined && entry.isIntersecting
        if (flags.near && slot.dwell === undefined) slot.dwell = setTimeout(mount, MOUNT_DWELL)
        if (!flags.near) unmount()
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
    read: () => state.current,
    observe: (element: HTMLElement | null) => {
      if (element === null) return undefined
      slot.holder = element
      const stopWatching = watchView(element)
      const stopReading = watchReader(element)
      return () => {
        stopWatching()
        stopReading()
        unmount()
        slot.holder = undefined
      }
    },
    ready: (id: number, controls: RunControls): void => {
      if (state.current.slot?.id !== id) return
      run.controls = controls
      set({slot: {id, ready: true}})
      if (flags.visible || reducedMotion()) start(id)
      else waiting.start = id
    },
    progressed: (id: number, progress: Progress): void => {
      if (state.current.slot?.id !== id) return
      set({progress})
      if (!progress.ended || hold.armed) return
      stopClock()
      if (reducedMotion()) return
      hold.armed = true
      if (!held()) runHold()
    },
    restart: (): void => {
      if (state.current.slot?.ready === true) mountRun()
    },
    toggle: (): void => {
      set({paused: !state.current.paused})
      followHold()
    },
    setSpeed: (speed: PlaygroundSpeed): void => {
      set({speed})
      run.controls?.setSpeed(speed)
    },
  }
}
