import type {PlaygroundScript} from '../../script'

export default {
  title: 'Your plugin adds a tab',
  notes: {app: 'the page does not change', panel: 'the shelf plugin adds a Shelf tab to the panel'},
  screen: 'panel',
  stats: ['step', 'tabsOpened', 'pageChanges', 'time'],
  plugins: ['shelf'],
  turns: [
    {
      prompt: 'Where do I find the shelf?',
      replies: [{kind: 'text', text: 'Your plugin added a **Shelf** tab to the pane. Here it is.'}],
      after: [{kind: 'click', role: 'tab', label: 'Shelf', step: 'Opens the Shelf tab'}],
    },
  ],
} satisfies PlaygroundScript
