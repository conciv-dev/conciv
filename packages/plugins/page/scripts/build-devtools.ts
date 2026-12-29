import {mkdir, readFile, writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const generated = resolve(root, 'src/.generated')

await mkdir(generated, {recursive: true})

for (const name of ['frame', 'backend']) {
  const bundle = await readFile(resolve(root, `dist/devtools/${name}.iife.js`), 'utf8')
  await writeFile(resolve(generated, `devtools-${name}.ts`), `export default ${JSON.stringify(bundle)}\n`)
  console.log(`the react devtools ${name} bundle is embedded (${bundle.length} bytes)`)
}
