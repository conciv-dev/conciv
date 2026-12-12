import type {Preview} from 'storybook-solidjs-vite'
import {withThemeByClassName} from '@storybook/addon-themes'
import {trackFocusVisible} from '@zag-js/focus-visible'
import './storybook.css'
import 'virtual:uno.css'
import {EnvironmentProvider} from '@conciv/ui-kit-system'

trackFocusVisible()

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
      <div
        style={{
          background: 'var(--chat-surface)',
          color: 'var(--chat-text)',
          'font-family': 'var(--chat-font)',
          padding: '24px',
          'max-width': context.parameters.layout === 'fullscreen' ? undefined : '560px',
        }}
      >
        <EnvironmentProvider value={() => document}>
          <Story />
        </EnvironmentProvider>
      </div>
    ),
  ],
}

export default preview
