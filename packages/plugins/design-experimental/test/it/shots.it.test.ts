import {Buffer} from 'node:buffer'
import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {designErrors} from '../../src/errors/errors.js'
import type {FigmaApi} from '../../src/figma/figma-api.js'
import {readPngSize, type Shot} from '../../src/model/shot.js'
import {figmaShoot, FIGMA_REST_DOOR} from '../../src/shots/design-shots.js'
import {pageShots, type PageDoor} from '../../src/shots/page-shots.js'
import {ONE_PIXEL_PNG, openShotTab, SHOT_DEADLINE, SHOT_PAGE, SHOT_REGION, SHOT_SESSION} from '../utils/shots.js'

describe('a region of the page, as the browser rendered it', () => {
  const RETINA = 2

  const door = (): PageDoor => ({
    byId: openShotTab,
    operate: (input) =>
      Effect.succeed({
        image: ONE_PIXEL_PNG,
        scale: input.input.scale ?? RETINA,
        devicePixelRatio: RETINA,
      }),
  })

  it('comes back as the PNG bytes of that region, with the scale it was taken at and the ratio the page renders at', async () => {
    const shot = await Effect.runPromise(
      pageShots(door())
        .read({session: SHOT_SESSION, page: SHOT_PAGE, key: SHOT_REGION, scale: null, deadline: SHOT_DEADLINE})
        .pipe(Effect.orDie),
    )

    expect(shot.bytes.length).toBeGreaterThan(0)
    expect(readPngSize(shot.bytes)).toEqual({width: 1, height: 1})
    expect(shot.scale).toBe(RETINA)
    expect(shot.devicePixelRatio).toBe(RETINA)
  })
})

describe('a region of a page that is no longer open', () => {
  const gone = (): PageDoor => ({
    byId: () => Effect.fail(designErrors.PAGE_GONE({page: SHOT_PAGE.tab})),
    operate: () => Effect.succeed({image: '', scale: 1, devicePixelRatio: 1}),
  })

  it('is reported as a page that is gone, and no image comes back for it', async () => {
    const failure = await Effect.runPromise(
      Effect.flip(
        pageShots(gone()).read({
          session: SHOT_SESSION,
          page: SHOT_PAGE,
          key: SHOT_REGION,
          scale: null,
          deadline: SHOT_DEADLINE,
        }),
      ),
    )

    expect(designErrors.PAGE_GONE.is(failure)).toBe(true)
    expect(failure.message).toContain(SHOT_PAGE.tab)
  })
})

describe('a design node, as Figma renders it', () => {
  const DESIGN = {file: 'FILE', node: '1:2'}

  const ASKED = 2

  const exported = (scale: number): Shot => {
    const bytes = new Uint8Array(Buffer.from(ONE_PIXEL_PNG, 'base64'))
    return {bytes, width: 1, height: 1, scale}
  }

  const exporting = (): FigmaApi => ({
    version: () => Effect.succeed(null),
    nodes: () => Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: DESIGN.file})),
    image: (_ref, scale) => Effect.succeed(exported(scale)),
  })

  const refusing = (): FigmaApi => ({
    version: () => Effect.succeed(null),
    nodes: () => Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: DESIGN.file})),
    image: (ref) => Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: `${ref.file}/${ref.node}: no image endpoint`})),
  })

  it('comes back as PNG bytes at the scale it was asked for, and names that scale', async () => {
    const served = await Effect.runPromise(
      figmaShoot(exporting())({ref: DESIGN, scale: ASKED, statedWidth: null, deadline: SHOT_DEADLINE}),
    )

    expect(served).toMatchObject({shot: {width: 1, height: 1, scale: ASKED}})
    expect('shot' in served ? served.shot.bytes.length : 0).toBeGreaterThan(0)
  })

  it('is stated unreached, with the door named and the reason it gave, when that door cannot export it', async () => {
    const refused = await Effect.runPromise(
      figmaShoot(refusing())({ref: DESIGN, scale: ASKED, statedWidth: null, deadline: SHOT_DEADLINE}),
    )

    expect(refused).toEqual({
      unreached: {door: FIGMA_REST_DOOR, reason: expect.stringContaining('no image endpoint')},
    })
    expect('shot' in refused).toBe(false)
  })
})
