import {describe, it} from 'vitest'
import {RuleTester} from 'oxlint/plugins-dev'
import rule from '../../src/no-raw-positioner.js'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester()
const sourceFile = '/repo/packages/ui-kit-system/src/menu.tsx'
const ARK = "import {Menu as Ark} from '@ark-ui/solid/menu'\n"

tester.run('no-raw-positioner', rule, {
  valid: [
    {
      name: 'the namespace hands Ark the positioner as a value',
      code: `${ARK}const Positioner = layeredPositioner(Ark.Positioner, POSITIONER)`,
      filename: sourceFile,
    },
    {
      name: 'the wrapper renders the positioner it was given',
      code: 'const wrap = (Positioner) => () => <Positioner class="x" />',
      filename: '/repo/packages/ui-kit-system/src/layered-positioner.tsx',
    },
    {
      name: "a consumer renders the kit's own part",
      code: "import {Select} from './select.js'\nconst view = () => <Select.Positioner />",
      filename: '/repo/packages/frontend-defaults/src/shell/pick.tsx',
    },
    {
      name: 'another Ark part of the same namespace',
      code: `${ARK}const view = () => <Ark.Content />`,
      filename: sourceFile,
    },
    {
      name: 'a type-only Ark import beside a positioner of its own',
      code: "import type {MenuPositionerProps} from '@ark-ui/solid/menu'\nconst view = () => <Ark.Positioner />",
      filename: sourceFile,
    },
  ],
  invalid: [
    {
      name: "a namespace renders Ark's positioner instead of wrapping it",
      code: `${ARK}const view = () => <Ark.Positioner data-layer="modal" />`,
      filename: sourceFile,
      errors: [{messageId: 'rawPositioner', data: {name: 'Ark.Positioner'}}],
    },
    {
      name: 'a positioner with children is one report, not one per tag',
      code: `${ARK}const view = () => (\n  <Ark.Positioner>\n    <Ark.Content />\n  </Ark.Positioner>\n)`,
      filename: sourceFile,
      errors: [{messageId: 'rawPositioner'}],
    },
    {
      name: 'a namespace import of the whole Ark module',
      code: "import * as Ark from '@ark-ui/solid/tooltip'\nconst view = () => <Ark.Positioner />",
      filename: '/repo/packages/ui-kit-system/src/tooltip-provider.tsx',
      errors: [{messageId: 'rawPositioner'}],
    },
  ],
})
