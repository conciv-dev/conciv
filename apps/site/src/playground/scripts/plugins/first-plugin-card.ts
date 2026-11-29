import type {PlaygroundScript} from '../../script'

export default {
  title: 'Your plugin draws its own card',
  notes: {app: 'the page does not change: the tool only reads', panel: 'project_version answers in its plugin card'},
  screen: 'panel',
  stats: ['step', 'pluginTools', 'pageChanges', 'time'],
  plugins: ['project-version'],
  turns: [
    {
      prompt: 'Which version is this project?',
      replies: [
        {
          kind: 'tool',
          name: 'project_version',
          step: 'Reads the version',
          input: {},
          result: {name: 'vite-project', version: '0.0.0'},
        },
        {kind: 'text', text: 'This is **vite-project 0.0.0**, read from `package.json`.'},
      ],
    },
  ],
} satisfies PlaygroundScript
