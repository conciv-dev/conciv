import {defineConfig} from 'vite'
import solid from 'vite-plugin-solid'
import {concivTest} from '@internal/vitest-config/conciv-test'
import manifest from './package.json' with {type: 'json'}

const external = Object.keys({...manifest.dependencies, ...manifest.peerDependencies}).map(
  (name) => new RegExp(`^${name}(/|$)(?!.*\\?)`),
)

export default defineConfig({
  plugins: [solid(), concivTest()],
  build: {
    lib: {entry: ['src/ui-kit-terminal.tsx'], formats: ['es']},
    emptyOutDir: false,
    rolldownOptions: {external},
  },
})
