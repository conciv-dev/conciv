import {createEffect, type Accessor} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'

export const SCROLL_END_THRESHOLD_PX = 1

const SCROLLABLE_OVERFLOW = ['auto', 'scroll']

export type ReaderInput = 'untouched' | 'holding' | 'touched' | 'aiming-at-end' | 'gliding-to-end'

const READER_OWNED: ReaderInput[] = ['touched', 'holding', 'aiming-at-end']

export type ReaderInputHandle = {
  state: () => ReaderInput
  owned: () => boolean
  settle: () => void
  glide: () => void
  land: () => void
}

export function createReaderInput(
  scrollElement: Accessor<HTMLElement | undefined>,
  options?: {onInput?: () => void},
): ReaderInputHandle {
  let input: ReaderInput = 'untouched'

  const hold = (): void => {
    options?.onInput?.()
    input = 'holding'
  }
  const release = (): void => {
    if (input === 'holding') input = 'touched'
  }
  const note = (): void => {
    options?.onInput?.()
    if (input !== 'holding') input = 'touched'
  }
  const noteWheel = (event: WheelEvent): void => {
    note()
    const element = scrollElement()
    if (!element || input === 'holding') return
    if (wheelReachesEnd(event, element)) input = 'aiming-at-end'
  }

  createEffect(() => {
    const element = scrollElement()
    if (!element) return
    makeEventListener(element, 'pointerdown', hold, {passive: true})
    makeEventListener(element, 'wheel', noteWheel, {passive: true})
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
  }
}

function wheelReachesEnd(event: WheelEvent, thread: HTMLElement): boolean {
  const distance = wheelPixels(event, thread)
  if (distance <= 0 || distance < remainingBelow(thread)) return false
  const path = event.composedPath()
  return !path.slice(0, path.indexOf(thread)).some(takesDownwardWheel)
}

function wheelPixels(event: WheelEvent, thread: HTMLElement): number {
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return event.deltaY * thread.clientHeight
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return event.deltaY * measureLineHeight(thread)
  return event.deltaY
}

function measureLineHeight(element: HTMLElement): number {
  const style = getComputedStyle(element)
  return Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize)
}

function remainingBelow(element: Element): number {
  return element.scrollHeight - element.clientHeight - element.scrollTop
}

function takesDownwardWheel(target: EventTarget): boolean {
  if (!(target instanceof Element) || target.scrollHeight <= target.clientHeight) return false
  const style = getComputedStyle(target)
  if (!SCROLLABLE_OVERFLOW.includes(style.overflowY)) return false
  return remainingBelow(target) > SCROLL_END_THRESHOLD_PX || style.overscrollBehaviorY !== 'auto'
}
