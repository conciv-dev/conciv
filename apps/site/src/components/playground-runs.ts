import {startProgress, type PlaygroundProgress, type PlaygroundScript} from '@/playground/script'
import {isTextField, pageLock, type PlaygroundSpeed} from '@/playground/shell-api'
import {followPlayground, tellPlayground} from './follow-playground'

const TAIL_HOLD = 3800

const CLOCK_TICK = 250

const IN_VIEW = 0.25

const NEAR_VIEW = '-12% 0px 50% 0px'

const MOUNT_DWELL = 600

const LEAVE_DWELL = 4000

const FRAME_SLOTS = ['conciv-playground-frame-1', 'conciv-playground-frame-2']

type Frame = {readonly id: number; readonly ready: boolean}

export type RunsState = {
  readonly frame: Frame | undefined
  readonly progress: PlaygroundProgress
  readonly started: boolean
  readonly resuming: boolean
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

const SLOT_ATTRIBUTE = 'data-playground-slot'

const SLOT_RANKED = 'conciv-playground-slot-ranked'

const STEAL_MARGIN = 0.25

type SlotAsk = {readonly signal: AbortSignal; readonly steal?: string; readonly onLost: () => void}

function takeFrameSlot({signal, steal, onLost}: SlotAsk): Promise<string> {
  const granted = Promise.withResolvers<string>()
  signal.addEventListener('abort', () => granted.reject(signal.reason), {once: true})
  const names = steal === undefined ? FRAME_SLOTS.map((slot) => pageLock(slot, window)) : [steal]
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

function shownShare(element: Element | undefined): number {
  if (element === undefined) return 0
  const rect = element.getBoundingClientRect()
  const shown = Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0)
  return rect.height > 0 ? Math.max(shown, 0) / rect.height : 0
}

function slotHolders(): Element[] {
  return [...document.querySelectorAll(`[${SLOT_ATTRIBUTE}]`)]
}

async function findStealableSlot(asker: Element | undefined): Promise<string | undefined> {
  const {held = []} = await navigator.locks.query()
  const ours = FRAME_SLOTS.map((slot) => pageLock(slot, window))
  if (ours.some((name) => !held.some((lock) => lock.name === name))) return undefined
  const victim = slotHolders()
    .map((holder) => ({name: holder.getAttribute(SLOT_ATTRIBUTE) ?? '', share: shownShare(holder)}))
    .filter((holder) => holder.name !== '')
    .toSorted((left, right) => left.share - right.share)[0]
  if (victim === undefined || shownShare(asker) < victim.share + STEAL_MARGIN) return undefined
  return victim.name
}

export function createPlaygroundRuns(script: PlaygroundScript) {
  const startValues = startProgress(script)
  let state: RunsState = {
    frame: undefined,
    progress: startValues,
    started: false,
    resuming: false,
    paused: false,
    speed: 1,
    seconds: 0,
  }
  let lastId = 0
  let resumeStep = 0
  let visible = false
  let near = false
  let hidden = false
  let running = false
  let halted = false
  let readerTyping = false
  let waitingStart: number | undefined
  const slot: {
    asking: AbortController | undefined
    dwell: ReturnType<typeof setTimeout> | undefined
    leave: ReturnType<typeof setTimeout> | undefined
    holder: HTMLElement | undefined
  } = {asking: undefined, dwell: undefined, leave: undefined, holder: undefined}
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
  const tell = (instruction: Parameters<typeof tellPlayground>[1]): void => {
    const id = state.frame?.id
    tellPlayground(id === undefined ? undefined : elements[id], instruction)
  }
  const resetHold = (): void => {
    clearTimeout(hold.timer)
    Object.assign(hold, {timer: undefined, remaining: TAIL_HOLD, since: 0, armed: false})
  }

  const held = (): boolean => state.paused || !visible || hidden || readerTyping
  const start = (id: number): void => {
    waitingStart = held() ? id : undefined
    if (held()) return
    running = true
    if (!state.resuming) runClock()
    set({started: true})
    tell({command: 'start', speed: state.speed, from: resumeStep})
  }
  const clear = (): void => {
    resetHold()
    stopClock()
    running = false
    waitingStart = undefined
  }
  const rewind = (): void => {
    resumeStep = 0
    clock.total = 0
    set({progress: startValues, seconds: 0, resuming: false})
  }
  const mountFrame = (): void => {
    clear()
    lastId += 1
    set({frame: {id: lastId, ready: false}, resuming: resumeStep > 0})
  }
  const resetRun = (): void => {
    clear()
    rewind()
    set({paused: false})
    followHold()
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
  const ask = (steal?: string): void => {
    const asking = new AbortController()
    slot.asking = asking
    void takeFrameSlot({signal: asking.signal, steal, onLost: lost}).then(
      (name) => {
        if (asking.signal.aborted) return
        slotHolders().forEach(
          (other) => other.getAttribute(SLOT_ATTRIBUTE) === name && other.removeAttribute(SLOT_ATTRIBUTE),
        )
        slot.holder?.setAttribute(SLOT_ATTRIBUTE, name)
        mountFrame()
      },
      () => undefined,
    )
  }
  const mount = (): void => {
    slot.dwell = undefined
    if (slot.asking !== undefined || !near) return
    ask()
    claim()
  }
  const claim = (): void => {
    const waiting = slot.asking
    if (!visible || waiting === undefined || state.frame !== undefined) return
    void findStealableSlot(slot.holder).then((name) => {
      if (name === undefined || slot.asking !== waiting || state.frame !== undefined || !visible) return
      waiting.abort()
      ask(name)
    })
  }
  const unmount = (): void => {
    clearTimeout(slot.dwell)
    slot.dwell = undefined
    clearTimeout(slot.leave)
    slot.leave = undefined
    slot.asking?.abort()
    slot.asking = undefined
    slot.holder?.removeAttribute(SLOT_ATTRIBUTE)
    clear()
    resumeStep = Math.max(state.progress.step, 0)
    set({frame: undefined, started: false, paused: false, resuming: false})
    if (state.progress.ended) rewind()
    halted = held()
  }
  const lost = (): void => {
    unmount()
    if (near) slot.dwell = setTimeout(mount, MOUNT_DWELL)
  }
  const shown = (id: number): void => {
    if (state.frame?.id === id) set({frame: {id, ready: true}})
  }
  const failed = (id: number): void => {
    if (state.frame?.id === id) unmount()
  }
  const ready = (id: number): void => {
    if (state.frame?.id !== id) return
    if (!state.resuming) shown(id)
    start(id)
  }
  const resumed = (id: number, step: number): boolean => {
    if (step < resumeStep) return false
    resumeStep = 0
    set({resuming: false})
    shown(id)
    if (running && !held()) runClock()
    return true
  }
  const progressed = (id: number, progress: PlaygroundProgress): void => {
    if (state.frame?.id !== id) return
    if (state.resuming && !resumed(id, progress.step)) return
    set({progress})
    if (!progress.ended || hold.armed) return
    stopClock()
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
        onFailed: () => failed(id),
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
    if (running && !state.resuming && !state.progress.ended) runClock()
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
    const watching = new AbortController()
    const doc = element.ownerDocument
    hidden = doc.visibilityState === 'hidden'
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
        window.dispatchEvent(new Event(SLOT_RANKED))
      },
      {threshold: [0, IN_VIEW]},
    )
    const nearView = new IntersectionObserver(
      ([entry]) => {
        near = entry !== undefined && entry.isIntersecting
        if (!near) {
          if (state.frame === undefined) return unmount()
          slot.leave ??= setTimeout(unmount, LEAVE_DWELL)
          return
        }
        clearTimeout(slot.leave)
        slot.leave = undefined
        if (slot.dwell === undefined) slot.dwell = setTimeout(mount, MOUNT_DWELL)
      },
      {rootMargin: NEAR_VIEW},
    )
    window.addEventListener(SLOT_RANKED, () => claim(), {signal: watching.signal})
    doc.addEventListener('scrollend', () => claim(), {capture: true, signal: watching.signal})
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
