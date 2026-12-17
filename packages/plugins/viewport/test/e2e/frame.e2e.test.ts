import {describe, expect, test} from 'vitest'
import {openFrame} from '../../src/frame.js'
import {patchSurfaces} from '../../src/surfaces.js'

describe('a page shown at a device size', () => {
  const PHONE = {width: 390, height: 844}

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
})
