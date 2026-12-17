import {describe, expect, test} from 'vitest'
import {page} from 'vitest/browser'
import {openFrame} from '../../src/frame.js'
import {applySheets} from '../../src/sheets.js'
import {patchSurfaces} from '../../src/surfaces.js'

describe('the frame against a really-resized window', () => {
  const PHONE = {width: 390, height: 844}

  const SHEET = [
    '.narrow {outline: 0 solid GrayText; height: 20px}',
    '.wide {outline: 0 solid GrayText; height: 20px}',
    '@media (max-width: 600px) {.narrow {outline-width: 3px}}',
    '@media (min-width: 900px) {.wide {outline-width: 7px}}',
    '.lead {margin-top: 24px; height: 10px}',
    '.viewport-wide {width: 100vw; height: 10px}',
    '.viewport-tall {height: 100dvh; width: 10px}',
    '.pinned-top {position: fixed; top: 0; left: 0; right: 0; height: 12px}',
    '.pinned-bottom {position: fixed; bottom: 0; left: 0; right: 0; height: 12px}',
    '.pinned-left {position: fixed; top: 0; bottom: 0; left: 0; width: 12px}',
    '.pinned-right {position: fixed; top: 0; bottom: 0; right: 0; width: 12px}',
    '.header {position: sticky; top: 0; height: 40px}',
    '.tall {height: 4000px}',
  ].join('\n')

  const FLOW = ['lead', 'narrow', 'wide', 'viewport-wide', 'viewport-tall', 'header', 'tall', 'picture']
  const PINNED = ['pinned-top', 'pinned-bottom', 'pinned-left', 'pinned-right']

  function svg(width: number) {
    const source = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="10"></svg>`
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`
  }

  function build() {
    const sheet = document.createElement('style')
    sheet.textContent = SHEET
    document.head.append(sheet)
    const made = new Map<string, Element>()
    for (const name of [...FLOW.slice(0, -1), ...PINNED]) {
      const element = document.createElement('div')
      element.className = name
      element.textContent = name
      if (name === 'lead') document.body.prepend(element)
      else document.body.append(element)
      made.set(name, element)
    }
    const picture = document.createElement('img')
    picture.className = 'picture'
    picture.alt = 'a picture'
    picture.setAttribute('srcset', `${svg(100)} 100w, ${svg(1000)} 1000w`)
    picture.setAttribute('sizes', '(max-width: 600px) 100px, 1000px')
    document.body.append(picture)
    made.set('picture', picture)
    return {sheet, made}
  }

  function box(element: Element) {
    const rect = element.getBoundingClientRect()
    return {x: rect.x, y: rect.y, width: rect.width, height: rect.height}
  }

  function rects(made: Map<string, Element>, names: readonly string[]) {
    return Object.fromEntries(names.map((name) => [name, box(made.get(name) ?? document.body)]))
  }

  function snapshot(made: Map<string, Element>) {
    const narrow = made.get('narrow') ?? document.body
    const wide = made.get('wide') ?? document.body
    const picture = made.get('picture') ?? document.body
    return {
      fields: {
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        clientWidth: document.documentElement.clientWidth,
        clientHeight: document.documentElement.clientHeight,
        narrowOutline: getComputedStyle(narrow).outlineWidth,
        wideOutline: getComputedStyle(wide).outlineWidth,
        narrowMatches: window.matchMedia('(max-width: 600px)').matches,
        wideMatches: window.matchMedia('(min-width: 900px)').matches,
        currentSrc: picture instanceof HTMLImageElement ? picture.currentSrc : '',
        scrollY: window.scrollY,
      },
      pinned: rects(made, PINNED),
      flow: rects(made, FLOW),
    }
  }

  function lifted(flow: Record<string, {x: number; y: number; width: number; height: number}>, by: number) {
    return Object.fromEntries(Object.entries(flow).map(([name, rect]) => [name, {...rect, y: rect.y - by}]))
  }

  function suppressedCollapse() {
    const first = document.body.firstElementChild ?? document.body
    return Math.min(
      Number.parseFloat(getComputedStyle(document.body).marginTop),
      Number.parseFloat(getComputedStyle(first).marginTop),
    )
  }

  async function settled() {
    for (const frames of [0, 1, 2]) await new Promise((resolve) => requestAnimationFrame(() => resolve(frames)))
  }

  test('the same page measures the same emulated at 390x844 as it does in a window really resized to 390x844', async ({
    onTestFinished,
  }) => {
    const host = {width: window.innerWidth, height: window.innerHeight}
    const {sheet, made} = build()
    onTestFinished(async () => {
      for (const element of made.values()) element.remove()
      sheet.remove()
      window.scrollTo(0, 0)
      await page.viewport(host.width, host.height)
    })

    await page.viewport(PHONE.width, PHONE.height)
    await settled()
    const realTop = snapshot(made)
    window.scrollTo(0, 300)
    await settled()
    const realScrolled = snapshot(made)
    window.scrollTo(0, 0)
    await page.viewport(host.width, host.height)
    await settled()

    const frame = openFrame(PHONE)
    const restoreSheets = applySheets(frame)
    const undo = patchSurfaces(frame)
    onTestFinished(() => {
      undo()
      restoreSheets()
      frame.close()
    })
    await settled()
    const emulatedTop = snapshot(made)
    window.scrollTo(0, 300)
    await settled()
    const emulatedScrolled = snapshot(made)
    window.scrollTo(0, 0)

    const collapse = suppressedCollapse()

    expect(emulatedTop.fields).toEqual(realTop.fields)
    expect(emulatedTop.pinned).toEqual(realTop.pinned)
    expect(lifted(emulatedTop.flow, collapse)).toEqual(realTop.flow)
    expect(emulatedScrolled.fields).toEqual(realScrolled.fields)
    expect(emulatedScrolled.pinned).toEqual(realScrolled.pinned)
    expect(lifted(emulatedScrolled.flow, collapse)).toEqual(realScrolled.flow)
    expect((emulatedTop.flow.lead?.y ?? 0) - (realTop.flow.lead?.y ?? 0)).toBe(collapse)
  })
})
