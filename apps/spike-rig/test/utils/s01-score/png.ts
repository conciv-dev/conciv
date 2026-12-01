import {PNG} from 'pngjs'
import {VIEWPORT_HEIGHT, VIEWPORT_WIDTH} from '../../../src/s01/score/limits.js'

export function pageWithBlackRows(blackRows: number): Uint8Array {
  const png = new PNG({width: VIEWPORT_WIDTH, height: VIEWPORT_HEIGHT})
  for (let y = 0; y < VIEWPORT_HEIGHT; y++) {
    for (let x = 0; x < VIEWPORT_WIDTH; x++) {
      const at = (y * VIEWPORT_WIDTH + x) * 4
      const shade = y < blackRows ? 0 : 255
      png.data[at] = shade
      png.data[at + 1] = shade
      png.data[at + 2] = shade
      png.data[at + 3] = 255
    }
  }
  return PNG.sync.write(png)
}
