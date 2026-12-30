import {wheelReachesEnd} from './wheel-reach.js'
import {createStore, reconcile} from 'solid-js/store'
import {SCROLL_END_THRESHOLD_PX} from './scroll-end.js'
import {createReaderInput} from './create-reader-input.js'
import {makeEventListener} from '@solid-primitives/event-listener'
import {createResizeObserver} from '@solid-primitives/resize-observer'
import {createReaderTravel, type ReaderScroll} from './reader-travel.js'
import {prefersReducedMotion, useEnvironmentContext} from '@conciv/ui-kit-system'
import {createSharedMutationObserver, getAncestorElements, raf} from '@zag-js/dom-query'
import {
  type Accessor,
  createComputed,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
  untrack,
} from 'solid-js'
import {
  restsAtTheEnd,
  type ScrollEffect,
  type ScrollEvent,
  type ScrollPlace,
  transitionScroll,
} from './follow-the-end-machine.js'
import {
  elementScroll,
  observeElementOffset,
  observeElementRect,
  type VirtualItem,
  Virtualizer,
  type VirtualizerOptions,
} from '@tanstack/solid-virtual'

const NEAR_START_VIEWPORTS = 3
const THREAD_END_THRESHOLD_PX = 80
const GLIDE_VIEWPORTS = 2
const GLIDE_WHOLE_WAY_VIEWPORTS = 12
const ROW_WITHOUT_A_TURN = 'thread-row-without-a-turn'

export type {ReaderScroll}

