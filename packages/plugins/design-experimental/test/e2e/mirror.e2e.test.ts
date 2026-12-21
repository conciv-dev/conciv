import {describe, expect, test} from 'vitest'
import {readCssom} from '../../src/page/cssom-reader.js'
import {readDom} from '../../src/page/dom-reader.js'
import {createMirrorSlot, openMirror, releaseMirror, type MirrorReading} from '../../src/page/mirror.js'

describe('a page is re-laid-out beside itself rather than resized under the user', () => {
  const PAGE = `<!doctype html><html><head><style>
  body { margin: 0 }
  .card { display: block }
  @media (min-width: 700px) { .card { display: flex } }
</style></head><body><div class="card">Spring sale</div></body></html>`

  const reading = (served: Awaited<ReturnType<typeof openMirror>>): MirrorReading => {
    if (!('root' in served)) throw new Error(`the mirror refused the width: ${served.reason}`)
    return served
  }

  const cardDisplay = (root: HTMLElement): string | undefined => {
    const dom = readDom({root})
    const cssom = readCssom({element: root})
    const card = dom.root.children[0]?.key ?? ''
    return cssom.byKey[card]?.properties['display']
  }

  test('one offscreen frame serves a narrow width and then a wide one, the readers read it unchanged, the live viewport never moves, and the frame is never part of what it measures', async () => {
    const signal = new AbortController().signal
    const slot = createMirrorSlot()
    const route = URL.createObjectURL(new Blob([PAGE], {type: 'text/html'}))
    const live = document.documentElement.clientWidth

    try {
      const narrow = reading(await openMirror({slot, route, width: 390, height: 800, signal}))
      const frame = slot.current?.frame
      const narrowDisplay = cardDisplay(narrow.root)
      const wide = reading(await openMirror({slot, route, width: 900, height: 800, signal}))

      expect(narrowDisplay).toBe('block')
      expect(cardDisplay(wide.root)).toBe('flex')
      expect(readDom({root: wide.root}).root.children[0]?.box.w).toBe(900)
      expect(slot.current?.frame).toBe(frame)
      expect(document.documentElement.clientWidth).toBe(live)
      expect(document.querySelector('[data-conciv-mirror]')).not.toBeNull()
      expect(Object.values(readDom({root: document.body}).byKey).some((node) => node.tag === 'iframe')).toBe(false)
      expect(wide.limits).toMatchObject({canvases: expect.any(Number), fonts: expect.any(Array)})
    } finally {
      releaseMirror(slot)
      URL.revokeObjectURL(route)
    }
  })

  test('a page that never stops changing is given up on with its reason rather than waited on forever, and is still read', async () => {
    const signal = new AbortController().signal
    const slot = createMirrorSlot()
    const restless = `<!doctype html><html><body><div class="card">Spring sale</div><script>
  setInterval(() => document.body.append(document.createElement('span')), 0)
</script></body></html>`
    const route = URL.createObjectURL(new Blob([restless], {type: 'text/html'}))

    try {
      const served = reading(await openMirror({slot, route, width: 390, height: 800, signal}))

      expect(served.limits.unsettled).toContain('never stopped changing')
      expect(readDom({root: served.root}).root.children[0]?.text).toBe('Spring sale')
    } finally {
      releaseMirror(slot)
      URL.revokeObjectURL(route)
    }
  })

  test('a document the offscreen frame may not read is refused with its reason rather than thrown', async () => {
    const signal = new AbortController().signal
    const slot = createMirrorSlot()

    try {
      const served = await openMirror({
        slot,
        route: 'data:text/html,<div class="card">Spring sale</div>',
        width: 390,
        height: 800,
        signal,
      })

      expect(served).toHaveProperty('reason')
      expect('reason' in served ? served.reason : '').toContain('offscreen frame')
    } finally {
      releaseMirror(slot)
    }
  })
})
