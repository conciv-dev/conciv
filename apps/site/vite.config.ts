import react from '@vitejs/plugin-react'
import rsc from '@vitejs/plugin-rsc'
import {tanstackStart} from '@tanstack/react-start/plugin/vite'
import {sentryTanstackStart} from '@sentry/tanstackstart-react/vite'
import {cloudflare} from '@cloudflare/vite-plugin'
import {build, defineConfig, type Plugin} from 'vite'
import tailwindcss from '@tailwindcss/vite'
import mdx from 'fumadocs-mdx/vite'
import conciv from '@conciv/it/plugin/vite'
import {concivTest} from '@internal/vitest-config/conciv-test'
import {sourceAnnotations} from './src/lib/source-annotations.ts'
import {brandAssetsAlias} from './brand-assets-alias.ts'
import {playgroundShellConfig} from './scripts/build-playground-shell.ts'

const ONNX_RUNTIME_WASM_PREFIX = 'assets/ort-'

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

export default defineConfig(async ({command, mode}) => {
  if (command === 'serve' && mode !== 'test') await build(playgroundShellConfig({watch: true}))
  return {
    server: {
      port: 3001,
    },
    preview: {
      host: '127.0.0.1',
    },
    plugins: [
      sourceAnnotations(import.meta.dirname),
      dropOnnxRuntimeWasmFromServerBundle(),
      mode !== 'test' && cloudflare({viteEnvironment: {name: 'ssr', childEnvironments: ['rsc']}}),
      mdx(),
      tailwindcss(),
      tanstackStart({
        rsc: {enabled: true},
        prerender: {
          enabled: true,
          autoSubfolderIndex: false,
          filter: ({path}) => !path.startsWith('/assets/'),
        },
      }),
      rsc(),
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
  }
})
