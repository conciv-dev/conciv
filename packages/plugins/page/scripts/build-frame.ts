import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {dirname, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const bundle = await readFile(resolve(root, 'dist/frame/react-devtools-frame.iife.js'), 'utf8')
const target = resolve(root, 'src/.generated/devtools-frame.ts')

await mkdir(dirname(target), {recursive: true})
await writeFile(target, `export default ${JSON.stringify(bundle)}\n`)
console.log(`devtools frame bundle embedded (${bundle.length} bytes)`)
