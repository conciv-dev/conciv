import {describe, expect, test} from 'vitest'
import {computePosition, flip, size} from '@floating-ui/dom'
import {openFrame} from '../../src/frame.js'
import {patchSurfaces} from '../../src/surfaces.js'

describe('a page emulated at a device size answers positionally for the frame', () => {
  const PHONE = {width: 390, height: 844}

  function withoutScrollbars() {
    const sheet = document.createElement('style')
    sheet.textContent = '*::-webkit-scrollbar {width: 0; height: 0}'
    document.head.append(sheet)
    return sheet
  }

  test('a click lands on what is under it, by mouse and by touch', ({onTestFinished}) => {
    const sheet = withoutScrollbars()
    const target = document.createElement('div')
    target.style.cssText = 'position: absolute; left: 50px; top: 50px; width: 100px; height: 100px;'
    document.body.append(target)
    const frame = openFrame(PHONE)
    const undo = patchSurfaces(frame)
    onTestFinished(() => {
      undo()
      frame.close()
      target.remove()
      sheet.remove()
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
  })

  test('a root-less IntersectionObserver reports the frame as its root', async ({onTestFinished}) => {
    const sheet = withoutScrollbars()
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
      sheet.remove()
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

  test('a popper in the page is held by the frame, and one in the top layer by the real window', async ({
    onTestFinished,
  }) => {
    const sheet = withoutScrollbars()
    const real = window.innerWidth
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
      sheet.remove()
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

    expect(room.page).toBeLessThanOrEqual(390)
    expect(page.x).toBeGreaterThanOrEqual(0)
    expect(page.x + 120).toBeLessThanOrEqual(390)

    inTopLayer.showPopover()
    await computePosition(reference, inTopLayer, {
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

    expect(room.topLayer).toBeGreaterThan(390)
    expect(room.topLayer).toBeGreaterThan(real - 400)
    expect(room.topLayer).toBeLessThanOrEqual(real - 380)
  })
})
