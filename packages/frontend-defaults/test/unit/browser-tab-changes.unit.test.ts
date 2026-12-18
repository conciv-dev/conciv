// @vitest-environment happy-dom
import {describe, expect, it} from 'vitest'
import {createRoot, createSignal} from 'solid-js'
import {createBrowserTabId} from '@conciv/types/chat-types'
import {documentPage} from '../../src/app/document-page.js'
import {createBrowserPage} from '../../src/runtime/browser-tab/page.js'

describe('a page the widget derives from its host', () => {
  it('derives from a host with no Navigation API, is the origin until a redactor is contributed, hides a secret query value and the login code a magic link carries, and advances on a focus gain but never on a loss', () => {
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

      expect(page.page().url).toBe('https://shop.test')
      const release = page.redactUrls([(href) => href])
      expect(page.page().url).toBe('https://shop.test/checkout?plant=fern&token=%5Bredacted%5D')

      const unfocused = page.page()
      expect(unfocused.focused).toBe(false)
      refocused(true)
      const gained = page.page()
      expect(gained).not.toBe(unfocused)
      expect(gained).toEqual({...unfocused, focused: true})

      refocused(false)
      expect(page.page()).toBe(gained)

      release()
      expect(page.page().url).toBe('https://shop.test')
      dispose()
    })
  })
})
