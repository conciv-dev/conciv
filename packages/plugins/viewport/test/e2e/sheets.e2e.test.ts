import {describe, expect, test} from 'vitest'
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

    expect(getComputedStyle(box).marginLeft).toBe('3px')
    expect(getComputedStyle(box).color).toBe(dark ? 'rgb(1, 2, 3)' : 'rgb(0, 0, 0)')
    const texts = Array.from(style.sheet?.cssRules ?? []).map((rule) => rule.cssText)
    expect(texts.join('\n')).toContain('(prefers-color-scheme: dark)')
    expect(texts.join('\n')).toContain('@media print')

    restore()
    frame.close()
    expect(getComputedStyle(box).marginLeft).toBe(real)
    style.remove()
    box.remove()
  })

  test('viewport units follow the frame', () => {
    const style = addStyle('.vp-wide {width: 50vw}')
    const box = addBox('vp-wide')
    const real = getComputedStyle(box).width

    const frame = openFrame({width: 390, height: 844})
    const restore = applySheets(frame)

    expect(getComputedStyle(box).width).toBe('195px')

    restore()
    frame.close()
    expect(getComputedStyle(box).width).toBe(real)
    style.remove()
    box.remove()
  })

  test('a stylesheet the page cannot read is skipped and the rest still applies', () => {
    const style = addStyle('@media (max-width: 600px) {.vp-skip {margin-left: 3px}}')
    const blocked = addStyle('.vp-skip {margin-left: 1px}')
    const box = addBox('vp-skip')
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

    expect(getComputedStyle(box).marginLeft).toBe('3px')
    expect(restore.unreadable()).toBeGreaterThan(0)

    restore()
    frame.close()
    style.remove()
    blocked.remove()
    box.remove()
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
    expect(readSheets()).not.toEqual(before)

    restore()
    frame.close()
    expect(readSheets()).toEqual(before)
    style.remove()
  })
})
