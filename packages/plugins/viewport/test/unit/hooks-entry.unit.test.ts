import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {bundlerArtefacts, bundlerSpecifier} from '@conciv/types/plugin-layout'
import {describe, expect, test} from 'vitest'

describe('the hooks entry the host page loads before its own modules', () => {
  const half = (name: string) => readFileSync(fileURLToPath(new URL(`../../dist/${name}`, import.meta.url)), 'utf8')

  const bundledSources = (code: string) => [...code.matchAll(/^\/\/ (\S+)$/gm)].map((match) => match[1] ?? '')

  const specifiers = (code: string) =>
    [...code.matchAll(/(?:^|[;{}\s])(?:import|export)\s[^;]*?\bfrom\s*["']([^"']+)["']/g)].map(
      (match) => match[1] ?? '',
    )

  test('it imports nothing but the sibling holding what it reaches, and neither file carries Solid, Effect, zod or a plugin API', () => {
    const entry = half(bundlerArtefacts.pageHalf)
    const shared = half(bundlerArtefacts.pageHalfShared)
    const bundled = bundledSources(shared)

    expect(bundled.filter((source) => source.includes('/node_modules/'))).not.toEqual([])
    expect(bundledSources(entry).filter((source) => source.endsWith('__conciv-page-hooks.tsx'))).not.toEqual([])

    expect(specifiers(entry)).toEqual([bundlerSpecifier('pageHalfShared')])
    expect(specifiers(shared)).toEqual([])
    expect([...shared.matchAll(/(?:^|[;{}\s])import\s*[("'{*]/g)].map((match) => match[0])).toEqual([])

    for (const code of [entry, shared])
      expect([...code.matchAll(/\brequire\s*\(/g)].map((match) => match[0])).toEqual([])

    expect(
      bundled.filter((source) => /node_modules\/(solid-js|effect|zod)\/|@conciv\/[\w-]+\/(dist|src)\//.test(source)),
    ).toEqual([])
  })
})
