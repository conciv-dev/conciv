import {defineConfig} from 'vite'
import {devtools} from '@tanstack/devtools-vite'
import {tanstackStart} from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import conciv from '@conciv/it/plugin/vite'

const withNitro = process.env.CONCIV_NITRO === '1'

export default defineConfig(async () => {
  const nitroPlugin = withNitro ? (await import('nitro/vite')).nitro({rollupConfig: {external: [/^@sentry\//]}}) : null

  return {
    resolve: {tsconfigPaths: true},
    plugins: [
      devtools({consolePiping: {enabled: false}}),
      ...(nitroPlugin ? [nitroPlugin] : []),
      tailwindcss(),
      tanstackStart(),
      viteReact(),
      conciv({
        widget: {quickTerminal: {hotkey: 'Alt+k'}},
        logLevel: 'debug',
        plugins: [
          './node_modules/@internal/plugin-page',
          './node_modules/@conciv/plugin-test-runner',
          './node_modules/@conciv/plugin-tanstack',
          './node_modules/@conciv/plugin-recorder',
          './node_modules/@conciv/plugin-whiteboard',
          ['./node_modules/@conciv/plugin-design-experimental', {figmaDesktopServer: true}],
          './node_modules/@conciv/plugin-viewport',
        ],
      }),
    ],
  }
})
