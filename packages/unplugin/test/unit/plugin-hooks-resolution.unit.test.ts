import {mkdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, it} from 'vitest'
import {bundlerArtefacts, publishedOutDir} from '@conciv/types/plugin-layout'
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
