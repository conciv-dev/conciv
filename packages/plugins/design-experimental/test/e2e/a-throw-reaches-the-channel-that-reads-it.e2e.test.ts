import {createRoot} from 'solid-js'
import {describe, expect, it} from 'vitest'
import {createEscapes} from '../../src/page/escapes.js'
import {followLivePage} from '../../src/overlay/browser/live-page.js'

describe('a throw in work nothing awaits reaches the plugin log, and never the window', () => {
  const THROWN = 'the reader of this page refused the reading it was handed'

  const REJECTED = 'the engine never answered the overlay'

  const SITE = 'test/e2e/a-throw-reaches-the-channel-that-reads-it.e2e.test.ts:1:1'

  const ROW = 'row'

  const ACTION = 'design-boxes'

  const FIRST_HEIGHT = 10

  const GROWTH = 10

  const REFLOWS = [1, 2, 3, 4, 5, 6, 7, 8]

  const NOTHING = 0

  const ONCE = 1

  const DOUBLED = 2

  const stamped = (key: string): HTMLElement => {
    const element = document.createElement('div')
    element.setAttribute('data-conciv-key', key)
    element.setAttribute('data-conciv-site', SITE)
    element.style.height = `${FIRST_HEIGHT}px`
    return element
  }

  it('reports the throw with a count, keeps the window clean, and says the same of a dropped promise', async () => {
    const lines: Record<string, unknown>[] = []
    const onWindow: string[] = []
    const calls = {count: NOTHING}
    const sawError = (event: ErrorEvent): void => void onWindow.push(event.message)
    const sawRejection = (event: PromiseRejectionEvent): void => void onWindow.push(String(event.reason))
    window.addEventListener('error', sawError)
    window.addEventListener('unhandledrejection', sawRejection)

    const escapes = createEscapes({log: {error: (event) => void lines.push(event)}, action: ACTION})
    const page = document.createElement('section')
    const row = stamped(ROW)
    page.append(row)

    const dispose = createRoot((disposeRoot) => {
      followLivePage({
        root: document.body,
        wrote: () => {
          calls.count += ONCE
          throw new Error(THROWN)
        },
        escapes,
      })
      return disposeRoot
    })
    document.body.append(page)

    try {
      await expect.poll(() => lines.length).toBeGreaterThanOrEqual(ONCE)
      expect(lines[NOTHING]).toMatchObject({action: ACTION, count: ONCE, examples: [THROWN]})
      expect(lines[NOTHING]?.error).toBeInstanceOf(Error)

      for (const reflow of REFLOWS) {
        row.style.height = `${FIRST_HEIGHT + reflow * GROWTH}px`
        await expect.poll(() => calls.count).toBeGreaterThan(reflow)
      }

      expect(lines.map((line) => line.count)).toEqual(lines.map((_, at) => DOUBLED ** at))
      expect(lines.length).toBeLessThan(calls.count)

      escapes.dropped(() => Promise.reject(new Error(REJECTED)))
      await expect.poll(() => lines.at(-ONCE)?.examples).toContain(REJECTED)
      expect(onWindow).toEqual([])
    } finally {
      dispose()
      page.remove()
      window.removeEventListener('error', sawError)
      window.removeEventListener('unhandledrejection', sawRejection)
    }
  })
})
