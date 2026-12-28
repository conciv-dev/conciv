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
import {prefersReducedMotion, useEnvironmentContext} from '@conciv/ui-kit-system'
import {createSharedMutationObserver, getAncestorElements, raf} from '@zag-js/dom-query'
import {createReaderInput} from './create-reader-input.js'
import {createReaderTravel, type ReaderScroll} from './reader-travel.js'
import {SCROLL_END_THRESHOLD_PX} from './scroll-end.js'
import {
  restsAtTheEnd,
  transitionScroll,
  type ScrollEffect,
  type ScrollEvent,
  type ScrollPlace,
} from './follow-the-end-machine.js'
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

export type {ReaderScroll}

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
  reading: Accessor<string | undefined>
  readerScroll: Accessor<ReaderScroll>
  landOnEnd: () => void
  glideToEnd: () => void
  measureRow: (element: Element) => void
  remeasure: () => void
}

export function createThreadVirtualizer(config: ThreadVirtualizerConfig): ThreadVirtualizer {
  const [scroll, setScroll] = createSignal<ScrollPlace>(restsAtTheEnd)
  const state = (): ScrollPlace => untrack(scroll)
  const environment = useEnvironmentContext()
  const travel = createReaderTravel()

  const distanceFromEnd = (element: HTMLElement): number =>
    element.scrollHeight - element.clientHeight - element.scrollTop

  const takeOver = (element: HTMLElement): void => {
    travel.follows(element.scrollTop)
  }

  const writeScroll = (offset: number, behavior: ScrollBehavior | undefined): void => {
    elementScroll(offset, {adjustments: undefined, behavior}, instance)
    const element = instance.scrollElement
    if (element) travel.follows(element.scrollTop)
  }

  const endReaderScroll = (): void => {
    travel.settled()
    if (state().type === 'travelling') dispatch({type: 'command-settled'})
  }

  const writeTheEnd = (): void => {
    const element = config.scrollElement()
    if (!element?.isConnected || config.count() === 0) return
    if (distanceFromEnd(element) > SCROLL_END_THRESHOLD_PX) element.scrollTop = element.scrollHeight
    takeOver(element)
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
    takeOver(element)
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
    takeOver(element)
  }

  const endWrite = {frame: undefined as VoidFunction | undefined}
  const writeTheEndOnce = (): void => {
    if (endWrite.frame) return
    endWrite.frame = raf(() => {
      endWrite.frame = undefined
      writeTheEnd()
    })
  }

  const apply = (effect: ScrollEffect): void => {
    if (effect.type === 'write-the-end') writeTheEndOnce()
    if (effect.type === 'glide-to-the-end') glide()
    if (effect.type === 'write-offset') writeOffset(effect.offset)
    if (effect.type === 'cancel-the-command') instance.cancelScroll()
  }

  const dispatch = (event: ScrollEvent): void => {
    const step = transitionScroll(state(), event)
    setScroll(step.state)
    for (const effect of step.effects) apply(effect)
    syncAtEnd()
  }

  const readerInput = createReaderInput(config.scrollElement, {
    onInput: (event) => {
      const element = config.scrollElement()
      const offset = element?.scrollTop ?? 0
      if (element?.isConnected === true && event instanceof KeyboardEvent) {
        dispatch({
          type: 'key-pressed',
          key: event.key,
          shift: event.shiftKey,
          offset,
          distanceFromEnd: distanceFromEnd(element),
        })
        return
      }
      dispatch({type: 'reader-took-it', offset})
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
    const correction = options.adjustments ?? 0
    writeScroll(offset + correction, options.behavior)
  }

  const onScrolled = (): void => {
    const element = config.scrollElement()
    if (!element) return
    travel.moved(element.scrollTop, state().type.startsWith('holding'))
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
    const holds = (nodes: NodeList) => Array.from(nodes).some((node) => node === element || node.contains(element))
    if (records.some((record) => holds(record.removedNodes))) dispatch({type: 'viewport-detached'})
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
  const [reading, setReading] = createSignal<string | undefined>(undefined)

  const liveNearStart = (): boolean => {
    const element = config.scrollElement()
    return element?.isConnected === true && element.scrollTop <= element.clientHeight * NEAR_START_VIEWPORTS
  }

  const syncAtEnd = (): void => {
    const element = config.scrollElement()
    setEndGap(element ? distanceFromEnd(element) : 0)
  }

  const atEnd = createMemo(() => scroll().type === 'travelling' || endGap() <= SCROLL_END_THRESHOLD_PX)

  const reachStart = (): void => {
    const start = untrack(() => (liveNearStart() ? config.keyAt(0) : undefined))
    if (start === startKey()) return
    setStartKey(start)
    if (start !== undefined) untrack(config.onNearStart)
  }

  const noteReading = (): string | undefined => {
    const row = instance.getVirtualItemForOffset(instance.scrollOffset ?? 0)
    return row === undefined ? undefined : String(row.key)
  }

  const sync = () => {
    const virtualItems = instance.getVirtualItems()
    setItems(reconcile(virtualItems, {key: 'key'}))
    setReading(noteReading())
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
    if (nextCount <= previousCount) return nextCount
    update()
    dispatch({type: 'content-grew'})
    return nextCount
  }, 0)

  createEffect(() => {
    const element = config.scrollElement()
    createResizeObserver(
      () => [element, config.rowList()],
      () => dispatch({type: 'content-grew'}),
    )
    if (element) {
      travel.follows(element.scrollTop)
      makeEventListener(element, 'scroll', onScrolled, {passive: true})
      makeEventListener(element, 'scrollend', endReaderScroll, {passive: true})
    }
    update()
  })

  const ancestorChanges = createSharedMutationObserver({childList: true})

  createEffect(() => {
    const element = config.scrollElement()
    if (!element) return
    const root = environment().getRootNode()
    const watching = getAncestorElements(element)
      .filter((ancestor) => ancestor === root || root.contains(ancestor))
      .map((ancestor) => ancestorChanges.observe(ancestor, (records) => onAncestryMutated([...records], element)))
    onCleanup(() => {
      for (const stop of watching) stop()
    })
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
    if (!sameThread || prependedMidGlide) dispatch({type: 'content-replaced'})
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
    reading,
    readerScroll: travel.report,
    landOnEnd: askForTheEnd,
    glideToEnd: askForTheEnd,
    measureRow: (element) =>
      queueMicrotask(() => {
        if (!element.isConnected) return
        instance.measureElement(element)
        recordEstimateThatMatched(element)
      }),
    remeasure: () => {
      const element = config.scrollElement()
      const held = element?.isConnected === true ? instance.getVirtualItemForOffset(element.scrollTop) : undefined
      const anchor = held === undefined ? undefined : String(held.key)
      const offsetInAnchor = held === undefined ? 0 : element!.scrollTop - held.start
      instance.measureElement(null)
      instance.measure()
      for (const row of instance.elementsCache.values()) {
        const index = instance.indexFromElement(row)
        if (index < 0) continue
        instance.resizeItem(index, instance.options.measureElement(row, undefined, instance))
        recordEstimateThatMatched(row)
      }
      if (anchor === undefined || element?.isConnected !== true) return
      const landed = instance.getVirtualItems().find((item) => String(item.key) === anchor)
      if (landed) writeScroll(landed.start + offsetInAnchor, 'auto')
    },
  }
}
