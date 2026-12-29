import {describe, expect, it} from 'vitest'
import interLatinVariable from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url'
import {createFaceProbe} from '../../src/page/faces.js'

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
