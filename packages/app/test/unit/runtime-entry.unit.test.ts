import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {describe, expect, test} from 'vitest'

describe('the widget carries the page plugin\u2019s own halves, not a re-bundled copy of them', () => {
  test('each half the host page loads is byte-identical to the file the page plugin built, and carries no import', () => {
    const pageHalf = (name: string) =>
      fileURLToPath(new URL(name, import.meta.resolve('@internal/plugin-page/package.json')))

    for (const name of ['runtime-entry.js', 'runtime-entry.inline.js']) {
      const carried = readFileSync(fileURLToPath(new URL(`../../dist/${name}`, import.meta.url)))
      const built = readFileSync(pageHalf(`dist/${name}`))

      expect(carried.equals(built)).toBe(true)
      expect(carried.toString('utf8')).not.toMatch(/^\s*import[ {(]|require\(/mu)
    }
  })
})
