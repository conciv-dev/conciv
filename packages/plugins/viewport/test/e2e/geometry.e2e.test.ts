import {describe, expect, test} from 'vitest'
import {computePosition, flip, size} from '@floating-ui/dom'
import {openFrame} from '../../src/frame.js'
import {patchSurfaces} from '../../src/surfaces.js'

describe('a page emulated at a device size answers positionally for the frame', () => {
  const PHONE = {width: 390, height: 844}

  test('a click lands on what is under it by mouse and by touch, and a browser without Touch still gets every other patch', ({
    onTestFinished,
  }) => {
    const held = Object.getOwnPropertyDescriptor(window, 'Touch')
    const target = document.createElement('div')
    target.style.cssText = 'position: absolute; left: 50px; top: 50px; width: 100px; height: 100px;'
    document.body.append(target)
    const frame = openFrame(PHONE)
    const undo = patchSurfaces(frame)
    onTestFinished(() => {
      undo()
      frame.close()
      target.remove()
    })
    const seen = {pointer: {x: 0, y: 0}, touch: {x: 0, y: 0}}
    target.addEventListener('pointerdown', (event) => {
      seen.pointer = {x: event.clientX, y: event.clientY}
    })
    target.addEventListener('touchstart', (event) => {
      const touch = event.touches[0]
      if (touch) seen.touch = {x: touch.clientX, y: touch.clientY}
    })

    expect(document.elementFromPoint(100, 100)).toBe(target)

    target.dispatchEvent(new PointerEvent('pointerdown', {bubbles: true, clientX: 100, clientY: 100}))
    target.dispatchEvent(
      new TouchEvent('touchstart', {
        bubbles: true,
        touches: [new Touch({identifier: 1, target, clientX: 100, clientY: 100})],
      }),
    )

    expect(seen.pointer).toEqual({x: 100, y: 100})
    expect(seen.touch).toEqual({x: 100, y: 100})
    expect(document.elementFromPoint(seen.pointer.x, seen.pointer.y)).toBe(target)
    expect(document.elementFromPoint(seen.touch.x, seen.touch.y)).toBe(target)

    undo()
    frame.close()
    const real = window.innerWidth
    Object.defineProperty(window, 'Touch', {configurable: true, value: undefined})
    const withoutTouch = openFrame(PHONE)
    const undoWithoutTouch = patchSurfaces(withoutTouch)
    onTestFinished(() => {
      undoWithoutTouch()
      withoutTouch.close()
      Object.defineProperty(window, 'Touch', held ?? {configurable: true, value: undefined})
    })

    expect(window.innerWidth).toBe(390)
    expect(document.documentElement.clientWidth).toBe(390)
    expect(document.elementFromPoint(100, 100)).toBe(target)

    undoWithoutTouch()
    withoutTouch.close()
    Object.defineProperty(window, 'Touch', held ?? {configurable: true, value: undefined})

    expect(window.innerWidth).toBe(real)
    expect(document.elementFromPoint(100, 100)).toBe(target)
  })

  test('a root-less IntersectionObserver reports the frame as its root', async ({onTestFinished}) => {
    const box = document.createElement('div')
    box.style.cssText = 'width: 100px; height: 100px;'
    box.textContent = 'a box'
    document.body.append(box)
    const frame = openFrame(PHONE)
    const undo = patchSurfaces(frame)
    const seen: IntersectionObserver[] = []
    onTestFinished(() => {
      for (const observer of seen) observer.disconnect()
      undo()
      frame.close()
      box.remove()
    })

    const entry = await new Promise<IntersectionObserverEntry>((resolve) => {
      const observer = new IntersectionObserver((entries) => {
        const first = entries[0]
        if (first) resolve(first)
      })
      seen.push(observer)
      observer.observe(box)
    })

    expect(entry.rootBounds?.width).toBe(390)
    expect(entry.rootBounds?.height).toBe(844)
    expect(entry.isIntersecting).toBe(true)
  })

  test('a popper is bounded by the real window, in the top layer and in the page alike', async ({onTestFinished}) => {
    const real = window.visualViewport?.width ?? window.innerWidth
    const reference = document.createElement('div')
    reference.style.cssText = 'position: absolute; left: 340px; top: 100px; width: 40px; height: 20px;'
    const inPage = document.createElement('div')
    inPage.style.cssText = 'position: absolute; left: 0; top: 0; width: 120px; height: 60px;'
    const inTopLayer = document.createElement('div')
    inTopLayer.setAttribute('popover', 'manual')
    inTopLayer.style.cssText =
      'position: absolute; inset: auto; margin: 0; border: 0; padding: 0; width: 120px; height: 60px;'
    document.body.append(reference, inPage, inTopLayer)
    const frame = openFrame(PHONE)
    const undo = patchSurfaces(frame)
    onTestFinished(() => {
      inTopLayer.hidePopover()
      undo()
      frame.close()
      for (const element of [reference, inPage, inTopLayer]) element.remove()
    })
    const room = {page: 0, topLayer: 0}

    const page = await computePosition(reference, inPage, {
      placement: 'right-start',
      middleware: [
        flip(),
        size({
          apply: ({availableWidth}) => {
            room.page = availableWidth
          },
        }),
      ],
    })

    expect(page.placement).toBe('right-start')
    expect(page.x).toBe(380)
    expect(room.page).toBe(real - 380)
    expect(page.x + 120).toBeGreaterThan(390)

    inTopLayer.showPopover()
    const topLayer = await computePosition(reference, inTopLayer, {
      placement: 'right-start',
      middleware: [
        flip(),
        size({
          apply: ({availableWidth}) => {
            room.topLayer = availableWidth
          },
        }),
      ],
    })

    expect(inTopLayer.matches(':popover-open')).toBe(true)
    expect(topLayer.placement).toBe('right-start')
    expect(room.topLayer).toBe(real - 380)
    expect(room.topLayer).toBe(room.page)
  })
})
