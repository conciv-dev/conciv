import type {StorybookConfig} from 'storybook-solidjs-vite'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const PACKAGES = fileURLToPath(new URL('../../../../packages', import.meta.url))

const config: StorybookConfig = {
  stories: [
    '../**/*.stories.@(js|jsx|mjs|ts|tsx)',
    '../../../../packages/brand/src/**/*.stories.@(js|jsx|mjs|ts|tsx)',
    '../../../../packages/brand/src/**/*.mdx',
    '../../../../packages/ui-kit-system/src/**/*.stories.@(js|jsx|mjs|ts|tsx)',
    '../../../../packages/mascot/src/**/*.stories.@(js|jsx|mjs|ts|tsx)',
    '../../../../packages/ui-kit-chat/src/**/*.stories.@(js|jsx|mjs|ts|tsx)',
    '../../../../packages/ui-kit-chat-tools/src/**/*.stories.@(js|jsx|mjs|ts|tsx)',
    '../../../../packages/plugins/page/src/**/*.stories.@(js|jsx|mjs|ts|tsx)',
    '../../../../packages/backend/src/**/*.stories.@(js|jsx|mjs|ts|tsx)',
    '../../../../packages/ui-kit-tap/src/**/*.stories.@(js|jsx|mjs|ts|tsx)',
    '../../../../packages/solid-diffs/src/**/*.stories.@(js|jsx|mjs|ts|tsx)',
    '../../../../packages/solid-streamdown/src/**/*.stories.@(js|jsx|mjs|ts|tsx)',
  ],
  addons: [
    '@chromatic-com/storybook',
    '@storybook/addon-vitest',
    '@storybook/addon-a11y',
    '@storybook/addon-docs',
    '@storybook/addon-themes',
  ],
  framework: process.env.VITEST ? {name: 'storybook-solidjs-vite', options: {docgen: false}} : 'storybook-solidjs-vite',
  async viteFinal(storybookViteConfig) {
    const {mergeConfig} = await import('vite')
    const {default: UnoCSS} = await import('unocss/vite')
    return mergeConfig(storybookViteConfig, {
      plugins: [
        UnoCSS({
          configFile: fileURLToPath(new URL('../../../../packages/plugins/page/uno.config.ts', import.meta.url)),
        }),
      ],
      resolve: {dedupe: ['solid-js', 'solid-js/web', '@ark-ui/solid']},
      optimizeDeps: {
        entries: [join(PACKAGES, '{ui-kit-chat,solid-diffs}/src/**/*-worker.ts')],
        include: [
          '@tanstack/solid-virtual',
          '@tiptap/core',
          '@tiptap/pm/state',
          '@tiptap/pm/view',
          '@tiptap/extension-document',
          '@tiptap/extension-paragraph',
          '@tiptap/extension-text',
          '@tiptap/extension-hard-break',
          '@tiptap/extension-mention',
          'unified',
          'remark-parse',
          'remark-rehype',
          'remark-gfm',
          'remend',
          'marked',
          'rehype-harden',
          'rehype-raw',
          'rehype-sanitize',
          'shiki/themes/github-dark.mjs',
          'shiki/themes/github-light.mjs',
        ],
        exclude: ['solid-js', 'solid-js/web', 'solid-js/store', '@ark-ui/solid'],
      },
    })
  },
}
export default config
