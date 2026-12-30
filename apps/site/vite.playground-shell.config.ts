import {join} from 'node:path'
import UnoCSS from 'unocss/vite'
import solid from 'vite-plugin-solid'
import {fileURLToPath} from 'node:url'
import {defineConfig, type Plugin} from 'vite'
import {presetConciv} from '@internal/uno-preset'

const siteDir = fileURLToPath(new URL('.', import.meta.url))
const packagesDir = fileURLToPath(new URL('../../packages', import.meta.url))

const SCANNED = [
  'frontend-defaults/src',
  'frontend-app-api/src',
  'ui-kit-chat/src',
  'ui-kit-chat-tools/src',
  'ui-kit-system/src',
  'ui-kit-terminal/src',
  'ui-kit-tap/src',
  'plugins/page/src',
  'plugins/terminal/src',
]
  .map((source) => join(packagesDir, source))
  .concat(join(siteDir, 'playground-shell'))
  .flatMap((source) => [`${source}/**/*.{ts,tsx}`, `!${source}/**/*.{test,spec,stories}.*`])

const INLINED_SHEET = '\0playground-shell-inlined-sheet'

const inlinedSheets: Plugin = {
  name: 'playground-shell-inlined-sheets',
  enforce: 'pre',
  resolveId: (source) => (source.endsWith('.css') ? INLINED_SHEET : undefined),
  load: (id) => (id === INLINED_SHEET ? '' : undefined),
}

export default defineConfig({
  root: siteDir,
  publicDir: false,
  logLevel: 'warn',
  define: {'process.env.NODE_ENV': '"production"', 'define.amd': 'false'},
  plugins: [inlinedSheets, UnoCSS({content: {filesystem: SCANNED}, presets: [presetConciv()]}), solid()],
  build: {
    outDir: 'public/playground-shell',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {output: {minify: true, chunkFileNames: 'chunks/[name]-[hash].js'}},
    lib: {
      entry: join(siteDir, 'playground-shell/start-playground.ts'),
      formats: ['es'],
      fileName: () => 'start-playground.js',
    },
  },
})
