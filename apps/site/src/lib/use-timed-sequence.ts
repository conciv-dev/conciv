import {useReducedMotion} from 'motion/react'
import {useState, useSyncExternalStore} from 'react'

type SequenceState = {readonly fired: number; readonly paused: boolean; readonly started: boolean}

type SequenceOptions = {readonly at: readonly number[]; readonly total: number; readonly loop?: boolean}

type SequenceSetup = SequenceOptions & {readonly reduced: boolean}

export function startInView(element: HTMLElement, onVisible: () => void): () => void {
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) return
      observer.disconnect()
      onVisible()
    },
    {threshold: 0.25},
  )
  observer.observe(element)
  return () => observer.disconnect()
}

const INITIAL: SequenceState = {fired: 0, paused: false, started: false}

function createSequence({at, total, loop = true, reduced}: SequenceSetup) {
  let state = INITIAL
  let elapsed = 0
  let last = 0
  let frame: number | undefined
  const listeners = new Set<() => void>()

  const set = (next: Partial<SequenceState>) => {
    state = {...state, ...next}
    listeners.forEach((listener) => listener())
  }

  const cancel = () => {
    if (frame !== undefined) cancelAnimationFrame(frame)
    frame = undefined
  }

  const crossed = () => at.filter((offset) => offset <= elapsed).length

  const tick = (timestamp: number) => {
    if (last === 0) {
      last = timestamp
      frame = requestAnimationFrame(tick)
      return
    }
    elapsed += timestamp - last
    last = timestamp
    if (elapsed >= total) {
      if (!loop) {
        frame = undefined
        set({fired: at.length})
        return
      }
      elapsed = 0
    }
    const fired = crossed()
    if (fired !== state.fired) set({fired})
    frame = requestAnimationFrame(tick)
  }

  const run = () => {
    last = 0
    frame = requestAnimationFrame(tick)
  }

  const start = () => {
    if (state.started) return
    if (reduced) {
      set({started: true, fired: at.length})
      return
    }
    set({started: true})
    run()
  }

  const toggle = () => {
    if (!state.started) return
    if (state.paused) {
      set({paused: false})
      run()
      return
    }
    cancel()
    set({paused: true})
  }

  const restart = () => {
    cancel()
    elapsed = 0
    set({fired: 0, paused: false, started: true})
    run()
  }

  const observe = (element: HTMLElement | null) => {
    if (element === null) return
    const stopObserving = startInView(element, start)
    return () => {
      stopObserving()
      cancel()
    }
  }

  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  return {observe, toggle, restart, subscribe, read: () => state}
}

export type TimedSequence = ReturnType<typeof useTimedSequence>['sequence']

export type SequenceControls = Pick<TimedSequence, 'paused' | 'started' | 'toggle' | 'restart'>

export function useTimedSequence(options: SequenceOptions) {
  const reduced = useReducedMotion() === true
  const [sequence] = useState(() => createSequence({...options, reduced}))
  const state = useSyncExternalStore(sequence.subscribe, sequence.read, () => INITIAL)
  return {observe: sequence.observe, sequence: {...state, toggle: sequence.toggle, restart: sequence.restart}}
}
