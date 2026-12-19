import {defineConfig} from 'vite'
import {experimental} from '@conciv/frontend-plugin-api/vite'

export default defineConfig({
  plugins: [experimental({entry: 'src/plugin-experimental.ts'})],
  publicDir: false,
})
