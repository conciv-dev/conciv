import {existsSync, readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {bundlerArtefacts, pageHalfArtefacts} from '@conciv/types/plugin-layout'
import {describe, expect, test} from 'vitest'

describe('the halves of the built-in page plugin that the widget emits beside itself', () => {
  const emitted = (name: string) => fileURLToPath(new URL(`../../dist/${name}`, import.meta.url))

  const half = (name: string) => readFileSync(emitted(name), 'utf8')

  const imports = (code: string) => [...code.matchAll(/^\s*import[ {(][^\n]*/gmu)].map((found) => found[0])

  test('the entry imports only its own sibling, the others import nothing, and the bundler half stays out', () => {
    expect(imports(half(pageHalfArtefacts.pageHalf))).toEqual([
      expect.stringContaining(`./${pageHalfArtefacts.pageHalfShared}`),
    ])

    for (const name of [pageHalfArtefacts.pageHalfShared, pageHalfArtefacts.pageHalfInline])
      expect(half(name)).not.toMatch(/^\s*import[ {(]|require\(/mu)

    expect(existsSync(emitted(bundlerArtefacts.bundlerHalf))).toBe(false)
  })
})
