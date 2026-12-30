import {isHTMLElement} from '@zag-js/dom-query'
import {SCROLL_END_THRESHOLD_PX} from './scroll-end.js'

const SCROLLABLE_OVERFLOW = ['auto', 'scroll']

export function wheelReachesEnd(event: WheelEvent, scroller: HTMLElement): boolean {
  const distance = wheelPixels(event, scroller)
  if (distance <= 0 || distance < remainingBelow(scroller)) return false
  const path = event.composedPath()
  const reached = path.indexOf(scroller)
  if (reached < 0) return true
  return !path.slice(0, reached).some(takesDownwardWheel)
}

export function wheelPixels(event: WheelEvent, scroller: HTMLElement): number {
  if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return event.deltaY * scroller.clientHeight
  if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return event.deltaY * measureLineHeight(scroller)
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
  if (!isHTMLElement(target) || target.scrollHeight <= target.clientHeight) return false
  const style = getComputedStyle(target)
  if (!SCROLLABLE_OVERFLOW.includes(style.overflowY)) return false
  return remainingBelow(target) > SCROLL_END_THRESHOLD_PX || style.overscrollBehaviorY !== 'auto'
}
