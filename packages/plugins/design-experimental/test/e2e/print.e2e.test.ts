import {describe, expect, test} from 'vitest'
import {establishIntervals} from '../../src/page/intervals.js'
import {createMirrorSlot, openMirror, releaseMirror} from '../../src/page/mirror.js'
import {printStructure} from '../../src/page/print.js'

describe('the print a boundary search compares is the page structure, not its geometry', () => {
  const PAGE = `<!doctype html><html><head><style>
  body { margin: 0; font: 16px/20px sans-serif }
  .row { display: flex; flex-wrap: wrap; gap: 0 }
  .badge { width: 280px; height: 24px }
  .note { display: block }
  @media (min-width: 700px) { .note { display: none } }
</style></head><body>
  <div class="row"><span class="badge">one</span><span class="badge">two</span><span class="badge">three</span></div>
  <p class="note">Spring sale</p>
</body></html>`

  test('two widths a pixel apart with nothing reflowed print the same, a flex row that wraps prints differently, and a media query that drops an element is found at the pixel the stylesheet states', async () => {
    const signal = new AbortController().signal
    const slot = createMirrorSlot()
    const route = URL.createObjectURL(new Blob([PAGE], {type: 'text/html'}))
    const live = document.documentElement.clientWidth

    try {
      const print = async (width: number): Promise<string | null> => {
        const served = await openMirror({slot, route, width, height: 800, signal})
        return 'root' in served ? printStructure(served.root) : null
      }
      const steady = await print(1200)
      const nextPixel = await print(1201)
      const oneRow = await print(1000)
      const twoRows = await print(830)
      const search = await establishIntervals({
        range: {from: 680, to: 720},
        boundaries: [700],
        budget: 16,
        print,
      })

      expect(steady).not.toBeNull()
      expect(nextPixel).toBe(steady)
      expect(twoRows).not.toBe(oneRow)
      expect(search.unestablished).toEqual([])
      expect(search.intervals.map((one) => [one.from, one.to, one.fromEdge])).toEqual([
        [680, 699, 'range'],
        [700, 720, 'declared'],
      ])
      expect(document.documentElement.clientWidth).toBe(live)
    } finally {
      releaseMirror(slot)
      URL.revokeObjectURL(route)
    }
  })
})
