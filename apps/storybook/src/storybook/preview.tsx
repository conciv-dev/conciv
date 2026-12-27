import type {Preview} from 'storybook-solidjs-vite'
import {configure, prettyDOM} from 'storybook/test'
import {withThemeByClassName, withThemeByDataAttribute} from '@storybook/addon-themes'
import {trackFocusVisible} from '@zag-js/focus-visible'
import './storybook.css'
import 'virtual:uno.css'
import {EnvironmentProvider} from '@conciv/ui-kit-system'

trackFocusVisible()

const WHOLE_PANEL_CHARS = 100_000

configure({
  getElementError: (message, container) =>
    new Error(`${message ?? 'the query matched nothing'}\n\n${prettyDOM(container, WHOLE_PANEL_CHARS) ?? ''}`),
})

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
        'light terminal': 'light',
        'dark terminal': 'dark',
        'system terminal': '',
      },
      defaultTheme: 'dark',
    }),
    withThemeByDataAttribute({
      themes: {
        light: 'conciv',
        dark: 'conciv',
        system: 'conciv',
        'light terminal': 'terminal',
        'dark terminal': 'terminal',
        'system terminal': 'terminal',
      },
      defaultTheme: 'dark',
    }),
    (Story, context) => (
      <div
        style={{
          background: 'var(--chat-surface)',
          color: 'var(--chat-text)',
          'font-family': 'var(--font-sans)',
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
