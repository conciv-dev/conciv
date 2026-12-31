import {onCleanup} from 'solid-js'
import type {Box} from '../overlay-rpc.js'
import type {Escapes} from '../../page/escapes.js'
import {readCssom} from '../../page/cssom-reader.js'
import {createThrottler} from '@tanstack/solid-pacer'
import {CONCIV_UI, type PageElement} from '../../page/walk.js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {makeResizeObserver} from '@solid-primitives/resize-observer'
import {type KeyedElement, readKeyedElements} from '../../page/keys.js'
import {createMutationObserver} from '@solid-primitives/mutation-observer'
import type {ContainerContext, Declaration} from '../../model/declaration.js'

export type LiveRects = ReadonlyMap<string, Box>

export type LiveReading = {readonly rects: LiveRects; readonly view: {readonly w: number; readonly h: number}}

export type PageFollowing = {
  readonly root: HTMLElement
  readonly wrote: (reading: LiveReading) => void
  readonly escapes: Escapes
}

export type WonDeclaration = {
  readonly property: string
  readonly value: string
  readonly selector: string | null
  readonly sheet: string | null
  readonly important: boolean
}

export type PaintedBy = {
  readonly declarations: number
  readonly sheets: readonly string[]
  readonly won: readonly WonDeclaration[]
  readonly container: string | null
}

const NOTHING = 0

const SHOWN_DECLARATIONS = 5

const SETTLE_WINDOW_MS = 100

const PAGE_CHANGES: MutationObserverInit = {attributes: true, childList: true, subtree: true}

const MOTION_EDGES = [
  'transitionrun',
  'transitionend',
  'transitioncancel',
  'animationstart',
  'animationend',
  'animationcancel',
] as const

const readRect = (element: Element): Box => {
  const rect = element.getBoundingClientRect()
  return {x: rect.left, y: rect.top, w: rect.width, h: rect.height}
}

const drawn = (box: Box): boolean => box.w > NOTHING || box.h > NOTHING

export const readLiveRects = (root: HTMLElement): LiveRects => {
  const found = new Map<string, Box>()
  const walk = (node: KeyedElement): void => {
    const box = readRect(node.element)
    if (drawn(box)) found.set(node.key, box)
    for (const child of node.children) walk(child)
  }
  walk(readKeyedElements(root))
  return found
}

const readLiveElements = (root: HTMLElement): readonly PageElement[] => {
  const found: PageElement[] = []
  const walk = (node: KeyedElement): void => {
    found.push(node.element)
    for (const child of node.children) walk(child)
  }
  walk(readKeyedElements(root))
  return found
}

const sameBox = (one: Box, other: Box): boolean =>
  one.x === other.x && one.y === other.y && one.w === other.w && one.h === other.h

const sameRects = (one: LiveRects, other: LiveRects): boolean => {
  if (one.size !== other.size) return false
  for (const [key, box] of one) {
    const was = other.get(key)
    if (was === undefined || !sameBox(box, was)) return false
  }
  return true
}

const widgetOwned = (node: Node): boolean => node instanceof Element && node.closest(CONCIV_UI) !== null

const ofTheWidget = (record: MutationRecord): boolean => {
  if (widgetOwned(record.target)) return true
  if (record.type !== 'childList') return false
  const moved = [...record.addedNodes, ...record.removedNodes]
  return moved.length > NOTHING && moved.every(widgetOwned)
}

export const followLivePage = (following: PageFollowing): void => {
  const {escapes} = following
  const observed = new Set<Element>()
  let frame = NOTHING
  let was: LiveReading | null = null

  const settle = escapes.around((): void => {
    frame = NOTHING
    const rects = readLiveRects(following.root)
    const view = {w: window.innerWidth, h: window.innerHeight}
    if (was !== null && was.view.w === view.w && was.view.h === view.h && sameRects(rects, was.rects)) return
    was = {rects, view}
    following.wrote(was)
  })

  const atTheNextFrame = (): void => {
    if (frame === NOTHING) frame = requestAnimationFrame(settle)
  }

  const paced = createThrottler(atTheNextFrame, {wait: SETTLE_WINDOW_MS, leading: true, trailing: true})

  const noticed = escapes.around((): unknown => paced.maybeExecute())

  const {observe, unobserve} = makeResizeObserver(noticed)

  const watch = (): void => {
    const live = new Set<Element>(readLiveElements(following.root))
    for (const element of observed) {
      if (live.has(element)) continue
      unobserve(element)
      observed.delete(element)
    }
    for (const element of live) {
      if (observed.has(element)) continue
      observe(element)
      observed.add(element)
    }
  }

  createMutationObserver(
    () => following.root,
    PAGE_CHANGES,
    escapes.around((records: readonly MutationRecord[]): void => {
      if (records.every(ofTheWidget)) return
      watch()
      noticed()
    }),
  )

  makeEventListener(window, 'scroll', atTheNextFrame, {capture: true, passive: true})
  makeEventListener(window, 'resize', atTheNextFrame, {passive: true})
  for (const edge of MOTION_EDGES) makeEventListener(window, edge, atTheNextFrame, {capture: true, passive: true})

  watch()
  onCleanup(() => {
    if (frame !== NOTHING) cancelAnimationFrame(frame)
  })
}

const beats = (one: Declaration, other: Declaration): boolean => {
  if ((one.important ?? false) !== (other.important ?? false)) return one.important ?? false
  const [oneId, oneClass, oneType] = one.specificity
  const [otherId, otherClass, otherType] = other.specificity
  if (oneId !== otherId) return oneId > otherId
  if (oneClass !== otherClass) return oneClass > otherClass
  if (oneType !== otherType) return oneType > otherType
  return one.order >= other.order
}

const containerSaid = (container: ContainerContext): string =>
  container.name === null ? container.type : `${container.type} ${container.name}`

const CUSTOM = '--'

const wonDeclarations = (declarations: readonly Declaration[]): readonly WonDeclaration[] => {
  const held = new Map<string, Declaration>()
  for (const declaration of declarations) {
    if (declaration.property.startsWith(CUSTOM)) continue
    const standing = held.get(declaration.property)
    if (standing === undefined || beats(declaration, standing)) held.set(declaration.property, declaration)
  }
  return [...held.values()]
    .toSorted((one, other) => (beats(one, other) ? -1 : 1))
    .slice(NOTHING, SHOWN_DECLARATIONS)
    .map((declaration) => ({
      property: declaration.property,
      value: declaration.value,
      selector: declaration.selector ?? null,
      sheet: declaration.sheet ?? null,
      important: declaration.important ?? false,
    }))
}

export const readPaintedBy = (root: HTMLElement): ReadonlyMap<string, PaintedBy> => {
  const read = readCssom({element: root})
  return new Map(
    Object.entries(read.byKey).map(([key, node]) => [
      key,
      {
        declarations: node.declarations.length,
        sheets: [
          ...new Set(
            node.declarations.flatMap((declaration) => (declaration.sheet === undefined ? [] : [declaration.sheet])),
          ),
        ],
        won: wonDeclarations(node.declarations),
        container: node.container === null ? null : containerSaid(node.container),
      },
    ]),
  )
}
