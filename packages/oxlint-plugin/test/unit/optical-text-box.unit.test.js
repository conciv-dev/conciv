import {describe, it} from 'vitest'
import {RuleTester} from 'oxlint/plugins-dev'
import rule from '../../src/optical-text-box.js'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester()
const filename = '/repo/packages/ui-kit-system/src/chip.tsx'

tester.run('optical-text-box', rule, {
  valid: [
    {name: 'even block padding', code: "const CHIP = 'pt-1 pb-1 text-[0.75rem]'", filename},
    {name: 'padding from the line', code: "const CHIP = 'pad-optical-1 text-[0.75rem]'", filename},
    {name: 'a fixed height with no text size', code: "const BAR = 'h-6 w-full'", filename},
    {name: 'a one-line height with a text size', code: "const ICON = 'h-1lh text-[0.75rem]'", filename},
  ],
  invalid: [
    {
      name: 'uneven block padding',
      code: "const CHIP = 'pt-1.25 pb-1 text-[0.75rem]'",
      filename,
      errors: [{messageId: 'unevenPadding'}],
    },
    {
      name: 'uneven block padding in a template',
      code: 'const CHIP = `pt-0.5 ${tone} pb-px`',
      filename,
      errors: [{messageId: 'unevenPadding'}],
    },
    {
      name: 'a fixed height beside a text size',
      code: "const PILL = 'h-6 text-chat-xs'",
      filename,
      errors: [{messageId: 'fixedHeight'}],
    },
  ],
})
