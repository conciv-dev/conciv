import {execFileSync} from 'node:child_process'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, it} from 'vitest'
import {pageHooksFiles} from '../../src/core/hooks-files.js'
import {addPrelude} from '../../src/core/source-text.js'

describe('the order a plugin\u2019s hooks run in on the page', () => {
  type Declared = {readonly name: string; readonly enforce: 'pre' | 'post' | undefined}

  const pageHooks = (record: string, name: string, enforce: 'pre' | 'post' | undefined): string =>
    [
      `import {appendFileSync} from 'node:fs'`,
      '',
      `export const definition = {${enforce === undefined ? '' : `enforce: '${enforce}', `}beforeRegister: () => {}}`,
      '',
      `appendFileSync(${JSON.stringify(record)}, '${name}\\n')`,
      '',
    ].join('\n')

  const evaluated = async (declared: readonly Declared[]): Promise<readonly string[]> => {
    const root = tempDir('hooks-order-')
    const record = join(root, 'evaluated.txt')
    writeFileSync(record, '')

    const entries = declared.map(({name, enforce}) => {
      const directory = join(root, name)
      mkdirSync(join(directory, 'dist'), {recursive: true})
      writeFileSync(
        join(directory, 'package.json'),
        JSON.stringify({name, version: '0.0.0', exports: {'./runtime-entry': './dist/runtime-entry.js'}}),
      )
      writeFileSync(join(directory, 'dist', 'runtime-entry.js'), pageHooks(record, name, enforce))

      return directory
    })

    const page = join(root, 'page.mjs')
    const files = await pageHooksFiles(entries, root)
    writeFileSync(
      page,
      addPrelude(
        "export const page = 'ran'\n",
        files.map((found) => pathToFileURL(found.file).href),
      ),
    )
    execFileSync(process.execPath, [page], {cwd: root, stdio: 'pipe'})

    return readFileSync(record, 'utf8').split('\n').filter(Boolean)
  }

  it('runs every pre before the plugins declaring nothing and those after, and settles a tie in the order the config lists them', async () => {
    await expect(
      evaluated([
        {name: 'alpha', enforce: 'pre'},
        {name: 'beta', enforce: 'pre'},
      ]),
    ).resolves.toEqual(['alpha', 'beta'])

    await expect(
      evaluated([
        {name: 'alpha', enforce: 'post'},
        {name: 'beta', enforce: 'pre'},
      ]),
    ).resolves.toEqual(['beta', 'alpha'])

    await expect(
      evaluated([
        {name: 'alpha', enforce: 'pre'},
        {name: 'beta', enforce: undefined},
        {name: 'gamma', enforce: 'post'},
      ]),
    ).resolves.toEqual(['alpha', 'beta', 'gamma'])

    await expect(
      evaluated([
        {name: 'beta', enforce: 'pre'},
        {name: 'alpha', enforce: 'pre'},
      ]),
    ).resolves.toEqual(['beta', 'alpha'])
  })
})
