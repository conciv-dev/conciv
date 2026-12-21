import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {emitPageHooks} from '@conciv/frontend-plugin-api/vite'

const widget = fileURLToPath(new URL('..', import.meta.url))
const page = dirname(fileURLToPath(import.meta.resolve('@internal/plugin-page/package.json')))

await emitPageHooks({root: page, entry: 'src/renderer.tsx', outFile: resolve(widget, 'dist/runtime-entry.js')})
