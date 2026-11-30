import type {PlaygroundScript} from '../../script'

export default {
  title: 'An outside agent reads your open tab',
  notes: {
    app: 'the page does not change: the agent only reads the heading',
    panel: 'the call asks in the tab first, you answer Allow once',
  },
  labels: {session: 'Claude Code (terminal)', model: 'Outside agent'},
  screen: 'panel',
  stats: ['step', 'asked', 'allowedOnce', 'codeModeCalls'],
  plugins: [],
  turns: [
    {
      prompt: 'What does the main heading on my open tab say?',
      replies: [
        {
          kind: 'tool',
          name: 'external_page_text',
          step: 'Reads the heading in your tab',
          input: {selector: 'h1'},
          result: {text: 'Get started'},
          mode: 'code',
          ask: {title: 'external_page_text h1', answer: 'Allow once'},
        },
        {kind: 'text', text: 'The main heading says **Get started**.'},
      ],
    },
  ],
} satisfies PlaygroundScript
