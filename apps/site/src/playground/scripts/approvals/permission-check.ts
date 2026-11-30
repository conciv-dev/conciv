import type {PlaygroundScript} from '../../script'

export default {
  title: 'Three calls, three permission answers',
  notes: {
    app: 'the page does not change: the calls only read it',
    panel: 'the fallback asks, a config rule allows, a config rule denies',
  },
  screen: 'panel',
  stats: ['step', 'asked', 'allowedOnce', 'tools'],
  plugins: [],
  turns: [
    {
      prompt: 'How many buttons are on this page?',
      replies: [
        {
          kind: 'tool',
          name: 'page_eval',
          step: 'Asks first: no rule decides',
          input: {expression: "document.querySelectorAll('button').length"},
          result: 12,
          ask: {title: 'page_eval', answer: 'Allow once'},
        },
        {kind: 'text', text: '12 buttons. No rule allowed `page_eval`, so its fallback asked you.'},
      ],
    },
    {
      prompt: "Count them again, now that my config says page_eval: 'allow'.",
      replies: [
        {
          kind: 'tool',
          name: 'page_eval',
          step: 'Runs: config allows it',
          input: {expression: "document.querySelectorAll('button').length"},
          result: 12,
        },
        {kind: 'text', text: 'Still 12. Your config rule allowed it, so no card this time.'},
      ],
    },
    {
      prompt: 'Restart the dev server.',
      replies: [
        {
          kind: 'tool',
          name: 'server_restart',
          step: 'Refused: config denies it',
          input: {},
          result: {error: 'server_restart is denied by your config'},
          failed: true,
        },
        {kind: 'text', text: 'Your config denies `server_restart`, so it was refused with no card.'},
      ],
    },
  ],
} satisfies PlaygroundScript
