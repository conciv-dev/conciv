import {describe, expect, it} from 'vitest'
import {createFaceProbe} from '../../src/page/faces.js'

describe('which face drew where a document declares one', () => {
  const FAMILY = 'A Face This Test Declares'

  const STACK = `'${FAMILY}', sans-serif`

  const NEVER_SERVED = 'url(/a-face-this-test-never-serves.woff2)'

  const WHAT_THE_BROWSER_HAS =
    'a face this document declares and has not been asked to draw yet rests at status unloaded, and the browser draws it the moment the page asks: it is the face that drew here, and a reading of unread here calls a face the browser has one that is on its way'

  const ON_ITS_WAY = 'only a face still loading leaves which face drew unsettled'

  it('reads a declared face as the face that drew, calls it unread only while it is on its way, and names it absent once it fails', async () => {
    const face = new FontFace(FAMILY, NEVER_SERVED)
    document.fonts.add(face)
    try {
      expect(face.status).toBe('unloaded')
      expect(createFaceProbe(window)(STACK), WHAT_THE_BROWSER_HAS).toEqual({drew: 'family', family: FAMILY, absent: []})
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
    }
  })
})
