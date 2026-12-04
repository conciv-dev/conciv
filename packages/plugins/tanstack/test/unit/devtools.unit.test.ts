import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import {DEVTOOLS_SHOWN_EVENT} from '../../src/devtools-channel.js'
import {devtoolsHooks} from '../../src/devtools.js'

describe("the host's floating TanStack devtools render through conciv's wrapper", () => {
  const hooks = devtoolsHooks()
  const ownModule = '\0virtual:conciv-tanstack-devtools/button/router'

  it.for<[string, string, string | undefined, string | null, string | null]>([
    [
      'a host import of the router devtools gets the wrapper, which renders the real one only when shown',
      '@tanstack/react-router-devtools',
      '/app/src/routes/__root.tsx',
      '\0virtual:conciv-tanstack-devtools/button/router',
      'shown ? createElement(Devtools, props) : null',
    ],
    [
      'a host import of the query devtools gets the wrapper, which renders the real one only when shown',
      '@tanstack/react-query-devtools',
      '/app/src/main.tsx',
      '\0virtual:conciv-tanstack-devtools/button/query',
      'shown ? createElement(Devtools, props) : null',
    ],
    [
      'a host import of the unified devtools gets the wrapper, which hides only the trigger',
      '@tanstack/react-devtools',
      '/app/src/main.tsx',
      '\0virtual:conciv-tanstack-devtools/button/unified',
      'triggerHidden: !shown',
    ],
    ["the wrapper's own import resolves to the host's copy", '@tanstack/react-router-devtools', ownModule, null, null],
    [
      "a panel module's import resolves to the host's copy",
      '@tanstack/react-query-devtools',
      '\0virtual:conciv-tanstack-devtools/query',
      null,
      null,
    ],
    ['another package is left alone', '@tanstack/react-router', '/app/src/main.tsx', null, null],
  ])('%s', async ([, id, importer, resolved, written]) => {
    const resolvedId = await Effect.runPromise(hooks.resolveId(id, importer))
    expect(resolvedId).toBe(resolved)
    if (resolvedId === null || written === null) return
    const text = await Effect.runPromise(hooks.load(resolvedId))
    expect(text).toContain(written)
    expect(text).toContain(`export * from ${JSON.stringify(id)}`)
    expect(text).toContain('useState(null)')
    expect(text).not.toMatch(/useState\((true|false)\)/)
    expect(text).toContain(`window.addEventListener(${JSON.stringify(DEVTOOLS_SHOWN_EVENT)}`)
    expect(await Effect.runPromise(devtoolsHooks().load(resolvedId))).toBe(text)
  })
})
