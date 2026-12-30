import {isHTMLElement} from '@zag-js/dom-query'
import {type Accessor, createEffect} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'

const THREAD_CHROME = '[data-thread-chrome]'
const BEFORE_THE_CHROME: AddEventListenerOptions = {passive: true, capture: true}

export type ReaderInputHandle = {
  holding: () => boolean
}

export type ReaderInputOptions = {
  onInput?: (event: Event) => void
  onWheel?: (event: WheelEvent, element: HTMLElement) => void
}

function besideScrollport(scrollElement: HTMLElement, event: Event): boolean {
  const target = event.target
  if (!isHTMLElement(target)) return false
  return target.closest(THREAD_CHROME)?.parentElement === scrollElement.parentElement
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
    const onlyBeside =
      <TEvent extends Event>(handle: (event: TEvent) => void) =>
      (event: TEvent): void => {
        if (besideScrollport(element, event)) handle(event)
      }
    const root = element.getRootNode()
    makeEventListener(element, 'pointerdown', hold, {passive: true})
    makeEventListener(element, 'wheel', (event: WheelEvent) => noteWheel(event, element), {passive: true})
    makeEventListener(element, 'touchmove', note, {passive: true})
    makeEventListener(element, 'keydown', note, {passive: true})
    makeEventListener<{pointerdown: PointerEvent}>(root, 'pointerdown', onlyBeside(hold), BEFORE_THE_CHROME)
    makeEventListener<{wheel: WheelEvent}>(
      root,
      'wheel',
      onlyBeside((event: WheelEvent) => noteWheel(event, element)),
      BEFORE_THE_CHROME,
    )
    makeEventListener<{touchmove: TouchEvent}>(root, 'touchmove', onlyBeside(note), BEFORE_THE_CHROME)
    makeEventListener(element.ownerDocument, 'pointerup', release, {passive: true})
    makeEventListener(element.ownerDocument, 'pointercancel', release, {passive: true})
  })

  return {holding: () => held}
}
