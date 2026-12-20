// @vitest-environment happy-dom
import {describe, expect, it} from 'vitest'
import {createRoot, createSignal} from 'solid-js'
import {createBrowserTabId} from '@conciv/types/chat-types'
import {documentPage} from '../../src/app/document-page.js'
import {createBrowserPage, keptByTheEngine} from '../../src/runtime/browser-tab/page.js'

describe('a page the widget derives from its host', () => {
  it('derives from a host with no Navigation API, is the origin until a redactor is contributed, hides a secret query value and the login code a magic link carries while a hash route reaches the engine as the page wrote it, reads the live focus on every change, and tells the engine about a gain even when it follows a loss', () => {
    createRoot((dispose) => {
      expect(() => documentPage()()).not.toThrow()

      const checkout = 'https://shop.test/checkout?plant=fern&token=abc123#conciv_otp=654321'
      const [focused, refocused] = createSignal(false)
      const [redactors, contribute] = createSignal<readonly ((href: string) => string)[]>([])
      const read = createBrowserPage(
        createBrowserTabId(),
        () => ({url: checkout, title: 'Checkout', focused: focused(), visible: true}),
        redactors,
      )

      expect(read().url).toBe('https://shop.test')
      contribute([(href) => href])
      expect(read().url).toBe('https://shop.test/checkout?plant=fern&token=%5Bredacted%5D')

      const dashboard = createBrowserPage(
        createBrowserTabId(),
        () => ({
          url: 'https://shop.test/app?token=abc123#/dashboard?tab=2&jwt=xyz789&conciv_otp=654321',
          title: 'Dashboard',
          focused: true,
          visible: true,
        }),
        () => [(href: string) => href],
      )
      expect(dashboard().url).toBe('https://shop.test/app?token=%5Bredacted%5D#/dashboard?tab=2&jwt=%5Bredacted%5D')

      const unfocused = read()
      expect(unfocused.focused).toBe(false)
      refocused(true)
      const gained = read()
      expect(gained).toEqual({...unfocused, focused: true})
      expect(keptByTheEngine(unfocused, gained)).toBe(true)

      refocused(false)
      const lost = read()
      expect(lost.focused).toBe(false)
      expect(keptByTheEngine(gained, lost)).toBe(false)
      refocused(true)
      expect(keptByTheEngine(lost, read())).toBe(true)

      contribute([])
      expect(read().url).toBe('https://shop.test')
      dispose()
    })
  })
})
