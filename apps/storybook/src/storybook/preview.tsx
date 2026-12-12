import type {Preview} from 'storybook-solidjs-vite'
import {withThemeByClassName} from '@storybook/addon-themes'
import {trackFocusVisible} from '@zag-js/focus-visible'
import './storybook.css'
import 'virtual:uno.css'
import '@conciv/ui-kit-system/tokens.css'

trackFocusVisible()

const STORY_FRAME_FULLSCREEN = 'bg-base color-base font-sans p-6'
const STORY_FRAME = `${STORY_FRAME_FULLSCREEN} max-w-[560px]`

const preview: Preview = {
  parameters: {
    controls: {matchers: {color: /(background|color)$/i, date: /Date$/i}},
    a11y: {test: 'error'},
    backgrounds: {disable: true},
  },
  decorators: [
    withThemeByClassName({
      themes: {
        light: 'light',
        dark: 'dark',
        system: '',
        'light terminal': 'light chat-skin-terminal',
        'dark terminal': 'dark chat-skin-terminal',
        'system terminal': 'chat-skin-terminal',
      },
      defaultTheme: 'dark',
    }),
    (Story, context) => (
      <div class={context.parameters.layout === 'fullscreen' ? STORY_FRAME_FULLSCREEN : STORY_FRAME}>
        <Story />
      </div>
    ),
  ],
}

export default preview
