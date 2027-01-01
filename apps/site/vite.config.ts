import mdx from 'fumadocs-mdx/vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import conciv from '@conciv/it/plugin/vite'
import {defineConfig, type Plugin} from 'vite'
import {cloudflare} from '@cloudflare/vite-plugin'
import {brandAssetsAlias} from '@internal/brand/vite-alias'
import {concivTest} from '@internal/vitest-config/conciv-test'
import {tanstackStart} from '@tanstack/react-start/plugin/vite'
import {sourceAnnotations} from './src/lib/source-annotations.ts'
import {sentryTanstackStart} from '@sentry/tanstackstart-react/vite'

const ONNX_RUNTIME_WASM_PREFIX = 'assets/ort-'

const SSR_PREOPTIMIZED_DEPS = [
  'react',
  'react-dom',
  'react-dom/server',
  'gsap',
  'gsap/ScrollTrigger',
  'gsap/SplitText',
  '@gsap/react',
  'lenis/react',
]

function dropOnnxRuntimeWasmFromServerBundle(): Plugin {
  return {
    name: 'drop-onnx-runtime-wasm-from-server-bundle',
    generateBundle(_options, bundle) {
      if (this.environment.name !== 'ssr') return
      Object.keys(bundle)
        .filter((fileName) => fileName.endsWith('.wasm') && fileName.startsWith(ONNX_RUNTIME_WASM_PREFIX))
        .forEach((fileName) => delete bundle[fileName])
    },
  }
}

export default defineConfig(({mode}) => ({
  server: {
    port: 3001,
  },
  preview: {
    host: '127.0.0.1',
  },
  plugins: [
    sourceAnnotations(import.meta.dirname),
    dropOnnxRuntimeWasmFromServerBundle(),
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
  environments: {
    ssr: {
      optimizeDeps: {
        include: mode === 'test' ? [] : SSR_PREOPTIMIZED_DEPS,
      },
    },
  },
  ssr: {
    noExternal: ['gsap', '@gsap/react'],
  },
  resolve: {
    tsconfigPaths: true,
    alias: [{find: /^tslib$/, replacement: 'tslib/tslib.es6.js'}, brandAssetsAlias],
  },
}))
