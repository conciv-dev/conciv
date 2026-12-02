import {
  createComputed,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  untrack,
  type Accessor,
} from 'solid-js'
import {createStore, reconcile} from 'solid-js/store'
import {range} from 'es-toolkit'
import {createResizeObserver} from '@solid-primitives/resize-observer'
import {makeEventListener} from '@solid-primitives/event-listener'
import {prefersReducedMotion} from '@conciv/ui-kit-system'
import {
  Virtualizer,
  elementScroll,
  observeElementOffset,
  observeElementRect,
  type VirtualItem,
  type VirtualizerOptions,
} from '@tanstack/solid-virtual'

export const SCROLL_END_THRESHOLD_PX = 1
const NEAR_START_VIEWPORTS = 3
const GLIDE_VIEWPORTS = 2
const SCROLLABLE_OVERFLOW = ['auto', 'scroll']
const KEYS_TOWARD_START = ['Home', 'PageUp', 'ArrowUp']

type ViewportAnchor = {mode: 'resume-following'} | {mode: 'preserve-reader-anchor'; offset: number}

type Landing = {on: 'end'; offset: number} | {on: 'start'; offset: number} | {on: 'turn'; key: string; offset: number}

type ReaderInput =
  | 'untouched'
  | 'holding'
  | 'keying'
  | 'keying-to-start'
  | 'touched'
  | 'aiming-at-end'
  | 'gliding-to-end'

type OffsetRecovery =
  | {phase: 'viewport-attached'}
  | {phase: 'offset-discarded'; anchor: ViewportAnchor}
  | {phase: 'deferred-behind-gesture'; anchor: ViewportAnchor}

function ancestorParents(element: HTMLElement): Node[] {
  const parents: Node[] = []
  let node: Node = element
  for (;;) {
    const parent = node.parentNode
    if (!parent) return parents
    parents.push(parent)
    node = parent instanceof ShadowRoot ? parent.host : parent
  }
}

function sameAncestry(left: Node[], right: Node[]): boolean {
  return left.length === right.length && left.every((node, index) => node === right[index])
}

function wraps(nodes: NodeList, element: HTMLElement): boolean {
  return Array.from(nodes).some((node) => node === element || node.contains(element))
}

function observeAncestry(observer: MutationObserver, element: HTMLElement, observed: Node[]): Node[] {
  const parents = ancestorParents(element)
  if (sameAncestry(parents, observed)) return observed
  observer.disconnect()
  for (const parent of parents) observer.observe(parent, {childList: true})
  return parents
}

export type ThreadVirtualizerConfig = {
  scrollElement: Accessor<HTMLElement | undefined>
  count: Accessor<number>
  keyAt: (index: number) => string | undefined
  estimateSizeAt: (index: number) => number
  exactAt: (index: number) => boolean
  gap: Accessor<number>
  scrollMargin: Accessor<number>
  overscan: Accessor<number>
}

type ThreadLanding = {
  element: HTMLElement | undefined
  firstKey: string | undefined
  lastKey: string | undefined
}

export type ThreadVirtualizer = {
  items: VirtualItem[]
  totalSize: Accessor<number>
  measured: Accessor<boolean>
  atEnd: Accessor<boolean>
  nearStart: Accessor<boolean>
  landOnEnd: () => void
  landOn: (key: string) => boolean
  glideToEnd: () => void
  measureRow: (element: Element) => void
  remeasure: () => void
}

