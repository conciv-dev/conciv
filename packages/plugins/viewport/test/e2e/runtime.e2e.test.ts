import {describe, expect, test} from 'vitest'
import {install} from '../../src/runtime.js'

describe('one handle drives the page between sizes', () => {
  test('one handle turns it on, changes size without a reload, and turns it off clean', ({onTestFinished}) => {
    const style = document.createElement('style')
    style.textContent = ['.rt-box {margin-left: 0px}', '@media (max-width: 600px) {.rt-box {margin-left: 3px}}'].join(
      '\n',
    )
    document.head.append(style)
    const box = document.createElement('div')
    box.className = 'rt-box'
    box.textContent = 'a box'
    document.body.append(box)
    const listening = new AbortController()
    const seen = {resize: 0, media: 0}
    window.addEventListener(
      'resize',
      () => {
        seen.resize += 1
      },
      {signal: listening.signal},
    )

    const runtime = install()
    onTestFinished(() => {
      runtime.set(null)
      listening.abort()
      box.remove()
      style.remove()
    })

    expect(install()).toBe(runtime)
    expect(runtime.size()).toBeNull()
    const real = runtime.real.innerWidth()

    runtime.set({width: 390, height: 844})

    expect(window.innerWidth).toBe(390)
    expect(runtime.size()).toEqual({width: 390, height: 844})
    expect(getComputedStyle(box).marginLeft).toBe('3px')
    expect(runtime.real.innerWidth()).toBe(real)
    const narrow = window.matchMedia('(max-width: 600px)')
    narrow.addEventListener('change', () => {
      seen.media += 1
    })
    expect(narrow.matches).toBe(true)
    expect(seen.resize).toBe(1)

    runtime.set({width: 1280, height: 800})

    expect(window.innerWidth).toBe(1280)
    expect(runtime.size()).toEqual({width: 1280, height: 800})
    expect(getComputedStyle(box).marginLeft).toBe('0px')
    expect(narrow.matches).toBe(false)
    expect(seen.media).toBe(1)
    expect(seen.resize).toBe(2)
    expect(performance.getEntriesByType('navigation')).toHaveLength(1)

    runtime.set(null)

    expect(window.innerWidth).toBe(runtime.real.innerWidth())
    expect(runtime.size()).toBeNull()
    expect(document.documentElement.getAttribute('style') ?? '').not.toContain('--conciv-')
    expect(document.documentElement).not.toHaveClass('conciv-vp')
    expect(getComputedStyle(box).marginLeft).toBe(window.matchMedia('(max-width: 600px)').matches ? '3px' : '0px')
    expect(seen.resize).toBe(3)
  })
})
