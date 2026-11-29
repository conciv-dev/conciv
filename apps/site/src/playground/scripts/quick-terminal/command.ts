import type {PlaygroundScript} from '../../script'

export default {
  title: 'A command from the quick terminal',
  notes: {app: 'the counter goes from 0 to 3, one click at a time', panel: 'one command in the quick terminal'},
  screen: 'quick',
  stats: ['step', 'commands', 'counter', 'time'],
  plugins: [],
  turns: [
    {
      prompt: 'Click the counter three times.',
      replies: [
        {
          kind: 'tool',
          name: 'page_click',
          step: 'Clicks the counter',
          input: {selector: 'button.counter'},
          result: {ok: true},
          page: {count: 1},
        },
        {
          kind: 'tool',
          name: 'page_click',
          step: 'Clicks it again',
          input: {selector: 'button.counter'},
          result: {ok: true},
          page: {count: 2},
        },
        {
          kind: 'tool',
          name: 'page_click',
          step: 'Clicks it a third time',
          input: {selector: 'button.counter'},
          result: {ok: true},
          page: {count: 3},
        },
        {
          kind: 'text',
          text: 'Clicked three times. The button reads **Count is 3**, and your app stayed usable below the sheet.',
        },
      ],
    },
  ],
} satisfies PlaygroundScript
