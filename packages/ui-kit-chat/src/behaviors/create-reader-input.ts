import {createEffect, type Accessor} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'

export type ReaderInputHandle = {
  holding: () => boolean
}

export type ReaderInputOptions = {
  onInput?: (event: Event) => void
  onWheel?: (event: WheelEvent, element: HTMLElement) => void
}

export function createReaderInput(
  scrollElement: Accessor<HTMLElement | undefined>,
  options?: ReaderInputOptions,
): ReaderInputHandle {
  let held = false

  const note = (event: Event): void => {
    options?.onInput?.(event)
  }
  const hold = (event: Event): void => {
    note(event)
    held = true
  }
  const release = (): void => {
    held = false
  }
  const noteWheel = (event: WheelEvent, element: HTMLElement): void => {
    note(event)
    if (held) return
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

  return {holding: () => held}
}
