// @vitest-environment node
import {describe, expect, it} from 'vitest'
import {pageHooksSource} from '../../src/split/analyse.js'

describe('what the half carries of the definition it was lifted from', () => {
  const half = (module: string, injected: string) =>
    pageHooksSource(
      [
        "import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api/effect'",
        module,
        '',
        `export default Plugin.define({id: 'probe', hooks: defineBundlerHook((ctx) => ctx.inject(${injected}))})`,
        '',
      ].join('\n'),
      {lang: 'ts', id: 'probe'},
    )

  it('leaves behind a module-level call to an engine-only import the injected function never reaches', () => {
    const built = half(["import {readFile} from 'node:fs'", "readFile('a', () => {})"].join('\n'), '() => void 0')

    expect(built).toBeDefined()
    expect(built).not.toContain('node:fs')
    expect(built).not.toContain('readFile')
  })

  it('declares an enum the injected function reaches', () => {
    const built = half(['enum Flag {', '  On = 1,', '}'].join('\n'), '() => void console.log(Flag.On)')

    expect(built).toContain('Flag')
    expect(built).toMatch(/Flag\[|enum Flag|var Flag/u)
  })

  it('declares a runtime namespace the injected function reaches', () => {
    const built = half(
      ['namespace Area {', "  export const size = 'wide'", '}'].join('\n'),
      '() => void console.log(Area.size)',
    )

    expect(built).toContain('Area')
    expect(built).toContain('wide')
  })

  it('keeps a value import the injected function reaches and drops a type-only one beside it', () => {
    const built = half(
      ["import type {Stats} from 'node:fs'", "import {marker} from './marker.js'"].join('\n'),
      '() => void marker()',
    )

    expect(built).toContain('./marker.js')
    expect(built).not.toContain('Stats')
    expect(built).not.toContain('node:fs')
  })

  it('lifts the module binding, not a local of the same name shadowing it', () => {
    const built = half("const label = 'module-label'", "() => void ((other) => other)(((label) => label + 'x')(label))")

    expect(built).toContain('module-label')
  })
})
