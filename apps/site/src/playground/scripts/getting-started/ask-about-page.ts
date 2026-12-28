import type {PlaygroundScript} from '../../script'

export default {
  title: 'Ask about the page',
  notes: {
    app: 'the agent reads the button, the page does not change',
    panel: 'it names the file: src/App.tsx line 21',
  },
  screen: 'panel',
  stats: ['step', 'tools', 'turn', 'time'],
  plugins: [],
  turns: [
    {
      prompt: 'What does the button on this page do?',
      replies: [
        {
          kind: 'tool',
          name: 'page_text',
          step: 'Reads the button',
          input: {selector: 'button'},
          result: {text: 'Count is 0'},
        },
        {
          kind: 'tool',
          name: 'page_locate',
          step: 'Finds the component',
          input: {selector: 'button'},
          result: {component: 'App', stack: ['App'], source: {file: 'src/App.tsx', line: 21, column: 9}},
        },
        {
          kind: 'text',
          text: 'It is the counter from `src/App.tsx`. Each click calls `setCount`, so the label goes up by one: **Count is 1**, **Count is 2**, and so on.',
        },
      ],
    },
  ],
} satisfies PlaygroundScript
