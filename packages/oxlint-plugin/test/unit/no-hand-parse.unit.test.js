import {describe, it} from 'vitest'
import {RuleTester} from 'oxlint/plugins-dev'
import rule from '../../src/no-hand-parse.js'

RuleTester.describe = describe
RuleTester.it = it

const tester = new RuleTester({cwd: '/repo'})
const pendingPlace = 'packages/ui-kit-chat/src/tools/styled/basic-tool.tsx'
const options = [
  {
    allow: [{file: 'packages/frontend-defaults/src/runtime/persistence/drafts.ts', reason: 'the IndexedDB read'}],
    pending: [{file: pendingPlace, sites: 2, reason: 'a tool call input'}],
  },
]
const bothOptions = [{allow: [{file: pendingPlace, reason: 'a read'}], pending: options[0].pending}]
const pendingFile = `/repo/${pendingPlace}`
const source = '/repo/packages/ui-kit-chat/src/styled/thread.tsx'
const zod = "import {z} from 'zod'\n"

tester.run('no-hand-parse', rule, {
  valid: [
    {name: 'JSON.parse', code: 'JSON.parse(raw)', filename: source, options},
    {name: 'the number and URL parsers', code: 'Number.parseInt(raw, 10)\nURL.parse(value)', filename: source, options},
    {
      name: 'a parse on something that is not a schema',
      code: 'const reader = makeReader()\nreader.parse(raw)\nmarkdown.parse(text)',
      filename: source,
      options,
    },
    {
      name: 'a schema handed to a library that parses',
      code: `${zod}const RowSchema = z.object({id: z.string()})\nos.input(RowSchema)\nexport const Route = createRoute({validateSearch: RowSchema})`,
      filename: source,
      options,
    },
    {
      name: 'a schema parse in a test file or its test support',
      code: `${zod}const RowSchema = z.object({id: z.string()})\nRowSchema.parse(value)`,
      filename: '/repo/packages/ui-kit-chat/test/unit/thread.unit.test.tsx',
      options,
    },
    {
      name: 'a schema parse in a test helper outside the named kinds',
      code: 'AnsweredSchema.parse(JSON.parse(part.content))',
      filename: '/repo/packages/frontend-defaults/test/utils/engine-client.ts',
      options,
    },
    {
      name: 'a schema parse at an allowed boundary',
      code: 'StoredRecordSchema.safeParse(value)',
      filename: '/repo/packages/frontend-defaults/src/runtime/persistence/drafts.ts',
      options,
    },
    {
      name: 'a pending file holding the sites its entry counts',
      code: `${zod}const LabelValue = z.string()\nLabelValue.safeParse(input?.[key])\nToolMetadataSchema.parse(part.metadata)`,
      filename: pendingFile,
      options,
    },
    {
      name: 'a pending file whose sites have no name of their own',
      code: `${zod}const Local = z.object({id: z.string()})\nz.object({title: z.string()}).safeParse(value)\nLocal.parse(input)`,
      filename: pendingFile,
      options,
    },
  ],
  invalid: [
    {
      name: 'a schema by name',
      code: 'PromptPresentationSchema.safeParse(message.metadata)\nToolMetadataSchema.parse(part.metadata ?? {})',
      filename: source,
      options,
      errors: [
        {messageId: 'handParse', data: {name: 'safeParse'}},
        {messageId: 'handParse', data: {name: 'parse'}},
      ],
    },
    {
      name: 'a zod chain with no name of its own',
      code: `${zod}z.object({title: z.string()}).safeParse(value)\nz.string().parse(value)`,
      filename: source,
      options,
      errors: [{messageId: 'handParse'}, {messageId: 'handParse'}],
    },
    {
      name: 'a schema bound to a local in the same file',
      code: `${zod}const LabelValue = z.object({label: z.string()})\nconst Alias = LabelValue\nLabelValue.safeParse(input)\nAlias.parse(input)`,
      filename: source,
      options,
      errors: [{messageId: 'handParse'}, {messageId: 'handParse'}],
    },
    {
      name: 'a parse behind a schema chain or an optional call',
      code: 'LeavingCopySchema.pipe(z.object({stamp: z.number()})).safeParse(raw)\nRowSchema?.parse(value)\nparts.RowSchema.safeParse(value)',
      filename: source,
      options,
      errors: [{messageId: 'handParse'}, {messageId: 'handParse'}, {messageId: 'handParse'}],
    },
    {
      name: 'a schema parse outside the allowed boundary',
      code: 'StoredRecordSchema.safeParse(value)',
      filename: '/repo/packages/frontend-defaults/src/pane/chat-pane.tsx',
      options,
      errors: [{messageId: 'handParse'}],
    },
    {
      name: 'a new hand-parse in a pending file',
      code: `${zod}const LabelValue = z.string()\nLabelValue.safeParse(input?.[key])\nToolMetadataSchema.parse(part.metadata)\nz.object({title: z.string()}).safeParse(value)`,
      filename: pendingFile,
      options,
      errors: [{messageId: 'pendingCount', data: {held: '3', listed: '2'}}],
    },
    {
      name: 'a pending site that got its wire',
      code: `${zod}const LabelValue = z.string()\nLabelValue.safeParse(input?.[key])`,
      filename: pendingFile,
      options,
      errors: [{messageId: 'pendingCount', data: {held: '1', listed: '2'}}],
    },
    {
      name: 'a file in both valves at once',
      code: `${zod}const LabelValue = z.string()\nLabelValue.safeParse(input?.[key])`,
      filename: pendingFile,
      options: bothOptions,
      errors: [{messageId: 'bothValves'}],
    },
  ],
})
