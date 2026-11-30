import {existsSync} from 'node:fs'
import {readFile, readdir, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {describe, expect, test} from 'vitest'
import {createNaplDriver} from '../../src/driver.js'
import {createVariantWorkspace} from '../../src/workspace.js'
import {requireNaplBin} from '../utils/napl-bin.js'
import {StatusSchema} from '../utils/napl-documents.js'
import {makeVariantWorkspace, typecheck} from '../utils/variant-workspace.js'

describe('a new Variant workspace', () => {
  test('is committed, clean to napl, owns only the overlay file and type-checks', async () => {
    const {dir, head, napl} = await makeVariantWorkspace('first', 'shop.fixture.test')

    const status = await napl.status()
    expect(status.exitCode).toBe(0)
    const parsed = StatusSchema.parse(status.json)
    expect(parsed.head).toBe(head)
    expect(parsed.pending).toEqual([])
    expect(parsed.modules).toHaveLength(1)
    expect(parsed.modules[0]).toMatchObject({drift: false, pending: false, attribution: {status: 'fresh'}})

    const prompt = await readFile(join(dir, 'variant.napl'), 'utf8')
    expect(prompt).toContain('module: variant')
    expect(prompt).toContain('targets: [typescript]')
    expect(prompt).toContain('shop.fixture.test')
    expect(await readFile(join(dir, 'src/overlay.ts'), 'utf8')).toContain(
      'export const overlay: Overlay = {v: 1, ops: []}',
    )
    expect(JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'))).toMatchObject({
      dependencies: {'@internal/overlay': expect.stringMatching(/^file:\/.*\/packages\/overlay$/)},
    })
    expect(await readFile(join(dir, '.gitignore'), 'utf8')).toContain('.napl-tmp/')
    expect(existsSync(join(dir, 'CLAUDE.md')) || existsSync(join(dir, 'AGENTS.md'))).toBe(false)
    expect(await typecheck(dir)).toEqual({exitCode: 0, output: ''})
  })

  test('has one recorded transition, and its overlay file blames to it', async () => {
    const {napl} = await makeVariantWorkspace()
    expect((await napl.query(['.history | length'])).json).toBe(1)
    const blame = await napl.blame('src/overlay.ts')
    expect(blame.json).toMatchObject({tracked: true, drift: false, lines: [{line: 1}, {line: 2}, {line: 3}]})
  })

  test.for([
    ['a variant id with a slash', {variantId: 'a/b', siteKey: 'fixture.test'}],
    ['a variant id that climbs', {variantId: '..', siteKey: 'fixture.test'}],
    ['a site key that is not a dotted hostname', {variantId: 'ok', siteKey: 'Shop'}],
    ['a site key with a newline', {variantId: 'ok', siteKey: 'a.test\nmodule: x'}],
  ] as const)('is refused for %s', async ([, input]) => {
    const bin = requireNaplBin()
    await expect(
      createVariantWorkspace({
        root: '/nonexistent-root',
        ...input,
        driver: (cwd) => createNaplDriver({bin, cwd}),
        overlayPackageDir: '/nonexistent-overlay',
      }),
    ).rejects.toThrow(TypeError)
  })

  test('fails the type check when the overlay is not an Overlay, so the check is not vacuous', async () => {
    const {dir} = await makeVariantWorkspace()
    await writeFile(
      join(dir, 'src/overlay.ts'),
      "import type {Overlay} from '@internal/overlay'\nexport const overlay: Overlay = {v: 2, ops: []}\n",
    )
    const result = await typecheck(dir)
    expect(result.exitCode).not.toBe(0)
    expect(result.output).toContain('src/overlay.ts')
  })

  test('is not made inside another napl workspace, where init would nest nothing', async () => {
    const outer = await makeVariantWorkspace('outer')
    await expect(
      createVariantWorkspace({
        root: join(outer.dir, 'inner'),
        variantId: 'nested',
        siteKey: 'fixture.test',
        driver: (cwd) => createNaplDriver({bin: outer.bin, cwd}),
        overlayPackageDir: '/nonexistent-overlay',
      }),
    ).rejects.toThrow('napl init did not succeed (already_initialized)')
  })

  test('is not made twice under one variant id', async () => {
    const first = await makeVariantWorkspace('twice')
    const root = join(first.dir, '..')
    expect(await readdir(root)).toEqual(['twice'])
    await expect(
      createVariantWorkspace({
        root,
        variantId: 'twice',
        siteKey: 'fixture.test',
        driver: (cwd) => createNaplDriver({bin: first.bin, cwd}),
        overlayPackageDir: '/nonexistent-overlay',
      }),
    ).rejects.toThrow()
  })
})
