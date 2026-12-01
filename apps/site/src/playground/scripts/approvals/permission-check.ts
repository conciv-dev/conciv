import type {PlaygroundScript} from '../../script'

export default {
  title: 'Three calls, three permission answers',
  notes: {
    app: 'the page does not change: the calls only read it',
    panel: 'a fallback asks, a rule allows, a config rule denies',
  },
  screen: 'panel',
  caption: 'One check before every tool call',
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
      prompt: 'What does the main heading say?',
      replies: [
        {
          kind: 'tool',
          name: 'page_text',
          step: 'Runs: a rule allows it',
          input: {selector: 'h1'},
          result: {text: 'Get started'},
        },
        {kind: 'text', text: 'It says **Get started**. A rule allows `page_text`, so it ran with no card.'},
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
