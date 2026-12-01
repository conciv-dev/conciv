import react from '@vitejs/plugin-react'
import {tanstackStart} from '@tanstack/react-start/plugin/vite'
import {sentryTanstackStart} from '@sentry/tanstackstart-react/vite'
import {cloudflare} from '@cloudflare/vite-plugin'
import {defineConfig} from 'vite'
import tailwindcss from '@tailwindcss/vite'
import mdx from 'fumadocs-mdx/vite'
import conciv from '@conciv/it/plugin/vite'
import {concivTest} from '@internal/vitest-config/conciv-test'
import {sourceAnnotations} from './src/lib/source-annotations.ts'
import {brandAssetsAlias} from './brand-assets-alias.ts'

export default defineConfig(({mode}) => ({
  server: {
    port: 3001,
  },
  preview: {
    host: '127.0.0.1',
  },
  plugins: [
    sourceAnnotations(import.meta.dirname),
    mode !== 'test' && cloudflare({viteEnvironment: {name: 'ssr'}}),
    mdx(undefined, {updateViteConfig: false}),
    tailwindcss(),
    tanstackStart({
      prerender: {
        enabled: true,
        autoSubfolderIndex: false,
        filter: ({path}) => !path.startsWith('/assets/'),
      },
      pages: [{path: '/api/search'}],
    }),
    react(),
    conciv({widget: false}),
    concivTest(),
    sentryTanstackStart({org: 'conciv', project: 'site', authToken: process.env.SENTRY_AUTH_TOKEN, telemetry: false}),
  ],
  test: {
    coverage: {exclude: ['dist/**']},
  },
  optimizeDeps: {
    include: ['fumadocs-ui > react-remove-scroll > tslib'],
  },
  ssr: {
    noExternal: ['gsap', '@gsap/react'],
  },
  resolve: {
    tsconfigPaths: true,
    alias: [{find: /^tslib$/, replacement: 'tslib/tslib.es6.js'}, brandAssetsAlias],
  },
}))
