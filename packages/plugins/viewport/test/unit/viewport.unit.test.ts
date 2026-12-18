import {describe, expect, test} from 'vitest'
import {RESOLVED_RUNTIME_ID, RUNTIME_ID, claims, withRuntimeImport} from '../../src/inject.js'
import {asProbeQuery, literalUnits, rewriteQuery, rewriteSizes, rewriteUnits, sizeish} from '../../src/rewrite.js'
import {initial, transition} from '../../src/viewport-machine.js'
import {viewportErrors} from '../../src/errors/errors.js'

describe('the css rewriters', () => {
  const matches = (leaf: string) => leaf.includes('max-width: 600px')

  test('each size leaf becomes a constant, every non-size part stays live, and a device feature is asked as its non-device twin', () => {
    expect(rewriteQuery('(max-width: 600px)', matches)).toBe('(width >= 0px)')
    expect(rewriteQuery('(min-width: 900px)', matches)).toBe('(width < 0px)')
    expect(rewriteQuery('print', matches)).toBe('print')
    expect(rewriteQuery('(prefers-color-scheme: dark)', matches)).toBe('(prefers-color-scheme: dark)')
    expect(rewriteQuery('screen and (max-width: 600px) and (hover: hover)', matches)).toBe(
      'screen and (width >= 0px) and (hover: hover)',
    )
    expect(rewriteQuery('not all and (max-width: 600px)', matches)).toBe('not all and (width >= 0px)')
    expect(rewriteQuery('(max-width: 600px), (prefers-reduced-motion: reduce)', matches)).toBe(
      '(width >= 0px), (prefers-reduced-motion: reduce)',
    )
    expect(rewriteQuery('((max-width: 600px) or (orientation: landscape))', matches)).toBe(
      '((width >= 0px) or (width < 0px))',
    )
    expect(rewriteQuery('(not ((max-width: 600px) and (orientation: portrait)))', matches)).toBe(
      '(not ((width >= 0px) and (width < 0px)))',
    )
    expect(rewriteQuery('junk ((', matches)).toBe('junk ((')
    expect(asProbeQuery('(min-device-width: 700px)')).toBe('(min-width: 700px)')
    expect(asProbeQuery('(-webkit-device-pixel-ratio: 2)')).toBe('(-webkit-device-pixel-ratio: 2)')
    expect(sizeish('(min-device-width: 700px)')).toBe(true)
    expect(sizeish('(prefers-color-scheme: dark)')).toBe(false)
  })

  test('a declaration keeps a variable so it follows the frame; an attribute gets literal pixels', () => {
    expect(rewriteUnits('width: 50vw')).toBe('width: calc(50 * var(--conciv-vw, 1vw))')
    expect(rewriteUnits('background: url(a-50vw.png)')).toBe('background: url(a-50vw.png)')
    expect(rewriteUnits('height: 100dvh')).toBe('height: calc(100 * var(--conciv-vh, 1vh))')
    expect(rewriteUnits('content: "50vw"')).toBe('content: "50vw"')
    expect(rewriteUnits('width: 1.5e2vw')).toBe('width: calc(150 * var(--conciv-vw, 1vw))')
    expect(rewriteUnits('width: 50VW')).toBe('width: calc(50 * var(--conciv-vw, 1vw))')
    expect(literalUnits('50vw', {width: 390, height: 844})).toBe('195px')
    expect(literalUnits('10vmin 10vmax', {width: 390, height: 844})).toBe('39px 84.4px')
    expect(rewriteSizes('(max-width: 600px) 100vw, 50vw', matches, {width: 390, height: 844})).toBe(
      '(width >= 0px) 390px, 195px',
    )
  })
})

