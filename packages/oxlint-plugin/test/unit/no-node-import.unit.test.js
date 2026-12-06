import {describe, it} from 'vitest'
import {RuleTester} from 'oxlint/plugins-dev'
import rule from '../../src/no-node-import.js'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester()
const filename = 'files.ts'
const nodeImport = (specifier) => [{messageId: 'nodeImport', data: {specifier}}]

tester.run('no-node-import', rule, {
  valid: [
    {name: 'an Effect service', code: "import {FileSystem, Path} from 'effect'", filename},
    {name: 'Effect encoding', code: "import {Base64} from 'effect/encoding'", filename},
    {name: 'a workspace package', code: "import {CONCIV_STATE_DIR} from '@conciv/types/state-types'", filename},
    {name: 'a type-only import', code: "import type {Stats} from 'node:fs'", filename},
    {name: 'a re-export of a package', code: "export {z} from 'zod'", filename},
    {name: 'a dynamic import of a package', code: "const module = await import('zod')", filename},
    {name: 'a dynamic import of a variable', code: 'const module = await import(name)', filename},
  ],
  invalid: [
    {name: 'a node: module', code: "import {join} from 'node:path'", filename, errors: nodeImport('node:path')},
    {name: 'a bare builtin', code: "import {readFile} from 'fs/promises'", filename, errors: nodeImport('fs/promises')},
    {name: 'the buffer module', code: "import {Buffer} from 'buffer'", filename, errors: nodeImport('buffer')},
    {name: 'the glob package', code: "import {glob} from 'glob'", filename, errors: nodeImport('glob')},
    {name: 'a re-export', code: "export {join} from 'node:path'", filename, errors: nodeImport('node:path')},
    {name: 'an export all', code: "export * from 'node:os'", filename, errors: nodeImport('node:os')},
    {
      name: 'a dynamic import',
      code: "const crypto = await import('node:crypto')",
      filename,
      errors: nodeImport('node:crypto'),
    },
  ],
})
