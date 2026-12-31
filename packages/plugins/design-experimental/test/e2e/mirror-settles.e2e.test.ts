import {describe, expect, it} from 'vitest'
import {printStructure} from '../../src/page/print.js'
import {createMirrorSlot, openMirror, releaseMirror} from '../../src/page/mirror.js'

describe('a mirror is read once its own layout has settled', () => {
  const MOTION_MS = 800

  const WIDE = 1200

  const NARROW = 120

  const HOLDS = 300

  const SHIFTS_AT = 1000

  const WIDE_FRAME = 1400

  const NARROW_FRAME = 800

  const HEIGHT = 900

  const ROWS: readonly number[] = [0, 1, 2]

  const WHAT_A_RESTARTED_ANIMATION_COSTS =
    'the mirror restarts every animation the page has already finished, so a width read on the frame the mirror loaded is read while that animation is still moving'

  const WHAT_A_RESIZE_STARTS =
    'resizing a held mirror across a breakpoint starts the transitions that breakpoint declares, so a width read straight after that resize is read while the mirror is still moving'

  const NOTHING_IS_MOVING = 'the mirror came to rest before the reading, so no width was read while it was still moving'

  const ended = (root: HTMLElement): Promise<unknown> =>
    Promise.all(root.ownerDocument.getAnimations().map((animation) => animation.finished.catch(() => undefined)))

  it('reads a frame it has just loaded and a frame it has just resized only once each has come to rest', async () => {
    const style = document.createElement('style')
    style.textContent = `
      @keyframes mirror-settles-grow {from {width: ${NARROW}px;} to {width: ${WIDE}px;}}
      .mirror-settles {display: flex; flex-wrap: wrap;}
      .mirror-settles > * {height: 40px; flex-shrink: 0;}
      .mirror-settles .grows {animation: mirror-settles-grow ${MOTION_MS}ms linear forwards;}
      .mirror-settles .holds {width: ${HOLDS}px;}
      .mirror-settles .shifts {width: ${NARROW}px; transition: width ${MOTION_MS}ms linear;}
      @media (min-width: ${SHIFTS_AT}px) {.mirror-settles .shifts {width: ${WIDE}px;}}
    `
    document.head.append(style)
    const wrap = document.createElement('div')
    wrap.className = 'mirror-settles'
    const grows = document.createElement('div')
    grows.className = 'grows'
    const shifts = document.createElement('div')
    shifts.className = 'shifts'
    wrap.append(grows, shifts)
    for (const at of ROWS) {
      const holds = document.createElement('div')
      holds.className = 'holds'
      holds.textContent = String(at)
      wrap.append(holds)
    }
    document.body.append(wrap)
    await ended(wrap)

    const controller = new AbortController()
    const slot = createMirrorSlot()
    try {
      const loaded = await openMirror({
        slot,
        route: '/mirror-settles',
        width: WIDE_FRAME,
        height: HEIGHT,
        signal: controller.signal,
      })
      if ('reason' in loaded) throw new Error(loaded.reason)
      const onLoad = printStructure(loaded.root)
      await ended(loaded.root)
      expect(onLoad, WHAT_A_RESTARTED_ANIMATION_COSTS).toBe(printStructure(loaded.root))
      expect(loaded.limits.unsettled, NOTHING_IS_MOVING).toBeNull()

      const resized = await openMirror({
        slot,
        route: '/mirror-settles',
        width: NARROW_FRAME,
        height: HEIGHT,
        signal: controller.signal,
      })
      if ('reason' in resized) throw new Error(resized.reason)
      const onResize = printStructure(resized.root)
      await ended(resized.root)
      expect(onResize, WHAT_A_RESIZE_STARTS).toBe(printStructure(resized.root))
      expect(resized.limits.unsettled, NOTHING_IS_MOVING).toBeNull()
    } finally {
      releaseMirror(slot)
      wrap.remove()
      style.remove()
    }
  })
})

describe('a mirror is taken of the page without running anything the page defines', () => {
  const TAG = 'conciv-mirror-probe'

  const WIDE_FRAME = 1400

  const HEIGHT = 900

  const NOTHING_BUILT = 0

  const WHAT_A_CLONE_WOULD_RUN =
    'cloning a document into one that has a browsing context upgrades every custom element in it, running a constructor written for another call, so a page of web components would run each of them again on every reading of it'

  it('leaves a custom element standing in the page unconstructed, and still mirrors the page around it', async () => {
    const built: string[] = []
    if (customElements.get(TAG) === undefined)
      customElements.define(
        TAG,
        class extends HTMLElement {
          constructor() {
            super()
            built.push(TAG)
          }
        },
      )
    const standing = document.createElement(TAG)
    document.body.append(standing)
    built.length = NOTHING_BUILT

    const controller = new AbortController()
    const slot = createMirrorSlot()
    try {
      const loaded = await openMirror({
        slot,
        route: '/mirror-without-upgrades',
        width: WIDE_FRAME,
        height: HEIGHT,
        signal: controller.signal,
      })
      if ('reason' in loaded) throw new Error(loaded.reason)

      expect(built, WHAT_A_CLONE_WOULD_RUN).toEqual([])
      expect(
        loaded.root.querySelector(TAG),
        'and the element it never ran is still part of the page it mirrored',
      ).not.toBeNull()
    } finally {
      releaseMirror(slot)
      standing.remove()
    }
  })
})
