import {describe, expect, test} from 'vitest'
import {install} from '../../src/runtime.js'

describe('the widget keeps the real window while the page is emulated', () => {
  const PHONE = {width: 390, height: 844}

  const PANEL = [
    '.panel {width: 100%; height: 40px; outline: 7px solid GrayText}',
    '@media (max-width: 600px) {.panel {outline-width: 3px}}',
  ].join('\n')

  function openHost() {
    const element = document.createElement('div')
    element.setAttribute('data-conciv-root', '')
    element.style.pointerEvents = 'none'
    element.style.position = 'fixed'
    element.style.inset = '0'
    element.style.zIndex = '2147483000'
    document.body.append(element)
    const root = element.attachShadow({mode: 'open'})
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(PANEL)
    root.adoptedStyleSheets = [sheet]
    const panel = document.createElement('div')
    panel.className = 'panel'
    panel.textContent = 'the panel'
    root.append(panel)
    return {element, panel}
  }

  async function settled() {
    for (const frames of [0, 1, 2]) await new Promise((resolve) => requestAnimationFrame(() => resolve(frames)))
  }

  test('the host and its panel stay at the real window size, its shadow CSS is left alone, and the host is put back', async ({
    onTestFinished,
  }) => {
    const {element, panel} = openHost()
    const runtime = install()
    const real = runtime.real.innerWidth()
    const before = {style: element.getAttribute('style') ?? ''}
    const measured = new Set<number>()
    const sizes = new ResizeObserver((entries) => {
      for (const entry of entries) measured.add(entry.contentRect.width)
    })
    sizes.observe(element)
    onTestFinished(() => {
      sizes.disconnect()
      runtime.set(null)
      element.remove()
    })

    expect(element).not.toHaveAttribute('popover')
    expect(element.matches(':popover-open')).toBe(false)

    runtime.set(PHONE)
    await settled()

    expect(window.innerWidth).toBe(390)
    expect(document.documentElement.getBoundingClientRect().width).toBe(390)
    expect(element.getBoundingClientRect().width).toBe(real)
    expect(panel.getBoundingClientRect().width).toBe(real)
    expect(getComputedStyle(panel).outlineWidth).toBe('7px')
    expect(measured).toEqual(new Set([real]))

    runtime.set({width: 1280, height: 800})
    await settled()

    expect(window.innerWidth).toBe(1280)
    expect(element.getBoundingClientRect().width).toBe(real)
    expect(measured).toEqual(new Set([real]))

    const late = openHost()

    await settled()

    expect(late.element.getBoundingClientRect().width).toBe(real)

    late.element.remove()
    runtime.set(null)
    await settled()

    expect(element).not.toHaveAttribute('popover')
    expect(element).toHaveAttribute('style', before.style)
    expect(element.matches(':popover-open')).toBe(false)
    expect(element.getBoundingClientRect().width).toBe(real)
    expect(getComputedStyle(panel).outlineWidth).toBe('7px')
    expect(measured).toEqual(new Set([real]))
  })
})
