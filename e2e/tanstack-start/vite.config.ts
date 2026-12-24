import {defineConfig} from 'vite'
import {devtools} from '@tanstack/devtools-vite'

import {tanstackStart} from '@tanstack/react-start/plugin/vite'

import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import {nitro} from 'nitro/vite'
import conciv from '@conciv/it/plugin/vite'
import {experimental} from '@conciv/backend-plugin-api/vite'
import {e2eDevEndpointDir} from '@internal/e2e-utils/dev-endpoint'

const config = defineConfig({
  resolve: {tsconfigPaths: true},
  plugins: [
    devtools(),
    nitro({rollupConfig: {external: [/^@sentry\//]}}),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
    conciv({
      devEndpointDir: e2eDevEndpointDir(import.meta.dirname),
      plugins: ['./node_modules/@conciv/plugin-tanstack'],
    }),
    experimental({
      entry: 'conciv/plugins/page-stamp/plugin-experimental.tsx',
      outFile: 'conciv/plugins/page-stamp/dist/plugin-experimental.cjs',
    }),
  ],
})

export default config