describe('the viewport state machine', () => {
  test('a second request supersedes the first, and the first answer is dropped when it lands late', () => {
    const first = transition(initial, {type: 'requested', size: {width: 390, height: 844}})
    expect(first.effects).toEqual([{type: 'apply', attempt: 1, size: {width: 390, height: 844}}])
    const second = transition(first.state, {type: 'requested', size: {width: 1280, height: 800}})
    expect(second.effects).toEqual([{type: 'apply', attempt: 2, size: {width: 1280, height: 800}}])
    expect(transition(second.state, {type: 'applied', attempt: 1, size: {width: 390, height: 844}})).toEqual({
      state: second.state,
      effects: [],
    })
    expect(
      transition(second.state, {type: 'applied', attempt: 2, size: {width: 1280, height: 800}}).state,
    ).toMatchObject({status: 'on', size: {width: 1280, height: 800}})
  })

  test('a failure reports and returns to off, turning it off clears the page and lands in off, an off page is not asked to clear again, and disposed absorbs everything after it', () => {
    const applying = transition(initial, {type: 'requested', size: {width: 390, height: 844}})
    const failed = transition(applying.state, {type: 'failed', attempt: 1, error: 'NO_RUNTIME'})
    expect(failed.state.status).toBe('off')
    expect(failed.effects).toEqual([{type: 'report-failed', error: 'NO_RUNTIME'}])
    const reapplying = transition(failed.state, {type: 'requested', size: {width: 390, height: 844}})
    const on = transition(reapplying.state, {type: 'applied', attempt: 2, size: {width: 390, height: 844}})
    const clearing = transition(on.state, {type: 'requested', size: null})
    const clearFailed = transition(clearing.state, {type: 'failed', attempt: 3, error: 'PAGE'})
    expect(clearFailed.state).toEqual({status: 'on', attempt: 3, size: {width: 390, height: 844}})
    expect(clearFailed.effects).toEqual([{type: 'report-failed', error: 'PAGE'}])
    const clearingAgain = transition(clearFailed.state, {type: 'requested', size: null})
    expect(clearingAgain.effects).toEqual([{type: 'clear', attempt: 4}])
    expect(clearingAgain.state.status).toBe('clearing')
    const off = transition(clearingAgain.state, {type: 'applied', attempt: 4, size: null})
    expect(off).toEqual({state: {status: 'off', attempt: 4}, effects: []})
    expect(transition(off.state, {type: 'requested', size: null})).toEqual({state: off.state, effects: []})
    const disposed = transition(clearFailed.state, {type: 'disposed'})
    expect(transition(disposed.state, {type: 'requested', size: {width: 390, height: 844}})).toEqual({
      state: disposed.state,
      effects: [],
    })
  })
})

describe('the runtime reaches the page as a prepended import', () => {
  test('it prepends its import to an app module once, and leaves its own module and non-app ids alone', () => {
    expect(withRuntimeImport('export const a = 1')).toBe(`import ${JSON.stringify(RUNTIME_ID)}\nexport const a = 1`)
    expect(withRuntimeImport(withRuntimeImport('export const a = 1'))).toBe(withRuntimeImport('export const a = 1'))
    expect(withRuntimeImport("'use client'\nexport const a = 1")).toBe(
      `'use client'\nimport ${JSON.stringify(RUNTIME_ID)}\nexport const a = 1`,
    )
    expect(withRuntimeImport(withRuntimeImport("'use client'\nexport const a = 1"))).toBe(
      withRuntimeImport("'use client'\nexport const a = 1"),
    )
    expect(claims('/src/main.tsx')).toBe(true)
    expect(claims('/src/main.tsx?v=1')).toBe(true)
    expect(claims(RUNTIME_ID)).toBe(false)
    expect(claims(RESOLVED_RUNTIME_ID)).toBe(false)
    expect(claims('/src/app.css')).toBe(false)
  })
})

describe('the runtime where there is no document', () => {
  test('the injected entry installs nothing, and install reports the catalog error rather than a ReferenceError', async () => {
    const entry = await import('../../src/runtime-entry.js')

    expect(entry).toBeDefined()
    expect(Object.hasOwn(globalThis, '__concivViewport')).toBe(false)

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
