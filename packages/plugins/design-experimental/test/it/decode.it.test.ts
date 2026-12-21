import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {decodeImage} from '../../src/raster/decode.js'

describe('the bytes a page or a design hands over', () => {
  const GIF_MAGIC = [0x47, 0x49, 0x46, 0x38]

  const TRUNCATED = 8

  it('names the format it sniffed when the decoder refuses them', async () => {
    const bytes = new Uint8Array(TRUNCATED)
    bytes.set(GIF_MAGIC)
    const refused = await Effect.runPromise(decodeImage({bytes, file: 'fill.gif'}).pipe(Effect.flip))
    expect(refused.message).toContain('gif')
    expect(refused.message).toContain('fill.gif')
  })
})
