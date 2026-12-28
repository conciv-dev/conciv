import type {Preview} from 'storybook-solidjs-vite'
import {withThemeByClassName, withThemeByDataAttribute} from '@storybook/addon-themes'
import {trackFocusVisible} from '@zag-js/focus-visible'
import './storybook.css'
import 'virtual:uno.css'
import {EnvironmentProvider} from '@conciv/ui-kit-system'
import {preloadMarkdownRenderer} from '@conciv/ui-kit-chat'
import {preloadMarkdownRenderer as preloadMarkdownRendererFromSource} from '../../../../packages/ui-kit-chat/src/styled/markdown.js'

trackFocusVisible()

async function markdownRenderersReady(): Promise<void> {
  await Promise.all([preloadMarkdownRenderer(), preloadMarkdownRendererFromSource()])
}

const preview: Preview = {
  beforeAll: markdownRenderersReady,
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
