import {playTurns} from '../play-turns'

export default playTurns({
  title: 'A first session',
  notes: {app: 'the counter reads 5 after the second turn', panel: 'two turns: it reads the page, then changes it'},
  screen: 'panel',
  stats: ['turn', 'tools', 'pageChanges', 'time'],
  turns: [
    {
      prompt: 'What is on this page?',
      replies: [
        {kind: 'tool', name: 'page_text', step: 'Reads the page', input: {selector: 'h1'}},
        {
          kind: 'text',
          text: (results) =>
            `This is the Vite + React starter page. Its heading reads **${String(results[0]?.['text'] ?? '')}**, with a counter button below it.`,
        },
      ],
    },
    {
      prompt: 'Start the counter at 5.',
      replies: [
        {
          kind: 'tool',
          name: 'page_settext',
          step: 'Changes the counter',
          input: {selector: 'button.counter', text: 'Count is 5'},
        },
        {
          kind: 'text',
          text: 'The button now reads **Count is 5**. To keep it, change `useState(0)` to `useState(5)` in `src/App.tsx`.',
        },
      ],
    },
  ],
})
