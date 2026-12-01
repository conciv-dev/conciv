import {playTurns} from '../play-turns'

export default playTurns({
  title: 'Ask about the page',
  notes: {
    app: 'the agent reads the heading, the page does not change',
    panel: 'it names the file that renders the heading',
  },
  screen: 'panel',
  stats: ['step', 'tools', 'pageChanges', 'time'],
  turns: [
    {
      prompt: 'What is on this page, and which file renders it?',
      replies: [
        {kind: 'tool', name: 'page_text', step: 'Reads the heading', input: {selector: 'h1'}, asks: true},
        {
          kind: 'tool',
          name: 'page_attr',
          step: 'Finds the source file',
          input: {selector: 'h1', attribute: 'data-tsd-source'},
        },
        {
          kind: 'text',
          text: ([read, source]) => {
            const heading = String(read?.['text'] ?? '')
            const file = String(source?.['value'] ?? '').replace(/^\//, '')
            return `The page is the Vite + React starter. Its heading reads **${heading}**, and \`${file}\` renders it, so that is the file to edit.`
          },
        },
      ],
    },
  ],
})
