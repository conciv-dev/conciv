import {defineConfig} from 'vite'
import tailwindcss from '@tailwindcss/vite'
import conciv from '@conciv/it/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import {tanstackStart} from '@tanstack/react-start/plugin/vite'

export default defineConfig({
  resolve: {tsconfigPaths: true},
  plugins: [
    tailwindcss(),
    tanstackStart(),
    viteReact(),
    conciv({
      logLevel: 'debug',
      plugins: [
        './node_modules/@internal/plugin-page',
        './node_modules/@conciv/plugin-tanstack',
        './node_modules/@conciv/plugin-viewport',
        ['./node_modules/@conciv/plugin-design-experimental', {figmaDesktopServer: true, figmaMcp: true}],
      ],
    }),
  ],
})
