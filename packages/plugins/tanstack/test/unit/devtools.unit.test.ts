import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {devtoolsHooks} from '../../src/devtools.js'

describe("the host's floating TanStack devtools render through conciv's wrapper", () => {
  const hooks = devtoolsHooks()
  const wrapper = (name: string) => `\0virtual:conciv-tanstack-devtools/wrapper/${name}`

  it.for<[string, string, string | undefined, string | null]>([
    [
      'a host import of the router devtools gets the wrapper module',
      '@tanstack/react-router-devtools',
      '/app/src/routes/__root.tsx',
      wrapper('router'),
    ],
    [
      'a host import of the query devtools gets the wrapper module',
      '@tanstack/react-query-devtools',
      '/app/src/main.tsx',
      wrapper('query'),
    ],
    [
      'a host import of the unified devtools gets the wrapper module',
      '@tanstack/react-devtools',
      '/app/src/main.tsx',
      wrapper('unified'),
    ],
    [
      "the wrapper's own import resolves from the host's root",
      '@tanstack/react-router-devtools',
      wrapper('router'),
      null,
    ],
    [
      "a panel module's import resolves from the host's root",
      '@tanstack/react-query-devtools',
      '\0virtual:conciv-tanstack-devtools/query',
      null,
    ],
    ['another package is left alone', '@tanstack/react-router', '/app/src/main.tsx', null],
  ])('%s', async ([, id, importer, resolved]) => {
    expect(await Effect.runPromise(hooks.resolveId(id, importer))).toBe(resolved)
    if (resolved === null) return
    const built = await Effect.runPromise(hooks.load(resolved))
    expect(built).toContain(`from "${id}"`)
    expect(built).toContain('from "react"')
    expect(built).not.toMatch(/from "\.\.?\//)
  })
})
