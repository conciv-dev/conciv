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
import {createReaderInput} from './create-reader-input.js'
import {SCROLL_END_THRESHOLD_PX} from './scroll-end.js'
import {
  threadRestsAtTheEnd,
  transitionThreadScroll,
  type ThreadScroll,
  type ThreadScrollEffect,
  type ThreadScrollEvent,
} from './thread-scroll-machine.js'
import {wheelReachesEnd} from './wheel-reach.js'
import {
  Virtualizer,
  elementScroll,
  observeElementOffset,
  observeElementRect,
  type VirtualItem,
  type VirtualizerOptions,
} from '@tanstack/solid-virtual'

const NEAR_START_VIEWPORTS = 3
const GLIDE_VIEWPORTS = 2
const GLIDE_WHOLE_WAY_VIEWPORTS = 12

export type ReaderScroll = {
  readonly travel: number
  readonly direction: 'forward' | 'backward' | null
  readonly scrolling: boolean
}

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
  rowList: Accessor<HTMLElement | undefined>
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
  const [scroll, setScroll] = createSignal<ThreadScroll>(threadRestsAtTheEnd)
  const state = (): ThreadScroll => untrack(scroll)
  let lastReaderTop = 0
  const [reader, setReader] = createStore<ReaderScroll>({travel: 0, direction: null, scrolling: false})

  const distanceFromEnd = (element: HTMLElement): number =>
    element.scrollHeight - element.clientHeight - element.scrollTop

  const writeScroll = (offset: number, behavior: ScrollBehavior | undefined): void => {
    elementScroll(offset, {adjustments: undefined, behavior}, instance)
    lastReaderTop = instance.scrollElement?.scrollTop ?? lastReaderTop
  }

  const followReader = (element: HTMLElement): void => {
    const step = element.scrollTop - lastReaderTop
    lastReaderTop = element.scrollTop
    if (step === 0 || state().type !== 'holding') return
    setReader({travel: reader.travel + step, direction: step > 0 ? 'forward' : 'backward', scrolling: true})
  }

  const endReaderScroll = (): void => {
    setReader({scrolling: false})
    if (state().type === 'travelling') dispatch({type: 'command-settled'})
  }

  const writeTheEnd = (): void => {
    const element = config.scrollElement()
    if (!element?.isConnected || config.count() === 0) return
    if (distanceFromEnd(element) > SCROLL_END_THRESHOLD_PX) element.scrollTop = element.scrollHeight
    lastReaderTop = element.scrollTop
    instance.scrollOffset = element.scrollTop
  }

  const jumpNearEnd = (): void => {
    const element = config.scrollElement()
    const target = instance.getOffsetForIndex(config.count() - 1, 'end')
    if (!element?.isConnected || !target) return
    const end = element.scrollHeight - element.clientHeight
    if (distanceFromEnd(element) <= element.clientHeight * GLIDE_WHOLE_WAY_VIEWPORTS) return
    const nearEnd = Math.min(target[0], end) - element.clientHeight * GLIDE_VIEWPORTS
    if (element.scrollTop >= nearEnd) return
    writeScroll(nearEnd, 'auto')
    instance.scrollOffset = element.scrollTop
    update()
  }

  const glide = (): void => {
    jumpNearEnd()
    instance.scrollToEnd({behavior: 'smooth'})
  }

  const writeOffset = (offset: number): void => {
    const element = config.scrollElement()
    if (!element?.isConnected) return
    writeScroll(offset, 'auto')
    instance.scrollOffset = element.scrollTop
  }

  const apply = (effect: ThreadScrollEffect): void => {
    if (effect.type === 'write-the-end') writeTheEnd()
    if (effect.type === 'glide-to-the-end') glide()
    if (effect.type === 'write-offset') writeOffset(effect.offset)
    if (effect.type === 'cancel-the-command') instance.cancelScroll()
  }

  const dispatch = (event: ThreadScrollEvent): void => {
    const step = transitionThreadScroll(state(), event)
    setScroll(step.state)
    for (const effect of step.effects) apply(effect)
    syncAtEnd()
  }

  const readerInput = createReaderInput(config.scrollElement, {
    onInput: () => {
      const element = config.scrollElement()
      dispatch({type: 'reader-took-it', offset: element?.scrollTop ?? 0})
    },
    onWheel: (event, element) => {
      if (wheelReachesEnd(event, element)) dispatch({type: 'wheel-reached-the-end'})
    },
  })

  const endIsBelow = (): boolean => {
    const element = config.scrollElement()
    return element?.isConnected === true && distanceFromEnd(element) > SCROLL_END_THRESHOLD_PX
  }

  const askForTheEnd = (): void => {
    dispatch({type: 'asked-for-the-end', animate: !prefersReducedMotion() && endIsBelow()})
  }

  const scrollToFn: VirtualizerOptions<HTMLElement, Element>['scrollToFn'] = (offset, options) => {
    if (state().type === 'following') {
      writeTheEnd()
      return
    }
    const element = config.scrollElement()
    const correction = options.adjustments ?? 0
    const base = correction !== 0 && element?.isConnected ? element.scrollTop : offset
    writeScroll(base + correction, options.behavior)
  }

  const onScrolled = (): void => {
    const element = config.scrollElement()
    if (!element) return
    followReader(element)
    instance.scrollOffset = element.scrollTop
    if (state().type === 'detached') {
      if (element.isConnected) dispatch({type: 'viewport-attached', pointerHeld: readerInput.holding()})
      return
    }
    dispatch({
      type: 'scrolled',
      offset: element.scrollTop,
      distanceFromEnd: distanceFromEnd(element),
      pointerHeld: readerInput.holding(),
    })
    reachStart()
  }

  const onAncestryMutated = (records: MutationRecord[], element: HTMLElement): void => {
    if (records.some((record) => wraps(record.removedNodes, element))) dispatch({type: 'viewport-detached'})
    if (!element.isConnected || state().type !== 'detached') return
    update()
    dispatch({type: 'viewport-attached', pointerHeld: readerInput.holding()})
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
  const isLastTurn = (index: number): boolean => untrack(() => index === config.count() - 1)
  instance.shouldAdjustScrollPositionOnItemSizeChange = (item) => {
    const offset = instance.scrollOffset ?? 0
    if (item.end <= offset) return true
    if (item.start >= offset) return false
    return !instance.itemSizeCache.has(item.key) || !isLastTurn(item.index)
  }

  const [items, setItems] = createStore(instance.getVirtualItems())
  const [totalSize, setTotalSize] = createSignal(instance.getTotalSize())
  const [measured, setMeasured] = createSignal(false)
  const [endGap, setEndGap] = createSignal(0)
  const [startKey, setStartKey] = createSignal<string | undefined>(undefined)

  const liveNearStart = (): boolean => {
    const element = config.scrollElement()
    return element?.isConnected === true && element.scrollTop <= element.clientHeight * NEAR_START_VIEWPORTS
  }

  const syncAtEnd = (): void => {
    const element = config.scrollElement()
    setEndGap(element ? distanceFromEnd(element) : 0)
  }

  const atEnd = createMemo(() => scroll().type !== 'holding' || endGap() <= SCROLL_END_THRESHOLD_PX)

  const reachStart = (): void => {
    const start = untrack(() => (liveNearStart() ? config.keyAt(0) : undefined))
    if (start === startKey()) return
    setStartKey(start)
    if (start !== undefined) untrack(config.onNearStart)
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
    instance.setOptions(resolveOptions())
    sync()
    if (nextCount <= previousCount) return nextCount
    update()
    dispatch({type: 'rows-appended'})
    return nextCount
  }, 0)

  createEffect(() => {
    const element = config.scrollElement()
    createResizeObserver(
      () => [element, config.rowList()],
      () => dispatch({type: 'content-grew'}),
    )
    if (element) {
      lastReaderTop = element.scrollTop
      makeEventListener(element, 'scroll', onScrolled, {passive: true})
      makeEventListener(element, 'scrollend', endReaderScroll, {passive: true})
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
    dispatch({type: 'content-grew'})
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
    const prependedMidGlide = state().type === 'travelling' && landing.firstKey !== firstKey
    setLanding({element, firstKey, lastKey})
    if (!sameThread || prependedMidGlide) dispatch({type: 'thread-replaced'})
    else dispatch({type: 'content-grew'})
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
    atEnd,
    nearStart: () => startKey() !== undefined,
    readerScroll: () => reader,
    landOnEnd: askForTheEnd,
    glideToEnd: askForTheEnd,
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
