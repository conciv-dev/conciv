import {describe, expect, it} from 'vitest'
import {createFaceProbe, familiesLeftUndrawn} from '../../src/page/faces.js'
import interLatinVariable from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url'

describe('which face drew where a document declares one', () => {
  const FAMILY = 'A Face This Test Declares'

  const DRAWN = 'A Face This Test Serves'

  const STACK = `'${FAMILY}', sans-serif`

  const DRAWN_STACK = `'${DRAWN}', sans-serif`

  const NEVER_SERVED = 'url(/a-face-this-face-test-never-serves.woff2)'

  const WHAT_THE_PIXELS_SHOW =
    'a face this document declares and nothing has drawn rests at status unloaded and paints nothing: the glyphs here are the fallback, and calling it the face that drew reports a typeface agreement the pixels contradict'

  const WHAT_A_SERVED_FACE_DRAWS =
    'a face this document declares and the browser has loaded is the face that drew these glyphs, and a reading of anything else here calls the page absent of a face it ships'

  const ON_ITS_WAY = 'only a face still loading leaves which face drew unsettled'

  it('reads a loaded face as the face that drew, leaves a face nothing has drawn unestablished, and names it absent once it fails', async () => {
    const served = new FontFace(DRAWN, `url(${interLatinVariable})`)
    const face = new FontFace(FAMILY, NEVER_SERVED)
    document.fonts.add(served)
    document.fonts.add(face)
    try {
      await served.load()
      expect(served.status).toBe('loaded')
      expect(createFaceProbe(window)(DRAWN_STACK), WHAT_A_SERVED_FACE_DRAWS).toEqual({
        drew: 'family',
        family: DRAWN,
        absent: [],
      })
      expect(face.status).toBe('unloaded')
      expect(createFaceProbe(window)(STACK).drew, WHAT_THE_PIXELS_SHOW).toBe('unread')
      const settled = face.load().then(
        () => undefined,
        () => undefined,
      )
      expect(face.status, ON_ITS_WAY).toBe('loading')
      expect(createFaceProbe(window)(STACK).drew).toBe('unread')
      await settled
      expect(face.status).toBe('error')
      expect(createFaceProbe(window)(STACK)).toEqual({drew: 'deferred', to: 'sans-serif', absent: [FAMILY]})
    } finally {
      document.fonts.delete(face)
      document.fonts.delete(served)
    }
  })
})

describe('which faces a mirrored document could not draw with', () => {
  const SERVED = 'A Face Both Documents Serve'

  const LOST = 'A Face The Mirror Could Not Fetch'

  const UNASKED = 'A Face Nothing In The Mirror Asked For'

  const GONE = 'A Face The Mirror Never Declares'

  const NEVER_SERVED = 'url(/a-face-this-undrawn-test-never-serves.woff2)'

  const WHAT_A_FAILED_FETCH_COSTS =
    'the mirror declares this family and its fetch failed, so the mirror painted a fallback where the page painted the face, and reading the family name alone calls that agreement'

  const WHAT_AN_UNCARRIED_FACE_COSTS =
    'the page drew with a family the mirror does not declare at all, so the mirror painted a fallback there'

  const WHAT_AN_UNASKED_FACE_PROVES =
    'nothing in the mirror asked for this family, so the mirror had nothing to draw with it and names no absence: the widget the mirror strips is the ordinary reason a family rests unloaded there'

  it('names a face the mirror failed to fetch and one it never declares, and stays silent about a face nothing there asked for', async () => {
    const drewServed = new FontFace(SERVED, `url(${interLatinVariable})`)
    const askedServed = new FontFace(SERVED, `url(${interLatinVariable})`)
    const lost = new FontFace(LOST, NEVER_SERVED)
    const askedLost = new FontFace(LOST, `url(${interLatinVariable})`)
    const unasked = new FontFace(UNASKED, `url(${interLatinVariable})`)
    const askedGone = new FontFace(GONE, `url(${interLatinVariable})`)
    await Promise.all([drewServed.load(), askedServed.load(), askedLost.load(), askedGone.load()])
    await lost.load().then(
      () => undefined,
      () => undefined,
    )
    expect(lost.status).toBe('error')
    expect(unasked.status).toBe('unloaded')
    const undrawn = familiesLeftUndrawn({
      drew: [drewServed, lost, unasked],
      asked: [askedServed, askedLost, askedGone],
    })
    expect(undrawn, WHAT_A_FAILED_FETCH_COSTS).toContain(LOST)
    expect(undrawn, WHAT_AN_UNCARRIED_FACE_COSTS).toContain(GONE)
    expect(undrawn, WHAT_AN_UNASKED_FACE_PROVES).not.toContain(UNASKED)
    expect(undrawn).not.toContain(SERVED)
  })
})
