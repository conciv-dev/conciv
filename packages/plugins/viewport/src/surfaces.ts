/* oxlint-disable conciv/no-comments -- the one comment this package carries, on the lines it is about */
import {asProbeQuery, sizeish} from './rewrite.js'
import type {FrameHandle} from './frame.js'

type Place = {host: object; key: string}

type LiveList = {recheck: () => void}

export function patchSurfaces(frame: FrameHandle) {
  const root = document.documentElement
  const scroller = document.body
  const clientWidth = accessor(Element.prototype, 'clientWidth')
  const clientHeight = accessor(Element.prototype, 'clientHeight')
  const scrollTop = accessor(Element.prototype, 'scrollTop')
  const scrollLeft = accessor(Element.prototype, 'scrollLeft')
  const scrollHeight = accessor(Element.prototype, 'scrollHeight')
  const scrollWidth = accessor(Element.prototype, 'scrollWidth')
  const askReal = window.matchMedia.bind(window)
  const lists = new Set<LiveList>()
  const scrollPage = (options: ScrollToOptions) => scroller.scrollTo(options)
  const undoes = [
    patch(place(window, 'innerWidth'), {get: () => frame.size().width}),
    patch(place(window, 'innerHeight'), {get: () => frame.size().height}),
    patch(place(window, 'outerWidth'), {get: () => frame.size().width}),
    patch(place(window, 'outerHeight'), {get: () => frame.size().height}),
    patch(place(screen, 'width'), {get: () => frame.size().width}),
    patch(place(screen, 'height'), {get: () => frame.size().height}),
    patch(place(screen, 'availWidth'), {get: () => frame.size().width}),
    patch(place(screen, 'availHeight'), {get: () => frame.size().height}),
    patch(place(window, 'scrollX'), {get: () => scrollLeft.read(scroller)}),
    patch(place(window, 'pageXOffset'), {get: () => scrollLeft.read(scroller)}),
    patch(place(window, 'scrollY'), {get: () => scrollTop.read(scroller)}),
    patch(place(window, 'pageYOffset'), {get: () => scrollTop.read(scroller)}),
    patch(place(window, 'scrollTo'), {
      value: (x?: number | ScrollToOptions, y?: number) => scrollPage(asOptions(x, y)),
    }),
    patch(place(window, 'scroll'), {value: (x?: number | ScrollToOptions, y?: number) => scrollPage(asOptions(x, y))}),
    patch(place(window, 'scrollBy'), {
      value: (x?: number | ScrollToOptions, y?: number) => scroller.scrollBy(asOptions(x, y)),
    }),
    patch(place(window, 'matchMedia'), {
      value: (query: string) => {
        const asked = asProbeQuery(query)
        if (!sizeish(asked)) return askReal(query)
        const live = liveList({media: query, matches: () => frame.probe(asked)})
        lists.add(live)
        return live.target
      },
    }),
    patch(place(root, 'clientWidth'), {
      get(this: Element) {
        return this === root ? frame.size().width : clientWidth.read(this)
      },
    }),
    patch(place(root, 'clientHeight'), {
      get(this: Element) {
        return this === root ? frame.size().height : clientHeight.read(this)
      },
    }),
    patch(place(root, 'scrollTop'), {
      get(this: Element) {
        if (this === root) return scrollTop.read(scroller)
        return this === scroller ? 0 : scrollTop.read(this)
      },
      set(this: Element, value: number) {
        if (this === root) scrollTop.write(scroller, value)
        else if (this !== scroller) scrollTop.write(this, value)
      },
    }),
    patch(place(root, 'scrollLeft'), {
      get(this: Element) {
        if (this === root) return scrollLeft.read(scroller)
        return this === scroller ? 0 : scrollLeft.read(this)
      },
      set(this: Element, value: number) {
        if (this === root) scrollLeft.write(scroller, value)
        else if (this !== scroller) scrollLeft.write(this, value)
      },
    }),
    patch(place(root, 'scrollHeight'), {
      get(this: Element) {
        return this === root ? scrollHeight.read(scroller) : scrollHeight.read(this)
      },
    }),
    patch(place(root, 'scrollWidth'), {
      get(this: Element) {
        return this === root ? scrollWidth.read(scroller) : scrollWidth.read(this)
      },
    }),
    // Deliberately not emulated. A positioning library reads visualViewport as its root boundary, and a
    // clipping rect always intersects that boundary, so faking it clips the widget's own menus to the device
    // instead of the window. Off is right for both sides: an element in the page is clipped by the frame as a
    // scrollable ancestor anyway, and an element in the top layer is clipped by the real window. The cost is
    // that an app reading visualViewport sees the real window; on a desktop browser nothing does, since there
    // is no on-screen keyboard and no pinch zoom.
  ]
  const undo = () => {
    for (const step of undoes.toReversed()) step()
    lists.clear()
  }
  return Object.assign(undo, {
    recheck: () => {
      for (const live of lists) live.recheck()
    },
  })
}

function liveList(query: {media: string; matches: () => boolean}) {
  const target = new EventTarget()
  Object.setPrototypeOf(target, MediaQueryList.prototype)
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
      target.dispatchEvent(new MediaQueryListEvent('change', {media: query.media, matches: next}))
    },
  }
}

function asOptions(x?: number | ScrollToOptions, y?: number): ScrollToOptions {
  return typeof x === 'object' ? x : {left: x, top: y}
}

function accessor(prototype: object, key: string) {
  const descriptor = Object.getOwnPropertyDescriptor(prototype, key)
  const read = descriptor?.get
  const write = descriptor?.set
  return {
    read: (element: Element) => (read === undefined ? 0 : Number(read.call(element))),
    write: (element: Element, value: number) => {
      write?.call(element, value)
    },
  }
}

function place(host: object, key: string): Place {
  for (let node: object | null = host; node !== null; node = Object.getPrototypeOf(node))
    if (Object.getOwnPropertyDescriptor(node, key) !== undefined) return {host: node, key}
  return {host, key}
}

function patch(target: Place, descriptor: PropertyDescriptor) {
  const original = Object.getOwnPropertyDescriptor(target.host, target.key)
  Object.defineProperty(target.host, target.key, {
    configurable: true,
    enumerable: original?.enumerable ?? true,
    ...descriptor,
  })
  return () => {
    if (original !== undefined) Object.defineProperty(target.host, target.key, original)
  }
}
