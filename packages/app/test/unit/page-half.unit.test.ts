import {existsSync, readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {bundlerArtefacts, pageHalfArtefacts} from '@conciv/types/plugin-layout'
import {describe, expect, test} from 'vitest'

describe('the halves of the built-in page plugin that the widget emits beside itself', () => {
  const emitted = (name: string) => fileURLToPath(new URL(`../../dist/${name}`, import.meta.url))

  const half = (name: string) => readFileSync(emitted(name), 'utf8')

  test('each half is self-contained, importing nothing, and the bundler half stays out', () => {
    for (const name of Object.values(pageHalfArtefacts)) expect(half(name)).not.toMatch(/^\s*import[ {(]|require\(/mu)

    expect(existsSync(emitted(bundlerArtefacts.bundlerHalf))).toBe(false)
  })
})
