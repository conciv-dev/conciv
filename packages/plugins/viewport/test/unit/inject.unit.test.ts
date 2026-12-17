import {describe, expect, test} from 'vitest'
import {RESOLVED_RUNTIME_ID, RUNTIME_ID, claims, withRuntimeImport} from '../../src/inject.js'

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
