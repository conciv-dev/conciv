import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'

const source = await readFile(fileURLToPath(import.meta.resolve('bippy/dist/install-hook-only.iife')), 'utf8')
const generated = fileURLToPath(new URL('../src/.generated/', import.meta.url))

await mkdir(generated, {recursive: true})
await writeFile(join(generated, 'react-hook.ts'), `export default ${JSON.stringify(source)}\n`)

console.log(`react hook prelude built (${String(source.length)} bytes)`)
