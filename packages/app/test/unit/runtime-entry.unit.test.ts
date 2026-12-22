import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {describe, expect, test} from 'vitest'

describe('the widget carries the page plugin\u2019s own halves, not a re-bundled copy of them', () => {
  test('each half the host page loads is byte-identical to the file the page plugin built, and carries no import', () => {
    const halves = [
      {name: 'runtime-entry.js', specifier: '@internal/plugin-page/runtime-entry'},
      {name: 'runtime-entry.inline.js', specifier: '@internal/plugin-page/runtime-entry-inline'},
    ]

    for (const half of halves) {
      const carried = readFileSync(fileURLToPath(new URL(`../../dist/${half.name}`, import.meta.url)))
      const built = readFileSync(fileURLToPath(import.meta.resolve(half.specifier)))

      expect(carried.equals(built)).toBe(true)
      expect(carried.toString('utf8')).not.toMatch(/^\s*import[ {(]|require\(/mu)
    }
  })
})
