import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {bundlerArtefacts} from '@conciv/types/plugin-layout'
import {describe, expect, test} from 'vitest'

describe('the widget carries the page plugin\u2019s own halves, not a re-bundled copy of them', () => {
  const SIBLING = `./${bundlerArtefacts.pageHalfShared}`

  const pageHalf = (name: string) =>
    fileURLToPath(new URL(name, import.meta.resolve('@internal/plugin-page/package.json')))

  const carriedHalf = (name: string) => {
    const carried = readFileSync(fileURLToPath(new URL(`../../dist/${name}`, import.meta.url)))

    expect(carried.equals(readFileSync(pageHalf(`dist/${name}`)))).toBe(true)

    return carried.toString('utf8')
  }

  test('each half the host page loads is byte-identical to the file the page plugin built, and imports nothing but its own sibling', () => {
    const imports = (half: string) => [...half.matchAll(/^\s*import[ {(][^\n]*/gmu)].map((found) => found[0])

    expect(imports(carriedHalf(bundlerArtefacts.pageHalf))).toEqual([expect.stringContaining(SIBLING)])

    for (const name of [bundlerArtefacts.pageHalfShared, bundlerArtefacts.pageHalfInline]) {
      const half = carriedHalf(name)

      expect(half).not.toMatch(/^\s*import[ {(]|require\(/mu)
    }
  })
})
