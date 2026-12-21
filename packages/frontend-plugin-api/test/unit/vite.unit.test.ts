// @vitest-environment node
import {fileURLToPath} from 'node:url'
import {build} from 'vite'
import {describe, expect, it} from 'vitest'
import {experimental} from '../../src/vite.js'

describe('building a plugin', () => {
  it('the browser part builds to a CommonJS entry with its declarations and manifest, a chunk per lazy import, and Solid left to the app', async () => {
    const output = await build({
      root: fileURLToPath(new URL('../fixtures/bundles/panel-plugin', import.meta.url)),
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
  })

  it('a definition that declares hooks without an engine part to take its id from fails the build', async () => {
    await expect(
      build({
        root: fileURLToPath(new URL('../fixtures/bundles/hooks-without-id', import.meta.url)),
        configFile: false,
        logLevel: 'silent',
        plugins: experimental(),
        build: {write: false},
      }),
    ).rejects.toThrow(
      /injects hooks into the host page, so dist\/runtime-entry\.js is keyed by the id the plugin's engine part declares, and no source beside it declares one/,
    )
  })

  it('a declaration the build cannot deliver fails the build, naming the import and the property', async () => {
    const fails = (fixture: string, entry?: string) =>
      build({
        root: fileURLToPath(new URL(`../fixtures/bundles/${fixture}`, import.meta.url)),
        configFile: false,
        logLevel: 'silent',
        plugins: experimental(entry === undefined ? {} : {entry}),
        build: {write: false},
      })

    await expect(fails('hooks-node-import')).rejects.toThrow(
      'node:fs cannot be part of dist/runtime-entry.js: what hooks injects runs in the host page, where no node: module exists',
    )
    await expect(fails('hooks-wrong-key', 'src/plugin-experimental.js')).rejects.toThrow(
      "defineBundlerHook declares a plugin's bundler side, which the build splits out of hooks, so it cannot be declared as bundler",
    )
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
