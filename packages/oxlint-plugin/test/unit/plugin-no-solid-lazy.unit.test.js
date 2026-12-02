import {describe, it} from 'vitest'
import {RuleTester} from 'oxlint/plugins-dev'
import rule from '../../src/plugin-no-solid-lazy.js'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester()

tester.run('plugin-no-solid-lazy', rule, {
  valid: [
    {name: 'a loader', code: "const panel = {loader: () => import('./view.js').then((view) => view.View)}"},
    {name: 'zod lazy', code: "import {z} from 'zod'\nz.lazy(() => schema)"},
    {name: 'another solid-js import', code: "import {createMemo} from 'solid-js'"},
  ],
  invalid: [
    {name: 'lazy from solid-js', code: "import {lazy} from 'solid-js'", errors: [{messageId: 'lazy'}]},
    {
      name: 'lazy through a solid-js namespace',
      code: "import * as solid from 'solid-js'\nsolid.lazy(load)",
      errors: [{messageId: 'lazy'}],
    },
  ],
})
