import {mkdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, it} from 'vitest'
import {inlineHooksPath, pageHooksFiles} from '../../src/core/hooks-files.js'

describe('finding the file of a plugin that the page loads', () => {
  it('takes the file its manifest exports, falls back to the built path, lists the widget app beside them, skips a plugin that declares no hooks, and keeps two plugins of the same basename apart', async () => {
    const root = tempDir('hooks-')
    const plugin = (path: string, manifest: object, hooks?: string): string => {
      const directory = join(root, path)
      mkdirSync(join(directory, 'dist'), {recursive: true})
      writeFileSync(join(directory, 'package.json'), JSON.stringify({name: path, version: '0.0.0', ...manifest}))
      if (hooks !== undefined) writeFileSync(join(directory, 'dist', 'runtime-entry.js'), hooks)
      return directory
    }
    const declared = {exports: {'./runtime-entry': './dist/runtime-entry.js'}}
    const plain = {exports: {'.': './dist/index.js'}}

    const files = await pageHooksFiles(
      [
        plugin('exported-hooks', declared, 'export {}\n'),
        plugin('built-hooks', plain, 'export {}\n'),
        plugin('no-hooks', plain),
        plugin('unreadable-hooks', declared),
        plugin('nested/shared-name', plain, 'export {}\n'),
        plugin('shared-name', plain, 'export {}\n'),
      ],
      root,
    )

    expect(files.map((found) => found.name)).toEqual([
      'app',
      'exported-hooks',
      'built-hooks',
      'shared-name',
      'shared-name-2',
    ])

    expect(files.slice(1).map((found) => found.file)).toEqual([
      join(root, 'exported-hooks', 'dist', 'runtime-entry.js'),
      join(root, 'built-hooks', 'dist', 'runtime-entry.js'),
      join(root, 'nested', 'shared-name', 'dist', 'runtime-entry.js'),
      join(root, 'shared-name', 'dist', 'runtime-entry.js'),
    ])

    expect(inlineHooksPath(join('plugin', 'dist', 'runtime-entry.js'))).toBe(
      join('plugin', 'dist', 'runtime-entry.inline.js'),
    )
  })
})
