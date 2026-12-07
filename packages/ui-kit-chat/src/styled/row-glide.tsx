import {createContext, onMount, useContext, type JSX, type ParentProps} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {makeResizeObserver} from '@solid-primitives/resize-observer'

const ROW = 'button[data-rail-line]:not(:disabled)'

const GlideAreaContext = createContext(false)

type Box = {left: number; top: number; width: number; height: number}

function findRow(target: EventTarget | null): Element | undefined {
  if (!(target instanceof Element)) return undefined
  return target.closest(ROW) ?? undefined
}

function readKey(box: Box): string {
  return `${box.left} ${box.top} ${box.width} ${box.height}`
}

function readLineage(element: Element, area: Element): Element[] {
  const parent = element.parentElement
  if (element === area || !parent) return [element]
  return [element, ...readLineage(parent, area)]
}

function followRows(area: HTMLElement, block: HTMLElement): void {
  let current: Element | undefined
  let watched: Element[] = []
  let placed = ''
  const measure = (row: Element): Box => {
    const rect = row.getBoundingClientRect()
    const origin = area.getBoundingClientRect()
    return {left: rect.left - origin.left, top: rect.top - origin.top, width: rect.width, height: rect.height}
  }
  const place = (box: Box): void => {
    placed = readKey(box)
    block.style.translate = `${box.left}px ${box.top}px`
    block.style.width = `${box.width}px`
    block.style.height = `${box.height}px`
  }
  const follow = (): void => {
    if (!current) return
    if (!current.isConnected) {
      show(undefined)
      return
    }
    const box = measure(current)
    if (readKey(box) === placed) return
    block.style.transitionProperty = 'opacity'
    place(box)
  }
  const observer = makeResizeObserver(follow)
  const watch = (row: Element | undefined): void => {
    watched.forEach((element) => observer.unobserve(element))
    watched = row ? [...readLineage(row, area), ...area.children] : []
    watched.forEach((element) => observer.observe(element))
  }
  const show = (row: Element | undefined): void => {
    block.style.transitionProperty = current ? '' : 'opacity'
    block.style.opacity = row ? '1' : '0'
    if (row === current) return
    current = row
    watch(row)
    if (row) place(measure(row))
  }
  makeEventListener(area, 'pointerover', (event) => {
    if (event.pointerType !== 'mouse') return
    const row = findRow(event.target)
    if (row) {
      show(row)
      return
    }
    if (!(event.target instanceof Element)) return
    if (event.target.hasAttribute('data-row-gap')) return
    if (event.target.closest('[data-rail-line]')) {
      block.style.opacity = '0'
      return
    }
    show(undefined)
  })
  makeEventListener(area, 'pointerleave', () => show(undefined))
  makeEventListener(area, 'focusin', (event) => {
    if (event.target instanceof Element && event.target.matches(':focus-visible')) show(findRow(event.target))
  })
  makeEventListener(area, 'focusout', (event) => {
    if (event.relatedTarget instanceof Node && area.contains(event.relatedTarget)) return
    if (!area.matches(':hover')) show(undefined)
  })
}

export function RowGlide(): JSX.Element {
  let block: HTMLDivElement | undefined
  onMount(() => {
    const area = block?.parentElement
    if (area && block) followRows(area, block)
  })
  return <div ref={(element) => (block = element)} aria-hidden="true" class="trace-glide" />
}

export function GlideArea(props: ParentProps): JSX.Element {
  return <GlideAreaContext.Provider value={true}>{props.children}</GlideAreaContext.Provider>
}

export function useInGlideArea(): boolean {
  return useContext(GlideAreaContext)
}