export function createThreadVirtualizer(config: ThreadVirtualizerConfig): ThreadVirtualizer {
  let landed: Landing | undefined

  const writeScroll = (offset: number, behavior: ScrollBehavior | undefined): void => {
    elementScroll(offset, {adjustments: undefined, behavior}, instance)
  }

  const landAt = (element: HTMLElement, offset: number): void => {
    writeScroll(offset, 'auto')
    landed = {on: 'end', offset: element.scrollTop}
    instance.scrollOffset = element.scrollTop
    restingAnchor = {mode: 'resume-following'}
    syncAtEnd()
  }

  const landAtTurn = (element: HTMLElement, key: string, offset: number): void => {
    writeScroll(offset, 'auto')
    landed = {on: 'turn', key, offset: element.scrollTop}
    instance.scrollOffset = element.scrollTop
    restingAnchor = {mode: 'preserve-reader-anchor', offset: element.scrollTop}
    syncAtEnd()
  }

  const landAtStart = (element: HTMLElement): void => {
    writeScroll(0, 'auto')
    landed = {on: 'start', offset: element.scrollTop}
    instance.scrollOffset = element.scrollTop
    restingAnchor = {mode: 'preserve-reader-anchor', offset: element.scrollTop}
    syncAtEnd()
  }

  const turnStartOffset = (key: string): number | undefined => {
    const index = range(config.count()).findIndex((offset) => config.keyAt(offset) === key)
    if (index < 0) return undefined
    return instance.getOffsetForIndex(index, 'start')?.[0]
  }

  const relandOnTurn = (key: string): boolean => {
    const element = config.scrollElement()
    const offset = turnStartOffset(key)
    if (!element?.isConnected || offset === undefined) {
      landed = undefined
      return false
    }
    landAtTurn(element, key, offset)
    return true
  }

  const landOnEnd = (): void => {
    const lastIndex = config.count() - 1
    if (lastIndex < 0) return
    const element = config.scrollElement()
    if (!element?.isConnected) return
    const target = instance.getOffsetForIndex(lastIndex, 'end')
    if (!target) return
    landAt(element, target[0])
  }

  const landOn = (key: string): boolean => {
    const offset = turnStartOffset(key)
    if (offset === undefined) return false
    const element = config.scrollElement()
    if (!element?.isConnected) return false
    instance.cancelScroll()
    if (readerInput !== 'holding') readerInput = 'touched'
    landAtTurn(element, key, offset)
    update()
    return true
  }

  const returnToEnd = (): void => {
    instance.cancelScroll()
    if (readerInput !== 'holding') readerInput = 'untouched'
    landOnEnd()
  }

  const glideToEnd = (): void => {
    if (prefersReducedMotion()) {
      returnToEnd()
      return
    }
    if (readerInput !== 'holding') readerInput = 'gliding-to-end'
    landed = undefined
    jumpNearEnd()
    instance.scrollToEnd({behavior: 'smooth'})
  }

  const jumpNearEnd = (): void => {
    const element = config.scrollElement()
    const target = instance.getOffsetForIndex(config.count() - 1, 'end')
    if (!element?.isConnected || !target) return
    const nearEnd = target[0] - element.clientHeight * GLIDE_VIEWPORTS
    if (element.scrollTop >= nearEnd) return
    writeScroll(nearEnd, 'auto')
    instance.scrollOffset = element.scrollTop
    update()
  }

  const stillOnTheLanding = (element: HTMLElement): boolean =>
    landed !== undefined &&
    Math.abs(element.scrollTop - Math.min(landed.offset, element.scrollHeight - element.clientHeight)) < 1

  const landedTurnKey = (element: HTMLElement): string | undefined => {
    const current = landed
    if (current?.on !== 'turn' || !stillOnTheLanding(element)) return undefined
    return current.key
  }

  const relandIfStill = (element: HTMLElement): boolean => {
    if (!stillOnTheLanding(element)) return false
    if (landed?.on === 'start') {
      landAtStart(element)
      return true
    }
    const turnKey = landedTurnKey(element)
    if (turnKey !== undefined) return relandOnTurn(turnKey)
    landOnEnd()
    return true
  }

  const scrollToFn: VirtualizerOptions<HTMLElement, Element>['scrollToFn'] = (offset, options) => {
    const element = config.scrollElement()
    if (element?.isConnected && relandIfStill(element)) return
    const correction = options.adjustments ?? 0
    const base = correction !== 0 && element?.isConnected ? element.scrollTop : offset
    writeScroll(base + correction, options.behavior)
  }

  let recovery: OffsetRecovery = {phase: 'viewport-attached'}
  let restingAnchor: ViewportAnchor = {mode: 'resume-following'}
  let readerInput: ReaderInput = 'untouched'

  const holdViewport = (): void => {
    instance.cancelScroll()
    readerInput = 'holding'
  }
  const releaseViewport = (): void => {
    if (readerInput === 'holding') readerInput = 'touched'
  }
  const noteReaderInput = (): void => {
    instance.cancelScroll()
    if (readerInput !== 'holding') readerInput = 'touched'
  }
  const keyScrolling = (): boolean => readerInput === 'keying' || readerInput === 'keying-to-start'
  const readerScrolling = (): boolean => readerInput === 'holding' || keyScrolling()
  const noteKey = (event: KeyboardEvent): void => {
    noteReaderInput()
    const element = config.scrollElement()
    if (!element || readerInput === 'holding' || !keyScrollsTowardStart(event, element)) return
    readerInput = event.key === 'Home' ? 'keying-to-start' : 'keying'
    landed = undefined
  }
  const keyScrollSettled = (): void => {
    const element = config.scrollElement()
    if (readerInput === 'keying-to-start' && element?.isConnected && element.scrollTop <= 0) landAtStart(element)
    if (keyScrolling()) readerInput = 'touched'
  }
  const noteWheel = (event: WheelEvent): void => {
    noteReaderInput()
    const element = config.scrollElement()
    if (!element || readerInput === 'holding') return
    if (wheelReachesEnd(event, element)) readerInput = 'aiming-at-end'
  }

  const rememberAnchor = (element: HTMLElement): void => {
    restingAnchor =
      landed?.on !== 'end' && !edges.atEnd
        ? {mode: 'preserve-reader-anchor', offset: element.scrollTop}
        : {mode: 'resume-following'}
  }

  const restoreViewport = (anchor: ViewportAnchor): void => {
    update()
    const element = config.scrollElement()
    if (!element?.isConnected) return
    if (anchor.mode === 'resume-following') {
      landOnEnd()
      return
    }
    writeScroll(anchor.offset, 'auto')
    landed = undefined
    instance.scrollOffset = element.scrollTop
    syncAtEnd()
    rememberAnchor(element)
  }

  const releaseOrReland = (): void => {
    if (landed?.on === 'end' && readerInput === 'untouched') {
      landOnEnd()
      return
    }
    landed = undefined
  }

  const settleLanding = (element: HTMLElement): void => {
    if (landedTurnKey(element) !== undefined) return
    if (!readerScrolling() && liveAtEnd()) takeLanding(element)
    if (!stillOnTheLanding(element)) releaseOrReland()
  }

  const takeLanding = (element: HTMLElement): void => {
    landed = {on: 'end', offset: element.scrollTop}
    if (readerInput === 'gliding-to-end') readerInput = 'untouched'
  }

  const onScrolled = (): void => {
    if (recovery.phase === 'deferred-behind-gesture') {
      const {anchor} = recovery
      recovery = {phase: 'viewport-attached'}
      if (readerInput !== 'holding') {
        restoreViewport(anchor)
        return
      }
    }
    const element = config.scrollElement()
    if (element) settleLanding(element)
    syncAtEnd()
    if (element?.isConnected) rememberAnchor(element)
  }

  const onAncestryMutated = (records: MutationRecord[], element: HTMLElement): void => {
    if (recovery.phase === 'viewport-attached' && records.some((record) => wraps(record.removedNodes, element))) {
      recovery = {phase: 'offset-discarded', anchor: restingAnchor}
    }
    if (recovery.phase === 'viewport-attached' || !element.isConnected) return
    const {anchor} = recovery
    if (readerInput === 'holding') {
      recovery = {phase: 'deferred-behind-gesture', anchor}
      return
    }
    recovery = {phase: 'viewport-attached'}
    restoreViewport(anchor)
  }

  const resolveOptions = (): VirtualizerOptions<HTMLElement, Element> => ({
    count: config.count(),
    getScrollElement: () => {
      const element = config.scrollElement()
      return element?.isConnected ? element : null
    },
    estimateSize: (index) => untrack(() => Math.round(config.estimateSizeAt(index))),
    getItemKey: (index) => untrack(() => config.keyAt(index) ?? index),
    gap: config.gap(),
    scrollMargin: config.scrollMargin(),
    overscan: config.overscan(),
    anchorTo: 'end',
    followOnAppend: false,
    scrollEndThreshold: -1,
    observeElementRect,
    observeElementOffset,
    scrollToFn,
    onChange: () => update(),
    useAnimationFrameWithResizeObserver: true,
  })

  const instance = new Virtualizer(resolveOptions())
  instance.shouldAdjustScrollPositionOnItemSizeChange = (item) => {
    if (keyScrolling()) return false
    const offset = instance.scrollOffset ?? 0
    return item.end <= offset || (item.start < offset && !instance.itemSizeCache.has(item.key))
  }

  const [items, setItems] = createStore(instance.getVirtualItems())
  const [totalSize, setTotalSize] = createSignal(instance.getTotalSize())
  const [measured, setMeasured] = createSignal(false)
  const [edges, setEdges] = createStore({atEnd: true, nearStart: false})

  const liveAtEnd = (): boolean => {
    const element = config.scrollElement()
    return !element || element.scrollHeight - element.scrollTop - element.clientHeight <= SCROLL_END_THRESHOLD_PX
  }

  const followingReader = (): boolean => {
    const element = config.scrollElement()
    if (element === undefined) return true
    if (keyScrolling() || landedTurnKey(element) !== undefined) return false
    return liveAtEnd() || readerInput === 'aiming-at-end' || (landed?.on === 'end' && stillOnTheLanding(element))
  }

  const liveNearStart = (): boolean => {
    const element = config.scrollElement()
    return (
      element?.isConnected === true &&
      !instance.isScrolling &&
      element.scrollTop <= element.clientHeight * NEAR_START_VIEWPORTS
    )
  }

  const syncAtEnd = () => {
    setEdges({atEnd: followingReader(), nearStart: liveNearStart()})
  }

  const onViewportResized = (): void => {
    const element = config.scrollElement()
    if (!element?.isConnected || readerScrolling() || !stillOnTheLanding(element)) {
      syncAtEnd()
      return
    }
    if (landed?.on === 'start') {
      landAtStart(element)
      return
    }
    const turnKey = landedTurnKey(element)
    if (turnKey !== undefined) {
      relandOnTurn(turnKey)
      return
    }
    landAt(element, element.scrollHeight - element.clientHeight)
  }

  const sync = () => {
    const virtualItems = instance.getVirtualItems()
    setItems(reconcile(virtualItems, {key: 'key'}))
    setTotalSize(instance.getTotalSize())
    setMeasured(
      virtualItems.every((item) => instance.itemSizeCache.has(item.key) || untrack(() => config.exactAt(item.index))),
    )
    syncAtEnd()
  }

  const update = () => {
    instance._willUpdate()
    sync()
  }

  createComputed((previousCount: number) => {
    const nextCount = config.count()
    const followsAppend = nextCount > previousCount && followingReader()
    instance.setOptions(resolveOptions())
    sync()
    if (!followsAppend) return nextCount
    update()
    landOnEnd()
    return nextCount
  }, 0)

  createEffect(() => {
    const element = config.scrollElement()
    createResizeObserver(element, onViewportResized)
    if (element) {
      makeEventListener(element, 'scroll', onScrolled, {passive: true})
      makeEventListener(element, 'pointerdown', holdViewport, {passive: true})
      makeEventListener(element, 'wheel', noteWheel, {passive: true})
      makeEventListener(element, 'touchmove', noteReaderInput, {passive: true})
      makeEventListener(element, 'keydown', noteKey, {passive: true})
      makeEventListener(element, 'scrollend', keyScrollSettled, {passive: true})
      makeEventListener(element.ownerDocument, 'pointerup', releaseViewport, {passive: true})
      makeEventListener(element.ownerDocument, 'pointercancel', releaseViewport, {passive: true})
    }
    update()
  })

  createEffect(() => {
    const element = config.scrollElement()
    if (!element) return
    let observed: Node[] = []
    const observer = new MutationObserver((records) => {
      onAncestryMutated(records, element)
      if (element.isConnected) observed = observeAncestry(observer, element, observed)
    })
    observed = observeAncestry(observer, element, observed)
    onCleanup(() => observer.disconnect())
  })

  createEffect(() => {
    totalSize()
    update()
  })

  onMount(() => {
    onCleanup(instance._didMount())
  })

  const [landing, setLanding] = createStore<ThreadLanding>({
    element: undefined,
    firstKey: undefined,
    lastKey: undefined,
  })

  const firstTurnKey = createMemo(() => config.keyAt(0))
  const lastTurnKey = createMemo(() => config.keyAt(config.count() - 1))

  const isSameThread = (element: HTMLElement, firstKey: string | undefined, lastKey: string | undefined): boolean => {
    if (landing.element !== element) return false
    if (firstKey !== undefined && landing.firstKey === firstKey) return true
    return lastKey !== undefined && landing.lastKey === lastKey
  }

  createEffect(() => {
    const element = config.scrollElement()
    const total = config.count()
    totalSize()
    measured()
    if (!element?.isConnected || total === 0) return
    const firstKey = firstTurnKey()
    const lastKey = lastTurnKey()
    const sameThread = isSameThread(element, firstKey, lastKey)
    const prependedMidGlide = readerInput === 'gliding-to-end' && landing.firstKey !== firstKey
    setLanding({element, firstKey, lastKey})
    const turnKey = landedTurnKey(element)
    if (turnKey !== undefined && relandOnTurn(turnKey)) return
    if (!sameThread || prependedMidGlide) {
      returnToEnd()
      return
    }
    if (followingReader()) landOnEnd()
  })

  return {
    items,
    totalSize,
    measured,
    atEnd: () => edges.atEnd,
    nearStart: () => edges.nearStart,
    landOnEnd: returnToEnd,
    landOn,
    glideToEnd,
    measureRow: (element) =>
      queueMicrotask(() => {
        if (element.isConnected) instance.measureElement(element)
      }),
    remeasure: () => {
      instance.measureElement(null)
      instance.measure()
      for (const element of instance.elementsCache.values()) {
        const index = instance.indexFromElement(element)
        if (index >= 0) instance.resizeItem(index, instance.options.measureElement(element, undefined, instance))
      }
    },
  }
}

function wheelReachesEnd(event: WheelEvent, thread: HTMLElement): boolean {
  const distance = wheelPixels(event, thread)
  if (distance <= 0 || distance < remainingBelow(thread)) return false
  const path = event.composedPath()
  return !path.slice(0, path.indexOf(thread)).some(takesDownwardWheel)
}

function keyScrollsTowardStart(event: KeyboardEvent, thread: HTMLElement): boolean {
  if (event.defaultPrevented || event.altKey || event.metaKey) return false
  if (!KEYS_TOWARD_START.includes(event.key) || thread.scrollTop <= 0) return false
  const origin = event.composedPath()[0]
  return !(
    origin instanceof HTMLElement &&
    (origin.isContentEditable || origin instanceof HTMLInputElement || origin instanceof HTMLTextAreaElement)
  )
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
