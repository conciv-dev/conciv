import {createEffect, type Accessor} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'

export const SCROLL_END_THRESHOLD_PX = 1

export type ReaderInput = 'untouched' | 'holding' | 'touched' | 'aiming-at-end' | 'gliding-to-end'

const READER_OWNED: ReaderInput[] = ['touched', 'holding', 'aiming-at-end']

export type ReaderInputHandle = {
  state: () => ReaderInput
  owned: () => boolean
  settle: () => void
  glide: () => void
  land: () => void
  aim: () => void
}

export type ReaderInputOptions = {
  onInput?: (event: Event) => void
  onWheel?: (event: WheelEvent, element: HTMLElement) => void
}

export function createReaderInput(
  scrollElement: Accessor<HTMLElement | undefined>,
  options?: ReaderInputOptions,
): ReaderInputHandle {
  let input: ReaderInput = 'untouched'

  const hold = (event: Event): void => {
    options?.onInput?.(event)
    input = 'holding'
  }
  const release = (): void => {
    if (input === 'holding') input = 'touched'
  }
  const note = (event: Event): void => {
    options?.onInput?.(event)
    if (input !== 'holding') input = 'touched'
  }
  const noteWheel = (event: WheelEvent, element: HTMLElement): void => {
    note(event)
    if (input === 'holding') return
    options?.onWheel?.(event, element)
  }

  createEffect(() => {
    const element = scrollElement()
    if (!element) return
    makeEventListener(element, 'pointerdown', hold, {passive: true})
    makeEventListener(element, 'wheel', (event: WheelEvent) => noteWheel(event, element), {passive: true})
    makeEventListener(element, 'touchmove', note, {passive: true})
    makeEventListener(element, 'keydown', note, {passive: true})
    makeEventListener(element.ownerDocument, 'pointerup', release, {passive: true})
    makeEventListener(element.ownerDocument, 'pointercancel', release, {passive: true})
  })

  return {
    state: () => input,
    owned: () => READER_OWNED.includes(input),
    settle: () => {
      if (input !== 'holding') input = 'untouched'
    },
    glide: () => {
      if (input !== 'holding') input = 'gliding-to-end'
    },
    land: () => {
      if (input === 'gliding-to-end') input = 'untouched'
    },
    aim: () => {
      if (input !== 'holding') input = 'aiming-at-end'
    },
  }
}
