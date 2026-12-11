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

type ViewportAnchor = {mode: 'resume-following'} | {mode: 'preserve-reader-anchor'; offset: number}

type ReaderInput = 'untouched' | 'holding' | 'touched' | 'aiming-at-end' | 'gliding-to-end'

const READER_OWNED: ReaderInput[] = ['touched', 'holding', 'aiming-at-end']

export type ReaderScroll = {
  readonly travel: number
  readonly direction: 'forward' | 'backward' | null
  readonly scrolling: boolean
}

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
  scrollMargin: Accessor<number>
  overscan: Accessor<number>
  onNearStart: () => void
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
  readerScroll: Accessor<ReaderScroll>
  landOnEnd: () => void
  glideToEnd: () => void
  measureRow: (element: Element) => void
  remeasure: () => void
}

export function createThreadVirtualizer(config: ThreadVirtualizerConfig): ThreadVirtualizer {
  let landedOffset: number | undefined
  let lastReaderTop = 0
  const [reader, setReader] = createStore<ReaderScroll>({travel: 0, direction: null, scrolling: false})

  const writeScroll = (offset: number, behavior: ScrollBehavior | undefined): void => {
    const element = instance.scrollElement
    const before = element?.scrollTop ?? 0
    elementScroll(offset, {adjustments: undefined, behavior}, instance)
    lastReaderTop += (element?.scrollTop ?? 0) - before
  }

  const followReader = (element: HTMLElement): void => {
    const step = element.scrollTop - lastReaderTop
    lastReaderTop = element.scrollTop
    if (step === 0 || !READER_OWNED.includes(readerInput)) return
    setReader({travel: reader.travel + step, direction: step > 0 ? 'forward' : 'backward', scrolling: true})
  }

  const endReaderScroll = (): void => {
    setReader({scrolling: false})
  }

  const landAt = (element: HTMLElement, offset: number): void => {
    writeScroll(offset, 'auto')
    landedOffset = element.scrollTop
    instance.scrollOffset = landedOffset
    restingAnchor = {mode: 'resume-following'}
    syncAtEnd()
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
    landedOffset = undefined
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
    landedOffset !== undefined && Math.abs(element.scrollTop - landedOffset) < 1

  const scrollToFn: VirtualizerOptions<HTMLElement, Element>['scrollToFn'] = (offset, options) => {
    const element = config.scrollElement()
    if (element?.isConnected && stillOnTheLanding(element)) {
      landOnEnd()
      return
    }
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
  const noteWheel = (event: WheelEvent): void => {
    noteReaderInput()
    const element = config.scrollElement()
    if (!element || readerInput === 'holding') return
    if (wheelReachesEnd(event, element)) readerInput = 'aiming-at-end'
  }

  const rememberAnchor = (element: HTMLElement): void => {
    restingAnchor =
      landedOffset === undefined && !edges.atEnd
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
    landedOffset = undefined
    instance.scrollOffset = element.scrollTop
    syncAtEnd()
    rememberAnchor(element)
  }

  const releaseOrReland = (): void => {
    if (landedOffset !== undefined && readerInput === 'untouched') {
      landOnEnd()
      return
    }
    landedOffset = undefined
  }

  const settleLanding = (element: HTMLElement): void => {
    if (readerInput !== 'holding' && liveAtEnd()) takeLanding(element)
    if (!stillOnTheLanding(element)) releaseOrReland()
  }

  const takeLanding = (element: HTMLElement): void => {
    landedOffset = element.scrollTop
    if (readerInput === 'gliding-to-end') readerInput = 'untouched'
  }

  const onScrolled = (): void => {
    const element = config.scrollElement()
    if (element) followReader(element)
    if (recovery.phase === 'deferred-behind-gesture') {
      const {anchor} = recovery
      recovery = {phase: 'viewport-attached'}
      if (readerInput !== 'holding') {
        restoreViewport(anchor)
        return
      }
    }
    if (element) settleLanding(element)
    syncAtEnd()
    if (element?.isConnected) rememberAnchor(element)
    reachStart()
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
    scrollMargin: config.scrollMargin(),
    overscan: config.overscan(),
    anchorTo: 'end',
    followOnAppend: false,
    scrollEndThreshold: -1,
    observeElementRect,
    observeElementOffset,
    scrollToFn,
    onChange: () => {
      update()
      reachStart()
    },
    useAnimationFrameWithResizeObserver: true,
  })

  const instance = new Virtualizer(resolveOptions())
  instance.shouldAdjustScrollPositionOnItemSizeChange = (item) => {
    const offset = instance.scrollOffset ?? 0
    return item.end <= offset || (item.start < offset && !instance.itemSizeCache.has(item.key))
  }

  const [items, setItems] = createStore(instance.getVirtualItems())
  const [totalSize, setTotalSize] = createSignal(instance.getTotalSize())
  const [measured, setMeasured] = createSignal(false)
  const [edges, setEdges] = createStore<{atEnd: boolean; start: string | undefined}>({atEnd: true, start: undefined})

  const liveAtEnd = (): boolean => {
    const element = config.scrollElement()
    return !element || element.scrollHeight - element.scrollTop - element.clientHeight <= SCROLL_END_THRESHOLD_PX
  }

  const followingReader = (): boolean => {
    const element = config.scrollElement()
    return liveAtEnd() || readerInput === 'aiming-at-end' || (element !== undefined && stillOnTheLanding(element))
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
    setEdges('atEnd', followingReader())
  }

  const reachStart = (): void => {
    const start = untrack(() => (liveNearStart() ? config.keyAt(0) : undefined))
    if (start === edges.start) return
    setEdges('start', start)
    if (start !== undefined) untrack(config.onNearStart)
  }

  const onViewportResized = (): void => {
    const element = config.scrollElement()
    if (!element?.isConnected || readerInput === 'holding' || !stillOnTheLanding(element)) {
      syncAtEnd()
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
      lastReaderTop = element.scrollTop
      makeEventListener(element, 'scroll', onScrolled, {passive: true})
      makeEventListener(element, 'scrollend', endReaderScroll, {passive: true})
      makeEventListener(element, 'pointerdown', holdViewport, {passive: true})
      makeEventListener(element, 'wheel', noteWheel, {passive: true})
      makeEventListener(element, 'touchmove', noteReaderInput, {passive: true})
      makeEventListener(element, 'keydown', noteReaderInput, {passive: true})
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
    if (!sameThread || prependedMidGlide) {
      returnToEnd()
      return
    }
    if (followingReader()) landOnEnd()
  })

  const recordEstimateThatMatched = (element: Element): void => {
    const item = instance.measurementsCache[instance.indexFromElement(element)]
    if (!item || instance.itemSizeCache.has(item.key)) return
    if (instance.options.measureElement(element, undefined, instance) === item.size) {
      instance.itemSizeCache.set(item.key, item.size)
    }
  }

  return {
    items,
    totalSize,
    measured,
    atEnd: () => edges.atEnd,
    nearStart: () => edges.start !== undefined,
    readerScroll: () => reader,
    landOnEnd: returnToEnd,
    glideToEnd,
    measureRow: (element) =>
      queueMicrotask(() => {
        if (!element.isConnected) return
        instance.measureElement(element)
        recordEstimateThatMatched(element)
      }),
    remeasure: () => {
      instance.measureElement(null)
      instance.measure()
      for (const element of instance.elementsCache.values()) {
        const index = instance.indexFromElement(element)
        if (index < 0) continue
        instance.resizeItem(index, instance.options.measureElement(element, undefined, instance))
        recordEstimateThatMatched(element)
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
