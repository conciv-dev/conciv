/* oxlint-disable conciv/no-comments -- the one comment this package carries, on the lines it is about */
import {asProbeQuery, sizeish} from './rewrite.js'
import {WIDGET, type FrameHandle} from './frame.js'
import type {Ledger, Mutation} from './ledger.js'

type Place = {host: object; key: string}

type LiveList = {recheck: () => void}

type LiveObserver = {rebuild: () => void}

const NO_SHIFT = {x: 0, y: 0}

const POINT_METHODS = ['elementFromPoint', 'elementsFromPoint', 'caretPositionFromPoint', 'caretRangeFromPoint']

export function patchSurfaces(frame: FrameHandle, ledger: Ledger) {
  const root = document.documentElement
  const live = {on: true, locked: bodyLocked()}
  const scroller = () => document.body
  const overflows = () => (live.locked ? root : document.body)
  const zeroed = (element: Element) => element === document.body && live.locked === false
  const elementRect = Element.prototype.getBoundingClientRect
  const elementRects = Element.prototype.getClientRects
  const rangeRect = Range.prototype.getBoundingClientRect
  const rangeRects = Range.prototype.getClientRects
  const NativeObserver = window.IntersectionObserver
  const observers = new Set<LiveObserver>()
  const clientWidth = accessor(Element.prototype, 'clientWidth')
  const clientHeight = accessor(Element.prototype, 'clientHeight')
  const scrollTop = accessor(Element.prototype, 'scrollTop')
  const scrollLeft = accessor(Element.prototype, 'scrollLeft')
  const scrollHeight = accessor(Element.prototype, 'scrollHeight')
  const scrollWidth = accessor(Element.prototype, 'scrollWidth')
  const mouseX = accessor(MouseEvent.prototype, 'clientX')
  const mouseY = accessor(MouseEvent.prototype, 'clientY')
  const mousePageX = accessor(MouseEvent.prototype, 'pageX')
  const mousePageY = accessor(MouseEvent.prototype, 'pageY')
  const gesture = {held: new Set<number>()}
  const widgetGesture = (event: MouseEvent) =>
    event instanceof PointerEvent ? gesture.held.has(event.pointerId) : gesture.held.size > 0
  const ofTheWidget = (event: MouseEvent) => insideWidget(event.target) || widgetGesture(event)
  const pointerOrigin = (event: MouseEvent) => (ofTheWidget(event) ? NO_SHIFT : frame.origin())
  const claim = (event: Event) => {
    if (!(event instanceof PointerEvent)) return
    if (insideWidget(event.target)) gesture.held.add(event.pointerId)
    else gesture.held.delete(event.pointerId)
  }
  const release = (event: Event) => {
    if (!(event instanceof PointerEvent)) return
    const released = event.pointerId
    queueMicrotask(() => gesture.held.delete(released))
  }
  const scrollPage = (options: ScrollToOptions) => scroller().scrollTo(options)
  const shiftRect = (rect: DOMRect, origin: {x: number; y: number}) =>
    new DOMRect(rect.x - origin.x, rect.y - origin.y, rect.width, rect.height)
  const shiftRects = (rects: DOMRectList, origin: {x: number; y: number}) => {
    const shifted = Array.from(rects, (rect) => shiftRect(rect, origin))
    return Object.assign(shifted, {item: (index: number) => shifted[index] ?? null})
  }
  const measuredOrigin = (node: Node) => (insideWidget(node) ? NO_SHIFT : frame.origin())
  const rootFor = (options?: IntersectionObserverInit) => {
    if (!live.on) return options?.root ?? null
    return options?.root === undefined || options.root === null || options.root === document ? root : options.root
  }
  const liveObserver = (watch: {callback: IntersectionObserverCallback; options?: IntersectionObserverInit}) => {
    const state = {
      inner: new NativeObserver(watch.callback, {...watch.options, root: rootFor(watch.options)}),
      targets: new Set<Element>(),
    }
    const facade = {
      observe: (target: Element) => {
        state.targets.add(target)
        state.inner.observe(target)
      },
      unobserve: (target: Element) => {
        state.targets.delete(target)
        state.inner.unobserve(target)
      },
      disconnect: () => {
        state.targets.clear()
        state.inner.disconnect()
      },
      takeRecords: () => state.inner.takeRecords(),
    }
    Object.setPrototypeOf(facade, NativeObserver.prototype)
    Object.defineProperties(facade, {
      root: {configurable: true, get: () => state.inner.root},
      rootMargin: {configurable: true, get: () => state.inner.rootMargin},
      thresholds: {configurable: true, get: () => state.inner.thresholds},
    })
    observers.add({
      rebuild: () => {
        state.inner.disconnect()
        state.inner = new NativeObserver(watch.callback, {...watch.options, root: rootFor(watch.options)})
        for (const target of state.targets) state.inner.observe(target)
      },
    })
    return facade
  }
  function FrameObserver(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    return liveObserver({callback, options})
  }
  const observerFixes = () => {
    if (typeof NativeObserver !== 'function') return []
    FrameObserver.prototype = NativeObserver.prototype
    return [patch(place(window, 'IntersectionObserver'), {value: FrameObserver})]
  }
  const touchFixes = () => {
    const Touched = window.Touch
    if (typeof Touched !== 'function') return []
    const prototype = Touched.prototype
    const readX = accessor(prototype, 'clientX')
    const readY = accessor(prototype, 'clientY')
    const touchOrigin = (touch: Touch) =>
      insideWidget(touch.target) || gesture.held.size > 0 ? NO_SHIFT : frame.origin()
    return [
      patch(place(prototype, 'clientX'), {
        get(this: Touch) {
          return readX.read(this) - touchOrigin(this).x
        },
      }),
      patch(place(prototype, 'clientY'), {
        get(this: Touch) {
          return readY.read(this) - touchOrigin(this).y
        },
      }),
      patch(place(prototype, 'pageX'), {
        get(this: Touch) {
          return readX.read(this) - touchOrigin(this).x + scrollLeft.read(scroller())
        },
      }),
      patch(place(prototype, 'pageY'), {
        get(this: Touch) {
          return readY.read(this) - touchOrigin(this).y + scrollTop.read(scroller())
        },
      }),
    ]
  }
  const pointMethod = (key: string) => {
    const spot = place(Document.prototype, key)
    const native = Object.getOwnPropertyDescriptor(spot.host, key)?.value
    if (typeof native !== 'function') return undefined
    return patch(spot, {
      value: function (this: Document, x: number, y: number) {
        const origin = frame.origin()
        return native.call(this, x + origin.x, y + origin.y)
      },
    })
  }
  const mutations: Mutation[] = [
    patch(place(window, 'innerWidth'), {get: () => frame.size().width}),
    patch(place(window, 'innerHeight'), {get: () => frame.size().height}),
    patch(place(window, 'outerWidth'), {get: () => frame.size().width}),
    patch(place(window, 'outerHeight'), {get: () => frame.size().height}),
    patch(place(screen, 'width'), {get: () => frame.size().width}),
    patch(place(screen, 'height'), {get: () => frame.size().height}),
    patch(place(screen, 'availWidth'), {get: () => frame.size().width}),
    patch(place(screen, 'availHeight'), {get: () => frame.size().height}),
    patch(place(window, 'scrollX'), {get: () => scrollLeft.read(scroller())}),
    patch(place(window, 'pageXOffset'), {get: () => scrollLeft.read(scroller())}),
    patch(place(window, 'scrollY'), {get: () => scrollTop.read(scroller())}),
    patch(place(window, 'pageYOffset'), {get: () => scrollTop.read(scroller())}),
    patch(place(window, 'scrollTo'), {
      value: (x?: number | ScrollToOptions, y?: number) => scrollPage(asOptions(x, y)),
    }),
    patch(place(window, 'scroll'), {value: (x?: number | ScrollToOptions, y?: number) => scrollPage(asOptions(x, y))}),
    patch(place(window, 'scrollBy'), {
      value: (x?: number | ScrollToOptions, y?: number) => scroller().scrollBy(asOptions(x, y)),
    }),
    patch(place(root, 'clientWidth'), {
      get(this: Element) {
        return this === root ? frame.content().width : clientWidth.read(this)
      },
    }),
    patch(place(root, 'clientHeight'), {
      get(this: Element) {
        return this === root ? frame.content().height : clientHeight.read(this)
      },
    }),
    patch(place(root, 'scrollTop'), {
      get(this: Element) {
        if (this === root) return scrollTop.read(scroller())
        return zeroed(this) ? 0 : scrollTop.read(this)
      },
      set(this: Element, value: number) {
        if (this === root) scrollTop.write(scroller(), value)
        else if (!zeroed(this)) scrollTop.write(this, value)
      },
    }),
    patch(place(root, 'scrollLeft'), {
      get(this: Element) {
        if (this === root) return scrollLeft.read(scroller())
        return zeroed(this) ? 0 : scrollLeft.read(this)
      },
      set(this: Element, value: number) {
        if (this === root) scrollLeft.write(scroller(), value)
        else if (!zeroed(this)) scrollLeft.write(this, value)
      },
    }),
    patch(place(root, 'scrollHeight'), {
      get(this: Element) {
        return this === root ? scrollHeight.read(overflows()) : scrollHeight.read(this)
      },
    }),
    patch(place(root, 'scrollWidth'), {
      get(this: Element) {
        return this === root ? scrollWidth.read(overflows()) : scrollWidth.read(this)
      },
    }),
    patch(place(Element.prototype, 'getBoundingClientRect'), {
      value: function (this: Element) {
        return shiftRect(elementRect.call(this), measuredOrigin(this))
      },
    }),
    patch(place(Element.prototype, 'getClientRects'), {
      value: function (this: Element) {
        return shiftRects(elementRects.call(this), measuredOrigin(this))
      },
    }),
    patch(place(Range.prototype, 'getBoundingClientRect'), {
      value: function (this: Range) {
        return shiftRect(rangeRect.call(this), measuredOrigin(this.commonAncestorContainer))
      },
    }),
    patch(place(Range.prototype, 'getClientRects'), {
      value: function (this: Range) {
        return shiftRects(rangeRects.call(this), measuredOrigin(this.commonAncestorContainer))
      },
    }),
    patch(place(MouseEvent.prototype, 'clientX'), {
      get(this: MouseEvent) {
        return mouseX.read(this) - pointerOrigin(this).x
      },
    }),
    patch(place(MouseEvent.prototype, 'clientY'), {
      get(this: MouseEvent) {
        return mouseY.read(this) - pointerOrigin(this).y
      },
    }),
    patch(place(MouseEvent.prototype, 'x'), {
      get(this: MouseEvent) {
        return mouseX.read(this) - pointerOrigin(this).x
      },
    }),
    patch(place(MouseEvent.prototype, 'y'), {
      get(this: MouseEvent) {
        return mouseY.read(this) - pointerOrigin(this).y
      },
    }),
    patch(place(MouseEvent.prototype, 'pageX'), {
      get(this: MouseEvent) {
        if (ofTheWidget(this)) return mousePageX.read(this)
        return mouseX.read(this) - frame.origin().x + scrollLeft.read(scroller())
      },
    }),
    patch(place(MouseEvent.prototype, 'pageY'), {
      get(this: MouseEvent) {
        if (ofTheWidget(this)) return mousePageY.read(this)
        return mouseY.read(this) - frame.origin().y + scrollTop.read(scroller())
      },
    }),
    ...touchFixes(),
    ...observerFixes(),
    ...POINT_METHODS.map(pointMethod).filter((step) => step !== undefined),
    // Deliberately not emulated. A positioning library reads visualViewport as its root boundary, and a
    // clipping rect always intersects that boundary, so faking it would clip the widget's own menus to the
    // device instead of the window, which is the one thing that must not happen. Measured against
    // @floating-ui/dom 1.8: a floating element in the top layer is bounded by the real window, and so is one
    // in the page, because the library's clipping walk stops at <body> and drops it by name, so the frame's
    // own clipping never reaches the boundary. An app popper near the frame's edge therefore runs into the
    // surround instead of flipping inside the device: a fidelity gap, named here and asserted in
    // test/e2e/geometry.e2e.test.ts, and cheaper than the widget's menus landing in the wrong place. An app
    // reading visualViewport also sees the real window; on a desktop browser nothing does, since there is no
    // on-screen keyboard and no pinch zoom.
  ]
  const rebuild = () => {
    for (const observer of observers) observer.rebuild()
  }
  for (const mutation of mutations) ledger.apply(mutation)
  const watcher = new MutationObserver(() => {
    const locked = bodyLocked()
    if (locked === live.locked) return
    live.locked = locked
    frame.lock(locked)
    rebuild()
  })
  frame.lock(live.locked)
  for (const [type, listener] of [
    ['pointerdown', claim],
    ['pointerup', release],
    ['pointercancel', release],
  ] as const)
    ledger.apply({kind: 'listener', target: window, type, listener, capture: true})
  ledger.apply({
    kind: 'watch',
    observer: watcher,
    target: document.body,
    options: {attributeFilter: ['class', 'style'], attributes: true},
  })
  return {rebuild}
}

