import {fileURLToPath} from 'node:url'
import {describe, it} from 'vitest'
import {RuleTester} from 'oxlint/plugins-dev'
import rule from '../../src/playwright-test-in-e2e.js'

RuleTester.describe = describe
RuleTester.it = it

const repoRoot = fileURLToPath(new URL('../../../../', import.meta.url))
const tester = new RuleTester({cwd: repoRoot})
const e2eFile = fileURLToPath(new URL('../../../../e2e/app/tests/flow.spec.ts', import.meta.url))
const packageFile = fileURLToPath(new URL('../../src/flow.test.ts', import.meta.url))
const outsideError = [{messageId: 'outsideE2e'}]

tester.run('playwright-test-in-e2e', rule, {
  valid: [
    {name: 'an e2e app', code: "import {test} from '@playwright/test'", filename: e2eFile},
    {name: 'another package', code: "import {test} from '@playwright/test-kit'", filename: packageFile},
    {name: 'an export with no source', code: 'export const flow = 1', filename: packageFile},
    {name: 'a dynamic import of a computed name', code: 'import(name)', filename: packageFile},
  ],
  invalid: [
    {name: 'an import', code: "import {test} from '@playwright/test'", filename: packageFile, errors: outsideError},
    {
      name: 'a subpath import',
      code: "import type {Reporter} from '@playwright/test/reporter'",
      filename: packageFile,
      errors: outsideError,
    },
    {
      name: 'a named re-export',
      code: "export {test} from '@playwright/test'",
      filename: packageFile,
      errors: outsideError,
    },
    {name: 'a star re-export', code: "export * from '@playwright/test'", filename: packageFile, errors: outsideError},
    {name: 'a dynamic import', code: "import('@playwright/test')", filename: packageFile, errors: outsideError},
    {
      name: 'a file outside any workspace',
      code: "import {test} from '@playwright/test'",
      filename: '/e2e/app/flow.spec.ts',
      errors: outsideError,
    },
  ],
})

const insideE2eCheckout = '/Users/someone/e2e/aidx'
const checkoutTester = new RuleTester({cwd: insideE2eCheckout})

checkoutTester.run('playwright-test-in-e2e in a checkout under a folder named e2e', rule, {
  valid: [
    {
      name: 'the e2e app of the checkout',
      code: "import {test} from '@playwright/test'",
      filename: `${insideE2eCheckout}/e2e/app/tests/flow.spec.ts`,
    },
  ],
  invalid: [
    {
      name: 'a package file the folder above must not excuse',
      code: "import {test} from '@playwright/test'",
      filename: `${insideE2eCheckout}/packages/app/src/flow.test.ts`,
      errors: outsideError,
    },
  ],
})
