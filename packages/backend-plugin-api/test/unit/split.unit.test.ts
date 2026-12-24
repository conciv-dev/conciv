// @vitest-environment node
import {cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {build} from 'rolldown'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, it} from 'vitest'
import {bundlerArtefacts, engineArtefacts, publishedBundlerPath, publishedOutDir} from '@conciv/types/plugin-layout'
import {experimental} from '../../src/rolldown.js'

describe('building a plugin', () => {
  const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/bundles/${name}`, import.meta.url))

  const copied = (name: string) => {
    const directory = tempDir(name)

    cpSync(fixture(name), directory, {recursive: true})

    return realpathSync(directory)
  }

  const emitted = (root: string, options: {entry?: string; outDir?: string} = {}) => {
    const outDir = join(root, options.outDir ?? publishedOutDir)

    return build({
      input: join(root, 'src/plugin.js'),
      cwd: root,
      logLevel: 'silent',
      write: true,
      plugins: [
        experimental({
          entry: join(root, options.entry ?? 'src/plugin-experimental.js'),
          outFile: join(outDir, engineArtefacts.bundle),
        }),
      ],
      output: {dir: outDir, format: 'es'},
    }).then(() => outDir)
  }

  const written = (outDir: string): readonly string[] => readdirSync(outDir)

  const readWritten = (outDir: string, name: string): string =>
    existsSync(join(outDir, name)) ? readFileSync(join(outDir, name), 'utf8') : ''

  const built = (root: string, entry?: string) => emitted(root, entry === undefined ? {} : {entry})

  const split = (root: string) => emitted(root)

  it('the browser part builds to a CommonJS entry with its declarations and manifest, a chunk per lazy import, and Solid left to the app', async () => {
    const outDir = await built(copied('panel-plugin'), 'src/plugin-experimental.jsx')

    expect(written(outDir)).toEqual(
      expect.arrayContaining([
        'plugin-experimental.cjs',
        'plugin-experimental.cjs.manifest.json',
        'plugin-experimental.d.cts',
      ]),
    )
    expect(written(outDir).filter((name) => /^lazy-panel-.+\.cjs$/.test(name))).toHaveLength(1)
    expect(readWritten(outDir, 'plugin-experimental.cjs')).toContain('solid-js/web')
    expect(JSON.parse(readWritten(outDir, 'plugin-experimental.cjs.manifest.json'))).toMatchObject({
      'plugin-experimental.cjs': {file: 'plugin-experimental.cjs', isEntry: true},
    })
  })

  it('a declaration the build cannot deliver, or two of them, fails the build, naming the import, the property or both definitions', async () => {
    const fails = (name: string) => split(copied(name))

    await expect(fails('hooks-node-import')).rejects.toThrow(
      `node:fs cannot be part of ${publishedBundlerPath('pageHalf')}: what hooks injects runs in the host page, where no node: module exists`,
    )
    await expect(fails('hooks-provided-runtime')).rejects.toThrow(
      `solid-js cannot be part of ${publishedBundlerPath('pageHalf')}: the app provides one copy to every plugin, and a second copy in the host page's own graph is a second instance`,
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

    const onDisk = await split(copied('hooks-two-on-disk')).then(
      (outDir) => `resolved ${written(outDir).join(', ')}`,
      (error: unknown) => String(error),
    )

    expect(onDisk).toContain('a-definition.js')
    expect(onDisk).toContain('b-definition.js')
    expect(onDisk).toContain("both declare a plugin's defineBundlerHook, and a plugin has one engine definition")

    const two = await split(copied('hooks-two-engines')).then(
      (outDir) => `resolved ${written(outDir).join(', ')}`,
      (error: unknown) => String(error),
    )

    expect(two).toContain('src/plugin.js')
    expect(two).toContain('src/other.js')
    expect(two).toContain("both declare a plugin's defineBundlerHook, and a plugin has one engine definition")
  })

  it('the half the host page loads carries the module bindings the injected function reaches, and imports nothing', async () => {
    const outDir = await split(copied('hooks-module-scope'))
    const half = readWritten(outDir, bundlerArtefacts.pageHalf)

    expect(half).toContain('export ')

    for (const reached of ['fallback-event', 'computed-event', 'loop-event', 'param-default-event', 'install-ran'])
      expect(half).toContain(reached)

    expect(half).not.toMatch(/^\s*import[ {(]/mu)

    const inline = readWritten(outDir, bundlerArtefacts.pageHalfInline)

    expect(inline).toContain('install-ran')
    expect(inline).not.toMatch(/^\s*import[ {(]/mu)
    expect(inline).not.toContain('export ')
  })

  it('every artefact lands in the directory the build was told to write, under the one declared name', async () => {
    const root = copied('hooks-module-scope')

    const outDir = await emitted(root, {outDir: 'build'})

    expect(written(outDir).toSorted()).toEqual(expect.arrayContaining(Object.values(bundlerArtefacts).toSorted()))

    for (const name of Object.values(bundlerArtefacts)) expect(existsSync(join(outDir, name))).toBe(true)

    expect(existsSync(join(root, publishedOutDir))).toBe(false)

    expect(readWritten(outDir, bundlerArtefacts.pageHalf)).not.toMatch(/^\s*import[ {(]/mu)
  })

  it('a build that no longer declares hooks drops the halves it emitted before', async () => {
    const root = copied('panel-plugin')

    mkdirSync(join(root, publishedOutDir), {recursive: true})
    writeFileSync(join(root, publishedOutDir, bundlerArtefacts.pageHalf), 'export const definition = {}\n')
    writeFileSync(join(root, publishedOutDir, bundlerArtefacts.pageHalfInline), 'const definition = {}\n')
    writeFileSync(join(root, publishedOutDir, bundlerArtefacts.bundlerHalf), 'export default () => {}\n')

    await split(root)

    expect(existsSync(join(root, publishedOutDir, bundlerArtefacts.pageHalf))).toBe(false)
    expect(existsSync(join(root, publishedOutDir, bundlerArtefacts.pageHalfInline))).toBe(false)
    expect(existsSync(join(root, publishedOutDir, bundlerArtefacts.bundlerHalf))).toBe(false)
  })

  it('a plugin whose engine part declares hooks loads its declarations without the setup, behind __splitSetup', async () => {
    const outDir = await emitted(copied('hooks-module-scope'), {entry: 'src/plugin-experimental.js'})
    const entry = readWritten(outDir, 'plugin-experimental.cjs')

    expect(entry).toContain('__splitSetup')
    expect(entry).not.toContain('setup()')
    expect(written(outDir).filter((name) => /^plugin-experimental-.+\.cjs$/.test(name))).toHaveLength(1)
  })

  it('cuts the setup out of the browser entry whatever whitespace or comment stands between it and the next property', async () => {
    const outDir = await built(copied('hooks-setup-comma'))
    const entry = readWritten(outDir, 'plugin-experimental.cjs')

    expect(entry).toContain('__splitSetup')
    expect(entry).toMatch(/enforce:\s*[`'"]pre[`'"]/u)
    expect(entry).not.toContain('panel')
  })

  it('a module that only mentions defineBundlerHook is not taken for the engine entry', async () => {
    const outDir = await split(copied('hooks-mentioned-elsewhere'))

    expect(readWritten(outDir, bundlerArtefacts.pageHalf)).toContain('mentioned-elsewhere')
    expect(readWritten(outDir, bundlerArtefacts.pageHalfInline)).toContain('mentioned-elsewhere')
    expect(readWritten(outDir, bundlerArtefacts.bundlerHalf)).not.toBe('')
  })

  it('a browser part that bundles its own copy of effect fails the build and names the modules the app provides', async () => {
    await expect(built(copied('bundles-effect'), 'src/plugin-experimental.js')).rejects.toThrow(
      'effect/Schema is not a module the conciv app provides to plugins: effect, @conciv/frontend-plugin-api, @conciv/protocol/schema/rpc, zod, @conciv/errors, solid-js, solid-js/web, solid-js/store, @conciv/client, @conciv/frontend-plugin-api/page, @conciv/frontend-plugin-api/grab',
    )
  })
})
