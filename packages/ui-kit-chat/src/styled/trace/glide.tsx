import {onMount, type Accessor, type JSX} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {makeResizeObserver} from '@solid-primitives/resize-observer'

const ROW = 'button[data-rail-line]:not(:disabled)'
const AREA = '[data-trace-area]'

function findRow(target: EventTarget | null): Element | undefined {
  if (!(target instanceof Element)) return undefined
  return target.closest(ROW) ?? undefined
}

function followRows(area: HTMLElement, block: HTMLElement): void {
  let current: Element | undefined
  const place = (row: Element): void => {
    const rect = row.getBoundingClientRect()
    const origin = area.getBoundingClientRect()
    block.style.translate = `${rect.left - origin.left}px ${rect.top - origin.top}px`
    block.style.width = `${rect.width}px`
    block.style.height = `${rect.height}px`
  }
  const show = (row: Element | undefined): void => {
    if (row === current) return
    block.style.transitionProperty = current ? '' : 'opacity'
    current = row
    if (!row) {
      block.style.opacity = '0'
      return
    }
    place(row)
    block.style.opacity = '1'
  }
  const own = (row: Element | undefined): Element | undefined => (row?.closest(AREA) === area ? row : undefined)
  makeEventListener(area, 'pointerover', (event) => {
    if (event.pointerType !== 'mouse') return
    const row = findRow(event.target)
    if (row) show(own(row))
  })
  makeEventListener(area, 'pointerleave', () => show(undefined))
  makeEventListener(area, 'focusin', (event) => {
    if (event.target instanceof Element && event.target.matches(':focus-visible')) show(own(findRow(event.target)))
  })
  makeEventListener(area, 'focusout', (event) => {
    if (event.relatedTarget instanceof Node && area.contains(event.relatedTarget)) return
    if (!area.matches(':hover')) show(undefined)
  })
  const follow = (): void => {
    if (!current) return
    if (!current.isConnected) {
      show(undefined)
      return
    }
    block.style.transitionProperty = 'opacity'
    place(current)
  }
  makeResizeObserver(follow).observe(area)
}

export function TraceGlide(props: {area: Accessor<HTMLElement | undefined>}): JSX.Element {
  let block: HTMLDivElement | undefined
  onMount(() => {
    const area = props.area()
    if (area && block) followRows(area, block)
  })
  return <div ref={(element) => (block = element)} aria-hidden="true" class="trace-glide" />
}
