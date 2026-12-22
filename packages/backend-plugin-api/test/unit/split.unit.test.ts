// @vitest-environment node
import {cpSync, existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {build} from 'vite'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, it} from 'vitest'
import {experimental, pageHooks} from '../../src/vite.js'

describe('building a plugin', () => {
  const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/bundles/${name}`, import.meta.url))

  const copied = (name: string) => {
    const directory = tempDir(name)

    cpSync(fixture(name), directory, {recursive: true})

    return directory
  }

  const built = (root: string, entry?: string) =>
    build({
      root,
      configFile: false,
      logLevel: 'silent',
      plugins: experimental(entry === undefined ? {} : {entry}),
      build: {write: false},
    })

  const split = (root: string, entry = 'src/plugin.js') => pageHooks({root, entry}).closeBundle()

  it('the browser part builds to a CommonJS entry with its declarations and manifest, a chunk per lazy import, and Solid left to the app', async () => {
    const output = await build({
      root: fixture('panel-plugin'),
      configFile: false,
      logLevel: 'silent',
      plugins: experimental({entry: 'src/plugin-experimental.jsx'}),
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

  it('a declaration the build cannot deliver fails the build, naming the import and the property', async () => {
    const fails = (name: string, entry?: string) => split(fixture(name), entry)

    await expect(fails('hooks-node-import')).rejects.toThrow(
      'node:fs cannot be part of dist/runtime-entry.js: what hooks injects runs in the host page, where no node: module exists',
    )
    await expect(fails('hooks-provided-runtime')).rejects.toThrow(
      "solid-js cannot be part of dist/runtime-entry.js: the app provides one copy to every plugin, and a second copy in the host page's own graph is a second instance",
    )
    await expect(fails('hooks-wrong-key')).rejects.toThrow(
      "defineBundlerHook declares a plugin's bundler side, which the build splits out of hooks, so it cannot be declared as bundler",
    )
    await expect(fails('hooks-conditional')).rejects.toThrow(
      'may only register its hooks, one call per statement (ctx.inject(...), ctx.transform(...), ctx.resolveId(...), ctx.load(...)), so the build can prove what runs on the page: it found `if (enabled) ctx.inject(() => void install())`',
    )
    await expect(fails('hooks-local-binding')).rejects.toThrow(
      "so the build can prove what runs on the page: it found `const name = 'conciv-fixture'`",
    )
    await expect(fails('hooks-nested-inject')).rejects.toThrow(
      "every ctx.inject of defineBundlerHook must stand as its own statement in the declaration body, so the build can prove it runs: it found `ctx.inject(() => void window.dispatchEvent(new Event('conciv-fixture')))`",
    )
    await expect(fails('hooks-made-function')).rejects.toThrow(
      'ctx.inject must be handed a function written there, because the build lifts it into the page: it found `ctx.inject(makeHook())`',
    )
    await expect(fails('hooks-dynamic-enforce')).rejects.toThrow(
      'the enforce of a definition that declares hooks must be written there as a string, because the page reads it out of the half the build emits: it found `order`',
    )
    await expect(fails('hooks-unread-id')).rejects.toThrow(
      "src/plugin.js declares a plugin's engine part whose id the build cannot read, so write it there as a string literal",
    )
    await expect(fails('hooks-without-id')).rejects.toThrow(
      "src/plugin.js declares a plugin's engine part whose id the build cannot read, so write it there as a string literal",
    )
  })

  it('the half the host page loads carries every module binding the injected function reaches', async () => {
    const root = copied('hooks-module-scope')

    await split(root)

    const half = readFileSync(join(root, 'dist/runtime-entry.js'), 'utf8')

    expect(half).toContain('fallback-event')
    expect(half).toContain('computed-event')
    expect(half).toContain('loop-event')
    expect(half).toContain('param-default-event')
    expect(half).toContain('install-ran')

    const inline = readFileSync(join(root, 'dist/runtime-entry.inline.js'), 'utf8')

    expect(inline).toContain('install-ran')
    expect(inline).not.toContain('export ')
    expect(half).toContain('export ')
  })

  it('a build that no longer declares hooks drops the halves it emitted before', async () => {
    const root = copied('panel-plugin')

    mkdirSync(join(root, 'dist'), {recursive: true})
    writeFileSync(join(root, 'dist/runtime-entry.js'), 'export const definition = {}\n')
    writeFileSync(join(root, 'dist/runtime-entry.inline.js'), 'const definition = {}\n')
    writeFileSync(join(root, 'dist/bundler-hooks.js'), 'export default () => {}\n')

    await split(root, 'src/plugin.js')

    expect(existsSync(join(root, 'dist/runtime-entry.js'))).toBe(false)
    expect(existsSync(join(root, 'dist/runtime-entry.inline.js'))).toBe(false)
    expect(existsSync(join(root, 'dist/bundler-hooks.js'))).toBe(false)
  })

  it('a plugin whose engine part declares hooks loads its declarations without the setup, behind __splitSetup', async () => {
    const output = await build({
      root: fixture('hooks-module-scope'),
      configFile: false,
      logLevel: 'silent',
      plugins: experimental({entry: 'src/plugin-experimental.js', engine: 'src/plugin.js'}),
      build: {write: false},
    })

    expect(output).toMatchObject([
      {
        output: expect.arrayContaining([
          expect.objectContaining({
            type: 'chunk',
            fileName: 'plugin-experimental.cjs',
            isEntry: true,
            exports: expect.arrayContaining(['__splitSetup']),
            code: expect.not.stringContaining('setup()'),
          }),
          expect.objectContaining({type: 'chunk', isDynamicEntry: true, code: expect.stringContaining('setup()')}),
        ]),
      },
    ])
  })

  it('a browser part that bundles its own copy of effect fails the build and names the modules the app provides', async () => {
    await expect(built(fixture('bundles-effect'), 'src/plugin-experimental.js')).rejects.toThrow(
      'effect/Schema is not a module the conciv app provides to plugins: effect, @conciv/frontend-plugin-api, @conciv/protocol/schema/rpc, zod, @conciv/errors, solid-js, solid-js/web, solid-js/store, @conciv/client, @conciv/frontend-plugin-api/page, @conciv/frontend-plugin-api/grab',
    )
  })
})
