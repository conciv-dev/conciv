import {describe, expect, onTestFinished, test} from 'vitest'
import {render, screen} from '@solidjs/testing-library'
import pluginCss from '../../src/.generated/css.js'
import type {Box} from '../../src/runtime.js'
import type {Size} from '../../src/rpc.js'
import {ViewportCanvas} from '../../src/viewport-canvas.js'

describe('the canvas the widget draws around the emulated page', () => {
  test('it frames the box, writes the size above it, follows the box as it moves, and goes when the size does', () => {
    const phone: Size = {width: 390, height: 844}
    const sheet = document.createElement('style')
    sheet.textContent = pluginCss
    document.head.append(sheet)
    onTestFinished(() => sheet.remove())
    const live: {size: Size | null; box: Box | null} = {size: phone, box: {x: 100, y: 20, ...phone}}
    render(() => (
      <ViewportCanvas
        size={() => (live.size === null ? null : {...live.size})}
        box={() => (live.box === null ? null : {...live.box})}
      />
    ))

    const label = screen.getByText('390 × 844')
    const frame = label.parentElement ?? label
    const surround = frame.parentElement ?? frame

    expect(label).toBeVisible()
    expect(frame.style.left).toBe('100px')
    expect(frame.style.top).toBe('20px')
    expect(frame.style.width).toBe('390px')
    expect(frame.style.height).toBe('844px')
    expect(getComputedStyle(surround).pointerEvents).toBe('none')

    live.box = {x: 40, y: 0, ...phone}
    window.dispatchEvent(new Event('resize'))

    expect(frame.style.left).toBe('40px')
    expect(frame.style.top).toBe('0px')

    live.size = null
    live.box = null
    window.dispatchEvent(new Event('resize'))

    expect(screen.queryByText('390 × 844')).not.toBeInTheDocument()
  })
})
