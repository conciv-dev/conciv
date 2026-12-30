import {Rolldown} from 'tsdown'
import {fileURLToPath} from 'node:url'
import {writeFile} from 'node:fs/promises'
import {buildPluginSheet} from '@internal/uno-preset/build-shadow-css'

console.log(await buildPluginSheet(import.meta.url))

const {output} = await Rolldown.build({
  input: fileURLToPath(new URL('bippy-entry.ts', import.meta.url)),
  platform: 'browser',
  output: {format: 'es', minify: true},
  write: false,
})
const [bippy] = output
if (output.length !== 1 || bippy?.type !== 'chunk') throw new Error('Expected one bippy module')
await writeFile(
  new URL('../src/.generated/bippy.ts', import.meta.url),
  `export default ${JSON.stringify(bippy.code)}\n`,
)
