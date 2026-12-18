// @vitest-environment happy-dom
import {describe, expect, it} from 'vitest'
import {createRoot} from 'solid-js'
import {createBrowserTabId} from '@conciv/types/chat-types'
import {documentPage} from '../../src/app/document-page.js'
import {createBrowserPage} from '../../src/runtime/browser-tab/page.js'

describe('a page the widget derives from its host', () => {
  it('watches a host with no Navigation API without throwing, is the origin until a redactor is contributed, hides a secret query value and the login code a magic link carries, and advances on a focus gain but never on a loss', () => {
    createRoot((dispose) => {
      const watching = new AbortController()
      expect(() => documentPage().watch(() => undefined, watching.signal)).not.toThrow()
      watching.abort()

      const checkout = 'https://shop.test/checkout?plant=fern&token=abc123#conciv_otp=654321'
      const host = {focused: true, notice: (): void => undefined}
      const page = createBrowserPage(createBrowserTabId(), {
        read: () => ({url: checkout, title: 'Checkout', focused: host.focused, visible: true}),
        watch: (notice) => {
          host.notice = notice
        },
      })

      expect(page.page().url).toBe('https://shop.test')
      const release = page.redactUrls([(href) => href])
      expect(page.page().url).toBe('https://shop.test/checkout?plant=fern&token=%5Bredacted%5D')

      const shown = page.page()
      host.notice()
      expect(page.page()).toBe(shown)

      host.focused = false
      host.notice()
      expect(page.page()).toBe(shown)

      host.focused = true
      host.notice()
      expect(page.page()).not.toBe(shown)
      expect(page.page()).toEqual({...shown, focused: true})

      release()
      expect(page.page().url).toBe('https://shop.test')
      dispose()
    })
  })
})
