import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {bundlerArtefacts} from '@conciv/types/plugin-layout'
import {describe, expect, test} from 'vitest'

describe('the hooks entry the host page loads before its own modules', () => {
  const half = (name: string) => readFileSync(fileURLToPath(new URL(`../../dist/${name}`, import.meta.url)), 'utf8')

  const bundledSources = (code: string) => [...code.matchAll(/^\/\/ (\S+)$/gm)].map((match) => match[1] ?? '')

  test('it is one self-contained file carrying what the injected function reaches, with no import and no Solid, Effect, zod or plugin API', () => {
    const entry = half(bundlerArtefacts.pageHalf)
    const bundled = bundledSources(entry)

    expect(bundled.filter((source) => source.includes('/node_modules/'))).not.toEqual([])
    expect(bundled.filter((source) => source.endsWith('__conciv-page-hooks.tsx'))).not.toEqual([])

    expect(
      [...entry.matchAll(/(?:^|[;{}\s])(?:import|export)\s[^;]*?\bfrom\s*["']/g)].map((found) => found[0]),
    ).toEqual([])
    expect([...entry.matchAll(/\brequire\s*\(/g)].map((found) => found[0])).toEqual([])

    expect(
      bundled.filter((source) => /node_modules\/(solid-js|effect|zod)\/|@conciv\/[\w-]+\/(dist|src)\//.test(source)),
    ).toEqual([])
  })
})
