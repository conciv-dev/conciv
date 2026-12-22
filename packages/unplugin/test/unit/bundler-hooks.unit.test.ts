import {join} from 'node:path'
import {describe} from 'vitest'
import conciv from '../../src/vite.js'
import {test} from '../utils/unplugin-test.js'

describe('the bundler hooks a plugin declares in its definition', () => {
  test('a declared transform changes a module the app loads, and a declared resolveId and load answer for a module that is not on disk', async ({
    project,
    serve,
    expect,
  }) => {
    const root = project('app')
    const plugin = join(import.meta.dirname, '..', 'fixtures', 'plugins', 'bundler-hooks-plugin')
    const server = await serve({
      root,
      mode: 'test',
      oxc: {jsx: {runtime: 'classic'}},
      plugins: [conciv({plugins: [plugin], homeDir: join(root, 'home')})],
    })
    const [local] = server.resolvedUrls?.local ?? []

    const greeting = await (await fetch(new URL('/src/greeting.js', local))).text()

    expect(greeting).toContain("greeting = 'Welcome to the shop'")
    expect(greeting).toContain("declaredStamp = 'the declared transform ran'")

    const virtual = await server.transformRequest('virtual:declared')

    expect(virtual?.code).toContain("declaredGreeting = 'from the declaration'")
  })
})
