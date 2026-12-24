import {mkdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, it} from 'vitest'
import {bundlerArtefacts, publishedOutDir, sourcePluginDirs} from '@conciv/types/plugin-layout'
import {inlineHooksPath, pageHooksFiles} from '../../src/core/hooks-files.js'

describe('finding the file of a plugin that the page loads', () => {
  it('takes the file its build wrote, lists the widget app beside them, skips a plugin whose build wrote none, and keeps two plugins of the same basename apart', async () => {
    const root = tempDir('hooks-')
    const plugin = (path: string, manifest: object, hooks?: string): string => {
      const directory = join(root, path)
      mkdirSync(join(directory, publishedOutDir), {recursive: true})
      writeFileSync(join(directory, 'package.json'), JSON.stringify({name: path, version: '0.0.0', ...manifest}))
      if (hooks !== undefined) writeFileSync(join(directory, publishedOutDir, bundlerArtefacts.pageHalf), hooks)
      return directory
    }
    const plain = {exports: {'.': `./${publishedOutDir}/index.js`}}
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
      join(root, 'built-hooks', publishedOutDir, bundlerArtefacts.pageHalf),
      join(root, 'nested', 'shared-name', publishedOutDir, bundlerArtefacts.pageHalf),
      join(root, 'shared-name', publishedOutDir, bundlerArtefacts.pageHalf),
    ])

    expect(inlineHooksPath(join('plugin', publishedOutDir, bundlerArtefacts.pageHalf))).toBe(
      join('plugin', publishedOutDir, bundlerArtefacts.pageHalfInline),
    )
  })
})

describe('finding the hooks of a plugin that is a folder in the app', () => {
  const inApp = (root: string, hooks: string | undefined): string => {
    const directory = join(root, 'conciv', sourcePluginDirs[1], 'page-stamp')
    mkdirSync(directory, {recursive: true})
    writeFileSync(
      join(directory, 'index.ts'),
      "import {defineBundlerHook, Plugin} from '@conciv/backend-plugin-api'\nexport default Plugin.define({id: 'page-stamp', hooks: defineBundlerHook((ctx) => ctx.inject(() => undefined)), async setup() {}})\n",
    )
    if (hooks !== undefined) writeFileSync(join(directory, bundlerArtefacts.pageHalf), hooks)
    return directory
  }

  it('takes the half its build wrote beside the definition, with no entry in the config naming it', async () => {
    const root = tempDir('in-app-hooks-')
    const directory = inApp(root, 'export {}\n')

    const files = await pageHooksFiles([], root)

    expect(files.map((found) => found.name)).toEqual(['app', 'page-stamp'])
    expect(files.at(-1)?.file).toBe(join(directory, bundlerArtefacts.pageHalf))
  })

  it('fails the build by name when the definition declares hooks and no build wrote its half', async () => {
    const root = tempDir('in-app-hooks-')
    const directory = inApp(root, undefined)

    await expect(pageHooksFiles([], root)).rejects.toThrow(
      `${directory} declares hooks that inject on the host page, and no ${bundlerArtefacts.pageHalf} was built for it`,
    )
  })
})
