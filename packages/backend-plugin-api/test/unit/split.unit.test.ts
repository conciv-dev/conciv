// @vitest-environment node
import {cpSync, existsSync, mkdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {build} from 'rolldown'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, it} from 'vitest'
import {
  bundlerArtefacts,
  bundlerSpecifier,
  engineArtefacts,
  publishedBundlerPath,
  publishedOutDir,
} from '@conciv/types/plugin-layout'
import {experimental} from '../../src/rolldown.js'

describe('building a plugin', () => {
  const fixture = (name: string) => fileURLToPath(new URL(`../fixtures/bundles/${name}`, import.meta.url))

  const copied = (name: string) => {
    const directory = tempDir(name)

    cpSync(fixture(name), directory, {recursive: true})

    return directory
  }

  const emitted = (root: string, options: {entry?: string; outDir?: string; write?: boolean} = {}) => {
    const outDir = options.outDir ?? publishedOutDir

    return build({
      input: join(root, 'src/plugin.js'),
      cwd: root,
      logLevel: 'silent',
      write: options.write ?? false,
      plugins: [
        experimental({
          entry: join(root, options.entry ?? 'src/plugin-experimental.js'),
          outFile: join(root, outDir, engineArtefacts.bundle),
        }),
      ],
      output: {dir: join(root, outDir), format: 'es'},
    }).then((output) => new Map(output.output.map((part) => [part.fileName, part])))
  }

  const readEmitted = (files: Map<string, {type: string}>, name: string): string => {
    const part = files.get(name)

    if (part !== undefined && 'source' in part && typeof part.source === 'string') return part.source

    return part !== undefined && 'code' in part && typeof part.code === 'string' ? part.code : ''
  }

  const built = (root: string, entry?: string) => emitted(root, entry === undefined ? {} : {entry})

  const split = (root: string) => emitted(root)

  it('the browser part builds to a CommonJS entry with its declarations and manifest, a chunk per lazy import, and Solid left to the app', async () => {
    const files = await built(fixture('panel-plugin'), 'src/plugin-experimental.jsx')

    expect([...files.keys()]).toEqual(
      expect.arrayContaining([
        'plugin-experimental.cjs',
        'plugin-experimental.cjs.manifest.json',
        'plugin-experimental.d.cts',
      ]),
    )
    expect([...files.keys()].filter((name) => /^lazy-panel-.+\.cjs$/.test(name))).toHaveLength(1)
    expect(readEmitted(files, 'plugin-experimental.cjs')).toContain('solid-js/web')
    expect(JSON.parse(readEmitted(files, 'plugin-experimental.cjs.manifest.json'))).toMatchObject({
      'plugin-experimental.cjs': {file: 'plugin-experimental.cjs', isEntry: true},
    })
  })

  it('a declaration the build cannot deliver, or two of them, fails the build, naming the import, the property or both definitions', async () => {
    const fails = (name: string) => split(fixture(name))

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

    const two = await split(fixture('hooks-two-engines')).then(
      (files) => `resolved ${[...files.keys()].join(', ')}`,
      (error: unknown) => String(error),
    )

    expect(two).toContain('src/plugin.js')
    expect(two).toContain('src/other.js')
    expect(two).toContain("both declare a plugin's defineBundlerHook, and a plugin has one engine definition")
  })

  it('the half the host page loads imports the module bindings the injected function reaches, and the inlined variant carries them itself', async () => {
    const files = await split(copied('hooks-module-scope'))
    const half = readEmitted(files, bundlerArtefacts.pageHalf)
    const shared = readEmitted(files, bundlerArtefacts.pageHalfShared)

    expect(half).toContain(`from "${bundlerSpecifier('pageHalfShared')}"`)
    expect(half).toContain('export ')
    expect(shared).toContain('fallback-event')
    expect(shared).toContain('computed-event')
    expect(shared).toContain('loop-event')
    expect(shared).toContain('param-default-event')
    expect(shared).toContain('install-ran')

    const inline = readEmitted(files, bundlerArtefacts.pageHalfInline)

    expect(inline).toContain('install-ran')
    expect(inline).not.toContain(bundlerArtefacts.pageHalfShared)
    expect(inline).not.toContain('export ')
  })

  it('every artefact lands in the directory the build was told to write, under the one declared name', async () => {
    const root = copied('hooks-module-scope')
    const outDir = 'build'

    const files = await emitted(root, {outDir, write: true})

    expect([...files.keys()].toSorted()).toEqual(expect.arrayContaining(Object.values(bundlerArtefacts).toSorted()))

    for (const name of Object.values(bundlerArtefacts)) expect(existsSync(join(root, outDir, name))).toBe(true)

    expect(existsSync(join(root, publishedOutDir))).toBe(false)

    expect(readEmitted(files, bundlerArtefacts.pageHalf)).toContain(`./${bundlerArtefacts.pageHalfShared}`)
  })

  it('a build that no longer declares hooks drops the halves it emitted before', async () => {
    const root = copied('panel-plugin')

    mkdirSync(join(root, 'dist'), {recursive: true})
    writeFileSync(join(root, `${publishedOutDir}/${bundlerArtefacts.pageHalf}`), 'export const definition = {}\n')
    writeFileSync(join(root, publishedOutDir, bundlerArtefacts.pageHalfShared), 'export const named = 1\n')
    writeFileSync(join(root, publishedOutDir, bundlerArtefacts.pageHalfInline), 'const definition = {}\n')
    writeFileSync(join(root, publishedOutDir, bundlerArtefacts.bundlerHalf), 'export default () => {}\n')

    await split(root)

    expect(existsSync(join(root, `${publishedOutDir}/${bundlerArtefacts.pageHalf}`))).toBe(false)
    expect(existsSync(join(root, publishedOutDir, bundlerArtefacts.pageHalfShared))).toBe(false)
    expect(existsSync(join(root, publishedOutDir, bundlerArtefacts.pageHalfInline))).toBe(false)
    expect(existsSync(join(root, publishedOutDir, bundlerArtefacts.bundlerHalf))).toBe(false)
  })

  it('a plugin whose engine part declares hooks loads its declarations without the setup, behind __splitSetup', async () => {
    const files = await emitted(fixture('hooks-module-scope'), {entry: 'src/plugin-experimental.js'})
    const entry = readEmitted(files, 'plugin-experimental.cjs')

    expect(entry).toContain('__splitSetup')
    expect(entry).not.toContain('setup()')
    expect([...files.keys()].filter((name) => /^plugin-experimental-.+\.cjs$/.test(name))).toHaveLength(1)
  })

  it('a module that only mentions defineBundlerHook is not taken for the engine entry', async () => {
    const files = await split(fixture('hooks-mentioned-elsewhere'))

    expect(readEmitted(files, bundlerArtefacts.pageHalf)).toContain('mentioned-elsewhere')
    expect(readEmitted(files, bundlerArtefacts.pageHalfInline)).toContain('mentioned-elsewhere')
    expect(readEmitted(files, bundlerArtefacts.bundlerHalf)).not.toBe('')
  })

  it('a browser part that bundles its own copy of effect fails the build and names the modules the app provides', async () => {
    await expect(built(fixture('bundles-effect'), 'src/plugin-experimental.js')).rejects.toThrow(
      'effect/Schema is not a module the conciv app provides to plugins: effect, @conciv/frontend-plugin-api, @conciv/protocol/schema/rpc, zod, @conciv/errors, solid-js, solid-js/web, solid-js/store, @conciv/client, @conciv/frontend-plugin-api/page, @conciv/frontend-plugin-api/grab',
    )
  })
})
