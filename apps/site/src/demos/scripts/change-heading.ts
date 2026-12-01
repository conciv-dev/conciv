import {playTurns} from '../play-turns'

export default playTurns({
  title: 'Find the heading in code and change it',
  notes: {app: 'the heading changes to Welcome', panel: 'page_locate finds the heading in the source'},
  screen: 'panel',
  stats: ['step', 'tools', 'pageChanges', 'time'],
  turns: [
    {
      prompt: 'Make the heading say Welcome.',
      replies: [
        {kind: 'tool', name: 'page_locate', step: 'Finds the heading in code', input: {selector: 'h1'}},
        {kind: 'tool', name: 'page_settext', step: 'Changes the heading', input: {selector: 'h1', text: 'Welcome'}},
        {
          kind: 'text',
          text: 'The heading says **Welcome** now. It is a live change: ask me to keep it and I will edit `src/App.tsx`.',
        },
      ],
    },
  ],
})
