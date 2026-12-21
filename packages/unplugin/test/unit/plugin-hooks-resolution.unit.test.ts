import {mkdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, it} from 'vitest'
import {preludeSpecifiers} from '../../src/core/prelude.js'

describe('finding the half of a plugin that the page loads', () => {
  it('takes the file its manifest exports, falls back to the built path, stages the widget app beside them, and skips a plugin that declares no hooks', async () => {
    const root = tempDir('hooks-')
    const plugin = (name: string, manifest: object, half?: string): string => {
      const directory = join(root, name)
      mkdirSync(join(directory, 'dist'), {recursive: true})
      writeFileSync(join(directory, 'package.json'), JSON.stringify({name, version: '0.0.0', ...manifest}))
      if (half !== undefined) writeFileSync(join(directory, 'dist', 'runtime-entry.js'), half)
      return directory
    }
    const declared = {exports: {'./runtime-entry': './dist/runtime-entry.js'}}
    const plain = {exports: {'.': './dist/index.js'}}

    const specifiers = await preludeSpecifiers(
      [
        plugin('exported-hooks', declared, 'export {}\n'),
        plugin('built-hooks', plain, 'export {}\n'),
        plugin('no-hooks', plain),
        plugin('unreadable-hooks', declared),
      ],
      root,
    )

    expect(specifiers).toEqual(['@conciv/hooks/app', '@conciv/hooks/exported-hooks', '@conciv/hooks/built-hooks'])
  })
})
