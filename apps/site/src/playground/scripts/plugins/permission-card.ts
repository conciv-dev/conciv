import type {PlaygroundScript} from '../../script'

export default {
  title: 'Your tool asks for permission',
  notes: {app: 'the page does not change', panel: 'release_ship asks first, you allow it once'},
  screen: 'panel',
  stats: ['step', 'asked', 'allowedOnce', 'time'],
  plugins: [],
  turns: [
    {
      prompt: 'Ship the release.',
      replies: [
        {
          kind: 'tool',
          name: 'release_ship',
          step: 'Ships the release',
          input: {version: '1.2.0'},
          result: {shipped: '1.2.0'},
          ask: {title: 'release_ship 1.2.0', answer: 'Allow once'},
        },
        {kind: 'text', text: 'Shipped **1.2.0**. The tool asked first, and ran only after you allowed it.'},
      ],
    },
  ],
} satisfies PlaygroundScript
