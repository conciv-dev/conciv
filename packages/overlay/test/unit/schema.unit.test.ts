import {describe, expect, test} from 'vitest'
import {OP_KINDS, OverlaySchema, isSafeCss, overlayJsonSchema} from '../../src/schema.js'
import {insertOverlay, invalidOverlays, hideOps, validOverlays} from '../utils/overlay-fixtures.js'

describe('the overlay schema', () => {
  test.for([
    ...Object.entries(validOverlays).map(([name, fixture]) => [name, fixture, true] as const),
    ...Object.entries(invalidOverlays).map(([name, fixture]) => [name, fixture, false] as const),
  ])('the fixture %s', ([, fixture, accepted]) => {
    expect(OverlaySchema.safeParse(fixture).success).toBe(accepted)
  })

  test('the valid fixtures use every op kind', () => {
    const used = new Set(
      Object.values(validOverlays).flatMap((fixture) => {
        const parsed = OverlaySchema.safeParse(fixture)
        return parsed.success ? parsed.data.ops.map((op) => op.kind) : []
      }),
    )
    expect([...used].toSorted()).toEqual([...OP_KINDS].toSorted())
  })

  test.for([
    ['exactly 200 ops', {v: 1, ops: hideOps(200)}, true],
    ['201 ops', {v: 1, ops: hideOps(201)}, false],
    ['css of exactly 65536 bytes', {v: 1, css: `.a{}${' '.repeat(65532)}`, ops: []}, true],
    ['css of 65537 bytes', {v: 1, css: `.a{}${' '.repeat(65533)}`, ops: []}, false],
    ['css whose multi-byte text passes 65536 bytes', {v: 1, css: 'é'.repeat(32769), ops: []}, false],
    ['html of exactly 51200 bytes', insertOverlay(1, 51200), true],
    ['html of 51201 bytes', insertOverlay(1, 51201), false],
    ['six inserts that pass the 256 KB overlay cap', insertOverlay(6, 51200), false],
  ] as const)('the size cap: %s', ([, overlay, accepted]) => {
    expect(OverlaySchema.safeParse(overlay).success).toBe(accepted)
  })

  test.for([
    ['plain rules', '.a{color:red}', true],
    ['a data url', '.a{background:url("data:image/png;base64,AAAA")}', true],
    ['an unquoted data url', '.a{background:url(data:image/png;base64,AAAA)}', true],
    ['an import', '@import "a.css";', false],
    ['an upper-case import', '@IMPORT url(data:text/css,a{})', false],
    ['an escaped import', '@\\69mport "a.css";', false],
    ['a remote url', '.a{background:url(https://x.test/a.png)}', false],
    ['a relative url', '.a{background:url(/a.png)}', false],
    ['an escaped url function', '.a{background:\\75rl(https://x.test/a.png)}', false],
    ['an image-set', '.a{background:image-set("https://x.test/a.png" 1x)}', false],
    ['a webkit image-set', '.a{background:-webkit-image-set("a.png" 1x)}', false],
    ['an expression', '.a{width:expression(alert(1))}', false],
    ['an unterminated comment chain', `/*${'a/*'.repeat(50000)}`, true],
    ['an unterminated comment chain hiding an import', `/*${'a/*'.repeat(50000)} @import "a.css";`, false],
  ] as const)('the css rule: %s', ([, css, accepted]) => {
    const started = performance.now()
    const verdict = isSafeCss(css)
    expect(performance.now() - started).toBeLessThan(200)
    expect(verdict).toBe(accepted)
  })

  test('the json schema export describes an object with the version literal', () => {
    expect(overlayJsonSchema).toMatchObject({type: 'object', properties: {v: {const: 1}}})
  })
})
