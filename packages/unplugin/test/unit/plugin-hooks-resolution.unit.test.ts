import {mkdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, it} from 'vitest'
import {inlineHooksPath, pageHooksFiles} from '../../src/core/hooks-files.js'

describe('finding the file of a plugin that the page loads', () => {
  const OUT_DIR = 'dist'
  const PAGE_HALF = 'page-half.js'
  const PAGE_HALF_INLINE = 'page-half.inline.js'

  it('takes the file its build wrote, lists the widget app beside them, skips a plugin whose build wrote none, and keeps two plugins of the same basename apart', async () => {
    const root = tempDir('hooks-')
    const plugin = (path: string, manifest: object, hooks?: string): string => {
      const directory = join(root, path)
      mkdirSync(join(directory, OUT_DIR), {recursive: true})
      writeFileSync(join(directory, 'package.json'), JSON.stringify({name: path, version: '0.0.0', ...manifest}))
      if (hooks !== undefined) writeFileSync(join(directory, OUT_DIR, PAGE_HALF), hooks)
      return directory
    }
    const plain = {exports: {'.': `./${OUT_DIR}/index.js`}}
    const elsewhere = {exports: {'./page-half': './hooks.js'}}

    const files = await pageHooksFiles(
      [
        plugin('built-hooks', plain, 'export {}\n'),
        plugin('no-hooks', plain),
        plugin('hooks-named-in-the-manifest', elsewhere),
        plugin('nested/shared-name', plain, 'export {}\n'),
        plugin('shared-name', plain, 'export {}\n'),
        plugin('built-hooks', plain, 'export {}\n'),
      ],
      root,
    )

    expect(files.map((found) => found.name)).toEqual(['app', 'built-hooks', 'shared-name', 'shared-name-2'])

    expect(files.slice(1).map((found) => found.file)).toEqual([
      join(root, 'built-hooks', OUT_DIR, PAGE_HALF),
      join(root, 'nested', 'shared-name', OUT_DIR, PAGE_HALF),
      join(root, 'shared-name', OUT_DIR, PAGE_HALF),
    ])

    expect(inlineHooksPath(join('plugin', OUT_DIR, PAGE_HALF))).toBe(join('plugin', OUT_DIR, PAGE_HALF_INLINE))
  })
})

describe('finding the hooks of a plugin that is a folder in the app', () => {
  const PAGE_HALF = 'page-half.js'

  const inApp = (root: string, hooks: string | undefined): string => {
    const directory = join(root, 'conciv', 'plugins', 'page-stamp')
    mkdirSync(directory, {recursive: true})
    writeFileSync(
      join(directory, 'index.ts'),
      "import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api'\nexport default Plugin.define({id: 'page-stamp', hooks: defineBundlerHook((ctx) => ctx.inject(() => undefined)), async setup() {}})\n",
    )
    if (hooks !== undefined) writeFileSync(join(directory, PAGE_HALF), hooks)
    return directory
  }

  it('takes the half its build wrote beside the definition, with no entry in the config naming it', async () => {
    const root = tempDir('in-app-hooks-')
    const directory = inApp(root, 'export {}\n')

    const files = await pageHooksFiles([], root)

    expect(files.map((found) => found.name)).toEqual(['app', 'page-stamp'])
    expect(files.at(-1)?.file).toBe(join(directory, PAGE_HALF))
  })

  it('fails the build by name when the definition declares hooks and no build wrote its half', async () => {
    const root = tempDir('in-app-hooks-')
    const directory = inApp(root, undefined)

    await expect(pageHooksFiles([], root)).rejects.toThrow(
      `${directory} declares hooks that inject on the host page, and no ${PAGE_HALF} was built for it`,
    )
  })
})