export type ThreadVirtualizerConfig = {
  scrollElement: Accessor<HTMLElement | undefined>
  rowList: Accessor<HTMLElement | undefined>
  turnKeys: Accessor<readonly string[]>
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
  const [scroll, setScroll] = createSignal<ScrollPlace>(restsAtTheEnd)
  const state = (): ScrollPlace => untrack(scroll)
  const environment = useEnvironmentContext()
  const travel = createReaderTravel()

  const distanceFromEnd = (element: HTMLElement): number =>
    element.scrollHeight - element.clientHeight - element.scrollTop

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
    if (!element?.isConnected || config.turnKeys().length === 0) return
    if (distanceFromEnd(element) > SCROLL_END_THRESHOLD_PX) element.scrollTop = element.scrollHeight
    travel.follows(element.scrollTop)
  }

  const jumpNearEnd = (): void => {
    const element = config.scrollElement()
    const target = instance.getOffsetForIndex(config.turnKeys().length - 1, 'end')
    if (!element?.isConnected || !target) return
    const end = element.scrollHeight - element.clientHeight
    if (distanceFromEnd(element) <= element.clientHeight * GLIDE_WHOLE_WAY_VIEWPORTS) return
    const nearEnd = Math.min(target[0], end) - element.clientHeight * GLIDE_VIEWPORTS
    if (element.scrollTop >= nearEnd) return
    writeScroll(nearEnd, 'auto')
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
  }

  const endWrite = {frame: undefined as VoidFunction | undefined}
  const writeTheEndOnce = (): void => {
    if (endWrite.frame) return
    endWrite.frame = raf(() => {
      endWrite.frame = undefined
      if (state().type !== 'following') return
      writeTheEnd()
    })
  }

  const sizeChange = {keepsTheReadersPlace: false}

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

  const readerOwnsIt = (): boolean => state().type.startsWith('holding') || readerInput.holding()

  const keepsTheReadersPlace = (correction: number, behavior: ScrollBehavior | undefined): boolean =>
    correction === 0 ? behavior === undefined : sizeChange.keepsTheReadersPlace

  const scrollToFn: VirtualizerOptions<HTMLElement, Element>['scrollToFn'] = (offset, options) => {
    const correction = options.adjustments ?? 0
    const keepsThePlace = keepsTheReadersPlace(correction, options.behavior)
    sizeChange.keepsTheReadersPlace = false
    if (readerOwnsIt() && !keepsThePlace) return
    if (state().type === 'following') {
      writeTheEnd()
      return
    }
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

  const resolveOptions = (): VirtualizerOptions<HTMLElement, Element> => {
    const turnKeys = config.turnKeys()
    return {
      count: turnKeys.length,
      getScrollElement: () => {
        const element = config.scrollElement()
        return element?.isConnected ? element : null
      },
      estimateSize: (index) => untrack(() => Math.round(config.estimateSizeAt(index))),
      getItemKey: (index) => turnKeys[index] ?? ROW_WITHOUT_A_TURN,
      scrollMargin: config.scrollMargin(),
      overscan: config.overscan(),
      anchorTo: 'end',
      followOnAppend: true,
      scrollEndThreshold: THREAD_END_THRESHOLD_PX,
      observeElementRect,
      observeElementOffset,
      scrollToFn,
      onChange: () => {
        update()
        reachStart()
      },
      useAnimationFrameWithResizeObserver: true,
    }
  }

  const instance = new Virtualizer(resolveOptions())
  const isLastTurn = (index: number): boolean => untrack(() => index === config.turnKeys().length - 1)
  const changedAboveTheReader = (item: VirtualItem): boolean => {
    const offset = instance.scrollOffset ?? 0
    if (item.end <= offset) return true
    if (item.start >= offset) return false
    return !instance.itemSizeCache.has(item.key) || !isLastTurn(item.index)
  }
  instance.shouldAdjustScrollPositionOnItemSizeChange = (item) => {
    sizeChange.keepsTheReadersPlace = changedAboveTheReader(item)
    return sizeChange.keepsTheReadersPlace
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

  const atEnd = createMemo(() => scroll().type === 'travelling' || endGap() <= THREAD_END_THRESHOLD_PX)

  const reachStart = (): void => {
    const start = untrack(() => (liveNearStart() ? config.turnKeys()[0] : undefined))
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
    const nextCount = config.turnKeys().length
    instance.setOptions(resolveOptions())
    update()
    if (nextCount > previousCount) dispatch({type: 'content-grew'})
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

  const firstTurnKey = createMemo(() => config.turnKeys()[0])
  const lastTurnKey = createMemo(() => config.turnKeys().at(-1))

  const isSameThread = (element: HTMLElement, firstKey: string | undefined, lastKey: string | undefined): boolean => {
    if (landing.element !== element) return false
    if (firstKey !== undefined && landing.firstKey === firstKey) return true
    return lastKey !== undefined && landing.lastKey === lastKey
  }

  createEffect(() => {
    const element = config.scrollElement()
    const total = config.turnKeys().length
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

  const heldRow = (element: HTMLElement): {key: string; offsetInRow: number} | undefined => {
    const held = instance.getVirtualItemForOffset(element.scrollTop)
    if (!held) return undefined
    return {key: String(held.key), offsetInRow: element.scrollTop - held.start}
  }

  return {
    items,
    totalSize,
    measured,
    atEnd,
    nearStart: () => startKey() !== undefined,
    readerScroll: travel.report,
    landOnEnd: askForTheEnd,
    glideToEnd: askForTheEnd,
    measureRow: (element) => {
      instance.measureElement(element)
      recordEstimateThatMatched(element)
    },
    remeasure: () => {
      const element = config.scrollElement()
      const anchor = element?.isConnected === true ? heldRow(element) : undefined
      instance.measureElement(null)
      instance.measure()
      for (const row of instance.elementsCache.values()) {
        const index = instance.indexFromElement(row)
        if (index < 0) continue
        instance.resizeItem(index, instance.options.measureElement(row, undefined, instance))
        recordEstimateThatMatched(row)
      }
      if (!anchor) return
      const landed = instance.getVirtualItems().find((item) => String(item.key) === anchor.key)
      if (landed) writeScroll(landed.start + anchor.offsetInRow, 'auto')
    },
  }
}
