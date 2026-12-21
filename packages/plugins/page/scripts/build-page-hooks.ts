import {fileURLToPath} from 'node:url'
import {emitPageHooks} from '@conciv/frontend-plugin-api/vite'

await emitPageHooks({root: fileURLToPath(new URL('..', import.meta.url)), entry: 'src/renderer.tsx'})
