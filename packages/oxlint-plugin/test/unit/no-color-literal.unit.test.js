import {describe, it} from 'vitest'
import {relative} from 'node:path'
import {fileURLToPath} from 'node:url'
import {RuleTester} from 'oxlint/plugins-dev'
import rule from '../../src/no-color-literal.js'

RuleTester.describe = describe
RuleTester.it = it

const cwd = fileURLToPath(new URL('../..', import.meta.url))
const tester = new RuleTester({cwd})
const filename = `${cwd}packages/ui-kit-system/src/chip.tsx`
const tokens = ['test/fixtures/no-color-literal/tokens.css', 'test/fixtures/no-color-literal/chat-tokens.css']
const options = [{tokens, allow: []}]
const allowed = [{tokens, allow: [{file: 'packages/ui-kit-system/src/chip.tsx', reason: 'draws on the host page'}]}]
const allowedText = [
  {
    tokens,
    allow: [
      {file: 'packages/ui-kit-system/src/chip.tsx', reason: 'fades the chip', text: 'bg-[color-mix(in_srgb,red,blue)]'},
    ],
  },
]

tester.run('no-color-literal', rule, {
  valid: [
    {name: 'a token class', code: "const A = 'text-chat-text'", options, filename},
    {name: 'a known token in a template', code: 'const B = `var(--chat-accent)`', options, filename},
    {name: 'a known token as a style key', code: "const C = {'--chat-font': 'x'}", options, filename},
    {name: 'a fragment, not a color', code: "const D = '#heading'", options, filename},
    {name: 'a token from the second token file', code: 'const F = `var(--chat-mark)`', options, filename},
    {name: 'an issue reference, not a color', code: "const G = 'see conciv-dev/conciv#177'", options, filename},
    {name: 'a module source, not a color', code: "import * as Fff from '#fff'", options, filename},
    {name: 'a hex literal in an allowed file', code: "const E = '#d7263d'", options: allowed, filename},
    {
      name: 'the allowed text in a class string',
      code: "const H = 'flex bg-[color-mix(in_srgb,red,blue)]'",
      options: allowedText,
      filename,
    },
  ],
  invalid: [
    {
      name: 'another color literal in a file with an allowed text',
      code: "const A = 'bg-[color-mix(in_srgb,red,blue)]'; const B = '#d7263d'",
      options: allowedText,
      filename,
      errors: [{messageId: 'colorLiteral'}],
    },
    {name: 'a hex literal', code: "const A = '#d7263d'", options, filename, errors: [{messageId: 'colorLiteral'}]},
    {name: 'rgb()', code: "const B = 'rgb(0, 0, 0)'", options, filename, errors: [{messageId: 'colorLiteral'}]},
    {name: 'hsl()', code: "const B = 'hsl(0 0% 0%)'", options, filename, errors: [{messageId: 'colorLiteral'}]},
    {name: 'oklch()', code: "const B = 'oklch(0.5 0.1 20)'", options, filename, errors: [{messageId: 'colorLiteral'}]},
    {
      name: 'color-mix()',
      code: "const B = 'color-mix(in oklch, red 10%, transparent)'",
      options,
      filename,
      errors: [{messageId: 'colorLiteral'}],
    },
    {
      name: 'a removed token in a template',
      code: 'const C = `var(--chat-text-hi)`',
      options,
      filename,
      errors: [{messageId: 'unknownToken'}],
    },
    {
      name: 'a removed token in an arbitrary class',
      code: "const D = 'bg-[var(--chat-panel)]'",
      options,
      filename,
      errors: [{messageId: 'unknownToken'}],
    },
    {
      name: 'a made-up token as a style key',
      code: "<div style={{'--chat-made-up': '1'}} />",
      options,
      filename,
      errors: [{messageId: 'unknownToken'}],
    },
    {
      name: 'a removed token in a JSX attribute string',
      code: '<div class="bg-[var(--chat-gone)]" />',
      options,
      filename,
      errors: [{messageId: 'unknownToken'}],
    },
    {
      name: 'a removed token after an expression in a template',
      code: 'const E = `border ${x} var(--chat-gone)`',
      options,
      filename,
      errors: [{messageId: 'unknownToken'}],
    },
  ],
})

const dotCwd = '/Users/someone/.herdr/worktrees/aidx/a-branch'
const dotTester = new RuleTester({cwd: dotCwd})
const dotFilename = `${dotCwd}/packages/mascot/src/art/clawd.ts`
const dotTokens = tokens.map((token) => relative(dotCwd, `${cwd}${token}`))
const dotAllowed = [{tokens: dotTokens, allow: [{file: 'packages/mascot/src/**', reason: 'mascot art'}]}]
const dotDenied = [{tokens: dotTokens, allow: []}]

dotTester.run('no-color-literal in a checkout under a dot directory', rule, {
  valid: [{name: 'an allowed file', code: "const A = '#d7263d'", options: dotAllowed, filename: dotFilename}],
  invalid: [
    {
      name: 'a file no entry allows',
      code: "const A = '#d7263d'",
      options: dotDenied,
      filename: dotFilename,
      errors: [{messageId: 'colorLiteral'}],
    },
  ],
})
