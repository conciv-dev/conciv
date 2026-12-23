import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {describe, expect, test} from 'vitest'

describe('the hooks entry the host page loads before its own modules', () => {
  test('it is one self-contained file with no import of its own, and carries no Solid, Effect, zod or plugin API', () => {
    const entry = readFileSync(fileURLToPath(new URL('../../dist/runtime-entry.js', import.meta.url)), 'utf8')
    const bundled = [...entry.matchAll(/^\/\/ (\S+)$/gm)].map((match) => match[1] ?? '')

    expect(bundled.filter((source) => source.includes('/node_modules/'))).not.toEqual([])
    expect(bundled.filter((source) => source.endsWith('__conciv-page-hooks.tsx'))).not.toEqual([])

    expect([...entry.matchAll(/(?:^|[;{}\s])import\s*[("'{*]/g)].map((match) => match[0])).toEqual([])
    expect(
      [...entry.matchAll(/(?:^|[;{}\s])(?:import|export)\s[^;]*?\bfrom\s*["']/g)].map((match) => match[0]),
    ).toEqual([])
    expect([...entry.matchAll(/\brequire\s*\(/g)].map((match) => match[0])).toEqual([])

    expect(
      bundled.filter((source) => /node_modules\/(solid-js|effect|zod)\/|@conciv\/[\w-]+\/(dist|src)\//.test(source)),
    ).toEqual([])
  })
})
