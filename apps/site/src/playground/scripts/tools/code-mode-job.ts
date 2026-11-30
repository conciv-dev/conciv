import type {PlaygroundScript} from '../../script'

const program = [
  'let refunds = 0',
  'for (let page = 1; page <= 6; page++) {',
  "  if (page > 1) await external_page_click({selector: '.next'})",
  "  refunds += (await external_page_query({selector: '.refund'})).count",
  '}',
  'return refunds',
].join('\n')

export default {
  title: 'A code mode script that becomes a background job',
  notes: {
    app: 'the page does not change: the script only reads it',
    panel: 'one program card, then the chat goes on while it runs',
  },
  screen: 'panel',
  stats: ['turn', 'step', 'codeModeCalls', 'time'],
  plugins: [],
  turns: [
    {
      prompt: 'Count the refunds across all six pages of the orders table.',
      replies: [
        {
          kind: 'tool',
          name: 'external_page_query',
          step: 'Runs a script over six pages',
          input: {code: program},
          result: {job: 'background', refunds: 14},
          mode: 'code',
        },
        {
          kind: 'text',
          text: 'The script ran past 10 s, so it became a background job. Its result comes back into this session as a notice.',
        },
      ],
    },
    {
      prompt: 'While it runs: which page am I on?',
      replies: [
        {kind: 'text', text: 'The Vite + React starter. The job finished meanwhile: **14 refunds** across six pages.'},
      ],
    },
  ],
} satisfies PlaygroundScript
