import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {devtoolsHooks} from '../../src/devtools.js'

describe("the host's floating TanStack devtools render through conciv's wrapper", () => {
  const wrapper = (name: string) => fileURLToPath(new URL(`../../dist/devtools-wrapper/${name}.js`, import.meta.url))
  const hostCopy = (spec: string) => `/app/node_modules/${spec}/index.js`
  const hooks = devtoolsHooks((spec) => Effect.succeed({id: hostCopy(spec)}))

  it.for<[string, string, string | undefined, string | null]>([
    [
      'a host import of the router devtools gets the built wrapper',
      '@tanstack/react-router-devtools',
      '/app/src/routes/__root.tsx',
      wrapper('router'),
    ],
    [
      'a host import of the query devtools gets the built wrapper',
      '@tanstack/react-query-devtools',
      '/app/src/main.tsx',
      wrapper('query'),
    ],
    [
      'a host import of the unified devtools gets the built wrapper',
      '@tanstack/react-devtools',
      '/app/src/main.tsx',
      wrapper('unified'),
    ],
    [
      "the wrapper's own import resolves to the host's copy",
      '@tanstack/react-router-devtools',
      wrapper('router'),
      hostCopy('@tanstack/react-router-devtools'),
    ],
    [
      "a panel module's import resolves to the host's copy",
      '@tanstack/react-query-devtools',
      '\0virtual:conciv-tanstack-devtools/query',
      null,
    ],
    ['another package is left alone', '@tanstack/react-router', '/app/src/main.tsx', null],
  ])('%s', async ([, id, importer, resolved]) => {
    expect(await Effect.runPromise(hooks.resolveId(id, importer))).toBe(resolved)
    if (resolved === null || !resolved.startsWith(wrapper(''))) return
    const built = await readFile(resolved, 'utf8')
    expect(built).toContain(`from "${id}"`)
    expect(built).toContain('from "react"')
  })
})
