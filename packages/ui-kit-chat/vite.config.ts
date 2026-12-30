import {defineConfig} from 'vite'
import {basename} from 'node:path'
import solid from 'vite-plugin-solid'
import manifest from './package.json' with {type: 'json'}
import {concivTest} from '@internal/vitest-config/conciv-test'

const external = Object.keys({...manifest.dependencies, ...manifest.peerDependencies}).map(
  (name) => new RegExp(`^${name}(/|$)(?!.*\\?)`),
)

export default defineConfig({
  plugins: [solid(), concivTest({browser: true})],
  build: {
    lib: {
      entry: {
        'ui-kit-chat': 'src/ui-kit-chat.tsx',
        tools: 'src/tools.tsx',
        'draft-storage': 'src/draft-storage.ts',
        'theme/fonts': 'src/theme/fonts.ts',
        'theme/code-theme': 'src/theme/code-theme.ts',
      },
      formats: ['es'],
    },
    emptyOutDir: false,
    rolldownOptions: {
      external,
      output: {
        preserveModules: true,
        preserveModulesRoot: 'src',
        entryFileNames: (chunk) =>
          chunk.name.includes('node_modules/') ? `assets/${basename(chunk.name)}.js` : '[name].js',
      },
    },
  },
})
