import type {PlaygroundScript} from '../../script'

export default {
  title: 'Your plugin adds a tab',
  caption: 'The plugin adds its own tab to the panel',
  screen: 'panel',
  plugins: ['shelf'],
  turns: [
    {
      prompt: 'Where do I find the shelf?',
      replies: [{kind: 'text', text: 'Your plugin added a **Shelf** tab to the pane. Here it is.'}],
      openTab: {plugin: 'shelf', panel: 'shelf'},
    },
  ],
} satisfies PlaygroundScript
