import {createRoot} from 'solid-js'
import {describe, expect, it} from 'vitest'
import {createEscapes} from '../../src/page/escapes.js'
import {followLivePage, type LiveReading} from '../../src/overlay/browser/live-page.js'

describe('the design overlay follows the page it draws on, not only the window around it', () => {
  const ABOVE = 'above'

  const BELOW = 'below'

  const SITE = 'test/e2e/live-page-follows.e2e.test.ts:1:1'

  const ROW_HEIGHT = 40

  const GROWN_HEIGHT = 120

  const GROWTH = GROWN_HEIGHT - ROW_HEIGHT

  const GROWTH_MS = 60

  const QUIET_ATTRIBUTES: readonly string[] = ['data-one', 'data-two', 'data-three', 'data-four', 'data-five']

  const NONE = 0

  const ONE_READING = 1

  const stamped = (key: string): HTMLElement => {
    const element = document.createElement('div')
    element.setAttribute('data-conciv-key', key)
    element.setAttribute('data-conciv-site', SITE)
    element.style.height = `${ROW_HEIGHT}px`
    return element
  }

  const readBox = (readings: readonly LiveReading[], key: string) => readings.at(-1)?.rects.get(`/${key}`)

  it('moves a box when the page reflows under it, and writes nothing when a change moves nothing', async () => {
    const page = document.createElement('section')
    const above = stamped(ABOVE)
    const below = stamped(BELOW)
    page.append(above, below)

    const escapes = createEscapes({log: {error: () => undefined}, action: 'design-boxes'})
    const readings: LiveReading[] = []
    const dispose = createRoot((disposeRoot) => {
      followLivePage({root: document.body, wrote: (reading) => readings.push(reading), escapes})
      return disposeRoot
    })
    document.body.append(page)

    try {
      await expect.poll(() => readBox(readings, BELOW)?.h).toBe(ROW_HEIGHT)
      const settledAt = readBox(readings, BELOW)?.y ?? NONE

      void above.animate([{height: `${ROW_HEIGHT}px`}, {height: `${GROWN_HEIGHT}px`}], {
        duration: GROWTH_MS,
        fill: 'forwards',
      })

      await expect.poll(() => readBox(readings, BELOW)?.y).toBe(settledAt + GROWTH)

      const written = readings.length
      for (const quiet of QUIET_ATTRIBUTES) below.setAttribute(quiet, 'set')
      below.style.height = `${GROWN_HEIGHT}px`

      await expect.poll(() => readBox(readings, BELOW)?.h).toBe(GROWN_HEIGHT)
      expect(readings.length).toBe(written + ONE_READING)
    } finally {
      dispose()
      page.remove()
    }
  })
})
