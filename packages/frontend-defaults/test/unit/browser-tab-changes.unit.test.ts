// @vitest-environment happy-dom
import {describe, expect, it} from 'vitest'
import {createRoot, createSignal} from 'solid-js'
import {createBrowserTabId} from '@conciv/types/chat-types'
import {documentPage} from '../../src/app/document-page.js'
import {createBrowserPage, keptByTheEngine} from '../../src/runtime/browser-tab/page.js'

describe('a page the widget derives from its host', () => {
  it('derives from a host with no Navigation API, is the origin until a redactor is contributed, hides a secret query value and the login code a magic link carries, reads the live focus on every change, and tells the engine about a gain even when it follows a loss', () => {
    createRoot((dispose) => {
      expect(() => documentPage()()).not.toThrow()

      const checkout = 'https://shop.test/checkout?plant=fern&token=abc123#conciv_otp=654321'
      const [focused, refocused] = createSignal(false)
      const page = createBrowserPage(createBrowserTabId(), () => ({
        url: checkout,
        title: 'Checkout',
        focused: focused(),
        visible: true,
      }))

      expect(page.read().url).toBe('https://shop.test')
      const release = page.redactUrls([(href) => href])
      expect(page.read().url).toBe('https://shop.test/checkout?plant=fern&token=%5Bredacted%5D')

      const unfocused = page.read()
      expect(unfocused.focused).toBe(false)
      refocused(true)
      const gained = page.read()
      expect(gained).toEqual({...unfocused, focused: true})
      expect(keptByTheEngine(unfocused, gained)).toBe(true)

      refocused(false)
      const lost = page.read()
      expect(lost.focused).toBe(false)
      expect(keptByTheEngine(gained, lost)).toBe(false)
      refocused(true)
      expect(keptByTheEngine(lost, page.read())).toBe(true)

      release()
      expect(page.read().url).toBe('https://shop.test')
      dispose()
    })
  })
})