export function patchMedia(frame: FrameHandle, ledger: Ledger) {
  const askReal = window.matchMedia.bind(window)
  const lists = new Set<LiveList>()
  ledger.apply(
    patch(place(window, 'matchMedia'), {
      value: (query: string) => {
        const asked = asProbeQuery(query)
        if (!sizeish(asked)) return askReal(query)
        const list = liveList({media: query, matches: () => frame.probe(asked)})
        lists.add(list)
        return list.target
      },
    }),
  )
  return {
    recheck: () => {
      for (const list of lists) list.recheck()
    },
  }
}

function insideWidget(target: EventTarget | Node | null): boolean {
  let node: Node | null = target instanceof Node ? target : null
  while (node !== null) {
    if (node instanceof Element && node.closest(WIDGET) !== null) return true
    const root = node.getRootNode()
    node = root instanceof ShadowRoot ? root.host : null
  }
  return false
}

function bodyLocked(): boolean {
  return getComputedStyle(document.body).position === 'fixed'
}

function liveList(query: {media: string; matches: () => boolean}) {
  const target = new EventTarget()
  const Listed = window.MediaQueryList
  if (typeof Listed === 'function') Object.setPrototypeOf(target, Listed.prototype)
  const state: {current: boolean; handler: ((event: Event) => void) | null} = {
    current: query.matches(),
    handler: null,
  }
  Object.defineProperties(target, {
    media: {configurable: true, get: () => query.media},
    matches: {configurable: true, get: () => query.matches()},
    onchange: {
      configurable: true,
      get: () => state.handler,
      set: (next: ((event: Event) => void) | null) => {
        if (state.handler !== null) target.removeEventListener('change', state.handler)
        state.handler = next
        if (state.handler !== null) target.addEventListener('change', state.handler)
      },
    },
    addListener: {
      configurable: true,
      writable: true,
      value: (listener: (event: Event) => void) => target.addEventListener('change', listener),
    },
    removeListener: {
      configurable: true,
      writable: true,
      value: (listener: (event: Event) => void) => target.removeEventListener('change', listener),
    },
  })
  return {
    target,
    recheck: () => {
      const next = query.matches()
      if (next === state.current) return
      state.current = next
      target.dispatchEvent(changed({media: query.media, matches: next}))
    },
  }
}

function changed(answer: {media: string; matches: boolean}): Event {
  const Changed = window.MediaQueryListEvent
  return typeof Changed === 'function' ? new Changed('change', answer) : new Event('change')
}

function asOptions(x?: number | ScrollToOptions, y?: number): ScrollToOptions {
  return typeof x === 'object' ? x : {left: x, top: y}
}

function accessor(prototype: object, key: string) {
  const descriptor = Object.getOwnPropertyDescriptor(prototype, key)
  const read = descriptor?.get
  const write = descriptor?.set
  return {
    read: (target: object) => (read === undefined ? 0 : Number(read.call(target))),
    write: (target: object, value: number) => {
      write?.call(target, value)
    },
  }
}

function place(host: object, key: string): Place {
  for (let node: object | null = host; node !== null; node = Object.getPrototypeOf(node))
    if (Object.getOwnPropertyDescriptor(node, key) !== undefined) return {host: node, key}
  return {host, key}
}

function patch(spot: Place, next: PropertyDescriptor): Mutation {
  return {kind: 'descriptor', target: spot.host, key: spot.key, next}
}
