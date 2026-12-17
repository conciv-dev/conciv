import {describe, expect, test} from 'vitest'
import {page} from 'vitest/browser'
import {openFrame} from '../../src/frame.js'
import {patchSurfaces} from '../../src/surfaces.js'

describe('a page shown at a device size', () => {
  const PHONE = {width: 390, height: 844}

  function platformScrollbar() {
    const probe = document.createElement('div')
    probe.style.cssText = 'position: fixed; top: 0; left: 0; width: 100px; height: 100px; overflow: scroll;'
    document.body.append(probe)
    const width = probe.offsetWidth - probe.clientWidth
    probe.remove()
    return width
  }

  test('the page lays out at the size, and the frame sits at the origin', ({onTestFinished}) => {
    const sheet = document.createElement('style')
    sheet.textContent = '.card {width: 100%} @media (max-width: 600px) {.card {outline: 1px solid GrayText}}'
    document.head.append(sheet)
    const card = document.createElement('div')
    card.className = 'card'
    card.textContent = 'a card'
    document.body.append(card)

    const frame = openFrame(PHONE)
    const undo = patchSurfaces(frame)
    onTestFinished(() => {
      undo()
      frame.close()
      card.remove()
      sheet.remove()
    })

    expect(document.documentElement.getBoundingClientRect().toJSON()).toMatchObject({x: 0, y: 0, width: 390})
    expect(frame.origin()).toEqual({x: 0, y: 0})
    expect(window.innerWidth).toBe(390)
    expect(window.innerHeight).toBe(844)
    expect(document.documentElement.clientWidth).toBe(390)
    expect(window.matchMedia('(max-width: 600px)').matches).toBe(true)
  })

  test('scrolling runs through the page, and documentElement answers for it', ({onTestFinished}) => {
    const tall = document.createElement('div')
    tall.style.height = '4000px'
    tall.textContent = 'a long page'
    document.body.append(tall)

    const frame = openFrame(PHONE)
    const undo = patchSurfaces(frame)
    onTestFinished(() => {
      undo()
      frame.close()
      tall.remove()
    })

    window.scrollTo(0, 300)

    expect(window.scrollY).toBe(300)
    expect(window.pageYOffset).toBe(300)
    expect(document.documentElement.scrollTop).toBe(300)
    expect(document.scrollingElement).toBe(document.documentElement)
    expect(document.scrollingElement?.scrollTop).toBe(300)
    expect(document.body.scrollTop).toBe(0)

    document.documentElement.scrollTop = 0

    expect(window.scrollY).toBe(0)
  })

  test('everything is put back when it closes', ({onTestFinished}) => {
    const ours = [
      '--conciv-w',
      '--conciv-h',
      '--conciv-vw',
      '--conciv-vh',
      '--conciv-vmin',
      '--conciv-vmax',
      '--conciv-body',
      '--conciv-band',
    ]
    const real = {width: window.innerWidth, frames: document.querySelectorAll('iframe').length}
    document.documentElement.style.setProperty('--app-own', 'kept')
    onTestFinished(() => {
      document.documentElement.style.removeProperty('--app-own')
    })

    const frame = openFrame(PHONE)
    const undo = patchSurfaces(frame)

    expect(window.innerWidth).toBe(390)
    expect(document.documentElement.style.getPropertyValue('--conciv-w')).toBe('390px')

    undo()
    frame.close()

    expect(window.innerWidth).toBe(real.width)
    for (const property of ours) expect(document.documentElement.style.getPropertyValue(property)).toBe('')
    expect(document.documentElement.style.getPropertyValue('--app-own')).toBe('kept')
    expect(document.documentElement).not.toHaveClass('conciv-vp')
    expect(document.querySelectorAll('iframe')).toHaveLength(real.frames)
    expect(window.matchMedia('(max-width: 600px)').matches).toBe(false)
  })

  test('an app that locks scroll with a fixed body paints where a real narrow window paints', async ({
    onTestFinished,
  }) => {
    const host = {width: window.innerWidth, height: window.innerHeight}
    const sheet = document.createElement('style')
    sheet.textContent = '.header {position: sticky; top: 0; height: 40px}'
    document.head.append(sheet)
    const header = document.createElement('div')
    header.className = 'header'
    header.textContent = 'a header'
    const tall = document.createElement('div')
    tall.style.height = '4000px'
    tall.textContent = 'a long page'
    document.body.append(header, tall)
    const lock = () => {
      document.body.style.position = 'fixed'
      document.body.style.top = '-200px'
      document.body.style.left = '0'
      document.body.style.right = '0'
    }
    const release = () => {
      for (const property of ['position', 'top', 'left', 'right']) document.body.style.removeProperty(property)
    }
    const locked = () => ({
      headerFromBody: header.getBoundingClientRect().y - document.body.getBoundingClientRect().y,
      scrollY: window.scrollY,
      scrollHeight: document.documentElement.scrollHeight,
    })
    onTestFinished(async () => {
      release()
      header.remove()
      tall.remove()
      sheet.remove()
      window.scrollTo(0, 0)
      await page.viewport(host.width, host.height)
    })

    await page.viewport(PHONE.width, PHONE.height)
    window.scrollTo(0, 200)
    lock()
    const real = locked()
    window.scrollTo(0, 150)
    const realWhileLocked = window.scrollY
    release()
    window.scrollTo(0, 150)
    const realAfterRelease = window.scrollY
    window.scrollTo(0, 0)
    await page.viewport(host.width, host.height)

    const frame = openFrame(PHONE)
    const undo = patchSurfaces(frame)
    onTestFinished(() => {
      undo()
      frame.close()
    })

    window.scrollTo(0, 200)

    expect(window.scrollY).toBe(200)

    lock()

    await expect.poll(locked).toEqual(real)

    window.scrollTo(0, 150)

    expect(window.scrollY).toBe(realWhileLocked)

    release()
    await expect.poll(() => document.documentElement.scrollHeight).toBeGreaterThan(real.scrollHeight)

    window.scrollTo(0, 150)

    expect(window.scrollY).toBe(realAfterRelease)
  })

  test('the scrollbar band is reserved while the page overflows and given back when it does not', async ({
    onTestFinished,
  }) => {
    const platform = platformScrollbar()
    const banner = document.createElement('div')
    banner.style.cssText = 'position: fixed; left: 0; top: 0; right: 0; height: 20px;'
    banner.textContent = 'a banner'
    document.body.append(banner)

    const frame = openFrame(PHONE)
    const undo = patchSurfaces(frame)
    onTestFinished(() => {
      undo()
      frame.close()
      banner.remove()
    })

    expect(document.documentElement.style.getPropertyValue('--conciv-band')).toBe('0px')
    expect(document.documentElement.clientWidth).toBe(390)
    expect(frame.content().width).toBe(390)

    const tall = document.createElement('div')
    tall.style.height = '4000px'
    tall.textContent = 'a long page'
    document.body.append(tall)

    await expect.poll(() => document.documentElement.style.getPropertyValue('--conciv-band')).toBe(`${platform}px`)

    expect(document.documentElement.clientWidth).toBe(390 - platform)
    expect(frame.content().width).toBe(390 - platform)
    expect(Math.round(banner.getBoundingClientRect().width)).toBe(390 - platform)
    expect(window.innerWidth).toBe(390)

    tall.remove()

    await expect.poll(() => document.documentElement.style.getPropertyValue('--conciv-band')).toBe('0px')

    expect(document.documentElement.clientWidth).toBe(390)
  })
})
