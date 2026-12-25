import {createContext, onMount, useContext, type JSX, type ParentProps} from 'solid-js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {makeResizeObserver} from '@solid-primitives/resize-observer'
import {transitionGlide, type GlideEffect, type GlideEvent, type GlideState} from './row-glide-machine.js'

const ROW = 'button[data-rail-line]:not(:disabled)'
const NEAREST = `${ROW}, [data-row-body], [data-rail-line], [data-trace]`

const GlideAreaContext = createContext(false)

type Box = {readonly left: number; readonly top: number; readonly width: number; readonly height: number}

function findRow(target: Element): Element | undefined {
  return target.closest(ROW) ?? undefined
}

type Point = {readonly x: number; readonly y: number}

function hasMoved(event: PointerEvent, pointer: Point | undefined): boolean {
  return pointer === undefined || pointer.x !== event.clientX || pointer.y !== event.clientY
}

function readPointerEvent(target: Element, moved: boolean): GlideEvent<Element> {
  const nearest = target.closest(NEAREST)
  if (!nearest || nearest.hasAttribute('data-row-body')) return {type: 'area-left'}
  if (nearest.matches(ROW)) return {type: 'row-entered', row: nearest, moved}
  if (nearest.hasAttribute('data-rail-line')) return {type: 'plain-line-entered'}
  return {type: 'gap-entered'}
}

function readBox(row: Element, area: Element): Box {
  const rect = row.getBoundingClientRect()
  const origin = area.getBoundingClientRect()
  return {left: rect.left - origin.left, top: rect.top - origin.top, width: rect.width, height: rect.height}
}

function isSameBox(placed: Box | undefined, box: Box): boolean {
  return (
    placed !== undefined &&
    placed.left === box.left &&
    placed.top === box.top &&
    placed.width === box.width &&
    placed.height === box.height
  )
}

function followRows(area: HTMLElement, block: HTMLElement): void {
  let state: GlideState<Element> = {type: 'hidden'}
  let placed: Box | undefined
  let watched: readonly Element[] = []
  let pointer: Point | undefined
  const place = (row: Element, glide: boolean): void => {
    const box = readBox(row, area)
    if (isSameBox(placed, box)) return
    placed = box
    block.style.transitionProperty = glide ? '' : 'opacity'
    block.style.translate = `${box.left}px ${box.top}px`
    block.style.width = `${box.width}px`
    block.style.height = `${box.height}px`
  }
  const observer = makeResizeObserver(() => {
    send(state.type !== 'hidden' && !state.row.isConnected ? {type: 'row-gone'} : {type: 'layout-changed'})
  })
  const followLayout = (on: boolean): void => {
    watched.forEach((element) => observer.unobserve(element))
    watched = on ? [area, ...[...area.children].filter((child) => !child.contains(block))] : []
    watched.forEach((element) => observer.observe(element))
  }
  const apply = (effect: GlideEffect<Element>): void => {
    if (effect.type === 'place') return place(effect.row, effect.glide)
    if (effect.type === 'follow-layout') return followLayout(effect.on)
    block.style.opacity = effect.type === 'show' ? '1' : '0'
  }
  const send = (event: GlideEvent<Element>): void => {
    const next = transitionGlide(state, event)
    state = next.state
    next.effects.forEach(apply)
  }
  makeEventListener(area, 'pointermove', (event) => {
    pointer = {x: event.clientX, y: event.clientY}
  })
  makeEventListener(area, 'pointerover', (event) => {
    if (event.pointerType === 'mouse' && event.target instanceof Element)
      send(readPointerEvent(event.target, hasMoved(event, pointer)))
  })
  makeEventListener(area, 'pointerleave', () => send({type: 'area-left'}))
  makeEventListener(area, 'focusin', (event) => {
    if (event.target instanceof Element && event.target.matches(':focus-visible'))
      send({type: 'focus-entered', row: findRow(event.target)})
  })
  makeEventListener(area, 'focusout', (event) => {
    if (event.relatedTarget instanceof Node && area.contains(event.relatedTarget)) return
    send({type: 'focus-left', hovered: area.matches(':hover')})
  })
}

export const GLIDE_AREA = '[&_[data-rail-line]:hover]:bg-transparent'
const GLIDE_LAYER = 'absolute inset-0 overflow-clip pointer-events-none'
const GLIDE =
  'absolute top-0 left-0 rounded-sm bg-primary-soft opacity-0 pointer-events-none [transition-property:opacity] [transition-duration:200ms] ease-expo motion-safe:[transition-property:translate,width,height,opacity]'

export function RowGlide(): JSX.Element {
  let layer: HTMLDivElement | undefined
  let block: HTMLDivElement | undefined
  onMount(() => {
    const area = layer?.parentElement
    if (area && block) followRows(area, block)
  })
  return (
    <div ref={(element) => (layer = element)} aria-hidden="true" class={GLIDE_LAYER}>
      <div ref={(element) => (block = element)} class={GLIDE} />
    </div>
  )
}

export function GlideArea(props: ParentProps): JSX.Element {
  return <GlideAreaContext.Provider value={true}>{props.children}</GlideAreaContext.Provider>
}

export function useInGlideArea(): boolean {
  return useContext(GlideAreaContext)
}
