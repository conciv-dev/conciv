import {describe, expect, test} from 'vitest'
import {OP_KINDS, OVERLAY_MAX_OPS, OverlaySchema, isSafeCss, overlayJsonSchema} from '../../src/schema.js'
import {hideOps, invalidOverlays as invalid, validOverlays as valid} from '../utils/overlay-fixtures.js'

describe('the overlay schema on its fixtures', () => {
  test('there are at least three of each', () => {
    expect([Object.keys(valid).length >= 3, Object.keys(invalid).length >= 3]).toEqual([true, true])
  })

  test.for(Object.entries(valid))('%s is accepted', ([, fixture]) => {
    expect(OverlaySchema.safeParse(fixture).success).toBe(true)
  })

  test.for(Object.entries(invalid))('%s is rejected', ([, fixture]) => {
    expect(OverlaySchema.safeParse(fixture).success).toBe(false)
  })

  test('the valid fixtures use every op kind', () => {
    const used = new Set(
      Object.values(valid).flatMap((fixture) => {
        const parsed = OverlaySchema.safeParse(fixture)
        return parsed.success ? parsed.data.ops.map((op) => op.kind) : []
      }),
    )
    expect([...used].toSorted()).toEqual([...OP_KINDS].toSorted())
  })
})

describe('the overlay caps', () => {
  test.for([
    ['exactly 200 ops', hideOps(OVERLAY_MAX_OPS), true],
    ['201 ops', hideOps(OVERLAY_MAX_OPS + 1), false],
  ] as const)('%s', ([, ops, accepted]) => {
    expect(OverlaySchema.safeParse({v: 1, ops}).success).toBe(accepted)
  })

  test.for([
    ['css of exactly 65536 bytes', `.a{}${' '.repeat(65532)}`, true],
    ['css of 65537 bytes', `.a{}${' '.repeat(65533)}`, false],
    ['css whose multi-byte text passes 65536 bytes', 'é'.repeat(32769), false],
  ] as const)('%s', ([, css, accepted]) => {
    expect(OverlaySchema.safeParse({v: 1, css, ops: []}).success).toBe(accepted)
  })

  test.for([
    ['html of exactly 51200 bytes', 'x'.repeat(51200), true],
    ['html of 51201 bytes', 'x'.repeat(51201), false],
  ] as const)('%s', ([, html, accepted]) => {
    const op = {id: 'add', kind: 'insert', target: {css: 'main'}, position: 'append', html}
    expect(OverlaySchema.safeParse({v: 1, ops: [op]}).success).toBe(accepted)
  })

  test('the whole overlay is capped at 256 KB', () => {
    const html = 'x'.repeat(51200)
    const ops = Array.from({length: 6}, (_, index) => ({
      id: `add-${index}`,
      kind: 'insert',
      target: {css: 'main'},
      position: 'append',
      html,
    }))
    expect(OverlaySchema.safeParse({v: 1, ops}).success).toBe(false)
  })
})

describe('the css rules', () => {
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
  ] as const)('%s', ([, css, accepted]) => {
    expect(isSafeCss(css)).toBe(accepted)
  })
})

describe('the json schema export', () => {
  test('describes an object with the version literal', () => {
    expect(overlayJsonSchema).toMatchObject({type: 'object', properties: {v: {const: 1}}})
  })
})
