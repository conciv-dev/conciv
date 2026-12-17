import {describe, expect, onTestFinished, test} from 'vitest'
import {openFrame} from '../../src/frame.js'
import {applySheets} from '../../src/sheets.js'

describe('the page answers for the device while the frame is open', () => {
  const addStyle = (css: string) => {
    const style = document.createElement('style')
    style.textContent = css
    document.head.append(style)
    return style
  }

  const addBox = (name: string) => {
    const box = document.createElement('div')
    box.className = name
    document.body.append(box)
    return box
  }

  const realAnswer = () => {
    if (window.matchMedia('(min-width: 900px)').matches) return '95px'
    return window.matchMedia('(max-width: 600px)').matches ? '5px' : '0px'
  }

  const lateCss = (name: string) =>
    [
      `@media (max-width: 600px) {.${name} {margin-left: 5px}}`,
      `@media (min-width: 900px) {.${name} {margin-left: 95px}}`,
    ].join('\n')

  const readSheets = () => {
    const texts: string[] = []
    for (const sheet of Array.from(document.styleSheets)) {
      try {
        for (const rule of Array.from(sheet.cssRules)) texts.push(rule.cssText)
      } catch {
        texts.push('unreadable')
      }
    }
    return texts
  }

  test('a narrow rule applies, a wide one does not, and a non-size query is left alone', () => {
    const style = addStyle(
      [
        '.vp-box {margin-left: 0px; color: rgb(0, 0, 0)}',
        '@media (max-width: 600px) {.vp-box {margin-left: 3px}}',
        '@media (min-width: 900px) {.vp-box {margin-left: 9px}}',
        '@media (prefers-color-scheme: dark) {.vp-box {color: rgb(1, 2, 3)}}',
        '@media print {.vp-box {color: rgb(4, 5, 6)}}',
      ].join('\n'),
    )
    const box = addBox('vp-box')
    const real = getComputedStyle(box).marginLeft
    const dark = window.matchMedia('(prefers-color-scheme: dark)').matches

    const frame = openFrame({width: 390, height: 844})
    const restore = applySheets(frame)
    onTestFinished(() => {
      restore()
      frame.close()
      for (const node of [style, box]) node.remove()
    })

    expect(getComputedStyle(box).marginLeft).toBe('3px')
    expect(getComputedStyle(box).color).toBe(dark ? 'rgb(1, 2, 3)' : 'rgb(0, 0, 0)')
    const texts = Array.from(style.sheet?.cssRules ?? []).map((rule) => rule.cssText)
    expect(texts.join('\n')).toContain('(prefers-color-scheme: dark)')
    expect(texts.join('\n')).toContain('@media print')

    restore()
    frame.close()
    expect(getComputedStyle(box).marginLeft).toBe(real)
  })

  test('viewport units follow the frame', () => {
    const style = addStyle('.vp-wide {width: 50vw}')
    const box = addBox('vp-wide')
    const real = getComputedStyle(box).width

    const frame = openFrame({width: 390, height: 844})
    const restore = applySheets(frame)
    onTestFinished(() => {
      restore()
      frame.close()
      for (const node of [style, box]) node.remove()
    })

    expect(getComputedStyle(box).width).toBe('195px')

    restore()
    frame.close()
    expect(getComputedStyle(box).width).toBe(real)
  })

  test('a stylesheet the page cannot read is skipped and the rest still applies', () => {
    const style = addStyle('@media (max-width: 600px) {.vp-skip {margin-left: 3px}}')
    const blocked = addStyle('.vp-blocked {margin-left: 1px}')
    const after = addStyle('@media (max-width: 600px) {.vp-after {margin-left: 7px}}')
    const box = addBox('vp-skip')
    const afterBox = addBox('vp-after')
    const sheet = blocked.sheet
    expect(sheet).not.toBeNull()
    if (sheet !== null)
      Object.defineProperty(sheet, 'cssRules', {
        get: () => {
          throw new DOMException('blocked', 'SecurityError')
        },
      })

    const frame = openFrame({width: 390, height: 844})
    const restore = applySheets(frame)
    onTestFinished(() => {
      restore()
      frame.close()
      for (const node of [style, blocked, after, box, afterBox]) node.remove()
    })

    expect(getComputedStyle(box).marginLeft).toBe('3px')
    expect(getComputedStyle(afterBox).marginLeft).toBe('7px')
    expect(restore.unreadable()).toBeGreaterThan(0)
  })

  test('every sheet is byte-identical after restore', () => {
    const style = addStyle(
      [
        '@media screen and (max-width: 600px) {.vp-same {margin-left: 3px}}',
        '@supports (display: grid) {@media (min-width: 900px) {.vp-same {width: 25vw}}}',
        '@media (prefers-color-scheme: dark) {.vp-same {color: rgb(1, 2, 3)}}',
      ].join('\n'),
    )
    const before = readSheets()

    const frame = openFrame({width: 390, height: 844})
    const restore = applySheets(frame)
    onTestFinished(() => {
      restore()
      frame.close()
      style.remove()
    })
    expect(readSheets()).not.toEqual(before)

    restore()
    frame.close()
    expect(readSheets()).toEqual(before)
  })

  test('CSS that arrives after the frame opens is rewritten too', async () => {
    const adoptedBefore = document.adoptedStyleSheets
    const nodes: Element[] = []
    const frame = openFrame({width: 390, height: 844})
    const restore = applySheets(frame)
    onTestFinished(() => {
      restore()
      frame.close()
      document.adoptedStyleSheets = adoptedBefore
      for (const node of nodes) node.remove()
    })

    const appended = addStyle(lateCss('vp-appended'))
    const appendedBox = addBox('vp-appended')
    nodes.push(appended, appendedBox)
    await expect.poll(() => getComputedStyle(appendedBox).marginLeft).toBe('5px')

    const host = addStyle('')
    for (const rule of lateCss('vp-inserted').split('\n')) host.sheet?.insertRule(rule, host.sheet.cssRules.length)
    const insertedBox = addBox('vp-inserted')
    nodes.push(host, insertedBox)
    expect(getComputedStyle(insertedBox).marginLeft).toBe('5px')

    const constructed = new CSSStyleSheet()
    constructed.replaceSync(lateCss('vp-adopted'))
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, constructed]
    const adoptedBox = addBox('vp-adopted')
    nodes.push(adoptedBox)
    expect(getComputedStyle(adoptedBox).marginLeft).toBe('5px')

    const replaced = new CSSStyleSheet()
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, replaced]
    replaced.replaceSync(lateCss('vp-replaced'))
    const replacedBox = addBox('vp-replaced')
    nodes.push(replacedBox)
    expect(getComputedStyle(replacedBox).marginLeft).toBe('5px')

    restore()
    frame.close()
    document.adoptedStyleSheets = adoptedBefore
    expect(getComputedStyle(appendedBox).marginLeft).toBe(realAnswer())
  })

  test('a shadow root created while emulating is rewritten, and the widget own root is left alone', () => {
    const nodes: Element[] = []
    const frame = openFrame({width: 390, height: 844})
    const restore = applySheets(frame)
    onTestFinished(() => {
      restore()
      frame.close()
      for (const node of nodes) node.remove()
    })

    const host = addBox('vp-host')
    nodes.push(host)
    const root = host.attachShadow({mode: 'open'})
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(lateCss('vp-inner'))
    root.adoptedStyleSheets = [sheet]
    const inner = document.createElement('div')
    inner.className = 'vp-inner'
    root.append(inner)
    expect(getComputedStyle(inner).marginLeft).toBe('5px')

    const widgetHost = addBox('vp-widget')
    nodes.push(widgetHost)
    widgetHost.setAttribute('data-conciv-root', '')
    const widgetRoot = widgetHost.attachShadow({mode: 'open'})
    const widgetSheet = new CSSStyleSheet()
    widgetSheet.replaceSync(lateCss('vp-inner'))
    widgetRoot.adoptedStyleSheets = [widgetSheet]
    const widgetInner = document.createElement('div')
    widgetInner.className = 'vp-inner'
    widgetRoot.append(widgetInner)
    expect(getComputedStyle(widgetInner).marginLeft).toBe(realAnswer())
    expect(
      Array.from(widgetSheet.cssRules)
        .map((rule) => rule.cssText)
        .join('\n'),
    ).toContain('(max-width: 600px)')

    restore()
    frame.close()
    expect(getComputedStyle(inner).marginLeft).toBe(realAnswer())
  })
})
