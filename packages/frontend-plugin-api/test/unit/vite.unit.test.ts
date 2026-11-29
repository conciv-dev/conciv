// @vitest-environment node
import path from 'node:path'
import {fileURLToPath} from 'node:url'
import {build} from 'vite'
import {describe, expect, it} from 'vitest'
import {buildExperimental, experimental} from '../../src/vite.js'

describe('building a plugin', () => {
  it('the browser part builds to a CommonJS entry with its declarations and manifest, a chunk per lazy import, and Solid left to the app, on disk or in memory', async () => {
    const root = fileURLToPath(new URL('../fixtures/bundles/panel-plugin', import.meta.url))
    const output = await build({
      root,
      configFile: false,
      logLevel: 'silent',
      plugins: experimental(),
      build: {write: false},
    })

    expect(output).toMatchObject([
      {
        output: expect.arrayContaining([
          expect.objectContaining({
            type: 'chunk',
            fileName: 'plugin-experimental.cjs',
            isEntry: true,
            imports: expect.arrayContaining(['solid-js/web']),
          }),
          expect.objectContaining({
            type: 'chunk',
            fileName: expect.stringMatching(/^lazy-panel-.+\.cjs$/),
            isDynamicEntry: true,
          }),
          expect.objectContaining({type: 'asset', fileName: 'plugin-experimental.d.cts'}),
          expect.objectContaining({type: 'asset', fileName: 'plugin-experimental.cjs.manifest.json'}),
        ]),
      },
    ])

    const entry = path.join(root, 'src/plugin-experimental.tsx')
    const read: string[] = []
    expect(await buildExperimental(entry, (file) => read.push(file))).toMatchObject({
      code: expect.stringContaining('solid-js/web'),
      chunks: [{file: expect.stringMatching(/^lazy-panel-.+\.cjs$/), code: expect.any(String), imports: []}],
      start: [],
    })
    expect(read).toEqual(expect.arrayContaining([entry, path.join(root, 'src/lazy-panel.tsx')]))
  })

  it('a browser part that bundles its own copy of effect fails the build and names the modules the app provides', async () => {
    await expect(
      build({
        root: fileURLToPath(new URL('../fixtures/bundles/bundles-effect', import.meta.url)),
        configFile: false,
        logLevel: 'silent',
        plugins: experimental(),
        build: {write: false},
      }),
    ).rejects.toThrow(
      'effect/Schema is not a module the conciv app provides to plugins: effect, @conciv/frontend-plugin-api, @conciv/protocol/schema/rpc, zod, @conciv/errors, solid-js, solid-js/web, solid-js/store, @conciv/client, @conciv/frontend-plugin-api/page, @conciv/frontend-plugin-api/grab',
    )
  })
})
