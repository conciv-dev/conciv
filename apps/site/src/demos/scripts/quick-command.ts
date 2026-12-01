import {playTurns} from '../play-turns'

const click = {kind: 'tool', name: 'page_click', input: {selector: 'button.counter'}} as const

export default playTurns({
  title: 'A command from the quick terminal',
  notes: {app: 'the counter goes up three times, one click at a time', panel: 'one command in the quick terminal'},
  screen: 'quick',
  stats: ['step', 'tools', 'pageChanges', 'time'],
  turns: [
    {
      prompt: 'Click the counter three times.',
      replies: [
        {...click, step: 'Clicks the counter'},
        {...click, step: 'Clicks it again'},
        {...click, step: 'Clicks it a third time'},
        {
          kind: 'text',
          text: 'Clicked three times. The button reads **Count is 3**, and your app stayed usable below the sheet.',
        },
      ],
    },
  ],
})
