import type {PlaygroundScript} from '../../script'

export default {
  title: 'Point at an element and change it',
  notes: {
    app: 'you pick the heading, and it changes to Welcome',
    panel: 'page_locate finds the heading in src/App.tsx',
  },
  screen: 'panel',
  stats: ['step', 'pointedAt', 'pageChanges', 'time'],
  plugins: [],
  turns: [
    {
      before: [
        {kind: 'click', role: 'button', label: 'More composer actions', step: 'Opens composer actions'},
        {kind: 'click', role: 'menuitem', label: 'Select an element from the page', step: 'Picks an element'},
        {kind: 'point', role: 'heading', label: 'Get started', step: 'Points at the heading'},
      ],
      prompt: 'Make this heading say Welcome.',
      replies: [
        {
          kind: 'tool',
          name: 'page_locate',
          step: 'Finds the heading in code',
          input: {selector: 'h1'},
          result: {component: 'App', stack: ['App'], source: {file: 'src/App.tsx', line: 19, column: 7}},
        },
        {
          kind: 'tool',
          name: 'page_settext',
          step: 'Changes the heading',
          input: {selector: 'h1', text: 'Welcome'},
          result: {ok: true},
          page: {heading: 'Welcome'},
        },
        {
          kind: 'text',
          text: 'The heading says **Welcome** now. It is a live change: ask me to keep it and I will edit `src/App.tsx` line 19.',
        },
      ],
    },
  ],
} satisfies PlaygroundScript
