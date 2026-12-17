import {describe, expect, test} from 'vitest'
import {viewportErrors} from '../../src/errors/errors.js'

describe('the runtime where there is no document', () => {
  test('it imports in node, and install reports the catalog error rather than a ReferenceError', async () => {
    const runtime = await import('../../src/runtime.js')

    expect(typeof runtime.install).toBe('function')

    let thrown: unknown
    try {
      runtime.install()
    } catch (error) {
      thrown = error
    }

    expect(thrown).not.toBeInstanceOf(ReferenceError)
    expect(thrown).toMatchObject({
      code: viewportErrors.NO_RUNTIME.code,
      message: 'The page is not running the viewport runtime',
      fix: 'Reload the tab so the page picks up the viewport runtime, then try again.',
    })
  })
})
