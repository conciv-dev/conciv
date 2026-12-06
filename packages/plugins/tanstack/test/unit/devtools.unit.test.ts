import {join} from 'node:path'
import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {devtoolsHooks} from '../../src/devtools.js'

describe("the host's floating TanStack devtools render through conciv's wrapper", () => {
  const root = join(import.meta.dirname, '..', 'fixtures', 'host-app')
  const hooks = devtoolsHooks(root)
  const wrapper = (name: string) => `\0virtual:conciv-tanstack-devtools/wrapper/${name}`

  it.for<[string, string, string | undefined, string | null]>([
    [
      'a host import of the router devtools gets the wrapper module',
      '@tanstack/react-router-devtools',
      join(root, 'src', 'routes', '__root.tsx'),
      wrapper('router'),
    ],
    [
      'a host import of the query devtools gets the wrapper module',
      '@tanstack/react-query-devtools',
      join(root, 'src', 'main.tsx?v=1'),
      wrapper('query'),
    ],
    [
      'a host import of the unified devtools gets the wrapper module',
      '@tanstack/react-devtools',
      join(root, 'main.tsx'),
      wrapper('unified'),
    ],
    ['a package a plugin claims gets the wrapper module', '@tanstack/react-devtools', undefined, wrapper('unified')],
    [
      "the wrapper's own import resolves from the host's root",
      '@tanstack/react-router-devtools',
      wrapper('router'),
      null,
    ],
    [
      'a workspace package inside the host imports its own devtools, left alone',
      '@tanstack/react-query-devtools',
      join(root, 'packages', 'ui', 'src', 'devtools.tsx'),
      null,
    ],
    [
      'a file outside the host imports the devtools, left alone',
      '@tanstack/react-router-devtools',
      join(root, '..', 'shared', 'devtools.tsx'),
      null,
    ],
    ['another package is left alone', '@tanstack/react-router', join(root, 'src', 'main.tsx'), null],
  ])('%s', async ([, id, importer, resolved]) => {
    expect(await Effect.runPromise(hooks.resolveId(id, importer))).toBe(resolved)
    if (resolved === null) return
    const built = await Effect.runPromise(hooks.load(resolved))
    expect(built).toContain(`from "${id}"`)
    expect(built).toContain('from "react"')
    expect(built).not.toMatch(/from "\.\.?\//)
  })
})
