import {describe, expect, test, onTestFinished} from 'vitest'
import {screenshot} from '../../src/screenshot.js'

describe('a screenshot of a panel that animated itself in', () => {
  test('shows the panel, which is on screen although its entry style starts it invisible', async () => {
    const middlePixel = async (data: Uint8Array<ArrayBuffer>, box: DOMRect) => {
      const bitmap = await createImageBitmap(new Blob([data], {type: 'image/webp'}))
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const context = canvas.getContext('2d')
      if (!context) throw new Error('the test needs a 2d canvas')
      context.drawImage(bitmap, 0, 0)
      const read = context.getImageData(Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2), 1, 1)
      return [...read.data].slice(0, 3).map((channel) => Math.round(channel / 8))
    }

    const host = document.createElement('div')
    host.style.cssText = 'position:fixed;inset:0;z-index:2147483000'
    document.body.append(host)
    onTestFinished(() => host.remove())
    const root = host.attachShadow({mode: 'open'})
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(`
      .panel {
        position: fixed;
        inset-block: 40px;
        inset-inline-end: 0;
        width: 320px;
        background: rgb(0, 120, 220);
        opacity: 1;
        transition: opacity 200ms linear;
      }
      @starting-style { .panel { opacity: 0 } }
    `)
    root.adoptedStyleSheets = [sheet]
    const panel = document.createElement('div')
    panel.className = 'panel'
    root.append(panel)
    await Promise.all(panel.getAnimations().map((entry) => entry.finished))
    expect(getComputedStyle(panel).opacity).toEqual('1')

    const shot = await screenshot(
      {},
      await import('@zumer/snapdom'),
      {document, window, scope: document, body: document.body},
      true,
    )

    expect(await middlePixel(shot.data, panel.getBoundingClientRect())).toEqual(
      [0, 120, 220].map((channel) => Math.round(channel / 8)),
    )
  })
})
