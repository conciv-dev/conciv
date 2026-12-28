import type {PlaygroundScript} from '../../script'

export default {
  title: 'Your tool asks for permission',
  notes: {app: 'the page does not change', panel: 'release_ship asks first, you allow it once'},
  screen: 'panel',
  stats: ['step', 'asked', 'allowedOnce', 'time'],
  plugins: [],
  turns: [
    {
      prompt: 'Ship main to production.',
      replies: [
        {
          kind: 'tool',
          name: 'release_ship',
          step: 'Ships the release',
          input: {branch: 'main'},
          result: {shipped: true},
          ask: {title: 'release_ship main', always: true, answer: 'Allow once'},
        },
        {kind: 'text', text: 'Shipped **main**. The tool asked first, and ran only after you allowed it.'},
      ],
    },
  ],
} satisfies PlaygroundScript
