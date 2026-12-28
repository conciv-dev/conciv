import type {PlaygroundScript} from '../../script'

export default {
  title: 'Allow a change once',
  notes: {
    app: 'the counter goes to 5 once you allow the edit',
    panel: 'edit_file asks first, you answer Allow once',
  },
  screen: 'panel',
  stats: ['step', 'asked', 'allowedOnce', 'pageChanges'],
  plugins: [],
  turns: [
    {
      prompt: 'Start the counter at 5, and keep it in the source.',
      replies: [
        {
          kind: 'tool',
          name: 'edit_file',
          step: 'Edits src/App.tsx',
          input: {path: 'src/App.tsx', find: 'useState(0)', replace: 'useState(5)'},
          result: {ok: true, path: 'src/App.tsx'},
          ask: {title: 'edit_file src/App.tsx', always: true, answer: 'Allow once'},
          page: {count: 5},
        },
        {kind: 'text', text: 'You allowed that edit once. The next edit asks again.'},
      ],
    },
  ],
} satisfies PlaygroundScript
